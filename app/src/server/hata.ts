import { DurableObject } from 'cloudflare:workers';
import {
  HATA_DEFAULT,
  countSides,
  mergeRules,
  newPlayer,
  newState,
  other,
  ownShare,
  step,
  toLocal,
  viewOf,
  type HataEvent,
  type HataMember,
  type HataResult,
  type HataRules,
  type HataSnap,
  type HataState,
  type Side,
} from '../shared/hata';
import { SCRIPT_BOTS, scriptPositions, type ScriptMemo } from '../shared/hata-script';
import { isHQName } from '../shared/hostkey';
import type { Env } from './room';

/**
 * 旗（最小版）の部屋（/api/hata/<部屋>/…）。試作の棚の「旗」だけがつなぐ。本番のゲームの部屋（GameRoom）とは別のもの。
 *
 * /api/hata/<部屋>/ws?d=端末   … スマホがつなぐ WebSocket。位置を送り、試合中は1秒ごとに「自分の画面に映すもの」を受け取る
 * /api/hata/<部屋>/log?d=端末   … 記録（JSON）。?run=番号 で回を選ぶ。?ticks=0 で1秒ごとの行を省く
 * /api/hata/<部屋>/clear?d=端末 … 記録を消す（POST）
 *
 * ルールは shared/hata.ts。ここは、位置を集めて1秒ごとに進め、1人ずつに配り、あとで見るために書き残すだけ。
 *
 * 無料枠（1日にリクエスト10万・書き込み10万行。アラーム1回＝1リクエスト＋1行）を食わない作り（2026-12-02）：
 * - 1秒ごとのアラームは試合中だけ。試合の外では、何かが変わったとき（入る・出る・色・つまみ・位置）にだけ配る。
 *   旗ゲームの画面を開いたままのスマホがあっても、部屋は眠る
 * - 試合中に届いた位置は、1通ずつ書かず、その1秒の行（tick）にまとめて書く。読むとき（/log）に1通ずつの行（fix）へ戻す
 *
 * 記録には位置が入るので、見られる・消せるのは、その部屋に入ったことのあるスマホだけ（端末の印 d が鍵になる。
 * 部屋の名前はコードから分かるので、名前だけでは見せない）
 */

export const HATA_PATH = /^\/api\/hata\/([A-Za-z0-9_-]{1,40})\/(ws|log|clear)$/;

const DEVICE_RE = /^[A-Za-z0-9_-]{6,40}$/;
const TICK_MS = 1_000;
/** 試合の外：位置が届いても、配り直すのはこの間隔に1回まで（プレイヤー一覧の誤差 ±m のため） */
const LOBBY_CAST_MS = 5_000;
/** 試合の外：つながっていない人を名簿に残しておく時間 */
const STALE_MS = 10 * 60_000;
/** 1秒のあいだに書き残す位置の数の上限（多すぎる分は捨てる） */
const FIX_MAX = 400;
/** 位置の誤差がこれより大きいときは、その位置を使わない（前の位置のまま） */
const ACC_MAX_M = 50;
/** つながりが切れてからこの時間は、最後の位置にいることにする。過ぎたら「どの円の中にもいない」 */
const GONE_MS = 15_000;
/** 記録を残す回の数 */
const KEEP_RUNS = 8;

const noStore = { 'cache-control': 'no-store' };

interface Member {
  id: string;
  name: string;
  side: Side | null;
  /** 使っている位置（誤差が ACC_MAX_M 以内だった最後のもの） */
  lat: number | null;
  lon: number | null;
  /** いちばん新しく届いた誤差 */
  acc: number | null;
  /** 最後につながっていた時刻 */
  seen: number;
  /** 参加者の入口（/hata）から来た人：始める・やめる・ルール設定は受けない */
  guest?: boolean;
  /** 本部に入ったことのあるスマホ（本部の名前を持っている）：誰が始めた試合でも止められる */
  hq?: boolean;
}

interface Script {
  /** 始めた人 */
  by: string;
  side: Side;
  anchor: { x: number; y: number };
  fast: number;
  memo: ScriptMemo;
}

interface Saved {
  phase: 'lobby' | 'play';
  rules: HataRules;
  members: Record<string, Member>;
  game: HataState | null;
  origin: { lat: number; lon: number } | null;
  script: Script | null;
  run: number;
  lastTick: number;
  result: HataResult | null;
  /** いまの試合を始めた人（やめられるのは、この人と本部のスマホだけ） */
  by: string | null;
}

