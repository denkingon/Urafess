import { allocateCounts } from './allocate';
import { CAPTURE_PHASE_INDEX, captureOpenAt } from './capture';
import { decideWinner, endReason, everyoneJailed, fueshiResult, isFueshi } from './jail';
import type { GameView, HostSummary, MeView, Winner } from './protocol';
import { CLAIM_GRACE_MS, DEFAULT_RATIO, PHASES, REVEAL_AHEAD_MAX_MS, REVEAL_COUNT_MS, ROLE_NAME, ROLES, type RoleId } from './rules';
import { formatClock, positionAt } from './schedule';

/**
 * 参加者の画面に渡す中身。Claude Design のキャンバス「Urafess アプリ画面」の共通部品 Phone の props と同じ形。
 * 見た目（UI）はこれを受け取って描くだけにする。
 */
export interface PhoneView {
  round: string;
  role: '逃走者' | '鬼' | 'なし';
  /** 0＝配役前、1＝配役 … 6＝結果発表（Phone の段階バー） */
  step: number;
  label: string;
  big: string;
  message: string;
  oni: string;
  runners: string;
  offline: boolean;
  /** 捕獲の長押しボタン：oni＝「捕まえた」、runner＝「捕まった」、none＝出さない（ゲームの段階だけ出す） */
  touch: 'oni' | 'runner' | 'none';
  /** 自分が今の配役で捕まった */
  caught: boolean;

  // ---- 見た目の層（アニメと同じ枠：上＝段階、真ん中＝絵、下＝時間と人数の印）が使う ----
  /** 真ん中に出すピクトの id（裏フェス ピクトグラムの正本） */
  scene: string;
  /** ひとこと（日本語・英語） */
  word: Pair | null;
  /** 大事なときだけ出す文（誰に捕まった・一時停止・見学など） */
  note: Pair | null;
  /** 大きい数字（残り時間・待合室の人数）。出さないときは null */
  time: string | null;
  /** 数字の横に出す印 */
  unit: 'person' | null;
  /** 結果で、自分の側が勝ったか */
  outcome: 'win' | 'lose' | null;
  /** 人数の印（配役のあと） */
  counts: { oni: number; runners: number; left: number } | null;
  /** 段階バーの時間（逃走開始まで〜広場に戻るまで。主催者が変えた長さ） */
  times: string[];
  paused: boolean;
  /** 夜が終わった（SEE YOU AGAIN の画面）。古い呼び出し側は省略できる */
  ended?: boolean;
  /**
   * 走ると光る：live＝ゲームの段階（光った人が地図に出る）、prep＝その前（配役〜追跡開始まで。センサーの準備をする）、none＝出さない。
   * 見学の人・捕まった人にも出す（光らないが、光った人は見える）
   */
  glow: 'none' | 'prep' | 'live';
  /** 走ると光る：いま走ったら光る（配役に入っていて、捕まっておらず、ゲームの段階が動いている） */
  lightable: boolean;
  /**
   * 牢屋：help＝自分が牢屋にいて、出られる時間（マイクで「助ける」の音を聞く・「助けて」を長押しできる）、
   * save＝自分は外にいて、牢屋に仲間がいる（「助ける」を長押しできる）、none＝どちらでもない。古い呼び出し側は省略できる
   */
  rescue?: 'none' | 'help' | 'save';
  /** 解放された直後で、まだ捕まらない残りの時間（ms）。0 ならふつう */
  immuneMs?: number;
  /**
   * 配役の希望の板（逃走者／鬼）。出すのは次の配役の前だけ：待合室と、ゲームが終わってから（広場に戻る間の見学の人・結果発表）。
   * 出さないとき（役が決まってからゲームの終わりまで・くじだけの決め方・古いサーバー）は null。古い呼び出し側は省略できる
   */
  wish?: WishView | null;
  /**
   * 配役のドラムロール：役が出る前（逃走者と鬼のカードが流れている間）。sync＝全員同時に止まる（count は 3・2・1。数え始める前は null）、
   * tap＝タップで止める。出ている間は、役で変わる所を全部隠す（role は「なし」。絵・人数の印・走ると光るは出さない）。
   * 流れていないときは null。古い呼び出し側は省略できる
   */
  drum?: { mode: 'sync' | 'tap'; count: number | null } | null;
}

