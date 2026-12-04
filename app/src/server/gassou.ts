import { DurableObject } from 'cloudflare:workers';
import { clampBpm, freeSlot, songById, stepAt, type GassouMember, type GassouSnap, type Run } from '../shared/gassou';
import type { Env } from './room';

/**
 * 合奏の部屋（/api/gassou/<部屋>/ws?d=端末）。UraDev の「合奏」と、参加者の入口（/gassou）だけがつなぐ。本番のゲームの部屋とは別。
 *
 * ここがするのは3つだけ：つないだスマホに音の席を配る・指揮が選んだ曲といまの歩を配る・動きの大きさを指揮のスマホへ渡す。
 * 音を鳴らすのは各スマホ。自動で進めるときも、1拍ごとには送らない（始めた時刻と速さだけを配り、各スマホが数える）。
 *
 * 無料枠（1日にリクエスト10万）：アラームは使わない。何かが変わったとき（入る・出る・曲・歩・速さ）にだけ配る。
 * 動きの大きさは、スマホの側で「大きく変わったときだけ、1秒に2回まで」に絞って送ってくる
 */

export const GASSOU_PATH = /^\/api\/gassou\/([A-Za-z0-9_-]{1,40})\/ws$/;

const DEVICE_RE = /^[A-Za-z0-9_-]{6,40}$/;
/** つながっていない人の席を取っておく時間（ポケットで切れても、戻れば同じ音） */
const KEEP_SLOT_MS = 30 * 60_000;

interface Seat {
  slot: number;
  /** 最後につながっていた時刻 */
  seen: number;
}

interface Saved {
  song: string;
  step: number;
  run: Run | null;
  seats: Record<string, Seat>;
}

interface Tag {
  d: string;
  name?: string;
  cond?: boolean;
  /** つないだ順（席を配り直すとき、早く来た人から若い番号） */
  at?: number;
}

const fresh = (): Saved => ({ song: 'free', step: 0, run: null, seats: {} });

