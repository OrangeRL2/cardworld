import { clearToken, createOrUpdateProfile, discordLoginUrl, getInventory } from '../net/api';
import { maps, type MapId, type NpcDef } from '../data/world';
import type { AvatarLoadout, AvatarPartsManifest, CardColor, CardStack, GameProfile, MeResponse } from '../types/shared';
import { normalizeProfile } from '../types/shared';
import { AvatarPartsManager } from '../avatar/AvatarPartsManager';
import { CardManager } from '../cards/CardManager';
import { COLORS, RARITIES } from '../cards/cardConstants';
import { DialogueManager } from '../world/managers/DialogueManager';
import { QuestManager } from '../world/managers/QuestManager';
import { ProfileManager } from '../profile/ProfileManager';

const root = document.querySelector<HTMLDivElement>('#ui-root');
if (!root) throw new Error('Missing #ui-root');

const IMAGE_BASE = (import.meta.env.VITE_IMAGE_BASE ?? 'http://152.69.195.48/images').replace(/\/$/, '');
const PAGE_SIZE = 24;

type MainTab = 'binder' | 'quests' | 'items' | 'avatar' | 'system';
type AvatarTab = 'hair' | 'outfits' | 'bottoms' | 'accessories' | 'palettes';

let profileState: GameProfile | null = null;
let menuOpen = false;
let dialogueOpen = false;
let activeTab: MainTab = 'binder';
let activeDialogueAdvance: (() => void) | null = null;

function esc(value: string): string {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');
}

function avatarPreviewHtml(manifest: AvatarPartsManifest, avatar: AvatarLoadout): string {
  const layers = AvatarPartsManager.getLayerPreviewPaths(manifest, avatar);
  return `
    <div class="avatar-preview-stage" style="--avatar-accent:${AvatarPartsManager.getPaletteColor(manifest, avatar.paletteId)}">
      <div class="avatar-preview-glow"></div>
      <div class="avatar-preview-shadow"></div>
      ${layers.map((src) => `<img src="${src}" />`).join('')}
    </div>
  `;
}

export function isUiBlockingGameInput(): boolean { return menuOpen || dialogueOpen; }

export function setInteractionPrompt(text: string | null): void {
  const element = document.querySelector<HTMLDivElement>('#interaction-prompt');
  if (!element) return;
  element.textContent = text ?? '';
  element.classList.toggle('hidden', !text);
}

export function setDebugCoordinates(x: number, y: number, mapId?: string): void {
  const el = document.querySelector<HTMLDivElement>('#debug-coordinates');
  if (!el) return;
  el.innerHTML = `
    <div><b>Map:</b> ${mapId ?? '-'}</div>
    <div><b>Feet X:</b> ${Math.round(x)}</div>
    <div><b>Feet Y:</b> ${Math.round(y)}</div>
    <div><b>Tile X:</b> ${Math.floor(x / 16)}</div>
    <div><b>Tile Y:</b> ${Math.floor(y / 16)}</div>
  `;
}

export function setCurrentMap(id: MapId): void {
  const element = document.querySelector('#hud-map-name');
  if (element) element.textContent = maps[id]?.name ?? id;
}

export function showLogin(): void {
  root.innerHTML = `
    <div class="panel login-panel">
      <h1>CardWorld</h1>
      <p>Login with Discord to link your bot inventory and enter the social hub.</p>
      <button id="login-btn">Login with Discord</button>
      <p class="small">Dev: open with <code>?devUserId=123</code></p>
    </div>
  `;
  root.querySelector('#login-btn')?.addEventListener('click', () => { window.location.href = discordLoginUrl(); });
}

