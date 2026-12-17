/**
 * Managed Wi-Fi Opportunity Tracker - Google Apps Script backend
 * ----------------------------------------------------------------
 * Bind this script to the Google Sheet that will hold your data
 * (Extensions > Apps Script), run setup() once, then Deploy > Web app
 * (Execute as: Me - Who has access: Anyone). See SETUP.md.
 *
 * Security model
 *  - The web-app URL is public, but EVERY action except `login` needs a
 *    session token that is only issued after a valid username + password.
 *  - Passwords are never stored in plain text: salted, iterated SHA-256.
 *  - Roles: admin (everything) - editor (add/edit/delete data) - viewer (read only).
 *  - 5 wrong passwords lock that username for 15 minutes.
 */

var SHEETS = {
  OPP: 'Opportunities',
  WEEKLY: 'Weekly',
  LISTS: 'Lists',
  SETTINGS: 'Settings',
  USERS: 'Users',
  AUDIT: 'AuditLog',
  HISTORY: 'History',
  SNAP: 'Snapshots',
  SNAPDEALS: 'SnapshotDeals'
};

// Column keys == header row of each sheet (row 1). Do not rename them.
var OPP_COLS = ['id', 'name', 'account', 'pam', 'circle', 'vertical', 'segment', 'existing', 'newLogo',
  'source', 'competitor', 'wifiType', 'description', 'sites', 'apCount', 'sw8', 'sw24', 'duration',
  'mrc', 'otc', 'probability', 'stage', 'funnelDate', 'proposalDate', 'poDate', 'complexity', 'bidType',
  'managed', 'internet', 'oem', 'lossReason', 'remarks', 'createdBy', 'createdAt', 'updatedBy', 'updatedAt',
  'bandwidth',
  'stageEnteredDate', 'origPoDate', 'poDateSlips',
  'proposalSubmittedDate', 'revisedProposalDate', 'droppedDate'];   // newest columns go last so older sheets keep their column order
var OPP_NUM = ['sites', 'apCount', 'sw8', 'sw24', 'duration', 'mrc', 'otc', 'probability', 'bandwidth', 'poDateSlips'];
var OPP_DATE = ['funnelDate', 'proposalDate', 'poDate', 'stageEnteredDate', 'origPoDate', 'proposalSubmittedDate', 'revisedProposalDate', 'droppedDate'];
var OPP_REQUIRED = ['name', 'account', 'pam', 'circle', 'vertical', 'stage', 'funnelDate', 'mrc', 'duration'];

var WK_COLS = ['id', 'week', 'oppId', 'prevStage', 'curStage', 'progress', 'interaction', 'nextAction', 'owner',
  'targetDate', 'risk', 'riskDesc', 'confidence', 'mgmtSupport', 'createdBy', 'createdAt', 'updatedBy', 'updatedAt'];
var WK_NUM = ['week'];
var WK_DATE = ['targetDate'];
var WK_REQUIRED = ['week', 'oppId', 'curStage'];

var HISTORY_COLS = ['date', 'oppId', 'field', 'from', 'to', 'user'];
var SNAP_COLS = ['date', 'open', 'won', 'lost', 'funnelTcv', 'weighted', 'mrc', 'arc', 'wonTcv', 'winRate', 'red', 'amber', 'green', 'takenBy'];
var SNAPDEAL_COLS = ['date', 'oppId', 'account', 'pam', 'circle', 'stage', 'status', 'probability', 'tcv', 'mrc', 'weighted', 'poDate'];

var USER_COLS = ['username', 'passHash', 'role', 'name', 'active', 'mustChange', 'createdAt'];
var ROLES = ['admin', 'editor', 'viewer'];
var SESSION_TTL = 21600;      // 6 hours of inactivity (CacheService maximum)
var MAX_FAILS = 5;
var LOCK_SECONDS = 900;
var HASH_ROUNDS = 200;

var SEED = {
 "circle": [
  "Mumbai",
  "Delhi NCR",
  "Karnataka",
  "Tamil Nadu",
  "Telangana",
  "Andhra Pradesh",
  "Maharashtra",
  "Gujarat",
  "Rajasthan",
  "Punjab",
  "West Bengal",
  "Kerala"
 ],
 "pam": [
  [
   "Ambuj Mishra",
   "Munish Ahmed Khan",
   "Regular"
  ],
  [
   "Krishnakumar Kabra",
   "Munish Ahmed Khan",
   "Regular"
  ],
  [
   "Yeshwant Sharma",
   "Munish Ahmed Khan",
   "Regular"
  ],
  [
   "Ramesh Singh Bist",
   "Munish Ahmed Khan",
   "Regular"
  ],
  [
   "Sharukh Khan",
   "Munish Ahmed Khan",
   "Regular"
  ],
  [
   "Pradeep Yadav",
   "Munish Ahmed Khan",
   "Regular"
  ],
  [
   "Dattatray Mane",
   "Munish Ahmed Khan",
   "Regular"
  ],
  [
   "Anurup Srivastava",
   "Manoj Mishra",
   "Regular"
  ],
  [
   "Rajneesh Pandey",
   "Manoj Mishra",
   "Regular"
  ],
  [
   "AAYUSH GUPTA",
   "Manoj Mishra",
   "Regular"
  ],
  [
   "Nitesh Mudrale",
   "Manoj Mishra",
   "Regular"
  ],
  [
   "Manish Mishra",
   "Manoj Mishra",
   "Regular"
  ],
  [
   "Dilip Tiwari",
   "Manoj Mishra",
   "Regular"
  ],
  [
   "Deepa Niranjan Tiwlekar",
   "Manoj Mishra",
   "Regular"
  ],
  [
   "Bhausaheb Narawde",
   "Vijay Phoujdar",
   "Cluster Mod."
  ],
  [
   "Jayesh Walunj",
   "Vijay Phoujdar",
   "Cluster Mod."
  ],
  [
   "Kishore Pawar",
   "Vijay Phoujdar",
   "Cluster Mod."
  ],
  [
   "Ramkrushna Latke",
   "Vijay Phoujdar",
   "Cluster Mod."
  ],
  [
   "Mahadev Panchal",
   "Vijay Phoujdar",
   "Cluster Mod."
  ],
  [
   "Faisal Rahman",
   "Vijay Phoujdar",
   "Cluster Mod."
  ],
  [
   "Pradeep Kamble",
   "Vijay Phoujdar",
   "Cluster Mod."
  ],
  [
   "Amol Tribhuvan",
   "Vijay Phoujdar",
   "Cluster Mod."
  ],
  [
   "Santu Bera",
   "Vijay Phoujdar",
   "Cluster Mod."
  ],
  [
   "Agresh Jain",
   "Jayesh Kshirsagar",
   "Large Partner"
  ],
  [
   "Yogesh Wagh",
   "Jayesh Kshirsagar",
   "Large Partner"
  ],
  [
   "TBA",
   "Jayesh Kshirsagar",
   "Large Partner"
  ],
  [
   "Atharva Bambal",
   "Shailendra Motewar",
   "Campus Cohort"
  ],
  [
   "Siddharth Ashiya",
   "Shailendra Motewar",
   "Campus Cohort"
  ],
  [
   "Pranav Patil",
   "Shailendra Motewar",
   "Campus Cohort"
  ],
  [
   "Vaidehi Mehta",
   "Shailendra Motewar",
   "Campus Cohort"
  ],
  [
   "Aviral Lakhera",
   "Shailendra Motewar",
   "Campus Cohort"
  ],
  [
   "Vanshika",
   "Shailendra Motewar",
   "Campus Cohort"
  ],
  [
   "Gudiya Chauhan",
   "Shailendra Motewar",
   "Campus Cohort"
  ],
  [
   "Arjavi Patankar",
   "Shailendra Motewar",
   "Campus Cohort"
  ]
 ],
 "vertical": [
  "Manufacturing",
  "Banking",
  "Retail",
  "Healthcare",
  "Education",
  "Government",
  "IT/ITES",
  "Logistics",
  "Others",
  "FMCG",
  "Advertising",
  "Consulting",
  "Media",
  "Trading",
  "Automobile",
  "Infrastructure"
 ],
 "segment": [
  "Large Enterprise",
  "Enterprise",
  "Mid-Market",
  "SMB",
  "Government/PSU"
 ],
 "source": [
  "Inbound Enquiry",
  "Outbound / Cold Call",
  "Partner Referral",
  "Existing Customer Expansion",
  "RFP / Tender Portal",
  "Marketing Campaign",
  "OEM Referral",
  "Channel Partner"
 ],
 "competitor": [
  "Competitor A",
  "Competitor B",
  "Competitor C",
  "Competitor D",
  "Competitor E",
  "None / Direct"
 ],
 "wifiType": [
  "Campus",
  "Branch / Office",
  "Retail Outlet",
  "Warehouse / Plant",
  "Hospital / Hospitality",
  "Guest / Public Wi-Fi"
 ],
 "stage": [
  [
   "Lead Identified",
   0.05
  ],
  [
   "Qualification",
   0.1
  ],
  [
   "Requirement Gathering",
   0.2
  ],
  [
   "Solution Design",
   0.3
  ],
  [
   "Budgetary Proposal",
   0.4
  ],
  [
   "Technical Discussion",
   0.5
  ],
  [
   "Commercial Proposal",
   0.6
  ],
  [
   "Negotiation",
   0.75
  ],
  [
   "PO Expected",
   0.9
  ],
  [
   "Won",
   1
  ],
  [
   "Lost",
   0
  ]
 ],
 "complexity": [
  "Low",
  "Medium",
  "High",
  "Very High"
 ],
 "bidType": [
  "RFP",
  "RFQ",
  "Tender",
  "Nomination",
  "Renewal / Upsell",
  "Direct Sell"
 ],
 "oem": [
  "Cisco",
  "Aruba (HPE)",
  "Ruckus",
  "Juniper Mist",
  "Fortinet",
  "Huawei",
  "Extreme",
  "Others"
 ],
 "lossReason": [
  "Pricing",
  "Competition",
  "No Budget",
  "Project Hold",
  "Technical Fitment",
  "Internal Delay",
  "Customer Delay",
  "Others"
 ],
 "level": [
  "Low",
  "Medium",
  "High"
 ]
};
var DEFAULT_SETTINGS = { fyStartMonth: 4, ragGreen: 14, ragAmber: 30, inrLakh: 100000, inrCrore: 10000000, targets: '{}',
  staleWeeks: 2, highValueL: 50, digestEnabled: false, digestEmails: '', appUrl: '' };

