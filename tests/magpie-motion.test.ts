import { describe, expect, it } from 'vitest';
import {
  GRIP_TOES,
  approach,
  birdRegion,
  featherAngle,
  FLIGHT_FEATHERS,
  gazeHold,
  gazeTilt,
  hopDuration,
  hopPause,
  hopPose,
  hopPitch,
  hopsAvailable,
  legPose,
  nextIdleDelay,
  nextMicroDelay,
  pickIdleAction,
  pickMicroAction,
  preenPose,
  shouldShiftGaze,
  shouldStartle,
  shufflePose,
  solveTwoBone,
  startlePose,
  stepSpring,
  tailFanTarget,
  toeAngles,
  type HopTiming,
  type Spring,
} from '@/app/components/magpie-motion';

const timing: HopTiming = { crouch: 0.1, air: 0.2, land: 0.1 };
const fixed = (value: number) => () => value;

describe('hopPose', () => {
  it('先蹲、不離開樹枝', () => {
    const pose = hopPose(0.05, timing);
    expect(pose.phase).toBe('crouch');
    expect(pose.crouch).toBeGreaterThan(0);
    expect(pose.height).toBe(0);
    expect(pose.travel).toBe(0);
  });

  it('空中走拋物線，最高點在正中間，水平等速', () => {
    const top = hopPose(0.2, timing);
    expect(top.phase).toBe('air');
    expect(top.height).toBeCloseTo(1);
    expect(top.travel).toBeCloseTo(0.5);
    expect(top.crouch).toBe(0);
    expect(hopPose(0.15, timing).height).toBeLessThan(top.height);
  });

  it('落地時蹲一下吸收衝擊，已經移動完', () => {
    const pose = hopPose(0.35, timing);
    expect(pose.phase).toBe('land');
    expect(pose.height).toBe(0);
    expect(pose.travel).toBe(1);
    expect(pose.crouch).toBeGreaterThan(0.5);
  });

  it('結束後站直', () => {
    expect(hopPose(hopDuration(timing) + 0.01, timing)).toEqual({ crouch: 0, height: 0, travel: 1, air: 1, land: 1, phase: 'done' });
  });

  it('還沒開始時維持原姿勢', () => {
    expect(hopPose(-1, timing)).toMatchObject({ crouch: 0, height: 0, travel: 0 });
  });
});

describe('stepSpring', () => {
  it('會擺過頭再回來，最後停在目標', () => {
    const spring: Spring = { value: 0, velocity: -5 };
    let lowest = 0;
    let crossedBack = false;
    for (let i = 0; i < 180; i += 1) {
      stepSpring(spring, 0, 1 / 60, 160, 9);
      lowest = Math.min(lowest, spring.value);
      if (lowest < 0 && spring.value > 0) crossedBack = true;
    }
    expect(lowest).toBeLessThan(-0.1);
    expect(crossedBack).toBe(true);
    expect(Math.abs(spring.value)).toBeLessThan(0.01);
  });

  it('30fps 和 60fps 結果接近', () => {
    const at60: Spring = { value: 1, velocity: 0 };
    const at30: Spring = { value: 1, velocity: 0 };
    for (let i = 0; i < 30; i += 1) stepSpring(at60, 0, 1 / 60, 160, 9);
    for (let i = 0; i < 15; i += 1) stepSpring(at30, 0, 1 / 30, 160, 9);
    expect(at30.value).toBeCloseTo(at60.value, 2);
  });

  it('分頁切回來時 dt 很大也不會爆掉', () => {
    const spring: Spring = { value: 1, velocity: 0 };
    stepSpring(spring, 0, 5, 160, 9);
    expect(Number.isFinite(spring.value)).toBe(true);
    expect(Math.abs(spring.value)).toBeLessThanOrEqual(1);
  });
});

describe('approach', () => {
  it('跟影格率無關', () => {
    let at60 = 0;
    let at30 = 0;
    for (let i = 0; i < 6; i += 1) at60 = approach(at60, 1, 45, 1 / 60);
    for (let i = 0; i < 3; i += 1) at30 = approach(at30, 1, 45, 1 / 30);
    expect(at30).toBeCloseTo(at60, 10);
    expect(at60).toBeGreaterThan(0.95);
  });
});

