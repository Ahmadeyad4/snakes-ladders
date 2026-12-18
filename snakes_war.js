// مود الحرب لحية ودرج (السيرفر هو الحَكَم).
// بدل الأفاعي: 10 أبراج بأماكن وأسلحة عشوائية كل لعبة. من يوصل لاعب لبرج
// يحتلّه (يتلوّن بعلمه) ويختار خصماً ويضربه بسلاح البرج فيرجع ليورا بقوة السلاح.
// تأثير خاص لكل سلاح، دروع إمداد، فرق 2 ضد 2 إذا كانوا 4 لاعبين،
// والبرج المحتل يضرب تلقائياً بنصف القوة من يمرّ من يمّه من الأعداء.
// الرجوع بالضربة ما يفعّل درجاً ولا برجاً ثانياً (حتى ما تصير سلسلة ضربات).
const WEAPONS = [
  { id: 'pistol',   icon: '🔫', name: 'مسدس',        power: 5,  fx: 'crit',   fxText: 'فرصة 30% ضربة حرجة +5' },
  { id: 'sniper',   icon: '🎯', name: 'بندقية قناص', power: 8,  fx: 'pierce', fxText: 'يخترق الدرع' },
  { id: 'bow',      icon: '🏹', name: 'قوس ناري',    power: 10, fx: 'burn3',  fxText: 'حرق: −3 إضافية بدوره الجاي' },
  { id: 'grenade',  icon: '💣', name: 'قنبلة يدوية', power: 12, fx: 'splash', fxText: 'شظايا: −4 لمن حول الهدف' },
  { id: 'flame',    icon: '🔥', name: 'قاذف لهب',    power: 15, fx: 'burn2',  fxText: 'حرق: −2 إضافية بدوره الجاي' },
  { id: 'electric', icon: '⚡', name: 'مدفع كهربائي', power: 18, fx: 'stun',   fxText: 'صعقة: الهدف يفوّت دوره الجاي' },
  { id: 'rocket',   icon: '🚀', name: 'قاذفة صواريخ', power: 22, fx: 'leader', fxText: '+5 إذا الهدف فوق خانة 70' },
  { id: 'meteor',   icon: '☄️', name: 'مدفع نيزكي',  power: 26, fx: 'leader5', fxText: '+5 إذا الهدف فوق خانة 60' },
  { id: 'laser',    icon: '🛸', name: 'شعاع ليزر',   power: 30, fx: 'double', fxText: 'يضرب لاعبين اثنين' },
  { id: 'nuke',     icon: '☢️', name: 'قنبلة نووية', power: 35, fx: 'all',    fxText: 'تضرب كل الخصوم' },
];
const TOWERS = {};
[16, 47, 49, 56, 62, 64, 87, 93, 95, 98].forEach((sq, i) => { TOWERS[sq] = WEAPONS[i]; });

const shuffle = a => {
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[r[i], r[j]] = [r[j], r[i]]; }
  return r;
};

// أبراج عشوائية: برج بكل شريط عشرات حتى تتوزع على الحلبة، بعيداً عن السلالم.
// الأسلحة تنخلط داخل النصف الضعيف والنصف القوي حتى ما تجي نووية بأول الحلبة.
function genTowers(ladders) {
  const banned = new Set();
  Object.keys(ladders || {}).forEach(sq => { banned.add(+sq); banned.add(ladders[sq]); });
  const squares = [];
  for (let band = 0; band < 10; band++) {
    // تقسيم 12..99 إلى 10 شرائط متساوية تقريباً: برج بكل شريط
    const lo = 12 + Math.floor(band * 88 / 10), hi = 12 + Math.floor((band + 1) * 88 / 10) - 1;
    const opts = [];
    for (let sq = lo; sq <= hi; sq++) if (!banned.has(sq)) opts.push(sq);
    squares.push(opts[Math.floor(Math.random() * opts.length)]);
  }
  squares.sort((a, b) => a - b);
  const weapons = shuffle(WEAPONS.slice(0, 5)).concat(shuffle(WEAPONS.slice(5)));
  const towers = {};
  squares.forEach((sq, i) => { towers[sq] = weapons[i]; });
  return towers;
}

// خانات إمداد عشوائية: من يوصلها ياخذ درع يصد أول ضربة
function genSupply(ladders, towers) {
  const banned = new Set([100]);
  Object.keys(ladders || {}).forEach(sq => { banned.add(+sq); banned.add(ladders[sq]); });
  Object.keys(towers).forEach(sq => banned.add(+sq));
  const opts = [];
  for (let sq = 8; sq <= 97; sq++) if (!banned.has(sq)) opts.push(sq);
  return shuffle(opts).slice(0, 5).sort((a, b) => a - b);
}

function init(room, ladders) {
  const teams = room.players.length === 4;      // 4 لاعبين = فرق 2 ضد 2
  room.players.forEach((p, i) => {
    p.pos = 0; p.hp = null; p.cls = null; p.traps = [];
    p.shield = 0; p.burn = 0; p.stun = 0;
    p.team = teams ? i % 2 : null;
  });
  room.phase = 'roll';
  room.war = null;
  room.warTowers = genTowers(ladders);
  room.warSupply = genSupply(ladders, room.warTowers);
  room.towerOwner = {};
  room.wstats = room.players.map(() => ({ shots: 0, hits: 0, damage: 0, taken: 0, blocked: 0, captures: 0 }));
  room.wmax = null;
}