/* =========================================================================
 * ONE-TIME SETUP  (run from the editor: select setup > Run)
 * ========================================================================= */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheet_(ss, SHEETS.OPP, OPP_COLS);
  ensureSheet_(ss, SHEETS.WEEKLY, WK_COLS);
  ensureSheet_(ss, SHEETS.USERS, USER_COLS);
  ensureSheet_(ss, SHEETS.AUDIT, ['timestamp', 'user', 'action', 'entity', 'id', 'detail']);

  // Text format for date + id columns so Sheets never re-interprets ISO dates.
  fmtText_(ss.getSheetByName(SHEETS.OPP), OPP_COLS, OPP_DATE.concat(['id', 'createdAt', 'updatedAt']));
  fmtText_(ss.getSheetByName(SHEETS.WEEKLY), WK_COLS, WK_DATE.concat(['id', 'createdAt', 'updatedAt']));

  var lists = ensureSheet_(ss, SHEETS.LISTS, ['list', 'value', 'extra1', 'extra2']);
  if (lists.getLastRow() < 2) writeLists_(listsFromSeed_());

  var st = ensureSheet_(ss, SHEETS.SETTINGS, ['key', 'value']);
  if (st.getLastRow() < 2) writeSettings_(DEFAULT_SETTINGS);

  var users = ss.getSheetByName(SHEETS.USERS);
  if (users.getLastRow() < 2) {
    users.appendRow(['admin', makeHash_('ChangeMe@123'), 'admin', 'Administrator', true, true, new Date().toISOString()]);
  }
  var first = ss.getSheetByName('Sheet1');
  if (first && ss.getSheets().length > 1 && first.getLastRow() === 0) ss.deleteSheet(first);
  ensureInfra_();
  SpreadsheetApp.flush();
  Logger.log('Setup complete. First login to username: admin  password: ChangeMe@123 (you must change it).');
}

/** Adds a menu to the Sheet for resetting a password if you ever get locked out. */
function onOpen() {
  try {
    SpreadsheetApp.getUi().createMenu('Wi-Fi Tracker')
      .addItem('Reset a user password...', 'resetPasswordPrompt')
      .addToUi();
  } catch (e) { /* not in a UI context */ }
}

function resetPasswordPrompt() {
  var ui = SpreadsheetApp.getUi();
  var u = ui.prompt('Username to reset', ui.ButtonSet.OK_CANCEL);
  if (u.getSelectedButton() !== ui.Button.OK) return;
  var p = ui.prompt('New temporary password (min 8 characters)', ui.ButtonSet.OK_CANCEL);
  if (p.getSelectedButton() !== ui.Button.OK) return;
  var pw = p.getResponseText();
  if (pw.length < 8) { ui.alert('Password too short.'); return; }
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEETS.USERS);
  var rows = readRows_(sh, USER_COLS);
  var name = u.getResponseText().trim().toLowerCase();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].username).toLowerCase() === name) {
      var r = rows[i]._row;
      sh.getRange(r, USER_COLS.indexOf('passHash') + 1).setValue(makeHash_(pw));
      sh.getRange(r, USER_COLS.indexOf('mustChange') + 1).setValue(true);
      sh.getRange(r, USER_COLS.indexOf('active') + 1).setValue(true);
      ui.alert('Password reset. The user must change it at next login.');
      return;
    }
  }
  ui.alert('User not found.');
}

/* =========================================================================
 * HTTP ENTRY POINTS
 * ========================================================================= */
function doGet() {
  return json_({ ok: true, data: { service: 'Managed Wi-Fi Tracker API', status: 'running' } });
}

function doPost(e) {
  var req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: 'Bad request' });
  }
  try {
    return json_({ ok: true, data: route_(req) });
  } catch (err) {
    var msg = (err && err.userMessage) ? err.userMessage : 'Server error';
    if (!err || !err.userMessage) console.error(err && err.stack ? err.stack : err);
    return json_({ ok: false, error: msg, code: err && err.code ? err.code : undefined });
  }
}

function route_(req) {
  var a = req.action;
  if (a === 'login') return login_(req);
  var sess = requireSession_(req.token);

  switch (a) {
    case 'logout': CacheService.getScriptCache().remove('sess_' + req.token); return { loggedOut: true };
    case 'bootstrap': return bootstrap_(sess);
    case 'changePassword': return changePassword_(sess, req);
    case 'saveOpp': requireRole_(sess, ['admin', 'editor']); return withLock_(function () { return saveOpp_(sess, req.record); });
    case 'deleteOpp': requireRole_(sess, ['admin', 'editor']); return withLock_(function () { return deleteOpp_(sess, req.id); });
    case 'saveWeekly': requireRole_(sess, ['admin', 'editor']); return withLock_(function () { return saveWeekly_(sess, req.record, req.syncStage); });
    case 'deleteWeekly': requireRole_(sess, ['admin', 'editor']); return withLock_(function () { return deleteWeekly_(sess, req.id); });
    case 'importOpps': requireRole_(sess, ['admin', 'editor']); return withLock_(function () { return importOpps_(sess, req.records); });
    case 'saveLists': requireRole_(sess, ['admin']); return withLock_(function () { writeLists_(req.lists); audit_(sess, 'update', 'Lists', '', 'Lists edited'); return { saved: true }; });
    case 'saveSettings': requireRole_(sess, ['admin']); return withLock_(function () { writeSettings_(req.settings); audit_(sess, 'update', 'Settings', '', 'Settings edited'); return { saved: true }; });
    case 'saveTargets': requireRole_(sess, ['admin', 'editor']); return withLock_(function () { return saveTargets_(sess, req.targets); });
    case 'listUsers': requireRole_(sess, ['admin']); return listUsers_();
    case 'saveUser': requireRole_(sess, ['admin']); return withLock_(function () { return saveUser_(sess, req.user); });
    case 'deleteUser': requireRole_(sess, ['admin']); return withLock_(function () { return deleteUser_(sess, req.username); });
    case 'snapshotDeals': return { date: req.date, deals: readSnapDeals_(String(req.date || '')) };
    case 'takeSnapshot': requireRole_(sess, ['admin', 'editor']); return withLock_(function () { var r = takeSnapshot_(sess.u); audit_(sess, 'create', 'Snapshot', r.date, 'Manual snapshot'); return { snapshot: r, snapshots: readSnapshots_() }; });
    case 'digestPreview': requireRole_(sess, ['admin']); var dd = digestData_(); return { subject: digestSubject_(dd), html: digestHtml_(dd) };
    case 'sendDigest': requireRole_(sess, ['admin']); return sendDigest_(sess);
    case 'paLoad': return paLoad_();
    case 'paSave': requireRole_(sess, ['admin', 'editor']); return withLock_(function () { return paSave_(sess, req.kind, req.record); });
    case 'paDelete': requireRole_(sess, ['admin', 'editor']); return withLock_(function () { return paDelete_(sess, req.kind, req.id); });
    case 'paLink': requireRole_(sess, ['admin', 'editor']); return withLock_(function () { return paLink_(sess, req.ideaId, req.oppId); });
    case 'audit': requireRole_(sess, ['admin']); return readAudit_();
    default: throw fail_('Unknown action');
  }
}

/* =========================================================================
 * AUTH
 * ========================================================================= */
