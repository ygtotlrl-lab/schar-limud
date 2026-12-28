// app/domain.js — הסנכרון, הכתיבה המקומית, החישוב והתאריכים
import { DAY_MONTHS, dayNoon, dayToday, isNetErr,
         kvParse, sortCompare } from '../core/util.js';
import { PL_STAMP_KEY, _rowsPaged, ctxEpoch, ctxStale, idEq, mergeCore,
         newClientId, pendAll, pendClearMany, pendFailed, pendHas, pendMark, pendMarkMany,
         pendTag, pullStale, pushDirty, rtyNote, schedulePush, tombInherit } from '../core/sync.js';
import { MIRROR, mirrorSave } from '../core/mirror.js';
import { logAction } from '../core/log.js';
import { hebYearLabelFull } from '../core/hebrew.js';
import { esc, pullRender, toast } from '../core/ui.js';
import { periodsEngine } from '../core/periods.js';
import { CLS_CYCLE_ADD, CLS_LIST, CLS_NAME, CLS_NO_CYCLE, CLS_NO_TUITION, CLS_TUITION_KEY, CREDIT_METHOD, CREDIT_METHOD_OLD, DEBT_METHOD, DEBT_METHOD_OLD, KV_TABLE, LK_METHOD, MSG_END_BEFORE_START,
         MSG_PERIOD_NONE, MSG_PERIOD_OPEN_LAST, MSG_PERIOD_OVERLAP, SL_NEVER_MIRROR_SETTINGS,
         YEAR_MONTHS } from './constants.js';
import { S, shell } from './state.js';
import { icon } from './icons.js';
import { stIcon } from '../core/icons.js';

// התחילית נקראת בזמן ריצה ולא בהצהרה — הקבועים מוגדרים בהמשך הדף
function _slPushOf(t) {
  return { sl_students:     { pk: PK_STU },
           sl_transactions: { pk: PK_TXN },
           [KV_TABLE]:      { pk: PK_SET },
           sl_lookups:      { pk: PK_LK } }[t];
}

// ── חיבור למודול הסימון ──
// הסימון מכסה גם תשובה שאבדה ברשת — הוא נשאר עד שמשיכה מוצלחת תראה את ה-client_id בענן
// מחיקה אינה מפתח נפרד — היא כתיבה של deleted=true על אותה רשומה
var PK_TXN = 'txn:', PK_STU = 'student:', PK_SET = 'setting:', PK_LK = 'lookup:';

function pendTxnKey(row) { return PK_TXN + row.client_id; }

function pendStuKey(row) { return PK_STU + row.client_id; }

// כשל רשת אינו ראיה — הסימון נשאר; כשל סמכותי מוריד אותו, אחרת הוא נתקע לנצח ומזייף את התרעת 24 השעות
function pendResolveErr(pk, e) { if (!isNetErr(e)) pendFailed(pk); }

// נקרא רק אחרי משיכה מוצלחת — ממתין הוא רשומה מקומית חדשה מזו שבענן או שאין לה מקבילה, ולכן כשל רשת לעולם אינו מוריד סימון
// pendMark אינו דורס חותמת קיימת — שעון 24 השעות מונה מהכתיבה הראשונה שלא אושרה
// רשומה שנכתבה אחרי t0 לא נבדקה מול הענן, ולכן הסימון שלה נשאר
function pendSyncScan(keepKeys, t0) {
  var want = {};
  (keepKeys || []).forEach(function (k) { want[k] = 1; });
  pendMarkMany(Object.keys(want));
  var m = pendAll(), gone = [];
  Object.keys(m).forEach(function (k) { if (!want[k] && m[k] < t0) gone.push(k); });
  pendClearMany(gone);
}

function pendTxnTag(t) { return t ? pendTag(pendTxnKey(t)) : ''; }

function pendStuTag(st) { return st ? pendTag(pendStuKey(st)) : ''; }

function pendLkTag(i) { return (i && i.client_id) ? pendTag(PK_LK + i.client_id) : ''; }

// ── עבודה אופליין ──
// המכשיר חותם updated_at בעצמו — חותמת שרת היא זמן ההגעה, והמיזוג היה מעדיף את מי שהגיע ראשון על פני מי שערך אחרון
// רשימת היתר ולא איסור — עמודה חדשה אינה עולה עד שמישהו הכריז עליה
var SL_COLS = {
  sl_transactions: ['client_id','student_client_id','txn_date','amount','payment_method','note','deleted','deleted_at','deleted_by','updated_at'],
  sl_students:     ['client_id','name','card_settings','periods','handled','cls','cycle','deleted','deleted_at','deleted_by','updated_at'],
  [KV_TABLE]:      ['client_id','key','value','updated_at'],
  sl_lookups:      ['client_id','kind','label','sort','deleted','deleted_at','deleted_by','updated_at']
};

// sl_settings ממופתחת לפי key — שני מכשירים מגיעים לאותו key באופן עצמאי, ומיפתוח לפי client_id היה יוצר שני ערכים לאותה הגדרה
function slKeyOf(t, r) {
  var k = r ? r[t === KV_TABLE ? 'key' : 'client_id'] : null;
  return (k == null || k === '') ? '' : String(k);
}