describe('shouldShiftGaze', () => {
  const gaze = { yaw: 0, pitch: 0, hold: 1, since: 10 };

  it('目標變很多就轉，但剛轉過不會馬上再轉', () => {
    expect(shouldShiftGaze(gaze, 0.5, 0, 10.05)).toBe(false);
    expect(shouldShiftGaze(gaze, 0.5, 0, 10.2)).toBe(true);
  });

  it('目標只差一點：停夠久才轉', () => {
    expect(shouldShiftGaze(gaze, 0.1, 0, 10.5)).toBe(false);
    expect(shouldShiftGaze(gaze, 0.1, 0, 11.1)).toBe(true);
  });

  it('目標幾乎沒變就一直停著', () => {
    expect(shouldShiftGaze(gaze, 0.02, 0.01, 20)).toBe(false);
  });
});

describe('隨機的時間與動作', () => {
  it('停頓與間隔都在設定範圍內', () => {
    for (const r of [0, 0.5, 0.999]) {
      expect(gazeHold(fixed(r))).toBeGreaterThanOrEqual(0.4);
      expect(gazeHold(fixed(r))).toBeLessThanOrEqual(1.3);
      expect(hopPause(fixed(r))).toBeGreaterThanOrEqual(0.12);
      expect(hopPause(fixed(r))).toBeLessThanOrEqual(0.35);
      expect(nextMicroDelay(fixed(r))).toBeGreaterThanOrEqual(2.5);
      expect(nextIdleDelay(fixed(r))).toBeGreaterThanOrEqual(6);
    }
  });

  it('歪頭約三成機率，左右都有', () => {
    expect(gazeTilt(fixed(0.5))).toBe(0);
    const values = [0.1, 0.2, 0.1];
    expect(gazeTilt(() => values.shift() ?? 0)).toBeCloseTo(-0.18);
    const right = [0.1, 0.2, 0.9];
    expect(gazeTilt(() => right.shift() ?? 0)).toBeCloseTo(0.18);
  });

  it('依權重挑動作', () => {
    expect(pickMicroAction(fixed(0.1))).toBe('tailFlick');
    expect(pickMicroAction(fixed(0.6))).toBe('wingFlick');
    expect(pickMicroAction(fixed(0.9))).toBe('footShuffle');
    expect(pickIdleAction(fixed(0.1))).toBe('hops');
    expect(pickIdleAction(fixed(0.4))).toBe('turn');
    expect(pickIdleAction(fixed(0.6))).toBe('ruffle');
    expect(pickIdleAction(fixed(0.75))).toBe('stretch');
    expect(pickIdleAction(fixed(0.9))).toBe('preen');
  });
});

describe('hopsAvailable', () => {
  it('在中間時往前最多兩下', () => {
    expect(hopsAvailable(0, 1, 0.3, 0.6)).toBe(2);
    expect(hopsAvailable(0, -1, 0.3, 0.6)).toBe(2);
  });

  it('走到盡頭就不能再往前，但往回可以', () => {
    expect(hopsAvailable(0.6, 1, 0.3, 0.6)).toBe(0);
    expect(hopsAvailable(0.6, -1, 0.3, 0.6)).toBe(4);
  });
});

describe('solveTwoBone', () => {
  const hip = { x: 0, y: 0 };
  const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

  it('兩節長度不變，腳踝彎向後方', () => {
    const foot = { x: 0, y: -0.7 };
    const ankle = solveTwoBone(hip, foot, 0.34, 0.46);
    expect(distance(hip, ankle)).toBeCloseTo(0.34);
    expect(distance(ankle, foot)).toBeCloseTo(0.46);
    expect(ankle.x).toBeLessThan(0);
  });

  it('蹲得越低，腳踝往後折得越多', () => {
    const standing = solveTwoBone(hip, { x: 0, y: -0.72 }, 0.34, 0.46);
    const crouched = solveTwoBone(hip, { x: 0, y: -0.52 }, 0.34, 0.46);
    expect(crouched.x).toBeLessThan(standing.x);
  });

  it('腳往前伸時腳踝仍在髖關節到腳掌連線的後方', () => {
    const foot = { x: 0.3, y: -0.6 };
    const ankle = solveTwoBone(hip, foot, 0.34, 0.46);
    // 連線方向往右下，後方是連線的右手邊（叉積小於 0）
    const cross = foot.x * ankle.y - foot.y * ankle.x;
    expect(cross).toBeLessThan(0);
  });

  it('距離太遠時伸直，太近或重疊時也不會算出 NaN', () => {
    const far = solveTwoBone(hip, { x: 0, y: -2 }, 0.34, 0.46);
    expect(far.x).toBeCloseTo(0, 1);
    expect(far.y).toBeCloseTo(-0.34, 2);
    const same = solveTwoBone(hip, hip, 0.34, 0.46);
    expect(Number.isFinite(same.x) && Number.isFinite(same.y)).toBe(true);
  });
});

