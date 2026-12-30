// app/screens/settings.js — מסך ההגדרות
import { newClientId } from '../../core/sync.js';
import { MIRROR } from '../../core/mirror.js';
import { amtSet, esc, toast } from '../../core/ui.js';
import { CLS_NAME, CLS_TUITION_KEY, KV_TABLE, MSG_VALUE_BAD, MSG_VALUE_SAVE_FAIL } from '../constants.js';
import { S } from '../state.js';
import { icon } from '../icons.js';
import { slLocalWrite } from '../domain.js';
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

export { renderSettingsPanel, saveDefaultTuition,
         screenSettingsHTML, toggleAcc };
