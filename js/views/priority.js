// Priority accounts module: account list, account page, meetings, identified opportunities and "Qualify and add to funnel".
// Separate from the opportunity pages. It reuses the standard opportunity form and saveOpp when an idea is qualified.
import { h, nInt, nDec, fmtDate, fmtDateTime, todayISO, daysBetween, downloadCSV, uniq } from '../util.js';
import { state, S, OPP_SECTIONS, listOptions as baseListOptions, stageProb, deriveOpp, pamInfo, rebuild } from '../model.js';
import { toLakh } from '../analytics.js';
import { panel, kpiStrip, dataTable, empty, toast, confirmDialog, buildForm, editorShell, guard } from '../ui.js';
import * as api from '../api.js';
import { pa, paEnsure, account, meetingsOf, ideasOf, stats, TIERS, ACC_STATUS, IDEA_STATUS, STALE_DAYS } from '../pa.js';

const canEdit = () => state.user.role !== 'viewer';
const L2 = v => nDec(toLakh(v || 0), 2);
const PA_LISTS = { paTier: TIERS, paStatus: ACC_STATUS, paIdeaStatus: ['Identified', 'Dropped'] };
const listOptions = name => PA_LISTS[name] || baseListOptions(name);
const loading = () => h('div', { class: 'empty' }, 'Loading...');
const failBox = e => empty('Could not load Priority accounts', e.message);
const hashOf = (...p) => '#/accounts' + (p.length ? '/' + p.join('/') : '');
const link = (text, hash) => h('a', { href: hash, onclick: e => e.stopPropagation() }, text);
const tierChip = t => t ? h('span', { class: 'chip ' + (t === 'A' ? 'won' : t === 'B' ? 'open' : '') }, 'Tier ' + t) : '-';
const ideaChip = s => h('span', { class: 'chip ' + (s === 'Qualified' ? 'won' : s === 'Dropped' ? 'lost' : 'open') }, s);
const sel = (label, value, options, onChange) => h('label', { class: 'fld' }, label, h('select', { onchange: e => onChange(e.target.value) }, h('option', { value: 'All' }, 'All'), options.map(o => h('option', { value: o, selected: o === value }, o))));
const sub = t => h('span', { style: 'color:var(--muted);font-size:12.5px' }, t);
const csvBtn = (name, tbl) => h('button', { class: 'btn sm', onclick: () => { const d = tbl.exportRows(); downloadCSV(name, d.headers, d.rows); } }, 'CSV');
/** Fill a container asynchronously once data is loaded. */
function lazy(build) {
  const root = h('div', null, loading());
  paEnsure().then(() => root.replaceChildren(build())).catch(e => root.replaceChildren(failBox(e)));
  return root;
}
async function reload(rerender) { await paEnsure(true); rerender(); }

