// apps/web/src/world/maps/facilities.ts

import type { DoorDef, MapDef } from '../types';

export const facilityMaps: MapDef[] = [
  {
    id: 'arcade',
    name: 'Arcade',
    theme: 0x2f2555,
    width: 1024,
    height: 704,
    objects: [],
    colliders: []
  },
  {
    id: 'furniture_shop',
    name: 'Furniture Shop',
    theme: 0x5d4631,
    width: 1024,
    height: 704,
    objects: [],
    colliders: []
  },
  {
    id: 'armor_shop',
    name: 'Armor Shop',
    theme: 0x3f4656,
    width: 1024,
    height: 704,
    objects: [],
    colliders: []
  },
  {
    id: 'card_shop',
    name: 'Card Shop',
    theme: 0x285656,
    width: 1024,
    height: 704,
    objects: [],
    colliders: []
  }
];

export const facilityDoors: DoorDef[] = [
  {
    id: 'arcade_to_town',
    mapId: 'arcade',
    trigger: { x: 448, y: 650, w: 128, h: 36 },
    targetMapId: 'town_square',
    spawn: { x: 200, y: 288 },
    label: 'Exit'
  },
  {
    id: 'furniture_shop_to_town',
    mapId: 'furniture_shop',
    trigger: { x: 448, y: 650, w: 128, h: 36 },
    targetMapId: 'town_square',
    spawn: { x: 446, y: 288 },
    label: 'Exit'
  },
  {
    id: 'armor_shop_to_town',
    mapId: 'armor_shop',
    trigger: { x: 448, y: 650, w: 128, h: 36 },
    targetMapId: 'town_square',
    spawn: { x: 694, y: 288 },
    label: 'Exit'
  },
  {
    id: 'card_shop_to_town',
    mapId: 'card_shop',
    trigger: { x: 448, y: 650, w: 128, h: 36 },
    targetMapId: 'town_square',
    spawn: { x: 900, y: 288 },
    label: 'Exit'
  }
];