function login_(req) {
  var username = String(req.username || '').trim().toLowerCase();
  var password = String(req.password || '');
  if (!username || !password) throw fail_('Enter username and password.');

  var cache = CacheService.getScriptCache();
  var failKey = 'fail_' + username;
  var fails = Number(cache.get(failKey) || 0);
  if (fails >= MAX_FAILS) throw fail_('Too many failed attempts. Try again in 15 minutes.');

  var user = findUser_(username);
  // Same generic message for unknown user / wrong password / inactive.
  if (!user || !isTrue_(user.row.active) || !verifyHash_(password, user.row.passHash)) {
    cache.put(failKey, String(fails + 1), LOCK_SECONDS);
    throw fail_('Invalid username or password.');
  }
  cache.remove(failKey);
  var token = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, '');
  var sess = { u: String(user.row.username).toLowerCase(), role: user.row.role, name: user.row.name || user.row.username };
  cache.put('sess_' + token, JSON.stringify(sess), SESSION_TTL);
  audit_({ u: sess.u }, 'login', 'Users', sess.u, '');
  return { token: token, user: { username: sess.u, name: sess.name, role: sess.role, mustChange: isTrue_(user.row.mustChange) } };
}

function requireSession_(token) {
  if (!token) throw fail_('Please sign in.', 'AUTH');
  var cache = CacheService.getScriptCache();
  var raw = cache.get('sess_' + token);
  if (!raw) throw fail_('Session expired. Please sign in again.', 'AUTH');
  cache.put('sess_' + token, raw, SESSION_TTL); // sliding expiry
  var s = JSON.parse(raw);
  // Re-check the user is still active and role unchanged.
  var u = findUser_(s.u);
  if (!u || !isTrue_(u.row.active)) { cache.remove('sess_' + token); throw fail_('Account disabled.', 'AUTH'); }
  s.role = u.row.role; s.name = u.row.name || u.row.username;
  return s;
}

function requireRole_(sess, roles) {
  if (roles.indexOf(sess.role) < 0) throw fail_('You do not have permission to do this.', 'FORBIDDEN');
}

function changePassword_(sess, req) {
  var np = String(req.newPassword || '');
  if (np.length < 8) throw fail_('New password must be at least 8 characters.');
  var u = findUser_(sess.u);
  if (!verifyHash_(String(req.oldPassword || ''), u.row.passHash)) throw fail_('Current password is incorrect.');
  if (np === String(req.oldPassword)) throw fail_('Choose a different password.');
  var sh = sheet_(SHEETS.USERS);
  sh.getRange(u.rowNum, USER_COLS.indexOf('passHash') + 1).setValue(makeHash_(np));
  sh.getRange(u.rowNum, USER_COLS.indexOf('mustChange') + 1).setValue(false);
  audit_(sess, 'password', 'Users', sess.u, 'Password changed');
  return { changed: true };
}

