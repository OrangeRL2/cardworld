// apps/web/src/world/maps/westCity.ts

import type { DoorDef, MapDef } from '../types';

export const westCityMap: MapDef = {
  id: 'west_city',
  name: 'West City',
theme: 0x718285,

  // town_square.png is currently rendered at TILE_RENDER_SCALE = 2 in PixiGame.ts.
  width: 2048,
  height: 1408,
  backgroundPath: '/assets/world/maps/town_square.png',

  // Add this file when ready:
  // backgroundPath: '/assets/world/maps/west_city.png',
  objects: [],
  colliders: []
};

export const westCityDoors: DoorDef[] = [
  {
    id: 'west_city_to_town',
    mapId: 'west_city',
    trigger: { x: 448, y: 600, w: 128, h: 36 },
    targetMapId: 'town_square',
    spawn: { x: 126, y: 350 },
    label: 'Exit'
  }
];
