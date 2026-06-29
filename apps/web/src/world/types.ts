// apps/web/src/world/types.ts

export type MapId =
  | 'town_square'
  | 'arcade'
  | 'furniture_shop'
  | 'armor_shop'
  | 'card_shop'
  | 'west_city';

export type NpcId =
  | 'achan'
  | 'pekora'
  | 'raden'
  | 'noel'
  | 'fubuki';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SpawnPoint {
  x: number;
  y: number;
}

export interface MapObjectDef {
  id: string;
  name: string;
  spritePath: string;
  x: number;
  y: number;
  w: number;
  h: number;
  collider?: Rect;
  zIndex?: number;
}

export interface MapColliderDef {
  id: string;
  name: string;
  rect: Rect;
}

export interface MapDef {
  id: MapId;
  name: string;
  theme: number;

  // Rendered/playable pixel dimensions of this map.
  // If a 1024x704 PNG is rendered at 2x, width/height should be 2048x1408.
  width: number;
  height: number;

  backgroundPath?: string;
  objects?: MapObjectDef[];
  colliders?: MapColliderDef[];
}

export interface DoorDef {
  id: string;
  mapId: MapId;
  trigger: Rect;
  targetMapId: MapId;
  spawn: SpawnPoint;
  label: string;
}

export interface NpcDef {
  id: NpcId;
  name: string;
  mapId: MapId;
  spritePath: string;

  // x/y = feet/base position.
  x: number;
  y: number;

  w: number;
  h: number;
  interactionRadius: number;
  collider?: Rect;
  flag: string;
}