/**
 * 配役のドラムロールが流れているか（＝まだ役を出していないか）。
 * seen＝このスマホが、いまの配役の役をもう出した（tap で止めた・開き直した）。
 * sync は時計だけで決まる：止まる時刻を過ぎていれば、いつ開いても役が出ている
 */
export function drumOf(game: GameView, me: MeView, serverNow: number, seen: boolean): NonNullable<PhoneView['drum']> | null {
  if (game.stage !== 'assigned' || seen || !game.reveal) return null;
  if (me.removed || me.role === null || me.assignId !== game.assignId) return null;
  if (game.reveal.mode === 'tap') return { mode: 'tap', count: null };
  if (game.reveal.mode !== 'sync' || game.reveal.hitAt == null) return null;
  const left = game.reveal.hitAt - serverNow;
  if (left <= 0 || left > REVEAL_AHEAD_MAX_MS) return null;
  return { mode: 'sync', count: left <= REVEAL_COUNT_MS ? Math.ceil(left / 1000) : null };
}

/** 配役の希望の板に渡す中身 */
export interface WishView {
  /** 自分の希望（null＝どちらでも） */
  mine: RoleId | null;
  /** それぞれの役を希望している人数 */
  want: { oni: number; runner: number };
  /** いまの人数と割合での、それぞれの役の枠 */
  slots: { oni: number; runner: number };
  /** 前の配役で希望が通らなかったので、次の配役では優先される */
  priority: boolean;
  /** 主催者がこの人の役を決めている（希望は出せるが、今回は主催者の決めた役になる） */
  fixed?: boolean;
}

/** 配役の希望の板に渡す中身を作る。サーバーが希望を聞いていなければ null */
export function wishView(game: GameView, me: MeView): WishView | null {
  if (game.wishMode !== 'wish' || !game.wishes || me.wish === undefined || me.removed) return null;
  const ratio = game.ratio ?? DEFAULT_RATIO;
  const [oni, runner] = allocateCounts(Math.max(0, game.counts.total), ROLES.map((r) => ({ ...r, weight: ratio[r.id] })));
  return {
    mine: me.wish ?? null,
    want: { oni: game.wishes.oni, runner: game.wishes.runner },
    // 主催者が指名した分を引いた枠（新しいサーバーが送る）。無ければ人数と割合から出す
    slots: game.wishSlots ?? { oni, runner },
    priority: (me.wishMiss ?? 0) > 0,
    ...(me.hostCast ? { fixed: true } : {}),
  };
}

/** 夜の最後の画面に出す言葉 */
export const FAREWELL = 'SEE YOU AGAIN';

/** 日本語と英語の組 */
export type Pair = readonly [ja: string, en: string];

const MESSAGES: Record<'oni' | 'runner', string[]> = {
  // 配役, 逃走開始まで, 追跡開始まで, ゲーム, 広場に戻る
  runner: [
    '鬼から逃げ切れ。合図まで、その場で待つ。',
    '0になったら一斉に逃げる。',
    '今のうちに遠くへ逃げる。',
    '逃げ切れ。',
    'ゲーム終了。広場に戻る。',
  ],
  oni: [
    '逃走者を捕まえろ。合図まで、その場で待つ。',
    'その場で待つ。逃走者が散るのを見送る。',
    '広場で待つ。0になったら追いかける。',
    '捕まえろ。',
    'ゲーム終了。広場に戻る。',
  ],
};

