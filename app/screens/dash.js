// app/screens/dash.js — לוח הבקרה
import { DAY_MONTHS, dayNoon, dayToday } from '../../core/util.js';
import { esc, openModal, toast } from '../../core/ui.js';
import { MIRROR } from '../../core/mirror.js';
import { newClientId, schedulePush } from '../../core/sync.js';
import { CLS_NAME, DISCOUNT_GOAL, DISC_INSTEAD, DISC_NONE, DISC_TITLE, DISC_TOTAL, KPI_COLS, KPI_GEN, KPI_INFO, KPI_TODAY, KV_TABLE, SNAP_APP, SNAP_DISC_MAX, SNAP_SHARE, MSG_CHANGE_NOT_SAVED, YEAR_MONTHS } from '../constants.js';
import { S } from '../state.js';
import { icon } from '../icons.js';
import { motionFill, motionSet } from '../motion.js';
import { snapShare } from '../../core/snap.js';
import { richHTML } from '../../core/rich.js';
import { acadMonthKey, acadYearHeb, acadYearOf, countInMonth, fmt, isCreditTxn, isDebtTxn, monthKeyOf, studentDebtIn, studentCreditIn, monthLabel,
         slDefaultTuition, slHasTuition, slLocalWrite, slStudentGroups, studentInMonth, studentTuition } from '../domain.js';

// הצורה המקוצרת נגזרת מהרשימה שבליבה — שם של עד ארבע אותיות נשאר, וארוך ממנו — שלוש וגרש.
var MONTH_HE_SHORT=DAY_MONTHS.map(function(n){return n.length<=4?n:n.slice(0,3)+'׳';});

// כרטיס לכל בסיס — מול שכר מלא · מול השכר שנקבע: הכותרת וכפתור המידע שלה, «עד החודש» בטבעת גדולה, ולצדה שני פסים — סליקה בפועל · מתוך השנה כולה.
var KPI_RINGS=[['עד החודש',0],['סליקה בפועל',1],['מתוך השנה כולה',2]];
function kpiCardHTML(k,ids){var x=KPI_INFO[k];
  return '<div class="kpi-card"><div class="kpi-card-h"><span>'+esc(x.t)+'</span><button type="button" class="kpi-info" data-act="kpi-info" data-k="'+k+'" aria-label="מה מחושב כאן — '+esc(x.t)+'">'+icon('info')+'</button></div>'+
    '<div class="kpi-trio">'+KPI_RINGS.map(function(r){var id=ids[r[1]],p='id="dk-ring'+id+'"',b='<b id="dk-pct'+id+'">—</b>',l='<span class="kpi-l">'+r[0]+'</span>';
      return r[1]?'<div class="kbar" '+p+'>'+l+b+'<i></i></div>':'<div class="kpi-main"><div class="ring" '+p+'>'+b+'</div>'+l+'</div>';}).join('')+'</div></div>';}
// ההסבר — חזותי: למעלה הכלל, זהה בשני הכרטיסים חוץ מהבסיס (מודגש); ומתחת שלוש עמודות — לכל טבעת שני פסים על ציר השנה:
// עד היכן נספרת החובה ועד היכן התשלומים, וקו «היום». החלק שאחרי היום בפס התשלומים — חיוור: מה שנרשם מראש.
function kpiNowFrac(){var nowK=dayToday().slice(0,7),i=YEAR_MONTHS.findIndex(function(m){return acadMonthKey(S.DASH_YEAR,m)===nowK;});
  return i<0?(nowK>acadMonthKey(S.DASH_YEAR,YEAR_MONTHS[YEAR_MONTHS.length-1])?1:5/12):(i+1)/YEAR_MONTHS.length;}
function kpiBar(kind,span,lbl,f){var w=span==='all'?100:Math.round(f*100);
  return '<div class="ki-bar"><span class="ki-bl">'+(kind==='due'?KPI_GEN.due[0]:KPI_GEN.pay[0])+'</span><div class="ki-track"><i class="ki-fill ki-'+kind+'" style="width:'+w+'%"></i>'+
    (kind==='pay'&&span==='all'&&f<1?'<i class="ki-ahead" style="inset-inline-start:'+Math.round(f*100)+'%"></i>':'')+'<i class="ki-now" style="inset-inline-start:'+Math.round(f*100)+'%"></i></div><span class="ki-bv">'+esc(lbl)+'</span></div>';}