function makeHash_(password) {
  var salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  return salt + '$' + digest_(salt, password);
}
function verifyHash_(password, stored) {
  var parts = String(stored || '').split('$');
  if (parts.length !== 2) return false;
  return constEq_(digest_(parts[0], password), parts[1]);
}
function digest_(salt, password) {
  var h = salt + password;
  for (var i = 0; i < HASH_ROUNDS; i++) {
    var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + salt, Utilities.Charset.UTF_8);
    h = bytes.map(function (b) { return ('0' + ((b < 0 ? b + 256 : b)).toString(16)).slice(-2); }).join('');
  }
  return h;
}
function constEq_(a, b) {
  if (a.length !== b.length) return false;
  var r = 0;
  for (var i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/* =========================================================================
 * BOOTSTRAP (everything the UI needs in one call)
 * ========================================================================= */
function bootstrap_(sess) {
  ensureInfra_();
  return {
    user: { username: sess.u, name: sess.name, role: sess.role },
    opps: readTyped_(SHEETS.OPP, OPP_COLS, OPP_NUM, OPP_DATE),
    weekly: readTyped_(SHEETS.WEEKLY, WK_COLS, WK_NUM, WK_DATE),
    lists: readLists_(),
    settings: readSettings_(),
    history: readHistory_(),
    snapshots: readSnapshots_()
  };
}

/* =========================================================================
 * OPPORTUNITIES
 * ========================================================================= */
function saveOpp_(sess, rec) {
  rec = cleanRecord_(rec, OPP_COLS, OPP_NUM, OPP_DATE);
  OPP_REQUIRED.forEach(function (k) {
    if (rec[k] === '' || rec[k] === null || rec[k] === undefined) throw fail_('Missing required field: ' + k);
  });
  validateOpp_(rec);
  var sh = sheet_(SHEETS.OPP);
  var now = new Date().toISOString();
  var existing = rec.id ? findRow_(sh, OPP_COLS, 'id', rec.id) : null;
  if (rec.id && !existing) throw fail_('Opportunity ' + rec.id + ' no longer exists.');

  if (!existing) {
    rec.id = nextId_(sh, OPP_COLS, 'id', 'WF-', 4);
    rec.createdBy = sess.u; rec.createdAt = now;
    rec.updatedBy = sess.u; rec.updatedAt = now;
    var h0 = applyTracking_(rec, null, todayStr_());
    sh.appendRow(toRow_(OPP_COLS, rec));
    logHistory_(sess, h0);
    audit_(sess, 'create', 'Opportunity', rec.id, rec.account + ' / ' + rec.name);
    var wk = addInitialWeekly_(sess, [rec], now);
    return { opp: typed_(rec, OPP_NUM), weekly: wk[0] };
  }
  if (normStamp_(existing.obj.updatedAt) !== String(req_(rec, '_expectUpdatedAt', normStamp_(existing.obj.updatedAt)))) {
    throw fail_('This record was changed by someone else. Reload and try again.', 'CONFLICT');
  }
  rec.createdBy = existing.obj.createdBy; rec.createdAt = normStamp_(existing.obj.createdAt);
  rec.updatedBy = sess.u; rec.updatedAt = now;
  var h1 = applyTracking_(rec, existing.obj, todayStr_());
  sh.getRange(existing.rowNum, 1, 1, OPP_COLS.length).setValues([toRow_(OPP_COLS, rec)]);
  logHistory_(sess, h1);
  audit_(sess, 'update', 'Opportunity', rec.id, rec.account + ' / ' + rec.name);
  return { opp: typed_(rec, OPP_NUM), weekly: null };
}

/** Every new opportunity automatically gets a first row in Weekly progress (current week, current stage). */
function addInitialWeekly_(sess, opps, now) {
  var w = sheet_(SHEETS.WEEKLY);
  var rows = readRows_(w, WK_COLS);
  var week = 1;
  rows.forEach(function (r) { var n = Number(r.week); if (n > week) week = n; });
  var n = maxIdNum_(w, WK_COLS, 'id', 'W-');
  var out = [], values = [];
  opps.forEach(function (o) {
    var rec = { id: 'W-' + ('00000' + (++n)).slice(-5), week: week, oppId: o.id, prevStage: '', curStage: o.stage, progress: 'Opportunity added to pipeline',
      interaction: '', nextAction: '', owner: o.pam, targetDate: '', risk: '', riskDesc: '', confidence: '', mgmtSupport: 'N',
      createdBy: sess.u, createdAt: now, updatedBy: sess.u, updatedAt: now };
    values.push(toRow_(WK_COLS, rec)); out.push(typed_(rec, WK_NUM));
  });
  w.getRange(w.getLastRow() + 1, 1, values.length, WK_COLS.length).setValues(values);
  audit_(sess, 'create', 'Weekly', out[0].id, 'Auto-added for ' + opps.length + ' new opportunity(ies), week ' + week);
  return out;
}

function req_(rec, key, dflt) { return rec[key] === undefined ? dflt : rec[key]; }

function validateOpp_(r) {
  ['mrc', 'otc', 'duration', 'sites', 'apCount', 'sw8', 'sw24', 'bandwidth'].forEach(function (k) {
    if (r[k] !== '' && (typeof r[k] !== 'number' || r[k] < 0)) throw fail_(k + ' must be a number ≥ 0.');
  });
  if (r.probability !== '' && (typeof r.probability !== 'number' || r.probability < 0 || r.probability > 1)) throw fail_('Probability must be between 0% and 100%.');
  if (r.stage === 'Lost' && !r.lossReason) throw fail_('Loss reason is required when stage is Lost.');
  if (r.proposalSubmittedDate && r.funnelDate && r.proposalSubmittedDate < r.funnelDate) throw fail_('Proposal submission date cannot be before the funnel date.');
  if (r.revisedProposalDate && !r.proposalSubmittedDate) throw fail_('Enter the proposal submission date before a revised proposal date.');
  if (r.revisedProposalDate && r.proposalSubmittedDate && r.revisedProposalDate < r.proposalSubmittedDate) throw fail_('Revised proposal date cannot be before the proposal submission date.');
  if (r.droppedDate && r.funnelDate && r.droppedDate < r.funnelDate) throw fail_('Dropped date cannot be before the funnel date.');
}

function deleteOpp_(sess, id) {
  var sh = sheet_(SHEETS.OPP);
  var hit = findRow_(sh, OPP_COLS, 'id', id);
  if (!hit) throw fail_('Opportunity not found.');
  sh.deleteRow(hit.rowNum);
  // cascade: weekly updates for this opportunity
  var w = sheet_(SHEETS.WEEKLY);
  var rows = readRows_(w, WK_COLS), removed = 0;
  for (var i = rows.length - 1; i >= 0; i--) {
    if (String(rows[i].oppId) === String(id)) { w.deleteRow(rows[i]._row); removed++; }
  }
  var hs = sheet_(SHEETS.HISTORY), hrows = readRows_(hs, HISTORY_COLS);
  for (var j = hrows.length - 1; j >= 0; j--) if (String(hrows[j].oppId) === String(id)) hs.deleteRow(hrows[j]._row);
  audit_(sess, 'delete', 'Opportunity', id, hit.obj.account + ' (+' + removed + ' weekly rows)');
  return { deleted: id, weeklyRemoved: removed };
}

function importOpps_(sess, records) {
  if (!records || !records.length) throw fail_('Nothing to import.');
  if (records.length > 500) throw fail_('Import at most 500 rows at a time.');
  var sh = sheet_(SHEETS.OPP);
  var now = new Date().toISOString();
  var out = [], rows = [], hist = [], today = todayStr_();
  var n = maxIdNum_(sh, OPP_COLS, 'id', 'WF-');
  records.forEach(function (raw, i) {
    var rec = cleanRecord_(raw, OPP_COLS, OPP_NUM, OPP_DATE);
    OPP_REQUIRED.forEach(function (k) {
      if (rec[k] === '' || rec[k] === null || rec[k] === undefined) throw fail_('Row ' + (i + 1) + ': missing ' + k);
    });
    validateOpp_(rec);
    rec.id = 'WF-' + ('0000' + (++n)).slice(-4);
    rec.createdBy = sess.u; rec.createdAt = now; rec.updatedBy = sess.u; rec.updatedAt = now;
    hist = hist.concat(applyTracking_(rec, null, today));
    rows.push(toRow_(OPP_COLS, rec)); out.push(typed_(rec, OPP_NUM));
  });
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, OPP_COLS.length).setValues(rows);
  logHistory_(sess, hist);
  audit_(sess, 'import', 'Opportunity', '', rows.length + ' rows');
  var weekly = addInitialWeekly_(sess, out, now);
  return { imported: out.length, records: out, weekly: weekly };
}

/* =========================================================================
 * WEEKLY PROGRESS
 * ========================================================================= */
function saveWeekly_(sess, rec, syncStage) {
  rec = cleanRecord_(rec, WK_COLS, WK_NUM, WK_DATE);
  WK_REQUIRED.forEach(function (k) {
    if (rec[k] === '' || rec[k] === null || rec[k] === undefined) throw fail_('Missing required field: ' + k);
  });
  if (typeof rec.week !== 'number' || rec.week < 1 || Math.floor(rec.week) !== rec.week) throw fail_('Week number must be a whole number ≥ 1.');
  var opp = findRow_(sheet_(SHEETS.OPP), OPP_COLS, 'id', rec.oppId);
  if (!opp) throw fail_('Opp ID ' + rec.oppId + ' does not exist.');

  var sh = sheet_(SHEETS.WEEKLY);
  var now = new Date().toISOString();
  var existing = rec.id ? findRow_(sh, WK_COLS, 'id', rec.id) : null;
  if (rec.id && !existing) throw fail_('Weekly update no longer exists.');
  if (!existing) {
    rec.id = nextId_(sh, WK_COLS, 'id', 'W-', 5);
    rec.createdBy = sess.u; rec.createdAt = now; rec.updatedBy = sess.u; rec.updatedAt = now;
    sh.appendRow(toRow_(WK_COLS, rec));
    audit_(sess, 'create', 'Weekly', rec.id, rec.oppId + ' wk' + rec.week);
  } else {
    if (normStamp_(existing.obj.updatedAt) !== String(req_(rec, '_expectUpdatedAt', normStamp_(existing.obj.updatedAt)))) {
      throw fail_('This record was changed by someone else. Reload and try again.', 'CONFLICT');
    }
    rec.createdBy = existing.obj.createdBy; rec.createdAt = normStamp_(existing.obj.createdAt);
    rec.updatedBy = sess.u; rec.updatedAt = now;
    sh.getRange(existing.rowNum, 1, 1, WK_COLS.length).setValues([toRow_(WK_COLS, rec)]);
    audit_(sess, 'update', 'Weekly', rec.id, rec.oppId + ' wk' + rec.week);
  }
  var result = { weekly: typed_(rec, WK_NUM) };
  if (syncStage && rec.curStage && opp.obj.stage !== rec.curStage) {
    var o = opp.obj, oldStage = o.stage;
    o.stage = rec.curStage;
    var def = stageProb_(rec.curStage);
    if (def !== null) o.probability = def;
    o.updatedBy = sess.u; o.updatedAt = now;
    o.stageEnteredDate = todayStr_();
    logHistory_(sess, [{ date: todayStr_(), oppId: o.id, field: 'stage', from: oldStage, to: rec.curStage }]);
    sheet_(SHEETS.OPP).getRange(opp.rowNum, 1, 1, OPP_COLS.length).setValues([toRow_(OPP_COLS, o)]);
    audit_(sess, 'update', 'Opportunity', o.id, 'Stage to ' + rec.curStage + ' (via weekly)');
    result.opp = typed_(o, OPP_NUM);
  }
  return result;
}

function deleteWeekly_(sess, id) {
  var sh = sheet_(SHEETS.WEEKLY);
  var hit = findRow_(sh, WK_COLS, 'id', id);
  if (!hit) throw fail_('Weekly update not found.');
  sh.deleteRow(hit.rowNum);
  audit_(sess, 'delete', 'Weekly', id, hit.obj.oppId + ' wk' + hit.obj.week);
  return { deleted: id };
}

function stageProb_(stage) {
  var l = readLists_().stage || [];
  for (var i = 0; i < l.length; i++) if (l[i][0] === stage) return Number(l[i][1]);
  return null;
}

/* =========================================================================
 * LISTS - SETTINGS - TARGETS
 * ========================================================================= */
function listsFromSeed_() {
  var out = {};
  Object.keys(SEED).forEach(function (k) { out[k] = SEED[k]; });
  return out;
}

// Long format on the sheet: list | value | extra1 | extra2
//  pam   to value=PAM, extra1=Zonal head, extra2=Category
//  stage to value=Stage, extra1=Default probability
function writeLists_(lists) {
  var rows = [['list', 'value', 'extra1', 'extra2']];
  Object.keys(lists || {}).forEach(function (k) {
    (lists[k] || []).forEach(function (item) {
      if (Array.isArray(item)) rows.push([k, item[0], item[1] === undefined ? '' : item[1], item[2] === undefined ? '' : item[2]]);
      else rows.push([k, item, '', '']);
    });
  });
  var sh = sheet_(SHEETS.LISTS);
  sh.clearContents();
  sh.getRange(1, 1, rows.length, 4).setValues(rows);
}
function readLists_() {
  var rows = readRows_(sheet_(SHEETS.LISTS), ['list', 'value', 'extra1', 'extra2']);
  var out = {};
  rows.forEach(function (r) {
    if (!r.list || r.value === '') return;
    (out[r.list] = out[r.list] || []);
    if (r.list === 'pam') out.pam.push([r.value, r.extra1, r.extra2]);
    else if (r.list === 'stage') out.stage.push([r.value, Number(r.extra1)]);
    else out[r.list].push(r.value);
  });
  return out;
}
function writeSettings_(s) {
  var rows = [['key', 'value']];
  Object.keys(s || {}).forEach(function (k) { rows.push([k, typeof s[k] === 'object' ? JSON.stringify(s[k]) : s[k]]); });
  var sh = sheet_(SHEETS.SETTINGS);
  sh.clearContents();
  sh.getRange(1, 1, rows.length, 2).setValues(rows);
}
function readSettings_() {
  var rows = readRows_(sheet_(SHEETS.SETTINGS), ['key', 'value']);
  var out = {};
  rows.forEach(function (r) {
    if (!r.key) return;
    if (r.key === 'targets') { try { out.targets = JSON.parse(r.value || '{}'); } catch (e) { out.targets = {}; } }
    else if (r.key === 'digestEnabled') out.digestEnabled = isTrue_(r.value);
    else out[r.key] = (r.value === '' || r.value === null || isNaN(Number(r.value))) ? r.value : Number(r.value);
  });
  Object.keys(DEFAULT_SETTINGS).forEach(function (k) {
    if (out[k] === undefined) out[k] = k === 'targets' ? {} : DEFAULT_SETTINGS[k];
  });
  return out;
}
function saveTargets_(sess, targets) {
  var s = readSettings_();
  s.targets = targets || {};
  writeSettings_(s);
  audit_(sess, 'update', 'Settings', 'targets', 'Monthly targets edited');
  return { saved: true };
}

/* =========================================================================
 * USERS (admin)
 * ========================================================================= */
function listUsers_() {
  return readRows_(sheet_(SHEETS.USERS), USER_COLS).map(function (u) {
    return { username: u.username, name: u.name, role: u.role, active: isTrue_(u.active), mustChange: isTrue_(u.mustChange) };
  });
}
function saveUser_(sess, u) {
  u = u || {};
  var username = String(u.username || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) throw fail_('Username: 3–30 chars, letters/digits . _ - only.');
  if (ROLES.indexOf(u.role) < 0) throw fail_('Invalid role.');
  var sh = sheet_(SHEETS.USERS);
  var hit = findUser_(username);
  var admins = readRows_(sh, USER_COLS).filter(function (r) { return r.role === 'admin' && isTrue_(r.active); });

  if (!hit) {
    if (!u.password || String(u.password).length < 8) throw fail_('Temporary password must be at least 8 characters.');
    sh.appendRow([username, makeHash_(String(u.password)), u.role, u.name || username, u.active !== false, true, new Date().toISOString()]);
    audit_(sess, 'create', 'User', username, u.role);
    return { saved: true };
  }
  var demotingLastAdmin = hit.row.role === 'admin' && (u.role !== 'admin' || u.active === false) && admins.length <= 1;
  if (demotingLastAdmin) throw fail_('You cannot demote or disable the last active admin.');
  var r = hit.rowNum;
  sh.getRange(r, USER_COLS.indexOf('role') + 1).setValue(u.role);
  sh.getRange(r, USER_COLS.indexOf('name') + 1).setValue(u.name || username);
  sh.getRange(r, USER_COLS.indexOf('active') + 1).setValue(u.active !== false);
  if (u.password) {
    if (String(u.password).length < 8) throw fail_('Temporary password must be at least 8 characters.');
    sh.getRange(r, USER_COLS.indexOf('passHash') + 1).setValue(makeHash_(String(u.password)));
    sh.getRange(r, USER_COLS.indexOf('mustChange') + 1).setValue(true);
  }
  audit_(sess, 'update', 'User', username, u.role + (u.password ? ' + password reset' : ''));
  return { saved: true };
}
function deleteUser_(sess, username) {
  username = String(username || '').toLowerCase();
  if (username === sess.u) throw fail_('You cannot delete your own account.');
  var hit = findUser_(username);
  if (!hit) throw fail_('User not found.');
  sheet_(SHEETS.USERS).deleteRow(hit.rowNum);
  audit_(sess, 'delete', 'User', username, '');
  return { deleted: username };
}
function findUser_(username) {
  var rows = readRows_(sheet_(SHEETS.USERS), USER_COLS);
  username = String(username || '').toLowerCase();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].username).toLowerCase() === username) return { row: rows[i], rowNum: rows[i]._row };
  }
  return null;
}

