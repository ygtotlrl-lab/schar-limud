// app/screens/txn.js — מסך התשלומים
import { MSG_DELETE, MSG_SAVED_LOCAL, dayToday, readNum } from '../../core/util.js';
import { idEq, schedulePush, tombKill } from '../../core/sync.js';
import { MIRROR } from '../../core/mirror.js';
import { amtSet, ask, closeModal, comboDef, comboHTML, comboSet, comboValue, esc, methodGridHTML, methodIcon, methodPick, openModal, receiptHTML, toast } from '../../core/ui.js';
import { BAL_CREDIT, BAL_DEBT, HINT_CREDIT, HINT_DEBT, HINT_NOT_INCOME, CREDIT_METHOD, DEBT_METHOD, LK_METHOD, MSG_DEL_NOT_SAVED, MSG_DEL_TXN_BODY,
         MSG_NEED_AMOUNT, MSG_PAY_DELETED, MSG_PAY_EDITED, MSG_PAY_MISSING,
         MSG_PAY_SAVE_FAIL, MSG_PICK_DATE,
         MSG_PICK_STUDENT_PLAIN, TXN_FILTER_ALL, TTL_TXN_EDIT } from '../constants.js';
import { S, shell } from '../state.js';
import { icon } from '../icons.js';
import { stIcon } from '../../core/icons.js';
import { acadYearHeb, acadYearOf, hasCreditItem, hasDebtItem, isCreditTxn, isCreditValue, isDebtTxn, isDebtValue, pendTxnTag, pendingCid, releaseCid,
         slLocalWrite, slLookups, slSortTxns, slSortTxnsLogged, studentInMonth, studentTuition } from '../domain.js';

function screenTxnHTML() {
  return `
<div id="panel-txn" class="panel" data-ks-area>
  <div class="card">
    <div class="card-hdr"><h3>הוספת תשלום</h3></div>
    <div class="card-body" data-ks>
      <div class="frm-row">
        <label>תלמיד</label>
        ${comboHTML('student', { id: 'txn-student', label: 'הקלד לחיפוש', placeholder: 'הקלד לחיפוש...' })}
      </div>
      <div class="frm-2">
        <div class="frm-row">
          <label for="txn-amount">סכום</label>
          <input id="txn-amount" type="text" inputmode="decimal" placeholder="0" data-amt>
        </div>
        <div class="frm-row">
          <label for="txn-date">תאריך</label>
          <input id="txn-date" type="date">
        </div>
      </div>
      <div class="frm-row">
        <span class="frm-lbl" id="txn-method-lbl">אמצעי תשלום</span>
        <input id="txn-method" type="hidden" value="">
        <div id="txn-method-chips"></div>
        <div id="txn-method-hint" class="hidden credit-sub"></div>
      </div>
      <div class="frm-row">
        <label for="txn-note">הערה</label>
        <input id="txn-note" type="text" placeholder="הערה (לא חובה)">
      </div>
      <button class="txn-save btn" data-act="txn-save" data-ksave>${icon('save')}שמירה</button>
    </div>
  </div>
  <div class="card">
    <div class="card-hdr">
      <h3>יומן תשלומים</h3>
      ${comboHTML('txn-filter', { id: 'txn-filter', cls: 'txn-filter', label: 'סנן לפי תלמיד', placeholder: 'סנן לפי תלמיד...' })}
    </div>
    <div id="txn-log" class="txn-log"></div>
  </div>
</div>
`;
}

function studentOpts(a){return a.map(function(s){return{value:s.client_id,label:s.name};});}

