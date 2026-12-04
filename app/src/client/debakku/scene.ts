import type { Area } from '../../shared/area';
import type { ChatMsg } from '../../shared/chat';
import { DEFAULT_CHAT_JAIL, DEFAULT_PLACES } from '../../shared/chat';
import type { GassouMember, GassouSnap } from '../../shared/gassou';
import { HATA_DEFAULT, type HataMember, type HataSnap, type HataView, type Side } from '../../shared/hata';
import { DEFAULT_LEAD_RULES } from '../../shared/lead';
import type { GameView, GlowEntry, HostCastEntry, HostSummary, MateEntry, MeView, NoticeKind } from '../../shared/protocol';
import { ANNOUNCE_DEFAULT, DEFAULT_DURATIONS_MS, DEFAULT_RATIO, type RoleId } from '../../shared/rules';
import { cumulative } from '../../shared/schedule';
import { DEFAULT_SHRINK_PLAN } from '../../shared/shrink';

/**
 * デバック（名前の欄に「デバック」）：アプリの画面を、サーバーにつながずに一通り眺めるための「場面」。
 *
 * 場面＝操作盤で選んだ分岐の組み合わせ。この値から、にせのサーバー（debakku/fake.ts）が
 * 本物のサーバーと同じ形の知らせ（snap など）を作ってスマホの画面に渡す。画面のほうは本物のまま動く。
 * 本番の部屋・名簿・記録には何も届かない（つながない）。
 */

export type Screen = 'player' | 'hq' | 'host' | 'hata' | 'uradev' | 'gassou';
export type Stage = 'lobby' | 'drum' | 'assigned' | 'escape' | 'chase' | 'game' | 'return' | 'result' | 'ended';

export interface Scene {
  /** どの画面か：参加者・本部・管理人画面・旗ゲームの参加者・UraDev */
  screen: Screen;
  /** 入室：入っている／名前を入れる前／名簿にいる（名前のボタン） */
  entry: 'in' | 'name' | 'known';
  /** 段階 */
  stage: Stage;
  /** 役：逃走者・鬼・見学（次の配役から）・参加していない（外された） */
  role: 'runner' | 'oni' | 'watch' | 'removed';
  /** 牢屋：逃げている・牢屋・解放の直後・全員が牢屋・失格 */
  jail: 'free' | 'jail' | 'freed' | 'all' | 'dq';
  /** 遊び方 */
  mode: 'dorokei' | 'fueshi';
  /** 結果：どちらの勝ちか */
  winner: RoleId;
  paused: boolean;
  /** 許可のバナー：ok＝許可ずみ（出ない）、ask＝まだ（出る） */
  perm: 'ok' | 'ask';
  mission: 'none' | 'photo' | 'meet' | 'zone';
  /** 緊急ボタン：押していない・呼んだ・本部が見た・見ている本部がいない */
  sos: 'none' | 'open' | 'ack' | 'nohq';
  /** 知らせ：なし・確保の帯（全員へ）・自分が捕まった・自分が捕まえた・自分が牢屋から出た・自分が仲間を出した */
  notice: 'none' | 'news' | 'caught' | 'captured' | 'freed' | 'saved';
  /** チャットに言葉が届いている */
  chat: boolean;
  /** 配役の希望を聞く（wish）・くじだけ（lot） */
  wish: 'wish' | 'lot';
  lookup: boolean;
  /** 遊ぶ範囲：決めていない・中にいる・外にいる */
  area: 'none' | 'in' | 'out';
  /** つながっている */
  online: boolean;
  /** 本部のタブ（auto＝段階に合わせて本部が選ぶ） */
  hqTab: 'auto' | 'map' | 'people' | 'chat' | 'mission' | 'deck';
  /** 旗ゲーム */
  hata: {
    phase: 'lobby' | 'play' | 'result';
    side: Side;
    look: HataView['mode'];
    tie: boolean;
    /** 残り2分（脈打つ） */
    last2: boolean;
    /** 遊ぶ範囲の外 */
    out: boolean;
  };
  /** UraDev：3つの軸のどれか・ゲーム本編設定の中のどのページか */
  uradev: { t: 'game' | 'common' | 'players'; page: '' | 'hata' | 'dorokei' | 'shippo' };
  /** 合奏：はじめる前・波が来た（和音）・メロディ・待つ・指揮 */
  gassou: { look: 'gate' | 'chord' | 'mel' | 'rest' | 'cond' };
}

