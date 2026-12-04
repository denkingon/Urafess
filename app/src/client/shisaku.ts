/**
 * 試作のスイッチと画面のしくみ（/shisaku）。試作を本番のアプリに「切った状態」で入れておき、自分のスマホでだけ入れて試す。
 * /shisaku を開くと DEV の画面：下に「ゲーム本編設定」「共通設定」「プレイヤー一覧」。この一覧のスイッチと画面は「共通設定」に出る。
 *
 * - 試作は下の一覧 TRIALS に1行足すだけで棚に並ぶ。棚の画面（views/shisaku.ts）は一覧から描くので、個別の画面は作らない
 * - スイッチ：参加者の画面を変える試作。コードの中で trialOn('名前') を見て枝分かれする。入・切はこのスマホだけが覚える
 *   （サーバーには送らない。ほかの人の画面は変わらない）
 * - 画面：単体で開く試作。href（もうある画面へ行く）か load（/shisaku?s=名前 で、押したときにだけ読み込む）
 * - URL の ?try=名前 でも入れられる（?try=-名前 で切る、?try=off で全部切る。コンマで並べられる）。
 *   ホーム画面のアプリには URL の欄が無いので、ふだんは棚で押す
 * - 本番に上げる（スイッチなしで全員に出す）と決めた試作は、trialOn の枝を消して一覧から外す。やめた試作も同じ
 */

export interface Trial {
  /** 英小文字・数字・ハイフン。一度決めたら変えない（スマホが覚えている名前とずれる） */
  id: string;
  kind: 'switch' | 'screen';
  name: string;
  /** 何が変わるか・何を見る試作か（1文） */
  what: string;
  /** スイッチ：どこで見えるか（「入室〜結果の後ろ」など） */
  where?: string;
  /** 棚に入れた日（月/日） */
  since: string;
  /** スイッチ：共通設定のどのまとまりに出すか（無ければ「スイッチ」） */
  group?: 'map' | 'chat';
  /** 画面：そのゲームの設定の中から開く（共通設定の一覧には出さない） */
  game?: 'hata';
  /** 画面：もうある画面へ行く */
  href?: string;
  /** 画面：/shisaku?s=名前 で開く。押したときにだけ読み込む（本番の読み込みを重くしない） */
  load?: () => Promise<{ mount(root: HTMLElement): void }>;
}

export const TRIALS: readonly Trial[] = [
  {
    // 旗ゲームそのもの（5人で試す入口）は、DEV の画面の「ゲーム本編設定」→「旗ゲーム」。ここは、偽の4人と見るだけの画面（旗ゲームの設定のいちばん下から開く）
    id: 'hata-hitori',
    kind: 'screen',
    name: '偽物のテスト（旗ゲーム）',
    what: '偽の4人が「加勢の1場面」を歩く。自分は立っているだけ。このスマホだけの部屋で動くので、みんなの試合には触れない。4倍速あり',
    since: '12/1',
    game: 'hata',
    load: () => import('./views/trial-hata').then((m) => ({ mount: (root: HTMLElement) => m.mount(root, { solo: true }) })),
  },
  {
    id: 'bg-off',
    kind: 'switch',
    name: '背景の地図を消す',
    what: '後ろに敷いた SFC の地図を出さず、闇の地だけにする',
    where: '入室〜結果の全部の画面',
    since: '11/12',
    group: 'map',
  },
  {
    id: 'exposed-edge',
    kind: 'screen',
    name: '位置がバレている（黄と黒の縞）',
    what: '画面の縁の縞・上の札・自分の点の色を、本物のスマホの明るさで見る。絵だけで、ゲームとはつながっていない',
    since: '11/26',
    load: () => import('./views/trial-exposed'),
  },
  {
    id: 'gassou',
    kind: 'screen',
    name: '合奏',
    what: 'ひとり1音。体を揺らす・回ると自分の音がふくらみ、みんなで和音になる。ここは指揮（曲を選ぶ・進める）。偽の30人で、ひとりでも鳴らせる',
    since: '12/4',
    load: () => import('./views/gassou').then((m) => ({ mount: (root: HTMLElement) => m.mountGassou(root, { conductor: true }) })),
  },
  { id: 'lab-sound', kind: 'screen', name: '音の試し', what: '2台で「鳴らす」「聞く」。超音波が届いているかの針', since: '11/6', href: '/lab' },
  { id: 'lab-run', kind: 'screen', name: '走りの試し', what: '走りの判定の数字を、このスマホの動きで見る', since: '11/7', href: '/lab?k=run' },
];

/** 試しの部屋。本番の部屋（main）とは別の部屋で、名簿も記録も分かれる */
export const TRIAL_ROOM = 'shisaku';

const KEY = 'urafess:shisaku';
const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

export interface KV {
  get(k: string): string | null;
  set(k: string, v: string): void;
}

const browserStore: KV = {
  get: (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      // 保存できない端末では、開いている間だけ効かない（スイッチは全部「切」のまま）
    }
  },
};

export const switches = (list: readonly Trial[] = TRIALS): Trial[] => list.filter((t) => t.kind === 'switch');
export const screens = (list: readonly Trial[] = TRIALS): Trial[] => list.filter((t) => t.kind === 'screen');

