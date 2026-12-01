import { EXIT_NAME, HATA, HATA_CHOICES, SIDE_NAME, other, type ExitRule, type HataRules, type HataSnap, type HataUp, type HataView, type Side } from '../../shared/hata';
import { esc, setHTML } from '../ui';
import { createScreenKeeper } from '../wake-lock';
import './trial-hata.css';

/**
 * 試作：旗（最小版）。計画 v2（2026-11-29）の「加勢の1場面」を、本物のスマホと夜の広場で試すための画面。
 *
 * - 入口（ロビー）：呼び名・色・位置・いる人・つまみ・始める。道具の側なので白・黒・灰
 * - 旗の画面：色だけ。一色＝円の外／縁に細い線＝円が近い／二色＝円の中（相手の色が上から曲線の境目で降りてくる）／
 *   二色のまま自分の色が暗い＝円から出たが旗に属したまま／色が抜ける＝敗れた／脈打つ＝残り2分
 * - 試合は旗の部屋（/api/hata/<部屋>）で進む。本番のゲームの部屋とは別で、本番の名簿にも記録にも入らない
 * - 旗の画面を3回たたくと、道具（数字を出す・やめる）が出る。試作のあいだだけの物
 *
 * 曲線・色・震え方・細い線の太さは Claude の仮（11/29 の会話の模型は残っていないので、書き残した言葉から描き直した）
 */

type RGB = [number, number, number];
const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
/** 朱・月白（色の正本の値） */
const SIDE_HEX = ['#ff6a3d', '#f1ede4'] as const;
const SIDE_RGB: readonly RGB[] = SIDE_HEX.map(hex);
const YAMI = hex('#0b0c10');
const mixRGB = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c: RGB): string => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
/** 色を抜いた灰（明るさは元の色の半分ほど） */
const drained = (c: RGB): RGB => {
  const l = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) * 0.55;
  return [l, l, l * 1.03];
};

/** 縁の細い線の太さ（画面の高さに対して） */
const NEAR_SHARE = 0.022;
/** 円から出たが旗に属したまま：自分の色をどれだけ闇に寄せるか */
const AWAY_DIM = 0.45;

/** 旗の画面に映すもの（色と、相手の色が上からどこまで降りているか） */
export interface Look {
  /** 相手の色の取り分（上から。0＝一色） */
  opp: number;
  own: RGB;
  foe: RGB;
  /** 同数で止まって震える（0〜1） */
  tremble: number;
}

/** サーバーから届いた「映すもの」を、色と形に。ago＝届いてからの秒（そのあいだの旗の動きを足す） */
export function lookOf(view: HataView | null, ago: number): Look {
  if (!view) return { opp: 0, own: YAMI, foe: YAMI, tremble: 0 };
  const own = SIDE_RGB[view.side];
  const foe = SIDE_RGB[other(view.side)];
  switch (view.mode) {
    case 'near':
      return { opp: NEAR_SHARE, own, foe, tremble: 0 };
    case 'in':
    case 'away': {
      const share = Math.max(0, Math.min(1, view.own + view.vOwn * ago));
      return { opp: 1 - share, own: view.mode === 'away' ? mixRGB(own, YAMI, AWAY_DIM) : own, foe, tremble: view.tie ? 1 : 0 };
    }
    case 'lost': {
      // 敗れた瞬間に大きく抜け、2分かけて抜けきる
      const k = 0.65 + 0.35 * (1 - Math.max(0, view.lostLeft - ago) / HATA.LOST_SEC);
      return { opp: 0, own: mixRGB(own, drained(own), k), foe, tremble: 0 };
    }
    default:
      return { opp: 0, own, foe, tremble: 0 };
  }
}

const store = {
  get(k: string): string | null {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string): void {
    try {
      localStorage.setItem(k, v);
    } catch {
      // 覚えられないスマホでは、開いている間だけ
    }
  },
};

function deviceId(): string {
  const had = store.get('urafess:hata-device');
  if (had && /^[A-Za-z0-9_-]{6,40}$/.test(had)) return had;
  const id = Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => (b % 36).toString(36)).join('') + Date.now().toString(36).slice(-3);
  store.set('urafess:hata-device', id);
  return id;
}