// שער הדיסק — נקודת האכיפה השלישית של הסרת הסודות, כדי שגם נתיב כתיבה חדש לא ידליף סוד לדיסק
function slSanitizeRows(t, rows) {
  if (t === KV_TABLE) return slStripMeta(rows);
  return Array.isArray(rows) ? rows : [];
}

// ── סודות ──

function slIsSecretSetting(k) { return SL_NEVER_MIRROR_SETTINGS.indexOf(String(k == null ? '' : k)) >= 0; }

function slStripSecrets(rows) {
  return (Array.isArray(rows) ? rows : []).filter(function (r) { return !(r && slIsSecretSetting(r.key)); });
}

// שורת החותמת אינה הגדרה — במראה היא הייתה נדחפת חזרה ומשתיקה שינוי שמכשיר אחר הרגע דחף
function slStripMeta(rows) {
  return slStripSecrets(rows).filter(function (r) { return !(r && String(r.key) === PL_STAMP_KEY); });
}

// ── המיון ──
// תלמידים — לפי השם, בסדר הא״ב.
function slSortStudents(list) {
  return list.slice().sort(function (a, b) { return sortCompare(a.name || '', b.name || ''); });
}

// תנועות — לפי התאריך, והיציבות שומרת את סדר הקלט בשוויון; desc — החדשה ראשונה.
function slSortTxns(list, desc) {
  var dir = desc ? -1 : 1;
  return list.slice().sort(function (a, b) {
    var x = String(a.txn_date || ''), y = String(b.txn_date || '');
    return (x < y ? -1 : x > y ? 1 : 0) * dir;
  });
}

// תנועות לפי הרישום — האחרונה שנרשמה ראשונה; מה שנרשם בבת אחת (אותה חותמת) — לפי שם התלמיד, א״ב, ולאותו תלמיד — לפי התאריך.
// שורה שטרם עלתה לענן אין לה created_at — היא החדשה, לפי חותמת המכשיר.
function slSortTxnsLogged(list) {
  var nm = {};
  S.STUDENTS.forEach(function (s) { nm[s.client_id] = s.name || ''; });
  function at(t) { return t.created_at ? Date.parse(t.created_at) : (+t.updated_at || 0); }
  return list.slice().sort(function (a, b) {
    return (at(b) - at(a)) || sortCompare(nm[a.student_client_id] || '', nm[b.student_client_id] || '') ||
      sortCompare(String(a.txn_date || ''), String(b.txn_date || ''));
  });
}

// פריטי הרשימות — בסדר הגרירה, ובשוויון לפי התווית.
function slSortLookups(list) {
  return list.slice().sort(function (a, b) {
    return ((+a.sort || 0) - (+b.sort || 0)) || sortCompare(a.label || '', b.label || '');
  });
}

// שנות הלימודים — הראשונה ראשונה.
function slSortYears(list) { return list.slice().sort(function (a, b) { return a - b; }); }

// נקודת הסינון היחידה של המחוקים — כל קוראי STUDENTS מקבלים אותו מכאן
function slApplyMirror() {
  S.STUDENTS = slSortStudents((MIRROR.sl_students || []).filter(function (s) { return !s.deleted; }));
  S.TRANSACTIONS = slSortTxns((MIRROR.sl_transactions || []).filter(function (t) { return !t.deleted; }));
  S.SETTINGS = {};
  // הערך בעמודה הוא JSON — קורא שמתייחס אליו כטקסט היה קורא "5" עם הגרשיים ולא כחמש
  (MIRROR[KV_TABLE] || []).forEach(function (r) {
    if (r && !slIsSecretSetting(r.key)) S.SETTINGS[r.key] = kvParse(r.key, r.value).value;
  });
  S.LOOKUPS = {};
  slSortLookups((MIRROR.sl_lookups || []).filter(function (r) { return r && !r.deleted; }))
    .forEach(function (r) { (S.LOOKUPS[r.kind] = S.LOOKUPS[r.kind] || []).push(r); });
}

// פריטי סוג אחד בסדר הגרירה.
function slLookups(kind) { return S.LOOKUPS[kind] || []; }

