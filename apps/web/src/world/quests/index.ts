// apps/web/src/world/quests/index.ts

import type { QuestDef } from './questTypes';
import { townFacilityTourQuest } from './townFacilityTour';

export const quests: QuestDef[] = [townFacilityTourQuest];
export { townFacilityTourQuest };
