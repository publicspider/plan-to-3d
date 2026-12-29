[readme_for_plan_to_3d.md](https://github.com/user-attachments/files/36972211/readme_for_plan_to_3d.md)

```
# plan-to-3d

A **client-side 2D/3D floor plan viewer and editor** built with **React, TypeScript, and Three.js**. It parses CAD drawings (`DWG` via WebAssembly and `DXF`) directly in the browser—with no backend required—and renders them into synchronized interactive 2D (SVG) and 3D (WebGL) views from a single source of truth.

**Live Demo:** [plan-to-3d-umber.vercel.app](https://plan-to-3d-umber.vercel.app)

---

## Features

- **100% Client-Side Processing:** CAD files are parsed and analyzed locally in the browser using WebAssembly (`LibreDWG`) and `FileReader`—files are never uploaded to an external server.
- **Single Source of Truth (`FloorPlan`):** Both the 2D SVG editor and the 3D Three.js scene derive from the same immutable `FloorPlan` state object, keeping geometry, openings, rooms, and selection in sync.
- **Interactive 2D View (SVG):** Pan and zoom (mouse wheel & touch pinch), view room names/areas and wall lengths, and click to select walls, openings, or rooms.
- **Interactive 3D View (Three.js / WebGL):** Real-time 3D visualization with procedural wood floor textures, hemisphere & directional lighting with shadows, orbit controls, and three camera presets (`Orbit`, `Top`, `Inside`).
- **True Opening Cutouts:** Walls are split into separate 3D box segments around doors and windows (`wallPieces.ts`), creating real openings with sills and lintels rather than visual overlays.
- **Undo / Redo History:** Immutable `past` / `present` / `future` history stack with labeled actions (e.g., *Move Wall*, *Add Door*, *Change Wall Thickness*).
- **Drafted Property Editing:** Side-panel inputs use a local `draft` state and commit changes to the main `plan` only on `onBlur` or `Enter`, preventing unnecessary re-validation and history bloat on every keystroke.
- **Plan Validation:** Real-time warnings (`useMemo`) for invalid wall lengths, unusual wall thicknesses, or openings that exceed their host wall bounds.

---

## CAD Import Pipelines

| Format | Pipeline | Details |
| :--- | :--- | :--- |
| **`.dwg`** | `readDwg.ts` → `extractWalls.ts` | Uses `@mlightcad/libredwg-web` (WASM) to parse binary DWG files in the browser. Detects walls geometrically by pairing parallel segments (7–45 cm apart) regardless of layer names, scores candidate wall layers, filters out stair-like clusters, keeps the largest connected drawing cluster, and handles `INSUNITS` scaling. |
| **`.dxf`** | `importDxf.ts` | A simpler fallback pipeline using `dxf-parser`. Extracts `LINE` entities and converts each into a wall with a fixed thickness of `0.2m` (no parallel-pair detection or unit conversion). |

---

## Project Structure

```text
src/
├── App.tsx                  # Main state (Undo/Redo history, selection, drafts, validation, UI panel)
├── components/
│   ├── Plan2DView.tsx       # Interactive 2D SVG canvas (pan, zoom, pinch, selection)
│   └── Plan3DView.tsx       # Three.js WebGL scene (lighting, shadows, camera views, raycasting)
├── data/
│   └── mockPlan.ts          # Default sample apartment loaded on startup
├── types/
│   └── plan.ts              # Core TypeScript interfaces (FloorPlan, Wall, Opening, Room, PlanWarning)
└── utils/
    ├── readDwg.ts           # Isolated LibreDWG WASM wrapper (GPL-3.0)
    ├── extractWalls.ts      # Geometric wall detection, stair filtering, cluster extraction
    ├── importDxf.ts         # Basic DXF LINE parser
    ├── wallPieces.ts        # Splits wall geometry around door/window cutouts
    └── geometry.ts          # Helpers for wall length, angle, unit conversion, and polygon area
```

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite
- **3D Rendering:** Three.js (`OrbitControls`, `CanvasTexture`, `ACESFilmicToneMapping`)
- **2D Rendering:** Native SVG with pointer/wheel event handling
- **CAD Parsing:** `@mlightcad/libredwg-web` (WebAssembly), `dxf-parser`

---

## Getting Started

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Ensure WASM assets are available:**
   Make sure the LibreDWG WebAssembly files are located in `public/wasm/`.

3. **Run the development server:**
   ```bash
   npm run dev
   ```

4. **Build for production:**
   ```bash
   npm run build
   ```

---

## Known Limitations & Future Improvements

- **3D Object Selection:** Raycasting-based selection in `Plan3DView.tsx` can be unreliable due to camera/canvas coordinate handling and overlapping meshes.
- **Wall Corner Joining:** Moving a wall translates both of its endpoints independently; connected walls do not yet auto-stretch to keep corners closed.
- **DWG Feature Extraction:** Doors, windows, and rooms are not yet automatically detected from DWG files (curves and blocks are currently skipped).
- **Licensing Note:** `@mlightcad/libredwg-web` (LibreDWG) is licensed under **GPL-3.0**. Its usage is strictly isolated in `src/utils/readDwg.ts`.
- **Default View Mode:** Refactoring `App.tsx` to extract the history hook and inspector panel into separate modules, plus adding unit tests for geometry and history logic.