const fresh = (): Saved => ({ phase: 'lobby', rules: { ...HATA_DEFAULT }, members: {}, game: null, origin: null, script: null, run: 0, lastTick: 0, result: null, by: null });

export class HataRoom extends DurableObject<Env> {
  private readonly sql: SqlStorage;
  private s: Saved = fresh();
  /** 試合中に届いた位置。次の1秒の行にまとめて書く：[端末, 緯度, 経度, 誤差, 使ったか, 届いた時刻] */
  private fixes: [string, number, number, number, 0 | 1, number][] = [];
  /** 試合の外で、位置を受けて最後に配った時刻 */
  private lobbyCastAt = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => {
      this.sql.exec(`CREATE TABLE IF NOT EXISTS log (i INTEGER PRIMARY KEY AUTOINCREMENT, run INTEGER NOT NULL, at INTEGER NOT NULL, k TEXT NOT NULL, v TEXT NOT NULL)`);
      const saved = await ctx.storage.get<Saved>('room');
      if (saved) this.s = { ...fresh(), ...saved };
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const kind = HATA_PATH.exec(url.pathname)?.[2];
    if (kind === 'ws') return this.openSocket(request, url);
    if (kind !== 'log' && kind !== 'clear') return new Response('not found', { status: 404 });
    if (!this.wasHere(url.searchParams.get('d') ?? '')) return new Response('forbidden', { status: 403 });
    if (kind === 'log') return this.readLog(url);
    if (kind === 'clear') {
      if (request.method !== 'POST') return new Response('method not allowed', { status: 405 });
      this.sql.exec(`DELETE FROM log`);
      return Response.json({ ok: true }, { headers: noStore });
    }
    return new Response('not found', { status: 404 });
  }

  // ---------- つなぐ ----------

