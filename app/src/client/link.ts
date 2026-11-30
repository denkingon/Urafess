/**
 * りんく／うらりんく（/link・/uralink）。QR とリンクをまとめた2枚のページのしくみ。
 *
 * - 入口は名前：入室の名前の欄（か「自分のページ」の「名前を変える」）に「りんく」と打つと配る用のページ、
 *   「うらりんく」と打つと運営のページが開く。入らず・名前も変えない（試作の棚の UraDev と同じ道）
 * - りんく＝配る用だけ。管理系は入れない（2026-11-28 本人「りんくは管理系のやつは入れない」）
 * - うらりんく＝りんくの中身＋運営の置き場
 * - リンクは下の一覧 GROUPS に1行足すだけで並ぶ。画面（views/link.ts）は一覧から描き、
 *   どの行にも同じ2つの印（QR・コピー）が付く。行ごとの画面は作らない
 * - どちらも隠し言葉で、鍵ではない（知っていれば誰でも開ける。この一覧は公開されるコードの中にある）。
 *   開いた先（GitHub・Notion・claude.ai の artifact）は、それぞれのサインインが守る
 */

export interface LinkItem {
  /** 英小文字・数字・ハイフン。一度決めたら変えない */
  id: string;
  name: string;
  /** 英語の短い札（URAJI の大文字で出る） */
  en: string;
  /** https:// から。「/」で始めると、いま開いているアプリの場所につなぐ（本番でも手元でも自分を指す） */
  url: string;
}

export interface LinkGroup {
  id: string;
  name: string;
  en: string;
  /** true＝運営。うらりんくにだけ出す */
  ura: boolean;
  items: readonly LinkItem[];
}

const artifact = (slug: string): string => `https://claude.ai/artifact/${slug}`;
const notion = (id: string): string => `https://app.notion.com/p/${id}`;