const WINNER_TEXT: Record<Winner, string> = { oni: '鬼の勝ち', runner: '逃走者の勝ち' };
const WINNER_PAIR: Record<Winner, Pair> = { oni: ['鬼の勝ち', 'Chasers win'], runner: ['逃走者の勝ち', 'Runners win'] };

/** 段階ごとの絵とひとこと（配役・逃走開始まで・追跡開始まで・ゲーム・広場に戻るまで） */
const SCENES: Record<'oni' | 'runner', { scene: string; word: Pair }[]> = {
  runner: [
    { scene: 'runner', word: ['逃走者', 'RUNNER'] },
    { scene: 'ready', word: ['待つ', 'WAIT'] },
    { scene: 'run', word: ['逃げろ', 'RUN'] },
    { scene: 'wall', word: ['隠れろ', 'HIDE'] },
    { scene: 'gather', word: ['戻る', 'BACK'] },
  ],
  oni: [
    { scene: 'chaser', word: ['鬼', 'CHASER'] },
    { scene: 'ready', word: ['待つ', 'WAIT'] },
    { scene: 'chaser', word: ['待つ', 'WAIT'] },
    { scene: 'search', word: ['探せ', 'HUNT'] },
    { scene: 'gather', word: ['戻る', 'BACK'] },
  ],
};

