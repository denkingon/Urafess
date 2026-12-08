// デバッグ台の中のスマホ（/?g=部屋&dev=番号）：覚えておく値・位置・動きをにせものにする。ほかの import より先に効かせる
import './dev';
// デバックの中の画面（?dbk=場面）：サーバー・覚えておく値・位置などを、にせものにする。これも、ほかの import より先に
import './debakku/fake';
import type { LogLine } from '../shared/logline';
import './styles.css';
import { bearingDeg, compassName, compassNameEn, distanceText, distanceTextEn, RunReporter } from '../shared/run';
import { AreaWatch } from '../shared/area';
import { encodeHostKey, HQ_NAME, isHQName } from '../shared/hostkey';
import { MATES_SEND_EVERY_MS } from '../shared/rules';
import { bootQuiet, connectingView, participantView, type PhoneView } from '../shared/viewmodel';
import { GameClient, type KeyValueStore } from './core/game-client';
import { detectInstall, lineEscapeUrl, type InstallPath } from './install/detect';
import { getCodec } from './sound/codec';
import { AnnounceChime } from './sound/chime';
import { SoundEmitter } from './sound/emitter';
import { SoundListener } from './sound/listener';
import { Sensors, type GeoFix } from './sense';
import { Perms } from './perms';
import { adoptTryParam, onCount, trialOn } from './shisaku';
import { callAccount, createAccount, errorText } from './views/account';
import { createAnnounce } from './views/announce';
import { createLookup, createLookupButton } from './views/lookup';
import { createCapture } from './views/capture';
import { createDrum } from './views/drum';
import { createChat } from './views/chat';
import { createGlow } from './views/glow';
import { createHost, type HostActions } from './views/host';
import { createHQ } from './views/hq';
import { createJail } from './views/jail';
import { createInstall, type InstallScreen } from './views/install';
import { createJoin, type EntryMode } from './views/join';
import { createLab } from './views/lab';
import { createMission, createPhotoLoader } from './views/mission';
import { createCrowdLab } from './views/lab-crowd';
import { createWish } from './views/wish';
import { mountBackdrop } from './views/backdrop';
import { createRunLab } from './views/lab-run';
import { createPerm } from './views/perm';
import { createPhone } from './views/phone';
import { createScreenKeeper } from './wake-lock';
import { createSos, SOS_SHOWN, type SosScreen } from './views/sos';
import { createSosHost } from './views/sos-host';

// ---------- しくみの用意 ----------

