// Priority accounts: data store and derived figures. Separate from the opportunity model; it only reads opportunities.
import * as api from './api.js';
import { state } from './model.js';
import { money } from './insights.js';
import { daysBetween, todayISO } from './util.js';

export const pa = { loaded: false, user: '', accounts: [], meetings: [], ideas: [] };
export async function paEnsure(force = false) {
  const u = state.user?.username || '';
  if (force || !pa.loaded || pa.user !== u) { Object.assign(pa, await api.call('paLoad'), { loaded: true, user: u }); }
  return pa;
}
export const TIERS = ['A', 'B', 'C'], ACC_STATUS = ['Active', 'On hold'], IDEA_STATUS = ['Identified', 'Qualified', 'Dropped'];
export const STALE_DAYS = 30;

export const account = id => pa.accounts.find(a => a.id === id);
export const meetingsOf = id => pa.meetings.filter(m => m.accountId === id).sort((a, b) => a.date < b.date ? 1 : -1);
export const ideasOf = id => pa.ideas.filter(i => i.accountId === id);

/** Funnel opportunities for an account: those linked from an identified opp, plus any opportunity with the same account name. */
export function funnelOf(acc) {
  const ids = new Set(ideasOf(acc.id).map(i => i.funnelOppId).filter(Boolean)), name = String(acc.account).trim().toLowerCase();
  return state.opps.filter(o => ids.has(o.id) || String(o.account).trim().toLowerCase() === name).map(o => ({ ...o, _m: money(o), _linked: ids.has(o.id) }));
}

export function stats(acc, today = todayISO()) {
  const ms = meetingsOf(acc.id), last = ms.length ? ms[0].date : '';
  const since = last ? daysBetween(last, today) : null;
  const ideas = ideasOf(acc.id), fun = funnelOf(acc);
  const open = fun.filter(o => o._m.status === 'Open'), won = fun.filter(o => o._m.status === 'Won');
  return {
    last, since, meetings: ms.length,
    noContact: acc.status !== 'On hold' && (since == null || since > STALE_DAYS),
    ideasOpen: ideas.filter(i => i.status === 'Identified').length, ideasQualified: ideas.filter(i => i.status === 'Qualified').length, ideasAll: ideas.length,
    funnel: fun, funnelN: open.length, funnelTcv: open.reduce((s, o) => s + o._m.tcv, 0), weighted: open.reduce((s, o) => s + o._m.weighted, 0), wonTcv: won.reduce((s, o) => s + o._m.tcv, 0),
  };
}
