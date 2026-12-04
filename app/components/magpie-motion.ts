/**
 * 3D 小鵲（hero-scene.ts）的動作計算：只有數學，不依賴 Three.js，方便測試。
 * 動作照真鳥的行為設計（DESIGN_SYSTEM.md 9.3）：
 * - 在樹枝上兩腳一起跳，起跳前先蹲（預備動作），落地時身體壓扁再彈回，尾巴晚一點才停（跟隨動作）
 * - 頭一頓一頓地轉：停住一陣子，再很快轉到下一個方向
 * - 待機時隨機做小動作（彈尾巴、抖翅膀、蓬羽毛）
 * 時間長度是依常見鳥類行為估的起始值，調整時以實際畫面為準。
 */

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
export const lerp = (from: number, to: number, amount: number) => from + (to - from) * amount;
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const easeOut = (t: number) => 1 - (1 - t) ** 3;

/** 以固定速率接近目標，跟影格率無關：rate 越大越快，約 3 / rate 秒到達 95% */
export function approach(current: number, target: number, rate: number, dt: number): number {
  return lerp(current, target, 1 - Math.exp(-rate * dt));
}

// ---- 跳 ----

export interface HopTiming {
  /** 蹲低蓄力 */
  crouch: number;
  /** 離開樹枝到落地 */
  air: number;
  /** 落地後腳彎曲吸收衝擊、再站直 */
  land: number;
}

export interface HopPose {
  /** 蹲低的程度（0 站直、1 蹲到底），起跳前與落地後都會蹲 */
  crouch: number;
  /** 離樹枝的高度比例（0–1，拋物線） */
  height: number;
  /** 水平移動完成的比例（0–1），只在空中前進 */
  travel: number;
  /** 空中的進度（0–1），轉身用它決定轉了多少 */
  air: number;
  /** 落地後的進度（0–1） */
  land: number;
  /** 現在在哪一段；呼叫端比對上一幀的 phase，從 air 變成別的就是剛落地 */
  phase: 'crouch' | 'air' | 'land' | 'done';
}

/** 一次跳躍在 elapsed 秒時的姿勢：蹲 → 兩腳一起離開樹枝飛一個小拋物線 → 落地蹲一下吸收衝擊 → 站直 */
export function hopPose(elapsed: number, timing: HopTiming): HopPose {
  const { crouch, air, land } = timing;
  if (elapsed < 0) return { crouch: 0, height: 0, travel: 0, air: 0, land: 0, phase: 'crouch' };
  if (elapsed < crouch) return { crouch: easeOut(elapsed / crouch), height: 0, travel: 0, air: 0, land: 0, phase: 'crouch' };
  if (elapsed < crouch + air) {
    const p = (elapsed - crouch) / air;
    // 起跳瞬間腳很快伸直；空中是拋物線、水平等速
    return { crouch: Math.max(0, 1 - p * 5), height: 4 * p * (1 - p), travel: p, air: p, land: 0, phase: 'air' };
  }
  if (elapsed < crouch + air + land) {
    const q = (elapsed - crouch - air) / land;
    return { crouch: 0.75 * Math.sin(q * Math.PI), height: 0, travel: 1, air: 1, land: q, phase: 'land' };
  }
  return { crouch: 0, height: 0, travel: 1, air: 1, land: 1, phase: 'done' };
}

export const hopDuration = (timing: HopTiming) => timing.crouch + timing.air + timing.land;

// ---- 彈簧（尾巴、身體回彈） ----

export interface Spring {
  value: number;
  velocity: number;
}

/**
 * 阻尼彈簧往 target 前進一步（半隱式歐拉法）。dt 會切成不超過 1/120 秒的小步，30fps 時也穩定。
 * stiffness 越大擺得越快，damping 越大越快停。
 */
export function stepSpring(spring: Spring, target: number, dt: number, stiffness: number, damping: number): void {
  let remaining = clamp(dt, 0, 0.1);
  while (remaining > 1e-6) {
    const step = Math.min(remaining, 1 / 120);
    spring.velocity += (stiffness * (target - spring.value) - damping * spring.velocity) * step;
    spring.value += spring.velocity * step;
    remaining -= step;
  }
}

// ---- 頭：一頓一頓地轉 ----

export interface GazeShift {
  /** 現在頭要轉到的角度 */
  yaw: number;
  pitch: number;
  /** 這次停住多久之後，就算目標沒什麼變也可以換個方向（秒） */
  hold: number;
  /** 上次轉頭的時間 */
  since: number;
}

