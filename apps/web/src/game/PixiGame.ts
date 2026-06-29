import {
  Application,
  Assets,
  Container,
  Graphics,
  Sprite,
  Text,
  Texture
} from 'pixi.js';
import { initDevtools } from '@pixi/devtools';

import { Input } from './Input';
import { AvatarSprite } from '../entities/AvatarSprite';
import { connectGameSocket, type GameSocket } from '../net/socket';
import type {
  GameProfile,
  OnlinePlayerState,
  PlacedFurniture
} from '../types/shared';
import { normalizeAvatarLoadout, normalizeProfile } from '../types/shared';

import type { MapId, NpcDef, Rect } from '../world/types';
import { MapManager } from '../world/managers/MapManager';
import { DoorManager } from '../world/managers/DoorManager';
import { NpcManager } from '../world/managers/NpcManager';
import { CollisionManager } from '../world/managers/CollisionManager';
import { InteractionManager } from '../world/managers/InteractionManager';

import { FurnitureManager } from '../hq/managers/FurnitureManager';
import { PlacementManager } from '../hq/managers/PlacementManager';

/*
  PixiGame responsibilities:
  - Initialize PixiJS and the scene layers.
  - Load maps and draw floors, objects, furniture, NPCs, and debug overlays.
  - Update player movement, collision, doors, prompts, and save callbacks.
  - Handle HQ furniture mouse placement mode.
*/

const START_WITH_DEBUG_COLLIDERS = true;
const TILE_RENDER_SCALE = 2;

const PLAYER_BOUND_LEFT = 24;
const PLAYER_BOUND_RIGHT = 24;
const PLAYER_BOUND_TOP = 12;
const PLAYER_BOUND_BOTTOM = 48;

const PLAYER_START_X = 512;
const PLAYER_START_Y = 390;
const POSITION_SAVE_INTERVAL_MS = 2500;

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

interface PlacementState {
  furnitureId: string;
  ghost: Sprite | null;
  rotation: number;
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
  private furnitureLayer = new Container();
  private objectLayer = new Container();
  private npcLayer = new Container();
  private debugLayer = new Container();

  private input = new Input();
  private socket: GameSocket | null = null;

  private players = new Map<string, AvatarSprite>();
  private local: OnlinePlayerState;
  private currentMapId: MapId;
  private profile: GameProfile;

