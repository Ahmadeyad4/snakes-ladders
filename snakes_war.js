// مود الحرب لحية ودرج (السيرفر هو الحَكَم).
// بدل الأفاعي: أبراج على نفس خانات رؤوس الأفاعي بالكلاسيك. من يوصل لاعب لبرج
// يختار خصماً ويضربه بسلاح البرج، فيرجع الخصم ليورا بقوة السلاح (ما ينزل تحت 0).
// كل برج سلاحه مختلف، وكل ما البرج أعلى صار سلاحه أقوى. السلالم تبقى مثل ما هي.
// الرجوع بالضربة ما يفعّل درجاً ولا برجاً ثانياً (حتى ما تصير سلسلة ضربات).
const TOWERS = {
  16: { icon: '🔫', name: 'مسدس', power: 5 },
  47: { icon: '🎯', name: 'بندقية قناص', power: 8 },
  49: { icon: '🏹', name: 'قوس ناري', power: 10 },
  56: { icon: '💣', name: 'قنبلة يدوية', power: 12 },
  62: { icon: '🔥', name: 'قاذف لهب', power: 15 },
  64: { icon: '⚡', name: 'مدفع كهربائي', power: 18 },
  87: { icon: '🚀', name: 'قاذفة صواريخ', power: 22 },
  93: { icon: '☄️', name: 'مدفع نيزكي', power: 26 },
  95: { icon: '🛸', name: 'شعاع ليزر', power: 30 },
  98: { icon: '☢️', name: 'قنبلة نووية', power: 35 },
};

function init(room) {
  room.players.forEach(p => { p.pos = 0; p.hp = null; p.cls = null; p.traps = []; });
  room.phase = 'roll';
  room.war = null;                 // { sq, icon, name, power } أثناء اختيار الهدف
}

const towerAt = sq => TOWERS[sq] || null;

// الخصوم اللي يكدر ينضربون: أي لاعب ثاني تقدّم عن خانة البداية (0)
function targets(room, pi) {
  const out = [];
  room.players.forEach((q, qi) => { if (qi !== pi && q.pos > 0) out.push(qi); });
  return out;
}

// الهدف التلقائي (للجهاز، أو إذا خلص وقت اختيار الهدف): المتصدّر بين الخصوم
function autoTarget(room, pi) {
  let best = -1;
  targets(room, pi).forEach(qi => {
    if (best < 0 || room.players[qi].pos > room.players[best].pos) best = qi;
  });
  return best;
}

// تنفيذ الضربة: يرجّع الهدف ليورا بقوة البرج. يرجع null إذا الهدف غير صالح.
function shoot(room, pi, qi) {
  if (!room.war || qi === pi || !room.players[qi] || room.players[qi].pos <= 0) return null;
  const q = room.players[qi], from = q.pos;
  q.pos = Math.max(0, from - room.war.power);
  const shot = { i: pi, target: qi, sq: room.war.sq, icon: room.war.icon, name: room.war.name, power: room.war.power, from, to: q.pos };
  room.war = null;
  return shot;
}

module.exports = { TOWERS, init, towerAt, targets, autoTarget, shoot };
