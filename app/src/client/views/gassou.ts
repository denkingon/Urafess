import { ClockEstimator } from '../../shared/clock';
import {
  BPM_MAX,
  BPM_MIN,
  PC_EN,
  PC_NAME,
  SONGS,
  clampBpm,
  roleOf,
  slotNote,
  songById,
  stepAt,
  type GassouLevel,
  type GassouMember,
  type GassouPong,
  type GassouSnap,
  type GassouUp,
  type Role,
  type Run,
} from '../../shared/gassou';
import { MotionReader, sampleOf } from '../gassou/motion';
import { Stage, type Voice } from '../gassou/sound';
import { esc } from '../ui';
import { createScreenKeeper } from '../wake-lock';
import { qrSvg } from './link';
import './gassou.css';

/**
 * 合奏（2026-12-04 本人「一人一人音を持っていて、それぞれが再生すると和音になる」「ボタンとか以外で、みんなが身体的に何かをすることで音が流れて」
 * 「サーフィンをするように、風に乗るように」）。
 *
 * - 参加者（/gassou）：自分の音が1つ配られる。体を揺らす・回ると、自分の音がふくらむ。止まると引く。
 *   自分の音が和音に入っていない間は待つ（風の音だけ）。下の帯に、これから来る波（自分の音が入る拍）が流れてくる
 * - 指揮（UraDev → 共通設定 → 画面 → 合奏）：曲を選ぶ・前へ／次へ・自動で進める・速さ。参加者のマスが、動いている人ほど光る。
 *   「偽の30人」を入れると、このスマホ1台から30人ぶんの音が出る（人がいなくても、曲がどう聞こえるかを試せる）
 *
 * 本番の部屋とは別の部屋（server/gassou.ts）。名前を打たせない（アプリに入れてある名前か、仮の名前）
 */

export interface GassouOpts {
  /** 指揮の画面（UraDev から） */
  conductor?: boolean;
}

/** 音の名前ごとの色（虹の順。ド＝赤 … シ＝紫） */
export const PC_COLOR: Record<number, string> = {
  0: '#ff5a5a',
  2: '#ff9d3d',
  4: '#ffe14a',
  5: '#7be36b',
  7: '#4fd6e8',
  9: '#5b8cff',
  11: '#b46bff',
};

const ROLE_TEXT: Record<Role, [string, string]> = {
  mel: ['メロディ。いまがきみの番', 'MELODY. YOUR TURN'],
  chord: ['波が来た。揺れる・回る', 'RIDE THE WAVE'],
  rest: ['待つ。次の波で鳴る', 'WAIT FOR THE NEXT WAVE'],
};

const store = {
  get(k: string): string | null {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string): void {
    try {
      localStorage.setItem(k, v);
    } catch {
      // 保存できない端末
    }
  },
};

function deviceId(): string {
  const had = store.get('urafess:gassou-device');
  if (had && /^[A-Za-z0-9_-]{6,40}$/.test(had)) return had;
  const id = Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => (b % 36).toString(36)).join('') + Date.now().toString(36).slice(-3);
  store.set('urafess:gassou-device', id);
  return id;
}

/** アプリ（本番の部屋）に入れてある名前。無ければ仮の名前 */
function myName(device: string): string {
  try {
    const me = JSON.parse(store.get('urafess:main:me') ?? 'null') as { name?: unknown } | null;
    if (typeof me?.name === 'string' && me.name.trim()) return me.name.trim().slice(0, 12);
  } catch {
    // 読めなければ仮の名前
  }
  const KARI = ['いぬ', 'ねこ', 'とり', 'うま', 'しか', 'くま', 'さる', 'かめ', 'たこ', 'はち', 'つる', 'かに', 'りす', 'ぞう', 'とら', 'わし'];
  let h = 0;
  for (const c of device) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `${KARI[h % KARI.length]}${10 + (Math.floor(h / KARI.length) % 90)}`;
}

type Perm = () => Promise<'granted' | 'denied' | 'default'>;

