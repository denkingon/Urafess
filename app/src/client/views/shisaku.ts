import { TRIALS, TRIAL_ROOM, readOn, screens, setTrial, switches, type Trial } from '../shisaku';
import { esc } from '../ui';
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

/** DEV の画面を開く。旗ゲームの画面が読み込めないとき（古い保存だけが残っている等）は、共通設定の中身だけを出す */
export async function startDev(root: HTMLElement, page?: string): Promise<void> {
  const dev = { commonTop: commonTop(), commonBottom: commonBottom(), dorokei: dorokeiPanel() };
  try {
    const m = await import('./trial-hata');
    m.mount(root, { dev, page });
  } catch {
    const main = document.createElement('main');
    main.className = 'phone';
    main.style.gap = '28px';
    main.append(dev.commonTop, dev.commonBottom);
    root.replaceChildren(main);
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

/** 本部の画面へ（マップ・チャットの設定は、いまはそこにある） */
const toHq = '<a class="sk-row sk-screen" href="/host?hq=1"><span class="sk-text"><b>本部の画面を開く</b></span><span class="sk-go" aria-hidden="true">→</span></a>';

/** 共通設定の上：マップ・チャット（2026-12-01 本人「共通設定には、マップとかチャットの設定等を打ち込もう。」） */
function commonTop(): HTMLElement {
  return panel(() => {
    const on = new Set(readOn());
    const of = (group: Trial['group']) => switches().filter((t) => t.group === group);
    return `
      <section>
        <div class="sk-h"><h2>マップ</h2></div>
        ${of('map').map((t) => row(t, on.has(t.id))).join('')}
        <p class="sk-note">遊ぶ範囲・牢屋の場所は、いまは本部の画面の「地図」で描く。</p>
        ${toHq}
      </section>
      <section>
        <div class="sk-h"><h2>チャット</h2></div>
        ${of('chat').map((t) => row(t, on.has(t.id))).join('')}
        <p class="sk-note">送れるもの（札・絵文字・数字）・牢屋の人の決まり・場所の名前は、いまは本部の画面の「話」で決める。</p>
        ${toHq}
      </section>
    `;
  });
}

/** 共通設定の下：ほかのスイッチ・単体で開く画面・この版 */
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
      <section>
        <div class="sk-h"><h2>この版</h2></div>
        <div class="sk-ver"><span><b>${esc(buildStamp())}</b></span><button type="button" data-a="update">新しい版を取りに行く</button></div>
        <p class="sk-msg" data-k="msg" hidden></p>
      </section>
      <a class="sk-back" href="/">アプリへ戻る${on.size ? `（スイッチ ${on.size} を入れたまま）` : ''}</a>
    `;
  });
}

/** ゲーム本編設定 →「ドロケイ」の中身。設定そのものは本部の画面にあるので、ここは入口だけ */
function dorokeiPanel(): HTMLElement {
  return panel(
    () => `
      <p class="sk-note">いまの本番のゲーム。時間・配役・プリセットなどの設定は、本部の画面にある。</p>
      ${toHq}
      <section>
        <div class="sk-h"><h2>試しの部屋<small>本番の部屋とは別。名簿も記録も分かれる</small></h2></div>
        <div class="sk-room"><a href="/?g=${TRIAL_ROOM}">参加者で入る</a><a href="/host?g=${TRIAL_ROOM}&hq=1">本部で入る</a></div>
      </section>
    `,
  );
}

/** 単体で開く試作（/shisaku?s=名前）。左上に、戻る道だけ足す。?s=hata（前のリンク）は旗ゲームの設定へ、知らない名前は DEV の画面へ */
export async function startTrialScreen(root: HTMLElement, id: string): Promise<void> {
  const t = TRIALS.find((x) => x.id === id && x.kind === 'screen' && x.load);
  if (!t?.load) {
    await startDev(root, id === 'hata' ? 'hata' : undefined);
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
      say('いまの版がいちばん新しい。');
      btn.disabled = false;
      return;
    }
    if ('caches' in window) {
      const names = (await caches.keys()).filter((k) => k.startsWith('urafess-'));
      await Promise.all(
        names.map(async (n) => (await caches.open(n)).put('/index.html', new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } }))),
      );
    }
    say('新しい版があった。読み込み直す。');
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
