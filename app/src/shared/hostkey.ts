/**
 * 主催者の合言葉の合わせ方。
 * スマホで打つので、空白のあるなし・大文字小文字・全角半角のちがいは同じ合言葉とみなす
 * （「urafess with no 前例」は「Urafesswithno前例」と打っても合う）。
 */

/**
 * 本部の名前。入室でニックネームにこれを打つと、参加者にならずに主催者（本部 HQ）として入る。
 * この名前そのものが、どの部屋でも効くただ1つの鍵（知っている人は誰でも入れる。変えるときはここを変える）
 */
export const HQ_NAME = 'UraHQ';
/** 本部の名前として効くもの全部。短い「HQ」でも入れる（どちらを打っても同じ） */
export const HQ_NAMES: readonly string[] = [HQ_NAME, 'HQ'];

/** くらべる前の形にそろえる：全角半角をそろえ（NFKC）、小文字にし、空白を全部とる */
export function normalizeHostKey(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/gu, '');
}

/** 打たれた合言葉が、決めてある合言葉と同じか。どちらかが空なら合わない */
export function sameHostKey(given: unknown, expected: unknown): boolean {
  if (typeof given !== 'string' || typeof expected !== 'string') return false;
  const want = normalizeHostKey(expected);
  return want.length > 0 && normalizeHostKey(given) === want;
}

/** 入室で打たれた名前が、本部の名前か（空白・大文字小文字・全角半角はどう打っても合う） */
export function isHQName(name: unknown): boolean {
  return HQ_NAMES.some((n) => sameHostKey(name, n));
}

/**
 * 通信のヘッダー（x-host-token）に載せる形。ヘッダーには日本語をそのまま載せられない
 * （ブラウザが送る前にエラーにする）ので、% の形に直して送る
 */
export function encodeHostKey(value: string): string {
  return encodeURIComponent(value);
}

/** ヘッダーで届いた合言葉の候補：そのままと、% の形を戻したもの（前の版の画面はそのまま送ってくる） */
export function hostKeyCandidates(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const decoded = decodeURIComponent(raw);
    return decoded === raw ? [raw] : [decoded, raw];
  } catch {
    return [raw];
  }
}