export async function showAvatarCreator(me: MeResponse, onComplete: (profile: GameProfile) => void): Promise<void> {
  const manifest = await AvatarPartsManager.loadManifest();
  let avatar = AvatarPartsManager.normalize(me.profile?.avatar ?? null);
  let creatorTab: AvatarTab = 'hair';

  root.innerHTML = `
    <div class="panel avatar-creator-panel original-creator-panel">
      <div class="avatar-creator-header">
        <div><h2>Create Avatar</h2><p class="small">Choose layered spritesheet parts for your visual avatar.</p></div>
        <button id="save-avatar">Enter Social Hub</button>
      </div>
      <div class="avatar-creator-body">
        <div class="avatar-preview-column">
          <div id="avatar-preview"></div>
          <label class="avatar-name-label">Display name</label>
          <input id="display-name" value="${esc(me.displayName)}" />
        </div>
        <div class="avatar-options-column">
          <div class="avatar-tabs">
            <button data-tab="hair">Hair</button>
            <button data-tab="outfits">Outfit</button>
            <button data-tab="bottoms">Bottom</button>
            <button data-tab="accessories">Accessory</button>
            <button data-tab="palettes">Palette</button>
          </div>
          <div id="avatar-options" class="avatar-options-grid"></div>
        </div>
      </div>
    </div>
  `;

  const preview = root.querySelector<HTMLDivElement>('#avatar-preview')!;
  const options = root.querySelector<HTMLDivElement>('#avatar-options')!;
  const save = root.querySelector<HTMLButtonElement>('#save-avatar')!;
  const nameInput = root.querySelector<HTMLInputElement>('#display-name')!;
  const tabButtons = [...root.querySelectorAll<HTMLButtonElement>('.avatar-tabs button')];

  const drawPreview = () => { preview.innerHTML = avatarPreviewHtml(manifest, avatar); };

  const drawOptions = () => {
    tabButtons.forEach((button) => button.classList.toggle('active', button.dataset.tab === creatorTab));
    if (creatorTab === 'palettes') {
      options.innerHTML = manifest.palettes.map((palette) => `
        <button class="avatar-option palette-option ${avatar.paletteId === palette.id ? 'selected' : ''}" data-id="${palette.id}">
          <span class="palette-swatch" style="background:${palette.primary}"></span><span>${esc(palette.name)}</span>
        </button>`).join('');
    } else {
      const parts = creatorTab === 'hair' ? manifest.hair : creatorTab === 'outfits' ? manifest.outfits : creatorTab === 'bottoms' ? manifest.bottoms : manifest.accessories;
      const selected = creatorTab === 'hair' ? avatar.hairId : creatorTab === 'outfits' ? avatar.outfitId : creatorTab === 'bottoms' ? avatar.bottomId : avatar.accessoryIds[0] ?? 'none';
      options.innerHTML = parts.map((part) => `
        <button class="avatar-option ${selected === part.id ? 'selected' : ''}" data-id="${part.id}">
          <img src="${part.previewPath}" /><span>${esc(part.name)}</span>
        </button>`).join('');
    }
    options.querySelectorAll<HTMLButtonElement>('.avatar-option').forEach((button) => {
      button.addEventListener('click', () => {
        const id = button.dataset.id ?? '';
        if (creatorTab === 'hair') avatar = { ...avatar, hairId: id };
        if (creatorTab === 'outfits') avatar = { ...avatar, outfitId: id };
        if (creatorTab === 'bottoms') avatar = { ...avatar, bottomId: id };
        if (creatorTab === 'accessories') avatar = { ...avatar, accessoryIds: [id] };
        if (creatorTab === 'palettes') avatar = { ...avatar, paletteId: id };
        drawPreview();
        drawOptions();
      });
    });
  };

  tabButtons.forEach((button) => button.addEventListener('click', () => { creatorTab = button.dataset.tab as AvatarTab; drawOptions(); }));
  save.addEventListener('click', async () => {
    const displayName = nameInput.value.trim() || me.displayName;
    const profile = ProfileManager.normalize(await createOrUpdateProfile({ displayName, avatar }));
    onComplete(profile);
  });

  drawPreview();
  drawOptions();
}

export function showHud(profile: GameProfile): void {
  profileState = ProfileManager.normalize(profile);
  root.innerHTML = `
    <div class="panel hud">
      <div><span class="badge" id="hud-map-name">${esc(maps[profile.currentMapId as MapId]?.name ?? 'Town Square')}</span></div>
      <h3>${esc(profile.displayName)}</h3>
      <p class="small">WASD/Arrows: Move ・ Shift: Run</p>
      <p class="small">I: Menu ・ E: Interact</p>
      <div id="interaction-prompt" class="interaction-prompt hidden"></div>
    </div>
    <div id="debug-coordinates" class="panel debug-coordinates"><div><b>Map:</b> -</div><div><b>Feet X:</b> -</div><div><b>Feet Y:</b> -</div></div>
    <div id="main-menu" class="panel main-menu hidden"></div>
    <div id="dialogue-box" class="panel dialogue-box hidden"></div>
  `;
}

export async function toggleMainMenu(): Promise<void> {
  if (dialogueOpen) return;
  menuOpen = !menuOpen;
  const panel = document.querySelector<HTMLDivElement>('#main-menu')!;
  panel.classList.toggle('hidden', !menuOpen);
  if (menuOpen) await renderMenu(activeTab);
}

function closeMenu(): void { menuOpen = false; document.querySelector('#main-menu')?.classList.add('hidden'); }

