/**
 * 旗（最小版）のルール。試作の棚の「旗」と、その部屋（server/hata.ts）だけが使う。本番のゲームには触れない。
 *
 * 形は計画 v2（2026-11-29）と、偽の参加者で回した模型（sim.js）のまま：
 * - 全員が朱か月白。ちがう色の2人が「出会いの半径」まで近づくと、その真ん中に円（戦場）ができる。円は動かない
 * - 旗は戦場に1枚。真ん中（0.5）から始まり、円の中の数が少ない側へ降りる。同数なら止まる
 * - 旗が端まで降りたら、負けた側でその旗に属する全員が敗れる
 * - 抜け方（つまみ）：途中まで＝自分の側が 35% を切るまでは円から出れば抜けられる／いつでも／離れられない＝自分の側が半分を切ったら
 * - 抜けられない間に円から出ると「旗がついてくる」：数からは外れるが、旗には属したまま。降りきれば敗れる
 * - 重なった円：場所で決まる。先にあった円が優先
 * - 敗れた者：2分のあいだ数に入らない。仲間のそばへ着けば戻る。着かなければ相手の色になる
 * - 加勢が向かっている間は、旗が遅くなる（つまみで切れる）
 *
 * 本人が決めていないもの（抜け方・重なった円の扱い・始まり方・時間切れの勝ち負け）は、ここでは仮置き。
 * 数字のうち HATA の中身は模型の値で、夜に試してから決める。
 */

/** 0＝朱、1＝月白 */
export type Side = 0 | 1;
export const SIDE_NAME = ['朱', '月白'] as const;
export const other = (s: Side): Side => (s === 0 ? 1 : 0);

export type ExitRule = 'half' | 'free' | 'lock';

/** 部屋ごとのつまみ（全員に効く） */
export interface HataRules {
  /** 出会いの半径（m）。ちがう色の2人がここまで近づくと円ができる。敗れた者が「仲間のそば」とみなされる近さも同じ */
  meetM: number;
  /** 円の半径（m） */
  circleM: number;
  /** 旗の速さ：差が最大のとき、真ん中から端まで何秒か */
  flagSec: number;
  /** 抜け方 */
  exit: ExitRule;
  /** 試合の長さ（秒） */
  matchSec: number;
  /** 加勢が向かっている間は旗が遅くなる */
  slow: boolean;
}

export const HATA_DEFAULT: HataRules = { meetM: 15, circleM: 25, flagSec: 180, exit: 'half', matchSec: 900, slow: true };

/** つまみで選べる値（画面はここから描き、サーバーはここにある値だけ受ける） */
export const HATA_CHOICES = {
  exit: ['half', 'free', 'lock'] as const,
  meetM: [10, 15, 20, 25] as const,
  circleM: [15, 25, 35] as const,
  flagSec: [60, 120, 180] as const,
  matchSec: [300, 600, 900] as const,
  slow: [true, false] as const,
};

export const EXIT_NAME: Record<ExitRule, string> = { half: '途中まで', free: 'いつでも', lock: '離れられない' };

/** 模型の値のまま置いた数字。夜に試してから決める */
export const HATA = {
  /** 途中まで：自分の側がこれを切ったら抜けられない */
  HALF_AT: 0.35,
  /** 敗れてから、相手の色になるまで（秒） */
  LOST_SEC: 120,
  /** 片方の色がいなくなった円が消えるまで（秒） */
  EMPTY_SEC: 8,
  /** 加勢が「向かっている」と数える遠さ（m） */
  SENSE_M: 110,
  /** 向かっている間の旗の速さ（倍） */
  SLOW_K: 0.4,
  /** 「向かっている」：この秒数のあいだに、これだけ円へ近づいた */
  APPROACH_SEC: 8,
  APPROACH_M: 5,
  /** 円の縁からこの近さで、画面の縁に細い線が出る（m） */
  NEAR_M: 15,
  /** 残りがこの秒数になったら、画面が脈打つ */
  LAST_SEC: 120,
} as const;