export const BASE: Scene = {
  screen: 'player',
  entry: 'in',
  stage: 'lobby',
  role: 'runner',
  jail: 'free',
  mode: 'dorokei',
  winner: 'runner',
  paused: false,
  perm: 'ok',
  mission: 'none',
  sos: 'none',
  notice: 'none',
  chat: false,
  wish: 'wish',
  lookup: false,
  area: 'in',
  online: true,
  hqTab: 'auto',
  hata: { phase: 'lobby', side: 0, look: 'out', tie: false, last2: false, out: false },
  uradev: { t: 'game', page: '' },
  gassou: { look: 'chord' },
};

/** 一部だけ書いた場面を、足りない所を BASE で埋めて返す */
export function fill(p: Partial<Scene> | null | undefined): Scene {
  const s = { ...BASE, ...(p ?? {}) } as Scene;
  s.hata = { ...BASE.hata, ...(p?.hata ?? {}) };
  s.uradev = { ...BASE.uradev, ...(p?.uradev ?? {}) };
  s.gassou = { ...BASE.gassou, ...(p?.gassou ?? {}) };
  return s;
}

/** URL に載せる形（短くするため、BASE と同じ値は省く） */
export function encodeScene(s: Scene): string {
  const diff: Record<string, unknown> = {};
  for (const k of Object.keys(s) as (keyof Scene)[]) {
    if (JSON.stringify(s[k]) !== JSON.stringify(BASE[k])) diff[k] = s[k];
  }
  return encodeURIComponent(JSON.stringify(diff));
}

export function decodeScene(raw: string | null): Scene | null {
  if (raw === null) return null;
  try {
    return fill(JSON.parse(decodeURIComponent(raw)) as Partial<Scene>);
  } catch {
    try {
      return fill(JSON.parse(raw) as Partial<Scene>);
    } catch {
      return fill({});
    }
  }
}

// ---------- 一通り：眺める順の場面 ----------

export interface Stop {
  /** 見出し（本人の言葉で） */
  name: string;
  /** どの組か */
  group: string;
  scene: Partial<Scene>;
}

