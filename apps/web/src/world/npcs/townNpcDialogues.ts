// apps/web/src/world/npcs/townNpcDialogues.ts

import type { NpcDialogueTable } from './dialogueTypes';
import { QuestManager } from '../managers/QuestManager';

export const townNpcDialogues: NpcDialogueTable = {
  achan: ({ flags, keyItems, npc }) => {
    if (!flags.includes('talked_to_achan_intro')) {
      return {
        lines: [
          'Welcome to Town Square!',
          'Visit the Card Shop, Arcade, Furniture Shop, and Armor Shop.',
          'The guides inside each facility will explain what you can do there.'
        ],
        patch: { addFlags: [npc.flag] }
      };
    }

    if (QuestManager.isQuestComplete('town_facility_tour', flags) && !keyItems.includes('hq_recommendation_letter')) {
      return {
        lines: [
          'You visited all of the town facilities. Excellent work!',
          'Please take this HQ Recommendation Letter.'
        ],
        patch: {
          addFlags: ['completed_town_tour'],
          addKeyItems: ['hq_recommendation_letter']
        }
      };
    }

    return {
      lines: [
        QuestManager.isQuestComplete('town_facility_tour', flags)
          ? 'You have completed the town tour.'
          : 'Keep visiting the facilities around Town Square.'
      ],
      patch: { addFlags: [npc.flag] }
    };
  }
};
