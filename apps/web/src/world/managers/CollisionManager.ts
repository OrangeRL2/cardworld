// apps/web/src/world/managers/CollisionManager.ts

import { MapManager } from './MapManager';
import { NpcManager } from './NpcManager';
import type { MapId, Rect } from '../types';

export class CollisionManager {
  static rectsOverlap(a: Rect, b: Rect): boolean {
    return (
      a.x < b.x + b.w &&
      a.x + a.w > b.x &&
      a.y < b.y + b.h &&
      a.y + a.h > b.y
    );
  }

  static getSolidColliders(mapId: MapId): Rect[] {
    const map = MapManager.getMap(mapId);

    const mapColliders = (map.colliders ?? [])
      .map((collider) => collider.rect);

    const objectColliders = (map.objects ?? [])
      .filter((object) => Boolean(object.collider))
      .map((object) => object.collider!);

    const npcColliders = NpcManager.getNpcsForMap(mapId)
      .filter((npc) => Boolean(npc.collider))
      .map((npc) => npc.collider!);

    return [
      ...mapColliders,
      ...objectColliders,
      ...npcColliders
    ];
  }

  static collides(player: Rect, colliders: Rect[]): boolean {
    return colliders.some((collider) => this.rectsOverlap(player, collider));
  }
}
