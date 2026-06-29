import { Application, Assets, Container, Graphics, Sprite, Text } from 'pixi.js';
import { initDevtools } from '@pixi/devtools';
import { Input } from './Input';
import { AvatarSprite } from '../entities/AvatarSprite';
import { connectGameSocket, type GameSocket } from '../net/socket';
import type { GameProfile, OnlinePlayerState } from '../types/shared';
import { normalizeAvatarLoadout } from '../types/shared';
import type { MapId, NpcDef, Rect } from '../world/types';
import { MapManager } from '../world/managers/MapManager';
import { DoorManager } from '../world/managers/DoorManager';
import { NpcManager } from '../world/managers/NpcManager';
import { CollisionManager } from '../world/managers/CollisionManager';

/*
  Debug controls:
  - Press F2 to toggle collider/debug overlay while playing.
  - Red = solid colliders
  - Blue = door triggers
  - Green = NPC interaction areas
  - Yellow = player collision box
*/
const START_WITH_DEBUG_COLLIDERS = true;

// Background PNGs exported at 1024x704 are currently drawn at 2x.
// MapDef.width/height should represent the rendered playable size.
const TILE_RENDER_SCALE = 2;

const PLAYER_BOUND_LEFT = 24;
const PLAYER_BOUND_RIGHT = 24;
const PLAYER_BOUND_TOP = 12;
const PLAYER_BOUND_BOTTOM = 48;

export interface PixiGameCallbacks {
  isInputBlocked: () => boolean;
  onMenuToggle: () => void;
  onNpcInteract: (npc: NpcDef) => void;
  onMapChanged?: (mapId: MapId) => void;
  onPrompt?: (text: string | null) => void;
  onCoordinatesChanged?: (x: number, y: number, mapId: MapId) => void;
}

function labelPixiObject(object: unknown, label: string): void {
  const target = object as { label?: string; name?: string };
  target.label = label;
  target.name = label;
}

export class PixiGame {
  private app = new Application();
  private world = new Container();
  private floorLayer = new Container();
  private objectLayer = new Container();
  private npcLayer = new Container();
  private debugLayer = new Container();
  private input = new Input();
  private socket: GameSocket | null = null;
  private players = new Map<string, AvatarSprite>();
  private local: OnlinePlayerState;
  private currentMapId: MapId;
  private transitionCooldown = 0;
  private debugColliders = START_WITH_DEBUG_COLLIDERS;

  constructor(private canvas: HTMLCanvasElement, profile: GameProfile, private callbacks: PixiGameCallbacks) {
    const mapId = MapManager.safeMapId(profile.currentMapId);
    const oldMapWasValid = mapId === profile.currentMapId;

    this.currentMapId = mapId;
    this.local = {
      userId: profile.userId,
      displayName: profile.displayName,
      mapId,
      x: oldMapWasValid ? profile.position.x : 512,
      y: oldMapWasValid ? profile.position.y : 390,
      direction: 'down',
      moving: false,
      avatar: normalizeAvatarLoadout(profile.avatar)
    };

    if (this.collidesAt(this.local.x, this.local.y)) {
      this.local.x = 512;
      this.local.y = 390;
    }
  }

  async start(): Promise<void> {
    await this.app.init({ canvas: this.canvas, background: '#15202b', resizeTo: window, antialias: false });

    labelPixiObject(this.app.stage, 'app.stage');
    labelPixiObject(this.world, 'world');
    labelPixiObject(this.floorLayer, 'floorLayer');
    labelPixiObject(this.objectLayer, 'objectLayer');
    labelPixiObject(this.npcLayer, 'npcLayer');
    labelPixiObject(this.debugLayer, 'debugLayer');

    this.world.addChild(this.floorLayer, this.objectLayer, this.npcLayer, this.debugLayer);
    this.app.stage.addChild(this.world);

    if (import.meta.env.DEV) {
      initDevtools({ app: this.app });

      globalThis.__PIXI_DEVTOOLS__ = {
        app: this.app,
        stage: this.app.stage,
        renderer: this.app.renderer
      };
      globalThis.__PIXI_APP__ = this.app;
      globalThis.__PIXI_STAGE__ = this.app.stage;
      globalThis.__PIXI_RENDERER__ = this.app.renderer;
    }

    this.loadMap(this.currentMapId, { x: this.local.x, y: this.local.y });

    const sprite = new AvatarSprite(this.local.userId, this.local.displayName, this.local.avatar);
    labelPixiObject(sprite, `player:${this.local.displayName}`);
    this.players.set(this.local.userId, sprite);
    this.world.addChild(sprite);

    this.socket = connectGameSocket();
    this.app.ticker.add((ticker) => this.update(ticker.deltaMS / 1000));
  }

