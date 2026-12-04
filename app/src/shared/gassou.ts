/**
 * 合奏：ひとり1音を持ち、体を動かすと自分の音が鳴る。全員が同じ所で動くと和音になり、指揮のスマホが曲を進める。
 * ここは、音の割り当て・曲・いまどこを鳴らしているか、を決めるだけ（画面も音も持たない）。サーバーと画面の両方が使う。
 *
 * - 音はひとり1つ（ハンドベルと同じ）。ド・ミ・ソ・レ・ファ・ラ・シの順に配る（少ない人数でも、まずドミソがそろう）。
 *   7人を超えたら、高いオクターブ → 低いオクターブ → 真ん中…と重ねる。30人なら1音に4〜5人
 * - 曲は「1拍＝1歩」の並び。歩ごとに、鳴らす和音（音の名前の集まり）と、メロディの1音がある。
 *   自分の音が和音かメロディに入っている歩だけ、波が来る（鳴らせる）。入っていなければ待つ
 * - 自動で進めるときは、サーバーの時計の「始めた時刻」と速さ（1分の拍の数）だけを配り、各スマホが自分で今の歩を計算する
 *   （1拍ごとにサーバーから送らない。通信が少なく、全員の進みがそろう）
 */

/** ド=0 … シ=11（音の名前。オクターブは別） */
export type Pc = number;

export const PC_NAME: Record<number, string> = { 0: 'ド', 2: 'レ', 4: 'ミ', 5: 'ファ', 7: 'ソ', 9: 'ラ', 11: 'シ' };
export const PC_EN: Record<number, string> = { 0: 'C', 2: 'D', 4: 'E', 5: 'F', 7: 'G', 9: 'A', 11: 'B' };

/** 配る順（少ない人数でも、まずドミソがそろう） */
export const SLOT_PCS: readonly Pc[] = [0, 4, 7, 2, 5, 9, 11];
/** 7人ごとに替えるオクターブ（真ん中 → 高い → 低い） */
const SLOT_OCT: readonly number[] = [4, 5, 3];

/** 何番目の席が、どの音か（MIDI の番号。真ん中のド＝60） */
export function slotNote(slot: number): { pc: Pc; midi: number } {
  const s = Math.max(0, Math.floor(slot));
  const pc = SLOT_PCS[s % SLOT_PCS.length]!;
  const oct = SLOT_OCT[Math.floor(s / SLOT_PCS.length) % SLOT_OCT.length]!;
  return { pc, midi: 12 * (oct + 1) + pc };
}

export const midiHz = (m: number): number => 440 * 2 ** ((m - 69) / 12);

/** 空いている席の中で、いちばん若い番号 */
export function freeSlot(taken: Iterable<number>): number {
  const used = new Set(taken);
  let i = 0;
  while (used.has(i)) i++;
  return i;
}

// ---------- 曲 ----------

export interface Step {
  /** 鳴らす和音（音の名前） */
  c: Pc[];
  /** メロディの音（無ければ和音だけ） */
  m: Pc | null;
  /** 和音の名前（画面に出す） */
  n: string;
}

export interface Song {
  id: string;
  name: string;
  /** ひとこと（指揮の画面に出す） */
  note: string;
  /** はじめの速さ（1分の拍の数） */
  bpm: number;
  steps: Step[];
  /** false：最後まで来たら、最後の和音のまま止まる（頭へ戻らない） */
  loop?: boolean;
}

const CHORD: Record<string, Pc[]> = {
  C: [0, 4, 7],
  Dm: [2, 5, 9],
  Em: [4, 7, 11],
  F: [5, 9, 0],
  G: [7, 11, 2],
  G7: [7, 11, 2, 5],
  Am: [9, 0, 4],
  Cadd9: [0, 2, 4, 7, 9],
};

const PC_OF: Record<string, Pc> = { ド: 0, レ: 2, ミ: 4, ファ: 5, ソ: 7, ラ: 9, シ: 11 };

/**
 * 楽譜の書き方：小節を「|」で区切る。小節の中は「和音:メロディ メロディ …」を「/」でつなぐ（1つのメロディ＝1拍）。
 * 例「C:ド ド ソ ソ」＝和音 C のまま4拍。「F:ラ ラ/C:ソ ソ」＝2拍ずつ。メロディの「-」は前の音のまま、「・」はメロディなし
 */
export function parseScore(score: string): Step[] {
  const out: Step[] = [];
  let last: Pc | null = null;
  for (const bar of score.split('|')) {
    for (const part of bar.split('/')) {
      const t = part.trim();
      if (!t) continue;
      const [name, mel = ''] = t.split(':');
      const c = CHORD[name!.trim()];
      if (!c) throw new Error(`知らない和音: ${name}`);
      for (const w of mel.trim().split(/\s+/)) {
        if (!w) continue;
        let m: Pc | null;
        if (w === '-') m = last;
        else if (w === '・') m = null;
        else {
          const pc = PC_OF[w];
          if (pc === undefined) throw new Error(`知らない音: ${w}`);
          m = pc;
        }
        last = m;
        out.push({ c, m, n: name!.trim() });
      }
    }
  }
  return out;
}

/** 自由：曲を進めない。ド・レ・ミ・ソ・ラ（どう重なっても濁らない5つ）を全部鳴らせる。ファとシの人は待つ */
export const FREE: Song = {
  id: 'free',
  name: '自由（波だけ）',
  note: '曲を進めない。ド・レ・ミ・ソ・ラの人が、いつでも鳴らせる（どう重なっても濁らない）',
  bpm: 60,
  steps: [{ c: CHORD.Cadd9!, m: null, n: 'C' }],
};

