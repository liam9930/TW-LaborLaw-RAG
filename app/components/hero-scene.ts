import * as THREE from 'three';
import type { PerchTarget } from './magpie-bus';
import {
  approach,
  birdRegion,
  featherAngle,
  FLIGHT_FEATHERS,
  clamp,
  easeInOut,
  easeOut,
  GRIP_TOES,
  gazeHold,
  gazeTilt,
  hopDuration,
  hopPause,
  hopPitch,
  hopPose,
  hopsAvailable,
  legPose,
  lerp,
  nextIdleDelay,
  nextMicroDelay,
  pickIdleAction,
  pickMicroAction,
  PREEN_SECONDS,
  preenPose,
  SHUFFLE_SECONDS,
  shouldShiftGaze,
  shouldStartle,
  shufflePose,
  solveTwoBone,
  STARTLE_SECONDS,
  startlePose,
  stepSpring,
  tailFanTarget,
  toeAngles,
  type GazeShift,
  type HopPose,
  type HopTiming,
  type LegPose,
  type Region,
  type Spring,
} from './magpie-motion';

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
/** 中間那根尾羽的長度、往下垂的角度（弧度，0 是水平往後） */
const TAIL_LENGTH = 2.3;
const TAIL_ANGLE = 0.92;
/** 尾羽散開時，相鄰兩根之間往兩側（yaw）與上下（pitch）分開多少：收起時、完全散開時 */
const TAIL_SPREAD = { closed: 0.05, open: 0.3 } as const;
const TAIL_SPREAD_PITCH = { closed: 0.03, open: 0.12 } as const;
const TAIL_FAN_RATE = 18;
/** 翅膀：手臂長度（肩膀到手腕）、收起時往後下方收的角度（弧度）、翼尖往身體中線收攏的角度 */
const WING_ARM = 1.0;
const WING_ANGLE = 0.42;
const WING_TUCK = 0.18;
/** 樹枝上接觸陰影最深時的不透明度 */
const SHADOW_OPACITY = 0.28;
/** 髖關節的位置（上半身的座標）、脛與跗蹠的長度：站著時腳踝微彎，蹲下時折得更多 */
const HIP = { x: 0.32, y: -0.78 } as const;
const SHIN_LENGTH = 0.34;
const TARSUS_LENGTH = 0.46;
/** 腳收到身體下面時抬多高、往後多少；落地前往前伸多少（模型單位） */
const TUCK_LIFT = 0.26;
const TUCK_BACK = 0.08;
const REACH_FORWARD = 0.09;
/** 換腳站時腳抬多高、身體重心往另一隻腳移多少 */
const SHUFFLE_LIFT = 0.08;
const SHUFFLE_WEIGHT = 0.03;
/** 飛行時腳收得更高、腳趾捲起 */
const FLIGHT_LEGS: LegPose = { tuck: 1.5, reach: 0, curl: 1, open: 0 };
const STANDING_LEGS: LegPose = { tuck: 0, reach: 0, curl: 0, open: 0 };
const NO_SHUFFLE = { index: -1, lift: 0, open: 0, weight: 0 };
const FLIGHT_SECONDS = 0.95;
/** 起飛前蹲低蓄力的時間 */
const LAUNCH_SECONDS = 0.12;
/** 蹲到底時身體下沉多少（模型單位） */
const CROUCH_DEPTH = 0.2;
/** 面向右、左時的轉身角度：都稍微側向鏡頭；從右轉到左時角度遞減，經過正面（嘴朝鏡頭），不會背對畫面 */
const facingAngle = (facing: Facing) => (facing === 1 ? -0.35 : -Math.PI + 0.35);
/** 往前跳一下：蹲、空中、落地的秒數，跳多遠、多高（模型單位） */
const HOP: HopTiming = { crouch: 0.09, air: 0.18, land: 0.12 };
const HOP_LENGTH = 0.3;
const HOP_HEIGHT = 0.32;
/** 一跳轉身：在空中轉完 */
const TURN: HopTiming = { crouch: 0.08, air: 0.16, land: 0.12 };
const TURN_HEIGHT = 0.22;
/** 滑鼠移上去（觸控時點一下）：原地跳高一點並拍翅膀 */
const HOVER: HopTiming = { crouch: 0.07, air: 0.3, land: 0.12 };
const HOVER_HEIGHT = 0.42;
/** 受驚時往遠離游標的方向小跳一下 */
const STARTLE_HOP: HopTiming = { crouch: 0.04, air: 0.14, land: 0.1 };
const STARTLE_HOP_HEIGHT = 0.16;
const STARTLE_HOP_LENGTH = 0.22;
/** 跳的時候身體俯仰的最大角度：往前跳、轉身、原地跳、受驚 */
const HOP_PITCH = 0.22;
const TURN_PITCH = 0.08;
const HOVER_PITCH = 0.15;
const STARTLE_PITCH = 0.1;
/** 頭的跟隨動作：起跳、落地時頭慢半拍往下點一下再回來（彈簧，模型單位） */
const HEAD_BOB_STIFFNESS = 260;
const HEAD_BOB_DAMPING = 16;
const HEAD_BOB_TAKEOFF = -1.2;
const HEAD_BOB_LAND = -2.2;
/** 理毛時頭轉到背後多少、低頭多少（弧度） */
const PREEN_YAW = 2.3;
const PREEN_PITCH = -0.7;
/** 待機時畫布只包住小鵲：左右、往上、往下各多少模型單位（含跳躍、張開翅膀、尾巴擺動與在樹枝上移動的範圍） */
const REGION_EXTENT = { halfWidth: 4.1, up: 3.4, down: 3.2 } as const;
/** 小鵲在樹枝上最多離開中間多遠（模型單位） */
const MAX_OFFSET = 0.6;
/** 頭轉向新方向的速度（約 0.07 秒到位）、歪頭的速度 */
const HEAD_RATE = 45;
const TILT_RATE = 20;
/** 尾巴彈簧：約每秒擺兩下，擺兩三下就停 */
const TAIL_STIFFNESS = 160;
const TAIL_DAMPING = 9;
/** 落地、彈尾巴時給尾巴的初速度（負的是往上翹） */
const TAIL_LAND_KICK = -3.5;
const TAIL_FLICK_KICK = -6;
const WING_FLICK_SECONDS = 0.18;
const RUFFLE_SECONDS = 0.7;
const STRETCH_SECONDS = 1.1;
/** 游標在背後超過這個距離（像素）並停留 BEHIND_SECONDS 秒，就轉身 */
const BEHIND_PX = 110;
const BEHIND_SECONDS = 0.6;
/** 游標在前方超過這個距離（像素）並停留 AHEAD_SECONDS 秒，就往前跳幾下 */
const AHEAD_PX = 260;
const AHEAD_SECONDS = 1.0;
/** 觸控裝置待機時兩幀的最短間隔（毫秒），約 30fps；留 2ms 餘裕，避免 60Hz 螢幕剛好差一點而掉到 20fps */
const IDLE_FRAME_MS = 1000 / 30 - 2;