/* ======================= account list ======================= */
const lf = { q: '', tier: 'All', pam: 'All', circle: 'All', status: 'All' };
export function accountsView() {
  const root = lazy(function render() {
    const wrap = h('div');
    const draw = () => {
      const all = pa.accounts.map(a => ({ ...a, st: stats(a) }));
      if (!all.length) { wrap.replaceChildren(h('div', { class: 'toolbar' }, h('span', { class: 'grow' }), canEdit() ? h('a', { class: 'btn primary', href: hashOf('new') }, 'Add priority account') : null),
        empty('No priority accounts yet', 'Add the accounts you are pursuing most closely. Track meetings and identified opportunities for each, and move qualified ones into the funnel.')); return; }
      const q = lf.q.trim().toLowerCase();
      const rows = all.filter(a => (lf.tier === 'All' || a.tier === lf.tier) && (lf.pam === 'All' || a.pam === lf.pam) && (lf.circle === 'All' || a.circle === lf.circle) && (lf.status === 'All' || a.status === lf.status)
        && (!q || [a.account, a.logoId, a.contactName, a.csm, a.id].some(x => String(x || '').toLowerCase().includes(q))));
      const act = all.filter(a => a.status !== 'On hold');
      const funTcv = all.reduce((s, a) => s + a.st.funnelTcv, 0), wonTcv = all.reduce((s, a) => s + a.st.wonTcv, 0);
      const t = dataTable({ rows, initialSort: { key: 'account', dir: 'asc' }, onRowClick: r => { location.hash = hashOf(r.id); }, exportName: 'priority-accounts',
        empty: empty('No matches', 'Clear a filter to see every priority account.'),
        columns: [
          { key: 'account', label: 'Account name', render: r => h('div', null, h('b', null, r.account), h('div', { style: 'color:var(--muted);font-size:12px' }, r.id)) },
          { key: 'logoId', label: 'Logo ID' }, { key: 'contactName', label: 'Contact person' }, { key: 'contactNo', label: 'Contact no' }, { key: 'email', label: 'Email' },
          { key: 'csm', label: 'CSM' }, { key: 'zh', label: 'ZH', render: r => r.zh || pamInfo(r.pam)?.zonal || '-', value: r => r.zh || pamInfo(r.pam)?.zonal || '' }, { key: 'pam', label: 'PAM' },
          { key: 'last', label: 'Meeting date (last)', value: r => r.st.last, render: r => r.st.last ? fmtDate(r.st.last) : '-' },
          { key: 'ideasOpen', label: 'Identified opps', num: true, value: r => r.st.ideasOpen, render: r => r.st.ideasOpen },
          { key: 'tier', label: 'Tier', render: r => tierChip(r.tier) }, { key: 'status', label: 'Status' },
          { key: 'since', label: 'Days since contact', num: true, value: r => r.st.since ?? 9999, render: r => r.st.since == null ? 'None logged' : h('span', { style: r.st.noContact ? 'color:var(--bad);font-weight:600' : '' }, r.st.since) },
          { key: 'next', label: 'Next meeting', value: r => r.nextMeetingDate, render: r => r.nextMeetingDate ? fmtDate(r.nextMeetingDate) : '-' },
          { key: 'ideasQ', label: 'Qualified', num: true, value: r => r.st.ideasQualified, render: r => r.st.ideasQualified },
          { key: 'funnelN', label: 'Open funnel opps', num: true, value: r => r.st.funnelN, render: r => r.st.funnelN },
          { key: 'funnelTcv', label: 'Funnel TCV (₹ L)', num: true, value: r => r.st.funnelTcv, render: r => L2(r.st.funnelTcv) },
          { key: 'weighted', label: 'Weighted (₹ L)', num: true, value: r => r.st.weighted, render: r => L2(r.st.weighted) },
          { key: 'potential', label: 'Potential (₹ L)', num: true, render: r => r.potential === '' ? '-' : L2(r.potential) },
          { key: 'vertical', label: 'Vertical' }, { key: 'circle', label: 'Circle' }] });
      wrap.replaceChildren(
        kpiStrip([{ label: 'Active priority accounts', value: act.length, sub: `${all.length - act.length} on hold`, lead: true },
          { label: 'Tier A accounts', value: all.filter(a => a.tier === 'A').length },
          { label: `No contact ${STALE_DAYS}+ days`, value: all.filter(a => a.st.noContact).length, sub: 'or no meeting logged' },
          { label: 'Identified opportunities', value: all.reduce((s, a) => s + a.st.ideasOpen, 0), sub: 'not yet qualified' },
          { label: 'Open funnel TCV', value: nDec(funTcv / (S().inrCrore || 1e7), 2), unit: '₹ Cr', sub: 'from these accounts' },
          { label: 'Won TCV', value: nDec(wonTcv / (S().inrCrore || 1e7), 2), unit: '₹ Cr' }]),
        h('div', { class: 'toolbar mt' },
          h('label', { class: 'fld grow' }, 'Search', h('input', { type: 'search', value: lf.q, placeholder: 'Account, logo ID, contact, CSM', oninput: e => { lf.q = e.target.value; clearTimeout(draw.t); draw.t = setTimeout(() => { draw(); wrap.querySelector('input[type=search]').focus(); }, 250); } })),
          sel('Tier', lf.tier, TIERS, v => { lf.tier = v; draw(); }), sel('PAM', lf.pam, uniq(all.map(a => a.pam)).filter(Boolean).sort(), v => { lf.pam = v; draw(); }),
          sel('Circle', lf.circle, uniq(all.map(a => a.circle)).filter(Boolean).sort(), v => { lf.circle = v; draw(); }), sel('Status', lf.status, ACC_STATUS, v => { lf.status = v; draw(); }),
          csvBtn('priority-accounts.csv', t), canEdit() ? h('a', { class: 'btn primary', href: hashOf('new') }, 'Add priority account') : null),
        t);
    };
    draw(); return wrap;
  });
  return root;
}