/* =========================================================================
 * INSIGHTS - TRACKING - SNAPSHOTS - MONDAY DIGEST
 * (Needs-attention rules and snapshot diff here MUST match js/insights.js)
 * ========================================================================= */
function todayStr_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'); }
function dayDiff_(a, b) {            // whole days from a to b (ISO yyyy-mm-dd)
  var pa = String(a).split('-'), pb = String(b).split('-');
  return Math.round((Date.UTC(+pb[0], +pb[1] - 1, +pb[2]) - Date.UTC(+pa[0], +pa[1] - 1, +pa[2])) / 86400000);
}
function num_(v) { return (v === '' || v === null || v === undefined || isNaN(Number(v))) ? 0 : Number(v); }
function derive_(o) {
  var tcv = num_(o.mrc) * num_(o.duration) + num_(o.otc);
  var prob = (o.probability === '' || o.probability === null || o.probability === undefined) ? 0 : Number(o.probability);
  return { tcv: tcv, mrc: num_(o.mrc), arc: num_(o.mrc) * 12 + num_(o.otc), weighted: tcv * prob, prob: prob,
    status: o.stage === 'Won' ? 'Won' : o.stage === 'Lost' ? 'Lost' : 'Open' };
}

/** Creates the tracking sheets / columns when missing, so an existing deployment upgrades without re-running setup(). */
function ensureInfra_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheet_(ss, SHEETS.HISTORY, HISTORY_COLS);
  ensureSheet_(ss, SHEETS.SNAP, SNAP_COLS);
  ensureSheet_(ss, SHEETS.SNAPDEALS, SNAPDEAL_COLS);
  fmtText_(ss.getSheetByName(SHEETS.HISTORY), HISTORY_COLS, ['date', 'oppId', 'from', 'to']);
  fmtText_(ss.getSheetByName(SHEETS.SNAP), SNAP_COLS, ['date']);
  fmtText_(ss.getSheetByName(SHEETS.SNAPDEALS), SNAPDEAL_COLS, ['date', 'oppId', 'poDate']);
  ensureColumns_(SHEETS.OPP, OPP_COLS);
  ensureColumns_(SHEETS.WEEKLY, WK_COLS);
  var o = ss.getSheetByName(SHEETS.OPP);
  fmtText_(o, OPP_COLS, ['stageEnteredDate', 'origPoDate']);
  // Settings added by this version (only fill what is missing; never overwrite)
  var st = sheet_(SHEETS.SETTINGS), have = {};
  readRows_(st, ['key', 'value']).forEach(function (r) { have[r.key] = true; });
  Object.keys(DEFAULT_SETTINGS).forEach(function (k) {
    if (!have[k]) st.appendRow([k, typeof DEFAULT_SETTINGS[k] === 'object' ? JSON.stringify(DEFAULT_SETTINGS[k]) : DEFAULT_SETTINGS[k]]);
  });
}

function readHistory_() { return readTyped_(SHEETS.HISTORY, HISTORY_COLS, [], ['date']).map(function (r) { delete r.createdAt; delete r.updatedAt; return r; }); }
function logHistory_(sess, rows) {      // rows: [{date,oppId,field,from,to}]
  if (!rows.length) return;
  var sh = sheet_(SHEETS.HISTORY);
  var values = rows.map(function (r) { return [r.date, r.oppId, r.field, r.from, r.to, sess.u || '']; });
  sh.getRange(sh.getLastRow() + 1, 1, values.length, HISTORY_COLS.length).setValues(values);
}
/** Server-controlled tracking fields. `old` is the stored record (or null on create). Returns history rows. */
function applyTracking_(rec, old, today) {
  var hist = [];
  if (!old) {
    rec.stageEnteredDate = today; rec.origPoDate = rec.poDate || ''; rec.poDateSlips = 0;
    hist.push({ date: today, oppId: rec.id, field: 'stage', from: '', to: rec.stage });
    if (rec.poDate) hist.push({ date: today, oppId: rec.id, field: 'poDate', from: '', to: rec.poDate });
    return hist;
  }
  rec.stageEnteredDate = normDate_(old.stageEnteredDate) || today;
  rec.origPoDate = normDate_(old.origPoDate) || normDate_(old.poDate) || rec.poDate || '';
  rec.poDateSlips = num_(old.poDateSlips);
  if (String(old.stage) !== String(rec.stage)) {
    rec.stageEnteredDate = today;
    hist.push({ date: today, oppId: rec.id, field: 'stage', from: old.stage, to: rec.stage });
  }
  var oldPo = normDate_(old.poDate), newPo = rec.poDate || '';
  if (oldPo !== newPo) {
    hist.push({ date: today, oppId: rec.id, field: 'poDate', from: oldPo, to: newPo });
    if (oldPo && newPo && newPo > oldPo && rec.stage !== 'Won' && rec.stage !== 'Lost') rec.poDateSlips += 1;
    if (!rec.origPoDate && newPo) rec.origPoDate = newPo;
  }
  return hist;
}

/** Open deals that need leadership action. Rules mirror js/insights.js attention(). */
function attention_(opps, weekly, ctx) {
  var cw = 0, latest = {};
  weekly.forEach(function (w) {
    var n = Number(w.week); if (n > cw) cw = n;
    var p = latest[w.oppId];
    if (!p || n >= Number(p.week)) latest[w.oppId] = w;
  });
  var out = [];
  opps.forEach(function (o) {
    var d = derive_(o);
    if (d.status !== 'Open') return;
    var flags = [], lw = latest[o.id];
    if (o.poDate && o.poDate < ctx.today) flags.push({ type: 'poOverdue', sev: 2, detail: 'Expected PO ' + o.poDate + ' (' + dayDiff_(o.poDate, ctx.today) + ' days ago)' });
    if (lw && lw.mgmtSupport === 'Y') flags.push({ type: 'mgmtSupport', sev: 2, detail: 'Management support requested (week ' + lw.week + ')' });
    if (lw && lw.confidence === 'Low' && d.tcv >= ctx.highValueL * ctx.inrLakh) flags.push({ type: 'lowConfidence', sev: 2, detail: 'High-value deal, low closure confidence' });
    if (lw && lw.targetDate && lw.targetDate < ctx.today) flags.push({ type: 'actionOverdue', sev: 1, detail: 'Next action due ' + lw.targetDate + (lw.nextAction ? ': ' + lw.nextAction : '') });
    if (cw > 0) {
      if (lw) { var gap = cw - Number(lw.week); if (gap >= ctx.staleWeeks) flags.push({ type: 'stale', sev: 1, detail: 'No update for ' + gap + ' weeks (last: week ' + lw.week + ')' }); }
      else if (o.funnelDate && dayDiff_(o.funnelDate, ctx.today) >= 7) flags.push({ type: 'stale', sev: 1, detail: 'No weekly update logged yet' });
    }
    if (!flags.length) return;
    var score = 0; flags.forEach(function (f) { score += f.sev; });
    out.push({ id: o.id, account: o.account, name: o.name, pam: o.pam, circle: o.circle, stage: o.stage, tcv: d.tcv, poDate: o.poDate || '', flags: flags, score: score });
  });
  out.sort(function (a, b) { return (b.score - a.score) || (b.tcv - a.tcv); });
  return out;
}