const params = new URLSearchParams(location.search);
const gameId = (params.get('g') ?? 'main').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || 'main';
const route = location.pathname.replace(/\/+$/, '');
const isHost = route === '/host';
const isLab = route === '/lab';
const isDebug = route === '/debug';
const isShisaku = route === '/shisaku';
/** デバック（名前の欄に「デバック」）：アプリの画面を一通り眺める・操作盤で分岐を切り替える */
const isDebakku = route === '/debakku';
/** 旗ゲームの参加者の入口（色を選ぶ・位置を許可する・待つ、だけ） */
const isHata = route === '/hata';
/** 合奏の参加者の入口（自分の音が1つ配られて、体を動かすと鳴る。指揮は UraDev から） */
const isGassou = route === '/gassou';
/** 名前を入れに行った人が、入ったあと戻る先（/hata…）。このタブを開いている間だけ覚える。下の道分けより前に置く（道分けの中から使う） */
const NEXT_KEY = 'urafess:next';
const isLink = route === '/link' || route === '/uralink';
const wsUrl = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/game/${gameId}/ws`;

const storage: KeyValueStore = {
  get: (k) => localStorage.getItem(k),
  set: (k, v) => localStorage.setItem(k, v),
  remove: (k) => localStorage.removeItem(k),
};

const root = document.getElementById('app')!;

/** 覚えておくだけの値（無くても動く。使えない端末では何もしない） */
function safeGet(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function safeSet(k: string, v: string): void {
  try {
    localStorage.setItem(k, v);
  } catch {
    // 保存できない端末（プライベートブラウズなど）
  }
}

/** このスマホは主催者で入ったことがある（前は入室の右上に「主催者 HOST」を出す印だった。いまは出さない） */
const HOST_DEVICE_KEY = 'urafess:host-device';
/** 参加者の入室の画面（主催者で入れなかった端末を送る先） */
const joinHref = `/${gameId === 'main' ? '' : `?g=${gameId}`}`;

/** 試合中（配役〜タイマー）は画面を消さない */
const screenKeeper = createScreenKeeper();
const inMatch = (stage: string | undefined) => stage === 'assigned' || stage === 'timer';

// 試作の棚：URL の ?try=名前 でスイッチを入れる・切る（このスマホが覚える。URL からは消す）
if (adoptTryParam(params)) history.replaceState(null, '', `${location.pathname}${params.size ? `?${params}` : ''}${location.hash}`);

if (isShisaku) {
  // DEV の画面（/shisaku。名前の欄に UraDev）：ゲーム本編設定・共通設定・プレイヤー一覧と、単体で開く試作（?s=名前）。押したときにだけ読み込む
  const screen = params.get('s');
  // 変わったこと：UraDev を開いたスマホは作る側。新しいバージョンで変わったことを場所つきで出す
  try {
    storage.set('urafess:dev-device', '1');
  } catch {
    // 保存できない端末では、変わったことは UraDev でだけ出る
  }
  void import('./views/kawatta').then((m) => m.startKawatta(undefined, true));
  void import('./views/shisaku').then((m) => (screen ? m.startTrialScreen(root, screen, devHostSettings) : m.startDev(root, undefined, devHostSettings)));
} else if (isHata) {
  // 旗ゲームの参加者の入口（/hata）。DEV の画面（ルール設定・始める）は通らない。LINE の中で開いたら、外のブラウザへ開き直す
  if (!(installPath() === 'line' && escapeLine())) startHata();
} else if (isGassou) {
  // 合奏の参加者（/gassou）。本番の部屋にはつながない。名前は打たせない（入れてあればその名前、無ければ仮の名前）。開いたときにだけ読み込む
  void import('./views/gassou').then((m) => m.mountGassou(root));
} else if (isLink) {
  // りんく（/link）・うらりんく（/uralink）：QR とリンクをまとめたページ。開いたときにだけ読み込む
  void import('./views/link').then((m) => m.startLinks(root, route === '/uralink'));
} else if (isDebakku) {
  // デバック：画面はにせのサーバーにつないで出す（本番の部屋には何も届かない）。開いたときにだけ読み込む
  void import('./views/debakku').then((m) => m.startDebakku(root));
} else if (isDebug) {
  // デバッグ台：PC の1画面に参加者のスマホを並べる（本番の部屋 main では開かない）
  void import('./views/debug').then((m) => m.startDebugDesk(root, gameId));
} else if (isLab) {
  startLab();
} else if (isHost) {
  // 主催者で入る道は1つ：入室の名前に「HQ」（か「UraHQ」）と打つ。そのときこの端末が覚える。
  // 覚えていない端末で /host を開いたら、入室へ送る（合言葉の画面は無くした）
  const token = storage.get('urafess:host-token');
  if (!token) location.replace(joinHref);
  else startHost(token);
} else {
  // 背景の地図：参加者の画面の後ろに SFC の地図を敷く（?bg=off で消せる）
  if (params.get('bg') !== 'off' && !trialOn('bg-off')) mountBackdrop();
  // 試作のスイッチが入っている間は、右端に印を出す（押すと棚へ。本番の見た目と違うことを忘れないため）
  if (onCount() > 0) void import('./views/shisaku').then((m) => document.body.append(m.trialMark(onCount())));
  const path = installPath();
  if (path === 'line' && escapeLine()) {
    // LINE が外のブラウザで開き直す。この画面はこのまま閉じられる
  } else if (path && params.has('install')) {
    showInstall(path);
  } else {
    startPlayer();
  }
}

registerServiceWorker();

// ---------- 置き方の案内 ----------

/**
 * QR やリンクから開いた人は、ブラウザのまますぐ入室する（置き方の案内は出さない。2026-11-16 本人の指示）。
 * LINE の中で開いたときだけ、外のブラウザへ自動で開き直す（画面は出さない）。
 * 案内を見たいときは URL に ?install を付ける。そのときも出さない：ホーム画面のアプリ・パソコン・試し部屋（?g=）・一度「このまま」を選んだあと
 */
function installPath(): Exclude<InstallPath, 'installed' | 'desktop'> | null {
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const path = detectInstall({ ua: navigator.userAgent, standalone, maxTouchPoints: navigator.maxTouchPoints || 0 });
  // LINE から外のブラウザへ開き直したあとは、目印の ?openExternalBrowser=1 を URL から消す（ホーム画面に置く URL に残さない）
  if (path !== 'line' && params.has('openExternalBrowser')) {
    params.delete('openExternalBrowser');
    history.replaceState(null, '', `${location.pathname}${params.size ? `?${params}` : ''}${location.hash}`);
  }
  if (path === 'installed' || path === 'desktop') return null;
  if (params.has('g')) return null;
  if (sessionGet('urafess:install-skip')) return null;
  return path;
}

function escapeLine(): boolean {
  const to = lineEscapeUrl(location.href);
  if (!to) return false; // 付けて開き直したのに LINE の中のまま → 右上のメニューからの案内を出す
  location.replace(to);
  return true;
}

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function showInstall(path: Exclude<InstallPath, 'installed' | 'desktop'>): void {
  let screen: InstallScreen | null = createInstall({
    path,
    icon: '/apple-touch-icon.png',
    onSkip: () => {
      sessionSet('urafess:install-skip', '1');
      screen?.stop();
      screen = null;
      startPlayer();
    },
  });
  root.replaceChildren(screen.el);
  // Android の Chrome：ボタン1つで入れられるようになったら、手順の代わりにボタンを出す
  window.addEventListener('beforeinstallprompt', (e) => {
    if (!screen) return; // 案内を閉じたあとは、ブラウザの出す帯に任せる
    e.preventDefault();
    const ev = e as BeforeInstallPromptEvent;
    screen.setPrompt(async () => {
      await ev.prompt();
      const { outcome } = await ev.userChoice;
      return outcome === 'accepted';
    });
  });
  window.addEventListener('appinstalled', () => screen?.done());
}

function sessionGet(k: string): string | null {
  try {
    return sessionStorage.getItem(k);
  } catch {
    return null;
  }
}

function sessionSet(k: string, v: string): void {
  try {
    sessionStorage.setItem(k, v);
  } catch {
    // 使えない端末では、次に開いたときにまた案内が出るだけ
  }
}

// ---------- 旗ゲームの参加者（/hata） ----------

/**
 * 旗ゲームの参加者の画面に、いつもの緊急ボタン（救護の呼び出し）を重ねる（2026-12-03。30人で開くための穴埋め）。
 * 緊急ボタンは本番の部屋の名簿につながるので、名前をまだ入れていないスマホは、先にいつもの入口へ送る（入ったら、ここへ戻ってくる）。
 * 旗の試合そのものは旗の部屋で進み、本番の部屋とは名簿だけがつながる
 */
function startHata(): void {
  const client = makeClient({ kind: 'player' });
  const toEntrance = (): void => {
    client.stop();
    sessionSet(NEXT_KEY, location.pathname + location.search);
    location.replace(`/${gameId === 'main' ? '' : `?g=${gameId}`}`);
  };
  if (!client.state.identity) {
    toEntrance();
    return;
  }
  let fix: GeoFix | null = null;
  void import('./views/trial-hata').then((m) => m.mount(root, { player: true, onFix: (f) => (fix = { ...f, at: Date.now() }) }));
  // 救護ボタンは重ねない（2026-12-03 本人「救護も消して」。本編の画面でも SOS_SHOWN で見えなくしている）
  startUpdateChecks(() => !document.body.classList.contains('hata-play'));
  // 遊ぶ範囲（共通設定で描いたもの）：旗の試合中に外へ出た人に、戻る向きと距離を出す。数えるかどうかは変えない（知らせるだけ）
  const watch = new AreaWatch();
  const outBox = document.createElement('div');
  outBox.className = 'ht-out';
  outBox.setAttribute('role', 'alert');
  outBox.hidden = true;
  outBox.innerHTML = '<b>範囲の外。戻れ<i>OUT OF BOUNDS. GO BACK</i></b><span></span>';
  const outWhere = outBox.querySelector('span') as HTMLElement;
  document.body.append(outBox);
  let entered = false;
  loop(() => {
    const s = client.state;
    const now = Date.now();
    const playing = document.body.classList.contains('hata-play');
    const here = fix && now - fix.at < 30_000 ? { lat: fix.lat, lon: fix.lon } : null;
    const isOut = playing && watch.feed(s.game?.area?.pts ?? null, here, now);
    if (!playing) watch.reset();
    if (isOut === outBox.hidden) {
      outBox.hidden = !isOut;
      document.body.classList.toggle('hata-out', isOut);
      if (isOut) {
        try {
          navigator.vibrate?.([700, 150, 700]);
        } catch {
          // 震えない端末
        }
      }
    }
    if (isOut && here && watch.last) {
      const deg = bearingDeg(here, watch.last.nearest);
      const text = `${compassName(deg)}へ ${distanceText(watch.last.edgeM)}　${compassNameEn(deg)} ${distanceTextEn(watch.last.edgeM)}`;
      if (outWhere.textContent !== text) outWhere.textContent = text;
    }
    if (s.phase === 'known' && !entered) {
      // 「◯◯で入る」のボタンは飛ばす（名前はもう入れてある）
      entered = true;
      client.enter();
    } else if (s.phase === 'need-name' || s.phase === 'taken') {
      // 名簿から消えていた・名前を取られていた：いつもの入口で入り直す
      toEntrance();
      return false;
    }
  });
}

// ---------- 参加者 ----------

function startPlayer(): void {
  const client = makeClient({ kind: 'player' });
  // 救護の呼び出し中は、新しい版への読み込み直しもしない
  let sos: SosScreen | null = null;
  startUpdateChecks(() => !(client.state.phase === 'ready' && inMatch(client.state.game?.stage)) && !sos?.active());
  // 変わったこと：作る側のスマホ（UraDev・本部に入ったことがある）だけ。試合中・救護の呼び出し中は出さない
  void import('./views/kawatta').then((m) => m.startKawatta(() => !(client.state.phase === 'ready' && inMatch(client.state.game?.stage)) && !sos?.active()));
  // 自分のページ（ステータスと設定）。開いている間は、試合が始まるまでこちらを出す
  let accountOpen = false;
  const hostHref = `/host${gameId === 'main' ? '' : `?g=${gameId}`}`;
  /** 名前「UraHQ」で入る：このスマホが合言葉として覚え、本部 HQ を開く */
  const enterHQ = () => {
    storage.set('urafess:host-token', HQ_NAME);
    storage.set('urafess:hq', '1');
    location.assign(hostHref);
  };
  const account = createAccount({
    hq: enterHQ,
    gameId,
    identity: () => client.state.identity,
    nameState: () => client.state.nameState,
    renamed: (name) => client.setName(name),
    forget: () => {
      accountOpen = false;
      client.forget();
    },
    close: () => {
      accountOpen = false;
    },
  });
  const openAccount = () => {
    if (!client.state.identity) return;
    accountOpen = true;
    account.open();
  };
  const join = createJoin({
    join: (name) => {
      // 名前に「UraHQ」と打ったら、参加者にならずに主催者（本部 HQ）で入る
      if (isHQName(name)) enterHQ();
      else client.join(name);
    },
    enter: () => client.enter(),
    forget: () => client.forget(),
    reclaim: () => client.reclaim(),
    backToName: (message) => client.backToName(message),
    openAccount,
    take: async (code) => {
      const r = await callAccount<{ pid: string; key: string; num: number; name: string }>(gameId, 'POST', null, { op: 'take', code });
      if (!r.ok) return errorText(r.error);
      client.adopt(r.value);
      return null;
    },
  });
  // 入室画面が最後に出していた姿（「入っている…」の間も、押した画面のまま待つ）
  let entryMode: EntryMode = 'name';
  let askedPersist = false;
  const phone = createPhone();
  phone.mine.addEventListener('click', openAccount);
  // 捕獲：逃走者のスマホは長押しの間3桁を鳴らし、鬼のスマホはマイクで聞く
  const emitter = new SoundEmitter();
  const listener = new SoundListener();
  const capture = createCapture({ client, emitter, listener });
  // 牢屋：牢屋の人はマイクで聞き、外の逃走者は「助ける」で鳴らす
  const jail = createJail({ client, emitter, listener });
  phone.slot.append(jail.el, capture.el);
  // 配役の希望：次の配役の前（待合室・結果発表）に、逃走者／鬼の板を出す
  const wish = createWish({ client });
  phone.slot.append(wish.el);
  // ミッション（集合写真）：題と「写真を撮る」は長押しの上に、成功した写真は結果発表の間だけ真ん中に
  // 走ると光る・全体の地図のセンサー（ミッションの「範囲」も、自分が中か外かをこの位置で見る）
  const sensors = new Sensors();
  const mission = createMission({
    gameId,
    identity: () => client.state.identity,
    serverNow: () => client.serverNow() ?? Date.now(),
    meetStart: (at) => client.meetStart(at),
    meetEnd: (at) => client.meetEnd(at),
    position: () => {
      const p = sensors.position(Date.now());
      return p ? { lat: p.lat, lon: p.lon } : null;
    },
  });
  phone.slot.prepend(mission.card);
  phone.stage.prepend(mission.gallery);
  // 走ると光る：走っているかはこのスマホが決め、光っている間だけ位置を送る
  const glow = createGlow({ sensors, root: phone.el, onDisqualified: () => client.disqualified(), onReported: () => client.reportedToJail() });
  phone.stage.append(glow.el);
  // 救護の呼び出し（緊急ボタン）：入室したあとは、いつも右上に出る
  sos = createSos({ client, sensors, gameId });
  phone.el.append(sos.btn, sos.sheet);
  // 配役のドラムロール：止めた（役を見た）配役の番号をこのスマホに覚えておく（開き直しても、もう一度は流さない）
  const seenKey = `urafess:seen:${gameId}`;
  let seenAssign = Number(safeGet(seenKey) ?? 0) || 0;
  let seenSent = 0;
  const drum = createDrum({
    onTap: () => {
      const id = client.state.game?.assignId ?? 0;
      seenAssign = id;
      safeSet(seenKey, String(id));
    },
  });
  phone.el.append(drum.el);
  // チャット：1行の帯は長押しの板のすぐ上、開いた板は真ん中の絵の場所（長押しの板は出したまま）
  const chat = createChat({ client, sensors, root: phone.el });
  phone.slot.before(chat.panel, chat.strip);
  const reporter = new RunReporter();
  let lastView: PhoneView | null = null;
  // スマホの許可（動き・位置・マイク）：入室してすぐの1枚のバナーでまとめてもらう。ほかの場面では聞かない
  /** いまマイクが要るか：鬼は配役〜ゲームの終わり、逃走者は牢屋の中 */
  const wantMic = (v: PhoneView | null): boolean =>
    !!v && ((v.role === '鬼' && !v.caught && v.step >= 1 && v.step <= 4) || v.rescue === 'help');
  const perms = new Perms({
    sensors,
    listener,
    unlockAudio: () => {
      emitter.unlock();
      listener.unlock();
      chime.unlock();
    },
  });
  const perm = createPerm(() => perms.request(wantMic(lastView)));
  // 画面のいちばん上（段階バーより上）に、ほかの板と違う塗りの帯で出す：全員に入れてもらうため
  phone.el.prepend(perm.el);
  let lastMatePos = 0;
  setInterval(() => {
    const view = lastView;
    const s = client.state;
    // 位置と動きを見るのは配役〜ゲームの終わりだけ（電池のため）
    sensors.setActive(s.phase === 'ready' && view !== null && view.glow !== 'none');
    const now = Date.now();
    const lit = sensors.tick(now);
    const send = reporter.next(now, lit, !!view?.lightable && s.online, sensors.sendPos(now));
    if (send) client.run(send.on, send.on ? send.pos : null);
    // 全体の地図：ゲームの段階の間だけ、5秒ごとに自分の位置を送る（捕まった人・見学の人は送らない）
    if (view?.lightable && view.role !== 'なし' && s.online) {
      const mp = now - lastMatePos >= MATES_SEND_EVERY_MS ? sensors.matePos(now) : null;
      if (mp) {
        lastMatePos = now;
        client.pos(mp);
      }
    } else {
      lastMatePos = 0;
    }
    if (sensors.asked || sensors.motion !== 'off' || sensors.geo !== 'off') {
      const r = sensors.report();
      client.sense(r.motion, r.geo);
    }
  }, 250);
  // 音は「画面に触れた直後」にしか出させてもらえない。長押しより前のタップで一度準備しておく
  // 捕まったときの全員への知らせ（帯と確保の音。全員のスマホで同じ瞬間に出る）
  const chime = new AnnounceChime();
  const announce = createAnnounce(chime);
  phone.el.append(announce.el);
  // 本部の「前を向いて」（全員のスマホで同じ瞬間から流す。いちばん上に重ねる）
  const lookup = createLookup(chime, () => client.serverNow() ?? Date.now());
  document.body.append(lookup.el);
  const unlock = () => {
    emitter.unlock();
    listener.unlock();
    chime.unlock();
  };
  document.addEventListener('pointerup', unlock, { capture: true, passive: true });
  document.addEventListener('click', unlock, { capture: true, passive: true });
  let preparedCode: string | null = null;
  // 試験用（?debug=1 で、本番の部屋 main 以外のときだけ）：ヘッドレスのブラウザから音の波形を取り出して、もう一方の偽マイクに流すため
  if (params.get('debug') === '1' && (gameId !== 'main' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    (window as unknown as { __urafess?: unknown }).__urafess = {
      client,
      emitter,
      listener,
      sensors,
      wavBase64: async (code: string) => {
        const url = await emitter.prepare(code);
        const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
        let bin = '';
        for (const b of bytes) bin += String.fromCharCode(b);
        return btoa(bin);
      },
    };
  }
  let shown: HTMLElement | null = null;
  const show = (el: HTMLElement) => {
    if (shown !== el) {
      root.replaceChildren(el);
      shown = el;
    }
  };

  // 開いてすぐ：サーバーの最初の返事が来るまでは何も描かない（一瞬だけ別の画面が映らないように）
  const bootAt = performance.now();
  let answered = false;

  loop(() => {
    const s = client.state;
    screenKeeper.set(s.phase === 'ready' && inMatch(s.game?.stage));
    if (s.phase !== 'connecting') answered = true;
    phone.el.classList.toggle('is-booting', bootQuiet(answered, performance.now() - bootAt, navigator.onLine !== false));
    // 名簿に入ったら、このスマホの保存場所を消さないでほしいと頼む（iPhone はホーム画面のアプリだと通りやすい）
    if (s.identity && !askedPersist) {
      askedPersist = true;
      void navigator.storage?.persist?.().catch(() => false);
    }
    // 主催者に「名前を付け直させる」と言われた：試合中でも、付け直すまで自分のページ（名前を変える）を出す
    if (s.identity && s.nameState === 'due' && !accountOpen) openAccount();
    if (accountOpen) {
      // 試合が始まった（今夜に入っている）・このスマホが名前を忘れた → 自分のページを閉じる
      const inGame = s.phase === 'ready' && inMatch(s.game?.stage) && s.nameState !== 'due';
      if (!s.identity || inGame) {
        accountOpen = false;
      } else {
        show(account.el);
        account.update(false);
        return;
      }
    }
    const mode = entryModeOf(s.phase);
    if (mode || s.phase === 'joining') {
      if (mode) entryMode = mode;
      show(join.el);
      join.update({
        mode: entryMode,
        busy: s.phase === 'joining',
        error: s.joinError,
        name: entryMode === 'known' ? s.identity?.name ?? null : s.takenName,
      });
      return;
    }
    const sosReady = s.phase === 'ready' && !!s.game && !!s.me;
    // 旗ゲームの参加者の入口（/hata）から名前を入れに来た人：入れたら、旗の画面へ戻す
    const next = sosReady ? sessionGet(NEXT_KEY) : null;
    if (next) {
      sessionSet(NEXT_KEY, '');
      if (/^\/hata(\?[\w=&%.-]*)?$/.test(next)) {
        location.replace(next);
        return false;
      }
    }
    sos!.update(s.me?.sos, sosReady, s.online);
    phone.el.classList.toggle('has-sos', sosReady && SOS_SHOWN);
    if (s.phase !== 'ready' || !s.game || !s.me) {
      show(phone.el);
      const waiting = connectingView(s.online);
      lastView = waiting;
      phone.mine.hidden = true;
      phone.update(waiting);
      mission.update(null, null);
      wish.update(waiting, s);
      glow.update(waiting, s, client.serverNow());
      chat.update(null, s, Date.now());
      perm.update(null);
      return;
    }
    show(phone.el);
    phone.mine.hidden = inMatch(s.game.stage);
    const serverNow = client.serverNow() ?? Date.now();
    const view = participantView(s.game, s.me, serverNow, s.online, seenAssign === s.game.assignId);
    lastView = view;
    phone.update(view);
    drum.update(view, s.me.assignId === s.game.assignId ? s.me.role : null);
    // 役が画面に出たら、一度だけサーバーに知らせる（主催者の画面の「役が出た」）
    const showing = !view.drum && s.me.role !== null && s.me.assignId === s.game.assignId && s.game.assignId > 0 && (s.game.stage === 'assigned' || s.game.stage === 'timer');
    if (showing && seenSent !== s.game.assignId && client.seen(s.game.assignId)) seenSent = s.game.assignId;
    {
      // 古いサーバーは news を送らない（無ければ知らせなし）
      const news = s.game.news ?? null;
      const me = s.me;
      const freeRunner = me.role === 'runner' && me.assignId === s.game.assignId && !me.removed && me.caught == null;
      announce.update({ news, aboutMe: news !== null && me.newsAbout === news.seq, serverNow, freeRunner, busy: emitter.playing });
    }
    lookup.update(s.game.lookup ?? null);
    capture.update(view, s);
    mission.update(s.game, s.me);
    jail.update(view, s);
    wish.update(view, s);
    glow.update(view, s, client.serverNow());
    chat.update(view, s, client.serverNow() ?? Date.now());
    // 許可のバナー：夜が終わったあとは出さない。許可があれば、マイクは要る場面で押さなくても開く
    // 主催者に、まだ入っていない許可を知らせる（変わったときだけ送られる）
    client.perm(perms.need());
    perms.tick(wantMic(view));
    perm.update(view.ended ? null : perms.banner(wantMic(view)));
    // 配役が出たら、音の部品を読み込み、自分の3桁の音を前もって作っておく（長押しの瞬間に間に合うように）
    if (s.me.code && s.me.code !== preparedCode) {
      preparedCode = s.me.code;
      void getCodec()
        .then(() => emitter.prepare(s.me!.code!))
        .catch(() => undefined);
    }
  });
}

function entryModeOf(phase: string): EntryMode | null {
  switch (phase) {
    case 'need-name':
      return 'name';
    case 'known':
      return 'known';
    case 'taken':
      return 'taken';
    case 'reclaiming':
      return 'wait';
    default:
      return null;
  }
}

// ---------- 音の試し（/lab）・走りの試し（/lab?k=run） ----------

function startLab(): void {
  // 試作の棚から来たときの帰り道（ホーム画面のアプリには「戻る」が無い）
  void import('./views/shisaku').then((m) => document.body.append(m.backLink()));
  if (params.get('k') === 'crowd') {
    root.replaceChildren(createCrowdLab(params));
    return;
  }
  if (params.get('k') === 'run') {
    root.replaceChildren(createRunLab(new Sensors()));
    return;
  }
  const emitter = new SoundEmitter();
  const listener = new SoundListener();
  const unlock = () => {
    emitter.unlock();
    listener.unlock();
  };
  document.addEventListener('pointerup', unlock, { capture: true, passive: true });
  document.addEventListener('click', unlock, { capture: true, passive: true });
  void getCodec().catch(() => undefined);
  // 試験用（?debug=1）：ヘッドレスのブラウザからマイクの様子を読むため。/lab はサーバーも部屋も使わない
  if (params.get('debug') === '1') (window as unknown as { __urafessLab?: unknown }).__urafessLab = { emitter, listener };
  root.replaceChildren(createLab(emitter, listener));
}

// ---------- 主催者 ----------

function startHost(token: string): void {
  // 合言葉を変えたら、つなぎ直しとヘッダーも新しい合言葉を使う（mode は GameClient がつなぎ直すたびに読む）
  const mode = { kind: 'host' as const, token };
  const client = makeClient(mode);
  // 合言葉に日本語が入っていると、そのままではヘッダーに載せられない（記録の保存と写真が送る前に失敗する）
  const hostHeaders = { 'x-host-token': encodeHostKey(token) };
  startUpdateChecks(() => !inMatch(client.state.game?.stage));
  // 変わったこと：試合中は出さない
  void import('./views/kawatta').then((m) => m.startKawatta(() => !inMatch(client.state.game?.stage)));
  const photos = createPhotoLoader(gameId, () => hostHeaders);
  // 走ると光る：主催者の画面の地図の真ん中（位置）と向き。主催者は光らない
  const sensors = new Sensors();
  const hostActions: HostActions = {
    command: (op, extra) => client.command(op, extra),
    chat: (to, text) => client.hostChat(to, text),
    downloadLog: async () => {
      const res = await fetch(`/api/game/${gameId}/log`, { headers: hostHeaders, cache: 'no-store' });
      if (!res.ok) throw new Error(`log ${res.status}`);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `urafess-${gameId}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '')}.csv`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    },
    tailLog: async (after, tail) => {
      try {
        const q = after > 0 ? `after=${after}` : `tail=${tail}`;
        const res = await fetch(`/api/game/${gameId}/log?format=lines&${q}`, { headers: hostHeaders, cache: 'no-store' });
        return res.ok ? ((await res.json()) as LogLine[]) : null;
      } catch {
        return null;
      }
    },
    photo: (id) => photos.get(id),
    album: async () => {
      const res = await fetch(`/api/game/${gameId}/photos`, { headers: hostHeaders, cache: 'no-store' });
      if (!res.ok) throw new Error(`photos ${res.status}`);
      return res.json();
    },
  };
  // 本部（新しい主催者画面）：前の画面は残してあり、この端末で切りかえる（/host?hq=1 でも本部になる）
  if (params.get('hq') === '1') storage.set('urafess:hq', '1');
  const useHQ = storage.get('urafess:hq') === '1';
  const setHQ = (on: boolean) => {
    if (on) storage.set('urafess:hq', '1');
    else storage.remove('urafess:hq');
    location.replace(location.pathname + (gameId === 'main' ? '' : `?g=${gameId}`));
  };
  const host = useHQ ? createHQ(hostActions, sensors, () => setHQ(false)) : createHost(hostActions, sensors);
  if (!useHQ) {
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'ghost';
    go.textContent = '新しい本部 HQ を試す';
    go.addEventListener('click', () => setHQ(true));
    host.el.querySelector('.host-head')?.after(go);
  }
  root.replaceChildren(host.el);
  // 主催者の画面にも全員への知らせを出す（確保の音も鳴る。音のために、どこかのタップで一度準備する）
  const chime = new AnnounceChime();
  const announce = createAnnounce(chime);
  host.el.append(announce.el);
  // 救護の呼び出し：画面のいちばん上にかぶせる（前の画面・本部のどちらでも）
  const sosHost = createSosHost({ command: (op, extra) => client.command(op, extra) });
  document.body.append(sosHost.el);
  // 前を向いて：主催者の画面には全画面を出さず（「終わり」を押せなくなる）、浮かせたボタンだけ
  const lookupBtn = createLookupButton((on) => hostActions.command('lookup', { on }));
  host.el.append(lookupBtn.el);
  document.addEventListener('pointerup', () => chime.unlock(), { capture: true, passive: true });
  document.addEventListener('click', () => chime.unlock(), { capture: true, passive: true });
  loop(() => {
    const s = client.state;
    screenKeeper.set(inMatch(s.game?.stage));
    if (s.phase === 'denied') {
      screenKeeper.set(false);
      // 覚えていた鍵が通らない（前の合言葉など）：忘れて入室へ送る。入り直すには名前に HQ と打つ
      storage.remove('urafess:host-token');
      location.replace(joinHref);
      return false;
    }
    if (s.host && storage.get(HOST_DEVICE_KEY) !== '1') storage.set(HOST_DEVICE_KEY, '1');
    host.update({
      game: s.game,
      host: s.host,
      serverNow: client.serverNow() ?? Date.now(),
      online: s.online,
      lastReject: s.lastReject,
      glow: s.glow,
      mates: s.mates,
      chat: s.chat,
    });
    sosHost.update(s.host?.sos, s.game, client.serverNow() ?? Date.now());
    announce.update({ news: s.game?.news ?? null, aboutMe: false, serverNow: client.serverNow() ?? Date.now(), freeRunner: false, busy: false });
    lookupBtn.update(s.game?.lookup ?? null);
  });
}


// ---------- DEV の画面の共通設定：マップ・チャット ----------

/**
 * DEV の画面の「共通設定」に入れる、マップ（遊ぶ範囲・牢屋・範囲の縮小）とチャットの設定（2026-12-01 本人の指定で、本部から移した）。
 * 作り直さず、管理人画面（createHost）を1つ作って、その中の2つの部品だけを見せる（本部が部品を並べ替えているのと同じやり方）。
 * 部品は根っこ（el）の下にある限り前のしくみのまま動くので、根っこごと渡す。押したときに起きることは、前に本部で押したときと同じ。
 * 主催者で入ったことのないスマホ（合言葉を覚えていない）では null
 */
function devHostSettings(): { el: HTMLElement; map: HTMLElement; chat: HTMLElement } | null {
  const token = storage.get('urafess:host-token');
  if (!token) return null;
  // 共通設定は救護の呼び出しを映さないので、本部の画面としては数えさせない（side）
  const client = makeClient({ kind: 'host' as const, token, side: true });
  const host = createHost({
    command: (op, extra) => client.command(op, extra),
    chat: (to, text) => client.hostChat(to, text),
    downloadLog: async () => undefined,
    photo: async () => null,
    album: async () => ({ bytes: 0, photos: [] }),
  });
  loop(() => {
    const s = client.state;
    host.el.dataset.link = s.phase === 'denied' ? 'denied' : s.online && s.game ? 'on' : 'off';
    if (s.phase === 'denied') return false;
    host.update({
      game: s.game,
      host: s.host,
      serverNow: client.serverNow() ?? Date.now(),
      online: s.online,
      lastReject: s.lastReject,
      glow: s.glow,
      mates: s.mates,
      chat: s.chat,
    });
  });
  return {
    el: host.el,
    map: host.el.querySelector<HTMLElement>('[data-k="area"]')!,
    chat: host.el.querySelector<HTMLElement>('[data-k="chatSet"]')!,
  };
}

// ---------- 共通 ----------

function makeClient(mode: ConstructorParameters<typeof GameClient>[1]): GameClient {
  const client = new GameClient(
    { url: wsUrl, gameId, createSocket: (u) => new WebSocket(u), now: () => Date.now(), storage },
    mode,
  );
  client.start();
  // 画面に戻った・電波が戻った・ページが復元された → すぐにつなぎ直し、時計を測り直す
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') client.wake();
  });
  window.addEventListener('online', () => client.wake());
  window.addEventListener('pageshow', () => client.wake());
  // スマホの時計が飛んだら（手で時刻を変えた等）測り直す
  let base = Date.now() - performance.now();
  setInterval(() => {
    const b = Date.now() - performance.now();
    if (Math.abs(b - base) > 1000) client.resetClock();
    base = b;
  }, 1000);
  return client;
}

/** 表示は数えず、毎フレーム「今の状態」から描き直す。false を返すと止まる */
function loop(render: () => void | false): void {
  const frame = () => {
    if (render() === false) return;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  // 画面が裏にある間は requestAnimationFrame が止まるが、戻った瞬間に正しい値で描き直す
}

/**
 * 新しい版が公開されていたら、試合中でないときに読み込み直す。
 * Service Worker は保存しておいた画面を先に返すので、何もしないと公開後に1回目に開いたときは古い版のまま動く。
 * - 新しい Service Worker に切り替わったとき（sw.js が変わった公開）
 * - 開いたとき・画面に戻ったとき（最大1分に1回）、保存していない最新の index.html と、今動いている画面の版を比べる
 * 試合中（配役〜タイマー）は読み込み直さない。同じ版のために2回は読み込み直さない（読み込みが回り続けないように）
 */
function startUpdateChecks(idle: () => boolean): void {
  if (!('serviceWorker' in navigator) || location.hostname === 'localhost') return;
  const running = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.getAttribute('src') ?? null;
  const reloadIfIdle = (version: string) => {
    if (!idle()) return;
    try {
      if (sessionStorage.getItem('urafess:reloaded-for') === version) return;
      sessionStorage.setItem('urafess:reloaded-for', version);
    } catch {
      // 保存できない端末でも読み込み直す
    }
    location.reload();
  };
  // 初めて開いたとき（まだ Service Worker が無かった）の切り替わりでは読み込み直さない。入室の途中で画面が消えないように
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) reloadIfIdle('sw');
  });
  let lastCheck = 0;
  const check = async () => {
    if (!running || !navigator.serviceWorker.controller || !navigator.onLine || Date.now() - lastCheck < 60_000) return;
    lastCheck = Date.now();
    try {
      const res = await fetch('/index.html', { cache: 'no-store' });
      if (!res.ok) return;
      const html = await res.text();
      const latest = /<script[^>]*type="module"[^>]*src="([^"]+)"/.exec(html)?.[1] ?? /<script[^>]*src="([^"]+)"[^>]*type="module"/.exec(html)?.[1];
      if (!latest || latest === running) return;
      // 保存してある画面を新しいものに差し替えてから読み込み直す（保存場所の名前は sw.js が版ごとに変えるので、名前を決め打ちしない）
      const names = (await caches.keys()).filter((k) => k.startsWith('urafess-'));
      await Promise.all(
        names.map(async (n) =>
          (await caches.open(n)).put('/index.html', new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })),
        ),
      );
      reloadIfIdle(latest);
    } catch {
      // 通信が無い。次に画面に戻ったときにまた確かめる
    }
  };
  window.addEventListener('load', () => void check());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void check();
  });
  // 待合室で開きっぱなしの画面も、ときどき確かめる
  setInterval(() => {
    if (idle()) void check();
  }, 5 * 60_000);
}

function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator) || location.hostname === 'localhost') return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // 使えない端末でも、通信があれば普通に動く
    });
  });
}
