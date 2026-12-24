#!/usr/bin/env python3
"""B' 夜の時計 と V のぼり ─ 合流を入れた版（11/06 夜）。data.py の一つの表から両方を作る。

合流：途中で大きい流れに加わった件は、合流先の字（旗）の脇へ移って小さくなり、
そのあとは合流先と一緒に動く。字の大きさ＝その行為のインパクト、という読みに合わせる。
  B'：合流先の字と同じ向きに並んで走る小さい列になる。来た道を薄い線で残す
  V ：合流先の竿まで歩いていき、旗の下に小さい旗として下がる
"""
import importlib.util
import json
import math
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import data as D  # noqa: E402

if os.environ.get("CLOCK_BY") == "axes":  # 三つの軸で揃えた夜の時計（axes_mode.py）
    import axes_mode  # noqa: E402
    axes_mode.apply(D)
CLOCK_FILE = getattr(D, "CLOCK_FILE", "NightClock.dc.html")
RAY_SEC = getattr(D, "RAY_SEC", "最後の発表")


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


g7 = load("g7", os.path.join(HERE, "gen7.py"))
g3 = g7.g3
PROJ = g7.PROJ
IDX = {it["k"]: i for i, it in enumerate(D.ITEMS)}


def relayout(order=None, rimq=None):
    """時間帯の幅と、その中の件の角度。
    となり合う字の列がぶつからない最小の角度（必要な幅）を、輪の半径・字の大きさ・脇に付く小さい字・ねじりから
    1組ずつ出し、それを全部満たすいちばん詰めた並びを作ってから、余りを全体に同じ比で配る。
    ・字の列は自分の輪から外へ伸びるので、2本がいちばん近づくのは内側の端（2本のうち外側の輪の半径）
    ・ねじると列どうしの間は cos(渦の傾き) 倍に詰まる
    ・立てたままの字（正方形）の列どうしは、列の向きが斜めなほど広く要る
    ・合流して出ていった件の元の場所は、合流の前にしか使わないので細くする
    ・縁の時間帯の名前どうし、段階の名前の光線も同じ決まりで空ける
    戻り値＝いちばん詰めた並びの1周（度）。360 を超えたら入りきっていない"""
    K = D.TWIST
    cosp = 1.0 / math.sqrt(1.0 + K * K)
    FSAT, PAD, MERGED = 13, 2.5, 0.6  # PAD＝字と字の間（px）。MERGED＝合流して出ていった件の元の場所は、この割合だけ空ける

    items = list(D.ITEMS) if order is None else order
    pos = {it["k"]: i for i, it in enumerate(items)}
    sats = {}
    for i, it in enumerate(items):
        if "merge" in it:
            sats.setdefault(it["merge"][0], []).append((it["merge"][1], i, it))
    nodes = []  # 角度の順：時間帯の境目・（光線）・件
    for s in D.SECTORS:
        nodes.append({"kind": "bound", "sec": s})
        if s == RAY_SEC:
            nodes.append({"kind": "ray"})
        mine = [it for it in items if it["sec"] == s]
        for q, it in enumerate(mine):
            if q == (rimq or {}).get(s, len(mine) // 2):
                nodes.append({"kind": "rim", "sec": s})
            fs = g7.FS[it["t"]]
            if "merge" in it:
                r = g7.r_of(it["s"][it["merge"][1]])
                nodes.append({"kind": "item", "k": it["k"], "r": r, "fs": fs, "len": 4 + len(it["n"]) * fs * 1.5, "f": MERGED, "sat": []})
                continue
            r = min(g7.r_of(x) for x in it["s"][-2:] if x is not None)
            cnt, sat = {1: 0, -1: 0}, []
            for at, i, c in sorted(sats.get(it["k"], []), key=lambda q: (q[0], q[1])):  # merges() と同じ順で、来た側の何列目か
                sd = 1 if i > pos[it["k"]] else -1
                sat.append((sd, cnt[sd], 4 + len(c["n"]) * FSAT * 1.5))
                cnt[sd] += 1
            nodes.append({"kind": "item", "k": it["k"], "r": r, "fs": fs, "len": 4 + len(it["n"]) * fs * 1.5, "f": 1.0, "sat": sat})
        if (rimq or {}).get(s, len(mine) // 2) >= len(mine):
            nodes.append({"kind": "rim", "sec": s})
    n = len(nodes)
    theta = [0.0] * n

    def parts(nd, side, th):  # その側に出ている字の列：(合流先の列からの離れ px, 字の半分, 内側の端, 外側の端)
        out = [(0.0, nd["fs"] / 2, nd["r"], nd["r"] + nd["len"])]
        q = math.radians(th)
        ex = lambda f: f * (abs(math.cos(q)) + abs(math.sin(q))) / 2  # ボードの beside() と同じ
        qs = math.radians(th + math.degrees(K * math.log(650.0 / max(30.0, min(nd["r"], 650.0)))) - math.degrees(math.atan(K)))  # ねじったあとの列の向き
        exs = FSAT * (abs(math.cos(qs)) + abs(math.sin(qs))) / 2
        for sd, slot, ln in nd["sat"]:
            if sd == side:
                out.append((ex(nd["fs"]) + 5 + ex(FSAT) + slot * (2 * exs / cosp + 3), FSAT / 2, nd["r"], nd["r"] + ln))
        return out

    def asin_deg(x):
        return math.degrees(math.asin(min(0.95, x)))

    def need(j, k, tj, tk):
        A, B = nodes[j], nodes[k]
        if A["kind"] == "bound" and B["kind"] == "bound":
            return 0.0
        if A["kind"] == "rim" or B["kind"] == "rim":  # 縁の名前（20px、円に沿う）
            def half(nd, th):
                q = math.radians(th)
                return sum(g3.step_along(c, 20, -math.sin(q), math.cos(q)) for c in nd["sec"]) / 2
            if A["kind"] == "rim" and B["kind"] == "rim":
                return math.degrees((half(A, tj) + half(B, tk) + 12) / g7.RIM)
            R, X, th, tx = (A, B, tj, tk) if A["kind"] == "rim" else (B, A, tk, tj)
            if X["kind"] != "item" or X["r"] + X["len"] < g7.RIM - 16:
                return 0.0
            return math.degrees((half(R, th) + X["fs"] / 2 + 6) / g7.RIM) * X["f"]
        if A["kind"] != "item" or B["kind"] != "item":
            X, side, th = (B, -1, tk) if A["kind"] != "item" else (A, 1, tj)
            other = B if X is A else A
            if X["kind"] != "item":
                return 0.4
            best = 0.0
            for d, e, r0, r1 in parts(X, side, th):
                if other["kind"] == "ray":  # 段階の名前（13px・2〜4字）は輪ごとに光線の上
                    rr = [q for q in g7.RING[:-1] + [g7.RU] if r0 - 8 <= q <= r1 + 8]
                    if rr:
                        best = max(best, asin_deg((d + (e + 17 + PAD) / cosp) / max(min(rr), 60)))
                else:
                    best = max(best, asin_deg((d + (e * 0.5 + PAD) / cosp) / max(r0, 60)))
            return best * X["f"]
        # 字の列が半径で重ならなくても、同じ線の上には並べない（1本の名前に見えるため）
        best = asin_deg(((A["fs"] + B["fs"]) / 4 + PAD) / cosp / max(A["r"], B["r"], 60))
        for da, ea, a0, a1 in parts(A, 1, tj):
            for db, eb, b0, b1 in parts(B, -1, tk):
                if a1 < b0 or b1 < a0:
                    continue
                best = max(best, asin_deg((da + db + (ea + eb + PAD) / cosp) / max(a0, b0, 60)))
        return best * min(A["f"], B["f"])

    bidx = [i for i, nd in enumerate(nodes) if nd["kind"] == "bound"]
    WIN = 12
    total = 360.0
    for _ in range(8):
        ang0 = [-90.0 + t * 360.0 / total for t in theta]
        th = [0.0] * n
        for k in range(1, n):
            best = th[k - 1]
            for j in range(max(0, k - WIN), k):
                best = max(best, th[j] + need(j, k, ang0[j], ang0[k]))
            th[k] = best
        tot = th[n - 1]  # 1周：最後のほうと最初のほうの組
        for j in range(max(0, n - WIN), n):
            for k in range(0, min(WIN, n)):
                if j != k:
                    tot = max(tot, th[j] + need(j, k, ang0[j], ang0[k] + 360.0) - th[k])
        theta, total = th, tot
    scale = 360.0 / total
    angs = [-90.0 + t * scale for t in theta]
    sec, ang, ray, rima = {}, {}, 0.0, {}
    for i, nd in enumerate(nodes):
        if nd["kind"] == "bound":
            bi = bidx.index(i)
            sec[nd["sec"]] = (angs[i], angs[bidx[bi + 1]] if bi + 1 < len(bidx) else 270.0)
        elif nd["kind"] == "ray":
            ray = angs[i]
        elif nd["kind"] == "rim":
            rima[nd["sec"]] = angs[i]
        else:
            ang[nd["k"]] = angs[i]
    g7.SEC, g7.ANG, g7.STAGE_RAY, g7.RIMA = sec, ang, ray, rima
    g7.RLA = getattr(D, "URA_RLA", 156.0)  # 裏の輪の名前（いた人・イータ・SFC・世界）の角度。裏の字がいちばん動かずに済む所（tools/ura_shifts.py の RELAX=search）
    return total


# 縁の名前を置かない角度（表の向きで）：左上の凡例の端。表の凡例と、裏（鏡うつし）の凡例
RIM_KEEPOUT = [(203.0, 217.0), (303.0, 319.0)]


def relayout_all():
    """縁の名前が凡例にかかる時間帯は、名前を並びの中の別の場所へ動かして置き直す"""
    rimq = {}

    def clash():
        out = []
        for s in D.SECTORS:
            c = g7.RIMA[s] % 360.0
            q = math.radians(c)
            h = math.degrees(sum(g3.step_along(ch, 20, -math.sin(q), math.cos(q)) for ch in s) / 2 / g7.RIM)
            if any(c + h > a and c - h < b for a, b in RIM_KEEPOUT):
                out.append(s)
        return out

    total = relayout(rimq=rimq)
    for _ in range(6):
        bad = clash()
        if not bad:
            break
        s = bad[0]
        cnt = sum(1 for it in D.ITEMS if it["sec"] == s)
        base = cnt // 2
        best = None
        for q in sorted(range(cnt + 1), key=lambda x: abs(x - base)):
            rimq[s] = q
            total = relayout(rimq=rimq)
            nb = clash()
            if s not in nb:
                best = q
                break
        if best is None:
            rimq.pop(s, None)
            total = relayout(rimq=rimq)
            break
    return total


TIGHT = relayout_all()
print("layout: いちばん詰めて %.1f 度（360 まで）" % TIGHT)
STAGE = ["妄想", "問い", "決定", "試作", "実地", "本番"]


# ---------- 合流（統一させる層の一部：表の merge から両方のボードの並びを決める） ----------
def merges():
    out, byp = {}, {}
    n_ev = len(D.EVENTS)
    for i, it in enumerate(D.ITEMS):
        if "merge" not in it:
            continue
        pk, at = it["merge"]
        assert pk in IDX, pk
        par = D.ITEMS[IDX[pk]]
        assert "merge" not in par, "合流先がさらに合流するのは未対応"
        b = next(k for k, s in enumerate(it["s"]) if s is not None)
        assert b <= at, (it["k"], "生まれる前に合流している")
        assert par["s"][at] is not None, (it["k"], "合流先がまだ無い")
        assert all(it["s"][k] == it["s"][at] for k in range(at, n_ev)), (it["k"], "合流したあとに自分だけ段階が動いている")
        byp.setdefault(pk, []).append((at, i))
    for pk, lst in byp.items():
        lst.sort()
        pa = g7.ANG[pk]
        cnt = {1: 0, -1: 0}
        for k, (at, i) in enumerate(lst):
            # 来た側に付く（角度が大きい側＝+1）
            sd = 1 if math.sin(math.radians(g7.ANG[D.ITEMS[i]["k"]] - pa)) >= 0 else -1
            out[i] = {"into": IDX[pk], "at": at, "side": sd, "slot": cnt[sd], "k": k}
            cnt[sd] += 1
    return out


M = merges()

# ---------- 両方のボードで同じ時間の決まり ----------
TIME_JS = r"""
    var lin = (this.props.motion ?? '当日だけ動く') === '日付の間を直線で';
    // これから（日付未定）は、今日から先の帯いっぱいに一直線で動く
    var startOf = function (k) { return (lin || E[k].future) && k > 0 ? E[k - 1].day : E[k].day - 1; };
    var prog = function (k) { return cl((t - startOf(k)) / (E[k].day - startOf(k))); };
    // 合流する日に自分の動き（生まれる・段階が変わる）もあれば、その日の前6割で動いて、後ろ4割で合流する
    var split = function (it, k) { return !!it.m && it.m.at === k && (k === 0 || it.s[k] !== it.s[k - 1]); };
    var progOwn = function (it, k) { return split(it, k) ? cl(prog(k) / 0.6) : prog(k); };
    var progMerge = function (it) { if (!it.m) return 0; var p = prog(it.m.at); return split(it, it.m.at) ? cl((p - 0.6) / 0.4) : p; };
"""

# 日付・直近の動き・時間の帯・これから（ラベルだけボードごと）
LOG_JS = r"""
    var inFuture = t > TODAY + 1e-6;
    var day = Math.floor(Math.min(t, TODAY) + 1e-6);
    var dt = new Date(2026, 9, 7 + day);
    var dateStr = inFuture ? 'これから' : (dt.getMonth() + 1) + '/' + ('0' + dt.getDate()).slice(-2);
    var last = 0;
    for (var e = 0; e < NE; e++) { if (E[e].day <= t + 1e-6) last = e; }
    var ramping = -1;
    for (var e2 = 0; e2 < NE; e2++) { if (t > startOf(e2) + 1e-6 && t < E[e2].day - 1e-6) ramping = e2; }
    var caption;
    if (ramping >= 0) caption = (E[ramping].future ? '' : '→ ' + E[ramping].d + '：') + E[ramping].t;
    else if (t - E[last].day < 1) caption = E[last].t;
    else caption = E[last].d + ' から ' + Math.floor(t - E[last].day) + '日、動きなし';
    var k0 = ramping >= 0 ? ramping : last;
    var fut = !!E[k0].future;
    var born = [], moved = [], joined = [], touched = [];
    IT.forEach(function (it) {
      if (AX && it.x !== AX) return;
      var s = it.s[k0], before = k0 > 0 ? it.s[k0 - 1] : null;
      var al = s !== null && s !== undefined, was = before !== null && before !== undefined;
      var mj = !!it.m && it.m.at === k0;
      if (mj) joined.push(it.n + '→' + IT[it.m.into].n);
      if (al && !was) born.push(it.n);
      else if (al && was && s !== before && s !== 'u') moved.push(it.n + ' ' + D.stageName[before] + '→' + D.stageName[s]);
      else if (!mj && it.now.indexOf(k0) >= 0) touched.push(it.n);
    });
    var log = [];
    if (born.length) log.push({ k: '__BORN__', v: born.join('、') });
    if (moved.length) log.push({ k: fut ? '__MOVED_F__' : '__MOVED__', v: moved.join('、') });
    if (joined.length) log.push({ k: fut ? '合流させたい' : '大きい流れに合流した', v: joined.join('、') });
    if (touched.length) log.push({ k: fut ? '手を入れたい' : '手を入れた', v: touched.join('、') });
    // 時間の帯：日数はそのまま一直線。日の数字と月、今日、これから
    var TW = 780, PAD = 9, X = function (d) { return PAD + (TW - 2 * PAD) * d / END; };
    var ticks = E.map(function (ev, k) {
      var cnt = 0;
      IT.forEach(function (it) { if (it.now.indexOf(k) >= 0) cnt++; });
      var on = ev.future ? inFuture : Math.abs(t - ev.day) < 0.5;
      var lab = ev.future ? 'これから' : String(parseInt(ev.d.split('/')[1], 10));
      return {
        d: lab, x: X(ev.day).toFixed(1), h: ev.future ? 0 : 6 + cnt * 5, top: ev.future ? 40 : 40 - (6 + cnt * 5),
        w: ev.future ? 72 : 22, col: on ? '#FFFFFF' : '#8E8E8A', bar: on ? '#FFFFFF' : '#55585F', fw: on ? 600 : 500,
        go: function () { self.stop(); self.setT(ev.day); }
      };
    });
    var days = [];
    for (var dd2 = 0; dd2 <= TODAY; dd2++) { days.push({ x: X(dd2).toFixed(1) }); }
    // これから：合流したものは合流先の下に並べる。合流先ごとのまとまりを崩さずに3列へ分ける
    var kids = {};
    IT.forEach(function (it) { if (it.m && it.plan && !(AX && it.x !== AX)) (kids[it.m.into] = kids[it.m.into] || []).push(it); });
    var groups = [];
    IT.forEach(function (it, i) {
      if (it.m) return;
      var ks = kids[i] || [], mine = !(AX && it.x !== AX);
      if (!(mine && it.plan) && !ks.length) return;
      // 軸をひとつ選んでいて合流先がほかの軸のときは、合流先の名前だけ薄く出して、その下に並べる
      var gr = [{ n: it.n, p: mine ? (it.plan || '') : '', col: col[it.x], pad: 0, fs: 13 }];
      ks.forEach(function (c) { gr.push({ n: '└ ' + c.n, p: c.plan, col: col[c.x], pad: 16, fs: 12 }); });
      groups.push(gr);
    });
    var hOf = function (e) { return Math.ceil(Array.from(e.n + '　' + e.p).length * e.fs / (490 - e.pad)) * 19 + 8; };
    var totH = 0;
    groups.forEach(function (gr) { gr.h = gr.reduce(function (a, e) { return a + hOf(e); }, 0); totH += gr.h; });
    var cols3 = [[], [], []], ci = 0, accH = 0;
    groups.forEach(function (gr) {
      if (ci < 2 && accH > 0 && accH + gr.h / 2 > totH / 3 * (ci + 1)) ci++;
      gr.forEach(function (e) { cols3[ci].push(e); });
      accH += gr.h;
    });
    var plans = cols3[0].concat(cols3[1], cols3[2]);
"""

CONTROLS_JS = r"""
      tStr: t.toFixed(2), end: END, dateStr: dateStr, dateFs: inFuture ? 64 : 96, caption: caption,
      log: log, ticks: ticks, days: days, plans: plans, plansA: cols3[0], plansB: cols3[1], plansC: cols3[2],
      todayX: (X(TODAY) - 1).toFixed(1), futX: X(TODAY).toFixed(1), futW: (X(END) - X(TODAY)).toFixed(1),
      m11X: X(25).toFixed(1),
      playing: playing, notPlaying: !playing, playLabel: playing ? '止める' : '10/07から再生',
      prev: function () {
        self.stop(); var tg = 0;
        E.forEach(function (ev) { if (ev.day < t - 0.01) tg = ev.day; });
        self.setT(tg);
      },
      next: function () {
        self.stop(); var tg = END;
        for (var q = NE - 1; q >= 0; q--) { if (E[q].day > t + 0.01) tg = E[q].day; }
        self.setT(tg);
      },
      onRange: function (ev) { self.stop(); self.setT(parseFloat(ev.target.value) || 0); },
      togglePlay: function () {
        if (self._raf) { self.stop(); self.forceUpdate(); return; }
        var tt = t >= END - 0.01 ? 0 : t, lastTs = null, rate = END / 11;
        self.setT(tt);
        var loop = function (ts) {
          if (lastTs === null) lastTs = ts;
          tt = Math.min(END, tt + (ts - lastTs) / 1000 * rate);
          lastTs = ts;
          if (tt >= END) { self._raf = null; self.setT(END); return; }
          self._raf = requestAnimationFrame(loop);
          self.setT(tt);
        };
        self._raf = requestAnimationFrame(loop);
      },
      onWheel: function (ev) { self.stop(); self.setT(t + (ev.deltaY || 0) / 80); }"""

HEAD_JS = r"""class Component extends DCLogic {
  componentWillUnmount() { this.stop(); }
  stop() { if (this._raf) { cancelAnimationFrame(this._raf); this._raf = null; } }
  data() { return __DATA__; }
  clamp01(x) { return x <= 0 ? 0 : (x >= 1 ? 1 : x); }
  setT(t) { var E = this.data().end; this.setState({ t: Math.max(0, Math.min(E, t)) }); }
"""

COLORS_JS = r"""
    var col = {
      kabe: this.props.kabe ?? '#FF8A3D', hako: this.props.hako ?? '#3FD0A0',
      yume: this.props.yume ?? '#A98BFF', gu: '#A6A8AD', none: '#A6A8AD'
    };
    // 三つの軸（12/08 本人）：ひとつを選ぶと、ほかの軸の件を薄くする。キャンバスでは名前、ウェブ版では kabe/hako/yume で来る
    var AXK = { 'システム制約開発': 'kabe', 'ロール/ルール開発': 'hako', 'アートダイレクト': 'yume', kabe: 'kabe', hako: 'hako', yume: 'yume' };
    var AX = AXK[this.props.axis] || '';
    var dimOf = function (x) { return AX && x !== AX ? 0.1 : 1; };
    // 細かさ（12/08 本人「ズームしたら細かく出てくるように」）：0 引き＝短い名前・核だけ／1 中＝名前を全部／2 寄り＝全部。ウェブ版はズームで決まる
    var LVK = { '引き': 0, '中': 1, '寄り（全部）': 2 }, LV = LVK[this.props.detail];
    if (LV === undefined) { LV = parseInt(this.props.detail, 10); if (isNaN(LV)) LV = 2; }
    var cl = this.clamp01;
"""

# ===================== B' =====================
B_JS = HEAD_JS + r"""  // 字を中心からの光線に沿って並べる（読む向きにそろえる）。返す並びは語の中の字の順
  needle(word, angDeg, r0, fs, dirDeg) {
    var a = angDeg * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a);
    var chars = Array.from(word), L = chars.length;
    var da = (dirDeg === undefined ? angDeg : dirDeg) * Math.PI / 180, dx = Math.cos(da), dy = Math.sin(da);
    var fwd = Math.abs(dx) > Math.abs(dy) ? dx > 0 : dy > 0;
    var out = new Array(L), acc = r0 + 4;
    for (var q = 0; q < L; q++) {
      var i = fwd ? q : L - 1 - q, c = chars[i], w = fs, h = fs;
      if (c === ' ') { w = 0.35 * fs; h = 0.35 * fs; } else if (c.charCodeAt(0) < 128) { w = 0.62 * fs; h = 0.8 * fs; }
      var cand = [];
      if (Math.abs(ux) > 1e-6) cand.push(w / Math.abs(ux));
      if (Math.abs(uy) > 1e-6) cand.push(h / Math.abs(uy));
      var s = Math.min.apply(null, cand) + 0.06 * fs;
      var d = acc + s / 2;
      out[i] = { c: c, x: ux * d, y: uy * d };
      acc += s;
    }
    return out;
  }
  // 字を輪に沿って並べる（字は立てたまま、読む向きにそろえる）。中心は (840, 780)
  arcText(word, thetaDeg, R, fs) {
    var th = thetaDeg * Math.PI / 180, tx = -Math.sin(th), ty = Math.cos(th);
    var fwd = Math.abs(tx) > Math.abs(ty) ? tx > 0 : ty > 0;
    var seq = Array.from(word); if (!fwd) seq.reverse();
    var steps = seq.map(function (c) {
      var w = fs, h = fs;
      if (c === ' ') { w = 0.35 * fs; h = 0.35 * fs; } else if (c.charCodeAt(0) < 128) { w = 0.62 * fs; h = 0.8 * fs; }
      var cand = [];
      if (Math.abs(tx) > 1e-6) cand.push(w / Math.abs(tx));
      if (Math.abs(ty) > 1e-6) cand.push(h / Math.abs(ty));
      return Math.min.apply(null, cand) + 0.06 * fs;
    });
    var total = steps.reduce(function (p, q) { return p + q; }, 0), acc = -total / 2;
    return seq.map(function (c, i) {
      var a = th + (acc + steps[i] / 2) / R; acc += steps[i];
      return { c: c, x: (840 + R * Math.cos(a)).toFixed(1), y: (780 + R * Math.sin(a)).toFixed(1) };
    });
  }
  renderVals() {
    var self = this;
    var D = this.data();
    var E = D.events, END = D.end, TODAY = D.today, NE = E.length, IT = D.items;
    var st = this.state || {};
    var t = typeof st.t === 'number' ? st.t : TODAY;
    var playing = !!this._raf;
    var side = st.side === 'ura' ? 'ura' : 'omote';
""" + COLORS_JS + r"""
    var CX = 840, CY = 780, RING = [340, 300, 255, 205, 130, 30], RU = 380, OUT = RU + 110, FS = [28, 24, 17], FSAT = 13;
    var rOf = function (s) { return s === 'u' ? RU : RING[s]; };
    // ねじり：銀河のように、中心へ行くほど角度を回す（縁 R0 で 0）。K＝半径が e 分の1 になるごとに回る rad
    var kp = parseFloat(this.props.twist), K = isNaN(kp) ? D.twist : kp, R0 = 650, PITCH = Math.atan(K) * 180 / Math.PI;
    var twd = function (r) { return K * Math.log(R0 / Math.max(30, Math.min(r, R0))) * 180 / Math.PI; };
    var pt0 = function (a, r) { var q = a * Math.PI / 180; return [CX + Math.cos(q) * r, CY + Math.sin(q) * r]; };
    var pt = function (a, r) { return pt0(a + twd(r), r); };
    var W = function (p) {  // ねじる前の点を、ねじった場所へ
      var dx = p[0] - CX, dy = p[1] - CY, r = Math.sqrt(dx * dx + dy * dy), q = Math.atan2(dy, dx) + twd(r) * Math.PI / 180;
      return [CX + Math.cos(q) * r, CY + Math.sin(q) * r];
    };
    // ねじったあと、字の列が向く方角（読む向きを決めるのに使う）
    var dirOf = function (a, r0, word, fs) { return a + twd(r0 + Array.from(word).length * fs * 0.55) - PITCH; };
""" + TIME_JS + r"""
    var lineOf = function (p0, p1, c, op) {
      var dx = p1[0] - p0[0], dy = p1[1] - p0[1];
      return { x: p0[0].toFixed(1), y: p0[1].toFixed(1), len: Math.sqrt(dx * dx + dy * dy).toFixed(1), rot: (Math.atan2(dy, dx) * 180 / Math.PI).toFixed(2), col: c, op: op.toFixed(2) };
    };
    var segOf = function (a, r0, r1, c, op) { return lineOf(pt(a, r0), pt(a, r1), c, op); };
    var glowOf = function (g) { return g > 0.02 ? '0 0 10px rgba(255,255,255,' + (0.55 * g).toFixed(2) + '), 0 0 26px rgba(255,255,255,' + (0.22 * g).toFixed(2) + ')' : 'none'; };
    // 1周目：それぞれ自分だけの動き
    var S = IT.map(function (it) {
      var b = -1;
      for (var k = 0; k < NE; k++) { if (it.s[k] !== null && it.s[k] !== undefined) { b = k; break; } }
      var o = { a: it.a, alive: 0, r: OUT, unknown: false, c: col[it.x], g: 0, trails: [], segs: [] };
      if (b >= 0) {
        o.unknown = it.s[b] === 'u';
        o.alive = progOwn(it, b);
        o.r = OUT + (rOf(it.s[b]) - OUT) * o.alive;
        if (o.alive >= 1) {
          for (var k2 = b + 1; k2 < NE; k2++) {
            if (it.m && k2 > it.m.at) break;
            var sp = it.s[k2 - 1], sk = it.s[k2];
            if (sk === sp || sk === 'u' || sp === 'u') continue;
            var f = progOwn(it, k2);
            if (f <= 0) break;
            var rp = rOf(sp), rn = rp + (rOf(sk) - rp) * f;
            o.trails.push(pt(it.a, rp));
            o.segs.push(segOf(it.a, rp, rn, o.c, (E[k2].future ? 0.55 : 0.7) * dimOf(it.x)));
            o.r = rn;
            if (f < 1) break;
          }
        }
      }
      it.now.forEach(function (k) {
        var dd = E[k].day, v;
        if (E[k].future) v = 0.85 * prog(k);
        else v = t <= dd ? cl(t - (dd - 1)) : 1 - cl((t - dd) / 3);
        if (v > o.g) o.g = v;
      });
      o.fs = FS[it.t];
      o.dm = dimOf(it.x);
      if (o.dm < 1) o.g = 0;
      o.op = o.alive * (o.unknown ? 0.45 : 0.55 + 0.45 * o.g) * o.dm;
      return o;
    });
    // 合流先の字の脇：同じ向きに並んで走る列。どちら側の何列目かは表で決めてある（来た側に付く）
    var ext = function (fs, a) { var q = a * Math.PI / 180; return fs * (Math.abs(Math.cos(q)) + Math.abs(Math.sin(q))) / 2; };
    var beside = function (m, P) {
      // 2列目から先の間は、ねじったあとの向きで測る（ねじると列の間が詰まり、斜めの列は字の角がぶつかるため。12/01）
      var as = P.a + twd(P.r) - PITCH, cp = Math.cos(PITCH * Math.PI / 180);
      var d = ext(P.fs, P.a) + 5 + ext(FSAT, P.a) + m.slot * (2 * ext(FSAT, as) / cp + 3), q = P.a * Math.PI / 180;
      return [-Math.sin(q) * m.side * d, Math.cos(q) * m.side * d];
    };
    // 2周目：合流したものは合流先について動く
    var chars = [], tips = [], trails = [], segs = [], ghosts = [], gsegs = [], tribs = [];
    IT.forEach(function (it, i) {
      var o = S[i], f = progMerge(it), P = it.m ? S[it.m.into] : null, keep = 1 - f;
      var fw = it.t === 0 ? 900 : 700, gl = glowOf(o.g);
      o.trails.forEach(function (p) { trails.push({ x: p[0].toFixed(1), y: p[1].toFixed(1), col: o.c, op: (keep * o.dm).toFixed(2) }); });
      o.segs.forEach(function (sg) { sg.op = (parseFloat(sg.op) * keep).toFixed(2); segs.push(sg); });
      var nm = LV === 0 && it.sn ? it.sn : it.n, hideNm = LV === 0 && (it.t === 2 || (!!P && f >= 1));
      var own = hideNm ? [] : self.needle(nm, it.a, o.r, o.fs, dirOf(it.a, o.r, nm, o.fs)), tipOwn = pt(it.a, o.r);
      if (P && f > 0) {
        var nv = beside(it.m, P), sat = self.needle(nm, P.a, P.r, FSAT, dirOf(P.a, P.r, nm, FSAT));
        var fsx = o.fs + (FSAT - o.fs) * f;
        var opS = P.alive * (P.unknown ? 0.42 : 0.5 + 0.45 * o.g) * o.dm;
        var op = o.op + (opS - o.op) * f;
        own.forEach(function (p, j) {
          var s = sat[j];
          var wp = W([CX + p.x + (s.x + nv[0] - p.x) * f, CY + p.y + (s.y + nv[1] - p.y) * f]);
          chars.push({ c: p.c, w: i, x: wp[0].toFixed(1), y: wp[1].toFixed(1), fs: fsx.toFixed(1), col: o.c, op: op.toFixed(3), glow: gl, fw: fw });
        });
        // 来た道：動いている間だけ、元の場所から合流先の脇の付け根まで薄く引く（合流し終えたら消える）
        var pa = pt0(P.a, P.r), anc = W([pa[0] + nv[0], pa[1] + nv[1]]), trOp = 0.5 * Math.sin(Math.PI * f) * o.alive * o.dm;
        if (trOp > 0.01) tribs.push(lineOf(tipOwn, [tipOwn[0] + (anc[0] - tipOwn[0]) * f, tipOwn[1] + (anc[1] - tipOwn[1]) * f], o.c, trOp));
      } else {
        own.forEach(function (p) {
          var wq = W([CX + p.x, CY + p.y]);
          chars.push({ c: p.c, w: i, x: wq[0].toFixed(1), y: wq[1].toFixed(1), fs: o.fs, col: o.c, op: o.op.toFixed(3), glow: gl, fw: fw });
        });
      }
      tips.push({ x: tipOwn[0].toFixed(1), y: tipOwn[1].toFixed(1), bg: o.g >= 0.5 ? '#FFFFFF' : o.c, op: (o.alive * (o.unknown ? 0.45 : 1) * keep * o.dm).toFixed(3), cls: o.g >= 0.5 && keep > 0.5 ? 'now-ring' : '' });
      // 次に行きたい所を点線の○で（これから合流するものは、合流先の脇に）
      if (o.alive >= 1 && t > TODAY - 1 && t < E[NE - 1].day) {
        var fade = Math.min(cl(t - (TODAY - 1)), 1 - prog(NE - 1)) * o.dm;
        if (it.m && E[it.m.at].future) {
          var rP = rOf(IT[it.m.into].s[NE - 1]), nv2 = beside(it.m, P), pp = pt0(P.a, rP), gq = W([pp[0] + nv2[0], pp[1] + nv2[1]]);
          ghosts.push({ x: gq[0].toFixed(1), y: gq[1].toFixed(1), col: o.c, op: (0.95 * fade).toFixed(2) });
          gsegs.push(lineOf(tipOwn, gq, o.c, 0.45 * fade));
        } else if (!it.m) {
          var sNow = it.s[NE - 2], sPlan = it.s[NE - 1];
          if (sNow !== null && sNow !== undefined && sNow !== 'u' && sPlan !== sNow) {
            var gp = pt(it.a, rOf(sPlan));
            ghosts.push({ x: gp[0].toFixed(1), y: gp[1].toFixed(1), col: o.c, op: (0.95 * fade).toFixed(2) });
            gsegs.push(segOf(it.a, o.r, rOf(sPlan), o.c, 0.45 * fade));
          }
        }
      }
    });
    // 外形（いまの先端を結ぶ線）：合流したものの頂点は、両どなりを結ぶ線の上へ平らにならす
    var vr = S.map(function (o) { return Math.min(o.alive > 0 ? o.r : RU, RU); });
    var base = [];
    IT.forEach(function (it, i) { if (!it.m) base.push({ a: it.a, r: vr[i] }); });
    base.sort(function (p, q) { return p.a - q.a; });
    var between = function (a) {
      var n = base.length;
      for (var j = 0; j < n; j++) {
        var p = base[j], q = base[(j + 1) % n], qa = q.a + (j + 1 === n ? 360 : 0), aa = a < p.a ? a + 360 : a;
        if (aa >= p.a && aa <= qa) return p.r + (q.r - p.r) * (aa - p.a) / (qa - p.a);
      }
      return RU;
    };
    var verts = IT.map(function (it, i) {
      var r = vr[i];
      if (it.m) r += (between(it.a) - r) * progMerge(it);
      return { a: it.a, r: r };
    });
    verts.sort(function (p, q) { return p.a - q.a; });
    var PP = verts.map(function (v) { return pt(v.a, v.r); });
    var n = PP.length, f2 = function (p) { return p[0].toFixed(1) + ' ' + p[1].toFixed(1); };
    var shapeD = 'M ' + f2(PP[0]);
    for (var i2 = 0; i2 < n; i2++) {
      var a0 = PP[(i2 - 1 + n) % n], a1 = PP[i2], a2 = PP[(i2 + 1) % n], a3 = PP[(i2 + 2) % n];
      shapeD += ' C ' + f2([a1[0] + (a2[0] - a0[0]) / 6, a1[1] + (a2[1] - a0[1]) / 6]) + ' ' + f2([a2[0] - (a3[0] - a1[0]) / 6, a2[1] - (a3[1] - a1[1]) / 6]) + ' ' + f2(a2);
    }
    shapeD += ' Z';
""" + LOG_JS.replace("__BORN__", "生まれた").replace("__MOVED_F__", "進めたい").replace("__MOVED__", "進んだ") + r"""
    // 時間帯の境目（渦の腕）。裏は鏡うつしなので逆に巻く
    var arm = function (a0, sign) {
      var d = '';
      for (var r = 34; r <= 628; r += 18) { var p = pt0(a0 + sign * twd(r), r); d += (r === 34 ? 'M ' : ' L ') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }
      var pe = pt0(a0 + sign * twd(628), 628);
      return d + ' L ' + pe[0].toFixed(1) + ' ' + pe[1].toFixed(1) + ' ';
    };
    var armsD = D.secs.map(function (a0) { return arm(a0, 1); }).join('');
    var armsUraD = D.secs.map(function (a0) { return arm(180 - a0, -1); }).join('');
    var arcOf = function (u, sign) {
      var c = col[u.col] || u.col;
      return self.arcText(u.txt, u.a + sign * twd(u.R), u.R, u.fs).map(function (g) { return { c: g.c, x: g.x, y: g.y, fs: u.fs, col: c, fw: u.fw, op: u.op }; });
    };
    var cat = function (list, sign) { var out = []; list.forEach(function (u) { arcOf(u, sign).forEach(function (g) { out.push(g); }); }); return out; };
    var stageChars = cat(D.stages, 1), uraChars = cat(D.ura, -1), uraNames = cat(D.uraNames, -1);
    return {
      kabe: col.kabe, hako: col.hako, yume: col.yume, gu: col.gu,
      armsD: armsD, armsUraD: armsUraD, stageChars: stageChars, uraChars: uraChars, uraNames: uraNames,
      flipDeg: side === 'ura' ? 180 : 0, omotePE: side === 'ura' ? 'none' : 'auto', uraPE: side === 'ura' ? 'auto' : 'none',
      isOmote: side !== 'ura', isUra: side === 'ura',
      omoteBtn: side !== 'ura' ? '#ECECEA' : '#8E8E8A', uraBtn: side === 'ura' ? '#ECECEA' : '#8E8E8A',
      omoteBd: side !== 'ura' ? '#ECECEA' : '#34373E', uraBd: side === 'ura' ? '#ECECEA' : '#34373E',
      toUra: function () { self.setState({ side: 'ura' }); },
      toOmote: function () { self.setState({ side: 'omote' }); },
      chars: chars, tips: tips, trails: trails, segs: segs, shapeD: shapeD, ghosts: ghosts, gsegs: gsegs, tribs: tribs,
      logHead: fut ? 'これからやりたいこと（段階が動くもの）' : E[k0].d + ' の動き',""" + CONTROLS_JS + r"""
    };
  }
}"""


def b_data():
    items = []
    for i, it in enumerate(D.ITEMS):
        d = {"n": it["n"], "sn": D.SHORT.get(it["k"]), "a": round(g7.ANG[it["k"]], 2), "t": it["t"], "x": it["x"], "s": it["s"], "now": it["now"], "plan": it.get("plan")}
        if i in M:
            d["m"] = M[i]
        items.append(d)
    stages = [{"txt": n, "a": round(g7.STAGE_RAY, 2), "R": r, "fs": 13, "col": "#7A7D83", "fw": 400, "op": 1} for n, r in g7.STAGE_LABELS]
    return {"end": D.END, "today": D.TODAY, "events": D.EVENTS, "stageName": STAGE, "items": items, "twist": D.TWIST,
            "secs": [round(g7.SEC[s][0], 2) for s in D.SECTORS], "stages": stages, "ura": g7.ura_entries(), "uraNames": g7.ura_names()}


TRIB_LAYER = ('<sc-for list="{{tribs}}" as="tb" hint-placeholder-count="5"><span style="position: absolute; left: 0px; top: 0px; width: {{tb.len}}px; height: 0px; '
              'border-top: 1px solid {{tb.col}}; opacity: {{tb.op}}; transform-origin: 0 0; transform: translate({{tb.x}}px, {{tb.y}}px) rotate({{tb.rot}}deg); pointer-events: none"></span></sc-for>\n')
PLAN_OLD = '<span style="font-size: 12px; line-height: 16px; color: #C9C9C5"><b style="color: {{pl.col}}">{{pl.n}}</b>　{{pl.p}}</span>'
PLAN_NEW = '<span style="padding-left: {{pl.pad}}px; font-size: {{pl.fs}}px; line-height: 16px; color: #C9C9C5"><b style="color: {{pl.col}}">{{pl.n}}</b>　{{pl.p}}</span>'
def plans_footer(top):
    col = lambda k: ('<div style="flex: 1 1 0px; display: flex; flex-direction: column; gap: 8px">'
                     f'<sc-for list="{{{{plans{k}}}}}" as="pl" hint-placeholder-count="6"><span style="padding-left: {{{{pl.pad}}}}px; font-size: {{{{pl.fs}}}}px; line-height: 19px; color: #C9C9C5">'
                     '<b style="color: {{pl.col}}">{{pl.n}}</b>　{{pl.p}}</span></sc-for></div>')
    return (f'<div data-part="plans" style="position: absolute; left: 64px; top: {top}px; width: 1592px; pointer-events: none">'
            '<div style="display: flex; align-items: baseline; gap: 14px; border-top: 1px solid #2A2C31; padding-top: 14px; margin-bottom: 14px">'
            '<span style="font-size: 20px; line-height: 24px; font-weight: 900; color: #ECECEA">これから</span>'
            '<span style="font-size: 12px; line-height: 16px; color: #A3A3A0">会話から拾ったやりたいこと。' + D.HONBAN + '。順番は未定。└ ＝合流したもの（合流先の下に並ぶ）</span></div>'
            '<div style="display: flex; gap: 40px; align-items: flex-start">' + col("A") + col("B") + col("C") + '</div>'
            '<span data-part="plans-end" style="display: none"></span></div>')


PLANS_RE = re.compile(r'<div (?:data-lod="\d" )?data-part="plans"[\s\S]*?<span data-part="plans-end" style="display: none"></span></div>')


def swap_plans(s, old_prefix, top):
    """右上の「これから」（古い形）か、前に作った下の「これから」を、いまの形に入れ替える"""
    if PLANS_RE.search(s):
        return PLANS_RE.sub(lambda _m: plans_footer(top), s, count=1)
    i = s.index(old_prefix)
    j = s.index("</sc-for></div>", i) + len("</sc-for></div>")
    return s[:i] + plans_footer(top) + s[j:]


B_LEGEND = ('<span style="display: flex; flex-direction: column; gap: 1px; color: #ECECEA">'
            '<span style="font-size: 17px; line-height: 20px; font-weight: 700">大きい流れ</span>'
            '<span style="font-size: 12px; line-height: 15px; font-weight: 700; opacity: 0.7">合流したもの＝もう単独では動かない</span></span>')


B_H, V_H = 2280, 2250  # 動きの一覧と、下の「これから」（11/15 で 30 行）が切れない高さ
B_FT, V_FT = 1800, 1770  # 下の「これから」の上端


# 細かさで出し分ける静かな字（ウェブ版がボードに lod0〜2 の印を付け、data-lod より細かい段では隠す）
def lod(s, sub, n):
    if sub.startswith("<") and sub not in s:  # 前に作ったときにもう印が付いている（V は自分のファイルを読み直して作るため）
        tag = sub.split(" ", 1)[0]
        assert sub.replace(tag + " ", f'{tag} data-lod="{n}" ', 1) in s, sub
        return s
    assert sub in s, sub
    i = s.index(sub)
    st = i if sub.startswith("<") else s.rindex("<", 0, i)
    assert s[st + 1] != "/", sub  # 字の前に子の要素があるときは、開くタグから書く
    end = s.index(">", st)
    if "data-lod=" in s[st:end]:
        return s
    sp = s.index(" ", st)
    return s[:sp] + f' data-lod="{n}"' + s[sp:]


LOD_B = [
    ('<span style="font-size: 17px; line-height: 25px; font-weight: 700">{{caption}}</span>', 1),
    ("1日ずつ一直線。今日より先は", 2),
    ('<div style="flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 10px; padding-top: 8px">', 1),
    ("中心に近いほど仕上がり　中心を抜けると裏へ", 1),
    ("光る＝その日に手を入れた", 1),
    ('<span style="display: flex; align-items: center; gap: 8px; font-size: 15px; line-height: 20px; font-weight: 700; color: #ECECEA"><span style="flex: none; width: 14px; height: 14px; box-sizing: border-box; border-radius: 7px; border: 1.5px dashed #ECECEA"></span>点線の○＝これから行きたい段階', 1),
    ('<span style="display: flex; flex-direction: column; gap: 1px; color: #ECECEA"><span style="font-size: 17px; line-height: 20px; font-weight: 700">大きい流れ', 1),
    ("真裏にあるもの", 2),
    ("最初の回は多くても50人ほど", 2),
    ("transform: scaleX(-1); opacity: 0.16; pointer-events: none", 2),
    ("transform: scaleX(-1); opacity: 0.13; pointer-events: none", 2),
    ("中心から外へ＝届いた範囲", 1),
    ("うっすら反転した字＝表で準備しているもの", 2),
    ("中心（本番の夜）と縁（世界＝次の妄想）は", 2),
    ('<div data-part="plans"', 2),
]
LOD_V = [
    ('<span style="font-size: 17px; line-height: 25px; font-weight: 700">{{caption}}</span>', 1),
    ("1日ずつ一直線。今日より先は", 2),
    ('<div style="flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 10px; padding-top: 8px">', 1),
    ("旗の高さ＝どこまで形になったか", 1),
    ("{{gr.small}}", 1),
    ('<div data-part="plans"', 2),
]


def build_b():
    g7.H = B_H
    g7.JS = B_JS
    g7.js_data = b_data
    g7.build()  # 枠・裏・帯は前と同じものを作る
    p = os.path.join(PROJ, CLOCK_FILE)
    s = open(p, encoding="utf-8").read()
    rep = [
        ("border: 1.5px solid {{tr.col}}; transform:", "border: 1.5px solid {{tr.col}}; opacity: {{tr.op}}; transform:"),
        ('<sc-for list="{{trails}}"', TRIB_LAYER + '<sc-for list="{{trails}}"'),
        (PLAN_OLD, PLAN_NEW),
        ("点線の○＝これから行きたい段階</span>", "点線の○＝これから行きたい段階</span>" + B_LEGEND),
        ("準備しているもの（11/06）", "準備しているもの（" + [e for e in D.EVENTS if not e.get("future")][-1]["d"] + "）"),
    ]
    for a, b in rep:
        assert s.count(a) == 1, a[:60]
        s = s.replace(a, b)
    s = swap_plans(s, '<div style="position: absolute; left: 1366px; top: 112px; width: 300px;', B_FT)
    for sub, n in LOD_B:
        s = lod(s, sub, n)
    open(p, "w", encoding="utf-8").write(s)
    print(CLOCK_FILE, len(s))


# ===================== V =====================
V_JS = HEAD_JS + r"""  renderVals() {
    var self = this;
    var D = this.data();
    var E = D.events, END = D.end, TODAY = D.today, NE = E.length, IT = D.items;
    var st = this.state || {};
    var t = typeof st.t === 'number' ? st.t : TODAY;
    var rot = typeof st.rot === 'number' ? st.rot : 332;
    var dim = typeof st.dim === 'number' ? st.dim : 70;
    var playing = !!this._raf;
""" + COLORS_JS + TIME_JS + r"""
    var CX = 860, CY = 820, SC = 360;
    var phi = rot * Math.PI / 180, el = (90 - dim * 0.68) * Math.PI / 180;
    var cp = Math.cos(phi), sp = Math.sin(phi), se = Math.sin(el), ce = Math.cos(el);
    var proj = function (gx, gy, z) { var x = gx * SC, y = gy * SC; return [CX + x * cp - y * sp, CY + (x * sp + y * cp) * se - (z || 0) * ce]; };
    var vec = function (dx, dy) { return [dx * cp - dy * sp, (dx * sp + dy * cp) * se]; };
    var f = function (p) { return p[0].toFixed(1) + ' ' + p[1].toFixed(1); };
    var corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (c) { return proj(c[0], c[1], 0); });
    var borderD = 'M ' + corners.map(f).join(' L ') + ' Z';
    var gridD = '';
    [-0.5, 0.5].forEach(function (v) {
      gridD += 'M ' + f(proj(v, -1, 0)) + ' L ' + f(proj(v, 1, 0)) + ' ';
      gridD += 'M ' + f(proj(-1, v, 0)) + ' L ' + f(proj(1, v, 0)) + ' ';
    });
    var crossD = 'M ' + f(proj(-1.08, 0, 0)) + ' L ' + f(proj(1.08, 0, 0)) + ' M ' + f(proj(0, -1.08, 0)) + ' L ' + f(proj(0, 1.08, 0));
    var ground = D.poles.map(function (p) {
      var u = vec(p.ex, p.ey), dx = p.ex, dy = p.ey;
      if (u[0] < -0.02 || (Math.abs(u[0]) <= 0.02 && u[1] < 0)) { dx = -dx; dy = -dy; u = vec(dx, dy); }
      var v = vec(-dy, dx), c = proj(p.gx, p.gy, 0);
      return { big: p.big, small: p.small, col: col[p.k],
        tf: 'translate(' + c[0].toFixed(1) + 'px, ' + c[1].toFixed(1) + 'px) matrix(' + u[0].toFixed(4) + ', ' + u[1].toFixed(4) + ', ' + v[0].toFixed(4) + ', ' + v[1].toFixed(4) + ', 0, 0) translate(-50%, -50%)' };
    });
    var HB = 26, HS = 46, DROP = function (k) { return (22 + 17 * k) / ce; };
    // 1周目：それぞれ自分だけの動き
    var OS = IT.map(function (it) {
      var b = -1;
      for (var k = 0; k < NE; k++) { if (it.s[k] !== null && it.s[k] !== undefined) { b = k; break; } }
      var o = { alive: 0, sv: 0, unknown: false, c: col[it.x], g: 0, marks: [] };
      if (b >= 0) {
        o.unknown = it.s[b] === 'u';
        o.alive = progOwn(it, b);
        o.sv = o.unknown ? 0 : it.s[b];
        if (o.alive >= 1 && !o.unknown) {
          for (var k2 = b + 1; k2 < NE; k2++) {
            if (it.m && k2 > it.m.at) break;
            var s0 = it.s[k2 - 1], s1 = it.s[k2];
            if (s1 === s0) continue;
            var fr = progOwn(it, k2);
            if (fr <= 0) break;
            o.marks.push(s0);
            o.sv = s0 + (s1 - s0) * fr;
            if (fr < 1) break;
          }
        }
      }
      it.now.forEach(function (k) {
        var dd = E[k].day, v;
        if (E[k].future) v = 0.85 * prog(k);
        else v = t <= dd ? cl(t - (dd - 1)) : 1 - cl((t - dd) / 3);
        if (v > o.g) o.g = v;
      });
      o.h = o.alive * (HB + HS * o.sv);
      o.dm = dimOf(it.x);
      if (o.dm < 1) o.g = 0;
      o.op = o.alive * (o.unknown ? 0.5 : 0.62 + 0.38 * o.g) * o.dm;
      return o;
    });
    // 2周目：合流したものは合流先の竿まで歩いていき、旗の下に小さい旗として下がる
    var poles = [], flags = [], dots = [], marks = [], ghosts = [];
    IT.forEach(function (it, i) {
      var o = OS[i], fm = progMerge(it), P = it.m ? OS[it.m.into] : null, Pi = it.m ? IT[it.m.into] : null, keep = 1 - fm;
      var gx = it.g[0], gy = it.g[1], h = o.h, fs = 20, lh = 24, fw = 900, op = o.op;
      if (P && fm > 0) {
        gx += (Pi.g[0] - gx) * fm; gy += (Pi.g[1] - gy) * fm;
        h += (P.h - DROP(it.m.k) - h) * fm;
        fs = 20 - 7 * fm; lh = 24 - 7 * fm; fw = fm >= 0.5 ? 700 : 900;
        op += (P.alive * (P.unknown ? 0.45 : 0.55 + 0.38 * o.g) * o.dm - op) * fm;
      }
      var gp = proj(gx, gy, 0), tp = proj(gx, gy, h);
      var z = Math.round(gp[1]);
      o.marks.forEach(function (s0) {
        var mp = proj(gx, gy, HB + HS * s0);
        marks.push({ x: mp[0].toFixed(1), y: mp[1].toFixed(1), col: o.c, op: (keep * o.dm).toFixed(2) });
      });
      // 次に行きたい高さ（点線の○）。これから合流するものは、合流先の竿の下がる位置に
      if (o.alive >= 1 && t > TODAY - 1 && t < E[NE - 1].day) {
        var fade = Math.min(cl(t - (TODAY - 1)), 1 - prog(NE - 1)) * o.dm;
        if (it.m && E[it.m.at].future) {
          var sP = Pi.s[NE - 1], gq = proj(Pi.g[0], Pi.g[1], HB + HS * (sP === 'u' ? 0 : sP) - DROP(it.m.k));
          ghosts.push({ x: (gq[0] + 5).toFixed(1), y: gq[1].toFixed(1), col: o.c, op: (0.95 * fade).toFixed(2) });
        } else if (!it.m) {
          var sNow = it.s[NE - 2], sPlan = it.s[NE - 1];
          if (sNow !== null && sNow !== undefined && sNow !== 'u' && sPlan !== sNow) {
            var gq2 = proj(it.g[0], it.g[1], HB + HS * sPlan);
            ghosts.push({ x: gq2[0].toFixed(1), y: gq2[1].toFixed(1), col: o.c, op: (0.95 * fade).toFixed(2) });
          }
        }
      }
      poles.push({ x: (gp[0] - 1).toFixed(1), y: gp[1].toFixed(1), h: (Math.max(0, h) * ce).toFixed(1), col: o.g >= 0.5 ? '#FFFFFF' : o.c, op: (op * keep).toFixed(3), z: z, dash: o.unknown ? 'dashed' : 'solid' });
      dots.push({ x: gp[0].toFixed(1), y: gp[1].toFixed(1), w: 10, hh: Math.max(2, 10 * se).toFixed(1), col: o.c, op: (o.alive * 0.9 * keep * o.dm).toFixed(3) });
      flags.push({
        n: LV === 0 && (it.t === 2 || (!!P && fm >= 1)) ? '' : (LV === 0 && it.sn ? it.sn : it.n) + (o.unknown ? (LV === 0 ? '？' : '（段階不明）') : ''), w: i, x: (tp[0] + 5).toFixed(1), y: tp[1].toFixed(1), col: o.c, op: op.toFixed(3), z: z + 1,
        fs: fs.toFixed(1), lh: lh.toFixed(1), fw: fw,
        glow: o.g > 0.02 ? '0 0 10px rgba(255,255,255,' + (0.6 * o.g).toFixed(2) + '), 0 0 24px rgba(255,255,255,' + (0.25 * o.g).toFixed(2) + '), 0 0 3px #101114' : '0 0 3px #101114, 0 0 8px #101114',
        cls: o.g >= 0.5 ? 'now-ring' : ''
      });
    });
    var rp = proj(-1.12, 1.12, 0);
    var ruler = D.stageName.map(function (nm, k) { var p = proj(-1.12, 1.12, HB + HS * k); return { n: nm, x: p[0].toFixed(1), y: p[1].toFixed(1) }; });
    var rulerH = ((HB + HS * 5) * ce).toFixed(1);
""" + LOG_JS.replace("__BORN__", "旗が立った").replace("__MOVED_F__", "上げたい").replace("__MOVED__", "旗が上がった") + r"""
    return {
      kabe: col.kabe, hako: col.hako, yume: col.yume, gu: col.gu,
      borderD: borderD, gridD: gridD, crossD: crossD, ground: ground,
      poles: poles, flags: flags, dots: dots, marks: marks, ghosts: ghosts,
      ruler: ruler, rulerX: (rp[0] - 1).toFixed(1), rulerY: rp[1].toFixed(1), rulerH: rulerH,
      logHead: fut ? 'これからやりたいこと（旗が上がるもの）' : E[k0].d + ' の動き',
      rotStr: String(Math.round(rot)), dimStr: String(Math.round(dim)),
      dimLabel: dim < 8 ? '2D（真上から）' : (dim > 85 ? '3D（低く）' : '3D'),
      onRot: function (ev) { self.setState({ rot: parseFloat(ev.target.value) || 0 }); },
      onDim: function (ev) { self.setState({ dim: parseFloat(ev.target.value) || 0 }); },
      onDown: function (ev) { self._drag = { x: ev.clientX, y: ev.clientY, rot: rot, dim: dim }; },
      onMove: function (ev) {
        var d = self._drag;
        if (!d) return;
        self.setState({ rot: ((d.rot + (ev.clientX - d.x) * 0.35) % 360 + 360) % 360, dim: Math.max(0, Math.min(100, d.dim - (ev.clientY - d.y) * 0.25)) });
      },
      onUp: function () { self._drag = null; },""" + CONTROLS_JS + r"""
    };
  }
}"""


def v_data():
    items = []
    for i, it in enumerate(D.ITEMS):
        d = {"n": it["n"], "sn": D.SHORT.get(it["k"]), "t": it["t"], "g": list(it["g"]), "x": it["x"], "s": it["s"], "now": it["now"], "plan": it.get("plan")}
        if i in M:
            d["m"] = M[i]
        items.append(d)
    return {"end": D.END, "today": D.TODAY, "events": D.EVENTS, "stageName": STAGE, "items": items, "poles": D.POLES}


V_LEGEND_OLD = "点線の○＝これから上げたい高さ。最初の回は多くても50人（11/05）"
V_LEGEND_NEW = "点線の○＝これから上げたい高さ。小さく下がった旗＝大きい流れに合流したもの（その竿と一緒に動く）。最初の回は多くても50人（11/05）"


def build_v():
    p = os.path.join(PROJ, "Vision.dc.html")
    s = open(p, encoding="utf-8").read()
    # 旗の字の大きさ・太さを穴にする／刻みに濃さを足す／これからの並び／凡例（何度かけても同じ結果になるように）
    rep = [
        ("font-size: 20px; line-height: 24px; font-weight: 900; color: {{fl.col}}", "font-size: {{fl.fs}}px; line-height: {{fl.lh}}px; font-weight: {{fl.fw}}; color: {{fl.col}}"),
        ("background: {{mk.col}}; z-index: 1500;", "background: {{mk.col}}; opacity: {{mk.op}}; z-index: 1500;"),
        (V_LEGEND_OLD + "</span>", V_LEGEND_NEW + "</span>"),
    ]
    for a, b in rep:
        if a not in s and s.count(b) == 1:
            continue  # もう入っている
        assert s.count(a) == 1, a[:60]
        s = s.replace(a, b)
    s = swap_plans(s, '<div style="position: absolute; left: 1296px; top: 176px; width: 360px;', V_FT)
    for sub, n in LOD_V:
        s = lod(s, sub, n)
    s, nh = re.subn(r"width: 1720px; height: \d+px; overflow: hidden;", f"width: 1720px; height: {V_H}px; overflow: hidden;", s)
    assert nh == 1
    pj = json.dumps({**{k: {"editor": "color", "default": g7.DEF[k], "section": "三つの軸の色"} for k in ["kabe", "hako", "yume"]},
                     "detail": {"editor": "enum", "options": ["寄り（全部）", "中", "引き"], "default": "寄り（全部）", "section": "細かさ（引き＝短い名前と核だけ）"},
                     "axis": {"editor": "enum", "options": ["三つ全部", "システム制約開発", "ロール/ルール開発", "アートダイレクト"], "default": "三つ全部", "section": "三つの軸（ひとつだけ見る）"},
                     "motion": {"editor": "enum", "options": ["当日だけ動く", "日付の間を直線で"], "default": "当日だけ動く", "section": "時間"},
                     "$preview": {"width": 1720, "height": V_H}}, ensure_ascii=False)
    assert "'" not in pj
    js = V_JS.replace("__DATA__", json.dumps(v_data(), ensure_ascii=False))
    new_script = f"<script type=\"text/x-dc\" data-dc-script data-props='{pj}'>\n{js}\n</script>"
    s, nsub = re.subn(r"<script type=\"text/x-dc\" data-dc-script data-props='[^']*'>\n.*?\n</script>", lambda _m: new_script, s, flags=re.S)
    assert nsub == 1
    open(p, "w", encoding="utf-8").write(s)
    print("Vision.dc.html", len(s))


def static_boxes():
    """B' の動かない字（縁の時間帯名・段階名）の箱。node の重なり確認で使う"""
    out = []
    for sname in D.SECTORS:
        out.append({"n": "縁:" + sname, "b": g7.arc_boxes(sname, g7.RIMA[sname], g7.RIM, 20)})
    for nm, r in [("妄想", 340), ("問い", 275), ("決定", 210), ("試作", 145), ("実地", 85), ("段階不明", g7.RU)]:
        out.append({"n": "段階:" + nm, "r": r, "b": g7.arc_boxes(nm, g7.STAGE_RAY, r, 13)})
    return out


if __name__ == "__main__":
    print("merges:", {D.ITEMS[i]["k"]: m for i, m in M.items()})
    probs = [p for p in g7.check() if p.startswith("ura")]
    print("ura problems:", probs)
    with open(os.path.join(HERE, "static_boxes_axes.json" if getattr(D, "CLOCK_BY", "") == "axes" else "static_boxes.json"), "w", encoding="utf-8") as fh:
        json.dump(static_boxes(), fh, ensure_ascii=False)
    if "--build" in sys.argv:
        build_b()
        if getattr(D, "CLOCK_BY", "") != "axes":
            build_v()
