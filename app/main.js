// app/main.js — העלייה, מפת הפעולות והניווט
import { MSG_SAVED, appConfigure, getDeviceId } from '../core/util.js';
import { eraKeys, pendCount, runSave, sbWatch,
         schedulePush } from '../core/sync.js';
import { lsOpen } from '../core/storage.js';
import { MIRROR, mirrorKey, mirrorTables } from '../core/mirror.js';
import { logAwait } from '../core/log.js';
import { bootRun } from '../core/boot-run.js';
import { GAUTH_ACTIONS, gauthClientOpts, gauthGate, gauthHeaders, gauthUser } from '../core/gauth.js';
import { actWire, alertClose, closeAsk, closeModal, comboFocus, comboInput, comboMore, comboPick, dragCancel, dragDown, dragMove, dragUp,
         esc, modalDismiss, shellBare, swApply, swHideUpdate, toast } from '../core/ui.js';
import { KV_TABLE, MSG_CHANGE_NOT_SAVED, PUSH_TABLES, SL_NEVER_MIRROR_SETTINGS, MSG_STUDENT_ADDED, MSG_DONOR_ADDED } from './constants.js';
import { S, shell } from './state.js';
import { icon } from './icons.js';
import { stepAgain, stepBack, stepGo, stepNext, stepsClose } from './steps.js';
import { _slPushOf, ensureSystemMethods, PER, slApplyMirror, slHandledToggle, slKeyOf, slLocalWrite, slLookups, slSanitizeRows, slSendRows, syncAll } from './domain.js';
import { snapSharePart } from '../core/snap.js';
import { motionFill } from './motion.js';
import { dashFold, discShare, openDiscList, openKpiInfo, dashNextYear, dashNotesInput, dashNotesSave, dashNotesToggle, dashPrevYear, renderDash,
         screenDashHTML } from './screens/dash.js';
import { addListItem, deleteListItem, openListAdd, renderSettingsLists, renderSettingsPanel, saveDefaultTuition,
         screenSettingsHTML, toggleAcc } from './screens/settings.js';
import { scShare, deleteStudent, doYearTransition, openAddDonor, saveNewDonor, openAddStudent, openStudentsManage, openYearTransition,
         renderScAnnual, renderStudentPanel,
         openStudentEdit, saveNewStudent, saveStudentSettings, scClsChanged, screenStudentHTML, studentArchiveToggle,
         studentBack, studentOpen, studentSearch, tpAddRow, tpRemoveRow } from './screens/student.js';
import { txnArchGo, txnArchOpen, txnEditClose, deleteTxn, openTxnEdit, renderTxnLog, payOpen, payPick, saveTxnEdit, screenTxnHTML, txnLogLess, txnLogMore, txnMethodPick } from './screens/txn.js';

// ── החיווט ──
// החיווט נמסר בשומרי קריאה — ה-CFG מוגדרים בהמשך, והשומר קורא אותם בזמן הקריאה ולא בזמן המסירה.
appConfigure({
  get LOG_CFG() { return LOG_CFG; },
  get DEV_CFG() { return DEV_CFG; },
  get DOM_ACTIONS() { return DOM_ACTIONS; },
  get GAUTH_CFG() { return GAUTH_CFG; },
  get NOTIFY_CFG() { return NOTIFY_CFG; },
  get ERA_CFG() { return ERA_CFG; },
  get LOOKUP_CFG() { return LOOKUP_CFG; },
  get LS_CFG() { return LS_CFG; },
  get MIRROR_CFG() { return MIRROR_CFG; },
  get PEND_CFG() { return PEND_CFG; },
  get PL_CFG() { return PL_CFG; },
  get PUSH_CFG() { return PUSH_CFG; },
  get RTY_CFG() { return RTY_CFG; },
  get saveRefresh() { return saveRefresh; }
});

