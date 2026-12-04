import type { HataUp, Side } from '../../shared/hata';
import type { ServerMsg } from '../../shared/protocol';
import { SoundListener } from '../sound/listener';
import { buildGame, buildGassou, buildHata, chatOf, decodeScene, glowOf, matesOf, ME_NAME, myPos, noticeOf, type Scene } from './scene';

/**
 * デバック（名前の欄に「デバック」）の、画面1枚ぶんの「にせもの」。URL に ?dbk=場面 があるときだけ効く。
 *
 * - サーバーにはつながない：WebSocket を、場面から知らせを作る「にせのサーバー」に差し替える
 *   （参加者・本部・管理人画面・UraDev の共通設定＝ゲームの部屋、旗ゲーム＝旗の部屋）
 * - 覚えておく値（localStorage・sessionStorage）は、このページを開いている間だけの入れ物にする。
 *   本物の自分の名前・本部の合言葉には触れない。開くたびに、場面に合わせた値を最初から入れる
 * - 位置・動き・マイク・許可の問い合わせも、にせものにする（スマホの確認は出さない）
 * - /api/ への問い合わせ（写真・記録など）は、つながっていない扱いで返す
 *
 * 操作盤（/debakku）とは postMessage で話す（同じ出どころからのものだけ受ける）：
 *   { t: 'dbk-scene', scene } 場面を変える（つないだまま、新しい知らせを流す）
 * こちらからは、つながったら { t: 'dbk-hello' } を送る。
 */

const params = new URLSearchParams(location.search);
const first = decodeScene(params.get('dbk'));

/** デバックの中の画面か */
export const inDebakku = first !== null;

if (first) install(first);

