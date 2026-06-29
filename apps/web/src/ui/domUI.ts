import { clearToken, createOrUpdateProfile, discordLoginUrl, getInventory, updateProgress } from '../net/api';
import { maps, questComplete, type MapId, type NpcDef } from '../data/world';
import type {
  AvatarLoadout,
  AvatarPartsManifest,
  CardColor,
  CardStack,
  GameProfile,
  MeResponse,
  ProgressPatch
} from '../types/shared';
import { normalizeAvatarLoadout, normalizeProfile } from '../types/shared';

const root = document.querySelector<HTMLDivElement>('#ui-root');
if (!root) throw new Error('Missing #ui-root');

const IMAGE_BASE = (import.meta.env.VITE_IMAGE_BASE ?? 'http://152.69.195.48/images').replace(/\/$/, '');
const AVATAR_MANIFEST_URL = '/assets/avatar/manifests/avatar-parts.json';
const PAGE_SIZE = 24;

const RARITY_ORDER: Record<string, number> = {
  XMAS: 1, VAL: 2, EAS: 3, C: 4, U: 5, R: 6, S: 7, RR: 8, OC: 9, SR: 10,
  OSR: 11, COL: 12, P: 13, SP: 14, UP: 15, SY: 16, UR: 17, OUR: 18, HR: 19,
  BDAY: 20, SEC: 21, ORI: 22, EV: 23
};

const COLORS: Array<'all' | CardColor> = [
  'all', 'white', 'green', 'red', 'blue', 'purple', 'yellow', 'grey',
  'support', 'mixed', 'typo', 'none'
];

const COLOR_ORDER: Record<CardColor, number> = {
  white: 1, green: 2, red: 3, blue: 4, purple: 5, yellow: 6, grey: 7,
  support: 8, mixed: 9, typo: 10, none: 11
};

const RARITIES = [
  'ALL', 'XMAS', 'VAL', 'EAS', 'C', 'U', 'R', 'S', 'RR', 'OC', 'SR', 'COL',
  'OSR', 'P', 'SP', 'UP', 'SY', 'UR', 'OUR', 'HR', 'BDAY', 'SEC', 'ORI', 'EV'
];

type MainTab = 'binder' | 'quests' | 'items' | 'avatar' | 'system';
type AvatarTab = 'hair' | 'outfits' | 'bottoms' | 'accessories' | 'palettes';

let profileState: GameProfile | null = null;
let menuOpen = false;
let dialogueOpen = false;
let activeTab: MainTab = 'binder';
let activeDialogueAdvance: (() => void) | null = null;