// הכניסה עם Google (core/gauth.js) — הלקוח של האפליקציה; וההתראות (core/push.js) — המשתמש מזוהה מול השער באסימון הסשן
var GAUTH_CFG = {
  sb: function () { return S.SB; },
  // כרטיס החשבון — בצורת שאר הכרטיסים של המסך
  card: function (title, inner) { return '<div class="card ga-card"><div class="card-hdr"><h3>' + esc(title) + '</h3></div><div class="card-body">' + inner + '</div></div>'; }
};
var NOTIFY_CFG = {
  auth: async function () { return { headers: await gauthHeaders() }; },
  user: function () { return gauthUser(); }
};

// הרשימות לסידור — השורות והכתיבה של שכר הלימוד, והסידור בליבה; הכתיבה המקומית כבר דורכת את הדחיפה.
var LOOKUP_CFG = {
  rows:   function (kind) { return slLookups(kind); },
  put:    function (row) { slLocalWrite('sl_lookups', row); },
  after:  function () { schedulePush(); },
  render: function () { refreshUI(); }
};

// tables היא פונקציה ולא מערך — PUSH_TABLES מוצהר אחרי הבלוק, וקריאה כאן הייתה מקבלת undefined
var MIRROR_CFG = {
  prefix: self.APP.prefix + 'mirror_',
  tables: function () { return PUSH_TABLES.slice(); },
  // ריק ומוצהר — שדה חסר נקרא «לא נשאל», וריק נקרא «נמדד ואין».
  noPush: [],
  empty:  function () { return []; },
  clean:  function (t, rows) { return slSanitizeRows(t, rows); },
  fail:   function (where, e) { console.error('[mirror] ' + where, e); },
  // הזיכרון נבנה מהמראה לפני כל מנגנון שדוחף — העותק המקומי לפני כל נגיעה ברשת.
  loaded: function () { slApplyMirror(); },
};

var LS_CFG = {
  // cachePrefix נגזר משם האפליקציה שבתצורה ולא מקידומת האחסון — שם אחסון שישתנה היה מחזיר רשימה ריקה, והבאנר היה חוזר בכל טעינה.
  cachePrefix: self.APP.id + '-',
  logKey: 'sl_ls_log',
  // חובה בתחילית האפליקציה — ה-origin משותף, וסימן בלי תחילית נדרס בכל דחייה.
  dismissKey: 'sl_sw_dismissed',
  // מפתח שאינו במרשם נמחק בעלייה.
  keys: function () {
    return [LS_CFG.logKey, LS_CFG.dismissKey, DEV_CFG.key, PEND_CFG.key,
            LOG_CFG.logQueueKey]
      .concat(eraKeys(), mirrorTables().map(mirrorKey));
  }
};

var LOG_CFG = {
  client: function () { return S.SB; },
  logQueueKey: 'sl_log_queue',
  device: function () { try { return getDeviceId(); } catch (e) { return null; } },
  // אין כניסה ולכן אין שם משתמש — המכשיר הוא הזהות היחידה, ושדה מומצא היה עדות שאיש לא מסר.
  user: function () { return null; }
};

var PEND_CFG = {
  key: 'sl_pending',
  // סימון שקידומתו אינה כאן יורד בעלייה — אין לו כותב ואין שורה שתידחף ותוריד אותו
  marks: function () { return PUSH_TABLES.map(function (t) { return _slPushOf(t).pk; }); },
  // בתום ההחזקה, תגית ממתין שנותרה צריכה להיכנס לשורות שכבר צוירו בלעדיה
  // renderScAnnual אינה מאפסת את שדות העריכה של הכרטיס; כל מצייר עטוף לחוד, וכשל באחד אינו מפיל את השאר
  redraw: function () {
    try { renderTxnLog(); } catch (e) { }
    try { renderScAnnual(); } catch (e) { }
    try { renderSettingsLists(); } catch (e) { }
  }
};