  private loadMap(id: MapId, spawn: { x: number; y: number }): void {
    const mapId = MapManager.safeMapId(id);
    const map = MapManager.getMap(mapId);

    this.currentMapId = mapId;
    this.local.mapId = mapId;
    this.local.x = spawn.x;
    this.local.y = spawn.y;

    if (this.collidesAt(this.local.x, this.local.y)) {
      const nudged = { x: this.local.x, y: this.local.y + 48 };
      if (!this.collidesAt(nudged.x, nudged.y)) {
        this.local.x = nudged.x;
        this.local.y = nudged.y;
      } else {
        this.local.x = Math.min(512, map.width - PLAYER_BOUND_RIGHT);
        this.local.y = mapId === 'town_square' ? 390 : Math.min(620, map.height - PLAYER_BOUND_BOTTOM);
      }
    }

    this.floorLayer.removeChildren();
    this.objectLayer.removeChildren();
    this.npcLayer.removeChildren();
    this.debugLayer.removeChildren();

    this.drawFloor(mapId);
    void this.drawMapObjects(mapId);
    void this.drawNpcs(mapId);
    this.drawDebug(mapId);

    this.callbacks.onMapChanged?.(mapId);
  }

  private drawFloor(id: MapId): void {
    const map = MapManager.getMap(id);
    const theme = map.theme;

    if (map.backgroundPath) {
      void Assets.load(map.backgroundPath).then((texture) => {
        if (this.currentMapId !== id) return;

        const background = new Sprite(texture);
        labelPixiObject(background, `background:${id}`);
        background.x = 0;
        background.y = 0;
        background.scale.set(TILE_RENDER_SCALE);
        this.floorLayer.addChild(background);
      });
      return;
    }

    const g = new Graphics();
    labelPixiObject(g, `prototypeFloor:${id}`);

    for (let y = 0; y < 22; y++) {
      for (let x = 0; x < 32; x++) {
        g.rect(x * 32, y * 32, 32, 32).fill((x + y) % 2 ? theme : theme + 0x080808);
      }
    }

    if (id !== 'town_square') {
      g.rect(112, 92, 800, 540).fill(theme + 0x101010);
      g.rect(448, 650, 128, 36).fill(0x111827);

      const title = new Text({
        text: map.name,
        style: { fill: 0xffffff, fontSize: 20 }
      });
      labelPixiObject(title, `mapTitle:${id}`);
      title.anchor.set(0.5);
      title.position.set(512, 136);
      this.floorLayer.addChild(title);
    }

    this.floorLayer.addChild(g);
  }

