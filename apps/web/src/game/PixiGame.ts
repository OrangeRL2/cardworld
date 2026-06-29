import { Application, Assets, Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import { initDevtools } from '@pixi/devtools';
import { Input } from './Input';
import { AvatarSprite } from '../entities/AvatarSprite';
import { connectGameSocket, type GameSocket } from '../net/socket';
import type { GameProfile, OnlinePlayerState, PlacedFurniture } from '../types/shared';
import { normalizeAvatarLoadout, normalizeProfile } from '../types/shared';
import type { MapId, NpcDef, Rect } from '../world/types';
import { MapManager } from '../world/managers/MapManager';
import { DoorManager } from '../world/managers/DoorManager';
import { NpcManager } from '../world/managers/NpcManager';
import { CollisionManager } from '../world/managers/CollisionManager';
import { InteractionManager } from '../world/managers/InteractionManager';
import { FurnitureManager } from '../hq/managers/FurnitureManager';
import { PlacementManager } from '../hq/managers/PlacementManager';

const START_WITH_DEBUG_COLLIDERS = true;
const TILE_RENDER_SCALE = 2;
const PLAYER_BOUND_LEFT = 24, PLAYER_BOUND_RIGHT = 24, PLAYER_BOUND_TOP = 12, PLAYER_BOUND_BOTTOM = 48;

export interface PixiGameCallbacks {
  isInputBlocked: () => boolean;
  onMenuToggle: () => void;
  onNpcInteract: (npc: NpcDef) => void;
  onMapChanged?: (mapId: MapId) => void;
  onPrompt?: (text: string | null) => void;
  onCoordinatesChanged?: (x: number, y: number, mapId: MapId) => void;
  onPositionSave?: (mapId: MapId, x: number, y: number) => void;
  onFurniturePlaced?: (placedFurniture: PlacedFurniture[]) => void;
}
function labelPixiObject(object: unknown, label: string): void { const target = object as {label?:string;name?:string}; target.label=label; target.name=label; }

type PlacementState = { furnitureId:string; ghost: Sprite | null; rotation:number } | null;

export class PixiGame {
  private app = new Application(); private world = new Container(); private floorLayer = new Container(); private furnitureLayer = new Container(); private objectLayer = new Container(); private npcLayer = new Container(); private debugLayer = new Container();
  private input = new Input(); private socket: GameSocket | null = null; private players = new Map<string, AvatarSprite>(); private local: OnlinePlayerState; private currentMapId: MapId; private transitionCooldown = 0; private debugColliders = START_WITH_DEBUG_COLLIDERS;
  private profile: GameProfile; private placement: PlacementState = null; private lastPositionSave = 0;
  constructor(private canvas: HTMLCanvasElement, profile: GameProfile, private callbacks: PixiGameCallbacks) {
    this.profile = normalizeProfile(profile); const mapId = MapManager.safeMapId(this.profile.currentMapId); const oldMapWasValid = mapId === this.profile.currentMapId; this.currentMapId = mapId;
    this.local = { userId:this.profile.userId, displayName:this.profile.displayName, mapId, x:oldMapWasValid?this.profile.position.x:512, y:oldMapWasValid?this.profile.position.y:390, direction:'down', moving:false, avatar:normalizeAvatarLoadout(this.profile.avatar) };
    if (this.collidesAt(this.local.x,this.local.y)) { this.local.x=512; this.local.y=390; }
  }
  async start(): Promise<void> {
    await this.app.init({canvas:this.canvas,background:'#15202b',resizeTo:window,antialias:false});
    [ [this.app.stage,'app.stage'],[this.world,'world'],[this.floorLayer,'floorLayer'],[this.furnitureLayer,'furnitureLayer'],[this.objectLayer,'objectLayer'],[this.npcLayer,'npcLayer'],[this.debugLayer,'debugLayer'] ].forEach(([o,l])=>labelPixiObject(o,l as string));
    this.world.addChild(this.floorLayer,this.furnitureLayer,this.objectLayer,this.npcLayer,this.debugLayer); this.app.stage.addChild(this.world);
    if(import.meta.env.DEV){initDevtools({app:this.app}); globalThis.__PIXI_DEVTOOLS__={app:this.app,stage:this.app.stage,renderer:this.app.renderer}; globalThis.__PIXI_APP__=this.app; globalThis.__PIXI_STAGE__=this.app.stage; globalThis.__PIXI_RENDERER__=this.app.renderer;}
    window.addEventListener('cardworld:travel', (e)=>{ const d=(e as CustomEvent).detail as {mapId:MapId;x:number;y:number}; this.loadMap(d.mapId,{x:d.x,y:d.y}); });
    window.addEventListener('cardworld:profile-updated', (e)=>{ this.profile = normalizeProfile((e as CustomEvent).detail.profile); this.redrawFurniture(); });
    window.addEventListener('cardworld:start-placement', (e)=>{ void this.startPlacement((e as CustomEvent).detail.furnitureId); });
    window.addEventListener('keydown', (e)=>{ if(!this.placement)return; const k=e.key.toLowerCase(); if(k==='escape') this.cancelPlacement(); if(k==='r') this.rotatePlacement(); });
    this.canvas.addEventListener('mousemove',(e)=>this.updatePlacementGhost(e)); this.canvas.addEventListener('click',(e)=>this.placeGhost(e));
    this.loadMap(this.currentMapId,{x:this.local.x,y:this.local.y}); const sprite=new AvatarSprite(this.local.userId,this.local.displayName,this.local.avatar); labelPixiObject(sprite,`player:${this.local.displayName}`); this.players.set(this.local.userId,sprite); this.world.addChild(sprite); this.socket=connectGameSocket(); this.app.ticker.add(t=>this.update(t.deltaMS/1000));
  }
  private loadMap(id:MapId, spawn:{x:number;y:number}):void { const mapId=MapManager.safeMapId(id); const map=MapManager.getMap(mapId); this.currentMapId=mapId; this.local.mapId=mapId; this.local.x=spawn.x; this.local.y=spawn.y; if(this.collidesAt(this.local.x,this.local.y)){const n={x:this.local.x,y:this.local.y+48}; if(!this.collidesAt(n.x,n.y)){this.local.x=n.x;this.local.y=n.y;} else {this.local.x=Math.min(512,map.width-PLAYER_BOUND_RIGHT); this.local.y=mapId==='town_square'?390:Math.min(620,map.height-PLAYER_BOUND_BOTTOM);}} this.floorLayer.removeChildren();this.furnitureLayer.removeChildren();this.objectLayer.removeChildren();this.npcLayer.removeChildren();this.debugLayer.removeChildren();this.drawFloor(mapId);void this.drawFurniture(mapId);void this.drawMapObjects(mapId);void this.drawNpcs(mapId);this.drawDebug(mapId);this.callbacks.onMapChanged?.(mapId); this.callbacks.onPositionSave?.(mapId,this.local.x,this.local.y); }
  private drawFloor(id:MapId):void { const map=MapManager.getMap(id); const theme=map.theme; if(map.backgroundPath){void Assets.load(map.backgroundPath).then(tex=>{if(this.currentMapId!==id)return; const bg=new Sprite(tex); labelPixiObject(bg,`background:${id}`); bg.scale.set(TILE_RENDER_SCALE); this.floorLayer.addChild(bg);}); return;} const g=new Graphics(); labelPixiObject(g,`prototypeFloor:${id}`); for(let y=0;y<22;y++)for(let x=0;x<32;x++)g.rect(x*32,y*32,32,32).fill((x+y)%2?theme:theme+0x080808); if(id!=='town_square'){g.rect(112,92,800,540).fill(theme+0x101010);g.rect(448,650,128,36).fill(0x111827); const title=new Text({text:map.name,style:{fill:0xffffff,fontSize:20}}); title.anchor.set(.5); title.position.set(512,136); this.floorLayer.addChild(title);} this.floorLayer.addChild(g); }
private async drawFurniture(id: MapId): Promise<void> {
  for (const placed of this.profile.placedFurniture.filter((item) => item.mapId === id)) {
    const def = FurnitureManager.getById(placed.furnitureId);
    if (!def) continue;

    try {
      const texture = await Assets.load<Texture>(def.spritePath);
      if (this.currentMapId !== id) return;

      const sprite = new Sprite(texture);
      labelPixiObject(sprite, `furniture:${placed.instanceId}`);
      sprite.anchor.set(0.5, 1);
      sprite.position.set(placed.x, placed.y);
      sprite.width = def.w;
      sprite.height = def.h;
      sprite.rotation = (placed.rotation * Math.PI) / 180;
      this.furnitureLayer.addChild(sprite);
    } catch (error) {
      console.warn(`Failed to load placed furniture sprite: ${def.spritePath}. Drawing fallback box.`, error);

      if (this.currentMapId !== id) return;

      const fallback = new Graphics();
      labelPixiObject(fallback, `furnitureFallback:${placed.instanceId}`);
      fallback.rect(-def.w / 2, -def.h, def.w, def.h).fill(0x66ccff, 0.22);
      fallback.rect(-def.w / 2, -def.h, def.w, def.h).stroke({ color: 0x66ccff, width: 2 });
      fallback.circle(0, 0, 3).fill(0xffff66);
      fallback.position.set(placed.x, placed.y);
      fallback.rotation = (placed.rotation * Math.PI) / 180;
      this.furnitureLayer.addChild(fallback);
    }
  }
}
  private redrawFurniture(){ this.furnitureLayer.removeChildren(); void this.drawFurniture(this.currentMapId); this.redrawDebug(); }
private async startPlacement(furnitureId: string): Promise<void> {
  this.cancelPlacement();

  const def = FurnitureManager.getById(furnitureId);
  if (!def) {
    console.warn(`Cannot start furniture placement. Unknown furnitureId: ${furnitureId}`);
    return;
  }

  const map = MapManager.getMap(this.currentMapId);
  if (!FurnitureManager.canPlaceOnMap(def, map)) {
    console.warn(`Cannot place ${def.name} on map ${map.id}. Placement type: ${def.placement}, map category: ${map.category}`);
    return;
  }

  let ghost: Sprite | null = null;

  try {
    const texture = await Assets.load<Texture>(def.spritePath);
    ghost = new Sprite(texture);
    ghost.anchor.set(0.5, 1);
    ghost.width = def.w;
    ghost.height = def.h;
  } catch (error) {
    console.warn(`Failed to load furniture sprite for placement: ${def.spritePath}. Using fallback ghost.`, error);

    // Fallback ghost so placement mode still works even before real PNG assets exist.
    const g = new Graphics();
    g.rect(-def.w / 2, -def.h, def.w, def.h).fill(0x66ccff, 0.28);
    g.rect(-def.w / 2, -def.h, def.w, def.h).stroke({ color: 0x66ccff, width: 2 });
    g.circle(0, 0, 3).fill(0xffff66);

    const texture = this.app.renderer.generateTexture(g);
    ghost = new Sprite(texture);
    ghost.anchor.set(0.5, 1);
  }

  ghost.alpha = 0.58;
  ghost.eventMode = 'none';
  labelPixiObject(ghost, `placementGhost:${furnitureId}`);
  this.debugLayer.addChild(ghost);

  this.placement = {
    furnitureId,
    ghost,
    rotation: 0
  };

  this.callbacks.onPrompt?.('Placement mode: move mouse, click to place ・ R rotate ・ Esc cancel');
}
  private cancelPlacement(){ if(this.placement?.ghost) this.placement.ghost.destroy(); this.placement=null; }
  private rotatePlacement(){ if(!this.placement)return; this.placement.rotation=(this.placement.rotation+90)%360; if(this.placement.ghost)this.placement.ghost.rotation=(this.placement.rotation*Math.PI)/180; }
  private worldPointFromMouse(e:MouseEvent){ const rect=this.canvas.getBoundingClientRect(); return { x:this.world.pivot.x+(e.clientX-rect.left), y:this.world.pivot.y+(e.clientY-rect.top) }; }
  private updatePlacementGhost(e:MouseEvent){ if(!this.placement?.ghost)return; const pt=this.worldPointFromMouse(e); const s=PlacementManager.snapPoint(pt.x,pt.y); this.placement.ghost.position.set(s.x,s.y); }
  private placeGhost(e:MouseEvent){ if(!this.placement)return; const pt=this.worldPointFromMouse(e); const s=PlacementManager.snapPoint(pt.x,pt.y); const map=MapManager.getMap(this.currentMapId); const check=PlacementManager.canPlace(this.profile,map,this.placement.furnitureId,s.x,s.y); if(!check.ok){console.warn(check.reason);return;} const placed:PlacedFurniture={instanceId:PlacementManager.createInstanceId(),furnitureId:this.placement.furnitureId,mapId:this.currentMapId,x:s.x,y:s.y,rotation:this.placement.rotation}; this.profile={...this.profile,placedFurniture:[...this.profile.placedFurniture,placed]}; this.cancelPlacement(); this.redrawFurniture(); this.callbacks.onFurniturePlaced?.(this.profile.placedFurniture); }
  private async drawMapObjects(id:MapId){ const map=MapManager.getMap(id); for(const object of [...(map.objects??[])].sort((a,b)=>(a.zIndex??0)-(b.zIndex??0))){try{const tex=await Assets.load(object.spritePath); if(this.currentMapId!==id)return; const s=new Sprite(tex); s.x=object.x;s.y=object.y;s.width=object.w;s.height=object.h; this.objectLayer.addChild(s); if(id==='town_square'){const label=new Text({text:object.name,style:{fill:0xffffff,fontSize:12}}); label.anchor.set(.5); label.position.set(object.x+object.w/2,object.y-8); this.objectLayer.addChild(label);}}catch(e){console.warn('Failed object',object.spritePath,e);}} }
  private async drawNpcs(id:MapId){ for(const npc of NpcManager.getNpcsForMap(id)){const c=new Container(); try{const tex=await Assets.load(npc.spritePath); if(this.currentMapId!==id)return; const s=new Sprite(tex); s.anchor.set(.5,1); s.width=npc.w;s.height=npc.h;c.addChild(s);}catch{const g=new Graphics();g.circle(0,-24,16).fill(0x5fd8ff);g.rect(-8,-20,16,28).fill(0x2d4d90);c.addChild(g);} const label=new Text({text:npc.name,style:{fill:0xffffff,fontSize:11}}); label.anchor.set(.5,1);label.y=-npc.h-4;c.addChild(label);c.position.set(npc.x,npc.y);this.npcLayer.addChild(c);} }
  private redrawDebug(){this.debugLayer.removeChildren();this.drawDebug(this.currentMapId);}
  private drawDebug(id:MapId){ if(!this.debugColliders)return; const map=MapManager.getMap(id); const g=new Graphics(); g.rect(PLAYER_BOUND_LEFT,PLAYER_BOUND_TOP,map.width-PLAYER_BOUND_LEFT-PLAYER_BOUND_RIGHT,map.height-PLAYER_BOUND_TOP-PLAYER_BOUND_BOTTOM).stroke({color:0xaa66ff,width:3}); for(const c of this.getSolidColliders()){g.rect(c.x,c.y,c.w,c.h).fill(0xff0000,.28);g.rect(c.x,c.y,c.w,c.h).stroke({color:0xff3333,width:2});} for(const d of DoorManager.getDoorsForMap(id)){g.rect(d.trigger.x,d.trigger.y,d.trigger.w,d.trigger.h).fill(0x3399ff,.28);g.rect(d.trigger.x,d.trigger.y,d.trigger.w,d.trigger.h).stroke({color:0x66ccff,width:2});} for(const n of NpcManager.getNpcsForMap(id)){g.rect(n.x-n.interactionRadius,n.y-n.interactionRadius,n.interactionRadius*2,n.interactionRadius*2).fill(0x00ff66,.12);g.rect(n.x-n.interactionRadius,n.y-n.interactionRadius,n.interactionRadius*2,n.interactionRadius*2).stroke({color:0x00ff66,width:1});} const p=this.playerColliderAt(this.local.x,this.local.y);g.rect(p.x,p.y,p.w,p.h).fill(0xffff00,.35);g.rect(p.x,p.y,p.w,p.h).stroke({color:0xffff00,width:2});this.debugLayer.addChild(g); }
  private playerColliderAt(x:number,y:number):Rect{const width=22, topHeight=35,bottomOffset=35;return{x:x-width/2,y:y-topHeight,w:width,h:topHeight+bottomOffset};}
  private getSolidColliders():Rect[]{return CollisionManager.getSolidColliders(this.currentMapId,this.profile);} private collidesAt(x:number,y:number){return CollisionManager.collides(this.playerColliderAt(x,y),this.getSolidColliders());} private nearestNpc(){return InteractionManager.findNearestNpc(this.currentMapId,this.local.x,this.local.y);}
  private checkDoor(){if(this.transitionCooldown>0)return; const door=InteractionManager.findWalkInDoor(this.currentMapId,this.local.x,this.local.y); if(!door)return; this.transitionCooldown=.55; this.loadMap(door.targetMapId,door.spawn);}
  private update(dt:number){this.transitionCooldown=Math.max(0,this.transitionCooldown-dt); if(this.input.consume('f2')){this.debugColliders=!this.debugColliders;this.redrawDebug();} if(this.input.consume('i'))this.callbacks.onMenuToggle(); const blocked=this.callbacks.isInputBlocked() || Boolean(this.placement); if(!blocked&&this.input.consume('e')){const npc=this.nearestNpc(); if(npc)this.callbacks.onNpcInteract(npc);} const npc=this.nearestNpc(); this.callbacks.onPrompt?.(!blocked?InteractionManager.getNpcPrompt(npc):(this.placement?'Click to place ・ R rotate ・ Esc cancel':null)); let dx=0,dy=0; if(!blocked){ if(this.input.left){dx-=1;this.local.direction='left';} if(this.input.right){dx+=1;this.local.direction='right';} if(this.input.up){dy-=1;this.local.direction='up';} if(this.input.down){dy+=1;this.local.direction='down';}} const speed=this.input.running?200:160; if(dx&&dy){dx*=Math.SQRT1_2;dy*=Math.SQRT1_2;} this.local.moving=Boolean(dx||dy); const map=MapManager.getMap(this.currentMapId); const nx=Math.max(PLAYER_BOUND_LEFT,Math.min(map.width-PLAYER_BOUND_RIGHT,this.local.x+dx*speed*dt)); const ny=Math.max(PLAYER_BOUND_TOP,Math.min(map.height-PLAYER_BOUND_BOTTOM,this.local.y+dy*speed*dt)); if(!this.collidesAt(nx,this.local.y))this.local.x=nx; if(!this.collidesAt(this.local.x,ny))this.local.y=ny; if(!blocked)this.checkDoor(); this.callbacks.onCoordinatesChanged?.(this.local.x,this.local.y,this.currentMapId); const now=performance.now(); if(now-this.lastPositionSave>2500){this.lastPositionSave=now; this.callbacks.onPositionSave?.(this.currentMapId,this.local.x,this.local.y);} const sprite=this.players.get(this.local.userId); if(sprite){sprite.position.set(this.local.x,this.local.y);sprite.update(this.local.moving,this.local.avatar,dt,this.local.direction);this.world.pivot.set(sprite.x-this.app.screen.width/2,sprite.y-this.app.screen.height/2);} if(this.debugColliders)this.redrawDebug();}
}