const P = 'player';
export const TOUR: Stop[] = [
  { group: '参加者・入室', name: '名前を入れる（入室）', scene: { screen: P, entry: 'name' } },
  { group: '参加者・入室', name: '名簿にいる（名前のボタン）', scene: { screen: P, entry: 'known' } },
  { group: '参加者・入室', name: '許可のバナー', scene: { screen: P, perm: 'ask' } },
  { group: '参加者・待合室', name: '待合室（配役の希望を選ぶ）', scene: { screen: P } },
  { group: '参加者・待合室', name: '待合室（くじだけ）', scene: { screen: P, wish: 'lot' } },
  { group: '参加者・配役', name: '配役（ドラムロール）', scene: { screen: P, stage: 'drum' } },
  { group: '参加者・配役', name: '配役：逃走者', scene: { screen: P, stage: 'assigned' } },
  { group: '参加者・配役', name: '配役：鬼', scene: { screen: P, stage: 'assigned', role: 'oni' } },
  { group: '参加者・試合', name: '逃走開始まで（逃走者）', scene: { screen: P, stage: 'escape' } },
  { group: '参加者・試合', name: '追跡開始まで（鬼）', scene: { screen: P, stage: 'chase', role: 'oni' } },
  { group: '参加者・試合', name: 'ゲーム中（逃走者）', scene: { screen: P, stage: 'game' } },
  { group: '参加者・試合', name: 'ゲーム中（鬼）', scene: { screen: P, stage: 'game', role: 'oni' } },
  { group: '参加者・試合', name: '一時停止', scene: { screen: P, stage: 'game', paused: true } },
  { group: '参加者・試合', name: 'チャット', scene: { screen: P, stage: 'game', chat: true } },
  { group: '参加者・試合', name: '確保の帯（全員へ）', scene: { screen: P, stage: 'game', notice: 'news' } },
  { group: '参加者・試合', name: '捕まえた（鬼）', scene: { screen: P, stage: 'game', role: 'oni', notice: 'captured' } },
  { group: '参加者・牢屋', name: '捕まった', scene: { screen: P, stage: 'game', jail: 'jail', notice: 'caught' } },
  { group: '参加者・牢屋', name: '牢屋', scene: { screen: P, stage: 'game', jail: 'jail' } },
  { group: '参加者・牢屋', name: '解放（牢屋から出た直後）', scene: { screen: P, stage: 'game', jail: 'freed', notice: 'freed' } },
  { group: '参加者・牢屋', name: '全員が牢屋', scene: { screen: P, stage: 'game', jail: 'all' } },
  { group: '参加者・牢屋', name: '範囲の外（戻れ）', scene: { screen: P, stage: 'game', area: 'out' } },
  { group: '参加者・牢屋', name: '失格・出頭', scene: { screen: P, stage: 'game', jail: 'dq' } },
  { group: '参加者・ミッション', name: 'ミッション：集合写真', scene: { screen: P, stage: 'game', mission: 'photo' } },
  { group: '参加者・ミッション', name: 'ミッション：合流', scene: { screen: P, stage: 'game', mission: 'meet' } },
  { group: '参加者・ミッション', name: 'ミッション：範囲', scene: { screen: P, stage: 'game', mission: 'zone' } },
  { group: '参加者・増やし鬼', name: '増やし鬼：鬼になった', scene: { screen: P, stage: 'game', mode: 'fueshi', jail: 'jail' } },
  { group: '参加者・増やし鬼', name: '増やし鬼：結果', scene: { screen: P, stage: 'result', mode: 'fueshi' } },
  { group: '参加者・終わり', name: '広場に戻るまで', scene: { screen: P, stage: 'return' } },
  { group: '参加者・終わり', name: '結果：逃走者の勝ち', scene: { screen: P, stage: 'result' } },
  { group: '参加者・終わり', name: '結果：鬼の勝ち（自分は逃走者）', scene: { screen: P, stage: 'result', winner: 'oni' } },
  { group: '参加者・終わり', name: '見学（次の配役から）', scene: { screen: P, stage: 'game', role: 'watch' } },
  { group: '参加者・終わり', name: '参加していない（外された）', scene: { screen: P, stage: 'game', role: 'removed' } },
  { group: '参加者・終わり', name: '夜の終わり', scene: { screen: P, stage: 'ended' } },
  { group: '参加者・そのほか', name: 'LOOK UP', scene: { screen: P, stage: 'game', lookup: true } },
  { group: '参加者・そのほか', name: 'つながっていない', scene: { screen: P, stage: 'game', online: false } },
  { group: '本部', name: '本部：待合室（デッキ）', scene: { screen: 'hq' } },
  { group: '本部', name: '本部：配役のあと（人）', scene: { screen: 'hq', stage: 'assigned' } },
  { group: '本部', name: '本部：ゲーム中（地図）', scene: { screen: 'hq', stage: 'game' } },
  { group: '本部', name: '本部：チャット', scene: { screen: 'hq', stage: 'game', chat: true, hqTab: 'chat' } },
  { group: '本部', name: '本部：ミッション', scene: { screen: 'hq', stage: 'game', mission: 'photo', hqTab: 'mission' } },
  { group: '本部', name: '本部：緊急ボタンが届いた', scene: { screen: 'hq', stage: 'game', sos: 'open' } },
  { group: '本部', name: '本部：結果', scene: { screen: 'hq', stage: 'result' } },
  { group: '本部', name: '管理人画面', scene: { screen: 'host', stage: 'game' } },
  { group: '旗ゲーム', name: '旗：参加者の入口（色を選ぶ）', scene: { screen: 'hata' } },
  { group: '旗ゲーム', name: '旗：円の外（一色）', scene: { screen: 'hata', hata: { ...BASE.hata, phase: 'play', look: 'out' } } },
  { group: '旗ゲーム', name: '旗：円が近い', scene: { screen: 'hata', hata: { ...BASE.hata, phase: 'play', look: 'near' } } },
  { group: '旗ゲーム', name: '旗：円の中（二色）', scene: { screen: 'hata', hata: { ...BASE.hata, phase: 'play', look: 'in' } } },
  { group: '旗ゲーム', name: '旗：同数で止まって震える', scene: { screen: 'hata', hata: { ...BASE.hata, phase: 'play', look: 'in', tie: true } } },
  { group: '旗ゲーム', name: '旗：円から出たが旗に属したまま', scene: { screen: 'hata', hata: { ...BASE.hata, phase: 'play', look: 'away' } } },
  { group: '旗ゲーム', name: '旗：敗れた', scene: { screen: 'hata', hata: { ...BASE.hata, phase: 'play', look: 'lost' } } },
  { group: '旗ゲーム', name: '旗：残り2分（脈打つ）', scene: { screen: 'hata', hata: { ...BASE.hata, phase: 'play', look: 'in', last2: true } } },
  { group: '旗ゲーム', name: '旗：範囲の外（戻れ）', scene: { screen: 'hata', hata: { ...BASE.hata, phase: 'play', look: 'out', out: true } } },
  { group: '旗ゲーム', name: '旗：結果', scene: { screen: 'hata', hata: { ...BASE.hata, phase: 'result' } } },
  { group: 'UraDev', name: 'UraDev：ゲーム本編設定', scene: { screen: 'uradev' } },
  { group: 'UraDev', name: 'UraDev：旗ゲームの設定', scene: { screen: 'uradev', uradev: { t: 'game', page: 'hata' } } },
  { group: 'UraDev', name: 'UraDev：共通設定', scene: { screen: 'uradev', uradev: { t: 'common', page: '' } } },
  { group: 'UraDev', name: 'UraDev：プレイヤー一覧', scene: { screen: 'uradev', uradev: { t: 'players', page: '' } } },
  { group: '合奏', name: '合奏：参加者の入口（はじめる）', scene: { screen: 'gassou', gassou: { look: 'gate' } } },
  { group: '合奏', name: '合奏：波が来た（和音）', scene: { screen: 'gassou', gassou: { look: 'chord' } } },
  { group: '合奏', name: '合奏：メロディ', scene: { screen: 'gassou', gassou: { look: 'mel' } } },
  { group: '合奏', name: '合奏：待つ', scene: { screen: 'gassou', gassou: { look: 'rest' } } },
  { group: '合奏', name: '合奏：指揮（UraDev）', scene: { screen: 'gassou', gassou: { look: 'cond' } } },
];

