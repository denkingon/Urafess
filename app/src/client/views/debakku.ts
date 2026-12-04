import { BASE, encodeScene, fill, TOUR, type Scene } from '../debakku/scene';
import './debakku.css';

/**
 * デバック（/debakku。名前の欄に「デバック」）：アプリの画面を一通り眺める所（2026-12-03 本人の指定）。
 *
 * 本人：「一通り眺められるやつがない。名前で『デバック』にしたら一通り全体を見れるようにしろ。
 *       そのためにデバックには分岐を操作する操作盤を用意しろ」
 *
 * - 上のタブ「一通り」：参加者・本部・管理人画面・旗ゲーム・UraDev の画面を、場面ごとに小さく並べる。押すと大きく開く
 * - 上のタブ「操作盤」：画面1枚と、分岐（段階・役・牢屋・ミッション・緊急ボタン…）を切り替えるボタン。‹ › で一通りの順に送る
 * - 画面は本物のアプリをそのまま出す。サーバーにはつながず、にせのサーバー（debakku/fake.ts）が場面どおりの知らせを渡す。
 *   なので本番の部屋・名簿・記録には何も届かない。どのスマホで開いてもよい
 * - 道具なので白・黒・灰。色が付くのは画面の中だけ
 */

const SAVE_KEY = 'urafess:debakku';
const PHONE = { w: 390, h: 844 };

type Opt<T> = [value: T, label: string];
interface Row {
  key: string;
  label: string;
  opts: Opt<string | boolean | number>[];
  get: (s: Scene) => string | boolean | number;
  set: (s: Scene, v: string | boolean | number) => Scene;
  /** この画面のときだけ出す */
  on: Scene['screen'][];
  /** 変えたら画面を開き直す（覚えておく値・入室のしかたが変わるもの） */
  reload?: boolean;
}

const plain = <K extends keyof Scene>(key: K, label: string, opts: Opt<Scene[K]>[], on: Scene['screen'][], reload = false): Row => ({
  key,
  label,
  opts: opts as Opt<string | boolean | number>[],
  get: (s) => s[key] as string | boolean | number,
  set: (s, v) => ({ ...s, [key]: v }),
  on,
  reload,
});
const hata = <K extends keyof Scene['hata']>(key: K, label: string, opts: Opt<Scene['hata'][K]>[]): Row => ({
  key: `hata.${key}`,
  label,
  opts: opts as Opt<string | boolean | number>[],
  get: (s) => s.hata[key] as string | boolean | number,
  set: (s, v) => ({ ...s, hata: { ...s.hata, [key]: v } }),
  on: ['hata'],
});