export function participantView(
  game: GameView,
  me: MeView,
  serverNow: number,
  online: boolean,
  /** このスマホが、いまの配役の役をもう出した（ドラムロールを止めた）。省くと「まだ」 */
  seen = false,
): PhoneView {
  const inRound = me.role !== null && me.assignId === game.assignId && !me.removed;
  const roleName = inRound && me.role ? (ROLE_NAME[me.role] as '鬼' | '逃走者') : 'なし';
  const assigned = game.stage !== 'lobby';
  const base: PhoneView = {
    round: String(Math.max(game.round, 1)),
    role: roleName,
    step: 0,
    label: '',
    big: '',
    message: '',
    oni: assigned ? String(game.counts.oni) : '?',
    runners: !assigned
      ? '?'
      : game.stage === 'timer' || game.stage === 'result'
        ? `残り${game.counts.runner - (game.counts.caught ?? 0)}/${game.counts.runner + (isFueshi(game) ? (game.turned ?? 0) : 0)}`
        : String(game.counts.runner),
    offline: !online,
    touch: 'none',
    caught: false,
    scene: 'gather',
    word: null,
    note: null,
    time: null,
    unit: null,
    outcome: null,
    counts: assigned
      ? { oni: game.counts.oni, runners: game.counts.runner, left: game.counts.runner - (game.counts.caught ?? 0) }
      : null,
    times: (game.timer?.durations ?? game.durations).map((d) => formatClock(d)),
    paused: false,
    glow: 'none',
    lightable: false,
  };

  // 夜の最後：入室している人にも、途中で外された人にも、同じ言葉を出す
  if (game.stage === 'ended') {
    return { ...base, step: 6, label: '', big: FAREWELL, message: '', ended: true, scene: 'home', counts: null };
  }

  if (me.removed) {
    return {
      ...base, label: '参加していない', big: '—', message: '主催者に確認する。',
      scene: 'quiet', word: ['参加していない', 'NOT IN'], note: ['主催者に確認する', 'Ask the host'], counts: null,
    };
  }

  const wish = wishView(game, me);

  if (game.stage === 'lobby') {
    return {
      ...base,
      label: '配役を待っている',
      big: `${game.counts.total}人`,
      message: '主催者が配役を始めるまで、そのまま待つ。',
      scene: 'gather',
      // 希望を聞いていて、まだ選んでいなければ「選ぶ」。選んだあと・聞いていないときは「待つ」
      word: wish && wish.mine === null ? ['選ぶ', 'CHOOSE'] : ['待つ', 'WAIT'],
      time: String(game.counts.total),
      unit: 'person',
      wish,
    };
  }

  const step = stepOf(game, serverNow);
  const glow = glowPhase(game, serverNow);

  if (!inRound) {
    // 配役のあとに来た人は、このラウンドは見ているだけ（光った人は見える）
    return {
      ...base,
      step,
      label: '次の配役から参加',
      big: game.timer && step >= 2 && step <= 5 ? bigClock(game, serverNow) : '待機',
      message: 'このラウンドは見学。次の配役で役が決まる。',
      scene: 'quiet',
      word: ['見学', 'WATCH'],
      note: ['次の配役から参加', 'You join from the next round'],
      time: game.timer && step >= 2 && step <= 5 ? bigClock(game, serverNow) : null,
      glow,
      // 見学の人にも、次の役の板を出す。走ると光るの板・光の地図が出ている間（配役〜ゲームの終わり）は、背の低い画面に収まらないので出さない
      wish: glow === 'none' ? wish : null,
    };
  }

  const role = me.role as 'oni' | 'runner';

  if (game.stage === 'assigned') {
    // 役が出る前（カードが流れている間）：役で変わる所を全部隠す。数字は 3・2・1、タップのときは「タップ」
    const drum = drumOf(game, me, serverNow, seen);
    if (drum) {
      return {
        ...base, role: 'なし', step: 1, label: '配役', big: drum.count !== null ? String(drum.count) : '…',
        message: drum.mode === 'tap' ? '流れているカードをタップすると、自分の役が出る。' : '全員同時に、自分の役が出る。',
        scene: 'assign', word: drum.mode === 'tap' ? ['タップ', 'TAP'] : null,
        time: drum.count !== null ? String(drum.count) : null,
        counts: null, drum,
      };
    }
    // 希望が枠より多くて通らなかった人には、次は先に通ることを伝える
    const missed = me.wishMissed === true;
    // 主催者が決めた・動かした役：そう伝える（希望とちがえば、次は優先）
    const byHost = me.hostCast === true;
    return {
      ...base, step: 1, label: 'あなたの役', big: roleName,
      message: byHost
        ? `主催者が決めた。今回は${roleName}。${missed ? '次の配役は優先される。' : ''}${MESSAGES[role][0]}`
        : missed ? `希望が多かったので、今回は${roleName}。次の配役は優先される。${MESSAGES[role][0]}` : MESSAGES[role][0],
      ...SCENES[role][0], glow,
      note: byHost
        ? missed ? ['主催者が決めた。次は優先', 'Host’s pick. Priority next time'] : ['主催者が決めた', 'Host’s pick']
        : missed ? ['希望が多かった。次は優先', 'Too many wished. Priority next time'] : null,
    };
  }

  if (game.stage === 'result' && isFueshi(game)) {
    return { ...base, step: 6, label: '結果発表', message: `${game.resultAuto === false ? '' : endReason(game)}次のラウンドは配役から。`, ...fueshiEnd(game, me), wish };
  }

  if (game.stage === 'result') {
    const winner = game.result ?? decideWinner(game);
    return {
      ...base,
      step: 6,
      label: '結果発表',
      big: WINNER_TEXT[winner],
      message: `${game.resultAuto === false ? '' : endReason(game)}次のラウンドは配役から。`,
      scene: 'result',
      word: winner === role ? ['勝ち', 'WIN'] : ['負け', 'LOSE'],
      note: WINNER_PAIR[winner],
      outcome: winner === role ? 'win' : 'lose',
      wish,
    };
  }

  // stage === 'timer'
  const timer = game.timer!;
  const pos = positionAt(timer, serverNow);
  // caught＝いま牢屋にいる（古いサーバー（捕獲の前の版）は送らない。undefined も「いない」）
  const caught = role === 'runner' && me.caught != null;
  const allCaught = game.allCaughtAt != null;
  // 解放された直後は捕まらない（「捕まった」は出さない）
  const immuneMs = role === 'runner' && !caught && me.freeUntil != null ? Math.max(0, me.freeUntil - serverNow) : 0;
  // 長押しはゲームの段階（終わった直後の少しを含む）だけ。牢屋の人・捕まらない間の人には出さない
  const open = captureOpenAt(timer, serverNow) || captureOpenAt(timer, serverNow - CLAIM_GRACE_MS);
  const touch: PhoneView['touch'] = !open ? 'none' : role === 'oni' ? 'oni' : caught || immuneMs > 0 ? 'none' : 'runner';
  // 牢屋から出られるのは、ゲームの段階が動いている間だけ（全員が入ったら、もう出られない）
  const rescueOpen = captureOpenAt(timer, serverNow) && !allCaught;
  const rescue: PhoneView['rescue'] =
    role !== 'runner' || !rescueOpen || isFueshi(game) ? 'none' : caught ? 'help' : (game.counts.caught ?? 0) > 0 ? 'save' : 'none';
  if (pos.kind === 'done' && isFueshi(game)) {
    return { ...base, step: 6, label: '結果発表', message: endReason(game), touch, caught, ...fueshiEnd(game, me), wish: touch === 'none' ? wish : null };
  }
  if (pos.kind === 'done') {
    // 時間が0になった：結果はアプリが決める（サーバーの確定を待たずに、同じ決め方で出す）
    const winner = decideWinner(game);
    return {
      ...base, step: 6, label: '結果発表', big: WINNER_TEXT[winner], message: endReason(game), touch, caught,
      scene: 'result', word: winner === role ? ['勝ち', 'WIN'] : ['負け', 'LOSE'], note: WINNER_PAIR[winner],
      outcome: winner === role ? 'win' : 'lose',
      // 時間が0になったら、結果を待たずに次の希望を選べる。長押しの板（捕獲）が出ている間は、同じ場所に重ねない
      wish: touch === 'none' ? wish : null,
    };
  }
  // 光るのは、ゲームの段階が動いている間だけ（止めている間・始まる前の2秒は光らない）。捕まった人は光らない
  const lightable = !caught && captureOpenAt(timer, serverNow);
  const paused = timer.status === 'paused';
  const afterGame = pos.index > CAPTURE_PHASE_INDEX;
  const fueshi = isFueshi(game);
  // 増やし鬼：捕まって鬼になった人には、ゲームの間ずっとそう伝える
  const turned = fueshi && role === 'oni' && me.turned === true;
  const message = paused
    ? '主催者の合図を待つ。'
    : fueshi && afterGame && allCaught
      ? '全員が鬼になった。ゲーム終了。広場に戻る。'
    : fueshi && pos.index === CAPTURE_PHASE_INDEX
      ? turned
        ? '捕まった。ここからは鬼。逃走者を捕まえろ。'
        : role === 'runner' && immuneMs <= 0
          ? '逃げ切れ。捕まったら、その場で鬼になる。'
          : role === 'oni'
            ? '捕まえろ。捕まえた人は鬼になる。'
            : MESSAGES[role][pos.index + 1]
    : afterGame && (allCaught || everyoneJailed(game.counts))
      ? '全員が牢屋に入った。ゲーム終了。広場に戻る。'
      : caught && pos.index === CAPTURE_PHASE_INDEX
        ? allCaught
          ? '全員が牢屋に入った。ゲーム終了。'
          : '牢屋で待つ。仲間に触れてもらうか、ミッションで出られる。'
        : immuneMs > 0
          ? `牢屋から出た。あと${Math.ceil(immuneMs / 1000)}秒は捕まらない。牢屋から離れる。`
          : MESSAGES[role][pos.index + 1];
  const phaseLabel = PHASES[pos.index].label;
  return {
    ...base,
    step: pos.index + 2,
    label: paused ? `一時停止中（${phaseLabel}）` : caught ? `${phaseLabel}・牢屋` : immuneMs > 0 ? `${phaseLabel}・捕まらない` : phaseLabel,
    big: formatClock(pos.remainingMs),
    message,
    touch,
    caught,
    scene: caught ? 'jail' : SCENES[role][pos.index + 1].scene,
    word: paused
      ? ['一時停止', 'PAUSED']
      : caught && !afterGame
        ? allCaught
          ? ['ゲーム終了', 'GAME OVER']
          : ['牢屋', 'JAIL']
        : immuneMs > 0
          ? ['捕まらない', 'SAFE']
          : SCENES[role][pos.index + 1].word,
    note: paused
      ? ['主催者の合図を待つ', 'Wait for the host']
      : fueshi && allCaught
        ? ['全員が鬼になった', 'Everyone is a chaser now']
      : turned && !afterGame
        ? ['捕まった。ここからは鬼', 'Caught. You are a chaser now']
      : fueshi && pos.index === CAPTURE_PHASE_INDEX && immuneMs <= 0
        ? role === 'runner'
          ? ['捕まったら鬼になる', 'Get caught and you become a chaser']
          : ['捕まえた人は鬼になる', 'Whoever you catch becomes a chaser']
      : allCaught || (afterGame && everyoneJailed(game.counts))
        ? ['全員が牢屋に入った', 'Every runner is in jail']
        : caught && !afterGame
          ? ['仲間に触れてもらうか、ミッションで出られる', 'A teammate’s touch or a mission gets you out']
          : immuneMs > 0
            ? [`あと${Math.ceil(immuneMs / 1000)}秒は捕まらない。牢屋から離れる`, `Safe for ${Math.ceil(immuneMs / 1000)}s. Get away from the jail`]
            : null,
    time: formatClock(pos.remainingMs),
    paused,
    glow,
    lightable,
    rescue,
    immuneMs,
  };
}

