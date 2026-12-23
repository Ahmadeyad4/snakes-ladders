// دومينو عراقي: طقم مزدوج-6 (28 قطعة)، 2-4 لاعبين
function init(room) {
  const tiles = [];
  for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) tiles.push([a, b]);
  for (let i = tiles.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
  }
  const n = room.players.length;
  const per = n === 2 ? 7 : 5;
  const hands = room.players.map(() => tiles.splice(0, per));
  room.dm = { hands, boneyard: tiles, chain: [], ends: null, passes: 0 };
  // أول لاعب: صاحب أعلى مزدوج، وإلا أعلى مجموع
  let best = -1, first = 0;
  hands.forEach((h, i) => h.forEach(t => {
    const score = t[0] === t[1] ? 100 + t[0] : t[0] + t[1];
    if (score > best) { best = score; first = i; }
  }));
  room.turn = first;
}
function legal(room, i) {
  const dm = room.dm;
  if (!dm) return [];
  const out = [];
  dm.hands[i].forEach((t, idx) => {
    if (!dm.chain.length) out.push({ idx, ends: ['L'] });
    else {
      const ends = [];
      if (t[0] === dm.ends[0] || t[1] === dm.ends[0]) ends.push('L');
      if (t[0] === dm.ends[1] || t[1] === dm.ends[1]) ends.push('R');
      if (ends.length) out.push({ idx, ends });
    }
  });
  return out;
}
function finish(room, winner, reason) {
  room.state = 'done';
  room.winner = winner;
  room.endReason = reason;
  clearTimeout(room.timer);
}
// ترجع true إذا الحركة صحيحة
function move(room, i, idx, end) {
  const dm = room.dm;
  if (!dm || room.state !== 'play' || room.turn !== i) return false;
  const hand = dm.hands[i];
  const t = hand[idx];
  if (!t) return false;
  if (!dm.chain.length) {
    dm.chain.push([t[0], t[1]]);
    dm.ends = [t[0], t[1]];
  } else if (end === 'L') {
    if (t[1] === dm.ends[0]) dm.chain.unshift([t[0], t[1]]);
    else if (t[0] === dm.ends[0]) dm.chain.unshift([t[1], t[0]]);
    else return false;
    dm.ends[0] = dm.chain[0][0];
  } else {
    if (t[0] === dm.ends[1]) dm.chain.push([t[0], t[1]]);
    else if (t[1] === dm.ends[1]) dm.chain.push([t[1], t[0]]);
    else return false;
    dm.ends[1] = dm.chain[dm.chain.length - 1][1];
  }
  hand.splice(idx, 1);
  dm.passes = 0;
  if (!hand.length) finish(room, i, 'win');
  return true;
}
function draw(room, i) {
  const dm = room.dm;
  if (!dm || room.state !== 'play' || room.turn !== i) return false;
  if (!dm.boneyard.length || legal(room, i).length) return false;
  dm.hands[i].push(dm.boneyard.pop());
  return true;
}
// ترجع 'pass' أو 'blocked' أو false
function pass(room, i) {
  const dm = room.dm;
  if (!dm || room.state !== 'play' || room.turn !== i) return false;
  if (legal(room, i).length || dm.boneyard.length) return false;
  dm.passes++;
  if (dm.passes >= room.players.length) {
    let winner = 0, best = Infinity;
    dm.hands.forEach((h, j) => {
      const pips = h.reduce((s, t) => s + t[0] + t[1], 0);
      if (pips < best) { best = pips; winner = j; }
    });
    finish(room, winner, 'blocked');
    return 'blocked';
  }
  return 'pass';
}
function botChoice(room, i) {
  const opts = legal(room, i);
  if (!opts.length) return null;
  opts.sort((a, b) => {
    const ta = room.dm.hands[i][a.idx], tb = room.dm.hands[i][b.idx];
    return (tb[0] + tb[1]) - (ta[0] + ta[1]);
  });
  return { idx: opts[0].idx, end: opts[0].ends[0] };
}
function view(room, i) {
  const dm = room.dm;
  if (!dm) return null;
  return {
    hand: dm.hands[i] || [],
    counts: dm.hands.map(h => h.length),
    chain: dm.chain,
    ends: dm.ends,
    boneyard: dm.boneyard.length,
    legal: room.turn === i && room.state === 'play' ? legal(room, i) : [],
  };
}
module.exports = { init, legal, move, draw, pass, botChoice, view, MAX: 4, MIN: 2 };