  private async openSocket(request: Request, url: URL): Promise<Response> {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
    const device = url.searchParams.get('d') ?? '';
    if (!DEVICE_RE.test(device)) return new Response('bad device', { status: 400 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
    // 同じスマホの前の接続は閉じる（開き直したとき、2つ残さない）
    for (const ws of this.ctx.getWebSockets()) {
      if (this.deviceOf(ws) === device) this.shut(ws, 4000, 'replaced');
    }
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ d: device });
    const now = Date.now();
    this.s.members[device] ??= { id: device, name: '', side: null, lat: null, lon: null, acc: null, seen: now };
    this.s.members[device].seen = now;
    const on = this.connected();
    if (this.s.phase === 'play') {
      // 試合中は、次の1秒でみんなに配る。アラームが無くなっていたら掛け直す
      if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(now + TICK_MS);
      this.send(server, this.snapFor(device, on));
    } else {
      // 試合の外は1秒ごとの動きが無いので、入った時にみんなへ配る
      this.prune(now, on);
      this.broadcast(on);
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  /** 試合の外：長くつながっていない人は名簿から外す */
  private prune(now: number, on: Set<string>): void {
    for (const m of Object.values(this.s.members)) {
      if (!on.has(m.id) && now - m.seen > STALE_MS) delete this.s.members[m.id];
    }
  }

  private deviceOf(ws: WebSocket): string | null {
    const a = ws.deserializeAttachment() as { d?: unknown } | null;
    return typeof a?.d === 'string' ? a.d : null;
  }

  private connected(except?: WebSocket): Set<string> {
    const on = new Set<string>();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue;
      const d = this.deviceOf(ws);
      if (d) on.add(d);
    }
    return on;
  }

  private shut(ws: WebSocket, code: number, reason: string): void {
    try {
      ws.close(code, reason);
    } catch {
      // すでに閉じている
    }
  }

  private send(ws: WebSocket, msg: unknown): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // 閉じかけ
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    this.shut(ws, code === 1005 || code === 1006 ? 1000 : code, reason);
    await this.left(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.left(ws);
  }

  /** つながりが切れた。試合の外は1秒ごとの動きが無いので、ここで残りの人へ配る（試合中は次の1秒で配る） */
  private async left(ws: WebSocket): Promise<void> {
    const now = Date.now();
    const id = this.deviceOf(ws);
    const on = this.connected(ws);
    const m = id ? this.s.members[id] : null;
    if (m && !on.has(m.id)) m.seen = now;
    if (this.s.phase === 'play') return;
    this.prune(now, on);
    await this.save();
    this.broadcast(on, ws);
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string' || raw.length > 2_000) return;
    const id = this.deviceOf(ws);
    const m = id ? this.s.members[id] : null;
    if (!id || !m) return;
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }
    const now = Date.now();
    m.seen = now;
    switch (msg.t) {
      case 'pos': {
        const { lat, lon, acc } = msg;
        if (typeof lat !== 'number' || typeof lon !== 'number' || typeof acc !== 'number') return;
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(acc) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
        m.acc = Math.round(acc);
        const ok = acc <= ACC_MAX_M;
        if (ok) {
          m.lat = lat;
          m.lon = lon;
          this.s.origin ??= { lat, lon };
        }
        if (this.s.phase === 'play') {
          // 書くのも配るのも次の1秒（1通ごとに1行書くと、25人・1時間で書き込みの無料枠を使い切る）
          if (this.fixes.length < FIX_MAX) this.fixes.push([id, lat, lon, m.acc, ok ? 1 : 0, now]);
          return;
        }
        // 試合の外：プレイヤー一覧の誤差のために配る。LOBBY_CAST_MS に1回まで。眠っても位置が残るように、配る時に覚える
        if (now - this.lobbyCastAt < LOBBY_CAST_MS) return;
        this.lobbyCastAt = now;
        break;
      }
      case 'me': {
        if (typeof msg.name === 'string') m.name = msg.name.normalize('NFKC').trim().slice(0, 12);
        m.guest = msg.guest === true;
        m.hq = !m.guest && isHQName(msg.key);
        // 色は試合の外でだけ選べる（試合の中の色は、ルールが決める）。試合の途中で来た人は、色を選んだ時に入る
        const playing = this.s.game?.players.some((p) => p.id === id) ?? false;
        if (!playing && (msg.side === 0 || msg.side === 1 || msg.side === null)) m.side = msg.side;
        break;
      }
      case 'rules':
        if (this.s.phase !== 'lobby' || m.guest) return;
        this.s.rules = mergeRules(this.s.rules, msg.rules);
        break;
      case 'start':
        if (this.s.phase !== 'lobby' || m.side === null || m.guest) return;
        this.start(id, now, msg.script === true, msg.fast);
        await this.ctx.storage.setAlarm(now + TICK_MS);
        break;
      case 'stop':
        // 30人の誰かが触れて全員の試合が止まらないように：止められるのは、始めた人と本部のスマホだけ
        if (this.s.phase !== 'play' || !this.canStop(id)) return;
        this.finish(now, 'stopped');
        break;
      default:
        return;
    }
    await this.save();
    this.broadcast();
  }

  // ---------- 試合 ----------

  private start(by: string, now: number, script: boolean, fast: unknown): void {
    const on = this.connected();
    const players = Object.values(this.s.members)
      .filter((m) => on.has(m.id) && m.side !== null)
      .map((m) => newPlayer(m.id, m.side as Side));
    const me = this.s.members[by];
    this.s.script = null;
    if (script) {
      const side = me.side as Side;
      const anchor = me.lat !== null && me.lon !== null && this.s.origin ? toLocal(this.s.origin, me.lat, me.lon) : { x: 0, y: 0 };
      this.s.script = { by, side, anchor, fast: fast === 4 || fast === 8 ? fast : 1, memo: { runAt: null } };
      for (const b of SCRIPT_BOTS) players.push(newPlayer(b.id, b.foe ? other(side) : side));
    }
    this.s.game = newState(players);
    this.s.by = by;
    this.s.phase = 'play';
    this.s.run += 1;
    this.s.lastTick = now;
    this.s.result = null;
    this.fixes = [];
    this.sql.exec(`DELETE FROM log WHERE run <= ?`, this.s.run - KEEP_RUNS);
    this.write(now, 'start', {
      rules: this.s.rules,
      origin: this.s.origin,
      script: script ? { by, fast: this.s.script?.fast } : null,
      // 始まる前に届いていた位置も残す（止まっているスマホは、始まったあと位置を出し直さないことがある）
      players: players.map((p) => {
        const m = this.s.members[p.id];
        return { id: p.id, side: p.side, name: this.nameOf(p.id), lat: m?.lat ?? null, lon: m?.lon ?? null, acc: m?.acc ?? null };
      }),
    });
  }

