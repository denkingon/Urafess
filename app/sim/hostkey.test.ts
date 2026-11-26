/**
 * 主催者の合言葉の確認。手元に本物のサーバー（wrangler dev）を、日本語と空白の入った合言葉で立てる。
 * - 空白なし・大文字・全角で打っても主催者として入れる。1字ちがえば入れない
 * - 合言葉を確かめる口（/key）は 204 か 403 だけを返す
 * - 記録の保存（/log）は、合言葉を % の形でヘッダーに載せて通る（日本語はそのままではヘッダーに載せられない）
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { GameClient, type KeyValueStore } from '../src/client/core/game-client';
import { encodeHostKey } from '../src/shared/hostkey';

const PORT = Number(process.env.HOSTKEY_PORT ?? 8805);
const TOKEN = 'UraHQ'; // 主催者の鍵は本部の名前だけ
/** 前の合言葉（Cloudflare の HOST_TOKEN に入っていたもの）。もう効かないことを確かめる */
const OLD_KEY = 'urafess with no precedent';
const GAME = `key${Date.now()}`;
const BASE = `http://127.0.0.1:${PORT}`;
const WS_URL = `ws://127.0.0.1:${PORT}/api/game/${GAME}/ws`;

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

const check = (typed: string) => fetch(`${BASE}/api/game/${GAME}/key`, { headers: { 'x-host-token': encodeHostKey(typed) } });

let server: ChildProcess | null = null;

async function startServer(): Promise<void> {
  server = spawn(
    'npx',
    ['wrangler', 'dev', '--port', String(PORT), '--ip', '127.0.0.1', '--persist-to', mkdtempSync(join(tmpdir(), 'urafess-key-')), '--var', `HOST_TOKEN:${OLD_KEY}`],
    { cwd: process.cwd(), detached: true, stdio: 'ignore', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } },
  );
  const end = Date.now() + 90_000;
  while (Date.now() < end) {
    try {
      if ((await check(TOKEN)).status === 204) return;
    } catch {
      // まだ立ち上がっていない
    }
    await sleep(300);
  }
  throw new Error('サーバーが立ち上がらない');
}

const clients: GameClient[] = [];

function host(token: string): GameClient {
  const c = new GameClient(
    { url: WS_URL, gameId: GAME, now: () => Date.now(), storage: memoryStore(), createSocket: (u) => new WebSocket(u) as never },
    { kind: 'host', token },
  );
  clients.push(c);
  c.start();
  return c;
}

describe('主催者の鍵は本部の名前だけ', () => {
  afterAll(() => {
    for (const c of clients) c.stop();
    if (server?.pid) {
      try {
        process.kill(-server.pid, 'SIGTERM');
      } catch {
        // もう終わっている
      }
    }
  });

  it('HQ・UraHQ は通る。前の合言葉・ちがう字・空は通らない', async () => {
    await startServer();
    for (const typed of ['UraHQ', 'urahq', 'Ura HQ', 'HQ', 'hq', 'Hq', 'ＨＱ']) expect((await check(typed)).status, typed).toBe(204);
    for (const typed of [OLD_KEY, 'Urafess no', 'H', 'HQ2', 'UraHO']) expect((await check(typed)).status, typed).toBe(403);
    expect((await fetch(`${BASE}/api/game/${GAME}/key`)).status).toBe(403);
    // 合言葉を変える口は無くなった：POST しても鍵は変わらない
    await fetch(`${BASE}/api/game/${GAME}/key`, { method: 'POST', headers: { 'x-host-token': 'HQ', 'content-type': 'application/json' }, body: JSON.stringify({ key: 'atarashii kagi' }) });
    expect((await check('atarashii kagi')).status).toBe(403);
    // 記録・写真・中身も、本部の名前で取れて、前の合言葉では取れない
    for (const path of ['log', 'photos', 'debug']) {
      expect((await fetch(`${BASE}/api/game/${GAME}/${path}`, { headers: { 'x-host-token': 'HQ' } })).status, path).toBe(200);
      expect((await fetch(`${BASE}/api/game/${GAME}/${path}`, { headers: { 'x-host-token': encodeHostKey(OLD_KEY) } })).status, path).toBe(403);
    }
  }, 120_000);

  it('つなぐ：HQ は主催者で入る。前の合言葉は断られる', async () => {
    const ok = host('HQ');
    await waitFor('HQ で主催者として入る', () => ok.state.phase === 'ready' && ok.state.host !== null);
    const old = host(OLD_KEY);
    await waitFor('前の合言葉は断られる', () => old.state.phase === 'denied');
  }, 60_000);
});