function install(start: Scene): void {
  let scene = start;
  const t0 = Date.now();
  /** 場面を変えた時刻（タイマーはここから進む） */
  let anchor = t0;
  document.documentElement.dataset.dbk = '1';
  // 合奏：「はじめる」の幕は、はじめる前の場面でだけ出す（ほかの場面は、はじめたあとの画面）
  document.documentElement.dataset.dbkGate = scene.screen === 'gassou' && scene.gassou.look === 'gate' ? '1' : '0';

  // ---------- 覚えておく値：このページの間だけ ----------
  const mem = (init: Record<string, string>): Storage => {
    const m = new Map<string, string>(Object.entries(init));
    return {
      get length() {
        return m.size;
      },
      clear: () => m.clear(),
      getItem: (k: string) => (m.has(String(k)) ? m.get(String(k))! : null),
      key: (i: number) => [...m.keys()][i] ?? null,
      removeItem: (k: string) => void m.delete(String(k)),
      setItem: (k: string, v: string) => void m.set(String(k), String(v)),
    } as Storage;
  };
  const seed: Record<string, string> = {};
  if (scene.screen === 'player' || scene.screen === 'hata') {
    if (scene.entry !== 'name' || scene.screen === 'hata') seed['urafess:main:me'] = JSON.stringify({ pid: 'p1', key: 'k1', num: 1, name: ME_NAME });
  } else {
    seed['urafess:host-token'] = 'UraHQ';
    seed['urafess:host-device'] = '1';
    if (scene.screen === 'hq') seed['urafess:hq'] = '1';
  }
  if (scene.jail === 'dq') seed['urafess.dq'] = 'main:3';
  if (scene.screen === 'hata' && scene.hata.phase !== 'lobby') seed['urafess:hata-side'] = String(scene.hata.side);
  // 配役のドラムロール：役が出たあとの場面では、もう止めたことにする
  if (scene.stage !== 'drum') seed['urafess:seen:main'] = '3';
  const local = mem(seed);
  const session = mem(scene.screen === 'uradev' ? { 'urafess:dev-tab': scene.uradev.t, 'urafess:dev-page': scene.uradev.page } : {});
  Object.defineProperty(window, 'localStorage', { value: local, configurable: true });
  Object.defineProperty(window, 'sessionStorage', { value: session, configurable: true });

  // ---------- にせのサーバー ----------
  const socks = new Set<FakeSocket>();
  /** 本部（host で入ったつなぎ）か */
  const hostOf = new WeakMap<FakeSocket, boolean>();
  /** 旗：選んだ色 */
  let hataSide: Side | null = scene.screen === 'hata' && scene.hata.phase !== 'lobby' ? scene.hata.side : null;
  let hataName = ME_NAME;
  let wish: 'oni' | 'runner' | null = null;

  class FakeSocket {
    static readonly CONNECTING = 0;
    static readonly OPEN = 1;
    static readonly CLOSING = 2;
    static readonly CLOSED = 3;
    readonly CONNECTING = 0;
    readonly OPEN = 1;
    readonly CLOSING = 2;
    readonly CLOSED = 3;
    readyState = 0;
    binaryType = 'blob';
    bufferedAmount = 0;
    extensions = '';
    protocol = '';
    onopen: ((ev: Event) => void) | null = null;
    onmessage: ((ev: MessageEvent) => void) | null = null;
    onclose: ((ev: CloseEvent) => void) | null = null;
    onerror: ((ev: Event) => void) | null = null;
    private ls = new Map<string, Set<(ev: Event) => void>>();
    readonly kind: 'game' | 'hata' | 'gassou' | 'none';
    constructor(readonly url: string) {
      this.kind = url.includes('/api/hata/') ? 'hata' : url.includes('/api/gassou/') ? 'gassou' : url.includes('/api/game/') ? 'game' : 'none';
      setTimeout(() => {
        if (this.readyState !== 0) return;
        if (!scene.online || this.kind === 'none') {
          this.readyState = 3;
          this.fire('close', new CloseEvent('close', { code: 1006 }));
          return;
        }
        this.readyState = 1;
        socks.add(this);
        this.fire('open', new Event('open'));
      }, 60);
    }
    addEventListener(type: string, fn: (ev: Event) => void): void {
      if (!this.ls.has(type)) this.ls.set(type, new Set());
      this.ls.get(type)!.add(fn);
    }
    removeEventListener(type: string, fn: (ev: Event) => void): void {
      this.ls.get(type)?.delete(fn);
    }
    dispatchEvent(): boolean {
      return true;
    }
    fire(type: string, ev: Event): void {
      const on = (this as unknown as Record<string, ((e: Event) => void) | null>)[`on${type}`];
      try {
        on?.call(this, ev);
      } catch (e) {
        console.error(e);
      }
      for (const fn of this.ls.get(type) ?? []) {
        try {
          fn.call(this, ev);
        } catch (e) {
          console.error(e);
        }
      }
    }
    deliver(msg: unknown): void {
      if (this.readyState !== 1) return;
      this.fire('message', new MessageEvent('message', { data: JSON.stringify(msg) }));
    }
    send(data: string): void {
      if (this.readyState !== 1) return;
      let m: Record<string, unknown>;
      try {
        m = JSON.parse(data) as Record<string, unknown>;
      } catch {
        return;
      }
      // 返事は少しあとで（本物のサーバーと同じく、送った瞬間には届かない）
      setTimeout(() => (this.kind === 'hata' ? hataRecv(this, m as HataUp) : this.kind === 'gassou' ? gassouRecv(this, m as { t?: string }) : gameRecv(this, m)), 15);
    }
    close(code = 1000): void {
      if (this.readyState >= 2) return;
      this.readyState = 3;
      socks.delete(this);
      this.fire('close', new CloseEvent('close', { code }));
    }
  }

  const now = () => Date.now();

  function snapFor(sock: FakeSocket): ServerMsg {
    const { game, me, host } = buildGame(scene, now(), anchor);
    // 待合室で選んだ配役の希望は、その場で返す（押した手ごたえのため）
    if (wish) me.wish = wish;
    return hostOf.get(sock) ? { t: 'snap', now: now(), game, host } : { t: 'snap', now: now(), game, me };
  }

  /** 場面のぜんぶを1つのつなぎに流す（つないだとき・場面を変えたとき） */
  function pushAll(sock: FakeSocket, withNotice: boolean): void {
    const host = hostOf.get(sock) === true;
    sock.deliver(snapFor(sock));
    sock.deliver({ t: 'chat', s: now(), reset: true, msgs: chatOf(scene, now(), host), team: [{ num: 4, name: 'みく' }, { num: 6, name: 'はると' }, { num: 7, name: 'さくら' }] });
    sock.deliver({ t: 'glow', s: now(), runs: glowOf(scene, now()) });
    const mates = matesOf(scene, now(), host);
    sock.deliver({ t: 'mates', s: now(), scope: host ? 'all' : mates.length ? (scene.role === 'oni' ? 'oni' : 'runner') : 'none', people: mates });
    const n = noticeOf(scene);
    if (withNotice && n && !host) sock.deliver({ t: 'notice', kind: n.kind, other: n.other, at: now() });
  }

  function gameRecv(sock: FakeSocket, m: Record<string, unknown>): void {
    switch (m.t) {
      case 'ping':
        sock.deliver({ t: 'pong', id: m.id, a: m.a, s: now() });
        return;
      case 'host':
        hostOf.set(sock, true);
        pushAll(sock, false);
        return;
      case 'resume':
        if (scene.entry === 'known' && scene.screen === 'player') {
          sock.deliver({ t: 'known', name: ME_NAME });
          return;
        }
        sock.deliver({ t: 'welcome', pid: 'p1', key: 'k1', num: 1, name: ME_NAME });
        pushAll(sock, true);
        return;
      case 'join':
      case 'enter': {
        // 名前を入れて「入る」を押した：入れたことにして、待合室などの場面へ
        const name = typeof m.name === 'string' && m.name.trim() ? m.name.trim().slice(0, 20) : ME_NAME;
        scene = { ...scene, entry: 'in' };
        sock.deliver({ t: 'welcome', pid: 'p1', key: 'k1', num: 1, name });
        pushAll(sock, true);
        return;
      }
      case 'wish':
        wish = m.role === 'oni' || m.role === 'runner' ? m.role : null;
        sock.deliver(snapFor(sock));
        return;
      default:
        // 長押し・チャット・本部の操作などは受け取るだけ（場面は操作盤で変える）
        return;
    }
  }

  /** 合奏：名乗ったら部屋の様子を返す。指揮のスマホには、ほかの人の動きの大きさも流す */
  const gassouCond = new WeakMap<FakeSocket, boolean>();
  function gassouRecv(sock: FakeSocket, m: { t?: string; cond?: boolean; a?: number }): void {
    if (m.t === 'me') {
      gassouCond.set(sock, m.cond === true);
      sock.deliver(buildGassou(scene, m.cond === true));
    } else if (m.t === 'ping') sock.deliver({ t: 'pong', a: m.a, s: now() });
  }

  function hataRecv(sock: FakeSocket, m: HataUp): void {
    if (m.t === 'me') {
      hataName = m.name || hataName;
      hataSide = m.side;
      sock.deliver(buildHata(scene, hataName, hataSide));
    }
  }

  // 試合中の合図と、旗の1秒ごとの知らせ
  setInterval(() => {
    for (const s of socks) {
      if (s.kind === 'game') s.deliver({ t: 'hb', s: now() });
      else if (s.kind === 'hata') s.deliver(buildHata(scene, hataName, hataSide));
      else if (s.kind === 'gassou' && gassouCond.get(s)) for (let i = 0; i < 12; i++) s.deliver({ t: 'lv', id: `g${i}`, v: Math.round(Math.random() * 100) / 100 });
    }
  }, 1000);

  Object.defineProperty(window, 'WebSocket', { value: FakeSocket, configurable: true, writable: true });

  // ---------- /api/ には行かない ----------
  const realFetch = window.fetch.bind(window);
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (new URL(url, location.href).pathname.startsWith('/api/')) {
      return Promise.resolve(new Response(JSON.stringify({ ok: false, error: 'debakku' }), { status: 503, headers: { 'content-type': 'application/json' } }));
    }
    return realFetch(input, init);
  }) as typeof fetch;

  // ---------- 位置 ----------
  const fix = (): GeolocationPosition => {
    const p = myPos(scene);
    const coords = { latitude: p.lat, longitude: p.lon, accuracy: 7, altitude: null, altitudeAccuracy: null, heading: null, speed: 0 };
    return { coords: { ...coords, toJSON: () => coords }, timestamp: Date.now(), toJSON: () => ({ coords, timestamp: Date.now() }) } as unknown as GeolocationPosition;
  };
  const watchers = new Map<number, PositionCallback>();
  let wid = 1;
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      watchPosition(ok: PositionCallback): number {
        const id = wid++;
        watchers.set(id, ok);
        setTimeout(() => watchers.get(id)?.(fix()), 150);
        return id;
      },
      getCurrentPosition(ok: PositionCallback): void {
        setTimeout(() => ok(fix()), 150);
      },
      clearWatch(id: number): void {
        watchers.delete(id);
      },
    },
  });
  setInterval(() => {
    for (const cb of watchers.values()) cb(fix());
  }, 1000);

  // ---------- 許可・動き・マイク ----------
  const granted = () => scene.perm === 'ok';
  const perms = navigator.permissions;
  if (perms?.query) {
    const q = perms.query.bind(perms);
    perms.query = ((d: PermissionDescriptor) => {
      const name = d?.name as string;
      if (name === 'geolocation' || name === 'microphone' || name === 'camera')
        return Promise.resolve({ state: granted() ? 'granted' : 'prompt', onchange: null, addEventListener() {}, removeEventListener() {} } as unknown as PermissionStatus);
      return q(d);
    }) as typeof perms.query;
  }
  for (const ctor of [window.DeviceMotionEvent, window.DeviceOrientationEvent] as unknown[]) {
    // 許可ずみ：iPhone でも「押して許可」の要らないスマホとして動かす（バナーを出さない）。まだ：押せば許可になる
    if (ctor) Object.defineProperty(ctor, 'requestPermission', { value: granted() ? undefined : () => Promise.resolve('granted'), configurable: true });
  }
  setInterval(() => {
    const e = new Event('devicemotion') as DeviceMotionEvent;
    Object.defineProperty(e, 'accelerationIncludingGravity', { value: { x: 0.2, y: 0.1, z: 9.8 } });
    Object.defineProperty(e, 'acceleration', { value: { x: 0, y: 0, z: 0 } });
    Object.defineProperty(e, 'interval', { value: 50 });
    window.dispatchEvent(e);
  }, 50);
  // マイク：音の無い入力を返す（スマホの確認は出さない）
  const md = navigator.mediaDevices as MediaDevices | undefined;
  const silent = async (): Promise<MediaStream> => {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const dest = ctx.createMediaStreamDestination();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    // 少しだけ音を入れる（無音だと「マイクに音が来ていない」が出る。この高さの音では捕まえる番号にはならない）
    osc.frequency.value = 180;
    gain.gain.value = 0.02;
    osc.connect(gain).connect(dest);
    osc.start();
    return dest.stream;
  };
  if (md) Object.defineProperty(md, 'getUserMedia', { value: (c: MediaStreamConstraints) => (c?.audio ? silent() : Promise.reject(new DOMException('debakku', 'NotAllowedError'))), configurable: true });
  else Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: () => silent(), enumerateDevices: async () => [] }, configurable: true });

  // 許可ずみの場面では、マイクはいつも「音が来ている」ことにする（タップの前は音の処理が止まっていて、「マイクに音が来ていない」が出てしまうため）
  if (granted()) {
    Object.defineProperty(SoundListener.prototype, 'live', { get: () => true, configurable: true });
    Object.defineProperty(SoundListener.prototype, 'silent', { get: () => false, configurable: true });
  }

  // ---------- 操作盤から ----------
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin) return;
    const d = e.data as { t?: string; scene?: Partial<Scene> } | null;
    if (!d || d.t !== 'dbk-scene' || !d.scene) return;
    const next = decodeScene(JSON.stringify(d.scene))!;
    const noticeChanged = next.notice !== scene.notice;
    scene = next;
    anchor = Date.now();
    wish = null;
    if (scene.screen === 'hata' && scene.hata.phase !== 'lobby' && hataSide === null) hataSide = scene.hata.side;
    if (scene.screen === 'hata' && scene.hata.phase !== 'lobby') hataSide = scene.hata.side;
    for (const s of socks) {
      if (s.kind === 'game') pushAll(s, noticeChanged);
      else if (s.kind === 'hata') s.deliver(buildHata(scene, hataName, hataSide));
      else if (s.kind === 'gassou') s.deliver(buildGassou(scene, gassouCond.get(s) === true));
    }
    document.documentElement.dataset.dbkGate = scene.screen === 'gassou' && scene.gassou.look === 'gate' ? '1' : '0';
    // 位置もすぐ
    for (const cb of watchers.values()) cb(fix());
  });
  if (window.parent !== window) window.parent.postMessage({ t: 'dbk-hello' }, location.origin);
}