/** 増やし鬼の結果の画面（勝ち負けはつけない。逃げ切った人だけ「逃げ切った」） */
function fueshiEnd(game: GameView, me: MeView): Pick<PhoneView, 'big' | 'scene' | 'word' | 'note' | 'outcome'> {
  const all = decideWinner(game) === 'oni';
  const left = Math.max(0, game.counts.runner - (game.counts.caught ?? 0));
  return {
    big: fueshiResult(game),
    scene: 'result',
    word: me.role === 'runner' ? ['逃げ切った', 'SURVIVED'] : all ? ['全員が鬼', 'ALL CHASERS'] : ['終了', 'END'],
    note: all ? ['全員が鬼になった', 'Everyone became a chaser'] : [`逃げ切り ${left}人`, `${left} survived`],
    outcome: me.role === 'runner' ? 'win' : null,
  };
}

/** つないでいる間（まだ部屋の様子が来ていない）の画面 */
/** 開いてすぐ、サーバーの最初の返事を待つあいだ、何も描かずにいる長さ */
export const BOOT_QUIET_MS = 1500;

/**
 * 開いてすぐの画面を闇のままにしておくか。
 * 最初の返事が来る前に「通信を待っている」「つないでいる」を描くと、一瞬だけ別の画面が映ってから本当の画面に替わる。
 * 返事が来るまで（長くて BOOT_QUIET_MS）は何も描かない。スマホが圏外だと分かっているとき・待っても来ないときは、いつもの知らせを出す。
 */
