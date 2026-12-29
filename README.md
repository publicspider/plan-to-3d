# plan-to-3d

A client-side **2D/3D Floor Plan Viewer & Editor** built with **React**, **TypeScript**, and **Three.js**. The application parses CAD floor plans (`DWG` via WebAssembly using `@mlightcad/libredwg-web` and `DXF` via `dxf-parser`) directly in the browser, maintains a single `FloorPlan` source of truth, supports `Undo`/`Redo` history, and renders synchronized 2D (SVG) and 3D (WebGL) views.

Live demo: [https://plan-to-3d-umber.vercel.app](https://plan-to-3d-umber.vercel.app)

## Features

* **Client-Side CAD Parsing**:
  * **DWG (`src/utils/readDwg.ts`, `src/utils/extractWalls.ts`)**: Loads `LibreDWG` from `/wasm` in the browser to read `.dwg` files locally without uploading files to an external processing server. Extracts wall segments using parallel-line geometry heuristics (`0.07m`–`0.45m` thickness range), filters stair-like repeating segments, keeps the largest connected wall cluster, and handles unit scaling (`INSUNITS`, defaulting to `cm` with a warning when unspecified).
  * **DXF (`src/utils/importDxf.ts`)**: Basic alternative import path for `.dxf` files using `dxf-parser`, converting `LINE` entities into walls with a default `0.2m` thickness and counting unsupported entities as warnings.
* **Single Source of Truth (`FloorPlan`)**: Both the 2D SVG view and the 3D Three.js scene read from the same `FloorPlan` state (`src/types/plan.ts`, `src/data/mockPlan.ts`).
* **2D View (`src/components/Plan2DView.tsx`)**: Interactive SVG floor plan with pan, wheel/pinch zoom, reset view, room labels and areas, wall lengths (`src/utils/geometry.ts`), doors/windows, and selection.
* **3D View (`src/components/Plan3DView.tsx`)**: Three.js / WebGL scene with procedural wood floor texture, ceiling, room/balcony meshes (including balcony parapets), walls split around openings into real 3D pieces (`src/utils/wallPieces.ts`), camera presets (`orbit`, `top`, `inside`), lighting, and shadows.
* **Editing, Validation & Undo/Redo (`src/App.tsx`)**:
  * `Undo` and `Redo` history (`past` / `present` / `future`) with action labels via `commitPlanChange`.
  * Local `draft` input state synced on selection and committed to `plan` on `blur` or `Enter` to avoid history noise and premature validation during typing.
  * Wall movement (`10 cm` step controls), thickness and `end.x` editing, adding/deleting doors and windows (`addOpening`, `deleteOpening`), room name/ceiling height editing, and memoized plan validation (`useMemo` + `validatePlan`).

## Project Structure

```text
src/
├── App.tsx                 # Main state, Undo/Redo history, draft editing, file upload & validation
├── components/
│   ├── Plan2DView.tsx        # 2D SVG viewer with pan/zoom and element selection
│   └── Plan3DView.tsx        # 3D Three.js scene, camera views, lighting & raycasting setup
├── data/
│   └── mockPlan.ts           # Default sample apartment plan
├── types/
│   └── plan.ts               # FloorPlan, Wall, Opening, Room & PlanWarning types
└── utils/
    ├── extractWalls.ts       # DWG parallel-line wall extraction, stair filtering & clustering
    ├── geometry.ts           # Unit conversion, wall length/angle & polygon area helpers
    ├── importDxf.ts          # Basic DXF LINE parser
    ├── readDwg.ts            # LibreDWG WASM loader and DWG reader
    └── wallPieces.ts         # Splits walls into solid segments around door/window openings
