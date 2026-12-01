import { describe, expect, it } from 'vitest';
import { HATA, HATA_DEFAULT, mergeRules, newPlayer, newState, step, toLocal, viewOf, type HataEvent, type HataRules, type HataState, type Side } from '../src/shared/hata';
import { SCRIPT_BOTS, scriptPositions } from '../src/shared/hata-script';

const R: HataRules = { ...HATA_DEFAULT, flagSec: 60, slow: false };

/** 名前の頭が s＝朱、t＝月白 */
function game(at: Record<string, [number, number]>): HataState {
  return newState(
    Object.entries(at).map(([id, [x, y]]) => Object.assign(newPlayer(id, (id.startsWith('s') ? 0 : 1) as Side), { x, y, here: true })),
  );
}
const put = (g: HataState, id: string, x: number, y: number) => Object.assign(g.players.find((p) => p.id === id)!, { x, y });
/** 1秒ずつ sec 秒進める */
function run(g: HataState, sec: number, rules: HataRules = R): HataEvent[] {
  const ev: HataEvent[] = [];
  for (let i = 0; i < sec; i++) ev.push(...step(g, 1, rules));
  return ev;
}
const kinds = (ev: HataEvent[]) => ev.map((e) => e.k);

describe('旗（最小版）のルール', () => {
  it('ちがう色の2人が出会いの半径まで近づくと、真ん中に円ができる。同じ色・遠い2人ではできない', () => {
    const far = game({ s1: [0, 0], t1: [0, 16] });
    expect(run(far, 3)).toEqual([]);
    const same = game({ s1: [0, 0], s2: [0, 5] });
    expect(run(same, 3)).toEqual([]);
    const g = game({ s1: [0, 0], t1: [0, 14] });
    const ev = run(g, 1);
    expect(kinds(ev)).toEqual(['born', 'in', 'in']);
    expect(g.flags[0]).toMatchObject({ x: 0, y: 7, r: 25, q: 0.5, n: [1, 1] });
    expect(viewOf(g, 's1')).toMatchObject({ mode: 'in', own: 0.5, tie: true });
  });

  it('1対1は動かない。数の少ない側へ降り、端まで行くと少ない側が敗れる', () => {
    const g = game({ s1: [0, 0], s2: [3, 0], t1: [0, 10] });
    run(g, 10);
    // 2対1：差が最大なので、60秒で真ん中から端まで。月白の取り分が減る
    expect(g.flags[0].q).toBeCloseTo(0.5 + (0.5 / 60) * 10, 5);
    expect(viewOf(g, 't1')!.own).toBeLessThan(0.5);
    expect(viewOf(g, 't1')!.vOwn).toBeLessThan(0);
    expect(viewOf(g, 's1')!.vOwn).toBeGreaterThan(0);
    const ev = run(g, 55);
    const decided = ev.find((e) => e.k === 'decided');
    expect(decided).toMatchObject({ win: 0, fell: ['t1'] });
    expect(g.flags).toEqual([]);
    expect(viewOf(g, 't1')).toMatchObject({ mode: 'lost' });
    expect(viewOf(g, 's1')).toMatchObject({ mode: 'out' });
  });

  it('3対2は、2対1の半分の速さ', () => {
    const g = game({ s1: [0, 0], s2: [3, 0], s3: [6, 0], t1: [0, 10], t2: [3, 10] });
    run(g, 10);
    expect(g.flags[0].q).toBeCloseTo(0.5 + (0.5 / 60) * 0.5 * 10, 5);
  });

  it('加勢が円に入ると同数で止まり、もう1人入ると押し返す', () => {
    const g = game({ s1: [0, 0], s2: [3, 0], t1: [0, 10], t2: [0, 90], t3: [5, 95] });
    run(g, 13);
    const low = g.flags[0].q;
    expect(low).toBeGreaterThan(0.5);
    put(g, 't2', 0, 12);
    const ev = run(g, 5);
    expect(kinds(ev)).toContain('tie');
    expect(g.flags[0].q).toBeCloseTo(low, 5); // 入ったその場で止まる
    expect(viewOf(g, 't1')).toMatchObject({ tie: true, n: [2, 2] });
    put(g, 't3', 4, 12);
    const held = g.flags[0].q;
    run(g, 6);
    expect(g.flags[0].q).toBeLessThan(held);
    expect(viewOf(g, 't1')!.vOwn).toBeGreaterThan(0);
  });

  it('加勢が向かっている間は遅くなる（つまみで切れる）', () => {
    const mk = () => game({ s1: [0, 0], s2: [3, 0], t1: [0, 10], t2: [0, -100] });
    const walk = (g: HataState, rules: HataRules) => {
      for (let i = 0; i < 20; i++) {
        put(g, 't2', 0, -100 + 1.4 * i);
        step(g, 1, rules);
      }
      return g.flags[0].q;
    };
    const plain = walk(mk(), R);
    const slowed = walk(mk(), { ...R, slow: true });
    expect(slowed).toBeLessThan(plain);
    // 立っているだけの仲間では遅くならない
    const g = mk();
    run(g, 20, { ...R, slow: true });
    expect(g.flags[0].q).toBeCloseTo(plain, 5);
  });

  it('抜け方「途中まで」：35% を切る前に円から出れば抜けられる。切ったあとは旗がついてくる', () => {
    const g = game({ s1: [0, 0], s2: [3, 0], t1: [0, 10] });
    run(g, 6); // 月白 0.45
    put(g, 't1', 0, 60);
    const ev = run(g, 1);
    expect(ev).toContainEqual({ k: 'out', id: 't1', flag: 1, bound: false });
    expect(viewOf(g, 't1')!.mode).toBe('out');
    // 片方の色がいなくなった円は、少しして消える
    expect(kinds(run(g, HATA.EMPTY_SEC + 1))).toContain('gone');

    const h = game({ s1: [0, 0], s2: [3, 0], t1: [0, 10] });
    run(h, 21); // 月白 0.33
    put(h, 't1', 0, 60);
    const ev2 = run(h, 1);
    expect(ev2).toContainEqual({ k: 'out', id: 't1', flag: 1, bound: true });
    expect(viewOf(h, 't1')).toMatchObject({ mode: 'away', n: [0, 2], away: [1, 0] });
    // 出ても旗は降り続け、降りきれば敗れる
    const end = run(h, 45).find((e) => e.k === 'decided');
    expect(end).toMatchObject({ win: 0, fell: ['t1'] });
    expect(viewOf(h, 't1')!.mode).toBe('lost');
  });

  it('旗がついてきている人が円へ戻ると、また数に入る', () => {
    const g = game({ s1: [0, 0], s2: [3, 0], t1: [0, 10], t2: [3, 10] });
    put(g, 't2', 0, 200);
    run(g, 21);
    put(g, 't2', 3, 10); // 遅れて入る（2対2で止まる）
    run(g, 2);
    put(g, 't1', 0, 60); // 月白 0.33 のまま1人が出る
    expect(run(g, 1)).toContainEqual({ k: 'out', id: 't1', flag: 1, bound: true });
    expect(g.flags[0].n).toEqual([2, 1]);
    put(g, 't1', 0, 10);
    expect(run(g, 1)).toContainEqual({ k: 'back', id: 't1', flag: 1 });
    expect(g.flags[0].n).toEqual([2, 2]);
  });

  it('抜け方「いつでも」は負けていても抜けられる。「離れられない」は半分を切ったら抜けられない', () => {
    const free = game({ s1: [0, 0], s2: [3, 0], t1: [0, 10] });
    run(free, 25, { ...R, exit: 'free' });
    put(free, 't1', 0, 60);
    expect(run(free, 1, { ...R, exit: 'free' })).toContainEqual({ k: 'out', id: 't1', flag: 1, bound: false });

    const lock = game({ s1: [0, 0], s2: [3, 0], t1: [0, 10] });
    run(lock, 3, { ...R, exit: 'lock' });
    put(lock, 't1', 0, 60);
    expect(run(lock, 1, { ...R, exit: 'lock' })).toContainEqual({ k: 'out', id: 't1', flag: 1, bound: true });
    // 勝っている側は出られる
    put(lock, 's2', 60, 0);
    expect(run(lock, 1, { ...R, exit: 'lock' })).toContainEqual({ k: 'out', id: 's2', flag: 1, bound: false });
  });

  it('重なった円：場所で決まり、先にあった円が優先', () => {
    const g = game({ s1: [0, 0], t1: [0, 10], s2: [40, 0], t2: [40, 10], t3: [200, 0] });
    run(g, 1);
    expect(g.flags.map((f) => [f.id, f.x])).toEqual([[1, 0], [2, 40]]);
    put(g, 't3', 20, 5); // 2つの円の重なり
    run(g, 1);
    expect(g.players.find((p) => p.id === 't3')!.flag).toBe(1);
    expect(g.flags[0].n).toEqual([1, 2]);
    expect(g.flags[1].n).toEqual([1, 1]);
  });

  it('敗れた者：仲間のそばへ着けば戻る。着かなければ2分で相手の色になる', () => {
    const g = game({ s1: [0, 0], s2: [3, 0], t1: [0, 10], t2: [300, 0], t3: [400, 0] });
    run(g, 61);
    expect(viewOf(g, 't1')!.mode).toBe('lost');
    // 敗れている間は数に入らない（相手のそばにいても円はできない）
    expect(g.flags).toEqual([]);
    put(g, 't1', 295, 0);
    expect(run(g, 1)).toContainEqual({ k: 'home', id: 't1' });
    expect(viewOf(g, 't1')).toMatchObject({ mode: 'out', side: 1 });

    const h = game({ s1: [0, 0], s2: [3, 0], t1: [0, 10], t2: [300, 0] });
    run(h, 61);
    const ev = run(h, HATA.LOST_SEC + 1);
    expect(ev).toContainEqual({ k: 'flip', id: 't1', side: 0 });
    expect(viewOf(h, 't1')).toMatchObject({ mode: 'out', side: 0 });
    expect(h.over).toBe(false); // 月白がまだ1人いる
  });

  it('時間で終わる。全員が同じ色になったら、そこでも終わる', () => {
    const g = game({ s1: [0, 0], t1: [0, 100] });
    const ev = run(g, 300, { ...R, matchSec: 300 });
    expect(ev).toEqual([{ k: 'end' }]);
    expect(g.over).toBe(true);
    expect(step(g, 1, R)).toEqual([]);

    const h = game({ s1: [0, 0], s2: [3, 0], t1: [0, 10] });
    const ev2 = run(h, 61 + HATA.LOST_SEC + 2);
    expect(kinds(ev2).slice(-2)).toEqual(['flip', 'end']);
    expect(h.t).toBeLessThan(R.matchSec);
  });

  it('位置が届かない人は、どの円の数にも入らない', () => {
    const g = game({ s1: [0, 0], t1: [0, 10] });
    g.players[1].here = false;
    expect(run(g, 3)).toEqual([]);
    expect(viewOf(g, 't1')).toMatchObject({ mode: 'out', edgeM: null });
  });

  it('円が近いと「near」（縁の細い線）。中に入るまでは数に入らない', () => {
    const g = game({ s1: [0, 0], t1: [0, 10], t2: [0, 5 + 25 + 10] });
    run(g, 1);
    expect(viewOf(g, 't2')).toMatchObject({ mode: 'near', edgeM: 10 });
    expect(g.flags[0].n).toEqual([1, 1]);
    put(g, 't2', 0, 5 + 25 + 30);
    run(g, 1);
    expect(viewOf(g, 't2')!.mode).toBe('out');
  });

  it('つまみ：決まった値だけ受ける', () => {
    expect(mergeRules(HATA_DEFAULT, { exit: 'lock', meetM: 20, flagSec: 61, slow: 'yes', other: 1 })).toEqual({ ...HATA_DEFAULT, exit: 'lock', meetM: 20 });
    expect(mergeRules(HATA_DEFAULT, null)).toEqual(HATA_DEFAULT);
  });

  it('緯度経度をメートルに', () => {
    const o = { lat: 35.38873, lon: 139.42701 };
    const p = toLocal(o, 35.38873 + 0.0001, 139.42701 + 0.0001);
    expect(p.y).toBeCloseTo(11.12, 1);
    expect(p.x).toBeCloseTo(9.07, 1);
  });

  it('ひとりで見る（台本）：立っているだけで、円ができ → 降り → 同数で止まり → 押し返して勝つ', () => {
    const rules: HataRules = { ...HATA_DEFAULT, flagSec: 60 };
    const me = Object.assign(newPlayer('me', 1), { here: true });
    const g = newState([me, ...SCRIPT_BOTS.map((b) => newPlayer(b.id, b.foe ? 0 : 1))]);
    const memo = { runAt: null as number | null };
    const seen: string[] = [];
    let lowest = 1;
    let sawSlow = false;
    let sawAway = false;
    for (let i = 0; i < 600 && !g.over; i++) {
      const flag = g.flags.find((f) => f.id === (me.flag ?? me.bound));
      const at = scriptPositions(g.t, memo, flag ? flag.q : null);
      for (const p of g.players) if (at[p.id]) Object.assign(p, at[p.id], { here: true });
      for (const e of step(g, 1, rules)) seen.push(e.k);
      const v = viewOf(g, 'me')!;
      if (v.mode === 'in') lowest = Math.min(lowest, v.own);
      sawSlow ||= v.slow;
      sawAway ||= viewOf(g, 'bot-foe-2')!.mode === 'away';
    }
    expect(seen.filter((k) => k === 'born')).toHaveLength(1);
    expect(seen).toContain('tie');
    expect(lowest).toBeLessThan(0.4);
    expect(lowest).toBeGreaterThan(0);
    expect(sawSlow).toBe(true);
    expect(sawAway).toBe(true); // 相手の1人が走って出ても、旗がついてくる
    expect(seen).toContain('decided');
    expect(viewOf(g, 'me')).toMatchObject({ side: 1, mode: 'out' });
    expect(seen.filter((k) => k === 'flip')).toHaveLength(2);
    expect(g.over).toBe(true);
  });
});