function openKpiInfo(k){var x=KPI_INFO[k];if(!x)return;var g=KPI_GEN,f=kpiNowFrac(),fy=Math.round(f*100);
  // הכלל — זהה בשתי הקבוצות: שורת בסיס (אייקון בצבע האפליקציה), ועוד מה שעבר משנה קודמת (פלוס כחול), ופחות מה שעבר לשנה הבאה (מינוס ורוד).
  function term(op,ico,t){return '<div class="ki-term"><span class="ki-op ki-'+op+'">'+icon(ico)+'</span><span>'+t+'</span></div>';}
  function eq(r,base,ico){return '<div class="ki-eq"><b class="ki-k">'+esc(r[0])+'</b>'+term('base',ico,base)+term('plus','plus',esc(r[2]))+term('minus','minus',esc(r[3]))+'</div>';}
  var gen='<div class="ki-gen">'+eq(g.due,'<b class="kpi-diff">'+esc(x.basis)+'</b>'+esc(g.due[1]),x.ico)+eq(g.pay,esc(g.pay[1]),'txn')+'</div>';
  var cols='<div class="ki-cols">'+KPI_COLS.map(function(c){return '<div class="ki-col"><b class="ki-t">'+esc(c.t)+'</b>'+kpiBar('due',c.due,c.dueL,f)+kpiBar('pay',c.pay,c.payL,f)+'<small class="ki-n">'+esc(c.note)+'</small></div>';}).join('')+'</div>';
  var leg='<div class="ki-leg"><span><i class="ki-sw ki-due"></i>'+esc(g.due[0])+'</span><span><i class="ki-sw ki-pay"></i>'+esc(g.pay[0])+'</span><span><i class="ki-sw ki-ahead-sw"></i>'+esc(g.ahead)+'</span><span><i class="ki-sw ki-now-sw"></i>'+KPI_TODAY+'</span></div>';
  openModal(x.t,'<div class="ki">'+gen+cols+leg+'<p class="ki-note">'+esc(g.note)+'</p></div>','',icon('info'));}

// ההנחות של השנה — לכל תלמיד בכל חודש פעילות: שכר ברירת המחדל של השיעור פחות השכר שבכרטיס; חודשים רצופים באותו שכר — תקופה אחת.
// תקופה אחת — השכר ליד השיעור; שתיים ומעלה — שורת פירוט לכל תקופה. האחוז — שנתי, מכל חודשי הפעילות.
function discData(){var rows=[],defT=0,perT=0;
  S.STUDENTS.forEach(function(s){if(!slHasTuition(s))return;var d0=0,p0=0,parts=[],cur=null;
    YEAR_MONTHS.forEach(function(m){if(!studentInMonth(s,S.DASH_YEAR,m)){cur=null;return;}
      var d=slDefaultTuition(s),p=studentTuition(s,acadMonthKey(S.DASH_YEAR,m));d0+=d;p0+=p;
      if(d===p){cur=null;return;}
      if(cur&&cur.d===d&&cur.p===p){cur.to=m;cur.n++;}else{cur={from:m,to:m,d:d,p:p,n:1};parts.push(cur);}});
    defT+=d0;perT+=p0;if(d0!==p0)rows.push({s:s,disc:d0-p0,def:d0,parts:parts});});
  rows.sort(function(a,b){return b.disc-a.disc||String(a.s.name).localeCompare(String(b.s.name),'he');});
  return {rows:rows,defT:defT,perT:perT};}
function discPct(a,b){return b>0?Math.round(a/b*1000)/10:0;}
function discRowHTML(r){
  return '<div class="disc-row"><div class="disc-h"><span class="disc-name">'+esc(r.s.name)+'<small>'+esc(CLS_NAME[r.s.cls]||'')+(r.parts.length===1?' · ₪'+fmt(r.parts[0].p)+' '+DISC_INSTEAD+' ₪'+fmt(r.parts[0].d):'')+'</small></span>'+
    '<span class="disc-amt">₪'+fmt(r.disc)+'<small>'+discPct(r.disc,r.def)+'%</small></span></div>'+
    (r.parts.length<2?'':r.parts.map(function(p){var rng=MONTH_HE_SHORT[p.from]+(p.to!==p.from?'–'+MONTH_HE_SHORT[p.to]:'');
      return '<div class="disc-part"><span>'+rng+' · ₪'+fmt(p.p)+' '+DISC_INSTEAD+' ₪'+fmt(p.d)+'</span><span>'+fmt(p.d-p.p)+(p.n>1?' × '+p.n:'')+' = ₪'+fmt((p.d-p.p)*p.n)+'</span></div>';}).join(''))+'</div>';}
function discTotHTML(D){var tot=D.defT-D.perT;
  return '<div class="disc-tot"><span>'+DISC_TOTAL+'</span><span class="disc-amt '+(discPct(tot,D.defT)<DISCOUNT_GOAL?'amt-bad':'amt-ok')+'">₪'+fmt(tot)+'<small>'+discPct(tot,D.defT)+'% מתוך ₪'+fmt(D.defT)+'</small></span></div>';}
function openDiscList(){var D=discData();
  var body=D.rows.length?'<div class="disc-list">'+D.rows.map(discRowHTML).join('')+'</div>'+discTotHTML(D):'<p class="empty">'+DISC_NONE+'</p>';
  openModal(DISC_TITLE+' · '+acadYearHeb(S.DASH_YEAR),body,D.rows.length?'<button type="button" class="btn" data-act="disc-share">'+icon('share')+SNAP_SHARE+'</button>':'',icon('info'));}
