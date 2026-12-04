/**
 * 変わったこと：公開したバージョンごとに「何が・画面のどこで」変わったか。
 *
 * 1つの変更（PR）＝ kawatta/ に JSON を1つ足す。ファイル名は「公開する日-時分-短い名前.json」。
 * 書き方は README の「変わったことの書き方」。test/kawatta.test.ts が形を確かめる。
 * アプリを開いたとき、まだ見ていないものを views/kawatta.ts が出す（作る側のスマホだけ）。
 */

/** その変更が見える画面 */
export type KawariWho = 'UraDev' | '本部' | '参加者';

export type KawariItem = {
  /** 何が変わったか。1〜2文。本人の言葉（用語辞書の見出し）で */
  what: string;
  /** 画面のどこか。開く順に。例：["UraDev", "共通設定", "マップ"] */
  where: string[];
  who: KawariWho;
  /** 「見る」で開く所（例：/shisaku?t=common）。無ければボタンを出さない */
  go?: string;
  /** 変わった所に「新」の印を付ける要素（CSS のセレクタ）。押すか7日たつと消える */
  spot?: string;
  /** 小さい絵（public/kawatta/ に置く。幅600まで） */
  img?: string;
};

export type Kawari = {
  /** ファイル名（.json を除く）。見たかどうかはこれで覚える */
  id: string;
  /** 公開した日時（日本時間。例：2026-12-03T01:18+09:00） */
  at: string;
  pr?: number;
  /** 1行の見出し */
  title: string;
  items: KawariItem[];
};

const files = import.meta.glob<Omit<Kawari, 'id'>>('./kawatta/*.json', { eager: true, import: 'default' });

/** 新しい順 */
export const KAWATTA: Kawari[] = Object.entries(files)
  .map(([path, k]) => ({ ...k, id: path.replace(/^.*\/|\.json$/g, '') }))
  .sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.id.localeCompare(a.id));

/** 12/3 1:18 */
export function kawariTime(at: string): string {
  const d = new Date(Date.parse(at) + 9 * 3600_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${d.getUTCHours()}:${p(d.getUTCMinutes())}`;
}