// תשלום נרשם לתלמיד פעיל בלבד; הסינון ביומן — לכל תלמיד, ו«כולם» הוא ערך ריק.
// בחירת תלמיד קובעת את הסכום בשכר הלימוד שלו בכל בחירה — ערך שנשאר מתלמיד קודם הוא סכום שגוי שנראה נכון.
comboDef('student',{val:true,items:function(){return studentOpts(S.STUDENTS.filter(function(s){return studentInMonth(s);}));},pick:function(it){
  var at=document.getElementById('txn-amount'),st=it?S.STUDENTS.find(function(s){return idEq(s.client_id,it.value);}):null;
  if(at)amtSet(at,st?(studentTuition(st)||''):'');
}});
comboDef('txn-filter',{val:true,items:function(){return [{value:'',label:TXN_FILTER_ALL}].concat(studentOpts(S.STUDENTS));},pick:function(){renderTxnLog();}});

// אמצעי התשלום — כפתורים עגולים עם אייקון ושם מתחתיו, ולחיצה על הנבחר מבטלת אותו (האמצעי אינו חובה); הערך בשדה הנסתר txn-method.
// הרשת — אחת לטופס התשלום ולעריכת תנועה; target — השדה הנסתר שמחזיק את הערך.
function methodGrid(target,cur){
  var ml=slLookups(LK_METHOD).map(function(m){return m.label;});
  // סעיף הזיכוי מוזרק תמיד, גם כשאינו ברשימה — אחרת מחיקה אחת בהגדרות משביתה בשקט את ניצול יתרת הזכות.
  if(!hasCreditItem())ml.push(CREDIT_METHOD);
  if(!hasDebtItem())ml.push(DEBT_METHOD);
  // שני סעיפי המערכת — בשם הקצר ברשת (BAL_CREDIT · BAL_DEBT), כמו שאר האמצעים; הערך שנשמר — השם המלא.
  return methodGridHTML({target:target,list:ml,cur:cur,label:'אמצעי התשלום',ico:function(l){return icon(methodIco(l));}})
    .replace('<span>'+esc(CREDIT_METHOD)+'</span>','<span>'+BAL_CREDIT+'</span>').replace('<span>'+esc(DEBT_METHOD)+'</span>','<span>'+BAL_DEBT+'</span>');
}
// השם שמוצג לאמצעי — הקצר לשני סעיפי המערכת, ושאר האמצעים כשמם; לרשת ול«קבלה».
function methodShort(m){return isCreditValue(m)?BAL_CREDIT:isDebtValue(m)?BAL_DEBT:m;}
function txnMethodChips(){
  document.getElementById('txn-method-chips').innerHTML=methodGrid('txn-method',document.getElementById('txn-method').value);
}

// בחירה — בליבה; וההערה שמתחת מתעדכנת לפי האמצעי (זיכוי מיתרה).
function txnMethodPick(el){
  var h=methodPick(el);if(!h)return;
  if(h.id==='txn-method')txnMethodHint();
}

function updateDropdowns(){
  txnMethodChips();
  var dt=document.getElementById('txn-date');if(!dt.value)dt.value=dayToday();
  txnMethodHint();
}

function txnMethodHint(){
  var sel=document.getElementById('txn-method'),h=document.getElementById('txn-method-hint');
  if(!sel||!h)return;
  var on=isCreditValue(sel.value),db=isDebtValue(sel.value);
  h.classList.toggle('hidden',!on&&!db);
  if(on)h.innerHTML='<span class="credit-mark">'+stIcon(icon('repeat'))+esc(CREDIT_METHOD)+'</span> — '+HINT_CREDIT+' '+HINT_NOT_INCOME;
  else if(db)h.innerHTML='<span class="debt-mark">'+stIcon(icon('repeatBack'))+esc(DEBT_METHOD)+'</span> — '+HINT_DEBT+' '+HINT_NOT_INCOME;
}