export function bootQuiet(answered: boolean, elapsedMs: number, deviceOnline: boolean): boolean {
  return !answered && deviceOnline && elapsedMs < BOOT_QUIET_MS;
}

export function connectingView(online: boolean): PhoneView {
  return {
    round: '—', role: 'なし', step: 0, label: online ? 'つないでいる' : '通信を待っている',
    big: '…', message: '', oni: '?', runners: '?', offline: !online, touch: 'none', caught: false,
    scene: 'gather', word: online ? ['つないでいる', 'CONNECTING'] : ['通信を待っている', 'OFFLINE'], note: null,
    time: null, unit: null, outcome: null, counts: null, times: [], paused: false, glow: 'none', lightable: false,
  };
}

/** 走ると光る：配役〜追跡開始までは準備、ゲームの段階は光る（一時停止中も地図は出したまま。光る人はいなくなる） */
export function glowPhase(game: GameView, serverNow: number): PhoneView['glow'] {
  if (game.stage === 'assigned') return 'prep';
  if (game.stage !== 'timer' || !game.timer) return 'none';
  const pos = positionAt(game.timer, serverNow);
  if (pos.kind === 'done') return 'none';
  if (pos.index < CAPTURE_PHASE_INDEX) return 'prep';
  return pos.index === CAPTURE_PHASE_INDEX ? 'live' : 'none';
}

