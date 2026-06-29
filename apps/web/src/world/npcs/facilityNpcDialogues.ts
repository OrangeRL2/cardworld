// apps/web/src/world/npcs/facilityNpcDialogues.ts

import type { NpcDialogueTable } from './dialogueTypes';

export const facilityNpcDialogues: NpcDialogueTable = {
  pekora: ({ flags }) => ({
    lines: [
      'Welcome to the Arcade, peko!',
      'Take these starter arcade coins for when the machines are ready.'
    ],
    patch: flags.includes('received_arcade_starter_coins')
      ? { addFlags: ['learned_arcade'] }
      : {
          addFlags: ['learned_arcade', 'received_arcade_starter_coins'],
          currenciesDelta: { arcadeCoins: 1000 }
        }
  }),

  raden: () => ({
    lines: [
      'Welcome to the Furniture Shop.',
      'Once HQ opens, you will buy furniture and decorate your interior here.'
    ],
    patch: { addFlags: ['learned_furniture_shop'] }
  }),

  noel: () => ({
    lines: [
      'Welcome to the Armor Shop.',
      'Armor will help you prepare for expeditions and tougher battles.'
    ],
    patch: { addFlags: ['learned_armor_shop'] }
  }),

  fubuki: () => ({
    lines: [
      'Welcome to the Card Shop!',
      'You will be able to open packs here just like in the Discord bot.'
    ],
    patch: { addFlags: ['learned_card_shop'] }
  })
};