// ── תשלומים — רישום, יומן ומחיקה רכה ──
// אין לחסום רישום כשאין רשת — חסימה כזו מבטלת את מה שהכתיבה המקומית-תחילה באה לאפשר.
async function saveTxn(){
  var sid=comboValue('txn-student'),date=document.getElementById('txn-date').value,amount=readNum(document.getElementById('txn-amount'), 0),method=document.getElementById('txn-method').value,note=document.getElementById('txn-note').value.trim();
  if(!sid){toast(MSG_PICK_STUDENT_PLAIN, null, 'bad');return;}if(!date){toast(MSG_PICK_DATE, null, 'bad');return;}if(!amount||amount<=0){toast(MSG_NEED_AMOUNT, null, 'bad');return;}
  // client_id נוצר במכשיר ונקשר לתוכן הטופס — שליחה חוזרת מעדכנת את אותה שורה ואינה מכפילה תשלום.
  var cid=pendingCid('txn',[sid,date,amount,method,note].join(' '));
  var row={client_id:cid,student_client_id:sid,txn_date:date,amount:amount,payment_method:method||null,note:note||null,deleted:false,deleted_at:null,deleted_by:null};
  // כשל כתיבה מקומית עוצר כאן ברעש — בכסף אסור להציג «נשמר» על משהו שלא נכתב.
  if(!slLocalWrite('sl_transactions',row)){toast(MSG_PAY_SAVE_FAIL,5000, 'bad');return;}
  releaseCid('txn');
  // הטופס מתרוקן לתשלום הבא — תלמיד, סכום, אמצעי והערה; התאריך נשאר.
  comboSet('txn-student',null);
  document.getElementById('txn-method').value='';
  document.getElementById('txn-note').value='';
  txnMethodChips();txnMethodHint();
  return true;
}

// היומן — חמש התנועות האחרונות שנרשמו, ו«תנועות נוספות» עד תחילת שנת הלימודים; השנים הקודמות — בחלון הארכיון. הסינון לפני החיתוך.
var TXN_LOG_FIRST=5;
function txnLogMore(){S.TXN_LOG_ALL=true;renderTxnLog();}
function txnLogLess(){S.TXN_LOG_ALL=false;renderTxnLog();}
function txnLogRows(){
  var fid=comboValue('txn-filter'),all=slSortTxns(S.TRANSACTIONS,true);
  return fid?all.filter(function(t){return idEq(t.student_client_id,fid);}):all;
}

// ארכיון התשלומים — חלון, שנה בכל פעם; החיצים עוברים בין השנים שיש בהן תשלומים, מהאחרונה שהסתיימה. נפתח בסינון שביומן.
var archYear=null;
function txnArchYears(){
  var cy=acadYearOf(dayToday()),ys=[];
  txnLogRows().forEach(function(t){var y=t.txn_date?acadYearOf(t.txn_date):cy;if(y<cy&&ys.indexOf(y)<0)ys.push(y);});
  return ys.sort(function(a,b){return a-b;});
}
function txnArchOpen(back){
  if(!back)archYear=null;
  openModal('ארכיון תשלומים','<div id="txn-arch"></div>','',icon('archive'));txnArchPaint();
}
function txnArchGo(d){var ys=txnArchYears(),i=ys.indexOf(archYear)+d;if(ys[i]!==undefined)archYear=ys[i];txnArchPaint();document.getElementById('modal-body').scrollTop=0;}
function txnArchPaint(){
  var box=document.getElementById('txn-arch');if(!box)return;
  var ys=txnArchYears(),i=ys.indexOf(archYear);
  if(i<0){i=ys.length-1;archYear=i<0?null:ys[i];}
  if(i<0){box.innerHTML='<div class="empty">אין תשלומים</div>';return;}
  var rows=txnLogRows().filter(function(t){return t.txn_date&&acadYearOf(t.txn_date)===archYear;});
  box.innerHTML='<div class="ta-nav"><div class="year-nav">'
    +'<button class="btn sm out ic" data-act="txn-arch-prev" title="שנה קודמת" aria-label="שנה קודמת"'+(i===0?' disabled':'')+'>'+icon('prev')+'</button>'
    +'<span class="year-label">'+esc(acadYearHeb(archYear))+'</span>'
    +'<button class="btn sm out ic" data-act="txn-arch-next" title="שנה הבאה" aria-label="שנה הבאה"'+(i===ys.length-1?' disabled':'')+'>'+icon('next')+'</button></div></div>'
    +txnListHTML(rows,true);
}