/* ======================= identified opportunities (all accounts) ======================= */
const idf = { status: 'All', pam: 'All', tier: 'All' };
export function ideasView() {
  return lazy(function render() {
    const wrap = h('div');
    const draw = () => {
      const all = pa.ideas.map(i => { const a = account(i.accountId) || {}; const o = i.funnelOppId ? state.opps.find(x => x.id === i.funnelOppId) : null; return { ...i, acc: a.account || i.accountId, pam: a.pam || '', tier: a.tier || '', opp: o }; });
      if (!all.length) { wrap.replaceChildren(empty('No identified opportunities yet', 'Open a priority account and add the opportunities you have identified there.')); return; }
      const rows = all.filter(r => (idf.status === 'All' || r.status === idf.status) && (idf.pam === 'All' || r.pam === idf.pam) && (idf.tier === 'All' || r.tier === idf.tier));
      const n = s => all.filter(r => r.status === s).length, sumV = s => all.filter(r => r.status === s).reduce((x, r) => x + (Number(r.estValue) || 0), 0);
      const t = dataTable({ rows, initialSort: { key: 'identifiedDate', dir: 'desc' }, onRowClick: r => { location.hash = hashOf(r.accountId); }, exportName: 'identified-opportunities',
        empty: empty('No matches', 'Clear a filter to see every identified opportunity.'),
        columns: [{ key: 'id', label: 'ID' }, { key: 'acc', label: 'Account' }, { key: 'tier', label: 'Tier', render: r => tierChip(r.tier) }, { key: 'pam', label: 'PAM' }, { key: 'title', label: 'Identified opportunity' },
          { key: 'estValue', label: 'Est. value (₹ L)', num: true, render: r => r.estValue === '' ? '-' : L2(r.estValue) }, { key: 'identifiedDate', label: 'Identified on', render: r => fmtDate(r.identifiedDate) },
          { key: 'status', label: 'Status', render: r => ideaChip(r.status) },
          { key: 'funnel', label: 'In funnel as', value: r => r.funnelOppId, render: r => r.funnelOppId ? h('span', null, link(r.funnelOppId, '#/opps/' + r.funnelOppId), r.opp ? ' - ' + r.opp.stage : ' (deleted)') : '-' },
          { key: 'act', label: '', sortable: false, export: false, cls: 'act', render: r => (canEdit() && r.status === 'Identified') ? h('a', { class: 'btn sm', href: hashOf(r.accountId, 'qualify', r.id), onclick: e => e.stopPropagation() }, 'Qualify and add to funnel') : null }] });
      wrap.replaceChildren(
        kpiStrip([{ label: 'Identified', value: n('Identified'), sub: `${L2(sumV('Identified'))} ₹ L estimated`, lead: true }, { label: 'Qualified, in funnel', value: n('Qualified'), sub: `${L2(sumV('Qualified'))} ₹ L estimated` },
          { label: 'Dropped', value: n('Dropped') }, { label: 'Qualification rate', value: all.length ? Math.round(n('Qualified') / all.length * 100) + '%' : '-', sub: 'qualified of all identified' }]),
        h('div', { class: 'toolbar mt' }, sel('Status', idf.status, IDEA_STATUS, v => { idf.status = v; draw(); }), sel('PAM', idf.pam, uniq(all.map(r => r.pam)).filter(Boolean).sort(), v => { idf.pam = v; draw(); }),
          sel('Tier', idf.tier, TIERS, v => { idf.tier = v; draw(); }), h('span', { class: 'grow' }), csvBtn('identified-opportunities.csv', t)), t);
    };
    draw(); return wrap;
  });
}

