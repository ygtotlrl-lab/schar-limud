// app/screens/student.js — רשימת התלמידים וכרטיס התלמיד
import { MSG_DELETE, MSG_SAVED_LOCAL, dayNoon, dayToday } from '../../core/util.js';
import { idEq, schedulePush, tombKill } from '../../core/sync.js';
import { amtSet, ask, cardWinHTML, closeModal, esc, openModal, toast, uiNoDialog } from '../../core/ui.js';
import { BAL_CREDIT, BAL_CREDIT_IN, BAL_CREDIT_OUT, BAL_DEBT, BAL_DEBT_IN, BAL_DEBT_OUT, BAL_MOVED, BAL_SPREAD, SNAP_APP, SNAP_CARD, SNAP_TXNS, SNAP_TXN_MAX, SNAP_YEAR, CLS_DONOR, CLS_NAME, CLS_NO_CYCLE, CLS_NO_TUITION, CLS_PICK, CREDIT_METHOD, DEBT_METHOD, MSG_ADD_STUDENT, MSG_ADD_DONOR, MSG_DONOR_EDIT, MSG_DONOR_YEAR, MSG_CHANGE_NOT_SAVED, MSG_CLS_REQUIRED,
         MSG_DEL_NOT_SAVED, MSG_DEL_STUDENT_ANON, MSG_DEL_STUDENT_POST, MSG_DEL_STUDENT_PRE,
         MSG_STUDENTS_MANAGE, MSG_STUDENTS_UPDATED, MSG_YEAR_ROLL_TITLE, MSG_STUDENT_DELETED, MSG_STUDENT_SAVE_FAIL, MSG_YEAR_ROLL_DONE, MSG_YEAR_UNSET, 
         MSG_NAME_REQUIRED,
         MSG_SETTINGS_NOT_SAVED, MSG_STUDENT_MISSING2, MSG_TP_AMOUNT, MSG_TP_END_BEFORE, MSG_TUITION_POSITIVE, YEAR_MONTHS } from '../constants.js';
import { S, shell } from '../state.js';
import { icon } from '../icons.js';
import { snapShare } from '../../core/snap.js';
import { stIcon } from '../../core/icons.js';
import { bar } from '../../core/chart.js';
import { acadMonthKey, acadYearHeb, acadYearOf, calcDistribution, isCreditTxn, isDebtTxn, slDefaultTuition, cycleLabel, distCredit, fmt,
         monthKeyLabel, monthKeyOf, monthLabel, pcCascadeDelete, pendStuTag, pendingCid,
         PER, periodText, periodsProblem, releaseCid, slArchiveGroups, slCycleFor,
         slCycleOf, slLocalWrite, slPeriods, slSchoolYear, slYearApply, slYearPlan,
         studentArchived, studentCredit,
         slSortTxns, slSortYears, slStudentGroups, studentHandled, studentInMonth,
         monthKeyAdd, slTuitionPeriods, studentTuition } from '../domain.js';
import { txnListHTML } from './txn.js';

function screenStudentHTML() {
  return `
<div id="panel-student" class="panel">
  <div id="sc-list-view">
    <div class="sc-tools">
      <h3 id="sc-view-title">תלמידים</h3>
      <button class="btn sm out" data-act="sc-manage">${icon('settings')}ניהול</button>
    </div>
    <div class="sc-search">
      <input id="sc-q" class="sc-q" type="search" data-inp="sc-q" placeholder="חיפוש" aria-label="חיפוש תלמיד" autocomplete="off">
    </div>
    <div id="sc-list"></div>
    <button class="sc-arch-btn" id="sc-arch-btn" data-act="sc-archive"></button>
  </div>
  <div id="sc-main" class="hidden">
    <div class="card sc-card cw-card" id="sc-card">
      <div class="sc-hdr cw-band">
        <div class="sc-head">
          <h2 class="sc-meta" id="sc-meta"></h2>
          <button class="sc-close" data-act="sc-edit" aria-label="עריכת פרטי התלמיד" title="עריכה">${icon('edit')}</button>
          <button class="sc-close" data-act="sc-share" aria-label="שיתוף הכרטיס כתמונה" title="שיתוף">${icon('share')}</button>
          <button class="sc-close" data-act="sc-back" aria-label="סגירת הכרטיס" title="סגירה">${icon('close')}</button>
        </div>
      </div>
      <div class="sc-annual">
        <div class="sc-sub-title" id="sc-annual-title"></div>
        <div id="sc-annual"></div>
      </div>
      <div id="sc-past-wrap" class="hidden">
        <div class="acc-hdr-split acc-hdr" data-act="acc-toggle" data-acc="sc-past">
          <span>${icon('archive')}שנים קודמות</span><span id="acc-icon-sc-past">${icon('down')}</span>
        </div>
        <div class="acc-body" id="acc-sc-past"></div>
      </div>
    </div>
  </div>
</div>
`;
}

