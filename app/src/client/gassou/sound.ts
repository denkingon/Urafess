import { midiHz, type Role } from '../../shared/gassou';

/**
 * 合奏の音（Web Audio）。ひとり1音を、のばしたまま鳴らし続け、大きさと明るさを体の動きでなでる（2026-12-04 本人「サーフィンをするように、風に乗るように」）。
 *
 * - ボタンで「ポン」と鳴らすのではなく、動いている間だけ波のようにふくらみ、止まるとゆっくり引く
 * - 自分の音が和音にもメロディにも入っていない歩では、音は引いて、風の音（ざーっ）だけが動きについてくる
 * - 1回転ごと・大きく揺れ返すごとに、同じ音のベルを1つ重ねる（「回転するごとに音がなる」「左右に揺れたら音がなる」）
 * - iPhone の消音スイッチ：Web Audio は消音スイッチで消える。使える端末では audioSession を「再生」にして、消音でも鳴らす
 */

type AudioCtor = typeof AudioContext;

export class Voice {
  private readonly osc: OscillatorNode[] = [];
  private readonly lfo: OscillatorNode;
  private readonly lfoGain: GainNode;
  private readonly filter: BiquadFilterNode;
  private readonly amp: GainNode;
  private readonly ctx: AudioContext;
  readonly midi: number;

  constructor(ctx: AudioContext, out: AudioNode, midi: number) {
    this.ctx = ctx;
    this.midi = midi;
    const f = midiHz(midi);
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = f * 2;
    this.filter.Q.value = 0.8;
    this.amp = ctx.createGain();
    this.amp.gain.value = 0;
    this.filter.connect(this.amp).connect(out);
    // 揺れ（ビブラート）：回る速さで深くなる
    this.lfo = ctx.createOscillator();
    this.lfo.frequency.value = 5;
    this.lfoGain = ctx.createGain();
    this.lfoGain.gain.value = 0;
    this.lfo.connect(this.lfoGain);
    // 三角波＋少しずらしたのこぎり波＋1つ上の正弦波。弦と息のあいだぐらいの、のびる音
    const parts: [OscillatorType, number, number, number][] = [
      ['triangle', 1, 0, 0.55],
      ['sawtooth', 1, 7, 0.18],
      ['sawtooth', 1, -7, 0.18],
      ['sine', 2, 0, 0.12],
    ];
    for (const [type, mult, cents, g] of parts) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f * mult;
      o.detune.value = cents;
      this.lfoGain.connect(o.detune);
      const gn = ctx.createGain();
      gn.gain.value = g;
      o.connect(gn).connect(this.filter);
      o.start();
      this.osc.push(o);
    }
    this.lfo.start();
  }

  /**
   * いまの動きを音にする。毎フレーム呼んでよい（なめらかに追いかける）
   * level：動きの大きさ 0〜1、bright：傾き 0〜1、wobble：回る速さ 0〜1
   */
  set(role: Role, level: number, bright: number, wobble: number): void {
    const t = this.ctx.currentTime;
    const want = role === 'rest' ? 0 : (role === 'mel' ? 1 : 0.62) * level;
    // ふくらむときは速く、引くときはゆっくり（波が引くように）
    this.amp.gain.setTargetAtTime(want, t, want > this.amp.gain.value ? 0.06 : role === 'rest' ? 0.35 : 0.45);
    const f = midiHz(this.midi);
    const cut = f * (1.5 + 10 * Math.min(1, 0.25 * bright + 0.75 * level));
    this.filter.frequency.setTargetAtTime(Math.min(16_000, cut), t, 0.08);
    this.lfoGain.gain.setTargetAtTime(4 + 26 * wobble, t, 0.2);
    this.lfo.frequency.setTargetAtTime(4.5 + 2 * wobble, t, 0.3);
  }

  stop(): void {
    const t = this.ctx.currentTime;
    this.amp.gain.setTargetAtTime(0, t, 0.1);
    for (const o of [...this.osc, this.lfo]) o.stop(t + 0.6);
  }
}

/** ベル：1回だけ鳴って消える。1回転ごと・大きく揺れ返したときに重ねる */
export function bell(ctx: AudioContext, out: AudioNode, midi: number, vel: number): void {
  const t = ctx.currentTime;
  const f = midiHz(midi + 12);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.35 * vel, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0005, t + 1.8);
  g.connect(out);
  for (const [mult, amp] of [
    [1, 1],
    [2.76, 0.35],
    [5.4, 0.12],
  ] as const) {
    const o = ctx.createOscillator();
    o.frequency.value = f * mult;
    const og = ctx.createGain();
    og.gain.value = amp;
    o.connect(og).connect(g);
    o.start(t);
    o.stop(t + 1.9);
  }
}

/** 風：動いている間、ざーっと鳴る（自分の音が待ちのときも、動きに何かが返ってくるように） */
class Wind {
  private readonly filter: BiquadFilterNode;
  private readonly amp: GainNode;
  private readonly ctx: AudioContext;

  constructor(ctx: AudioContext, out: AudioNode) {
    this.ctx = ctx;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) {
      // 少し丸めた雑音（ピンクっぽく）
      b = 0.97 * b + 0.03 * (Math.random() * 2 - 1);
      d[i] = b * 6;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'bandpass';
    this.filter.Q.value = 1.2;
    this.filter.frequency.value = 500;
    this.amp = ctx.createGain();
    this.amp.gain.value = 0;
    src.connect(this.filter).connect(this.amp).connect(out);
    src.start();
  }

  set(level: number, resting: boolean): void {
    const t = this.ctx.currentTime;
    this.amp.gain.setTargetAtTime((resting ? 0.22 : 0.08) * level * level, t, level > 0.05 ? 0.08 : 0.4);
    this.filter.frequency.setTargetAtTime(300 + 1600 * level, t, 0.1);
  }
}

/** 音の出口。最初のタップの中で start() を呼ぶ（スマホは触った直後でないと音を出させてくれない） */
export class Stage {
  ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private wind: Wind | null = null;

  get ready(): boolean {
    return this.ctx?.state === 'running';
  }

  /** タップの中で呼ぶ */
  start(): boolean {
    try {
      // iPhone：消音スイッチが入っていても鳴らす（Safari 16.4 から）
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (session) session.type = 'playback';
    } catch {
      // 使えない端末
    }
    if (!this.ctx) {
      const Ctor = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext) as AudioCtor | undefined;
      if (!Ctor) return false;
      this.ctx = new Ctor();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.8;
      this.master.connect(comp).connect(this.ctx.destination);
    }
    void this.ctx.resume();
    return true;
  }

  get out(): AudioNode | null {
    return this.master;
  }

  /** 全体の大きさ（偽の参加者を何人も鳴らすときは下げる） */
  volume(v: number): void {
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1);
  }

  voice(midi: number): Voice | null {
    return this.ctx && this.master ? new Voice(this.ctx, this.master, midi) : null;
  }

  bell(midi: number, vel: number): void {
    if (this.ctx && this.master) bell(this.ctx, this.master, midi, vel);
  }

  windSet(level: number, resting: boolean): void {
    if (!this.ctx || !this.master) return;
    this.wind ??= new Wind(this.ctx, this.master);
    this.wind.set(level, resting);
  }
}
