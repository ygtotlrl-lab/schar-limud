// app/motion.js — התנועה בלוח הבקרה: בכניסה לאפליקציה ובמעבר בין השנים הטבעות והפסים מתמלאים מאפס, והמספרים רצים איתם — כמו בגיוס.
// כל ערך שרץ רשום כאן לפי מזהה, והציור מוסר לו רק את היעד: ציור באמצע (סנכרון) אינו קוטע, ונתון חדש ממשיך מהמקום שבו הערך עמד.
// הזמן נספר בפריימים שצוירו ולא בשעון: מסך שנתקע לרגע (סנכרון, מכשיר איטי) ממתין וממשיך, ואינו קופץ לסוף.
var FILL_MS = 2500, GROW_MS = 1400, FRAME_MS = 40, AWAY_MS = 300000;
var _it = {}, _on = false, _hold = false, _last = 0, _hidAt = 0;

function still() { return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }
function ease(x) { return 1 - Math.pow(1 - x, 3); }

function tick(now) {
  var left = false, dt = Math.min(FRAME_MS, Math.max(0, now - _last));
  _last = now;
  if (_hold) { _on = false; return; }
  Object.keys(_it).forEach(function (k) {
    var o = _it[k];
    if (o.v === o.to) return;
    o.t = Math.min(o.ms, o.t + dt);
    o.v = o.t === o.ms ? o.to : o.from + (o.to - o.from) * ease(o.t / o.ms);
    o.draw(o.v);
    if (o.v !== o.to) left = true;
  });
  if (left) requestAnimationFrame(tick); else _on = false;
}
function run(o, ms) { o.from = o.v; o.t = 0; o.ms = ms; }
function go() { if (!_on && !_hold) { _on = true; _last = performance.now(); requestAnimationFrame(tick); } }

// הציור מוסר ערך: draw(v) מצייר אותו. null — אין נתון; וערך שירד — מוצג מיד.
function motionSet(id, to, draw) {
  var o = _it[id];
  if (to === null) { delete _it[id]; draw(null); return; }
  if (!o || still() || (to < o.v && !_hold)) o = _it[id] = { v: to, to: to, from: to, t: 0, ms: 1 };
  else if (to !== o.to) { o.to = to; run(o, GROW_MS); }
  o.draw = draw;
  draw(o.v);
  go();
}

// הכניסה — הכל מתחיל מאפס, ורץ רק אחרי שמסך הפתיחה ירד והמסך צויר: אחרת תחילת התנועה עוברת מאחוריו.
function motionFill() {
  if (still()) return;
  _hold = true;
  Object.keys(_it).forEach(function (k) { var o = _it[k]; o.v = 0; o.draw(0); });
  (function ready() {
    requestAnimationFrame(function () {
      if (document.hidden || document.querySelector('.view-loading')) { ready(); return; }
      requestAnimationFrame(function () {
        _hold = false;
        Object.keys(_it).forEach(function (k) { run(_it[k], FILL_MS); });
        go();
      });
    });
  })();
}

// חזרה אחרי יותר מחמש דקות ברקע — כמו כניסה.
document.addEventListener('visibilitychange', function () {
  if (document.hidden) { _hidAt = Date.now(); return; }
  if (_hidAt && Date.now() - _hidAt > AWAY_MS) motionFill();
});

export { motionFill, motionSet };
