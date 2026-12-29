import type { FloorPlan } from '../types/plan';
import { DEFAULT_CEILING_HEIGHT, getPolygonArea } from '../utils/geometry';

const roomOutline = [
  { x: 0, y: 0 },
  { x: 4, y: 0 },
  { x: 4, y: 4 },
  { x: 0, y: 4 },
];

const balconyOutline = [
  { x: 4, y: -1.5 },
  { x: 6.5, y: -1.5 },
  { x: 6.5, y: 0 },
  { x: 4, y: 0 },
];

export const mockFloorPlan: FloorPlan = {
  id: 'mock-apt-1',
  sourceFileName: 'mock-apartment.json',
  detectedUnit: 'm',
  ceilingHeight: DEFAULT_CEILING_HEIGHT,
  walls: [
    {
      id: 'wall-bottom',
      start: { x: 0, y: 0 },
      end: { x: 4, y: 0 },
      thickness: 0.2,
      height: DEFAULT_CEILING_HEIGHT,
      isExterior: true,
      confidence: 1,
    },
    {
      id: 'wall-top',
      start: { x: 0, y: 4 },
      end: { x: 4, y: 4 },
      thickness: 0.2,
      height: DEFAULT_CEILING_HEIGHT,
      isExterior: true,
      confidence: 1,
    },
    {
      id: 'wall-left',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 4 },
      thickness: 0.2,
      height: DEFAULT_CEILING_HEIGHT,
      isExterior: true,
      confidence: 1,
    },
    {
      id: 'wall-right',
      start: { x: 4, y: 0 },
      end: { x: 4, y: 4 },
      thickness: 0.2,
      height: DEFAULT_CEILING_HEIGHT,
      isExterior: false,
      confidence: 1,
    },
  ],
  openings: [
    {
      id: 'door-main',
      wallId: 'wall-bottom',
      type: 'door',
      offset: 1.0,
      width: 0.9,
      height: 2.1,
      sillHeight: 0,
      confidence: 1,
    },
    {
      id: 'window-north',
      wallId: 'wall-top',
      type: 'window',
      offset: 1.2,
      width: 1.6,
      height: 1.2,
      sillHeight: 0.9,
      confidence: 1,
    },
  ],
  rooms: [
    {
      id: 'room-main',
      name: 'חדר מגורים',
      type: 'room',
      outline: roomOutline,
      area: getPolygonArea(roomOutline),
      confidence: 1,
    },
    {
      id: 'balcony-east',
      name: 'מרפסת שמש',
      type: 'balcony',
      outline: balconyOutline,
      area: getPolygonArea(balconyOutline),
      parapetHeight: 1.05,
      confidence: 1,
    },
  ],
  warnings: [
    {
      id: 'warn-mock-1',
      severity: 'info',
      message: 'מוצגת דירת דוגמה פנימית לבדיקת סנכרון 2D ו-3D לפני טעינת קובץ DWG.',
    },
  ],
};