export interface HataPlayer {
  id: string;
  side: Side;
  /** 部屋の原点からの位置（m）。x＝東、y＝北 */
  x: number;
  y: number;
  /** 位置が届いているか。届いていない人は、どの円の中にもいない扱い */
  here: boolean;
  st: 'free' | 'lost';
  /** 敗れた者：相手の色になるまでの残り（秒） */
  lostLeft: number;
  /** いま中にいて、数に入っている円 */
  flag: number | null;
  /** 円の外に出たが、まだ属している旗（旗がついてくる） */
  bound: number | null;
  /** 少し前の位置（「向かっている」を見る） */
  trail: { t: number; x: number; y: number }[];
}

export interface HataFlag {
  id: number;
  x: number;
  y: number;
  r: number;
  /** 朱の取り分（0〜1）。1 で朱の勝ち、0 で月白の勝ち */
  q: number;
  /** できた時刻（試合の秒） */
  born: number;
  /** 円の中の数 [朱, 月白] */
  n: [number, number];
  /** 円の外に出たが属したままの数 [朱, 月白] */
  out: [number, number];
  /** 旗が動きうる状態か（両方の色が中にいる／片方が中にいて、相手が属したまま外にいる） */
  live: boolean;
  /** いまの旗の動き（1秒あたりの q の変化） */
  v: number;
  /** 加勢が向かっていて遅くなっている */
  slow: boolean;
  /** 片方の色がいなくなってからの秒 */
  emptySec: number;
}

export interface HataState {
  /** 試合が始まってからの秒 */
  t: number;
  nextFlag: number;
  players: HataPlayer[];
  /** できた順 */
  flags: HataFlag[];
  /** 相手の色になった人の数（のべ） */
  flips: number;
  over: boolean;
}

export type HataEvent =
  | { k: 'born'; flag: number; x: number; y: number; by: [string, string]; d: number }
  | { k: 'in'; id: string; flag: number }
  | { k: 'out'; id: string; flag: number; bound: boolean }
  | { k: 'back'; id: string; flag: number }
  | { k: 'tie'; flag: number; n: number }
  | { k: 'decided'; flag: number; win: Side; sec: number; fell: string[] }
  | { k: 'gone'; flag: number; sec: number }
  | { k: 'home'; id: string }
  | { k: 'flip'; id: string; side: Side }
  | { k: 'end' };

export function newPlayer(id: string, side: Side): HataPlayer {
  return { id, side, x: 0, y: 0, here: false, st: 'free', lostLeft: 0, flag: null, bound: null, trail: [] };
}

export function newState(players: HataPlayer[]): HataState {
  return { t: 0, nextFlag: 1, players, flags: [], flips: 0, over: false };
}

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);

/** その色から見た取り分 */
export const ownShare = (side: Side, q: number): number => (side === 0 ? q : 1 - q);

/** いま円から出ても抜けられないか */
export function locked(exit: ExitRule, side: Side, q: number): boolean {
  const own = ownShare(side, q);
  if (exit === 'lock') return own < 0.5;
  if (exit === 'half') return own < HATA.HALF_AT;
  return false;
}

/** この人は、この円へ向かっているか（少し前より、決まった分だけ近い） */
function approaching(p: HataPlayer, f: HataFlag, now: number): boolean {
  const then = p.trail.find((s) => now - s.t <= HATA.APPROACH_SEC);
  if (!then || now - then.t < HATA.APPROACH_SEC / 2) return false;
  return dist(then, f) - dist(p, f) >= HATA.APPROACH_M * ((now - then.t) / HATA.APPROACH_SEC);
}

/**
 * dt 秒ぶん進める。state を書き換え、起きたことを返す。
 * 位置（x・y・here）は、呼ぶ前に入れておく
 */