const RULE_LABEL: Record<keyof HataRules, string> = {
  exit: '抜け方',
  meetM: '出会いの半径',
  circleM: '円の半径',
  flagSec: '旗の速さ（差が最大のとき、真ん中から端まで）',
  matchSec: '試合の長さ',
  slow: '加勢が向かっている間は、旗が遅くなる',
};
const EXIT_HINT: Record<ExitRule, string> = {
  half: '自分の色が 35% を切るまでは、円から出れば抜けられる。切ったあとに出ると、旗がついてくる。',
  free: 'いつでも、円から出れば抜けられる。',
  lock: '自分の色が半分を切ったら、円から出ても旗がついてくる。',
};
const ruleText = (key: keyof HataRules, v: unknown): string =>
  key === 'exit' ? EXIT_NAME[v as ExitRule] : key === 'slow' ? (v ? 'あり' : 'なし') : key === 'matchSec' ? `${(v as number) / 60}分` : key === 'flagSec' ? `${v}秒` : `${v}m`;
const WHY = { time: '時間切れ', 'one-color': '全員が同じ色になった', stopped: '途中でやめた' } as const;
const MODE_NAME: Record<HataView['mode'], string> = { out: '円の外', near: '円が近い', in: '円の中', away: '出たが属したまま', lost: '敗れた' };
const clock = (sec: number): string => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

