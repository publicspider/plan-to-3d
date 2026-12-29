import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { FloorPlan } from '../types/plan';
import { wallPieces } from '../utils/wallPieces';

interface Plan3DViewProps {
  plan: FloorPlan;
  selectedId: string | null;
  onSelect: (id: string | null) => void;//מעבירה עדכון ל APP על הבחירה וככה מיידעת גם את  2D
}

const DEFAULT_WALL_HEIGHT = 2.6;

// טקסטורת פרקט שנוצרת בקוד, בלי להוריד קבצים
function woodTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const g = canvas.getContext('2d')!;
  const tones = ['#b98d60', '#c4996b', '#ae8357', '#bd9265'];
  for (let row = 0; row < 8; row++) {
    for (let col = -1; col < 2; col++) {
      const x = col * 256 + (row % 3) * 90;
      g.fillStyle = tones[(row * 3 + col + 4) % tones.length];
      g.fillRect(x, row * 64, 256, 64);
      g.strokeStyle = '#8a6442';
      g.strokeRect(x, row * 64, 256, 64);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export function Plan3DView({ plan, selectedId, onSelect}: Plan3DViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const setViewRef = useRef<(view: 'orbit' | 'top' | 'inside') => void>(() => {});
const meshesByIdRef = useRef(new Map());

  useEffect(() => {
    const container = containerRef.current;
    const pickables: THREE.Object3D[] = [];
    meshesByIdRef.current.clear();
    if (!container) return;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    // 1. סצנה ורקע
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#cfdbe8');

    // גבולות התוכנית, כדי למקם לפיהם את המצלמה והרשת (ציר y בתוכנית הוא z בסצנה)
    const points = plan.walls.flatMap((w) => [w.start, w.end]).concat(plan.rooms.flatMap((r) => r.outline));
    const xs = points.length ? points.map((p) => p.x) : [0];
    const zs = points.length ? points.map((p) => p.y) : [0];
    const centerX = (Math.min(...xs) + Math.max(...xs)) / 2;
    const centerZ = (Math.min(...zs) + Math.max(...zs)) / 2;
    const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs), 8);

    // 2. מצלמה
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, size * 10);
    camera.position.set(centerX + size * 0.6, size * 0.8, centerZ + size * 0.9);

    // 3. Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;

    // 4. OrbitControls לסיבוב וזום בעכבר
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(centerX, 0, centerZ);
    controls.update();

    // 5. תאורה: אור שמיים רך ושמש שמטילה צללים
    scene.add(new THREE.HemisphereLight('#f4f8ff', '#8d7b68', 1.4));

    const sun = new THREE.DirectionalLight('#fff1dc', 2);
    sun.position.set(centerX + size * 0.5, size, centerZ + size * 0.3);
    sun.target.position.set(centerX, 0, centerZ);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    const cam = sun.shadow.camera;
    cam.left = cam.bottom = -size;
    cam.right = cam.top = size;
    cam.far = size * 4;
    cam.updateProjectionMatrix();
    scene.add(sun, sun.target);

    // 6. רצפה ותקרה על כל שטח התוכנית
    const planW = Math.max(...xs) - Math.min(...xs) + 0.4;
    const planD = Math.max(...zs) - Math.min(...zs) + 0.4;
    const wood = woodTexture();
    wood.repeat.set(planW / 2, planD / 2);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(planW, planD),
      new THREE.MeshStandardMaterial({ map: wood, roughness: 0.55 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(centerX, 0, centerZ);
    scene.add(floor);

    // התקרה פונה למטה: רואים אותה מבפנים, ומלמעלה היא שקופה
    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(planW, planD),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 })
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(centerX, DEFAULT_WALL_HEIGHT, centerZ);
    scene.add(ceiling);

    // 7. ציור רצפות חדרים ומרפסות לפי room.outline
    for (const room of plan.rooms) {
      if (!room.outline || room.outline.length < 3) continue;

      const shape = new THREE.Shape();
      shape.moveTo(room.outline[0].x, -room.outline[0].y);
      for (let i = 1; i < room.outline.length; i++) {
        shape.lineTo(room.outline[i].x, -room.outline[i].y);
      }
      shape.closePath();

      const floorGeo = new THREE.ShapeGeometry(shape);
      const isSelected = room.id === selectedId;
      const isBalcony = room.type === 'balcony';

      const floorMat = new THREE.MeshStandardMaterial({
        color: isSelected ? '#3b82f6' : isBalcony ? '#334155' : '#1e293b',
        roughness: 0.9,
        side: THREE.DoubleSide,
      });

      const floorMesh = new THREE.Mesh(floorGeo, floorMat);
      floorMesh.userData.defaultColor = isBalcony ? '#334155' : '#1e293b';
      floorMesh.rotation.x = -Math.PI / 2;
      floorMesh.position.y = 0.01;
      meshesByIdRef.current.set(room.id, floorMesh);
      scene.add(floorMesh);
floorMesh.userData.entityId = room.id;
pickables.push(floorMesh);
      // אם זו מרפסת — מציירים מעקה בגובה parapetHeight (ברירת מחדל 1.05 מ') לאורך ה-outline
      if (isBalcony) {
        const parapetH = room.parapetHeight ?? 1.05;
        const parapetThick = 0.12;

        for (let i = 0; i < room.outline.length; i++) {
          const p1 = room.outline[i];
          const p2 = room.outline[(i + 1) % room.outline.length];

          const dx = p2.x - p1.x;
          const dy = p2.y - p1.y;
          const segLen = Math.hypot(dx, dy);
          if (segLen <= 0.05) continue;

          const angle = Math.atan2(dy, dx);
          const railGeo = new THREE.BoxGeometry(segLen, parapetH, parapetThick);
          const railMat = new THREE.MeshStandardMaterial({
            color: isSelected ? '#93c5fd' : '#94a3b8',
            roughness: 0.7,
          });

          const railMesh = new THREE.Mesh(railGeo, railMat);
          railMesh.position.set(
            (p1.x + p2.x) / 2,
            parapetH / 2,
            (p1.y + p2.y) / 2
          );
          railMesh.rotation.y = -angle;
          scene.add(railMesh);
        }
      }
    }

   // 8. ציור קירות בתלת-ממד
    for (const wall of plan.walls) {
      // מחשב את ההפרש בציר X ובציר Y בין נקודת הסיום לנקודת ההתחלה של הקיר
      const dx = wall.end.x - wall.start.x;
      const dy = wall.end.y - wall.start.y;

      // מחשב את אורך הקיר האמיתי לפי פיתגורס ומדלג אם הקיר אפסי/קצר מדי
      const length = Math.hypot(dx, dy);
      if (length <= 0.01) continue;

      // מחשב את זווית הקיר במישור כדי שנוכל לסובב אותו לכיוון הנכון בתלת-ממד
      const angle = Math.atan2(dy, dx);

      // בודק אם הקיר הזה הוא האלמנט שנבחר כרגע ב-selectedId
      const isSelected = wall.id === selectedId;
const wallHeight = DEFAULT_WALL_HEIGHT;
      // חומר אחד לכל חלקי הקיר, כדי שהבחירה תצבע את כולם
      const wallMat = new THREE.MeshStandardMaterial({
        color: isSelected ? '#2563eb' : '#e2e8f0',
        roughness: 0.75,
      });
      const holes = plan.openings.filter((o) => o.wallId === wall.id);

      for (const piece of wallPieces(length, wallHeight, holes)) {
        const geo = new THREE.BoxGeometry(piece.to - piece.from, piece.top - piece.bottom, wall.thickness);
        const mesh = new THREE.Mesh(geo, wallMat);
        const along = (piece.from + piece.to) / 2 / length;
        mesh.position.set(
          wall.start.x + dx * along,
          (piece.bottom + piece.top) / 2,
          wall.start.y + dy * along
        );
        mesh.rotation.y = -angle;
        mesh.userData.entityId = wall.id;
        mesh.userData.defaultColor = '#e2e8f0';
        pickables.push(mesh);
        meshesByIdRef.current.set(wall.id, mesh);
        scene.add(mesh);
      }
    }
    // 8b. סימון פתחים (דלתות וחלונות) לאורך הקירות
    const wallsById = new Map(plan.walls.map((w) => [w.id, w]));

    for (const opening of plan.openings ?? []) {
      const hostWall = wallsById.get(opening.wallId);
      if (!hostWall) continue;

      const dx = hostWall.end.x - hostWall.start.x;
      const dy = hostWall.end.y - hostWall.start.y;
      const wallLen = Math.hypot(dx, dy);
      if (wallLen <= 0.05) continue;

      const ux = dx / wallLen;
      const uy = dy / wallLen;
      const angle = Math.atan2(dy, dx);

      const distFromStart = Math.min(Math.max(opening.offset ?? wallLen / 2, 0), wallLen);
      const centerX = hostWall.start.x + ux * distFromStart;
      const centerY = hostWall.start.y + uy * distFromStart;

      const isWindow = opening.type === 'window';
      const sillHeight = isWindow ? (opening.sillHeight ?? 0.9) : 0;
      const openingHeight = opening.height ?? (isWindow ? 1.2 : 2.1);
      const openingWidth = Math.min(opening.width ?? 0.9, wallLen);

      const openGeo = new THREE.BoxGeometry(openingWidth, openingHeight, 0.05); // כנף דלת או זכוכית בתוך החור
      const openMat = new THREE.MeshStandardMaterial({
        color: opening.id === selectedId ? '#2563eb' : isWindow ? '#7dd3fc' : '#a0714f',
        transparent: isWindow,
        opacity: isWindow ? 0.35 : 1,
        roughness: isWindow ? 0.1 : 0.6,
      });

      const openMesh = new THREE.Mesh(openGeo, openMat);
      openMesh.position.set(centerX, sillHeight + openingHeight / 2, centerY);
      openMesh.rotation.y = -angle;
      // בלי זה אי אפשר ללחוץ על דלת או חלון
      openMesh.userData.entityId = opening.id;
      openMesh.userData.defaultColor = isWindow ? '#7dd3fc' : '#a0714f';
      pickables.push(openMesh);
      meshesByIdRef.current.set(opening.id, openMesh);
      scene.add(openMesh);
    }

    // צללים לכל האובייקטים, חוץ מהתקרה ומהזכוכית
    scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || obj === ceiling) return;
      obj.receiveShadow = true;
      obj.castShadow = !(obj.material as THREE.Material).transparent && obj !== floor;
    });

    // מצבי צפייה
    const distanceToWalls = (x: number, z: number) =>
      Math.min(
        ...plan.walls.map((w) => {
          const dx = w.end.x - w.start.x;
          const dz = w.end.y - w.start.y;
          const t = Math.max(0, Math.min(1, ((x - w.start.x) * dx + (z - w.start.y) * dz) / (dx * dx + dz * dz || 1)));
          return Math.hypot(x - w.start.x - dx * t, z - w.start.y - dz * t);
        })
      );

    setViewRef.current = (view) => {
      camera.fov = view === 'inside' ? 70 : 45;
      if (view === 'orbit') {
        camera.position.set(centerX + size * 0.6, size * 0.8, centerZ + size * 0.9);
        controls.target.set(centerX, 0, centerZ);
      } else if (view === 'top') {
        camera.position.set(centerX, size * 1.5, centerZ + 0.001);
        controls.target.set(centerX, 0, centerZ);
      } else {
        // נקודה קרובה למרכז ורחוקה מקירות, בגובה עיניים
        let best = { x: centerX, z: centerZ, score: -Infinity };
        for (let x = centerX - size / 3; x <= centerX + size / 3; x += 0.4) {
          for (let z = centerZ - size / 3; z <= centerZ + size / 3; z += 0.4) {
            const score = Math.min(distanceToWalls(x, z), 1.5) - 0.1 * Math.hypot(x - centerX, z - centerZ);
            if (score > best.score) best = { x, z, score };
          }
        }
        camera.position.set(best.x, 1.6, best.z);
        controls.target.set(best.x, 1.6, best.z - 0.1); // יעד צמוד = מסתכלים סביב
      }
      camera.updateProjectionMatrix();
      controls.update();
    };

    const raycaster = new THREE.Raycaster();//מנוע חישוב קרניים