// ---------- にせの人たち ----------

export const ME_NAME = 'じぶん';
const NAMES = ['あおい', 'たける', 'みく', 'りょう', 'はると', 'さくら', 'そうた', 'ゆい', 'けんと', 'ひなた', 'れん', 'まな', 'こう', 'えま', 'しん', 'のあ'];
/** SFC のまんなか */
export const CENTER = { lat: 35.388, lon: 139.4276 };
const rect = (dLat: number, dLon: number, at = 0): Area => ({
  pts: [
    [CENTER.lat - dLat, CENTER.lon - dLon],
    [CENTER.lat - dLat, CENTER.lon + dLon],
    [CENTER.lat + dLat, CENTER.lon + dLon],
    [CENTER.lat + dLat, CENTER.lon - dLon],
  ],
  at,
});
export const AREA = rect(0.0016, 0.0022);
const JAIL: Area = {
  pts: [
    [CENTER.lat - 0.00012, CENTER.lon - 0.00018],
    [CENTER.lat - 0.00012, CENTER.lon + 0.00002],
    [CENTER.lat + 0.00008, CENTER.lon + 0.00002],
    [CENTER.lat + 0.00008, CENTER.lon - 0.00018],
  ],
  at: 0,
};

/** 自分の位置（範囲の外なら北東の外） */
export function myPos(s: Scene): { lat: number; lon: number } {
  if (s.screen === 'hata' ? s.hata.out : s.area === 'out') return { lat: CENTER.lat + 0.0026, lon: CENTER.lon + 0.0031 };
  return { lat: CENTER.lat + 0.0003, lon: CENTER.lon + 0.0004 };
}

interface Person {
  pid: string;
  num: number;
  name: string;
  role: RoleId;
  caught: boolean;
}

/** 人数：自分を入れて12人（鬼4・逃走者8）。自分は1番 */
function people(s: Scene): Person[] {
  const myRole: RoleId = s.role === 'oni' ? 'oni' : 'runner';
  const out: Person[] = [];
  const roles: RoleId[] = ['oni', 'oni', 'oni', 'oni', 'runner', 'runner', 'runner', 'runner', 'runner', 'runner', 'runner'];
  // 自分の役の分を1人ぶん減らす
  roles.splice(roles.indexOf(myRole), 1);
  const caughtOthers = s.jail === 'all' ? 99 : s.stage === 'lobby' || s.stage === 'drum' || s.stage === 'assigned' || s.stage === 'escape' || s.stage === 'chase' ? 0 : 2;
  let c = 0;
  for (let i = 0; i < 11; i++) {
    const role = roles[i] ?? 'runner';
    const caught = role === 'runner' && c < caughtOthers;
    if (caught) c++;
    out.push({ pid: `p${i + 2}`, num: i + 2, name: NAMES[i], role, caught });
  }
  return out;
}

