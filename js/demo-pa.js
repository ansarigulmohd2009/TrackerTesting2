// Demo-mode backend for the Priority accounts module (kept apart from demo.js).
const KINDS = {
  account: { key: 'accounts', prefix: 'PA-', num: ['potential', 'sites'], req: ['account', 'pam'], label: 'Priority account' },
  meeting: { key: 'meetings', prefix: 'MT-', num: [], req: ['accountId', 'date'], label: 'Meeting' },
  idea: { key: 'ideas', prefix: 'IO-', num: ['estValue'], req: ['accountId', 'title'], label: 'Identified opportunity' },
};
const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const addDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };

function seed(db) {
  let s = 11; const r = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296, pick = a => a[Math.floor(r() * a.length)];
  const byAcc = new Map();
  db.opps.forEach(o => { if (!byAcc.has(o.account)) byAcc.set(o.account, []); byAcc.get(o.account).push(o); });
  const accs = [...byAcc.entries()].slice(0, 9);
  const csms = ['Neha Joshi', 'Imran Qureshi', 'Rohan Desai', 'Kavita Menon'], people = ['Anil Kapoor', 'Sunita Rao', 'Vikram Shah', 'Meera Nair', 'Farhan Ali', 'Deepa Iyer'];
  const incumbents = ['Cisco Meraki', 'Aruba (HPE)', 'Ruckus', 'Local SI', 'None'];
  const out = { accounts: [], meetings: [], ideas: [] }, stamp = new Date().toISOString();
  const base = { createdBy: 'demo', createdAt: stamp, updatedBy: 'demo', updatedAt: stamp };
  accs.forEach(([name, opps], i) => {
    const o = opps[0], id = 'PA-' + String(i + 1).padStart(4, '0'), p = pick(people);
    const lastMeet = -Math.floor(r() * (i % 3 === 0 ? 70 : 25));
    out.accounts.push({ id, account: name, logoId: 'LG-' + (1001 + i), tier: ['A', 'A', 'B', 'B', 'B', 'C'][i % 6], vertical: o.vertical, circle: o.circle, potential: Math.round((2 + r() * 38) * 1000000), sites: 5 + Math.floor(r() * 120),
      csm: pick(csms), zh: '', pam: o.pam, contactName: p, contactNo: '98' + String(Math.floor(10000000 + r() * 89999999)), email: p.split(' ')[0].toLowerCase() + '@' + name.toLowerCase().replace(/[^a-z]/g, '') + '.example',
      incumbent: pick(incumbents), contractEnd: addDays(60 + Math.floor(r() * 500)), decisionMaker: pick(people), status: i === 7 ? 'On hold' : 'Active', nextMeetingDate: r() < .7 ? addDays(3 + Math.floor(r() * 25)) : '', notes: '', ...base });
    const n = 1 + Math.floor(r() * 4);
    for (let m = 0; m < n; m++) out.meetings.push({ id: 'MT-' + String(out.meetings.length + 1).padStart(4, '0'), accountId: id, date: addDays(lastMeet - m * (14 + Math.floor(r() * 20))), attendees: p + ', ' + o.pam,
      notes: pick(['Walked through current Wi-Fi pain points', 'Shared reference deployments', 'Site survey scheduled', 'Budget cycle discussed', 'Introduced managed service model']),
      nextStep: pick(['Send proposal outline', 'Book site survey', 'Intro to CFO', 'Share commercial model', '']), nextDate: '', ...base });
    const titles = ['Head office Wi-Fi refresh', 'Warehouse coverage', 'Branch network rollout', 'Guest Wi-Fi with analytics', 'Campus Wi-Fi'];
    const k = 1 + Math.floor(r() * 3);
    for (let m = 0; m < k; m++) {
      const idea = { id: 'IO-' + String(out.ideas.length + 1).padStart(4, '0'), accountId: id, title: titles[(i + m) % titles.length], description: '', estValue: Math.round((1 + r() * 20) * 1000000), status: pick(['Identified', 'Identified', 'Dropped']),
        identifiedDate: addDays(-Math.floor(r() * 90)), funnelOppId: '', notes: '', ...base };
      if (m === 0 && opps.length > 1) { idea.funnelOppId = opps[1].id; idea.status = 'Qualified'; idea.title = opps[1].name; }
      out.ideas.push(idea);
    }
  });
  return out;
}

