// apps/web/src/data/world.ts
// Compatibility bridge: old imports can keep using ../data/world,
// while the actual editable world data now lives under ../world/.

export type {
  DoorDef,
  MapColliderDef,
  MapDef,
  MapId,
  MapObjectDef,
  NpcDef,
  NpcId,
  Rect,
  SpawnPoint
} from '../world/types';

export { maps, doors } from '../world/maps';
export { npcs } from '../world/npcs';

export const facilityFlags = [
  'learned_card_shop',
  'learned_arcade',
  'learned_furniture_shop',
  'learned_armor_shop'
] as const;

export function questComplete(flags: string[]): boolean {
  return facilityFlags.every((flag) => flags.includes(flag));
}