const PL: Scene['screen'][] = ['player'];
const GAME: Scene['screen'][] = ['player', 'hq', 'host'];
const ROWS: Row[] = [
  plain('screen', '画面', [['player', '参加者'], ['hq', '本部'], ['host', '管理人画面'], ['hata', '旗ゲーム'], ['uradev', 'UraDev'], ['gassou', '合奏']], ['player', 'hq', 'host', 'hata', 'uradev', 'gassou'], true),
  plain('entry', '入室', [['in', '入っている'], ['name', '名前を入れる前'], ['known', '名簿にいる']], PL, true),
  plain('stage', '段階', [['lobby', '待合室'], ['drum', 'ドラムロール'], ['assigned', '配役'], ['escape', '逃走開始まで'], ['chase', '追跡開始まで'], ['game', 'ゲーム'], ['return', '広場に戻るまで'], ['result', '結果'], ['ended', '夜の終わり']], GAME),
  plain('role', '役', [['runner', '逃走者'], ['oni', '鬼'], ['watch', '見学'], ['removed', '参加していない']], PL),
  plain('jail', '牢屋', [['free', '逃げている'], ['jail', '牢屋'], ['freed', '解放の直後'], ['all', '全員が牢屋'], ['dq', '失格']], PL, true),
  plain('mode', '遊び方', [['dorokei', 'ドロケイ'], ['fueshi', '増やし鬼']], GAME),
  plain('winner', '結果', [['runner', '逃走者の勝ち'], ['oni', '鬼の勝ち']], GAME),
  plain('paused', '一時停止', [[false, 'なし'], [true, '止めている']], GAME),
  plain('notice', '知らせ', [['none', 'なし'], ['news', '確保の帯'], ['caught', '捕まった'], ['captured', '捕まえた'], ['freed', '牢屋から出た'], ['saved', '仲間を出した']], PL),
  plain('mission', 'ミッション', [['none', 'なし'], ['photo', '集合写真'], ['meet', '合流'], ['zone', '範囲']], GAME),
  plain('chat', 'チャット', [[false, 'なし'], [true, '届いている']], GAME),
  plain('sos', '緊急ボタン', [['none', '押していない'], ['open', '呼んだ'], ['ack', '本部が見た'], ['nohq', '本部がいない']], GAME),
  plain('lookup', 'LOOK UP', [[false, 'なし'], [true, '出ている']], GAME),
  plain('wish', '配役の希望', [['wish', '聞く'], ['lot', 'くじだけ']], PL),
  plain('area', '範囲', [['in', '中にいる'], ['out', '外にいる'], ['none', '決めていない']], PL),
  plain('perm', '許可のバナー', [['ok', '許可ずみ'], ['ask', 'まだ']], PL, true),
  plain('hqTab', '本部のタブ', [['auto', '段階に合わせる'], ['map', '地図'], ['people', '人'], ['chat', '話'], ['mission', 'ミッション'], ['deck', 'デッキ']], ['hq']),
  plain('online', '通信', [[true, 'つながっている'], [false, '切れている']], ['player', 'hq', 'host', 'hata'], true),
  hata('phase', '旗の段階', [['lobby', '待つ'], ['play', '試合中'], ['result', '結果']]),
  hata('side', '自分の色', [[0, '朱'], [1, '月白']]),
  hata('look', '旗の画面', [['out', '円の外'], ['near', '円が近い'], ['in', '円の中'], ['away', '属したまま外'], ['lost', '敗れた']]),
  hata('tie', '同数', [[false, 'なし'], [true, '止まって震える']]),
  hata('last2', '残り2分', [[false, 'まだ'], [true, '脈打つ']]),
  hata('out', '範囲', [[false, '中にいる'], [true, '外にいる']]),
  {
    key: 'uradev.t',
    label: '3つの軸',
    opts: [['game', 'ゲーム本編設定'], ['common', '共通設定'], ['players', 'プレイヤー一覧']],
    get: (s) => s.uradev.t,
    set: (s, v) => ({ ...s, uradev: { t: v as Scene['uradev']['t'], page: v === 'game' ? s.uradev.page : '' } }),
    on: ['uradev'],
    reload: true,
  },
  {
    key: 'uradev.page',
    label: 'ゲーム',
    opts: [['', '一覧'], ['shippo', 'しっぽとり'], ['dorokei', 'ドロケイ'], ['hata', '旗ゲーム']],
    get: (s) => s.uradev.page,
    set: (s, v) => ({ ...s, uradev: { t: 'game', page: v as Scene['uradev']['page'] } }),
    on: ['uradev'],
    reload: true,
  },
  {
    key: 'gassou.look',
    label: '合奏の画面',
    opts: [['gate', 'はじめる前'], ['chord', '波が来た（和音）'], ['mel', 'メロディ'], ['rest', '待つ'], ['cond', '指揮']],
    get: (s) => s.gassou.look,
    set: (s, v) => ({ ...s, gassou: { look: v as Scene['gassou']['look'] } }),
    on: ['gassou'],
    reload: true,
  },
];

/** 画面ごとの URL（にせのサーバーにつなぐ印 ?dbk= を付ける） */
export function frameUrl(s: Scene): string {
  const path = s.screen === 'player' ? '/' : s.screen === 'hq' || s.screen === 'host' ? '/host' : s.screen === 'hata' ? '/hata' : s.screen === 'gassou' ? (s.gassou.look === 'cond' ? '/shisaku' : '/gassou') : '/shisaku';
  const extra = s.screen === 'gassou' && s.gassou.look === 'cond' ? 's=gassou&' : '';
  return `${path}?${extra}dbk=${encodeScene(s)}`;
}

function mk<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

interface Saved {
  view: 'tour' | 'panel';
  scene: Partial<Scene>;
  stop: number;
}
function load(): Saved {
  const d: Saved = { view: 'tour', scene: {}, stop: 0 };
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? '{}') as Partial<Saved>;
    if (s.view === 'tour' || s.view === 'panel') d.view = s.view;
    if (s.scene && typeof s.scene === 'object') d.scene = s.scene;
    if (Number.isInteger(s.stop) && s.stop! >= -1 && s.stop! < TOUR.length) d.stop = s.stop!;
  } catch {
    /* 初めて */
  }
  return d;
}

