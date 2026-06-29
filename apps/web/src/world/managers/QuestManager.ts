// apps/web/src/world/managers/QuestManager.ts

import { quests } from '../quests';
import type { QuestDef, QuestViewModel } from '../quests/questTypes';

export class QuestManager {
  static getAllQuests(): QuestDef[] {
    return quests;
  }

  static getQuest(id: string): QuestDef | undefined {
    return quests.find((quest) => quest.id === id);
  }

  static isQuestComplete(questId: string, flags: string[]): boolean {
    const quest = this.getQuest(questId);
    return quest ? quest.steps.every((step) => flags.includes(step.requiredFlag)) : false;
  }

  static getQuestViewModels(flags: string[]): QuestViewModel[] {
    return quests.map((quest) => ({
      id: quest.id,
      title: quest.title,
      description: quest.description,
      completeMessage: quest.completeMessage,
      incompleteMessage: quest.incompleteMessage,
      completed: quest.steps.every((step) => flags.includes(step.requiredFlag)),
      steps: quest.steps.map((step) => ({
        id: step.id,
        label: step.label,
        completed: flags.includes(step.requiredFlag)
      }))
    }));
  }

  static getFacilityFlags(): string[] {
    const quest = this.getQuest('town_facility_tour');
    return quest ? quest.steps.map((step) => step.requiredFlag) : [];
  }
}