// ── רשימת התלמידים ──
// הרשימה — מי שיש לו תקופה בחודש הנוכחי או אחריו, מקובץ לפי שיעור: שלא טופלו החודש — מעל הקו, ושטופלו — מתחתיו.
// הארכיון — מי שכל תקופותיו הסתיימו, מקובץ לפי מחזור, החדש ראשון. החיפוש מסנן בשתיהן, ואינו משנה סדר.
// אריח לכל תלמיד, כמו הכרטיסים בגיוס — אחד בשורה בטלפון, שניים מ-640px ושלושה מ-900px: עיגול «טופל» בראשו (לחיצה מסמנת בלי לפתוח) ·
// שם, ומתחתיו מצב החודש · יתרת זכות · פס «בפועל / צפי» של השנה עד החודש הזה, והסכומים. בארכיון — ראשי התיבות במקום העיגול, והשיעור.
// המחזור והתקופות — בכרטיס בלבד. הכרטיס נפתח בחלון משלו מעל הרשימה.
function stuInitials(name){var p=String(name||'?').trim().split(/\s+/);return (p[0]||'?').charAt(0)+(p[1]?p[1].charAt(0):'');}
function curMonth(){return dayNoon(dayToday()).getMonth();}
// מצב החודש — מהחלוקה שבכרטיס: התשלומים נפרסים מתחילת השנה, ולכן החודש הנוכחי מראה מה חסר עד היום.
function stuMonthState(d){
  var c=d&&d[curMonth()];
  if(!c||c.off||!(c.req>0))return '';
  if(c.paid>=c.req-0.005)return '<span class="stu-st ok">שולם החודש</span>';
  if(!(c.paid>0))return '<span class="stu-st bad">לא שולם החודש</span>';
  return '<span class="stu-st warn">חסר &#8362;'+fmt(Math.round((c.req-c.paid)*100)/100)+'</span>';
}
// בפועל / צפי — מתחילת שנת הלימודים ועד החודש הנוכחי, כולל; הנדרש בחודשים שבתקופות, והשולם מהחלוקה (בלי יתרת זכות).
function stuToDate(d){
  var m=curMonth(),req=0,paid=0;
  for(var i=0;i<YEAR_MONTHS.length;i++){var c=d&&d[YEAR_MONTHS[i]];if(c&&!c.off){req+=c.req;paid+=c.paid;}if(YEAR_MONTHS[i]===m)break;}
  return {req:Math.round(req*100)/100,paid:Math.round(paid*100)/100};
}
function progHTML(p){
  if(!(p.req>0))return '';
  var pct=Math.min(100,Math.round(p.paid/p.req*1000)/10);
  return bar(pct,'stu-prog'+(p.paid>=p.req-0.005?' full':''));
}
// תורם — בלי דרישה ובלי מצב חודש: כמה נתרם בשנת הלימודים.
function donorYear(s){var y=acadYearOf(dayToday()),p=yearTxns(s,y).reduce(function(a,t){return a+(isCreditTxn(t)||isDebtTxn(t)?0:parseFloat(t.amount)||0);},0);
  return p?'<span class="stu-st ok">'+MSG_DONOR_YEAR+' '+fmt(Math.round(p*100)/100)+' &#8362;</span>':'';}
function studentRowHTML(s,arch){
  var d=calcDistribution(s.client_id,acadYearOf(dayToday())),cr=distCredit(d),hd=!arch&&studentHandled(s);
  var td=arch?null:stuToDate(d),free=!!CLS_NO_TUITION[s.cls];
  var lead=arch?'<span class="stu-av" aria-hidden="true">'+esc(stuInitials(s.name))+'</span>'
    :'<button class="stu-check'+(hd?' is-on':'')+'" data-act="handled-toggle" data-id="'+esc(s.client_id)+'" aria-pressed="'+(hd?'true':'false')+'" aria-label="טופל החודש — '+esc(s.name)+'" title="'+(hd?'טופל החודש':'סמן שטופל החודש')+'">'+(hd?icon('check'):'')+'</button>';
  var meta=CLS_NAME[s.cls]||'';
  return '<div class="stu-row'+(hd?' is-handled':'')+(free&&s.cls!==CLS_DONOR?' is-free':'')+'">'+lead+'<button class="stu-open" data-act="student-open" data-id="'+esc(s.client_id)+'">'+
    '<span class="stu-hd"><span class="stu-txt"><span class="stu-name"><span class="student-name">'+esc(s.name)+'</span>'+pendStuTag(s)+'</span>'+
      (arch?(meta?'<small class="stu-meta">'+esc(meta)+'</small>':''):s.cls===CLS_DONOR?donorYear(s):stuMonthState(d))+'</span>'+
    (cr>0?'<span class="badge blue" title="יתרת זכות — שולם מראש, אינו מקוזז מהחוב">'+stIcon(icon('repeat'))+'&#8362;'+fmt(cr)+'</span>':'')+'</span>'+
    (td&&td.req>0?progHTML(td)+'<span class="stu-ft"><span>שולם &#8362;'+fmt(td.paid)+' מתוך &#8362;'+fmt(td.req)+'</span><span>'+Math.min(100,Math.round(td.paid/td.req*100))+'%</span></span>':'')+
  '</button></div>';
}

// בכותרת הקבוצה — בפועל / צפי ואחוז, כמו בלוח הבקרה: הצפי — החודשים בתקופות מתחילת השנה ועד החודש הזה × שכר ברירת המחדל
// של השיעור (slDefaultTuition), ולא השכר האישי; בפועל — התשלומים באותם חודשים לפי תאריך התנועה, בלי זיכוי מיתרה.
function grpToDate(rows){
  var y=acadYearOf(dayToday()),m=curMonth(),req=0,paid=0,ids={},end=monthKeyOf(dayToday());
  rows.forEach(function(s){ids[s.client_id]=1;
    for(var i=0;i<YEAR_MONTHS.length;i++){if(studentInMonth(s,y,YEAR_MONTHS[i]))req+=slDefaultTuition(s);if(YEAR_MONTHS[i]===m)break;}});
  S.TRANSACTIONS.forEach(function(t){if(ids[t.student_client_id]&&t.txn_date&&!isCreditTxn(t)&&!isDebtTxn(t)&&acadYearOf(t.txn_date)===y&&String(t.txn_date).slice(0,7)<=end)paid+=parseFloat(t.amount)||0;});
  return {req:Math.round(req*100)/100,paid:Math.round(paid*100)/100};
}
// הסיכום — של השיעור כולו, בכל הרשימה: אותו מספר מעל הקו ומתחתיו, בלי תלות ב«טופל» ובחיפוש.
function groupsHTML(groups,done,count,arch){
  return groups.map(function(g){
    var acc=arch?null:grpToDate(S.STUDENTS.filter(function(s){return s.cls===g.cls&&!studentArchived(s);})),rows=g.rows.map(function(s){return studentRowHTML(s,arch);}).join('');
    var sum=(acc&&acc.req>0)?'<span class="sc-grp-sum" title="שולם מתחילת השנה מתוך הנדרש עד החודש הזה">&#8362;'+fmt(acc.paid)+' / &#8362;'+fmt(acc.req)+' · '+Math.round(acc.paid/acc.req*100)+'%</span>':'';
    return '<section class="sc-grp'+(done?' is-done':'')+'">'+
      '<div class="sc-grp-hd"><h3>'+esc(g.label)+'</h3>'+sum+
      (count?'<span class="sc-grp-cnt">'+g.rows.length+' '+count+'</span>':'')+'</div>'+
      '<div class="stu-list">'+rows+'</div></section>';
  }).join('');
}

