// Dashboard marketing Hoffman Cable : rendu et interactions.
import { demoData } from './demo.js';
import { buildInsights, delta, opportunities } from './insights.js';
import { fmt, frDate, frRange } from './format.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, area = localStorage) { try { return area.getItem(k); } catch { return null; } },
  set(k, v, area = localStorage) { try { v == null ? area.removeItem(k) : area.setItem(k, v); } catch { /* stockage indisponible */ } },
};

const BRAND = '#7a1620';
const CMP = '#858585';
const INK3 = 'rgba(18,18,18,0.62)';
const GRID = 'rgba(18,18,18,0.07)';

const state = {
  period: store.get('hc.period') || 'week',
  cmp: store.get('hc.cmp') || 'prev',
  mode: 'demo',
  key: null, // gardé en mémoire uniquement, jamais enregistré dans le navigateur
  metric: 'revenue',
  data: null,
  liveAvailable: false,
};
const charts = {};
let timer = null;

/* ---------- Chargement ---------- */

async function load({ fresh = false } = {}) {
  $('#main').classList.add('loading');
  $('#errors').innerHTML = '';
  try {
    if (state.mode === 'live') {
      const res = await fetch(`/api/data?range=${state.period}${fresh ? '&fresh=1' : ''}`, { headers: { 'x-dashboard-key': state.key || '' } });
      const body = await res.json().catch(() => ({}));
      if (res.status === 401) { setMode('demo'); state.key = null; openLogin('Mot de passe refusé.'); return; }
      if (!res.ok) throw new Error(body.error || `Erreur ${res.status}`);
      state.data = body;
    } else {
      state.data = demoData(state.period);
    }
    render();
  } catch (e) {
    $('#errors').innerHTML = `<div class="error-note"><strong>Impossible de charger les données réelles.</strong> ${esc(e.message)}</div>`;
    if (state.mode === 'live') { setMode('demo'); state.data = demoData(state.period); render(); }
  } finally {
    $('#main').classList.remove('loading');
  }
}

function setMode(mode) {
  state.mode = mode;
  const badge = $('#mode-badge');
  badge.textContent = mode === 'live' ? 'Données réelles' : 'Démo';
  badge.className = `mode ${mode}`;
  $('#mode-btn').textContent = mode === 'live' ? 'Revenir à la démo' : 'Données réelles';
  $('#demo-note').hidden = mode === 'live';
  clearInterval(timer);
  if (mode === 'live') timer = setInterval(() => load(), 5 * 60 * 1000);
}

/* ---------- Petits composants ---------- */

const KPI_DEFS = {
  revenue: { label: 'Chiffre d\'affaires', f: fmt.eur, tag: 'Shopify', series: 'revenue', lead: true },
  orders: { label: 'Commandes', f: fmt.int, tag: 'Shopify', series: 'orders', lead: true },
  aov: { label: 'Panier moyen', f: fmt.eur, tag: 'Shopify' },
  convRate: { label: 'Taux de conversion', f: (v) => fmt.pct(v, 2), tag: 'Shopify / GA4' },
  sessions: { label: 'Sessions', f: fmt.int, tag: 'GA4', series: 'sessions' },
  organicSessions: { label: 'Sessions SEO', f: fmt.int, tag: 'GA4' },
  gscClicks: { label: 'Clics Google', f: fmt.int, tag: 'Search Console', series: 'clicks' },
  gscPosition: { label: 'Position moyenne', f: (v) => fmt.dec(v), tag: 'Search Console', inverse: true, abs: true, series: 'position' },
  gscImpressions: { label: 'Impressions', f: fmt.int, tag: 'Search Console', series: 'impressions' },
  gscCtr: { label: 'CTR Google', f: (v) => fmt.pct(v, 2), tag: 'Search Console' },
  refundRate: { label: 'Taux de remboursement', f: fmt.pct, tag: 'Shopify', inverse: true },
  newCustomers: { label: 'Nouveaux clients', f: fmt.int, tag: 'Shopify' },
  users: { label: 'Utilisateurs', f: fmt.int, tag: 'GA4', series: 'users' },
  engagementRate: { label: 'Taux d\'engagement', f: fmt.pct, tag: 'GA4' },
  avgSessionDuration: { label: 'Durée moyenne', f: fmt.duration, tag: 'GA4' },
  pagesPerSession: { label: 'Pages / session', f: (v) => fmt.dec(v), tag: 'GA4' },
  cartAbandon: { label: 'Abandon panier', f: (v) => fmt.pct(v, 0), tag: 'GA4', inverse: true },
};

