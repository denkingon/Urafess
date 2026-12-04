import { TRIALS, TRIAL_ROOM, readOn, screens, setTrial, switches, type Trial } from '../shisaku';
import { esc } from '../ui';
import { kawattaHistory } from './kawatta';
import './shisaku.css';

/**
 * DEV の画面（/shisaku。名前の欄に UraDev）。下に3つの軸：「ゲーム本編設定」「共通設定」「プレイヤー一覧」（2026-12-01 本人の指定）。
 * 軸と旗ゲームの中身は views/trial-hata.ts が描く。ここは、共通設定とドロケイに入れる中身（スイッチ・単体で開く画面・試しの部屋・この版）を作る。
 * スイッチと画面は一覧（shisaku.ts の TRIALS）から描くだけ。色は使わない（白・黒・灰）。色があるのは試作の中身だけ。
 */

declare const __BUILD_AT__: string | undefined;

/** この版がいつ作られたか（月/日 時:分）。試作を頼んだあと、新しい版が届いたかをここで見る */
function buildStamp(): string {
  const iso = typeof __BUILD_AT__ === 'string' ? __BUILD_AT__ : null;
  if (!iso) return '手元';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const row = (t: Trial, on: boolean): string =>
  t.kind === 'switch'
    ? `<button type="button" class="sk-row sk-switch" role="switch" aria-checked="${on}" data-id="${esc(t.id)}">
        <span class="sk-text"><b>${esc(t.name)}</b><span>${esc(t.what)}</span><small>${esc(t.where ?? '')}　${esc(t.since)}</small></span>
        <span class="sk-knob" aria-hidden="true"><i></i></span><span class="sk-state">${on ? '入' : '切'}</span>
      </button>`
    : `<a class="sk-row sk-screen" href="${esc(t.href ?? `/shisaku?s=${t.id}`)}">
        <span class="sk-text"><b>${esc(t.name)}</b><span>${esc(t.what)}</span><small>${esc(t.since)}</small></span>
        <span class="sk-go" aria-hidden="true">→</span>
      </a>`;

/** 共通設定に入れる本部の設定の部品（main.ts の devHostSettings）。主催者で入ったことのないスマホでは null */
export type HostSettings = () => { el: HTMLElement; map: HTMLElement; chat: HTMLElement } | null;

/** DEV の画面を開く。旗ゲームの画面が読み込めないとき（古い保存だけが残っている等）は、共通設定の中身だけを出す */
export async function startDev(root: HTMLElement, page?: string, hostSettings?: HostSettings): Promise<void> {
  const top = commonTop(hostSettings);
  const dev = { commonTop: top.el, commonBottom: commonBottom(), dorokei: dorokeiPanel(), onCommon: top.open };
  try {
    const m = await import('./trial-hata');
    m.mount(root, { dev, page });
  } catch {
    const main = document.createElement('main');
    main.className = 'phone';
    main.style.gap = '28px';
    main.append(dev.commonTop, dev.commonBottom);
    root.replaceChildren(main);
    top.open();
  }
}

/** スイッチを押したら入・切を覚えて、描き直す */
function panel(html: () => string): HTMLElement {
  const el = document.createElement('div');
  el.className = 'shisaku';
  const draw = () => (el.innerHTML = html());
  draw();
  el.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('button');
    if (!btn) return;
    if (btn.dataset.id) {
      setTrial(btn.dataset.id, btn.getAttribute('aria-checked') !== 'true');
      draw();
    } else if (btn.dataset.a === 'update') {
      void fetchLatest(el.querySelector<HTMLElement>('[data-k="msg"]')!, btn);
    }
  });
  return el;
}

/** いま開いている部屋（?g=）。無ければ本番の部屋 */
const gameId = (new URLSearchParams(location.search).get('g') ?? 'main').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || 'main';
const gq = gameId === 'main' ? '' : `&g=${gameId}`;
/** 本部の画面へ */
const toHq = `<a class="sk-row sk-screen" href="/host?hq=1${gq}"><span class="sk-text"><b>本部の画面を開く</b></span><span class="sk-go" aria-hidden="true">→</span></a>`;

