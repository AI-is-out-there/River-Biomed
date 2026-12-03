/* RIVER MedTech AI — hyperbolic (Poincaré disk) explorer of FDA AI medical devices.
   Method: hierarchy FDA → panel → product code → device; each subtree gets an angular
   sector proportional to its leaves; depth maps to the disk radius rho = tanh(depth·ℓ/2);
   a Möbius transform moves the focus (focus + context); edges are hyperbolic geodesics.
   Approach after D2718281828nis/Educational-Live-Demo (MIT), re-implemented for this site. */
(function () {
  'use strict';

  var ELL = 1.15;               // curvature scale for depth → radius
  var MAX_FOCUS = 0.96;         // keep the focus inside the disk
  var ZOOM_MIN = 0.7, ZOOM_MAX = 3.2;
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Poincaré disk geometry ---------- */
  // Möbius translation of the unit disk: (z + a) / (1 + conj(a)·z)
  function mobius(z, a) {
    var n0 = z[0] + a[0], n1 = z[1] + a[1];
    var d0 = 1 + a[0] * z[0] + a[1] * z[1], d1 = a[0] * z[1] - a[1] * z[0];
    var den = d0 * d0 + d1 * d1;
    if (den < 1e-12) return [z[0], z[1]];
    return [(n0 * d0 + n1 * d1) / den, (n1 * d0 - n0 * d1) / den];
  }

  function clampFocus(f) {
    var n = Math.hypot(f[0], f[1]);
    return n > MAX_FOCUS ? [f[0] * MAX_FOCUS / n, f[1] * MAX_FOCUS / n] : f;
  }

  /* Trace the geodesic between disk points p and q onto ctx (screen = c + z·R).
     A geodesic is an arc of the circle orthogonal to the unit circle through p and q,
     i.e. the circle through p, q and the inversion p/|p|². */
  function traceGeodesic(ctx, p, q, cx, cy, R) {
    var cross = p[0] * q[1] - p[1] * q[0];
    var np = p[0] * p[0] + p[1] * p[1], nq = q[0] * q[0] + q[1] * q[1];
    ctx.moveTo(cx + p[0] * R, cy + p[1] * R);
    if (Math.abs(cross) < 1e-6 || Math.max(np, nq) < 1e-8) {
      ctx.lineTo(cx + q[0] * R, cy + q[1] * R);
      return;
    }
    var base = np > nq ? p : q, nb = Math.max(np, nq);
    var r = [base[0] / nb, base[1] / nb];
    var ax = p[0], ay = p[1], bx = q[0], by = q[1], rx = r[0], ry = r[1];
    var d = 2 * (ax * (by - ry) + bx * (ry - ay) + rx * (ay - by));
    if (Math.abs(d) < 1e-12) { ctx.lineTo(cx + q[0] * R, cy + q[1] * R); return; }
    var a2 = ax * ax + ay * ay, b2 = bx * bx + by * by, r2 = rx * rx + ry * ry;
    var ux = (a2 * (by - ry) + b2 * (ry - ay) + r2 * (ay - by)) / d;
    var uy = (a2 * (rx - bx) + b2 * (ax - rx) + r2 * (bx - ax)) / d;
    var rad = Math.hypot(ax - ux, ay - uy);
    if (rad * R > 1e5) { ctx.lineTo(cx + q[0] * R, cy + q[1] * R); return; }
    var t1 = Math.atan2(ay - uy, ax - ux), t2 = Math.atan2(by - uy, bx - ux);
    var diff = t2 - t1;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    ctx.arc(cx + ux * R, cy + uy * R, rad * R, t1, t1 + diff, diff < 0);
  }

  /* ---------- Hierarchy and layout ---------- */
  function buildTree(data) {
    var root = { id: 'root', type: 'root', depth: 0, children: [], leaves: 0 };
    var nodes = [root], byId = { root: root };
    var panels = data.panels.map(function (p, i) {
      var n = { id: 'p:' + i, type: 'panel', panel: p, depth: 1, parent: root, children: [], leaves: 0, codes: {} };
      root.children.push(n); nodes.push(n); byId[n.id] = n;
      return n;
    });
    var years = data.devices.map(function (d) { return +d[5].slice(0, 4); });
    var yMin = Math.min.apply(null, years), yMax = Math.max.apply(null, years);

    data.devices.forEach(function (d) {
      var panel = panels[d[3]];
      var code = panel.codes[d[4]];
      if (!code) {
        code = { id: 'c:' + d[3] + ':' + d[4], type: 'code', code: d[4], depth: 2, parent: panel, children: [], leaves: 0 };
        panel.codes[d[4]] = code; panel.children.push(code); nodes.push(code); byId[code.id] = code;
      }
      var age = yMax > yMin ? (yMax - +d[5].slice(0, 4)) / (yMax - yMin) : 0;
      var dev = {
        id: d[0], type: 'device', depth: 3 + 0.9 * age, parent: code, children: [],
        name: d[1], company: d[2], date: d[5], predicates: d[6], preds: [], succ: []
      };
      code.children.push(dev); nodes.push(dev); byId[dev.id] = dev;
    });

    // predicate links inside the dataset
    nodes.forEach(function (n) {
      if (n.type !== 'device') return;
      n.predicates.forEach(function (pid) {
        var p = byId[pid];
        if (p && p.type === 'device' && p !== n) { n.preds.push(p); p.succ.push(n); }
      });
    });

    // leaves, then sort codes inside a panel by size (largest first)
    (function count(n) {
      if (n.type === 'device') { n.leaves = 1; return 1; }
      n.leaves = n.children.reduce(function (s, c) { return s + count(c); }, 0);
      return n.leaves;
    })(root);
    panels.forEach(function (p) { p.children.sort(function (a, b) { return b.leaves - a.leaves || a.code.localeCompare(b.code); }); });

    return { root: root, nodes: nodes, byId: byId, panels: panels, yearRange: [yMin, yMax] };
  }

  // Angular sectors proportional to (padded) leaf counts; positions on the disk.
  function layout(tree) {
    function weight(n) { return n.type === 'panel' ? n.leaves + 5 : n.type === 'code' ? n.leaves + 1 : 1; }
    (function place(n, a0, a1) {
      n.angle = (a0 + a1) / 2;
      var rho = n.depth === 0 ? 0 : Math.tanh(n.depth * ELL / 2);
      n.z = [rho * Math.cos(n.angle), rho * Math.sin(n.angle)];
      var total = n.children.reduce(function (s, c) { return s + weight(c); }, 0);
      var a = a0;
      n.children.forEach(function (c) {
        var w = (a1 - a0) * weight(c) / total;
        place(c, a, a + w);
        a += w;
      });
    })(tree.root, -Math.PI / 2, Math.PI * 1.5);
  }

  /* ---------- Explorer ---------- */
  function Explorer(opts) {
    this.api = opts.api;          // { t, pick, fmt, fmtDate, lang }
    this.canvas = opts.canvas;
    this.info = opts.info;
    this.status = opts.status;
    this.panelSelect = opts.panelSelect;
    this.ctx = this.canvas.getContext('2d');
    this.tree = buildTree(opts.data);
    this.data = opts.data;
    layout(this.tree);
    this.focus = [0, 0];
    this.zoom = 1;
    this.selected = this.tree.root;
    this.hover = null;
    this.lineage = null;
    this.drag = null;
    this.anim = 0;
    this.frame = 0;
    this.screen = [];
    this.bind();
    this.resize();
    this.renderPanelSelect();
    this.renderInfo();
  }

  Explorer.prototype.colors = function () {
    var cs = getComputedStyle(this.canvas);
    function v(name, fallback) { return (cs.getPropertyValue(name) || '').trim() || fallback; }
    return {
      disk: v('--hx-disk', '#0C1A26'), rim: v('--hx-rim', '#29404E'), edge: v('--hx-edge', '#35566B'),
      node: v('--hx-node', '#5E8FB3'), focus: v('--hx-focus', '#D5AD5B'), text: v('--hx-text', '#EEF4F8'),
      muted: v('--hx-muted', '#91A5B1'), sel: v('--hx-sel', '#FFFFFF')
    };
  };

  Explorer.prototype.resize = function () {
    var box = this.canvas.parentElement;
    var w = Math.max(260, box.clientWidth);
    var h = Math.round(Math.min(w, 640));
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = w; this.h = h;
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.request();
  };

  Explorer.prototype.request = function () {
    var self = this;
    if (this.frame) return;
    this.frame = window.requestAnimationFrame(function () { self.frame = 0; self.draw(); });
  };

  Explorer.prototype.radius = function () { return (Math.min(this.w, this.h) / 2 - 14) * this.zoom; };

  Explorer.prototype.view = function (n) { return mobius(n.z, this.focus); };

  Explorer.prototype.isFocusPanel = function (n) {
    var p = n.type === 'panel' ? n : n.type === 'code' ? n.parent : n.type === 'device' ? n.parent.parent : null;
    return !!(p && p.panel.focus);
  };

  Explorer.prototype.draw = function () {
    var ctx = this.ctx, c = this.colors(), self = this;
    var cx = this.w / 2, cy = this.h / 2, R = this.radius();
    ctx.clearRect(0, 0, this.w, this.h);

    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = c.disk; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = c.rim; ctx.stroke();

    var nodes = this.tree.nodes;
    var view = new Array(nodes.length);
    for (var i = 0; i < nodes.length; i++) view[i] = this.view(nodes[i]);
    nodes.forEach(function (n, k) { n._w = view[k]; });

    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R + 1, 0, Math.PI * 2); ctx.clip();

    // tree edges: device → code (faint), code → panel, panel → root
    ctx.strokeStyle = c.edge;
    [['device', 0.22, 0.6], ['code', 0.55, 0.9], ['panel', 0.8, 1.3]].forEach(function (spec) {
      ctx.globalAlpha = spec[1]; ctx.lineWidth = spec[2];
      ctx.beginPath();
      nodes.forEach(function (n) { if (n.type === spec[0]) traceGeodesic(ctx, n._w, n.parent._w, cx, cy, R); });
      ctx.stroke();
    });
    ctx.globalAlpha = 1;

    // predicate lineage of the selected device
    if (this.lineage) {
      ctx.strokeStyle = c.focus; ctx.lineWidth = 1.6; ctx.globalAlpha = 0.95;
      ctx.beginPath();
      this.lineage.edges.forEach(function (e) { traceGeodesic(ctx, e[0]._w, e[1]._w, cx, cy, R); });
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // nodes
    var screen = [];
    var base = { root: 9, panel: 11, code: 7, device: 4.2 };
    var min = { root: 6, panel: 3, code: 1.8, device: 1 };
    nodes.forEach(function (n) {
      var w = n._w, s = 1 - (w[0] * w[0] + w[1] * w[1]);
      var extra = n.type === 'device' ? Math.min(3, Math.sqrt(n.succ.length)) : 0;
      var size = Math.max(min[n.type], (base[n.type] + extra) * s * 1.25);
      var x = cx + w[0] * R, y = cy + w[1] * R;
      n._s = s; n._x = x; n._y = y; n._r = size;
      screen.push(n);
      var inLineage = self.lineage && self.lineage.set.has(n);
      ctx.beginPath(); ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fillStyle = n.type === 'root' ? c.text : (self.isFocusPanel(n) || inLineage) ? c.focus : c.node;
      ctx.globalAlpha = n.type === 'device' && self.lineage && !inLineage ? 0.45 : 1;
      ctx.fill();
      ctx.globalAlpha = 1;
      if (n === self.selected || n === self.hover) {
        ctx.lineWidth = 2; ctx.strokeStyle = c.sel;
        ctx.beginPath(); ctx.arc(x, y, size + 3, 0, Math.PI * 2); ctx.stroke();
      }
    });
    this.screen = screen;
    ctx.restore(); // labels may extend past the disk; they are kept inside the canvas instead

    // labels: only where the hyperbolic scale leaves room, in priority order, without overlaps
    ctx.textBaseline = 'middle';
    var rank = { root: 1, panel: 2, code: 3, device: 4 };
    var candidates = nodes.filter(function (n) {
      if (n === self.selected || n === self.hover || n.type === 'root') return true;
      if (n.type === 'panel') return n._s > 0.1;
      if (n.type === 'code') return n._s > 0.4;
      return n._s > 0.7;
    }).sort(function (a, b) {
      var pa = a === self.selected ? 0 : a === self.hover ? 0.5 : rank[a.type];
      var pb = b === self.selected ? 0 : b === self.hover ? 0.5 : rank[b.type];
      return pa - pb || b._s - a._s || b.leaves - a.leaves;
    });
    var placed = [], deviceLabels = 0;
    function free(box) {
      if (box.x < 2 || box.x + box.w > self.w - 2 || box.y < 2 || box.y + box.h > self.h - 2) return false;
      for (var k = 0; k < placed.length; k++) {
        var o = placed[k];
        if (box.x < o.x + o.w && o.x < box.x + box.w && box.y < o.y + o.h && o.y < box.y + box.h) return false;
      }
      return true;
    }
    candidates.forEach(function (n) {
      var always = n === self.selected || n === self.hover;
      if (n.type === 'device' && !always && deviceLabels >= 30) return;
      var text = self.label(n, always);
      ctx.font = (n.type === 'panel' || n.type === 'root' ? '600 13px ' : n.type === 'code' ? '600 11px ' : '11px ') + 'system-ui, -apple-system, "Segoe UI", sans-serif';
      var tw = ctx.measureText(text).width, th = n.type === 'panel' || n.type === 'root' ? 16 : 14;
      var preferRight = n._x >= cx - 2, gap = n._r + 5, box = null, right = preferRight;
      [preferRight, !preferRight].some(function (r) {
        var bx = r ? n._x + gap : n._x - gap - tw;
        var b = { x: bx - 2, y: n._y - th / 2, w: tw + 4, h: th };
        if (free(b) || (always && b.x >= 2 && b.x + b.w <= self.w - 2)) { box = b; right = r; return true; }
        return false;
      });
      if (!box) return;
      placed.push(box);
      if (n.type === 'device' && !always) deviceLabels++;
      ctx.textAlign = right ? 'left' : 'right';
      var tx = right ? n._x + gap : n._x - gap;
      ctx.lineWidth = 3; ctx.strokeStyle = c.disk; ctx.strokeText(text, tx, n._y);
      ctx.fillStyle = n.type === 'device' && !always ? c.muted : c.text;
      ctx.fillText(text, tx, n._y);
    });
  };

  Explorer.prototype.label = function (n, full) {
    var api = this.api;
    if (n.type === 'root') return 'FDA AI · ' + api.fmt(n.leaves);
    if (n.type === 'panel') return api.pick(n.panel) + ' · ' + api.fmt(n.leaves);
    if (n.type === 'code') return n.code + ' · ' + api.fmt(n.leaves);
    var name = n.name;
    if (!full && name.length > 26) name = name.slice(0, 25) + '…';
    return name;
  };

  /* ---------- selection, focus animation ---------- */
  Explorer.prototype.focusOn = function (n) {
    var target = clampFocus([-n.z[0], -n.z[1]]);
    var self = this, from = this.focus.slice(), t0 = null, dur = 520;
    window.cancelAnimationFrame(this.anim);
    if (reduceMotion) { this.focus = target; this.request(); return; }
    function step(ts) {
      if (t0 === null) t0 = ts;
      var p = Math.min(1, (ts - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      self.focus = clampFocus([from[0] + (target[0] - from[0]) * e, from[1] + (target[1] - from[1]) * e]);
      self.draw();
      if (p < 1) self.anim = window.requestAnimationFrame(step);
    }
    this.anim = window.requestAnimationFrame(step);
  };

  Explorer.prototype.select = function (n, opts) {
    if (!n) return;
    this.selected = n;
    this.lineage = n.type === 'device' ? this.computeLineage(n) : null;
    if (!opts || opts.focus !== false) this.focusOn(n);
    if (this.panelSelect) {
      var p = n.type === 'panel' ? n : n.type === 'code' ? n.parent : n.type === 'device' ? n.parent.parent : null;
      this.panelSelect.value = p ? p.id : '';
    }
    this.renderInfo();
    this.request();
  };

  Explorer.prototype.computeLineage = function (n) {
    var set = new Set([n]), edges = [], up = 0, down = 0;
    (function walk(start, dir) {
      var stack = [start];
      while (stack.length) {
        var cur = stack.pop();
        var next = dir === 'up' ? cur.preds : cur.succ;
        next.forEach(function (m) {
          edges.push([cur, m]);
          if (!set.has(m)) { set.add(m); stack.push(m); up++; }
        });
      }
    })(n, 'up');
    (function walk(start) {
      var stack = [start], seen = new Set([start]);
      while (stack.length) {
        var cur = stack.pop();
        cur.succ.forEach(function (m) {
          edges.push([cur, m]);
          if (!seen.has(m)) { seen.add(m); set.add(m); stack.push(m); down++; }
        });
      }
    })(n);
    return { set: set, edges: edges, up: up, down: down };
  };

  Explorer.prototype.reset = function () {
    this.zoom = 1;
    this.select(this.tree.root);
  };

  Explorer.prototype.setZoom = function (z) {
    this.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
    this.request();
  };

  Explorer.prototype.hit = function (x, y) {
    var best = null, bestD = Infinity;
    for (var i = 0; i < this.screen.length; i++) {
      var n = this.screen[i];
      var d = Math.hypot(n._x - x, n._y - y);
      var tol = Math.max(n._r + 3, 7);
      if (d <= tol && d - n._r < bestD) { best = n; bestD = d - n._r; }
    }
    return best;
  };

  /* Keyboard tree navigation: ←/→ siblings, ↓ first child, ↑ parent. */
  Explorer.prototype.navigate = function (key) {
    var n = this.selected || this.tree.root;
    if (key === 'ArrowDown') { if (n.children.length) this.select(n.children[0]); return; }
    if (key === 'ArrowUp') { if (n.parent) this.select(n.parent); return; }
    var sibs = n.parent ? n.parent.children : [n];
    if (n.type === 'root') { this.select(this.tree.panels[key === 'ArrowRight' ? 0 : this.tree.panels.length - 1]); return; }
    var i = sibs.indexOf(n) + (key === 'ArrowRight' ? 1 : -1);
    this.select(sibs[(i + sibs.length) % sibs.length]);
  };

  Explorer.prototype.find = function (query) {
    var q = String(query || '').trim().toLowerCase();
    if (!q) return null;
    var exact = this.tree.byId[q.toUpperCase()];
    if (exact) return exact;
    var nodes = this.tree.nodes;
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.type === 'device' && (n.name.toLowerCase().indexOf(q) !== -1 || n.company.toLowerCase().indexOf(q) !== -1)) return n;
      if (n.type === 'code' && n.code.toLowerCase() === q) return n;
    }
    return null;
  };

  Explorer.prototype.bind = function () {
    var self = this, cv = this.canvas;
    function point(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

    cv.addEventListener('pointerdown', function (e) {
      var p = point(e);
      self.drag = { last: p, start: p, moved: false };
      window.cancelAnimationFrame(self.anim);
      if (e.pointerType === 'mouse') cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointermove', function (e) {
      var p = point(e);
      if (self.drag) {
        var dx = p.x - self.drag.last.x, dy = p.y - self.drag.last.y;
        if (Math.hypot(p.x - self.drag.start.x, p.y - self.drag.start.y) > 4) self.drag.moved = true;
        if (self.drag.moved) {
          var R = self.radius(), a = [dx / R * 0.9, dy / R * 0.9], n = Math.hypot(a[0], a[1]);
          if (n > 0.16) { a[0] *= 0.16 / n; a[1] *= 0.16 / n; }
          self.focus = clampFocus(mobius(self.focus, a));
          self.drag.last = p;
          self.request();
        }
      } else {
        var h = self.hit(p.x, p.y);
        if (h !== self.hover) { self.hover = h; cv.style.cursor = h ? 'pointer' : 'grab'; self.request(); }
      }
    });
    function end(e) {
      if (!self.drag) return;
      var d = self.drag; self.drag = null;
      if (!d.moved) { var p = point(e); var h = self.hit(p.x, p.y); if (h) self.select(h); }
      if (cv.hasPointerCapture && cv.hasPointerCapture(e.pointerId)) cv.releasePointerCapture(e.pointerId);
    }
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', function () { self.drag = null; });
    cv.addEventListener('pointerleave', function () { if (!self.drag && self.hover) { self.hover = null; self.request(); } });
    // Zoom only on pinch / ctrl+wheel so the page keeps scrolling normally.
    cv.addEventListener('wheel', function (e) {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      self.setZoom(self.zoom * (e.deltaY < 0 ? 1.1 : 0.9));
    }, { passive: false });
    cv.addEventListener('keydown', function (e) {
      if (['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].indexOf(e.key) !== -1) { e.preventDefault(); self.navigate(e.key); }
      else if (e.key === '+' || e.key === '=') { e.preventDefault(); self.setZoom(self.zoom * 1.2); }
      else if (e.key === '-') { e.preventDefault(); self.setZoom(self.zoom / 1.2); }
      else if (e.key === '0') { e.preventDefault(); self.reset(); }
      else if (e.key === 'Escape') { self.select(self.tree.root); }
    });
    var timer;
    window.addEventListener('resize', function () { clearTimeout(timer); timer = setTimeout(function () { self.resize(); }, 120); });
  };

  /* ---------- side panel ---------- */
  Explorer.prototype.renderPanelSelect = function () {
    var sel = this.panelSelect, api = this.api;
    if (!sel) return;
    var current = sel.value;
    sel.innerHTML = '';
    var all = document.createElement('option');
    all.value = ''; all.textContent = api.t('market.hxAll');
    sel.appendChild(all);
    this.tree.panels.forEach(function (p) {
      var o = document.createElement('option');
      o.value = p.id;
      o.textContent = api.pick(p.panel) + ' (' + api.fmt(p.leaves) + ')';
      sel.appendChild(o);
    });
    sel.value = current;
  };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function registryUrl(id) {
    if (/^K\d+$/.test(id)) return 'https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfpmn/pmn.cfm?ID=' + id;
    if (/^DEN\d+$/.test(id)) return 'https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfpmn/denovo.cfm?ID=' + id;
    return null;
  }

  Explorer.prototype.renderInfo = function () {
    var box = this.info, n = this.selected, api = this.api, self = this, t = api.t;
    if (!box || !n) return;
    box.innerHTML = '';
    function row(label, value) {
      var dl = box.querySelector('dl') || box.appendChild(el('dl', 'hx-dl'));
      dl.appendChild(el('dt', null, label));
      var dd = el('dd');
      if (value instanceof Node) dd.appendChild(value); else dd.textContent = value;
      dl.appendChild(dd);
    }
    var total = this.tree.root.leaves;

    if (n.type === 'root') {
      box.appendChild(el('p', 'hx-kicker', t('market.hxRoot')));
      box.appendChild(el('h4', null, api.fmt(total) + ' ' + t('market.hxDevices')));
      row(t('market.hxPanels'), api.fmt(this.tree.panels.length));
      row(t('market.hxCodes'), api.fmt(this.data.stats.codes));
      row(t('market.hxLinks'), api.fmt(this.data.stats.links));
      row(t('market.hxYears'), '\u2066' + this.tree.yearRange.join('–') + '\u2069');
      box.appendChild(el('p', 'hx-note', t('market.hxRootNote')));
    } else if (n.type === 'panel') {
      box.appendChild(el('p', 'hx-kicker', t('market.hxPanel')));
      box.appendChild(el('h4', null, api.pick(n.panel)));
      if (n.panel.focus) box.appendChild(el('p', 'hx-badge', t('market.hxFocus')));
      row(t('market.hxDevicesCap'), api.fmt(n.leaves) + ' (' + api.fmt(Math.round(1000 * n.leaves / total) / 10, { maximumFractionDigits: 1 }) + '%)');
      row(t('market.hxCodes'), api.fmt(n.children.length));
      row(t('market.hxTopCodes'), n.children.slice(0, 3).map(function (c) { return c.code + ' (' + api.fmt(c.leaves) + ')'; }).join(', '));
    } else if (n.type === 'code') {
      box.appendChild(el('p', 'hx-kicker', t('market.hxCode')));
      box.appendChild(el('h4', null, n.code));
      row(t('market.hxPanel'), api.pick(n.parent.panel));
      row(t('market.hxDevicesCap'), api.fmt(n.leaves));
      var ys = n.children.map(function (d) { return +d.date.slice(0, 4); });
      row(t('market.hxYears'), '\u2066' + Math.min.apply(null, ys) + '–' + Math.max.apply(null, ys) + '\u2069');
    } else {
      box.appendChild(el('p', 'hx-kicker', t('market.hxDevice')));
      box.appendChild(el('h4', null, n.name));
      row(t('market.hxCompany'), n.company);
      var url = registryUrl(n.id);
      if (url) {
        var a = el('a', null, n.id + ' ↗');
        a.href = url; a.target = '_blank'; a.rel = 'noopener';
        a.appendChild(el('span', 'visually-hidden', ' ' + t('a11y.newTab')));
        row(t('market.hxSubmission'), a);
      } else row(t('market.hxSubmission'), n.id);
      row(t('market.hxDate'), api.fmtDate(n.date));
      row(t('market.hxPanel'), api.pick(n.parent.parent.panel) + ' · ' + n.parent.code);
      var preds = el('span', 'hx-preds');
      if (!n.predicates.length) preds.textContent = '—';
      n.predicates.forEach(function (pid, i) {
        var target = self.tree.byId[pid];
        if (i) preds.appendChild(document.createTextNode(', '));
        if (target && target.type === 'device') {
          var b = el('button', 'hx-link', pid);
          b.type = 'button';
          b.addEventListener('click', function () { self.select(target); });
          preds.appendChild(b);
        } else preds.appendChild(document.createTextNode(pid));
      });
      row(t('market.hxPredicates'), preds);
      row(t('market.hxCitedBy'), api.fmt(n.succ.length));
      if (this.lineage) row(t('market.hxLineage'), t('market.hxUp') + ' ' + api.fmt(this.lineage.up) + ' · ' + t('market.hxDown') + ' ' + api.fmt(this.lineage.down));
    }
  };

  Explorer.prototype.refreshLang = function () {
    this.renderPanelSelect();
    this.renderInfo();
    this.request();
  };

  window.RiverHyper = {
    mobius: mobius,
    create: function (opts) { return new Explorer(opts); }
  };
})();