describe('legPose', () => {
  it('蹲著與站著時腳趾抓緊、腳在樹枝上', () => {
    expect(legPose(hopPose(0.05, timing))).toEqual({ tuck: 0, reach: 0, curl: 0, open: 0 });
    expect(legPose(hopPose(1, timing))).toEqual({ tuck: 0, reach: 0, curl: 0, open: 0 });
  });

  it('剛起跳：腳收起來、腳趾捲起', () => {
    const legs = legPose(hopPose(0.1 + 0.2 * 0.35, timing));
    expect(legs.tuck).toBeCloseTo(1);
    expect(legs.curl).toBeCloseTo(1);
    expect(legs.open).toBe(0);
  });

  it('快落地：腳往前伸、腳趾張開', () => {
    const legs = legPose(hopPose(0.1 + 0.2 * 0.95, timing));
    expect(legs.tuck).toBe(0);
    expect(legs.reach).toBeGreaterThan(0.9);
    expect(legs.open).toBeGreaterThan(0.8);
  });

  it('落地後腳回到正下方、腳趾抓緊', () => {
    const early = legPose(hopPose(0.3 + 0.01, timing));
    const late = legPose(hopPose(0.3 + 0.09, timing));
    expect(late.reach).toBeLessThan(early.reach);
    expect(late.open).toBe(0);
  });
});

describe('toeAngles', () => {
  const front = GRIP_TOES[1];
  const back = GRIP_TOES[3];

  it('沒有捲起也沒張開時就是抓樹枝的角度', () => {
    expect(toeAngles(front, 0, 0)).toEqual(front);
  });

  it('捲起時往下彎、併攏；張開時翹平、展開', () => {
    const curled = toeAngles(front, 1, 0);
    expect(curled.pitch).toBeLessThan(front.pitch);
    expect(Math.abs(curled.yaw)).toBeLessThan(Math.abs(front.yaw));
    const open = toeAngles(front, 0, 1);
    expect(open.pitch).toBeGreaterThan(front.pitch);
    expect(Math.abs(open.yaw)).toBeGreaterThan(Math.abs(front.yaw));
  });

  it('朝後的腳趾不往兩側展開', () => {
    expect(toeAngles(back, 0, 1).yaw).toBe(back.yaw);
    expect(toeAngles(back, 1, 0).pitch).toBeLessThan(back.pitch);
  });
});

describe('shufflePose', () => {
  it('中間抬到最高，前後都放在樹枝上', () => {
    expect(shufflePose(0.5).lift).toBeCloseTo(1);
    expect(shufflePose(0)).toEqual({ lift: 0, open: 0, weight: 0 });
    expect(shufflePose(1)).toEqual({ lift: 0, open: 0, weight: 0 });
  });

  it('放回去前腳趾先抓緊', () => {
    expect(shufflePose(0.3).open).toBeGreaterThan(0);
    expect(shufflePose(0.85).open).toBe(0);
  });

  it('沒在換腳（NaN、無限大）時維持站姿', () => {
    expect(shufflePose(Number.NaN)).toEqual({ lift: 0, open: 0, weight: 0 });
    expect(shufflePose(Number.POSITIVE_INFINITY)).toEqual({ lift: 0, open: 0, weight: 0 });
  });
});

