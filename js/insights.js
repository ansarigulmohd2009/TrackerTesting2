// Pure leadership-insight logic (no DOM, no imports) so it can be tested in Node and
// cross-checked against the same rules in backend/Code.gs. Inputs are RAW opportunity rows.

const num = v => (v === '' || v == null || isNaN(v)) ? 0 : Number(v);
const dayDiff = (a, b) => { const p = s => String(s).slice(0, 10).split('-').map(Number); return Math.round((Date.UTC(...[p(b)[0], p(b)[1] - 1, p(b)[2]]) - Date.UTC(...[p(a)[0], p(a)[1] - 1, p(a)[2]])) / 86400000); };
export const daysBetweenISO = dayDiff;

export function money(o) {
  const tcv = num(o.mrc) * num(o.duration) + num(o.otc);
  const prob = (o.probability === '' || o.probability == null) ? 0 : Number(o.probability);
  return { tcv, mrc: num(o.mrc), arc: num(o.mrc) * 12 + num(o.otc), weighted: tcv * prob, prob,
    status: o.stage === 'Won' ? 'Won' : o.stage === 'Lost' ? 'Lost' : 'Open' };
}

export const currentWeek = weekly => weekly.reduce((m, w) => Math.max(m, Number(w.week) || 0), 0);

/** Latest weekly row per opportunity: highest week; the later row wins ties. */
export function latestWeekly(weekly) {
  const m = new Map();
  weekly.forEach(w => { const p = m.get(w.oppId); if (!p || Number(w.week) >= Number(p.week)) m.set(w.oppId, w); });
  return m;
}

export const FLAGS = {
  poOverdue: { label: 'PO date passed', sev: 2 },
  mgmtSupport: { label: 'Management support asked', sev: 2 },
  lowConfidence: { label: 'High value, low confidence', sev: 2 },
  actionOverdue: { label: 'Next action overdue', sev: 1 },
  stale: { label: 'No recent update', sev: 1 },
};

/** Open deals that need leadership action. Mirrors attention_() in Code.gs. */
export function attention(opps, weekly, ctx) {
  const cw = currentWeek(weekly), latest = latestWeekly(weekly), out = [];
  opps.forEach(o => {
    const d = money(o); if (d.status !== 'Open') return;
    const flags = [], lw = latest.get(o.id);
    if (o.poDate && o.poDate < ctx.today) flags.push({ type: 'poOverdue', sev: 2, detail: `Expected PO ${o.poDate} (${dayDiff(o.poDate, ctx.today)} days ago)` });
    if (lw && lw.mgmtSupport === 'Y') flags.push({ type: 'mgmtSupport', sev: 2, detail: `Management support requested (week ${lw.week})` });
    if (lw && lw.confidence === 'Low' && d.tcv >= ctx.highValueL * ctx.inrLakh) flags.push({ type: 'lowConfidence', sev: 2, detail: 'High-value deal, low closure confidence' });
    if (lw && lw.targetDate && lw.targetDate < ctx.today) flags.push({ type: 'actionOverdue', sev: 1, detail: `Next action due ${lw.targetDate}` + (lw.nextAction ? ': ' + lw.nextAction : '') });
    if (cw > 0) {
      if (lw) { const gap = cw - Number(lw.week); if (gap >= ctx.staleWeeks) flags.push({ type: 'stale', sev: 1, detail: `No update for ${gap} weeks (last: week ${lw.week})` }); }
      else if (o.funnelDate && dayDiff(o.funnelDate, ctx.today) >= 7) flags.push({ type: 'stale', sev: 1, detail: 'No weekly update logged yet' });
    }
    if (!flags.length) return;
    out.push({ id: o.id, account: o.account, name: o.name, pam: o.pam, circle: o.circle, stage: o.stage, tcv: d.tcv, poDate: o.poDate || '', flags, score: flags.reduce((s, f) => s + f.sev, 0) });
  });
  return out.sort((a, b) => (b.score - a.score) || (b.tcv - a.tcv));
}