export class GassouRoom extends DurableObject<Env> {
  private s: Saved = fresh();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get<Saved>('room');
      if (saved) this.s = { ...fresh(), ...saved };
    });
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
    const device = new URL(request.url).searchParams.get('d') ?? '';
    if (!DEVICE_RE.test(device)) return new Response('bad device', { status: 400 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
    // 同じスマホの前の接続は閉じる
    for (const ws of this.ctx.getWebSockets()) {
      if (this.tagOf(ws)?.d === device) this.shut(ws, 4000, 'replaced');
    }
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ d: device, at: Date.now() } satisfies Tag);
    return new Response(null, { status: 101, webSocket: client });
  }

  private tagOf(ws: WebSocket): Tag | null {
    const a = ws.deserializeAttachment() as Tag | null;
    return a && typeof a.d === 'string' ? a : null;
  }

  private sockets(except?: WebSocket): { ws: WebSocket; tag: Tag }[] {
    const out: { ws: WebSocket; tag: Tag }[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue;
      const tag = this.tagOf(ws);
      if (tag) out.push({ ws, tag });
    }
    return out;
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

  private async save(): Promise<void> {
    await this.ctx.storage.put('room', this.s);
  }

  /** 名乗った（音を鳴らす人）のに席が無ければ配る。古い席は捨てる */
  private seat(device: string, now: number, on: Set<string>): void {
    for (const [id, seat] of Object.entries(this.s.seats)) {
      if (!on.has(id) && now - seat.seen > KEEP_SLOT_MS) delete this.s.seats[id];
    }
    const had = this.s.seats[device];
    if (had) {
      had.seen = now;
      return;
    }
    this.s.seats[device] = { slot: freeSlot(Object.values(this.s.seats).map((x) => x.slot)), seen: now };
  }

  private broadcast(except?: WebSocket): void {
    const list = this.sockets(except).filter((x) => x.tag.name !== undefined);
    const members: GassouMember[] = list.map(({ tag }) => ({
      id: tag.d,
      name: tag.name ?? '',
      slot: tag.cond ? null : (this.s.seats[tag.d]?.slot ?? null),
      cond: tag.cond === true,
    }));
    members.sort((a, b) => (a.slot ?? -1) - (b.slot ?? -1));
    for (const { ws, tag } of list) {
      const snap: GassouSnap = { t: 's', song: this.s.song, step: this.s.step, run: this.s.run, members, you: tag.cond ? null : (this.s.seats[tag.d]?.slot ?? null) };
      this.send(ws, snap);
    }
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string' || raw.length > 1_000) return;
    const tag = this.tagOf(ws);
    if (!tag) return;
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }
    const now = Date.now();
    switch (msg.t) {
      case 'ping':
        if (typeof msg.a === 'number') this.send(ws, { t: 'pong', a: msg.a, s: now });
        return;
      case 'lv': {
        // 動きの大きさ：指揮のスマホへそのまま渡す（覚えない）
        const v = typeof msg.v === 'number' && Number.isFinite(msg.v) ? Math.max(0, Math.min(1, Math.round(msg.v * 100) / 100)) : null;
        if (v === null) return;
        for (const x of this.sockets(ws)) if (x.tag.cond) this.send(x.ws, { t: 'lv', id: tag.d, v });
        return;
      }
      case 'me': {
        const name = typeof msg.name === 'string' ? msg.name.trim().slice(0, 12) : '';
        const cond = msg.cond === true;
        ws.serializeAttachment({ ...tag, name, cond } satisfies Tag);
        if (!cond) {
          const on = new Set(this.sockets().map((x) => x.tag.d));
          this.seat(tag.d, now, on);
          await this.save();
        }
        this.broadcast();
        return;
      }
    }
    // ここから下は指揮のスマホだけ
    if (!tag.cond) return;
    const song = songById(this.s.song);
    // 自動で進めている途中に何かを変えたら、いまの歩から数え直す
    const cur = stepAt(song, this.s.step, this.s.run, now);
    switch (msg.t) {
      case 'song': {
        if (typeof msg.id !== 'string') return;
        const next = songById(msg.id);
        this.s.song = next.id;
        this.s.step = 0;
        this.s.run = null;
        break;
      }
      case 'step': {
        if (typeof msg.i !== 'number' || !Number.isFinite(msg.i)) return;
        const len = song.steps.length;
        this.s.step = ((Math.round(msg.i) % len) + len) % len;
        // 自動の途中で押したら、その歩から同じ速さで続ける
        if (this.s.run) this.s.run = { at: now, from: this.s.step, bpm: this.s.run.bpm };
        break;
      }
      case 'run': {
        this.s.step = cur;
        // 少し先から数え始める（届くまでの間に、1拍目を飛ばさない）
        this.s.run = typeof msg.bpm === 'number' && Number.isFinite(msg.bpm) ? { at: now + 300, from: cur, bpm: clampBpm(msg.bpm) } : null;
        break;
      }
      case 'reslot': {
        // 席を詰めて配り直す：いまつながっている人だけ、来た順に 0,1,2…
        const players = this.sockets()
          .filter((x) => x.tag.name !== undefined && !x.tag.cond)
          .sort((a, b) => (this.s.seats[a.tag.d]?.slot ?? 1e9) - (this.s.seats[b.tag.d]?.slot ?? 1e9) || (a.tag.at ?? 0) - (b.tag.at ?? 0));
        this.s.seats = {};
        players.forEach((x, i) => (this.s.seats[x.tag.d] = { slot: i, seen: now }));
        break;
      }
      default:
        return;
    }
    await this.save();
    this.broadcast();
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    this.shut(ws, code === 1005 || code === 1006 ? 1000 : code, reason);
    this.left(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.left(ws);
  }

  private left(ws: WebSocket): void {
    const tag = this.tagOf(ws);
    const seat = tag ? this.s.seats[tag.d] : null;
    if (seat) seat.seen = Date.now();
    this.broadcast(ws);
  }
}