export function step(state: HataState, dt: number, rules: HataRules): HataEvent[] {
  const ev: HataEvent[] = [];
  if (state.over) return ev;
  const { players, flags } = state;
  const flagOf = (id: number | null): HataFlag | null => (id === null ? null : (flags.find((f) => f.id === id) ?? null));
  const inside = (p: HataPlayer, f: HataFlag): boolean => p.here && dist(p, f) <= f.r;

  for (const p of players) {
    if (!p.here) continue;
    p.trail.push({ t: state.t, x: p.x, y: p.y });
    while (p.trail.length > 1 && state.t - p.trail[1].t >= HATA.APPROACH_SEC) p.trail.shift();
  }

  // 1. 誰がどの円の数に入るか
  const wasTie = new Map(flags.map((f) => [f.id, f.live && f.n[0] === f.n[1]]));
  for (const f of flags) {
    f.n = [0, 0];
    f.out = [0, 0];
  }
  for (const p of players) {
    if (p.st !== 'free') continue;
    if (p.bound !== null) {
      const b = flagOf(p.bound);
      if (!b) {
        p.bound = null;
      } else if (inside(p, b)) {
        // 属したまま外にいた人が、円へ戻った
        p.bound = null;
        p.flag = b.id;
        b.n[p.side] += 1;
        ev.push({ k: 'back', id: p.id, flag: b.id });
        continue;
      } else {
        b.out[p.side] += 1;
        continue;
      }
    }
    // 場所で決まる。重なった所は、先にあった円
    const now = flags.find((f) => inside(p, f)) ?? null;
    const prev = flagOf(p.flag);
    if (prev && now !== prev) {
      if (prev.live && locked(rules.exit, p.side, prev.q)) {
        // 抜けられない間に出た：旗がついてくる
        p.flag = null;
        p.bound = prev.id;
        prev.out[p.side] += 1;
        ev.push({ k: 'out', id: p.id, flag: prev.id, bound: true });
        continue;
      }
      ev.push({ k: 'out', id: p.id, flag: prev.id, bound: false });
    }
    if (now && now !== prev) ev.push({ k: 'in', id: p.id, flag: now.id });
    p.flag = now ? now.id : null;
    if (now) now.n[p.side] += 1;
  }

  // 2. 出会い：どの旗にも属していない、ちがう色の2人が近づいたら、真ん中に円ができる
  const loose = (p: HataPlayer): boolean => p.st === 'free' && p.here && p.flag === null && p.bound === null;
  for (let i = 0; i < players.length; i++) {
    const a = players[i];
    if (!loose(a)) continue;
    for (let j = i + 1; j < players.length; j++) {
      const b = players[j];
      if (!loose(b) || b.side === a.side) continue;
      const d = dist(a, b);
      if (d > rules.meetM) continue;
      const f: HataFlag = {
        id: state.nextFlag++,
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
        r: rules.circleM,
        q: 0.5,
        born: state.t,
        n: [0, 0],
        out: [0, 0],
        live: true,
        v: 0,
        slow: false,
        emptySec: 0,
      };
      flags.push(f);
      ev.push({ k: 'born', flag: f.id, x: f.x, y: f.y, by: [a.id, b.id], d });
      for (const c of players) {
        if (!loose(c) || !inside(c, f)) continue;
        c.flag = f.id;
        f.n[c.side] += 1;
        ev.push({ k: 'in', id: c.id, flag: f.id });
      }
      break;
    }
  }

  // 3. 旗
  for (const f of [...flags]) {
    const [a, b] = f.n;
    let v = 0;
    f.slow = false;
    if (a > 0 && b > 0) {
      const diff = a - b;
      v = (0.5 / rules.flagSec) * Math.min(1, Math.abs(diff) / Math.min(a, b)) * Math.sign(diff);
      f.live = true;
      f.emptySec = 0;
      if (rules.slow && diff !== 0) {
        const losing: Side = diff > 0 ? 1 : 0;
        if (players.some((p) => loose(p) && p.side === losing && dist(p, f) <= HATA.SENSE_M && approaching(p, f, state.t))) {
          v *= HATA.SLOW_K;
          f.slow = true;
        }
      }
      if (diff === 0 && wasTie.get(f.id) === false) ev.push({ k: 'tie', flag: f.id, n: a });
    } else if ((a > 0 && f.out[1] > 0) || (b > 0 && f.out[0] > 0)) {
      // 片方は円の中、相手は属したまま外：いちばん速く降りる
      v = (0.5 / rules.flagSec) * (a > 0 ? 1 : -1);
      f.live = true;
      f.emptySec = 0;
    } else {
      f.live = false;
      f.emptySec += dt;
    }
    f.v = v;
    f.q = clamp01(f.q + v * dt);

    const mine = (p: HataPlayer): boolean => p.flag === f.id || p.bound === f.id;
    if (f.live && (f.q >= 1 || f.q <= 0)) {
      const win: Side = f.q >= 1 ? 0 : 1;
      const fell: string[] = [];
      for (const p of players) {
        if (!mine(p)) continue;
        p.flag = null;
        p.bound = null;
        if (p.side !== win) {
          p.st = 'lost';
          p.lostLeft = HATA.LOST_SEC;
          fell.push(p.id);
        }
      }
      flags.splice(flags.indexOf(f), 1);
      ev.push({ k: 'decided', flag: f.id, win, sec: state.t - f.born, fell });
    } else if (!f.live && f.emptySec > HATA.EMPTY_SEC) {
      for (const p of players) {
        if (!mine(p)) continue;
        p.flag = null;
        p.bound = null;
      }
      flags.splice(flags.indexOf(f), 1);
      ev.push({ k: 'gone', flag: f.id, sec: state.t - f.born });
    }
  }

  // 4. 敗れた者：仲間のそばへ着けば戻る。着かないまま時間が切れたら相手の色
  for (const p of players) {
    if (p.st !== 'lost') continue;
    p.lostLeft -= dt;
    let allies = 0;
    let enemies = 0;
    if (p.here) {
      for (const o of players) {
        if (o === p || o.st !== 'free' || !o.here || dist(p, o) > rules.meetM) continue;
        if (o.side === p.side) allies += 1;
        else enemies += 1;
      }
    }
    if (allies >= 1 && allies >= enemies) {
      p.st = 'free';
      p.lostLeft = 0;
      ev.push({ k: 'home', id: p.id });
    } else if (p.lostLeft <= 0) {
      p.side = other(p.side);
      p.st = 'free';
      p.lostLeft = 0;
      state.flips += 1;
      ev.push({ k: 'flip', id: p.id, side: p.side });
    }
  }

  // 5. 時間で終わる。全員が同じ色になったら、もう何も起きないので、そこでも終わる
  state.t += dt;
  const oneColor = state.flips > 0 && players.every((p) => p.st === 'free' && p.side === players[0].side);
  if (state.t >= rules.matchSec || oneColor) {
    state.over = true;
    ev.push({ k: 'end' });
  }
  return ev;
}