export const SONGS: Song[] = [
  FREE,
  {
    id: 'canon',
    name: 'カノン進行',
    note: 'パッヘルベルのカノンの8つの和音。2拍ずつ、ゆっくり繰り返す。波に乗る練習に',
    bpm: 40,
    steps: parseScore('C:ミ -/G:レ -/Am:ド -/Em:シ -|F:ラ -/C:ソ -/F:ラ -/G:シ -'),
  },
  {
    id: 'kirakira',
    name: 'きらきら星',
    note: 'みんな知っている曲。メロディの人は自分の音が来た拍で動く',
    bpm: 72,
    steps: parseScore(
      [
        'C:ド ド ソ ソ',
        'F:ラ ラ/C:ソ -',
        'F:ファ ファ/C:ミ ミ',
        'G:レ レ/C:ド -',
        'C:ソ ソ/F:ファ ファ',
        'C:ミ ミ/G:レ -',
        'C:ソ ソ/F:ファ ファ',
        'C:ミ ミ/G:レ -',
        'C:ド ド ソ ソ',
        'F:ラ ラ/C:ソ -',
        'F:ファ ファ/C:ミ ミ',
        'G:レ レ/C:ド -',
      ].join('|'),
    ),
  },
  {
    id: 'yorokobi',
    name: '歓喜の歌',
    note: 'ベートーヴェンの第九。ドで始まり、ドで終わる',
    bpm: 80,
    steps: parseScore(
      [
        'C:ミ ミ ファ ソ',
        'G:ソ ファ ミ レ',
        'C:ド ド レ ミ',
        'G:ミ レ - -',
        'C:ミ ミ ファ ソ',
        'G7:ソ ファ ミ レ',
        'C:ド ド レ ミ',
        'G:レ ド/C:ド -',
      ].join('|'),
    ),
  },
];

function songById0(id: string): Song {
  return SONGS.find((x) => x.id === id)!;
}

/** カノン進行を、1つの和音を4拍ずつのばして（72拍/分で約3秒ずつ） */
const CANON_SLOW = 'C:ミ - - -|G:レ - - -|Am:ド - - -|Em:シ - - -|F:ラ - - -|C:ソ - - -|F:ラ - - -|G:シ - - -';

/**
 * ハーフタイムショー用（2026-12-04 本人「合唱はハーフタイムショーでやろう」）：自動で進めるだけで、約2分で終わる。
 * カノン進行を3回（波に乗る練習。だんだん人が増える）→ きらきら星 → 最後にドミソを8拍のばして終わる
 */
SONGS.splice(1, 0, {
  id: 'show',
  loop: false,
  name: 'ハーフタイムショー',
  note: 'カノン進行3回 → きらきら星 → 最後のドミソ。「自動で進める」を押すだけで約2分',
  bpm: 72,
  steps: [...parseScore(CANON_SLOW), ...parseScore(CANON_SLOW), ...parseScore(CANON_SLOW), ...songById0('kirakira').steps, ...parseScore('C:ド - - - - - - -')],
});

export const songById = (id: string): Song => SONGS.find((s) => s.id === id) ?? FREE;

/** 自分の音が、その歩でどうなっているか。mel＝メロディ（主役）、chord＝和音、rest＝待つ */
export type Role = 'mel' | 'chord' | 'rest';

export function roleOf(step: Step | undefined, pc: Pc): Role {
  if (!step) return 'rest';
  if (step.m === pc) return 'mel';
  return step.c.includes(pc) ? 'chord' : 'rest';
}

// ---------- 進み ----------

/** 自動で進めているときの、始めた時刻（サーバーの時計）と、そのときの歩と速さ */
export interface Run {
  at: number;
  from: number;
  bpm: number;
}

/** いまの歩。自動のときは、サーバーの時計 now から数える（曲の終わりまで来たら頭へ戻る） */
export function stepAt(song: Song, step: number, run: Run | null, now: number): number {
  const len = song.steps.length;
  if (!len) return 0;
  if (!run) return ((step % len) + len) % len;
  const beats = Math.floor(Math.max(0, now - run.at) / (60_000 / run.bpm));
  if (song.loop === false) return Math.min(len - 1, Math.max(0, run.from + beats));
  return (((run.from + beats) % len) + len) % len;
}

export const BPM_MIN = 20;
export const BPM_MAX = 160;
export const clampBpm = (b: number): number => Math.max(BPM_MIN, Math.min(BPM_MAX, Math.round(b)));

// ---------- 通信の形 ----------

export interface GassouMember {
  id: string;
  name: string;
  /** 音の席（指揮のスマホは null） */
  slot: number | null;
  /** 指揮のスマホ */
  cond: boolean;
}

/** サーバー → スマホ：部屋の様子（何かが変わったときだけ） */
export interface GassouSnap {
  t: 's';
  song: string;
  step: number;
  run: Run | null;
  members: GassouMember[];
  /** このスマホの席 */
  you: number | null;
}

/** スマホ → サーバー */
export type GassouUp =
  | { t: 'me'; name: string; cond: boolean }
  | { t: 'song'; id: string }
  | { t: 'step'; i: number }
  | { t: 'run'; bpm: number | null }
  | { t: 'reslot' }
  /** 動きの大きさ（0〜1）。指揮の画面に光らせるだけ。大きく変わったときだけ、1秒に2回まで */
  | { t: 'lv'; v: number }
  | { t: 'ping'; a: number };

/** サーバー → 指揮のスマホ：だれがどれだけ動いているか */
export interface GassouLevel {
  t: 'lv';
  id: string;
  v: number;
}

export interface GassouPong {
  t: 'pong';
  a: number;
  s: number;
}