function renderStudentList(){
  var box=document.getElementById('sc-list');if(!box)return;
  var q=String(S.SC_Q||'').trim(),arch=!!S.SC_ARCH;
  var hit=function(s){return !q||String(s.name||'').indexOf(q)>=0;};
  var archAll=S.STUDENTS.filter(studentArchived),live=S.STUDENTS.filter(function(s){return !studentArchived(s);});
  document.getElementById('sc-view-title').textContent=arch?'ארכיון':'תלמידים';
  var ab=document.getElementById('sc-arch-btn');
  ab.innerHTML=arch?icon('prev')+'חזרה לתלמידים':icon('archive')+'ארכיון · '+archAll.length;
  var list=(arch?archAll:live).filter(hit);
  if(!list.length){box.innerHTML='<div class="empty">'+(q?'אין תלמיד התואם את החיפוש':arch?'הארכיון ריק':'אין תלמידים')+'</div>';return;}
  if(arch){box.innerHTML=groupsHTML(slArchiveGroups(list),false,'',true);return;}
  var done=list.filter(studentHandled);
  box.innerHTML=groupsHTML(slStudentGroups(list.filter(function(s){return !studentHandled(s);})),false,'לטיפול')+
    '<div class="sc-line"><span>טופלו החודש · '+done.length+'</span></div>'+groupsHTML(slStudentGroups(done),true,'');
}

function studentSearch(v){S.SC_Q=v;renderStudentPanel();}

function studentArchiveToggle(){S.SC_ARCH=!S.SC_ARCH;renderStudentPanel();window.scrollTo(0,0);}

// ── ניהול — הוספה ומעבר שנתי, כמו בהנהלה ──
function openStudentsManage(){
  openModal(MSG_STUDENTS_MANAGE,'<div class="admin-list">'+
    '<button class="admin-item menu-plain" data-act="student-open-add"><span class="admin-ico">'+icon('plus')+'</span>הוספת תלמיד</button>'+
    '<button class="admin-item menu-plain" data-act="donor-open-add"><span class="admin-ico">'+icon('plus')+'</span>'+MSG_ADD_DONOR+'</button>'+
    '<button class="admin-item menu-warn" data-act="year-open"><span class="admin-ico">'+icon('cycle')+'</span>מעבר שנתי</button>'+
  '</div>','');
}

function clsOptions(cur){
  return '<option value="">-- בחר --</option>'+CLS_PICK.map(function(c){return '<option value="'+c+'"'+(c===cur?' selected':'')+'>'+esc(CLS_NAME[c])+'</option>';}).join('');
}

// בורר המחזור — שבע שנים סביב שנת הלימודים; ערך שמור מחוץ לטווח נוסף כמות שהוא.
function cycleOptions(cur,short){
  var y=slSchoolYear()||cur,ys=[];
  for(var i=-4;i<=3;i++){if(y)ys.push(y+i);}
  if(cur&&ys.indexOf(cur)<0)ys.push(cur);
  ys.sort(function(a,b){return b-a;});
  return (cur?'':'<option value="">-- בחר --</option>')+ys.map(function(n){
    var l=cycleLabel(n);return '<option value="'+n+'"'+(n===cur?' selected':'')+'>'+esc(short?l.replace(/^מחזור /,''):l)+'</option>';}).join('');
}

function openAddStudent(){
  // מזהי השדות הם אלה ש-saveNewStudent קוראת — שינוי שם כאן שובר את השמירה.
  var body=''
    +'<div class="frm-row"><label for="new-st-name">שם</label><input aria-label="שם התלמיד" id="new-st-name" type="text" placeholder="שם התלמיד"></div>'
    +'<div class="frm-row"><label for="new-st-tuition">שכ"ל חודשי (ריק = ברירת מחדל)</label><input aria-label="ברירת מחדל" id="new-st-tuition" data-amt type="text" inputmode="decimal" placeholder="ברירת מחדל"></div>'
    +'<div class="frm-row"><label for="new-st-cls">שיעור</label><select id="new-st-cls">'+clsOptions('')+'</select></div>'
    +'<div class="frm-row frm-row-last"><span class="frm-lbl">תקופות פעילות</span>'+PER.editorHTML([])+'</div>'
    +'<div class="range-hint-sm">החיוב מחושב רק לחודשים שבתקופה (כולל).</div>';
  var foot='<button class="btn out" data-act="modal-close">ביטול</button>'
          +'<button class="btn" data-act="student-add" data-ksave>' + icon('save') + 'שמירה</button>';
  openModal(MSG_ADD_STUDENT, body, foot);
}

