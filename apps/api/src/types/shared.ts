export interface OwnedFurnitureStack { furnitureId: string; count: number; }
export interface PlacedFurniture { instanceId: string; furnitureId: string; mapId: string; x: number; y: number; rotation: number; }
export interface ProgressPatch {
  addFlags?: string[];
  addKeyItems?: string[];
  currenciesDelta?: { holoCoins?: number; arcadeCoins?: number };
  currentMapId?: string;
  position?: { x: number; y: number };
  addFurniture?: { furnitureId: string; count?: number }[];
  setPlacedFurniture?: PlacedFurniture[];
}
