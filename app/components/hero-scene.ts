import * as THREE from 'three';
import type { PerchTarget } from './magpie-bus';

/**
 * 首頁 3D 小鵲（PLAN.md §8 第 11 步分鏡 2）。只在首頁、第一次提問前使用，由 HeroMagpie 動態載入。
 *
 * 做法：一張固定在畫面上的透明畫布（不接收點擊），正交相機的一個單位等於一個 CSS 像素，
 * 小鵲每一幀對齊首頁標題旁的佔位框（anchor）。送出第一題時沿曲線飛到輸入框，落地後由呼叫端換成平面小鵲。
 * 小鵲用基本形狀組成（球體、膠囊、圓錐），卡通材質，顏色和平面標誌相同。
 */

export interface HeroScene {
  /** 輸入框有沒有文字：有的時候轉頭看輸入框 */
  setTyping(typing: boolean): void;
  /** 飛到輸入框，落地時呼叫 onLanded */
  fly(target: PerchTarget, onLanded: () => void): void;
  dispose(): void;
}

const COLOR = {
  blue: 0x2e63b8,
  blueLight: 0x4a7ccb,
  wing: 0x244f98,
  belly: 0xa9bedd,
  ink: 0x1a1d24,
  beak: 0xd8402b,
  eye: 0xf2c230,
  white: 0xffffff,
  branch: 0xd5dbe5,
} as const;

/** 模型從尾巴尖端到嘴尖的寬度（模型單位），用來換算縮放比例 */
const MODEL_WIDTH = 4.6;
/** 樹枝中心的高度（模型單位，往下為負）；腳趾踩在樹枝上緣 */
const FEET_Y = -1.6;
const BRANCH_RADIUS = 0.08;
const TOE_LENGTH = 0.26;
const FLIGHT_SECONDS = 0.95;
const HOVER_SECONDS = 0.9;
const STRETCH_SECONDS = 1.1;
/** 觸控裝置待機時兩幀的最短間隔（毫秒），約 30fps；留 2ms 餘裕，避免 60Hz 螢幕剛好差一點而掉到 20fps */
const IDLE_FRAME_MS = 1000 / 30 - 2;

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const lerp = (from: number, to: number, amount: number) => from + (to - from) * amount;

interface Flight {
  startedAt: number;
  from: THREE.Vector2;
  control: THREE.Vector2;
  to: THREE.Vector2;
  fromScale: number;
  toScale: number;
  onLanded: () => void;
}

