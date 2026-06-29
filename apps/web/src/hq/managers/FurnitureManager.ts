import type { GameProfile, OwnedFurnitureStack, PlacedFurniture } from '../../types/shared';
import type { Rect, MapDef } from '../../world/types';
import { furnitureCatalog } from '../furniture/catalog';
import type { FurnitureCategory, FurnitureDef, PlacementKind } from '../furniture/furnitureTypes';

export class FurnitureManager {
  static getCatalog(): FurnitureDef[] { return furnitureCatalog; }
  static getCategories(): FurnitureCategory[] { return [...new Set(furnitureCatalog.map(f=>f.category))]; }
  static getById(id: string): FurnitureDef | undefined { return furnitureCatalog.find(f=>f.id===id); }
  static getForCategory(category: FurnitureCategory | 'all'): FurnitureDef[] { return category==='all' ? furnitureCatalog : furnitureCatalog.filter(f=>f.category===category); }
  static getOwnedCount(profile: GameProfile, furnitureId: string): number { return profile.ownedFurniture?.find(f=>f.furnitureId===furnitureId)?.count ?? 0; }
  static getPlacedCount(profile: GameProfile, furnitureId: string): number { return profile.placedFurniture?.filter(f=>f.furnitureId===furnitureId).length ?? 0; }
  static getAvailableCount(profile: GameProfile, furnitureId: string): number { return Math.max(0, this.getOwnedCount(profile, furnitureId)-this.getPlacedCount(profile, furnitureId)); }
  static canBuy(profile: GameProfile, furniture: FurnitureDef): boolean { return typeof furniture.price === 'number' && profile.currencies.holoCoins >= furniture.price; }
  static canPlaceOnMap(furniture: FurnitureDef, map: MapDef): boolean {
    if (furniture.placement === 'both') return map.category === 'hq_room' || map.category === 'hq_garden';
    if (furniture.placement === 'indoor') return map.category === 'hq_room';
    if (furniture.placement === 'garden') return map.category === 'hq_garden';
    return false;
  }
  static getCollisionRect(furniture: FurnitureDef, x: number, y: number): Rect | null {
    if (!furniture.solid || !furniture.collisionFromCenter) return null;
    const c = furniture.collisionFromCenter;
    return { x: x + c.x, y: y + c.y, w: c.w, h: c.h };
  }
  static getPlacedCollision(placed: PlacedFurniture): Rect | null {
    const def = this.getById(placed.furnitureId);
    return def ? this.getCollisionRect(def, placed.x, placed.y) : null;
  }
}