function summary_(opps, date, s) {
  var r = { date: date, open: 0, won: 0, lost: 0, funnelTcv: 0, weighted: 0, mrc: 0, arc: 0, wonTcv: 0, winRate: 0, red: 0, amber: 0, green: 0 };
  opps.forEach(function (o) {
    var d = derive_(o);
    if (d.status === 'Won') { r.won++; r.wonTcv += d.tcv; }
    else if (d.status === 'Lost') r.lost++;
    else {
      r.open++; r.funnelTcv += d.tcv; r.weighted += d.weighted; r.mrc += d.mrc; r.arc += d.arc;
      if (o.funnelDate) {
        var age = dayDiff_(o.funnelDate, date);
        if (age <= s.ragGreen) r.green++; else if (age <= s.ragAmber) r.amber++; else r.red++;
      }
    }
  });
  r.winRate = (r.won + r.lost) ? r.won / (r.won + r.lost) : 0;
  Object.keys(r).forEach(function (k) { if (typeof r[k] === 'number') r[k] = Math.round(r[k] * 10000) / 10000; });
  return r;
}

/** Movement between a previous snapshot's deals and the current deals. Mirrors js/insights.js diffDeals(). */
function diff_(prev, opps, stageOrder) {
  var idx = {}; stageOrder.forEach(function (s, i) { idx[s] = i; });
  var pm = {}; prev.forEach(function (p) { pm[p.oppId] = p; });
  var out = { 'new': [], forward: [], back: [], won: [], lost: [], removed: [] }, seen = {};
  opps.forEach(function (o) {
    seen[o.id] = true;
    var d = derive_(o), p = pm[o.id];
    var item = { id: o.id, account: o.account, pam: o.pam, stage: o.stage, prevStage: p ? p.stage : '', tcv: d.tcv };
    if (!p) { (d.status === 'Won' ? out.won : d.status === 'Lost' ? out.lost : out['new']).push(item); return; }
    var was = p.status;
    if (was === 'Open' && d.status === 'Won') out.won.push(item);
    else if (was === 'Open' && d.status === 'Lost') out.lost.push(item);
    else if (was !== 'Open' && d.status === 'Open') out.back.push(item);
    else if (was === 'Open' && d.status === 'Open' && idx[o.stage] !== undefined && idx[p.stage] !== undefined) {
      if (idx[o.stage] > idx[p.stage]) out.forward.push(item);
      else if (idx[o.stage] < idx[p.stage]) out.back.push(item);
    }
  });
  prev.forEach(function (p) {
    if (!seen[p.oppId]) out.removed.push({ id: p.oppId, account: p.account, pam: p.pam, stage: p.stage, prevStage: p.stage, tcv: num_(p.tcv) });
  });
  return out;
}
function stageOrder_() { return (readLists_().stage || []).map(function (x) { return x[0]; }); }

function readSnapshots_() {
  return readRows_(sheet_(SHEETS.SNAP), SNAP_COLS).map(function (r) {
    var o = typed_(r, SNAP_COLS.filter(function (k) { return k !== 'date' && k !== 'takenBy'; }));
    o.date = normDate_(r.date); return o;
  }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
}
function readSnapDeals_(date) {
  return readRows_(sheet_(SHEETS.SNAPDEALS), SNAPDEAL_COLS).filter(function (r) { return normDate_(r.date) === date; })
    .map(function (r) { return typed_(r, ['probability', 'tcv', 'mrc', 'weighted']); });
}
function dropSnapshot_(date) {
  [[SHEETS.SNAP, SNAP_COLS], [SHEETS.SNAPDEALS, SNAPDEAL_COLS]].forEach(function (p) {
    var sh = sheet_(p[0]), rows = readRows_(sh, p[1]);
    for (var i = rows.length - 1; i >= 0; i--) if (normDate_(rows[i].date) === date) sh.deleteRow(rows[i]._row);
  });
}
/** Stores one summary row + one row per deal. Re-running for the same date replaces that day's snapshot. */
function takeSnapshot_(by, date) {
  date = date || todayStr_();
  var opps = readTyped_(SHEETS.OPP, OPP_COLS, OPP_NUM, OPP_DATE), s = readSettings_();
  dropSnapshot_(date);
  var sum = summary_(opps, date, s);
  sheet_(SHEETS.SNAP).appendRow(SNAP_COLS.map(function (k) { return k === 'takenBy' ? by : sum[k]; }));
  if (opps.length) {
    var sd = sheet_(SHEETS.SNAPDEALS), vals = opps.map(function (o) {
      var d = derive_(o);
      return [date, o.id, o.account, o.pam, o.circle, o.stage, d.status, d.prob, d.tcv, d.mrc, d.weighted, o.poDate || ''];
    });
    sd.getRange(sd.getLastRow() + 1, 1, vals.length, SNAPDEAL_COLS.length).setValues(vals);
  }
  return sum;
}

/* ---- Monday digest ---- */
function digestData_() {
  var opps = readTyped_(SHEETS.OPP, OPP_COLS, OPP_NUM, OPP_DATE), weekly = readTyped_(SHEETS.WEEKLY, WK_COLS, WK_NUM, WK_DATE);
  var s = readSettings_(), today = todayStr_();
  var snaps = readSnapshots_().filter(function (x) { return x.date < today; });
  var prev = snaps.length ? snaps[snaps.length - 1] : null;
  var cur = summary_(opps, today, s);
  var moves = prev ? diff_(readSnapDeals_(prev.date), opps, stageOrder_()) : null;
  var open = opps.map(function (o) { var d = derive_(o); return { o: o, d: d }; }).filter(function (x) { return x.d.status === 'Open'; });
  open.sort(function (a, b) { return b.d.weighted - a.d.weighted; });
  var top = open.slice(0, 5).map(function (x) { return { id: x.o.id, account: x.o.account, pam: x.o.pam, stage: x.o.stage, tcv: x.d.tcv, weighted: x.d.weighted, poDate: x.o.poDate || '' }; });
  var att = attention_(opps, weekly, { today: today, staleWeeks: s.staleWeeks, highValueL: s.highValueL, inrLakh: s.inrLakh });
  var hist = readHistory_(), stalled = [];
  open.forEach(function (x) {
    var since = normDate_(x.o.stageEnteredDate) || x.o.funnelDate;
    if (!since) return;
    var days = dayDiff_(since, today);
    if (days >= 30) stalled.push({ id: x.o.id, account: x.o.account, pam: x.o.pam, stage: x.o.stage, days: days, tcv: x.d.tcv });
  });
  stalled.sort(function (a, b) { return b.days - a.days; });
  return { today: today, cur: cur, prev: prev, moves: moves, top: top, attention: att, stalled: stalled, appUrl: s.appUrl || '', lakh: s.inrLakh };
}
function esc_(v) { return String(v === undefined || v === null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function lakh_(v, lakh) { return (Math.round(v / lakh * 10) / 10).toLocaleString('en-IN') + ' L'; }
function digestHtml_(d) {
  var L = d.lakh || 100000;
  function table(head, rows) {
    if (!rows.length) return '<p style="color:#6b7a8c;margin:4px 0 14px">Nothing to report.</p>';
    return '<table style="border-collapse:collapse;width:100%;font-size:13px;margin:6px 0 16px"><tr>' + head.map(function (h) {
      return '<th style="text-align:left;padding:6px 8px;background:#eef2f7;color:#34465c;font-weight:600">' + h + '</th>'; }).join('') + '</tr>' +
      rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td style="padding:6px 8px;border-bottom:1px solid #e3e9f0">' + esc_(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>';
  }
  function h2(t) { return '<h2 style="font-size:15px;margin:18px 0 2px;color:#0f2742">' + t + '</h2>'; }
  var c = d.cur, p = d.prev, html = '<div style="font-family:Arial,Helvetica,sans-serif;color:#1c2b3a;max-width:720px">';
  html += '<h1 style="font-size:19px;margin:0 0 4px;color:#0f2742">Managed Wi-Fi pipeline - week of ' + esc_(d.today) + '</h1>';
  html += '<p style="margin:0 0 10px;color:#6b7a8c;font-size:13px">' + c.open + ' open deals - funnel ' + lakh_(c.funnelTcv, L) + ' - weighted ' + lakh_(c.weighted, L) +
    ' - won ' + c.won + ' - win rate ' + Math.round(c.winRate * 100) + '%</p>';
  html += h2('Last week\'s movement' + (p ? ' (since ' + esc_(p.date) + ')' : ''));
  if (!d.moves) html += '<p style="color:#6b7a8c;margin:4px 0 14px">No earlier snapshot yet. Movement will appear from next week.</p>';
  else {
    html += '<p style="margin:4px 0 8px;font-size:13px">New ' + d.moves['new'].length + ' - Moved forward ' + d.moves.forward.length + ' - Moved back ' + d.moves.back.length + ' - Won ' + d.moves.won.length + ' - Lost ' + d.moves.lost.length + '</p>';
    var mv = [];
    [['New', 'new'], ['Forward', 'forward'], ['Back', 'back'], ['Won', 'won'], ['Lost', 'lost']].forEach(function (k) {
      d.moves[k[1]].slice(0, 6).forEach(function (m) { mv.push([k[0], m.account, m.prevStage ? m.prevStage + ' to ' + m.stage : m.stage, lakh_(m.tcv, L)]); });
    });
    html += table(['Move', 'Account', 'Stage', 'TCV'], mv);
  }
  html += h2('Top deals by weighted value');
  html += table(['Account', 'PAM', 'Stage', 'TCV', 'Weighted', 'Expected PO'], d.top.map(function (t) { return [t.account, t.pam, t.stage, lakh_(t.tcv, L), lakh_(t.weighted, L), t.poDate || '–']; }));
  html += h2('Needs attention (' + d.attention.length + ')');
  html += table(['Account', 'PAM', 'Why'], d.attention.slice(0, 10).map(function (a) { return [a.account, a.pam, a.flags.map(function (f) { return f.detail; }).join(' - ')]; }));
  html += h2('Stalled deals (30+ days in the same stage)');
  html += table(['Account', 'PAM', 'Stage', 'Days'], d.stalled.slice(0, 10).map(function (s) { return [s.account, s.pam, s.stage, s.days]; }));
  if (d.appUrl) html += '<p style="margin:18px 0 0"><a href="' + esc_(d.appUrl) + '" style="color:#1d5fe0">Open the tracker</a></p>';
  return html + '</div>';
}
function digestSubject_(d) { return 'Wi-Fi pipeline - ' + d.cur.open + ' open - ' + d.attention.length + ' need attention - ' + d.today; }
function sendDigest_(sess, force) {
  var s = readSettings_();
  var to = String(s.digestEmails || '').split(/[,;\s]+/).filter(function (x) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x); });
  if (!to.length) throw fail_('Add at least one valid recipient email in Settings > Digest & snapshots.');
  var d = digestData_();
  MailApp.sendEmail({ to: to.join(','), subject: digestSubject_(d), htmlBody: digestHtml_(d), body: 'Open this email in an HTML-capable mail app.' });
  audit_(sess, 'email', 'Digest', '', 'Sent to ' + to.length + ' recipient(s)');
  return { sent: to.length };
}

/* ---- Timer jobs (run installTriggers() once) ---- */
function snapshotJob() { withLock_(function () { ensureInfra_(); takeSnapshot_('timer'); }); }
function digestJob() {
  var s = readSettings_();
  if (!isTrue_(s.digestEnabled)) return;
  ensureInfra_();
  sendDigest_({ u: 'timer' });
}
/** Run ONCE from the editor: weekly snapshot (Mon ~06:00) and email digest (Mon ~08:00). Safe to run again. */
function installTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    var f = t.getHandlerFunction();
    if (f === 'snapshotJob' || f === 'digestJob') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('snapshotJob').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(6).create();
  ScriptApp.newTrigger('digestJob').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(8).create();
  Logger.log('Triggers installed: snapshot Monday ~06:00, digest Monday ~08:00 (script time zone).');
}

