// Token Radar's page: it renders window.RADAR (written beside dashboard/ by main.ts) as a ranked board
// with filters, a sortable table and a detail drawer that shows each row's own arithmetic and farm plan.
// No network: every number here comes from data.js.
(function () {
  'use strict';

  var D = window.RADAR;
  if (!D) return;

  var state = { tab: 'pre', q: '', cat: 'all', chain: 'all', floor: 0, sort: 'implied', dir: -1, slug: null };

  function money(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e12) return '$' + (n / 1e12).toFixed(2) + 'T';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function pct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'no report';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function tone(n) {
    if (n === null || n === undefined) return 'flat';
    if (n > 0.5) return 'up';
    if (n < -0.5) return 'down';
    return 'flat';
  }
  function fx(v) { return (v === null || v === undefined || !isFinite(v)) ? 'n/a' : Number(v).toFixed(3) + 'x'; }
  function tenure(days) {
    if (days === null || days === undefined) return 'not recorded';
    if (days >= 730) return (days / 365).toFixed(1) + ' yrs';
    if (days >= 60) return Math.round(days / 30.4) + ' mo';
    return Math.max(0, Math.round(days)) + ' d';
  }

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined) return;
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k === 'html') n.innerHTML = v;
        else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
        else n.setAttribute(k, v);
      });
    }
    (kids || []).forEach(function (c) {
      if (c === null || c === undefined) return;
      n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return n;
  }

  // ---------------------------------------------------------------- header
  document.getElementById('stamp').innerHTML = '';
  var stamp = document.getElementById('stamp');
  stamp.appendChild(el('div', { html: '<b>' + D.board_size + '</b> rows &middot; <b>' + D.watchlist_size + '</b> on the watchlist' }));
  stamp.appendChild(el('div', { text: 'snapshot ' + D.as_of + ' · model ' + D.model_version }));
  stamp.appendChild(el('div', { text: 'watchlist floor ' + money(D.floor_usd) + ' · ' + D.live_size + ' live tokens set aside' }));

  var kpiHost = document.getElementById('kpis');
  [
    { label: 'Protocols screened', val: String(D.board_size + D.live_size), sub: D.board_size + ' with no token, ' + D.live_size + ' already trading' },
    { label: 'Pre-token TVL', val: money(D.total_tvl_usd), sub: 'the capital waiting on a launch', hi: true },
    { label: 'Early finds', val: String(D.early_size), sub: 'below the watchlist floor, still ranked' },
    { label: 'Top implied value', val: money(D.rows[0] ? D.rows[0].implied_value_usd : 0), sub: D.rows[0] ? D.rows[0].name : '' },
    { label: 'Model', val: D.model_version, sub: 'TVL x category x momentum x tenure', small: true }
  ].forEach(function (k) {
    kpiHost.appendChild(el('div', { class: 'kpi' + (k.hi ? ' hi' : '') + (k.small ? ' small' : '') }, [
      el('div', { class: 'ver', text: k.label }),
      el('div', { class: 'val', text: k.val }),
      el('div', { class: 'sub', text: k.sub })
    ]));
  });

  // ---------------------------------------------------------------- filters
  var cats = {};
  var chains = {};
  D.rows.forEach(function (r) {
    if (r.category) cats[r.category] = (cats[r.category] || 0) + 1;
    (r.chains || []).forEach(function (c) { chains[c] = (chains[c] || 0) + 1; });
  });
  var catSel = document.getElementById('cat');
  catSel.appendChild(el('option', { value: 'all', text: 'every category' }));
  Object.keys(cats).sort(function (a, b) { return cats[b] - cats[a]; }).forEach(function (c) {
    catSel.appendChild(el('option', { value: c, text: c + ' (' + cats[c] + ')' }));
  });
  var chainSel = document.getElementById('chain');
  chainSel.appendChild(el('option', { value: 'all', text: 'every chain' }));
  Object.keys(chains).sort(function (a, b) { return chains[b] - chains[a]; }).slice(0, 24).forEach(function (c) {
    chainSel.appendChild(el('option', { value: c, text: c + ' (' + chains[c] + ')' }));
  });

  function sortValue(r) {
    if (state.sort === 'tvl') return r.tvl_usd;
    if (state.sort === 'growth') return r.change_7d === null ? -999 : r.change_7d;
    if (state.sort === 'tenure') return r.age_days === null ? -1 : r.age_days;
    if (state.sort === 'confidence') return r.confidence;
    return r.implied_value_usd;
  }

  function visible() {
    if (state.tab === 'live') {
      var live = D.live.slice();
      var q = state.q.trim().toLowerCase();
      return live.filter(function (r) {
        if (q && (r.name + ' ' + (r.category || '') + ' ' + r.chains.join(' ')).toLowerCase().indexOf(q) < 0) return false;
        if (state.cat !== 'all' && r.category !== state.cat) return false;
        if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
        if (r.tvl_usd < state.floor) return false;
        return true;
      }).sort(function (a, b) { return (b.mcap_usd || 0) - (a.mcap_usd || 0); });
    }
    var q2 = state.q.trim().toLowerCase();
    var rows = D.rows.filter(function (r) {
      if (q2 && (r.name + ' ' + (r.category || '') + ' ' + r.chains.join(' ')).toLowerCase().indexOf(q2) < 0) return false;
      if (state.cat !== 'all' && r.category !== state.cat) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (r.tvl_usd < state.floor) return false;
      return true;
    });
    rows.sort(function (a, b) {
      var d = sortValue(a) - sortValue(b);
      if (d !== 0) return d * state.dir;
      return a.rank - b.rank;
    });
    return rows;
  }

  // ---------------------------------------------------------------- table
  var tbody = document.getElementById('rows');
  var empty = document.getElementById('empty');
  var count = document.getElementById('count');
  var grid = document.getElementById('grid');

  function render() {
    var rows = visible();
    tbody.innerHTML = '';
    empty.hidden = rows.length > 0;
    var max = state.tab === 'live'
      ? Math.max.apply(null, rows.map(function (r) { return r.mcap_usd || 0; }).concat([1]))
      : Math.max.apply(null, D.rows.map(function (r) { return r.implied_value_usd; }).concat([1]));

    if (state.tab === 'live') {
      count.textContent = rows.length + ' live-token protocols shown, by market cap: these are the market\'s own values, not the model\'s';
      grid.querySelector('thead tr').innerHTML = '<th class="num">#</th><th>Protocol</th><th>Category</th><th class="num">TVL</th><th class="num">7d</th><th class="num">Market cap</th><th class="num">MCap / TVL</th><th class="share">Share of top</th>';
    } else {
      count.textContent = rows.length + ' of ' + D.rows.length + ' pre-token rows shown, ranked by implied launch value' +
        (state.cat !== 'all' ? ' in ' + state.cat : '') + (state.chain !== 'all' ? ' on ' + state.chain : '');
      grid.querySelector('thead tr').innerHTML = '<th class="num">#</th><th>Protocol</th><th>Category</th><th class="num">TVL</th><th class="num">7d</th><th class="num">No token for</th><th class="num">Implied value</th><th class="share">Share of top</th>';
    }

    rows.forEach(function (r, i) {
      var share = Math.max(1, Math.round((state.tab === 'live' ? (r.mcap_usd || 0) : r.implied_value_usd) / max * 100));
      var tr = el('tr', { 'data-slug': r.slug, class: state.slug === r.slug ? 'is-on' : '' }, [
        el('td', { class: 'num' }, [el('span', { class: 'rank' + (i < 3 && state.tab === 'pre' ? ' top' : ''), text: state.tab === 'pre' ? String(r.rank) : String(i + 1) })]),
        el('td', null, [el('div', { class: 'who' }, [
          el('span', { class: 'nm', text: r.name }),
          el('span', { class: 'ch', text: (r.chains || []).slice(0, 3).join(' / ') || 'chain not named' })
        ])]),
        el('td', null, [el('span', { class: 'pill', text: r.category || 'unclassified' })]),
        el('td', { class: 'num', text: money(r.tvl_usd) }),
        el('td', { class: 'num ' + tone(r.change_7d), text: pct(r.change_7d) }),
        el('td', { class: 'num', text: state.tab === 'live' ? money(r.mcap_usd) : tenure(r.age_days) }),
        el('td', { class: 'num value', text: state.tab === 'live' ? (r.mcap_usd && r.tvl_usd ? (r.mcap_usd / r.tvl_usd).toFixed(2) + 'x' : 'n/a') : money(r.implied_value_usd) }),
        el('td', { class: 'share' }, [el('div', { class: 'barwrap' }, [el('div', { class: 'bar' }, [el('i', { style: 'width:' + share + '%' })]), el('span', { class: 'pctbar', text: share + '%' })])])
      ]);
      tr.addEventListener('click', function () { open(r, state.tab); });
      tbody.appendChild(tr);
    });

    if (state.tab === 'pre') {
      var head = grid.querySelectorAll('thead th');
      head[6].textContent = 'Implied value ' + (state.sort === 'implied' ? (state.dir === -1 ? '\u2193' : '\u2191') : '');
    }
  }

  // ---------------------------------------------------------------- drawer
  var drawer = document.getElementById('drawer');

  function open(r, kind) {
    state.slug = r.slug;
    drawer.hidden = false;
    drawer.innerHTML = '';
    drawer.appendChild(el('button', { class: 'close', text: '\u00d7', onclick: close, 'aria-label': 'Close' }));

    if (kind === 'live') {
      drawer.appendChild(el('h2', { text: r.name }));
      drawer.appendChild(el('div', { class: 'sub', text: (r.category || 'unclassified') + ' \u00b7 ' + r.chains.join(' / ') }));
      drawer.appendChild(el('div', { class: 'bigcap', text: 'Market cap' }));
      drawer.appendChild(el('div', { class: 'big', text: money(r.mcap_usd) }));
      drawer.appendChild(el('div', { class: 'chips' }, [
        el('span', { class: 'chip', text: 'TVL ' + money(r.tvl_usd) }),
        el('span', { class: 'chip', text: 'MCap/TVL ' + (r.mcap_usd && r.tvl_usd ? (r.mcap_usd / r.tvl_usd).toFixed(2) + 'x' : 'n/a') }),
        el('span', { class: 'chip', text: '7d ' + pct(r.change_7d) })
      ]));
      drawer.appendChild(el('h3', { class: 'sec', text: 'Why it is not on the board' }));
      drawer.appendChild(el('p', { class: 'plan-note', text: 'This protocol records a token, so a launch is not a question for it. It is listed here as the market\'s own value, the reference the pre-token rows are priced against.' }));
      render();
      return;
    }

    drawer.appendChild(el('h2', { text: r.name }));
    drawer.appendChild(el('div', { class: 'sub', text: '#' + r.rank + ' \u00b7 ' + (r.category || 'unclassified') + ' \u00b7 ' + (r.chains.join(' / ') || 'chain not named') }));
    drawer.appendChild(el('div', { class: 'bigcap', text: 'Implied launch value' }));
    drawer.appendChild(el('div', { class: 'big', text: money(r.implied_value_usd) }));

    var m = r.model;
    var math = el('table', null, [
      el('tr', null, [el('td', { text: 'TVL' }), el('td', { text: money(r.tvl_usd) })]),
      el('tr', null, [el('td', { text: 'category multiple' }), el('td', { text: fx(m.category_multiple) })]),
      el('tr', null, [el('td', { text: 'momentum (7d ' + pct(r.change_7d) + ')' }), el('td', { text: fx(m.momentum_multiple) })]),
      el('tr', null, [el('td', { text: 'tenure (' + tenure(r.age_days) + ')' }), el('td', { text: fx(m.tenure_multiple) })]),
      el('tr', null, [el('td', { text: 'chain depth' }), el('td', { text: fx(m.chain_multiple) })]),
      el('tr', { class: 'tot' }, [el('td', { text: 'implied' }), el('td', { text: money(r.implied_value_usd) })])
    ]);
    drawer.appendChild(el('div', { class: 'math' }, [math]));
    drawer.appendChild(el('div', { class: 'chips' }, [
      el('span', { class: 'chip', text: 'confidence ' + r.confidence + '/100' }),
      el('span', { class: 'chip', text: 'listed ' + (r.listed_at || 'not recorded') }),
      el('span', { class: 'chip', text: 'token status: none recorded' })
    ]));

    drawer.appendChild(el('h3', { class: 'sec', text: 'Farm plan' }));
    var ol = el('ol', { class: 'plan' });
    (r.farm_steps || []).forEach(function (s) { ol.appendChild(el('li', { text: s })); });
    drawer.appendChild(ol);
    render();
  }

  function close() {
    drawer.hidden = true;
    state.slug = null;
    render();
  }

  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });

  // ---------------------------------------------------------------- wiring
  document.getElementById('q').addEventListener('input', function (e) { state.q = e.target.value; render(); });
  catSel.addEventListener('change', function (e) { state.cat = e.target.value; render(); });
  chainSel.addEventListener('change', function (e) { state.chain = e.target.value; render(); });
  document.getElementById('floor').addEventListener('change', function (e) { state.floor = Number(e.target.value); render(); });
  document.getElementById('sort').addEventListener('change', function (e) {
    state.sort = e.target.value;
    state.dir = state.sort === 'growth' || state.sort === 'tvl' || state.sort === 'confidence' ? -1 : -1;
    render();
  });

  var tabPre = document.getElementById('tab-pre');
  var tabLive = document.getElementById('tab-live');
  function setTab(tab) {
    state.tab = tab;
    tabPre.className = 'tab' + (tab === 'pre' ? ' is-on' : '');
    tabLive.className = 'tab' + (tab === 'live' ? ' is-on' : '');
    tabPre.setAttribute('aria-selected', tab === 'pre' ? 'true' : 'false');
    tabLive.setAttribute('aria-selected', tab === 'live' ? 'true' : 'false');
    render();
  }
  tabPre.addEventListener('click', function () { setTab('pre'); });
  tabLive.addEventListener('click', function () { setTab('live'); });

  var fetched = (D.source.match(/fetched\s+(.+)$/) || ['', ''])[1] || '';
  document.getElementById('meta').innerHTML =
    'source: DefiLlama protocols API' + (fetched ? ', fetched ' + fetched : '') + '<br>' +
    'snapshot ' + D.as_of + ' \u00b7 model ' + D.model_version + ' \u00b7 watchlist floor ' + money(D.floor_usd) + '<br>' +
    'status: a protocol that records no token is pre-token by record, never by promise';

  document.body.setAttribute('data-ready', '1');
  render();
})();