/* ======================= router entry for #/accounts/<param> ======================= */
export function accountRoute(param, query) {
  const p = String(param).split('/');
  const lazyPage = build => lazy(() => build());
  if (p[0] === 'new') return lazyPage(() => accountForm(null));
  if (p[1] === 'edit') return lazyPage(() => accountForm(p[0]));
  if (p[1] === 'meeting') return lazyPage(() => meetingForm(p[0], p[2]));
  if (p[1] === 'idea') return lazyPage(() => ideaForm(p[0], p[2]));
  if (p[1] === 'qualify') return lazyPage(() => qualifyPage(p[0], p[2]));
  return accountPage(p[0]);
}
export const accountTitle = param => { const p = String(param).split('/'); if (p[0] === 'new') return 'Priority accounts - New'; const a = account(p[0]); const n = a ? a.account : p[0];
  return 'Priority accounts - ' + n + (p[1] === 'edit' ? ' - Edit' : p[1] === 'meeting' ? ' - Meeting' : p[1] === 'idea' ? ' - Identified opportunity' : p[1] === 'qualify' ? ' - Qualify' : ''); };

const missing = (what, id) => h('div', null, empty(what + ' not found', `${id} may have been deleted.`), h('div', { style: 'text-align:center' }, h('a', { class: 'btn', href: hashOf() }, 'Back to priority accounts')));
/** Save button: runs fn, shows Saving..., and re-enables on any failure (fn reports its own errors). */
const saveBtn = (label, fn) => { const b = h('button', { class: 'btn primary', onclick: async () => { b.disabled = true; b.textContent = 'Saving...'; try { await fn(); } catch (e) { b.disabled = false; b.textContent = label; } } }, label); return b; };
const errBox = () => h('div', { class: 'formerr', hidden: true, role: 'alert' });
const showErr = (box, msg) => { box.hidden = false; box.textContent = msg; window.scrollTo({ top: 0, behavior: 'smooth' }); };

/* ---------- account form ---------- */
const ACC_SECTIONS = [
  { title: 'Account', fields: [
    { k: 'account', label: 'Account name', type: 'text', req: true, span: 2 }, { k: 'logoId', label: 'Logo ID', type: 'text' },
    { k: 'tier', label: 'Tier', type: 'select', list: 'paTier' }, { k: 'status', label: 'Status', type: 'select', list: 'paStatus' },
    { k: 'vertical', label: 'Vertical', type: 'select', list: 'vertical' }, { k: 'circle', label: 'Circle', type: 'select', list: 'circle' },
    { k: 'potential', label: 'Annual potential (₹)', type: 'money' }, { k: 'sites', label: 'Number of sites', type: 'number' }] },
  { title: 'Our team', fields: [
    { k: 'pam', label: 'PAM', type: 'select', list: 'pam', req: true }, { k: 'zh', label: 'ZH', type: 'computed', hint: 'from PAM' }, { k: 'csm', label: 'CSM', type: 'text' }] },
  { title: 'Customer contact', fields: [
    { k: 'contactName', label: 'Contact person', type: 'text' }, { k: 'contactNo', label: 'Contact no', type: 'text' }, { k: 'email', label: 'Email', type: 'text' },
    { k: 'decisionMaker', label: 'Decision maker', type: 'text' }] },
  { title: 'Competition and meetings', fields: [
    { k: 'incumbent', label: 'Current Wi-Fi vendor', type: 'text' }, { k: 'contractEnd', label: 'Current contract ends', type: 'date' },
    { k: 'nextMeetingDate', label: 'Next meeting date', type: 'date' }, { k: 'notes', label: 'Notes', type: 'textarea', span: 3 }] },
];
function accountForm(id) {
  const ex = id ? account(id) : null;
  if (id && !ex) return missing('Priority account', id);
  const ro = !canEdit(), err = errBox();
  const form = buildForm({ sections: ACC_SECTIONS, values: ex ? { ...ex } : { status: 'Active', tier: 'B' }, listOptions, readOnly: ro, onChange: k => { if (k === 'pam') zh(); } });
  const zh = () => form.setComputed('zh', pamInfo(form.read().pam)?.zonal || '-');
  const body = h('div', null, err, form.el);
  const shell = editorShell({ title: ex ? ex.account : 'Add priority account', subtitle: ex ? `Updated ${fmtDateTime(ex.updatedAt)} by ${ex.updatedBy || '-'}` : 'Fields marked * are required', backHash: ex ? hashOf(ex.id) : hashOf(), backLabel: ex ? 'account' : 'priority accounts', body,
    actions: goBack => ro ? [h('span', { class: 'hint-inline' }, 'View only - your role cannot edit.'), h('button', { class: 'btn', onclick: goBack }, 'Close')] : [h('button', { class: 'btn', onclick: goBack }, 'Cancel'), saveBtn('Save', async () => {
      const v = form.read(), extra = {};
      if (v.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) extra.email = 'Enter a valid email address';
      if (v.contactNo && !/^[0-9+()\-\s]{6,20}$/.test(v.contactNo)) extra.contactNo = 'Use digits, spaces, + or -';
      if (!form.validate(extra)) { showErr(err, 'Please fix the highlighted fields.'); throw new Error('invalid'); }
      try {
        const rec = await api.call('paSave', { kind: 'account', record: { ...v, zh: pamInfo(v.pam)?.zonal || '', id: ex?.id, _expectUpdatedAt: ex?.updatedAt } });
        await paEnsure(true); guard.dirty = false; toast(ex ? 'Saved ' + rec.account : 'Added ' + rec.account); location.hash = hashOf(rec.id);
      } catch (e) { showErr(err, e.message); throw e; }
    })] });
  queueMicrotask(zh);
  return shell.el;
}