/* =========================================================================
 * PRIORITY ACCOUNTS (separate module: its own tabs and actions; reads the
 * Opportunities tab only to confirm that a linked funnel opportunity exists)
 * ========================================================================= */
var PA_ACC = 'PriorityAccounts', PA_MEET = 'PA_Meetings', PA_IDEA = 'PA_Opps';
var PA_ACC_COLS = ['id', 'account', 'logoId', 'tier', 'vertical', 'circle', 'potential', 'sites', 'csm', 'zh', 'pam', 'contactName', 'contactNo', 'email',
  'incumbent', 'contractEnd', 'decisionMaker', 'status', 'nextMeetingDate', 'notes', 'createdBy', 'createdAt', 'updatedBy', 'updatedAt'];
var PA_MEET_COLS = ['id', 'accountId', 'date', 'attendees', 'notes', 'nextStep', 'nextDate', 'createdBy', 'createdAt', 'updatedBy', 'updatedAt'];
var PA_IDEA_COLS = ['id', 'accountId', 'title', 'description', 'estValue', 'status', 'identifiedDate', 'funnelOppId', 'notes', 'createdBy', 'createdAt', 'updatedBy', 'updatedAt'];
var PA_KINDS = {
  account: { sheet: PA_ACC, cols: PA_ACC_COLS, num: ['potential', 'sites'], date: ['contractEnd', 'nextMeetingDate'], prefix: 'PA-', req: ['account', 'pam'], label: 'Priority account' },
  meeting: { sheet: PA_MEET, cols: PA_MEET_COLS, num: [], date: ['date', 'nextDate'], prefix: 'MT-', req: ['accountId', 'date'], label: 'Meeting' },
  idea:    { sheet: PA_IDEA, cols: PA_IDEA_COLS, num: ['estValue'], date: ['identifiedDate'], prefix: 'IO-', req: ['accountId', 'title'], label: 'Identified opportunity' }
};
var PA_TIERS = ['A', 'B', 'C'], PA_ACC_STATUS = ['Active', 'On hold'], PA_IDEA_STATUS = ['Identified', 'Qualified', 'Dropped'];

function ensurePA_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(PA_KINDS).forEach(function (k) {
    var c = PA_KINDS[k];
    ensureSheet_(ss, c.sheet, c.cols);
    ensureColumns_(c.sheet, c.cols);
    fmtText_(ss.getSheetByName(c.sheet), c.cols, ['id', 'accountId', 'funnelOppId', 'createdAt', 'updatedAt'].concat(c.date));
  });
}
function paLoad_() {
  ensurePA_();
  return {
    accounts: readTyped_(PA_ACC, PA_ACC_COLS, PA_KINDS.account.num, PA_KINDS.account.date),
    meetings: readTyped_(PA_MEET, PA_MEET_COLS, [], PA_KINDS.meeting.date),
    ideas: readTyped_(PA_IDEA, PA_IDEA_COLS, PA_KINDS.idea.num, PA_KINDS.idea.date)
  };
}
function paSave_(sess, kind, rec) {
  var c = PA_KINDS[kind]; if (!c) throw fail_('Unknown record type.');
  ensurePA_();
  rec = cleanRecord_(rec, c.cols, c.num, c.date);
  c.req.forEach(function (k) { if (rec[k] === '' || rec[k] === null || rec[k] === undefined) throw fail_('Missing required field: ' + k); });
  if (kind === 'account') {
    if (rec.tier && PA_TIERS.indexOf(rec.tier) < 0) throw fail_('Tier must be A, B or C.');
    if (rec.status && PA_ACC_STATUS.indexOf(rec.status) < 0) throw fail_('Status must be Active or On hold.');
    if (rec.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(rec.email)) throw fail_('Email address is not valid.');
    if (!rec.status) rec.status = 'Active';
    ['potential', 'sites'].forEach(function (k) { if (rec[k] !== '' && Number(rec[k]) < 0) throw fail_(k + ' cannot be negative.'); });
  } else if (!findRow_(sheet_(PA_ACC), PA_ACC_COLS, 'id', rec.accountId)) throw fail_('Priority account ' + rec.accountId + ' no longer exists.');
  if (kind === 'idea') {
    if (rec.status && PA_IDEA_STATUS.indexOf(rec.status) < 0) throw fail_('Status must be Identified, Qualified or Dropped.');
    if (rec.estValue !== '' && Number(rec.estValue) < 0) throw fail_('Estimated value cannot be negative.');
    if (!rec.identifiedDate) rec.identifiedDate = todayStr_();
  }
  var sh = sheet_(c.sheet), now = new Date().toISOString();
  var existing = rec.id ? findRow_(sh, c.cols, 'id', rec.id) : null;
  if (rec.id && !existing) throw fail_(c.label + ' ' + rec.id + ' no longer exists.');
  if (!existing) {
    if (kind === 'idea') { rec.funnelOppId = ''; if (rec.status === 'Qualified') rec.status = 'Identified'; if (!rec.status) rec.status = 'Identified'; }
    rec.id = nextId_(sh, c.cols, 'id', c.prefix, 4);
    rec.createdBy = sess.u; rec.createdAt = now; rec.updatedBy = sess.u; rec.updatedAt = now;
    sh.appendRow(toRow_(c.cols, rec));
    audit_(sess, 'create', c.label, rec.id, rec.account || rec.title || rec.date || '');
    return typed_(rec, c.num);
  }
  if (normStamp_(existing.obj.updatedAt) !== String(req_(rec, '_expectUpdatedAt', normStamp_(existing.obj.updatedAt)))) throw fail_('This record was changed by someone else. Reload and try again.', 'CONFLICT');
  if (kind === 'idea') {                                   // the link to the funnel is server-controlled
    rec.funnelOppId = existing.obj.funnelOppId || '';
    if (rec.funnelOppId) rec.status = 'Qualified';
    else if (rec.status === 'Qualified') throw fail_('Use "Qualify and add to funnel" to qualify an opportunity.');
    if (rec.accountId !== existing.obj.accountId) rec.accountId = existing.obj.accountId;
  }
  if (kind === 'meeting' && rec.accountId !== existing.obj.accountId) rec.accountId = existing.obj.accountId;
  rec.createdBy = existing.obj.createdBy; rec.createdAt = normStamp_(existing.obj.createdAt); rec.updatedBy = sess.u; rec.updatedAt = now;
  sh.getRange(existing.rowNum, 1, 1, c.cols.length).setValues([toRow_(c.cols, rec)]);
  audit_(sess, 'update', c.label, rec.id, rec.account || rec.title || rec.date || '');
  return typed_(rec, c.num);
}
function paDeleteRows_(sheetName, cols, key, value) {
  var sh = sheet_(sheetName), rows = readRows_(sh, cols), n = 0;
  for (var i = rows.length - 1; i >= 0; i--) if (String(rows[i][key]) === String(value)) { sh.deleteRow(rows[i]._row); n++; }
  return n;
}
function paDelete_(sess, kind, id) {
  var c = PA_KINDS[kind]; if (!c) throw fail_('Unknown record type.');
  ensurePA_();
  var hit = findRow_(sheet_(c.sheet), c.cols, 'id', id);
  if (!hit) throw fail_(c.label + ' ' + id + ' not found.');
  var removed = 0;
  if (kind === 'account') removed = paDeleteRows_(PA_MEET, PA_MEET_COLS, 'accountId', id) + paDeleteRows_(PA_IDEA, PA_IDEA_COLS, 'accountId', id);
  sheet_(c.sheet).deleteRow(hit.rowNum);
  audit_(sess, 'delete', c.label, id, (hit.obj.account || hit.obj.title || '') + (removed ? ' (+' + removed + ' meetings/opps)' : ''));
  return { id: id, removed: removed };
}
/** Marks an identified opportunity as Qualified and links it to the funnel opportunity created from it. */
function paLink_(sess, ideaId, oppId) {
  ensurePA_();
  var sh = sheet_(PA_IDEA), hit = findRow_(sh, PA_IDEA_COLS, 'id', ideaId);
  if (!hit) throw fail_('Identified opportunity ' + ideaId + ' not found.');
  if (hit.obj.funnelOppId) throw fail_(ideaId + ' is already linked to ' + hit.obj.funnelOppId + '.');
  if (!findRow_(sheet_(SHEETS.OPP), OPP_COLS, 'id', oppId)) throw fail_('Opportunity ' + oppId + ' not found.');
  var rec = hit.obj, now = new Date().toISOString();
  rec.funnelOppId = oppId; rec.status = 'Qualified'; rec.updatedBy = sess.u; rec.updatedAt = now;
  sh.getRange(hit.rowNum, 1, 1, PA_IDEA_COLS.length).setValues([toRow_(PA_IDEA_COLS, rec)]);
  audit_(sess, 'update', 'Identified opportunity', ideaId, 'Qualified, added to funnel as ' + oppId);
  var out = typed_(rec, PA_KINDS.idea.num); out.identifiedDate = normDate_(out.identifiedDate); out.createdAt = normStamp_(out.createdAt); out.updatedAt = now;
  return out;
}