// מחזירה false כשהכתיבה לאחסון נכשלה — בכסף אסור להציג «נשמר» על כתיבה שלא נכתבה
// ts — חותמת המחיקה, כדי ש-deleted_at יישאר רגע ה-updated_at שלה.
function slLocalWrite(tbl, row, ts) {
  if (!MIRROR[tbl]) { console.error('[mirror] טבלה לא מוכרת:', tbl); return false; }
  // שורת סוד אינה נכתבת מקומית לעולם
  if (tbl === KV_TABLE && slIsSecretSetting(row.key)) { console.error('[mirror] ניסיון לכתוב שורת סוד למראה נחסם'); return false; }
  row.updated_at = (typeof ts === 'number') ? ts : Date.now(); // חותמת המכשיר ולא של השרת
  var k = slKeyOf(tbl, row), arr = MIRROR[tbl], hit = false;
  for (var i = 0; i < arr.length; i++) {
    if (slKeyOf(tbl, arr[i]) === k) { arr[i] = Object.assign({}, arr[i], row); hit = true; break; }
  }
  if (!hit) arr.push(row);
  if (!mirrorSave(tbl)) return false;
  // הסימון בפונקציה שכותבת — מפתח הסימון הוא מפתח המיזוג, ואתר שישכח לסמן לא יעלה לענן לעולם.
  pendMark(_slPushOf(tbl).pk + k);
  slApplyMirror();
  // המשפך היחיד של הכתיבה המקומית — ולכן כאן, ולא בכל קורא, נדרכים הניסיון החוזר והמתזמן; המתזמן מושהה ומאחד, וקריאה כפולה אינה מחזור נוסף
  rtyNote();
  schedulePush();
  return true;
}

// המקום היחיד שאומר מי הבן — בן שיש לו מפתח אב במסד ואינו כאן לא יקבל את מחיקת האב
var PC_CHILDREN = {
  sl_students: [{ t: 'sl_transactions', fk: 'student_client_id', pk: PK_TXN }]
};

// הכתיבה עוברת במראה ולא ב-slLocalWrite — היא חותמת Date.now() על כל שורה ומבטלת את ירושת החותמת
function pcCascadeDelete(table, parent) {
  var kids = PC_CHILDREN[table] || [], pid = parent.client_id, n = 0;
  for (var i = 0; i < kids.length; i++) {
    var k = kids[i], arr = MIRROR[k.t] || [], c = 0;
    for (var j = 0; j < arr.length; j++) {
      if (arr[j].deleted || !idEq(arr[j][k.fk], pid)) continue;
      arr[j] = tombInherit(parent, Object.assign({}, arr[j]));
      pendMark(k.pk + arr[j].client_id);
      c++;
    }
    if (c && !mirrorSave(k.t)) console.error('[mirror] ' + k.t + ' — ירושת המחיקה לא נשמרה');
    n += c;
  }
  // אין כאן דריכה של הניסיון החוזר — כתיבת האב כבר דרכה אותו, ודריכה שנייה היא מחזור נוסף על אותה ראיה
  if (n) { slApplyMirror(); schedulePush(); }
  return n;
}

function slPayload(tbl, row) {
  var cols = SL_COLS[tbl] || [], out = {};
  cols.forEach(function (c) { if (row[c] !== undefined) out[c] = row[c]; });
  return out;
}

// upsert על מזהה שנוצר במכשיר — ניסיון חוזר אחרי תשובה שאבדה מעדכן ואינו מכפיל, ובכסף שורה כפולה היא תשלום כפול
// sl_settings נכתבת על key — המפתח הראשי שלה, ששני מכשירים מגיעים אליו באופן עצמאי
async function slSendRows(tbl, rows) {
  var err = null, out = [];
  var conflict = (tbl === KV_TABLE) ? 'key' : 'client_id';
  rows.forEach(function (row) {
    var body = slPayload(tbl, row);
    if (!body[conflict]) err = err || 'שורה בלי `' + conflict + '` — לא נשלחת';
    out.push(body);
  });
  if (err) return { error: { message: err } };
  var res = await S.SB.from(tbl).upsert(out, { onConflict: conflict });
  if (!(res && res.error)) slSyncLog('push', tbl, out.length);
  return res;
}

// client_id הוא המפתח הראשי ולא SERIAL — מזהה שהמסד מקצה נולד אחרי ההגעה לשרת, ושליחה חוזרת אחרי תשובה שאבדה הייתה יוצרת תשלום כפול

// המזהה קשור לתוכן הטופס (fp) ומשוחרר בשמירה מוצלחת — אותו תוכן אחרי כשל הוא אותה שורה
// תוכן שהשתנה מקבל מזהה חדש — אחרת תשלום שני שנרשם אחרי כשל היה דורס את הראשון
var _pendingCid = {};

function pendingCid(slot, fp){
  var p=_pendingCid[slot];
  if(!p||p.fp!==fp){ p={fp:fp,client_id:newClientId()}; _pendingCid[slot]=p; }
  return p.client_id;
}

function releaseCid(slot){ delete _pendingCid[slot]; }

// ראשי התיבות של השם — בעיגול שבאריח, בארכיון ובבחירת התלמיד
function stuInitials(name){var p=String(name||'?').trim().split(/\s+/);return (p[0]||'?').charAt(0)+(p[1]?p[1].charAt(0):'');}

function fmt(n){return Number(n||0).toLocaleString('he-IL');}

function acadYearOf(s){var d=dayNoon(String(s));return d.getMonth()>=8?d.getFullYear():d.getFullYear()-1;}

// שנת הלימודים נקראת בשם השנה העברית שבה חל התשרי שלה — ספטמבר של y, ולכן y+3761.
function acadYearHeb(y){return hebYearLabelFull(y+3761);}

