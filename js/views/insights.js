// Leadership insight pages: Needs attention · Pipeline trend · Forecast trust.
// These are additive — they read state but never change the analytics in dashboards.js.
import { h, nInt, nDec, pct, fmtDate, todayISO, downloadCSV, uniq } from '../util.js';
import { state, S, stageNames } from '../model.js';
import * as I from '../insights.js';
import { panel, kpiStrip, chartBox, dataTable, empty, icon, toast, palette } from '../ui.js';
import * as api from '../api.js';
import { openOpp } from './opps.js';
import { openWeekly } from './weekly.js';

const lakh = v => (v || 0) / (S().inrLakh || 100000);
const crore = v => (v || 0) / (S().inrCrore || 10000000);
const L2 = v => nDec(lakh(v), 2);
const canEdit = () => state.user.role !== 'viewer';
const sel = (label, value, options, onChange) => h('label', { class: 'fld' }, label,
  h('select', { onchange: e => onChange(e.target.value) }, h('option', { value: 'All' }, 'All'), options.map(o => h('option', { value: o, selected: o === value }, o))));
const csvBtn = (name, tbl) => h('button', { class: 'btn sm', onclick: () => { const d = tbl.exportRows(); downloadCSV(name, d.headers, d.rows); } }, icon('down'), 'CSV');
const sub = text => h('span', { style: 'color:var(--muted);font-size:12.5px' }, text);

export const attentionCtx = () => ({ today: todayISO(), staleWeeks: Number(S().staleWeeks) || 2, highValueL: Number(S().highValueL) || 50, inrLakh: S().inrLakh || 100000 });
export const attentionList = () => I.attention(state.opps, state.weekly, attentionCtx());

/* =========================  NEEDS ATTENTION  ========================= */
const af = { flag: 'All', pam: 'All', circle: 'All' };
export function attentionView() {
  const root = h('div');
  const render = () => {
    const all = attentionList(), ctx = attentionCtx();
    if (!state.opps.length) { root.replaceChildren(empty('No opportunities yet', 'Add opportunities and anything that needs leadership action will be listed here.')); return; }
    if (!all.length) { root.replaceChildren(empty('Nothing needs attention', `No open deal has an overdue PO date, an unanswered support request, a stale update or a low-confidence high-value flag.`)); return; }
    const rows = all.filter(r => (af.flag === 'All' || r.flags.some(f => f.type === af.flag)) && (af.pam === 'All' || r.pam === af.pam) && (af.circle === 'All' || r.circle === af.circle));
    const count = t => all.filter(r => r.flags.some(f => f.type === t)).length;
    const tile = (t, sub2) => ({ label: I.FLAGS[t].label, value: count(t), sub: sub2 });
    const table = dataTable({ rows, initialSort: { key: 'score', dir: 'desc' }, onRowClick: r => openOpp(r.id), exportName: 'needs-attention',
      empty: empty('No matches', 'Clear a filter to see every flagged deal.'),
      columns: [
        { key: 'score', label: 'Priority', num: true, render: r => h('span', { class: 'sig ' + (r.score >= 4 ? 'red' : r.score >= 2 ? 'amber' : 'green'), title: 'Sum of flag weights' }, h('span', { class: 'bars' }, h('i'), h('i'), h('i')), r.score >= 4 ? 'High' : r.score >= 2 ? 'Medium' : 'Low') },
        { key: 'account', label: 'Account', render: r => h('div', null, h('b', null, r.account), h('div', { style: 'color:var(--muted);font-size:12px' }, r.id)) },
        { key: 'pam', label: 'PAM' }, { key: 'stage', label: 'Stage' },
        { key: 'tcv', label: 'TCV (₹ L)', num: true, render: r => L2(r.tcv) },
        { key: 'poDate', label: 'Expected PO', render: r => fmtDate(r.poDate) },
        { key: 'why', label: 'Why it is flagged', cls: 'wrap', value: r => r.flags.map(f => f.detail).join('; '), render: r => h('div', { style: 'display:grid;gap:4px;min-width:300px;max-width:440px;white-space:normal' }, r.flags.map(f => h('div', { style: 'line-height:1.35' }, h('b', { style: 'color:' + (f.sev >= 2 ? 'var(--bad)' : 'var(--warn)') }, I.FLAGS[f.type].label + ': '), h('span', { style: 'color:var(--muted)' }, f.detail)))) },
        { key: 'act', label: '', sortable: false, export: false, cls: 'act', render: r => h('span', null,
          h('button', { class: 'icon-btn', title: 'Open opportunity', 'aria-label': 'Open ' + r.id, onclick: () => openOpp(r.id) }, icon('eye')),
          canEdit() ? h('button', { class: 'icon-btn', title: 'Add weekly update', 'aria-label': 'Add weekly update for ' + r.id, onclick: () => openWeekly(null, r.id) }, icon('check')) : null) }] });
    root.replaceChildren(
      kpiStrip([{ label: 'Deals needing action', value: all.length, sub: `${L2(all.reduce((s, r) => s + r.tcv, 0))} ₹ L TCV at stake`, lead: true },
        tile('poOverdue', 'expected PO date is in the past'), tile('mgmtSupport', 'latest weekly update asks for help'),
        tile('lowConfidence', `TCV ≥ ₹ ${ctx.highValueL} L, confidence Low`), tile('actionOverdue', 'target date passed'), tile('stale', `no update for ${ctx.staleWeeks}+ weeks`)]),
      h('div', { class: 'toolbar mt' },
        h('label', { class: 'fld' }, 'Flag', h('select', { onchange: e => { af.flag = e.target.value; render(); } }, h('option', { value: 'All' }, 'All'), Object.entries(I.FLAGS).map(([k, f]) => h('option', { value: k, selected: k === af.flag }, f.label)))), sel('PAM', af.pam, uniq(all.map(r => r.pam)).filter(Boolean).sort(), v => { af.pam = v; render(); }),
        sel('Circle', af.circle, uniq(all.map(r => r.circle)).filter(Boolean).sort(), v => { af.circle = v; render(); }), h('span', { class: 'grow' }), csvBtn('needs-attention.csv', table)),
      panel('Where to act', table, 'highest priority first, then by TCV'));
  };
  render(); return root;
}