// הריקון הוא syncAll עצמה — אין ליצור פונקציית דחיפה נפרדת: דחיפה בלי משיכה שקדמה לה מחזירה לחיים שורה שנמחקה במכשיר אחר
var RTY_CFG = {
  flush:   function () { return syncAll(); },
  pending: function () { try { return pendCount() > 0; } catch (e) { return false; } },
};

// שורת החותמת מוחרגת מהמראה ב-slStripMeta — דחיפת-מצב שלה הייתה מחזירה לענן חותמת ישנה
// ok() אינו נוגע ב-_slLastPullOk — היא חותמת המשיכה המלאה, ו-ok() נקראת גם בבדיקה שלא משכה
var PL_CFG = {
  every:  3000,
  // אין כניסה — הבדיקה המחזורית פעילה כל עוד הלשונית גלויה, ותנאי של משתמש מחובר לא היה מתקיים כאן לעולם.
  active: function () { return document.visibilityState !== 'hidden'; },
  seen:   function () { return S._slSeenTs; },
  note:   function (ts) { S._slSeenTs = ts; },
  ok:     function () { S._slLastSeenOk = Date.now(); },
  pull:   function () { return syncAll(); },
  client: function () { return S.SB; },
  table:  function () { return KV_TABLE; },
};

var PUSH_CFG = {
  tables: PUSH_TABLES,
  chunk:  500,
  delay:  400,
  rows:   function (t, ctx) {
    if (!ctx || !ctx[t]) return null;
    return MIRROR[t] || [];
  },
  key:    function (t, row) { var c = _slPushOf(t); return c.pk + slKeyOf(t, row); },
  send:   function (t, rows) { return slSendRows(t, rows); },
  run:    function () { syncAll(); },
};

var ERA_CFG = {
  prefix: self.APP.prefix,
  client: function () { return S.SB; },
  table:  function () { return KV_TABLE; },
  refresh: function () { return syncAll(); },
  log:    function (action, entries) { return logAwait(action, entries); }
};

var DEV_CFG = { key: 'sl_device_id' };

document.title = self.APP.name;

// mountView() מציירת את המסכים לפני כל קוד שמחפש אלמנט בתוכם — אין להזיז את הקריאה אליה מטה
function mountView() {
  var v = document.getElementById('view');
  if (!v) { console.error('[ui] אין מיכל תוכן — #view'); return; }
  v.innerHTML = '<div id="app" class="app">' + screenDashHTML() + screenTxnHTML() +
    screenStudentHTML() + screenSettingsHTML() + '</div>';
}

mountView();

// הלקוח — עם הסשן של האפליקציה (core/gauth.js), לפני הכניסה ולפני הסנכרון
S.SB = sbWatch(supabase.createClient(self.APP.supabase.url,self.APP.supabase.key,gauthClientOpts()));

// אין להמתין כאן לרשת — הכתיבה כבר במראה ובתור, והסנכרון מרנדר שוב כשהוא מביא משהו חדש.
// מסך ההגדרות מרונדר רק כשהפאנל פעיל — אחרת כל סנכרון בונה רשימות שאיש אינו רואה.
function saveRefresh(){ refreshUI(); }

function refreshUI(){navHead();renderDash();renderTxnLog();renderStudentPanel();
  var sp=document.getElementById('panel-settings');
  if(sp&&sp.classList.contains('active'))renderSettingsLists();}

