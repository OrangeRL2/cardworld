import { Application, Container, Graphics, Text } from 'pixi.js';
import { Input } from './Input';
import { AvatarSprite } from '../entities/AvatarSprite';
import { connectGameSocket, type GameSocket } from '../net/socket';
import type { GameProfile, OnlinePlayerState } from '../types/shared';
import { normalizeAvatarLoadout } from '../types/shared';
import { doors, maps, npcs, type MapId, type NpcDef } from '../data/world';

export interface PixiGameCallbacks {
  isInputBlocked: () => boolean;
  onMenuToggle: () => void;
  onNpcInteract: (npc: NpcDef) => void;
  onMapChanged?: (mapId: MapId) => void;
  onPrompt?: (text: string | null) => void;
}

function safeMapId(value: string | undefined): MapId {
  return value && value in maps ? value as MapId : 'town_square';
}

export class PixiGame {
  private app = new Application();
  private world = new Container();
  private mapLayer = new Container();
  private npcLayer = new Container();
  private input = new Input();
  private socket: GameSocket | null = null;
  private players = new Map<string, AvatarSprite>();
  private local: OnlinePlayerState;
  private currentMapId: MapId;
  private transitionCooldown = 0;

  constructor(private canvas: HTMLCanvasElement, profile: GameProfile, private cb: PixiGameCallbacks) {
    const mapId = safeMapId(profile.currentMapId);
    const oldMapWasValid = mapId === profile.currentMapId;
    this.currentMapId = mapId;

    this.local = {
      userId: profile.userId,
      displayName: profile.displayName,
      mapId: this.currentMapId,
      x: oldMapWasValid ? profile.position.x : 512,
      y: oldMapWasValid ? profile.position.y : 390,
      direction: 'down',
      moving: false,
      avatar: normalizeAvatarLoadout(profile.avatar)
    };
  }

  async start(): Promise<void> {
    await this.app.init({ canvas: this.canvas, background: '#15202b', resizeTo: window, antialias: false });
    this.world.addChild(this.mapLayer, this.npcLayer);
    this.app.stage.addChild(this.world);
    this.loadMap(this.currentMapId, { x: this.local.x, y: this.local.y });

    const sprite = new AvatarSprite(this.local.userId, this.local.displayName, this.local.avatar);
    this.players.set(this.local.userId, sprite);
    this.world.addChild(sprite);

    this.socket = connectGameSocket();
    this.app.ticker.add((ticker) => this.update(ticker.deltaMS / 1000));
  }

  private loadMap(id: MapId, spawn: { x: number; y: number }): void {
    const mapId = safeMapId(id);
    this.currentMapId = mapId;
    this.local.mapId = mapId;
    this.local.x = spawn.x;
    this.local.y = spawn.y;
    this.mapLayer.removeChildren();
    this.npcLayer.removeChildren();
    this.drawMap(mapId);
    this.drawNpcs(mapId);
    this.cb.onMapChanged?.(mapId);
  }

  private drawMap(id: MapId): void {
    const g = new Graphics();
    const map = (maps as any)[id] ?? maps.town_square;
    const theme = map.theme;

    for (let y = 0; y < 22; y++) {
      for (let x = 0; x < 32; x++) {
        g.rect(x * 32, y * 32, 32, 32).fill((x + y) % 2 ? theme : theme + 0x080808);
      }
    }

    if (id === 'town_square') {
      const buildings = [
        ['Arcade', 120, 126, 160, 120, 0x4c3d6d],
        ['Furniture', 360, 130, 170, 116, 0x684c33],
        ['Armor', 610, 132, 170, 116, 0x46546d],
        ['Card Shop', 820, 128, 160, 118, 0x2f5d5d]
      ] as const;

      for (const [label, x, y, w, h, color] of buildings) {
        g.rect(x, y, w, h).fill(color);
        g.rect(x + w / 2 - 24, y + h - 26, 48, 26).fill(0x101624);
        const text = new Text({ text: label, style: { fill: 0xffffff, fontSize: 12 } });
        text.anchor.set(0.5);
        text.position.set(x + w / 2, y - 10);
        this.mapLayer.addChild(text);
      }
    } else {
      g.rect(112, 92, 800, 540).fill(theme + 0x101010);
      g.rect(448, 650, 128, 36).fill(0x111827);
      const title = new Text({ text: map.name, style: { fill: 0xffffff, fontSize: 20 } });
      title.anchor.set(0.5);
      title.position.set(512, 136);
      this.mapLayer.addChild(title);
    }

    for (const door of doors.filter((door: any) => door.mapId === id)) {
      g.rect(door.x, door.y, door.w, door.h).fill(0x6bd7ff, 0.35);
    }

    this.mapLayer.addChildAt(g, 0);
  }

  private drawNpcs(id: MapId): void {
    for (const npc of npcs.filter((item) => item.mapId === id)) {
      const container = new Container();
      const g = new Graphics();
      g.circle(0, 0, 18).fill(npc.color);
      g.rect(-9, 12, 18, 26).fill(npc.color - 0x111111);
      const label = new Text({ text: npc.name, style: { fill: 0xffffff, fontSize: 11 } });
      label.anchor.set(0.5, 1);
      label.y = -22;
      container.addChild(g, label);
      container.position.set(npc.x, npc.y);
      this.npcLayer.addChild(container);
    }
  }

  private nearestNpc(): NpcDef | null {
    let best: NpcDef | null = null;
    let bestDistance = 9999;
    for (const npc of npcs.filter((item) => item.mapId === this.currentMapId)) {
      const distance = Math.hypot(npc.x - this.local.x, npc.y - this.local.y);
      if (distance < 64 && distance < bestDistance) {
        best = npc;
        bestDistance = distance;
      }
    }
    return best;
  }

  private checkDoor(): void {
    if (this.transitionCooldown > 0) return;

    const door = doors.find((item: any) =>
      item.mapId === this.currentMapId &&
      this.local.x >= item.x && this.local.x <= item.x + item.w &&
      this.local.y >= item.y && this.local.y <= item.y + item.h
    ) as any;

    if (!door) return;
    this.transitionCooldown = 0.55;
    this.loadMap(door.targetMapId, door.spawn);
  }

  private update(deltaSeconds: number): void {
    this.transitionCooldown = Math.max(0, this.transitionCooldown - deltaSeconds);

    if (this.input.consume('i')) this.cb.onMenuToggle();

    const blocked = this.cb.isInputBlocked();

    if (!blocked && this.input.consume('e')) {
      const npc = this.nearestNpc();
      if (npc) this.cb.onNpcInteract(npc);
    }

    const npc = this.nearestNpc();
    this.cb.onPrompt?.(!blocked && npc ? `Press E: Talk to ${npc.name}` : null);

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
    this.local.x = Math.max(24, Math.min(1000, this.local.x + dx * speed * deltaSeconds));
    this.local.y = Math.max(32, Math.min(680, this.local.y + dy * speed * deltaSeconds));

    if (!blocked) this.checkDoor();

    const sprite = this.players.get(this.local.userId);
    if (sprite) {
      sprite.position.set(this.local.x, this.local.y);
      sprite.update(this.local.moving, this.local.avatar, deltaSeconds, this.local.direction);
      this.world.pivot.set(sprite.x - this.app.screen.width / 2, sprite.y - this.app.screen.height / 2);
    }
  }
}
