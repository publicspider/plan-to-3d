import { Dwg_File_Type, LibreDwg } from '@mlightcad/libredwg-web';

// קבצי ה-WASM צריכים להיות ב-public/wasm
let engine: ReturnType<typeof LibreDwg.create> | undefined;

export async function readDwg(file: File) {
  engine ??= LibreDwg.create('/wasm');
  const lib = await engine;
  const dwg = lib.dwg_read_data(await file.arrayBuffer(), Dwg_File_Type.DWG);
  if (!dwg) throw new Error('לא ניתן לקרוא את קובץ ה-DWG');
  try {
    return lib.convert(dwg);
  } finally {
    lib.dwg_free(dwg);
  }
}

// סיכום בלי קואורדינטות: כמה ישויות מכל סוג יש בכל שכבה
export function summarizeDwg(db: Awaited<ReturnType<typeof readDwg>>) {
  const layers: Record<string, Record<string, number>> = {};
  for (const e of db.entities) {
    const layer = (layers[e.layer] ??= {});
    layer[e.type] = (layer[e.type] ?? 0) + 1;
  }
  return layers;
}