/* ---------- account page ---------- */
function accountPage(id) {
  return lazy(function render() {
    const a = account(id);
    if (!a) return missing('Priority account', id);
    const wrap = h('div'), ed = canEdit();
    const draw = () => {
      const a2 = account(id); if (!a2) { location.hash = hashOf(); return; }
      const st = stats(a2), ms = meetingsOf(id), ideas = ideasOf(id);
      const del = async (kind, rec, label) => {
        if (!await confirmDialog({ title: 'Delete ' + label + '?', message: kind === 'account' ? `This also deletes its meetings and identified opportunities. Opportunities already in the funnel are kept.` : 'This cannot be undone.', confirmLabel: 'Delete', danger: true })) return;
        try { await api.call('paDelete', { kind, id: rec.id }); await paEnsure(true); toast('Deleted ' + label); kind === 'account' ? (location.hash = hashOf()) : draw(); } catch (e) { toast(e.message, 'error'); }
      };
      const kv = (k, v) => h('div', { class: 'kv' }, h('span', null, k), h('b', null, v || '-'));
      const meetT = dataTable({ rows: ms, initialSort: { key: 'date', dir: 'desc' }, pageSize: 0, empty: empty('No meetings logged', 'Log each meeting so the days since last contact stay accurate.'),
        columns: [{ key: 'date', label: 'Date', render: r => fmtDate(r.date) }, { key: 'attendees', label: 'Attendees' }, { key: 'notes', label: 'Discussion', cls: 'wrap' }, { key: 'nextStep', label: 'Next step', cls: 'wrap' }, { key: 'nextDate', label: 'Next date', render: r => r.nextDate ? fmtDate(r.nextDate) : '-' },
          { key: 'act', label: '', sortable: false, export: false, render: r => ed ? h('span', { class: 'rowact' }, h('a', { class: 'btn sm', href: hashOf(id, 'meeting', r.id) }, 'Edit'), h('button', { class: 'btn sm', onclick: () => del('meeting', r, 'meeting') }, 'Delete')) : null }] });
      const ideaT = dataTable({ rows: ideas, initialSort: { key: 'identifiedDate', dir: 'desc' }, pageSize: 0, empty: empty('No identified opportunities', 'Add the opportunities you have spotted at this account. Qualify one to move it into the funnel.'),
        columns: [{ key: 'title', label: 'Identified opportunity', render: r => h('div', null, h('b', null, r.title), r.description ? h('div', { style: 'color:var(--muted);font-size:12.5px' }, r.description) : null) },
          { key: 'estValue', label: 'Est. value (₹ L)', num: true, render: r => r.estValue === '' ? '-' : L2(r.estValue) }, { key: 'identifiedDate', label: 'Identified', render: r => fmtDate(r.identifiedDate) },
          { key: 'status', label: 'Status', render: r => ideaChip(r.status) },
          { key: 'funnelOppId', label: 'In funnel', render: r => r.funnelOppId ? link(r.funnelOppId, '#/opps/' + r.funnelOppId) : '-' },
          { key: 'act', label: '', sortable: false, export: false, render: r => ed ? h('span', { class: 'rowact' },
            r.status === 'Identified' ? h('a', { class: 'btn sm primary', href: hashOf(id, 'qualify', r.id) }, 'Qualify and add to funnel') : null,
            h('a', { class: 'btn sm', href: hashOf(id, 'idea', r.id) }, 'Edit'), h('button', { class: 'btn sm', onclick: () => del('idea', r, 'identified opportunity') }, 'Delete')) : null }] });
      const funT = dataTable({ rows: st.funnel, initialSort: { key: 'tcv', dir: 'desc' }, pageSize: 0, onRowClick: r => { location.hash = '#/opps/' + r.id; }, empty: empty('Nothing in the funnel yet', 'Qualified opportunities and any opportunity with this account name show up here.'),
        columns: [{ key: 'id', label: 'ID' }, { key: 'name', label: 'Opportunity' }, { key: 'stage', label: 'Stage' }, { key: 'tcv', label: 'TCV (₹ L)', num: true, value: r => r._m.tcv, render: r => L2(r._m.tcv) },
          { key: 'w', label: 'Weighted (₹ L)', num: true, value: r => r._m.weighted, render: r => L2(r._m.weighted) }, { key: 'status', label: 'Status', value: r => r._m.status },
          { key: 'src', label: 'Source', value: r => r._linked ? 'Qualified here' : 'Same account name', render: r => r._linked ? 'Qualified here' : 'Same account name' }] });
      wrap.replaceChildren(
        h('div', { class: 'toolbar' }, h('a', { class: 'btn', href: hashOf() }, 'Back to priority accounts'), h('span', { class: 'grow' }),
          ed ? h('a', { class: 'btn', href: hashOf(id, 'edit') }, 'Edit account') : null, ed ? h('button', { class: 'btn danger', onclick: () => del('account', a2, a2.account) }, 'Delete account') : null),
        h('div', { class: 'mt' }, kpiStrip([
          { label: 'Days since last contact', value: st.since == null ? '-' : st.since, sub: st.last ? 'last meeting ' + fmtDate(st.last) : 'no meeting logged', lead: true },
          { label: 'Next meeting', value: a2.nextMeetingDate ? fmtDate(a2.nextMeetingDate) : '-' },
          { label: 'Identified, not qualified', value: st.ideasOpen }, { label: 'Open funnel TCV', value: L2(st.funnelTcv), unit: '₹ L', sub: `${st.funnelN} open, weighted ${L2(st.weighted)} L` }, { label: 'Won TCV', value: L2(st.wonTcv), unit: '₹ L' }])),
        ...(st.noContact ? [h('div', { class: 'formerr mt' }, st.since == null ? 'No meeting has been logged for this account.' : `No contact for ${st.since} days (limit ${STALE_DAYS}).`)] : []),
        panel('Account details', h('div', { class: 'kvgrid' },
          kv('Account', a2.account), kv('Logo ID', a2.logoId), kv('Tier', a2.tier ? 'Tier ' + a2.tier : ''), kv('Status', a2.status), kv('Vertical', a2.vertical), kv('Circle', a2.circle),
          kv('Annual potential', a2.potential === '' ? '' : L2(a2.potential) + ' ₹ L'), kv('Sites', a2.sites === '' ? '' : String(a2.sites)),
          kv('PAM', a2.pam), kv('ZH', a2.zh || pamInfo(a2.pam)?.zonal), kv('CSM', a2.csm), kv('Contact person', a2.contactName), kv('Contact no', a2.contactNo), kv('Email', a2.email), kv('Decision maker', a2.decisionMaker),
          kv('Current Wi-Fi vendor', a2.incumbent), kv('Contract ends', a2.contractEnd ? fmtDate(a2.contractEnd) : ''), kv('Notes', a2.notes))),
        panel('Meetings', h('div', null, ed ? h('div', { class: 'toolbar' }, h('span', { class: 'grow' }), h('a', { class: 'btn primary', href: hashOf(id, 'meeting', 'new') }, 'Log meeting')) : null, meetT)),
        panel('Identified opportunities', h('div', null, ed ? h('div', { class: 'toolbar' }, h('span', { class: 'grow' }), h('a', { class: 'btn primary', href: hashOf(id, 'idea', 'new') }, 'Add identified opportunity')) : null, ideaT)),
        panel('Funnel opportunities', funT));
    };
    draw(); return wrap;
  });
}

