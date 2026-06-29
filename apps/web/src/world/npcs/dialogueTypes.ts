// apps/web/src/world/npcs/dialogueTypes.ts

import type { ProgressPatch } from '../../types/shared';
import type { NpcDef, NpcId } from '../types';

export interface NpcDialogueContext {
  npc: NpcDef;
  flags: string[];
  keyItems: string[];
}

export interface NpcDialogueResult {
  lines: string[];
  patch: ProgressPatch;
}

export type NpcDialogueHandler = (context: NpcDialogueContext) => NpcDialogueResult;

export type NpcDialogueTable = Partial<Record<NpcId, NpcDialogueHandler>>;