// תורם חדש — שם בלבד; התקופה נפתחת מתחילת שנת הלימודים, כך שכל תרומה בשנה זו בתוכה.
function openAddDonor(){
  openModal(MSG_ADD_DONOR,'<div class="frm-row frm-row-last"><label for="new-dn-name">שם</label><input id="new-dn-name" type="text" placeholder="שם התורם"></div>',
    '<button class="btn out" data-act="modal-close">ביטול</button><button class="btn" data-act="donor-add" data-ksave>'+icon('save')+'שמירה</button>');
}
function saveNewDonor(){
  var name=document.getElementById('new-dn-name').value.trim();
  if(!name){toast(MSG_NAME_REQUIRED, null, 'bad');return;}
  var row={client_id:pendingCid('donor',name),name:name,card_settings:{},periods:[{start:acadMonthKey(acadYearOf(dayToday()),YEAR_MONTHS[0]),end:null}],handled:null,cls:CLS_DONOR,cycle:null,deleted:false,deleted_at:null,deleted_by:null};
  if(!slLocalWrite('sl_students',row)){toast(MSG_CHANGE_NOT_SAVED,5000,'bad');return;}
  releaseCid('donor');
  return true;}

function saveNewStudent(){var name=document.getElementById('new-st-name').value.trim(),tuition=document.getElementById('new-st-tuition').value.replace(/,/g,'').trim(),cls=document.getElementById('new-st-cls').value;if(!name){toast(MSG_NAME_REQUIRED, null, 'bad');return;}if(CLS_PICK.indexOf(cls)<0){toast(MSG_CLS_REQUIRED, null, 'bad');return;}var per=PER.read(document.getElementById('modal'));if(per.err){toast(per.err, null, 'bad');return;}var cs={};var tuitionVal=parseInt(tuition,10);if(tuition&&(!isFinite(tuitionVal)||tuitionVal<0)){toast(MSG_TUITION_POSITIVE, null, 'bad');return;}if(tuition)cs.monthly_tuition=tuitionVal;
  var cid=pendingCid('student',[name,tuition,cls,JSON.stringify(per.ps)].join(' '));
  var row={client_id:cid,name:name,card_settings:cs,periods:per.ps,handled:null,cls:cls,cycle:slCycleFor(cls)||null,deleted:false,deleted_at:null,deleted_by:null};
  if(!slLocalWrite('sl_students',row)){toast(MSG_STUDENT_SAVE_FAIL,5000, 'bad');return;}
  releaseCid('student');
  return true;}

// מחיקה פיזית של תלמיד היא מחיקת כל היסטוריית הכספים שלו — המפתח הזר restrict רק עוצר אותה במסד.
function deleteStudent(){var s=scStudent();
 ask(MSG_DELETE,MSG_DEL_STUDENT_PRE+(s?s.name:MSG_DEL_STUDENT_ANON)+MSG_DEL_STUDENT_POST,MSG_DELETE, null, null, true).then(function(yes){
  if(!yes)return;
  if(!s){toast(MSG_STUDENT_MISSING2, null, 'warn');return;}
  var row=tombKill(Object.assign({},s));
  if(!slLocalWrite('sl_students',row,row.updated_at)){toast(MSG_DEL_NOT_SAVED,5000, 'bad');return;}
  pcCascadeDelete('sl_students',row);
  S.SC_STUDENT_ID=null;
  closeModal();
  shell.refreshUI();
  toast(navigator.onLine?MSG_STUDENT_DELETED:MSG_SAVED_LOCAL,4000, 'good');
  schedulePush();
});}

// ── המעבר השנתי ──
function openYearTransition(){
  var plan=slYearPlan();if(!plan){toast(MSG_YEAR_UNSET, null, 'warn');return;}
  var nb=plan.up.filter(function(s){return s.cls==='b';}).length,na=plan.up.length-nb;
  openModal(MSG_YEAR_ROLL_TITLE,
    '<div class="year-note">'+
      '<strong class="danger-strong">'+stIcon('warn')+'פעולה בלתי הפיכה!</strong><br>'+
      '• שיעור ג׳ ('+plan.grad.length+') — התקופה נסגרת ב'+esc(monthKeyLabel(plan.close))+', ועוברים לארכיון ('+esc(cycleLabel(plan.year))+')<br>'+
      '• שיעור ב׳ ⟵ שיעור ג׳ ('+nb+')<br>'+
      '• שיעור א׳ ⟵ שיעור ב׳ ('+na+')<br>'+
      ['s',CLS_DONOR].map(function(c){var n=S.STUDENTS.filter(function(s){return s.cls===c&&!s.deleted&&!studentArchived(s);}).length;
        return n?'• '+esc(CLS_NAME[c])+' ('+n+') — ללא שינוי<br>':'';}).join('')+
      '• שנת הלימודים: '+esc(cycleLabel(plan.year).replace('מחזור ',''))+' ⟵ '+esc(cycleLabel(plan.year+1).replace('מחזור ',''))+
      (plan.skip.length?'<br>• לא נסגרים — תקופה שמתחילה אחרי '+esc(monthKeyLabel(plan.close))+': '+plan.skip.map(function(s){return esc(s.name);}).join(', '):'')+
    '</div>'+
    '<div class="year-danger">לא ניתן לבטל פעולה זו לאחר האישור.</div>',
    '<button class="btn out" data-act="modal-close">ביטול</button>'+
    '<button class="btn danger" data-act="year-go">'+icon('cycle')+'בצע מעבר שנתי</button>');
}

function doYearTransition(){
  var plan=slYearPlan();if(!plan){toast(MSG_YEAR_UNSET, null, 'warn');return;}
  var n=slYearApply(plan);
  shell.refreshUI();
  if(n<0){toast(MSG_CHANGE_NOT_SAVED,5000,'bad');return;}
  toast(MSG_YEAR_ROLL_DONE+n+MSG_STUDENTS_UPDATED, null, 'good');
}

// הרשימה והכרטיס מתחלפים בנקודה אחת — תלמיד שנמחק במכשיר אחר מחזיר לרשימה.
// הכרטיס נפתח בחלון הכרטיס של הליבה (cardWinHTML, sc-win): הרקע, ✕ ו-Escape סוגרים ב-sc-back.
// רכיב הכרטיס אחד, וחונה ב-sc-main כשהחלון סגור.
function scRowOf(id){
  var rows=document.querySelectorAll('#sc-list .stu-open');
  for(var i=0;i<rows.length;i++){if(idEq(rows[i].getAttribute('data-id'),id))return rows[i].parentNode;}
  return null;
}