// ── העברת מזהה ל-DOM ──
// data-id הוא תמיד מחרוזת — ההשוואות עוברות ב-String(key), ואין להחליפן ב-=== על מספר.
var DOM_ACTIONS = {
  'combo-pick':          function (el) { return comboPick(el); },
  'combo-more':          function (el) { return comboMore(el); },
  'sw-apply':            function (el) { swApply(el); },
  'sw-dismiss':          function () { swHideUpdate(); },
  // התראות התשתית נבנות ב-JS — לכן הן מנותבות במפה ולא במאזין ישיר על הכפתור.
  'alert-close':         function (el) { alertClose(el); },
  'txn-del':     function (el) { deleteTxn(el.getAttribute('data-id')); },
  'method-pick':           function (el) { txnMethodPick(el); },
  'txn-edit':    function (el) { openTxnEdit(el.getAttribute('data-id')); },
  'txn-edit-save': function (el) { saveTxnEdit(el.getAttribute('data-id')); },
  'txn-edit-close':        function () { txnEditClose(); },
  'txn-arch':              function () { txnArchOpen(); },
  'txn-arch-prev':         function () { txnArchGo(-1); },
  'txn-arch-next':         function () { txnArchGo(1); },
  'txn-log-more':          function () { txnLogMore(); },
  'txn-log-less':          function () { txnLogLess(); },
  'student-del': function () { deleteStudent(); },
  'list-del':    function (el) { deleteListItem(el.getAttribute('data-id')); },
  'modal-close':  function () { modalDismiss(); },
  'ask-no':       function () { closeAsk(false); },
  'ask-yes':      function () { closeAsk(true); },
  'student-add':  function () { return runSave(saveNewStudent, MSG_STUDENT_ADDED); },
  'donor-add':    function () { return runSave(saveNewDonor, MSG_DONOR_ADDED); },
  'show-panel':   function (el) { showPanel(el.getAttribute('data-panel'), el); },
  'acc-toggle':   function (el) { toggleAcc(el.getAttribute('data-acc')); },
  'list-add':     function (el) { openListAdd(el.getAttribute('data-list')); },
  'list-save':    function (el) { return runSave(function () { return addListItem(el.getAttribute('data-list')); }, 'נוסף'); },
  // שנה וחודש מומרים למספר כאן — הם נכנסים לחישוב טווח ולא להשוואת מפתח.
  'kpi-info':                function (el) { openKpiInfo(el.dataset.k); },
  'disc-list':               function () { openDiscList(); },
  'disc-share':              function () { discShare(); },
  'sc-share':                function () { scShare(); },
  'sc-edit':                 function () { openStudentEdit(); },
  'snap-part':               function (el) { snapSharePart(el); },
  'dash-prev-year':          function () { dashPrevYear(); },
  'dash-next-year':          function () { dashNextYear(); },
  'student-open':            function (el) { studentOpen(el.getAttribute('data-id')); },
  'sc-back':                 function () { studentBack(); },
  'sc-archive':              function () { studentArchiveToggle(); },
  'sc-manage':               function () { openStudentsManage(); },
  'year-open':               function () { openYearTransition(); },
  'year-go':                 function () { closeModal(); doYearTransition(); },
  'handled-toggle':          function (el) {
    if (!slHandledToggle(el.getAttribute('data-id'))) { toast(MSG_CHANGE_NOT_SAVED, 5000, 'bad'); return; }
    refreshUI();
  },
  'per-add':                 function (el) { PER.addRow(el); },
  'per-remove':              function (el) { PER.removeRow(el); },
  'tp-add':                  function (el) { tpAddRow(el); },
  'tp-remove':               function (el) { tpRemoveRow(el); },
  'student-open-add':        function () { openAddStudent(); },
  'dash-fold':               function () { dashFold(); },
  'dash-notes-open':         function () { dashNotesToggle(); },
  'donor-open-add':          function () { openAddDonor(); },
  'student-settings-save':   function () { return runSave(saveStudentSettings, MSG_SAVED); },
  'pay-new':                 function () { payOpen(); },
  'pay-st':                  function (el) { payPick(el); },
  'step-next':               function () { return stepNext(); },
  'step-back':               function () { stepBack(); },
  'step-go':                 function (el) { stepGo(el); },
  'step-again':              function () { stepAgain(); },
  'step-close':              function () { stepsClose(); },
  'tuition-save':            function (el) { return runSave(function () { return saveDefaultTuition(el); }); },
};

