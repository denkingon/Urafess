/**
 * 「本部のスマホが落ちても、夜は詰まない」の確認（2026-12-02 本人「当日管理者がオフラインになったりして詰んだことあった」）。
 * 手元に本物のサーバー（wrangler dev）を立てて確かめる：
 *  1. 試合中に本部の画面が1つも無くなっても、時間は進み、0 になればアプリが結果を出す
 *  2. 別のスマホが名前「HQ」で本部に入れば、そのまま次の配役・開始ができる
 *  3. 本部の画面が無い間の救護の呼び出しは、呼んだ本人に「本部の画面がつながっていない」と分かる形で返り、本部が入った瞬間に届く
 *  4. 本部の画面には、つながっている本部の台数が出る
 * 実行：npx vitest run --config vitest.sim.config.ts sim/hq-drop.test.ts
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { GameClient, type KeyValueStore } from '../src/client/core/game-client';

const PORT = Number(process.env.HQDROP_PORT ?? 8806);
const TOKEN = 'HQ'; // 本部の名前がそのまま鍵（shared/hostkey.ts）
const GAME = `hqdrop${Date.now()}`;
const BASE = `http://127.0.0.1:${PORT}`;
const WS_URL = `ws://127.0.0.1:${PORT}/api/game/${GAME}/ws`;
/** 逃走開始まで・追跡開始まで・ゲーム・広場に戻る（短くして通す） */
const DUR = [1_000, 1_000, 4_000, 1_000];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function memoryStore(): KeyValueStore {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) };
}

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
  server = spawn(
    'npx',
    ['wrangler', 'dev', '--port', String(PORT), '--ip', '127.0.0.1', '--persist-to', mkdtempSync(join(tmpdir(), 'urafess-hqdrop-'))],
    { cwd: process.cwd(), detached: true, stdio: 'ignore', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } },
  );
  const end = Date.now() + 90_000;
  while (Date.now() < end) {
    try {
      const r = await fetch(`${BASE}/api/game/${GAME}/debug`, { headers: { 'x-host-token': TOKEN } });
      if (r.ok) return;
    } catch {
      // まだ立ち上がっていない
    }
    await sleep(300);
  }
  throw new Error('サーバーが立ち上がらない');
}

const clients: GameClient[] = [];

/** side＝DEV の画面の「共通設定」のつなぎ（主催者だが、本部の画面ではない） */
function client(kind: 'player' | 'host' | 'side'): GameClient {
  const c = new GameClient(
    { url: WS_URL, gameId: GAME, now: () => Date.now(), storage: memoryStore(), createSocket: (u) => new WebSocket(u) as never },
    kind === 'player' ? { kind: 'player' } : { kind: 'host', token: TOKEN, side: kind === 'side' },
  );
  c.start();
  clients.push(c);
  return c;
}

describe('本部のスマホが落ちる', () => {
  afterAll(async () => {
    for (const c of clients) c.stop();
    if (server?.pid) {
      try {
        process.kill(-server.pid, 'SIGTERM');
      } catch {
        // 終わっている
      }
    }
    await sleep(500);
  });

  it('試合は時計で終わりまで進み、別のスマホが本部で入れば続けられる。救護は「本部がいない」と分かる', async () => {
    await startServer();
    const hq1 = client('host');
    await waitFor('本部1がつながる', () => hq1.state.phase === 'ready');
    const players = ['あお', 'みどり', 'あか', 'きいろ'].map((name) => {
      const c = client('player');
      c.join(name);
      return c;
    });
    await waitFor('4人が入室', () => players.every((p) => p.state.identity) && hq1.state.host?.total === 4);
    expect(hq1.state.host?.hqs).toBe(1);

    hq1.command('durations', { durations: DUR });
    await sleep(300);
    hq1.command('assign');
    await waitFor('配役', () => players.every((p) => p.state.me?.role));
    hq1.command('start');
    await waitFor('開始', () => players.every((p) => p.state.game?.stage === 'timer'));

    // 本部のスマホが落ちる（ここから本部の画面は1つも無い）
    hq1.stop();
    await sleep(400);
    // DEV の画面の「共通設定」だけが開いている：主催者としてつながるが、救護の呼び出しは映さないので、本部がいることにはならない
    const dev = client('side');
    await waitFor('共通設定がつながる', () => dev.state.phase === 'ready' && dev.state.host?.total === 4);
    expect(dev.state.host?.hqs).toBe(0);

    // 本部がいない間の救護：サーバーには届くが、見ている本部がいないことが本人に返る
    const caller = players[0];
    expect(caller.sos(true, 'c1hqdrop', null)).toBe(true);
    await waitFor('救護がサーバーに届く', () => caller.state.me?.sos?.status === 'open');
    expect(caller.state.me?.sos?.hq).toBeNull();

    // 誰も何も押さなくても、時間が 0 になればアプリが結果を出す
    await waitFor('本部なしで結果まで進む', () => players.every((p) => p.state.game?.stage === 'result'), 30_000);
    expect(players[1].state.game?.result).toBe('runner');
    expect(players[1].state.game?.resultAuto).toBe(true);

    // 別のスマホが名前「HQ」で本部に入る
    const hq2 = client('host');
    await waitFor('本部2がつながる', () => hq2.state.phase === 'ready' && hq2.state.host?.total === 4);
    expect(hq2.state.host?.hqs).toBe(1);
    // 入った瞬間に、救護の呼び出しが本部に出て、呼んだ本人にも「本部がいる」と返る
    expect(hq2.state.host?.sos?.length).toBe(1);
    await waitFor('呼んだ本人に本部が戻ったと返る', () => typeof caller.state.me?.sos?.hq === 'number');
    hq2.command('sos-ack', { rid: String(hq2.state.host!.sos![0].id) });
    await waitFor('本部が見た', () => caller.state.me?.sos?.status === 'ack');

    // そのまま次の試合へ進められる
    hq2.command('assign');
    await waitFor('本部2の配役', () => hq2.state.game?.stage === 'assigned' && hq2.state.game.round === 2 && players.every((p) => p.state.game?.round === 2));
    hq2.command('start');
    await waitFor('本部2の開始', () => players.every((p) => p.state.game?.stage === 'timer'));

    // 予備の本部がもう1台入ると、どちらの本部にも「2台」と出る。1台が抜ければ「1台」に戻る
    const hq3 = client('host');
    await waitFor('本部が2台', () => hq2.state.host?.hqs === 2 && hq3.state.host?.hqs === 2);
    hq3.stop();
    await waitFor('本部が1台に戻る', () => hq2.state.host?.hqs === 1);
    // 共通設定のつなぎ（dev）はずっとつながっているが、台数には入っていない。設定は変えられる
    expect(dev.state.host?.hqs).toBe(1);
  }, 120_000);
});