/** 1人のスマホに映すもの。画面はこれだけで描く */
export interface HataView {
  side: Side;
  /**
   * out＝円の外（一色）／near＝円が近い（縁に細い線）／in＝円の中（二色）／
   * away＝円から出たが旗に属したまま（二色のまま、自分の色が薄い）／lost＝敗れた（色が抜ける）
   */
  mode: 'out' | 'near' | 'in' | 'away' | 'lost';
  /** 自分の色の取り分（in・away） */
  own: number;
  /** 取り分の動き（1秒あたり。正＝押している） */
  vOwn: number;
  /** 同数で止まっている */
  tie: boolean;
  /** 加勢が向かっていて遅い */
  slow: boolean;
  /** 敗れた者：残り（秒） */
  lostLeft: number;
  /** 数字を出すとき用：円の中の数 [自分の色, 相手の色]、属したまま外にいる数、円の縁まで（m。中なら負） */
  n: [number, number];
  away: [number, number];
  edgeM: number | null;
}

export function viewOf(state: HataState, id: string): HataView | null {
  const p = state.players.find((x) => x.id === id);
  if (!p) return null;
  const base: HataView = { side: p.side, mode: 'out', own: 1, vOwn: 0, tie: false, slow: false, lostLeft: 0, n: [0, 0], away: [0, 0], edgeM: null };
  let nearest: number | null = null;
  if (p.here) {
    for (const f of state.flags) {
      const e = dist(p, f) - f.r;
      if (nearest === null || e < nearest) nearest = e;
    }
  }
  base.edgeM = nearest === null ? null : Math.round(nearest);
  if (p.st === 'lost') return { ...base, mode: 'lost', lostLeft: Math.max(0, p.lostLeft) };
  const f = state.flags.find((x) => x.id === (p.flag ?? p.bound));
  if (f) {
    const o = other(p.side);
    return {
      ...base,
      mode: p.flag !== null ? 'in' : 'away',
      own: ownShare(p.side, f.q),
      vOwn: p.side === 0 ? f.v : -f.v,
      tie: f.live && f.v === 0 && f.n[0] === f.n[1],
      slow: f.slow,
      n: [f.n[p.side], f.n[o]],
      away: [f.out[p.side], f.out[o]],
      edgeM: p.here ? Math.round(dist(p, f) - f.r) : null,
    };
  }
  if (nearest !== null && nearest <= HATA.NEAR_M) return { ...base, mode: 'near' };
  return base;
}