function _scWinClose(){
  var card=document.getElementById('sc-card'),park=document.getElementById('sc-main'),w=document.getElementById('sc-win');
  if(card&&park&&card.parentNode!==park)park.appendChild(card);
  if(w)w.remove();
}
function renderStudentPanel(){
  if(S.SC_STUDENT_ID&&!scStudent())S.SC_STUDENT_ID=null;
  renderStudentList();
  var row=S.SC_STUDENT_ID?scRowOf(S.SC_STUDENT_ID):null;
  // תלמיד שאינו ברשימה המוצגת (חיפוש, ארכיון) — הכרטיס נסגר
  if(!row){S.SC_STUDENT_ID=null;_scWinClose();return;}
  row.classList.add('is-open');
  var w=document.getElementById('sc-win');
  if(!w){
    document.body.insertAdjacentHTML('beforeend',cardWinHTML({id:'sc-win',close:'sc-back',label:(scStudent()||{}).name||''}));
    w=document.getElementById('sc-win');
  }
  var card=document.getElementById('sc-card'),inn=w.querySelector('.cw-in');
  if(card&&card.parentNode!==inn)inn.appendChild(card);
  renderStudentCard();
}
// המזהה נשמר כמחרוזת — client_id הוא טקסט, ו-parseInt עליו מחזיר NaN. לחיצה על התלמיד הפתוח — סוגרת.
function studentOpen(id){
  S.SC_STUDENT_ID=idEq(S.SC_STUDENT_ID,id)?null:String(id);
  renderStudentPanel();
}

// שיתוף הכרטיס כתמונות — כמו בגיוס (snapShare): הראשונה — מצב השנה (פירוט החודשים), ואחריה התשלומים, עד SNAP_TXN_MAX בתמונה;
// בכל תמונה הכותרת — השם, השיעור והמחזור; בלי הגדרות התלמיד, בלי כפתורי עריכה ובלי ההסבר הפנימי.
function scShare(){var s=scStudent();if(!s)return;var cy=acadYearOf(dayToday());
  var meta=[CLS_NAME[s.cls],cycleLabel(slCycleOf(s))].filter(Boolean).join(' • ');
  var hd=function(sub){return '<div class="snap-hd"><small>'+esc(SNAP_APP)+' · '+esc(acadYearHeb(cy))+'</small><h2>'+esc(s.name)+'</h2>'+(meta?'<small>'+esc(meta)+'</small>':'')+'</div>'+(sub?'<div class="snap-sub-t">'+esc(sub)+'</div>':'');};
  var pages=[hd(SNAP_YEAR)+'<div class="card snap-card">'+annualHTML(s,cy,true)+'</div>'];
  var yt=yearTxns(s,cy);
  for(var i=0;i<yt.length;i+=SNAP_TXN_MAX)pages.push(hd(SNAP_TXNS)+'<div class="card snap-card">'+txnListHTML(yt.slice(i,i+SNAP_TXN_MAX),false)+'</div>');
  snapShare(pages,SNAP_CARD+' '+s.name,SNAP_CARD+' · '+s.name);}

function studentBack(){S.SC_STUDENT_ID=null;renderStudentPanel();}

// ── כרטיס התלמיד ──
function renderStudentCard(){
  var s=S.STUDENTS.find(function(x){return idEq(x.client_id, S.SC_STUDENT_ID);});if(!s)return;
  // בפס — השם בלבד; השיעור, המחזור והתקופות — בעריכת פרטי התלמיד.
  document.getElementById('sc-meta').textContent=s.name;
  renderScAnnual();
}

// ── עריכת פרטי התלמיד — חלון מעל הכרטיס, כמו עריכת הכרטיס בגיוס: שמירה בכפתור, והמחיקה מתוכו ──
// שם · שכ״ל חודשי · שיעור · מחזור — ארבעה שווים בשורה אחת (בטלפון — שתיים); שכ״ל ריק — ברירת המחדל בטקסט הממלא; מתחתם תקופות הפעילות, ומתחתן שכר לתקופה — במראה משלו.
// תורם ו«השלמת חוב בוגרים» — השם בלבד; השלוחים — בלי מחזור.
// שכ״ל ריק — ברירת המחדל של השיעור, בטקסט הממלא: שיהיה ברור שלא הוזן שכר אישי.
function tuPh(cls){var d=slDefaultTuition({cls:cls});return d>0?'ברירת מחדל · '+fmt(d):'ברירת מחדל';}
function openStudentEdit(){
  var s=scStudent();if(!s)return;
  var cs=s.card_settings||{},free=!!CLS_NO_TUITION[s.cls];
  var body='<div class="se-row">'+
      '<label class="frm-row"><span class="frm-lbl">שם</span><input id="sc-edit-name" type="text" value="'+esc(s.name)+'"></label>'+
      (free?'':'<label class="frm-row"><span class="frm-lbl">שכ״ל חודשי</span><input id="sc-edit-tuition" type="text" inputmode="decimal" data-amt placeholder="'+esc(tuPh(s.cls))+'"></label>'+
      '<label class="frm-row"><span class="frm-lbl">שיעור</span><select id="sc-edit-cls" data-chg="sc-cls">'+clsOptions(s.cls)+'</select></label>'+
      '<label class="frm-row'+(CLS_NO_CYCLE[s.cls]?' hidden':'')+'" id="sc-cycle-row"><span class="frm-lbl">מחזור</span><select id="sc-edit-cycle">'+cycleOptions(slCycleOf(s),true)+'</select></label>')+
    '</div>'+
    (free?'':'<div class="frm-row"><span class="frm-lbl">תקופות פעילות</span><div id="sc-periods">'+PER.editorHTML(slPeriods(s))+'</div></div>'+
    '<div class="tp-box"><div class="tp-box-t">'+icon('cash')+'<span><b>שכר לתקופה</b> — חל רק בחודשים שבתקופה, ושאר החודשים לפי השכר הנקוב</span></div>'+
      '<div id="sc-tperiods">'+tpEditorHTML(slTuitionPeriods(s))+'</div></div>');
  openModal(s.cls===CLS_DONOR?MSG_DONOR_EDIT:'עריכת פרטי התלמיד',body,
    '<button class="btn out" data-act="modal-close">ביטול</button>'+
    '<button class="btn danger" data-act="student-del">'+icon('del')+'מחיקה</button>'+
    '<button class="btn" data-act="student-settings-save" data-ksave>'+icon('save')+'שמירה</button>');
  var t=document.getElementById('sc-edit-tuition');if(t)amtSet(t,cs.monthly_tuition||'');
}