Object.assign(DOM_ACTIONS, GAUTH_ACTIONS);
actWire(DOM_ACTIONS);

// הלשוניות במעטפת הסטטית — האייקון נכנס מכאן, כי index.html אינו נושא את הסט.
document.querySelectorAll('.tab-btn[data-panel] .ti').forEach(function (el) {
  el.innerHTML = icon(el.parentElement.getAttribute('data-panel'));
});


document.addEventListener('input', function (e) {
  if (comboInput(e)) return;
  var el = e.target;
  if (el && el.dataset && el.dataset.inp === 'sc-q') studentSearch(el.value);
  if (el && el.dataset && el.dataset.inp === 'dash-notes') dashNotesInput();
});

// שכר ברירת המחדל שבהגדרות — נתון קיים, נשמר מיד ביציאה מהשדה («שמירה אוטומטית — נתון קיים» בטבלה).
document.addEventListener('change', function (e) {
  var el = e.target;
  if (el && el.dataset && el.dataset.chg === 'sc-cls') scClsChanged();
  if (el && el.dataset && el.dataset.chg === 'dash-notes') dashNotesSave();
  if (el && el.dataset && el.dataset.chg === 'tuition') DOM_ACTIONS['tuition-save'](el);
});

// focus אינו עולה בעץ — ולכן focusin.
document.addEventListener('focusin', comboFocus);

// הגרירה לסידור במנגנון שבליבה.
document.addEventListener('pointerdown', dragDown);
document.addEventListener('pointermove', dragMove);
document.addEventListener('pointerup', dragUp);
document.addEventListener('pointercancel', dragCancel);

function showPanel(key,btn){
  // חלון הכרטיס יושב מעל כל המסכים — מעבר למסך אחר סוגר אותו
  if(key!=='student'&&document.getElementById('sc-win'))studentBack();
  document.querySelectorAll('.panel').forEach(function(p){p.classList.remove('active');});
  document.querySelectorAll('.tab-btn').forEach(function(b){b.classList.remove('active');});
  document.getElementById('panel-'+key).classList.add('active');
  if(btn)btn.classList.add('active');
  navHead();
  window.scrollTo(0,0);
  if(key==='settings')renderSettingsPanel();
}

// כותרת המסך בשתי שורות — שנת הלימודים והחודש קטן מעל, ושם המסך גדול; השם נקרא מהלשונית הפעילה ואינו מוקלד פעמיים.
function navHead(){
  var h=document.getElementById('nav-title');
  var tab=document.querySelector('.tab-btn.active .tl');
  if(h&&tab)h.textContent=tab.textContent;
}

// ── עליית האפליקציה ──
// כל הפעלות המודולים המשותפים יושבות כאן — הפעלה שתלויה במסלול אחר, כמו משיכה שהצליחה, נכבית בשקט כשהמסלול אינו רץ.
// אין await syncAll() חוסם — בלי רשת הוא תוקע את המסך, וברשת איטית משאיר ספינר במקום נתונים שכבר על הדיסק.
function slBoot(){
  shell.refreshUI = refreshUI;
  // הזיכרון נבנה מהמראה (MIRROR_CFG.loaded) לפני כל מנגנון שדוחף, והמסך הראשון מצויר ממנו לפני הרשת.
  bootRun();
  shellBare(false);
  slApplyMirror();
  refreshUI();
  motionFill();
  syncAll().then(function(){ ensureSystemMethods(); });
}

// האחסון נפתח לפני כל קריאה ממנו — אחרי שה-CFG הוגדרו, כי המרשם קורא אותם.
// העלייה בקריאה ולא ב-DOMContentLoaded — האירוע אינו ממתין ל-await שבראש המודול, ומאזין שנרשם אחריו אינו נקרא.
await lsOpen();
window.bootOk();
// הכניסה — מסך הכניסה מעל הכל, עד שנכנס משתמש מהרשימה; והסנכרון רק אחריה
await gauthGate();
slBoot();
