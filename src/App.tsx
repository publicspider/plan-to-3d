import { useEffect, useMemo, useState } from 'react'; // >>> חדש: הוספנו useMemo לחישוב אזהרות בלי לחשב מחדש בכל רנדר מיותר
import { mockFloorPlan } from './data/mockPlan';
import { Plan2DView } from './components/Plan2DView';
import { getWallLength } from './utils/geometry'; // >>> חדש: חישוב אורך קיר במטרים לבדיקת אזהרות ולהצגה בפאנל
import type { FloorPlan, PlanWarning } from './types/plan'; // >>> חדש: טיפוסים של התוכנית ואזהרות (PlanWarning)
import { Plan3DView } from './components/Plan3DView';
import { parseDxfToPlan } from './utils/importDxf';
import { readDwg } from './utils/readDwg';
import { extractWalls, type RawEntity } from './utils/extractWalls';
// >>> חדש: מבנה שמחזיק היסטוריה של שינויים בתוכנית
interface HistoryEntry {
  plan: FloorPlan;
  label: string; // שם הפעולה, להצגה על הכפתור
}
interface HistoryState {
  past: HistoryEntry[];   // גרסאות קודמות (בשביל Undo)
  present: FloorPlan;  // התוכנית הנוכחית שמוצגת עכשיו
  future: HistoryEntry[];   // גרסאות שבוטלו ע"י Undo (בשביל Redo)
}
interface DraftValues {
  thickness: string;
  endX: string;
  width: string;
  offset: string;
  roomName: string;
  ceilingHeight: string;
}

// >>> חדש: פונקציה שבודקת אם יש בעיות/חריגות בנתוני התוכנית ומחזירה מערך PlanWarning
function validatePlan(plan: FloorPlan): PlanWarning[] {
  const warnings: PlanWarning[] = [];
  const wallMap = new Map(plan.walls.map((w) => [w.id, w])); // מפה מהירה למציאת קיר לפי wallId

  for (const wall of plan.walls) {
    const len = getWallLength(wall);
    if (len <= 0.1) {
      warnings.push({
        id: `warn-wall-len-${wall.id}`,
        relatedIds: [wall.id],
        severity: 'error',
        message: `קיר "${wall.id}" קצר מדי או בעל אורך לא תקין (${len.toFixed(2)} מ').`,
      });
    }
    if (wall.thickness <= 0 || wall.thickness > 1) {
      warnings.push({
        id: `warn-wall-thick-${wall.id}`,
        relatedIds: [wall.id],
        severity: 'warning',
        message: `עובי קיר "${wall.id}" חריג (${wall.thickness.toFixed(2)} מ').`,
      });
    }
  }

  for (const opening of plan.openings) {
    const wall = wallMap.get(opening.wallId);
    if (!wall) {
      warnings.push({
        id: `warn-open-wall-${opening.id}`,
        relatedIds: [opening.id],
        severity: 'error',
        message: `פתח "${opening.id}" משויך לקיר לא קיים (${opening.wallId}).`,
      });
      continue;
    }
    const wallLen = getWallLength(wall);
    if (opening.offset < 0 || opening.offset + opening.width > wallLen + 0.001) {
      warnings.push({
        id: `warn-open-bounds-${opening.id}`,
        relatedIds: [opening.id],
        severity: 'warning',
        message: `פתח "${opening.id}" חורג מאורך הקיר (${wallLen.toFixed(2)} מ').`,
      });
    }
  }

  return warnings;
}