function monthLabel(y,m){return DAY_MONTHS[m]+' '+(m>=8?y:y+1);}

// ── תקופות הפעילות ──
// YYYY-MM ממוין כרונולוגית כמחרוזת — ולכן ההשוואה לקסיקוגרפית בלי המרה לתאריך
var MONTH_RE=/^[0-9]{4}-(0[1-9]|1[0-2])$/;

// m הוא 0=ינואר; ספטמבר–דצמבר שייכים לשנת הלימודים y והשאר ל-y+1 — ההיפוך של acadYearOf
function acadMonthKey(y,m){return (m>=8?y:y+1)+'-'+String(m+1).padStart(2,'0');}

function monthKeyOf(iso){return String(iso||'').slice(0,7);}

// ערך שאינו YYYY-MM היה משתתף בהשוואה ומחזיר טווח שגוי בשקט — ולכן ערך פסול נחשב «לא הוגדר»
function normMonth(v){v=(v==null?'':String(v)).trim();return MONTH_RE.test(v)?v:'';}

function monthKeyLabel(k){var p=normMonth(k);return p?DAY_MONTHS[parseInt(p.slice(5,7),10)-1]+' '+p.slice(0,4):'';}

// תקופות הפעילות — המנוע המשותף (core/periods.js) על הלוח הלועזי; המפתח YYYY-MM.
var PER=periodsEngine({
  valid:function(k){return MONTH_RE.test(k);},
  now:function(){return monthKeyOf(dayToday());},
  add:function(k,n){return monthKeyAdd(k,n);},
  label:monthKeyLabel,
  msg:{openLast:MSG_PERIOD_OPEN_LAST,overlap:MSG_PERIOD_OVERLAP,endBefore:MSG_END_BEFORE_START,none:MSG_PERIOD_NONE},
  removeIcon:icon('close')
});
var slPeriods=PER.list,periodsProblem=PER.problem,periodText=PER.text,enrollText=PER.enrollText,
    studentArchived=PER.archived;

// חודש בתוך תקופה — פעיל; מחוץ לכולן — ריק: אין חיוב ואין שורה. בלי חודש — החודש הנוכחי.
function studentInMonth(s,y,m){return PER.inMonth(s,(y==null)?null:acadMonthKey(y,m));}

// השלוחים מחוץ לחישוב הגבייה — היעד, האחוז, מספר הפעילים והגרף; בשאר המקומות הם כמו כל שיעור.
// תלמיד שיש לו שכר חודשי — נספר ביעד וב«פעילים»; «השלמת חוב בוגרים» — בלי שכר, ותשלומיו בנגבה בלבד.
function slHasTuition(s){return !CLS_NO_TUITION[s&&s.cls];}

function countInMonth(y,m){return S.STUDENTS.filter(function(s){return slHasTuition(s)&&studentInMonth(s,y,m);}).length;}

function monthKeyAdd(k,n){var y=+k.slice(0,4),m=+k.slice(5,7)-1+n;y+=Math.floor(m/12);m=((m%12)+12)%12;return y+'-'+String(m+1).padStart(2,'0');}

// ── טופל ──
// סימון אחד — מה שעל השולחן עכשיו: נשמר החודש שבו סומן (YYYY-MM), ומוצג כ«טופל» רק בחודש הזה;
// בחודש חדש כולם חוזרים ללא טופל מעצמם, בלי איפוס.
function studentHandled(s){return !!s&&s.handled===monthKeyOf(dayToday());}

// מחזירה false כשהכתיבה לאחסון נכשלה — הקורא אומר זאת, ואינו מציג «טופל» על מה שלא נשמר.
function slHandledToggle(sid){
  var s=S.STUDENTS.find(function(x){return idEq(x.client_id,sid);});
  if(!s)return false;
  return slLocalWrite('sl_students',Object.assign({},s,{handled:studentHandled(s)?null:monthKeyOf(dayToday())}));
}

// ── שיעור ומחזור ──
// שנת הלימודים של המצבה — school_year בהגדרות, שנה עברית כמספר. מתקדמת במעבר השנתי בלבד:
// השעון אינו יודע אם המעבר כבר נעשה, ושנה שנגזרת ממנו מתחלפת לפני שהשיעורים עלו.
function slSchoolYear(){var v=parseInt(S.SETTINGS['school_year'],10);return isFinite(v)&&v>0?v:0;}

// מחזור — שנת הסיום, שמורה לכל תלמיד ואינה משתנה במעבר השנתי. slCycleFor — החישוב שממלא אותה
// בהוספה ובבחירת שיעור בכרטיס; הבורר נשאר לעריכה ידנית.
function slCycleFor(cls){var y=slSchoolYear();return (y&&CLS_CYCLE_ADD[cls]!=null)?y+CLS_CYCLE_ADD[cls]:0;}
function slCycleOf(s){var v=parseInt(s&&s.cycle,10);return isFinite(v)&&v>0?v:0;}

// התווית מהמנוע — שנה נושאת תווית אחת.
function cycleLabel(n){return n?'מחזור '+hebYearLabelFull(n):'';}