/** いま朱と月白が何人ずつか（敗れて色が抜けている人は、元の色のまま数える） */
export function countSides(state: HataState): [number, number] {
  const c: [number, number] = [0, 0];
  for (const p of state.players) c[p.side] += 1;
  return c;
}

/** 緯度経度を、原点からのメートルに（狭い範囲なので平らに近似） */
export function toLocal(origin: { lat: number; lon: number }, lat: number, lon: number): { x: number; y: number } {
  const R = 6_371_000;
  const rad = Math.PI / 180;
  return { x: (lon - origin.lon) * rad * R * Math.cos(origin.lat * rad), y: (lat - origin.lat) * rad * R };
}

/** つまみの値として受けてよいか（知らない値は捨てて、今の値を残す） */
export function mergeRules(now: HataRules, patch: unknown): HataRules {
  const next = { ...now };
  if (!patch || typeof patch !== 'object') return next;
  const src = patch as Record<string, unknown>;
  for (const key of Object.keys(HATA_CHOICES) as (keyof HataRules)[]) {
    const v = src[key];
    if ((HATA_CHOICES[key] as readonly unknown[]).includes(v)) (next as Record<string, unknown>)[key] = v;
  }
  return next;
}

// ---------- 部屋とスマホの間でやりとりするもの ----------

export interface HataMember {
  name: string;
  side: Side | null;
  /** いまつながっているか */
  on: boolean;
  /** 位置の誤差（m）。届いていなければ null */
  acc: number | null;
  /** 位置が粗すぎて使っていない */
  rough: boolean;
  bot: boolean;
  you: boolean;
  mode: HataView['mode'] | null;
}

export interface HataResult {
  /** 終わったときの [朱, 月白] の人数 */
  counts: [number, number];
  sec: number;
  why: 'time' | 'one-color' | 'stopped';
}

/** 部屋 → スマホ（1秒ごと） */
export interface HataSnap {
  t: 's';
  phase: 'lobby' | 'play';
  rules: HataRules;
  /** 残り（秒）。試合の外は null */
  left: number | null;
  /** boss＝この試合を「やめる」で止められる（始めた人と、本部に入ったことのあるスマホだけ）。古いサーバーからは来ない */
  you: { name: string; side: Side | null; view: HataView | null; boss?: boolean };
  members: HataMember[];
  flags: { id: number; q: number; n: [number, number]; out: [number, number]; live: boolean }[];
  counts: [number, number];
  /** 「ひとりで見る」（偽の4人）で回しているか */
  script: boolean;
  /** 何回目の試合か（記録の番号） */
  run: number;
  result: HataResult | null;
}

/** スマホ → 部屋 */
export type HataUp =
  /** guest＝参加者の入口（/hata）から来た人。始める・やめる・ルール設定は受けない。key＝本部の名前（入ったことのあるスマホだけが持っている） */
  | { t: 'me'; name: string; side: Side | null; guest?: boolean; key?: string }
  | { t: 'pos'; lat: number; lon: number; acc: number }
  | { t: 'rules'; rules: Partial<HataRules> }
  | { t: 'start'; script?: boolean; fast?: number }
  | { t: 'stop' };