/** 目標差這麼多（弧度）就算剛轉過也要再轉；比這小的差距等停夠久才轉，游標小幅晃動時頭不會動 */
export const GAZE_JUMP = 0.2;
const GAZE_MIN_HOLD = 0.15;
const GAZE_NUDGE = 0.05;

/** 頭該不該轉到新的方向 */
export function shouldShiftGaze(gaze: GazeShift, desiredYaw: number, desiredPitch: number, t: number): boolean {
  const held = t - gaze.since;
  const diff = Math.max(Math.abs(desiredYaw - gaze.yaw), Math.abs(desiredPitch - gaze.pitch));
  return (diff > GAZE_JUMP && held > GAZE_MIN_HOLD) || (diff > GAZE_NUDGE && held > gaze.hold);
}

/** 每次停住的時間：0.4–1.3 秒 */
export const gazeHold = (random: () => number) => 0.4 + random() * 0.9;

/** 轉頭時偶爾歪頭（像用單眼盯著看）：約三成機率，向左或向右 0.15–0.3 弧度 */
export function gazeTilt(random: () => number): number {
  if (random() > 0.3) return 0;
  const amount = 0.15 + random() * 0.15;
  return random() < 0.5 ? -amount : amount;
}

// ---- 待機動作 ----

/** 隨時都可能做的小動作：彈尾巴、抖翅膀、換腳站（一隻腳抬起來重新抓樹枝） */
export type MicroAction = 'tailFlick' | 'wingFlick' | 'footShuffle';
/** 沒有游標、沒在打字時才做的動作 */
export type IdleAction = 'hops' | 'turn' | 'ruffle' | 'stretch' | 'preen';

export const nextMicroDelay = (random: () => number) => 2.5 + random() * 4;
export const nextIdleDelay = (random: () => number) => 6 + random() * 5;

/** 依權重挑小動作：彈尾巴 45%、抖翅膀 25%、換腳站 30% */
export function pickMicroAction(random: () => number): MicroAction {
  const r = random();
  if (r < 0.45) return 'tailFlick';
  if (r < 0.7) return 'wingFlick';
  return 'footShuffle';
}

/** 依權重挑待機動作：跳幾下 30%、轉身 22%、蓬羽毛 16%、伸展翅膀 14%、理毛 18% */
export function pickIdleAction(random: () => number): IdleAction {
  const r = random();
  if (r < 0.3) return 'hops';
  if (r < 0.52) return 'turn';
  if (r < 0.68) return 'ruffle';
  if (r < 0.82) return 'stretch';
  return 'preen';
}

/** 連跳之間停頓的時間：0.12–0.35 秒，不固定才不會像機器 */
export const hopPause = (random: () => number) => 0.12 + random() * 0.23;

/**
 * 往面向的方向最多能跳幾下：offset 是現在離樹枝中間多遠（模型單位），facing 是面向（1 右、-1 左），
 * 不跳出 maxOffset。
 */
export function hopsAvailable(offset: number, facing: 1 | -1, hopLength: number, maxOffset: number): number {
  const room = maxOffset - offset * facing;
  return Math.max(0, Math.floor(room / hopLength + 1e-6));
}

// ---- 腳 ----

export interface Point {
  x: number;
  y: number;
}

/**
 * 兩節腳的反向運動學（IK，只在側面的平面上算）：髖關節 hip、腳掌 foot 固定，求腳踝的位置。
 * 鳥看得到的關節是腳踝，彎向後方（-x），所以永遠選往後彎的解。
 * 距離超過兩節總長時腳伸直，指向腳掌；太近時以最短距離計算，不會算出 NaN。
 */
export function solveTwoBone(hip: Point, foot: Point, upperLength: number, lowerLength: number): Point {
  const dx = foot.x - hip.x;
  const dy = foot.y - hip.y;
  const raw = Math.hypot(dx, dy) || 1e-6;
  const distance = clamp(raw, Math.abs(upperLength - lowerLength) + 1e-4, upperLength + lowerLength - 1e-4);
  const cosAngle = clamp((upperLength ** 2 + distance ** 2 - lowerLength ** 2) / (2 * upperLength * distance), -1, 1);
  const angle = Math.acos(cosAngle);
  // 從髖關節指向腳掌的方向，順時針轉 angle（往後）就是大腿的方向
  const ux = dx / raw;
  const uy = dy / raw;
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  const bx = ux * cos - uy * sin;
  const by = ux * sin + uy * cos;
  // 一律順時針：往下的腳腳踝就在後方，腳往前伸時也維持同一邊彎，不會突然翻到另一邊
  return { x: hip.x + bx * upperLength, y: hip.y + by * upperLength };
}

