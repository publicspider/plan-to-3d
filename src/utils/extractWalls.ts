// זיהוי קירות לפי גאומטריה: שני קווים מקבילים במרחק של עובי קיר. לא מסתמך על שמות שכבות.
type P = { x: number; y: number };
interface Seg { a: P; u: P; len: number; layer: string; used: [number, number][] }
export interface RawEntity {
  type: string; layer: string; flag?: number;
  startPoint?: P; endPoint?: P; vertices?: P[];
}
export interface FoundWall { start: P; end: P; thickness: number; layers: [string, string] }

const MIN_T = 0.07, MAX_T = 0.45, MIN_OVERLAP = 0.3; // במטרים
const UNITS: Record<number, number> = { 1: 0.0254, 4: 0.001, 5: 0.01, 6: 1 };

function toSegments(entities: RawEntity[], scale: number): Seg[] {
  const segs: Seg[] = [];
  const add = (p: P, q: P, layer: string) => {
    const dx = (q.x - p.x) * scale, dy = (q.y - p.y) * scale;
    const len = Math.hypot(dx, dy);
    if (len < MIN_OVERLAP) return;
    segs.push({ a: { x: p.x * scale, y: p.y * scale }, u: { x: dx / len, y: dy / len }, len, layer, used: [] });
  };
  for (const e of entities) {
    if (e.type === 'LINE' && e.startPoint && e.endPoint) add(e.startPoint, e.endPoint, e.layer);
    if (e.type === 'LWPOLYLINE' && e.vertices) {
      const v = e.vertices;
      for (let i = 1; i < v.length; i++) add(v[i - 1], v[i], e.layer);
      if (v.length > 2 && (e.flag ?? 0) & (512 | 1)) add(v[v.length - 1], v[0], e.layer);
    }
  }
  return segs;
}

function pairSegments(segs: Seg[]): FoundWall[] {
  const pairs: { s: Seg; t: Seg; d: number; from: number; to: number }[] = [];
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    for (let j = i + 1; j < segs.length; j++) {
      const t = segs[j];
      if (Math.abs(s.u.x * t.u.y - s.u.y * t.u.x) > 0.017) continue; // לא מקבילים
      const rx = t.a.x - s.a.x, ry = t.a.y - s.a.y;
      const d = rx * -s.u.y + ry * s.u.x; // מרחק ניצב עם סימן
      if (Math.abs(d) < MIN_T || Math.abs(d) > MAX_T) continue;
      const p0 = rx * s.u.x + ry * s.u.y;
      const p1 = p0 + t.len * (s.u.x * t.u.x + s.u.y * t.u.y);
      const from = Math.max(0, Math.min(p0, p1)), to = Math.min(s.len, Math.max(p0, p1));
      if (to - from >= MIN_OVERLAP) pairs.push({ s, t, d, from, to });
    }
  }
  pairs.sort((m, n) => Math.abs(m.d) - Math.abs(n.d));

  const walls: FoundWall[] = [];
  const busy = (s: Seg, from: number, to: number) =>
    s.used.some(([f, e]) => Math.min(e, to) - Math.max(f, from) > 0.1);
  for (const { s, t, d, from, to } of pairs) {
    // אותו קטע, בקואורדינטות של הקו השני
    const at = (k: number) =>
      (s.a.x + s.u.x * k - t.a.x) * t.u.x + (s.a.y + s.u.y * k - t.a.y) * t.u.y;
    const tFrom = Math.min(at(from), at(to)), tTo = Math.max(at(from), at(to));
    if (busy(s, from, to) || busy(t, tFrom, tTo)) continue;
    s.used.push([from, to]);
    t.used.push([tFrom, tTo]);
    const point = (k: number) => ({
      x: s.a.x + s.u.x * k - (s.u.y * d) / 2,
      y: s.a.y + s.u.y * k + (s.u.x * d) / 2,
    });
    walls.push({ start: point(from), end: point(to), thickness: Math.abs(d), layers: [s.layer, t.layer] });
  }
  return walls;
}

const length = (w: FoundWall) => Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);