// קבוצה לכל שיעור, א׳ ⟵ ב׳ ⟵ ג׳, והכותרת — שם השיעור בלבד; המחזור — בכרטיס. קבוצה ריקה אינה מוצגת.
function slStudentGroups(list){
  return CLS_LIST.map(function(c){
    return {cls:c,label:CLS_NAME[c],rows:list.filter(function(s){return s.cls===c;})};
  }).filter(function(g){return g.rows.length;});
}

// הארכיון — קבוצה לכל מחזור, החדש ראשון; שיעור בלי מחזור — קבוצה משלו בסוף.
function slArchiveGroups(list){
  var by={};
  list.forEach(function(s){if(CLS_NO_CYCLE[s.cls])return;var c=slCycleOf(s)||0;(by[c]=by[c]||[]).push(s);});
  var gs=Object.keys(by).map(Number).sort(function(a,b){return b-a;}).map(function(c){
    return {label:cycleLabel(c)||'ללא מחזור',rows:by[c]};
  });
  return gs.concat(slStudentGroups(list.filter(function(s){return CLS_NO_CYCLE[s.cls];})));
}

// המעבר השנתי — ג׳ נסגרים באוגוסט של השנה שמסתיימת ועוברים לארכיון; ב׳ ⟵ ג׳; א׳ ⟵ ב׳; והשנה מתקדמת. המחזור אינו משתנה.
// שנה עברית Y מסתיימת באוגוסט של Y−3760. תקופה שמתחילה אחרי החודש הזה — אינה נוגעת.
function slYearPlan(){
  var y=slSchoolYear();if(!y)return null;
  var close=(y-3760)+'-08',plan={year:y,close:close,grad:[],up:[],skip:[]};
  S.STUDENTS.forEach(function(s){
    if(studentArchived(s))return;
    if(s.cls==='g'){
      var open=slPeriods(s).filter(function(p){return !p.end||p.end>close;});
      if(open.some(function(p){return p.start>close;}))plan.skip.push(s);else plan.grad.push(s);
    } else if(s.cls==='b'||s.cls==='a')plan.up.push(s);
  });
  return plan;
}

// מחזירה את מספר השורות שנכתבו, או -1 כשכתיבה נכשלה.
function slYearApply(plan){
  var n=0,ok=true;
  plan.grad.forEach(function(s){
    var ps=slPeriods(s).map(function(p){return (!p.end||p.end>plan.close)?{start:p.start,end:plan.close}:p;});
    if(slLocalWrite('sl_students',Object.assign({},s,{periods:ps})))n++;else ok=false;
  });
  plan.up.forEach(function(s){
    if(slLocalWrite('sl_students',Object.assign({},s,{cls:s.cls==='a'?'b':'g'})))n++;else ok=false;
  });
  var cur=(MIRROR[KV_TABLE]||[]).filter(function(r){return r&&r.key==='school_year';})[0];
  var row=Object.assign({},cur||{client_id:newClientId()},{key:'school_year',value:JSON.stringify(plan.year+1)});
  if(!slLocalWrite(KV_TABLE,row))ok=false;
  return ok?n:-1;
}

// הגדרה שלא נקבעה היא 0 ולא ניחוש — סכום מומצא מוצג כחוב אמיתי ונכתב לענן בשמירה הראשונה של ההגדרות.
// ברירת המחדל של השיעור — היעד והאדום בלוח הבקרה נמדדים בה, ולא בשכר האישי; בלי שכר חודשי — 0.
function slDefaultTuition(s){
  var cls=s&&s.cls;
  return CLS_NO_TUITION[cls]?0:(parseInt(S.SETTINGS[CLS_TUITION_KEY[cls]||'default_tuition'],10)||0);
}
// שכר לתקופה (card_settings.tuition_periods) — {start, end, amount} במפתחות «שנה-חודש», ו-end ריק — מהחודש והלאה:
// חודש שבתוך תקופה כזו — הסכום שלה, ושינוי בשכר אינו נוגע בחודשים שמחוצה לה. בחפיפה — זו שהתחילה אחרונה.
function slTuitionPeriods(s){
  var cs=(s&&s.card_settings)||{};
  return (Array.isArray(cs.tuition_periods)?cs.tuition_periods:[]).map(function(p){
    var a=parseInt(p&&p.amount,10);
    return {start:PER.norm(p&&p.start),end:PER.norm(p&&p.end)||null,amount:a};
  }).filter(function(p){return p.start&&isFinite(p.amount)&&p.amount>=0;}).sort(function(a,b){return a.start<b.start?-1:a.start>b.start?1:0;});
}
// השכר של התלמיד בחודש (k — «שנה-חודש»; בלי חודש — הנוכחי): שכר לתקופה שחלה בו, אחרת האישי, ובלעדיו ברירת המחדל של השיעור.
// החיוב בכרטיס, «מול השכר שנקבע» בלוח הבקרה והסכום בטופס התשלום.
function studentTuition(s,k){
  var cs=(s&&s.card_settings)||{};
  if(CLS_NO_TUITION[s&&s.cls])return 0;
  k=k||monthKeyOf(dayToday());
  var hit=slTuitionPeriods(s).filter(function(p){return PER.has(p,k);}).pop();
  if(hit)return hit.amount;
  return cs.monthly_tuition?parseInt(cs.monthly_tuition):slDefaultTuition(s);
}