/** 偽の参加者（指揮のスマホの中だけ）：ゆっくり揺れる人・速く揺れる人・ときどき回る人 */
interface Fake {
  id: string;
  slot: number;
  period: number;
  phase: number;
  /** 動いている時間の割合 */
  duty: number;
  voice: Voice | null;
  level: number;
  nextTurn: number;
}

export function mountGassou(root: HTMLElement, opts: GassouOpts = {}): void {
  const cond = opts.conductor === true;
  const params = new URLSearchParams(location.search);
  const asked = params.get('r') ?? '';
  const room = /^[A-Za-z0-9_-]{1,40}$/.test(asked) ? asked : 'gassou';
  const device = deviceId();
  const name = myName(device);
  const keeper = createScreenKeeper();
  const stage = new Stage();
  const motion = new MotionReader();
  const clock = new ClockEstimator({ maxRttMs: 3_000 });

  // 部屋の様子（サーバーから。つながる前・つながらない間は、指揮の操作をこの中で先に動かす）
  let songId = 'free';
  let step = 0;
  let run: Run | null = null;
  let members: GassouMember[] = [];
  let you: number | null = null;
  let online = false;
  const levels = new Map<string, { v: number; at: number }>();

  // ---------- 画面 ----------

  const main = document.createElement('main');
  main.className = `gs ${cond ? 'gs-cond' : 'gs-player'}`;
  const canvas = document.createElement('canvas');
  canvas.className = 'gs-sea';
  const entry = `${location.origin}/gassou${room === 'gassou' ? '' : `?r=${room}`}`;
  main.innerHTML = cond
    ? `
    <header>
      <h1>合奏</h1>
      <p>ひとり1音。参加者は体を揺らす・回ると自分の音がふくらみ、止まると引く。曲を選んで進めると、音が和音に入っている人だけに波が来る。本番の部屋とは別。</p>
      <p class="gs-on" data-k="on"></p>
    </header>
    <section class="gs-now" data-k="now"></section>
    <section class="gs-ctl">
      <div class="gs-row">
        <button type="button" data-a="prev">‹ 前へ</button>
        <button type="button" class="gs-big" data-a="next">次へ ›</button>
      </div>
      <div class="gs-row">
        <button type="button" data-a="run"></button>
        <span class="gs-bpm"><button type="button" data-a="slower" aria-label="遅く">−</button><b data-k="bpm"></b><button type="button" data-a="faster" aria-label="速く">＋</button></span>
      </div>
      <button type="button" class="gs-quiet" data-a="top">最初から</button>
    </section>
    <section><h2>曲</h2><div class="gs-songs" data-k="songs"></div></section>
    <section><h2>参加者<small>動いている人ほど光る</small></h2><div class="gs-grid" data-k="grid"></div>
      <button type="button" class="gs-quiet" data-a="reslot">音を配り直す（抜けた人の席を詰める）</button></section>
    <section><h2>偽の30人<small>このスマホ1台から、30人ぶんの音が出る</small></h2>
      <p>人がいなくても、曲がどう重なって聞こえるかを試せる。偽の人は部屋には入らない（ほかのスマホには何も届かない）。</p>
      <button type="button" class="gs-toggle" data-a="fake" aria-pressed="false"></button></section>
    <section><h2>参加者の入口</h2><p>このQRを読むと、自分の音が1つ配られて、すぐ鳴らせる。名前は打たない。</p>
      <div class="gs-qr">${qrSvg(entry)}</div><a class="gs-link" href="${esc(entry)}">${esc(entry.replace(/^https?:\/\//, ''))}</a></section>
  `
    : `
    <header class="gs-top"><b>合奏</b><span data-k="song"></span><span data-k="on"></span></header>
    <div class="gs-note" data-k="note"><b data-k="pc"></b><i data-k="en"></i></div>
    <p class="gs-role" data-k="role"></p>
    <div class="gs-strip" data-k="strip" aria-hidden="true"></div>
    <p class="gs-hint">左右に揺れる・体ごと回る・傾ける。止まると音が引く</p>
  `;
  const gate = document.createElement('div');
  gate.className = 'gs-gate';
  gate.innerHTML = `
    <div>
      <h1>合奏</h1>
      <p>${cond ? '指揮のスマホ。偽の30人の音を鳴らすときに、音を出す。' : 'ひとり1音。体を動かすと、自分の音が鳴る。<br>音量を上げて、消音を切っておく。'}</p>
      <button type="button" data-a="go">はじめる<i>動きと音を許可する</i></button>
      <p class="gs-why" data-k="why"></p>
    </div>`;
  root.replaceChildren(canvas, main, gate);
  // デバック：はじめたあとの場面では幕を出さない（音は出さない）
  const dbk = document.documentElement.dataset;
  if (dbk.dbk === '1' && dbk.dbkGate !== '1') gate.hidden = true;
  const part = (k: string): HTMLElement => main.querySelector<HTMLElement>(`[data-k="${k}"]`) ?? document.createElement('div');

  // ---------- つなぐ ----------

  let ws: WebSocket | null = null;
  let retry = 0;
  const send = (m: GassouUp): void => {
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
  };
  const ping = (): void => send({ t: 'ping', a: Date.now() });
  const connect = (): void => {
    let sock: WebSocket;
    try {
      sock = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/gassou/${room}/ws?d=${device}`);
    } catch {
      return;
    }
    ws = sock;
    sock.addEventListener('open', () => {
      retry = 0;
      online = true;
      send({ t: 'me', name, cond });
      for (let i = 0; i < 4; i++) setTimeout(ping, 150 * i);
      draw();
    });
    sock.addEventListener('message', (e) => {
      let m: GassouSnap | GassouLevel | GassouPong;
      try {
        m = JSON.parse(String(e.data)) as GassouSnap | GassouLevel | GassouPong;
      } catch {
        return;
      }
      if (m.t === 'pong') {
        clock.add(m.a, m.s, Date.now());
        return;
      }
      if (m.t === 'lv') {
        levels.set(m.id, { v: m.v, at: performance.now() });
        return;
      }
      if (m.t !== 's') return;
      songId = m.song;
      step = m.step;
      run = m.run;
      members = m.members;
      if (you !== m.you) setVoice(m.you);
      you = m.you;
      draw();
    });
    sock.addEventListener('close', (e) => {
      if (ws !== sock) return;
      online = false;
      draw();
      if (e.code !== 4000) setTimeout(connect, Math.min(5_000, 500 * 2 ** retry++));
    });
  };
  setInterval(ping, 20_000);
  connect();

  /** サーバーの時計でのいま */
  const serverNow = (): number => Date.now() + (clock.offset() ?? 0);
  const song = () => songById(songId);
  const curStep = (): number => stepAt(song(), step, run, serverNow());

  // ---------- 音 ----------

  let voice: Voice | null = null;
  let started = false;
  function setVoice(slot: number | null): void {
    voice?.stop();
    voice = null;
    if (slot !== null && started && !cond) voice = stage.voice(slotNote(slot).midi);
  }

  let sensed = false;
  const onMotion = (e: DeviceMotionEvent): void => {
    if (e.accelerationIncludingGravity?.x == null && e.rotationRate?.alpha == null) return;
    sensed = true;
    const out = motion.feed(sampleOf(e), performance.now() / 1000);
    if (you === null || cond) return;
    const midi = slotNote(you).midi;
    const role = roleOf(song().steps[curStep()], slotNote(you).pc);
    if (role !== 'rest' && (out.turn || out.sway)) stage.bell(midi, out.turn ? 0.9 : out.sway * 0.6);
  };

  // 指でなでる（センサーの無い端末。パソコンで見るとき）
  let lastPt: { x: number; y: number; t: number } | null = null;
  main.addEventListener('pointermove', (e) => {
    if (cond) return;
    const t = performance.now();
    if (lastPt) {
      const dt = Math.max(1, t - lastPt.t);
      motion.stroke((Math.hypot(e.clientX - lastPt.x, e.clientY - lastPt.y) / dt) * 1000);
    }
    lastPt = { x: e.clientX, y: e.clientY, t };
  });

  gate.addEventListener('click', async (e) => {
    if (!(e.target as HTMLElement).closest('[data-a="go"]')) return;
    stage.start();
    started = true;
    const ask = (DeviceMotionEvent as unknown as { requestPermission?: Perm }).requestPermission;
    let ok = true;
    if (typeof ask === 'function') {
      try {
        ok = (await ask.call(DeviceMotionEvent)) === 'granted';
      } catch {
        ok = false;
      }
    }
    window.addEventListener('devicemotion', onMotion);
    if (!ok && !cond) {
      part('why');
      gate.querySelector<HTMLElement>('[data-k="why"]')!.textContent = '動きの許可が出なかった。指で画面をなでても鳴る。設定 → Safari → モーションと画面の向きのアクセス で許可できる。';
    }
    gate.hidden = true;
    keeper.set(true);
    setVoice(you);
    draw();
  });

  // ---------- 指揮の操作 ----------

  let bpmPick = 60;
  let fakeOn = false;
  const fakes: Fake[] = [];

  function act(m: GassouUp): void {
    // つながっていなくても、このスマホの中では先に動かす（偽の30人だけで試すときのため）
    const now = serverNow();
    const cur = curStep();
    const len = song().steps.length;
    if (m.t === 'song') {
      songId = songById(m.id).id;
      step = 0;
      run = null;
      bpmPick = songById(m.id).bpm;
    } else if (m.t === 'step') {
      step = ((m.i % len) + len) % len;
      if (run) run = { at: now, from: step, bpm: run.bpm };
    } else if (m.t === 'run') {
      step = cur;
      run = m.bpm === null ? null : { at: now + 300, from: cur, bpm: clampBpm(m.bpm) };
    }
    send(m);
    draw();
  }

  if (cond) {
    main.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!b) return;
      const a = b.dataset.a;
      const cur = curStep();
      if (b.dataset.song) act({ t: 'song', id: b.dataset.song });
      else if (a === 'next') act({ t: 'step', i: cur + 1 });
      else if (a === 'prev') act({ t: 'step', i: cur - 1 });
      else if (a === 'top') act({ t: 'step', i: 0 });
      else if (a === 'run') act({ t: 'run', bpm: run ? null : bpmPick });
      else if (a === 'slower' || a === 'faster') {
        bpmPick = clampBpm(bpmPick + (a === 'faster' ? 4 : -4));
        if (run) act({ t: 'run', bpm: bpmPick });
        else draw();
      } else if (a === 'reslot') send({ t: 'reslot' });
      else if (a === 'fake') {
        fakeOn = !fakeOn;
        if (fakeOn && !started) {
          stage.start();
          started = true;
        }
        setFakes(fakeOn);
        draw();
      }
    });
  }

  function setFakes(on: boolean): void {
    for (const f of fakes) f.voice?.stop();
    fakes.length = 0;
    if (!on) {
      stage.volume(0.8);
      return;
    }
    for (let i = 0; i < 30; i++) {
      fakes.push({
        id: `fake-${i}`,
        slot: i,
        period: 1.6 + Math.random() * 2.4,
        phase: Math.random() * Math.PI * 2,
        duty: 0.55 + Math.random() * 0.45,
        voice: stage.voice(slotNote(i).midi),
        level: 0,
        nextTurn: performance.now() / 1000 + 2 + Math.random() * 8,
      });
    }
    stage.volume(0.8 / Math.sqrt(8));
  }

  // ---------- 描く ----------

  let drawn = '';
  let gridDrawn = '';
  function draw(): void {
    const s = song();
    const i = curStep();
    const st = s.steps[i];
    const players = members.filter((m) => !m.cond);
    const onText = online ? `${players.length}人がつながっている` : 'つながっていない（電波のある所で待つ）';
    if (cond) {
      const key = JSON.stringify([songId, i, run, players.map((m) => [m.id, m.slot, m.name]), online, bpmPick, fakeOn, started]);
      if (key === drawn) return;
      drawn = key;
      part('on').textContent = onText;
      const mel = st?.m != null ? `<span style="color:${PC_COLOR[st.m]}">${PC_NAME[st.m]}</span>` : '—';
      part('now').innerHTML = `
        <div class="gs-chord"><b>${esc(st?.n ?? '')}</b><span>${(st?.c ?? []).map((pc) => `<i style="background:${PC_COLOR[pc]}">${PC_NAME[pc]}</i>`).join('')}</span></div>
        <div class="gs-meta"><span>${esc(s.name)}</span><span>メロディ ${mel}</span><span>${i + 1} / ${s.steps.length}</span></div>
        <div class="gs-prog"><i style="width:${((i + 1) / Math.max(1, s.steps.length)) * 100}%"></i></div>`;
      const runBtn = main.querySelector<HTMLButtonElement>('[data-a="run"]')!;
      runBtn.textContent = run ? '■ 止める' : '▶ 自動で進める';
      runBtn.classList.toggle('is-on', !!run);
      part('bpm').textContent = `${run?.bpm ?? bpmPick}拍/分`;
      // 曲とマスは、変わったときだけ作り直す（自動で進めている間、1拍ごとに作り直すと、押した指の下でボタンが替わる）
      const songsEl = part('songs');
      if (!songsEl.childElementCount)
        songsEl.innerHTML = SONGS.map((x) => `<button type="button" data-song="${esc(x.id)}" aria-pressed="false"><b>${esc(x.name)}</b><span>${esc(x.note)}</span></button>`).join('');
      for (const btn of songsEl.querySelectorAll<HTMLButtonElement>('[data-song]')) btn.setAttribute('aria-pressed', String(btn.dataset.song === songId));
      const tiles: { id: string; slot: number | null; name: string }[] = [...players, ...fakes.map((f) => ({ id: f.id, slot: f.slot, name: '偽' }))];
      const gridKey = JSON.stringify(tiles);
      if (gridKey !== gridDrawn) {
        gridDrawn = gridKey;
        part('grid').innerHTML = tiles.length
        ? tiles
            .map((m) => {
              const n = m.slot === null ? null : slotNote(m.slot);
              return `<div class="gs-tile" data-id="${esc(m.id)}" data-pc="${n?.pc ?? ''}" style="--c:${n ? PC_COLOR[n.pc] : '#555'}"><b>${n ? PC_NAME[n.pc] : '?'}</b><span>${esc(m.name)}</span></div>`;
            })
            .join('')
          : '<p class="gs-empty">まだ誰もいない。下のQRを読んでもらう</p>';
      }
      const fk = main.querySelector<HTMLButtonElement>('[data-a="fake"]')!;
      fk.setAttribute('aria-pressed', String(fakeOn));
      fk.textContent = fakeOn ? '偽の30人を止める' : '偽の30人で鳴らす';
      return;
    }
    // 参加者
    part('song').textContent = s.id === 'free' ? '' : s.name;
    part('on').textContent = online ? '' : 'つながっていない';
    if (you === null) {
      part('pc').textContent = '…';
      part('en').textContent = online ? '音を配っている' : '';
      part('role').textContent = '';
      return;
    }
    const n = slotNote(you);
    main.style.setProperty('--c', PC_COLOR[n.pc]!);
    part('pc').textContent = PC_NAME[n.pc]!;
    part('en').textContent = `${PC_EN[n.pc]}${Math.floor(n.midi / 12) - 1}`;
    const role = roleOf(st, n.pc);
    main.dataset.role = role;
    const [ja, en] = ROLE_TEXT[role];
    part('role').innerHTML = `${esc(ja)}<i>${esc(en)}</i>`;
  }

  /** 下の帯：これからの拍で、自分の音が入るか（右から流れてくる） */
  let stripKey = '';
  function drawStrip(): void {
    if (cond || you === null) return;
    const s = song();
    const i = curStep();
    const pc = slotNote(you).pc;
    const key = `${songId}:${i}:${you}`;
    if (key === stripKey) return;
    stripKey = key;
    const cells: string[] = [];
    for (let k = 0; k < 12; k++) {
      const r = roleOf(s.steps[(i + k) % s.steps.length], pc);
      cells.push(`<i data-r="${r}"${k === 0 ? ' data-now' : ''}></i>`);
    }
    part('strip').innerHTML = cells.join('');
  }

  // ---------- 毎フレーム ----------

  const ctx2d = canvas.getContext('2d');
  let lastLv = 0;
  let lastLvAt = 0;
  const tick = (): void => {
    const t = performance.now() / 1000;
    const st = song().steps[curStep()];
    if (!sensed && !cond) motion.idle(t);
    const lv = motion.level;
    if (!cond && you !== null) {
      const role = roleOf(st, slotNote(you).pc);
      voice?.set(role, lv, motion.bright, motion.wobble);
      if (started) stage.windSet(lv, role === 'rest');
      // 指揮の画面に光らせる分：大きく変わったときだけ、1秒に2回まで
      // 動き続けている間は、変わらなくても1秒に1回（指揮の画面は、2秒届かなければ消す）
      const changed = Math.abs(lv - lastLv) > 0.12 || (lv === 0 && lastLv > 0) || (lv > 0.05 && t - lastLvAt > 1);
      if (changed && t - lastLvAt > 0.5) {
        lastLv = lv === 0 ? 0 : lv;
        lastLvAt = t;
        send({ t: 'lv', v: lv });
      }
      draw();
      drawStrip();
      const note = part('note');
      note.style.setProperty('--lv', lv.toFixed(3));
    }
    if (cond) {
      for (const f of fakes) {
        const n = slotNote(f.slot);
        const role = roleOf(st, n.pc);
        // 揺れの山で大きく、谷で小さく。ときどき休む
        const wave = 0.5 + 0.5 * Math.sin((2 * Math.PI * t) / f.period + f.phase);
        const active = Math.sin(t / (f.period * 3) + f.phase * 2) > 1 - 2 * f.duty ? 1 : 0;
        const target = active * (0.25 + 0.75 * wave * wave);
        f.level += (target - f.level) * (target > f.level ? 0.2 : 0.04);
        f.voice?.set(role, f.level, 0.4 + 0.3 * wave, 0.2);
        if (t > f.nextTurn) {
          f.nextTurn = t + 4 + Math.random() * 10;
          if (role !== 'rest' && active) stage.bell(n.midi, 0.5);
        }
        levels.set(f.id, { v: f.level, at: performance.now() });
      }
      draw();
      // マスの光（動いている人ほど明るい。2秒届かなければ消える）
      const now = performance.now();
      for (const el of main.querySelectorAll<HTMLElement>('.gs-tile')) {
        const l = levels.get(el.dataset.id ?? '');
        const v = l && now - l.at < 2_000 ? l.v : 0;
        const pc = el.dataset.pc === '' ? null : Number(el.dataset.pc);
        const role = pc === null ? 'rest' : roleOf(st, pc);
        el.style.setProperty('--lv', v.toFixed(2));
        el.dataset.role = role;
      }
    }
    paintSea(t, lv, st ? (cond ? 'chord' : you === null ? 'rest' : roleOf(st, slotNote(you).pc)) : 'rest');
    requestAnimationFrame(tick);
  };

  /** 後ろの海：動きの大きさで波が高くなる。待ちの間は灰色 */
  function paintSea(t: number, lv: number, role: Role): void {
    // 指揮の画面には海を描かない（字の後ろで動くと読みにくい）
    if (!ctx2d || cond) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx2d.clearRect(0, 0, w, h);
    const color = cond ? '#4fd6e8' : you === null ? '#888' : PC_COLOR[slotNote(you).pc]!;
    const on = role !== 'rest';
    for (let k = 0; k < 4; k++) {
      const base = h * (0.62 + k * 0.1);
      const amp = (cond ? 10 : 6 + 70 * lv) * (1 - k * 0.18);
      ctx2d.beginPath();
      ctx2d.moveTo(0, h);
      for (let x = 0; x <= w; x += 8) {
        const y = base + amp * Math.sin(x / (90 + k * 30) + t * (0.8 + k * 0.35) + k) + amp * 0.4 * Math.sin(x / 37 - t * 1.7);
        ctx2d.lineTo(x, y);
      }
      ctx2d.lineTo(w, h);
      ctx2d.closePath();
      ctx2d.globalAlpha = (on ? 0.16 + 0.22 * lv : 0.06) * (1 - k * 0.15);
      ctx2d.fillStyle = on ? color : '#9a9a9a';
      ctx2d.fill();
    }
    ctx2d.globalAlpha = 1;
  }

  draw();
  requestAnimationFrame(tick);
}
