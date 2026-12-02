import { KAWATTA, kawariTime, type Kawari, type KawariItem } from '../kawatta';
import { esc } from '../ui';
import './kawatta.css';

/**
 * 変わったこと（2026-12-03 本人「スマホに入れたときにどこがアップデートされたのかクソわかりにくい」）。
 * - 新しいバージョンを開いたら、まだ見ていない変更を「場所つき」で1枚に出す（作る側のスマホだけ。参加者・試合中には出さない）
 * - 変わった所（spot）に「新」の印。押すか7日たつと消える
 * - 共通設定 →「このバージョン」に、これまでの変更を並べる（kawattaHistory）
 */

const SEEN = 'urafess:kawatta-seen';
const SPOTS = 'urafess:kawatta-spots';
/** UraDev を開いたことのあるスマホ（＝作る側）。本部に入ったことのあるスマホ（urafess:host-device）も作る側 */
export const DEV_DEVICE_KEY = 'urafess:dev-device';
/** 一度に出すのはここまで。古いものは共通設定の「このバージョン」で見る */
const MAX = 8;
const MARK_DAYS = 7;

const read = (k: string): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(k) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
};
const write = (k: string, v: string[]) => {
  try {
    localStorage.setItem(k, JSON.stringify(v.slice(-300)));
  } catch {
    // 保存できない端末では毎回出る。困るほどではない
  }
};

export function isMakerDevice(): boolean {
  try {
    return localStorage.getItem(DEV_DEVICE_KEY) === '1' || localStorage.getItem('urafess:host-device') === '1';
  } catch {
    return false;
  }
}

export function unseen(list: Kawari[] = KAWATTA): Kawari[] {
  const seen = new Set(read(SEEN));
  return list.filter((k) => !seen.has(k.id));
}

function markSeen(list: Kawari[]): void {
  write(SEEN, [...new Set([...read(SEEN), ...list.map((k) => k.id)])]);
}

const WHO: Record<KawariItem['who'], string> = { UraDev: 'UraDev', 本部: '本部', 参加者: '参加者の画面' };

function itemHTML(i: KawariItem, withImg: boolean): string {
  const where = i.where.map((w) => `<span>${esc(w)}</span>`).join('<i aria-hidden="true">›</i>');
  return `<li class="kw-item">
      <p class="kw-what">${esc(i.what)}</p>
      <div class="kw-where">
        <span class="kw-path" data-who="${esc(i.who)}">${where}</span>
        ${i.go ? `<a class="kw-go" href="${esc(i.go)}" data-kw-go>見る<i aria-hidden="true">→</i></a>` : ''}
      </div>
      ${withImg && i.img ? `<img class="kw-img" src="${esc(i.img)}" alt="" loading="lazy">` : ''}
    </li>`;
}

function entryHTML(k: Kawari, withImg: boolean): string {
  const who = [...new Set(k.items.map((i) => WHO[i.who]))].join('・');
  return `<article class="kw-entry">
      <header class="kw-h"><time>${esc(kawariTime(k.at))}</time><small>${esc(who)}</small></header>
      <h3>${esc(k.title)}</h3>
      <ul>${k.items.map((i) => itemHTML(i, withImg)).join('')}</ul>
    </article>`;
}

/** まだ見ていない変更があれば1枚に出す。出したら true */
export function showKawatta(list: Kawari[] = unseen()): boolean {
  if (!list.length || document.querySelector('.kw-sheet')) return false;
  const shown = list.slice(0, MAX);
  const rest = list.length - shown.length;
  const sheet = document.createElement('div');
  sheet.className = 'kw-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-label', '変わったこと');
  sheet.innerHTML = `
    <div class="kw-in">
      <header class="kw-top">
        <h2>変わったこと<small>前に開いたあとに公開されたもの ${list.length}つ</small></h2>
      </header>
      ${shown.map((k) => entryHTML(k, true)).join('')}
      ${rest > 0 ? `<p class="kw-rest">ほかに ${rest}つ。UraDev → 共通設定 →「このバージョン」で見られる</p>` : ''}
      <p class="kw-note">変わった所には <b class="kw-dot-sample">新</b> の印が付いている（押すと消える）。この一覧は、UraDev → 共通設定 →「このバージョン」でも見られる。</p>
    </div>
    <div class="kw-foot"><button type="button" data-kw-ok>わかった</button></div>`;
  const close = () => {
    markSeen(list);
    sheet.remove();
    document.documentElement.classList.remove('kw-open');
  };
  sheet.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-kw-ok]')) close();
    else if (t.closest('[data-kw-go]')) markSeen(list); // 開いた先でまた出ないように
  });
  document.body.append(sheet);
  document.documentElement.classList.add('kw-open');
  return true;
}

/** 共通設定の「このバージョン」の下：これまでの変更（新しい順） */
export function kawattaHistory(): string {
  if (!KAWATTA.length) return '';
  return `<div class="kw-history">${KAWATTA.map((k) => entryHTML(k, false)).join('')}</div>`;
}

/** 変わった所に「新」の印を付ける。押すか7日たつと消える */
export function startMarks(): void {
  const now = Date.now();
  const spots = KAWATTA.filter((k) => now - Date.parse(k.at) < MARK_DAYS * 86400_000).flatMap((k) =>
    k.items.filter((i) => i.spot).map((i) => ({ key: `${k.id}|${i.spot}`, sel: i.spot! })),
  );
  if (!spots.length) return;
  const apply = () => {
    const done = new Set(read(SPOTS));
    for (const s of spots) {
      if (done.has(s.key)) continue;
      let els: NodeListOf<HTMLElement>;
      try {
        els = document.querySelectorAll<HTMLElement>(s.sel);
      } catch {
        continue;
      }
      for (const el of els) if (el.dataset.kw !== s.key) el.dataset.kw = s.key;
    }
  };
  document.addEventListener(
    'click',
    (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-kw]');
      if (!el?.dataset.kw) return;
      // 同じ所に付いた印（いくつかの変更が同じ所を指す）をまとめて消す
      const hit = spots.filter((sp) => {
        try {
          return el.matches(sp.sel);
        } catch {
          return false;
        }
      });
      write(SPOTS, [...read(SPOTS), el.dataset.kw, ...hit.map((sp) => sp.key)]);
      for (const x of document.querySelectorAll<HTMLElement>('[data-kw]')) if (hit.some((sp) => x.dataset.kw === sp.key) || x === el) delete x.dataset.kw;
    },
    true,
  );
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      apply();
    });
  }).observe(document.body, { childList: true, subtree: true });
  apply();
}

/**
 * アプリを開いたときに呼ぶ。作る側のスマホで、試合中でなければ出す。
 * idle：いま出してよいか（試合中は false）。画面の状態が届くのを少し待ってから見る。maker：UraDev は作る側と決まっているので true を渡す
 */
export function startKawatta(idle: () => boolean = () => true, maker = isMakerDevice()): void {
  if (!maker) return;
  startMarks();
  const tryShow = () => {
    if (document.visibilityState === 'visible' && idle()) showKawatta();
  };
  setTimeout(tryShow, 1200);
  document.addEventListener('visibilitychange', () => setTimeout(tryShow, 600));
}
