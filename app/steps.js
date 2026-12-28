// app/steps.js — רישום בשלבים, כמו העברה באפליקציה של בנק: מסך מלא, שדה אחד בכל שלב, סיכום לאישור ומסך סיום
import { ask, amtSync, esc } from '../core/ui.js';
import { icon } from './icons.js';

// cfg: title · sub(d) · steps: [{ key, lab, html(d), read(d), check(d) ⟵ הודעה, sum(d) ⟵ הערך בסיכום, wire(root, d), pick — הבחירה היא המעבר, בלי כפתור }] · okLab
//      · save(d) ⟵ הבטחה, true כשנשמר · done(d) ⟵ גוף מסך הסיום · againLab · again() ⟵ טיוטה חדשה, לרישום נוסף
var F = null;
var LAST = 'אישור';
var MSG_DROP = 'לצאת בלי לשמור?', MSG_DROP_TEXT = 'הפרטים שמולאו יימחקו.', MSG_DROP_YES = 'יציאה', MSG_DROP_NO = 'המשך';

function root() { return document.getElementById('steps'); }
function atSum() { return F.i === F.cfg.steps.length; }

function stepsOpen(cfg, d) {
  if (root()) return;
  F = { cfg: cfg, d: d, i: 0, back: false, done: false, first: JSON.stringify(d) };
  var el = document.createElement('div');
  el.id = 'steps'; el.className = 'steps';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', cfg.title);
  document.body.appendChild(el);
  document.body.classList.add('locked');
  history.pushState({ steps: 1 }, '');
  window.addEventListener('popstate', onPop);
  if (window.visualViewport) { visualViewport.addEventListener('resize', fit); fit(); }
  paint(1);
}

// המסך בגובה שמעל המקלדת — הכפתור שבתחתית נשאר גלוי גם כשמקלידים
function fit() { var el = root(); if (el) el.style.setProperty('--st-h', Math.round(visualViewport.height) + 'px'); }

function headHTML() {
  var n = F.cfg.steps.length + 1, sub = F.cfg.sub(F.d);
  return '<header class="steps-hd"><div class="steps-in">' +
    (F.i > 0 ? '<button type="button" class="steps-ib" data-act="step-back" aria-label="חזרה">' + icon('prev') + '</button>' : '<span class="steps-ib"></span>') +
    '<div class="steps-t"><h2>' + esc(F.cfg.title) + '</h2>' + (sub ? '<p>' + esc(sub) + '</p>' : '') + '</div>' +
    '<button type="button" class="steps-ib" data-act="step-close" aria-label="סגירה">' + icon('close') + '</button>' +
    '<div class="steps-bar" role="progressbar" aria-valuemin="1" aria-valuemax="' + n + '" aria-valuenow="' + (F.i + 1) + '"><i style="--p:' + Math.round((F.i + 1) / n * 100) + '%"></i></div>' +
    '</div></header>';
}
function sumHTML() {
  return '<div class="steps-sum">' + F.cfg.steps.map(function (s, i) {
    return s.sum(F.d).map(function (r) {
      return '<button type="button" class="steps-row" data-act="step-go" data-i="' + i + '"><span><small>' + esc(r[0]) + '</small><b' + (r[2] ? ' class="' + r[2] + '"' : '') + '>' + esc(r[1]) + '</b></span>' + icon('edit') + '</button>';
    }).join('');
  }).join('') + '</div>';
}
// dir — הכיוון שממנו נכנס השלב: 1 קדימה · ‎-1 חזרה · 0 בלי תנועה
function paint(dir) {
  var el = root(), s = F.cfg.steps[F.i];
  el.innerHTML = headHTML() + '<div class="steps-bd" data-ks><div class="steps-in steps-pg' + (dir > 0 ? ' is-fwd' : dir < 0 ? ' is-back' : '') + '">' +
    '<h3>' + esc(s ? s.lab : LAST) + '</h3>' + (s ? s.html(F.d) + '<p class="steps-err" role="alert" hidden></p>' : sumHTML()) + '</div>' +
    (s && s.pick ? '' : '<div class="steps-ft"><div class="steps-in"><button type="button" class="btn" data-act="step-next" data-ksave data-noguard>' + esc(s ? 'המשך' : F.cfg.okLab) + '</button></div></div>') + '</div>';
  amtSync(el);
  if (s && s.wire) s.wire(el, F.d);
  var inp = el.querySelector('[data-first]');
  if (inp) inp.focus();
}
function err(msg) {
  var e = root().querySelector('.steps-err');
  if (!e) return;
  e.textContent = msg; e.hidden = !msg;
  root().querySelector('.steps-pg').classList.toggle('is-bad', !!msg);
}

