#!/usr/bin/env python3
"""ウェブ版：B'（夜の時計）と V（のぼり）を、キャンバスの外で開ける1枚のページにする。
ボードのファイル（NightClock.dc.html・Vision.dc.html）をそのまま読み、ひな形と動きのコードを
小さな描画係（穴埋め・くり返し・出し分け）で動かす。gen9.py --build のあとに走らせる。
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import data as D  # noqa: E402

PROJ = os.path.join(HERE, "project")
OUT = os.path.join(HERE, "web", "index.html")


def read_board(fname):
    s = open(os.path.join(PROJ, fname), encoding="utf-8").read()
    css = re.search(r"<helmet>.*?<style>\n?(.*?)</style>", s, re.S).group(1)
    body = s.split("</helmet>", 1)[1].split("</x-dc>", 1)[0]
    code = re.search(r"<script type=\"text/x-dc\" data-dc-script data-props='[^']*'>\n(.*?)\n</script>", s, re.S).group(1)
    h = int(re.search(r"width: 1720px; height: (\d+)px; overflow: hidden", body).group(1))
    assert "</template" not in body and "</script" not in body and "</script" not in code
    lo = int(re.search(r'data-part="plans" style="position: absolute; left: 64px; top: (\d+)px', body).group(1))  # 寄りでないときは「これから」を出さないので、その上で切る
    return {"css": css, "body": body, "code": code, "h": h, "lo": lo}


PAGE_CSS = """
*{box-sizing:border-box}
html,body{margin:0;background:#101114;color:#ECECEA}
body{font-family:'Noto Sans JP','Hiragino Sans','Hiragino Kaku Gothic ProN','Yu Gothic',system-ui,sans-serif;min-height:100vh}
button{font-family:inherit}
.top{position:sticky;top:0;z-index:50;display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px;padding:10px 16px;background:#16181C;border-bottom:1px solid #2A2C31}
.top h1{margin:0;font-size:16px;line-height:24px;font-weight:900;white-space:nowrap}
.top .upd{font-size:13px;line-height:18px;color:#A3A3A0;white-space:nowrap}
.tabs,.zoom{display:flex;gap:6px;align-items:center}
.zoom{margin-left:auto}
.tb{min-height:40px;min-width:40px;padding:0 14px;border-radius:8px;border:1px solid #34373E;background:#1C1E23;color:#C9C9C5;font-size:14px;line-height:20px;font-weight:700;cursor:pointer;white-space:nowrap}
.tb[aria-pressed="true"],.tb[aria-selected="true"]{background:#ECECEA;color:#101114;border-color:#ECECEA}
.tb:focus-visible,.bar input:focus-visible,.tw input:focus-visible{outline:2px solid #FFFFFF;outline-offset:2px}
.tw{display:flex;align-items:center;gap:8px;font-size:13px;line-height:18px;color:#A3A3A0;white-space:nowrap}
.tw input{width:140px;height:40px;margin:0;accent-color:#ECECEA;cursor:pointer}
.zl{font-size:13px;line-height:18px;color:#A3A3A0;min-width:44px;text-align:center;font-variant-numeric:tabular-nums}
#wrap{overflow-x:auto;overflow-y:hidden;padding-bottom:92px}
#stage{position:relative;overflow:hidden}
#board{position:absolute;left:0;top:0;transform-origin:0 0}
.bar{position:fixed;left:0;right:0;bottom:0;z-index:50;display:flex;align-items:center;gap:10px;padding:10px 16px calc(10px + env(safe-area-inset-bottom, 0px));background:#16181C;border-top:1px solid #2A2C31}
.bar .date{flex:none;min-width:86px;font-family:'IBM Plex Mono','Noto Sans JP',monospace;font-size:20px;line-height:24px;font-weight:600;white-space:nowrap}
.bar input[type=range]{flex:1 1 auto;min-width:80px;height:40px;margin:0;accent-color:#ECECEA;cursor:pointer}
.bar .tb{padding:0;width:44px;height:44px;display:flex;align-items:center;justify-content:center;flex:none}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.axbar{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.axbar .lab{font-size:13px;line-height:18px;color:#A3A3A0;white-space:nowrap}
.axbar .tb{border-left:4px solid var(--c,#34373E)}
.axbar .tb[data-ax=""],#orderbox .tb{border-left-width:1px}
#axes{display:none;padding:20px 16px 48px}
#axes .lead{max-width:1600px;margin:0 auto 16px;font-size:13px;line-height:20px;color:#A3A3A0}
#axes .cols{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;max-width:1600px;margin:0 auto}
.ax{background:#16181C;border:1px solid #2A2C31;border-top:4px solid var(--c);border-radius:10px;padding:16px 16px 8px;min-width:0}
.ax h2{margin:0;font-size:22px;line-height:28px;font-weight:900;color:var(--c)}
.ax .sub{font-size:14px;line-height:20px;font-weight:700;color:var(--c);opacity:.8}
.ax .motto{margin:10px 0 4px;font-size:14px;line-height:21px;font-weight:700;color:#ECECEA}
.ax ul.ln{margin:0 0 12px;padding-left:18px;font-size:13px;line-height:20px;color:#C9C9C5}
.ax .sum{display:flex;height:10px;border-radius:5px;overflow:hidden;background:#24262B;margin:4px 0 6px}
.ax .sum i{display:block;height:100%}
.ax .cnt{font-size:12px;line-height:18px;color:#A3A3A0;margin-bottom:6px}
.ax .go{margin:6px 0 4px;width:100%}
.ax h3{display:flex;align-items:baseline;gap:8px;margin:16px 0 6px;padding-top:10px;border-top:1px solid #2A2C31;font-size:15px;line-height:20px;font-weight:900;color:#ECECEA}
.ax h3 small{font-size:12px;font-weight:400;color:#8E8E8A}
.it{padding:6px 0}
.it .n{font-size:15px;line-height:21px;font-weight:700;color:#ECECEA}
.it .n.t0{font-weight:900;font-size:16px}
.it .tag{display:inline-block;margin-left:6px;padding:0 6px;border-radius:4px;font-size:11px;line-height:17px;font-weight:700;vertical-align:1px;background:#24262B;color:#C9C9C5;white-space:nowrap}
.it .tag.must{background:#ECECEA;color:#101114}
details.it summary{cursor:pointer;list-style:none}
details.it summary::-webkit-details-marker{display:none}
details.it summary::after{content:"＋";margin-left:8px;font-size:12px;color:#8E8E8A}
details.it[open] summary::after{content:"－"}
.ax .open-all{margin:0 0 4px;background:none;border:0;color:#A3A3A0;font-size:12px;line-height:18px;padding:4px 0;cursor:pointer;text-decoration:underline}
.it .p{font-size:12px;line-height:18px;color:#A3A3A0;margin-top:2px}
.it .p b{color:#C9C9C5;font-weight:700}
#board.lod0 [data-lod="1"],#board.lod0 [data-lod="2"],#board.lod1 [data-lod="2"]{display:none !important}
.zl{min-width:72px}
.zhint{font-size:12px;line-height:16px;color:#8E8E8A;white-space:nowrap}
body.v-axes #wrap,body.v-axes .bar,body.v-axes .zoom,body.v-axes #twbox,body.v-axes .axbar{display:none !important}
body.v-axes #axes{display:block}
@media (max-width:900px){#axes .cols{grid-template-columns:minmax(0,1fr)}}
@media (max-width:560px){.zhint,#twbox{display:none !important}.axbar{flex-wrap:nowrap;overflow-x:auto;max-width:100%;scrollbar-width:none}.axbar .tb{min-height:36px;padding:0 10px;font-size:13px}.top h1{font-size:15px}.zoom{margin-left:0}.bar{gap:6px;padding-left:10px;padding-right:10px}.bar .date{min-width:70px;font-size:17px}}
@media (prefers-reduced-motion:reduce){#board *{animation:none !important}}
"""

RUNTIME_JS = r"""
class DCLogic {
  constructor() { this.props = {}; this.state = {}; }
  setState(s) { Object.assign(this.state, s); if (this._changed) this._changed(); }
  forceUpdate() { if (this._changed) this._changed(); }
}
// ---- 描画係：{{穴}}・<sc-for>・<sc-if> を、一度作った DOM を使い回しながら埋める ----
var HOLE = /\{\{\s*([^}]+?)\s*\}\}/g;
var EVT = { onclick: 'click', onchange: 'input', onpointerdown: 'pointerdown', onpointermove: 'pointermove', onpointerup: 'pointerup', onpointerleave: 'pointerleave' };
function lookup(scope, path) {
  if (path === 'true') return true;
  if (path === 'false') return false;
  var parts = path.split('.'), s = scope;
  while (s && !(parts[0] in s.vars)) s = s.parent;
  var v = s ? s.vars[parts[0]] : undefined;
  for (var i = 1; i < parts.length && v != null; i++) v = v[parts[i]];
  return v;
}
function fill(str, scope) {
  return str.replace(HOLE, function (_, p) { var v = lookup(scope, p); return v == null ? '' : String(v); });
}
function holePath(str) { var m = /^\s*\{\{\s*([^}]+?)\s*\}\}\s*$/.exec(str || ''); return m ? m[1] : null; }
function make(tn) {
  if (tn.nodeType === 3) {
    var txt = tn.nodeValue;
    return function (scope, parent, before) {
      var n = document.createTextNode(''), last = null;
      var inst = {
        update: function (sc) { var v = txt.indexOf('{{') < 0 ? txt : fill(txt, sc); if (v !== last) { n.nodeValue = v; last = v; } },
        remove: function () { if (n.parentNode) n.parentNode.removeChild(n); }
      };
      inst.update(scope); parent.insertBefore(n, before); return inst;
    };
  }
  if (tn.nodeType !== 1) return function () { return { update: function () {}, remove: function () {} }; };
  var tag = tn.localName, kids = Array.prototype.map.call(tn.childNodes, make);
  if (tag === 'sc-for' || tag === 'sc-if') {
    var isFor = tag === 'sc-for', path = holePath(tn.getAttribute(isFor ? 'list' : 'value')), as = tn.getAttribute('as') || 'item';
    return function (scope, parent, before) {
      var anchor = document.createComment(tag), items = [];
      parent.insertBefore(anchor, before);
      var inst = {
        update: function (sc) {
          var v = lookup(sc, path), arr = isFor ? (v || []) : (v ? [null] : []);
          for (var i = 0; i < arr.length; i++) {
            var vars = {}; if (isFor) vars[as] = arr[i];
            var child = { vars: vars, parent: sc };
            if (i < items.length) { for (var j = 0; j < items[i].length; j++) items[i][j].update(child); }
            else { items.push(kids.map(function (f) { return f(child, anchor.parentNode, anchor); })); }
          }
          while (items.length > arr.length) { items.pop().forEach(function (x) { x.remove(); }); }
        },
        remove: function () { items.forEach(function (it) { it.forEach(function (x) { x.remove(); }); }); items = []; if (anchor.parentNode) anchor.parentNode.removeChild(anchor); }
      };
      inst.update(scope); return inst;
    };
  }
  var dyn = [], evs = [], drop = [];
  Array.prototype.forEach.call(tn.attributes, function (a) {
    var nm = a.name.toLowerCase();
    if (nm.indexOf('on') === 0 && holePath(a.value)) { drop.push(a.name); if (EVT[nm]) evs.push([EVT[nm], holePath(a.value)]); }
    else if (nm.indexOf('hint-') === 0) drop.push(a.name);
    else if (a.value.indexOf('{{') >= 0) dyn.push([a.name, a.value]);
  });
  return function (scope, parent, before) {
    var el = tn.cloneNode(false), cur = scope, last = {};
    drop.forEach(function (n) { el.removeAttribute(n); });
    evs.forEach(function (e) { el.addEventListener(e[0], function (ev) { var fn = lookup(cur, e[1]); if (typeof fn === 'function') fn(ev); }); });
    var setDyn = function (sc) {
      for (var i = 0; i < dyn.length; i++) {
        var v = fill(dyn[i][1], sc);
        if (last[dyn[i][0]] === v) continue;
        last[dyn[i][0]] = v;
        el.setAttribute(dyn[i][0], v);
        if (dyn[i][0] === 'value' && 'value' in el && el.value !== v) el.value = v;
      }
    };
    setDyn(scope);
    el = document.adoptNode(el);
    var insts = kids.map(function (f) { return f(scope, el, null); });
    parent.insertBefore(el, before);
    return {
      update: function (sc) { cur = sc; setDyn(sc); for (var i = 0; i < insts.length; i++) insts[i].update(sc); },
      remove: function () { if (el.parentNode) el.parentNode.removeChild(el); }
    };
  };
}
"""

APP_JS = r"""
// ---- ページ：ボードの切りかえ・大きさ・下の時間の帯 ----
(function () {
  var W = 1720, $ = function (id) { return document.getElementById(id); };
  var wrap = $('wrap'), stage = $('stage'), board = $('board'), styleEl = $('board-style');
  var cur = null, vals = null, zoom = null, key = null, started = false, twist = null;
  var facs = {};
  Object.keys(BOARDS).forEach(function (k) { facs[k] = Array.prototype.map.call($(BOARDS[k].tpl).content.childNodes, make); });
  function fit() { return Math.max(0.2, Math.min(1, wrap.clientWidth / W)); }
  // 細かさ：引いて見ると短い名前と核だけ、寄ると全部（12/08 本人）。ボタンのズームと、指で広げたズーム（visualViewport）を掛けて決める
  var LVN = ['引き', '中', '寄り'], lv = -1;
  function levelOf(s) {
    var e = s * (window.visualViewport ? window.visualViewport.scale : 1);
    return e < 0.95 ? 0 : (e < 1.4 ? 1 : 2);
  }
  function layout() {
    if (!key) return;
    var s = zoom === null ? fit() : zoom, l = levelOf(s);
    if (l !== lv) { lv = l; board.className = 'lod' + l; if (cur) { cur.comp.props.detail = l; cur.comp.forceUpdate(); } }
    var h = lv < 2 ? BOARDS[key].lo : BOARDS[key].h;
    stage.style.width = (W * s) + 'px'; stage.style.height = (h * s) + 'px';
    board.style.width = W + 'px'; board.style.height = h + 'px';
    board.style.transform = 'scale(' + s + ')';
    $('zl').textContent = Math.round(s * 100) + '%・' + LVN[lv];
    $('zfit').setAttribute('aria-pressed', zoom === null ? 'true' : 'false');
  }
  function syncBar() {
    if (!vals) return;
    $('bdate').textContent = vals.dateStr;
    var r = $('brange');
    r.max = vals.end;
    if (r.value !== vals.tStr) r.value = vals.tStr;
    $('bplay').setAttribute('aria-label', vals.playLabel);
    $('ico-play').style.display = vals.playing ? 'none' : '';
    $('ico-stop').style.display = vals.playing ? '' : 'none';
  }
  function mount(k) {
    if (key === k) return;
    var t0 = null;
    if (cur) {
      t0 = typeof cur.comp.state.t === 'number' ? cur.comp.state.t : null;
      if (cur.comp.componentWillUnmount) cur.comp.componentWillUnmount();
      cur.comp._changed = null;
      cur.insts.forEach(function (x) { x.remove(); });
    }
    key = k;
    var B = BOARDS[k], comp = new B.C(), insts = null;
    if (t0 !== null) comp.state.t = t0;  // 見ていた日付のまま切りかえる
    if (twist !== null) comp.props.twist = twist;
    comp.props.axis = axis;
    comp.props.detail = lv < 0 ? levelOf(zoom === null ? fit() : zoom) : lv;
    var isClock = k === 'clock' || k === 'clockax';
    $('twbox').style.display = isClock ? '' : 'none';
    $('orderbox').style.display = isClock ? '' : 'none';
    Array.prototype.forEach.call(document.querySelectorAll('#orderbox .tb'), function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-order') === k ? 'true' : 'false'); });
    styleEl.textContent = B.css;
    var render = function () {
      vals = comp.renderVals();
      var scope = { vars: vals, parent: null };
      if (!insts) insts = facs[k].map(function (f) { return f(scope, board, null); });
      else for (var i = 0; i < insts.length; i++) insts[i].update(scope);
      syncBar();
    };
    comp._changed = render;
    render();
    cur = { comp: comp, insts: insts };
    Object.keys(BOARDS).forEach(function (x) { if (!BOARDS[x].tab) $('tab-' + x).setAttribute('aria-selected', x === (B.tab || k) ? 'true' : 'false'); });
    // 細い画面（スマホ）は、字が読める大きさで絵の真ん中から始める
    if (!started && wrap.clientWidth < 700) zoom = 0.5;
    layout();
    if (!started && zoom !== null) wrap.scrollLeft = Math.max(0, 850 * zoom - wrap.clientWidth / 2);
    started = true;
  }
  // 三つの軸：夜の時計・のぼりで、ひとつの軸だけ濃く見る（ほかの軸の件は薄く）
  var axis = '';
  function setAxis(a) {
    axis = a;
    Array.prototype.forEach.call(document.querySelectorAll('.axbar .tb'), function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-ax') === a ? 'true' : 'false'); });
    if (cur) { cur.comp.props.axis = a; cur.comp.forceUpdate(); }
  }
  Array.prototype.forEach.call(document.querySelectorAll('.axbar .tb'), function (b) {
    b.addEventListener('click', function () { setAxis(b.getAttribute('data-ax')); });
  });
  function showAxes(on) {
    document.body.classList.toggle('v-axes', on);
    $('tab-axes').setAttribute('aria-selected', on ? 'true' : 'false');
    Object.keys(BOARDS).forEach(function (x) { if (!BOARDS[x].tab) $('tab-' + x).setAttribute('aria-selected', !on && x === (key && BOARDS[key].tab || key) ? 'true' : 'false'); });
  }
  function route() {
    var h = (location.hash || '').replace('#', '');
    if (h === 'axes') { if (!key) mount('clock'); showAxes(true); return; }
    if (h === 'clock' || h === 'clockax') lastClock = h;
    mount(BOARDS[h] ? h : 'clock'); showAxes(false);
  }
  var lastClock = 'clock';
  Object.keys(BOARDS).forEach(function (x) {
    if (BOARDS[x].tab) return;
    $('tab-' + x).addEventListener('click', function () { var y = x === 'clock' ? lastClock : x; try { location.hash = y; } catch (e) {} mount(y); showAxes(false); });
  });
  Array.prototype.forEach.call(document.querySelectorAll('#orderbox .tb'), function (b) {
    b.addEventListener('click', function () { var y = b.getAttribute('data-order'); lastClock = y; try { location.hash = y; } catch (e) {} mount(y); });
  });
  $('tab-axes').addEventListener('click', function () { try { location.hash = 'axes'; } catch (e) {} showAxes(true); });
  Array.prototype.forEach.call(document.querySelectorAll('#axes .open-all'), function (b) {
    b.addEventListener('click', function () {
      var ds = b.closest('.ax').querySelectorAll('details'), open = b.textContent === '全部ひらく';
      Array.prototype.forEach.call(ds, function (d) { d.open = open; });
      b.textContent = open ? '全部とじる' : '全部ひらく';
    });
  });
  Array.prototype.forEach.call(document.querySelectorAll('#axes .go'), function (b) {
    b.addEventListener('click', function () { setAxis(b.getAttribute('data-ax')); try { location.hash = lastClock; } catch (e) {} mount(lastClock); showAxes(false); window.scrollTo(0, 0); });
  });
  $('zin').addEventListener('click', function () { zoom = Math.min(2, (zoom === null ? fit() : zoom) * 1.25); layout(); });
  $('zout').addEventListener('click', function () { zoom = Math.max(0.2, (zoom === null ? fit() : zoom) / 1.25); layout(); });
  $('zfit').addEventListener('click', function () { zoom = null; layout(); });
  var showTw = function () { $('twl').textContent = (+$('twist').value).toFixed(2); };
  $('twist').addEventListener('input', function (ev) { twist = parseFloat(ev.target.value) || 0; showTw(); if (cur && (key === 'clock' || key === 'clockax')) { cur.comp.props.twist = twist; cur.comp.forceUpdate(); } });
  showTw();
  $('bprev').addEventListener('click', function () { if (vals) vals.prev(); });
  $('bnext').addEventListener('click', function () { if (vals) vals.next(); });
  $('bplay').addEventListener('click', function () { if (vals) vals.togglePlay(); });
  $('brange').addEventListener('input', function (ev) { if (vals) vals.onRange(ev); });
  window.addEventListener('resize', layout);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', layout);
  window.addEventListener('hashchange', route);
  route();
})();
"""


COL = {"kabe": "#FF8A3D", "hako": "#3FD0A0", "yume": "#A98BFF"}
STAGE = ["妄想", "問い", "決定", "試作", "実地", "本番"]
STAGE_COL = ["#4A4D55", "#6B6F78", "#8F949E", "#B9BDC6", "#DCDFE4", "#FFFFFF"]
T_TAG = {0: ('無いと開けない', 'must'), 1: ('核', ''), 2: ('支える', '')}


def esc(x):
    return str(x).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


def axes_html(last):
    """三つの軸で並べる：軸ごとに1列。いまの段階ごとに、本番に近いものから並べる"""
    NE = len(D.EVENTS)
    ki = NE - 2  # いま（最後の日付）
    by_k = {it["k"]: it for it in D.ITEMS}
    cols = []
    for ax in D.AXES:
        mine = [it for it in D.ITEMS if it["x"] == ax["k"] and it["s"][ki] is not None]
        groups = {}
        for it in mine:
            st = it["s"][ki]
            groups.setdefault("u" if st == "u" else st, []).append(it)
        tot = len(mine)
        bar = "".join(f'<i style="width: {100 * len(groups[st]) / tot:.2f}%; background: {STAGE_COL[st]}" title="{STAGE[st]} {len(groups[st])}"></i>'
                      for st in range(5, -1, -1) if st in groups)
        if "u" in groups:
            bar += f'<i style="width: {100 * len(groups["u"]) / tot:.2f}%; background: repeating-linear-gradient(45deg,#55585F 0 3px,#24262B 3px 6px)" title="段階不明 {len(groups["u"])}"></i>'
        cnt = "　".join(f"{STAGE[st]} {len(groups[st])}" for st in range(5, -1, -1) if st in groups)
        if "u" in groups:
            cnt += f"　段階不明 {len(groups['u'])}"
        h = [f'<section class="ax" style="--c: {COL[ax["k"]]}" aria-label="{esc(ax["name"])}">',
             f'<h2>{esc(ax["name"])}</h2><div class="sub">{esc(ax["sub"])}</div>',
             f'<p class="motto">“{esc(ax["motto"])}”</p>',
             '<ul class="ln">' + "".join(f"<li>{esc(l)}</li>" for l in ax["lines"]) + "</ul>",
             f'<div class="sum" aria-hidden="true">{bar}</div><div class="cnt">{tot}件　{cnt}</div>',
             f'<button type="button" class="tb go" data-ax="{ax["k"]}">夜の時計で、この軸だけ見る</button>',
             '<button type="button" class="open-all">全部ひらく</button>']
        order = [st for st in range(5, -1, -1) if st in groups] + (["u"] if "u" in groups else [])
        for st in order:
            lst = sorted(groups[st], key=lambda it: (it["t"], D.SECTORS.index(it["sec"])))
            name = "段階不明" if st == "u" else STAGE[st]
            h.append(f'<h3>{name}<small>{len(lst)}件</small></h3>')
            for it in lst:
                tag, cls = T_TAG[it["t"]]
                extra = []
                nxt = it["s"][NE - 1]
                if nxt not in (None, "u") and st != "u" and nxt != st:
                    extra.append(f"<b>次は{STAGE[nxt]}へ</b>")
                if it.get("merge"):
                    into = by_k[it["merge"][0]]
                    extra.append(f'「{esc(into["n"])}」に合流')
                if it.get("plan"):
                    extra.append("これから：" + esc(it["plan"]))
                head = (f'<span class="n{" t0" if it["t"] == 0 else ""}">{esc(it["n"])}</span>'
                        f'<span class="tag {cls}">{tag}</span>')
                if extra:  # 細かいこと（当日の流れの場所・合流・これから）は、押すと開く
                    h.append(f'<details class="it"><summary>{head}</summary><div class="p"><span class="tag">{esc(it["sec"])}</span>　{"　".join(extra)}</div></details>')
                else:
                    h.append(f'<div class="it">{head}</div>')
        h.append("</section>")
        cols.append("".join(h))
    lead = (f'<p class="lead">{last} の件を三つの軸に分けた。本番に近い段階から順に並ぶ。名前を押すと、これからやることが開く。</p>')
    return f'<div id="axes">{lead}<div class="cols">{"".join(cols)}</div></div>'


def build():
    clock = read_board("NightClock.dc.html")
    clockax = read_board("NightClockAxes.dc.html")  # 三つの軸で揃えた夜の時計（CLOCK_BY=axes python3 -I gen9.py --build で作る）
    flags = read_board("Vision.dc.html")
    # ウェブでは縦に指で送れるように：V の地面は横のドラッグだけ受ける
    assert flags["body"].count("touch-action: none") == 1
    flags["body"] = flags["body"].replace("touch-action: none", "touch-action: pan-y")
    last = [e for e in D.EVENTS if not e.get("future")][-1]["d"]
    ico = 'width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"'
    comp = lambda name, b: f"var {name} = (function (DCLogic) {{\n{b['code']}\nreturn Component;\n}})(DCLogic);\n"
    boards_js = ("var BOARDS = {\n"
                 f"  clock: {{ tpl: 'tpl-clock', C: ClockC, h: {clock['h']}, lo: {clock['lo']}, css: {json.dumps(clock['css'], ensure_ascii=False)} }},\n"
                 f"  clockax: {{ tpl: 'tpl-clockax', C: ClockAxC, h: {clockax['h']}, lo: {clockax['lo']}, css: {json.dumps(clockax['css'], ensure_ascii=False)}, tab: 'clock' }},\n"
                 f"  flags: {{ tpl: 'tpl-flags', C: FlagsC, h: {flags['h']}, lo: {flags['lo']}, css: {json.dumps(flags['css'], ensure_ascii=False)} }}\n"
                 "};\n")
    axbar = '<button type="button" class="tb" data-ax="" aria-pressed="true">三つ全部</button>' + "".join(
        f'<button type="button" class="tb" data-ax="{a["k"]}" aria-pressed="false" style="--c: {COL[a["k"]]}">{a["name"]}</button>' for a in D.AXES)
    axes = axes_html(last)
    html = f"""<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Urafess 進捗マップ（ウェブ版）</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@500;600&amp;family=Noto+Sans+JP:wght@400;700;900&amp;display=swap">
<style>{PAGE_CSS}</style>
<style id="board-style"></style>
</head>
<body>
<header class="top">
<h1>Urafess 進捗マップ</h1>
<div class="tabs" role="tablist" aria-label="見え方">
<button type="button" class="tb" role="tab" id="tab-clock" aria-selected="true">夜の時計</button>
<button type="button" class="tb" role="tab" id="tab-flags" aria-selected="false">のぼり</button>
<button type="button" class="tb" role="tab" id="tab-axes" aria-selected="false">三つの軸で並べる</button>
</div>
<div class="axbar" role="group" aria-label="軸をひとつだけ見る"><span class="lab">軸</span>{axbar}</div>
<span class="upd">{last} 更新</span>
<div class="axbar" id="orderbox" role="group" aria-label="夜の時計の並べ方"><span class="lab">並べ方</span><button type="button" class="tb" data-order="clock" aria-pressed="true">当日の流れ</button><button type="button" class="tb" data-order="clockax" aria-pressed="false">三つの軸</button></div>
<label class="tw" id="twbox">ねじり<input id="twist" type="range" min="-1.2" max="1.2" step="0.05" value="{D.TWIST}"><span class="zl" id="twl"></span></label>
<div class="zoom">
<button type="button" class="tb" id="zout" aria-label="小さく">−</button>
<span class="zl" id="zl">100%</span>
<button type="button" class="tb" id="zin" aria-label="大きく">＋</button>
<button type="button" class="tb" id="zfit" aria-pressed="true">幅に合わせる</button>
<span class="zhint">＋で寄ると細かく出る</span>
</div>
</header>
{axes}
<main id="wrap"><div id="stage"><div id="board"></div></div></main>
<div class="bar" role="group" aria-label="日付を動かす">
<span class="date" id="bdate"></span>
<button type="button" class="tb" id="bprev" aria-label="前の動きへ"><svg {ico}><path d="M11 4 L6 9 L11 14"></path></svg></button>
<button type="button" class="tb" id="bplay" aria-label="再生"><svg id="ico-play" {ico}><path d="M6 4 L14 9 L6 14 Z"></path></svg><svg id="ico-stop" {ico} style="display:none"><path d="M6 5 L6 13 M12 5 L12 13"></path></svg></button>
<button type="button" class="tb" id="bnext" aria-label="次の動きへ"><svg {ico}><path d="M7 4 L12 9 L7 14"></path></svg></button>
<label class="sr" for="brange">日付</label>
<input id="brange" type="range" min="0" max="{D.END}" step="0.05" value="{D.TODAY}">
</div>
<template id="tpl-clock">{clock['body']}</template>
<template id="tpl-clockax">{clockax['body']}</template>
<template id="tpl-flags">{flags['body']}</template>
<script>
{RUNTIME_JS}
{comp('ClockC', clock)}
{comp('ClockAxC', clockax)}
{comp('FlagsC', flags)}
{boards_js}
{APP_JS}
</script>
</body>
</html>
"""
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    open(OUT, "w", encoding="utf-8").write(html)
    print("web/index.html", len(html.encode("utf-8")), "bytes")


if __name__ == "__main__":
    build()