// אייקון לאמצעי התשלום — לפי מילה בשם, כי הרשימה נערכת בהגדרות (כמו בגיוס).
// האייקון של אמצעי — הזיכוי מיתרה ב-repeat, והחוב שעבר — בחצים ההפוכים (repeatBack), ושאר האמצעים לפי השם; אחד לבורר ולקבלה.
function methodIco(m){return isCreditValue(m)?'repeat':isDebtValue(m)?'repeatBack':methodIcon(m);}

function txnDay(d){var p=String(d||'').split('-');return p.length<3?(d||'—'):p[2]+'.'+p[1]+'.'+p[0];}

// «קבלה» — רכיב הליבה (receiptHTML), ביומן ובכרטיס התלמיד: השם ביומן, וההערה מתחתיו · ובסוף השורה — עריכה (תאריך · סכום · אמצעי · הערה, ומחיקה).
// זיכוי מיתרה — במסגרת מקווקוות בגוון הזיכוי, והסכום בכחול; והמראה שלו, חוב שעבר — באדום.
function txnListHTML(txns,withName){
  return receiptHTML(txns.map(function(t){
    var cr=isCreditTxn(t),db=isDebtTxn(t),meth=cr?CREDIT_METHOD:db?DEBT_METHOD:(t.payment_method||'');
    var st=withName?S.STUDENTS.find(function(s){return idEq(s.client_id,t.student_client_id);}):null;
    var who=withName?'<span class="student-name">'+esc(st?st.name:'#'+t.student_client_id)+'</span>'+pendTxnTag(t):'';
    return {date:t.txn_date,dateText:txnDay(t.txn_date),n:t.amount,who:who,sub:(t.note?esc(t.note):'')+(withName?'':pendTxnTag(t)),method:methodShort(meth),ico:icon(methodIco(meth)),dashed:cr||db,cls:cr?'credit':db?'debt':'',
      tail:'<button class="txn-x" data-act="txn-edit" data-id="'+esc(t.client_id)+'" aria-label="עריכת התשלום" title="עריכת התשלום">'+icon('edit')+'</button>'};
  }));
}

function renderTxnLog(){
  var cy=acadYearOf(dayToday()),all=slSortTxnsLogged(txnLogRows());
  var year=all.filter(function(t){return t.txn_date&&acadYearOf(t.txn_date)>=cy;});
  var txns=S.TXN_LOG_ALL?year:year.slice(0,TXN_LOG_FIRST),more='';
  if(year.length>TXN_LOG_FIRST)more=S.TXN_LOG_ALL?'<button class="txn-more" data-act="txn-log-less">'+icon('up')+'תנועות אחרונות בלבד</button>'
    :'<button class="txn-more" data-act="txn-log-more">'+icon('down')+'תנועות נוספות</button>';
  if(txnArchYears().length)more+='<button class="txn-more txn-less" data-act="txn-arch" aria-haspopup="dialog">'+icon('archive')+'ארכיון תשלומים</button>';
  document.getElementById('txn-log').innerHTML=(txnListHTML(txns,true)||'<div class="empty">אין תשלומים</div>')+more;
  txnArchPaint();
}

