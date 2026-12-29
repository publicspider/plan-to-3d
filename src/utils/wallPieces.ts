// מחלק קיר לקופסאות כך שבמקום של כל דלת וחלון נשאר חור אמיתי
export interface Hole { offset: number; width: number; height: number; sillHeight: number }
export interface Piece { from: number; to: number; bottom: number; top: number } // from/to לאורך הקיר

export function wallPieces(length: number, wallHeight: number, holes: Hole[]): Piece[] {
  const pieces: Piece[] = [];
  const add = (from: number, to: number, bottom: number, top: number) => {
    if (to - from > 0.001 && top - bottom > 0.001) pieces.push({ from, to, bottom, top });
  };
  let cursor = 0;
  for (const h of [...holes].sort((a, b) => a.offset - b.offset)) {
    const from = Math.max(cursor, h.offset - h.width / 2);
    const to = Math.min(length, h.offset + h.width / 2);
    if (to <= from) continue;
    add(cursor, from, 0, wallHeight); // קיר מלא לפני הפתח
    add(from, to, 0, h.sillHeight); // מתחת לחלון
    add(from, to, h.sillHeight + h.height, wallHeight); // משקוף
    cursor = to;
  }
  add(cursor, length, 0, wallHeight);
  return pieces;
}