  private finish(now: number, why: HataResult['why']): void {
    const g = this.s.game;
    if (!g) return;
    this.s.result = { counts: countSides(g), sec: Math.round(g.t), why };
    this.s.phase = 'lobby';
    this.write(now, 'end', this.s.result);
    this.s.game = null;
    this.s.script = null;
    this.s.by = null;
  }

  private canStop(id: string): boolean {
    return this.s.phase === 'play' && (this.s.by === id || this.s.members[id]?.hq === true);
  }

  private nameOf(id: string): string {
    return this.s.members[id]?.name || SCRIPT_BOTS.find((b) => b.id === id)?.name || '';
  }

  /** 試合中の1秒ごと：位置を入れて、ルールを進めて、配る。試合が終わったら掛け直さない（部屋は眠る） */
  async alarm(): Promise<void> {
    // 試合の外に来たアラーム（「やめる」の直後に残っていた1回、前の版が掛けたもの）は何もしない
    if (this.s.phase !== 'play' || !this.s.game) return;
    const now = Date.now();
    const on = this.connected();
    for (const id of on) {
      const m = this.s.members[id];
      if (m) m.seen = now;
    }
    this.advance(now, on);
    await this.save();
    this.broadcast(on);
    if (this.s.phase === 'play') await this.ctx.storage.setAlarm(Date.now() + TICK_MS);
  }

  private advance(now: number, on: Set<string>): void {
    const g = this.s.game as HataState;
    const sc = this.s.script;
    // あとから来た人（色を選んである人）も数に入れる
    for (const m of Object.values(this.s.members)) {
      if (on.has(m.id) && m.side !== null && !g.players.some((p) => p.id === m.id)) {
        g.players.push(newPlayer(m.id, m.side));
        this.write(now, 'join', { id: m.id, side: m.side, name: m.name });
      }
    }
    for (const p of g.players) {
      const m = this.s.members[p.id];
      if (!m) continue; // 偽の人は下で置く
      const alive = now - m.seen <= GONE_MS;
      if (alive && m.lat !== null && m.lon !== null && this.s.origin) {
        Object.assign(p, toLocal(this.s.origin, m.lat, m.lon), { here: true });
      } else if (alive && sc) {
        // ひとりで見る：位置が取れないスマホ（机の上・屋内）は、始めた場所に立っていることにする
        Object.assign(p, sc.anchor, { here: true });
      } else {
        p.here = false;
      }
    }
    const total = (Math.max(0, Math.min(5_000, now - this.s.lastTick)) / 1000) * (sc?.fast ?? 1);
    this.s.lastTick = now;
    const parts = Math.max(1, Math.ceil(total));
    const events: HataEvent[] = [];
    for (let i = 0; i < parts && !g.over; i++) {
      if (sc) {
        const mine = g.players.find((p) => p.id === sc.by);
        const flag = g.flags.find((f) => f.id === (mine?.flag ?? mine?.bound));
        const at = scriptPositions(g.t, sc.memo, flag ? ownShare(other(sc.side), flag.q) : null);
        for (const p of g.players) {
          const pos = at[p.id];
          if (pos) Object.assign(p, { x: sc.anchor.x + pos.x, y: sc.anchor.y + pos.y, here: true });
        }
      }
      events.push(...step(g, total / parts, this.s.rules));
    }
    for (const e of events) this.write(now, 'ev', { ...e, t: Math.round(g.t * 10) / 10 });
    const r1 = (x: number) => Math.round(x * 10) / 10;
    this.write(now, 'tick', {
      t: r1(g.t),
      flags: g.flags.map((f) => [f.id, Math.round(f.q * 1000) / 1000, f.n[0], f.n[1], f.out[0], f.out[1], f.slow ? 1 : 0]),
      players: g.players.map((p) => [p.id, p.side, p.st === 'lost' ? 'lost' : p.bound !== null ? 'away' : p.flag !== null ? 'in' : 'out', p.here ? r1(p.x) : null, p.here ? r1(p.y) : null]),
      // この1秒に届いた位置（読むときに、1通ずつの行 fix に戻す）
      ...(this.fixes.length ? { fix: this.fixes } : {}),
    });
    this.fixes = [];
    if (g.over) this.finish(now, g.t >= this.s.rules.matchSec ? 'time' : 'one-color');
  }

  // ---------- 配る ----------