  private transitionCooldown = 0;
  private debugColliders = START_WITH_DEBUG_COLLIDERS;
  private placement: PlacementState | null = null;
  private lastPositionSave = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    profile: GameProfile,
    private callbacks: PixiGameCallbacks
  ) {
    this.profile = normalizeProfile(profile);

    const mapId = MapManager.safeMapId(this.profile.currentMapId);
    const savedMapWasValid = mapId === this.profile.currentMapId;

    this.currentMapId = mapId;
    this.local = this.createLocalPlayerState(mapId, savedMapWasValid);

    if (this.collidesAt(this.local.x, this.local.y)) {
      this.local.x = PLAYER_START_X;
      this.local.y = PLAYER_START_Y;
    }
  }

  async start(): Promise<void> {
    await this.initApplication();
    this.setupLayers();
    this.setupDevtools();
    this.registerExternalEvents();
    this.registerPlacementEvents();

    this.loadMap(this.currentMapId, {
      x: this.local.x,
      y: this.local.y
    });

    this.createLocalPlayerSprite();
    this.socket = connectGameSocket();

    this.app.ticker.add((ticker) => {
      this.update(ticker.deltaMS / 1000);
    });
  }

  // ---------------------------------------------------------------------------
  // Initialization
  // ---------------------------------------------------------------------------

  private createLocalPlayerState(
    mapId: MapId,
    savedMapWasValid: boolean
  ): OnlinePlayerState {
    return {
      userId: this.profile.userId,
      displayName: this.profile.displayName?.trim() || 'Orange',
      mapId,
      x: savedMapWasValid ? this.profile.position.x : PLAYER_START_X,
      y: savedMapWasValid ? this.profile.position.y : PLAYER_START_Y,
      direction: 'down',
      moving: false,
      avatar: normalizeAvatarLoadout(this.profile.avatar)
    };
  }

  private async initApplication(): Promise<void> {
    await this.app.init({
      canvas: this.canvas,
      background: '#15202b',
      resizeTo: window,
      antialias: false
    });
  }

  private setupLayers(): void {
    labelPixiObject(this.app.stage, 'app.stage');
    labelPixiObject(this.world, 'world');
    labelPixiObject(this.floorLayer, 'floorLayer');
    labelPixiObject(this.furnitureLayer, 'furnitureLayer');
    labelPixiObject(this.objectLayer, 'objectLayer');
    labelPixiObject(this.npcLayer, 'npcLayer');
    labelPixiObject(this.debugLayer, 'debugLayer');

    this.world.addChild(
      this.floorLayer,
      this.furnitureLayer,
      this.objectLayer,
      this.npcLayer,
      this.debugLayer
    );

    this.app.stage.addChild(this.world);
  }

  private setupDevtools(): void {
    if (!import.meta.env.DEV) return;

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

  private createLocalPlayerSprite(): void {
    const sprite = new AvatarSprite(
      this.local.userId,
      this.local.displayName,
      this.local.avatar
    );

    labelPixiObject(sprite, `player:${this.local.displayName}`);

    this.players.set(this.local.userId, sprite);
    this.world.addChild(sprite);
  }

  // ---------------------------------------------------------------------------
  // External events from UI
  // ---------------------------------------------------------------------------

  private registerExternalEvents(): void {
    window.addEventListener('cardworld:travel', (event) => {
      const detail = (event as CustomEvent).detail as {
        mapId: MapId;
        x: number;
        y: number;
      };

      this.loadMap(detail.mapId, {
        x: detail.x,
        y: detail.y
      });
    });

    window.addEventListener('cardworld:profile-updated', (event) => {
      const detail = (event as CustomEvent).detail as {
        profile: GameProfile;
      };

      this.profile = normalizeProfile(detail.profile);
      this.redrawFurniture();
    });

    window.addEventListener('cardworld:start-placement', (event) => {
      const detail = (event as CustomEvent).detail as {
        furnitureId: string;
      };

      void this.startPlacement(detail.furnitureId);
    });
  }

  private registerPlacementEvents(): void {
    window.addEventListener('keydown', (event) => {
      if (!this.placement) return;

      const key = event.key.toLowerCase();

      if (key === 'escape') {
        this.cancelPlacement();
      }

      if (key === 'r') {
        void this.rotatePlacement();
      }
    });

    this.canvas.addEventListener('mousemove', (event) => {
      this.updatePlacementGhost(event);
    });

    this.canvas.addEventListener('click', (event) => {
      this.placeGhost(event);
    });
  }

  // ---------------------------------------------------------------------------
  // Map loading and drawing
  // ---------------------------------------------------------------------------

  private loadMap(id: MapId, spawn: { x: number; y: number }): void {
    const mapId = MapManager.safeMapId(id);
    const map = MapManager.getMap(mapId);

    this.currentMapId = mapId;
    this.local.mapId = mapId;
    this.local.x = spawn.x;
    this.local.y = spawn.y;

    this.resolveUnsafeSpawn(mapId, map);
    this.clearMapLayers();

    this.drawFloor(mapId);
    void this.drawFurniture(mapId);
    void this.drawMapObjects(mapId);
    void this.drawNpcs(mapId);
    this.drawDebug(mapId);

    this.callbacks.onMapChanged?.(mapId);
    this.callbacks.onPositionSave?.(mapId, this.local.x, this.local.y);
  }

  private resolveUnsafeSpawn(mapId: MapId, map: ReturnType<typeof MapManager.getMap>): void {
    if (!this.collidesAt(this.local.x, this.local.y)) return;

    const nudged = {
      x: this.local.x,
      y: this.local.y + 48
    };

    if (!this.collidesAt(nudged.x, nudged.y)) {
      this.local.x = nudged.x;
      this.local.y = nudged.y;
      return;
    }

    this.local.x = Math.min(PLAYER_START_X, map.width - PLAYER_BOUND_RIGHT);
    this.local.y = mapId === 'town_square'
      ? PLAYER_START_Y
      : Math.min(620, map.height - PLAYER_BOUND_BOTTOM);
  }

  private clearMapLayers(): void {
    this.floorLayer.removeChildren();
    this.furnitureLayer.removeChildren();
    this.objectLayer.removeChildren();
    this.npcLayer.removeChildren();
    this.debugLayer.removeChildren();
  }

  private drawFloor(id: MapId): void {
    const map = MapManager.getMap(id);

    if (map.backgroundPath) {
      void this.drawBackgroundImage(id, map.backgroundPath);
      return;
    }

    this.drawPrototypeFloor(id);
  }

  private async drawBackgroundImage(id: MapId, backgroundPath: string): Promise<void> {
    const texture = await Assets.load<Texture>(backgroundPath);
    if (this.currentMapId !== id) return;

    const background = new Sprite(texture);
    labelPixiObject(background, `background:${id}`);
    background.scale.set(TILE_RENDER_SCALE);

    this.floorLayer.addChild(background);
  }

  private drawPrototypeFloor(id: MapId): void {
    const map = MapManager.getMap(id);
    const theme = map.theme;

    const graphics = new Graphics();
    labelPixiObject(graphics, `prototypeFloor:${id}`);

    for (let y = 0; y < 22; y += 1) {
      for (let x = 0; x < 32; x += 1) {
        graphics
          .rect(x * 32, y * 32, 32, 32)
          .fill((x + y) % 2 ? theme : theme + 0x080808);
      }
    }

    if (id !== 'town_square') {
      graphics.rect(112, 92, 800, 540).fill(theme + 0x101010);
      graphics.rect(448, 650, 128, 36).fill(0x111827);

      const title = new Text({
        text: map.name,
        style: {
          fill: 0xffffff,
          fontSize: 20
        }
      });

      title.anchor.set(0.5);
      title.position.set(512, 136);

      this.floorLayer.addChild(title);
    }

    this.floorLayer.addChild(graphics);
  }

  private async drawMapObjects(id: MapId): Promise<void> {
    const map = MapManager.getMap(id);
    const objects = [...(map.objects ?? [])]
      .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));

    for (const object of objects) {
      try {
        const texture = await Assets.load<Texture>(object.spritePath);
        if (this.currentMapId !== id) return;

        const sprite = new Sprite(texture);
        labelPixiObject(sprite, `object:${object.id}`);
        sprite.x = object.x;
        sprite.y = object.y;
        sprite.width = object.w;
        sprite.height = object.h;

        this.objectLayer.addChild(sprite);

        if (id === 'town_square') {
          this.drawObjectLabel(object.name, object.x + object.w / 2, object.y - 8);
        }
      } catch (error) {
        console.warn(`Failed to load world object sprite: ${object.spritePath}`, error);
      }
    }
  }

  private drawObjectLabel(text: string, x: number, y: number): void {
    const label = new Text({
      text,
      style: {
        fill: 0xffffff,
        fontSize: 12
      }
    });

    label.anchor.set(0.5);
    label.position.set(x, y);

    this.objectLayer.addChild(label);
  }

  private async drawNpcs(id: MapId): Promise<void> {
    for (const npc of NpcManager.getNpcsForMap(id)) {
      const container = new Container();
      labelPixiObject(container, `npc:${npc.id}`);

      await this.drawNpcSprite(container, npc, id);
      this.drawNpcLabel(container, npc);

      container.position.set(npc.x, npc.y);
      this.npcLayer.addChild(container);
    }
  }

  private async drawNpcSprite(container: Container, npc: NpcDef, mapId: MapId): Promise<void> {
    try {
      const texture = await Assets.load<Texture>(npc.spritePath);
      if (this.currentMapId !== mapId) return;

      const sprite = new Sprite(texture);
      labelPixiObject(sprite, `npcSprite:${npc.id}`);
      sprite.anchor.set(0.5, 1);
      sprite.width = npc.w;
      sprite.height = npc.h;

      container.addChild(sprite);
    } catch (error) {
      console.warn(`Failed to load NPC sprite: ${npc.spritePath}`, error);

      const fallback = new Graphics();
      labelPixiObject(fallback, `npcFallback:${npc.id}`);
      fallback.circle(0, -24, 16).fill(0x5fd8ff);
      fallback.rect(-8, -20, 16, 28).fill(0x2d4d90);

      container.addChild(fallback);
    }
  }

  private drawNpcLabel(container: Container, npc: NpcDef): void {
    const label = new Text({
      text: npc.name,
      style: {
        fill: 0xffffff,
        fontSize: 11
      }
    });

    label.anchor.set(0.5, 1);
    label.y = -npc.h - 4;

    container.addChild(label);
  }

  // ---------------------------------------------------------------------------
  // Furniture drawing and placement
  // ---------------------------------------------------------------------------

  private async drawFurniture(id: MapId): Promise<void> {
    const placedFurniture = this.profile.placedFurniture
      .filter((item) => item.mapId === id);

    for (const placed of placedFurniture) {
      const def = FurnitureManager.getById(placed.furnitureId);
      if (!def) continue;

      const spritePath = FurnitureManager.getSpritePath(def, placed.rotation);

      try {
        const texture = await Assets.load<Texture>(spritePath);
        if (this.currentMapId !== id) return;

        const sprite = new Sprite(texture);
        labelPixiObject(sprite, `furniture:${placed.instanceId}`);
        sprite.anchor.set(0.5, 1);
        sprite.position.set(placed.x, placed.y);
        sprite.width = def.w;
        sprite.height = def.h;

        // Directional furniture sprites already represent rotation.
        sprite.rotation = 0;

        this.furnitureLayer.addChild(sprite);
      } catch (error) {
        console.warn(
          `Failed to load placed furniture sprite: ${spritePath}. Drawing fallback box.`,
          error
        );

        if (this.currentMapId !== id) return;
        this.drawFurnitureFallback(def.w, def.h, placed.x, placed.y, placed.rotation, placed.instanceId);
      }
    }
  }

  private drawFurnitureFallback(
    width: number,
    height: number,
    x: number,
    y: number,
    rotation: number,
    id: string
  ): void {
    const fallback = new Graphics();
    labelPixiObject(fallback, `furnitureFallback:${id}`);

    fallback.rect(-width / 2, -height, width, height).fill(0x66ccff, 0.22);
    fallback.rect(-width / 2, -height, width, height).stroke({
      color: 0x66ccff,
      width: 2
    });
    fallback.circle(0, 0, 3).fill(0xffff66);

    fallback.position.set(x, y);

    // Fallback boxes rotate so direction is still visible when directional art is missing.
    fallback.rotation = (rotation * Math.PI) / 180;

    this.furnitureLayer.addChild(fallback);
  }

  private redrawFurniture(): void {
    this.furnitureLayer.removeChildren();
    void this.drawFurniture(this.currentMapId);
    this.redrawDebug();
  }

  private async startPlacement(furnitureId: string): Promise<void> {
    this.cancelPlacement();

    const def = FurnitureManager.getById(furnitureId);
    if (!def) {
      console.warn(`Cannot start furniture placement. Unknown furnitureId: ${furnitureId}`);
      return;
    }

    const map = MapManager.getMap(this.currentMapId);
    if (!FurnitureManager.canPlaceOnMap(def, map)) {
      console.warn(
        `Cannot place ${def.name} on map ${map.id}. ` +
        `Placement type: ${def.placement}, map category: ${map.category}`
      );
      return;
    }

    const ghost = await this.createPlacementGhost(def, 0);
    if (!ghost) return;

    ghost.alpha = 0.58;
    ghost.eventMode = 'none';
    ghost.rotation = 0;

    labelPixiObject(ghost, `placementGhost:${furnitureId}`);
    this.debugLayer.addChild(ghost);

    this.placement = {
      furnitureId,
      ghost,
      rotation: 0
    };

    this.callbacks.onPrompt?.('Placement mode: move mouse, click to place ・ R rotate ・ Esc cancel');
  }

  private async createPlacementGhost(
    def: NonNullable<ReturnType<typeof FurnitureManager.getById>>,
    rotation: number
  ): Promise<Sprite | null> {
    const spritePath = FurnitureManager.getSpritePath(def, rotation);

    try {
      const texture = await Assets.load<Texture>(spritePath);
      const ghost = new Sprite(texture);
      ghost.anchor.set(0.5, 1);
      ghost.width = def.w;
      ghost.height = def.h;
      return ghost;
    } catch (error) {
      console.warn(
        `Failed to load furniture sprite for placement: ${spritePath}. Using fallback ghost.`,
        error
      );

      const graphics = new Graphics();
      graphics.rect(-def.w / 2, -def.h, def.w, def.h).fill(0x66ccff, 0.28);
      graphics.rect(-def.w / 2, -def.h, def.w, def.h).stroke({
        color: 0x66ccff,
        width: 2
      });
      graphics.circle(0, 0, 3).fill(0xffff66);

      const texture = this.app.renderer.generateTexture(graphics);
      const ghost = new Sprite(texture);
      ghost.anchor.set(0.5, 1);
      return ghost;
    }
  }

  private cancelPlacement(): void {
    if (this.placement?.ghost) {
      this.placement.ghost.destroy();
    }

    this.placement = null;
  }

  private async rotatePlacement(): Promise<void> {
    if (!this.placement?.ghost) return;

    this.placement.rotation = FurnitureManager.nextRotation(this.placement.rotation);

    const def = FurnitureManager.getById(this.placement.furnitureId);
    if (!def) return;

    const spritePath = FurnitureManager.getSpritePath(def, this.placement.rotation);

    try {
      const texture = await Assets.load<Texture>(spritePath);
      this.placement.ghost.texture = texture;
      this.placement.ghost.width = def.w;
      this.placement.ghost.height = def.h;

      // Directional furniture sprites already represent rotation.
      this.placement.ghost.rotation = 0;
    } catch (error) {
      console.warn(`Failed to load rotated furniture sprite: ${spritePath}`, error);

      // If art is missing, rotate the fallback box so the player still sees direction changing.
      this.placement.ghost.rotation = (this.placement.rotation * Math.PI) / 180;
    }
  }

  private worldPointFromMouse(event: MouseEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();

    return {
      x: this.world.pivot.x + (event.clientX - rect.left),
      y: this.world.pivot.y + (event.clientY - rect.top)
    };
  }

  private updatePlacementGhost(event: MouseEvent): void {
    if (!this.placement?.ghost) return;

    const point = this.worldPointFromMouse(event);
    const snapped = PlacementManager.snapPoint(point.x, point.y);

    this.placement.ghost.position.set(snapped.x, snapped.y);
  }

  private placeGhost(event: MouseEvent): void {
    if (!this.placement) return;

    const point = this.worldPointFromMouse(event);
    const snapped = PlacementManager.snapPoint(point.x, point.y);
    const map = MapManager.getMap(this.currentMapId);

    const placementCheck = PlacementManager.canPlace(
      this.profile,
      map,
      this.placement.furnitureId,
      snapped.x,
      snapped.y
    );

    if (!placementCheck.ok) {
      console.warn(placementCheck.reason);
      return;
    }

    const placed: PlacedFurniture = {
      instanceId: PlacementManager.createInstanceId(),
      furnitureId: this.placement.furnitureId,
      mapId: this.currentMapId,
      x: snapped.x,
      y: snapped.y,
      rotation: this.placement.rotation
    };

    this.profile = {
      ...this.profile,
      placedFurniture: [...this.profile.placedFurniture, placed]
    };

    this.cancelPlacement();
    this.redrawFurniture();
    this.callbacks.onFurniturePlaced?.(this.profile.placedFurniture);
  }

  // ---------------------------------------------------------------------------
  // Debug overlay
  // ---------------------------------------------------------------------------

  private redrawDebug(): void {
    this.debugLayer.removeChildren();
    this.drawDebug(this.currentMapId);
  }

  private drawDebug(id: MapId): void {
    if (!this.debugColliders) return;

    const map = MapManager.getMap(id);
    const graphics = new Graphics();

    this.drawDebugMapBounds(graphics, map.width, map.height);
    this.drawDebugSolidColliders(graphics);
    this.drawDebugDoorTriggers(graphics, id);
    this.drawDebugNpcRanges(graphics, id);
    this.drawDebugPlayerCollider(graphics);

    this.debugLayer.addChild(graphics);
  }

  private drawDebugMapBounds(graphics: Graphics, mapWidth: number, mapHeight: number): void {
    graphics
      .rect(
        PLAYER_BOUND_LEFT,
        PLAYER_BOUND_TOP,
        mapWidth - PLAYER_BOUND_LEFT - PLAYER_BOUND_RIGHT,
        mapHeight - PLAYER_BOUND_TOP - PLAYER_BOUND_BOTTOM
      )
      .stroke({
        color: 0xaa66ff,
        width: 3
      });
  }

  private drawDebugSolidColliders(graphics: Graphics): void {
    for (const collider of this.getSolidColliders()) {
      graphics.rect(collider.x, collider.y, collider.w, collider.h).fill(0xff0000, 0.28);
      graphics.rect(collider.x, collider.y, collider.w, collider.h).stroke({
        color: 0xff3333,
        width: 2
      });
    }
  }

  private drawDebugDoorTriggers(graphics: Graphics, mapId: MapId): void {
    for (const door of DoorManager.getDoorsForMap(mapId)) {
      graphics.rect(door.trigger.x, door.trigger.y, door.trigger.w, door.trigger.h).fill(0x3399ff, 0.28);
      graphics.rect(door.trigger.x, door.trigger.y, door.trigger.w, door.trigger.h).stroke({
        color: 0x66ccff,
        width: 2
      });
    }
  }

  private drawDebugNpcRanges(graphics: Graphics, mapId: MapId): void {
    for (const npc of NpcManager.getNpcsForMap(mapId)) {
      const size = npc.interactionRadius * 2;

      graphics
        .rect(npc.x - npc.interactionRadius, npc.y - npc.interactionRadius, size, size)
        .fill(0x00ff66, 0.12);

      graphics
        .rect(npc.x - npc.interactionRadius, npc.y - npc.interactionRadius, size, size)
        .stroke({
          color: 0x00ff66,
          width: 1
        });
    }
  }

  private drawDebugPlayerCollider(graphics: Graphics): void {
    const player = this.playerColliderAt(this.local.x, this.local.y);

    graphics.rect(player.x, player.y, player.w, player.h).fill(0xffff00, 0.35);
    graphics.rect(player.x, player.y, player.w, player.h).stroke({
      color: 0xffff00,
      width: 2
    });
  }

  // ---------------------------------------------------------------------------
  // Collision and interaction
  // ---------------------------------------------------------------------------

  private playerColliderAt(x: number, y: number): Rect {
    const width = 22;
    const topHeight = 16;
    const bottomOffset = 16;

    return {
      x: x - width / 2,
      y: y - topHeight,
      w: width,
      h: topHeight + bottomOffset
    };
  }

  private getSolidColliders(): Rect[] {
    return CollisionManager.getSolidColliders(this.currentMapId, this.profile);
  }

  private collidesAt(x: number, y: number): boolean {
    return CollisionManager.collides(
      this.playerColliderAt(x, y),
      this.getSolidColliders()
    );
  }

  private nearestNpc(): NpcDef | null {
    return InteractionManager.findNearestNpc(
      this.currentMapId,
      this.local.x,
      this.local.y
    );
  }

  private checkDoor(): void {
    if (this.transitionCooldown > 0) return;

    const door = InteractionManager.findWalkInDoor(
      this.currentMapId,
      this.local.x,
      this.local.y
    );

    if (!door) return;

    this.transitionCooldown = 0.55;
    this.loadMap(door.targetMapId, door.spawn);
  }

  // ---------------------------------------------------------------------------
  // Main update loop
  // ---------------------------------------------------------------------------

  private update(deltaSeconds: number): void {
    this.transitionCooldown = Math.max(0, this.transitionCooldown - deltaSeconds);

    this.handleDebugToggle();
    this.handleMenuInput();

    const blocked = this.isGameInputBlocked();

    this.handleNpcInput(blocked);
    this.updatePrompt(blocked);
    this.updateMovement(blocked, deltaSeconds);
    this.updateLocalPlayerSprite(deltaSeconds);
    this.savePositionPeriodically();

    if (this.debugColliders) {
      this.redrawDebug();
    }
  }

  private handleDebugToggle(): void {
    if (!this.input.consume('f2')) return;

    this.debugColliders = !this.debugColliders;
    this.redrawDebug();
  }

  private handleMenuInput(): void {
    if (this.input.consume('i')) {
      this.callbacks.onMenuToggle();
    }
  }

  private isGameInputBlocked(): boolean {
    return this.callbacks.isInputBlocked() || Boolean(this.placement);
  }

  private handleNpcInput(blocked: boolean): void {
    if (blocked || !this.input.consume('e')) return;

    const npc = this.nearestNpc();
    if (npc) {
      this.callbacks.onNpcInteract(npc);
    }
  }

  private updatePrompt(blocked: boolean): void {
    if (blocked) {
      this.callbacks.onPrompt?.(
        this.placement
          ? 'Click to place ・ R rotate ・ Esc cancel'
          : null
      );
      return;
    }

    this.callbacks.onPrompt?.(InteractionManager.getNpcPrompt(this.nearestNpc()));
  }

  private updateMovement(blocked: boolean, deltaSeconds: number): void {
    const movement = this.getMovementInput(blocked);
    const speed = this.input.running ? 200 : 160;

    this.local.moving = Boolean(movement.dx || movement.dy);

    const map = MapManager.getMap(this.currentMapId);

    const nextX = Math.max(
      PLAYER_BOUND_LEFT,
      Math.min(
        map.width - PLAYER_BOUND_RIGHT,
        this.local.x + movement.dx * speed * deltaSeconds
      )
    );

    const nextY = Math.max(
      PLAYER_BOUND_TOP,
      Math.min(
        map.height - PLAYER_BOUND_BOTTOM,
        this.local.y + movement.dy * speed * deltaSeconds
      )
    );

    if (!this.collidesAt(nextX, this.local.y)) {
      this.local.x = nextX;
    }

    if (!this.collidesAt(this.local.x, nextY)) {
      this.local.y = nextY;
    }

    if (!blocked) {
      this.checkDoor();
    }

    this.callbacks.onCoordinatesChanged?.(
      this.local.x,
      this.local.y,
      this.currentMapId
    );
  }

  private getMovementInput(blocked: boolean): { dx: number; dy: number } {
    let dx = 0;
    let dy = 0;

    if (blocked) {
      return { dx, dy };
    }

    if (this.input.left) {
      dx -= 1;
      this.local.direction = 'left';
    }

    if (this.input.right) {
      dx += 1;
      this.local.direction = 'right';
    }

    if (this.input.up) {
      dy -= 1;
      this.local.direction = 'up';
    }

    if (this.input.down) {
      dy += 1;
      this.local.direction = 'down';
    }

    if (dx && dy) {
      dx *= Math.SQRT1_2;
      dy *= Math.SQRT1_2;
    }

    return { dx, dy };
  }

  private updateLocalPlayerSprite(deltaSeconds: number): void {
    const sprite = this.players.get(this.local.userId);
    if (!sprite) return;

    sprite.position.set(this.local.x, this.local.y);
    sprite.update(
      this.local.moving,
      this.local.avatar,
      deltaSeconds,
      this.local.direction
    );

    this.world.pivot.set(
      sprite.x - this.app.screen.width / 2,
      sprite.y - this.app.screen.height / 2
    );
  }

  private savePositionPeriodically(): void {
    const now = performance.now();
    if (now - this.lastPositionSave <= POSITION_SAVE_INTERVAL_MS) return;

    this.lastPositionSave = now;
    this.callbacks.onPositionSave?.(
      this.currentMapId,
      this.local.x,
      this.local.y
    );
  }
}