/**
 * 共通設定の上：マップ・チャット（2026-12-01 本人「共通設定には、マップとかチャットの設定等を打ち込もう。」→ 決定カードで「マップもチャットも移す」）。
 * 設定そのもの（遊ぶ範囲・牢屋・範囲の縮小／チャットで送れるもの・牢屋の人の決まり・場所の名前）は、本部にあった部品をそのまま置く。
 * 主催者としてつなぐので、共通設定を初めて開いたとき（open）にだけ作る
 */
function commonTop(hostSettings?: HostSettings): { el: HTMLElement; open(): void } {
  const el = document.createElement('div');
  el.className = 'shisaku';
  const head = (title: string): HTMLElement => {
    const h = document.createElement('div');
    h.className = 'sk-h';
    h.innerHTML = `<h2>${title}</h2>`;
    return h;
  };
  const note = (html: string): HTMLElement => {
    const p = document.createElement('p');
    p.className = 'sk-note';
    p.innerHTML = html;
    return p;
  };
  const box = (...kids: HTMLElement[]): HTMLElement => {
    const s = document.createElement('section');
    s.className = 'dev-keep';
    s.append(...kids);
    return s;
  };
  // マップに入るスイッチ（背景の地図を消す）。このスマホだけに効く
  const mapSwitches = panel(() => {
    const on = new Set(readOn());
    return switches()
      .filter((t) => t.group === 'map')
      .map((t) => row(t, on.has(t.id)))
      .join('');
  });
  const room =
    gameId === 'main'
      ? note('下の設定は、<b>公開中のアプリで遊んでいる全員</b>に効く。<a href="/shisaku?t=common&g=' + TRIAL_ROOM + '">試しの部屋の設定に替える</a>')
      : note(`下の設定は、<b>${gameId === TRIAL_ROOM ? '試しの部屋' : esc(gameId)}</b>にだけ効く。公開中のアプリには効かない。<a href="/shisaku?t=common">公開中のアプリの設定に戻る</a>`);
  let opened = false;
  return {
    el,
    open() {
      if (opened) return;
      opened = true;
      const parts = hostSettings?.() ?? null;
      if (!parts) {
        const why = '本部に入ったことのあるスマホでだけ変えられる（名前の欄に HQ）。';
        el.append(
          box(head('マップ'), mapSwitches, note(`遊ぶ範囲・牢屋・範囲の縮小は、${why}`)),
          box(head('チャット'), note(`送れるもの・牢屋の人の決まり・場所の名前は、${why}`)),
        );
        return;
      }
      // 本部の部品は、根っこ（parts.el）の下にある限り動く。根っこごと置き、マップとチャット以外は隠す（shisaku.css の .dev-host）
      parts.el.classList.add('dev-host');
      const off = note('つながっていない。電波のある所で待つ。');
      off.classList.add('dev-off');
      const denied = note('本部の合言葉が通らなかった。名前の欄に HQ と打って入り直す。');
      denied.classList.add('dev-denied');
      const back = document.createElement('div');
      back.innerHTML = toHq;
      parts.el.append(box(head('マップ'), room, off, denied, mapSwitches, parts.map), box(head('チャット'), parts.chat), box(back));
      el.append(parts.el);
    },
  };
}

/** 共通設定の下：ほかのスイッチ・単体で開く画面・このバージョン・変わったこと */
function commonBottom(): HTMLElement {
  return panel(() => {
    const on = new Set(readOn());
    const sw = switches().filter((t) => !t.group);
    const sc = screens().filter((t) => !t.game);
    return `
      ${sw.length ? `<section><div class="sk-h"><h2>スイッチ<small>参加者の画面を変える</small></h2></div>${sw.map((t) => row(t, on.has(t.id))).join('')}</section>` : ''}
      <section>
        <div class="sk-h"><h2>画面<small>単体で開く</small></h2><span class="sk-count">${sc.length}</span></div>
        ${sc.length ? sc.map((t) => row(t, false)).join('') : '<p class="sk-empty">まだ無い</p>'}
      </section>
      <section data-k="version">
        <div class="sk-h"><h2>このバージョン<small>いつ作ったか</small></h2></div>
        <div class="sk-ver"><span><b>${esc(buildStamp())}</b></span><button type="button" data-a="update">新しいバージョンを取りに行く</button></div>
        <p class="sk-msg" data-k="msg" hidden></p>
      </section>
      <section>
        <div class="sk-h"><h2>変わったこと<small>新しい順。「見る」でその場所を開く</small></h2></div>
        ${kawattaHistory() || '<p class="sk-empty">まだ無い</p>'}
      </section>
      <a class="sk-back" href="/">アプリへ戻る${on.size ? `（スイッチ ${on.size} を入れたまま）` : ''}</a>
    `;
  });
}