const DUR = DEFAULT_DURATIONS_MS;
const PHASE_INDEX: Partial<Record<Stage, number>> = { escape: 0, chase: 1, game: 2, return: 3 };

/** 本物のサーバーと同じ形の GameView・MeView・HostSummary を作る。now＝いまのサーバー時刻 */
export function buildGame(s: Scene, now: number, t0: number): { game: GameView; me: MeView; host: HostSummary } {
  const ps = people(s);
  const stageReal: GameView['stage'] =
    s.stage === 'lobby' ? 'lobby' : s.stage === 'drum' || s.stage === 'assigned' ? 'assigned' : s.stage === 'result' ? 'result' : s.stage === 'ended' ? 'ended' : 'timer';
  const lobby = stageReal === 'lobby';
  const myRole: RoleId | null = s.role === 'oni' ? 'oni' : s.role === 'runner' ? 'runner' : null;
  const fueshi = s.mode === 'fueshi';
  const meCaught = myRole === 'runner' && (s.jail === 'jail' || s.jail === 'all') && !fueshi && !lobby;
  const turned = fueshi && s.jail === 'jail' && myRole !== null && !lobby;
  const runnerTotal = ps.filter((p) => p.role === 'runner').length + (myRole === 'runner' ? 1 : 0);
  const oniTotal = ps.filter((p) => p.role === 'oni').length + (myRole === 'oni' ? 1 : 0);
  let caughtN = ps.filter((p) => p.caught).length + (meCaught ? 1 : 0);
  if (s.jail === 'all') caughtN = runnerTotal;
  const total = ps.length + 1;

  // タイマー：選んだ段階の、残りが少し進んだところ
  let timer: GameView['timer'] = null;
  const idx = PHASE_INDEX[s.stage];
  if (idx !== undefined) {
    const cum = cumulative(DUR);
    // 段階の始まりから、その段階の長さの 3割 進んだところ（ゲームは 1:48 経過＝残り 3:12）
    const into = Math.round(DUR[idx] * 0.36);
    const elapsed = cum[idx] + into;
    timer = s.paused
      ? { status: 'paused', t0: now - elapsed, floorElapsed: 0, pausedElapsed: elapsed, durations: [...DUR] }
      : { status: 'running', t0: t0 - elapsed, floorElapsed: 0, pausedElapsed: 0, durations: [...DUR] };
  } else if (s.stage === 'result') {
    const total = cumulative(DUR).at(-1)!;
    timer = { status: 'paused', t0: now - total, floorElapsed: 0, pausedElapsed: total, durations: [...DUR] };
  }

  const assignId = lobby ? 0 : 3;
  const missionOpen = s.mission !== 'none' && !lobby;
  const zonePts: [number, number][] = [
    [CENTER.lat + 0.0005, CENTER.lon - 0.0009],
    [CENTER.lat + 0.0005, CENTER.lon - 0.0003],
    [CENTER.lat + 0.0011, CENTER.lon - 0.0003],
    [CENTER.lat + 0.0011, CENTER.lon - 0.0009],
  ];
  const mission: GameView['mission'] = !missionOpen
    ? null
    : s.mission === 'photo'
      ? { id: 1, title: '鬼と一緒に写真を撮れ', at: now - 30_000, open: true, kind: 'photo', until: now + 150_000 }
      : s.mission === 'meet'
        ? { id: 1, title: '仲間と合流しろ', at: now - 30_000, open: true, kind: 'meet', until: now + 150_000, free: null, meet: { scope: 'all', groups: 3, ok: 1, pairs: [{ names: ['じぶん', 'みく'], okAt: null }, { names: ['はると', 'さくら'], okAt: now - 10_000 }, { names: ['そうた', 'ゆい', 'けんと'], okAt: null }] }, done: null }
        : { id: 1, title: '鴨池に集まれ', at: now - 30_000, open: true, kind: 'zone', until: now + 150_000, free: 2, zone: { pts: zonePts, need: 4, now: 2 }, done: null };

  const news: GameView['news'] =
    s.notice === 'news' || s.notice === 'caught' || s.notice === 'captured'
      ? {
          seq: 7,
          kind: 'capture',
          showAt: now - 300,
          runner: s.notice === 'caught' ? { num: 1, name: ME_NAME } : { num: 6, name: 'はると' },
          oni: s.notice === 'captured' ? { num: 1, name: ME_NAME } : { num: 2, name: 'あおい' },
          left: runnerTotal - caughtN,
          total: runnerTotal,
          sound: 'all',
        }
      : null;

  const game: GameView = {
    gameId: 'main',
    round: lobby ? 2 : 3,
    assignId,
    stage: stageReal,
    cv: 1,
    timer,
    counts: { oni: lobby ? 0 : oniTotal + (fueshi && !lobby ? 2 : 0), runner: lobby ? 0 : runnerTotal - (fueshi && !lobby ? 2 : 0), total, caught: lobby || fueshi ? 0 : caughtN },
    result: s.stage === 'result' ? s.winner : null,
    durations: [...DUR],
    mode: fueshi ? 'fueshi' : 'dorokei',
    turned: fueshi && !lobby ? 2 + (turned ? 1 : 0) : 0,
    nightAt: now - 3_600_000,
    ratio: { ...DEFAULT_RATIO },
    mission,
    missionOk: s.stage === 'result' && s.mission === 'photo' ? [{ id: 'x', missionId: 1, name: 'みく', at: now - 60_000, freed: 2 }] : [],
    allCaughtAt: s.jail === 'all' && !lobby ? now - 5_000 : null,
    resultAuto: true,
    micMode: 'always',
    area: s.area === 'none' ? null : AREA,
    announce: { ...ANNOUNCE_DEFAULT },
    news,
    shrinkPlan: { ...DEFAULT_SHRINK_PLAN },
    shrink: null,
    jail: JAIL,
    wishMode: s.wish,
    wishes: { oni: 3, runner: 5 },
    wishSlots: { oni: 4, runner: 8 },
    chat: { mode: 'card', jail: DEFAULT_CHAT_JAIL, places: [...DEFAULT_PLACES] },
    revealMode: s.stage === 'drum' ? 'tap' : 'sync',
    reveal: lobby ? null : s.stage === 'drum' ? { mode: 'tap', hitAt: null } : { mode: 'sync', hitAt: now - 20_000 },
    lead: { ...DEFAULT_LEAD_RULES },
    lookup: s.lookup ? { seq: 4, on: true, showAt: now - 200 } : null,
  };

  const me: MeView = {
    pid: 'p1',
    num: 1,
    name: ME_NAME,
    role: lobby || s.role === 'watch' ? null : myRole,
    assignId: s.role === 'watch' ? assignId - 1 : assignId,
    removed: s.role === 'removed',
    code: myRole === 'runner' ? '418' : null,
    caught: meCaught ? { byNum: 2, byName: 'あおい', at: now - 40_000, via: 'sound' } : null,
    rcode: '527',
    freeUntil: s.jail === 'freed' ? now + 25_000 : null,
    rescues: s.notice === 'saved' ? 1 : 0,
    catches: myRole === 'oni' ? (s.notice === 'captured' ? 2 : 1) : 0,
    sos:
      s.sos === 'none'
        ? null
        : { cid: 'c1', id: 1, status: s.sos === 'ack' ? 'ack' : 'open', at: now - 20_000, ackAt: s.sos === 'ack' ? now - 8_000 : null, hq: s.sos === 'nohq' ? now - 600_000 : now - 1_000 },
    turned,
    claim: null,
    sent: [],
    newsAbout: s.notice === 'caught' || s.notice === 'captured' ? 7 : null,
    meet: s.mission === 'meet' && !lobby && myRole === 'runner' ? { missionId: 1, with: [{ name: 'みく', jailed: false }], okAt: null } : null,
    wish: null,
    wishMiss: 0,
    wishMissed: false,
    hostCast: false,
    lead: null,
  };

  const all: Person[] = [{ pid: 'p1', num: 1, name: ME_NAME, role: myRole ?? 'runner', caught: meCaught }, ...ps];
  const cast: HostCastEntry[] = all.map((p, i) => ({
    pid: p.pid,
    num: p.num,
    name: p.name,
    wish: i % 3 === 0 ? 'oni' : i % 3 === 1 ? 'runner' : null,
    pin: null,
    role: lobby ? null : p.role,
    prio: i === 4,
    on: s.online || p.pid !== 'p1',
    tags: i === 2 ? ['速い'] : [],
  }));
  const host: HostSummary = {
    sos:
      s.sos === 'none'
        ? []
        : [{ id: 1, name: ME_NAME, status: s.sos === 'ack' ? 'ack' : 'open', at: now - 20_000, ackAt: s.sos === 'ack' ? now - 8_000 : null, role: myRole, caught: meCaught, pos: { ...myPos(s), acc: 8, at: now - 3_000 }, online: true }],
    hqs: 1,
    total,
    connected: total - 1,
    assigned: lobby ? 0 : total,
    received: lobby ? 0 : total - 1,
    synced: total - 2,
    waiting: 0,
    dupNames: [],
    capture: lobby
      ? null
      : {
          runners: all
            .filter((p) => p.role === 'runner')
            .map((p) => ({ pid: p.pid, num: p.num, name: p.name, caught: p.caught, byNum: p.caught ? 2 : null, byName: p.caught ? 'あおい' : null, via: p.caught ? ('sound' as const) : null, at: p.caught ? now - 50_000 : null, open: false, freeUntil: null, rescues: 0 })),
          oni: all.filter((p) => p.role === 'oni').map((p) => ({ pid: p.pid, num: p.num, name: p.name, catches: p.num === 2 ? 2 : 0 })),
        },
    reclaims: [],
    registry: total + 6,
    glow: { total, motion: total - 1, geo: total - 1, lit: s.stage === 'game' ? 2 : 0 },
    perms: { total, ok: total - 2, unknown: 0, missing: [{ name: 'りょう', need: ['mic'] }, { name: 'ゆい', need: ['geo', 'motion'] }] },
    photos: s.mission === 'photo' && !lobby ? [{ id: 'x', missionId: 1, name: 'みく', at: now - 60_000, status: 'pending', bytes: 120_000 }] : [],
    photoBytes: 120_000,
    meets: s.mission === 'meet' && !lobby ? [{ names: ['じぶん', 'みく'], okAt: null, jailed: [] }, { names: ['はると', 'さくら'], okAt: now - 10_000, jailed: [] }] : undefined,
    zoneIn: s.mission === 'zone' && !lobby ? ['たける', 'みく'] : undefined,
    wishStat: lobby ? null : { oni: 3, runner: 5, none: 4, missed: 1 },
    nightPlan: null,
    presets: [],
    wishPrio: 1,
    seen: lobby ? 0 : total - 1,
    cast,
    names: all.map((p) => ({ pid: p.pid, num: p.num, name: p.name, hit: null, state: 'ok' as const, tonight: true })),
    bans: { custom: [], builtin: 40 },
    lead: null,
  };
  return { game, me, host };
}