/* ---------- meeting form ---------- */
const MEET_SECTIONS = [{ title: 'Meeting', fields: [
  { k: 'date', label: 'Meeting date', type: 'date', req: true }, { k: 'attendees', label: 'Attendees', type: 'text', span: 2 },
  { k: 'notes', label: 'Discussion', type: 'textarea', span: 3 }, { k: 'nextStep', label: 'Next step', type: 'text', span: 2 }, { k: 'nextDate', label: 'Next meeting date', type: 'date' }] }];
function childForm({ accId, id, sections, kind, noun, defaults, prep, after }) {
  const a = account(accId); if (!a) return missing('Priority account', accId);
  const list = kind === 'meeting' ? pa.meetings : pa.ideas;
  const ex = id && id !== 'new' ? list.find(x => x.id === id) : null;
  if (id && id !== 'new' && !ex) return missing(noun, id);
  const ro = !canEdit(), err = errBox();
  const form = buildForm({ sections, values: ex ? { ...ex } : defaults, listOptions, readOnly: ro });
  const shell = editorShell({ title: (ex ? 'Edit ' : 'Add ') + noun, subtitle: a.account, backHash: hashOf(accId), backLabel: 'account', body: h('div', null, err, form.el),
    actions: goBack => ro ? [h('button', { class: 'btn', onclick: goBack }, 'Close')] : [h('button', { class: 'btn', onclick: goBack }, 'Cancel'), saveBtn('Save', async () => {
      const v = form.read(), extra = prep ? prep(v) : {};
      if (!form.validate(extra)) { showErr(err, 'Please fix the highlighted fields.'); throw new Error('invalid'); }
      try {
        const rec = await api.call('paSave', { kind, record: { ...v, accountId: accId, id: ex?.id, _expectUpdatedAt: ex?.updatedAt } });
        if (after) await after(rec, a);
        await paEnsure(true); guard.dirty = false; toast('Saved ' + noun); location.hash = hashOf(accId);
      } catch (e) { showErr(err, e.message); throw e; }
    })] });
  return shell.el;
}
const meetingForm = (accId, id) => childForm({ accId, id, sections: MEET_SECTIONS, kind: 'meeting', noun: 'meeting', defaults: { date: todayISO() },
  prep: v => v.nextDate && v.date && v.nextDate < v.date ? { nextDate: 'Cannot be before the meeting date' } : {},
  after: async (rec, a) => { if (rec.nextDate && rec.nextDate >= todayISO() && rec.nextDate !== a.nextMeetingDate) { try { await api.call('paSave', { kind: 'account', record: { ...a, nextMeetingDate: rec.nextDate, _expectUpdatedAt: a.updatedAt } }); } catch (e) { /* best effort */ } } } });