  private async drawMapObjects(id: MapId): Promise<void> {
    const map = MapManager.getMap(id);
    const objects = [...(map.objects ?? [])].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));

    for (const object of objects) {
      try {
        const texture = await Assets.load(object.spritePath);
        if (this.currentMapId !== id) return;

        const sprite = new Sprite(texture);
        labelPixiObject(sprite, `object:${object.id}`);
        sprite.x = object.x;
        sprite.y = object.y;
        sprite.width = object.w;
        sprite.height = object.h;
        this.objectLayer.addChild(sprite);

        if (id === 'town_square') {
          const label = new Text({ text: object.name, style: { fill: 0xffffff, fontSize: 12 } });
          labelPixiObject(label, `objectLabel:${object.id}`);
          label.anchor.set(0.5);
          label.position.set(object.x + object.w / 2, object.y - 8);
          this.objectLayer.addChild(label);
        }
      } catch (error) {
        console.warn(`Failed to load world object sprite: ${object.spritePath}`, error);
      }
    }
  }

  private async drawNpcs(id: MapId): Promise<void> {
    for (const npc of NpcManager.getNpcsForMap(id)) {
      const container = new Container();
      labelPixiObject(container, `npc:${npc.id}`);

      try {
        const texture = await Assets.load(npc.spritePath);
        if (this.currentMapId !== id) return;

        const sprite = new Sprite(texture);
        labelPixiObject(sprite, `npcSprite:${npc.id}`);
        sprite.anchor.set(0.5, 1);
        sprite.width = npc.w;
        sprite.height = npc.h;
        container.addChild(sprite);
      } catch (error) {
        console.warn(`Failed to load NPC sprite: ${npc.spritePath}`, error);
        const g = new Graphics();
        labelPixiObject(g, `npcFallback:${npc.id}`);
        g.circle(0, -24, 16).fill(0x5fd8ff);
        g.rect(-8, -20, 16, 28).fill(0x2d4d90);
        container.addChild(g);
      }

      const label = new Text({ text: npc.name, style: { fill: 0xffffff, fontSize: 11 } });
      labelPixiObject(label, `npcLabel:${npc.id}`);
      label.anchor.set(0.5, 1);
      label.y = -npc.h - 4;
      container.addChild(label);
      container.position.set(npc.x, npc.y);
      this.npcLayer.addChild(container);
    }
  }

  private redrawDebug(): void {
    this.debugLayer.removeChildren();
    this.drawDebug(this.currentMapId);
  }

  private drawDebug(id: MapId): void {
    if (!this.debugColliders) return;

    const map = MapManager.getMap(id);
    const g = new Graphics();
    labelPixiObject(g, `debugOverlay:${id}`);

    // Playable map border: purple.
    g.rect(
      PLAYER_BOUND_LEFT,
      PLAYER_BOUND_TOP,
      map.width - PLAYER_BOUND_LEFT - PLAYER_BOUND_RIGHT,
      map.height - PLAYER_BOUND_TOP - PLAYER_BOUND_BOTTOM
    ).stroke({ color: 0xaa66ff, width: 3 });

    // Solid colliders: red.
    for (const collider of this.getSolidColliders()) {
      g.rect(collider.x, collider.y, collider.w, collider.h).fill(0xff0000, 0.28);
      g.rect(collider.x, collider.y, collider.w, collider.h).stroke({ color: 0xff3333, width: 2 });
    }

    // Door triggers: blue.
    for (const door of DoorManager.getDoorsForMap(id)) {
      g.rect(door.trigger.x, door.trigger.y, door.trigger.w, door.trigger.h).fill(0x3399ff, 0.28);
      g.rect(door.trigger.x, door.trigger.y, door.trigger.w, door.trigger.h).stroke({ color: 0x66ccff, width: 2 });
    }

    // NPC interaction zones: green.
    for (const npc of NpcManager.getNpcsForMap(id)) {
      g.rect(
        npc.x - npc.interactionRadius,
        npc.y - npc.interactionRadius,
        npc.interactionRadius * 2,
        npc.interactionRadius * 2
      ).fill(0x00ff66, 0.12);
      g.rect(
        npc.x - npc.interactionRadius,
        npc.y - npc.interactionRadius,
        npc.interactionRadius * 2,
        npc.interactionRadius * 2
      ).stroke({ color: 0x00ff66, width: 1 });
    }

    // Player collider: yellow.
    const player = this.playerColliderAt(this.local.x, this.local.y);
    g.rect(player.x, player.y, player.w, player.h).fill(0xffff00, 0.35);
    g.rect(player.x, player.y, player.w, player.h).stroke({ color: 0xffff00, width: 2 });

    const label = new Text({
      text: 'DEBUG COLLIDERS ON - F2 toggles overlay',
      style: { fill: 0xffff66, fontSize: 14, fontWeight: 'bold' }
    });
    labelPixiObject(label, `debugLabel:${id}`);
    label.position.set(this.local.x - 180, this.local.y - 160);
    this.debugLayer.addChild(g, label);
  }

  private playerColliderAt(x: number, y: number): Rect {
    const width = 22;
    const topHeight = 35;
    const bottomOffset = 35;

    return {
      x: x - width / 2,
      y: y - topHeight,
      w: width,
      h: topHeight + bottomOffset
    };
  }

  private getSolidColliders(): Rect[] {
    return CollisionManager.getSolidColliders(this.currentMapId);
  }

  private collidesAt(x: number, y: number): boolean {
    const player = this.playerColliderAt(x, y);
    return CollisionManager.collides(player, this.getSolidColliders());
  }

  private nearestNpc(): NpcDef | null {
    return NpcManager.findNearestNpc(this.currentMapId, this.local.x, this.local.y);
  }

  private checkDoor(): void {
    if (this.transitionCooldown > 0) return;

    const door = DoorManager.findDoorAt(this.currentMapId, this.local.x, this.local.y);
    if (!door) return;

    this.transitionCooldown = 0.55;
    this.loadMap(door.targetMapId, door.spawn);
  }

  private update(deltaSeconds: number): void {
    this.transitionCooldown = Math.max(0, this.transitionCooldown - deltaSeconds);

    if (this.input.consume('f2')) {
      this.debugColliders = !this.debugColliders;
      this.redrawDebug();
    }

    if (this.input.consume('i')) this.callbacks.onMenuToggle();

    const blocked = this.callbacks.isInputBlocked();

    if (!blocked && this.input.consume('e')) {
      const npc = this.nearestNpc();
      if (npc) this.callbacks.onNpcInteract(npc);
    }

    const npc = this.nearestNpc();
    this.callbacks.onPrompt?.(!blocked && npc ? `Press E: Talk to ${npc.name}` : null);

    let dx = 0;
    let dy = 0;

    if (!blocked) {
      if (this.input.left) { dx -= 1; this.local.direction = 'left'; }
      if (this.input.right) { dx += 1; this.local.direction = 'right'; }
      if (this.input.up) { dy -= 1; this.local.direction = 'up'; }
      if (this.input.down) { dy += 1; this.local.direction = 'down'; }
    }

    const speed = this.input.running ? 200 : 160;
    if (dx && dy) { dx *= Math.SQRT1_2; dy *= Math.SQRT1_2; }

    this.local.moving = Boolean(dx || dy);
    const map = MapManager.getMap(this.currentMapId);

    const nextX = Math.max(
      PLAYER_BOUND_LEFT,
      Math.min(
        map.width - PLAYER_BOUND_RIGHT,
        this.local.x + dx * speed * deltaSeconds
      )
    );

    const nextY = Math.max(
      PLAYER_BOUND_TOP,
      Math.min(
        map.height - PLAYER_BOUND_BOTTOM,
        this.local.y + dy * speed * deltaSeconds
      )
    );

    if (!this.collidesAt(nextX, this.local.y)) this.local.x = nextX;
    if (!this.collidesAt(this.local.x, nextY)) this.local.y = nextY;

    if (!blocked) this.checkDoor();

    this.callbacks.onCoordinatesChanged?.(
      this.local.x,
      this.local.y,
      this.currentMapId
    );

    const sprite = this.players.get(this.local.userId);
    if (sprite) {
      sprite.position.set(this.local.x, this.local.y);
      sprite.update(this.local.moving, this.local.avatar, deltaSeconds, this.local.direction);
      this.world.pivot.set(sprite.x - this.app.screen.width / 2, sprite.y - this.app.screen.height / 2);
    }

    if (this.debugColliders) this.redrawDebug();
  }
}