export interface LegPose {
  /** 腳掌離開樹枝、收到身體下面的程度（0–1） */
  tuck: number;
  /** 落地前腳往前伸的程度（0–1） */
  reach: number;
  /** 腳趾捲起來的程度（0 抓著樹枝、1 完全捲起） */
  curl: number;
  /** 腳趾張開準備抓樹枝的程度（0–1） */
  open: number;
}

const REST_LEG: LegPose = { tuck: 0, reach: 0, curl: 0, open: 0 };

/**
 * 跳的時候腳怎麼動（照真鳥）：蹲著時腳趾抓緊；起跳後腳收到身體下面、腳趾捲起；
 * 快落地時腳往前伸、腳趾張開；落地後腳趾抓住樹枝，伸出去的腳隨身體跟上回到正下方。
 */
export function legPose(pose: HopPose): LegPose {
  if (pose.phase === 'air') {
    const p = pose.air;
    const tuck = p < 0.35 ? easeOut(p / 0.35) : p < 0.7 ? 1 - easeInOut((p - 0.35) / 0.35) : 0;
    const reach = p < 0.55 ? 0 : Math.sin(((p - 0.55) / 0.45) * (Math.PI / 2));
    const open = p < 0.6 ? 0 : (p - 0.6) / 0.4;
    return { tuck, reach, curl: tuck * (1 - open), open };
  }
  if (pose.phase === 'land') {
    // 伸出去的腳隨身體跟上回到正下方，腳趾從張開到抓緊（前半段就抓緊）
    const q = pose.land;
    return { tuck: 0, reach: 1 - easeOut(q), curl: 0, open: 1 - easeOut(clamp(q * 2, 0, 1)) };
  }
  return REST_LEG;
}

/** 換腳站的時間（秒） */
export const SHUFFLE_SECONDS = 0.45;

/** 換腳站：一隻腳抬起、腳趾張開，放回去時重新抓緊；另一隻腳不動，身體重心稍微移過去 */
export function shufflePose(progress: number): { lift: number; open: number; weight: number } {
  if (!(progress > 0 && progress < 1)) return { lift: 0, open: 0, weight: 0 };
  const arc = Math.sin(progress * Math.PI);
  return { lift: arc, open: progress < 0.7 ? arc : 0, weight: arc };
}

export interface ToeAngles {
  /** 繞垂直軸往兩側展開的角度 */
  yaw: number;
  /** 往下彎的角度（負的是往下） */
  pitch: number;
}

/** 抓著樹枝時的腳趾：三根朝前往兩側展開並往下包住樹枝，一根朝後 */
export const GRIP_TOES: readonly ToeAngles[] = [
  { yaw: 0, pitch: -0.45 },
  { yaw: 0.5, pitch: -0.45 },
  { yaw: -0.5, pitch: -0.45 },
  { yaw: Math.PI, pitch: -0.2 },
];

/** 依捲起、張開的程度算腳趾角度：捲起時往下收、併攏；張開時翹平、往兩側展開 */
export function toeAngles(grip: ToeAngles, curl: number, open: number): ToeAngles {
  const back = Math.abs(grip.yaw) > Math.PI / 2;
  const curledPitch = back ? -1.0 : -1.25;
  const openPitch = back ? 0.05 : -0.05;
  const pitch = lerp(lerp(grip.pitch, curledPitch, curl), openPitch, open);
  const yaw = back ? grip.yaw : grip.yaw * (1 - 0.4 * curl + 0.35 * open);
  return { yaw, pitch };
}

// ---- 身體與尾巴 ----

/**
 * 跳的時候身體的俯仰：起跳時頭朝上、快落地時頭朝下，起跳與落地瞬間都是水平（不會突然跳動）。
 * 回傳 -1..1，呼叫端乘上角度；正的是頭朝上。
 */
export function hopPitch(pose: HopPose): number {
  return pose.phase === 'air' ? Math.sin(pose.air * Math.PI * 2) : 0;
}