/* =========================================================================
 * AUDIT
 * ========================================================================= */
function audit_(sess, action, entity, id, detail) {
  try {
    sheet_(SHEETS.AUDIT).appendRow([new Date().toISOString(), sess.u || '', action, entity, id, detail || '']);
  } catch (e) { /* never block a save because logging failed */ }
}
function readAudit_() {
  var rows = readRows_(sheet_(SHEETS.AUDIT), ['timestamp', 'user', 'action', 'entity', 'id', 'detail']);
  return rows.slice(-300).reverse();
}

/* =========================================================================
 * LOW-LEVEL HELPERS
 * ========================================================================= */
function fail_(msg, code) { return { userMessage: msg, code: code }; }
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function isTrue_(v) { return v === true || String(v).toLowerCase() === 'true'; }

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw fail_('Server busy, please retry.');
  try { return fn(); } finally { lock.releaseLock(); }
}

function sheet_(name) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw fail_('Sheet "' + name + '" is missing. Run setup() first.');
  return sh;
}

function ensureSheet_(ss, name, headers) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers])
      .setFontWeight('bold').setBackground('#0f2742').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  return sh;
}
/** Adds any column keys missing from row 1 (e.g. after an upgrade) to the right of the existing ones. */
function ensureColumns_(name, cols) {
  var sh = sheet_(name);
  var width = Math.max(sh.getLastColumn(), 1);
  var header = sh.getRange(1, 1, 1, width).getValues()[0].map(String);
  var missing = cols.filter(function (k) { return header.indexOf(k) < 0; });
  if (!missing.length) return;
  var start = header.filter(function (x) { return x !== ''; }).length + 1;
  sh.getRange(1, start, 1, missing.length).setValues([missing]).setFontWeight('bold').setBackground('#0f2742').setFontColor('#ffffff');
}
function fmtText_(sh, cols, keys) {
  keys.forEach(function (k) {
    var c = cols.indexOf(k) + 1;
    if (c > 0) sh.getRange(2, c, Math.max(sh.getMaxRows() - 1, 1), 1).setNumberFormat('@');
  });
}

/** Reads all data rows of a sheet into objects keyed by the header row. */
function readRows_(sh, cols) {
  var last = sh.getLastRow();
  if (last < 2) return [];
  var width = sh.getLastColumn();
  var values = sh.getRange(1, 1, last, width).getValues();
  var header = values[0].map(String);
  var idx = {};
  cols.forEach(function (k) { idx[k] = header.indexOf(k); });
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    var empty = row.every(function (c) { return c === '' || c === null; });
    if (empty) continue;
    var o = { _row: i + 1 };
    cols.forEach(function (k) { o[k] = idx[k] < 0 ? '' : row[idx[k]]; });
    out.push(o);
  }
  return out;
}

function readTyped_(sheetName, cols, numKeys, dateKeys) {
  return readRows_(sheet_(sheetName), cols).map(function (r) {
    dateKeys.forEach(function (k) { r[k] = normDate_(r[k]); });
    r.createdAt = normStamp_(r.createdAt); r.updatedAt = normStamp_(r.updatedAt);
    return typed_(r, numKeys);
  });
}
function typed_(r, numKeys) {
  var o = {};
  Object.keys(r).forEach(function (k) {
    if (k.charAt(0) === '_') return;
    var v = r[k];
    if (numKeys.indexOf(k) >= 0) o[k] = (v === '' || v === null || v === undefined || isNaN(Number(v))) ? '' : Number(v);
    else o[k] = (v === null || v === undefined) ? '' : v;
  });
  return o;
}
function normDate_(v) {
  if (v === '' || v === null || v === undefined) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  var s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  var d = new Date(s);
  return isNaN(d.getTime()) ? '' : Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd');
}
function normStamp_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return v.toISOString();
  return v === null || v === undefined ? '' : String(v);
}

/** Whitelist columns, coerce types, trim strings. Unknown/meta fields are dropped. */
function cleanRecord_(raw, cols, numKeys, dateKeys) {
  raw = raw || {};
  var out = {};
  cols.forEach(function (k) {
    var v = raw[k];
    if (v === undefined || v === null) v = '';
    if (numKeys.indexOf(k) >= 0) {
      out[k] = (v === '' || isNaN(Number(v))) ? '' : Number(v);
    } else if (dateKeys.indexOf(k) >= 0) {
      v = String(v).trim();
      if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw fail_(k + ' must be a valid date (YYYY-MM-DD).');
      out[k] = v;
    } else {
      v = String(v).trim();
      if (v.length > 2000) throw fail_(k + ' is too long.');
      // Neutralise spreadsheet formula injection for text fields.
      if (/^[=+@]/.test(v) || (/^-/.test(v) && isNaN(Number(v)))) v = "'" + v;
      out[k] = v;
    }
  });
  out._expectUpdatedAt = raw._expectUpdatedAt;
  return out;
}

function toRow_(cols, rec) {
  return cols.map(function (k) { return rec[k] === undefined ? '' : rec[k]; });
}

function findRow_(sh, cols, key, value) {
  var rows = readRows_(sh, cols);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][key]) === String(value)) return { obj: rows[i], rowNum: rows[i]._row };
  }
  return null;
}
function maxIdNum_(sh, cols, key, prefix) {
  var max = 0;
  readRows_(sh, cols).forEach(function (r) {
    var s = String(r[key]);
    if (s.indexOf(prefix) === 0) { var n = parseInt(s.slice(prefix.length), 10); if (n > max) max = n; }
  });
  return max;
}
function nextId_(sh, cols, key, prefix, pad) {
  var n = maxIdNum_(sh, cols, key, prefix) + 1;
  return prefix + ('00000000' + n).slice(-pad);
}