  private snapFor(id: string, on: Set<string>): HataSnap {
    const { phase, rules, game, run, result } = this.s;
    const me = this.s.members[id];
    const members: HataMember[] = [];
    if (game) {
      for (const p of game.players) {
        const m = this.s.members[p.id];
        members.push({
          name: this.nameOf(p.id),
          side: p.side,
          on: m ? on.has(p.id) : true,
          acc: m ? m.acc : null,
          rough: m ? m.acc !== null && m.acc > ACC_MAX_M : false,
          bot: !m,
          you: p.id === id,
          mode: viewOf(game, p.id)?.mode ?? null,
        });
      }
    } else {
      for (const m of Object.values(this.s.members)) {
        if (!on.has(m.id)) continue;
        members.push({ name: m.name, side: m.side, on: true, acc: m.acc, rough: m.acc !== null && m.acc > ACC_MAX_M, bot: false, you: m.id === id, mode: null });
      }
    }
    const counts: [number, number] = game ? countSides(game) : [members.filter((m) => m.side === 0).length, members.filter((m) => m.side === 1).length];
    return {
      t: 's',
      phase,
      rules,
      left: game ? Math.max(0, Math.round(rules.matchSec - game.t)) : null,
      you: { name: me?.name ?? '', side: game?.players.find((p) => p.id === id)?.side ?? me?.side ?? null, view: game ? viewOf(game, id) : null, boss: this.canStop(id) },
      members,
      flags: game ? game.flags.map((f) => ({ id: f.id, q: f.q, n: f.n, out: f.out, live: f.live })) : [],
      counts,
      script: this.s.script !== null,
      run,
      result,
    };
  }

  private broadcast(on: Set<string> = this.connected(), except?: WebSocket): void {
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue;
      const d = this.deviceOf(ws);
      if (d) this.send(ws, this.snapFor(d, on));
    }
  }

  // ---------- 残す ----------

  private async save(): Promise<void> {
    await this.ctx.storage.put('room', this.s);
  }

  private write(at: number, k: string, v: unknown): void {
    this.sql.exec(`INSERT INTO log (run, at, k, v) VALUES (?, ?, ?, ?)`, this.s.run, at, k, JSON.stringify(v));
  }

  /** この端末は、この部屋に入ったことがあるか（いまいる人か、残っている記録のどれかの回に出た人） */
  private wasHere(device: string): boolean {
    if (!DEVICE_RE.test(device)) return false;
    if (this.s.members[device]) return true;
    for (const r of this.sql.exec<{ v: string }>(`SELECT v FROM log WHERE k IN ('start', 'join')`)) {
      try {
        const v = JSON.parse(r.v) as { id?: string; players?: { id: string }[] };
        if (v.id === device || v.players?.some((p) => p.id === device)) return true;
      } catch {
        // 壊れた行は見ない
      }
    }
    return false;
  }

  private readLog(url: URL): Response {
    const runs = this.sql.exec<{ run: number; first: number; rows: number }>(`SELECT run, MIN(at) AS first, COUNT(*) AS rows FROM log GROUP BY run ORDER BY run`).toArray();
    const want = Number(url.searchParams.get('run') ?? runs[runs.length - 1]?.run ?? 0);
    const ticks = url.searchParams.get('ticks') !== '0';
    const rows: unknown[] = [];
    for (const r of this.sql.exec<{ at: number; k: string; v: string }>(`SELECT at, k, v FROM log WHERE run = ? ORDER BY i`, want)) {
      if (!ticks && (r.k === 'tick' || r.k === 'fix')) continue;
      let v: unknown = null;
      try {
        v = JSON.parse(r.v);
      } catch {
        // 壊れた行は中身なしで残す
      }
      // 試合中の位置は tick の行にまとめて書いてある。前の形（1通＝1行の fix）に戻して返す
      const packed = r.k === 'tick' ? (v as { fix?: unknown } | null)?.fix : undefined;
      if (Array.isArray(packed)) {
        for (const f of packed as [string, number, number, number, 0 | 1, number][]) {
          rows.push({ at: f[5], k: 'fix', v: { id: f[0], lat: f[1], lon: f[2], acc: f[3], used: f[4] === 1 } });
        }
        delete (v as { fix?: unknown }).fix;
      }
      rows.push({ at: r.at, k: r.k, v });
    }
    return new Response(JSON.stringify({ runs, run: want, rows }), { headers: { 'content-type': 'application/json; charset=utf-8', ...noStore } });
  }
}