/** ゲーム本編設定 →「ドロケイ」の中身。設定そのものは本部の画面にあるので、ここは入口だけ */
function dorokeiPanel(): HTMLElement {
  return panel(
    () => `
      <p class="sk-note">いま公開中のアプリで動いているゲーム。時間・配役・プリセットなどの設定は、本部の画面にある。</p>
      ${toHq}
      <section>
        <div class="sk-h"><h2>試しの部屋<small>本番の部屋とは別。名簿も記録も分かれる</small></h2></div>
        <div class="sk-room"><a href="/?g=${TRIAL_ROOM}">参加者で入る</a><a href="/host?g=${TRIAL_ROOM}&hq=1">本部で入る</a></div>
      </section>
    `,
  );
}

/** 単体で開く試作（/shisaku?s=名前）。左上に、戻る道だけ足す。?s=hata（前のリンク）は旗ゲームの設定へ、知らない名前は DEV の画面へ */
export async function startTrialScreen(root: HTMLElement, id: string, hostSettings?: HostSettings): Promise<void> {
  const t = TRIALS.find((x) => x.id === id && x.kind === 'screen' && x.load);
  if (!t?.load) {
    await startDev(root, id === 'hata' ? 'hata' : undefined, hostSettings);
    return;
  }
  const m = await t.load();
  m.mount(root);
  document.body.append(backLink());
}

/** 試作の画面から DEV の画面へ戻る道（ホーム画面のアプリには「戻る」が無い）。見ていたタブへ戻る */
export function backLink(): HTMLElement {
  const a = document.createElement('a');
  a.className = 'sk-return';
  a.href = '/shisaku';
  a.textContent = '← 戻る';
  return a;
}

/** いま開いている版より新しい版が出ていれば、保存してある画面を差し替えて読み込み直す */
async function fetchLatest(msg: HTMLElement, btn: HTMLButtonElement): Promise<void> {
  const say = (s: string) => {
    msg.hidden = false;
    msg.textContent = s;
  };
  btn.disabled = true;
  try {
    const res = await fetch('/index.html', { cache: 'no-store' });
    if (!res.ok) throw new Error(String(res.status));
    const html = await res.text();
    const src = (h: string) => /<script[^>]*type="module"[^>]*src="([^"]+)"/.exec(h)?.[1] ?? /<script[^>]*src="([^"]+)"[^>]*type="module"/.exec(h)?.[1] ?? null;
    const running = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.getAttribute('src') ?? null;
    if (src(html) === running) {
      say('いまのバージョンがいちばん新しい。');
      btn.disabled = false;
      return;
    }
    if ('caches' in window) {
      const names = (await caches.keys()).filter((k) => k.startsWith('urafess-'));
      await Promise.all(
        names.map(async (n) => (await caches.open(n)).put('/index.html', new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } }))),
      );
    }
    say('新しいバージョンがあった。読み込み直す。');
    location.reload();
  } catch {
    say('つながらない。電波のある所でもう一度。');
    btn.disabled = false;
  }
}

/** 参加者の画面の右端：スイッチが入っている間だけ出る印（押すと棚へ） */
export function trialMark(count: number): HTMLElement {
  const a = document.createElement('a');
  a.className = 'sk-mark';
  a.href = '/shisaku?t=common';
  a.textContent = `試作 ${count}`;
  return a;
}