function esc(value: string): string {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function cardColor(card: CardStack): CardColor {
  return card.color ?? 'none';
}

function cardImageUrl(card: CardStack): string {
  return `${IMAGE_BASE}/${encodeURIComponent(card.rarity)}/${encodeURIComponent(card.name)}.png`;
}

function rarityRank(rarity: string): number {
  return RARITY_ORDER[String(rarity).toUpperCase()] ?? 0;
}

function timeValue(value?: string): number {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : 0;
}

async function loadAvatarManifest(): Promise<AvatarPartsManifest> {
  const response = await fetch(AVATAR_MANIFEST_URL);
  if (!response.ok) throw new Error('Failed to load avatar manifest');
  return response.json() as Promise<AvatarPartsManifest>;
}

function previewPath(manifest: AvatarPartsManifest, layer: AvatarTab, id: string): string | null {
  if (layer === 'hair') return manifest.hair.find((part) => part.id === id)?.previewPath ?? null;
  if (layer === 'outfits') return manifest.outfits.find((part) => part.id === id)?.previewPath ?? null;
  if (layer === 'bottoms') return manifest.bottoms.find((part) => part.id === id)?.previewPath ?? null;
  if (layer === 'accessories') return manifest.accessories.find((part) => part.id === id)?.previewPath ?? null;
  return null;
}

function paletteColor(manifest: AvatarPartsManifest, paletteId: string): string {
  return manifest.palettes.find((palette) => palette.id === paletteId)?.primary ?? '#5fd8ff';
}

function avatarPreviewHtml(manifest: AvatarPartsManifest, avatar: AvatarLoadout): string {
  const body = manifest.bodies.find((part) => part.id === avatar.bodyId)?.previewPath;
  const face = manifest.faces.find((part) => part.id === avatar.faceId)?.previewPath;
  const bottom = previewPath(manifest, 'bottoms', avatar.bottomId);
  const hair = previewPath(manifest, 'hair', avatar.hairId);
  const outfit = previewPath(manifest, 'outfits', avatar.outfitId);
  const accessories = avatar.accessoryIds
    .filter((id) => id !== 'none')
    .map((id) => previewPath(manifest, 'accessories', id))
    .filter(Boolean) as string[];

  const layers = [body, face, bottom, hair, outfit, ...accessories].filter(Boolean) as string[];

  return `
    <div class="avatar-preview-stage" style="--avatar-accent:${paletteColor(manifest, avatar.paletteId)}">
      <div class="avatar-preview-glow"></div>
      <div class="avatar-preview-shadow"></div>
      ${layers.map((src) => `<img src="${src}" />`).join('')}
    </div>
  `;
}

export function isUiBlockingGameInput(): boolean {
  return menuOpen || dialogueOpen;
}

export function setInteractionPrompt(text: string | null): void {
  const element = document.querySelector<HTMLDivElement>('#interaction-prompt');
  if (!element) return;
  element.textContent = text ?? '';
  element.classList.toggle('hidden', !text);
}
export function setDebugCoordinates(x: number, y: number, mapId?: string): void {
  const el = document.querySelector<HTMLDivElement>('#debug-coordinates');
  if (!el) return;

  const roundedX = Math.round(x);
  const roundedY = Math.round(y);

  el.innerHTML = `
    <div><b>Map:</b> ${mapId ?? '-'}</div>
    <div><b>Feet X:</b> ${roundedX}</div>
    <div><b>Feet Y:</b> ${roundedY}</div>
  `;
}
export function setCurrentMap(id: MapId): void {
  const element = document.querySelector('#hud-map-name');
  if (element) element.textContent = (maps as any)[id]?.name ?? id;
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

  root.querySelector('#login-btn')?.addEventListener('click', () => {
    window.location.href = discordLoginUrl();
  });
}

export async function showAvatarCreator(me: MeResponse, onComplete: (profile: GameProfile) => void): Promise<void> {
  const manifest = await loadAvatarManifest();
  let avatar = normalizeAvatarLoadout(me.profile?.avatar ?? null);
  let creatorTab: AvatarTab = 'hair';

  root.innerHTML = `
    <div class="panel avatar-creator-panel original-creator-panel">
      <div class="avatar-creator-header">
        <div>
          <h2>Create Avatar</h2>
          <p class="small">Choose layered spritesheet parts for your visual avatar.</p>
        </div>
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

  const drawPreview = () => {
    preview.innerHTML = avatarPreviewHtml(manifest, avatar);
  };

  const drawOptions = () => {
    tabButtons.forEach((button) => {
      button.classList.toggle('active', button.dataset.tab === creatorTab);
    });

    if (creatorTab === 'palettes') {
      options.innerHTML = manifest.palettes.map((palette) => `
        <button class="avatar-option palette-option ${avatar.paletteId === palette.id ? 'selected' : ''}" data-id="${palette.id}">
          <span class="palette-swatch" style="background:${palette.primary}"></span>
          <span>${esc(palette.name)}</span>
        </button>
      `).join('');
    } else {
      const parts = creatorTab === 'hair'
        ? manifest.hair
        : creatorTab === 'outfits'
          ? manifest.outfits
          : creatorTab === 'bottoms'
            ? manifest.bottoms
            : manifest.accessories;

      const selected = creatorTab === 'hair'
        ? avatar.hairId
        : creatorTab === 'outfits'
          ? avatar.outfitId
          : creatorTab === 'bottoms'
            ? avatar.bottomId
            : avatar.accessoryIds[0] ?? 'none';

      options.innerHTML = parts.map((part) => `
        <button class="avatar-option ${selected === part.id ? 'selected' : ''}" data-id="${part.id}">
          <img src="${part.previewPath}" />
          <span>${esc(part.name)}</span>
        </button>
      `).join('');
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

  tabButtons.forEach((button) => {
    button.addEventListener('click', () => {
      creatorTab = button.dataset.tab as AvatarTab;
      drawOptions();
    });
  });

  save.addEventListener('click', async () => {
    const displayName = nameInput.value.trim() || me.displayName;
    const profile = normalizeProfile(await createOrUpdateProfile({ displayName, avatar }));
    onComplete(profile);
  });

  drawPreview();
  drawOptions();
}

export function showHud(profile: GameProfile): void {
  profileState = normalizeProfile(profile);

root.innerHTML = `
  <div class="panel hud">
    <div><span class="badge" id="hud-map-name">${esc((maps as any)[profile.currentMapId]?.name ?? 'Town Square')}</span></div>
    <h3>${esc(profile.displayName)}</h3>
    <p class="small">WASD/Arrows: Move ・ Shift: Run</p>
    <p class="small">I: Menu ・ E: Interact</p>
    <div id="interaction-prompt" class="interaction-prompt hidden"></div>
  </div>

  <div id="debug-coordinates" class="panel debug-coordinates">
    <div><b>Map:</b> -</div>
    <div><b>Feet X:</b> -</div>
    <div><b>Feet Y:</b> -</div>
  </div>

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

function closeMenu(): void {
  menuOpen = false;
  document.querySelector('#main-menu')?.classList.add('hidden');
}

async function renderMenu(tab: MainTab): Promise<void> {
  activeTab = tab;
  const panel = document.querySelector<HTMLDivElement>('#main-menu')!;

  panel.innerHTML = `
    <div class="main-menu-header">
      <h2>Menu</h2>
      <button id="menu-close" class="secondary">Close</button>
    </div>
    <div class="menu-tabs">
      <button data-tab="binder">Book Binder</button>
      <button data-tab="quests">Quests</button>
      <button data-tab="items">Items</button>
      <button data-tab="avatar">Avatar</button>
      <button data-tab="system">System</button>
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
  content.innerHTML = `
    <h3>Town Facility Tour</h3>
    <p>Visit each facility and speak to the guide.</p>
    <div class="quest-list">
      <div>${flags.includes('learned_card_shop') ? '✓' : '□'} Card Shop - Fubuki</div>
      <div>${flags.includes('learned_arcade') ? '✓' : '□'} Arcade - Pekora</div>
      <div>${flags.includes('learned_furniture_shop') ? '✓' : '□'} Furniture Shop - Raden</div>
      <div>${flags.includes('learned_armor_shop') ? '✓' : '□'} Armor Shop - Noel</div>
    </div>
    <p>${questComplete(flags) ? 'Return to A-chan in Town Square.' : 'Keep exploring the town.'}</p>
  `;
}

function renderItems(content: HTMLElement): void {
  const profile = profileState;
  content.innerHTML = `
    <h3>Items</h3>
    <p><b>Arcade Coins:</b> ${profile?.currencies.arcadeCoins ?? 0}</p>
    <h4>Key Items</h4>
    ${profile?.keyItems.length
      ? `<ul>${profile.keyItems.map((item) => `<li>${esc(item.replaceAll('_', ' '))}</li>`).join('')}</ul>`
      : '<p class="small">No key items yet.</p>'}
  `;
}

function renderAvatarMenu(content: HTMLElement): void {
  const avatar = profileState?.avatar;
  content.innerHTML = `
    <h3>Avatar</h3>
    <p class="small">Wardrobe editing will be connected later.</p>
    ${avatar ? `
      <ul>
        <li>Hair: ${esc(avatar.hairId)}</li>
        <li>Outfit: ${esc(avatar.outfitId)}</li>
        <li>Bottom: ${esc(avatar.bottomId)}</li>
        <li>Accessory: ${esc(avatar.accessoryIds.join(', '))}</li>
        <li>Palette: ${esc(avatar.paletteId)}</li>
      </ul>
    ` : ''}
  `;
}

function renderSystem(content: HTMLElement): void {
  content.innerHTML = '<h3>System</h3><button id="logout">Logout</button>';
  content.querySelector('#logout')!.addEventListener('click', () => {
    clearToken();
    window.location.reload();
  });
}

function renderBinder(content: HTMLElement, cards: CardStack[]): void {
  let page = 0;

  content.innerHTML = `
    <div class="binder-controls in-menu">
      <input id="s" placeholder="Search card name..." />
      <select id="r">${RARITIES.map((rarity) => `<option value="${rarity}">${rarity === 'ALL' ? 'All rarities' : rarity}</option>`).join('')}</select>
      <select id="co">${COLORS.map((color) => `<option value="${color}">${color === 'all' ? 'All colors' : color}</option>`).join('')}</select>
      <select id="sort">
        <option value="rarity">Rarity</option>
        <option value="newest">Newest</option>
        <option value="oldest">Oldest</option>
        <option value="amount">Amount</option>
        <option value="color">Color</option>
        <option value="name">Name</option>
      </select>
      <label class="binder-check"><input id="multi" type="checkbox" /> 2+ copies</label>
      <label class="binder-check"><input id="locked" type="checkbox" checked /> show locked</label>
    </div>
    <div id="sum" class="binder-summary"></div>
    <div id="grid" class="binder-grid menu-binder-grid"></div>
    <div class="binder-pagination">
      <button id="prev" class="secondary">◀ Prev</button>
      <span id="pg" class="small"></span>
      <button id="next" class="secondary">Next ▶</button>
    </div>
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

  const getFiltered = () => {
    const query = search.value.toLowerCase().trim();
    const result = cards
      .filter((card) => card.count > 0)
      .filter((card) => !query || card.name.toLowerCase().includes(query))
      .filter((card) => rarity.value === 'ALL' || card.rarity === rarity.value)
      .filter((card) => colorFilter.value === 'all' || cardColor(card) === colorFilter.value)
      .filter((card) => !multi.checked || card.count >= 2)
      .filter((card) => locked.checked || !card.locked);

    result.sort((a, b) => {
      if (sort.value === 'newest') return timeValue(b.lastAcquiredAt) - timeValue(a.lastAcquiredAt);
      if (sort.value === 'oldest') return timeValue(a.firstAcquiredAt) - timeValue(b.firstAcquiredAt);
      if (sort.value === 'amount') return b.count - a.count;
      if (sort.value === 'color') return COLOR_ORDER[cardColor(a)] - COLOR_ORDER[cardColor(b)];
      if (sort.value === 'name') return a.name.localeCompare(b.name);
      return rarityRank(b.rarity) - rarityRank(a.rarity) || a.name.localeCompare(b.name);
    });

    return result;
  };

  const draw = () => {
    const result = getFiltered();
    const pages = Math.max(1, Math.ceil(result.length / PAGE_SIZE));
    page = Math.max(0, Math.min(page, pages - 1));
    const slice = result.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);

    summary.innerHTML = `Showing <b>${result.length}</b> stacks / <b>${result.reduce((sum, card) => sum + card.count, 0)}</b> cards`;
    pageLabel.textContent = `Page ${page + 1} / ${pages}`;
    prev.disabled = page <= 0;
    next.disabled = page >= pages - 1;

    grid.innerHTML = slice.map((card) => `
      <button class="binder-card">
        <div class="binder-card-frame">
          <img src="${cardImageUrl(card)}" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'binder-card-missing',textContent:'No image'}))" />
        </div>
        <div class="binder-card-rarity">[${esc(card.rarity)}]</div>
        <div class="binder-card-name">${esc(card.name)}</div>
        <div class="binder-card-footer">
          <span>x${card.count}</span>
          <span>${cardColor(card)}</span>
          <span>${card.locked ? '🔒' : ''}</span>
        </div>
      </button>
    `).join('') || '<p>No cards match.</p>';
  };

  const reset = () => { page = 0; draw(); };
  [search, rarity, colorFilter, sort, multi, locked].forEach((element) => element.addEventListener('input', reset));
  [rarity, colorFilter, sort, multi, locked].forEach((element) => element.addEventListener('change', reset));

  prev.onclick = () => { page -= 1; draw(); grid.scrollTo({ top: 0, behavior: 'smooth' }); };
  next.onclick = () => { page += 1; draw(); grid.scrollTo({ top: 0, behavior: 'smooth' }); };

  draw();
}

export async function handleNpcInteraction(npc: NpcDef): Promise<void> {
  if (!profileState || dialogueOpen) return;

  const flags = profileState.progressFlags;
  let lines: string[] = [];
  let patch: ProgressPatch = { addFlags: [npc.flag] };

  if (npc.id === 'achan') {
    if (!flags.includes('talked_to_achan_intro')) {
      lines = ['Welcome to Town Square!', 'Visit the Card Shop, Arcade, Furniture Shop, and Armor Shop.', 'The guides inside each facility will explain what you can do there.'];
    } else if (questComplete(flags) && !profileState.keyItems.includes('hq_recommendation_letter')) {
      lines = ['You visited all of the town facilities. Excellent work!', 'Please take this HQ Recommendation Letter.'];
      patch = { addFlags: ['completed_town_tour'], addKeyItems: ['hq_recommendation_letter'] };
    } else {
      lines = [questComplete(flags) ? 'You have completed the town tour.' : 'Keep visiting the facilities around Town Square.'];
    }
  }

  if (npc.id === 'pekora') {
    lines = ['Welcome to the Arcade, peko!', 'Take these starter arcade coins for when the machines are ready.'];
    patch = flags.includes('received_arcade_starter_coins')
      ? { addFlags: ['learned_arcade'] }
      : { addFlags: ['learned_arcade', 'received_arcade_starter_coins'], currenciesDelta: { arcadeCoins: 1000 } };
  }

  if (npc.id === 'raden') lines = ['Welcome to the Furniture Shop.', 'Once HQ opens, you will buy furniture and decorate your interior here.'];
  if (npc.id === 'noel') lines = ['Welcome to the Armor Shop.', 'Armor will help you prepare for expeditions and tougher battles.'];
  if (npc.id === 'fubuki') lines = ['Welcome to the Card Shop!', 'You will be able to open packs here just like in the Discord bot.'];

  showDialogue(npc.name, lines, async () => {
    profileState = normalizeProfile(await updateProgress(patch));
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
    box.innerHTML = `
      <h3>${esc(name)}</h3>
      <p class="dialogue-text">${esc(text)}<span class="dialogue-cursor">▾</span></p>
      <p class="small">Press E / Enter / Space</p>
      <button id="dn">${lineIndex < lines.length - 1 ? 'Next' : 'Done'}</button>
    `;
    box.querySelector('#dn')?.addEventListener('click', () => activeDialogueAdvance?.());
  };

  const start = () => {
    clear();
    charIndex = 0;
    typing = true;
    render('');
    timer = window.setInterval(() => {
      charIndex += 1;
      render(lines[lineIndex].slice(0, charIndex));
      if (charIndex >= lines[lineIndex].length) {
        clear();
        typing = false;
      }
    }, 24);
  };

  const finish = () => {
    clear();
    typing = false;
    charIndex = lines[lineIndex].length;
    render(lines[lineIndex]);
  };

  const close = async () => {
    clear();
    activeDialogueAdvance = null;
    dialogueOpen = false;
    box.classList.add('hidden');
    await done();
  };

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