export function startDebakku(root: HTMLElement): void {
  document.title = 'デバック';
  document.body.classList.add('dbk-body');
  const saved = load();
  let view = saved.view;
  let scene = fill(saved.scene);
  /** 一通りの何番目を見ているか（操作盤で変えたら -1） */
  let stop = saved.stop;
  const params = new URLSearchParams(location.search);
  if (params.get('v') === 'panel' || params.get('v') === 'tour') view = params.get('v') as Saved['view'];
  if (params.has('n')) {
    const n = Number(params.get('n'));
    if (Number.isInteger(n) && n >= 0 && n < TOUR.length) {
      stop = n;
      scene = fill(TOUR[n].scene);
      view = 'panel';
    }
  }
  const save = () => {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ view, scene, stop } satisfies Saved));
    } catch {
      /* 覚えられないスマホ */
    }
  };

  const box = mk('div', 'dbk');
  box.innerHTML = `
    <header class="dbk-head">
      <h1>デバック</h1>
      <nav class="dbk-views" role="tablist">
        <button type="button" role="tab" data-view-go="tour">一通り</button>
        <button type="button" role="tab" data-view-go="panel">操作盤</button>
      </nav>
      <a class="dbk-back" href="/">入室へ戻る</a>
    </header>
    <section class="dbk-tour" data-view="tour">
      <p class="dbk-note">アプリの画面を場面ごとに並べた。押すと大きく開いて、操作盤で分岐を切り替えられる。どれもサーバーにはつながない、にせの試合。本番の部屋には何も届かない。</p>
      <div data-k="groups"></div>
    </section>
    <section class="dbk-panel" data-view="panel">
      <div class="dbk-stage">
        <div class="dbk-step">
          <button type="button" data-a="prev" aria-label="前の場面">‹</button>
          <div class="dbk-where"><b data-k="name"></b><span data-k="count"></span></div>
          <button type="button" data-a="next" aria-label="次の場面">›</button>
        </div>
        <div class="dbk-phone" data-k="phone"><iframe title="画面" data-k="frame"></iframe></div>
      </div>
      <div class="dbk-board" data-k="board"></div>
    </section>
  `;
  root.replaceChildren(box);
  const q = <T extends HTMLElement = HTMLElement>(k: string) => box.querySelector<T>(`[data-k="${k}"]`)!;
  const frame = q<HTMLIFrameElement>('frame');
  const phone = q('phone');
  const board = q('board');

  // ---------- 一通り ----------
  const groups = q('groups');
  const tiles: { el: HTMLElement; holder: HTMLElement; i: number; loaded: boolean }[] = [];
  let lastGroup = '';
  let grid: HTMLElement | null = null;
  TOUR.forEach((st, i) => {
    if (st.group !== lastGroup) {
      lastGroup = st.group;
      groups.append(mk('h2', 'dbk-group', st.group));
      grid = mk('div', 'dbk-grid');
      groups.append(grid);
    }
    const b = mk('button', 'dbk-tile');
    b.type = 'button';
    b.dataset.n = String(i);
    const holder = mk('span', 'dbk-thumb');
    b.append(holder, mk('span', 'dbk-cap', st.name));
    grid!.append(b);
    tiles.push({ el: b, holder, i, loaded: false });
  });
  // 小さい画面は、見えてきたものから1枚ずつ開く（いっぺんに開くとスマホが重い）
  const queue: (typeof tiles)[number][] = [];
  let busy = false;
  const pump = () => {
    if (busy || view !== 'tour') return;
    const t = queue.shift();
    if (!t) return;
    if (t.loaded) return pump();
    t.loaded = true;
    busy = true;
    const f = mk('iframe');
    f.title = TOUR[t.i].name;
    f.tabIndex = -1;
    f.setAttribute('aria-hidden', 'true');
    let done = false;
    const next = () => {
      if (done) return;
      done = true;
      setTimeout(() => {
        busy = false;
        pump();
      }, 250);
    };
    f.addEventListener('load', next);
    setTimeout(next, 4000);
    f.src = frameUrl(fill(TOUR[t.i].scene));
    t.holder.append(f);
  };
  const io = new IntersectionObserver(
    (es) => {
      for (const e of es) {
        if (!e.isIntersecting) continue;
        const t = tiles.find((x) => x.el === e.target);
        if (t && !t.loaded && !queue.includes(t)) queue.push(t);
      }
      queue.sort((a, b) => a.i - b.i);
      pump();
    },
    { rootMargin: '300px 0px' },
  );
  for (const t of tiles) io.observe(t.el);
  groups.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-n]');
    if (!b) return;
    goStop(Number(b.dataset.n));
    setView('panel');
  });

  // ---------- 操作盤 ----------
  const renderBoard = () => {
    const rows = ROWS.filter((r) => r.on.includes(scene.screen));
    board.replaceChildren(
      ...rows.map((r) => {
        const row = mk('div', 'dbk-row');
        row.append(mk('span', 'dbk-label', r.label));
        const chips = mk('div', 'dbk-chips');
        const cur = r.get(scene);
        r.opts.forEach(([v, label], oi) => {
          const c = mk('button', '', label);
          c.type = 'button';
          c.dataset.row = r.key;
          c.dataset.o = String(oi);
          c.setAttribute('aria-pressed', String(v === cur));
          chips.append(c);
        });
        row.append(chips);
        return row;
      }),
    );
  };
  board.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-row]');
    if (!b) return;
    const r = ROWS.find((x) => x.key === b.dataset.row)!;
    const v = r.opts[Number(b.dataset.o)][0];
    if (r.get(scene) === v) return;
    const next = r.set(scene, v);
    // 段階を待合室・夜の終わりに戻したら、役の画面に関わる分岐はそのまま（組み合わせは自由）
    stop = -1;
    apply(next, r.reload === true);
  });

  const where = () => {
    q('name').textContent = stop >= 0 ? TOUR[stop].name : '操作盤で変えた場面';
    q('count').textContent = stop >= 0 ? `${stop + 1} / ${TOUR.length}` : `— / ${TOUR.length}`;
  };

  /** いまの iframe に出している場面の URL（開き直すかを決めるため） */
  let shownUrl = '';
  let shownScene: Scene | null = null;
  const needReload = (a: Scene, b: Scene) => ROWS.some((r) => r.reload && r.get(a) !== r.get(b)) || a.jail !== b.jail && (a.jail === 'dq' || b.jail === 'dq');

  function apply(next: Scene, reload: boolean): void {
    const prev = shownScene;
    scene = next;
    save();
    renderBoard();
    where();
    if (view !== 'panel') return;
    if (!prev || reload || needReload(prev, next) || !frame.contentWindow) {
      shownUrl = frameUrl(next);
      frame.src = shownUrl;
    } else {
      frame.contentWindow.postMessage({ t: 'dbk-scene', scene: next }, location.origin);
      pickHqTab();
    }
    shownScene = next;
  }

  /** 本部のタブ：選んであれば、画面の中のタブを押す */
  const pickHqTab = () => {
    if (scene.screen !== 'hq' || scene.hqTab === 'auto') return;
    const tab = scene.hqTab;
    for (const ms of [400, 1200, 2500]) {
      setTimeout(() => {
        try {
          const b = frame.contentDocument?.querySelector<HTMLElement>(`.hq [data-tab="${tab}"]:not(.hq)`) ?? frame.contentDocument?.querySelector<HTMLElement>(`button[data-tab="${tab}"]`);
          if (b && !b.hasAttribute('aria-current')) b.click();
        } catch {
          /* まだ開いていない */
        }
      }, ms);
    }
  };
  frame.addEventListener('load', pickHqTab);

  function goStop(n: number): void {
    stop = (n + TOUR.length) % TOUR.length;
    apply(fill(TOUR[stop].scene), false);
  }
  box.querySelector('[data-a="prev"]')!.addEventListener('click', () => goStop(stop < 0 ? 0 : stop - 1));
  box.querySelector('[data-a="next"]')!.addEventListener('click', () => goStop(stop < 0 ? 0 : stop + 1));

  // ---------- 大きさ ----------
  const fit = () => {
    const stage = box.querySelector<HTMLElement>('.dbk-stage')!;
    const wide = window.innerWidth >= 900;
    const availW = wide ? Math.min(460, window.innerWidth * 0.45) : window.innerWidth - 32;
    const availH = wide ? window.innerHeight - 140 : Math.max(300, window.innerHeight * 0.56);
    const s = Math.min(availW / PHONE.w, availH / PHONE.h, 1);
    phone.style.width = `${Math.round(PHONE.w * s)}px`;
    phone.style.height = `${Math.round(PHONE.h * s)}px`;
    frame.style.width = `${PHONE.w}px`;
    frame.style.height = `${PHONE.h}px`;
    frame.style.transform = `scale(${s})`;
    stage.style.setProperty('--s', String(s));
    // 一通りの小さい画面：列の幅に合わせる
    const tile = tiles[0]?.el;
    if (tile) {
      const w = tile.getBoundingClientRect().width || 160;
      groups.style.setProperty('--ts', String(w / PHONE.w));
    }
  };
  window.addEventListener('resize', fit);

  function setView(v: Saved['view']): void {
    view = v;
    save();
    box.dataset.v = v;
    for (const b of box.querySelectorAll<HTMLElement>('[data-view-go]')) b.setAttribute('aria-selected', String(b.dataset.viewGo === v));
    fit();
    if (v === 'panel') {
      const url = frameUrl(scene);
      if (url !== shownUrl || !shownScene) {
        shownUrl = url;
        shownScene = scene;
        frame.src = url;
      }
      window.scrollTo(0, 0);
    } else {
      // 操作盤の画面は止めておく（裏で動かさない）
      frame.src = 'about:blank';
      shownUrl = '';
      shownScene = null;
      pump();
    }
  }
  box.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-view-go]');
    if (b) setView(b.dataset.viewGo as Saved['view']);
  });

  renderBoard();
  where();
  setView(view);
  requestAnimationFrame(fit);
  void BASE;
}