function stepNext() {
  if (!F || F.done) return;
  if (atSum()) {
    return F.cfg.save(F.d).then(function (ok) {
      if (!F) return;
      document.body.classList.add('locked'); // הסגירה שאחרי השמירה מורידה אותו
      if (!ok) return;
      F.done = true;
      root().innerHTML = '<div class="steps-done"><div class="steps-ok">' + icon('check') + '</div>' + F.cfg.done(F.d) +
        '<div class="steps-in steps-ends"><button type="button" class="btn" data-act="step-again">' + esc(F.cfg.againLab) + '</button>' +
        '<button type="button" class="btn out" data-act="step-close">סיום</button></div></div>';
    });
  }
  var s = F.cfg.steps[F.i];
  if (s.read) s.read(F.d);
  var bad = s.check ? s.check(F.d) : '';
  if (bad) { err(bad); return; }
  F.i = F.back ? F.cfg.steps.length : F.i + 1;
  F.back = false;
  paint(1);
}
function stepBack() {
  if (!F || F.i === 0) return;
  var s = F.cfg.steps[F.i];
  if (s && s.read) s.read(F.d);
  F.i = F.back ? F.cfg.steps.length : F.i - 1;
  F.back = false;
  paint(-1);
}
// שורה בסיכום — פותחת את השלב שלה, ו«המשך» חוזר לסיכום
function stepGo(el) { F.i = +el.getAttribute('data-i'); F.back = true; paint(-1); }

function shut() {
  window.removeEventListener('popstate', onPop);
  if (window.visualViewport) visualViewport.removeEventListener('resize', fit);
  var el = root(); if (el) el.remove();
  F = null;
  document.body.classList.remove('locked');
}
// אמת — אפשר לסגור: אין מה לאבד, או שהמשתמש אישר
function mayClose() {
  var s = F.cfg.steps[F.i];
  if (!F.done && s && s.read) s.read(F.d);
  if (F.done || JSON.stringify(F.d) === F.first) return Promise.resolve(true);
  return ask(MSG_DROP, MSG_DROP_TEXT, MSG_DROP_YES, 'warn', MSG_DROP_NO, true).then(function (v) {
    if (F) document.body.classList.add('locked');
    return v === true;
  });
}
function stepsClose() {
  if (!F) return;
  return mayClose().then(function (yes) {
    if (!yes || !F) return;
    shut();
    if (history.state && history.state.steps) history.back();
  });
}
// רישום נוסף — באותו מסך, מהשלב הראשון
function stepAgain() { F.d = F.cfg.again(); F.first = JSON.stringify(F.d); F.i = 0; F.back = F.done = false; paint(1); }

// «חזור» של הטלפון ושל הדפדפן — שלב אחד אחורה, ומהשלב הראשון ומהסיום — סגירה
function onPop() {
  if (!F) return;
  if (F.done) { shut(); return; }
  if (document.getElementById('ask').classList.contains('open')) { history.pushState({ steps: 1 }, ''); return; }
  history.pushState({ steps: 1 }, '');
  if (F.i > 0) stepBack(); else stepsClose();
}

export { stepAgain, stepBack, stepGo, stepNext, stepsClose, stepsOpen };