const towerAt = (room, sq) => (room.warTowers && room.warTowers[sq]) || null;
const teamOf = (room, i) => (room.players[i] ? room.players[i].team : null);
const isEnemy = (room, i, j) => i !== j && (teamOf(room, i) == null || teamOf(room, i) !== teamOf(room, j));

function targets(room, pi) {
  const out = [];
  room.players.forEach((q, qi) => { if (isEnemy(room, pi, qi) && q.pos > 0) out.push(qi); });
  return out;
}

function autoTarget(room, pi, exclude) {
  let best = -1;
  targets(room, pi).forEach(qi => {
    if (exclude && exclude.includes(qi)) return;
    if (best < 0 || room.players[qi].pos > room.players[best].pos) best = qi;
  });
  return best;
}

function capture(room, pi, sq) {
  if (!towerAt(room, sq)) return;
  if (room.towerOwner[sq] !== pi) {
    room.towerOwner[sq] = pi;
    if (room.wstats && room.wstats[pi]) room.wstats[pi].captures++;
  }
}

function applyHit(room, pi, qi, power, weapon) {
  const q = room.players[qi], from = q.pos;
  const hit = { target: qi, from, to: from, power, damage: 0, blocked: false };
  if (q.shield > 0 && weapon.fx !== 'pierce') {
    q.shield--; hit.blocked = true;
    if (room.wstats && room.wstats[qi]) room.wstats[qi].blocked++;
    if (weapon.fx === 'burn2') { q.burn = Math.max(q.burn || 0, 2); hit.burn = 2; }
    return hit;
  }
  q.pos = Math.max(0, from - power);
  hit.to = q.pos; hit.damage = from - q.pos;
  if (weapon.fx === 'burn3') { q.burn = Math.max(q.burn || 0, 3); hit.burn = 3; }
  if (weapon.fx === 'burn2') { q.burn = Math.max(q.burn || 0, 2); hit.burn = 2; }
  if (weapon.fx === 'stun') { q.stun = (q.stun || 0) + 1; hit.stun = true; }
  const st = room.wstats;
  if (st && st[pi] && hit.damage > 0) {
    st[pi].hits++; st[pi].damage += hit.damage; st[qi].taken += hit.damage;
    if (!room.wmax || hit.damage > room.wmax.power) room.wmax = { i: pi, target: qi, power: hit.damage };
  }
  return hit;
}

function shoot(room, pi, qi, opts) {
  opts = opts || {};
  if (!room.war || !isEnemy(room, pi, qi) || !room.players[qi] || room.players[qi].pos <= 0) return null;
  const weapon = room.war;
  let power = opts.auto ? Math.ceil(weapon.power / 2) : weapon.power;
  let crit = false;
  if (!opts.auto) {
    if (weapon.fx === 'crit' && Math.random() < 0.3) { power += 5; crit = true; }
    if (weapon.fx === 'leader' && room.players[qi].pos > 70) power += 5;
    if (weapon.fx === 'leader5' && room.players[qi].pos > 60) power += 5;
  }
  const plan = [{ qi, power }];
  if (!opts.auto && weapon.fx === 'double') {
    const second = autoTarget(room, pi, [qi]);
    if (second >= 0) plan.push({ qi: second, power: Math.ceil(weapon.power / 2) });
  }
  if (!opts.auto && weapon.fx === 'all') {
    targets(room, pi).forEach(t => { if (t !== qi) plan.push({ qi: t, power: Math.ceil(weapon.power / 2) }); });
  }
  if (!opts.auto && weapon.fx === 'splash') {
    const center = room.players[qi].pos;
    targets(room, pi).forEach(t => {
      if (t !== qi && Math.abs(room.players[t].pos - center) <= 3) plan.push({ qi: t, power: 4 });
    });
  }
  const hits = plan.map(h => applyHit(room, pi, h.qi, h.power, weapon));
  if (room.wstats && room.wstats[pi]) room.wstats[pi].shots++;
  const main = hits[0];
  const shot = {
    i: pi, target: qi, sq: weapon.sq, id: weapon.id, icon: weapon.icon, name: weapon.name,
    power, from: main.from, to: main.to, hits, crit, auto: !!opts.auto,
  };
  room.war = null;
  return shot;
}

// برج محتل يضرب تلقائياً بنصف القوة عدواً مرّ من يمّه (مرور، مو وقوف عليه)
function passShot(room, pi, from, land) {
  for (let sq = from + 1; sq < land; sq++) {
    const tw = towerAt(room, sq), owner = room.towerOwner[sq];
    if (tw && owner != null && isEnemy(room, owner, pi) && room.players[pi].pos > 0) {
      room.war = Object.assign({ sq }, tw);
      return shoot(room, owner, pi, { auto: true });
    }
  }
  return null;
}

function grantSupply(room, pi, sq) {
  if (!room.warSupply || !room.warSupply.includes(sq)) return null;
  const p = room.players[pi];
  if (p.shield > 0) return { sq, already: true };
  p.shield = 1;
  return { sq, already: false };
}

// بداية دور اللاعب: الحرق يرجّعه ليورا قبل ما يرمي
function turnStart(room, pi) {
  const p = room.players[pi];
  if (!p || !p.burn) return null;
  const from = p.pos;
  p.pos = Math.max(0, from - p.burn);
  const ev = { i: pi, burn: p.burn, from, to: p.pos };
  p.burn = 0;
  if (room.wstats && room.wstats[pi]) room.wstats[pi].taken += from - p.pos;
  return ev;
}

module.exports = {
  WEAPONS, TOWERS, init, towerAt, targets, autoTarget, shoot, capture,
  passShot, grantSupply, turnStart, isEnemy, teamOf,
};