export const GROUPS: readonly LinkGroup[] = [
  {
    id: 'share',
    name: '配る',
    en: 'SHARE',
    ura: false,
    items: [{ id: 'join', name: 'アプリに入る', en: 'JOIN', url: '/' }],
  },
  {
    id: 'app',
    name: 'アプリ',
    en: 'APP',
    ura: true,
    items: [
      { id: 'github', name: 'GitHub', en: 'REPO', url: 'https://github.com/denkingon/Urafess' },
      { id: 'versions', name: 'アプリの版の地図', en: 'VERSIONS', url: artifact('MpozCCq769HnUbiropeGdf') },
    ],
  },
  {
    id: 'overview',
    name: '全体を見る',
    en: 'OVERVIEW',
    ura: true,
    items: [
      { id: 'progress', name: '進捗マップ', en: 'PROGRESS', url: artifact('6r2tKyYRUH8LVRWKYePLsY') },
      { id: 'progress-canvas', name: '進捗マップ（キャンバス）', en: 'CANVAS', url: artifact('EQz4JhuJf8D9Qi3NkfEhLu') },
      { id: 'design-hq', name: 'デザイン本部', en: 'DESIGN HQ', url: artifact('9jDG7FX1Z44zuwF6Fjod8K') },
      { id: 'palette', name: '裏フェスのパレット', en: 'PALETTE', url: artifact('9CMYti9GWRJN1NwkNw9NJB') },
      { id: 'missing', name: '夜に足りないもの', en: 'MISSING', url: artifact('JENPxWq4cimQYXRRpJGYGy') },
    ],
  },
  {
    id: 'night',
    name: '当日・本部',
    en: 'NIGHT',
    ura: true,
    items: [
      { id: 'hq-canvas', name: '本部の絵', en: 'HQ CANVAS', url: artifact('PgnvfxENMF8uoDHj3fpN1k') },
      { id: 'script', name: '夜の台本', en: 'SCRIPT', url: artifact('C1Y1q9LLSbi83wWhmzAXbS') },
      { id: 'run-through', name: '今夜の通し', en: 'RUN', url: artifact('AbQrm1PpwtktffKytqRWRK') },
      { id: 'kyugo', name: '救護の外側', en: 'AID', url: artifact('T9A8Ux8xR6kbE5PGzrkCCZ') },
      { id: 'fuda', name: '3人で1枚の札', en: 'TICKET', url: artifact('C9azALWqVQYBdSrj3U35i3') },
    ],
  },
  {
    id: 'design',
    name: 'デザインの正本',
    en: 'DESIGN',
    ura: true,
    items: [
      { id: 'color', name: 'カラー', en: 'COLOR', url: artifact('QdLXqrSgREQcjdWcrxs3Hi') },
      { id: 'font', name: 'フォント（URAJI）', en: 'FONT', url: artifact('51KpKXTyAqecGQS2kp2hRK') },
      { id: 'font-knobs', name: 'URAJI つまみ', en: 'KNOBS', url: artifact('FabYiinMDhuPoC8WHhADeW') },
      { id: 'font-light', name: 'URAJI 光の字', en: 'LIGHT', url: artifact('AJfsz5zmbwquiHFTb3dHfb') },
      { id: 'picto', name: 'ピクトグラム', en: 'PICTO', url: artifact('CMH1f2tZ2NK4c7WR5kmU58') },
      { id: 'picto-knobs', name: 'ピクトグラム つまみ', en: 'KNOBS', url: artifact('WdFV1YdrFuNA2ZVpQsUm8v') },
      { id: 'rules-anim', name: 'ルールのアニメ', en: 'RULES', url: artifact('J5zMRkPMNXtxPPVdPKXkHm') },
      { id: 'map-knobs', name: '地図 つまみ', en: 'MAP', url: artifact('7jSvC1YcTPaPZjwFUTMebj') },
    ],
  },
  {
    id: 'notion',
    name: 'Notion',
    en: 'NOTION',
    ura: true,
    items: [
      { id: 'notion-top', name: '裏フェス / urafess', en: 'TOP', url: notion('3f20fa46e41e812598c8de28d03356b6') },
      { id: 'review', name: '反省 UrafessReviewDB', en: 'REVIEW', url: notion('4210fa46e41e819ea114c443bf6e9602') },
      { id: 'notion-app', name: 'Urafess APP', en: 'APP', url: notion('4100fa46e41e80369031cbf82795afc6') },
      { id: 'notion-premise', name: '裏フェスに前提は要らない。', en: 'PREMISE', url: notion('3de0fa46e41e80879d31d0438960749e') },
      { id: 'notion-next', name: 'Urafess - NEXT', en: 'NEXT', url: notion('3490fa46e41e8048820ce3c72b88a652') },
    ],
  },
];

/** そのページに出すまとまり：りんく＝配る用だけ、うらりんく＝全部 */
export const groupsFor = (ura: boolean, list: readonly LinkGroup[] = GROUPS): LinkGroup[] => list.filter((g) => ura || !g.ura);

/** 「/」で始まるリンクを、いま開いているアプリの場所につなぐ */
export const resolveUrl = (url: string, origin: string): string => (url.startsWith('/') ? `${origin.replace(/\/+$/, '')}${url}` : url);

/** 行に出す短い形（https:// と末尾の / を落とす） */
export const shortUrl = (url: string): string => url.replace(/^https?:\/\//, '').replace(/\/$/, '');

// ---------- 名前で入る扉 ----------

/** りんくの名前として効くもの（ひらがな・カタカナ・英字のどれで打っても合う） */
export const LINK_NAMES: readonly string[] = ['りんく', 'link'];
/** うらりんくの名前として効くもの */
export const URA_LINK_NAMES: readonly string[] = ['うらりんく', 'uralink'];

/** くらべる前の形：全角半角をそろえ、空白をとり、小文字にし、カタカナはひらがなにする */
const fold = (name: string): string =>
  name
    .normalize('NFKC')
    .replace(/\s+/gu, '')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

export const isLinkName = (name: string): boolean => LINK_NAMES.includes(fold(name));
export const isUraLinkName = (name: string): boolean => URA_LINK_NAMES.includes(fold(name));

/** 打たれた名前が扉なら、開く先（/link か /uralink）。ちがえば null */
export const linkDoor = (name: string): '/link' | '/uralink' | null => (isUraLinkName(name) ? '/uralink' : isLinkName(name) ? '/link' : null);
