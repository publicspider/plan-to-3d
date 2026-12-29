import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import type { FloorPlan } from '../types/plan';
import { getWallLength } from '../utils/geometry';

interface Plan2DViewProps {
  plan: FloorPlan;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}
const DEFAULT_ZOOM = 1;
const DEFAULT_PAN = { x: 140, y: 260 };
const SCALE = 70; // 70 פיקסלים לכל 1 מטר

export function Plan2DView({ plan, selectedId, onSelect }: Plan2DViewProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 120, y: 120 });//מעדכנים את השרטוט בהתאם לתזוזה
  const [isPanning, setIsPanning] = useState(false);

  const svgRef = useRef<SVGSVGElement>(null);

  // גלגלת עכבר: Zoom פנימה/החוצה בתוך טווח נוח
  const handleWheel = (e: WheelEvent) => {
  e.preventDefault();
  const factor = e.deltaY < 0 ? 1.1 : 0.9;
  const newZoom = Math.min(3, Math.max(0.1, Number((zoom * factor).toFixed(2))));
  if (newZoom === zoom) return;

  const rect = svgRef.current!.getBoundingClientRect();
  const mouseX = e.clientX - rect.left;
  const mouseY = e.clientY - rect.top;
  const ratio = newZoom / zoom;

  setPan({
    x: mouseX - (mouseX - pan.x) * ratio,
    y: mouseY - (mouseY - pan.y) * ratio,
  });
  setZoom(newZoom);
};

  // React רושם wheel כ-passive, ולכן preventDefault עובד רק ברישום ידני
  useEffect(() => {
    const svg = svgRef.current;
    svg?.addEventListener('wheel', handleWheel, { passive: false });
    return () => svg?.removeEventListener('wheel', handleWheel);
  });

  // עכבר ומגע: אצבע אחת (או עכבר) מזיזה, שתי אצבעות עושות זום
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  const handlePointerDown = (e: PointerEvent<SVGSVGElement>) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setIsPanning(true);
  };

  const handlePointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const next = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, next);
    const other = [...pointers.current.entries()].find(([id]) => id !== e.pointerId)?.[1];

    if (!other) {
      setPan((p) => ({ x: p.x + next.x - prev.x, y: p.y + next.y - prev.y }));
      return;
    }
    const before = Math.hypot(prev.x - other.x, prev.y - other.y);
    const after = Math.hypot(next.x - other.x, next.y - other.y);
    if (before === 0) return;
    const newZoom = Math.min(3, Math.max(0.1, (zoom * after) / before));
    const ratio = newZoom / zoom;
    const rect = e.currentTarget.getBoundingClientRect();
    const midX = (next.x + other.x) / 2 - rect.left;
    const midY = (next.y + other.y) / 2 - rect.top;
    setPan((p) => ({ x: midX - (midX - p.x) * ratio, y: midY - (midY - p.y) * ratio }));
    setZoom(newZoom);
  };

  const handlePointerUp = (e: PointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) setIsPanning(false);
  };
  const handleResetView = (e: MouseEvent<HTMLButtonElement>) => {
  e.stopPropagation();
  setZoom(DEFAULT_ZOOM);
  setPan(DEFAULT_PAN);
};

  return (
  <div style={{ position: 'relative', width: '100%', height: '100%', background: '#111827' }}>
    <div
      style={{
        position: 'fixed',
        top: 12,
        left: 12,
        zIndex: 10,
        color: '#e5e7eb',
        fontSize: 12,
        background: 'rgba(17, 24, 39, 0.92)',
        padding: '6px 10px',
        borderRadius: 6,
        border: '1px solid rgba(148, 163, 184, 0.3)',
        pointerEvents: 'none',
      }}
    >
      Zoom: {Math.round(zoom * 100)}%
    </div>

    <div
      className="hint-bar"
      style={{
        position: 'fixed',
        top: 12,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 10,
        color: '#cbd5e1',
        fontSize: 12,
        background: 'rgba(17, 24, 39, 0.92)',
        padding: '6px 10px',
        borderRadius: 6,
        border: '1px solid rgba(148, 163, 184, 0.3)',
        whiteSpace: 'nowrap',
        pointerEvents: 'none',
      }}
    >
      גלגלת: זום | גרירה: הזזה | לחיצה: בחירה
    </div>

    <button
      type="button"
      onClick={handleResetView}
      style={{
        position: 'fixed',
        top: 12,
        right: 12,
        zIndex: 10,
        background: '#1f2937',
        color: '#f8fafc',
        border: '1px solid #475569',
        borderRadius: 6,
        padding: '6px 10px',
        fontSize: 12,
        cursor: 'pointer',
      }}
    >
      Reset View
    </button>

      <svg
        width="100%"//הקנבס שמקשיב לאירועי העכבר מפה עד styleל 
        height="100%"
        ref={svgRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => onSelect(null)}
        style={{ cursor: isPanning ? 'grabbing' : 'grab', display: 'block', touchAction: 'none' }}
      >
        <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>//עוטף את כל הדירה להזזות
          {/* ציור רצפה ושם של חדרים ומרפסות */}
          {plan.rooms.map((room) => {
            const pointsStr = room.outline
              .map((p) => `${p.x * SCALE},${-p.y * SCALE}`)//הופך את כיוון ציר ה y ללעומת שרטוטים אדריכליים
              .join(' ');
            const cx =
              (room.outline.reduce((acc, p) => acc + p.x, 0) / room.outline.length) * SCALE;
            const cy =
              (room.outline.reduce((acc, p) => acc - p.y, 0) / room.outline.length) * SCALE;
            const isSelected = selectedId === room.id;

            return (
              <g
                key={room.id}
                onClick={(e) => {
                  e.stopPropagation();//בלי זה אם אתה לוחץ על אובייקט הבחירה תתבטל כלומר עוצר את שרשרת הפעולה של onClick
                  onSelect(room.id);
                }}
              >
                <polygon
                  points={pointsStr}
                  fill={
                    room.type === 'balcony'
                      ? 'rgba(56, 189, 248, 0.16)'
                      : 'rgba(148, 163, 184, 0.16)'
                  }
                  stroke={isSelected ? '#f59e0b' : '#64748b'}
                  strokeWidth={isSelected ? 2.5 : 1.2}
                  strokeDasharray={room.type === 'balcony' ? '5 4' : undefined}
                />
                <text
                  x={cx}
                  y={cy - 6}
                  textAnchor="middle"
                  fill="#f8fafc"
                  fontSize={13}
                  fontWeight={600}
                >
                  {room.name}
                </text>
                <text
                  x={cx}
                  y={cy + 12}
                  textAnchor="middle"
                  fill="#94a3b8"
                  fontSize={11}
                >
                  {room.area.toFixed(1)} מ"ר
                </text>
              </g>
            );
          })}

          {/* ציור קירות + מידות אורך */}
          {plan.walls.map((wall) => {//לולאה שיוצרת פוליגון לכל אלמנט לצייר אותו על המסך
            const x1 = wall.start.x * SCALE;
            const y1 = -wall.start.y * SCALE;
            const x2 = wall.end.x * SCALE;
            const y2 = -wall.end.y * SCALE;
            const lengthMeters = getWallLength(wall);
            const isSelected = selectedId === wall.id;

            return (
              <g
                key={wall.id}
                onClick={(e) => {
                  e.stopPropagation();//
                  onSelect(wall.id);
                }}
              >
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={isSelected ? '#fbbf24' : '#f1f5f9'}
                  strokeWidth={Math.max(4, wall.thickness * SCALE)}
                  strokeLinecap="round"
                />
                <text
                  x={(x1 + x2) / 2}
                  y={(y1 + y2) / 2 - 10}
                  textAnchor="middle"
                  fill="#93c5fd"
                  fontSize={11}
                >
                  {lengthMeters.toFixed(2)} 
                </text>
              </g>
            );
          })}
          {/* דלתות וחלונות */}
          {plan.openings.map((o) => {
            const wall = plan.walls.find((w) => w.id === o.wallId);
            if (!wall) return null;
            const len = getWallLength(wall);
            if (len === 0) return null;
            const at = (d: number) => {
              const t = Math.min(len, Math.max(0, d)) / len;
              return {
                x: (wall.start.x + (wall.end.x - wall.start.x) * t) * SCALE,
                y: -(wall.start.y + (wall.end.y - wall.start.y) * t) * SCALE,
              };
            };
            const a = at(o.offset - o.width / 2);
            const b = at(o.offset + o.width / 2);
            return (
              <line
                key={o.id}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={selectedId === o.id ? '#2563eb' : o.type === 'window' ? '#38bdf8' : '#f59e0b'}
                strokeWidth={Math.max(6, wall.thickness * SCALE + 2)}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(o.id);
                }}
              />
            );
          })}
        </g>
      </svg>
    </div>
  );
}