// עריכת תנועה למפרע — תאריך · סכום · אמצעי · הערה, באותה שורה (אותו client_id); והמחיקה — מכאן.
function txnById(key){return (MIRROR.sl_transactions||[]).filter(function(x){return idEq(x.client_id,key)&&!x.deleted;})[0];}
// עריכה שנפתחה מהארכיון — חוזרת אליו, לאותה שנה.
var editArch=false;
function txnEditClose(){closeModal();if(editArch){editArch=false;txnArchOpen(true);}}
function openTxnEdit(key){
  var t=txnById(key);if(!t){toast(MSG_PAY_MISSING, null, 'warn');return;}
  var st=S.STUDENTS.find(function(s){return idEq(s.client_id,t.student_client_id);});
  var cur=isCreditTxn(t)?CREDIT_METHOD:isDebtTxn(t)?DEBT_METHOD:(t.payment_method||'');
  editArch=!!document.getElementById('txn-arch');
  var body='<div data-ks><div class="frm-2">'
    +'<div class="frm-row"><label for="te-amount">סכום</label><input id="te-amount" type="text" inputmode="decimal" data-amt value="'+esc(t.amount)+'"></div>'
    +'<div class="frm-row"><label for="te-date">תאריך</label><input id="te-date" type="date" value="'+esc(t.txn_date||'')+'"></div></div>'
    +'<div class="frm-row"><span class="frm-lbl" id="te-method-lbl">אמצעי תשלום</span><input id="te-method" type="hidden" value="'+esc(cur)+'">'
    +methodGrid('te-method',cur)+'</div>'
    +'<div class="frm-row frm-row-last"><label for="te-note">הערה</label><input id="te-note" type="text" value="'+esc(t.note||'')+'" placeholder="הערה (לא חובה)"></div></div>';
  var foot='<button class="btn out" data-act="txn-edit-close">ביטול</button>'
    +'<button class="btn danger" data-act="txn-del" data-id="'+esc(t.client_id)+'">מחיקה</button>'
    +'<button class="btn" data-act="txn-edit-save" data-id="'+esc(t.client_id)+'" data-ksave>' + icon('save') + 'שמירה</button>';
  openModal(TTL_TXN_EDIT+(st?st.name:''),body,foot);
}
function saveTxnEdit(key){
  var t=txnById(key);if(!t){toast(MSG_PAY_MISSING, null, 'warn');return;}
  var date=document.getElementById('te-date').value,amount=readNum(document.getElementById('te-amount'),0);
  if(!date){toast(MSG_PICK_DATE, null, 'bad');return;}if(!amount||amount<=0){toast(MSG_NEED_AMOUNT, null, 'bad');return;}
  var method=document.getElementById('te-method').value,note=document.getElementById('te-note').value.trim();
  var row=Object.assign({},t,{txn_date:date,amount:amount,payment_method:method||null,note:note||null});
  // כשל כתיבה מקומית עוצר כאן ברעש — בכסף אסור להציג «נשמר» על משהו שלא נכתב.
  if(!slLocalWrite('sl_transactions',row)){toast(MSG_PAY_SAVE_FAIL,5000, 'bad');return;}
  shell.refreshUI();txnEditClose();
  toast(navigator.onLine?MSG_PAY_EDITED:MSG_SAVED_LOCAL,4000, 'good');
  schedulePush();
}

function deleteTxn(key){ask(MSG_DELETE,MSG_DEL_TXN_BODY,MSG_DELETE, null, null, true).then(function(yes){
  if(!yes)return;
  var t=(MIRROR.sl_transactions||[]).filter(function(x){return idEq(x.client_id,key);})[0];
  if(!t){toast(MSG_PAY_MISSING, null, 'warn');return;}
  var row=tombKill(Object.assign({},t));
  if(!slLocalWrite('sl_transactions',row,row.updated_at)){toast(MSG_DEL_NOT_SAVED,5000, 'bad');return;}
  shell.refreshUI();txnEditClose();
  toast(navigator.onLine?MSG_PAY_DELETED:MSG_SAVED_LOCAL,4000, 'good');
  schedulePush();
});}

export { txnArchGo, txnArchOpen, txnEditClose, deleteTxn, openTxnEdit, renderTxnLog, saveTxn, saveTxnEdit, screenTxnHTML, txnLogLess, txnLogMore, txnListHTML, txnMethodPick, updateDropdowns };
