import type { GameProfile, PlacedFurniture } from '../../types/shared';
import type { MapDef, Rect } from '../../world/types';
import { CollisionManager } from '../../world/managers/CollisionManager';
import { FurnitureManager } from './FurnitureManager';

const GRID_SIZE = 16;
export class PlacementManager {
  static snap(value: number): number { return Math.round(value / GRID_SIZE) * GRID_SIZE; }
  static snapPoint(x:number,y:number): {x:number;y:number} { return { x:this.snap(x), y:this.snap(y) }; }
  static createInstanceId(): string { return `f_${Date.now()}_${Math.random().toString(36).slice(2,8)}`; }
  static isInsideZone(map: MapDef, x:number, y:number, kind:'indoor'|'garden'|'both'): boolean {
    const zones = map.placementZones ?? [];
    if (!zones.length) return map.category === 'hq_room' || map.category === 'hq_garden';
    return zones.some(z => (kind==='both' || z.kind===kind) && x>=z.rect.x && x<=z.rect.x+z.rect.w && y>=z.rect.y && y<=z.rect.y+z.rect.h);
  }
  static canPlace(profile: GameProfile, map: MapDef, furnitureId: string, x:number, y:number): {ok:boolean; reason?:string} {
    const def = FurnitureManager.getById(furnitureId);
    if (!def) return {ok:false, reason:'Unknown furniture'};
    if (!FurnitureManager.canPlaceOnMap(def, map)) return {ok:false, reason:'Cannot place this furniture here'};
    if (FurnitureManager.getAvailableCount(profile, furnitureId) <= 0) return {ok:false, reason:'No available copies'};
    if (!this.isInsideZone(map, x, y, def.placement)) return {ok:false, reason:'Outside placement zone'};
    const rect = FurnitureManager.getCollisionRect(def, x, y);
    if (rect) {
      const placedRects = (profile.placedFurniture ?? []).filter(p=>p.mapId===map.id).map(p=>FurnitureManager.getPlacedCollision(p)).filter(Boolean) as Rect[];
      const staticColliders = [] as Rect[]; // static map collision is checked by PixiGame via CollisionManager when moving; avoid blocking decoration near walls too aggressively
      if ([...placedRects, ...staticColliders].some(c=>CollisionManager.rectsOverlap(rect,c))) return {ok:false, reason:'Furniture overlaps another solid furniture item'};
    }
    return {ok:true};
  }
}
