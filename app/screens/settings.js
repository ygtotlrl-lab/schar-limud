// app/screens/settings.js — מסך ההגדרות
import { MSG_SAVED_LOCAL, uniqHas } from '../../core/util.js';
import { idEq, newClientId, schedulePush, tombKill } from '../../core/sync.js';
import { MIRROR } from '../../core/mirror.js';
import { amtSet, ask, dragDef, esc, lookupDragApply, openModal, toast } from '../../core/ui.js';
import { CLS_NAME, CLS_TUITION_KEY, CREDIT_METHOD, DEBT_METHOD, MSG_DEBT_ITEM_LOCKED, KV_TABLE, LK_METHOD, MSG_CREDIT_ITEM_LOCKED,
         MSG_DELETED_OK, MSG_DEL_ITEM_BODY, MSG_DEL_ITEM_TITLE, MSG_DEL_NOT_SAVED,
         MSG_ADD_METHOD, MSG_ITEM_MISSING, MSG_ITEM_SAVE_FAIL, MSG_METHOD_LABEL, MSG_VALUE_BAD, MSG_VALUE_EXISTS, MSG_VALUE_REQUIRED,
         MSG_VALUE_SAVE_FAIL } from '../constants.js';
import { S, shell } from '../state.js';
import { icon } from '../icons.js';
import { isCreditValue, isDebtValue, pendLkTag, slLocalWrite, slLookups } from '../domain.js';
import { gauthCardHTML } from '../../core/gauth.js';

function screenSettingsHTML() {
  return `
<div id="panel-settings" class="panel">
  <div id="settings-main">
    <div class="card">
      <div class="card-hdr"><h3>שכר לימוד ברירת מחדל</h3></div>
      <div class="card-body">
        <div class="tuition-row">
          <label for="set-def-tuition">שיעורים א׳–ג׳</label>
          <input id="set-def-tuition" type="text" inputmode="decimal" class="tuition-inp" placeholder="לא הוגדר" data-amt data-chg="tuition" data-key="default_tuition" data-kent>
        </div>
        <div class="tuition-row">
          <label for="set-def-tuition-s">${esc(CLS_NAME.s)}</label>
          <input id="set-def-tuition-s" type="text" inputmode="decimal" class="tuition-inp" placeholder="לא הוגדר" data-amt data-chg="tuition" data-key="${CLS_TUITION_KEY.s}" data-kent>
        </div>
      </div>
    </div>
    <div class="card">
      <div class="card-hdr">
        <h3>אמצעי תשלום נוספים</h3>
        <button class="btn sm" data-act="list-add" data-list="method">+ הוספה</button>
      </div>
      <div id="set-methods-list"></div>
    </div>
    <div id="gaCardSlot"></div>
    <!-- אזור מצב — שני האלמנטים האחרונים במסך, בסדר הזה -->
  </div>
</div>
`;
}

function toggleAcc(key){var b=document.getElementById('acc-'+key),ic=document.getElementById('acc-icon-'+key),o=b.classList.toggle('open');ic.innerHTML=icon(o?'up':'down');}

function renderSettingsPanel(){
  var slot=document.getElementById('gaCardSlot');
  if(slot)slot.innerHTML=gauthCardHTML(); // החשבון — המשתמש, «משתמשים» למנהל, התראות ויציאה
  document.querySelectorAll('.tuition-inp[data-key]').forEach(function(el){amtSet(el,S.SETTINGS[el.getAttribute('data-key')]||'');el.defaultValue=el.value;});
  renderSettingsLists();
}

// אין לחסום שמירה כשאין רשת — המיזוג מכריע על ההגדרה לפי updated_at כמו על כל שורה.
// שדה לכל שיעור שיש לו ברירת מחדל משלו — המפתח ב-data-key.
function saveDefaultTuition(el){
  var key=el.getAttribute('data-key'),v=el.value.replace(/,/g,'').trim();
  if(!v||isNaN(v)){toast(MSG_VALUE_BAD, null, 'bad');return;}
  if(Number(v)===Number(S.SETTINGS[key]))return;
  var cur=(MIRROR[KV_TABLE]||[]).filter(function(r){return r&&r.key===key;})[0];
  var row=Object.assign({},cur||{client_id:newClientId()},{key:key,value:JSON.stringify(Number(v))});
  if(!slLocalWrite(KV_TABLE,row)){toast(MSG_VALUE_SAVE_FAIL,5000, 'bad');return;}
  return true;
}

function renderSettingsLists(){renderListItems(LK_METHOD,'set-methods-list');}

// הסידור בגרירה מהידית, והסדר נכתב לכל השורות מה-DOM הסופי — במנגנון שבליבה.
dragDef(LK_METHOD, lookupDragApply);