/** 尾羽要散開多少（0 收起、1 完全散開）：在空中與剛落地時散開保持平衡，蹲著蓄力時開始張開 */
export function tailFanTarget(pose: HopPose | null): number {
  if (!pose) return 0;
  if (pose.phase === 'crouch') return 0.4 * pose.crouch;
  if (pose.phase === 'air') return 1;
  if (pose.phase === 'land') return 1 - pose.land * 0.5;
  return 0;
}

// ---- 理毛 ----

export const PREEN_SECONDS = 1.8;

/**
 * 理毛：頭轉到背後、低頭伸向翅膀，啄幾下再轉回來。
 * reach 是頭轉過去的程度（0–1），nibble 是啄的上下動作（-1..1，只在轉過去之後）。
 */
export function preenPose(progress: number): { reach: number; nibble: number } {
  if (!(progress > 0 && progress < 1)) return { reach: 0, nibble: 0 };
  const reach = progress < 0.18 ? easeInOut(progress / 0.18) : progress > 0.82 ? 1 - easeInOut((progress - 0.82) / 0.18) : 1;
  // 中間那段啄三下
  const middle = (progress - 0.25) / 0.5;
  const nibble = middle > 0 && middle < 1 ? Math.sin(middle * Math.PI * 6) : 0;
  return { reach, nibble };
}

// ---- 受驚 ----

/** 游標移動超過這個速度（像素/秒）、又離小鵲很近，就會嚇一跳 */
export const STARTLE_SPEED = 1500;
export const STARTLE_DISTANCE = 170;
/** 嚇過一次之後，這麼久之內不會再嚇到 */
export const STARTLE_COOLDOWN = 3;
/** 受驚後羽毛收緊、身體壓低的時間 */
export const STARTLE_SECONDS = 1.2;

export function shouldStartle(speed: number, distance: number, sinceLast: number): boolean {
  return speed > STARTLE_SPEED && distance < STARTLE_DISTANCE && sinceLast > STARTLE_COOLDOWN;
}

/** 受驚後的姿勢：一開始很快壓低、羽毛收緊，再慢慢放鬆。回傳 0–1 */
export function startlePose(progress: number): number {
  if (!(progress > 0 && progress < 1)) return 0;
  return progress < 0.08 ? easeOut(progress / 0.08) : 1 - easeInOut((progress - 0.08) / 0.92);
}

// ---- 畫布範圍 ----

export interface Region {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * 待機時畫布只要包住小鵲：中心在 (x, y)（像素），範圍是左右 halfWidth、往上 up、往下 down 個模型單位。
 * 位置取整數像素，避免畫面模糊；大小也取整數，只有大小變了才需要重設畫布。
 */
export function birdRegion(x: number, y: number, scale: number, extent: { halfWidth: number; up: number; down: number }): Region {
  const left = Math.floor(x - extent.halfWidth * scale);
  const top = Math.floor(y - extent.up * scale);
  return { left, top, width: Math.ceil(extent.halfWidth * 2 * scale) + 1, height: Math.ceil((extent.up + extent.down) * scale) + 1 };
}

// ---- 翅膀的飛羽 ----

/**
 * 飛羽（照真鳥）：靠身體的次級飛羽沿著手臂長出，靠翼尖的初級飛羽集中在手腕。
 * base 是羽根在手臂上的位置（0 肩膀、1 手腕），length 是羽毛長度（模型單位）。
 * 收起時都順著手臂往後疊，越外側越長，翼尖一層一層露出白邊。
 */
export const FLIGHT_FEATHERS: readonly { base: number; length: number }[] = [
  { base: 0.2, length: 1.1 },
  { base: 0.38, length: 1.12 },
  { base: 0.55, length: 1.15 },
  { base: 0.72, length: 1.2 },
  { base: 0.86, length: 1.36 },
  { base: 0.92, length: 1.5 },
  { base: 0.97, length: 1.62 },
  { base: 1.0, length: 1.7 },
  { base: 1.02, length: 1.64 },
];

/**
 * 第 index 根飛羽相對手臂的角度（弧度，正的是往翅膀後緣轉）：
 * 收起時幾乎順著手臂、內側稍微往下；張開時像扇子散開，最內側幾乎垂直手臂（後緣），最外側順著手臂往外伸。
 */
export function featherAngle(index: number, count: number, open: number): number {
  const position = count > 1 ? index / (count - 1) : 0;
  const folded = 0.1 - position * 0.08;
  const spread = lerp(1.45, -0.05, position);
  return lerp(folded, spread, clamp(open, 0, 1));
}
