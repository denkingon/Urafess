import { TRIALS, TRIAL_ROOM, readOn, screens, setAll, setTrial, switches, type Trial } from '../shisaku';
import { esc } from '../ui';
import './shisaku.css';

/**
 * UraDev（/shisaku）。下にタブ：「試合」「プレイヤー」「ルール設定」は旗（views/trial-hata.ts）、「道具」がここ（前の「試作の棚」）。
 * 道具は一覧（shisaku.ts の TRIALS）から描くだけ。色は使わない（白・黒・灰）。色があるのは試作の中身だけ。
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

/** UraDev を開く：旗のタブ3つ＋道具。旗の画面が読み込めないとき（古い保存だけが残っている等）は、道具だけを出す */
export async function startDev(root: HTMLElement): Promise<void> {
  const tools = shelfPanel();
  try {
    const m = await import('./trial-hata');
    m.mount(root, { tools });
  } catch {
    const main = document.createElement('main');
    main.className = 'phone';
    main.append(tools);
    root.replaceChildren(main);
  }
}

/** 道具（前の「試作の棚」）の中身 */
export function shelfPanel(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'shisaku';
  const draw = () => {
    const on = new Set(readOn());
    const sw = switches();
    const sc = screens();
    el.innerHTML = `
      <header class="sk-head">
        <h1>道具</h1>
        <p>このスマホだけに効く。ほかの人の画面は変わらない。</p>
        <div class="sk-ver"><span>この版　<b>${esc(buildStamp())}</b></span><button type="button" data-a="update">新しい版を取りに行く</button></div>
        <p class="sk-msg" data-k="msg" hidden></p>
      </header>
      <section>
        <div class="sk-h"><h2>スイッチ<small>参加者の画面を変える</small></h2><span class="sk-count">入 ${on.size} / ${sw.length}</span></div>
        <div class="sk-all"><button type="button" data-a="all-off"${on.size ? '' : ' disabled'}>全部切る</button><button type="button" data-a="all-on"${on.size === sw.length ? ' disabled' : ''}>全部入れる</button></div>
        ${sw.length ? sw.map((t) => row(t, on.has(t.id))).join('') : '<p class="sk-empty">まだ無い</p>'}
      </section>
      <section>
        <div class="sk-h"><h2>画面<small>単体で開く</small></h2><span class="sk-count">${sc.length}</span></div>
        ${sc.length ? sc.map((t) => row(t, false)).join('') : '<p class="sk-empty">まだ無い</p>'}
      </section>
      <section>
        <div class="sk-h"><h2>試しの部屋<small>本番の部屋とは別。名簿も記録も分かれる</small></h2></div>
        <div class="sk-room"><a href="/?g=${TRIAL_ROOM}">参加者で入る</a><a href="/host?g=${TRIAL_ROOM}&hq=1">本部で入る</a></div>
      </section>
      <a class="sk-back" href="/">アプリへ戻る${on.size ? `（スイッチ ${on.size} を入れたまま）` : ''}</a>
    `;
  };
  draw();
  el.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('button');
    if (!btn) return;
    if (btn.dataset.id) {
      setTrial(btn.dataset.id, btn.getAttribute('aria-checked') !== 'true');
      draw();
    } else if (btn.dataset.a === 'all-off' || btn.dataset.a === 'all-on') {
      setAll(btn.dataset.a === 'all-on');
      draw();
    } else if (btn.dataset.a === 'update') {
      void fetchLatest(el.querySelector<HTMLElement>('[data-k="msg"]')!, btn);
    }
  });
  return el;
}

/** 単体で開く試作（/shisaku?s=名前）。左上に、道具へ戻る道だけ足す。?s=hata（前のリンク）と知らない名前は UraDev へ */
export async function startTrialScreen(root: HTMLElement, id: string): Promise<void> {
  const t = TRIALS.find((x) => x.id === id && x.kind === 'screen' && x.load);
  if (!t?.load) {
    await startDev(root);
    return;
  }
  const m = await t.load();
  m.mount(root);
  document.body.append(backLink());
}

/** 試作の画面から道具へ戻る道（ホーム画面のアプリには「戻る」が無い） */
export function backLink(): HTMLElement {
  const a = document.createElement('a');
  a.className = 'sk-return';
  a.href = '/shisaku?t=tools';
  a.textContent = '← 道具';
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
  a.href = '/shisaku?t=tools';
  a.textContent = `試作 ${count}`;
  return a;
}
