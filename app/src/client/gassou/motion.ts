/**
 * 合奏：体の動きを、音をなでる数に変える（画面も音も持たない）。
 *
 * - level（0〜1）：どれだけ動いているか。ふくらむのは速く、引くのはゆっくり（波・風のように、止まっても少し残る）
 * - bright（0〜1）：スマホをどれだけ傾けているか（左右・前後）。音が明るくなる
 * - wobble（0〜1）：どれだけ速く回っているか。音の揺れが深くなる
 * - turn：体ごと1回転したとき（向きの変わりを、重力の向きのまわりで足していく。スマホの持ち方によらない）
 * - sway：左右に大きく揺れ返したとき
 *
 * センサーの無い端末（パソコン）では、画面を指でなでる速さを動きの代わりにする
 */

export interface MotionSample {
  /** 重力ぬきの加速度（m/s²）。取れない端末は null */
  ax: number | null;
  ay: number | null;
  az: number | null;
  /** 重力こみの加速度（m/s²） */
  gx: number | null;
  gy: number | null;
  gz: number | null;
  /** 回る速さ（度/秒）。alpha＝画面に垂直な軸、beta＝左右の軸、gamma＝上下の軸 */
  ra: number | null;
  rb: number | null;
  rg: number | null;
}

export interface MotionOut {
  level: number;
  bright: number;
  wobble: number;
  /** この回で1回転した（向き：1 か -1） */
  turn: number;
  /** この回で大きく揺れ返した（強さ 0〜1。無ければ 0） */
  sway: number;
}

/** 手のふるえ・歩きの小さい揺れは数えない */
const DEAD = 0.07;
const UP_S = 0.07;
const DOWN_S = 0.7;
const SWAY_MIN = 3.5;
const SWAY_GAP_S = 0.25;
/** 1回転＝360度 */
const TURN_DEG = 360;

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

export class MotionReader {
  level = 0;
  bright = 0;
  wobble = 0;
  /** 1回転に向けて足している角度 */
  spin = 0;
  private lastT: number | null = null;
  private swaySign = 0;
  private swayT = -Infinity;
  /** 重力ぬきが取れない端末のための、重力の見積もり */
  private grav: [number, number, number] | null = null;
  /** 指でなでた速さ（パソコン・センサーの無い端末） */
  private touch = 0;

  /** センサーの1回分を入れる。t は秒 */
  feed(s: MotionSample, t: number): MotionOut {
    const dt = this.lastT === null ? 0.016 : Math.max(0.001, Math.min(0.1, t - this.lastT));
    this.lastT = t;
    const g: [number, number, number] = [s.gx ?? 0, s.gy ?? 0, s.gz ?? 9.8];
    // 重力ぬきの加速度：取れなければ、重力こみから、ゆっくり追いかけた重力を引く
    let a: [number, number, number];
    if (s.ax !== null && s.ay !== null && s.az !== null) a = [s.ax, s.ay, s.az];
    else {
      const k = 1 - Math.exp(-dt / 0.4);
      this.grav = this.grav ? [this.grav[0] + (g[0] - this.grav[0]) * k, this.grav[1] + (g[1] - this.grav[1]) * k, this.grav[2] + (g[2] - this.grav[2]) * k] : [...g];
      a = [g[0] - this.grav[0], g[1] - this.grav[1], g[2] - this.grav[2]];
    }
    const acc = Math.hypot(a[0], a[1], a[2]);
    // 回る速さを、スマホの軸（x＝beta, y＝gamma, z＝alpha）にそろえる
    const w: [number, number, number] = [s.rb ?? 0, s.rg ?? 0, s.ra ?? 0];
    const rot = Math.hypot(w[0], w[1], w[2]);
    let raw = Math.min(1.2, acc / 5 + rot / 260);
    raw = raw < DEAD ? 0 : (raw - DEAD) / (1 - DEAD);
    this.ease(raw, dt);

    // 傾き：重力が画面の真下からどれだけずれているか
    const gn = Math.hypot(g[0], g[1], g[2]) || 9.8;
    const lean = Math.hypot(g[0], g[1]) / gn;
    this.bright += (clamp01(lean) - this.bright) * (1 - Math.exp(-dt / 0.15));

    // 体ごと回る：回る速さのうち、重力の向きのまわりの分（スマホをどう持っていても、体の回転になる）
    const yaw = (w[0] * g[0] + w[1] * g[1] + w[2] * g[2]) / gn;
    this.wobble += (clamp01(Math.abs(yaw) / 360) - this.wobble) * (1 - Math.exp(-dt / 0.2));
    if (Math.abs(yaw) < 40) this.spin *= Math.exp(-dt / 2);
    this.spin += yaw * dt;
    let turn = 0;
    if (Math.abs(this.spin) >= TURN_DEG) {
      turn = Math.sign(this.spin);
      this.spin -= turn * TURN_DEG;
    }

    // 左右に揺れ返す：画面の左右（x）の加速度の向きが、強く入れ替わったとき
    let sway = 0;
    const ax = a[0];
    if (Math.abs(ax) >= SWAY_MIN) {
      const sign = Math.sign(ax);
      if (sign !== this.swaySign && t - this.swayT >= SWAY_GAP_S) {
        if (this.swaySign !== 0) sway = clamp01((Math.abs(ax) - SWAY_MIN) / 8 + 0.35);
        this.swaySign = sign;
        this.swayT = t;
      }
    }
    return { level: this.level, bright: this.bright, wobble: this.wobble, turn, sway };
  }

  /** 指でなでた速さ（px/秒）を入れる */
  stroke(pxPerSec: number): void {
    this.touch = Math.max(this.touch, clamp01(pxPerSec / 1400));
  }

  /** センサーが来ない端末：毎フレーム呼ぶ。指の動きだけで level を動かす */
  idle(t: number): MotionOut {
    const dt = this.lastT === null ? 0.016 : Math.max(0.001, Math.min(0.1, t - this.lastT));
    this.lastT = t;
    this.ease(this.touch, dt);
    this.touch *= Math.exp(-dt / 0.12);
    return { level: this.level, bright: this.bright, wobble: this.wobble, turn: 0, sway: 0 };
  }

  private ease(raw: number, dt: number): void {
    const target = clamp01(Math.max(raw, this.touch));
    const tau = target > this.level ? UP_S : DOWN_S;
    this.level += (target - this.level) * (1 - Math.exp(-dt / tau));
    if (this.level < 0.002) this.level = 0;
  }
}

/** devicemotion の値を MotionSample に */
export function sampleOf(e: DeviceMotionEvent): MotionSample {
  return {
    ax: e.acceleration?.x ?? null,
    ay: e.acceleration?.y ?? null,
    az: e.acceleration?.z ?? null,
    gx: e.accelerationIncludingGravity?.x ?? null,
    gy: e.accelerationIncludingGravity?.y ?? null,
    gz: e.accelerationIncludingGravity?.z ?? null,
    ra: e.rotationRate?.alpha ?? null,
    rb: e.rotationRate?.beta ?? null,
    rg: e.rotationRate?.gamma ?? null,
  };
}