export function mount(root: HTMLElement): void {
  const params = new URLSearchParams(location.search);
  const asked = params.get('r') ?? '';
  const room = /^[A-Za-z0-9_-]{1,40}$/.test(asked) ? asked : 'hata';
  const device = deviceId();
  const keeper = createScreenKeeper();

  let name = (store.get('urafess:hata-name') ?? '').slice(0, 12);
  const sideHad = store.get('urafess:hata-side');
  let side: Side | null = sideHad === '0' ? 0 : sideHad === '1' ? 1 : null;
  let fast = 1;
  let snap: HataSnap | null = null;
  let snapAt = 0;
  let online = false;

  // ---------- 画面の骨組み ----------

  const lobby = document.createElement('main');
  lobby.className = 'phone hata-lobby';
  lobby.innerHTML = `
    <header>
      <h1>旗</h1>
      <p>最小版の試作。ここでの試合は、本番の部屋とは別で、本番の名簿にも記録にも入らない。</p>
      <p data-k="link"></p>
    </header>
    <section><h2>呼び名</h2><input data-k="name" maxlength="12" autocomplete="off" enterkeyhint="done" placeholder="呼び名"></section>
    <section><h2>色</h2><div class="ht-sides" data-k="sides"></div></section>
    <section><h2>位置</h2><div data-k="geo"></div></section>
    <section><h2>いる人<small data-k="count"></small></h2><div data-k="roster"></div></section>
    <section><h2>つまみ<small>全員に効く。値はどれも仮</small></h2><div data-k="knobs"></div></section>
    <section class="ht-go" data-k="go"></section>
    <section data-k="result"></section>
  `;
  const canvas = document.createElement('canvas');
  canvas.className = 'ht-flag';
  const num = document.createElement('div');
  num.className = 'ht-num';
  const bar = document.createElement('div');
  bar.className = 'ht-bar';
  bar.innerHTML = `<button type="button" data-a="num">数字を出す</button><button type="button" data-a="stop">やめる（全員）</button><button type="button" data-a="close">閉じる</button>`;
  root.replaceChildren(lobby, canvas, num, bar);

  const part = (k: string): HTMLElement => lobby.querySelector<HTMLElement>(`[data-k="${k}"]`)!;
  const nameInput = part('name') as HTMLInputElement;
  nameInput.value = name;

  // ---------- つなぐ ----------

  let ws: WebSocket | null = null;
  let retry = 0;
  const send = (m: HataUp): void => {
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
  };
  const sendMe = (): void => send({ t: 'me', name, side });
  const connect = (): void => {
    const sock = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/hata/${room}/ws?d=${device}`);
    ws = sock;
    sock.addEventListener('open', () => {
      retry = 0;
      online = true;
      sendMe();
      if (lastFix) send({ t: 'pos', ...lastFix });
    });
    sock.addEventListener('message', (e) => {
      let m: HataSnap;
      try {
        m = JSON.parse(String(e.data)) as HataSnap;
      } catch {
        return;
      }
      if (m.t !== 's') return;
      snap = m;
      snapAt = performance.now();
      render();
    });
    sock.addEventListener('close', (e) => {
      if (ws !== sock) return;
      online = false;
      render();
      // 同じスマホの別の画面に替わったときは、つなぎ直さない
      if (e.code !== 4000) setTimeout(connect, Math.min(5_000, 500 * 2 ** retry++));
    });
  };

  // ---------- 位置 ----------

  let geo: 'off' | 'asking' | 'on' | 'denied' | 'none' = 'geolocation' in navigator ? 'off' : 'none';
  let lastFix: { lat: number; lon: number; acc: number } | null = null;
  let lastSent = 0;
  let watchId: number | null = null;
  const startGeo = (): void => {
    if (geo === 'none') return;
    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    if (geo !== 'on') geo = 'asking';
    watchId = navigator.geolocation.watchPosition(
      (p) => {
        geo = 'on';
        lastFix = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy };
        const now = Date.now();
        if (now - lastSent >= 900) {
          lastSent = now;
          send({ t: 'pos', ...lastFix });
        }
        if (snap?.phase !== 'play') renderGeo();
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) geo = 'denied';
        renderGeo();
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 },
    );
    renderGeo();
  };
  // 前に位置を許可していれば、押さなくても使う（許可の画面は出ない）
  try {
    void navigator.permissions
      ?.query({ name: 'geolocation' as PermissionName })
      .then((s) => {
        if (s.state === 'granted' && geo === 'off') startGeo();
      })
      .catch(() => undefined);
  } catch {
    // 聞けないブラウザでは、押してもらう
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    // iPhone は裏にいる間の見張りが戻らないことがあるので、張り直す
    if (watchId !== null) startGeo();
    if (ws?.readyState !== WebSocket.OPEN && ws?.readyState !== WebSocket.CONNECTING) connect();
  });

  // ---------- 入口（ロビー） ----------

  function renderGeo(): void {
    const acc = lastFix ? `誤差 ±${Math.round(lastFix.acc)}m` : '';
    const html =
      geo === 'none'
        ? '<p>このスマホでは位置が使えない。</p>'
        : geo === 'denied'
          ? '<p class="ht-off">位置が断られている。スマホの設定でこのページの位置を許可して、開き直す。</p>'
          : geo === 'on'
            ? `<p>届いている。${esc(acc)}${lastFix && lastFix.acc > 50 ? '　粗すぎるので、数に入らない（50m まで）。' : ''}</p>`
            : geo === 'asking'
              ? '<p>位置を待っている…</p>'
              : '<div class="ht-pills"><button type="button" data-a="geo">位置をつける</button></div><p class="ht-hint">旗は位置だけで動く。押すと、スマホが許可を聞く。</p>';
    setHTML(part('geo'), html);
  }

  function render(): void {
    const s = snap;
    const playing = s?.phase === 'play';
    const inGame = playing && s.you.view !== null;
    document.body.classList.toggle('hata-play', inGame);
    keeper.set(playing);
    if (inGame) {
      startFlag();
      renderNum();
      return;
    }
    bar.classList.remove('is-open');

    setHTML(part('link'), online ? `部屋　<b>${esc(room)}</b>` : '<span class="ht-off">つながっていない。電波のある所で待つ。</span>');
    setHTML(
      part('sides'),
      ([0, 1] as const).map((c) => `<button type="button" data-side="${c}" style="--c:${SIDE_HEX[c]}" aria-pressed="${side === c}">${SIDE_NAME[c]}</button>`).join(''),
    );
    renderGeo();

    const members = s?.members ?? [];
    setHTML(part('count'), s ? `${members.length}人　朱 ${s.counts[0]}・月白 ${s.counts[1]}` : '');
    setHTML(
      part('roster'),
      members.length
        ? members
            .map((m) => {
              const dot = m.side === null ? '' : ` style="background:${SIDE_HEX[m.side]};border-color:${SIDE_HEX[m.side]}"`;
              const pos = m.bot ? '偽の人' : m.acc === null ? '位置なし' : m.rough ? `±${m.acc}m 粗い` : `±${m.acc}m`;
              const state = m.mode ? `${MODE_NAME[m.mode]}　` : m.side === null ? '色を選んでいない　' : '';
              return `<div class="ht-who${m.on ? '' : ' is-off'}"><i${dot}></i><b>${esc(m.name || '名前なし')}${m.you ? '（自分）' : ''}</b><span>${esc(state + pos)}</span></div>`;
            })
            .join('')
        : '<p>まだ誰もいない。</p>',
    );

    const rules = s?.rules;
    setHTML(
      part('knobs'),
      rules
        ? (Object.keys(HATA_CHOICES) as (keyof HataRules)[])
            .map(
              (key) =>
                `<h3>${esc(RULE_LABEL[key])}</h3><div class="ht-pills">${HATA_CHOICES[key]
                  .map((v) => `<button type="button" data-rule="${key}" data-v="${esc(String(v))}" aria-pressed="${rules[key] === v}"${playing ? ' disabled' : ''}>${esc(ruleText(key, v))}</button>`)
                  .join('')}</div>${key === 'exit' ? `<p class="ht-hint">${esc(EXIT_HINT[rules.exit])}</p>` : ''}`,
            )
            .join('')
        : '<p>つながるのを待っている…</p>',
    );

    const ready = online && side !== null;
    setHTML(
      part('go'),
      playing
        ? `<p class="ht-note">いま試合中（残り ${clock(s.left ?? 0)}）。色を選ぶと、途中から入る。</p><button type="button" class="ht-solo" data-a="stop">やめる（全員を入口へ戻す）</button>`
        : `<button type="button" class="primary" data-a="start"${ready ? '' : ' disabled'}>始める</button>
           <p class="ht-hint">${side === null ? '先に色を選ぶ。' : '色を選んで、ここにいる全員で始まる。朱と月白が出会うと、旗が出る。'}</p>
           <h3>ひとりで見る（偽の4人が「加勢の1場面」を歩く。自分は立っているだけ）</h3>
           <div class="ht-pills">${[1, 4].map((k) => `<button type="button" data-fast="${k}" aria-pressed="${fast === k}">${k === 1 ? '本当の速さ' : '4倍速'}</button>`).join('')}</div>
           <button type="button" class="ht-solo" data-a="solo"${ready ? '' : ' disabled'}>ひとりで見る</button>`,
    );

    const r = s?.result;
    setHTML(
      part('result'),
      r
        ? `<h2>前の回</h2><p>${esc(WHY[r.why])}（${clock(r.sec)}）。終わったとき　朱 ${r.counts[0]}・月白 ${r.counts[1]}</p><p><a href="/api/hata/${esc(room)}/log?d=${esc(device)}" target="_blank" rel="noopener">記録を見る（JSON。位置が入っている。この部屋に入ったスマホだけが開ける）</a></p>`
        : '',
    );
  }

  nameInput.addEventListener('input', () => {
    name = nameInput.value.slice(0, 12);
    store.set('urafess:hata-name', name);
    sendMe();
  });
  lobby.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('button');
    if (!btn || btn.disabled) return;
    const d = btn.dataset;
    if (d.side) {
      side = Number(d.side) as Side;
      store.set('urafess:hata-side', String(side));
      sendMe();
    } else if (d.rule) {
      const raw = d.v ?? '';
      const v = d.rule === 'exit' ? raw : d.rule === 'slow' ? raw === 'true' : Number(raw);
      send({ t: 'rules', rules: { [d.rule]: v } as Partial<HataRules> });
    } else if (d.fast) {
      fast = Number(d.fast);
    } else if (d.a === 'geo') {
      startGeo();
    } else if (d.a === 'start' || d.a === 'solo') {
      // 位置をまだつけていなければ、ここで聞く（押した中でなら、許可の画面が出せる）
      if (geo === 'off') startGeo();
      send({ t: 'start', script: d.a === 'solo', fast });
    } else if (d.a === 'stop') {
      send({ t: 'stop' });
    }
    render();
  });

  // ---------- 旗の画面 ----------

  const ctx = canvas.getContext('2d')!;
  let raf = 0;
  let shown: Look | null = null;
  let prevAt = 0;
  let beat = 0;
  let showNum = false;
  let lastMode: HataView['mode'] | null = null;

  function startFlag(): void {
    if (raf) return;
    shown = null;
    lastMode = null;
    prevAt = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function frame(now: number): void {
    raf = 0;
    const s = snap;
    if (!s || s.phase !== 'play' || !s.you.view) return;
    const dt = Math.min(0.1, (now - prevAt) / 1000);
    prevAt = now;
    const ago = Math.min(3, (now - snapAt) / 1000);
    const want = lookOf(s.you.view, ago);
    // 敗れた瞬間：画面は相手の色で埋まっている。そこから、色の抜けた自分の色へ移る（相手の色が上へ引いていく絵にしない）
    if (s.you.view.mode === 'lost' && lastMode !== 'lost' && shown && shown.opp > 0.5) shown = { ...shown, opp: 0, own: shown.foe };
    lastMode = s.you.view.mode;
    // なめらかに寄せる（一色 ⇄ 二色、色の変わり目）
    const k = 1 - Math.exp(-dt * 4);
    shown = shown
      ? { opp: shown.opp + (want.opp - shown.opp) * k, own: mixRGB(shown.own, want.own, k), foe: want.foe, tremble: shown.tremble + (want.tremble - shown.tremble) * k }
      : want;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(canvas.clientWidth * dpr);
    const H = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    const t = now / 1000;
    ctx.fillStyle = css(shown.own);
    ctx.fillRect(0, 0, W, H);
    if (shown.opp > 0.0015) {
      // 相手の色：上から、曲線の境目で降りてくる。端（0 と 1）に近いほど波は小さい
      const amp = H * 0.032 * Math.min(1, shown.opp / 0.1) * Math.min(1, (1 - shown.opp) / 0.1);
      const shake = shown.tremble * H * (0.0035 * Math.sin(t * 40) + 0.0025 * Math.sin(t * 63 + 1));
      const base = H * shown.opp + shake;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      const steps = 48;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const y = base + amp * (0.7 * Math.sin(2 * Math.PI * u * 0.9 + t * 0.5) + 0.3 * Math.sin(2 * Math.PI * u * 2.1 - t * 0.33 + 1.3));
        ctx.lineTo(u * W, y);
      }
      ctx.lineTo(W, 0);
      ctx.closePath();
      ctx.fillStyle = css(shown.foe);
      ctx.fill();
    }
    // 残り2分：色がゆっくり脈打ち、だんだん速くなる
    const left = (s.left ?? Infinity) - ago;
    if (left <= HATA.LAST_SEC) {
      beat += dt / (0.45 + 1.95 * Math.max(0, left / HATA.LAST_SEC));
      ctx.fillStyle = `rgba(11,12,16,${0.3 * (0.5 - 0.5 * Math.cos(2 * Math.PI * beat))})`;
      ctx.fillRect(0, 0, W, H);
    } else {
      beat = 0;
    }
    raf = requestAnimationFrame(frame);
  }

  function renderNum(): void {
    num.classList.toggle('is-open', showNum);
    const v = snap?.you.view;
    if (!showNum || !snap || !v) return;
    const lines = [`${SIDE_NAME[v.side]}　${MODE_NAME[v.mode]}　残り ${clock(snap.left ?? 0)}${snap.script ? '　偽の4人' : ''}`];
    if (v.mode === 'in' || v.mode === 'away') {
      lines.push(`自分の色 ${Math.round(v.own * 100)}%　${v.tie ? '同数で止まる' : v.vOwn > 0 ? '押している' : v.vOwn < 0 ? '降りている' : '動かない'}${v.slow ? '（加勢が向かっていて遅い）' : ''}`);
      lines.push(`円の中　自分の色 ${v.n[0]}：相手 ${v.n[1]}　属したまま外　${v.away[0]}：${v.away[1]}`);
    }
    if (v.mode === 'lost') lines.push(`相手の色になるまで ${clock(v.lostLeft)}`);
    lines.push(`${v.edgeM === null ? '円は無い' : v.edgeM <= 0 ? `円の縁から中へ ${-v.edgeM}m` : `円の縁まで ${v.edgeM}m`}　位置 ${lastFix ? `±${Math.round(lastFix.acc)}m` : 'なし'}${online ? '' : '　つながっていない'}`);
    num.textContent = lines.join('\n');
  }

  // 3回たたくと道具が出る（走っている手が触れただけでは出ない）
  let taps: number[] = [];
  let barTimer = 0;
  canvas.addEventListener('pointerdown', () => {
    const now = performance.now();
    taps = [...taps.filter((x) => now - x < 900), now];
    if (taps.length < 3) return;
    taps = [];
    bar.classList.add('is-open');
    bar.querySelector<HTMLElement>('[data-a="num"]')!.textContent = showNum ? '数字を消す' : '数字を出す';
    clearTimeout(barTimer);
    barTimer = window.setTimeout(() => bar.classList.remove('is-open'), 6_000);
  });
  bar.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest('button')?.dataset.a;
    if (a === 'num') {
      showNum = !showNum;
      renderNum();
    } else if (a === 'stop') {
      send({ t: 'stop' });
    }
    bar.classList.remove('is-open');
  });

  render();
  connect();
}
