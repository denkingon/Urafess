/**
 * 旗（最小版）の機械テスト。手元に本物のサーバー（wrangler dev）を立て、スマホと同じつなぎ方（WebSocket）で3人を入れる。
 * ルールそのものは test/hata.test.ts（単体）。ここは部屋の側：位置を集めて配る・始める・やめる・記録と、その鍵。
 *
 * - 朱2・月白1が近づくと円ができ、3人とも同じ旗を映す（月白の画面は朱の画面の上下逆）
 * - 位置が粗すぎる人（誤差 50m 超）は数に入らない
 * - 開き直した人（同じ端末の印）は、同じ人として戻る
 * - 記録は、その部屋に入った端末だけが読める（部屋の名前だけでは読めない）
 * - 参加者の入口から来た人（guest）は、始める・やめる・つまみを変える、ができない。やめられるのは、始めた人と本部のスマホだけ
 * - 試合の外では、1秒ごとには配らない（無料枠のため）。入る・出る・位置の誤差は、変わったときに届く
 *
 * 実行：npx vitest run --config vitest.sim.config.ts sim/hata.test.ts
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { HataSnap, HataUp, Side } from '../src/shared/hata';

const PORT = Number(process.env.HATA_PORT ?? 8813);
const ROOM = `hata${Date.now()}`;
const BASE = `http://127.0.0.1:${PORT}`;
/** SFC の鴨池のあたり */
const SFC = { lat: 35.38873, lon: 139.42701 };
/** 北へ m、東へ m の位置 */
const at = (north: number, east: number) => ({ lat: SFC.lat + north / 111_195, lon: SFC.lon + east / (111_195 * Math.cos((SFC.lat * Math.PI) / 180)) });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitFor(label: string, cond: () => boolean, timeoutMs = 20_000): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (cond()) return;
    await sleep(50);
  }
  throw new Error(`時間切れ：${label}`);
}

let server: ChildProcess | null = null;

async function startServer(): Promise<void> {
  server = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--ip', '127.0.0.1', '--persist-to', mkdtempSync(join(tmpdir(), 'urafess-hata-'))], {
    cwd: process.cwd(),
    detached: true,
    stdio: 'ignore',
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
  });
  const end = Date.now() + 90_000;
  while (Date.now() < end) {
    try {
      const r = await fetch(`${BASE}/api/hata/${ROOM}/log`);
      if (r.status === 403) return;
    } catch {
      // まだ立ち上がっていない
    }
    await sleep(300);
  }
  throw new Error('サーバーが立ち上がらない');
}