/** 知らせ（本人だけ）の種類 */
export function noticeOf(s: Scene): { kind: NoticeKind; other?: { num: number; name: string } } | null {
  switch (s.notice) {
    case 'caught':
      return { kind: 'caught', other: { num: 2, name: 'あおい' } };
    case 'captured':
      return { kind: 'captured', other: { num: 6, name: 'はると' } };
    case 'freed':
      return { kind: 'freed', other: { num: 4, name: 'みく' } };
    case 'saved':
      return { kind: 'saved', other: { num: 6, name: 'はると' } };
    default:
      return null;
  }
}

/** チャットに届いている言葉 */
export function chatOf(s: Scene, now: number, host: boolean): ChatMsg[] {
  if (!s.chat) return [];
  const mine: RoleId = s.role === 'oni' ? 'oni' : 'runner';
  const at = (sec: number) => now - sec * 1000;
  const base: ChatMsg[] = [
    { id: 1, at: at(95), ch: 'team', scope: mine, from: { num: 4, name: 'みく' }, kind: 'card', card: 'meet', place: '鴨池' },
    { id: 2, at: at(70), ch: 'team', scope: mine, from: { num: 6, name: 'はると' }, kind: 'card', card: 'spot', place: '生協' },
    { id: 3, at: at(52), ch: 'team', scope: mine, from: { num: 7, name: 'さくら' }, kind: 'emoji', text: '👀🏃' },
    { id: 4, at: at(40), ch: 'hq', scope: 'all', from: null, kind: 'text', text: '残り3分。鴨池の橋は通れない' },
    { id: 5, at: at(18), ch: 'team', scope: mine, from: { num: 4, name: 'みく' }, kind: 'card', card: 'help', pos: { ...CENTER, acc: 9 } },
  ];
  return host ? base.map((m) => ({ ...m, pid: m.from ? `p${m.from.num}` : undefined, role: m.from ? mine : undefined })) : base;
}