async function renderMenu(tab: MainTab): Promise<void> {
  activeTab = tab;
  const panel = document.querySelector<HTMLDivElement>('#main-menu')!;
  panel.innerHTML = `
    <div class="main-menu-header"><h2>Menu</h2><button id="menu-close" class="secondary">Close</button></div>
    <div class="menu-tabs">
      <button data-tab="binder">Book Binder</button><button data-tab="quests">Quests</button><button data-tab="items">Items</button><button data-tab="avatar">Avatar</button><button data-tab="system">System</button>
    </div>
    <div id="menu-content" class="menu-content"></div>
  `;
  panel.querySelector('#menu-close')?.addEventListener('click', closeMenu);
  panel.querySelectorAll<HTMLButtonElement>('.menu-tabs button').forEach((button) => {
    button.classList.toggle('active', button.dataset.tab === tab);
    button.onclick = () => void renderMenu(button.dataset.tab as MainTab);
  });
  const content = panel.querySelector<HTMLElement>('#menu-content')!;
  if (tab === 'binder') renderBinder(content, await getInventory());
  if (tab === 'quests') renderQuests(content);
  if (tab === 'items') renderItems(content);
  if (tab === 'avatar') renderAvatarMenu(content);
  if (tab === 'system') renderSystem(content);
}

function renderQuests(content: HTMLElement): void {
  const flags = profileState?.progressFlags ?? [];
  const quests = QuestManager.getQuestViewModels(flags);
  content.innerHTML = quests.map((quest) => `
    <section class="quest-block">
      <h3>${esc(quest.title)}</h3>
      <p>${esc(quest.description)}</p>
      <div class="quest-list">
        ${quest.steps.map((step) => `<div>${step.completed ? '✓' : '□'} ${esc(step.label)}</div>`).join('')}
      </div>
      <p>${esc(quest.completed ? quest.completeMessage ?? 'Complete.' : quest.incompleteMessage ?? 'In progress.')}</p>
    </section>
  `).join('') || '<p class="small">No quests yet.</p>';
}

function renderItems(content: HTMLElement): void {
  const profile = profileState;
  content.innerHTML = `
    <h3>Items</h3><p><b>Arcade Coins:</b> ${profile?.currencies.arcadeCoins ?? 0}</p><h4>Key Items</h4>
    ${profile?.keyItems.length ? `<ul>${profile.keyItems.map((item) => `<li>${esc(item.replaceAll('_', ' '))}</li>`).join('')}</ul>` : '<p class="small">No key items yet.</p>'}
  `;
}

function renderAvatarMenu(content: HTMLElement): void {
  const avatar = profileState?.avatar;
  content.innerHTML = `<h3>Avatar</h3><p class="small">Wardrobe editing will be connected later through AvatarPartsManager.</p>${avatar ? `<ul><li>Hair: ${esc(avatar.hairId)}</li><li>Outfit: ${esc(avatar.outfitId)}</li><li>Bottom: ${esc(avatar.bottomId)}</li><li>Accessory: ${esc(avatar.accessoryIds.join(', '))}</li><li>Palette: ${esc(avatar.paletteId)}</li></ul>` : ''}`;
}

function renderSystem(content: HTMLElement): void {
  content.innerHTML = '<h3>System</h3><button id="logout">Logout</button>';
  content.querySelector('#logout')!.addEventListener('click', () => { clearToken(); window.location.reload(); });
}

