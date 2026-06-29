import type { Rect, MapId } from '../../world/types';
export type FurnitureCategory = 'chairs'|'tables'|'shelves'|'electronics'|'beds'|'plants'|'decor'|'garden';
export type PlacementKind = 'indoor'|'garden'|'both';
export interface FurnitureDef { id:string; name:string; category:FurnitureCategory; spritePath:string; previewPath:string; w:number; h:number; centerOffset?:{x:number;y:number}; collisionFromCenter?:Rect; solid:boolean; price?:number; placement:PlacementKind; questReward?:boolean; description?:string }
export interface PlacedFurnitureView { instanceId:string; furnitureId:string; mapId:MapId|string; x:number; y:number; rotation:number }