class Phone {
  snap: HataSnap | null = null;
  /** 届いた数 */
  got = 0;
  private ws: WebSocket;
  constructor(
    readonly device: string,
    readonly name: string,
    readonly side: Side | null,
    /** guest＝参加者の入口から／key＝本部の名前 */
    readonly extra: { guest?: boolean; key?: string } = {},
  ) {
    this.ws = this.open();
  }
  private open(): WebSocket {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/api/hata/${ROOM}/ws?d=${this.device}`);
    ws.addEventListener('open', () => this.send({ t: 'me', name: this.name, side: this.side, ...this.extra }));
    ws.addEventListener('message', (e) => {
      this.snap = JSON.parse(String(e.data)) as HataSnap;
      this.got += 1;
    });
    return ws;
  }
  send(m: HataUp): void {
    this.ws.send(JSON.stringify(m));
  }
  pos(north: number, east: number, acc = 6): void {
    this.send({ t: 'pos', ...at(north, east), acc });
  }
  get view() {
    return this.snap?.you.view ?? null;
  }
  close(): void {
    this.ws.close();
  }
  reopen(): void {
    this.snap = null;
    this.ws = this.open();
  }
}

const phones: Phone[] = [];

afterAll(() => {
  for (const p of phones) p.close();
  if (server?.pid) {
    try {
      process.kill(-server.pid, 'SIGTERM');
    } catch {
      // もう止まっている
    }
  }
});

describe('旗（最小版）の部屋', () => {
  it('3人が入り、近づくと同じ旗を映す。粗い位置は数に入らず、開き直しても同じ人。記録は入った端末だけが読める', async () => {
    await startServer();
    const shu1 = new Phone('dev-shu-001', 'しゅ1', 0);
    const shu2 = new Phone('dev-shu-002', 'しゅ2', 0);
    const tsuki = new Phone('dev-tsuki-1', 'つき', 1);
    phones.push(shu1, shu2, tsuki);
    await waitFor('3人が名簿に出る', () => shu1.snap?.members.filter((m) => m.side !== null).length === 3);
    expect(shu1.snap).toMatchObject({ phase: 'lobby', counts: [2, 1], left: null });
    expect(shu1.snap!.members.find((m) => m.you)).toMatchObject({ name: 'しゅ1', side: 0 });

    // つまみは決まった値だけ。全員に届く
    tsuki.send({ t: 'rules', rules: { flagSec: 60, meetM: 999 as never } });
    await waitFor('つまみが届く', () => shu2.snap?.rules.flagSec === 60);
    expect(shu2.snap!.rules.meetM).toBe(15);

    // 試合の外では、1秒ごとには配られない（何も変わらなければ、部屋は何もしない）
    await sleep(600);
    const quiet = shu1.got;
    await sleep(2_500);
    expect(shu1.got).toBe(quiet);
    // 入る・出るは、そのとき届く
    const miru = new Phone('dev-miru-001', 'みる', null);
    phones.push(miru);
    await waitFor('4人目が見える', () => shu1.snap?.members.length === 4);
    // 参加者の入口から来た人（guest）：色を選んでいても、つまみも「始める」も受けない
    const kyaku = new Phone('dev-kyaku-01', 'きゃく', 1, { guest: true });
    phones.push(kyaku);
    await waitFor('客が見える', () => shu1.snap?.members.length === 5 && kyaku.snap !== null);
    kyaku.send({ t: 'rules', rules: { flagSec: 180 } });
    kyaku.send({ t: 'start' });
    await sleep(500);
    expect(shu1.snap).toMatchObject({ phase: 'lobby', rules: { flagSec: 60 } });
    kyaku.close();
    await waitFor('客が出た', () => shu1.snap?.members.length === 4);
    miru.close();
    await waitFor('出たのが見える', () => shu1.snap?.members.length === 3);

    shu1.pos(0, 0);
    await waitFor('位置の誤差が、ほかの人に届く', () => tsuki.snap?.members.find((m) => m.name === 'しゅ1')?.acc === 6);
    shu2.pos(0, 4, 80); // 粗すぎる：使われない
    tsuki.pos(60, 0);
    await sleep(300);
    shu1.send({ t: 'start' });
    await waitFor('始まる', () => [shu1, shu2, tsuki].every((p) => p.snap?.phase === 'play' && p.view !== null));
    expect(tsuki.view).toMatchObject({ side: 1, mode: 'out' });
    expect(shu1.snap!.left).toBeGreaterThan(890);

    // 月白が近づく → 円ができる。朱の2人目は位置が粗いので、まだ1対1（動かない）
    tsuki.pos(10, 0);
    await waitFor('円ができる', () => tsuki.view?.mode === 'in' && shu1.view?.mode === 'in');
    expect(tsuki.view).toMatchObject({ tie: true, n: [1, 1] });
    expect(shu2.view!.mode).toBe('out');
    expect(shu1.snap!.members.find((m) => m.name === 'しゅ2')).toMatchObject({ rough: true });

    // 朱の2人目の位置がまともになる → 2対1。月白の側へ降りる。月白の画面は、朱の画面の上下逆
    shu2.pos(0, 4, 6);
    await waitFor('降り始める', () => (tsuki.view?.own ?? 1) < 0.49 && shu2.view?.mode === 'in');
    await waitFor('同じ1秒の旗がそろう', () => Math.abs((tsuki.view?.own ?? 0) + (shu1.view?.own ?? 0) - 1) < 1e-9 && shu1.view?.own === shu2.view?.own, 5_000);
    expect(tsuki.view).toMatchObject({ n: [1, 2] });
    expect(tsuki.view!.vOwn).toBeLessThan(0);

    // 開き直す（同じ端末の印）：同じ人として、旗の途中へ戻る
    const before = tsuki.view!.own;
    tsuki.close();
    tsuki.reopen();
    await waitFor('戻る', () => tsuki.view?.mode === 'in');
    expect(tsuki.view!.own).toBeLessThanOrEqual(before);
    expect(tsuki.snap!.members).toHaveLength(3);

    // 記録：部屋の名前だけでは読めない。入った端末なら読める
    expect((await fetch(`${BASE}/api/hata/${ROOM}/log`)).status).toBe(403);
    expect((await fetch(`${BASE}/api/hata/${ROOM}/log?d=dev-nobody-1`)).status).toBe(403);
    const log = (await (await fetch(`${BASE}/api/hata/${ROOM}/log?d=dev-tsuki-1`)).json()) as { run: number; rows: { k: string; v: Record<string, unknown> }[] };
    expect(log.run).toBe(1);
    expect(log.rows[0]).toMatchObject({ k: 'start', v: { rules: { flagSec: 60 } } });
    expect(log.rows.some((r) => r.k === 'ev' && r.v.k === 'born')).toBe(true);
    // 始まる前に届いていた位置（粗くて使わなかったものは、誤差だけ）と、試合中に届いた位置
    expect((log.rows[0].v.players as { name: string }[]).find((p) => p.name === 'しゅ2')).toMatchObject({ lat: null, acc: 80 });
    expect((log.rows[0].v.players as { name: string }[]).find((p) => p.name === 'しゅ1')).toMatchObject({ acc: 6 });
    expect(log.rows.some((r) => r.k === 'fix' && r.v.id === 'dev-shu-002' && r.v.used === true)).toBe(true);
    expect(log.rows.filter((r) => r.k === 'tick').length).toBeGreaterThan(2);

    // やめる：押せるのは、始めた人（しゅ1）と本部のスマホだけ。ほかの人が送っても止まらない
    expect(shu1.snap!.you.boss).toBe(true);
    expect(shu2.snap!.you.boss).toBe(false);
    shu2.send({ t: 'stop' });
    await sleep(1_200);
    expect(shu1.snap!.phase).toBe('play');
    // 本部に入ったことのあるスマホ（本部の名前を持っている）は、誰が始めた試合でも止められる
    shu2.send({ t: 'me', name: 'しゅ2', side: 0, key: 'ＨＱ ' });
    await waitFor('本部のスマホと分かる', () => shu2.snap?.you.boss === true);
    shu2.send({ t: 'stop' });
    await waitFor('入口へ戻る', () => [shu1, shu2, tsuki].every((p) => p.snap?.phase === 'lobby'));
    expect(tsuki.snap!.result).toMatchObject({ counts: [2, 1], why: 'stopped' });
    expect(tsuki.view).toBeNull();

    // 試合が終わったら、1秒ごとの動きは止まる
    await sleep(1_500);
    const after = tsuki.got;
    await sleep(2_500);
    expect(tsuki.got).toBe(after);
  });
});