// ── יתרת זכות וזיכוי מיתרה ──

function isCreditValue(v){v=String(v==null?'':v).trim();return v===CREDIT_METHOD||v===CREDIT_METHOD_OLD;}

function isCreditTxn(t){return !!t&&isCreditValue(t.payment_method);}

// המראה של הזיכוי — חוב שעבר משנה קודמת: לפי המחרוזת שעל התנועה, כמו הזיכוי.
function isDebtValue(v){v=String(v==null?'':v).trim();return v===DEBT_METHOD||v===DEBT_METHOD_OLD;}
function isDebtTxn(t){return !!t&&isDebtValue(t.payment_method);}
// החוב שעבר לשנה — סך תנועות החוב של התלמיד בשנת הלימודים.
// הזיכוי שעבר לשנה — סך תנועות הזיכוי של התלמיד בשנת הלימודים; ובמראה — מה שעבר ממנה לשנה הבאה (תנועות השנה הבאה) יוצא מהשנה החולפת.
function studentCreditIn(sid,year){return S.TRANSACTIONS.reduce(function(a,t){return a+(t.student_client_id===sid&&isCreditTxn(t)&&t.txn_date&&acadYearOf(t.txn_date)===year?(parseFloat(t.amount)||0):0);},0);}
function studentDebtIn(sid,year){return S.TRANSACTIONS.reduce(function(a,t){return a+(t.student_client_id===sid&&isDebtTxn(t)&&t.txn_date&&acadYearOf(t.txn_date)===year?(parseFloat(t.amount)||0):0);},0);}

// העודף יושב בתוצאת calcDistribution תחת 'credit' — שאר המפתחות הם אינדקסי חודש 0–11, ואין התנגשות
function distCredit(d){return (d&&d.credit)||0;}


function studentCredit(sid,year){return distCredit(calcDistribution(sid,year));}

function hasCreditItem(){return slLookups(LK_METHOD).some(function(i){return isCreditValue(i.label);});}
function hasDebtItem(){return slLookups(LK_METHOD).some(function(i){return isDebtValue(i.label);});}

var SYNC_LABELS=['תלמידים','תשלומים','הגדרות','רשימות'];

// שליפה בעמודים חייבת סדר יציב — בלי ORDER BY פוסטגרס אינו מבטיח אותו
// עמודה שאינה בסכימה מחזירה 42703, שנקרא «סכימה מיושנת»; sl_settings ממוינת ב-key כי אין לה id
var SYNC_TABLES=[['sl_students','client_id'],['sl_transactions','client_id'],[KV_TABLE,'key'],['sl_lookups','client_id']];

// הסנכרון מושך מלא — רשומה שלא נמשכה נקראת במיזוג כנמחקה
// המשיכה מעומדת — select('*') בבקשה אחת נחתך בשקט בתקרת db-max-rows
function slPullAll(){
  return Promise.all(SYNC_TABLES.map(function(e){
    return _rowsPaged(function(){ return S.SB.from(e[0]).select('*'); }, e[1], null)
      .then(function(rows){ return rows ? {data:rows,error:null} : {data:null,error:{message:'rows:'+e[0]}}; });
  }));
}

