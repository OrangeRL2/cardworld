// apps/web/src/world/maps/index.ts

import type { DoorDef, MapDef, MapId } from '../types';
import { facilityDoors, facilityMaps } from './facilities';
import { townSquareDoors, townSquareMap } from './townSquare';
import { westCityDoors, westCityMap } from './westCity';

const mapList: MapDef[] = [
  townSquareMap,
  westCityMap,
  ...facilityMaps
];

export const maps: Record<MapId, MapDef> = Object.fromEntries(
  mapList.map((map) => [map.id, map])
) as Record<MapId, MapDef>;

export const doors: DoorDef[] = [
  ...townSquareDoors,
  ...westCityDoors,
  ...facilityDoors
];
