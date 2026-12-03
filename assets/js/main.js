/* RIVER MedTech AI — site script. Plain JS, no dependencies. */
(function () {
  'use strict';

  /* Formspree endpoint, e.g. 'https://formspree.io/f/abcdwxyz'.
     TODO: set after creating the form in Formspree. While empty, the form
     shows "Форма не подключена" and offers a mailto: fallback. */
  var FORM_ENDPOINT = '';

  var LANG_KEY = 'river-medtech-lang';
  var LANGS = ['ru', 'en', 'ar', 'ky'];
  var RTL = { ar: true };
  // Number/date locale per language; Arabic keeps Latin digits so data reads the same in every language.
  var LOCALES = { ru: 'ru-RU', en: 'en-GB', ar: 'ar-AE-u-nu-latn', ky: 'ky-KG' };
  // If a text is missing in a language, show it in this one instead.
  var FALLBACK = { ru: 'en', en: 'ru', ar: 'en', ky: 'ru' };
  var OG_LOCALES = { ru: 'ru_RU', en: 'en_US', ar: 'ar_AE', ky: 'ky_KG' };
  var DATA_FILES = ['i18n', 'stats', 'fda_by_year', 'ru_clusters', 'markets', 'portfolio', 'site']; // fda_graph.json loads lazily
  var SVG_NS = 'http://www.w3.org/2000/svg';

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var state = { lang: 'ru', data: {}, countersAnimated: false, formStatus: null, menuOpen: false, hyper: null, hyperLoading: false };
  var revealObserver = null;

  /* ---------- helpers ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function storageGet(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }
  function storageSet(key, value) {
    try { window.localStorage.setItem(key, value); } catch (e) { /* private mode or blocked storage */ }
  }

  function locale() { return LOCALES[state.lang] || 'ru-RU'; }
  function fmt(n, opts) { return new Intl.NumberFormat(locale(), opts || { maximumFractionDigits: 0 }).format(n); }

  function lookup(lang, key) {
    var node = state.data.i18n && state.data.i18n[lang];
    var parts = key.split('.');
    for (var i = 0; i < parts.length; i++) {
      if (!node || typeof node !== 'object') return null;
      node = node[parts[i]];
    }
    return typeof node === 'string' ? node : null;
  }

  function t(key) {
    var v = lookup(state.lang, key);
    return v != null ? v : lookup(FALLBACK[state.lang], key);
  }

  /* Pick the current language from {ru, en, ar, ky}; plain strings pass through. */
  function pick(obj) {
    if (obj == null) return '';
    if (typeof obj === 'string') return obj;
    var order = [state.lang, FALLBACK[state.lang], 'ru', 'en'];
    for (var i = 0; i < order.length; i++) if (obj[order[i]] != null) return obj[order[i]];
    return '';
  }

  /* Plural-aware label: {one, few, many, other} per language. */
  function pluralLabel(label, n) {
    var forms = pick(label);
    if (typeof forms === 'string') return forms;
    var rule = new Intl.PluralRules(locale()).select(n);
    return forms[rule] || forms.other || forms.many || forms.one || '';
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'text') node.textContent = attrs[k];
        else if (k === 'class') node.className = attrs[k];
        else node.setAttribute(k, attrs[k]);
      });
    }
    (children || []).forEach(function (c) { if (c) node.appendChild(c); });
    return node;
  }

  function svg(tag, attrs, text) {
    var node = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    if (text != null) node.textContent = text;
    return node;
  }

  function formatDate(iso, opts) {
    var p = String(iso).split('-').map(Number);
    var d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    var o = opts || (state.lang === 'en' || state.lang === 'ar'
      ? { day: 'numeric', month: state.lang === 'ar' ? 'long' : 'short', year: 'numeric', timeZone: 'UTC' }
      : { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
    return new Intl.DateTimeFormat(locale(), o).format(d);
  }

  function loadJSON(name) {
    return fetch('assets/data/' + name + '.json', { credentials: 'same-origin' })
      .then(function (r) {
        if (!r.ok) throw new Error(name + '.json: HTTP ' + r.status);
        return r.json();
      })
      .then(function (json) { state.data[name] = json; })
      .catch(function (err) { console.warn('[RIVER] could not load data:', err.message); });
  }

  /* ---------- i18n ---------- */
  function applyTexts() {
    if (!state.data.i18n) return;
    $all('[data-i18n]').forEach(function (node) {
      var v = t(node.getAttribute('data-i18n'));
      if (v != null) node.textContent = v;
    });
    $all('[data-i18n-html]').forEach(function (node) {
      var v = t(node.getAttribute('data-i18n-html'));
      if (v != null) node.innerHTML = v; // trusted, same-origin i18n.json only
    });
    $all('[data-i18n-attr]').forEach(function (node) {
      node.getAttribute('data-i18n-attr').split(';').forEach(function (pair) {
        var bits = pair.split(':');
        var v = t(bits[1].trim());
        if (v != null) node.setAttribute(bits[0].trim(), v);
      });
    });
  }

  function setLang(lang, persist) {
    if (LANGS.indexOf(lang) === -1) lang = 'ru';
    state.lang = lang;
    document.documentElement.lang = lang;
    document.documentElement.dir = RTL[lang] ? 'rtl' : 'ltr';
    if (persist) storageSet(LANG_KEY, lang);

    applyTexts();
    var og = $('meta[property="og:locale"]');
    if (og) og.setAttribute('content', OG_LOCALES[lang]);

    $all('.lang-switch button').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-lang') === lang));
    });
    updateMenuLabel();
    renderAll();
  }

  function renderAll() {
    renderCounters();
    renderFdaMetrics();
    renderFdaChart();
    renderRuChart();
    renderMarkets();
    renderPortfolio();
    renderFooter();
    updateCalc();
    renderFormOffline();
    renderFormStatus();
    refreshErrors();
    if (state.hyper) state.hyper.refreshLang();
    renderHyperSource();
  }

  /* ---------- Counters ---------- */
  function renderCounters() {
    var list = $('#counters');
    var stats = state.data.stats;
    if (!list || !stats) return;
    list.innerHTML = '';
    var notes = [];
    var marks = ['¹', '²', '³', '⁴'];

    stats.hero.forEach(function (item) {
      var isDate = item.type === 'date';
      var valueText = isDate ? formatDate(item.value) : fmt(item.value);
      var value = el('span', { class: 'counter-value', text: valueText });
      if (!isDate) value.setAttribute('data-target', item.value);

      var labelText = isDate ? pick(item.label) : pluralLabel(item.label, item.value);
      var label = el('span', { class: 'counter-label', text: labelText });
      if (item.asOf) label.appendChild(el('span', { class: 'counter-date', text: ' (' + pick(item.asOf) + ')' }));

      var li = el('li', { class: 'counter' }, [value, label]);
      if (item.footnote) {
        var mark = marks[notes.length];
        notes.push(mark + ' ' + pick(item.footnote));
        var sup = el('sup', null, [el('a', { href: '#counters-note', text: mark, 'aria-label': (t('stats.footnote') || 'Footnote') + ' ' + notes.length })]);
        value.appendChild(sup);
      }
      list.appendChild(li);
    });

    var note = $('#counters-note');
    if (note) note.textContent = notes.join(' ');

    if (!state.countersAnimated) {
      state.countersAnimated = true;
      if (!reduceMotion) animateCounters(list);
    }
  }

  function animateCounters(list) {
    var nodes = $all('[data-target]', list);
    var start = null;
    var duration = 1100;
    function frame(ts) {
      if (start === null) start = ts;
      var p = Math.min(1, (ts - start) / duration);
      var eased = 1 - Math.pow(1 - p, 3);
      nodes.forEach(function (n) {
        if (!n.isConnected) return;
        var target = Number(n.getAttribute('data-target'));
        n.firstChild.nodeValue = fmt(Math.round(target * eased));
      });
      if (p < 1) window.requestAnimationFrame(frame);
    }
    window.requestAnimationFrame(frame);
  }

  function renderFdaMetrics() {
    var list = $('#fda-graph-metrics');
    var stats = state.data.stats;
    if (!list || !stats || !stats.fdaGraph) return;
    list.innerHTML = '';
    stats.fdaGraph.forEach(function (m) {
      list.appendChild(el('li', null, [
        el('span', { class: 'metric-value', text: fmt(m.value) }),
        el('span', { class: 'metric-label', text: pluralLabel(m.label, m.value) })
      ]));
    });
  }

  /* ---------- Charts (inline SVG) ---------- */
  function chartWidth(container) {
    return Math.max(280, Math.round(container.clientWidth || 600));
  }

  function dataTable(caption, headers, rows) {
    var table = el('table');
    table.appendChild(el('caption', { text: caption }));
    var thead = el('thead');
    var hr = el('tr');
    headers.forEach(function (h) { hr.appendChild(el('th', { scope: 'col', text: h })); });
    thead.appendChild(hr);
    table.appendChild(thead);
    var tbody = el('tbody');
    rows.forEach(function (r) {
      var tr = el('tr');
      r.forEach(function (c, i) { tr.appendChild(el(i === 0 ? 'th' : 'td', i === 0 ? { scope: 'row', text: c } : { text: c })); });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    // Tables ignore width:1px, so the wrapper carries the visually-hidden style.
    return el('div', { class: 'visually-hidden' }, [table]);
  }

  function niceMax(v) {
    var pow = Math.pow(10, Math.floor(Math.log10(v)));
    var steps = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
    for (var i = 0; i < steps.length; i++) if (steps[i] * pow >= v) return steps[i] * pow;
    return 10 * pow;
  }

  function renderFdaChart() {
    var box = $('#chart-fda');
    var src = state.data.fda_by_year;
    if (!box || !src) return;
    box.innerHTML = '';

    var W = chartWidth(box);
    var H = Math.round(Math.min(340, Math.max(240, W * 0.55)));
    var m = { top: 26, right: 4, bottom: 30, left: 4 };
    var data = src.data;
    var max = niceMax(Math.max.apply(null, data.map(function (d) { return d.count; })));
    var innerW = W - m.left - m.right;
    var innerH = H - m.top - m.bottom;
    var band = innerW / data.length;
    var barW = Math.max(8, band * 0.64);
    var shortYears = band < 38;

    var root = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, 'aria-hidden': 'true', focusable: 'false' });
    var defs = svg('defs');
    var pattern = svg('pattern', { id: 'hatch', width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' });
    pattern.appendChild(svg('rect', { class: 'hatch-bg', width: 6, height: 6 }));
    pattern.appendChild(svg('line', { class: 'hatch-line', x1: 0, y1: 0, x2: 0, y2: 6, 'stroke-width': 3 }));
    defs.appendChild(pattern);
    root.appendChild(defs);

    // light gridlines
    [0.5, 1].forEach(function (f) {
      var y = m.top + innerH - innerH * f;
      root.appendChild(svg('line', { class: 'axis', x1: m.left, x2: W - m.right, y1: y, y2: y, 'stroke-dasharray': '2 4' }));
    });

    data.forEach(function (d, i) {
      var h = Math.max(1, innerH * d.count / max);
      var x = m.left + band * i + (band - barW) / 2;
      var y = m.top + innerH - h;
      var partial = d.year === src.partialYear;
      var g = svg('g', { class: 'bar-g' });
      g.appendChild(svg('title', null, d.year + ': ' + fmt(d.count) + (partial ? ' — ' + (t('market.fdaPartial') || '') : '')));
      g.appendChild(svg('rect', { class: partial ? 'bar bar-partial' : 'bar bar-strong', x: x, y: y, width: barW, height: h, rx: 2 }));
      g.appendChild(svg('text', { class: 't-value', x: x + barW / 2, y: y - 6, 'text-anchor': 'middle', 'font-size': shortYears ? 10 : 12 }, fmt(d.count) + (partial ? '*' : '')));
      var yearLabel = shortYears ? '’' + String(d.year).slice(2) : String(d.year);
      g.appendChild(svg('text', { x: x + barW / 2, y: H - 10, 'text-anchor': 'middle' }, yearLabel));
      root.appendChild(g);
    });
    root.appendChild(svg('line', { class: 'axis', x1: m.left, x2: W - m.right, y1: m.top + innerH + 0.5, y2: m.top + innerH + 0.5 }));

    box.appendChild(root);
    box.appendChild(dataTable(t('market.fdaTitle') || '', [t('market.colYear') || 'Year', t('market.colCount') || 'Count'],
      data.map(function (d) { return [String(d.year) + (d.year === src.partialYear ? '*' : ''), fmt(d.count)]; })));

    var cap = $('#chart-fda-source');
    if (cap) {
      var parts = [];
      if (src.partialYear) parts.push('* ' + (t('market.fdaPartial') || '') + '.');
      parts.push(pick(src.source));
      if (src.asOf) parts.push((t('market.asOf') || '') + ' ' + formatDate(src.asOf) + '.');
      cap.textContent = parts.join(' ');
    }
  }

  function renderRuChart() {
    var box = $('#chart-ru');
    var src = state.data.ru_clusters;
    if (!box || !src) return;
    box.innerHTML = '';

    var W = chartWidth(box);
    var narrow = W < 460;
    var labelW = narrow ? 0 : Math.min(210, Math.round(W * 0.42));
    var valueW = 64;
    var barMaxW = W - labelW - valueW;
    var rowH = narrow ? 40 : 26;
    var headH = 34;
    var max = 0;
    src.clusters.forEach(function (c) { c.items.forEach(function (it) { max = Math.max(max, it.count); }); });

    var y = 0;
    var rows = [];
    var tableRows = [];
    src.clusters.forEach(function (c, ci) {
      var total = c.items.reduce(function (s, it) { return s + it.count; }, 0);
      rows.push({ head: true, text: pick(c.name) + ' · ' + fmt(total), y: y + (ci ? 10 : 0) });
      y += headH + (ci ? 10 : 0);
      c.items.forEach(function (it) {
        rows.push({ item: it, y: y });
        tableRows.push([pick(c.name), pick(it.name), fmt(it.count)]);
        y += rowH;
      });
    });
    var H = y + 4;

    var root = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, 'aria-hidden': 'true', focusable: 'false' });
    rows.forEach(function (r) {
      if (r.head) {
        root.appendChild(svg('text', { class: 't-head', x: 0, y: r.y + 20 }, r.text));
        root.appendChild(svg('line', { class: 'axis', x1: 0, x2: W, y1: r.y + 28.5, y2: r.y + 28.5 }));
        return;
      }
      var it = r.item;
      var name = pick(it.name);
      var barH = 14;
      var barY = narrow ? r.y + 20 : r.y + (rowH - barH) / 2;
      var barX = narrow ? 0 : labelW;
      var maxW = narrow ? W - valueW : barMaxW;
      var w = it.count ? Math.max(3, maxW * it.count / max) : 0;
      var g = svg('g', { class: 'bar-g' });
      g.appendChild(svg('title', null, name + ': ' + fmt(it.count)));
      g.appendChild(svg('text', { class: it.focus ? 't-focus' : '', x: narrow ? 0 : labelW - 10, y: narrow ? r.y + 14 : barY + 11, 'text-anchor': narrow ? 'start' : 'end' }, name));
      if (it.count) {
        g.appendChild(svg('rect', { class: it.focus ? 'bar bar-focus' : 'bar', x: barX, y: barY, width: w, height: barH, rx: 2 }));
      } else {
        g.appendChild(svg('rect', { class: 'empty-bar', x: barX + 0.5, y: barY + 0.5, width: 24, height: barH - 1, rx: 2 }));
        w = 24;
      }
      var valueText = fmt(it.count) + (it.count ? '' : ' — ' + (t('market.empty') || ''));
      g.appendChild(svg('text', { class: it.focus ? 't-value t-focus' : 't-value', x: barX + w + 8, y: barY + 11 }, valueText));
      root.appendChild(g);
    });

    box.appendChild(root);
    box.appendChild(dataTable(t('market.ruTitle') || '', [t('market.colCluster') || '', t('market.colArea') || '', t('market.colDevices') || ''], tableRows));

    var cap = $('#chart-ru-source');
    if (cap) cap.textContent = pick(src.source) + ' ' + (t('market.asOf') || '') + ' ' + pick(src.asOf) + '.';
  }

  /* ---------- Markets / portfolio / footer ---------- */
  function renderMarkets() {
    var box = $('#markets');
    var src = state.data.markets;
    if (!box || !src) return;
    box.innerHTML = '';
    src.items.forEach(function (mk) {
      var card = el('article', { class: 'card market' + (mk.highlight ? ' market-highlight' : '') }, [
        el('p', { class: 'market-role', text: pick(mk.role) }),
        el('h3', { text: pick(mk.name) }),
        el('ul', null, (mk.points || []).map(function (p) { return el('li', { text: pick(p) }); }))
      ]);
      if (mk.metric) {
        card.appendChild(el('div', { class: 'market-metric' }, [
          el('strong', { text: pick(mk.metric.value) }),
          el('span', { text: pick(mk.metric.label) })
        ]));
      }
      box.appendChild(card);
    });
    var note = $('#markets-note');
    if (note) note.textContent = pick(src.note);
  }

  function renderPortfolio() {
    var box = $('#portfolio-list');
    var empty = $('#portfolio-empty');
    var src = state.data.portfolio;
    if (!box || !src) return;
    box.innerHTML = '';
    // Only companies that have consented (published: true) are rendered.
    var items = (src.items || []).filter(function (p) { return p.published === true; });
    items.forEach(function (p) {
      box.appendChild(el('article', { class: 'card startup' }, [
        el('h3', { text: pick(p.name) }),
        el('p', { class: 'startup-city', text: pick(p.city) }),
        el('p', { text: pick(p.line) }),
        el('dl', null, [
          el('dt', { text: t('portfolio.stage') || '' }), el('dd', { text: pick(p.stage) }),
          el('dt', { text: t('portfolio.target') || '' }), el('dd', { text: pick(p.market) })
        ])
      ]));
    });
    box.hidden = items.length === 0;
    if (empty) empty.hidden = items.length > 0;
  }

  function contactEmail() {
    var s = state.data.site;
    return (s && s.contacts && s.contacts.email) || 'hello@example.com';
  }

  function renderFooter() {
    var s = state.data.site;
    if (!s) return;
    var c = s.contacts || {};
    var email = $('#footer-email');
    var phone = $('#footer-phone');
    var addr = $('#footer-address');
    if (email && c.email) { email.textContent = c.email; email.href = 'mailto:' + c.email; }
    if (phone && c.phone) { phone.textContent = c.phone.replace(/ /g, '\u00A0').replace(/-/g, '\u2011'); phone.href = 'tel:' + c.phone.replace(/[^\d+]/g, ''); }
    if (addr && c.address) addr.textContent = pick(c.address);

    var logo = $('#partner-logo');
    if (logo && s.riverLogoApproved === true) {
      logo.innerHTML = '';
      var img = el('img', { src: 'assets/img/river-logo.svg', alt: 'RIVER', width: '120', height: '40' });
      img.addEventListener('error', function () { logo.hidden = true; });
      logo.appendChild(el('p', { class: 'muted', text: t('footer.partner') || '' }));
      logo.appendChild(img);
      logo.hidden = false;
    }
  }

  /* ---------- Mobile menu ---------- */
  function updateMenuLabel() {
    var btn = $('.menu-toggle');
    if (!btn) return;
    var label = t(state.menuOpen ? 'a11y.menuClose' : 'a11y.menuOpen');
    if (label) btn.setAttribute('aria-label', label);
  }

  function setMenu(open) {
    var nav = $('#site-nav');
    var btn = $('.menu-toggle');
    if (!nav || !btn) return;
    state.menuOpen = open;
    nav.classList.toggle('is-open', open);
    btn.setAttribute('aria-expanded', String(open));
    btn.firstElementChild.textContent = open ? '✕' : '☰';
    updateMenuLabel();
  }

  function setupMenu() {
    var btn = $('.menu-toggle');
    if (!btn) return;
    btn.addEventListener('click', function () { setMenu(!state.menuOpen); });
    $all('#site-nav a').forEach(function (a) { a.addEventListener('click', function () { setMenu(false); }); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.menuOpen) { setMenu(false); btn.focus(); }
    });
    document.addEventListener('click', function (e) {
      if (state.menuOpen && !e.target.closest('.site-header')) setMenu(false);
    });
    window.matchMedia('(min-width: 1024px)').addEventListener('change', function (mq) { if (mq.matches) setMenu(false); });
  }

  function setupLangSwitch() {
    $all('.lang-switch button').forEach(function (b) {
      b.addEventListener('click', function () { setLang(b.getAttribute('data-lang'), true); });
    });
  }

  /* ---------- Reveal on scroll ---------- */
  function setupReveal() {
    if (reduceMotion || !('IntersectionObserver' in window)) return;
    revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          revealObserver.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -40px 0px', threshold: 0.08 });
    $all('.reveal').forEach(function (n) { revealObserver.observe(n); });
    document.documentElement.classList.add('js-reveal');
  }

  /* ---------- Hyperbolic FDA map (loaded when the market section comes near) ---------- */
  function renderHyperSource() {
    var src = state.data.fda_graph, node = $('#hyper-source');
    if (!src || !node) return;
    node.textContent = pick(src.source) + ' ' + (t('market.asOf') || '') + ' ' + formatDate(src.asOf) + '. ';
  }

  function loadScript(src) {
    return new Promise(function (resolve) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = function () { console.warn('[RIVER] could not load', src); resolve(); };
      document.head.appendChild(s);
    });
  }

  function startHyper() {
    var canvas = $('#hyper-canvas');
    var status = $('#hyper-status');
    if (!canvas || state.hyperLoading) return;
    state.hyperLoading = true;
    Promise.all([loadScript('assets/js/hyperbolic.js'), loadJSON('fda_graph')]).then(function () {
      if (!state.data.fda_graph || !window.RiverHyper) { if (status) status.textContent = t('market.hxError') || 'Error'; return; }
      state.hyper = window.RiverHyper.create({
        canvas: canvas,
        info: $('#hyper-info'),
        panelSelect: $('#hyper-panel'),
        data: state.data.fda_graph,
        api: {
          t: function (k) { return t(k) || ''; },
          pick: pick,
          fmt: fmt,
          fmtDate: function (iso) { return formatDate(iso); }
        }
      });
      if (status) status.hidden = true;
      renderHyperSource();
    });
  }

  function setupHyper() {
    var section = $('#market');
    if (!section || !$('#hyper-canvas')) return;
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        if (entries.some(function (e) { return e.isIntersecting; })) { io.disconnect(); startHyper(); }
      }, { rootMargin: '600px 0px' });
      io.observe(section);
    } else startHyper();

    $('#hx-zoom-in').addEventListener('click', function () { if (state.hyper) state.hyper.setZoom(state.hyper.zoom * 1.25); });
    $('#hx-zoom-out').addEventListener('click', function () { if (state.hyper) state.hyper.setZoom(state.hyper.zoom / 1.25); });
    $('#hx-reset').addEventListener('click', function () { if (state.hyper) state.hyper.reset(); });
    $('#hyper-panel').addEventListener('change', function (e) {
      if (!state.hyper) return;
      var id = e.target.value;
      state.hyper.select(state.hyper.tree.byId[id || 'root']);
    });
    $('#hyper-search').addEventListener('submit', function (e) {
      e.preventDefault();
      var msg = $('#hyper-q-msg');
      if (!state.hyper) return;
      var found = state.hyper.find($('#hyper-q').value);
      msg.textContent = found ? '' : (t('market.hxNotFound') || '');
      if (found) state.hyper.select(found);
    });
  }

  /* ---------- Calculator: doctor time → diagnostics → economics ---------- */
  var CALC_FIELDS = ['studies', 'minutes', 'reduction', 'cost', 'share', 'margin'];
  var HOURS_PER_FTE = 1970;

  function readNumber(input) {
    var v = parseFloat(String(input.value).replace(',', '.'));
    return isFinite(v) && v > 0 ? v : 0;
  }

  function calcValue(name) {
    var input = $('#calc-' + name);
    var v = input ? readNumber(input) : 0;
    var max = input && input.max ? Number(input.max) : Infinity;
    return Math.min(v, max);
  }

  /* Pure model, exported on window.RiverCalc for checking. */
  function calcModel(v) {
    var r = v.reduction / 100, s = v.share / 100;
    var hours = v.studies * v.minutes * r / 60;              // doctor-hours freed
    var minutesWithAI = v.minutes * (1 - r);                  // time per study after AI
    var extra = minutesWithAI > 0 ? hours * s * 60 / minutesWithAI : 0; // additional studies
    var savings = hours * (1 - s) * v.cost;                   // freed time not reused → payroll savings
    var profit = extra * v.margin;                            // reused time → additional diagnostics
    return {
      hours: hours, fte: hours / HOURS_PER_FTE, extra: extra,
      growth: v.studies > 0 ? extra / v.studies : 0,
      savings: savings, profit: profit, total: savings + profit
    };
  }

  function updateCalc() {
    if (!$('#calc-form')) return;
    var v = {};
    CALC_FIELDS.forEach(function (k) { v[k] = calcValue(k); });
    var m = calcModel(v);
    $('#calc-hours').textContent = fmt(Math.round(m.hours));
    $('#calc-fte').textContent = fmt(m.fte, { maximumFractionDigits: 1 });
    $('#calc-extra').textContent = fmt(Math.round(m.extra));
    $('#calc-growth').textContent = '\u2066+' + fmt(m.growth * 100, { maximumFractionDigits: 1 }) + '%\u2069'; // isolate keeps “+25.7%” intact in RTL
    $('#calc-savings').textContent = fmt(Math.round(m.savings));
    $('#calc-profit').textContent = fmt(Math.round(m.profit));
    $('#calc-total').textContent = fmt(Math.round(m.total));
    var share = m.total > 0 ? m.savings / m.total * 100 : 50;
    $('#split-a').style.width = share + '%';
    $('#split-b').style.width = (100 - share) + '%';
  }

  function setupCalc() {
    if (!$('#calc-form')) return;
    CALC_FIELDS.forEach(function (name) {
      var num = $('#calc-' + name);
      var range = $('#calc-' + name + '-range');
      range.addEventListener('input', function () { num.value = range.value; updateCalc(); });
      num.addEventListener('input', function () {
        range.value = String(readNumber(num)); // the browser clamps to the slider's min/max
        updateCalc();
      });
    });
    window.RiverCalc = calcModel;
    updateCalc();
  }

  /* ---------- Contact form ---------- */
  function fieldLabel(key) { return (t(key) || '').replace(/\s*\*$/, ''); }

  function formSummary(form) {
    var fd = new FormData(form);
    var role = form.elements.role;
    var roleText = role && role.selectedIndex > 0 ? role.options[role.selectedIndex].text : '';
    var countries = $all('input[name="countries[]"]:checked', form).map(function (c) { return c.nextElementSibling.textContent; });
    var lines = [
      fieldLabel('contact.name') + ': ' + (fd.get('name') || ''),
      fieldLabel('contact.org') + ': ' + (fd.get('organisation') || ''),
      fieldLabel('contact.email') + ': ' + (fd.get('email') || ''),
      fieldLabel('contact.phone') + ': ' + (fd.get('phone') || ''),
      fieldLabel('contact.role') + ': ' + roleText,
      fieldLabel('contact.countries') + ': ' + countries.join(', '),
      '',
      String(fd.get('message') || '')
    ];
    return lines.join('\n');
  }

  function mailtoHref(form) {
    var subject = t('contact.mailSubject') || 'RIVER MedTech AI';
    var href = 'mailto:' + contactEmail() + '?subject=' + encodeURIComponent(subject);
    if (form) href += '&body=' + encodeURIComponent(formSummary(form));
    return href;
  }

  function renderFormOffline() {
    var box = $('#form-offline');
    if (!box) return;
    box.hidden = !!FORM_ENDPOINT;
    var link = $('.form-mailto', box);
    if (link) link.href = mailtoHref(null);
  }

  function setFormStatus(kind, key, withMailto) {
    state.formStatus = kind ? { kind: kind, key: key, mailto: !!withMailto } : null;
    renderFormStatus();
  }

  function renderFormStatus() {
    var box = $('#form-status');
    var form = $('#contact-form');
    if (!box) return;
    box.className = 'form-status';
    box.innerHTML = '';
    var s = state.formStatus;
    if (!s) return;
    box.classList.add('is-' + s.kind);
    box.appendChild(document.createTextNode((t(s.key) || '') + ' '));
    if (s.mailto) {
      var a = el('a', { class: 'form-mailto', href: mailtoHref(form) });
      a.appendChild(document.createTextNode(t('contact.mailto') || 'Email'));
      a.appendChild(el('span', { 'aria-hidden': 'true', text: ' ↗' }));
      box.appendChild(a);
    }
  }

  function validate(form) {
    var errors = [];
    function check(input, errKey, ok) {
      var err = $('#err-' + input.id.replace('f-', ''));
      if (!ok) {
        input.setAttribute('aria-invalid', 'true');
        if (err) { err.textContent = t(errKey) || ''; err.setAttribute('data-err', errKey); }
        errors.push(input);
      } else {
        input.removeAttribute('aria-invalid');
        if (err) { err.textContent = ''; err.removeAttribute('data-err'); }
      }
    }
    var name = form.elements.name;
    var email = form.elements.email;
    var role = form.elements.role;
    var consent = form.elements.consent;
    check(name, 'contact.errRequired', name.value.trim() !== '');
    var ev = email.value.trim();
    check(email, ev ? 'contact.errEmail' : 'contact.errRequired', ev !== '' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ev));
    check(role, 'contact.errRole', role.value !== '');
    check(consent, 'contact.errConsent', consent.checked);
    return errors;
  }

  function refreshErrors() {
    $all('.field-error[data-err]').forEach(function (n) { n.textContent = t(n.getAttribute('data-err')) || ''; });
  }

  function setupForm() {
    var form = $('#contact-form');
    if (!form) return;
    renderFormOffline();

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var errors = validate(form);
      if (errors.length) { errors[0].focus(); setFormStatus(null); return; }

      if (!FORM_ENDPOINT) {
        // No backend configured: never pretend the request was sent.
        setFormStatus('warn', 'contact.notConnected', true);
        return;
      }
      if (form.elements._gotcha && form.elements._gotcha.value) return;

      var submit = form.querySelector('[type="submit"]');
      submit.disabled = true;
      setFormStatus('info', 'contact.sending');
      var fd = new FormData(form);
      fd.delete('countries[]');
      fd.set('countries', $all('input[name="countries[]"]:checked', form).map(function (c) { return c.value; }).join(', '));
      fd.set('language', state.lang);

      fetch(FORM_ENDPOINT, { method: 'POST', body: fd, headers: { Accept: 'application/json' } })
        .then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          form.reset();
          setFormStatus('ok', 'contact.success');
        })
        .catch(function (err) {
          console.warn('[RIVER] form submit failed:', err.message);
          setFormStatus('error', 'contact.error', true);
        })
        .then(function () { submit.disabled = false; });
    });

    $all('input, select', form).forEach(function (input) {
      input.addEventListener('change', function () {
        if (input.getAttribute('aria-invalid') === 'true') validate(form);
      });
    });
  }

  function setupRolePick() {
    var role = $('#f-role');
    if (!role) return;
    $all('[data-role]').forEach(function (a) {
      a.addEventListener('click', function () { role.value = a.getAttribute('data-role'); });
    });
    $all('[data-pick-role]').forEach(function (b) {
      b.addEventListener('click', function () {
        role.value = b.getAttribute('data-pick-role');
        var form = $('#contact-form');
        form.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
        $('#f-name').focus({ preventScroll: true });
      });
    });
  }

  /* ---------- Resize: redraw charts at the new width ---------- */
  function setupResize() {
    var lastW = window.innerWidth;
    var timer = null;
    window.addEventListener('resize', function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        if (window.innerWidth === lastW) return;
        lastW = window.innerWidth;
        renderFdaChart();
        renderRuChart();
      }, 150);
    });
  }

  /* ---------- Boot ---------- */
  function init() {
    var stored = storageGet(LANG_KEY);
    state.lang = LANGS.indexOf(stored) !== -1 ? stored : 'ru';

    setupMenu();
    setupLangSwitch();
    setupReveal();
    setupHyper();
    setupCalc();
    setupForm();
    setupRolePick();
    setupResize();

    Promise.all(DATA_FILES.map(loadJSON)).then(function () {
      setLang(state.lang, false);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