function deltaBadge(k, def) {
  const cmp = state.cmp;
  if (!k || k.cur == null || k[cmp] == null || !k[cmp]) return '<span class="delta flat">n.d.</span>';
  let txt, good;
  if (def.abs) {
    const diff = k.cur - k[cmp];
    good = def.inverse ? diff < 0 : diff > 0;
    txt = `${diff > 0 ? '+' : '−'}${fmt.dec(Math.abs(diff))}`;
    if (Math.abs(diff) < 0.05) return `<span class="delta flat">= ${fmt.dec(0)}</span>`;
  } else {
    const d = delta(k, cmp);
    if (Math.abs(d) < 0.5) return '<span class="delta flat">= 0 %</span>';
    good = def.inverse ? d < 0 : d > 0;
    txt = `${d > 0 ? '+' : '−'}${fmt.pct(Math.abs(d), Math.abs(d) < 10 ? 1 : 0)}`;
  }
  const arrow = txt.startsWith('+') ? '▲' : '▼';
  return `<span class="delta ${good ? 'up' : 'down'}"><span aria-hidden="true">${arrow}</span>${txt}</span>`;
}

function sparkline(values) {
  const v = (values || []).filter((x) => x != null);
  if (v.length < 2) return '';
  const min = Math.min(...v), max = Math.max(...v), span = max - min || 1;
  const pts = v.map((x, i) => `${(i / (v.length - 1)) * 100},${28 - ((x - min) / span) * 24}`).join(' ');
  return `<svg class="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${BRAND}" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
}

function tile(key) {
  const def = KPI_DEFS[key];
  const k = state.data.kpi[key];
  const cmpVal = k?.[state.cmp];
  const series = def.series ? state.data.series.cur?.[def.series] : null;
  return `<div class="card kpi${def.lead ? ' lead' : ''}">
    <div class="label"><span>${def.label}</span><span class="tag">${def.tag}</span></div>
    <div class="value num">${def.f(k?.cur)}</div>
    <div class="foot">${deltaBadge(k, def)}<span class="num">${state.cmp === 'yoy' ? 'N-1' : 'avant'} : ${def.f(cmpVal)}</span></div>
    ${series ? sparkline(series) : ''}
  </div>`;
}

function table(el, cols, rows, { highlight } = {}) {
  if (!rows.length) { el.innerHTML = '<tbody><tr><td class="muted">Aucune donnée sur la période.</td></tr></tbody>'; return; }
  el.innerHTML = `<thead><tr>${cols.map((c) => `<th class="${c.r ? 'r' : ''}" scope="col">${c.h}</th>`).join('')}</tr></thead>
  <tbody>${rows.map((row) => `<tr class="${highlight?.(row) ? 'hl' : ''}">${cols.map((c) => `<td class="${c.r ? 'r' : ''}">${c.v(row)}</td>`).join('')}</tr>`).join('')}</tbody>`;
}

const pos = (p) => `<span class="pos ${p <= 3 ? 'top3' : p <= 10 ? 'p1' : ''}">${fmt.dec(p)}</span>`;
const diffCell = (cur, prev) => {
  if (prev == null) return '<span class="muted">—</span>';
  const d = cur - prev;
  if (!d) return '<span class="muted">=</span>';
  return `<span class="delta ${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : '−'}${fmt.int(Math.abs(d))}</span>`;
};
const pctDelta = (cur, prev) => {
  if (!prev) return '<span class="muted">—</span>';
  const d = ((cur - prev) / prev) * 100;
  if (Math.abs(d) < 0.5) return '<span class="muted">=</span>';
  return `<span class="delta ${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : '−'}${fmt.pct(Math.abs(d), 0)}</span>`;
};
const shortUrl = (u) => esc(String(u).replace(/^https?:\/\/[^/]+/, '') || '/');

/* ---------- Graphiques ---------- */