/** 走ると光る：いま光っている人 */
export function glowOf(s: Scene, now: number): GlowEntry[] {
  if (s.stage !== 'game') return [];
  return [
    { num: 3, name: 'たける', lat: CENTER.lat + 0.0006, lon: CENTER.lon - 0.0008, acc: 7, since: now - 9_000, at: now - 500 },
    { num: 8, name: 'そうた', lat: CENTER.lat - 0.0007, lon: CENTER.lon + 0.0011, acc: 10, since: now - 4_000, at: now - 800 },
  ];
}

/** 全体の地図：見えてよい人（同じ役の仲間。本部には全員） */
export function matesOf(s: Scene, now: number, host: boolean): MateEntry[] {
  if (s.stage === 'lobby' || s.stage === 'ended') return [];
  const ps = people(s);
  const mine: RoleId = s.role === 'oni' ? 'oni' : 'runner';
  return ps
    .filter((p) => host || p.role === mine)
    .map((p, i) => {
      const ang = (i * 137.5 * Math.PI) / 180;
      const r = 0.0004 + (i % 4) * 0.0003;
      return { num: p.num, name: p.name, role: host ? p.role : undefined, lat: CENTER.lat + Math.sin(ang) * r, lon: CENTER.lon + Math.cos(ang) * r * 1.3, acc: 6 + (i % 5) * 3, at: now - 2_000 };
    });
}