// מדרגות נראות כמו הרבה "קירות": 4 קטעים או יותר, מקבילים, באותו אורך וצמודים
function removeStairs(walls: FoundWall[]): FoundWall[] {
  const mid = (w: FoundWall) => ({ x: (w.start.x + w.end.x) / 2, y: (w.start.y + w.end.y) / 2 });
  const dir = (w: FoundWall) => {
    const len = length(w);
    return { x: (w.end.x - w.start.x) / len, y: (w.end.y - w.start.y) / len };
  };
  const alike = (a: FoundWall, b: FoundWall) => {
    const u = dir(a), v = dir(b), m = mid(a), n = mid(b);
    const along = Math.abs((n.x - m.x) * u.x + (n.y - m.y) * u.y);
    const across = Math.abs((n.x - m.x) * u.y - (n.y - m.y) * u.x);
    return length(a) < 2 && Math.abs(u.x * v.y - u.y * v.x) < 0.02 &&
      Math.abs(length(a) - length(b)) < 0.1 && along < 0.1 && across > 0.05 && across < 0.75;
  };
  const seen = new Set<FoundWall>(), stairs = new Set<FoundWall>();
  for (const first of walls) {
    if (seen.has(first)) continue;
    const group = [first];
    seen.add(first);
    for (let i = 0; i < group.length; i++) {
      for (const w of walls) {
        if (!seen.has(w) && alike(group[i], w)) { seen.add(w); group.push(w); }
      }
    }
    if (group.length >= 4) group.forEach((w) => stairs.add(w));
  }
  return walls.filter((w) => !stairs.has(w));
}

// קובץ אחד מכיל לרוב כמה שרטוטים: משאירים את הקבוצה המחוברת הגדולה ביותר
function largestCluster(walls: FoundWall[]): FoundWall[] {
  const box = walls.map((w) => ({
    x0: Math.min(w.start.x, w.end.x) - 0.75, x1: Math.max(w.start.x, w.end.x) + 0.75,
    y0: Math.min(w.start.y, w.end.y) - 0.75, y1: Math.max(w.start.y, w.end.y) + 0.75,
  }));
  const seen = new Set<number>();
  let best: FoundWall[] = [], bestTotal = 0;
  for (let i = 0; i < walls.length; i++) {
    if (seen.has(i)) continue;
    seen.add(i);
    const queue = [i];
    for (let q = 0; q < queue.length; q++) {
      const a = box[queue[q]];
      box.forEach((b, j) => {
        if (!seen.has(j) && a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1) {
          seen.add(j);
          queue.push(j);
        }
      });
    }
    const group = queue.map((k) => walls[k]);
    const total = group.reduce((sum, w) => sum + length(w), 0);
    if (total > bestTotal) { best = group; bestTotal = total; }
  }
  return best;
}

export function extractWalls(entities: RawEntity[], insUnits: number) {
  const scale = UNITS[insUnits] ?? 0.01;
  const warnings: string[] = [];
  if (!UNITS[insUnits]) warnings.push('הקובץ לא מגדיר יחידות. הנחתי סנטימטרים, יש לאמת מול מידה ידועה.');

  const segs = toSegments(entities, scale);
  // ציון לכל שכבה: כמה מאורך הקווים שלה יוצר זוגות בעובי של קיר
  const total: Record<string, number> = {}, paired: Record<string, number> = {};
  for (const s of segs) total[s.layer] = (total[s.layer] ?? 0) + s.len;
  const layers = Object.keys(total);
  for (const layer of layers) {
    const own = pairSegments(segs.filter((s) => s.layer === layer).map((s) => ({ ...s, used: [] })));
    paired[layer] = own.reduce((sum, w) => sum + length(w), 0);
  }
  const max = Math.max(0, ...Object.values(paired));
  const chosen = layers.filter((l) => paired[l] > 0.25 * max && (2 * paired[l]) / total[l] > 0.4);

  const all = pairSegments(segs.filter((s) => chosen.includes(s.layer)));
  const noStairs = removeStairs(all);
  const main = largestCluster(noStairs);
  if (chosen.length) warnings.push(`זוהו כשכבות קירות (ניחוש לפי גאומטריה): ${chosen.join(', ')}`);
  if (noStairs.length < all.length) warnings.push(`סוננו ${all.length - noStairs.length} קטעים שנראים כמו מדרגות.`);
  if (main.length < noStairs.length) warnings.push(`הושמטו ${noStairs.length - main.length} קטעים שאינם מחוברים לשרטוט הראשי.`);
  if (!main.length) warnings.push('לא זוהו קירות.');
  warnings.push('דלתות, חלונות וחדרים עדיין לא מזוהים. בלוקים ועקומות לא נסרקו לחיפוש קירות.');

  // מזיזים לראשית. Y שלילי כדי שהשרטוט יופיע בתוך המסך ב-2D
  const minX = Math.min(...main.flatMap((w) => [w.start.x, w.end.x]));
  const maxY = Math.max(...main.flatMap((w) => [w.start.y, w.end.y]));
  const move = (p: P) => ({ x: +(p.x - minX).toFixed(3), y: +(p.y - maxY).toFixed(3) });
  const walls = main.map((w) => ({
    ...w, start: move(w.start), end: move(w.end), thickness: +w.thickness.toFixed(3),
  }));
  return { walls, warnings, chosen };
}