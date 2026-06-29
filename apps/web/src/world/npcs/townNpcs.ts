// apps/web/src/world/npcs/townNpcs.ts

import type { NpcDef } from '../types';

export const townNpcs: NpcDef[] = [
  {
    id: 'achan',
    name: 'A-chan',
    mapId: 'town_square',
    spritePath: '/assets/world/npcs/achan.png',
    x: 512,
    y: 390,
    w: 32,
    h: 48,
    interactionRadius: 64,
    flag: 'talked_to_achan_intro'
  }
];
