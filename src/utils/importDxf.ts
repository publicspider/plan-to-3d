import DxfParser from 'dxf-parser';
import type { FloorPlan, Wall } from '../types/plan';

export interface ImportResult {
  plan: FloorPlan;
  warnings: string[];
}
interface DxfPoint {
  x: number;
  y: number;
}

interface DxfLineEntity {
  type: 'LINE';
  start?: DxfPoint;
  end?: DxfPoint;
  vertices?: DxfPoint[];
}

export function parseDxfToPlan(dxfText: string, fileName: string): ImportResult {
  // יוצרים מופע של הפרסר וממירים טקסט DXF לעץ אובייקטים של ישויות
  const parser = new DxfParser();
  const dxf = parser.parseSync(dxfText);

  // מפרידים בין תוצאה תקינה (walls) לבין אי-ודאות/דילוגים (warnings)
  const warnings: string[] = [];
  const walls: Wall[] = [];

  // בדיקת תקינות מוקדמת (Fail-fast): מונעת קריסה אם הקובץ ריק או לא מכיל entities
  if (!dxf || !dxf.entities || dxf.entities.length === 0) {
    return {
      plan: { walls: [], rooms: [], openings: [] } as unknown as FloorPlan,
      warnings: [`הקובץ "${fileName}" לא מכיל ישויות תקינות לקריאה.`],
    };
  }

  let wallIndex = 1;
  let skippedCount = 0;

  for (const entity of dxf.entities) {
    // מזהים רק קווים ישרים פשוטים (LINE) שיש להם לפחות 2 קואורדינטות
   if (entity.type === 'LINE') {
  const line = entity as unknown as DxfLineEntity;
  const start = line.start ?? line.vertices?.[0];
  const end = line.end ?? line.vertices?.[1];

  if (start && end && typeof start.x === 'number' && typeof start.y === 'number' && typeof end.x === 'number' && typeof end.y === 'number') {
    walls.push({
      id: `dxf-wall-${wallIndex++}`,
      start: { x: Number(start.x.toFixed(2)), y: Number(start.y.toFixed(2)) },
      end: { x: Number(end.x.toFixed(2)), y: Number(end.y.toFixed(2)) },
      thickness: 0.2,
      height: 2.8,
    } as Wall);
  } else {
    skippedCount++;
  }
} else {
  skippedCount++;
}
  }

  if (walls.length === 0) {
    warnings.push(`לא נמצאו קווים (LINE) בקובץ "${fileName}".`);
  }
  if (skippedCount > 0) {
    warnings.push(
      `דולגו ${skippedCount} ישויות לא נתמכות (כגון טקסטים/קשתות/פוליליינים מורכבים).`
    );
  }

  return {
    plan: {
      walls,
      rooms: [],
      openings: [],
    } as unknown as FloorPlan,
    warnings,
  };
}