/** Snapshot summary row for a date. Mirrors summary_() in Code.gs. */
export function summarize(opps, date, s) {
  const r = { date, open: 0, won: 0, lost: 0, funnelTcv: 0, weighted: 0, mrc: 0, arc: 0, wonTcv: 0, winRate: 0, red: 0, amber: 0, green: 0 };
  opps.forEach(o => {
    const d = money(o);
    if (d.status === 'Won') { r.won++; r.wonTcv += d.tcv; } else if (d.status === 'Lost') r.lost++;
    else {
      r.open++; r.funnelTcv += d.tcv; r.weighted += d.weighted; r.mrc += d.mrc; r.arc += d.arc;
      if (o.funnelDate) { const age = dayDiff(o.funnelDate, date); if (age <= s.ragGreen) r.green++; else if (age <= s.ragAmber) r.amber++; else r.red++; }
    }
  });
  r.winRate = (r.won + r.lost) ? r.won / (r.won + r.lost) : 0;
  Object.keys(r).forEach(k => { if (typeof r[k] === 'number') r[k] = Math.round(r[k] * 10000) / 10000; });
  return r;
}
export const dealRow = (o, date) => { const d = money(o); return { date, oppId: o.id, account: o.account, pam: o.pam, circle: o.circle, stage: o.stage, status: d.status, probability: d.prob, tcv: d.tcv, mrc: d.mrc, weighted: d.weighted, poDate: o.poDate || '' }; };

/** Movement between a snapshot's deals and the current deals. Mirrors diff_() in Code.gs. */
export function diffDeals(prev, opps, stageOrder) {
  const idx = new Map(stageOrder.map((s, i) => [s, i]));
  const pm = new Map(prev.map(p => [p.oppId, p]));
  const out = { new: [], forward: [], back: [], won: [], lost: [], removed: [] }, seen = new Set();
  opps.forEach(o => {
    seen.add(o.id);
    const d = money(o), p = pm.get(o.id);
    const item = { id: o.id, account: o.account, pam: o.pam, stage: o.stage, prevStage: p ? p.stage : '', tcv: d.tcv };
    if (!p) { (d.status === 'Won' ? out.won : d.status === 'Lost' ? out.lost : out.new).push(item); return; }
    const was = p.status;
    if (was === 'Open' && d.status === 'Won') out.won.push(item);
    else if (was === 'Open' && d.status === 'Lost') out.lost.push(item);
    else if (was !== 'Open' && d.status === 'Open') out.back.push(item);
    else if (was === 'Open' && d.status === 'Open' && idx.has(o.stage) && idx.has(p.stage)) {
      if (idx.get(o.stage) > idx.get(p.stage)) out.forward.push(item); else if (idx.get(o.stage) < idx.get(p.stage)) out.back.push(item);
    }
  });
  prev.forEach(p => { if (!seen.has(p.oppId)) out.removed.push({ id: p.oppId, account: p.account, pam: p.pam, stage: p.stage, prevStage: p.stage, tcv: num(p.tcv) }); });
  return out;
}

/** The date a deal entered its current stage (server-recorded; falls back to history, then funnel date). */
export function stageSince(o, history) {
  if (o.stageEnteredDate) return o.stageEnteredDate;
  let last = '';
  (history || []).forEach(h => { if (h.oppId === o.id && h.field === 'stage' && h.to === o.stage && h.date > last) last = h.date; });
  return last || o.funnelDate || '';
}