// שיתוף רשימת ההנחות כתמונות — עד SNAP_DISC_MAX תלמידים בתמונה; הכותרת בכל אחת, והסה״כ באחרונה.
function discShare(){var D=discData(),t=DISC_TITLE+' · '+acadYearHeb(S.DASH_YEAR),pages=[];
  for(var i=0;i<D.rows.length;i+=SNAP_DISC_MAX){var last=i+SNAP_DISC_MAX>=D.rows.length;
    pages.push('<div class="snap-hd"><small>'+esc(SNAP_APP)+'</small><h2>'+esc(t)+'</h2></div><div class="card snap-card"><div class="disc-list">'+D.rows.slice(i,i+SNAP_DISC_MAX).map(discRowHTML).join('')+'</div>'+(last?discTotHTML(D):'')+'</div>');}
  if(pages.length)snapShare(pages,DISC_TITLE+' '+acadYearHeb(S.DASH_YEAR),t);}

function screenDashHTML() {
  return `
<div id="panel-dash" class="panel active">
  <div class="goal">
    <div class="goal-t"><b id="dk-got">—</b><span>נגבו מתוך יעד של <span id="dk-tgt">—</span></span></div>
    <div class="goal-b" id="dk-bar">${YEAR_MONTHS.map(function(m,i){return '<i style="--i:'+i+'"></i>';}).join('')}</div>
  </div>
  <div class="kpi-cards">${kpiCardHTML('students',[2,6,4])}${kpiCardHTML('due',[3,7,5])}
    <button type="button" class="kpi-card kpi-disc" id="dk-dcard" data-act="disc-list" aria-label="רשימת ההנחות"><span class="kpi-card-h"><span>הנחות</span></span>
      <span class="ring"><b id="dk-disc">—</b></span><span class="kpi-l">מתוך יעד של ${DISCOUNT_GOAL}%</span><i></i></button>
  </div>
  <div class="card">
    <div class="card-hdr notes-hdr">
      <button type="button" class="notes-tg" id="dash-notes-btn" data-act="dash-notes-open" aria-expanded="false" aria-controls="dash-notes-box"><h3>טיוטת הערות</h3></button>
      <span id="dash-notes-st" class="notes-st"></span>
      <span class="notes-bar" id="dash-notes-bar" hidden><button type="button" class="rich-cmd" data-rich-cmd="bold" data-rich-for="dash-notes" title="הדגשה (Ctrl+B)" aria-label="הדגשה"><b>B</b></button><button type="button" class="rich-cmd" data-rich-cmd="underline" data-rich-for="dash-notes" title="קו תחתון (Ctrl+U)" aria-label="קו תחתון"><u>U</u></button></span>
      <button type="button" class="notes-chev" data-act="dash-notes-open" aria-label="פתיחה או סגירה של הטיוטה">${icon('down')}</button>
    </div>
    <div class="card-body" id="dash-notes-box" hidden>${richHTML('dash-notes','',{bar:false,cls:'notes-ta',ph:'הערות, משימות ותזכורות',label:'טיוטת הערות',attrs:'data-inp="dash-notes" data-chg="dash-notes"'})}</div>
  </div>
  <div class="card">
    <div class="card-hdr">
      <h3>לוח שנתי</h3>
      <!-- ממשק RTL: קדימה בזמן = שמאלה. הכפתור הימני (הראשון ב-DOM) מוביל
           אחורה ולכן מסמן ימינה, והשמאלי קדימה ולכן מסמן שמאלה. -->
      <div class="year-nav">
        <button class="btn sm out ic" data-act="dash-prev-year" title="שנה קודמת" aria-label="שנה קודמת">${icon('prev')}</button>
        <span id="dash-year-label" class="year-label"></span>
        <button class="btn sm out ic" data-act="dash-next-year" title="שנה הבאה" aria-label="שנה הבאה">${icon('next')}</button>
      </div>
    </div>
    <table class="tbl msum" id="dash-sum"></table>
    <div class="dash-fold"><button type="button" class="btn" data-act="dash-fold" aria-haspopup="dialog">${icon('student')}<span>פירוט לפי תלמיד · <b id="dash-fold-n"></b></span></button></div>
  </div>
  <div class="card">
    <div class="card-hdr"><h3>גרף גביה חודשי</h3></div>
    <div class="card-body"><div id="dash-chart" class="dash-chart"></div></div>
  </div>
</div>
`;
}

// הפירוט לפי תלמיד — בחלון צף; נבנה בכל ציור, וחלון פתוח מתעדכן איתו.
var detTbl='';
function dashFold(){
  openModal('פירוט לפי תלמיד · '+acadYearHeb(S.DASH_YEAR),'<div class="dash-scroll"><table class="tbl pivot" id="dash-det">'+detTbl+'</table></div>','',icon('student'));
}

