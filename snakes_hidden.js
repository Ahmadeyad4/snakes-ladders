// مود الأفعى المختبئة لحية ودرج (السيرفر هو الحَكَم).
// الأفاعي سرية: السيرفر يوزّعها عشوائياً بكل لعبة، واللوحة تظهر بس بالسلالم.
// أي لاعب يوقف على رأس أفعى مختبئة تنكشف للجميع وتلدغه، وتبقى ظاهرة لين تخلص اللعبة.
// room.hid = { رأس: ذيل } (سري، ما ينرسل للواجهة)  |  room.rev = [رؤوس الأفاعي المنكشفة]
const COUNT = 8;      // عدد الأفاعي المختبئة
const HISS = 3;       // "فحيح": أفعى مختبئة غير منكشفة خلال 1..3 خانات قدام اللاعب

function gen(LADDERS, count = COUNT) {
  const used = new Set();                       // بدايات ونهايات السلالم، وكل رأس وذيل أفعى سابقة
  Object.keys(LADDERS).forEach(k => { used.add(+k); used.add(LADDERS[k]); });
  const out = {};
  let tries = 0;
  while (Object.keys(out).length < count && tries++ < 5000) {
    const h = 12 + Math.floor(Math.random() * 88);        // الرأس 12..99
    const t = h - (8 + Math.floor(Math.random() * 48));   // طول النزلة 8..55
    if (t < 2 || used.has(h) || used.has(t)) continue;
    out[h] = t; used.add(h); used.add(t);
  }
  return out;
}

// هل اللاعب (بموضعه الحالي) يسمع فحيح؟ يُرسل لصاحب الدور فقط
function hiss(room, pi) {
  const p = room.players[pi];
  if (!p || !room.hid) return false;
  for (let d = 1; d <= HISS; d++) {
    const h = p.pos + d;
    if (room.hid[h] != null && !(room.rev || []).includes(h)) return true;
  }
  return false;
}

// الأفاعي اللي تنرسل للواجهة: المنكشفة فقط، وبعد نهاية اللعبة الكل
function view(room) {
  if (!room.hid || room.state === 'lobby') return null;
  const heads = room.state === 'done' ? Object.keys(room.hid).map(Number) : (room.rev || []);
  return heads.map(h => [h, room.hid[h]]);
}

// بعد ما الأفعى تلدغ أحد، ترجع تختبئ بمكان جديد (رأس وذيل جديدين) وما تبقى منكشفة
function relocate(room, LADDERS, oldHead) {
  if (!room.hid || room.hid[oldHead] == null) return;
  delete room.hid[oldHead];
  room.rev = (room.rev || []).filter(h => h !== oldHead);
  const used = new Set();
  Object.keys(LADDERS).forEach(k => { used.add(+k); used.add(LADDERS[k]); });
  Object.keys(room.hid).forEach(k => { used.add(+k); used.add(room.hid[k]); });
  room.players.forEach(p => used.add(p.pos));
  used.add(oldHead);                                   // لا ترجع لنفس المكان
  for (let tries = 0; tries < 2000; tries++) {
    const h = 12 + Math.floor(Math.random() * 88);
    const t = h - (8 + Math.floor(Math.random() * 48));
    if (t < 2 || used.has(h) || used.has(t)) continue;
    room.hid[h] = t;
    return;
  }
}

module.exports = { COUNT, gen, hiss, view, relocate };
