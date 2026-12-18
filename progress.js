// تقدم اللاعب: مستوى ورتب + مهام يومية/أسبوعية + إحصائيات ملف اللاعب
// كل شيء على السيرفر ويُحفظ داخل حساب اللاعب u.prog
const economy = require('./economy');
const GAMES = ['snakes', 'ludo', 'mafia', 'mheibes'];
const GAME_NAME = { snakes: 'حية ودرج', ludo: 'لودو', mafia: 'مافيا', mheibes: 'محيبس' };
const MIN_GAME_MS = 45000;

// ---------- المستوى والرتبة ----------
// المستوى n يحتاج مجموع خبرة 50*(n-1)^2
const levelOf = xp => Math.floor(Math.sqrt(Math.max(0, xp) / 50)) + 1;
const xpForLevel = lv => 50 * (lv - 1) * (lv - 1);
const RANKS = [
  { min: 28, name: 'أسطوري', ic: '👑' },
  { min: 18, name: 'ألماسي', ic: '💎' },
  { min: 10, name: 'ذهبي', ic: '🥇' },
  { min: 5, name: 'فضي', ic: '🥈' },
  { min: 1, name: 'برونزي', ic: '🥉' },
];
const rankOf = lv => RANKS.find(r => lv >= r.min) || RANKS[RANKS.length - 1];
function levelView(xp) {
  const lv = levelOf(xp), cur = xpForLevel(lv), next = xpForLevel(lv + 1), rank = rankOf(lv);
  return { xp, level: lv, rank: rank.name, rankIc: rank.ic, into: xp - cur, need: next - cur };
}

// ---------- بيانات اللاعب ----------
function ensure(u) {
  if (!u.prog || typeof u.prog !== 'object') u.prog = {};
  const p = u.prog;
  if (!Number.isFinite(p.xp)) p.xp = 0;
  if (!p.stats || typeof p.stats !== 'object') p.stats = {};
  GAMES.forEach(g => {
    if (!p.stats[g] || typeof p.stats[g] !== 'object') p.stats[g] = { games: 0, wins: 0 };
    if (!Number.isFinite(p.stats[g].games)) p.stats[g].games = 0;
    if (!Number.isFinite(p.stats[g].wins)) p.stats[g].wins = 0;
  });
  if (!Number.isFinite(p.streak)) p.streak = 0;
  if (!Number.isFinite(p.bestStreak)) p.bestStreak = 0;
  if (!Number.isFinite(p.warShots)) p.warShots = 0;
  if (!Number.isFinite(p.warDamage)) p.warDamage = 0;
  if (!Number.isFinite(p.warBest)) p.warBest = 0;
  if (!Number.isFinite(p.warCaptures)) p.warCaptures = 0;
  if (!p.missions || typeof p.missions !== 'object') p.missions = {};
  return p;
}

// ---------- المهام ----------
// التاريخ بتوقيت بغداد (UTC+3) حتى تتجدد المهام بنص الليل عند اللاعبين
function baghdad(now) { return new Date(now + 3 * 3600e3); }
function dayKey(now) { return baghdad(now).toISOString().slice(0, 10); }
function weekKey(now) {
  const d = baghdad(now);
  const day = (d.getUTCDay() + 6) % 7;               // الاثنين = 0
  d.setUTCDate(d.getUTCDate() - day);
  return d.toISOString().slice(0, 10);
}
function seedOf(key) { let h = 0; for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }

const DAILY_POOL = [
  { id: 'play3', ic: '🎲', text: 'العب 3 مباريات', goal: 3, coins: 30, xp: 20, ev: 'game' },
  { id: 'win1', ic: '🏆', text: 'افوز بمباراة وحدة', goal: 1, coins: 40, xp: 25, ev: 'win' },
  { id: 'win2', ic: '🏆', text: 'افوز بمباراتين', goal: 2, coins: 70, xp: 40, ev: 'win' },
  { id: 'war5', ic: '🏰', text: 'اضرب 5 ضربات أبراج بمود الحرب', goal: 5, coins: 40, xp: 25, ev: 'warShots' },
  { id: 'wardmg60', ic: '💥', text: 'سبّب 60 خانة إرجاع بمود الحرب', goal: 60, coins: 50, xp: 30, ev: 'warDamage' },
  { id: 'snakes2', ic: '🐍', text: 'العب مباراتين حية ودرج', goal: 2, coins: 30, xp: 20, ev: 'game:snakes' },
  { id: 'ludo1', ic: '🎲', text: 'العب مباراة لودو', goal: 1, coins: 25, xp: 15, ev: 'game:ludo' },
  { id: 'mheibes1', ic: '💍', text: 'العب مباراة محيبس', goal: 1, coins: 25, xp: 15, ev: 'game:mheibes' },
  { id: 'mafia1', ic: '🕵️', text: 'العب مباراة مافيا', goal: 1, coins: 30, xp: 20, ev: 'game:mafia' },
  { id: 'cap2', ic: '🚩', text: 'احتل برجين بمود الحرب', goal: 2, coins: 35, xp: 20, ev: 'warCaptures' },
];
const WEEKLY_POOL = [
  { id: 'wplay15', ic: '🎮', text: 'العب 15 مباراة هذا الأسبوع', goal: 15, coins: 150, xp: 100, ev: 'game' },
  { id: 'wwin7', ic: '🏆', text: 'افوز بـ7 مباريات هذا الأسبوع', goal: 7, coins: 200, xp: 130, ev: 'win' },
  { id: 'wwar30', ic: '🏰', text: 'اضرب 30 ضربة أبراج هذا الأسبوع', goal: 30, coins: 180, xp: 120, ev: 'warShots' },
  { id: 'wall4', ic: '🌈', text: 'العب مباراة بكل لعبة من الألعاب الأربع', goal: 4, coins: 160, xp: 110, ev: 'allGames' },
  { id: 'wwardmg400', ic: '☄️', text: 'سبّب 400 خانة إرجاع بمود الحرب', goal: 400, coins: 220, xp: 140, ev: 'warDamage' },
];
// اختيار ثابت لكل فترة: نفس المهام لكل اللاعبين بنفس اليوم/الأسبوع
function pickMissions(pool, key, count) {
  const idx = pool.map((_, i) => i);
  let s = seedOf(key);
  for (let i = idx.length - 1; i > 0; i--) { s = (s * 1103515245 + 12345) >>> 0; const j = s % (i + 1); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  return idx.slice(0, count).map(i => pool[i]);
}
function periodState(p, kind, key) {
  if (!p.missions[kind] || p.missions[kind].key !== key) p.missions[kind] = { key, prog: {}, claimed: [], gamesPlayed: [] };
  const st = p.missions[kind];
  if (!st.prog || typeof st.prog !== 'object') st.prog = {};
  if (!Array.isArray(st.claimed)) st.claimed = [];
  if (!Array.isArray(st.gamesPlayed)) st.gamesPlayed = [];
  return st;
}
function missionsFor(p, now) {
  const out = [];
  [['daily', dayKey(now), pickMissions(DAILY_POOL, 'd' + dayKey(now), 3), 'يومية'],
   ['weekly', weekKey(now), pickMissions(WEEKLY_POOL, 'w' + weekKey(now), 3), 'أسبوعية']].forEach(([kind, key, list, label]) => {
    const st = periodState(p, kind, key);
    list.forEach(m => out.push({
      id: kind + ':' + m.id, kind, label, ic: m.ic, text: m.text, goal: m.goal,
      coins: m.coins, xp: m.xp, ev: m.ev,
      prog: Math.min(m.goal, st.prog[m.id] || 0),
      done: (st.prog[m.id] || 0) >= m.goal,
      claimed: st.claimed.includes(m.id),
    }));
  });
  return out;
}
function bumpMissions(p, now, events) {
  const doneNow = [];
  [['daily', dayKey(now), pickMissions(DAILY_POOL, 'd' + dayKey(now), 3)],
   ['weekly', weekKey(now), pickMissions(WEEKLY_POOL, 'w' + weekKey(now), 3)]].forEach(([kind, key, list]) => {
    const st = periodState(p, kind, key);
    list.forEach(m => {
      const before = st.prog[m.id] || 0;
      let add = 0;
      if (m.ev === 'allGames') {
        events.filter(e => e.type === 'game').forEach(e => { if (!st.gamesPlayed.includes(e.game)) st.gamesPlayed.push(e.game); });
        st.prog[m.id] = st.gamesPlayed.length;
      } else {
        events.forEach(e => {
          if (m.ev === 'game' && e.type === 'game') add += 1;
          else if (m.ev === 'win' && e.type === 'game' && e.win) add += 1;
          else if (m.ev.startsWith('game:') && e.type === 'game' && e.game === m.ev.slice(5)) add += 1;
          else if (m.ev === e.type) add += e.n || 0;
        });
        st.prog[m.id] = before + add;
      }
      if (before < m.goal && (st.prog[m.id] || 0) >= m.goal && !st.claimed.includes(m.id)) doneNow.push(m);
    });
  });
  return doneNow;
}
function claimMission(u, fullId) {
  const now = Date.now(), p = ensure(u);
  const m = missionsFor(p, now).find(x => x.id === fullId);
  if (!m) return { err: 'هذه المهمة مو موجودة' };
  if (m.claimed) return { err: 'استلمت جائزة هذه المهمة من قبل' };
  if (!m.done) return { err: 'لسه ما كملت المهمة (' + m.prog + '/' + m.goal + ')' };
  const st = p.missions[m.kind];
  st.claimed.push(m.id.split(':')[1]);
  const e = economy.ensure(u);
  e.coins += m.coins;
  const before = levelOf(p.xp);
  p.xp += m.xp;
  return { ok: true, msg: '📋 كملت مهمة: +' + m.coins + ' 🪙 و+' + m.xp + ' خبرة', levelUp: levelOf(p.xp) > before ? levelOf(p.xp) : 0 };
}

// ---------- نهاية اللعبة: خبرة وإحصائيات ومهام ----------
function settle(room, userOf) {
  const out = [];
  if (room.progSettled) return out;
  room.progSettled = true;
  if (room.endReason !== 'win') return out;
  if (Date.now() - (room.startedAt || 0) < MIN_GAME_MS) return out;
  const game = GAMES.includes(room.game) ? room.game : 'snakes';
  const humans = room.players.filter(p => !p.bot);
  const solo = humans.length < 2;
  const wins = economy.winnersOf(room);
  const now = Date.now();
  room.players.forEach((pl, i) => {
    if (pl.bot || pl.left) return;
    const u = userOf(pl.token);
    if (!u) return;
    const p = ensure(u);
    const win = wins.has(i);
    p.stats[game].games += 1;
    if (win) { p.stats[game].wins += 1; p.streak += 1; p.bestStreak = Math.max(p.bestStreak, p.streak); }
    else p.streak = 0;
    let xp = win ? 60 : 25;
    if (solo) xp = Math.round(xp / 2);
    const events = [{ type: 'game', game, win }];
    if (game === 'snakes' && room.mode === 'war' && room.wstats && room.wstats[i]) {
      const ws = room.wstats[i];
      p.warShots += ws.shots || 0;
      p.warDamage += ws.damage || 0;
      p.warCaptures += ws.captures || 0;
      if (room.wmax && room.wmax.i === i) p.warBest = Math.max(p.warBest, room.wmax.power || 0);
      events.push({ type: 'warShots', n: ws.shots || 0 }, { type: 'warDamage', n: ws.damage || 0 }, { type: 'warCaptures', n: ws.captures || 0 });
    }
    const before = levelOf(p.xp);
    p.xp += xp;
    const doneNow = bumpMissions(p, now, events);
    out.push({ u, win, xp, levelUp: levelOf(p.xp) > before ? levelOf(p.xp) : 0, missionsDone: doneNow.map(m => m.text) });
  });
  return out;
}

// ---------- العرض للواجهة ----------
function profileView(u) {
  const p = ensure(u), now = Date.now();
  const stats = {};
  let games = 0, wins = 0;
  GAMES.forEach(g => {
    const s = p.stats[g];
    games += s.games; wins += s.wins;
    stats[g] = { name: GAME_NAME[g], games: s.games, wins: s.wins, rate: s.games ? Math.round(s.wins / s.games * 100) : 0 };
  });
  return {
    t: 'profile',
    ...levelView(p.xp),
    games, wins, rate: games ? Math.round(wins / games * 100) : 0,
    streak: p.streak, bestStreak: p.bestStreak,
    war: { shots: p.warShots, damage: p.warDamage, best: p.warBest, captures: p.warCaptures },
    stats,
    missions: missionsFor(p, now),
  };
}
function publicOf(u) {
  if (!u) return null;
  const v = levelView(ensure(u).xp);
  return { level: v.level, rank: v.rank, rankIc: v.rankIc };
}

module.exports = { ensure, settle, claimMission, profileView, publicOf, levelOf, levelView, missionsFor, bumpMissions };