function externalTooltip(fmtVal) {
  return (ctx) => {
    const { chart, tooltip } = ctx;
    const box = chart.canvas.parentNode;
    let tip = box.querySelector('.tip');
    if (!tip) { tip = document.createElement('div'); tip.className = 'tip'; box.appendChild(tip); }
    if (tooltip.opacity === 0) { tip.style.opacity = 0; return; }
    const i = tooltip.dataPoints[0].dataIndex;
    const cur = state.data.series.cur.dates[i];
    const cmpSeries = state.data.series[state.cmp];
    const cmpDate = cmpSeries?.dates?.[i];
    tip.innerHTML = `<div class="t">${frDate(cur, { weekday: 'short', day: 'numeric', month: 'short' })}</div>` +
      tooltip.dataPoints.map((p) => `<div class="row"><span><i class="${p.datasetIndex ? 'cmp' : ''}"></i>${p.datasetIndex ? frDate(cmpDate, { day: 'numeric', month: 'short', year: '2-digit' }) : 'Période'}</span><b class="num">${fmtVal(p.raw)}</b></div>`).join('');
    const x = Math.min(tooltip.caretX + 12, box.clientWidth - tip.offsetWidth - 4);
    tip.style.left = `${Math.max(0, x)}px`;
    tip.style.top = `${Math.max(0, tooltip.caretY - tip.offsetHeight - 10)}px`;
    tip.style.opacity = 1;
  };
}

function lineChart(id, metric, fmtVal, { reverse = false } = {}) {
  const s = state.data.series;
  const cur = s.cur?.[metric];
  const cmp = s[state.cmp]?.[metric];
  const labels = (s.cur?.dates || []).map((d) => frDate(d));
  const isDay = state.data.range.key === 'day';
  const datasets = [{
    label: 'Période', data: cur || [], borderColor: BRAND, backgroundColor: BRAND, borderWidth: 2, tension: 0.25,
    pointRadius: (cur || []).map((_, i, a) => (isDay && i === a.length - 1 ? 5 : 0)), pointHoverRadius: 5,
    pointBorderColor: '#fff', pointBorderWidth: 2, spanGaps: true,
  }];
  if (cmp) datasets.push({ label: 'Comparaison', data: cmp, borderColor: CMP, borderDash: [5, 4], borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: 0.25, spanGaps: true });

  charts[id]?.destroy();
  charts[id] = new Chart(document.getElementById(id), {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive: true, maintainAspectRatio: false, animation: { duration: 250 },
      interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false }, tooltip: { enabled: false, external: externalTooltip(fmtVal) } },
      scales: {
        x: { grid: { display: false }, border: { color: 'rgba(18,18,18,0.2)' }, ticks: { color: INK3, maxRotation: 0, autoSkipPadding: 18, font: { family: 'Assistant', size: 12 } } },
        y: { reverse, beginAtZero: !reverse, grid: { color: GRID }, border: { display: false }, ticks: { color: INK3, maxTicksLimit: 5, font: { family: 'Assistant', size: 12 }, callback: (v) => fmt.compact(v) } },
      },
    },
  });
}

// Résumé en texte du graphique : lisible par un lecteur d'écran et par tous.
function chartSummary(metric, fmtVal) {
  const s = state.data.series;
  const cur = (s.cur?.[metric] || []).map(Number);
  const dates = s.cur?.dates || [];
  if (!cur.length) return 'Aucune donnée sur la période.';
  const total = cur.reduce((a, b) => a + (b || 0), 0);
  let iMax = 0; cur.forEach((v, i) => { if (v > cur[iMax]) iMax = i; });
  const cmp = (s[state.cmp]?.[metric] || []).map(Number);
  const cmpTotal = cmp.reduce((a, b) => a + (b || 0), 0);
  const label = (METRICS.find((m) => m[0] === metric) || [, metric])[1];
  let txt = `${label} : ${fmtVal(total)} au total ${state.data.range.key === 'day' ? 'sur les 14 derniers jours' : 'sur la période'}, maximum le ${frDate(dates[iMax], { day: 'numeric', month: 'long' })} (${fmtVal(cur[iMax])}).`;
  if (cmp.length && cmpTotal) {
    const d = ((total - cmpTotal) / cmpTotal) * 100;
    txt += ` ${d >= 0 ? 'Hausse' : 'Baisse'} de ${fmt.pct(Math.abs(d), 0)} par rapport à ${state.cmp === 'yoy' ? 'N-1' : 'la période précédente'}.`;
  }
  return txt;
}