function stepOf(game: GameView, serverNow: number): number {
  if (game.stage === 'assigned') return 1;
  if (game.stage === 'result') return 6;
  if (game.stage === 'timer' && game.timer) {
    const pos = positionAt(game.timer, serverNow);
    return pos.kind === 'done' ? 6 : pos.index + 2;
  }
  return 0;
}

function bigClock(game: GameView, serverNow: number): string {
  const pos = positionAt(game.timer!, serverNow);
  return pos.kind === 'done' ? '0:00' : formatClock(pos.remainingMs);
}

/**
 * 始める前の不備（本部）：まだ決まっていない場所の名前。待合室と配役済みの間だけ見る（試合が始まると変えられない）。
 * 古いサーバー（area・jail が来ない）では何も言わない
 */
export function placesMissing(game: GameView): string[] {
  if (game.stage !== 'lobby' && game.stage !== 'assigned') return [];
  const out: string[] = [];
  if (game.area === null) out.push('遊ぶ範囲');
  if (game.jail === null) out.push('牢屋');
  return out;
}

/** 主催者画面の上に出す、今の段階の名前と残り時間 */
export function hostStatus(game: GameView, serverNow: number): { title: string; big: string; next: string } {
  switch (game.stage) {
    case 'lobby':
      return { title: '配役前', big: `${game.counts.total}人`, next: '次：配役' };
    case 'assigned':
      return { title: '1 配役済み', big: `${game.counts.oni}/${game.counts.runner}`, next: '次：開始で「逃走開始まで」' };
    case 'ended':
      return { title: '夜は終わった', big: FAREWELL, next: '次：配役で再開／新しい夜を始める' };
    case 'result':
      return {
        title: `6 結果発表（${game.resultAuto === false ? '主催者が決めた' : 'アプリが決めた'}）`,
        big: isFueshi(game) ? fueshiResult(game) : WINNER_TEXT[game.result ?? decideWinner(game)],
        next: `${game.resultAuto === false ? '' : endReason(game)}次：配役で次のラウンド`,
      };
    case 'timer': {
      const timer = game.timer!;
      const pos = positionAt(timer, serverNow);
      if (pos.kind === 'done') return { title: '6 結果発表', big: isFueshi(game) ? fueshiResult(game) : WINNER_TEXT[decideWinner(game)], next: `${endReason(game)}アプリが結果を出す` };
      const nextLabel = pos.index + 1 < PHASES.length ? PHASES[pos.index + 1].label : '結果発表';
      const paused = timer.status === 'paused';
      const allIn = game.allCaughtAt != null ? (isFueshi(game) ? '全員が鬼になった　' : '全員が牢屋に入った（鬼の勝ちで決まり）　') : '';
      return {
        title: `${pos.index + 2} ${PHASES[pos.index].label}${paused ? '（一時停止中）' : ''}`,
        big: formatClock(pos.remainingMs),
        next: `${allIn}次：${nextLabel}`,
      };
    }
  }
}

/**
 * 板を押した直後（サーバーの返事が来る前）に見せる姿：自分の希望を role に替え、人数も自分の1人ぶんだけ動かす。
 * 返事が来れば、サーバーの数にそのまま替わる
 */