// ---------- 旗ゲーム ----------

export function buildHata(s: Scene, name: string, side: Side | null): HataSnap {
  const h = s.hata;
  const my: Side = side ?? h.side;
  const foe: Side = my === 0 ? 1 : 0;
  const play = h.phase === 'play';
  const own = h.look === 'in' ? (h.tie ? 0.5 : 0.62) : h.look === 'away' ? 0.55 : h.look === 'lost' ? 0 : 1;
  const view: HataView | null = play
    ? {
        side: my,
        mode: h.look,
        own,
        vOwn: h.tie ? 0 : h.look === 'in' ? 0.004 : 0,
        tie: h.tie,
        slow: false,
        lostLeft: h.look === 'lost' ? 84 : 0,
        n: h.look === 'in' || h.look === 'away' ? (h.tie ? [2, 2] : [3, 2]) : [0, 0],
        away: h.look === 'away' ? [1, 0] : [0, 0],
        edgeM: h.look === 'near' ? 6 : h.look === 'in' ? -8 : h.look === 'out' ? 40 : null,
      }
    : null;
  const names = NAMES.slice(0, 9);
  const members: HataMember[] = [
    { name, side: side, on: true, acc: 7, rough: false, bot: false, you: true, mode: view?.mode ?? null },
    ...names.map((n, i) => ({ name: n, side: (i % 2) as Side, on: i !== 8, acc: 5 + (i % 4) * 4, rough: i === 7, bot: false, you: false, mode: play ? (['out', 'in', 'near', 'in', 'away', 'out', 'lost', 'out', 'in'] as const)[i] : null })),
  ];
  return {
    t: 's',
    phase: play ? 'play' : 'lobby',
    rules: { ...HATA_DEFAULT },
    left: play ? (h.last2 ? 104 : 512) : null,
    you: { name, side, view, boss: false },
    members,
    flags: play ? [{ id: 1, q: own, n: my === 0 ? [3, 2] : [2, 3], out: [1, 0], live: true }, { id: 2, q: 0.3, n: [1, 1], out: [0, 0], live: true }] : [],
    counts: h.phase === 'result' ? [6, 4] : [5, 5],
    script: false,
    run: 4,
    result: h.phase === 'result' ? { counts: foe === 1 ? [6, 4] : [4, 6], sec: 900, why: 'time' } : null,
  };
}

// ---------- 合奏 ----------

/** 合奏の部屋の知らせ。きらきら星の1拍目（和音 C・メロディ ド）。自分の席で、和音・メロディ・待つを分ける */
export function buildGassou(s: Scene, cond: boolean): GassouSnap {
  const mySlot = s.gassou.look === 'mel' ? 0 : s.gassou.look === 'rest' ? 3 : 1;
  const members: GassouMember[] = NAMES.slice(0, 12).map((name, i) => ({ id: `g${i}`, name, slot: i + 1, cond: false }));
  members.unshift(cond ? { id: 'me', name: ME_NAME, slot: null, cond: true } : { id: 'me', name: ME_NAME, slot: mySlot, cond: false });
  if (!cond) members[1] = { ...members[1]!, slot: 0 };
  return { t: 's', song: 'kirakira', step: 0, run: null, members, you: cond ? null : mySlot };
}