// מעבר בין השנים — כמו כניסה: הטבעות והפסים מתמלאים מחדש.
function dashPrevYear(){S.DASH_YEAR--;renderDash();motionFill();}

function dashNextYear(){S.DASH_YEAR++;renderDash();motionFill();}

// ── טיוטת הערות ──
// טקסט חופשי אחד, משותף לכל המכשירים — מפתח dash_notes ב-sl_settings, ומיזוג לפי updated_at כמו כל הגדרה.
// נשמר בהפסקת הקלדה וביציאה מהשדה; הציור אינו דורס שדה שמקלידים בו.
var notesTimer=null;
function renderDashNotes(){
  var ta=document.getElementById('dash-notes');if(!ta||document.activeElement===ta)return;
  ta.value=S.SETTINGS['dash_notes']||'';
}

// סגורה בכל כניסה, ולחיצה על הכותרת פותחת אותה כלפי מטה וסוגרת; הסגירה שומרת מה שנכתב.
function dashNotesToggle(){
  var b=document.getElementById('dash-notes-btn'),x=document.getElementById('dash-notes-box'),open=x.hidden;
  if(!open)dashNotesSave();
  x.hidden=!open;document.getElementById('dash-notes-bar').hidden=!open;b.setAttribute('aria-expanded',String(open));
}

function dashNotesSave(){
  clearTimeout(notesTimer);notesTimer=null;
  var ta=document.getElementById('dash-notes');if(!ta)return;
  var v=ta.value,st=document.getElementById('dash-notes-st');
  if(v===(S.SETTINGS['dash_notes']||''))return;
  var cur=(MIRROR[KV_TABLE]||[]).filter(function(r){return r&&r.key==='dash_notes';})[0];
  var row=Object.assign({},cur||{client_id:newClientId()},{key:'dash_notes',value:JSON.stringify(v)});
  if(!slLocalWrite(KV_TABLE,row)){toast(MSG_CHANGE_NOT_SAVED,5000,'bad');return;}
  S.SETTINGS['dash_notes']=v;
  if(st)st.textContent='נשמר';
  schedulePush();
}

function dashNotesInput(){
  var st=document.getElementById('dash-notes-st');if(st)st.textContent='';
  clearTimeout(notesTimer);notesTimer=setTimeout(dashNotesSave,1200);
}

// ── לוח הבקרה ──
// כל חודש מציג את סך התנועות לפי תאריך התנועה, בלי פריסה — השאלה כאן היא «כמה נגבה בחודש הזה».
// תנועה בסעיף CREDIT_METHOD או DEBT_METHOD אינה כסף שהתקבל ואינה נכנסת לסכום.
function txnMonth(t){return dayNoon(String(t.txn_date)).getMonth();}

// {student_client_id:{monthIdx:סכום}} — תנועות בפועל בלבד, בלי זיכויים.
function actualByMonth(year){
  var map={};
  S.TRANSACTIONS.forEach(function(t){
    if(isCreditTxn(t)||isDebtTxn(t)||!t.txn_date||acadYearOf(t.txn_date)!==year)return;
    var a=parseFloat(t.amount)||0;if(!a)return;
    var m=txnMonth(t);if(isNaN(m))return;
    if(!map[t.student_client_id])map[t.student_client_id]={};
    map[t.student_client_id][m]=Math.round(((map[t.student_client_id][m]||0)+a)*100)/100;
  });
  return map;
}

// היעד של הטבלה והגרף — לפי החובה: השכר שבכרטיס של כל תלמיד פעיל בחודש (studentTuition), כולל «שכר לתקופה».
function monthTarget(year,m){
  return S.STUDENTS.reduce(function(a,s){return a+(studentInMonth(s,year,m)?studentTuition(s,acadMonthKey(year,m)):0);},0);
}

// יעד הגבייה — 90%: הקו בגרף, וממנו הטבעת ירוקה.
var COLLECT_GOAL=90;
// סכום מקוצר לעמודה צרה — 93,806 ⟵ 93.8K, ומיליון ומעלה — 1.18M.
function fmtK(v){return v>=1e6?(v/1e6).toFixed(2)+'M':v>=1000?String(Math.round(v/100)/10).replace(/\.0$/,'')+'K':String(Math.round(v));}

function pctNum(got,target){return target>0?Math.round(got/target*100):null;}