export function wishPreview(w: WishView, role: RoleId | null): WishView {
  if (role === w.mine) return w;
  const want = { ...w.want };
  if (w.mine !== null) want[w.mine] = Math.max(0, want[w.mine] - 1);
  if (role !== null) want[role] += 1;
  return { ...w, mine: role, want };
}

/** 板の下のひとこと。いまの数のまま配役されたら、自分の希望がどうなるか */
export function wishCaption(w: WishView): Pair {
  // 主催者が役を決めている人：希望とちがう役になったら、次は優先される
  if (w.fixed) return ['今回は主催者が役を決める', 'The host picks your role this time'];
  if (w.mine === null) return ['選ばなければ、どちらかになる', 'No pick = either one'];
  if (w.want[w.mine] <= w.slots[w.mine]) return ['このままなら希望どおり', 'As it stands, you get it'];
  // 枠より多い：前に外れた人は優先される（同じ回数の人が枠より多ければ、その中でくじ）
  if (w.priority) return ['前に外れたので、今回は優先', 'You missed last time. Priority now'];
  return ['希望が多い。外れたら次は優先', 'Over. Miss it, priority next time'];
}

/**
 * 配役の希望：主催者に見せる1〜2文。配役の前は「このまま配役するとどうなるか」、配役のあとは「どうなったか」。
 * 人数は割合のまま変わらない。枠より多い希望の分だけ、もう一方の役になる
 */
export function wishNote(game: GameView, host: HostSummary): string {
  if (game.wishMode === undefined) return '';
  if (game.wishMode !== 'wish') return 'くじだけで決める（参加者の画面に希望の板は出ない。前の版と同じ）。';
  const assigned = game.stage === 'assigned' || game.stage === 'timer';
  if (assigned) {
    const st = host.wishStat;
    if (!st) return 'いまの配役はくじだけで決めた。次の配役から希望を聞く。';
    return (
      `いまの配役：逃走者を希望 ${st.runner}人・鬼を希望 ${st.oni}人・どちらでも ${st.none}人。` +
      (st.missed > 0 ? `通らなかった人 ${st.missed}人（次の配役で優先）。` : '全員が希望どおり。')
    );
  }
  const want = game.wishes ?? { oni: 0, runner: 0 };
  const total = game.counts.total;
  const ratio = game.ratio ?? DEFAULT_RATIO;
  const [oniAll, runnerAll] = allocateCounts(Math.max(0, total), ROLES.map((x) => ({ ...x, weight: ratio[x.id] })));
  // 主催者が指名した人は、希望の数にも枠にも入らない
  const pinned = (host.cast ?? []).filter((c) => c.pin !== null).length;
  const oniSlots = game.wishSlots?.oni ?? oniAll;
  const runnerSlots = game.wishSlots?.runner ?? runnerAll;
  const none = Math.max(0, total - pinned - want.oni - want.runner);
  const overRunner = Math.max(0, want.runner - runnerSlots);
  const overOni = Math.max(0, want.oni - oniSlots);
  const outcome =
    total === 0
      ? ''
      : overRunner > 0
        ? `このまま配役すると、逃走者を希望した${overRunner}人が鬼になる（くじ。前に外れた人を優先）。`
        : overOni > 0
          ? `このまま配役すると、鬼を希望した${overOni}人が逃走者になる（くじ。前に外れた人を優先）。`
          : pinned > 0 ? 'このまま配役すると、指名のほかは全員が希望どおり。' : 'このまま配役すると、全員が希望どおり。';
  const prio = host.wishPrio ? `前に外れて優先される人 ${host.wishPrio}人。` : '';
  const pins = pinned ? `主催者の指名 ${pinned}人（枠から引いてある）。` : '';
  return `希望：逃走者 ${want.runner}人（枠${runnerSlots}）・鬼 ${want.oni}人（枠${oniSlots}）・どちらでも ${none}人。${pins}${outcome}${prio}`;
}