/** このスマホで入っているスイッチ。一覧から外れた試作（本番に上げた・やめた）の名前は捨てる */
export function readOn(store: KV = browserStore, list: readonly Trial[] = TRIALS): string[] {
  let raw: unknown;
  try {
    raw = JSON.parse(store.get(KEY) ?? '[]');
  } catch {
    raw = [];
  }
  if (!Array.isArray(raw)) return [];
  const known = new Set(switches(list).map((t) => t.id));
  return [...new Set(raw.filter((x): x is string => typeof x === 'string' && known.has(x)))];
}

export function writeOn(ids: readonly string[], store: KV = browserStore, list: readonly Trial[] = TRIALS): string[] {
  const known = new Set(switches(list).map((t) => t.id));
  const next = [...new Set(ids.filter((id) => known.has(id)))];
  store.set(KEY, JSON.stringify(next));
  return next;
}

export function setTrial(id: string, on: boolean, store: KV = browserStore, list: readonly Trial[] = TRIALS): string[] {
  const now = readOn(store, list).filter((x) => x !== id);
  return writeOn(on ? [...now, id] : now, store, list);
}

/** 同種のものをまとめて：スイッチを全部入れる・全部切る */
export function setAll(on: boolean, store: KV = browserStore, list: readonly Trial[] = TRIALS): string[] {
  return writeOn(on ? switches(list).map((t) => t.id) : [], store, list);
}

/**
 * ?try= の読み方。「a,b」＝入れる、「-a」＝切る、「off」＝全部切る。知らない名前・形のちがう名前は捨てる。
 * 返すのは、いま入っている名前に当てたあとの名前
 */
export function applyTry(param: string, current: readonly string[], list: readonly Trial[] = TRIALS): string[] {
  const known = new Set(switches(list).map((t) => t.id));
  let next = current.filter((id) => known.has(id));
  for (const part of param.split(',').map((s) => s.trim().toLowerCase())) {
    if (part === 'off') {
      next = [];
      continue;
    }
    const off = part.startsWith('-');
    const id = off ? part.slice(1) : part;
    if (!ID.test(id) || !known.has(id)) continue;
    next = next.filter((x) => x !== id);
    if (!off) next.push(id);
  }
  return next;
}

let cache: Set<string> | null = null;

/** コードの中の枝分かれに使う。開いたときの状態で決まる（入・切を変えたら、棚がアプリを読み込み直す） */
export function trialOn(id: string): boolean {
  cache ??= new Set(readOn());
  return cache.has(id);
}

/** いくつ入っているか（参加者の画面の「試作」の印） */
export function onCount(): number {
  cache ??= new Set(readOn());
  return cache.size;
}

/** 開いたときに1回：URL の ?try= を覚えて、URL からは消す */
export function adoptTryParam(params: URLSearchParams): boolean {
  const raw = params.get('try');
  if (raw === null) return false;
  cache = new Set(writeOn(applyTry(raw, readOn())));
  params.delete('try');
  return true;
}

/**
 * 棚への合言葉になる名前。入室の名前の欄・自分のページの「名前を変える」にこれを打つと、入らずに棚が開く（2026-11-26 本人の指定）。
 * 大文字小文字・全角半角・前後や間の空白のちがいは同じとみなす。この名前では名簿に入れない
 */
export const DEV_NAME = 'UraDev';
export const isDevName = (name: string): boolean => name.normalize('NFKC').replace(/\s+/g, '').toLowerCase() === DEV_NAME.toLowerCase();

/**
 * デバックへの合言葉（2026-12-03 本人の指定「名前で『デバック』にしたら一通り全体を見れるようにしろ」）。
 * 入室の名前の欄・自分のページの「名前を変える」にこれを打つと、入らずにデバック（/debakku）が開く。名簿には入れない。
 * 「デバッグ」と打っても同じ（全角・半角・前後の空白のちがいも同じとみなす）
 */
export const DEBAKKU_PATH = '/debakku';
export const isDebakkuName = (name: string): boolean => {
  const n = name.normalize('NFKC').replace(/\s+/g, '');
  return n === 'デバック' || n === 'デバッグ';
};

/**
 * 実測への入口（2026-11-26 本人の指定「いつもの入口で、名前に『テスト』がある人は実測の部屋に入る。シンプルに」）。
 * 入室の名前の欄・自分のページの「名前を変える」に「テスト」を含む名前を打つと、名簿に入らずに位置の実測の部屋（夜テスト /api/probe）へ移る。
 * 打った名前は夜テストの呼び名の欄に先に入れておく。部屋を替えるときは PROBE_SESSION だけを書き換える
 */
export const PROBE_SESSION = 'gn8jvh285b';
export const isTestName = (name: string): boolean => name.normalize('NFKC').includes('テスト');
export const goToProbe = (name: string): void => {
  try {
    localStorage.setItem('probe:label', name.slice(0, 20));
  } catch {
    /* 使えないときは呼び名を自分で入れてもらう */
  }
  location.assign(`/api/probe?s=${PROBE_SESSION}`);
};
