import { clearToken, createOrUpdateProfile, discordLoginUrl, getInventory } from '../net/api';
import { maps, type MapId, type NpcDef } from '../data/world';
import type { AvatarLoadout, AvatarPartsManifest, CardColor, CardStack, GameProfile, MeResponse, PlacedFurniture } from '../types/shared';
import { AvatarPartsManager } from '../avatar/AvatarPartsManager';
import { CardManager } from '../cards/CardManager';
import { COLORS, RARITIES } from '../cards/cardConstants';
import { CurrencyManager } from '../economy/CurrencyManager';
import { FurnitureManager } from '../hq/managers/FurnitureManager';
import { FurnitureShopManager } from '../hq/managers/FurnitureShopManager';
import { DialogueManager } from '../world/managers/DialogueManager';
import { QuestManager } from '../world/managers/QuestManager';
import { ProfileManager } from '../profile/ProfileManager';

const root=document.querySelector<HTMLDivElement>('#ui-root'); if(!root)throw new Error('Missing #ui-root');
const IMAGE_BASE=(import.meta.env.VITE_IMAGE_BASE??'http://152.69.195.48/images').replace(/\/$/,''); const PAGE_SIZE=24;
type MainTab='binder'|'quests'|'items'|'avatar'|'hq'|'system'; type AvatarTab='hair'|'outfits'|'bottoms'|'accessories'|'palettes';
let profileState:GameProfile|null=null; let menuOpen=false; let dialogueOpen=false; let activeTab:MainTab='binder'; let activeDialogueAdvance:(()=>void)|null=null;
function esc(v:string){return String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;')}
function emitProfileUpdated(){window.dispatchEvent(new CustomEvent('cardworld:profile-updated',{detail:{profile:profileState}}));}
export function isUiBlockingGameInput(){return menuOpen||dialogueOpen||Boolean(document.querySelector('#furniture-shop-panel:not(.hidden)'));}
export function setInteractionPrompt(text:string|null){const e=document.querySelector<HTMLDivElement>('#interaction-prompt'); if(!e)return; e.textContent=text??''; e.classList.toggle('hidden',!text)}
export function setDebugCoordinates(x:number,y:number,mapId?:string){const e=document.querySelector<HTMLDivElement>('#debug-coordinates'); if(!e)return; e.innerHTML=`<div><b>Map:</b> ${mapId??'-'}</div><div><b>Feet X:</b> ${Math.round(x)}</div><div><b>Feet Y:</b> ${Math.round(y)}</div><div><b>Tile X:</b> ${Math.floor(x/16)}</div><div><b>Tile Y:</b> ${Math.floor(y/16)}</div>`;}
export function setCurrentMap(id:MapId){const e=document.querySelector('#hud-map-name'); if(e)e.textContent=maps[id]?.name??id;}
export function showLogin(){root.innerHTML=`<div class="panel login-panel"><h1>CardWorld</h1><p>Login with Discord to link your bot inventory and enter the social hub.</p><button id="login-btn">Login with Discord</button><p class="small">Dev: open with <code>?devUserId=123</code></p></div>`; root.querySelector('#login-btn')?.addEventListener('click',()=>{window.location.href=discordLoginUrl();});}
function avatarPreviewHtml(m:AvatarPartsManifest,a:AvatarLoadout){const layers=AvatarPartsManager.getLayerPreviewPaths(m,a);return`<div class="avatar-preview-stage" style="--avatar-accent:${AvatarPartsManager.getPaletteColor(m,a.paletteId)}"><div class="avatar-preview-glow"></div><div class="avatar-preview-shadow"></div>${layers.map(src=>`<img src="${src}" />`).join('')}</div>`}
export async function showAvatarCreator(me:MeResponse,onComplete:(p:GameProfile)=>void){const manifest=await AvatarPartsManager.loadManifest(); let avatar=AvatarPartsManager.normalize(me.profile?.avatar??null); let creatorTab:AvatarTab='hair'; root.innerHTML=`<div class="panel avatar-creator-panel original-creator-panel"><div class="avatar-creator-header"><div><h2>Create Avatar</h2><p class="small">Choose layered spritesheet parts for your visual avatar.</p></div><button id="save-avatar">Enter Social Hub</button></div><div class="avatar-creator-body"><div class="avatar-preview-column"><div id="avatar-preview"></div><label class="avatar-name-label">Display name</label><input id="display-name" value="${esc(me.displayName)}" /></div><div class="avatar-options-column"><div class="avatar-tabs"><button data-tab="hair">Hair</button><button data-tab="outfits">Outfit</button><button data-tab="bottoms">Bottom</button><button data-tab="accessories">Accessory</button><button data-tab="palettes">Palette</button></div><div id="avatar-options" class="avatar-options-grid"></div></div></div></div>`; const preview=root.querySelector<HTMLDivElement>('#avatar-preview')!, options=root.querySelector<HTMLDivElement>('#avatar-options')!, save=root.querySelector<HTMLButtonElement>('#save-avatar')!, nameInput=root.querySelector<HTMLInputElement>('#display-name')!, tabs=[...root.querySelectorAll<HTMLButtonElement>('.avatar-tabs button')]; const drawPreview=()=>preview.innerHTML=avatarPreviewHtml(manifest,avatar); const drawOptions=()=>{tabs.forEach(b=>b.classList.toggle('active',b.dataset.tab===creatorTab)); if(creatorTab==='palettes'){options.innerHTML=manifest.palettes.map(p=>`<button class="avatar-option palette-option ${avatar.paletteId===p.id?'selected':''}" data-id="${p.id}"><span class="palette-swatch" style="background:${p.primary}"></span><span>${esc(p.name)}</span></button>`).join('');}else{const parts=creatorTab==='hair'?manifest.hair:creatorTab==='outfits'?manifest.outfits:creatorTab==='bottoms'?manifest.bottoms:manifest.accessories; const selected=creatorTab==='hair'?avatar.hairId:creatorTab==='outfits'?avatar.outfitId:creatorTab==='bottoms'?avatar.bottomId:avatar.accessoryIds[0]??'none'; options.innerHTML=parts.map(p=>`<button class="avatar-option ${selected===p.id?'selected':''}" data-id="${p.id}"><img src="${p.previewPath}" /><span>${esc(p.name)}</span></button>`).join('');} options.querySelectorAll<HTMLButtonElement>('.avatar-option').forEach(b=>b.onclick=()=>{const id=b.dataset.id??''; if(creatorTab==='hair')avatar={...avatar,hairId:id}; if(creatorTab==='outfits')avatar={...avatar,outfitId:id}; if(creatorTab==='bottoms')avatar={...avatar,bottomId:id}; if(creatorTab==='accessories')avatar={...avatar,accessoryIds:[id]}; if(creatorTab==='palettes')avatar={...avatar,paletteId:id}; drawPreview();drawOptions();});}; tabs.forEach(b=>b.onclick=()=>{creatorTab=b.dataset.tab as AvatarTab; drawOptions();}); save.onclick=async()=>{profileState=ProfileManager.normalize(await createOrUpdateProfile({displayName:nameInput.value.trim()||me.displayName,avatar})); onComplete(profileState);}; drawPreview();drawOptions();}
export function showHud(profile:GameProfile){profileState=ProfileManager.normalize(profile); root.innerHTML=`<div class="panel hud"><div><span class="badge" id="hud-map-name">${esc(maps[profileState.currentMapId as MapId]?.name??'Town Square')}</span></div><h3>${esc(profileState.displayName)}</h3><p class="small">WASD/Arrows: Move ・ Shift: Run</p><p class="small">I: Menu ・ E: Interact</p><div id="interaction-prompt" class="interaction-prompt hidden"></div></div><div id="debug-coordinates" class="panel debug-coordinates"><div><b>Map:</b> -</div><div><b>Feet X:</b> -</div><div><b>Feet Y:</b> -</div></div><div id="main-menu" class="panel main-menu hidden"></div><div id="dialogue-box" class="panel dialogue-box hidden"></div><div id="furniture-shop-panel" class="panel main-menu hidden"></div>`;}
export async function toggleMainMenu(){if(dialogueOpen)return; menuOpen=!menuOpen; const p=document.querySelector<HTMLDivElement>('#main-menu')!; p.classList.toggle('hidden',!menuOpen); if(menuOpen)await renderMenu(activeTab);} function closeMenu(){menuOpen=false;document.querySelector('#main-menu')?.classList.add('hidden')}
async function renderMenu(tab:MainTab){activeTab=tab; const p=document.querySelector<HTMLDivElement>('#main-menu')!; p.innerHTML=`<div class="main-menu-header"><h2>Menu</h2><button id="menu-close" class="secondary">Close</button></div><div class="menu-tabs"><button data-tab="binder">Book Binder</button><button data-tab="quests">Quests</button><button data-tab="items">Items</button><button data-tab="avatar">Avatar</button><button data-tab="hq">HQ</button><button data-tab="system">System</button></div><div id="menu-content" class="menu-content"></div>`; p.querySelector('#menu-close')?.addEventListener('click',closeMenu); p.querySelectorAll<HTMLButtonElement>('.menu-tabs button').forEach(b=>{b.classList.toggle('active',b.dataset.tab===tab);b.onclick=()=>void renderMenu(b.dataset.tab as MainTab);}); const c=p.querySelector<HTMLElement>('#menu-content')!; if(tab==='binder')renderBinder(c,await getInventory()); if(tab==='quests')renderQuests(c); if(tab==='items')renderItems(c); if(tab==='avatar')renderAvatarMenu(c); if(tab==='hq')renderHQ(c); if(tab==='system')renderSystem(c);}
function renderQuests(c:HTMLElement){const flags=profileState?.progressFlags??[]; const qs=QuestManager.getQuestViewModels(flags); c.innerHTML=qs.map(q=>`<section class="quest-block"><h3>${esc(q.title)}</h3><p>${esc(q.description)}</p><div class="quest-list">${q.steps.map(s=>`<div>${s.completed?'✓':'□'} ${esc(s.label)}</div>`).join('')}</div><p>${esc(q.completed?q.completeMessage??'Complete.':q.incompleteMessage??'In progress.')}</p></section>`).join('')||'<p class="small">No quests yet.</p>';}
function renderItems(c:HTMLElement){const p=profileState; c.innerHTML=`<h3>Items</h3><p><b>HoloCoins:</b> ${CurrencyManager.format(p?.currencies.holoCoins??0)}</p><h4>Key Items</h4>${p?.keyItems.length?`<ul>${p.keyItems.map(i=>`<li>${esc(i.replaceAll('_',' '))}</li>`).join('')}</ul>`:'<p class="small">No key items yet.</p>'}`;}
function renderAvatarMenu(c:HTMLElement){const a=profileState?.avatar; c.innerHTML=`<h3>Avatar</h3><p class="small">Wardrobe editing is handled by AvatarPartsManager.</p>${a?`<ul><li>Hair: ${esc(a.hairId)}</li><li>Outfit: ${esc(a.outfitId)}</li><li>Bottom: ${esc(a.bottomId)}</li><li>Accessory: ${esc(a.accessoryIds.join(', '))}</li><li>Palette: ${esc(a.paletteId)}</li></ul>`:''}`;}
function renderSystem(c:HTMLElement){c.innerHTML='<h3>System</h3><button id="logout">Logout</button>'; c.querySelector('#logout')!.addEventListener('click',()=>{clearToken();window.location.reload();});}
function renderHQ(c: HTMLElement): void {
  const profile = profileState;
  if (!profile) {
    c.innerHTML = '';
    return;
  }

  c.innerHTML = `
    <h3>HQ Furniture</h3>
    <p class="small">
      Select an available furniture item to start mouse placement.
      Then move the mouse over the HQ, click to place, press R to rotate, or Esc to cancel.
    </p>
    <div class="avatar-options-grid">
      ${profile.ownedFurniture.map((stack) => {
        const furniture = FurnitureManager.getById(stack.furnitureId);
        if (!furniture) return '';

        const available = FurnitureManager.getAvailableCount(profile, stack.furnitureId);

        return `
          <button
            class="avatar-option"
            data-place="${furniture.id}"
            ${available <= 0 ? 'disabled' : ''}
          >
            <img src="${furniture.previewPath}" />
            <span>${esc(furniture.name)}</span>
            <span class="small">Available: ${available} / Owned: ${stack.count}</span>
            <span class="small">Place in: ${furniture.placement}</span>
          </button>
        `;
      }).join('') || '<p class="small">No furniture owned yet. Visit the Furniture Shop.</p>'}
    </div>
  `;

  c.querySelectorAll<HTMLButtonElement>('[data-place]').forEach((button) => {
    button.onclick = () => {
      const furnitureId = button.dataset.place;
      if (!furnitureId) return;

      closeMenu();

      // Let the menu fully close before starting placement mode.
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent('cardworld:start-placement', {
          detail: { furnitureId }
        }));
      }, 0);
    };
  });
}
function renderBinder(c:HTMLElement,cards:CardStack[]){let page=0; c.innerHTML=`<div class="binder-controls in-menu"><input id="s" placeholder="Search card name..." /><select id="r">${RARITIES.map(r=>`<option value="${r}">${r==='ALL'?'All rarities':r}</option>`).join('')}</select><select id="co">${COLORS.map(cl=>`<option value="${cl}">${cl==='all'?'All colors':cl}</option>`).join('')}</select><select id="sort"><option value="rarity">Rarity</option><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="amount">Amount</option><option value="color">Color</option><option value="name">Name</option></select><label class="binder-check"><input id="multi" type="checkbox" /> 2+ copies</label><label class="binder-check"><input id="locked" type="checkbox" checked /> show locked</label></div><div id="sum" class="binder-summary"></div><div id="grid" class="binder-grid menu-binder-grid"></div><div class="binder-pagination"><button id="prev" class="secondary">◀ Prev</button><span id="pg" class="small"></span><button id="next" class="secondary">Next ▶</button></div>`; const search=c.querySelector<HTMLInputElement>('#s')!, rarity=c.querySelector<HTMLSelectElement>('#r')!, colorFilter=c.querySelector<HTMLSelectElement>('#co')!, sort=c.querySelector<HTMLSelectElement>('#sort')!, multi=c.querySelector<HTMLInputElement>('#multi')!, locked=c.querySelector<HTMLInputElement>('#locked')!, grid=c.querySelector<HTMLDivElement>('#grid')!, summary=c.querySelector<HTMLElement>('#sum')!, pageLabel=c.querySelector<HTMLElement>('#pg')!, prev=c.querySelector<HTMLButtonElement>('#prev')!, next=c.querySelector<HTMLButtonElement>('#next')!; const draw=()=>{const result=CardManager.filterAndSort(cards,{query:search.value,rarity:rarity.value,color:colorFilter.value as 'all'|CardColor,sort:sort.value,multiOnly:multi.checked,showLocked:locked.checked}); const paged=CardManager.paginate(result,page,PAGE_SIZE); page=paged.page; summary.innerHTML=`Showing <b>${result.length}</b> stacks / <b>${result.reduce((s,card)=>s+card.count,0)}</b> cards`; pageLabel.textContent=`Page ${page+1} / ${paged.pages}`; prev.disabled=page<=0; next.disabled=page>=paged.pages-1; grid.innerHTML=paged.slice.map(card=>`<button class="binder-card"><div class="binder-card-frame"><img src="${CardManager.cardImageUrl(card,IMAGE_BASE)}" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'binder-card-missing',textContent:'No image'}))" /></div><div class="binder-card-rarity">[${esc(card.rarity)}]</div><div class="binder-card-name">${esc(card.name)}</div><div class="binder-card-footer"><span>x${card.count}</span><span>${CardManager.cardColor(card)}</span><span>${card.locked?'🔒':''}</span></div></button>`).join('')||'<p>No cards match.</p>';}; const reset=()=>{page=0;draw();}; [search,rarity,colorFilter,sort,multi,locked].forEach(e=>e.addEventListener('input',reset)); [rarity,colorFilter,sort,multi,locked].forEach(e=>e.addEventListener('change',reset)); prev.onclick=()=>{page-=1;draw();}; next.onclick=()=>{page+=1;draw();}; draw();}
function openFurnitureShop(): void {
  const panel = document.querySelector<HTMLDivElement>('#furniture-shop-panel')!;
  let category: 'all' | any = 'all';

  const draw = () => {
    const profile = profileState;
    if (!profile) return;

    const categories = ['all', ...FurnitureManager.getCategories()];
    const furnitureItems = FurnitureManager.getForCategory(category);

    panel.classList.remove('hidden');
    panel.innerHTML = `
      <div class="main-menu-header">
        <h2>Furniture Shop</h2>
        <button id="shop-close" class="secondary">Close</button>
      </div>

      <p><b>Balance:</b> ${CurrencyManager.format(profile.currencies.holoCoins)}</p>

      <div class="avatar-tabs">
        ${categories.map((item) => `
          <button data-cat="${item}" class="${category === item ? 'active' : ''}">
            ${item}
          </button>
        `).join('')}
      </div>

      <div class="avatar-options-grid furniture-shop-grid">
        ${furnitureItems.map((furniture) => {
          const owned = FurnitureManager.getOwnedCount(profile, furniture.id);
          const canBuy = FurnitureManager.canBuy(profile, furniture);
          const price = furniture.price ?? 0;

          return `
            <div class="avatar-option furniture-shop-card">
              <img src="${furniture.previewPath}" />
              <span><b>${esc(furniture.name)}</b></span>
              <span class="small">${esc(furniture.description ?? '')}</span>
              <span>Price: ${CurrencyManager.format(price)}</span>
              <span>Owned: ${owned}</span>
              <button
                class="buy-furniture-btn"
                data-buy="${furniture.id}"
                ${canBuy ? '' : 'disabled'}
              >
                Buy
              </button>
            </div>
          `;
        }).join('')}
      </div>
    `;

    panel.querySelector('#shop-close')?.addEventListener('click', () => {
      panel.classList.add('hidden');
    });

    panel.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach((button) => {
      button.onclick = () => {
        category = button.dataset.cat as any;
        draw();
      };
    });

    panel.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach((button) => {
      button.onclick = async () => {
        const profileBeforePurchase = profileState;
        if (!profileBeforePurchase) return;

        const furniture = FurnitureManager.getById(button.dataset.buy!);
        if (!furniture) return;

        const patch = FurnitureShopManager.buyPatch(profileBeforePurchase, furniture);
        if (!patch) return;

        // Prevent double-click purchasing while the request is in flight.
        button.disabled = true;
        button.textContent = 'Buying...';

        profileState = await ProfileManager.applyProgress(patch);
        emitProfileUpdated();

        // Redraw immediately with the updated balance and owned count.
        draw();
      };
    });
  };

  draw();
}
export async function handleNpcInteraction(npc:NpcDef){if(!profileState||dialogueOpen)return; const res=DialogueManager.getNpcDialogue(npc,{flags:profileState.progressFlags,keyItems:profileState.keyItems}); showDialogue(npc.name,res.lines,async()=>{profileState=await ProfileManager.applyProgress(res.patch); emitProfileUpdated();},res.choices)}
function showDialogue(name:string,lines:string[],done:()=>void|Promise<void>,choices?:import('../world/npcs/dialogueTypes').NpcDialogueChoice[]){dialogueOpen=true; let i=0,ch=0,typing=false,timer:number|null=null; const box=document.querySelector<HTMLDivElement>('#dialogue-box')!; const clear=()=>{if(timer!==null){clearInterval(timer);timer=null;}}; const render=(txt:string)=>{box.classList.remove('hidden'); const choicesHtml=(!typing&&i>=lines.length-1&&choices?.length)?`<div class="dialogue-choices">${choices.map(c=>`<button data-action="${c.action}">${esc(c.label)}</button>`).join('')}</div>`:`<button id="dn">${i<lines.length-1?'Next':'Done'}</button>`; box.innerHTML=`<h3>${esc(name)}</h3><p class="dialogue-text">${esc(txt)}<span class="dialogue-cursor">▾</span></p><p class="small">Press E / Enter / Space</p>${choicesHtml}`; box.querySelector('#dn')?.addEventListener('click',()=>activeDialogueAdvance?.()); box.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((b,idx)=>b.onclick=()=>void choose(choices![idx]));}; const start=()=>{clear();ch=0;typing=true;render('');timer=window.setInterval(()=>{ch++;render(lines[i].slice(0,ch)); if(ch>=lines[i].length){clear();typing=false;render(lines[i]);}},24);}; const finish=()=>{clear();typing=false;ch=lines[i].length;render(lines[i]);}; const close=async()=>{clear();activeDialogueAdvance=null;dialogueOpen=false;box.classList.add('hidden');await done();}; const choose=async(choice:import('../world/npcs/dialogueTypes').NpcDialogueChoice)=>{await close(); if(choice.patch){profileState=await ProfileManager.applyProgress(choice.patch); emitProfileUpdated();} if(choice.action==='open_furniture_shop')openFurnitureShop(); if(choice.action==='go_hq')window.dispatchEvent(new CustomEvent('cardworld:travel',{detail:{mapId:'hq_room',x:512,y:620}})); if(choice.action==='return_town')window.dispatchEvent(new CustomEvent('cardworld:travel',{detail:{mapId:'town_square',x:512,y:390}}));}; activeDialogueAdvance=()=>{if(typing){finish();return;} if(i<lines.length-1){i++;start();return;} if(choices?.length){render(lines[i]);return;} void close();}; start();}
export async function saveCurrentMapPosition(mapId:MapId,x:number,y:number){ if(!profileState)return; profileState=await ProfileManager.savePosition(mapId,x,y); }
export async function savePlacedFurniture(placedFurniture:PlacedFurniture[]){ if(!profileState)return; profileState=await ProfileManager.savePlacedFurniture(placedFurniture); emitProfileUpdated(); }
window.addEventListener('keydown',e=>{if(!dialogueOpen)return; const k=e.key.toLowerCase(); if(k==='e'||k==='enter'||k===' '){e.preventDefault();activeDialogueAdvance?.();}});