// ── סנכרון ──
// משיכה לפני דחיפה — דחיפה עיוורת מחזירה לחיים רשומות שנמחקו במכשיר אחר
// דוחפים רק לקטגוריה שנמשכה בהצלחה
async function syncAll(){
  if(S._syncBusy) return;
  S._syncBusy=true;
  var _t0=Date.now(); // סימון שנוצר אחרי תחילת המחזור אינו מוכרע בו
  // ההקשר נלכד בכניסה — עידן שנזרק בין המשיכה לכתיבה מבטל את מה שנמזג עבור העותק הקודם
  var _ep=ctxEpoch();
  try{
    var rs=await slPullAll();
    if(ctxStale(_ep)) return;
    // supabase-js אינו זורק בכשל אלא מחזיר error — catch לבדו כאן הוא קוד מת, ולכן כל תוצאה נבדקת במפורש.
    var errs=[];
    for(var i=0;i<rs.length;i++){ if(!rs[i]||rs[i].error||!Array.isArray(rs[i].data)) errs.push(SYNC_LABELS[i]); }
    S._lastSyncOk=!errs.length;

    // ממוזגת רק קטגוריה שנמשכה בהצלחה — מיזוג מול ענן ריק שנובע מכשל רשת נראה כמחיקה של הכול.
    var pulledStu=false, pulledTxn=false, pulledSet=false, pulledLk=false;
    if(rs[0]&&!rs[0].error&&Array.isArray(rs[0].data)){
      pulledStu=true;
      MIRROR.sl_students=mergeCore(MIRROR.sl_students,rs[0].data,{isPending:function(k){return pendHas(PK_STU+k);},pendKey:function(k){return PK_STU+k;},full:true}); mirrorSave('sl_students');
    }
    if(rs[1]&&!rs[1].error&&Array.isArray(rs[1].data)){
      pulledTxn=true;
      MIRROR.sl_transactions=mergeCore(MIRROR.sl_transactions,rs[1].data,{isPending:function(k){return pendHas(PK_TXN+k);},pendKey:function(k){return PK_TXN+k;},full:true}); mirrorSave('sl_transactions');
    }
    // slStripSecrets רץ לפני המיזוג — סוד אינו נכנס למראה בשום מסלול.
    if(rs[2]&&!rs[2].error&&Array.isArray(rs[2].data)){
      pulledSet=true;
      var setRows=slStripMeta(rs[2].data);
      MIRROR[KV_TABLE]=mergeCore(MIRROR[KV_TABLE],setRows,{key:'key',isPending:function(k){return pendHas(PK_SET+k);},pendKey:function(k){return PK_SET+k;},full:true}); mirrorSave(KV_TABLE);
    }
    if(rs[3]&&!rs[3].error&&Array.isArray(rs[3].data)){
      pulledLk=true;
      MIRROR.sl_lookups=mergeCore(MIRROR.sl_lookups,rs[3].data,{isPending:function(k){return pendHas(PK_LK+k);},pendKey:function(k){return PK_LK+k;},full:true}); mirrorSave('sl_lookups');
    }
    slApplyMirror();
    pullRender(shell.refreshUI);

    // נדחפת רק טבלה שנמשכה בהצלחה — בלי תמונת הענן, דחיפה עיוורת מחזירה לחיים שורה שנמחקה במכשיר אחר.
    if(ctxStale(_ep)) return;
    var _pushRes=await pushDirty({
      sl_students:     pulledStu,
      sl_transactions: pulledTxn,
      [KV_TABLE]:      pulledSet,
      sl_lookups:      pulledLk
    });
    var stillPending=_pushRes.still;
    // הסריקה מורידה סימון מכל מה שאינו ב-still — ולכן רצה רק כשכל הקטגוריות נמשכו, אחרת ההורדה היא הסקה ולא ראיה.
    if(ctxStale(_ep)) return;
    if(pulledStu&&pulledTxn&&pulledSet&&pulledLk) pendSyncScan(stillPending,_t0);

    if(!errs.length){
      S._slLastPullOk=Date.now();
      if(!S._slPullLogged){S._slPullLogged=true;slSyncLog('pull',null,null);}
    }
    // כשל המשיכה — בפס המצב, ולא בטוסט: מצב מתמשך ולא אירוע
    if(errs.length) console.error('[sync] נכשלו:',errs.join(', '));
    pullStale(errs.length>0);
  }catch(e){
    S._lastSyncOk=false;
    console.error('[sync]',e);
    pullStale(true);
  }finally{S._syncBusy=false;}
}

// אין לרשום כל מחזור סנכרון — syncAll רץ אחרי כל שמירה, ו-sh_sync_log היא יומן insert בלבד שאי-אפשר לדלל.
// הרישום לעולם אינו חוסם את הסנכרון, ולכן כשלו נבלע.
function slSyncLog(action, key, recordCount, details) {
  try { logAction(action, key, recordCount, details); } catch (e) { }
}

// שני סעיפי המערכת — הזיכוי מיתרה והחוב שעבר משנה קודמת — נזרעים אחרי סנכרון תקין, כל אחד כשאינו ברשימה.
async function ensureSystemMethods(){
  if(S._creditSeedDone||!S._lastSyncOk||!navigator.onLine)return;
  var need=[];if(!hasCreditItem())need.push(CREDIT_METHOD);if(!hasDebtItem())need.push(DEBT_METHOD);
  S._creditSeedDone=true;
  if(!need.length)return;
  try{
    // כתיבה מקומית עם client_id ודחיפה ב-upsert — insert ישיר יוצר שורה שנייה בכל ניסיון חוזר אחרי תשובה שאבדה.
    // המזהה נגזר מהסוג והתווית — שני מכשירים שזורעים את הסעיף מגיעים לאותה שורה.
    for(var i=0;i<need.length;i++){
      var row={client_id:LK_METHOD+':'+need[i],kind:LK_METHOD,label:need[i],sort:slLookups(LK_METHOD).length+1,deleted:false,deleted_at:null,deleted_by:null};
      if(!slLocalWrite('sl_lookups',row)){S._creditSeedDone=false;return;}
    }
    await syncAll();
  }catch(e){S._creditSeedDone=false;console.warn('[system-methods]',e);}
}

