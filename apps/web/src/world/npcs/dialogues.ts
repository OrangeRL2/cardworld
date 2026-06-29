// apps/web/src/world/npcs/dialogues.ts

import type { NpcDialogueTable } from './dialogueTypes';
import { facilityNpcDialogues } from './facilityNpcDialogues';
import { townNpcDialogues } from './townNpcDialogues';

export const npcDialogues: NpcDialogueTable = {
  ...townNpcDialogues,
  ...facilityNpcDialogues
};
