// apps/web/src/data/world.ts
// Compatibility bridge. Editable data now lives under apps/web/src/world/.

import { QuestManager } from '../world/managers/QuestManager';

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

export const facilityFlags = QuestManager.getFacilityFlags();
export const questComplete = (flags: string[]) => QuestManager.isQuestComplete('town_facility_tour', flags);