function legendHtml() {
  const r = state.data.range;
  if (r.key === 'day') return `<span><i></i>14 derniers jours (point = ${frDate(r.cur.start)})</span>`;
  const other = state.cmp === 'yoy' ? r.yoy : r.prev;
  return `<span><i></i>${frRange(r.cur)}</span><span><i class="cmp"></i>${state.cmp === 'yoy' ? 'N-1' : 'Période précédente'} : ${frRange(other)}</span>`;
}

const METRICS = [
  ['revenue', 'Chiffre d\'affaires', fmt.eur], ['orders', 'Commandes', fmt.int], ['sessions', 'Sessions', fmt.int],
  ['users', 'Utilisateurs', fmt.int], ['clicks', 'Clics SEO', fmt.int], ['impressions', 'Impressions SEO', fmt.int],
];

function renderMainChart() {
  const tabs = $('#metric-tabs');
  tabs.innerHTML = METRICS.map(([k, l]) => `<button class="tab" role="tab" type="button" data-m="${k}" aria-selected="${k === state.metric}">${l}</button>`).join('');
  const [, , f] = METRICS.find((m) => m[0] === state.metric);
  $('#main-legend').innerHTML = legendHtml();
  lineChart('main-chart', state.metric, f);
  $('#main-summary').textContent = chartSummary(state.metric, f);
}

/* ---------- Rendu ---------- */