/** Real stage-by-stage speed (from completed stays in History) and the open deals that are stalled. */
export function velocity(opps, history, stageOrder, today) {
  const ev = new Map();
  (history || []).filter(h => h.field === 'stage').forEach(h => { if (!ev.has(h.oppId)) ev.set(h.oppId, []); ev.get(h.oppId).push(h); });
  const stays = new Map();
  ev.forEach(list => {
    list.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
    for (let i = 0; i + 1 < list.length; i++) {
      const st = list[i].to; if (!st) continue;
      if (!stays.has(st)) stays.set(st, []);
      stays.get(st).push(dayDiff(list[i].date, list[i + 1].date));
    }
  });
  const stages = stageOrder.filter(s => s !== 'Won' && s !== 'Lost').map(stage => {
    const a = (stays.get(stage) || []).slice().sort((x, y) => x - y);
    const avg = a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
    const med = a.length ? (a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2) : null;
    return { stage, n: a.length, avg, median: med, open: opps.filter(o => o.stage === stage).length };
  });
  const avgOf = new Map(stages.map(s => [s.stage, s.avg]));
  const stalled = [];
  opps.forEach(o => {
    const d = money(o); if (d.status !== 'Open') return;
    const since = stageSince(o, history); if (!since) return;
    const days = dayDiff(since, today), avg = avgOf.get(o.stage);
    const threshold = avg != null ? Math.max(14, Math.round(avg * 1.5)) : 30;
    if (days >= threshold) stalled.push({ id: o.id, account: o.account, pam: o.pam, stage: o.stage, days, avg, threshold, tcv: d.tcv, since });
  });
  stalled.sort((a, b) => b.days - a.days);
  return { stages, stalled };
}

/** How reliable each PAM's expected-PO dates are. */
export function slippage(opps, history, today) {
  const pushes = new Map();
  (history || []).forEach(h => { if (h.field === 'poDate' && h.from && h.to && h.to > h.from) { const a = pushes.get(h.oppId) || []; a.push(dayDiff(h.from, h.to)); pushes.set(h.oppId, a); } });
  const by = new Map(), repeat = [];
  opps.forEach(o => {
    if (!o.poDate) return;
    const d = money(o), p = o.pam || 'Unassigned';
    if (!by.has(p)) by.set(p, { pam: p, deals: 0, slipped: 0, slips: 0, pushDays: [], tcvAtRisk: 0 });
    const r = by.get(p), n = num(o.poDateSlips);
    r.deals++; if (n > 0) { r.slipped++; r.slips += n; (pushes.get(o.id) || []).forEach(x => r.pushDays.push(x)); if (d.status === 'Open') r.tcvAtRisk += d.tcv; }
    if (n >= 2 && d.status === 'Open') repeat.push({ id: o.id, account: o.account, pam: p, stage: o.stage, slips: n, origPoDate: o.origPoDate || '', poDate: o.poDate, pushedDays: o.origPoDate ? dayDiff(o.origPoDate, o.poDate) : null, tcv: d.tcv });
  });
  const rows = [...by.values()].map(r => ({ pam: r.pam, deals: r.deals, slipped: r.slipped, rate: r.deals ? r.slipped / r.deals : 0, slips: r.slips,
    avgPush: r.pushDays.length ? r.pushDays.reduce((s, x) => s + x, 0) / r.pushDays.length : null, tcvAtRisk: r.tcvAtRisk }))
    .sort((a, b) => (b.rate - a.rate) || (b.deals - a.deals));
  const deals = rows.reduce((s, r) => s + r.deals, 0), slipped = rows.reduce((s, r) => s + r.slipped, 0);
  repeat.sort((a, b) => b.slips - a.slips || b.tcv - a.tcv);
  return { rows, repeat, total: { deals, slipped, rate: deals ? slipped / deals : 0, slips: rows.reduce((s, r) => s + r.slips, 0) } };
}