// הגרף — קו: נקודה לכל חודש בצבע שלב ההתקדמות, ומעליה האחוז והסכום; הקו המקווקו — יעד הגבייה, וחודש שעוד לא הגיע ונרשמו בו תשלומים — בקו מקווקו חיוור.
// הקו מצויר ב-svg שנמתח לרוחב, והנקודות והכיתוב — מעליו, כך שהם באותו גודל בכל מסך.
function lineHTML(rows){
  var n=rows.length,top=Math.max.apply(null,rows.map(function(r){return r.on?r.p:0;}).concat(110));
  function x(i){return Math.round((n-i-.5)/n*1000)/10;}function y(p){return Math.round((100-p/top*100)*10)/10;}
  var pts=[];rows.forEach(function(r,i){if(r.on)pts.push([x(i),y(r.p),r]);});
  if(!pts.length)return '<p class="empty">עדיין אין גבייה בשנה זו</p>';
  function path(l){return l.map(function(q,i){if(!i)return 'M'+q[0]+' '+q[1];var o=l[i-1],m=(q[0]+o[0])/2;return 'C'+m+' '+o[1]+' '+m+' '+q[1]+' '+q[0]+' '+q[1];}).join('');}
  // הרקע רציף לאורך כל החודשים; והקו — מה שהתקבל, ומה שנרשם מראש לחודשים הבאים, בלי קו ביניהם: המעבר אינו ירידה בגבייה.
  var seg=pts.length<2?'':'<path class="lc-area" d="'+path(pts)+'L'+pts[pts.length-1][0]+' 100L'+pts[0][0]+' 100Z"/>'+
    [false,true].map(function(a){var l=pts.filter(function(q){return !!q[2].ahead===a;});return l.length<2?'':'<path class="lc-line" d="'+path(l)+'"/>';}).join('');
  return '<div class="lc" role="img" aria-label="אחוז הגבייה החודשי מול יעד הגבייה"><i class="lc-goal" style="--y:'+y(COLLECT_GOAL)/100+'"><small>יעד '+COLLECT_GOAL+'%</small></i><div class="lc-scroll"><div class="lc-in"><div class="lc-plot"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">'+
    seg+'</svg>'+
    // הכיתוב מעל הנקודה; ובשפל שבקו — מתחתיה, כדי שהקו לא יעבור עליו.
    pts.map(function(q,i){var r=q[2],a=pts[i-1],b=pts[i+1],low=q[1]<75&&(!a||a[1]<q[1])&&(!b||b[1]<q[1]);return '<span class="lc-pt '+stageCls(r.p)+(low?' low':'')+'" style="left:'+q[0]+'%;top:'+q[1]+'%" title="'+esc(r.txt)+'"><b>'+r.pct+'</b><small>'+r.sum+'</small></span>';}).join('')+'</div>'+
    '<div class="lc-x">'+rows.map(function(r){return '<span'+(r.now?' class="now"':'')+'>'+r.lab+'</span>';}).join('')+'</div></div></div></div>';
}
// בטלפון — חצי שנה ברוחב המסך, והשאר בגרירה: נפתח בחצי שבו החודש הנוכחי, וציור חוזר אינו מזיז; הקצה שיש מעבר לו עוד חודשים — מתעמעם.
var lcYear=null;
function lcScroll(ch,keep){
  var sc=ch.querySelector('.lc-scroll');lcYear=S.DASH_YEAR;if(!sc)return;
  var now=[].indexOf.call(ch.querySelectorAll('.lc-x span'),ch.querySelector('.lc-x .now'));
  sc.scrollLeft=keep!==null?keep:now>5?-sc.scrollWidth:0;
  function edge(){var at=-sc.scrollLeft,max=sc.scrollWidth-sc.clientWidth;sc.classList.toggle('more-s',at>4);sc.classList.toggle('more-e',at<max-4);}
  sc.addEventListener('scroll',edge,{passive:true});new ResizeObserver(edge).observe(sc);
}
function stageCls(p){return p<25?'st-1':p<50?'st-2':p<90?'st-3':'st-4';}

function pctText(got,target){var p=pctNum(got,target);return p===null?'—':p+'%';}

// טבעת או פס בצבע שלב ההתקדמות, כמו המד בגיוס: מתחת ל-25 אדום · מתחת ל-50 חרדל · מתחת ל-90 כחול · מ-90 — היעד הושג, ירוק
function paintRing(ringId,txtId,pn,title,aria){
  var rg=document.getElementById(ringId),txt=pn===null?'—':pn+'%',base=rg.className.split(' ')[0];
  motionSet(ringId,pn,function(v){
    document.getElementById(txtId).textContent=v===null?'—':Math.round(v)+'%';
    rg.className=base+(v===null?'':' '+stageCls(v));
    rg.style.setProperty('--p',v===null?0:Math.max(0,Math.min(100,v)));
  });
  rg.title=title;rg.setAttribute('aria-label',aria+' '+txt);rg.setAttribute('role','img');
}


function ofTargetTitle(got,target){return 'נגבה ‎'+fmt(got)+'‎ מתוך יעד ‎'+fmt(target)+'‎';}

