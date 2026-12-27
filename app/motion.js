// app/motion.js — התנועה בלוח הבקרה: בכניסה לאפליקציה ובמעבר בין השנים הטבעות והפסים מתמלאים מאפס, והמספרים רצים איתם — כמו בגיוס.
// כל ערך שרץ רשום כאן לפי מזהה, והציור מוסר לו רק את היעד: ציור באמצע (סנכרון) אינו קוטע, ונתון חדש ממשיך מהמקום שבו הערך עמד.
var FILL_MS = 2500, GROW_MS = 1400, AWAY_MS = 300000;
var _it = {}, _on = false, _hold = false, _hidAt = 0;

function still() { return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }
function ease(x) { return 1 - Math.pow(1 - x, 3); }

function tick(now) {
  var left = false;
  Object.keys(_it).forEach(function (k) {
    var o = _it[k], r;
    if (o.v === o.to) return;
    r = Math.min(1, Math.max(0, (now - o.at) / o.ms));
    o.v = r === 1 ? o.to : o.from + (o.to - o.from) * ease(r);
    o.draw(o.v);
    if (r < 1) left = true;
  });
  if (left) requestAnimationFrame(tick); else _on = false;
}
function go() { if (!_on && !_hold) { _on = true; requestAnimationFrame(tick); } }

// הציור מוסר ערך: draw(v) מצייר אותו. null — אין נתון; וערך שירד — מוצג מיד.
function motionSet(id, to, draw) {
  var o = _it[id];
  if (to === null) { delete _it[id]; draw(null); return; }
  if (!o || still() || (to < o.v && !_hold)) o = _it[id] = { v: to, to: to };
  else if (to !== o.to) { o.from = o.v; o.to = to; o.at = performance.now(); o.ms = GROW_MS; }
  o.draw = draw;
  draw(o.v);
  go();
}

// הכניסה — הכל מתחיל מאפס, אחרי שהמסך כבר צויר: אחרת הציור עצמו אוכל את תחילת התנועה.
function motionFill() {
  if (still()) return;
  _hold = true;
  Object.keys(_it).forEach(function (k) { var o = _it[k]; o.v = o.from = 0; o.draw(0); });
  requestAnimationFrame(function () { requestAnimationFrame(function (now) {
    _hold = false;
    Object.keys(_it).forEach(function (k) { var o = _it[k]; o.from = o.v; o.at = now; o.ms = FILL_MS; });
    go();
  }); });
}

// חזרה אחרי יותר מחמש דקות ברקע — כמו כניסה.
document.addEventListener('visibilitychange', function () {
  if (document.hidden) { _hidAt = Date.now(); return; }
  if (_hidAt && Date.now() - _hidAt > AWAY_MS) motionFill();
});

export { motionFill, motionSet };
