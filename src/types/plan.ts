export type UnitType = 'mm' | 'cm' | 'm';

export interface Point2D {
  x: number; // במטרים
  y: number; // במטרים
}

export interface Wall {
  id: string;
  start: Point2D;
  end: Point2D;
  thickness: number; // במטרים
  height: number; // ברירת מחדל: 2.60 מ'
  isExterior?: boolean;
  confidence: number; // 0 עד 1
}

export type OpeningType = 'door' | 'window';

export interface Opening {
  id: string;
  wallId: string;
  type: OpeningType;
  offset: number; // מרחק מנקודת ההתחלה של הקיר במטרים
  width: number; // במטרים
  height: number; // למשל 2.10 לדלת, 1.20 לחלון
  sillHeight: number; // גובה אדן מהרצפה (0 לדלת, 0.90 לחלון)
  confidence: number;
}

export type RoomType = 'room' | 'balcony';

export interface Room {
  id: string;
  name: string;
  type: RoomType; // מרפסת היא מרחב פתוח עם מעקה נמוך, לא חדר סגור
  outline: Point2D[];
  area: number; // מ"ר
  parapetHeight?: number; // למשל 1.05 מ' למרפסת
  confidence: number;
  ceilingHeight?: number;
}

export type WarningSeverity = 'info' | 'warning' | 'error';

export interface PlanWarning {
  id: string;
  severity: WarningSeverity;
  message: string;
  relatedIds?: string[];
}

export interface FloorPlan {
  id: string;
  sourceFileName: string;
  detectedUnit: UnitType;
  ceilingHeight: number; // 2.60 מ'
  walls: Wall[];
  openings: Opening[];
  rooms: Room[];
  warnings: PlanWarning[];
}