type Facing = 1 | -1;

/** 一次跳躍（往前跳、轉身或原地跳）：位置從 fromOffset 到 toOffset，面向角度從 fromAngle 到 toAngle */
interface Hop {
  startedAt: number;
  timing: HopTiming;
  height: number;
  fromOffset: number;
  toOffset: number;
  fromAngle: number;
  toAngle: number;
  /** 原地跳時拍翅膀 */
  flap: boolean;
  /** 這一跳是轉身（不用比對角度判斷：浮點數計算後起跳與落地角度可能只差一點點） */
  turn: boolean;
  /** 空中身體俯仰的最大角度 */
  pitch: number;
  phase: HopPose['phase'];
}

interface Flight {
  /** 按下送出的時間：先蹲 LAUNCH_SECONDS 秒，startedAt 才離開樹枝 */
  requestedAt: number;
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
  Object.assign(canvas.style, { position: 'fixed', left: '0', top: '0', pointerEvents: 'none', zIndex: '30' });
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
  // 上半身（身體、翅膀、尾巴、頭）：蹲下時整組往下沉、往前傾，腳趾留在樹枝上
  const upper = new THREE.Group();
  bird.add(upper);

  const body = new THREE.Group();
  const torso = ball(COLOR.blue, [0, 0, 0], [1.25, 0.85, 0.8]);
  torso.rotation.z = 0.38;
  body.add(torso, ball(COLOR.belly, [0.45, -0.3, 0], [0.62, 0.42, 0.78]));
  // 黑色從頭延伸到脖子與上胸（台灣藍鵲的黑頭罩），頭不會像一顆球黏在身體上
  const hood = ball(COLOR.ink, [0.64, 0.3, 0], [0.42, 0.5, 0.6]);
  hood.rotation.z = -0.5;
  const breast = ball(COLOR.ink, [0.8, 0.04, 0], [0.3, 0.32, 0.52]);
  body.add(hood, breast);
  upper.add(body);