function renderBinder(content: HTMLElement, cards: CardStack[]): void {
  let page = 0;
  content.innerHTML = `
    <div class="binder-controls in-menu">
      <input id="s" placeholder="Search card name..." />
      <select id="r">${RARITIES.map((rarity) => `<option value="${rarity}">${rarity === 'ALL' ? 'All rarities' : rarity}</option>`).join('')}</select>
      <select id="co">${COLORS.map((color) => `<option value="${color}">${color === 'all' ? 'All colors' : color}</option>`).join('')}</select>
      <select id="sort"><option value="rarity">Rarity</option><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="amount">Amount</option><option value="color">Color</option><option value="name">Name</option></select>
      <label class="binder-check"><input id="multi" type="checkbox" /> 2+ copies</label>
      <label class="binder-check"><input id="locked" type="checkbox" checked /> show locked</label>
    </div>
    <div id="sum" class="binder-summary"></div><div id="grid" class="binder-grid menu-binder-grid"></div>
    <div class="binder-pagination"><button id="prev" class="secondary">◀ Prev</button><span id="pg" class="small"></span><button id="next" class="secondary">Next ▶</button></div>
  `;
  const search = content.querySelector<HTMLInputElement>('#s')!;
  const rarity = content.querySelector<HTMLSelectElement>('#r')!;
  const colorFilter = content.querySelector<HTMLSelectElement>('#co')!;
  const sort = content.querySelector<HTMLSelectElement>('#sort')!;
  const multi = content.querySelector<HTMLInputElement>('#multi')!;
  const locked = content.querySelector<HTMLInputElement>('#locked')!;
  const grid = content.querySelector<HTMLDivElement>('#grid')!;
  const summary = content.querySelector<HTMLElement>('#sum')!;
  const pageLabel = content.querySelector<HTMLElement>('#pg')!;
  const prev = content.querySelector<HTMLButtonElement>('#prev')!;
  const next = content.querySelector<HTMLButtonElement>('#next')!;

  const draw = () => {
    const result = CardManager.filterAndSort(cards, { query: search.value, rarity: rarity.value, color: colorFilter.value as 'all' | CardColor, sort: sort.value, multiOnly: multi.checked, showLocked: locked.checked });
    const paged = CardManager.paginate(result, page, PAGE_SIZE);
    page = paged.page;
    summary.innerHTML = `Showing <b>${result.length}</b> stacks / <b>${result.reduce((sum, card) => sum + card.count, 0)}</b> cards`;
    pageLabel.textContent = `Page ${page + 1} / ${paged.pages}`;
    prev.disabled = page <= 0;
    next.disabled = page >= paged.pages - 1;
    grid.innerHTML = paged.slice.map((card) => `
      <button class="binder-card"><div class="binder-card-frame"><img src="${CardManager.cardImageUrl(card, IMAGE_BASE)}" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'binder-card-missing',textContent:'No image'}))" /></div><div class="binder-card-rarity">[${esc(card.rarity)}]</div><div class="binder-card-name">${esc(card.name)}</div><div class="binder-card-footer"><span>x${card.count}</span><span>${CardManager.cardColor(card)}</span><span>${card.locked ? '🔒' : ''}</span></div></button>
    `).join('') || '<p>No cards match.</p>';
  };
  const reset = () => { page = 0; draw(); };
  [search, rarity, colorFilter, sort, multi, locked].forEach((el) => el.addEventListener('input', reset));
  [rarity, colorFilter, sort, multi, locked].forEach((el) => el.addEventListener('change', reset));
  prev.onclick = () => { page -= 1; draw(); grid.scrollTo({ top: 0, behavior: 'smooth' }); };
  next.onclick = () => { page += 1; draw(); grid.scrollTo({ top: 0, behavior: 'smooth' }); };
  draw();
}

export async function handleNpcInteraction(npc: NpcDef): Promise<void> {
  if (!profileState || dialogueOpen) return;
  const result = DialogueManager.getNpcDialogue(npc, { flags: profileState.progressFlags, keyItems: profileState.keyItems });
  showDialogue(npc.name, result.lines, async () => {
    profileState = await ProfileManager.applyProgress(result.patch);
    if (menuOpen) await renderMenu(activeTab);
  });
}

function showDialogue(name: string, lines: string[], done: () => void | Promise<void>): void {
  dialogueOpen = true;
  let lineIndex = 0;
  let charIndex = 0;
  let typing = false;
  let timer: number | null = null;
  const box = document.querySelector<HTMLDivElement>('#dialogue-box')!;
  const clear = () => { if (timer !== null) { window.clearInterval(timer); timer = null; } };
  const render = (text: string) => {
    box.classList.remove('hidden');
    box.innerHTML = `<h3>${esc(name)}</h3><p class="dialogue-text">${esc(text)}<span class="dialogue-cursor">▾</span></p><p class="small">Press E / Enter / Space</p><button id="dn">${lineIndex < lines.length - 1 ? 'Next' : 'Done'}</button>`;
    box.querySelector('#dn')?.addEventListener('click', () => activeDialogueAdvance?.());
  };
  const start = () => {
    clear(); charIndex = 0; typing = true; render('');
    timer = window.setInterval(() => {
      charIndex += 1; render(lines[lineIndex].slice(0, charIndex));
      if (charIndex >= lines[lineIndex].length) { clear(); typing = false; }
    }, 24);
  };
  const finish = () => { clear(); typing = false; charIndex = lines[lineIndex].length; render(lines[lineIndex]); };
  const close = async () => { clear(); activeDialogueAdvance = null; dialogueOpen = false; box.classList.add('hidden'); await done(); };
  activeDialogueAdvance = () => {
    if (typing) { finish(); return; }
    if (lineIndex < lines.length - 1) { lineIndex += 1; start(); return; }
    void close();
  };
  start();
}

window.addEventListener('keydown', (event) => {
  if (!dialogueOpen) return;
  const key = event.key.toLowerCase();
  if (key === 'e' || key === 'enter' || key === ' ') {
    event.preventDefault();
    activeDialogueAdvance?.();
  }
});