/* ---------- identified opportunity form ---------- */
function ideaForm(accId, id) {
  const ex = id && id !== 'new' ? pa.ideas.find(x => x.id === id) : null;
  const linked = !!(ex && ex.funnelOppId);
  const fields = [{ k: 'title', label: 'Identified opportunity', type: 'text', req: true, span: 2 }, { k: 'estValue', label: 'Estimated value (₹)', type: 'money' },
    { k: 'description', label: 'Description', type: 'textarea', span: 3 }, { k: 'identifiedDate', label: 'Identified on', type: 'date' },
    linked ? { k: 'status', label: 'Status', type: 'computed', hint: 'in funnel as ' + ex.funnelOppId } : { k: 'status', label: 'Status', type: 'select', list: 'paIdeaStatus' }, { k: 'notes', label: 'Notes', type: 'textarea', span: 3 }];
  return childForm({ accId, id, sections: [{ title: 'Opportunity', fields }], kind: 'idea', noun: 'identified opportunity', defaults: { identifiedDate: todayISO(), status: 'Identified' } });
}

/* ---------- qualify and add to funnel ---------- */
function qualifyPage(accId, ideaId) {
  const a = account(accId), idea = pa.ideas.find(i => i.id === ideaId && i.accountId === accId);
  if (!a || !idea) return missing('Identified opportunity', ideaId);
  if (idea.funnelOppId) return h('div', null, empty('Already in the funnel', `${idea.title} is linked to ${idea.funnelOppId}.`), h('div', { style: 'text-align:center' }, h('a', { class: 'btn', href: hashOf(accId) }, 'Back to account')));
  if (!canEdit()) return empty('View only', 'Your role cannot add opportunities.');
  const st0 = state.lists.stage?.[0]?.[0] || '', has = (l, v) => (state.lists[l] || []).some(x => x[0] === v);
  const values = { name: idea.title, account: a.account, pam: a.pam, circle: a.circle, vertical: a.vertical, existing: 'Y', newLogo: 'N', managed: 'Y', internet: 'N', stage: st0, probability: stageProb(st0) ?? 0.05, funnelDate: todayISO(),
    description: idea.description || '', sites: a.sites, competitor: has('competitor', a.incumbent) ? a.incumbent : '' };
  if (idea.estValue !== '' && Number(idea.estValue) > 0) values.otc = Number(idea.estValue);
  let form, probTouched = false;
  const refresh = () => { const v = form.read(), d = deriveOpp({ ...v });
    form.setComputed('zonalHead', d.zonalHead || '-'); form.setComputed('switchCount', d.switchCount); form.setComputed('arc', '₹ ' + nInt(d.arc)); form.setComputed('tcv', '₹ ' + nInt(d.tcv) + ` (${nDec(toLakh(d.tcv), 2)} L)`); };
  form = buildForm({ sections: OPP_SECTIONS, values, listOptions: baseListOptions, onChange: (k, v) => {
    if (k === 'stage') { const p = stageProb(v.stage); if (p != null && (!probTouched || v.stage === 'Won' || v.stage === 'Lost')) form.setValue('probability', p); }
    if (k === 'probability') probTouched = true; refresh(); } });
  const err = errBox();
  const info = h('div', { class: 'help', style: 'margin:0 0 14px;color:var(--muted)' }, `Prefilled from ${a.account} and "${idea.title}". Review it, add the commercials, then save. Saving adds it to the Opportunity funnel and marks the identified opportunity as Qualified.`);
  const shell = editorShell({ title: 'Qualify and add to funnel', subtitle: a.account + ' - ' + idea.title, backHash: hashOf(accId), backLabel: 'account', body: h('div', null, err, info, form.el),
    actions: goBack => [h('button', { class: 'btn', onclick: goBack }, 'Cancel'), saveBtn('Add to funnel', async () => {
      const v = form.read(), extra = {};
      if (v.stage === 'Lost' && !v.lossReason) extra.lossReason = 'Required when stage is Lost';
      if (v.poDate && v.funnelDate && v.poDate < v.funnelDate) extra.poDate = 'Cannot be before funnel date';
      if (v.proposalDate && v.funnelDate && v.proposalDate < v.funnelDate) extra.proposalDate = 'Cannot be before funnel date';
      if (v.proposalSubmittedDate && v.funnelDate && v.proposalSubmittedDate < v.funnelDate) extra.proposalSubmittedDate = 'Cannot be before funnel date';
      if (v.revisedProposalDate && !v.proposalSubmittedDate) extra.revisedProposalDate = 'Enter the proposal submission date first';
      else if (v.revisedProposalDate && v.proposalSubmittedDate && v.revisedProposalDate < v.proposalSubmittedDate) extra.revisedProposalDate = 'Cannot be before the proposal submission date';
      if (v.droppedDate && v.funnelDate && v.droppedDate < v.funnelDate) extra.droppedDate = 'Cannot be before funnel date';
      if (!form.validate(extra)) { showErr(err, 'Please fix the highlighted fields.'); throw new Error('invalid'); }
      let res;
      try { res = await api.call('saveOpp', { record: { ...v } }); } catch (e) { showErr(err, e.message); throw e; }
      const saved = res.opp; state.opps.push(saved); if (res.weekly) state.weekly.push(res.weekly); rebuild(); guard.dirty = false;
      try { await api.call('paLink', { ideaId: idea.id, oppId: saved.id }); await paEnsure(true); toast(`Added ${saved.id} to the funnel and marked it Qualified`); location.hash = hashOf(accId); }
      catch (e) { showErr(err, `${saved.id} was created in the funnel, but linking it to this identified opportunity failed: ${e.message}. Do not save again; open the account and refresh.`); throw e; }
    })] });
  queueMicrotask(() => { refresh(); });
  return shell.el;
}