// ── שכר לתקופה ──
// שורה לכל תקופה — סכום · «תחילה» · «סוף» («והלאה» — בלי סוף) · הסרה, ו«+ שכר לתקופה»; באותה צורה של עורך התקופות (per-row).
function tpOptions(cur,open){
  var ks=[],k=monthKeyAdd(monthKeyOf(dayToday()),-36);
  for(var i=0;i<=48;i++){ks.push(k);k=monthKeyAdd(k,1);}
  if(cur&&ks.indexOf(cur)<0){ks.push(cur);ks.sort();}
  return (open?'<option value=""'+(cur?'':' selected')+'>והלאה</option>':'')+
    ks.reverse().map(function(x){return '<option value="'+x+'"'+(x===cur?' selected':'')+'>'+esc(monthKeyLabel(x))+'</option>';}).join('');
}
function tpRowHTML(p){
  return '<div class="per-row tp-row" data-tp-row>'+
    '<label class="per-lbl">סכום<input aria-label="סכום חודשי" data-f="amount" data-amt type="text" inputmode="decimal" value="'+(p.amount==null?'':esc(String(p.amount)))+'" data-kent></label>'+
    '<label class="per-lbl">תחילה<select aria-label="חודש תחילה" data-f="start">'+tpOptions(p.start,false)+'</select></label>'+
    '<label class="per-lbl">סוף<select aria-label="חודש סוף" data-f="end">'+tpOptions(p.end||'',true)+'</select></label>'+
    '<button type="button" data-act="tp-remove" class="per-del" aria-label="הסרת השכר לתקופה">'+icon('close')+'</button>'+
  '</div>';
}
function tpEditorHTML(ps){
  return '<div class="per-list" data-tp-list>'+(ps||[]).map(tpRowHTML).join('')+'</div>'+
    '<button type="button" data-act="tp-add" class="per-add">+ שכר לתקופה</button>';
}
// שורה חדשה — החודש הנוכחי בלבד ובלי סכום: אינה נשמרת עד שממלאים סכום.
function tpAddRow(btn){var box=btn&&btn.previousElementSibling;if(box&&box.hasAttribute('data-tp-list')){var k=monthKeyOf(dayToday());box.insertAdjacentHTML('beforeend',tpRowHTML({start:k,end:k,amount:null}));}}
function tpRemoveRow(btn){var r=btn&&btn.closest('[data-tp-row]');if(r)r.remove();}
// שורה בלי סכום — טיוטה שאינה נשמרת; סוף לפני התחלה וסכום שאינו מספר — הודעה, ושום דבר אינו נשמר.
function tpRead(root){
  var ps=[],err='';
  (root||document).querySelectorAll('[data-tp-list] [data-tp-row]').forEach(function(r){
    var s=PER.norm(r.querySelector('[data-f="start"]').value),e=PER.norm(r.querySelector('[data-f="end"]').value),raw=r.querySelector('[data-f="amount"]').value.replace(/,/g,'').trim();
    if(!s||raw==='')return;
    var a=parseInt(raw,10);
    if(!isFinite(a)||a<0){err=err||MSG_TP_AMOUNT;return;}
    if(e&&e<s){err=err||MSG_TP_END_BEFORE;return;}
    ps.push({start:s,end:e||null,amount:a});
  });
  ps.sort(function(a,b){return a.start<b.start?-1:a.start>b.start?1:0;});
  return {ps:ps,err:err};
}

// ── תקופות הפעילות ──
// המפתח של תקופה — start: מפתח טבעי שהוא ערכו, ואין שתי תקופות באותו חודש התחלה.
function scStudent(){return S.STUDENTS.find(function(x){return idEq(x.client_id, S.SC_STUDENT_ID);});}

// ── הכרטיס השנתי ──
// השנה הנוכחית פרוסה תמיד; שנים קודמות — בהרחבה שמתחתיה, ורק כשיש בהן תנועה. כל שנה — אותו כרטיס.
function scYearsWithTxns(){
  var y={};S.TRANSACTIONS.forEach(function(t){if(t.student_client_id===S.SC_STUDENT_ID&&t.txn_date)y[acadYearOf(t.txn_date)]=1;});
  return Object.keys(y).map(Number);
}