  // 翅膀（照真鳥）：左右各一，肩膀是旋轉中心，從肩膀往外是一段「手臂」（被覆羽蓋住），
  // 飛羽沿著手臂長出：靠身體的次級飛羽、集中在手腕的初級飛羽（FLIGHT_FEATHERS），每根末端有白邊。
  // 收起時飛羽順著手臂往後疊在背上，翼尖疊在尾巴根部上方、往身體中線收攏；張開時飛羽像扇子散開（setWings）。
  // 比例：台灣藍鵲翼長約 20cm、頭加身體約 27cm，收起的翅膀約是頭加身體的 0.74 倍，模型裡從肩膀到翼尖約 2.7
  const wings = [1, -1].map((side) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.4, 0.25, side * 0.6);
    pivot.rotation.y = -side * WING_TUCK;
    const feathers = FLIGHT_FEATHERS.map(({ base, length }, index) => {
      // 羽根在手臂上（手臂沿著 -x），羽毛從羽根往 -x 長，繞羽根轉就是散開
      const root = new THREE.Group();
      root.position.set(-base * WING_ARM, -0.06, side * (0.04 - index * 0.012));
      const feather = ball(COLOR.wing, [-length / 2, 0, 0], [length / 2, 0.17, 0.055]);
      const edge = ball(COLOR.white, [-(length - 0.08), 0, side * 0.01], [0.12, 0.075, 0.06]);
      root.add(feather, edge);
      pivot.add(root);
      return root;
    });
    // 覆羽蓋住手臂與羽根，在最外層
    const covert = ball(COLOR.blue, [-0.5 * WING_ARM, -0.08, side * 0.08], [0.62 * WING_ARM, 0.36, 0.14]);
    pivot.add(covert);
    upper.add(pivot);
    return { pivot, side, feathers };
  });

  // 尾羽（照台灣藍鵲）：五根一層一層疊著，中間最長、往外依序變短，每根末端有黑色橫帶與白斑。
  // 每根繞尾巴根部旋轉：先往下垂，再往兩側散開（起跳、落地時張開成扇形保持平衡）
  const tail = new THREE.Group();
  tail.position.set(-1.05, -0.2, 0);
  const up = new THREE.Vector3(0, 1, 0);
  const bandGeometry = new THREE.CapsuleGeometry(0.17, 0.1, 4, 16);
  disposables.push(bandGeometry);
  const tailFeathers = [-2, -1, 0, 1, 2].map((index) => {
    const rank = Math.abs(index);
    const length = TAIL_LENGTH - rank * 0.38;
    const pivot = new THREE.Group();
    pivot.rotation.order = 'YZX';
    // 外側的羽毛在下層、比較往下垂
    pivot.position.z = index * 0.05;
    const droop = TAIL_ANGLE + rank * 0.06;
    const featherGeometry = new THREE.CapsuleGeometry(0.16, length, 6, 16);
    disposables.push(featherGeometry);
    // 膠囊沿 y 軸：轉成往後（-x），並稍微壓扁成羽片
    const feather = new THREE.Mesh(featherGeometry, material(rank === 1 ? COLOR.blueLight : COLOR.blue));
    feather.rotation.z = Math.PI / 2;
    feather.scale.x = 0.75;
    feather.position.x = -(length / 2 + 0.1);
    const band = new THREE.Mesh(bandGeometry, material(COLOR.ink));
    band.rotation.z = Math.PI / 2;
    band.scale.x = 0.78;
    band.position.x = -length * 0.86;
    const tip = ball(COLOR.white, [-(length + 0.2), 0, 0], [0.18, 0.15, 0.17]);
    pivot.add(feather, band, tip);
    tail.add(pivot);
    return { pivot, index, droop };
  });
  upper.add(tail);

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
  upper.add(head);

  // 腳（照真鳥的構造）：大腿藏在羽毛裡，看得到的是藍色羽毛蓋住的脛（髖關節到腳踝）與橘紅色的跗蹠（腳踝到腳掌），
  // 再加上三根朝前、一根朝後的腳趾。腳踝彎向後方；每一幀從髖關節（跟著上半身）和腳掌的位置，用兩節 IK 算出腳踝
  const legs = new THREE.Group();
  const branchTop = FEET_Y + BRANCH_RADIUS;
  const footRest = { x: HIP.x, y: branchTop + 0.02 };
  // 長度都是 1，依兩端的距離拉長
  const shinGeometry = new THREE.CylinderGeometry(0.105, 0.072, 1, 12);
  const tarsusGeometry = new THREE.CylinderGeometry(0.066, 0.058, 1, 10);
  const toeGeometry = new THREE.CapsuleGeometry(0.046, TOE_LENGTH, 4, 10);
  disposables.push(shinGeometry, tarsusGeometry, toeGeometry);
  const legRigs = [0.2, -0.2].map((z) => {
    // 大腿的羽毛跟著上半身
    upper.add(ball(COLOR.wing, [HIP.x - 0.02, HIP.y - 0.02, z], [0.2, 0.17, 0.17]));
    const shin = new THREE.Mesh(shinGeometry, material(COLOR.wing));
    const ankle = ball(COLOR.beak, [0, 0, 0], 0.07);
    const tarsus = new THREE.Mesh(tarsusGeometry, material(COLOR.beak));
    // 腳趾：每根繞腳掌旋轉，先往下彎（pitch）再往兩側展開（yaw）
    const foot = new THREE.Group();
    const toes = GRIP_TOES.map((grip) => {
      const pivot = new THREE.Group();
      pivot.rotation.order = 'YZX';
      const toe = new THREE.Mesh(toeGeometry, material(COLOR.beak));
      toe.rotation.z = -Math.PI / 2;
      toe.position.x = TOE_LENGTH / 2 + 0.03;
      pivot.add(toe);
      foot.add(pivot);
      return { pivot, grip };
    });
    legs.add(shin, ankle, tarsus, foot);
    return { z, shin, ankle, tarsus, foot, toes };
  });
  bird.add(legs);

  // 樹枝跟著佔位框，小鵲飛走後留在原地
  const branchGeometry = new THREE.CylinderGeometry(BRANCH_RADIUS, BRANCH_RADIUS, 4.2, 12);
  disposables.push(branchGeometry);
  const branch = new THREE.Mesh(branchGeometry, material(COLOR.branch));
  branch.rotation.z = Math.PI / 2;
  branch.position.set(0.3, FEET_Y, 0);
  const perch = new THREE.Group();
  perch.add(branch);

  // 腳下樹枝上淡淡的接觸陰影：包住樹枝的一小段半透明圓筒，中間最深、往兩端淡出；跳起來時變淡
  const shadowFade = new Uint8Array(32 * 4);
  for (let i = 0; i < 32; i += 1) {
    const alpha = Math.round(255 * Math.exp(-((((i + 0.5) / 32 - 0.5) / 0.22) ** 2)));
    shadowFade.set([alpha, alpha, alpha, 255], i * 4);
  }
  const shadowTexture = new THREE.DataTexture(shadowFade, 1, 32);
  shadowTexture.needsUpdate = true;
  const shadowGeometry = new THREE.CylinderGeometry(BRANCH_RADIUS * 1.12, BRANCH_RADIUS * 1.12, 1.1, 16, 1, true);
  const shadowMaterial = new THREE.MeshBasicMaterial({ color: COLOR.ink, transparent: true, opacity: SHADOW_OPACITY, alphaMap: shadowTexture, depthWrite: false });
  disposables.push(shadowTexture, shadowGeometry, shadowMaterial);
  const shadow = new THREE.Mesh(shadowGeometry, shadowMaterial);
  shadow.rotation.z = Math.PI / 2;
  shadow.position.y = FEET_Y;
  perch.add(shadow);

  const birdRoot = new THREE.Group();
  birdRoot.add(bird);
  bird.rotation.y = facingAngle(1);
  scene.add(perch, birdRoot);

  // ---- 狀態 ----
  const timer = new THREE.Timer();
  const random = Math.random;
  let typing = false;
  /** 游標位置、最後一次移動的時間、移動速度（像素/秒，用來判斷有沒有嚇到小鵲） */
  const pointer = { x: 0, y: 0, movedAt: -Infinity, speed: 0, stamp: -Infinity };
  let blinkAt = -Infinity;
  let nextBlink = 2;
  let flight: Flight | null = null;
  const throttleIdle = window.matchMedia('(pointer: coarse)').matches;
  let lastFrameAt = -Infinity;

  // 面向、在樹枝上的位置（模型單位，0 是中間）、正在跳的那一下、還要再跳幾下
  let facing: Facing = 1;
  let offset = 0;
  let hop: Hop | null = null;
  let queuedHops = 0;
  let nextHopAt = 0;
  /** 上一個動作結束後要等到這時候才做下一個，避免一直轉來轉去 */
  let calmUntil = 0;
  let behindSince: number | null = null;
  let aheadSince: number | null = null;
  /** 隨時會做的小動作（彈尾巴、抖翅膀）、沒有目標時才做的動作（跳、轉身、蓬羽毛、伸展）的下一次時間 */
  let nextMicroAt = nextMicroDelay(random);
  let nextIdleAt = 5 + random() * 3;
  let wingFlickAt = -Infinity;
  let ruffleAt = -Infinity;
  let stretchAt = -Infinity;
  let shuffleAt = -Infinity;
  let shuffleIndex = 0;
  let preenAt = -Infinity;
  let startleAt = -Infinity;
  const tailSpring: Spring = { value: 0, velocity: 0 };
  const headBob: Spring = { value: 0, velocity: 0 };
  let tailFan = 0;
  /** 頭轉向的角度（還沒加上理毛、跟隨動作與受驚） */
  let headYaw = 0;
  let headPitch = 0;
  /** 頭現在要看的方向（以面向為準的角度）、歪頭的角度；沒有目標時隨便看看的方向 */
  const gaze: GazeShift = { yaw: 0, pitch: 0, hold: 0.5, since: -Infinity };
  let tilt = 0;
  let wander = { yaw: -0.2, pitch: 0 };

  /** 佔位框在畫面上的位置與縮放比例 */
  function anchorPose() {
    const rect = anchor.getBoundingClientRect();
    return { rect, x: rect.left + rect.width * 0.52, y: rect.top + rect.height * 0.42, scale: rect.width / MODEL_WIDTH };
  }

  function onPointerMove(event: PointerEvent) {
    const seconds = (event.timeStamp - pointer.stamp) / 1000;
    const moved = Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y);
    // 點擊（pointerdown）或隔很久才動時不算速度，避免觸控點一下就被當成很快的移動
    pointer.speed = event.type === 'pointermove' && seconds > 0 && seconds < 0.1 ? lerp(pointer.speed, moved / seconds, 0.5) : 0;
    pointer.stamp = event.timeStamp;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.movedAt = timer.getElapsed();
  }
  function onPointerEnter() {
    if (flight || hop) return;
    startHop(timer.getElapsed(), { timing: HOVER, height: HOVER_HEIGHT, pitch: HOVER_PITCH, toOffset: offset, toAngle: facingAngle(facing), flap: true });
  }
  // 畫布範圍：待機時只包住小鵲（跟著移動），飛行時才放大成全螢幕。
  // 全螢幕的透明畫布每一幀都要交給瀏覽器合成，縮小之後手機比較省電
  let region: Region | null = null;
  function fitToRegion(next: Region) {
    if (region && region.left === next.left && region.top === next.top && region.width === next.width && region.height === next.height) return;
    if (!region || region.width !== next.width || region.height !== next.height) renderer.setSize(next.width, next.height);
    canvas.style.transform = `translate(${next.left}px, ${next.top}px)`;
    // 正交相機只看這一塊：畫面座標 (x, y) 仍然對應到世界座標 (x, -y)
    camera.left = next.left;
    camera.right = next.left + next.width;
    camera.top = -next.top;
    camera.bottom = -(next.top + next.height);
    camera.updateProjectionMatrix();
    region = next;
  }
  function fitToScreen() {
    region = null;
    renderer.setSize(window.innerWidth, window.innerHeight);
    canvas.style.transform = '';
    camera.left = 0;
    camera.right = window.innerWidth;
    camera.top = 0;
    camera.bottom = -window.innerHeight;
    camera.updateProjectionMatrix();
  }
  function onResize() {
    // 待機時下一幀會依新的佔位框重算範圍；飛行時維持全螢幕
    if (!region) fitToScreen();
  }
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  // 觸控沒有游標：點一下時也算，小鵲會轉頭看點的位置
  window.addEventListener('pointerdown', onPointerMove, { passive: true });
  window.addEventListener('resize', onResize);
  anchor.addEventListener('pointerenter', onPointerEnter);

  /**
   * 翅膀張開的程度（0 收起、1 完全張開）：整隻翅膀從背上往上抬，飛羽同時像扇子散開。
   * flap 是拍動的幅度；lift 是理毛時朝鏡頭那一側的翅膀微微抬起
   */
  function setWings(open: number, flap: number, time: number, speed = 16, lift = 0) {
    const beat = flap * 0.45 * Math.sin(time * speed);
    for (const { pivot, side, feathers } of wings) {
      // 面向左時整隻鳥轉了約半圈，朝鏡頭的是另一側的翅膀
      const raised = side === facing ? lift : 0;
      // 收起時往後下方收（WING_ANGLE），完全張開時抬到和以前一樣的高度
      pivot.rotation.z = WING_ANGLE - (open * (1.0 + WING_ANGLE) + beat + raised * 0.25);
      pivot.rotation.x = side * (open * 0.45 + raised * 0.2);
      // 往下拍時羽毛散得更開（推空氣），往上收時稍微併攏；beat 變小（翅膀往下）時 cos 為負
      const downstroke = -flap * Math.cos(time * speed);
      const spread = clamp(open + downstroke * 0.15 + raised * 0.3, 0, 1);
      feathers.forEach((root, index) => {
        root.rotation.z = featherAngle(index, feathers.length, spread);
      });
    }
  }

  /** 尾羽：散開的程度 fan（0–1），中間那根不動，兩側往外、往上下分開 */
  function setTailFan(fan: number) {
    const spread = lerp(TAIL_SPREAD.closed, TAIL_SPREAD.open, fan);
    const spreadPitch = lerp(TAIL_SPREAD_PITCH.closed, TAIL_SPREAD_PITCH.open, fan);
    for (const { pivot, index, droop } of tailFeathers) pivot.rotation.set(0, index * spread, droop - index * spreadPitch);
  }

  /** 蹲低的程度（0–1）：上半身下沉並往前傾；weight 是換腳站時重心往哪隻腳移（模型單位，z 方向） */
  function setCrouch(amount: number, weight = 0) {
    upper.position.set(0, -amount * CROUCH_DEPTH, weight);
    upper.rotation.z = -0.15 * amount;
  }

  /** 把一節腳（長度 1 的圓柱）擺在兩點之間 */
  const segmentDirection = new THREE.Vector3();
  function placeSegment(mesh: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3) {
    segmentDirection.subVectors(to, from);
    const length = segmentDirection.length();
    mesh.position.addVectors(from, to).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(up, segmentDirection.normalize());
    mesh.scale.set(1, length, 1);
  }

  /**
   * 擺腳：腳掌位置由 pose（收腳、往前伸）與換腳站決定，髖關節跟著上半身，中間的腳踝用 IK 算。
   * 要在 setCrouch 之後呼叫。
   */
  const hipPoint = new THREE.Vector3();
  const anklePoint = new THREE.Vector3();
  const footPoint = new THREE.Vector3();
  function updateLegs(pose: LegPose, shuffle: { index: number; lift: number; open: number }) {
    upper.updateMatrix();
    legRigs.forEach((rig, index) => {
      const shuffling = index === shuffle.index;
      hipPoint.set(HIP.x, HIP.y, rig.z).applyMatrix4(upper.matrix);
      footPoint.set(footRest.x - pose.tuck * TUCK_BACK + pose.reach * REACH_FORWARD, footRest.y + pose.tuck * TUCK_LIFT + (shuffling ? shuffle.lift * SHUFFLE_LIFT : 0), rig.z);
      const ankle = solveTwoBone(hipPoint, footPoint, SHIN_LENGTH, TARSUS_LENGTH);
      anklePoint.set(ankle.x, ankle.y, rig.z);
      placeSegment(rig.shin, hipPoint, anklePoint);
      placeSegment(rig.tarsus, anklePoint, footPoint);
      rig.ankle.position.copy(anklePoint);
      rig.foot.position.copy(footPoint);
      const open = Math.max(pose.open, shuffling ? shuffle.open : 0);
      for (const { pivot, grip } of rig.toes) {
        const angles = toeAngles(grip, pose.curl, open);
        pivot.rotation.set(0, -angles.yaw, angles.pitch);
      }
    });
  }

  /** 換腳站：哪隻腳、抬多高、重心移多少 */
  function shuffleState(t: number) {
    const pose = shufflePose((t - shuffleAt) / SHUFFLE_SECONDS);
    const z = legRigs[shuffleIndex].z;
    return { index: shuffleIndex, lift: pose.lift, open: pose.open, weight: -Math.sign(z) * pose.weight * SHUFFLE_WEIGHT };
  }

  function startHop(t: number, options: Pick<Hop, 'timing' | 'height' | 'pitch' | 'toOffset' | 'toAngle' | 'flap'>, turn = false) {
    hop = { startedAt: t, fromOffset: offset, fromAngle: bird.rotation.y, phase: 'crouch', turn, ...options };
    behindSince = null;
    aheadSince = null;
  }

  /** 一跳轉身：面向立刻換成新的一邊（決定下一個動作時用），身體在空中轉過去 */
  function startTurn(t: number) {
    facing = facing === 1 ? -1 : 1;
    queuedHops = 0;
    startHop(t, { timing: TURN, height: TURN_HEIGHT, pitch: TURN_PITCH, toOffset: offset, toAngle: facingAngle(facing), flap: false }, true);
    // 頭立刻回正，不用等這次停住的時間到
    gaze.since = -Infinity;
  }

  /** 往面向的方向連跳幾下，不跳出樹枝；跳不了回傳 false */
  function startHops(t: number, count: number): boolean {
    const hops = Math.min(count, hopsAvailable(offset, facing, HOP_LENGTH, MAX_OFFSET));
    if (hops < 1) return false;
    queuedHops = hops - 1;
    startHop(t, { timing: HOP, height: HOP_HEIGHT, pitch: HOP_PITCH, toOffset: offset + facing * HOP_LENGTH, toAngle: facingAngle(facing), flap: false });
    return true;
  }

  /** 播放正在跳的那一下，回傳蹲低程度、離樹枝的高度（模型單位）、翅膀張開與拍動的程度 */
  function updateHop(t: number) {
    if (!hop) return { crouch: 0, lift: 0, open: 0, flap: 0, pitch: 0, fan: 0, legs: STANDING_LEGS };
    const pose = hopPose(t - hop.startedAt, hop.timing);
    offset = lerp(hop.fromOffset, hop.toOffset, pose.travel);
    bird.rotation.y = lerp(hop.fromAngle, hop.toAngle, easeInOut(pose.air));
    // 起跳那一刻：身體往上衝，頭慢半拍；落地那一刻：尾巴被慣性甩上去、頭往下點，再自己擺回來
    if (hop.phase === 'crouch' && pose.phase !== 'crouch') headBob.velocity += HEAD_BOB_TAKEOFF;
    if (hop.phase === 'air' && pose.phase !== 'air') {
      tailSpring.velocity += TAIL_LAND_KICK;
      headBob.velocity += HEAD_BOB_LAND;
    }
    hop.phase = pose.phase;
    // 空中翅膀微微張開保持平衡；原地跳時拍翅膀
    const wingsOpen = hop.flap ? Math.sin(clamp((t - hop.startedAt) / hopDuration(hop.timing), 0, 1) * Math.PI) : pose.height * 0.3;
    const result = {
      crouch: pose.crouch,
      lift: pose.height * hop.height,
      open: wingsOpen,
      flap: hop.flap ? wingsOpen : 0,
      pitch: hopPitch(pose) * hop.pitch,
      fan: tailFanTarget(pose),
      legs: legPose(pose),
    };
    if (pose.phase === 'done') {
      const turned = hop.turn;
      hop = null;
      if (queuedHops > 0) nextHopAt = t + hopPause(random);
      else calmUntil = t + (turned ? 0.8 : 1.2);
      // 轉完身馬上重新找目標
      if (turned) gaze.hold = 0;
    }
    return result;
  }

  /**
   * 決定下一個動作：看的目標（游標或輸入框）在背後一陣子就轉身，在前方很遠一陣子就往前跳幾下；
   * 沒有目標時偶爾自己跳、轉身、蓬羽毛或伸展翅膀（手機沒有游標，也看得到這些動作）
   */
  function decide(t: number, focus: { x: number; y: number } | null, headX: number, center: { x: number; y: number }) {
    if (hop) return;
    // 游標很快地掠過小鵲旁邊：嚇一跳，往遠離游標的方向小跳一下，羽毛收緊、身體壓低
    const distance = Math.hypot(pointer.x - center.x, pointer.y - center.y);
    if (t - pointer.movedAt < 0.1 && shouldStartle(pointer.speed, distance, t - startleAt)) {
      startleAt = t;
      wingFlickAt = t;
      preenAt = -Infinity;
      queuedHops = 0;
      const away = pointer.x < center.x ? 1 : -1;
      const toOffset = clamp(offset + away * STARTLE_HOP_LENGTH, -MAX_OFFSET, MAX_OFFSET);
      startHop(t, { timing: STARTLE_HOP, height: STARTLE_HOP_HEIGHT, pitch: STARTLE_PITCH, toOffset, toAngle: facingAngle(facing), flap: false });
      calmUntil = t + STARTLE_SECONDS;
      return;
    }
    if (queuedHops > 0) {
      if (t >= nextHopAt) {
        queuedHops -= 1;
        startHop(t, { timing: HOP, height: HOP_HEIGHT, pitch: HOP_PITCH, toOffset: offset + facing * HOP_LENGTH, toAngle: facingAngle(facing), flap: false });
      }
      return;
    }
    if (t >= nextMicroAt) {
      nextMicroAt = t + nextMicroDelay(random);
      const micro = pickMicroAction(random);
      if (micro === 'tailFlick') tailSpring.velocity += TAIL_FLICK_KICK;
      else if (micro === 'wingFlick') wingFlickAt = t;
      else {
        shuffleAt = t;
        shuffleIndex = random() < 0.5 ? 0 : 1;
      }
    }
    if (t < calmUntil) return;
    if (!focus) {
      behindSince = null;
      aheadSince = null;
      if (t < nextIdleAt || t - preenAt < PREEN_SECONDS) return;
      nextIdleAt = t + nextIdleDelay(random);
      const action = pickIdleAction(random);
      if (action === 'ruffle') ruffleAt = t;
      else if (action === 'stretch') stretchAt = t;
      else if (action === 'preen') preenAt = t;
      else if (action === 'turn' || !startHops(t, 2 + Math.floor(random() * 2))) startTurn(t);
      return;
    }
    // 有目標時，自己找事做的時間往後延
    nextIdleAt = Math.max(nextIdleAt, t + 6);
    const dx = (focus.x - headX) * facing;
    if (dx < -BEHIND_PX) {
      behindSince ??= t;
      aheadSince = null;
      if (t - behindSince > BEHIND_SECONDS) startTurn(t);
    } else if (dx > AHEAD_PX) {
      behindSince = null;
      aheadSince ??= t;
      if (t - aheadSince > AHEAD_SECONDS) startHops(t, 3);
    } else {
      behindSince = null;
      aheadSince = null;
    }
  }

  /** 看向畫面上某一點時，頭要轉的角度（以面向為準：正前方 0、往背後轉是負的） */
  function gazeToward(screenX: number, screenY: number, headX: number, headY: number) {
    const dx = (screenX - headX) * facing;
    const dy = screenY - headY;
    const yaw = dx >= 0 ? -0.15 * clamp(dx / 400, 0, 1) : -0.95 * clamp(-dx / 350, 0, 1);
    return { yaw, pitch: clamp(-dy / 320, -0.6, 0.45) };
  }

  /**
   * 頭一頓一頓地轉：目標變很多、或停夠久才轉，轉的時候很快；轉身時頭先回正。
   * 再疊上理毛（頭轉到背後啄翅膀）、跟隨動作（起跳落地時頭慢半拍點一下）、受驚（頭往後縮、抬起來）。
   */
  function updateHead(t: number, dt: number, desired: { yaw: number; pitch: number } | null, startle: number) {
    let target = desired ?? wander;
    if (hop?.turn) target = { yaw: 0, pitch: 0 };
    if (shouldShiftGaze(gaze, target.yaw, target.pitch, t)) {
      gaze.yaw = target.yaw;
      gaze.pitch = target.pitch;
      gaze.hold = gazeHold(random);
      gaze.since = t;
      tilt = gazeTilt(random);
      // 沒有目標時，下一次換一個方向看
      if (!desired) wander = { yaw: -0.6 + random() * 0.7, pitch: -0.3 + random() * 0.6 };
    }
    // 面向左時整隻鳥轉了約半圈，頭往反方向轉才會一樣朝向鏡頭
    headYaw = approach(headYaw, gaze.yaw * facing, HEAD_RATE, dt);
    headPitch = approach(headPitch, gaze.pitch, HEAD_RATE, dt);
    head.rotation.x = approach(head.rotation.x, tilt, TILT_RATE, dt);

    stepSpring(headBob, 0, dt, HEAD_BOB_STIFFNESS, HEAD_BOB_DAMPING);
    const preen = preenPose((t - preenAt) / PREEN_SECONDS);
    head.rotation.y = lerp(headYaw, -PREEN_YAW * facing, preen.reach);
    head.rotation.z = lerp(headPitch, PREEN_PITCH + preen.nibble * 0.12, preen.reach) + headBob.value * 1.5 + startle * 0.25;
    head.position.set(0.85 - startle * 0.08, 0.5 + headBob.value * 0.6 - startle * 0.04, 0);
    return preen.reach;
  }

  /** 呼吸、蹲下時身體壓扁、蓬羽毛時整隻膨起來抖一抖、受驚時收緊 */
  function updateBody(t: number, crouch: number, startle = 0) {
    const ruffle = clamp((t - ruffleAt) / RUFFLE_SECONDS, 0, 1);
    // 蓬羽毛時膨起來抖一抖；受驚時羽毛收緊、身體變瘦
    const puff = (ruffle < 1 ? Math.sin(ruffle * Math.PI) * 0.08 * (1 + 0.4 * Math.sin(t * 55)) : 0) - startle * 0.06;
    const breath = 0.018 * Math.sin(t * 2.6);
    body.scale.set((1 + 0.05 * crouch) * (1 + puff), (1 + breath) * (1 - 0.1 * crouch) * (1 + puff), 1 + puff);
    head.scale.setScalar(1 + puff * 0.6);
  }

  function frame(timestamp: number) {
    // 觸控裝置（多半是手機）待機時降到約 30fps 省電；飛行時照常 60fps
    if (throttleIdle && !flight) {
      if (timestamp - lastFrameAt < IDLE_FRAME_MS) return;
      lastFrameAt = timestamp;
    }
    timer.update(timestamp);
    const t = timer.getElapsed();
    const dt = Math.min(timer.getDelta(), 0.1);
    const home = anchorPose();

    // 樹枝一直跟著佔位框
    perch.position.set(home.x, -home.y, 0);
    perch.scale.setScalar(home.scale);

    // 眨眼；尾巴擺回原位（蹲下蓄力時尾巴微微翹起）
    if (t > nextBlink) {
      blinkAt = t;
      nextBlink = t + 3.5 + random() * 3;
    }
    const eyeOpen = t - blinkAt < 0.14 ? 0.1 : 1;
    for (const eye of eyes) eye.scale.y = eyeOpen;

    if (flight) {
      // 起飛前先蹲低蓄力，尾羽微微張開
      if (t < flight.startedAt) {
        const crouch = easeOut(clamp((t - flight.requestedAt) / LAUNCH_SECONDS, 0, 1));
        setCrouch(crouch);
        updateLegs(STANDING_LEGS, NO_SHUFFLE);
        updateBody(t, crouch);
        stepSpring(tailSpring, -0.25 * crouch, dt, TAIL_STIFFNESS, TAIL_DAMPING);
        tail.rotation.z = tailSpring.value;
        tailFan = approach(tailFan, 0.4 * crouch, TAIL_FAN_RATE, dt);
        setTailFan(tailFan);
        renderer.render(scene, camera);
        return;
      }
      // 飛行時把腳收起來、腳趾捲起，尾羽半開
      setCrouch(0);
      updateLegs(FLIGHT_LEGS, NO_SHUFFLE);
      updateBody(t, 0);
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
      bird.rotation.y = approach(bird.rotation.y, facingAngle(vx < 0 ? -1 : 1), 12, dt);
      // 俯仰是鳥自己的座標（先轉俯仰再轉面向），面向左右都一樣：往上飛（vy < 0）頭朝上
      bird.rotation.z = approach(bird.rotation.z, clamp((-vy / speed) * 0.5, -0.5, 0.5), 12, dt);
      headYaw = approach(headYaw, 0, 12, dt);
      headPitch = approach(headPitch, 0, 12, dt);
      head.rotation.set(approach(head.rotation.x, 0, 12, dt), headYaw, headPitch);
      head.position.set(0.85, 0.5, 0);
      stepSpring(tailSpring, 0, dt, TAIL_STIFFNESS, TAIL_DAMPING);
      tail.rotation.z = tailSpring.value;
      tailFan = approach(tailFan, 0.5, TAIL_FAN_RATE, dt);
      setTailFan(tailFan);
      setWings(0.8, 0.8, t, 26);
      if (progress >= 1) {
        const { onLanded } = flight;
        flight = null;
        birdRoot.visible = false;
        onLanded();
      }
    } else {
      // 頭的位置、看的目標：打字時看輸入框，滑鼠最近有動（或剛點過螢幕）就看那裡，否則自己隨便看看
      const headX = home.x + (offset + facing * 1.2) * home.scale;
      const headY = home.y - home.scale * 0.9;
      const center = { x: home.x + offset * home.scale, y: home.y };
      const input = typing ? document.getElementById('question')?.getBoundingClientRect() : undefined;
      const focus = input ? { x: input.left + input.width * 0.3, y: input.top + input.height / 2 } : t - pointer.movedAt < 4 ? { x: pointer.x, y: pointer.y } : null;
      decide(t, focus, headX, center);

      const hopping = updateHop(t);
      const shuffle = shuffleState(t);
      const startle = startlePose((t - startleAt) / STARTLE_SECONDS);
      const crouch = Math.max(hopping.crouch, startle * 0.6);
      setCrouch(crouch, shuffle.weight);
      updateLegs(hopping.legs, shuffle);
      updateBody(t, crouch, startle);
      const preening = updateHead(t, dt, focus ? gazeToward(focus.x, focus.y, headX, headY) : null, startle);
      // 空中身體俯仰：起跳頭朝上、落地前頭朝下
      bird.rotation.z = hopping.pitch;

      // 尾巴：彈簧擺回原位，蹲下蓄力時微微翹起；加一點很小的自然擺動。跳的時候尾羽散開保持平衡
      stepSpring(tailSpring, hop?.phase === 'crouch' ? -0.25 * hopping.crouch : 0, dt, TAIL_STIFFNESS, TAIL_DAMPING);
      tail.rotation.z = tailSpring.value + 0.03 * Math.sin(t * 1.5);
      tailFan = approach(tailFan, hopping.fan, TAIL_FAN_RATE, dt);
      setTailFan(tailFan);

      // 翅膀：跳的時候、抖翅膀、伸展翅膀，取張得最開的那一個；理毛時朝鏡頭的翅膀微微抬起
      const flick = clamp((t - wingFlickAt) / WING_FLICK_SECONDS, 0, 1);
      const stretch = clamp((t - stretchAt) / STRETCH_SECONDS, 0, 1);
      const flickOpen = flick < 1 ? Math.sin(flick * Math.PI) * 0.35 : 0;
      const stretchOpen = stretch < 1 ? Math.sin(stretch * Math.PI) * 0.85 : 0;
      setWings(Math.max(hopping.open, flickOpen, stretchOpen), hopping.flap, t, 16, preening);

      birdRoot.position.set(center.x, -home.y + hopping.lift * home.scale, 0);
      birdRoot.scale.setScalar(home.scale);
      // 樹枝上的陰影跟著腳，跳起來時變淡
      shadow.position.x = offset + facing * 0.3;
      shadowMaterial.opacity = SHADOW_OPACITY * clamp(1 - hopping.lift / 0.5, 0, 1);

      // 佔位框不在畫面內時不重畫
      if (home.rect.bottom < -50 || home.rect.top > window.innerHeight + 50) return;
      fitToRegion(birdRegion(home.x, home.y, home.scale, REGION_EXTENT));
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
      // 從小鵲現在的位置起飛（可能已經沿樹枝跳開）；跳到一半就停下
      const from = new THREE.Vector2(birdRoot.position.x, -birdRoot.position.y);
      hop = null;
      queuedHops = 0;
      // 腳踩在輸入框上緣：模型原點在腳上方 |FEET_Y| 個單位
      const to = new THREE.Vector2(target.x, target.y + FEET_Y * toScale);
      const control = new THREE.Vector2(Math.min(from.x, to.x) - 180, (from.y + to.y) / 2 - 40);
      const now = timer.getElapsed();
      flight = { requestedAt: now, startedAt: now + LAUNCH_SECONDS, from, control, to, fromScale: home.scale, toScale, onLanded };
      fitToScreen();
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