export function handlePA(req, db, me, h) {
  const { ok, fail, need, log, nextId, save, now } = h;
  if (!db.pa) { db.pa = seed(db); save(db); }
  const a = req.action;
  if (a === 'paLoad') return ok(db.pa);
  const w = need('admin', 'editor'); if (w) return w;
  const clean = (rec, k) => { const o = { ...rec }; k.num.forEach(f => { o[f] = (o[f] === '' || o[f] == null || isNaN(o[f])) ? '' : Number(o[f]); }); delete o._expectUpdatedAt; return o; };
  if (a === 'paSave') {
    const k = KINDS[req.kind]; if (!k) return fail('Unknown record type.');
    const rec = clean(req.record, k), arr = db.pa[k.key];
    for (const f of k.req) if (rec[f] === '' || rec[f] == null) return fail('Missing required field: ' + f);
    if (req.kind === 'account') {
      if (rec.tier && !['A', 'B', 'C'].includes(rec.tier)) return fail('Tier must be A, B or C.');
      if (rec.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(rec.email)) return fail('Email address is not valid.');
      if (rec.potential !== '' && rec.potential < 0) return fail('potential cannot be negative.');
      rec.status = rec.status || 'Active';
    } else if (!db.pa.accounts.some(x => x.id === rec.accountId)) return fail('Priority account ' + rec.accountId + ' no longer exists.');
    if (req.kind === 'idea') { rec.identifiedDate = rec.identifiedDate || iso(new Date()); if (rec.estValue !== '' && rec.estValue < 0) return fail('Estimated value cannot be negative.'); }
    const i = rec.id ? arr.findIndex(x => x.id === rec.id) : -1;
    if (rec.id && i < 0) return fail(k.label + ' ' + rec.id + ' no longer exists.');
    if (i < 0) {
      if (req.kind === 'idea') { rec.funnelOppId = ''; rec.status = rec.status === 'Qualified' || !rec.status ? 'Identified' : rec.status; }
      Object.assign(rec, { id: nextId(arr, k.prefix, 4), createdBy: me.username, createdAt: now, updatedBy: me.username, updatedAt: now });
      arr.push(rec); log('create', k.label, rec.id, rec.account || rec.title || rec.date || ''); save(db); return ok(rec);
    }
    const old = arr[i];
    if (req.record._expectUpdatedAt && req.record._expectUpdatedAt !== old.updatedAt) return fail('This record was changed by someone else. Reload and try again.', 'CONFLICT');
    if (req.kind === 'idea') {
      rec.funnelOppId = old.funnelOppId || ''; if (rec.funnelOppId) rec.status = 'Qualified';
      else if (rec.status === 'Qualified') return fail('Use "Qualify and add to funnel" to qualify an opportunity.');
    }
    if (req.kind !== 'account') rec.accountId = old.accountId;
    arr[i] = { ...rec, createdBy: old.createdBy, createdAt: old.createdAt, updatedBy: me.username, updatedAt: now };
    log('update', k.label, rec.id, rec.account || rec.title || rec.date || ''); save(db); return ok(arr[i]);
  }
  if (a === 'paDelete') {
    const k = KINDS[req.kind]; if (!k) return fail('Unknown record type.');
    const arr = db.pa[k.key], hit = arr.find(x => x.id === req.id); if (!hit) return fail(k.label + ' ' + req.id + ' not found.');
    let removed = 0;
    if (req.kind === 'account') { const m = db.pa.meetings.length + db.pa.ideas.length; db.pa.meetings = db.pa.meetings.filter(x => x.accountId !== req.id); db.pa.ideas = db.pa.ideas.filter(x => x.accountId !== req.id); removed = m - db.pa.meetings.length - db.pa.ideas.length; }
    db.pa[k.key] = arr.filter(x => x.id !== req.id);
    log('delete', k.label, req.id, ''); save(db); return ok({ id: req.id, removed });
  }
  if (a === 'paLink') {
    const idea = db.pa.ideas.find(x => x.id === req.ideaId); if (!idea) return fail('Identified opportunity ' + req.ideaId + ' not found.');
    if (idea.funnelOppId) return fail(idea.id + ' is already linked to ' + idea.funnelOppId + '.');
    if (!db.opps.some(o => o.id === req.oppId)) return fail('Opportunity ' + req.oppId + ' not found.');
    Object.assign(idea, { funnelOppId: req.oppId, status: 'Qualified', updatedBy: me.username, updatedAt: now });
    log('update', 'Identified opportunity', idea.id, 'Qualified, added to funnel as ' + req.oppId); save(db); return ok(idea);
  }
  return fail('Unknown action.');
}