// הפריסה היא תור תשלומים לפי תאריך ולא בריכה — כך כל שקל יודע מאיזו תנועה בא, ואפשר לפצל cash מול cred.
// paid = cash + cred.
function calcDistribution(sid,year){
  var s=S.STUDENTS.find(function(x){return idEq(x.client_id, sid);});if(!s)return{};
  // החוב שעבר משנה קודמת אינו תשלום — הוא חובה, והתשלומים מכסים אותו לפני החודשים (result.debt).
  var txns=slSortTxns(S.TRANSACTIONS.filter(function(t){return t.student_client_id===sid&&acadYearOf(t.txn_date)===year&&!isDebtTxn(t);}));
  var debt=studentDebtIn(sid,year);
  // המראה של החוב — הזיכוי שעבר משנה קודמת: נפרס ראשון, לפני התשלומים, ונמנה בנפרד (result.creditIn) לשורה שלו בכרטיס.
  txns=txns.filter(isCreditTxn).concat(txns.filter(function(t){return !isCreditTxn(t);}));
  var total=txns.reduce(function(a,t){return a+(parseFloat(t.amount)||0);},0),result={};
  var idx=0,left=0,EPS=1e-6;
  function draw(n){
    var cash=0,cred=0;
    while(n>EPS&&idx<txns.length){
      if(left<=EPS){left=Math.max(0,parseFloat(txns[idx].amount)||0);if(left<=EPS){idx++;continue;}}
      var t=Math.min(n,left);
      if(isCreditTxn(txns[idx]))cred+=t;else cash+=t;
      left-=t;n-=t;
      if(left<=EPS)idx++;
    }
    return {cash:cash,cred:cred};
  }
  // בלי שכר חודשי — כל תשלום בחודש שלו, בלי חיוב ובלי יתרת זכות.
  if(!slHasTuition(s)){
    YEAR_MONTHS.forEach(function(m){result[m]={req:0,paid:0,cash:0,cred:0,off:false};});
    txns.forEach(function(t){var m=dayNoon(String(t.txn_date)).getMonth(),a=parseFloat(t.amount)||0,r=result[m];if(!r||!a)return;
      if(isCreditTxn(t))r.cred=Math.round((r.cred+a)*100)/100;else r.cash=Math.round((r.cash+a)*100)/100;r.paid=Math.round((r.cash+r.cred)*100)/100;});
    result.credit=0;
    return result;
  }
  var used=0;
  var cin=txns.filter(isCreditTxn).reduce(function(a,t){return a+(parseFloat(t.amount)||0);},0);if(cin>0)result.creditIn=Math.round(cin*100)/100;
  if(debt>0){var dd=draw(debt),dp=Math.round((dd.cash+dd.cred)*100)/100;used+=dp;result.debt={req:debt,paid:dp};}
  // הדגל off מבחין בין חודש שאינו מחויב לחודש מחויב שלא שולם.
  YEAR_MONTHS.forEach(function(m){
    if(!studentInMonth(s,year,m)){result[m]={req:0,paid:0,cash:0,cred:0,off:true};return;}
    var stuT=studentTuition(s,acadMonthKey(year,m)),d=draw(stuT),paid=Math.round((d.cash+d.cred)*100)/100;
    used+=paid;
    result[m]={req:stuT,paid:paid,cash:Math.round(d.cash*100)/100,cred:Math.round(d.cred*100)/100,off:false};
  });
  // העודף הוא יתרת זכות בשדה נפרד — ולא חוב שלילי בשום סיכום.
  // המראה בסוף השנה — מה שעבר לשנה הבאה: יתרת זכות יוצאת מהתשלומים, וחוב יוצא מהחובה.
  var cOut=studentCreditIn(sid,year+1),dOut=studentDebtIn(sid,year+1);
  if(cOut>0)result.creditOut=Math.round(cOut*100)/100;
  if(dOut>0)result.debtOut=Math.round(dOut*100)/100;
  result.credit=Math.max(0,Math.round((total-used-cOut)*100)/100);
  return result;
}

// זיכוי מיתרה מסומן אחרת מתקבול — כדי שלא ייקרא ככסף שהתקבל בסריקה מהירה.

export { _slPushOf, acadMonthKey, acadYearHeb,
         acadYearOf, calcDistribution, countInMonth, slDefaultTuition, slHasTuition, distCredit,
         enrollText, ensureSystemMethods, fmt, hasCreditItem, hasDebtItem, isCreditTxn, isDebtTxn, isDebtValue, studentDebtIn, studentCreditIn,
         isCreditValue, monthKeyLabel, monthKeyOf, monthLabel, pcCascadeDelete, pendLkTag, pendStuKey, pendStuTag, pendTxnTag,
         pendingCid, PER, releaseCid, slApplyMirror, slHandledToggle, slKeyOf, slLookups,
         slLocalWrite, stuInitials, periodText, periodsProblem, slPeriods, slStudentGroups, cycleLabel, slArchiveGroups, slCycleFor, slCycleOf, slSchoolYear, slYearApply, slYearPlan,
         studentArchived,
         studentTuition, slTuitionPeriods, monthKeyAdd, slSanitizeRows, slSendRows, slSortTxns, slSortTxnsLogged, slSortYears,
         studentCredit, studentHandled, studentInMonth, syncAll };