/* ---------------- Monday digest (used for the preview in demo mode) ---------------- */
export function digestData(opps, weekly, settings, snapshots, prevDeals, history, stageOrder, today) {
  const s = settings, snaps = snapshots.filter(x => x.date < today), prev = snaps.length ? snaps[snaps.length - 1] : null;
  const cur = summarize(opps, today, s);
  const moves = prev ? diffDeals(prevDeals || [], opps, stageOrder) : null;
  const open = opps.map(o => ({ o, d: money(o) })).filter(x => x.d.status === 'Open').sort((a, b) => b.d.weighted - a.d.weighted);
  const top = open.slice(0, 5).map(x => ({ id: x.o.id, account: x.o.account, pam: x.o.pam, stage: x.o.stage, tcv: x.d.tcv, weighted: x.d.weighted, poDate: x.o.poDate || '' }));
  const att = attention(opps, weekly, { today, staleWeeks: s.staleWeeks, highValueL: s.highValueL, inrLakh: s.inrLakh });
  const stalled = [];
  open.forEach(x => { const since = x.o.stageEnteredDate || x.o.funnelDate; if (!since) return; const days = dayDiff(since, today); if (days >= 30) stalled.push({ id: x.o.id, account: x.o.account, pam: x.o.pam, stage: x.o.stage, days, tcv: x.d.tcv }); });
  stalled.sort((a, b) => b.days - a.days);
  return { today, cur, prev, moves, top, attention: att, stalled, appUrl: s.appUrl || '', lakh: s.inrLakh };
}
const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const lk = (v, L) => (Math.round(v / L * 10) / 10).toLocaleString('en-IN') + ' L';
export function digestHtml(d) {
  const L = d.lakh || 100000, c = d.cur, p = d.prev;
  const table = (head, rows) => !rows.length ? '<p style="color:#6b7a8c;margin:4px 0 14px">Nothing to report.</p>'
    : '<table style="border-collapse:collapse;width:100%;font-size:13px;margin:6px 0 16px"><tr>' + head.map(x => `<th style="text-align:left;padding:6px 8px;background:#eef2f7;color:#34465c;font-weight:600">${x}</th>`).join('') + '</tr>' +
      rows.map(r => '<tr>' + r.map(x => `<td style="padding:6px 8px;border-bottom:1px solid #e3e9f0">${esc(x)}</td>`).join('') + '</tr>').join('') + '</table>';
  const h2 = t => `<h2 style="font-size:15px;margin:18px 0 2px;color:#0f2742">${t}</h2>`;
  let html = '<div style="font-family:Arial,Helvetica,sans-serif;color:#1c2b3a;max-width:720px">';
  html += `<h1 style="font-size:19px;margin:0 0 4px;color:#0f2742">Managed Wi-Fi pipeline - week of ${esc(d.today)}</h1>`;
  html += `<p style="margin:0 0 10px;color:#6b7a8c;font-size:13px">${c.open} open deals - funnel ${lk(c.funnelTcv, L)} - weighted ${lk(c.weighted, L)} - won ${c.won} - win rate ${Math.round(c.winRate * 100)}%</p>`;
  html += h2("Last week's movement" + (p ? ` (since ${esc(p.date)})` : ''));
  if (!d.moves) html += '<p style="color:#6b7a8c;margin:4px 0 14px">No earlier snapshot yet. Movement will appear from next week.</p>';
  else {
    html += `<p style="margin:4px 0 8px;font-size:13px">New ${d.moves.new.length} - Moved forward ${d.moves.forward.length} - Moved back ${d.moves.back.length} - Won ${d.moves.won.length} - Lost ${d.moves.lost.length}</p>`;
    const mv = [];
    [['New', 'new'], ['Forward', 'forward'], ['Back', 'back'], ['Won', 'won'], ['Lost', 'lost']].forEach(k => d.moves[k[1]].slice(0, 6).forEach(m => mv.push([k[0], m.account, m.prevStage ? m.prevStage + ' to ' + m.stage : m.stage, lk(m.tcv, L)])));
    html += table(['Move', 'Account', 'Stage', 'TCV'], mv);
  }
  html += h2('Top deals by weighted value') + table(['Account', 'PAM', 'Stage', 'TCV', 'Weighted', 'Expected PO'], d.top.map(t => [t.account, t.pam, t.stage, lk(t.tcv, L), lk(t.weighted, L), t.poDate || '–']));
  html += h2(`Needs attention (${d.attention.length})`) + table(['Account', 'PAM', 'Why'], d.attention.slice(0, 10).map(a => [a.account, a.pam, a.flags.map(f => f.detail).join(' - ')]));
  html += h2('Stalled deals (30+ days in the same stage)') + table(['Account', 'PAM', 'Stage', 'Days'], d.stalled.slice(0, 10).map(s => [s.account, s.pam, s.stage, s.days]));
  if (d.appUrl) html += `<p style="margin:18px 0 0"><a href="${esc(d.appUrl)}" style="color:#1d5fe0">Open the tracker</a></p>`;
  return html + '</div>';
}
