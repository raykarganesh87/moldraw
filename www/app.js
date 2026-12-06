/* MolSketch – UI. Everything is stored on-device (localStorage); no network needed. */
(function () {
  'use strict';
  var C = window.Chem, L = C.L;
  var $ = function (s) { return document.querySelector(s); };
  var svg = $('#canvas'), world = $('#world'), overlay = $('#overlay');

  var KEY_CUR = 'molsketch.current', KEY_LIB = 'molsketch.library', KEY_SET = 'molsketch.settings', KEY_META = 'molsketch.meta';
  var mol = C.newMol(), view = { x: 0, y: 0, k: 1 };
  var tool = 'bond', bondKey = 'single', ringKey = '6', element = 'C', sel = null, selMode = 'pan', chargeVal = 1;
  var cur = { id: null, name: '' }, dirty = false;
  var undoStack = [], redoStack = [];
  var settings = { color: false, transparent: false, scale: 3, view: 'skel' };

  var BONDS = {
    single: { o: 1, s: 0 }, double: { o: 2, s: 0 }, triple: { o: 3, s: 0 }, wedge: { o: 1, s: 1 }, dash: { o: 1, s: 2 }
  };
  var RINGS = { '3': { n: 3 }, '4': { n: 4 }, '5': { n: 5 }, '6': { n: 6 }, '7': { n: 7 }, '8': { n: 8 }, 'ph': { n: 6, ar: true },
    chair: { tpl: true, name: 'Chair' }, chairf: { tpl: true, name: 'Chair (ring-flipped)' }, boat: { tpl: true, name: 'Boat' } };
  var ELEMENTS = ['C', 'N', 'O', 'S', 'P', 'F', 'Cl', 'Br', 'I', 'H', 'B', 'Si'];
  var TOOLS = [
    ['select', '\u2196', 'Select'], ['bond', '\u2571', 'Bond'], ['atom', 'A', 'Atom'], ['ring', '\u2B21', 'Ring'],
    ['charge', '\u00B1', 'Charge'], ['erase', '\u232B', 'Erase'], ['delete', '\u2716', 'Delete']
  ];

  /* ---------- storage ---------- */
  function lsGet(k, def) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  var saveTimer = null;
  function autosave() { clearTimeout(saveTimer); saveTimer = setTimeout(flushSave, 250); }
  function flushSave() { clearTimeout(saveTimer); lsSet(KEY_CUR, mol); lsSet(KEY_META, { id: cur.id, name: cur.name, dirty: dirty }); }
  window.addEventListener('pagehide', flushSave);
  document.addEventListener('visibilitychange', function () { if (document.hidden) flushSave(); });

  /* ---------- history ---------- */
  function checkpoint() { undoStack.push(JSON.stringify(mol)); if (undoStack.length > 100) undoStack.shift(); redoStack = []; }
  function changed() { dirty = true; autosave(); render(); }
  function mutate(fn) { checkpoint(); fn(); changed(); }
  function undo() {
    if (!undoStack.length) return;
    redoStack.push(JSON.stringify(mol)); mol = JSON.parse(undoStack.pop()); sel = null; changed();
  }
  function redo() {
    if (!redoStack.length) return;
    undoStack.push(JSON.stringify(mol)); mol = JSON.parse(redoStack.pop()); sel = null; changed();
  }

  /* ---------- toast / modal ---------- */
  var toastTimer = null;
  function toast(msg) {
    var t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2600);
  }
  function openSheet(title, body) {
    $('#sheet-title').textContent = title;
    var b = $('#sheet-body'); b.innerHTML = ''; b.appendChild(body); $('#modal').hidden = false;
  }
  function closeSheet() { $('#modal').hidden = true; $('#sheet-body').innerHTML = ''; }
  $('#sheet-x').onclick = closeSheet;
  $('#modal').addEventListener('pointerdown', function (e) { if (e.target === this) closeSheet(); });
  function el(tag, attrs, html) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) { if (k === 'class') e.className = attrs[k]; else e[k] = attrs[k]; }
    if (html != null) e.innerHTML = html;
    return e;
  }
  function askText(title, value, okLabel, cb) {
    var body = el('div'), inp = el('input', { type: 'text', value: value || '' });
    var row = el('div', { class: 'row' }), ok = el('button', { class: 'accent' }, okLabel || 'OK'), no = el('button', null, 'Cancel');
    row.appendChild(ok); row.appendChild(no); body.appendChild(inp); body.appendChild(row);
    ok.onclick = function () { var v = inp.value.trim(); if (!v) return; closeSheet(); cb(v); };
    no.onclick = closeSheet;
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') ok.click(); });
    openSheet(title, body); setTimeout(function () { inp.focus(); inp.select(); }, 60);
  }
  function confirmBox(title, text, okLabel, cb) {
    var body = el('div'); body.appendChild(el('p', null, text));
    var row = el('div', { class: 'row' }), ok = el('button', { class: 'accent' }, okLabel), no = el('button', null, 'Cancel');
    row.appendChild(ok); row.appendChild(no); body.appendChild(row);
    ok.onclick = function () { closeSheet(); cb(); }; no.onclick = closeSheet; openSheet(title, body);
  }

  /* ---------- view ---------- */
  function stageSize() { var r = svg.getBoundingClientRect(); return { w: r.width, h: r.height }; }
  function fitView() {
    var s = stageSize();
    if (!mol.atoms.length) { view = { x: s.w / 2, y: s.h / 2, k: 1 }; render(); return; }
    var b = C.bbox(mol, 50), k = Math.min(s.w / b.w, s.h / b.h, 1.6);
    view = { k: k, x: s.w / 2 - (b.x + b.w / 2) * k, y: s.h / 2 - (b.y + b.h / 2) * k }; render();
  }
  function zoomBy(f) {
    var s = stageSize(), cx = s.w / 2, cy = s.h / 2, k = Math.max(0.2, Math.min(6, view.k * f));
    view.x = cx - (cx - view.x) * k / view.k; view.y = cy - (cy - view.y) * k / view.k; view.k = k; render();
  }
  function wpos(cx, cy) { var r = svg.getBoundingClientRect(); return { x: (cx - r.left - view.x) / view.k, y: (cy - r.top - view.y) / view.k }; }

  /* ---------- render ---------- */
  function render() {
    var tr = 'translate(' + view.x + ' ' + view.y + ') scale(' + view.k + ')';
    world.setAttribute('transform', tr); overlay.setAttribute('transform', tr);
    var h = '';
    selClean();
    if (sel) {
      var as = {}, bs = {};
      sel.atoms.forEach(function (id) { as[id] = 1; });
      sel.bonds.forEach(function (id) { bs[id] = 1; });
      mol.bonds.forEach(function (k) {
        if (bs[k.id] || (as[k.a] && as[k.b])) {
          var p = C.getAtom(mol, k.a), q = C.getAtom(mol, k.b);
          h += '<line x1="' + p.x + '" y1="' + p.y + '" x2="' + q.x + '" y2="' + q.y + '" stroke="rgba(30,120,255,.28)" stroke-width="13" stroke-linecap="round"/>';
        }
      });
      sel.atoms.forEach(function (id) { var a = C.getAtom(mol, id); h += '<circle cx="' + a.x + '" cy="' + a.y + '" r="15" fill="rgba(30,120,255,.22)"/>'; });
    }
    world.innerHTML = h + C.markup(mol, { color: settings.color, model: settings.view === 'ball' });
    updateInfo();
    $('#b-undo').disabled = !undoStack.length; $('#b-redo').disabled = !redoStack.length;
    updateDocName();
  }
  function updateInfo() {
    var fi = C.formulaInfo(mol);
    $('#info').innerHTML = fi.empty ? '<small>Pick Bond and tap or drag on the canvas</small>' :
      fi.html + ' &nbsp;<small>MW ' + fi.mass.toFixed(2) + '</small>';
  }
  function showRect(a, b) {
    overlay.innerHTML = '<rect x="' + Math.min(a.x, b.x) + '" y="' + Math.min(a.y, b.y) + '" width="' + Math.abs(a.x - b.x) + '" height="' + Math.abs(a.y - b.y) + '" fill="rgba(30,120,255,.10)" stroke="#1e78ff" stroke-width="1.5" stroke-dasharray="6 4"/>';
  }
  function selClean() {
    if (!sel) return;
    sel.atoms = sel.atoms.filter(function (id) { return C.getAtom(mol, id); });
    sel.bonds = sel.bonds.filter(function (id) { return C.getBond(mol, id); });
    if (!sel.atoms.length && !sel.bonds.length) sel = null;
  }
  function updateDocName() {
    $('#docname').textContent = (cur.name || 'Untitled drawing') + (dirty && mol.atoms.length ? ' \u2022 unsaved changes' : '');
  }
  function showPreview(p) {
    overlay.innerHTML = p ? '<line x1="' + p.x1 + '" y1="' + p.y1 + '" x2="' + p.x2 + '" y2="' + p.y2 + '" stroke="#1e78ff" stroke-width="2" stroke-dasharray="5 4" stroke-linecap="round"/>' +
      '<circle cx="' + p.x2 + '" cy="' + p.y2 + '" r="5" fill="#1e78ff"/>' : '';
  }

  /* ---------- toolbar ---------- */
  function bondIcon(key) {
    var s = '<svg width="34" height="20" viewBox="0 0 34 20" fill="none" stroke-width="2" stroke-linecap="round">';
    if (key === 'single') s += '<line x1="4" y1="16" x2="30" y2="4"/>';
    if (key === 'double') s += '<line x1="4" y1="13" x2="30" y2="1"/><line x1="4" y1="19" x2="30" y2="7"/>';
    if (key === 'triple') s += '<line x1="4" y1="10" x2="30" y2="-2"/><line x1="4" y1="16" x2="30" y2="4"/><line x1="4" y1="22" x2="30" y2="10"/>';
    if (key === 'wedge') s += '<polygon points="4,17 30,2 30,9" fill="currentColor"/>';
    if (key === 'dash') s += '<line x1="8" y1="15" x2="8" y2="17"/><line x1="12" y1="13" x2="12" y2="18"/><line x1="16" y1="11" x2="16" y2="19"/><line x1="20" y1="9" x2="20" y2="20"/><line x1="24" y1="7" x2="24" y2="21"/><line x1="28" y1="5" x2="28" y2="22"/>';
    return s + '</svg>';
  }
  function ringIcon(key) {
    var r = RINGS[key], n = r.n, pts = [], i;
    if (r.tpl) {
      var t = C.templateCoords(key), xs = t.pts.map(function (p) { return p[0]; }), ys = t.pts.map(function (p) { return p[1]; });
      var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys), sc = 34 / Math.max(x1 - x0, y1 - y0);
      var q = t.pts.map(function (p) { return [((p[0] - x0) * sc + 3).toFixed(1), ((p[1] - y0) * sc + 3 + (34 - (y1 - y0) * sc) / 2).toFixed(1)]; });
      var b2 = (t.bold + 1) % 6;
      return '<svg width="40" height="30" viewBox="0 0 40 36" fill="none" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><polygon points="' + q.map(function (p) { return p.join(','); }).join(' ') +
        '"/><line x1="' + q[t.bold][0] + '" y1="' + q[t.bold][1] + '" x2="' + q[b2][0] + '" y2="' + q[b2][1] + '" stroke-width="4.2"/></svg>';
    }
    for (i = 0; i < n; i++) { var a = -Math.PI / 2 + 2 * Math.PI * i / n; pts.push((15 + 12 * Math.cos(a)).toFixed(1) + ',' + (15 + 12 * Math.sin(a)).toFixed(1)); }
    return '<svg width="30" height="30" viewBox="0 0 30 30" fill="none" stroke-width="2" stroke-linejoin="round"><polygon points="' + pts.join(' ') + '"/>' +
      (r.ar ? '<circle cx="15" cy="15" r="6"/>' : '') + '</svg>';
  }
  function buildTools() {
    var nav = $('#tools'); nav.innerHTML = '';
    TOOLS.forEach(function (t) {
      var b = el('button', { class: tool === t[0] ? 'on' : '' }, '<b>' + t[1] + '</b>' + t[2]);
      b.onclick = function () {
        if (t[0] === 'delete') { deleteSelected(); return; }
        tool = t[0]; showPreview(null); buildTools(); buildOpts();
      };
      nav.appendChild(b);
    });
  }
  function buildOpts() {
    var o = $('#opts'); o.innerHTML = '';
    function hint(t) { o.appendChild(el('span', { class: 'hint' }, t)); }
    if (tool === 'select') {
      var seg = el('div', { class: 'seg' }), bp = el('button', { class: selMode === 'pan' ? 'on' : '' }, 'Pan'), bb = el('button', { class: selMode === 'box' ? 'on' : '' }, 'Box');
      bp.onclick = function () { selMode = 'pan'; buildOpts(); toast('Drag on empty space to pan'); };
      bb.onclick = function () { selMode = 'box'; buildOpts(); toast('Drag on empty space to select an area'); };
      seg.appendChild(bp); seg.appendChild(bb); o.appendChild(seg);
      var all = el('button', null, 'Select all'), dup = el('button', null, 'Duplicate'), del = el('button', { class: 'danger' }, 'Delete');
      all.onclick = selectAll; dup.onclick = duplicateSel; del.onclick = deleteSelected;
      o.appendChild(all); o.appendChild(dup); o.appendChild(del);
    }
    if (tool === 'charge') {
      [-4, -3, -2, -1, 0, 1, 2, 3, 4].forEach(function (q) {
        var lab = q === 0 ? '0' : (q > 0 ? '+' : '\u2212') + Math.abs(q);
        var b = el('button', { class: chargeVal === q ? 'on' : '', title: q === 0 ? 'Neutral' : 'Charge ' + lab }, lab);
        b.onclick = function () { chargeVal = q; buildOpts(); }; o.appendChild(b);
      });
      hint('Pick a charge, tap an atom to apply it (tap again to remove). 0 = neutral');
    }
    if (tool === 'erase') hint('Tap an atom or a bond to remove it');
    if (tool === 'bond') {
      Object.keys(BONDS).forEach(function (k) {
        var b = el('button', { class: bondKey === k ? 'on' : '', title: k }, bondIcon(k));
        b.onclick = function () { bondKey = k; buildOpts(); }; o.appendChild(b);
      });
      hint('Drag from an atom or empty space \u00B7 tap a bond to change it');
    }
    if (tool === 'atom') {
      ELEMENTS.forEach(function (s) {
        var b = el('button', { class: element === s ? 'on' : '' }, s); b.onclick = function () { element = s; buildOpts(); }; o.appendChild(b);
      });
      var more = el('button', { class: ELEMENTS.indexOf(element) < 0 ? 'on' : '' }, ELEMENTS.indexOf(element) < 0 ? element : 'Other');
      more.onclick = function () {
        askText('Element symbol', '', 'Use', function (v) {
          v = v.charAt(0).toUpperCase() + v.slice(1).toLowerCase();
          if (!C.MASS[v]) { toast('Unknown element: ' + v); return; }
          element = v; buildOpts();
        });
      };
      o.appendChild(more); hint('Tap an atom to change it, or tap empty space to add one');
    }
    if (tool === 'ring') {
      Object.keys(RINGS).forEach(function (k) {
        var b = el('button', { class: ringKey === k ? 'on' : '', title: k === 'ph' ? 'Benzene' : RINGS[k].tpl ? RINGS[k].name : 'Ring of ' + k }, ringIcon(k));
        b.onclick = function () { ringKey = k; buildOpts(); }; o.appendChild(b);
      });
      hint(RINGS[ringKey].tpl ? 'Tap empty space to place it, then add bonds from its atoms' : 'Tap empty space, an atom, or a bond to fuse');
    }
  }

  /* ---------- editing actions ---------- */
  function selectAll() {
    if (!mol.atoms.length) { toast('Canvas is empty'); return; }
    sel = { atoms: mol.atoms.map(function (x) { return x.id; }), bonds: mol.bonds.map(function (k) { return k.id; }) };
    render(); toast('Selected everything \u2013 tap Delete to remove it, or drag to move it');
  }
  function deleteSelected() {
    selClean();
    if (!sel) { toast('Select something first: tap it, drag a box, or use Select all'); return; }
    var s2 = sel; sel = null;
    mutate(function () { s2.bonds.forEach(function (id) { C.removeBond(mol, id); }); s2.atoms.forEach(function (id) { C.removeAtom(mol, id); }); });
  }
  function duplicateSel() {
    selClean();
    if (!sel || !sel.atoms.length) { toast('Select atoms first'); return; }
    var old = sel, map = {};
    mutate(function () {
      var ns = { atoms: [], bonds: [] };
      old.atoms.forEach(function (id) { var a = C.getAtom(mol, id), n = C.addAtom(mol, a.x + L, a.y + L, a.el); n.q = a.q || 0; map[id] = n.id; ns.atoms.push(n.id); });
      mol.bonds.slice().forEach(function (k) { if (map[k.a] && map[k.b]) { var nb = C.addBond(mol, map[k.a], map[k.b], k.o, k.s); ns.bonds.push(nb.id); } });
      sel = ns;
    });
  }
  function tapBondOnBond(k) {
    var bt = BONDS[bondKey];
    mutate(function () {
      var b = C.getBond(mol, k.id);
      if (b.o === bt.o && b.s === bt.s) {
        if (bt.s === 0) b.o = b.o % 3 + 1; else { var t = b.a; b.a = b.b; b.b = t; }
      } else { b.o = bt.o; b.s = bt.s; }
    });
  }
  function tapBondOnAtom(id) {
    var bt = BONDS[bondKey];
    mutate(function () {
      var a = C.getAtom(mol, id), ang = C.gapAngle(mol, id, false), x = a.x + L * Math.cos(ang), y = a.y + L * Math.sin(ang);
      var t = C.atomAt(mol, x, y, 10); if (t && t.id === a.id) t = null;
      var b = t || C.addAtom(mol, x, y, 'C'); C.addBond(mol, a.id, b.id, bt.o, bt.s);
    });
  }
  function tapBondOnEmpty(w) {
    var bt = BONDS[bondKey];
    mutate(function () {
      var a = C.addAtom(mol, w.x, w.y, 'C'), b = C.addAtom(mol, w.x + L * Math.cos(-Math.PI / 6), w.y + L * Math.sin(-Math.PI / 6), 'C');
      C.addBond(mol, a.id, b.id, bt.o, bt.s);
    });
  }
  function commitDragBond(d) {
    var pv = d.preview; if (!pv) return;
    var bt = BONDS[bondKey];
    mutate(function () {
      var a = d.atomId ? C.getAtom(mol, d.atomId) : C.addAtom(mol, d.w.x, d.w.y, 'C');
      var b = pv.endAtom ? C.getAtom(mol, pv.endAtom) : C.addAtom(mol, pv.x2, pv.y2, 'C');
      if (!a || !b || a.id === b.id) return;
      var ex = C.bondBetween(mol, a.id, b.id);
      if (ex) { ex.o = bt.o; ex.s = bt.s; } else C.addBond(mol, a.id, b.id, bt.o, bt.s);
    });
  }
  function doTap(d) {
    var a = d.atomId ? C.getAtom(mol, d.atomId) : null, k = d.bondId ? C.getBond(mol, d.bondId) : null;
    if (tool === 'select') { sel = a ? { atoms: [a.id], bonds: [] } : k ? { atoms: [], bonds: [k.id] } : null; render(); return; }
    if (tool === 'bond') { if (k) tapBondOnBond(k); return; }
    if (tool === 'atom') {
      mutate(function () { if (a) { a.el = element; } else C.addAtom(mol, d.w.x, d.w.y, element); }); return;
    }
    if (tool === 'charge') {
      if (!a) return; mutate(function () { a.q = (a.q || 0) === chargeVal ? 0 : chargeVal; }); return;
    }
    if (tool === 'erase') {
      if (a) mutate(function () { C.removeAtom(mol, a.id); }); else if (k) mutate(function () { C.removeBond(mol, k.id); });
      return;
    }
    if (tool === 'ring') {
      var r = RINGS[ringKey];
      if (r.tpl) { mutate(function () { C.templateFree(mol, ringKey, d.w.x, d.w.y); }); return; }
      mutate(function () {
        if (a) C.ringOnAtom(mol, r.n, a.id, r.ar); else if (k) C.ringOnBond(mol, r.n, k.id, r.ar); else C.ringFree(mol, r.n, d.w.x, d.w.y, r.ar);
      });
    }
  }

  /* ---------- pointer handling ---------- */
  var pts = {}, nPts = 0, drag = null, pinch = null;
  function startPinch() {
    var ids = Object.keys(pts), a = pts[ids[0]], b = pts[ids[1]], r = svg.getBoundingClientRect();
    var mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
    pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, k0: view.k, wx: (mx - view.x) / view.k, wy: (my - view.y) / view.k };
  }
  svg.addEventListener('pointerdown', function (e) {
    try { svg.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
    if (!pts[e.pointerId]) nPts++;
    pts[e.pointerId] = { x: e.clientX, y: e.clientY };
    if (nPts === 2) { drag = null; showPreview(null); startPinch(); return; }
    if (nPts > 2) return;
    var w = wpos(e.clientX, e.clientY);
    var ha = C.atomAt(mol, w.x, w.y, Math.max(12, 20 / view.k));
    var hb = ha ? null : C.bondAt(mol, w.x, w.y, Math.max(8, 12 / view.k));
    drag = { cx: e.clientX, cy: e.clientY, vx: view.x, vy: view.y, w: w, atomId: ha ? ha.id : 0, bondId: hb ? hb.id : 0, moved: false, mode: 'tap' };
    if (tool === 'select') {
      if (ha) {
        drag.mode = 'move'; selClean();
        drag.group = (sel && sel.atoms.indexOf(ha.id) >= 0) ? sel.atoms.slice() : [ha.id]; drag.orig = {};
        drag.group.forEach(function (id) { var q = C.getAtom(mol, id); drag.orig[id] = { x: q.x, y: q.y }; });
      } else drag.mode = (selMode === 'box' && !hb) ? 'box' : 'pan';
    }
    else if (tool === 'bond') { if (ha || !hb) drag.mode = 'bond'; }
  });
  svg.addEventListener('pointermove', function (e) {
    if (!pts[e.pointerId]) return;
    pts[e.pointerId] = { x: e.clientX, y: e.clientY };
    if (pinch && nPts >= 2) {
      var ids = Object.keys(pts), a = pts[ids[0]], b = pts[ids[1]], r = svg.getBoundingClientRect();
      var k = Math.max(0.2, Math.min(6, pinch.k0 * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.d0)));
      var mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
      view.k = k; view.x = mx - pinch.wx * k; view.y = my - pinch.wy * k; render(); return;
    }
    if (!drag) return;
    var dx = e.clientX - drag.cx, dy = e.clientY - drag.cy;
    if (!drag.moved && Math.hypot(dx, dy) > 8) { drag.moved = true; if (drag.mode === 'tap') drag.mode = 'pan'; }
    if (!drag.moved) return;
    if (drag.mode === 'pan') { view.x = drag.vx + dx; view.y = drag.vy + dy; render(); }
    else if (drag.mode === 'move') {
      if (!drag.cp) { checkpoint(); drag.cp = true; }
      var w = wpos(e.clientX, e.clientY), ddx = w.x - drag.w.x, ddy = w.y - drag.w.y;
      drag.group.forEach(function (id) { var q = C.getAtom(mol, id); if (q) { q.x = drag.orig[id].x + ddx; q.y = drag.orig[id].y + ddy; } });
      if (drag.group.length === 1) sel = { atoms: drag.group.slice(), bonds: [] };
      render();
    } else if (drag.mode === 'box') {
      drag.w2 = wpos(e.clientX, e.clientY); showRect(drag.w, drag.w2);
    } else if (drag.mode === 'bond') {
      var w2 = wpos(e.clientX, e.clientY), S = drag.atomId ? C.getAtom(mol, drag.atomId) : drag.w;
      var ang = Math.round(Math.atan2(w2.y - S.y, w2.x - S.x) / (Math.PI / 12)) * (Math.PI / 12);
      var t = C.atomAt(mol, w2.x, w2.y, 18 / view.k); if (t && t.id === drag.atomId) t = null;
      var ex = t ? t.x : S.x + L * Math.cos(ang), ey = t ? t.y : S.y + L * Math.sin(ang);
      drag.preview = { x1: S.x, y1: S.y, x2: ex, y2: ey, endAtom: t ? t.id : 0 }; showPreview(drag.preview);
    }
  });
  function endPointer(e, cancelled) {
    if (!pts[e.pointerId]) return;
    delete pts[e.pointerId]; nPts = Math.max(0, nPts - 1);
    if (pinch) { if (nPts < 2) pinch = null; drag = null; if (nPts === 0) showPreview(null); return; }
    var d = drag; drag = null; showPreview(null);
    if (!d || cancelled) return;
    if (d.mode === 'move') { if (d.moved) changed(); else doTap(d); return; }
    if (d.mode === 'box') {
      if (!d.moved) { doTap(d); return; }
      var x0 = Math.min(d.w.x, d.w2.x), x1 = Math.max(d.w.x, d.w2.x), y0 = Math.min(d.w.y, d.w2.y), y1 = Math.max(d.w.y, d.w2.y), ids = {};
      sel = { atoms: [], bonds: [] };
      mol.atoms.forEach(function (q) { if (q.x >= x0 && q.x <= x1 && q.y >= y0 && q.y <= y1) { sel.atoms.push(q.id); ids[q.id] = 1; } });
      mol.bonds.forEach(function (k) { if (ids[k.a] && ids[k.b]) sel.bonds.push(k.id); });
      selClean(); render(); if (sel) toast(sel.atoms.length + ' atoms selected'); return;
    }
    if (d.mode === 'bond') {
      if (d.moved) commitDragBond(d); else if (d.atomId) tapBondOnAtom(d.atomId); else tapBondOnEmpty(d.w);
      return;
    }
    if (!d.moved) doTap(d);
  }
  svg.addEventListener('pointerup', function (e) { endPointer(e, false); });
  svg.addEventListener('pointercancel', function (e) { endPointer(e, true); });
  svg.addEventListener('wheel', function (e) {
    e.preventDefault(); var r = svg.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    var k = Math.max(0.2, Math.min(6, view.k * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
    view.x = mx - (mx - view.x) * k / view.k; view.y = my - (my - view.y) * k / view.k; view.k = k; render();
  }, { passive: false });
  window.addEventListener('keydown', function (e) {
    if (!$('#modal').hidden) return;
    var mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') deleteSelected();
  });
  window.addEventListener('resize', render);

  /* ---------- files out ---------- */
  function blobToBase64(blob) {
    return new Promise(function (res, rej) {
      var r = new FileReader(); r.onload = function () { res(String(r.result).split(',')[1]); }; r.onerror = rej; r.readAsDataURL(blob);
    });
  }
  function isNative() { var c = window.Capacitor; return !!(c && typeof c.isNativePlatform === 'function' && c.isNativePlatform()); }
  function deliver(blob, filename) {
    if (isNative()) {
      var P = window.Capacitor.Plugins || {};
      if (!P.Filesystem || !P.Share) { toast('Share plugin missing in this build'); return Promise.resolve(); }
      return blobToBase64(blob).then(function (data) {
        return P.Filesystem.writeFile({ path: filename, data: data, directory: 'CACHE' });
      }).then(function (res) {
        return P.Share.share({ title: filename, files: [res.uri], dialogTitle: 'Save or share ' + filename });
      }).catch(function (err) {
        var msg = String((err && err.message) || err); if (/cancel|dismiss/i.test(msg)) return; toast('Could not export: ' + msg);
      });
    }
    var url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
    return Promise.resolve();
  }
  function svgToPng(m, cb) {
    var out = C.buildSVG(m, { color: settings.color, transparent: settings.transparent, scale: settings.scale, model: settings.view === 'ball' });
    var blob = new Blob([out.svg], { type: 'image/svg+xml;charset=utf-8' }), url = URL.createObjectURL(blob), img = new Image();
    img.onload = function () {
      var cv = document.createElement('canvas'); cv.width = out.width; cv.height = out.height;
      cv.getContext('2d').drawImage(img, 0, 0, out.width, out.height); URL.revokeObjectURL(url);
      cv.toBlob(function (b) { cb(b); }, 'image/png');
    };
    img.onerror = function () { URL.revokeObjectURL(url); toast('Could not render image'); };
    img.src = url;
  }
  function safeName(n) { return (n || 'structure').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'structure'; }
  function openExport() {
    if (!mol.atoms.length) { toast('Draw something first'); return; }
    var body = el('div'), pv = el('div', { class: 'preview' });
    pv.innerHTML = C.buildSVG(mol, { color: settings.color, transparent: false, scale: 1, model: settings.view === 'ball' }).svg; body.appendChild(pv);
    var fi = C.formulaInfo(mol), nameRow = el('div', { class: 'row' }), name = el('input', { type: 'text', value: fi.plain.replace(/[^\w]/g, '') || 'structure' });
    nameRow.appendChild(el('div', { class: 'grow' })); nameRow.firstChild.appendChild(name); body.appendChild(el('h4', null, 'File name')); body.appendChild(nameRow);
    var rs0 = el('div', { class: 'row' }), vs = el('select', null, '<option value="skel">Skeletal formula</option><option value="ball">Ball and stick model</option>');
    vs.value = settings.view; rs0.appendChild(el('span', null, 'Style')); rs0.appendChild(vs); body.appendChild(rs0);
    vs.onchange = function () { settings.view = vs.value; lsSet(KEY_SET, settings); setView(settings.view); pv.innerHTML = C.buildSVG(mol, { color: settings.color, transparent: false, scale: 1, model: settings.view === 'ball' }).svg; };
    var r1 = el('div', { class: 'row' });
    var scale = el('select', null, '<option value="2">2\u00D7</option><option value="3">3\u00D7</option><option value="4">4\u00D7</option><option value="6">6\u00D7</option>');
    scale.value = String(settings.scale); scale.onchange = function () { settings.scale = +scale.value; lsSet(KEY_SET, settings); };
    var tl = el('label', { class: 'chk' }), tc = el('input', { type: 'checkbox', checked: settings.transparent });
    tc.onchange = function () { settings.transparent = tc.checked; lsSet(KEY_SET, settings); };
    tl.appendChild(tc); tl.appendChild(document.createTextNode('Transparent background'));
    r1.appendChild(el('span', null, 'PNG size')); r1.appendChild(scale); r1.appendChild(tl); body.appendChild(r1);
    var r2 = el('div', { class: 'row' });
    var bp = el('button', { class: 'accent' }, 'PNG image'), bs = el('button', null, 'SVG vector'), bm = el('button', null, 'MOL file'), bj = el('button', null, 'Editable (.json)');
    bp.onclick = function () { svgToPng(mol, function (b) { deliver(b, safeName(name.value) + '.png'); }); };
    bs.onclick = function () { deliver(new Blob([C.buildSVG(mol, { color: settings.color, transparent: settings.transparent, scale: 1, model: settings.view === 'ball' }).svg], { type: 'image/svg+xml' }), safeName(name.value) + '.svg'); };
    bm.onclick = function () { deliver(new Blob([C.toMol(mol, name.value)], { type: 'chemical/x-mdl-molfile' }), safeName(name.value) + '.mol'); };
    bj.onclick = function () { deliver(new Blob([JSON.stringify({ app: 'molsketch', v: 1, mol: mol })], { type: 'application/json' }), safeName(name.value) + '.json'); };
    [bp, bs, bm, bj].forEach(function (b) { r2.appendChild(b); }); body.appendChild(r2);
    body.appendChild(el('p', { class: 'note' }, isNative() ?
      'A share sheet opens: choose Files, Drive, Gallery or any app to keep or send the image. PNG and SVG are for sharing; to edit a drawing later, use Save (it goes to Library) or the Editable .json.' : 'The file downloads to your browser\u2019s download folder.'));
    openSheet('Export', body);
  }

  /* ---------- library (local storage) ---------- */
  function loadLib() { var l = lsGet(KEY_LIB, []); return Array.isArray(l) ? l : []; }
  function saveLib(l) { if (!lsSet(KEY_LIB, l)) toast('Storage is full \u2013 export a backup and delete old items'); }
  function loadIntoCanvas(m, meta) {
    sel = null; mutate(function () { mol = m; });
    cur = meta ? { id: meta.id, name: meta.name } : { id: null, name: '' }; dirty = false; flushSave(); fitView();
  }
  function newDrawing() {
    function go() { loadIntoCanvas(C.newMol(), null); toast('New drawing'); }
    if (dirty && mol.atoms.length) confirmBox('Start a new drawing', 'You have unsaved changes. Start a new drawing anyway? (Undo can bring the old one back.)', 'New drawing', go); else go();
  }
  function saveDrawing(asNew) {
    if (!mol.atoms.length) { toast('Nothing to save yet'); return; }
    var lib = loadLib(), existing = null;
    lib.forEach(function (x) { if (x.id === cur.id) existing = x; });
    if (existing && !asNew) {
      existing.mol = C.clone(mol); existing.t = Date.now(); saveLib(lib); dirty = false; flushSave(); render(); toast('Saved \u201C' + existing.name + '\u201D'); return;
    }
    askText(asNew ? 'Save as a new drawing' : 'Name this drawing', asNew ? (cur.name ? cur.name + ' copy' : '') : cur.name, 'Save', function (n) {
      var l = loadLib(), same = null;
      l.forEach(function (x) { if (x.name.toLowerCase() === n.toLowerCase()) same = x; });
      function write() {
        var l2 = loadLib(), it = null;
        if (same) l2.forEach(function (x) { if (x.id === same.id) it = x; });
        if (it) { it.mol = C.clone(mol); it.t = Date.now(); }
        else { it = { id: Date.now().toString(36), name: n, t: Date.now(), mol: C.clone(mol) }; l2.push(it); }
        saveLib(l2); cur = { id: it.id, name: it.name }; dirty = false; flushSave(); render(); toast('Saved \u201C' + it.name + '\u201D');
      }
      if (same) confirmBox('Replace drawing', 'A drawing named \u201C' + same.name + '\u201D already exists. Replace it?', 'Replace', write); else write();
    });
  }
  function openLibrary() {
    var body = el('div'), lib = loadLib();
    var row = el('div', { class: 'row' }), sv = el('button', { class: 'accent' }, 'Save current'), sa = el('button', null, 'Save as\u2026'), nw = el('button', null, 'New drawing');
    sv.onclick = function () { closeSheet(); saveDrawing(false); };
    sa.onclick = function () { closeSheet(); saveDrawing(true); };
    nw.onclick = function () { closeSheet(); newDrawing(); };
    row.appendChild(sv); row.appendChild(sa); row.appendChild(nw); body.appendChild(row);
    body.appendChild(el('p', { class: 'note' }, 'Open a saved drawing to edit it, then press Save to update it. The canvas also autosaves on its own.'));
    body.appendChild(el('h4', null, 'Saved on this device (' + lib.length + ')'));
    if (!lib.length) body.appendChild(el('p', { class: 'note' }, 'Nothing saved yet. Draw something, then press Save.'));
    lib.slice().sort(function (a, b) { return b.t - a.t; }).forEach(function (it) {
      var r = el('div', { class: 'lib-item' }), th = el('div', { class: 'thumb' }), meta = el('div', { class: 'meta' });
      th.innerHTML = C.buildSVG(it.mol, { transparent: true, scale: 1, pad: 12 }).svg;
      meta.innerHTML = '<b></b><span></span>'; meta.firstChild.textContent = it.name + (it.id === cur.id ? ' (open)' : '');
      meta.lastChild.innerHTML = C.formulaInfo(it.mol).html + ' \u00B7 ' + new Date(it.t).toLocaleDateString();
      var op = el('button', { class: 'accent' }, 'Edit'), rn = el('button', null, 'Rename'), de = el('button', { class: 'danger' }, 'Delete');
      op.onclick = function () { closeSheet(); loadIntoCanvas(C.clone(it.mol), it); toast('Opened \u201C' + it.name + '\u201D'); };
      rn.onclick = function () {
        askText('Rename drawing', it.name, 'Rename', function (n) {
          var l = loadLib(); l.forEach(function (x) { if (x.id === it.id) x.name = n; }); saveLib(l);
          if (cur.id === it.id) { cur.name = n; flushSave(); render(); } openLibrary();
        });
      };
      de.onclick = function () {
        confirmBox('Delete drawing', 'Delete \u201C' + it.name + '\u201D from this device?', 'Delete', function () {
          saveLib(loadLib().filter(function (x) { return x.id !== it.id; })); if (cur.id === it.id) { cur.id = null; flushSave(); render(); } openLibrary();
        });
      };
      var acts = el('div', { class: 'acts' }); acts.appendChild(op); acts.appendChild(rn); acts.appendChild(de);
      meta.appendChild(acts); r.appendChild(th); r.appendChild(meta); body.appendChild(r);
    });
    body.appendChild(el('h4', null, 'Backup'));
    var br = el('div', { class: 'row' }), bk = el('button', null, 'Back up all'), rs = el('button', null, 'Restore / import file');
    bk.onclick = function () {
      deliver(new Blob([JSON.stringify({ app: 'molsketch', v: 1, library: loadLib(), current: mol })], { type: 'application/json' }), 'molsketch-backup-' + new Date().toISOString().slice(0, 10) + '.json');
    };
    rs.onclick = function () { $('#file').click(); };
    br.appendChild(bk); br.appendChild(rs); body.appendChild(br);
    openSheet('Library', body);
  }
  $('#file').addEventListener('change', function () {
    var f = this.files && this.files[0]; this.value = ''; if (!f) return;
    var r = new FileReader();
    r.onload = function () {
      try {
        var txt = String(r.result), data = null;
        if (/^\s*[\{\[]/.test(txt)) data = JSON.parse(txt);
        if (data && data.library) {
          var l = loadLib(), have = {}; l.forEach(function (x) { have[x.id] = 1; });
          data.library.forEach(function (x) { if (x && x.mol && !have[x.id]) l.push(x); });
          saveLib(l); toast('Imported ' + data.library.length + ' drawings');
          if (data.current && data.current.atoms) loadIntoCanvas(data.current);
        } else if (data && data.mol && data.mol.atoms) { closeSheet(); loadIntoCanvas(data.mol); toast('Drawing loaded'); }
        else if (data && data.atoms) { closeSheet(); loadIntoCanvas(data); toast('Drawing loaded'); }
        else { var m = C.fromMol(txt); closeSheet(); loadIntoCanvas(m); toast('MOL file loaded'); }
      } catch (err) { toast('Could not read that file'); }
    };
    r.readAsText(f);
  });

  /* ---------- menu ---------- */
  function openMenu() {
    var body = el('div');
    function chk(label, key) {
      var l = el('label', { class: 'chk' }), c = el('input', { type: 'checkbox', checked: !!settings[key] });
      c.onchange = function () { settings[key] = c.checked; lsSet(KEY_SET, settings); render(); };
      l.appendChild(c); l.appendChild(document.createTextNode(label)); body.appendChild(l);
    }
    chk('Colour atoms (N blue, O red, \u2026)', 'color');
    var r = el('div', { class: 'row' }), nw = el('button', null, 'New drawing'), fit = el('button', null, 'Fit to screen'), imp = el('button', null, 'Open a file\u2026'), clr = el('button', { class: 'danger' }, 'Clear canvas');
    nw.onclick = function () { closeSheet(); newDrawing(); };
    fit.onclick = function () { closeSheet(); fitView(); };
    imp.onclick = function () { $('#file').click(); };
    clr.onclick = function () {
      if (!mol.atoms.length) { closeSheet(); return; }
      confirmBox('Clear canvas', 'Remove everything from the canvas? You can still press Undo.', 'Clear', function () { sel = null; mutate(function () { mol = C.newMol(); }); fitView(); });
    };
    r.appendChild(nw); r.appendChild(fit); r.appendChild(imp); r.appendChild(clr); body.appendChild(r);
    body.appendChild(el('h4', null, 'Gestures'));
    body.appendChild(el('p', { class: 'note' }, 'Bond tool: drag from an atom or blank space (snaps to 15\u00B0). Tap an atom to grow a chain. Tap a bond to cycle single, double and triple. Select tool: tap, or switch to Box and drag to select an area; Select all, then Delete, removes the whole drawing. Two fingers pan and zoom.'));
    body.appendChild(el('h4', null, 'Storage'));
    body.appendChild(el('p', { class: 'note' }, 'Everything works offline. The canvas autosaves on this device, and named drawings live in the Library. Clearing app data or uninstalling deletes them, so use Library \u203A Back up all now and then.'));
    openSheet('Menu', body);
  }

  function setView(v) {
    settings.view = v; lsSet(KEY_SET, settings);
    var bs = document.querySelectorAll('#viewseg button');
    for (var i = 0; i < bs.length; i++) bs[i].className = bs[i].getAttribute('data-v') === v ? 'on' : '';
    render();
  }
  /* ---------- wire up ---------- */
  $('#b-undo').onclick = undo; $('#b-redo').onclick = redo;
  $('#b-save').onclick = function () { saveDrawing(false); }; $('#b-lib').onclick = openLibrary; $('#b-export').onclick = openExport; $('#b-more').onclick = openMenu;
  Array.prototype.forEach.call(document.querySelectorAll('#viewseg button'), function (b) { b.onclick = function () { setView(b.getAttribute('data-v')); toast(b.getAttribute('data-v') === 'ball' ? 'Ball and stick view (hydrogens shown)' : 'Skeletal view'); }; });
  $('#b-zin').onclick = function () { zoomBy(1.25); }; $('#b-zout').onclick = function () { zoomBy(0.8); }; $('#b-fit').onclick = fitView;

  (function init() {
    var s = lsGet(KEY_SET, null); if (s) for (var k in s) settings[k] = s[k];
    var saved = lsGet(KEY_CUR, null); if (saved && saved.atoms && saved.bonds) mol = saved;
    var meta = lsGet(KEY_META, null); if (meta) { cur = { id: meta.id || null, name: meta.name || '' }; dirty = !!meta.dirty; }
    buildTools(); buildOpts(); setView(settings.view || 'skel'); fitView();
  })();
})();