describe('hopPitch', () => {
  it('起跳頭朝上、快落地頭朝下，起跳與落地瞬間水平', () => {
    expect(hopPitch(hopPose(0.1 + 0.2 * 0.25, timing))).toBeCloseTo(1);
    expect(hopPitch(hopPose(0.1 + 0.2 * 0.75, timing))).toBeCloseTo(-1);
    expect(hopPitch(hopPose(0.1 + 0.0001, timing))).toBeCloseTo(0, 2);
    expect(hopPitch(hopPose(0.05, timing))).toBe(0);
    expect(hopPitch(hopPose(0.35, timing))).toBe(0);
  });
});

describe('tailFanTarget', () => {
  it('站著收起，蓄力時開始張開，空中完全散開，落地後慢慢收', () => {
    expect(tailFanTarget(null)).toBe(0);
    expect(tailFanTarget(hopPose(0.1 - 1e-6, timing))).toBeCloseTo(0.4);
    expect(tailFanTarget(hopPose(0.2, timing))).toBe(1);
    expect(tailFanTarget(hopPose(0.3 + 0.05, timing))).toBeCloseTo(0.75);
    expect(tailFanTarget(hopPose(1, timing))).toBe(0);
  });
});

describe('preenPose', () => {
  it('頭轉過去、啄幾下、再轉回來', () => {
    expect(preenPose(0)).toEqual({ reach: 0, nibble: 0 });
    expect(preenPose(0.5).reach).toBe(1);
    expect(preenPose(0.1).nibble).toBe(0);
    expect(Math.abs(preenPose(0.25 + 0.5 / 12).nibble)).toBeCloseTo(1);
    expect(preenPose(0.99).reach).toBeLessThan(0.1);
    expect(preenPose(Number.NaN)).toEqual({ reach: 0, nibble: 0 });
  });
});

describe('受驚', () => {
  it('游標又快又近、而且隔夠久才會嚇到', () => {
    expect(shouldStartle(2000, 100, 10)).toBe(true);
    expect(shouldStartle(800, 100, 10)).toBe(false);
    expect(shouldStartle(2000, 400, 10)).toBe(false);
    expect(shouldStartle(2000, 100, 1)).toBe(false);
  });

  it('很快壓低，再慢慢放鬆', () => {
    expect(startlePose(0.08)).toBeCloseTo(1);
    expect(startlePose(0.5)).toBeGreaterThan(0);
    expect(startlePose(0.5)).toBeLessThan(1);
    expect(startlePose(1)).toBe(0);
    expect(startlePose(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('birdRegion', () => {
  it('以小鵲為中心、取整數像素，範圍包住全部', () => {
    const region = birdRegion(100.6, 200.3, 10, { halfWidth: 3, up: 2, down: 3 });
    expect(region).toEqual({ left: 70, top: 180, width: 61, height: 51 });
    expect(region.left + region.width).toBeGreaterThanOrEqual(100.6 + 30);
    expect(region.top + region.height).toBeGreaterThanOrEqual(200.3 + 30);
  });
});

describe('featherAngle', () => {
  const count = FLIGHT_FEATHERS.length;

  it('收起時都順著手臂、角度很接近', () => {
    const angles = FLIGHT_FEATHERS.map((_, index) => featherAngle(index, count, 0));
    expect(Math.max(...angles) - Math.min(...angles)).toBeLessThan(0.1);
  });

  it('張開時像扇子散開：內側往後緣、外側順著手臂，依序排列', () => {
    const angles = FLIGHT_FEATHERS.map((_, index) => featherAngle(index, count, 1));
    expect(angles[0]).toBeCloseTo(1.45);
    expect(angles[count - 1]).toBeCloseTo(-0.05);
    for (let i = 1; i < count; i += 1) expect(angles[i]).toBeLessThan(angles[i - 1]);
  });

  it('張開程度超出範圍時夾在 0–1', () => {
    expect(featherAngle(0, count, 2)).toBeCloseTo(featherAngle(0, count, 1));
    expect(featherAngle(0, count, -1)).toBeCloseTo(featherAngle(0, count, 0));
  });

  it('收起時從肩膀到最長飛羽的翼尖約 2.7 個單位（照實際比例）', () => {
    const reach = Math.max(...FLIGHT_FEATHERS.map(({ base, length }) => base + length));
    expect(reach).toBeCloseTo(2.7, 1);
  });
});