const pointer = new THREE.Vector2();//ווקטור לעכבר

// שומרים איפה התחילה הלחיצה, כדי שסיבוב המצלמה לא ייחשב כלחיצה
let downX = 0;
let downY = 0;
const handlePointerDown = (e: PointerEvent) => {
  downX = e.clientX;
  downY = e.clientY;
};

const handleClick = (e: MouseEvent) => {
  if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
  const rect = renderer.domElement.getBoundingClientRect();//מחזיר את המיקום המדויק של הקנבס(חשוב אם אנחנו לא ב 0 0 )
  if (rect.width === 0 || rect.height === 0) return;//בדיקה אם מימדי הקנבס תקינים
  //נרמול קארדינטות
  pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera(pointer, camera);//יורה קרן
  const hits = raycaster.intersectObjects(pickables, false);
  // לחיצה על שטח ריק מבטלת את הבחירה
  onSelect((hits[0]?.object.userData.entityId as string | undefined) ?? null);
};

renderer.domElement.addEventListener('pointerdown', handlePointerDown);
renderer.domElement.addEventListener('click', handleClick);
    // 9. התאמה לשינוי גודל חלון
    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    // 10. לולאת אנימציה
    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    // 11. ניקוי ,זה קריטי כדי לא להשאיר קנבס כפול, לולאת אנימציה רצה ברקע או מאזיני אירועים יתומים.
    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.dispose();
      renderer.domElement.removeEventListener('click', handleClick);//מסיר מאזינים שלא יהיו כפולים
    };
  }, [plan, onSelect]);
useEffect(() => {
    meshesByIdRef.current.forEach((mesh, id) => {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (!mat || !mat.color) return;

      if (id === selectedId) {
        mat.color.set('#2563eb');
      } else if (mesh.userData.defaultColor) {
        mat.color.set(mesh.userData.defaultColor);
      }
    });
  }, [selectedId]);
  return (
    <div style={{ width: '100%', height: '100%', overflow: 'hidden' }}>
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
      <div
        style={{
          position: 'fixed',
          bottom: 14,
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'flex',
          gap: 8,
          whiteSpace: 'nowrap',
          zIndex: 10,
        }}
      >
        <button type="button" onClick={() => setViewRef.current('orbit')}>מבט כללי</button>
        <button type="button" onClick={() => setViewRef.current('top')}>מלמעלה</button>
        <button type="button" onClick={() => setViewRef.current('inside')}>מבפנים</button>
      </div>
    </div>
  );
}