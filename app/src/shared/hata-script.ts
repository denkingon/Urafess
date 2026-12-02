/**
 * 旗（最小版）の「ひとりで見る」：偽の4人が、計画の「加勢の1場面」を歩く台本。
 * 自分は立っているだけでいい（動いてもいい）。位置は、始めた人の場所を原点にしたメートル（y＝北）。
 *
 * 流れ：相手の2人が近づく（円ができ、旗が降り始める）→ 仲間の1人目が遠くから向かう（遅くなる）→ 円に入る（同数で止まる）
 *      → 仲間の2人目が入る（押し返す）→ 相手の1人が、負けそうになると円の外へ走る（抜け方のつまみで、旗がついてくるかが変わる）
 * 歩く速さは 1.4m/秒。人の動きは Claude が置いた仮で、本物の人の動きではない
 */

export interface ScriptBot {
  id: string;
  name: string;
  /** 始めた人から見て相手の色か */
  foe: boolean;
}

export const SCRIPT_BOTS: readonly ScriptBot[] = [
  { id: 'bot-foe-1', name: '偽の相手1', foe: true },
  { id: 'bot-foe-2', name: '偽の相手2', foe: true },
  { id: 'bot-ally-1', name: '偽の仲間1', foe: false },
  { id: 'bot-ally-2', name: '偽の仲間2', foe: false },
];

export interface ScriptMemo {
  /** 相手の2人目が走り出した時刻（試合の秒） */
  runAt: number | null;
}

type Way = readonly [t: number, x: number, y: number];

function walk(ways: readonly Way[], t: number): { x: number; y: number } {
  if (t <= ways[0][0]) return { x: ways[0][1], y: ways[0][2] };
  for (let i = 1; i < ways.length; i++) {
    const [t1, x1, y1] = ways[i];
    if (t > t1) continue;
    const [t0, x0, y0] = ways[i - 1];
    const k = (t - t0) / (t1 - t0);
    return { x: x0 + (x1 - x0) * k, y: y0 + (y1 - y0) * k };
  }
  const last = ways[ways.length - 1];
  return { x: last[1], y: last[2] };
}

const FOE1: readonly Way[] = [[0, -4, 70], [45, -4, 7]];
const FOE2: readonly Way[] = [[0, 5, 74], [47, 5, 9]];
const ALLY1: readonly Way[] = [[0, -10, -90], [55, -10, -90], [115, -3, -6]];
const ALLY2: readonly Way[] = [[0, 12, -95], [110, 12, -95], [170, 4, -5]];
/** 相手の2人目が走り出す：相手の色の取り分がこれを切ったら */
const RUN_BELOW = 0.33;
const RUN_SEC = 15;

/**
 * いまの偽の4人の位置。foeShare＝始めた人のいる旗での、相手の色の取り分（旗が無ければ null）
 */
export function scriptPositions(t: number, memo: ScriptMemo, foeShare: number | null): Record<string, { x: number; y: number }> {
  if (memo.runAt === null && foeShare !== null && foeShare < RUN_BELOW && t > 60) memo.runAt = t;
  const foe2 = memo.runAt === null ? walk(FOE2, t) : walk([[memo.runAt, 5, 9], [memo.runAt + RUN_SEC, 22, 62]], t);
  return {
    'bot-foe-1': walk(FOE1, t),
    'bot-foe-2': foe2,
    'bot-ally-1': walk(ALLY1, t),
    'bot-ally-2': walk(ALLY2, t),
  };
}