/* =========================  PIPELINE TREND  ========================= */
let trendSince = '';
const diffCache = new Map();
export function trendView() {
  const root = h('div');
  const snaps = () => state.snapshots.slice().sort((a, b) => a.date < b.date ? -1 : 1);
  const render = () => {
    const sn = snaps(), pal = palette();
    const take = canEdit() ? h('button', { class: 'btn', onclick: async e => {
      e.currentTarget.disabled = true;
      try { const r = await api.call('takeSnapshot'); state.snapshots = r.snapshots; diffCache.clear(); toast('Snapshot saved for today'); render(); } catch (x) { toast(x.message, 'err'); e.currentTarget.disabled = false; }
    } }, icon('refresh'), 'Take snapshot now') : null;
    if (!sn.length) { root.replaceChildren(h('div', { class: 'toolbar' }, h('span', { class: 'grow' }), take), empty('No snapshots yet', 'A snapshot is saved every Monday morning once the timer is installed (see Settings ▸ Digest & snapshots). Take the first one now to start the trend.')); return; }
    const last = sn[sn.length - 1], prev = sn.length > 1 ? sn[sn.length - 2] : null;
    const delta = (k, f, unit) => { if (!prev) return `${sn.length} snapshot`; const d = f(last[k]) - f(prev[k]); return `${d >= 0 ? '+' : '−'}${nDec(Math.abs(d), unit === '%' ? 1 : 2)}${unit === '%' ? ' pts' : ''} vs ${fmtDate(prev.date)}`; };
    const labels = sn.map(s => fmtDate(s.date).slice(0, 6));
    const line = (datasets, tipFn) => ({ type: 'line', data: { labels, datasets }, options: { elements: { line: { tension: .25, borderWidth: 2 }, point: { radius: sn.length > 30 ? 0 : 3 } }, plugins: { tooltip: { callbacks: { label: c => ` ${c.dataset.label}: ${tipFn(c.parsed.y)}` } } } } });
    const since = chooseSince(sn);
    const diffHost = h('div');
    root.replaceChildren(
      h('div', { class: 'toolbar' }, sub(`${sn.length} snapshot${sn.length > 1 ? 's' : ''} · latest ${fmtDate(last.date)}`), h('span', { class: 'grow' }), take),
      kpiStrip([{ label: 'Funnel TCV (open)', value: nDec(crore(last.funnelTcv), 2), unit: '₹ Cr', sub: delta('funnelTcv', crore, 'Cr'), lead: true },
        { label: 'Weighted value', value: nDec(crore(last.weighted), 2), unit: '₹ Cr', sub: delta('weighted', crore, 'Cr') },
        { label: 'Open deals', value: last.open, sub: prev ? `${last.open - prev.open >= 0 ? '+' : '−'}${Math.abs(last.open - prev.open)} vs ${fmtDate(prev.date)}` : '' },
        { label: 'Win rate', value: pct(last.winRate), sub: `${last.won} won / ${last.lost} lost` }]),
      h('div', { class: 'grid g2 mt' },
        panel('Funnel TCV and weighted value', chartBox(line([{ label: 'Funnel TCV', data: sn.map(s => crore(s.funnelTcv)), borderColor: pal[0], backgroundColor: pal[0] }, { label: 'Weighted', data: sn.map(s => crore(s.weighted)), borderColor: pal[1], backgroundColor: pal[1] }], v => nDec(v, 2) + ' ₹ Cr'), { label: 'Funnel TCV and weighted value over time' }), '₹ Crore'),
        panel('Open deals', chartBox(line([{ label: 'Open deals', data: sn.map(s => s.open), borderColor: pal[0], backgroundColor: pal[0] }, { label: 'Won (cumulative)', data: sn.map(s => s.won), borderColor: pal[2], backgroundColor: pal[2] }], v => nInt(v)), { label: 'Open and won deal counts over time' }), 'count'),
        panel('Win rate', chartBox({ ...line([{ label: 'Win rate', data: sn.map(s => s.winRate * 100), borderColor: pal[0], backgroundColor: pal[0] }], v => nDec(v, 1) + '%'), y: { suggestedMax: 100 } }, { label: 'Win rate over time' }), 'won ÷ (won + lost)'),
        panel('Funnel age mix', chartBox({ type: 'bar', data: { labels, datasets: [{ label: 'Green', data: sn.map(s => s.green), backgroundColor: getComputedStyle(document.documentElement).getPropertyValue('--good').trim() }, { label: 'Amber', data: sn.map(s => s.amber), backgroundColor: getComputedStyle(document.documentElement).getPropertyValue('--warn').trim() }, { label: 'Red', data: sn.map(s => s.red), backgroundColor: getComputedStyle(document.documentElement).getPropertyValue('--bad').trim() }] }, options: { scales: { x: { stacked: true }, y: { stacked: true } } } }, { label: 'Open deals by RAG over time' }), 'open deals by days since funnel')),
      panel('What changed since…', h('div', null,
        h('div', { class: 'toolbar', style: 'margin-bottom:10px' }, h('label', { class: 'fld' }, 'Compare today with snapshot',
          h('select', { onchange: e => { trendSince = e.target.value; render(); } }, sn.slice().reverse().map(s => h('option', { value: s.date, selected: s.date === since }, fmtDate(s.date))))), sub('Compares each deal’s stage and status then vs now.')), diffHost)));
    loadDiff(since, diffHost);
  };
  render(); return root;
}
function chooseSince(sn) {
  if (trendSince && sn.some(s => s.date === trendSince)) return trendSince;
  const today = todayISO(), older = sn.filter(s => s.date < today);
  return (older.length ? older[older.length - 1] : sn[sn.length - 1]).date;
}
async function loadDiff(date, host) {
  host.replaceChildren(h('div', { class: 'empty' }, 'Loading…'));
  try {
    if (!diffCache.has(date)) diffCache.set(date, (await api.call('snapshotDeals', { date })).deals);
    const d = I.diffDeals(diffCache.get(date), state.opps, stageNames());
    const cats = [['new', 'New'], ['forward', 'Moved forward'], ['back', 'Moved back'], ['won', 'Won'], ['lost', 'Lost'], ['removed', 'Removed']];
    let active = cats.find(c => d[c[0]].length)?.[0] || 'new';
    const draw = () => {
      const rows = d[active];
      const t = dataTable({ rows, initialSort: { key: 'tcv', dir: 'desc' }, onRowClick: r => state.opps.some(o => o.id === r.id) && openOpp(r.id), empty: empty('None', 'No deals in this group.'),
        columns: [{ key: 'id', label: 'Opp ID' }, { key: 'account', label: 'Account' }, { key: 'pam', label: 'PAM' },
          { key: 'stage', label: active === 'new' || active === 'removed' ? 'Stage' : 'Stage now', render: r => (r.prevStage && r.prevStage !== r.stage && active !== 'removed') ? `${r.prevStage} → ${r.stage}` : r.stage },
          { key: 'tcv', label: 'TCV (₹ L)', num: true, render: r => L2(r.tcv) }] });
      host.replaceChildren(kpiStrip(cats.map(([k, l]) => ({ label: l, value: d[k].length, sub: `${L2(d[k].reduce((s, r) => s + r.tcv, 0))} ₹ L` }))),
        h('div', { class: 'toolbar mt' }, h('div', { class: 'seg' }, cats.map(([k, l]) => h('button', { 'aria-pressed': String(active === k), onclick: () => { active = k; draw(); } }, `${l} (${d[k].length})`))), h('span', { class: 'grow' }), csvBtn(`changes-since-${date}.csv`, t)), t);
    };
    draw();
  } catch (e) { host.replaceChildren(empty('Could not load that snapshot', e.message)); }
}