// סעיף הזיכוי, והמראה שלו — החוב שעבר משנה קודמת — נגררים כמו כל אמצעי, אך מוצג נעול ובלי כפתור מחיקה — מחיקתו מסתירה אותו מהטופס ומונעת רישום זיכויים חדשים.
// הסיווג ההיסטורי אינו נשען על הפריט — הוא נקרא מהמחרוזת ששמורה על התנועה.
function renderListItems(kind,elId){document.getElementById(elId).innerHTML=(slLookups(kind).map(function(i){
  var head='<div class="set-list-item" data-drag="'+esc(kind)+'" data-id="'+esc(i.client_id)+'"><span class="grip" data-grip aria-hidden="true">&#10303;</span><span class="lk-label">'+esc(i.label)+'</span>';
  if(isCreditValue(i.label))return head+'<span class="pill credit" title="סעיף מערכת — משמש לרישום יתרת זכות שעברה משנה קודמת ואינו נספר כהכנסה. לא ניתן למחיקה.">'+icon('lock')+'סעיף מערכת</span></div>';
  if(isDebtValue(i.label))return head+'<span class="pill debt" title="סעיף מערכת — משמש לרישום יתרת חובה שעברה משנה קודמת ואינו נספר כהכנסה. לא ניתן למחיקה.">'+icon('lock')+'סעיף מערכת</span></div>';
  return head+pendLkTag(i)+'<button class="btn sm danger ic" data-act="list-del" data-id="'+esc(i.client_id)+'" aria-label="מחיקה" title="מחיקה">'+icon('del')+'</button></div>';
}).join(''))||'<div class="empty">ריק</div>';}

// ההוספה בחלון של האפליקציה — דיאלוג הדפדפן אינו בעיצוב, ונראה כהודעה של אתר.
function openListAdd(kind){
  openModal(MSG_ADD_METHOD,
    '<div data-ks><div class="frm-row frm-row-last"><label for="lk-new">'+esc(MSG_METHOD_LABEL)+'</label>'+
    '<input id="lk-new" type="text" autocomplete="off"></div></div>',
    '<button class="btn out" data-act="modal-close">ביטול</button>'+
    '<button class="btn" data-act="list-save" data-list="'+esc(kind)+'" data-ksave>' + icon('save') + 'שמירה</button>');
  var el=document.getElementById('lk-new');if(el)el.focus();
}

// client_id נוצר במכשיר לפני השליחה — בלעדיו ניסיון חוזר אחרי תשובה שאבדה ברשת יוצר שורה שנייה.
function addListItem(kind){
  var el=document.getElementById('lk-new');if(!el)return;
  var val=el.value.trim();
  if(!val){toast(MSG_VALUE_REQUIRED, null, 'bad');return;}
  // ההשוואה על התווית ולא על client_id — הרשימה מזינה בוררים, ושתי אפשרויות באותו טקסט אינן ניתנות להבחנה.
  if(uniqHas(slLookups(kind), {label:val}, function(it){return it.label;})){toast(MSG_VALUE_EXISTS,4000, 'warn');return;}
  var row={client_id:newClientId(),kind:kind,label:val,sort:slLookups(kind).length+1,deleted:false,deleted_at:null,deleted_by:null};
  if(!slLocalWrite('sl_lookups',row)){toast(MSG_ITEM_SAVE_FAIL,5000, 'bad');return;}
  return true;
}

// מחיקה פיזית מקומית חוזרת מהענן בסנכרון הבא — היעדר רשומה אצל צד אחד אינו מחיקה.
function deleteListItem(key){
  // חסימה מפורשת ולא כשל שקט — הכפתור עשוי להופיע מרינדור ישן.
  var it=(MIRROR.sl_lookups||[]).filter(function(x){return idEq(x.client_id,key);})[0];
  if(it&&isCreditValue(it.label)){toast('«'+CREDIT_METHOD+MSG_CREDIT_ITEM_LOCKED,4200, 'warn');return;}
  if(it&&isDebtValue(it.label)){toast('«'+DEBT_METHOD+MSG_DEBT_ITEM_LOCKED,4200, 'warn');return;}
  ask(MSG_DEL_ITEM_TITLE,MSG_DEL_ITEM_BODY,MSG_DEL_ITEM_TITLE, null, null, true).then(function(yes){
    if(!yes)return;
    if(!it){toast(MSG_ITEM_MISSING, null, 'warn');return;}
    var row=tombKill(Object.assign({},it));
    if(!slLocalWrite('sl_lookups',row,row.updated_at)){toast(MSG_DEL_NOT_SAVED,5000, 'bad');return;}
    shell.refreshUI();
    toast(navigator.onLine?MSG_DELETED_OK:MSG_SAVED_LOCAL,4000, 'good');
    schedulePush();
  });}

export { addListItem, deleteListItem, openListAdd, renderSettingsLists, renderSettingsPanel, saveDefaultTuition,
         screenSettingsHTML, toggleAcc };