// noTx — בלי חלק התשלומים (לשיתוף, שבו התשלומים בתמונות משלהם).
function annualHTML(s,year,noTx){
  var cs=s.card_settings||{},cur=year===acadYearOf(dayToday());
  var dist=calcDistribution(s.client_id,year),rows='',tR=0,tP=0;
  if(CLS_NO_TUITION[s.cls])return freeAnnualHTML(s,year,dist,noTx);
  // זיכוי שעבר משנה קודמת — המראה של החוב: שורה ראשונה בכחול, והסכום בעמודת «שולם»; הוא נפרס ראשון על החודשים ונכלל בתשלומים שלהם, ולכן אינו נוסף לסה״כ.
  if(dist.creditIn)rows+='<tr class="credit-row"><td class="month-cell">'+stIcon(icon('repeat'))+BAL_CREDIT_IN+'</td><td class="req-cell">—</td><td class="paid-cell">'+fmt(dist.creditIn)+'</td><td class="bal-cell credit-in">'+BAL_SPREAD+'</td></tr>';
  // חוב שעבר משנה קודמת — שורה ראשונה באדום: חובה שהתשלומים מכסים לפני החודשים (dist.debt).
  if(dist.debt){var db=dist.debt,dbb=db.paid-db.req;tR+=db.req;tP+=db.paid;
    rows+='<tr class="debt-row"><td class="month-cell">'+stIcon(icon('repeatBack'))+BAL_DEBT_IN+'</td><td class="req-cell">'+fmt(db.req)+'</td><td class="paid-cell">'+fmt(db.paid)+'</td><td class="bal-cell '+(dbb>=0?'amt-ok':'amt-bad')+'">'+(dbb>=0?'+':'')+fmt(dbb)+'</td></tr>';}
  YEAR_MONTHS.forEach(function(m){
    var i=dist[m]||{req:studentTuition(s,acadMonthKey(year,m)),paid:0};
    // מחוץ לתקופות — מקף בכל עמודה, באותו יישור כמו המספרים, והסיבה בתגית ליד החודש
    if(i.off){rows+='<tr class="month-off"><td class="month-cell">'+monthLabel(year,m)+'<span class="off-tag">לא בישיבה</span></td><td class="req-cell">—</td><td class="paid-cell">—</td><td class="bal-cell">—</td></tr>';return;}
    var b=i.paid-i.req;tR+=i.req;tP+=i.paid;var bc=b>=0?'amt-ok':i.paid>0?'amt-warn':'amt-bad';
    rows+='<tr><td class="month-cell">'+monthLabel(year,m)+'</td><td class="req-cell">'+fmt(i.req)+'</td><td class="paid-cell">'+fmt(i.paid)+'</td><td class="bal-cell '+bc+'">'+(b>=0?'+':'')+fmt(b)+'</td></tr>';
  });
  // המראה של השורות הראשונות — בסוף השנה, מה שעבר לשנה הבאה: חוב — יוצא מהדרישה; יתרת זכות — שורה בכחול, ויוצאת מהעודף.
  if(dist.debtOut){tR-=dist.debtOut;rows+='<tr class="debt-row"><td class="month-cell">'+stIcon(icon('repeatBack'))+BAL_DEBT_OUT+'</td><td class="req-cell">&#8722;'+fmt(dist.debtOut)+'</td><td class="paid-cell">—</td><td class="bal-cell">+'+fmt(dist.debtOut)+'</td></tr>';}
  // יתרת הזכות — כמו השורה של הזיכוי שעבר: הסכום בעמודת «שולם», בלי להיכנס לסה״כ — כי העודף אינו נכנס לסה״כ ממילא; היתרה שנשארה (dist.credit) — בלעדיו.
  if(dist.creditOut)rows+='<tr class="credit-row"><td class="month-cell">'+stIcon(icon('repeat'))+BAL_CREDIT_OUT+'</td><td class="req-cell">—</td><td class="paid-cell">'+fmt(dist.creditOut)+'</td><td class="bal-cell credit-in">'+BAL_MOVED+'</td></tr>';
  var tb=tP-tR,tf='<tr class="sum-row"><td>סה"כ</td><td class="req-cell">'+fmt(tR)+'</td><td class="paid-cell">'+fmt(tP)+'</td><td class="bal-cell '+(tb>=0?'amt-ok':'amt-bad')+'">'+(tb>=0?'+':'')+fmt(tb)+'</td></tr>';
  var html='<div class="table-scroll"><table class="tbl"><thead><tr><th>חודש</th><th class="num">דרישה</th><th class="num">שולם</th><th class="num">יתרה</th></tr></thead><tbody>'+rows+'</tbody><tfoot>'+tf+'</tfoot></table></div>';
  // יתרת זכות מוצגת בשורה נפרדת ובצבע נפרד — אינה נכנסת ל«סה״כ שולם» ואינה מקזזת את שורת החוב.
  var cr=distCredit(dist);
  if(cr>0)html+='<div class="credit-note"><span>'+stIcon(icon('repeat'))+BAL_CREDIT+'</span><span>&#8362;'+fmt(cr)+'</span></div>'+
    '<div class="credit-sub">שולם מעבר לסך החיוב בטווח החודשים של התלמיד בשנה זו. אינה חוב שלילי ואינה מקוזזת מסך החוב. להעברתה לשנה הבאה — רשום בשנה הבאה תנועה באמצעי «'+esc(CREDIT_METHOD)+'».</div>';
  // המראה — יתרת חובה: רק בשנה שנגמרה, כשנשאר חוב שלא עבר לשנה הבאה; בשנה הנוכחית היתרה השלילית היא חודשים שטרם הגיעו.
  if(!cur&&tb<0)html+='<div class="credit-note debt-note"><span>'+stIcon(icon('repeatBack'))+BAL_DEBT+'</span><span>&#8362;'+fmt(-tb)+'</span></div>'+
    '<div class="credit-sub">נשאר לתשלום מהשנה הזו. להעברתה לשנה הבאה — רשום בשנה הבאה תנועה באמצעי «'+esc(DEBT_METHOD)+'».</div>';
  if(noTx)return html;
  var yt=yearTxns(s,year);
  html+='<div class="sc-part"><div class="sc-sub-title">תשלומים בשנה זו</div>'+(txnListHTML(yt,false)||'<div class="empty">אין תשלומים בשנה זו</div>')+'</div>';
  return html;
}