/* =========================  FORECAST TRUST  ========================= */
export function trustView() {
  if (!state.opps.length) return empty('No opportunities yet', 'Stage timings and PO-date reliability appear once deals are tracked.');
  const pal = palette(), today = todayISO();
  const v = I.velocity(state.opps, state.history, stageNames(), today), sl = I.slippage(state.opps, state.history, today);
  const stalledTcv = v.stalled.reduce((s, r) => s + r.tcv, 0);
  const withData = v.stages.filter(s => s.n > 0);
  const rateColor = r => r >= .5 ? 'var(--bad)' : r >= .25 ? 'var(--warn)' : 'var(--good)';
  const vt = dataTable({ rows: v.stages, columns: [{ key: 'stage', label: 'Stage' }, { key: 'n', label: 'Completed stays', num: true },
    { key: 'avg', label: 'Avg days in stage', num: true, render: r => r.avg == null ? '—' : nDec(r.avg, 1) }, { key: 'median', label: 'Median days', num: true, render: r => r.median == null ? '—' : nDec(r.median, 1) },
    { key: 'open', label: 'Open deals here', num: true }], empty: empty('No stages', 'Stages come from Settings ▸ Dropdown lists.') });
  const st = dataTable({ rows: v.stalled, initialSort: { key: 'days', dir: 'desc' }, onRowClick: r => openOpp(r.id), exportName: 'stalled',
    empty: empty('No stalled deals', 'Every open deal has moved within its usual time for its stage.'),
    columns: [{ key: 'id', label: 'Opp ID' }, { key: 'account', label: 'Account' }, { key: 'pam', label: 'PAM' }, { key: 'stage', label: 'Stage' },
      { key: 'days', label: 'Days in stage', num: true }, { key: 'avg', label: 'Usual (avg)', num: true, render: r => r.avg == null ? '—' : nDec(r.avg, 0) },
      { key: 'since', label: 'In stage since', render: r => fmtDate(r.since) }, { key: 'tcv', label: 'TCV (₹ L)', num: true, render: r => L2(r.tcv) }] });
  const pt = dataTable({ rows: sl.rows, initialSort: { key: 'rate', dir: 'desc' }, exportName: 'po-date-reliability',
    empty: empty('No PO dates yet', 'Add an expected PO date to opportunities to see how reliable each PAM’s dates are.'),
    columns: [{ key: 'pam', label: 'PAM' }, { key: 'deals', label: 'Deals with PO date', num: true }, { key: 'slipped', label: 'Pushed back', num: true },
      { key: 'rate', label: 'Slippage rate', num: true, render: r => h('b', { style: 'color:' + rateColor(r.rate) }, pct(r.rate)) },
      { key: 'slips', label: 'Total pushes', num: true }, { key: 'avgPush', label: 'Avg push (days)', num: true, render: r => r.avgPush == null ? '—' : nDec(r.avgPush, 0) },
      { key: 'tcvAtRisk', label: 'Open TCV at risk (₹ L)', num: true, render: r => L2(r.tcvAtRisk) }] });
  const rt = dataTable({ rows: sl.repeat, onRowClick: r => openOpp(r.id), initialSort: { key: 'slips', dir: 'desc' }, empty: empty('None', 'No open deal has had its PO date pushed back twice or more.'),
    columns: [{ key: 'id', label: 'Opp ID' }, { key: 'account', label: 'Account' }, { key: 'pam', label: 'PAM' }, { key: 'stage', label: 'Stage' }, { key: 'slips', label: 'Times pushed', num: true },
      { key: 'origPoDate', label: 'First promised', render: r => fmtDate(r.origPoDate) }, { key: 'poDate', label: 'Now expected', render: r => fmtDate(r.poDate) },
      { key: 'pushedDays', label: 'Pushed (days)', num: true, render: r => r.pushedDays == null ? '—' : r.pushedDays }, { key: 'tcv', label: 'TCV (₹ L)', num: true, render: r => L2(r.tcv) }] });
  const pamsCh = sl.rows.filter(r => r.deals > 0).slice(0, 15);
  return h('div', null,
    kpiStrip([{ label: 'Stalled deals', value: v.stalled.length, sub: `${L2(stalledTcv)} ₹ L TCV, past usual time in stage`, lead: true },
      { label: 'PO dates pushed back', value: pct(sl.total.rate), sub: `${sl.total.slipped} of ${sl.total.deals} deals with a PO date` },
      { label: 'Total pushes', value: sl.total.slips, sub: 'every time a PO date moved later' },
      { label: 'Pushed 2+ times', value: sl.repeat.length, sub: 'open deals, least reliable dates' }]),
    h('div', { class: 'grid g2 mt' },
      panel('Average days per stage', withData.length ? chartBox({ type: 'bar', data: { labels: withData.map(s => s.stage), datasets: [{ label: 'Avg days', data: withData.map(s => Number(nDec(s.avg, 1).replace(/,/g, ''))), backgroundColor: pal[0] }] }, options: { indexAxis: 'y' } }, { label: 'Average days spent in each stage' }) : empty('Not enough history yet', 'Stage speed is measured from deals that have already moved on. It builds up as stages change.'), 'completed stays only'),
      panel('PO-date slippage by PAM', pamsCh.length ? chartBox({ type: 'bar', data: { labels: pamsCh.map(r => r.pam), datasets: [{ label: 'Slippage rate %', data: pamsCh.map(r => Math.round(r.rate * 100)), backgroundColor: pal[1] }] }, options: { indexAxis: 'y' }, x: { max: 100 } }, { label: 'Share of deals whose PO date was pushed back, by PAM' }) : empty('No PO dates yet', 'Add expected PO dates to opportunities.'), '% of deals pushed back')),
    h('div', { class: 'mt' }, panel('Stage speed', vt, 'average and median days from stage entry to stage exit')),
    h('div', { class: 'mt' }, panel('Stalled deals', st, `open, and in the same stage longer than 1.5× the usual time (min. 14 days; 30 when no history)`)),
    h('div', { class: 'mt' }, panel('How reliable is each PAM’s expected PO date?', pt, 'pushed back = PO date moved later at least once')),
    h('div', { class: 'mt' }, panel('Deals pushed back 2+ times', rt)));
}