function renderDash(){
  if(S.DASH_YEAR===null)S.DASH_YEAR=acadYearOf(dayToday());
  document.getElementById('dash-year-label').textContent=acadYearHeb(S.DASH_YEAR);
  // שורה לכל תלמיד שהיה פעיל בחודש כלשהו בשנה, או שנרשמה לו בה תנועה — כך סכום העמודה שווה לסך התנועות.
  var actual=actualByMonth(S.DASH_YEAR);
  var act=S.STUDENTS.filter(function(s){return actual[s.client_id]||YEAR_MONTHS.some(function(m){return studentInMonth(s,S.DASH_YEAR,m);});});
  var curK=dayToday().slice(0,7);
  var hdr='<tr><th class="stu">תלמיד</th>';
  YEAR_MONTHS.forEach(function(m){
    hdr+='<th class="num mo'+(acadMonthKey(S.DASH_YEAR,m)===curK?' now':'')+'" title="'+esc(monthLabel(S.DASH_YEAR,m))+'">'+MONTH_HE_SHORT[m]+'</th>';
  });
  hdr+='<th class="num tot">סה"כ</th></tr>';

  // שורה לכל תלמיד, קבוצה לכל שיעור, והסכומים לכל עמודה.
  function body(list){
    var rows='',colT={},grand=0;
    slStudentGroups(list).forEach(function(g){
    var gRows='',gSum=0;
    g.rows.forEach(function(s){
      var mm=actual[s.client_id]||{},tot=0,cellsHTML='',defT=slDefaultTuition(s);
      YEAR_MONTHS.forEach(function(m){
        var v=mm[m]||0;tot+=v;colT[m]=Math.round(((colT[m]||0)+v)*100)/100;
        // חודש מחוץ לטווח מוצג כ-'·' רק כשאין בו תנועה — כך סכום העמודה שווה בדיוק לסך תנועות החודש.
        if(!v&&!studentInMonth(s,S.DASH_YEAR,m)){
          cellsHTML+='<td class="num mo" title="מחוץ לתקופות הפעילות של התלמיד"><span class="hm out"></span></td>';return;
        }
        var extra=v&&!studentInMonth(s,S.DASH_YEAR,m)?' title="תנועה בחודש שמחוץ לתקופות הפעילות של התלמיד"':'';
        // משבצת אחידה לכל תא: חודש שעוד לא הגיע, או בלי תשלום למי שאין לו שכר — ריקה; וחודש שהגיע ולא שולם בו — 0 באדום.
        if(!v){var ahead=acadMonthKey(S.DASH_YEAR,m)>curK,miss=!ahead&&defT>0;
          cellsHTML+='<td class="num mo"'+(miss?' title="לא שולם"':'')+'><span class="hm'+(miss?' none':'')+'">'+(miss?'0':'')+'</span></td>';return;}
        // סכום מלא — ירוק; וסכום שמתחת לשכר ברירת המחדל של השיעור — צהוב: הנחה, תשלום חלקי, או חודש שלא הושלם.
        cellsHTML+='<td class="num mo"'+extra+'>'+'<span class="hm '+(v<defT?'part':'full')+'">'+fmt(v)+'</span></td>';
      });
      grand=Math.round((grand+tot)*100)/100;gSum=Math.round((gSum+tot)*100)/100;
      gRows+='<tr><td class="stu">'+esc(s.name)+'</td>'+cellsHTML+'<td class="num tot">'+(tot?fmt(tot):'—')+'</td></tr>';
    });
    rows+='<tr class="grp"><td class="stu" colspan="13">'+esc(g.label||'ללא שיעור')+'</td><td class="num tot">'+(gSum?fmt(gSum):'—')+'</td></tr>'+gRows;
    });
    return {rows:rows,colT:colT,grand:grand};
  }
  document.getElementById('dash-fold-n').textContent=act.length;
  var main=body(act),colT=main.colT,grand=main.grand;
  detTbl='<thead>'+hdr+'</thead><tbody class="det">'+(main.rows||'<tr><td class="stu">—</td><td class="num" colspan="13">אין תלמידים פעילים</td></tr>')+'</tbody>';
  var det=document.getElementById('dash-det');if(det)det.innerHTML=detTbl;

  // נגבה ויעד מוצגים מעל האחוז — שני המספרים שמהם הוא נגזר.
  var tgt={},grandTgt=0;
  YEAR_MONTHS.forEach(function(m){tgt[m]=monthTarget(S.DASH_YEAR,m);grandTgt+=tgt[m];});
  // הסיכום — שורה לכל חודש: פס הנגבה מתוך היעד בצבע שלב ההתקדמות, האחוז, והסכומים באלפים (K) — הסכום המלא בריחוף.
  function sumRow(cls,lab,g,t,n,ahead){
    var p=pctNum(g,t),no=p===null||(!g&&ahead),st=no?'':stageCls(p);
    return '<tr class="'+cls+(!g&&ahead?' ahead':'')+'" title="'+ofTargetTitle(g,t)+'"><th scope="row">'+lab+'</th>'+
      '<td class="ms-b"><i class="'+st+'" style="--p:'+(no?0:Math.min(100,p))+'%"><s></s>'+(!no&&g>t?'<em title="מעל היעד: +'+fmtK(g-t)+'">'+icon('star')+'</em>':'')+'</i></td><td class="ms-g">'+(no?'':pctText(g,t))+'</td>'+
      '<td class="ms-g">'+(g?fmtK(g):'')+'</td><td>'+(t?fmtK(t):'')+'</td><td>'+(n||'')+'</td></tr>';
  }
  var yearCnt=S.STUDENTS.filter(function(s){return slHasTuition(s)&&YEAR_MONTHS.some(function(m){return studentInMonth(s,S.DASH_YEAR,m);});}).length;
  var tf='<thead><tr><th>חודש</th><th class="ms-b"></th><th>אחוז</th><th>נגבה</th><th title="השכר שבכרטיס של כל תלמיד פעיל בחודש — השכר שנקבע">יעד</th><th title="מספר התלמידים הפעילים בחודש, לפי תקופות הפעילות; ובסה״כ — מי שהיה פעיל בשלב כלשהו בשנה">פעילים</th></tr></thead><tbody>'+
    YEAR_MONTHS.map(function(m){var k=acadMonthKey(S.DASH_YEAR,m);return sumRow(k===curK?'now':'',MONTH_HE_SHORT[m],colT[m]||0,tgt[m],countInMonth(S.DASH_YEAR,m),k>curK);}).join('')+
    sumRow('tot','סה״כ',grand,grandTgt,yearCnt,false)+'</tbody>';
  document.getElementById('dash-sum').innerHTML=tf;
  // חוב שעבר משנה קודמת — תנועות בסעיף DEBT_METHOD בשנה המוצגת: מוסיף ליעד השנתי ולחובה שבטבעות.
  // ובמראה — מה שעבר מהשנה המוצגת לשנה הבאה: חוב יוצא מהחובה, ויתרת זכות יוצאת מהתשלומים (תנועות השנה הבאה).
  function prevDebt(s){return studentDebtIn(s.client_id,S.DASH_YEAR)-studentDebtIn(s.client_id,S.DASH_YEAR+1);}
  function creditOut(s){return studentCreditIn(s.client_id,S.DASH_YEAR+1);}
  var debtSum=S.STUDENTS.reduce(function(a,s){return a+(slHasTuition(s)?prevDebt(s):0);},0),yearTgt=grandTgt+debtSum;
  var outSum=S.STUDENTS.reduce(function(a,s){return a+creditOut(s);},0);
  // כרטיס היעד וההנחות — הנגבה של עמודת הסה״כ, והיעד — של הטבלה ועוד החוב משנים קודמות.
  var got=Math.round((grand-outSum)*100)/100;
  document.getElementById('dk-tgt').textContent=yearTgt?fmt(yearTgt)+' ₪':'—';
  motionSet('dk-got',got,function(v){
    document.getElementById('dk-got').textContent=fmt(v===got?got:Math.round(v))+' ₪';
    document.getElementById('dk-bar').style.setProperty('--p',yearTgt>0?Math.max(0,Math.min(100,v/yearTgt*100)):0);
  });
  // ההנחה בכרטיסים — בכל חודשי הפעילות של השנה: כמה השכר שבכרטיס נמוך משכר ברירת המחדל של השיעור; בלי קשר לגבייה. הטבעת — מתוך היעד, 10%.
  var DD=discData(),defT=DD.defT,perT=DD.perT;
  var disc=defT>0?discPct(defT-perT,defT):null,de=document.getElementById('dk-disc');
  motionSet('dk-disc',disc,function(v){
    de.textContent=v===null?'—':(v===disc?disc:v.toFixed(1))+'%';
    // ירוק — רק משהושג היעד כולו (10% ומעלה), ולא מ-90% ממנו כמו בגבייה
    var dc=document.getElementById('dk-dcard'),p=v===null?0:Math.max(0,Math.min(100,v/DISCOUNT_GOAL*100)),st=v===null?'':' '+stageCls(p<100?Math.min(p,89):p);
    dc.style.setProperty('--p',p);dc.className='kpi-card kpi-disc'+st;de.parentNode.className='ring'+st;
  });
  de.parentNode.title=disc===null?'':'הנחה בכרטיסים ‎'+fmt(Math.round(defT-perT))+'‎ מתוך ‎'+fmt(defT)+'‎ לפי שכר ברירת המחדל';
  // שלושה זוגות, באותו חישוב: החובה — מתחילת השנה ועד סוף הטווח, ועוד החוב שעבר משנה קודמת; והתשלומים שתאריכם עד סוף הטווח, כולל זיכוי מיתרה.
  // «עד החודש» — שני הטווחים עד סוף החודש הנוכחי; «כולל מראש» — החובה עד החודש, והתשלומים — כל מה שנרשם לשנה; «עד סוף השנה» — השנה כולה.
  // השכר: «מול שכר מלא» — שכר ברירת המחדל של השיעור; «מול השכר שנקבע» — השכר שבכרטיס (studentTuition).
  var nowK=dayToday().slice(0,7),endK=acadMonthKey(S.DASH_YEAR,YEAR_MONTHS[YEAR_MONTHS.length-1]);
  function paidTo(s,lim){var p=0;S.TRANSACTIONS.forEach(function(t){if(t.student_client_id===s.client_id&&t.txn_date&&!isDebtTxn(t)&&acadYearOf(t.txn_date)===S.DASH_YEAR&&monthKeyOf(t.txn_date)<=lim)p+=parseFloat(t.amount)||0;});return p;}
  // dl — עד איזה חודש החובה, pl — עד איזה חודש התשלומים.
  // כל תשלום נספר במלואו — גם עודף מעבר לשנה כולה, כמו תרומה (ההעברה ליתרת זכות בשנה הבאה — ידנית), ועודף של תלמיד אחד מכסה על חוב של אחר.
  // ב«עד החודש» — לכל תלמיד עד גובה החובה שעד החודש, ועודף מעבר לשנה כולה — בחלקי החודשים שחלפו (עודף/12 לכל חודש).
  // כך באוגוסט — כשאין עוד חודשים הבאים — שלושת הזוגות מגיעים לאותה תוצאה.
  function owed(s,rate,lim){var d=prevDebt(s);YEAR_MONTHS.forEach(function(m){var k=acadMonthKey(S.DASH_YEAR,m);if(k<=lim&&studentInMonth(s,S.DASH_YEAR,m))d+=rate(s,k);});return d;}
  // החודשים שחלפו בשנת הלימודים, כולל הנוכחי (באוגוסט — 12; בשנה שהסתיימה — 12).
  var elapsed=YEAR_MONTHS.filter(function(m){return acadMonthKey(S.DASH_YEAR,m)<=nowK;}).length;
  function cover(rate,dl,pl,ahead){
    var due=0,cov=0;
    S.STUDENTS.forEach(function(s){
      var p=paidTo(s,pl)-creditOut(s);
      if(!slHasTuition(s)){cov+=p;return;}
      var d=owed(s,rate,dl);due+=d;
      if(ahead){cov+=p;return;}
      // עד החודש — מה ששולם עד היום, עד גובה החובה שעד היום; ועודף מעבר לשנה כולה — מתחלק ל-12, ונספרים החלקים של החודשים שחלפו.
      var yr=owed(s,rate,endK);
      cov+=Math.min(p,d)+Math.max(0,p-yr)*elapsed/12;
    });
    return {due:due,cov:Math.round(cov*100)/100};
  }
  var byDef=function(s){return slDefaultTuition(s);},byCard=function(s,k){return studentTuition(s,k);};
  [['2',byDef,nowK,nowK,'עד החודש'],['3',byCard,nowK,nowK,'עד החודש'],['6',byDef,nowK,endK,'סליקה בפועל'],['7',byCard,nowK,endK,'סליקה בפועל'],
   ['4',byDef,endK,endK,'מתוך השנה כולה'],['5',byCard,endK,endK,'מתוך השנה כולה']].forEach(function(r){
    var c=cover(r[1],r[2],r[3],r[2]!==r[3]||r[2]===endK),stu=r[1]===byDef;r=[r[0],r[1],r[3],r[4]];
    paintRing('dk-ring'+r[0],'dk-pct'+r[0],pctNum(c.cov,c.due),c.due?(stu?'נגבה':'שולם')+' ‎'+fmt(c.cov)+'‎ מתוך ‎'+fmt(c.due)+'‎ '+r[3]+(stu?', לפי שכר ברירת המחדל':', לפי השכר שבכרטיס'):'אין עדיין חודשים שחלפו','אחוז הגבייה '+r[3]);
  });

  // הגרף — אחוז הגבייה של כל חודש.
  var ch=document.getElementById('dash-chart'),sc=ch.querySelector('.lc-scroll'),keep=sc&&lcYear===S.DASH_YEAR?sc.scrollLeft:null;
  ch.innerHTML=lineHTML(YEAR_MONTHS.map(function(m){
    var v=colT[m]||0,t=tgt[m]||0,k=acadMonthKey(S.DASH_YEAR,m);
    return {lab:MONTH_HE_SHORT[m],p:t>0?v/t*100:0,on:t>0&&(v>0||k<=curK),ahead:k>curK,now:k===curK,pct:pctText(v,t),sum:v?fmtK(v):'',
            txt:monthLabel(S.DASH_YEAR,m)+': '+pctText(v,t)+' — נגבה '+fmt(v)+' מתוך יעד '+fmt(t)};
  }));
  lcScroll(ch,keep);
  renderDashNotes();
}

export { dashFold, discShare, openDiscList, openKpiInfo, dashNextYear, dashNotesInput, dashNotesSave, dashNotesToggle, dashPrevYear, renderDash, screenDashHTML };