export function createHeroScene(anchor: HTMLElement): HeroScene {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '30' });
  document.body.appendChild(canvas);

  // 正交相機：畫面座標 (x, y) 對應到世界座標 (x, -y)
  const camera = new THREE.OrthographicCamera(0, window.innerWidth, 0, -window.innerHeight, -2000, 2000);
  const scene = new THREE.Scene();
  scene.add(new THREE.AmbientLight(0xffffff, 1.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(2, 3, 4);
  scene.add(sun);

  const disposables: { dispose(): void }[] = [];
  const gradient = new THREE.DataTexture(new Uint8Array([120, 200, 255]), 3, 1, THREE.RedFormat);
  gradient.minFilter = THREE.NearestFilter;
  gradient.magFilter = THREE.NearestFilter;
  gradient.needsUpdate = true;
  disposables.push(gradient);

  const materials = new Map<number, THREE.MeshToonMaterial>();
  const material = (color: number) => {
    let found = materials.get(color);
    if (!found) {
      found = new THREE.MeshToonMaterial({ color, gradientMap: gradient });
      materials.set(color, found);
      disposables.push(found);
    }
    return found;
  };
  const sphere = new THREE.SphereGeometry(1, 32, 20);
  disposables.push(sphere);
  const ball = (color: number, position: [number, number, number], scale: [number, number, number] | number) => {
    const mesh = new THREE.Mesh(sphere, material(color));
    mesh.position.set(...position);
    if (typeof scale === 'number') mesh.scale.setScalar(scale);
    else mesh.scale.set(...scale);
    return mesh;
  };

  // ---- 小鵲 ----
  const bird = new THREE.Group();

  const body = new THREE.Group();
  const torso = ball(COLOR.blue, [0, 0, 0], [1.25, 0.85, 0.8]);
  torso.rotation.z = 0.38;
  body.add(torso, ball(COLOR.belly, [0.45, -0.3, 0], [0.62, 0.42, 0.78]));
  bird.add(body);

  // 翅膀：左右各一，從肩膀往後長，肩膀是旋轉中心
  const wings = [1, -1].map((side) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.4, 0.25, side * 0.6);
    const feather = ball(COLOR.wing, [-0.75, -0.1, 0], [1.0, 0.42, 0.14]);
    feather.rotation.z = 0.15;
    pivot.add(feather);
    for (const [x, y] of [
      [-1.45, -0.28],
      [-1.15, -0.36],
      [-0.85, -0.42],
    ]) {
      pivot.add(ball(COLOR.white, [x, y, side * 0.1], 0.1));
    }
    bird.add(pivot);
    return { pivot, side };
  });

  // 尾羽：兩根膠囊，末端黑色橫帶與白斑
  const tail = new THREE.Group();
  tail.position.set(-1.05, -0.2, 0);
  const up = new THREE.Vector3(0, 1, 0);
  for (const { angle, length, color, z } of [
    { angle: 1.0, length: 1.6, color: COLOR.blueLight, z: -0.14 },
    { angle: 0.78, length: 2.0, color: COLOR.blue, z: 0 },
  ]) {
    const direction = new THREE.Vector3(-Math.cos(angle), -Math.sin(angle), 0);
    const featherGeometry = new THREE.CapsuleGeometry(0.17, length, 6, 16);
    const bandGeometry = new THREE.CapsuleGeometry(0.18, 0.1, 4, 16);
    disposables.push(featherGeometry, bandGeometry);
    const feather = new THREE.Mesh(featherGeometry, material(color));
    feather.quaternion.setFromUnitVectors(up, direction);
    feather.position.copy(direction.clone().multiplyScalar(length / 2 + 0.1)).setZ(z);
    const band = new THREE.Mesh(bandGeometry, material(COLOR.ink));
    band.quaternion.copy(feather.quaternion);
    band.position.copy(direction.clone().multiplyScalar(length * 0.86)).setZ(z);
    const tip = ball(COLOR.white, [0, 0, 0], 0.18);
    tip.position.copy(direction.clone().multiplyScalar(length + 0.2)).setZ(z);
    tail.add(feather, band, tip);
  }
  bird.add(tail);

  // 頭：脖子是旋轉中心，可以轉頭、抬頭低頭
  const head = new THREE.Group();
  head.position.set(0.85, 0.5, 0);
  head.add(ball(COLOR.ink, [0, 0, 0], [0.55, 0.55, 0.5]), ball(COLOR.ink, [0.38, 0.42, 0], 0.62));
  const eyes = [1, -1].map((side) => {
    const eye = new THREE.Group();
    eye.position.set(0.66, 0.55, side * 0.42);
    eye.add(ball(COLOR.eye, [0, 0, 0], 0.15), ball(COLOR.ink, [0.04, 0, side * 0.09], 0.08), ball(COLOR.white, [0.07, 0.04, side * 0.15], 0.03));
    head.add(eye);
    return eye;
  });
  const beakGeometry = new THREE.ConeGeometry(0.17, 0.62, 20);
  disposables.push(beakGeometry);
  const beak = new THREE.Mesh(beakGeometry, material(COLOR.beak));
  beak.rotation.z = -Math.PI / 2;
  beak.position.set(1.25, 0.38, 0);
  head.add(beak);
  bird.add(head);

  // 腳：從腹部下方伸出，大腿被深藍色羽毛蓋住；三根腳趾朝前、一根朝後抓住樹枝
  const legs = new THREE.Group();
  const branchTop = FEET_Y + BRANCH_RADIUS;
  const legTop = -0.78;
  const legGeometry = new THREE.CylinderGeometry(0.045, 0.05, legTop - branchTop, 8);
  const toeGeometry = new THREE.CapsuleGeometry(0.032, TOE_LENGTH, 4, 8);
  disposables.push(legGeometry, toeGeometry);
  for (const z of [0.2, -0.2]) {
    const x = 0.32;
    legs.add(ball(COLOR.wing, [x - 0.02, legTop - 0.02, z], [0.2, 0.17, 0.17]));
    const leg = new THREE.Mesh(legGeometry, material(COLOR.beak));
    leg.position.set(x, (legTop + branchTop) / 2, z);
    legs.add(leg);
    // 朝前的腳趾往兩側展開並往下包住樹枝，朝後的一根稍微往下
    const toes: [number, number][] = [
      [0, -0.45],
      [0.5, -0.45],
      [-0.5, -0.45],
      [Math.PI, -0.2],
    ];
    for (const [yaw, pitch] of toes) {
      const direction = new THREE.Vector3(Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch));
      const toe = new THREE.Mesh(toeGeometry, material(COLOR.beak));
      toe.quaternion.setFromUnitVectors(up, direction);
      toe.position.set(x, branchTop + 0.02, z).addScaledVector(direction, TOE_LENGTH / 2 + 0.03);
      legs.add(toe);
    }
  }
  bird.add(legs);

  // 樹枝跟著佔位框，小鵲飛走後留在原地
  const branchGeometry = new THREE.CylinderGeometry(BRANCH_RADIUS, BRANCH_RADIUS, 4.2, 12);
  disposables.push(branchGeometry);
  const branch = new THREE.Mesh(branchGeometry, material(COLOR.branch));
  branch.rotation.z = Math.PI / 2;
  branch.position.set(0.3, FEET_Y, 0);
  const perch = new THREE.Group();
  perch.add(branch);

  const birdRoot = new THREE.Group();
  birdRoot.add(bird);
  bird.rotation.y = -0.35;
  scene.add(perch, birdRoot);

  // ---- 狀態 ----
  const timer = new THREE.Timer();
  let typing = false;
  const pointer = { x: 0, y: 0, movedAt: -Infinity };
  let hoverAt = -Infinity;
  let blinkAt = -Infinity;
  let nextBlink = 2;
  let stretchAt = -Infinity;
  let nextStretch = 5;
  let flight: Flight | null = null;
  const throttleIdle = window.matchMedia('(pointer: coarse)').matches;
  let lastFrameAt = -Infinity;

  /** 佔位框在畫面上的位置與縮放比例 */
  function anchorPose() {
    const rect = anchor.getBoundingClientRect();
    return { rect, x: rect.left + rect.width * 0.52, y: rect.top + rect.height * 0.42, scale: rect.width / MODEL_WIDTH };
  }

  function onPointerMove(event: PointerEvent) {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.movedAt = timer.getElapsed();
  }
  function onPointerEnter() {
    if (!flight) hoverAt = timer.getElapsed();
  }
  function onResize() {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.right = window.innerWidth;
    camera.bottom = -window.innerHeight;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  // 觸控沒有游標：點一下時也算，小鵲會轉頭看點的位置
  window.addEventListener('pointerdown', onPointerMove, { passive: true });
  window.addEventListener('resize', onResize);
  anchor.addEventListener('pointerenter', onPointerEnter);

  /** 翅膀張開的程度（0 收起、1 完全張開）與拍動 */
  function setWings(open: number, flapSpeed: number, time: number) {
    const flap = open * (0.45 * Math.sin(time * flapSpeed));
    for (const { pivot, side } of wings) {
      pivot.rotation.z = -(open * 1.0 + flap);
      pivot.rotation.x = side * open * 0.55;
    }
  }

  /** 頭轉向畫面上的某一點（像素） */
  function lookAt(screenX: number, screenY: number, headX: number, headY: number) {
    const dx = screenX - headX;
    const dy = screenY - headY;
    const yaw = dx >= 0 ? -0.15 * clamp(dx / 400, 0, 1) : -0.95 * clamp(-dx / 350, 0, 1);
    const pitch = clamp(-dy / 320, -0.6, 0.45);
    head.rotation.y = lerp(head.rotation.y, yaw, 0.12);
    head.rotation.z = lerp(head.rotation.z, pitch, 0.12);
  }

  function frame(timestamp: number) {
    // 觸控裝置（多半是手機）待機時降到約 30fps 省電；飛行時照常 60fps
    if (throttleIdle && !flight) {
      if (timestamp - lastFrameAt < IDLE_FRAME_MS) return;
      lastFrameAt = timestamp;
    }
    timer.update(timestamp);
    const t = timer.getElapsed();
    const home = anchorPose();

    // 樹枝一直跟著佔位框
    perch.position.set(home.x, -home.y, 0);
    perch.scale.setScalar(home.scale);

    // 呼吸、擺尾、眨眼
    body.scale.set(1, 1 + 0.025 * Math.sin(t * 1.75), 1);
    tail.rotation.z = 0.06 * Math.sin(t * 1.5);
    if (t > nextBlink) {
      blinkAt = t;
      nextBlink = t + 3.5 + Math.random() * 3;
    }
    const eyeOpen = t - blinkAt < 0.14 ? 0.1 : 1;
    for (const eye of eyes) eye.scale.y = eyeOpen;

    if (flight) {
      const progress = clamp((t - flight.startedAt) / FLIGHT_SECONDS, 0, 1);
      const eased = easeInOut(progress);
      const inverse = 1 - eased;
      const x = inverse * inverse * flight.from.x + 2 * inverse * eased * flight.control.x + eased * eased * flight.to.x;
      const y = inverse * inverse * flight.from.y + 2 * inverse * eased * flight.control.y + eased * eased * flight.to.y;
      // 飛行方向（二次貝茲曲線的切線），決定面向左或右、機頭朝上或朝下
      const vx = 2 * inverse * (flight.control.x - flight.from.x) + 2 * eased * (flight.to.x - flight.control.x);
      const vy = 2 * inverse * (flight.control.y - flight.from.y) + 2 * eased * (flight.to.y - flight.control.y);
      const speed = Math.hypot(vx, vy) || 1;
      birdRoot.position.set(x, -y, 0);
      birdRoot.scale.setScalar(lerp(flight.fromScale, flight.toScale, eased));
      bird.rotation.y = lerp(bird.rotation.y, vx < 0 ? Math.PI + 0.35 : -0.35, 0.18);
      bird.rotation.z = lerp(bird.rotation.z, clamp((-vy / speed) * 0.5, -0.5, 0.5) * (vx < 0 ? -1 : 1), 0.18);
      head.rotation.y = lerp(head.rotation.y, 0, 0.2);
      head.rotation.z = lerp(head.rotation.z, 0, 0.2);
      setWings(0.8, 26, t);
      if (progress >= 1) {
        const { onLanded } = flight;
        flight = null;
        birdRoot.visible = false;
        onLanded();
      }
    } else {
      // 停在樹枝上：滑鼠移上去（觸控時點一下）輕跳並拍翅膀；每隔一段時間伸展翅膀
      const hover = clamp((t - hoverAt) / HOVER_SECONDS, 0, 1);
      const hopping = hover < 1;
      if (t > nextStretch) {
        stretchAt = t;
        nextStretch = t + 10 + Math.random() * 3;
      }
      const stretch = clamp((t - stretchAt) / STRETCH_SECONDS, 0, 1);
      const stretchOpen = stretch < 1 ? Math.sin(stretch * Math.PI) : 0;
      const hoverOpen = hopping ? Math.sin(hover * Math.PI) : 0;
      setWings(Math.max(stretchOpen * 0.85, hoverOpen), 16, t);

      const hop = hopping ? Math.sin(Math.min(hover / 0.6, 1) * Math.PI) * 0.35 : 0;
      birdRoot.position.set(home.x, -home.y + hop * home.scale, 0);
      birdRoot.scale.setScalar(home.scale);

      // 頭：打字時看輸入框，滑鼠最近有動（或剛點過螢幕）就看那裡，否則慢慢張望
      const headX = home.x + home.scale * 1.2;
      const headY = home.y - home.scale * 0.9;
      const input = typing ? document.getElementById('question')?.getBoundingClientRect() : undefined;
      if (input) lookAt(input.left + input.width * 0.3, input.top + input.height / 2, headX, headY);
      else if (t - pointer.movedAt < 4) lookAt(pointer.x, pointer.y, headX, headY);
      else lookAt(headX + Math.sin(t * 0.4) * 300, headY + Math.sin(t * 0.7) * 120, headX, headY);

      // 佔位框不在畫面內時不重畫
      if (home.rect.bottom < -50 || home.rect.top > window.innerHeight + 50) return;
    }
    renderer.render(scene, camera);
  }

  // 只在佔位框看得到（或正在飛）時跑動畫迴圈；捲出畫面就整個停掉，不只是不重畫
  let running = false;
  const setRunning = (value: boolean) => {
    if (value === running) return;
    running = value;
    renderer.setAnimationLoop(value ? frame : null);
  };
  const visibility = new IntersectionObserver(([entry]) => setRunning(entry.isIntersecting || flight !== null), { rootMargin: '50px' });
  visibility.observe(anchor);
  setRunning(true);

  return {
    setTyping(value) {
      typing = value;
    },
    fly(target, onLanded) {
      const home = anchorPose();
      const toScale = target.width / MODEL_WIDTH;
      const from = new THREE.Vector2(home.x, home.y);
      // 腳踩在輸入框上緣：模型原點在腳上方 |FEET_Y| 個單位
      const to = new THREE.Vector2(target.x, target.y + FEET_Y * toScale);
      const control = new THREE.Vector2(Math.min(from.x, to.x) - 180, (from.y + to.y) / 2 - 40);
      legs.visible = false;
      flight = { startedAt: timer.getElapsed(), from, control, to, fromScale: home.scale, toScale, onLanded };
      setRunning(true);
    },
    dispose() {
      visibility.disconnect();
      setRunning(false);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerMove);
      window.removeEventListener('resize', onResize);
      anchor.removeEventListener('pointerenter', onPointerEnter);
      timer.dispose();
      for (const item of disposables) item.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
