/* MolSketch – chemistry core (no dependencies, works fully offline) */
(function (root) {
  'use strict';
  var L = 40; // standard bond length (px)
  var VALS = {
    C: [4], N: [3], O: [2], S: [2, 4, 6], P: [3, 5], F: [1], Cl: [1, 3, 5, 7], Br: [1, 3, 5, 7],
    I: [1, 3, 5, 7], B: [3], Si: [4], H: [1], Se: [2, 4, 6]
  };
  var MASS = {
    H: 1.008, B: 10.81, C: 12.011, N: 14.007, O: 15.999, F: 18.998, Na: 22.990, Mg: 24.305, Si: 28.085,
    P: 30.974, S: 32.06, Cl: 35.45, K: 39.098, Ca: 40.078, Fe: 55.845, Cu: 63.546, Zn: 65.38,
    Se: 78.971, Br: 79.904, I: 126.904, Li: 6.94, Al: 26.982, Mn: 54.938, Co: 58.933, Ni: 58.693,
    Ag: 107.868, Au: 196.967, Pt: 195.084, Pd: 106.42, Sn: 118.71, Hg: 200.592, Pb: 207.2, Ti: 47.867,
    Cr: 51.996, V: 50.942, As: 74.922, Be: 9.012, He: 4.003, Ne: 20.18, Ar: 39.948
  };
  var COLORS = {
    C: '#111111', H: '#555555', N: '#2040d0', O: '#d02020', S: '#a67c00', P: '#e07000', F: '#2a9d2a',
    Cl: '#2a9d2a', Br: '#a03020', I: '#6a2aa0', B: '#c07050', Si: '#808060', Se: '#c07000'
  };
  var CLIP = 10;

  function newMol() { return { atoms: [], bonds: [], nid: 1 }; }
  function clone(m) { return JSON.parse(JSON.stringify(m)); }
  function getAtom(m, id) { for (var i = 0; i < m.atoms.length; i++) if (m.atoms[i].id === id) return m.atoms[i]; return null; }
  function getBond(m, id) { for (var i = 0; i < m.bonds.length; i++) if (m.bonds[i].id === id) return m.bonds[i]; return null; }
  function addAtom(m, x, y, el) { var a = { id: m.nid++, x: x, y: y, el: el || 'C', q: 0 }; m.atoms.push(a); return a; }
  function bondBetween(m, a, b) {
    for (var i = 0; i < m.bonds.length; i++) { var k = m.bonds[i]; if ((k.a === a && k.b === b) || (k.a === b && k.b === a)) return k; }
    return null;
  }
  function addBond(m, a, b, o, s) {
    if (a === b) return null;
    var k = bondBetween(m, a, b); if (k) return k;
    k = { id: m.nid++, a: a, b: b, o: o || 1, s: s || 0 }; m.bonds.push(k); return k;
  }
  function removeAtom(m, id) {
    m.atoms = m.atoms.filter(function (a) { return a.id !== id; });
    m.bonds = m.bonds.filter(function (k) { return k.a !== id && k.b !== id; });
  }
  function removeBond(m, id) { m.bonds = m.bonds.filter(function (k) { return k.id !== id; }); }
  function neighbors(m, id) {
    var r = [];
    for (var i = 0; i < m.bonds.length; i++) { var k = m.bonds[i]; if (k.a === id) r.push(k.b); else if (k.b === id) r.push(k.a); }
    return r;
  }
  function bondSum(m, id) {
    var s = 0; for (var i = 0; i < m.bonds.length; i++) { var k = m.bonds[i]; if (k.a === id || k.b === id) s += k.o; } return s;
  }
  function atomAt(m, x, y, r) {
    var best = null, bd = r * r;
    for (var i = 0; i < m.atoms.length; i++) {
      var a = m.atoms[i], d = (a.x - x) * (a.x - x) + (a.y - y) * (a.y - y);
      if (d <= bd) { bd = d; best = a; }
    }
    return best;
  }
  function distSeg(px, py, ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    var t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }
  function bondAt(m, x, y, r) {
    var best = null, bd = r;
    for (var i = 0; i < m.bonds.length; i++) {
      var k = m.bonds[i], a = getAtom(m, k.a), b = getAtom(m, k.b); if (!a || !b) continue;
      var d = distSeg(x, y, a.x, a.y, b.x, b.y); if (d <= bd) { bd = d; best = k; }
    }
    return best;
  }

  /* ---- valence / hydrogens ---- */
  function implicitH(m, a) {
    var list = VALS[a.el]; if (!list) return 0;
    var q = a.q || 0, sum = bondSum(m, a.id), vals;
    if (a.el === 'C' || a.el === 'Si') vals = [list[0] - Math.abs(q)];
    else if (a.el === 'B') vals = [list[0] - q];
    else vals = list.map(function (v) { return v + q; });
    for (var i = 0; i < vals.length; i++) if (vals[i] >= sum) return vals[i] - sum;
    return 0;
  }

  /* ---- formula & mass ---- */
  function formulaInfo(m) {
    var cnt = {}, q = 0, mass = 0, i;
    for (i = 0; i < m.atoms.length; i++) {
      var a = m.atoms[i]; cnt[a.el] = (cnt[a.el] || 0) + 1;
      var h = implicitH(m, a); if (h) cnt.H = (cnt.H || 0) + h; q += a.q || 0;
    }
    var els = Object.keys(cnt);
    els.sort(function (x, y) {
      if (cnt.C) { if (x === 'C') return -1; if (y === 'C') return 1; if (x === 'H') return -1; if (y === 'H') return 1; }
      return x < y ? -1 : x > y ? 1 : 0;
    });
    var plain = '', html = '';
    els.forEach(function (e) {
      mass += (MASS[e] || 0) * cnt[e];
      plain += e + (cnt[e] > 1 ? cnt[e] : '');
      html += e + (cnt[e] > 1 ? '<sub>' + cnt[e] + '</sub>' : '');
    });
    if (q) { var t = (Math.abs(q) > 1 ? Math.abs(q) : '') + (q > 0 ? '+' : '\u2212'); plain += ' (' + t + ')'; html += '<sup>' + t + '</sup>'; }
    return { empty: !m.atoms.length, plain: plain, html: html, mass: mass, charge: q };
  }

  /* ---- geometry helpers ---- */
  function gapAngle(m, id, forRing) {
    var a = getAtom(m, id);
    var nb = neighbors(m, id).map(function (n) { return getAtom(m, n); }).filter(Boolean);
    if (!nb.length) return forRing ? -Math.PI / 2 : -Math.PI / 6;
    var ang = nb.map(function (n) { return Math.atan2(n.y - a.y, n.x - a.x); }).sort(function (p, q) { return p - q; });
    if (ang.length === 1) {
      var phi = ang[0];
      if (forRing) return phi + Math.PI;
      var score = function (c) {
        var x = a.x + L * Math.cos(c), y = a.y + L * Math.sin(c), md = 1e9;
        for (var i = 0; i < m.atoms.length; i++) { var o = m.atoms[i]; if (o.id !== a.id) md = Math.min(md, Math.hypot(o.x - x, o.y - y)); }
        return Math.round(md / 4) * 4 + 0.01 * Math.cos(c);
      };
      var c1 = phi + 2 * Math.PI / 3, c2 = phi - 2 * Math.PI / 3;
      return score(c1) >= score(c2) ? c1 : c2;
    }
    var best = 0, bestGap = -1;
    for (var i = 0; i < ang.length; i++) {
      var a0 = ang[i], a1 = i + 1 < ang.length ? ang[i + 1] : ang[0] + 2 * Math.PI, gap = a1 - a0;
      if (gap > bestGap) { bestGap = gap; best = a0 + gap / 2; }
    }
    return best;
  }

  /* ---- rings ---- */
  function placeRing(m, n, cx, cy, a0, dir, d, aromatic) {
    var R = d / (2 * Math.sin(Math.PI / n)), ids = [], k;
    for (k = 0; k < n; k++) {
      var ang = a0 + dir * 2 * Math.PI * k / n, x = cx + R * Math.cos(ang), y = cy + R * Math.sin(ang);
      var at = atomAt(m, x, y, 9); if (!at) at = addAtom(m, x, y, 'C'); ids.push(at.id);
    }
    for (k = 0; k < n; k++) {
      var a = ids[k], b = ids[(k + 1) % n];
      if (a === b || bondBetween(m, a, b)) continue;
      var o = 1;
      if (aromatic && k % 2 === 0 && bondSum(m, a) + 2 <= 4 && bondSum(m, b) + 2 <= 4) o = 2;
      addBond(m, a, b, o, 0);
    }
    return ids;
  }
  function ringFree(m, n, x, y, aromatic) { return placeRing(m, n, x, y, -Math.PI / 2, 1, L, aromatic); }
  function ringOnAtom(m, n, atomId, aromatic) {
    var A = getAtom(m, atomId), dir = gapAngle(m, atomId, true), R = L / (2 * Math.sin(Math.PI / n));
    return placeRing(m, n, A.x + R * Math.cos(dir), A.y + R * Math.sin(dir), dir + Math.PI, 1, L, aromatic);
  }
  function ringOnBond(m, n, bondId, aromatic) {
    var k = getBond(m, bondId), A = getAtom(m, k.a), B = getAtom(m, k.b);
    var d = Math.hypot(B.x - A.x, B.y - A.y), mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
    var ux = (B.x - A.x) / d, uy = (B.y - A.y) / d, nx = -uy, ny = ux, ap = d / (2 * Math.tan(Math.PI / n));
    function minDist(s) {
      var cx = mx + s * nx * ap, cy = my + s * ny * ap, md = 1e9;
      for (var i = 0; i < m.atoms.length; i++) { var o = m.atoms[i]; if (o.id !== A.id && o.id !== B.id) md = Math.min(md, Math.hypot(o.x - cx, o.y - cy)); }
      return md;
    }
    var s = minDist(1) >= minDist(-1) ? 1 : -1, cx = mx + s * nx * ap, cy = my + s * ny * ap;
    var a0 = Math.atan2(A.y - cy, A.x - cx), b0 = Math.atan2(B.y - cy, B.x - cx), diff = b0 - a0;
    while (diff > Math.PI) diff -= 2 * Math.PI; while (diff < -Math.PI) diff += 2 * Math.PI;
    return placeRing(m, n, cx, cy, a0, diff > 0 ? 1 : -1, d, aromatic);
  }

  /* ---- SVG rendering ---- */
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
  function f(n) { return Math.round(n * 100) / 100; }
  function ln(x1, y1, x2, y2, c1, c2, w) {
    var ws = w ? ' stroke-width="' + w + '"' : '';
    if (c1 === c2) return '<line x1="' + f(x1) + '" y1="' + f(y1) + '" x2="' + f(x2) + '" y2="' + f(y2) + '" stroke="' + c1 + '"' + ws + '/>';
    var mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    return ln(x1, y1, mx, my, c1, c1, w) + ln(mx, my, x2, y2, c2, c2, w);
  }
  function atomInfo(m) {
    var info = {};
    m.atoms.forEach(function (a) {
      var nb = neighbors(m, a.id).map(function (id) { return getAtom(m, id); }).filter(Boolean), sx = 0;
      nb.forEach(function (n) { sx += n.x - a.x; });
      info[a.id] = { nb: nb, h: implicitH(m, a), show: a.el !== 'C' || nb.length === 0 || (a.q || 0) !== 0, side: sx > 1 ? 'l' : 'r' };
    });
    return info;
  }
  function bondMarkup(m, k, info, colorOn, spread) {
    var S = spread || 1;
    var A = getAtom(m, k.a), B = getAtom(m, k.b); if (!A || !B) return '';
    var dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy); if (d < 1) return '';
    var ux = dx / d, uy = dy / d, px = -uy, py = ux;
    var cA = colorOn ? (COLORS[A.el] || '#111') : '#111', cB = colorOn ? (COLORS[B.el] || '#111') : '#111';
    var iA = info[A.id], iB = info[B.id], clipA = iA.show ? CLIP : 0, clipB = iB.show ? CLIP : 0;
    function seg(off, sa, sb, w) {
      return ln(A.x + ux * (clipA + sa) + px * off, A.y + uy * (clipA + sa) + py * off,
        B.x - ux * (clipB + sb) + px * off, B.y - uy * (clipB + sb) + py * off, cA, cB, w);
    }
    if (k.s === 1) {
      var sx = A.x + ux * clipA, sy = A.y + uy * clipA, ex = B.x - ux * clipB, ey = B.y - uy * clipB;
      return '<polygon points="' + f(sx + px * 0.6) + ',' + f(sy + py * 0.6) + ' ' + f(ex + px * 5) + ',' + f(ey + py * 5) + ' ' +
        f(ex - px * 5) + ',' + f(ey - py * 5) + ' ' + f(sx - px * 0.6) + ',' + f(sy - py * 0.6) + '" fill="' + cA + '" stroke="' + cA + '" stroke-width="0.8" stroke-linejoin="round"/>';
    }
    if (k.s === 2) {
      var out = '', n = 7, s0x = A.x + ux * clipA, s0y = A.y + uy * clipA, e0x = B.x - ux * clipB, e0y = B.y - uy * clipB;
      for (var i = 0; i < n; i++) {
        var t = (i + 0.7) / n, cx = s0x + (e0x - s0x) * t, cy = s0y + (e0y - s0y) * t, hw = 0.6 + 4.6 * t;
        out += ln(cx - px * hw, cy - py * hw, cx + px * hw, cy + py * hw, t < 0.5 ? cA : cB, t < 0.5 ? cA : cB, 1.7);
      }
      return out;
    }
    if (k.o === 1) return seg(0, 0, 0, k.w ? 4.8 : 0);
    if (k.o === 3) return seg(0, 0, 0) + seg(5.5 * S, 0, 0) + seg(-5.5 * S, 0, 0);
    var sum = 0, j;
    for (j = 0; j < iA.nb.length; j++) if (iA.nb[j].id !== B.id) sum += Math.sign(ux * (iA.nb[j].y - A.y) - uy * (iA.nb[j].x - A.x));
    for (j = 0; j < iB.nb.length; j++) if (iB.nb[j].id !== A.id) sum += Math.sign(ux * (iB.nb[j].y - B.y) - uy * (iB.nb[j].x - B.x));
    var sym = sum === 0 || (iA.show && iA.nb.length === 1) || (iB.show && iB.nb.length === 1);
    if (sym) return seg(3.3 * S, 0, 0) + seg(-3.3 * S, 0, 0);
    var sh = Math.min(8, d * 0.18);
    return seg(0, 0, 0) + seg((sum > 0 ? 1 : -1) * 6.5 * S, sh, sh);
  }
  function atomMarkup(a, inf, colorOn) {
    if (!inf.show) return '';
    var col = colorOn ? (COLORS[a.el] || '#111') : '#111', hw = a.el.length > 1 ? 10 : 6.5, y = a.y + 6.2;
    var common = ' fill="' + col + '" stroke="none" font-family="Arial, Helvetica, sans-serif" font-size="18"';
    var s = '<text x="' + f(a.x) + '" y="' + f(y) + '" text-anchor="middle"' + common + '>' + esc(a.el) + '</text>';
    var hExtra = 0;
    if (inf.h > 0) {
      var hs = 'H' + (inf.h > 1 ? '<tspan font-size="12" dy="4">' + inf.h + '</tspan>' : '');
      if (inf.side === 'r') { s += '<text x="' + f(a.x + hw) + '" y="' + f(y) + '" text-anchor="start"' + common + '>' + hs + '</text>'; hExtra = inf.h > 1 ? 20 : 12; }
      else s += '<text x="' + f(a.x - hw) + '" y="' + f(y) + '" text-anchor="end"' + common + '>' + hs + '</text>';
    }
    var q = a.q || 0;
    if (q) {
      var t = (Math.abs(q) > 1 ? Math.abs(q) : '') + (q > 0 ? '+' : '\u2212');
      s += '<text x="' + f(a.x + hw + hExtra + 1) + '" y="' + f(a.y - 5) + '" text-anchor="start" fill="' + col + '" stroke="none" font-family="Arial, Helvetica, sans-serif" font-size="13">' + t + '</text>';
    }
    return s;
  }

  /* ---- ball & stick model ---- */
  var CPK = { C: '#555a5f', H: '#f4f4f4', N: '#3050f8', O: '#ff2a2a', S: '#e6c200', P: '#ff8000', F: '#90e050', Cl: '#1ff01f',
    Br: '#a62929', I: '#940094', B: '#ffb5b5', Si: '#f0c8a0', Se: '#ffa100' };
  var RAD = { C: 12, H: 7.5, N: 11.5, O: 11, S: 15, P: 14, F: 10, Cl: 14, Br: 16, I: 18, B: 12, Si: 15, Se: 16 };
  var HB = 28; // C-H stick length in the model view
  function mix(hex, t, to) {
    var a = parseInt(hex.slice(1), 16), b = parseInt(to.slice(1), 16), out = 0, sh;
    for (sh = 16; sh >= 0; sh -= 8) { var x = (a >> sh) & 255, y = (b >> sh) & 255; out |= Math.round(x + (y - x) * t) << sh; }
    return '#' + ('000000' + out.toString(16)).slice(-6);
  }
  function hAtoms(m) {
    var out = [];
    m.atoms.forEach(function (a) {
      var h = implicitH(m, a); if (!h) return;
      var angs = neighbors(m, a.id).map(function (id) { return getAtom(m, id); }).filter(Boolean)
        .map(function (n) { return Math.atan2(n.y - a.y, n.x - a.x); }).sort(function (p, q) { return p - q; });
      var start = -Math.PI / 2, gap = 2 * Math.PI, i;
      if (angs.length) {
        gap = -1;
        for (i = 0; i < angs.length; i++) {
          var a0 = angs[i], a1 = i + 1 < angs.length ? angs[i + 1] : angs[0] + 2 * Math.PI;
          if (a1 - a0 > gap) { gap = a1 - a0; start = a0; }
        }
      }
      for (i = 0; i < h; i++) {
        var ang = angs.length ? start + gap * (i + 1) / (h + 1) : start + gap * i / h;
        out.push({ x: a.x + HB * Math.cos(ang), y: a.y + HB * Math.sin(ang), from: a });
      }
    });
    return out;
  }
  function modelMarkup(m) {
    var hs = hAtoms(m), defs = '', used = {}, info = atomInfo(m), id;
    for (id in info) info[id].show = false;
    function grad(e) {
      if (used[e]) return; used[e] = 1; var c = CPK[e] || '#c08cd0';
      defs += '<radialGradient id="mb-' + e + '" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="' + mix(c, 0.6, '#ffffff') + '"/><stop offset="0.55" stop-color="' + c +
        '"/><stop offset="1" stop-color="' + mix(c, 0.5, '#000000') + '"/></radialGradient>';
    }
    var sticks = '';
    m.bonds.forEach(function (k) { var k2 = {}; for (var p in k) k2[p] = k[p]; k2.w = 0; sticks += bondMarkup(m, k2, info, false, 1.5); });
    hs.forEach(function (h) { sticks += ln(h.from.x, h.from.y, h.x, h.y, '#111', '#111'); });
    var dark = sticks.replace(/#111/g, '#3c4144'), light = sticks.replace(/#111/g, '#cfd4d7');
    var out = '<g fill="none" stroke-linecap="round" stroke-width="5.6">' + dark + '</g><g fill="none" stroke-linecap="round" stroke-width="3.2">' + light + '</g>';
    function ball(x, y, e) {
      grad(e); return '<circle cx="' + f(x) + '" cy="' + f(y) + '" r="' + (RAD[e] || 12) + '" fill="url(#mb-' + e + ')" stroke="rgba(0,0,0,.28)" stroke-width="0.8"/>';
    }
    hs.forEach(function (h) { out += ball(h.x, h.y, 'H'); });
    m.atoms.forEach(function (a) {
      out += ball(a.x, a.y, a.el);
      var q = a.q || 0;
      if (q) out += '<text x="' + f(a.x + (RAD[a.el] || 12) - 1) + '" y="' + f(a.y - (RAD[a.el] || 12) + 3) + '" fill="#10262a" stroke="none" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="700">' +
        (Math.abs(q) > 1 ? Math.abs(q) : '') + (q > 0 ? '+' : '\u2212') + '</text>';
    });
    return '<defs>' + defs + '</defs>' + out;
  }

  /* ---- chair / boat templates ---- */
  function templateCoords(key) {
    var i, P, front = 0;
    if (key === 'boat') {
      // bow, back-left, back-right, stern, front-right, front-left (hand-placed, y down)
      P = [[-1.7, -0.5], [-0.6, -0.1], [0.6, -0.1], [1.7, -0.5], [0.7, 0.7], [-0.7, 0.7]]; front = 4;
    } else {
      var R = 1.45, gam = 30 * Math.PI / 180, beta = 1.05, pts = [];
      for (i = 0; i < 6; i++) {
        var th = i * Math.PI / 3, z = ((i % 2) ? -1 : 1) * 0.4 * (key === 'chairf' ? -1 : 1), x = R * Math.cos(th), y = R * Math.sin(th);
        pts.push({ x: x * Math.cos(beta) - y * Math.sin(beta), d: x * Math.sin(beta) + y * Math.cos(beta), z: z });
      }
      P = pts.map(function (p) { return [p.x, -(p.z * Math.cos(gam) + p.d * Math.sin(gam))]; });
      var fd = 1e9;
      for (i = 0; i < 6; i++) { var dd = (pts[i].d + pts[(i + 1) % 6].d) / 2; if (dd < fd - 1e-9) { fd = dd; front = i; } }
    }
    var tot = 0, cx = 0, cy = 0;
    for (i = 0; i < 6; i++) { var q = P[(i + 1) % 6]; tot += Math.hypot(q[0] - P[i][0], q[1] - P[i][1]); cx += P[i][0] / 6; cy += P[i][1] / 6; }
    var sc = L / (tot / 6);
    return { pts: P.map(function (p) { return [(p[0] - cx) * sc, (p[1] - cy) * sc]; }), bold: front };
  }
  function templateFree(m, key, x, y) {
    var t = templateCoords(key), ids = [], i;
    for (i = 0; i < 6; i++) ids.push(addAtom(m, x + t.pts[i][0], y + t.pts[i][1], 'C').id);
    for (i = 0; i < 6; i++) { var b = addBond(m, ids[i], ids[(i + 1) % 6], 1, 0); if (i === t.bold) b.w = 1; }
    return ids;
  }

  function markup(m, opts) {
    opts = opts || {}; if (opts.model) return modelMarkup(m);
    var info = atomInfo(m), s = '<g fill="none" stroke="#111" stroke-width="2" stroke-linecap="round">';
    m.bonds.forEach(function (k) { s += bondMarkup(m, k, info, opts.color); });
    s += '</g>';
    m.atoms.forEach(function (a) { s += atomMarkup(a, info[a.id], opts.color); });
    return s;
  }
  function bbox(m, pad) {
    if (!m.atoms.length) return { x: 0, y: 0, w: 100, h: 100 };
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    m.atoms.forEach(function (a) { x0 = Math.min(x0, a.x); y0 = Math.min(y0, a.y); x1 = Math.max(x1, a.x); y1 = Math.max(y1, a.y); });
    pad = pad == null ? 30 : pad;
    return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
  }
  function buildSVG(m, o) {
    o = o || {}; var b = bbox(m, (o.pad == null ? 30 : o.pad) + (o.model ? 16 : 0)), sc = o.scale || 1;
    var bg = o.transparent ? '' : '<rect x="' + f(b.x) + '" y="' + f(b.y) + '" width="' + f(b.w) + '" height="' + f(b.h) + '" fill="#ffffff"/>';
    return { svg: '<svg xmlns="http://www.w3.org/2000/svg" width="' + Math.round(b.w * sc) + '" height="' + Math.round(b.h * sc) + '" viewBox="' +
      f(b.x) + ' ' + f(b.y) + ' ' + f(b.w) + ' ' + f(b.h) + '">' + bg + markup(m, { color: o.color, model: o.model }) + '</svg>',
      width: Math.round(b.w * sc), height: Math.round(b.h * sc) };
  }

  /* ---- MOL (V2000) ---- */
  function pl(v, n) { v = String(v); while (v.length < n) v = ' ' + v; return v; }
  function pr(v, n) { v = String(v); while (v.length < n) v += ' '; return v; }
  function toMol(m, name) {
    var idx = {}, out = [name || 'MolSketch', '  MolSketch', ''], chg = [];
    m.atoms.forEach(function (a, i) { idx[a.id] = i + 1; if (a.q) chg.push([i + 1, a.q]); });
    out.push(pl(m.atoms.length, 3) + pl(m.bonds.length, 3) + '  0  0  0  0  0  0  0  0999 V2000');
    m.atoms.forEach(function (a) {
      out.push(pl((a.x / L * 1.5).toFixed(4), 10) + pl((-a.y / L * 1.5).toFixed(4), 10) + pl('0.0000', 10) + ' ' + pr(a.el, 3) + ' 0  0  0  0  0  0  0  0  0  0  0  0');
    });
    m.bonds.forEach(function (k) {
      out.push(pl(idx[k.a], 3) + pl(idx[k.b], 3) + pl(k.o, 3) + pl(k.s === 1 ? 1 : k.s === 2 ? 6 : 0, 3) + '  0  0  0');
    });
    for (var i = 0; i < chg.length; i += 8) {
      var part = chg.slice(i, i + 8);
      out.push('M  CHG' + pl(part.length, 3) + part.map(function (e) { return ' ' + pl(e[0], 3) + ' ' + pl(e[1], 3); }).join(''));
    }
    out.push('M  END');
    return out.join('\n') + '\n';
  }
  function fromMol(text) {
    var lines = text.replace(/\r/g, '').split('\n');
    var cl = lines[3] || '', na = parseInt(cl.substr(0, 3), 10), nb = parseInt(cl.substr(3, 3), 10);
    if (!(na > 0)) throw new Error('Not a MOL V2000 file');
    var m = newMol(), ids = [], i, tmp = [];
    for (i = 0; i < na; i++) {
      var l = lines[4 + i] || '';
      tmp.push({ x: parseFloat(l.substr(0, 10)), y: parseFloat(l.substr(10, 10)), el: (l.substr(31, 3).trim() || 'C'), q: 0 });
    }
    var bonds = [];
    for (i = 0; i < nb; i++) {
      var b = lines[4 + na + i] || '';
      bonds.push({ a: parseInt(b.substr(0, 3), 10) - 1, b: parseInt(b.substr(3, 3), 10) - 1, o: Math.min(3, Math.max(1, parseInt(b.substr(6, 3), 10) || 1)), st: parseInt(b.substr(9, 3), 10) || 0 });
    }
    for (i = 4 + na + nb; i < lines.length; i++) {
      if (lines[i].indexOf('M  CHG') === 0) {
        var n = parseInt(lines[i].substr(6, 3), 10);
        for (var j = 0; j < n; j++) { var at = parseInt(lines[i].substr(10 + j * 8, 3), 10) - 1, v = parseInt(lines[i].substr(14 + j * 8, 3), 10); if (tmp[at]) tmp[at].q = v; }
      }
    }
    var avg = 0; bonds.forEach(function (k) { var p = tmp[k.a], q = tmp[k.b]; if (p && q) avg += Math.hypot(p.x - q.x, p.y - q.y); });
    avg = bonds.length ? avg / bonds.length : 1.5; if (!avg) avg = 1.5;
    var sc = L / avg;
    tmp.forEach(function (t) { var a = addAtom(m, t.x * sc, -t.y * sc, t.el); a.q = t.q; ids.push(a.id); });
    bonds.forEach(function (k) { if (ids[k.a] && ids[k.b]) addBond(m, ids[k.a], ids[k.b], k.o, k.st === 1 ? 1 : k.st === 6 ? 2 : 0); });
    return m;
  }

  var api = {
    L: L, MASS: MASS, COLORS: COLORS, newMol: newMol, clone: clone, getAtom: getAtom, getBond: getBond,
    addAtom: addAtom, addBond: addBond, bondBetween: bondBetween, removeAtom: removeAtom, removeBond: removeBond,
    neighbors: neighbors, bondSum: bondSum, atomAt: atomAt, bondAt: bondAt, implicitH: implicitH, formulaInfo: formulaInfo,
    gapAngle: gapAngle, ringFree: ringFree, ringOnAtom: ringOnAtom, ringOnBond: ringOnBond, markup: markup, bbox: bbox,
    buildSVG: buildSVG, toMol: toMol, fromMol: fromMol, templateCoords: templateCoords, templateFree: templateFree
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Chem = api;
})(typeof window !== 'undefined' ? window : this);