// בלי שכר חודשי — חודש ושולם בלבד, והתשלומים.
function yearTxns(s,year){return slSortTxns(S.TRANSACTIONS.filter(function(t){return t.student_client_id===s.client_id&&acadYearOf(t.txn_date)===year;}), true);}
function freeAnnualHTML(s,year,dist,noTx){
  var rows='',tP=0;
  YEAR_MONTHS.forEach(function(m){var p=(dist[m]&&dist[m].paid)||0;tP+=p;
    rows+='<tr><td class="month-cell">'+monthLabel(year,m)+'</td><td class="paid-cell">'+(p?fmt(p):'—')+'</td></tr>';});
  var yt=yearTxns(s,year);
  var tbl='<div class="table-scroll"><table class="tbl"><thead><tr><th>חודש</th><th class="num">שולם</th></tr></thead><tbody>'+rows+'</tbody>'+
    '<tfoot><tr class="sum-row"><td>סה"כ</td><td class="paid-cell">'+fmt(Math.round(tP*100)/100)+'</td></tr></tfoot></table></div>';
  if(noTx)return tbl;
  return tbl+'<div class="sc-part"><div class="sc-sub-title">תשלומים בשנה זו</div>'+(txnListHTML(yt,false)||'<div class="empty">אין תשלומים בשנה זו</div>')+'</div>';
}

function renderScAnnual(){
  var s=scStudent();if(!s)return;
  var cy=acadYearOf(dayToday());
  document.getElementById('sc-annual-title').textContent='כרטיס שנתי · '+acadYearHeb(cy);
  document.getElementById('sc-annual').innerHTML=annualHTML(s,cy);
  var past=slSortYears(scYearsWithTxns().filter(function(y){return y<cy;})).reverse();
  document.getElementById('sc-past-wrap').classList.toggle('hidden',!past.length);
  document.getElementById('acc-sc-past').innerHTML=past.map(function(y){
    return '<div class="sc-past-year"><div class="sc-sub-title">'+esc(acadYearHeb(y))+'</div>'+annualHTML(s,y)+'</div>';}).join('');
}

// בחירת שיעור בכרטיס ממלאת את המחזור מהחישוב — והבורר נשאר לעריכה ידנית.
function scClsChanged(){
  var cls=document.getElementById('sc-edit-cls').value;
  document.getElementById('sc-cycle-row').classList.toggle('hidden',!!CLS_NO_CYCLE[cls]);
  var t=document.getElementById('sc-edit-tuition');if(t)t.placeholder=tuPh(cls);
  var c=slCycleFor(cls);if(!c)return;
  document.getElementById('sc-edit-cycle').innerHTML=cycleOptions(c,true);
}

// פרטי התלמיד — נשמרים בכפתור שבחלון העריכה; קלט שאינו תקין — הודעה, והחלון נשאר פתוח.
function saveStudentSettings(){
  var s=S.STUDENTS.find(function(x){return idEq(x.client_id, S.SC_STUDENT_ID);});if(!s){toast(MSG_STUDENT_MISSING2, null, 'warn');return;}
  var name=document.getElementById('sc-edit-name').value.trim();
  if(!name){toast(MSG_NAME_REQUIRED, null, 'bad');return;}
  if(CLS_NO_TUITION[s.cls]){
    if(name===s.name)return true;
    if(!slLocalWrite('sl_students',Object.assign({},s,{name:name}))){toast(MSG_SETTINGS_NOT_SAVED,5000, 'bad');return;}
    return true;
  }
  var tuition=document.getElementById('sc-edit-tuition').value.replace(/,/g,'').trim(),cls=document.getElementById('sc-edit-cls').value,cycle=CLS_NO_CYCLE[cls]?null:(parseInt(document.getElementById('sc-edit-cycle').value,10)||null);
  if(CLS_PICK.indexOf(cls)<0){toast(MSG_CLS_REQUIRED, null, 'bad');return;}
  var cs=Object.assign({},s.card_settings||{});
  // אימות מפורש — שדה טקסט מעביר קלט פגום כמות שהוא, ו-parseInt בלי אימות כותב NaN לתוך card_settings.
  var tuitionVal=parseInt(tuition,10);
  if(tuition&&(!isFinite(tuitionVal)||tuitionVal<0)){toast(MSG_TUITION_POSITIVE, null, 'bad');return;}
  if(tuition)cs.monthly_tuition=tuitionVal;else delete cs.monthly_tuition;
  // השדה הישן «חוב משנים קודמות» ירד — החוב נרשם כתנועה בסעיף המערכת DEBT_METHOD.
  delete cs.prev_debt;delete cs.prev_debt_note;
  var box=document.getElementById('modal');
  var tp=tpRead(box);if(tp.err){toast(tp.err, null, 'bad');return;}
  if(tp.ps.length)cs.tuition_periods=tp.ps;else delete cs.tuition_periods;
  var per=PER.read(box);if(per.err){toast(per.err, null, 'bad');return;}
  var row=Object.assign({},s,{name:name,card_settings:cs,cls:cls,cycle:cycle,periods:per.ps});
  if(JSON.stringify([row.name,row.card_settings,row.cls,row.cycle,row.periods])===JSON.stringify([s.name,s.card_settings||{},s.cls,s.cycle==null?null:s.cycle,slPeriods(s)]))return true;
  if(!slLocalWrite('sl_students',row)){toast(MSG_SETTINGS_NOT_SAVED,5000, 'bad');return;}
  return true;
}

export { openAddDonor, saveNewDonor, openStudentEdit, scShare, deleteStudent, tpAddRow, tpRemoveRow, doYearTransition, openAddStudent, openStudentsManage, openYearTransition,
         renderScAnnual, renderStudentPanel,
         saveNewStudent, saveStudentSettings, scClsChanged, screenStudentHTML, studentArchiveToggle,
         studentBack, studentOpen, studentSearch };