function render() {
  const d = state.data;
  const r = d.range;
  const other = state.cmp === 'yoy' ? r.yoy : r.prev;

  document.querySelectorAll('#period button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === state.period));
  document.querySelectorAll('#compare button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === state.cmp));
  $('#range-label').innerHTML = `<b>${esc(r.desc)}</b> · ${frRange(r.cur)}`;
  $('#cmp-hint').textContent = `Comparé à ${state.cmp === 'yoy' ? 'N-1' : 'la période précédente'} : ${frRange(other)}`;
  $('#evo-hint').textContent = r.key === 'day' ? 'Vue jour : contexte des 14 derniers jours' : 'Courbe pleine = période, pointillés = comparaison';
  $('#updated').textContent = `Mis à jour à ${new Date(d.generatedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;

  const active = $('#active-now');
  active.hidden = d.activeNow == null;
  active.textContent = `${fmt.int(d.activeNow)} visiteur${d.activeNow > 1 ? 's' : ''} en ce moment`;

  $('#kpis').innerHTML = ['revenue', 'orders', 'aov', 'convRate', 'sessions', 'organicSessions', 'gscClicks', 'gscPosition'].map(tile).join('');

  // Insights
  const ins = buildInsights(d, state.cmp);
  const ICO = { good: '↑', bad: '↓', warn: '!', info: 'i' };
  $('#insights').innerHTML = ins.length ? ins.map((i) => `<div class="insight ${i.level}"><span class="ico" aria-hidden="true">${ICO[i.level]}</span><div><h4>${esc(i.title)}</h4><p>${esc(i.detail)}</p></div></div>`).join('')
    : '<p class="muted">Rien de notable sur cette période : les indicateurs sont stables.</p>';

  renderMainChart();

  // Canaux
  const totalSessions = d.channels.reduce((a, c) => a + c.sessions, 0) || 1;
  const maxShare = Math.max(...d.channels.map((c) => c.sessions), 1);
  table($('#channels'), [
    { h: 'Canal', v: (c) => esc(c.name === 'Organic Search' ? 'Organic Search (SEO)' : c.name) },
    { h: 'Sessions', r: 1, v: (c) => `<span class="share" style="width:${Math.round((c.sessions / maxShare) * 60)}px"></span>${fmt.int(c.sessions)}` },
    { h: 'Part', r: 1, v: (c) => fmt.pct((c.sessions / totalSessions) * 100, 0) },
    { h: 'vs préc.', r: 1, v: (c) => pctDelta(c.sessions, c.sessionsPrev) },
    { h: 'Achats', r: 1, v: (c) => fmt.int(c.purchases) },
    { h: 'Conv.', r: 1, v: (c) => fmt.pct(c.sessions ? (c.purchases / c.sessions) * 100 : 0, 2) },
    { h: 'CA', r: 1, v: (c) => fmt.eur0(c.revenue) },
  ], d.channels, { highlight: (c) => c.name === 'Organic Search' });

  // Entonnoir
  const k = d.kpi;
  const steps = [['Sessions', k.sessions.cur], ['Ajouts au panier', k.addToCarts.cur], ['Paiements commencés', k.checkouts.cur], ['Achats', k.purchases.cur]];
  const top = steps[0][1] || 1;
  $('#funnel').innerHTML = steps.map(([l, v], i) => {
    const rate = i ? (steps[i - 1][1] ? (v / steps[i - 1][1]) * 100 : 0) : null;
    return `<div class="step"><span>${l}</span><div class="bar" title="${fmt.pct((v / top) * 100, 1)} des sessions"><div style="width:${Math.max(0.5, (v / top) * 100)}%"></div></div><b class="val num">${fmt.int(v)}</b>${rate != null ? `<span class="rate">${fmt.pct(rate, 1)} de l'étape précédente</span>` : ''}</div>`;
  }).join('') + `<p class="muted" style="margin:6px 0 0;font-size:13px">Abandon panier : <b>${fmt.pct(k.cartAbandon.cur, 0)}</b> ${deltaBadge(k.cartAbandon, KPI_DEFS.cartAbandon)}</p>`;

  // SEO
  $('#seo-kpis').innerHTML = ['gscClicks', 'gscImpressions', 'gscCtr', 'gscPosition'].map(tile).join('');
  $('#seo-legend').innerHTML = legendHtml();
  lineChart('seo-chart', 'clicks', fmt.int);
  $('#seo-summary').textContent = chartSummary('clicks', fmt.int);
  table($('#opps'), [
    { h: 'Requête', v: (q) => esc(q.query) },
    { h: 'Pos.', r: 1, v: (q) => pos(q.position) },
    { h: 'Impr.', r: 1, v: (q) => fmt.int(q.impressions) },
    { h: 'CTR', r: 1, v: (q) => fmt.pct(q.ctr) },
    { h: 'Gain potentiel', r: 1, v: (q) => `<b>+${fmt.int(q.potential)} clics</b>` },
  ], opportunities(d.queries).slice(0, 8));
  table($('#queries'), [
    { h: 'Requête', v: (q) => esc(q.query) },
    { h: 'Clics', r: 1, v: (q) => fmt.int(q.clicks) },
    { h: 'vs préc.', r: 1, v: (q) => diffCell(q.clicks, q.clicksPrev) },
    { h: 'Impr.', r: 1, v: (q) => fmt.int(q.impressions) },
    { h: 'CTR', r: 1, v: (q) => fmt.pct(q.ctr) },
    { h: 'Pos.', r: 1, v: (q) => pos(q.position) },
  ], d.queries.slice(0, 12));
  table($('#pages'), [
    { h: 'Page', v: (p) => `<span class="page" title="${esc(p.page)}">${shortUrl(p.page)}</span>` },
    { h: 'Clics', r: 1, v: (p) => fmt.int(p.clicks) },
    { h: 'Impr.', r: 1, v: (p) => fmt.int(p.impressions) },
    { h: 'CTR', r: 1, v: (p) => fmt.pct(p.ctr) },
    { h: 'Pos.', r: 1, v: (p) => pos(p.position) },
  ], d.pages.slice(0, 12));

  // E-commerce
  $('#shop-kpis').innerHTML = ['revenue', 'orders', 'aov', 'refundRate'].map(tile).join('');
  table($('#products'), [
    { h: 'Produit', v: (p) => esc(p.title) },
    { h: 'Qté', r: 1, v: (p) => fmt.int(p.qty) },
    { h: 'CA', r: 1, v: (p) => fmt.eur0(p.revenue) },
  ], d.products.slice(0, 10));
  $('#customers').innerHTML = `
    <p style="margin:0 0 10px"><b>Aucune donnée personnelle client n'est lue par ce dashboard.</b></p>
    <p class="muted" style="margin:0;font-size:14px">L'accès Shopify est limité aux commandes (montants, dates, produits) : ni noms, ni e-mails, ni adresses.
    Le suivi nouveaux / récurrents pourra être ajouté plus tard si besoin, avec une autorisation dédiée.</p>`;

  // Audience
  $('#aud-kpis').innerHTML = ['users', 'engagementRate', 'avgSessionDuration', 'pagesPerSession'].map(tile).join('');
  const DEV = { desktop: 'Ordinateur', mobile: 'Mobile', tablet: 'Tablette' };
  table($('#devices'), [
    { h: 'Appareil', v: (x) => esc(DEV[x.name] || x.name) },
    { h: 'Sessions', r: 1, v: (x) => fmt.int(x.sessions) },
    { h: 'vs préc.', r: 1, v: (x) => pctDelta(x.sessions, x.sessionsPrev) },
    { h: 'Achats', r: 1, v: (x) => fmt.int(x.purchases) },
    { h: 'Conv.', r: 1, v: (x) => fmt.pct(x.sessions ? (x.purchases / x.sessions) * 100 : 0, 2) },
  ], d.devices);
  table($('#landing'), [
    { h: 'Page d\'entrée', v: (p) => `<span class="page" title="${esc(p.page)}">${shortUrl(p.page)}</span>` },
    { h: 'Sessions', r: 1, v: (p) => fmt.int(p.sessions) },
    { h: 'Engag.', r: 1, v: (p) => fmt.pct(p.engagementRate, 0) },
    { h: 'Achats', r: 1, v: (p) => fmt.int(p.purchases) },
  ], d.landingPages.slice(0, 10));

  // Sources
  const NAMES = { ga4: 'Google Analytics 4', gsc: 'Search Console', shopify: 'Shopify' };
  const LBL = { ok: 'connecté', error: 'erreur', off: 'non configuré' };
  $('#sources').innerHTML = Object.entries(d.sources).map(([key, s]) => `<li class="st ${s.status}" title="${esc(s.message || '')}">${NAMES[key]} : ${d.mode === 'demo' ? 'démo' : LBL[s.status]}</li>`).join('');
  const errs = Object.entries(d.sources).filter(([, s]) => s.status === 'error');
  if (errs.length) $('#errors').innerHTML = errs.map(([key, s]) => `<div class="error-note"><strong>${NAMES[key]} :</strong> ${esc(s.message)}</div>`).join('');
}

/* ---------- Connexion aux données réelles ---------- */

function openLogin(msg = '') {
  $('#login-err').textContent = msg;
  $('#pwd').value = '';
  $('#login').showModal();
}

$('#login-form').addEventListener('submit', (e) => {
  e.preventDefault();
  state.key = $('#pwd').value;
  $('#login').close();
  setMode('live');
  load({ fresh: true });
});
$('#login-cancel').addEventListener('click', () => $('#login').close());

$('#mode-btn').addEventListener('click', () => {
  if (state.mode === 'live') { setMode('demo'); state.key = null; load(); return; }
  if (!state.liveAvailable) {
    $('#errors').innerHTML = '<div class="error-note"><strong>Données réelles non configurées.</strong> Ajoute DASHBOARD_PASSWORD et les accès GA4 / Search Console / Shopify dans les variables d\'environnement Vercel (voir README).</div>';
    return;
  }
  openLogin();
});

/* ---------- Filtres ---------- */

$('#period').addEventListener('click', (e) => {
  const v = e.target.closest('button')?.dataset.v;
  if (!v || v === state.period) return;
  state.period = v; store.set('hc.period', v); load();
});
$('#compare').addEventListener('click', (e) => {
  const v = e.target.closest('button')?.dataset.v;
  if (!v || v === state.cmp) return;
  state.cmp = v; store.set('hc.cmp', v); render();
});
$('#metric-tabs').addEventListener('click', (e) => {
  const m = e.target.closest('button')?.dataset.m;
  if (!m) return;
  state.metric = m; renderMainChart();
});
$('#refresh').addEventListener('click', () => load({ fresh: true }));

/* ---------- Acquisition payante : pages « Stay tuned » ---------- */

const PAID = {
  'google-ads': {
    name: 'Google Ads',
    pitch: 'Search et Shopping sur les requêtes produits (U-1000 R2V, AR2V, H07RN-F…) pour accélérer pendant que le SEO monte en puissance.',
    kpis: ['Dépense', 'Impressions', 'Clics', 'CTR', 'CPC', 'Conversions', 'CPA', 'ROAS'],
    plan: [['Source', 'API Google Ads, compte lié à GA4'], ['Suivi', 'Conversions d\'achat Shopify importées dans Google Ads'], ['Vue prévue', 'Dépense et ROAS par campagne, termes de recherche, comparaison SEO / payant sur les mêmes requêtes']],
  },
  'meta-ads': {
    name: 'Meta Ads',
    pitch: 'Facebook et Instagram pour le retargeting des visiteurs qui ont consulté une fiche câble sans acheter.',
    kpis: ['Dépense', 'Impressions', 'Clics', 'CTR', 'CPC', 'Leads', 'CPA', 'ROAS'],
    plan: [['Source', 'Marketing API Meta (lecture seule)'], ['Suivi', 'Pixel et Conversions API via l\'app Shopify Facebook & Instagram'], ['Vue prévue', 'Dépense et ventes par campagne, répartition par placement, fréquence']],
  },
  'linkedin-ads': {
    name: 'LinkedIn Ads',
    pitch: 'Ciblage B2B des installateurs, tableautiers et acheteurs industriels pour l\'offre sur devis Hoffman et Boulanger.',
    kpis: ['Dépense', 'Impressions', 'Clics', 'CTR', 'CPC', 'Leads', 'Coût / lead', 'Taux de formulaire'],
    plan: [['Source', 'API LinkedIn Marketing'], ['Suivi', 'Insight Tag + formulaires Lead Gen'], ['Vue prévue', 'Leads par poste et secteur, coût par lead, demandes de devis']],
  },
};

function renderPaid() {
  for (const [id, p] of Object.entries(PAID)) {
    document.querySelector(`.view[data-view="${id}"]`).innerHTML = `
      <section>
        <div class="tuned">
          <div class="kicker">Bientôt</div>
          <h2>${p.name} arrive bientôt</h2>
          <p>Ce levier n'est pas encore activé chez Hoffman Cable. ${p.pitch}</p>
        </div>
      </section>
      <section>
        <div class="sec-head"><h2>Indicateurs qui s'afficheront ici</h2><span class="src">${p.name}</span></div>
        <div class="grid g-kpi ghost-kpis">${p.kpis.map((k) => `<div class="card kpi"><div class="label"><span>${k}</span><span class="tag">${p.name}</span></div><div class="value">—</div><div class="foot">En attente du lancement</div></div>`).join('')}</div>
      </section>
      <section>
        <div class="sec-head"><h2>Ce qu'il faudra brancher</h2></div>
        <div class="plan">${p.plan.map(([t, d]) => `<div class="card"><h3>${t}</h3><p>${d}</p></div>`).join('')}</div>
      </section>`;
  }
}

/* ---------- Navigation entre les parties ---------- */

function showView() {
  const views = [...document.querySelectorAll('.view')];
  const id = location.hash.slice(1);
  const target = views.find((v) => v.dataset.view === id) || views[0];
  views.forEach((v) => { v.hidden = v !== target; });
  document.querySelectorAll('#nav a').forEach((a) => {
    if (a.dataset.view === target.dataset.view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  $('#view-title').textContent = target.dataset.title;
  document.title = `${target.dataset.title} · Pilotage marketing Hoffman Cable`;
  // Les filtres de période n'ont pas de sens sur les pages « Stay tuned »
  const paid = target.dataset.view in PAID;
  $('#period').hidden = paid; $('#compare').hidden = paid; $('#range-label').hidden = paid;
  document.body.classList.toggle('paid-view', paid);
  // Les graphiques créés dans une partie masquée doivent recalculer leur taille
  requestAnimationFrame(() => Object.values(charts).forEach((c) => c.resize()));
  window.scrollTo({ top: 0 });
}
window.addEventListener('hashchange', showView);

/* ---------- Démarrage ---------- */

(async function init() {
  if (typeof Chart !== 'undefined') Chart.defaults.font.family = 'Assistant, system-ui, sans-serif';
  renderPaid();
  showView();
  try {
    const st = await fetch('/api/status').then((r) => (r.ok ? r.json() : null));
    state.liveAvailable = Boolean(st?.liveAvailable);
  } catch { state.liveAvailable = false; }
  store.set('hc.key', null, sessionStorage); // efface un mot de passe mémorisé par une ancienne version
  setMode('demo');
  load();
})();