export function App() {
  // >>> חדש: במקום להחזיק רק mockFloorPlan רגיל, מחזיקים היסטוריה מלאה (past / present / future)
  const [history, setHistory] = useState<HistoryState>({
    past: [],
    present: mockFloorPlan,
    future: [],
  });

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'2d' | '3d'>('2d');

  // >>> חדש: קיצורים נוחים לקריאה
  const plan = history.present;
  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  // >>> חדש: מחשב אזהרות רק כשהתוכנית (plan) משתנה
  const warnings = useMemo(() => validatePlan(plan), [plan]);

  //present=>future
  const commitPlanChange = (label: string, updater: (current: FloorPlan) => FloorPlan) => {
    setHistory((prev) => {
      const nextPresent = updater(prev.present);
      if (nextPresent === prev.present) return prev;
      return {
        past: [...prev.past, { plan: prev.present, label }],
        present: nextPresent,
        future: [],
      };
    });
  };

  // >>> חדש: מחזיר צעד אחד אחורה ב-past ומכניס את הנוכחי לראש future
  const handleUndo = () => {
    setHistory((prev) => {
      if (prev.past.length === 0) return prev;
      const previous = prev.past[prev.past.length - 1];
      const newPast = prev.past.slice(0, -1);
      return {
        past: newPast,
        present: previous.plan,
        future: [{ plan: prev.present, label: previous.label }, ...prev.future],
      };
    });
  };

  // >>> חדש: מחזיר צעד אחד קדימה מתוך future ומכניס את הנוכחי ל-past
  const handleRedo = () => {
    setHistory((prev) => {
      if (prev.future.length === 0) return prev;
      const next = prev.future[0];
      const newFuture = prev.future.slice(1);
      return {
        past: [...prev.past, { plan: prev.present, label: next.label }],
        present: next.plan,
        future: newFuture,
      };
    });
  };

  // >>> חדש: מוצא את האובייקט הנבחר לפי selectedId כדי להציג לו שדות עריכה מתאימים
  const selectedWall = plan.walls.find((w) => w.id === selectedId) ?? null;
  const selectedOpening = plan.openings.find((o) => o.id === selectedId) ?? null;
  const selectedRoom = plan.rooms.find((r) => r.id === selectedId) ?? null;
  const [draft, setDraft] = useState<DraftValues>({
    thickness: '',
    endX: '',
    width: '',
    offset: '',
    roomName: '',
    ceilingHeight: '',
  });

  useEffect(() => {
    if (selectedWall) {
      setDraft((prev) => ({
        ...prev,
        thickness: String(selectedWall.thickness),
        endX: String(selectedWall.end.x),
      }));
    } else if (selectedOpening) {
      setDraft((prev) => ({
        ...prev,
        width: String(selectedOpening.width),
        offset: String(selectedOpening.offset),
      }));
    } else if (selectedRoom) {
      setDraft((prev) => ({
        ...prev,
        roomName: selectedRoom.name,
        ceilingHeight: String(selectedRoom.ceilingHeight ?? 2.6),
      }));
    }
  }, [
    selectedWall?.id,
    selectedWall?.thickness,
    selectedWall?.end.x,
    selectedOpening?.id,
    selectedOpening?.width,
    selectedOpening?.offset,
    selectedRoom?.id,
    selectedRoom?.name,
    selectedRoom?.ceilingHeight,
  ]);
  const [importWarnings, setImportWarnings] = useState<string[]>([]);

  const addOpening = (type: 'door' | 'window') => {
    if (!selectedWall) return;
    const len = getWallLength(selectedWall);
    const width = type === 'door' ? 0.9 : 1.2;
    // מחפשים מקום פנוי, קרוב ככל האפשר לאמצע הקיר
    const taken = plan.openings.filter((o) => o.wallId === selectedWall.id);
    const spots: number[] = [];
    for (let x = width / 2; x <= len - width / 2; x += 0.05) spots.push(x);
    const offset = spots
      .sort((a, b) => Math.abs(a - len / 2) - Math.abs(b - len / 2))
      .find((x) => taken.every((o) => Math.abs(o.offset - x) >= (o.width + width) / 2));
    if (offset === undefined) {
      setImportWarnings([`אין בקיר מקום פנוי לפתח ברוחב ${width} מ'.`]);
      return;
    }
    const id = `${type}-${Date.now()}`;
    commitPlanChange(type === 'door' ? 'הוספת דלת' : 'הוספת חלון', (curr) => ({
      ...curr,
      openings: [
        ...curr.openings,
        {
          id,
          wallId: selectedWall.id,
          type,
          offset: Number(offset.toFixed(2)),
          width,
          height: type === 'door' ? 2.1 : 1.2,
          sillHeight: type === 'door' ? 0 : 0.9,
          confidence: 1,
        },
      ],
    }));
    setSelectedId(id);
  };

  // מזיז את שני קצוות הקיר. הדלתות והחלונות זזים איתו
  const moveWall = (dx: number, dy: number) => {
    if (!selectedWall) return;
    const shift = (p: { x: number; y: number }) => ({
      x: Number((p.x + dx).toFixed(3)),
      y: Number((p.y + dy).toFixed(3)),
    });
    commitPlanChange('הזזת קיר', (curr) => ({
      ...curr,
      walls: curr.walls.map((w) =>
        w.id === selectedWall.id ? { ...w, start: shift(w.start), end: shift(w.end) } : w
      ),
    }));
  };

  const deleteOpening = () => {
    if (!selectedOpening) return;
    commitPlanChange('מחיקת פתח', (curr) => ({
      ...curr,
      openings: curr.openings.filter((o) => o.id !== selectedOpening.id),
    }));
    setSelectedId(null);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // בודקים סיומת קובץ מראש כדי לתת הודעה מדויקת במקום שגיאת פרסור גנרית
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext === 'dwg') {
      // שלב ניסוי: קוראים את הקובץ ומדפיסים סיכום לקונסול
      readDwg(file)
        .then((db) => {
          const found = extractWalls(db.entities as unknown as RawEntity[], db.header.INSUNITS ?? 0);
          if (found.walls.length) {
            commitPlanChange('ייבוא DWG', () => ({
              id: 'dwg-import',
              sourceFileName: file.name,
              detectedUnit: 'cm',
              ceilingHeight: 2.6,
              walls: found.walls.map((w, i) => ({
                id: `dwg-wall-${i + 1}`,
                start: w.start,
                end: w.end,
                thickness: w.thickness,
                height: 2.6,
                confidence: 0.5,
              })),
              openings: [],
              rooms: [],
              warnings: [],
            }));
            setSelectedId(null);
          }
          setImportWarnings([`זוהו ${found.walls.length} קטעי קיר.`, ...found.warnings]);
        })
        .catch((err) => setImportWarnings([`שגיאה בקריאת DWG: ${(err as Error).message}`]));
      e.target.value = '';
      return;
    }
    if (ext !== 'dxf') {
      setImportWarnings([`פורמט לא נתמך: .${ext}. אנא העלה קובץ DXF.`]);
      return;
    }

    // FileReader קורא את הקובץ אסינכרונית בצד הלקוח בלי להעלות לשרת
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || '');
        const { plan: importedPlan, warnings } = parseDxfToPlan(text, file.name);
        setImportWarnings(warnings);

        // מעדכנים את הסטייט הראשי דרך commitPlanChange כדי שהשינוי ייכנס להיסטוריית Undo/Redo
        if (importedPlan.walls.length > 0) {
          commitPlanChange('ייבוא DXF', () => importedPlan);
        }
      } catch (err) {
        setImportWarnings([`שגיאה בקריאת קובץ ה-DXF: ${(err as Error).message}`]);
      }
    };
    reader.readAsText(file);

    // מאפסים את ערך ה-input כדי שאם המשתמש יבחר שוב את אותו קובץ אחרי תיקון, אירוע onChange עדיין יופעל
    e.target.value = '';
  };

  return (
    <div
      style={{
        position: 'relative',
        width: '100vw',
        height: '100vh',
        overflow: 'hidden',
        background: '#111827',
        color: '#f8fafc',
      }}
    >
      {/* מעבירים ל-Plan2DView את התוכנית הנוכחית (plan) מתוך history.present */}
      {viewMode === '2d' ? (
        <Plan2DView
          plan={plan}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
      ) : (
        <Plan3DView
          plan={plan}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
      )}

      <button
        type="button"
        onClick={() => setViewMode((m) => (m === '2d' ? '3d' : '2d'))}
        style={{
          position: 'fixed',
          top: 56,
          left: 14,
          zIndex: 10,
          padding: '6px 12px',
          borderRadius: 6,
          border: '1px solid #475569',
          background: '#1e293b',
          color: '#f8fafc',
          cursor: 'pointer',
          fontSize: 12,
        }}
      >
        מעבר ל-{viewMode === '2d' ? '3D' : '2D'}
      </button>

      {/* >>> חדש: סרגל כפתורי Undo ו-Redo בפינה השמאלית התחתונה */}
      <div
        style={{
          position: 'fixed',
          bottom: 14,
          left: 14,
          zIndex: 10,
          display: 'flex',
          gap: 8,
          background: 'rgba(17, 24, 39, 0.92)',
          padding: 8,
          borderRadius: 8,
          border: '1px solid rgba(148, 163, 184, 0.3)',
        }}
      >
        <button
          type="button"
          onClick={handleUndo}
          disabled={!canUndo}
          style={{
            padding: '6px 12px',
            borderRadius: 6,
            border: '1px solid #475569',
            background: canUndo ? '#1f2937' : '#0f172a',
            color: canUndo ? '#f8fafc' : '#64748b',
            cursor: canUndo ? 'pointer' : 'not-allowed',
            fontSize: 12,
          }}
        >
          {canUndo ? `בטל: ${history.past[history.past.length - 1].label}` : 'בטל'}
        </button>
        <button
          type="button"
          onClick={handleRedo}
          disabled={!canRedo}
          style={{
            padding: '6px 12px',
            borderRadius: 6,
            border: '1px solid #475569',
            background: canRedo ? '#1f2937' : '#0f172a',
            color: canRedo ? '#f8fafc' : '#64748b',
            cursor: canRedo ? 'pointer' : 'not-allowed',
            fontSize: 12,
          }}
        >
          {canRedo ? `בצע שוב: ${history.future[0].label}` : 'בצע שוב'}
        </button>
      </div>
      <label
        style={{
          position: 'fixed',
          bottom: 14,
          right: 14,
          zIndex: 10,
          cursor: 'pointer',
          padding: '8px 12px',
          background: '#1e293b',
          color: '#f8fafc',
          border: '1px solid #475569',
          borderRadius: 8,
          fontSize: 12,
        }}
      >
        ייבוא DXF
        <input
          type="file"
          accept=".dxf,.dwg"
          onChange={handleFileUpload}
          style={{ display: 'none' }}
        />
      </label>

      {importWarnings.length > 0 && (
        <div
          style={{
            position: 'fixed',
            top: 14,
            left: 14,
            zIndex: 20,
            maxWidth: 420,
            background: '#451a03',
            color: '#fde68a',
            border: '1px solid #d97706',
            padding: '10px 14px',
            borderRadius: 8,
            fontSize: 12,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <strong>אזהרות ייבוא:</strong>
            <button
              type="button"
              onClick={() => setImportWarnings([])}
              style={{
                background: 'transparent',
                color: '#fde68a',
                border: '1px solid #f59e0b',
                borderRadius: 4,
                padding: '2px 8px',
                cursor: 'pointer',
                fontSize: 11,
              }}
            >
              סגור
            </button>
          </div>
          <ul style={{ margin: '6px 0 0', paddingInlineStart: 18 }}>
            {importWarnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}
      {/* >>> חדש: פאנל צד לעריכת האלמנט הנבחר + רשימת אזהרות */}
      {/* בטלפון הפאנל עובר לתחתית כדי לא להסתיר את השרטוט */}
      <style>{`@media (max-width: 700px) {
        .side-panel { top: auto !important; bottom: 76px; left: 14px; width: auto !important; max-height: 30vh; overflow: auto; }
        .hint-bar { display: none; }
      }`}</style>
      <div
        className="side-panel"
        style={{
          position: 'fixed',
          top: 56,
          right: 14,
          width: 250,
          zIndex: 10,
          background: 'rgba(17, 24, 39, 0.92)',
          padding: 12,
          borderRadius: 8,
          border: '1px solid rgba(148, 163, 184, 0.3)',
          fontSize: 12,
        }}
      >
        <div style={{ fontWeight: 700, marginBottom: 8 }}>
          עריכת אלמנט נבחר
        </div>

        {!selectedId && (
          <div style={{ color: '#94a3b8' }}>
            לחץ על קיר, פתח (דלת/חלון) או חדר כדי לערוך אותו.
          </div>
        )}

        {/* עריכת קיר נבחר */}
        {selectedWall && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div>קיר: <strong>{selectedWall.id}</strong></div>
            <div>אורך נוכחי: <strong>{getWallLength(selectedWall).toFixed(2)} מ'</strong></div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" onClick={() => addOpening('door')}>הוסף דלת</button>
              <button type="button" onClick={() => addOpening('window')}>הוסף חלון</button>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', direction: 'ltr' }}>
              <button type="button" onClick={() => moveWall(-0.1, 0)}>←</button>
              <button type="button" onClick={() => moveWall(0, 0.1)}>↑</button>
              <button type="button" onClick={() => moveWall(0, -0.1)}>↓</button>
              <button type="button" onClick={() => moveWall(0.1, 0)}>→</button>
              <span>הזזה ב-10 ס"מ</span>
            </div>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span>עובי קיר (מ'):</span>
              <input
                type="number"
                step="0.05"
                min="0.05"
                max="0.8"
                value={draft.thickness}
                onChange={(e) => setDraft((d) => ({ ...d, thickness: e.target.value }))}
                onBlur={() => {
                  const parsed = Number(draft.thickness);
                  if (Number.isNaN(parsed) || parsed <= 0 || parsed === selectedWall.thickness) {
                    setDraft((d) => ({ ...d, thickness: String(selectedWall.thickness) }));
                    return;
                  }
                  commitPlanChange('שינוי עובי קיר', (curr) => ({
                    ...curr,
                    walls: curr.walls.map((w) =>
                      w.id === selectedWall.id ? { ...w, thickness: parsed } : w
                    ),
                  }));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
                style={{ background: '#0f172a', color: '#f8fafc', border: '1px solid #475569', borderRadius: 4, padding: '4px 6px' }}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span>נקודת סיום X (מ'):</span>
              <input
                type="number"
                step="0.25"
                value={draft.endX}
                onChange={(e) => setDraft((d) => ({ ...d, endX: e.target.value }))}
                onBlur={() => {
                  const parsed = Number(draft.endX);
                  if (Number.isNaN(parsed) || parsed === selectedWall.end.x) {
                    setDraft((d) => ({ ...d, endX: String(selectedWall.end.x) }));
                    return;
                  }
                  commitPlanChange('שינוי אורך קיר', (curr) => ({
                    ...curr,
                    walls: curr.walls.map((w) =>
                      w.id === selectedWall.id ? { ...w, end: { ...w.end, x: parsed } } : w
                    ),
                  }));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
                style={{ background: '#0f172a', color: '#f8fafc', border: '1px solid #475569', borderRadius: 4, padding: '4px 6px' }}
              />
            </label>
          </div>
        )}

        {/* עריכת פתח נבחר */}
        {selectedOpening && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div>פתח ({selectedOpening.type}): <strong>{selectedOpening.id}</strong></div>
            <button type="button" onClick={deleteOpening}>מחק פתח</button>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span>רוחב פתח (מ'):</span>
              <input
                type="number"
                step="0.1"
                min="0.3"
                max="4"
                value={draft.width}
                onChange={(e) => setDraft((d) => ({ ...d, width: e.target.value }))}
                onBlur={() => {
                  const parsed = Number(draft.width);
                  if (Number.isNaN(parsed) || parsed <= 0 || parsed === selectedOpening.width) {
                    setDraft((d) => ({ ...d, width: String(selectedOpening.width) }));
                    return;
                  }
                  commitPlanChange('שינוי רוחב פתח', (curr) => ({
                    ...curr,
                    openings: curr.openings.map((o) =>
                      o.id === selectedOpening.id ? { ...o, width: parsed } : o
                    ),
                  }));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
                style={{ background: '#0f172a', color: '#f8fafc', border: '1px solid #475569', borderRadius: 4, padding: '4px 6px' }}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span>מרחק מתחילת הקיר - Offset (מ'):</span>
              <input
                type="number"
                step="0.1"
                value={draft.offset}
                onChange={(e) => setDraft((d) => ({ ...d, offset: e.target.value }))}
                onBlur={() => {
                  const parsed = Number(draft.offset);
                  if (Number.isNaN(parsed) || parsed === selectedOpening.offset) {
                    setDraft((d) => ({ ...d, offset: String(selectedOpening.offset) }));
                    return;
                  }
                  commitPlanChange('הזזת פתח', (curr) => ({
                    ...curr,
                    openings: curr.openings.map((o) =>
                      o.id === selectedOpening.id ? { ...o, offset: parsed } : o
                    ),
                  }));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
                style={{ background: '#0f172a', color: '#f8fafc', border: '1px solid #475569', borderRadius: 4, padding: '4px 6px' }}
              />
            </label>
          </div>
        )}

        {/* עריכת חדר/מרפסת נבחרים */}
        {selectedRoom && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div>חדר: <strong>{selectedRoom.name}</strong></div>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span>שם:</span>
              <input
                type="text"
                value={draft.roomName}
                onChange={(e) => setDraft((d) => ({ ...d, roomName: e.target.value }))}
                onBlur={() => {
                  const trimmed = draft.roomName.trim();
                  if (!trimmed || trimmed === selectedRoom.name) {
                    setDraft((d) => ({ ...d, roomName: selectedRoom.name }));
                    return;
                  }
                  commitPlanChange('שינוי שם חדר', (curr) => ({
                    ...curr,
                    rooms: curr.rooms.map((r) =>
                      r.id === selectedRoom.id ? { ...r, name: trimmed } : r
                    ),
                  }));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
                style={{ background: '#0f172a', color: '#f8fafc', border: '1px solid #475569', borderRadius: 4, padding: '4px 6px' }}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span>גובה תקרה (מ'):</span>
              <input
                type="number"
                step="0.1"
                min="1"
                max="5"
                value={draft.ceilingHeight}
                onChange={(e) => setDraft((d) => ({ ...d, ceilingHeight: e.target.value }))}
                onBlur={() => {
                  const currentHeight = selectedRoom.ceilingHeight ?? 2.6;
                  const parsed = Number(draft.ceilingHeight);
                  if (Number.isNaN(parsed) || parsed <= 0 || parsed === currentHeight) {
                    setDraft((d) => ({ ...d, ceilingHeight: String(currentHeight) }));
                    return;
                  }
                  commitPlanChange('שינוי גובה תקרה', (curr) => ({
                    ...curr,
                    rooms: curr.rooms.map((r) =>
                      r.id === selectedRoom.id ? { ...r, ceilingHeight: parsed } : r
                    ),
                  }));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
                style={{ background: '#0f172a', color: '#f8fafc', border: '1px solid #475569', borderRadius: 4, padding: '4px 6px' }}
              />
            </label>
          </div>
        )}
        {/* רשימת אזהרות PlanWarning */}
        {warnings.length > 0 && (
          <div
            style={{
              marginTop: 12,
              paddingTop: 8,
              borderTop: '1px solid rgba(148, 163, 184, 0.25)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div style={{ fontWeight: 700, color: '#fbbf24' }}>
              אזהרות ({warnings.length}):
            </div>
            {warnings.map((w) => (
              <div
                key={w.id}
                onClick={() => setSelectedId(w.relatedIds?.[0] ?? null)}
                style={{
                  color: w.severity === 'error' ? '#f87171' : '#fcd34d',
                  cursor: w.relatedIds ? 'pointer' : 'default',
                  lineHeight: 1.35,
                }}
              >
                • {w.message}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default App;