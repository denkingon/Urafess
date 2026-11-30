import qrcode from 'qrcode-generator';
import { groupsFor, resolveUrl, shortUrl, type LinkGroup, type LinkItem } from '../link';
import { esc } from '../ui';
import './link.css';

/**
 * りんく／うらりんく（/link・/uralink）。一覧（link.ts の GROUPS）から描くだけの画面。
 * 上に大きい QR が1つ。どの行にも同じ2つの印（QR・コピー）：QR の印を押すと、上の QR がその行のリンクに替わる。
 * 道具の側なので色は使わない（白・黒・灰）。
 */

/** QR を SVG にする（暗い升を1本の path に）。まわりの余白は升2つぶん（白い板の内側の余白と合わせて4つぶん以上になる） */
export function qrSvg(text: string): string {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const m = 2;
  let d = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!qr.isDark(r, c)) continue;
      // 横に続く暗い升は1つの長方形にまとめる
      let w = 1;
      while (c + w < n && qr.isDark(r, c + w)) w++;
      d += `M${c + m} ${r + m}h${w}v1h-${w}z`;
      c += w - 1;
    }
  }
  const size = n + m * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="QR"><path d="${d}"/></svg>`;
}

const ICON_QR =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM18 18h3v3h-3z" fill="currentColor" stroke="none"/></svg>';
const ICON_COPY =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>';
const ICON_DONE =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // 古い端末・許しの無い場面：見えない欄に入れて選び、写す
    const t = document.createElement('textarea');
    t.value = text;
    t.setAttribute('readonly', '');
    t.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.append(t);
    t.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    t.remove();
    return ok;
  }
}

export function startLinks(root: HTMLElement, ura: boolean, origin: string = location.origin): void {
  const groups: LinkGroup[] = groupsFor(ura);
  const all: LinkItem[] = groups.flatMap((g) => g.items);
  const urlOf = (it: LinkItem) => resolveUrl(it.url, origin);
  let picked = all[0]?.id ?? '';
  /** コピーした行（しばらく印を ✓ にする） */
  let copied = '';
  let copiedTimer = 0;

  const el = document.createElement('main');
  el.className = 'phone links';

  const row = (it: LinkItem): string => {
    const url = urlOf(it);
    const on = it.id === picked;
    return `<div class="lk-row${on ? ' is-on' : ''}">
        <a class="lk-open" href="${esc(url)}" target="_blank" rel="noopener">
          <b>${esc(it.name)}<i class="u">${esc(it.en)}</i></b><span>${esc(shortUrl(url))}</span>
        </a>
        <button type="button" class="lk-btn" data-a="qr" data-id="${esc(it.id)}" aria-pressed="${on}" aria-label="${esc(it.name)} の QR を出す">${ICON_QR}</button>
        <button type="button" class="lk-btn" data-a="copy" data-id="${esc(it.id)}" aria-label="${esc(it.name)} のリンクをコピー">${copied === it.id ? ICON_DONE : ICON_COPY}</button>
      </div>`;
  };

  const draw = () => {
    const cur = all.find((x) => x.id === picked) ?? all[0];
    el.innerHTML = `
      <header class="lk-head">
        <h1>${ura ? 'うらりんく' : 'りんく'}</h1>
        <p>${ura ? '運営の置き場。「りんく」の中身も入っている。' : '見せる・送る。'}QR の印を押すと、大きい QR がそのリンクに替わる。</p>
      </header>
      ${
        cur
          ? `<div class="lk-big" data-k="big">${qrSvg(urlOf(cur))}<div class="lk-cap"><b>${esc(cur.name)}</b><span class="u">${esc(cur.en)}</span></div></div>`
          : '<p class="lk-empty">まだ無い</p>'
      }
      ${groups
        .map(
          (g) => `<section>
            <div class="lk-h"><h2>${esc(g.name)}</h2><span class="u">${esc(g.en)}</span></div>
            ${g.items.map(row).join('')}
          </section>`,
        )
        .join('')}
      <a class="lk-back" href="/">← アプリへ戻る</a>
    `;
  };
  draw();

  el.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('button');
    const id = btn?.dataset.id;
    const it = id ? all.find((x) => x.id === id) : undefined;
    if (!btn || !it) return;
    if (btn.dataset.a === 'qr') {
      picked = it.id;
      draw();
      // 長い一覧の下の方で押しても、替わった QR が見える所へ
      el.querySelector('[data-k="big"]')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } else if (btn.dataset.a === 'copy') {
      void copyText(urlOf(it)).then((ok) => {
        if (!ok) return;
        copied = it.id;
        draw();
        clearTimeout(copiedTimer);
        copiedTimer = window.setTimeout(() => {
          copied = '';
          draw();
        }, 1400);
      });
    }
  });
  root.replaceChildren(el);
}
