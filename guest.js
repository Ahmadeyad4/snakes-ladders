// «الضيف الخفي»: أصدقاء بقصر، بينهم ضيف خفي واحد يخرب ويقصي. الخادم هو الحكم بالأدوار والإقصاء والتصويت.
const MIN = 4, MAX = 8;
// إحداثيات normalized 0..100 على خريطة القصر الجديدة (1024×1536)، مقاسة من الرسمة
const WALK = [[23,5,61,20],[5,13,29,21],[71,5,95,21],[5,25,30,38],[71.5,24,95,40],[5,42.5,30,52],[71.5,45.5,95,53.5],[5,57.5,30,69],[71.5,58.5,95,69.5],[5,75,30,87],[71.5,75,95,88],[36,18,68,81],[44,81,56,95],[27,17.8,38,22.2],[60,17.8,73.5,22.2],[28,31.4,38,35.8],[28,45.2,38,49.6],[28,63.5,38,67.9],[28,76.3,38,80.7],[66,34.8,73.5,39.2],[66,44.8,73.5,49.2],[66,63.5,73.5,67.9],[66,76.3,73.5,80.7]];
const TASKS = [
  { id: 'power', icon: '⚡', text: 'شغّل المولّد', room: 'غرفة الكهرباء', x: 17, y: 78 },
  { id: 'books', icon: '📚', text: 'رتّب كتب المكتبة', room: 'المكتبة', x: 83, y: 25 },
  { id: 'cook', icon: '🍳', text: 'حضّر العشاء', room: 'المطبخ', x: 17, y: 32 },
  { id: 'fountain', icon: '⛲', text: 'نظّف النافورة', room: 'الحديقة', x: 42, y: 10 },
  { id: 'crates', icon: '📦', text: 'رتّب صناديق المخزن', room: 'المخزن', x: 83, y: 76 },
  { id: 'lamp', icon: '🛏️', text: 'رتّب غرفة النوم', room: 'غرفة النوم', x: 80, y: 10 },
  { id: 'cams', icon: '📹', text: 'راجع الكاميرات', room: 'غرفة الكاميرات', x: 83, y: 46 },
  { id: 'lab', icon: '🧪', text: 'اخلط محلول المختبر', room: 'المختبر', x: 83, y: 62 },
  { id: 'piano', icon: '🎹', text: 'اعزف على البيانو', room: 'غرفة البيانو', x: 15, y: 46 },
  { id: 'bath', icon: '🛁', text: 'نظّف الحمّام', room: 'الحمّام', x: 14, y: 15 },
];
const BELL = { x: 50, y: 32 };
const SPAWN = [[50, 56], [42, 54], [58, 54], [42, 59], [58, 59], [50, 61], [37, 56], [63, 56]];
let tpSeq = Date.now() % 1000000;       // يتغير كل ما الخادم ينقل لاعباً
const SPEEDS = [15, 21, 28];   // هادئ، عادي، سريع
const SPEED = SPEEDS[1];            // وحدة عرض/ثانية عند دفع العصا كاملة
const ASPECT = 1024 / 1536;  // عرض الخريطة/ارتفاعها: وحدة y أطول بصرياً، فتُصغَّر سرعتها حتى يطابق الاتجاه إصبع اللاعب
const KILL_RANGE = 6, KILL_CD = 25000, SABO_CD = 30000, MEET_MS = 50000, TASK_MS = 2000, TALK_MS = 20000, VENT_CD = 12000;
// الممرات السرية: كل زوج يوصل بين نقطتين (المطبخ↔المخزن، البيانو↔المختبر)
const VENTS = [[{x:9,y:35},{x:91,y:85}], [{x:9,y:50},{x:91,y:67}]];
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const BLOCK = [[35.6,6.8,46.9,12.5],[7.5,14.2,14,17],[73,7,82,16],[12,30.5,24,35],[8,43.5,17,49.5],[45,42.5,59,51],[48,30.5,55.5,34],[45.5,62.5,59,74],[78,29,89,35.5],[79,45,91,49],[76,61.5,89,66],[9,76,22.5,81],[72,73,89,78.5]];   // الأثاث
const inRect = (r, x, y) => x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3];
const walkable = (x, y) => WALK.some(r => inRect(r, x, y)) && !BLOCK.some(r => inRect(r, x, y));
const shuffle = a => a.slice().sort(() => Math.random() - .5);

function init(room, api) {
  room._gapi = api;
  const n = room.players.length;
  const imp = Math.floor(Math.random() * n);
  room.guest = {
    phase: 'play', imp, sabo: false, saboCdAt: 0, meetEndsAt: 0, votes: {}, lastEject: null,
    winner: null, reason: '', tick: null, bodies: [], log: [],
  };
  room.players.forEach((p, i) => {
    const s = SPAWN[i % SPAWN.length];
    p.g = { tp: ++tpSeq, mt: 0, budget: 0, dirty: false,
      x: s[0], y: s[1], dx: 0, dy: 0, alive: true, left: false,
      role: i === imp ? 'guest' : 'friend',
      tasks: shuffle(TASKS).slice(0, 3).map(t => t.id), done: [],
      killAt: Date.now() + 10000, bellUsed: false, doing: null, botT: 0, botGoal: null,
    };
  });
  startTick(room);
}
function reset(room) { stopTick(room); room.guest = null; room.players.forEach(p => (p.g = null)); }
function stopTick(room) { if (room.guest && room.guest.tick) { clearInterval(room.guest.tick); room.guest.tick = null; } }
function startTick(room) {
  stopTick(room);
  room.guest.lastTick=Date.now();
  room.guest.tick = setInterval(() => { try { tick(room); } catch (e) { console.error('guest tick', e); } }, 50);
  if (room.guest.tick.unref) room.guest.tick.unref();
}
function resume(room) { if (room.guest && room.state === 'play' && !room.guest.tick) startTick(room); }

function aliveFriends(room) { return room.players.filter(p => p.g && p.g.alive && p.g.role === 'friend'); }
function progress(room) {
  let done = 0, total = 0;
  room.players.forEach(p => { if (p.g && p.g.role === 'friend' && !p.g.left) { total += p.g.tasks.length; done += p.g.done.length; } });
  return { done, total };
}
function finish(room, winner, reason) {
  const g = room.guest; if (!g || g.winner) return;
  g.winner = winner; g.reason = reason; g.phase = 'done';
  room.state = 'done'; room.endReason = reason;
  room.winner = winner === 'guest' ? g.imp : room.players.findIndex(p => p.g && p.g.role === 'friend');
  stopTick(room);
  room._gapi.broadcast(room, { t: 'sys', text: winner === 'guest' ? '🕵️ فاز الضيف الخفي!' : '🏆 فاز الأصدقاء!' });
  room._gapi.sendRoom(room);
}
function checkWin(room) {
  const g = room.guest; if (!g || g.winner) return true;
  const impP = room.players[g.imp];
  if (!impP || !impP.g.alive) { finish(room, 'friends', 'ejected'); return true; }
  const pr = progress(room);
  if (pr.total > 0 && pr.done >= pr.total) { finish(room, 'friends', 'tasks'); return true; }
  if (aliveFriends(room).length <= 1) { finish(room, 'guest', 'parity'); return true; }
  return false;
}

function movePlayer(room, p, dx, dy, dt) {
  const len = Math.hypot(dx, dy); if (!len) return;
  // مقدار دفع العصا يحدد السرعة (دفع خفيف = مشي بطيء)، والاتجاه حر 360°
  const mag = Math.min(1, len);
  const sp = p.g.speed || SPEED, vx = dx / len * sp * mag * dt, vy = dy / len * sp * mag * ASPECT * dt;
  if (!p.g.alive) { p.g.x = Math.max(2, Math.min(98, p.g.x + vx)); p.g.y = Math.max(2, Math.min(98, p.g.y + vy)); return; }
  // محور بمحور: الاصطدام بجدار يوقف محوره فقط وتنزلق الشخصية على الحافة بدل الالتصاق
  if (walkable(p.g.x + vx, p.g.y)) p.g.x += vx;
  if (walkable(p.g.x, p.g.y + vy)) p.g.y += vy;
}
// توجيه البوتات عبر أبواب الغرف إلى الصالة الوسطى (آخر منطقة) ثم للهدف
const ZONES=[WALK[11],[34,2,62,18],...WALK.slice(1,11)]; // الصالة أولاً، والحديقة بلا شريط باب الحمّام حتى لا تتذبذب البوتات على الحد
const DOORS=[null,{x:42,y:19},{x:33,y:17.7},{x:66,y:18},{x:33,y:34},{x:69,y:34},{x:33,y:47.2},{x:69,y:47.7},{x:33,y:64.5},{x:69,y:65.7},{x:33,y:81},{x:69,y:81}];
const HALL=0;
const zoneOf=p=>{const i=ZONES.findIndex(r=>p.x>=r[0]&&p.x<=r[2]&&p.y>=r[1]&&p.y<=r[3]);return i<0?HALL:i}; // منطقة الباب تُحسب صالة
const fields = new Map();
function field(goal) {
  const key = goal.x + ',' + goal.y; let f = fields.get(key); if (f) return f;
  f = new Int16Array(101 * 101).fill(-1); const q = [];
  for (let y = 0; y <= 100; y++) for (let x = 0; x <= 100; x++) if (walkable(x, y) && Math.hypot(x - goal.x, y - goal.y) <= 5) { f[y * 101 + x] = 0; q.push([x, y]); }
  for (let h = 0; h < q.length; h++) {
    const [x, y] = q[h];
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx > 100 || ny > 100 || f[ny * 101 + nx] >= 0 || !walkable(nx, ny)) continue;
      f[ny * 101 + nx] = f[y * 101 + x] + 1; q.push([nx, ny]);
    }
  }
  fields.set(key, f); return f;
}
function botStep(room, p, goal, dt) {
  const f = field(goal), cx = Math.round(p.g.x), cy = Math.round(p.g.y);
  let best = null, bv = 1e9;
  // أقرب خلية مجاورة للهدف (بدون قص الزوايا)
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const x = cx + dx, y = cy + dy, v = x >= 0 && y >= 0 && x <= 100 && y <= 100 ? f[y * 101 + x] : -1;
    if (v < 0 || (dx && dy && !(walkable(cx + dx, cy) && walkable(cx, cy + dy)))) continue;
    if (v < bv) { bv = v; best = { x, y }; }
  }
  if (best) {
    const vx = best.x - p.g.x, vy = best.y - p.g.y, d = Math.hypot(vx, vy), m = SPEED * dt;
    if (d > 0) { const k = Math.min(1, m / d); p.g.x += vx * k; p.g.y += vy * k; }
  }
  return dist(p.g, goal);
}

function tick(room) {
  const g = room.guest;
  if (!g || room.state !== 'play') { stopTick(room); return; }
  const now = Date.now(), dt = Math.min(.12, Math.max(.01,(now-(g.lastTick||now))/1000)); g.lastTick = now;
  let changed = false;
  if (g.phase === 'meeting') {
    // بوتات تصوّت بعد مهلة قصيرة
    room.players.forEach((p, i) => {
      if (!p.bot || !p.g.alive || g.votes[i] != null) return;
      if (!p.g.voteAt) p.g.voteAt = g.voteOpenAt + 2000 + Math.random() * 10000;
      if (now >= p.g.voteAt) { castVote(room, i, botVoteChoice(room, i)); changed = true; }
    });
    if (now >= g.meetEndsAt) { tally(room); return; }
    if (changed) room._gapi.sendRoom(room);
    return;
  }
  room.players.forEach((p, i) => {
    if (!p.g || p.g.left) return;
    if (p.bot) {
      if (p.g.doing) { /* يكمل مهمته بمكانها */ }
      else if (p.g.role === 'guest') {
        // الضيف البوت: يلاحق أقرب صديق وحده، ويقصي من تنتهي التهدئة
        const foes = aliveFriends(room).sort((a, b) => dist(p.g, a.g) - dist(p.g, b.g));
        const near = foes[0];
        if (near && dist(p.g, near.g) > 4) { botStep(room, p, near.g, dt); changed = true; }
        const witness = foes.some(q => q !== near && dist(p.g, q.g) < 13);
        if (near && !witness && dist(p.g, near.g) <= KILL_RANGE && now >= p.g.killAt && Math.random() < 0.008) doKill(room, i);
        if (!g.sabo && now >= g.saboCdAt && Math.random() < 0.001) doSabo(room, i);
      } else {
        if (g.sabo) { if (botStep(room, p, TASKS[0], dt) < 6) doTask(room, i, 'power'); changed = true; }
        else {
          const next = p.g.tasks.find(id => !p.g.done.includes(id));
          if (next) {
            const t = TASKS.find(x => x.id === next);
            if (botStep(room, p, t, dt) < 6) doTask(room, i, next);
            changed = true;
          }
        }
        // بوت يلقى جثة قريبة يبلّغ
        const body = p.g.alive && g.bodies.find(b => dist(p.g, b) < 8);
        if (body && Math.random() < 0.5) { startMeeting(room, i, 'report'); return; }
      }
    } else if (p.g.dirty) {
      p.g.dirty = false; changed = true;
    } else if (p.g.dx || p.g.dy) {
      movePlayer(room, p, p.g.dx, p.g.dy, dt); changed = true;
    }
    // إكمال مهمة جارية
    if (p.bot && p.g.doing && p.g.doing.until === Infinity) p.g.doing = null;
    if (p.g.doing && now >= p.g.doing.until) {
      const t = TASKS.find(x => x.id === p.g.doing.id);
      p.g.doing = null;
      if (t && dist(p.g, t) < 7) completeTask(room, i, t);
      changed = true;
    }
  });
  if (checkWin(room)) return;
  if (changed) room._gapi.sendRoom(room);
}

function completeTask(room, i, t) {
  const g = room.guest, p = room.players[i];
  if (t.id === 'power' && g.sabo) {
    g.sabo = false;
    room._gapi.broadcast(room, { t: 'sys', text: '💡 ' + p.name + ' صلّح الكهرباء' });
  }
  if (p.g.role === 'friend' && p.g.tasks.includes(t.id) && !p.g.done.includes(t.id)) p.g.done.push(t.id);
  checkWin(room);
}
function doTask(room, i, id) {
  const g = room.guest, p = room.players[i];
  if (!g || g.phase !== 'play' || !p.g || p.g.left || p.g.doing) return false;
  if (!p.g.alive && id === 'power') return false;
  const t = TASKS.find(x => x.id === id);
  if (!t || dist(p.g, t) > 7) return false;
  if (t.id === 'power' && g.sabo) { /* إصلاح الكهرباء مسموح لأي صديق */ }
  else if (!p.g.tasks.includes(id) || p.g.done.includes(id)) return false;
  p.g.doing = { id, start: Date.now(), until: p.bot ? Date.now() + TASK_MS : Infinity };
  room._gapi.sendRoom(room);
  return true;
}
function doKill(room, i) {
  const g = room.guest, p = room.players[i], now = Date.now();
  if (!g || g.phase !== 'play' || !p.g || p.g.role !== 'guest' || !p.g.alive || now < p.g.killAt) return false;
  const foes = aliveFriends(room).filter(q => dist(p.g, q.g) <= KILL_RANGE)
    .sort((a, b) => dist(p.g, a.g) - dist(p.g, b.g));
  if (!foes.length) return false;
  const victim = foes[0];
  victim.g.alive = false; victim.g.doing = null;
  g.log.push({ a: i, b: room.players.indexOf(victim) });
  g.bodies.push({ i: room.players.indexOf(victim), x: victim.g.x, y: victim.g.y });
  p.g.killAt = now + KILL_CD;
  room._gapi.send(victim.ws, { t: 'sys', text: '👻 أقصاك الضيف الخفي! تقدر تتفرج وتحجي ويا المقصيين.' });
  if (!checkWin(room)) room._gapi.sendRoom(room);
  return true;
}
function doSabo(room, i) {
  const g = room.guest, p = room.players[i], now = Date.now();
  if (!g || g.phase !== 'play' || !p.g || p.g.role !== 'guest' || !p.g.alive || g.sabo || now < g.saboCdAt) return false;
  g.sabo = true; g.saboCdAt = now + SABO_CD;
  room._gapi.broadcast(room, { t: 'sys', text: '🌑 انطفأت كهرباء القصر! صلّحوها من غرفة الكهرباء ⚡' });
  room._gapi.sendRoom(room);
  return true;
}
function doVent(room, i) {
  const g = room.guest, p = room.players[i], now = Date.now();
  if (!g || g.phase !== 'play' || !p.g || p.g.role !== 'guest' || !p.g.alive || now < (p.g.ventAt || 0)) return false;
  for (const pair of VENTS) for (let k = 0; k < 2; k++) if (dist(p.g, pair[k]) <= 7) {
    p.g.x = pair[1 - k].x; p.g.y = pair[1 - k].y; p.g.ventAt = now + VENT_CD; p.g.tp = ++tpSeq;
    room._gapi.sendRoom(room); return true;
  }
  return false;
}
function startMeeting(room, i, why) {
  const g = room.guest, p = room.players[i];
  if (!g || g.phase !== 'play' || !p.g || !p.g.alive) return false;
  if (why === 'bell') {
    if (p.g.bellUsed || dist(p.g, BELL) > 7) return false;
    p.g.bellUsed = true;
  } else {
    if (!g.bodies.some(b => dist(p.g, b) < 7)) return false;
  }
  g.phase = 'meeting'; g.votes = {}; g.meetEndsAt = Date.now() + MEET_MS; g.voteOpenAt = Date.now() + TALK_MS; g.bodies = [];
  room.players.forEach(q => { if (q.g) { q.g.dx = q.g.dy = 0; q.g.doing = null; q.g.voteAt = 0; } });
  room._gapi.broadcast(room, { t: 'sys', text: why === 'bell' ? '🔔 ' + p.name + ' دك جرس الاجتماع!' : '🚨 ' + p.name + ' لكى واحد مقصي وبلّغ!' });
  room._gapi.sendRoom(room);
  return true;
}
function botVoteChoice(room, i) {
  const g = room.guest, me = room.players[i];
  const alive = room.players.map((q, qi) => qi).filter(qi => qi !== i && room.players[qi].g.alive);
  if (!alive.length) return -1;
  if (me.g.role === 'guest') return alive[Math.floor(Math.random() * alive.length)];
  // صديق بوت: يصوّت عشوائياً، وأحياناً يتخطى
  if (Math.random() < 0.2) return -1;
  return alive[Math.floor(Math.random() * alive.length)];
}
function castVote(room, i, target) {
  const g = room.guest, p = room.players[i];
  if (!g || g.phase !== 'meeting' || !p.g || !p.g.alive || g.votes[i] != null) return false;
  if (Date.now() < g.voteOpenAt && !p.left && !p.g.left) return false; // وقت النقاش
  if (target !== -1 && (!room.players[target] || !room.players[target].g.alive || target === i)) return false;
  g.votes[i] = target;
  const aliveN = room.players.filter(q => q.g && q.g.alive).length;
  if (Object.keys(g.votes).length >= aliveN) { tally(room); return true; }
  room._gapi.sendRoom(room);
  return true;
}
function tally(room) {
  const g = room.guest;
  if (!g || g.phase !== 'meeting') return;
  const counts = {}, list = Object.entries(g.votes).map(([a, b]) => [+a, b]);
  Object.values(g.votes).forEach(v => { if (v >= 0) counts[v] = (counts[v] || 0) + 1; });
  let top = -1, topN = 0, tie = false;
  Object.entries(counts).forEach(([k, v]) => {
    if (v > topN) { top = +k; topN = v; tie = false; } else if (v === topN) tie = true;
  });
  g.phase = 'play'; g.votes = {}; g.meetEndsAt = 0;
  if (top >= 0 && !tie) {
    const out = room.players[top];
    out.g.alive = false;
    g.lastEject = { i: top, role: out.g.role, at: Date.now(), votes: list }; g.log.push({ a: -1, b: top });
    room._gapi.broadcast(room, { t: 'sys', text: '🗳️ خرج ' + out.name + (out.g.role === 'guest' ? ' — وكان هو الضيف الخفي! 🕵️' : ' — وكان صديقاً بريئاً 😔') });
  } else {
    g.lastEject = { i: -1, role: null, at: Date.now(), votes: list };
    room._gapi.broadcast(room, { t: 'sys', text: '🗳️ تعادل أو تخطي — ما خرج أحد' });
  }
  // بعد الاجتماع الكل يرجع للصالة
  room.players.forEach((p, i) => { if (p.g && p.g.alive) { p.g.x = SPAWN[i % SPAWN.length][0]; p.g.y = SPAWN[i % SPAWN.length][1]; p.g.tp = ++tpSeq; } });
  if (!checkWin(room)) room._gapi.sendRoom(room);
}
function leave(room, player) {
  const g = room.guest, i = room.players.indexOf(player);
  if (player.g) { player.g.alive = false; player.g.left = true; }
  if (g && room.state === 'play') {
    room._gapi.broadcast(room, { t: 'sys', text: '🚪 ' + player.name + ' خرج من القصر' });
    if (g.phase === 'meeting' && i >= 0 && g.votes[i] == null) castVote(room, i, -1);
    checkWin(room);
    if (room.state === 'play') room._gapi.sendRoom(room);
  }
}
function handle(room, player, m) {
  const i = room.players.indexOf(player), g = room.guest;
  if (i < 0 || !g || !player.g) return;
  if (m.t === 'gmove') {
    if (player.g && SPEEDS.includes(m.s)) player.g.speed = m.s;
    if (g.phase !== 'play' || player.g.left) { player.g.dx = player.g.dy = 0; return; }
    const dx = Math.max(-1, Math.min(1, +m.dx || 0)), dy = Math.max(-1, Math.min(1, +m.dy || 0));
    // الجهاز يحرك شخصيته فوراً ويرسل مكانها، والخادم يتأكد أنها ما تجاوزت السرعة ولا دخلت بحائط
    if (typeof m.x === 'number' && typeof m.y === 'number') {
      const me = player.g, now = Date.now(), sp = me.speed || SPEED;
      me.dx = me.dy = 0;
      me.budget = Math.min(sp * 1.2, me.budget + sp * 1.3 * Math.min(1.5, (now - me.mt) / 1000)); me.mt = now;
      const d = Math.hypot(m.x - me.x, m.y - me.y);
      const inside = me.alive ? walkable(m.x, m.y) : m.x >= 2 && m.x <= 98 && m.y >= 2 && m.y <= 98;
      if (m.tp === me.tp && inside && d <= me.budget + 1) { me.x = m.x; me.y = m.y; me.budget = Math.max(0, me.budget - d); me.dirty = true; }
      return;
    }
    player.g.dx = dx; player.g.dy = dy;
  } else if (m.t === 'gtask') doTask(room, i, String(m.id || ''));
  else if (m.t === 'gcancel') { if (player.g) { player.g.doing = null; room._gapi.sendRoom(room); } }
  else if (m.t === 'gdone') {
    const d = player.g && player.g.doing, t = d && TASKS.find(x => x.id === d.id);
    if (g.phase === 'play' && t && Date.now() - d.start >= 1000 && dist(player.g, t) < 7) { player.g.doing = null; completeTask(room, i, t); room._gapi.sendRoom(room); checkWin(room); }
  }
  else if (m.t === 'gkill') doKill(room, i);
  else if (m.t === 'gsabo') doSabo(room, i);
  else if (m.t === 'gvent') doVent(room, i);
  else if (m.t === 'gbell') startMeeting(room, i, 'bell');
  else if (m.t === 'greport') startMeeting(room, i, 'report');
  else if (m.t === 'gvote') castVote(room, i, parseInt(m.i));
}
function chatRoute(room, player) {
  const g = room.guest;
  if (!g || room.state !== 'play') return { scope: null, to: room.players };
  if (!player.g || !player.g.alive) return { scope: 'dead', to: room.players.filter(q => q.g && !q.g.alive) };
  if (g.phase === 'meeting') return { scope: null, to: room.players };
  return null; // أثناء اللعب الأحياء ما يحجون (حتى ما ينكشف الضيف)
}
function view(room, i) {
  const g = room.guest, me = room.players[i];
  if (!g || !me || !me.g) return null;
  const pr = progress(room);
  return {
    phase: g.phase, role: me.g.role, alive: me.g.alive,
    tasks: me.g.tasks.map(id => { const t = TASKS.find(x => x.id === id); return { ...t, done: me.g.done.includes(id) }; }),
    allTasks: TASKS, bell: BELL, progress: pr, sabo: g.sabo,
    killIn: me.g.role === 'guest' ? Math.max(0, me.g.killAt - Date.now()) : 0,
    saboIn: me.g.role === 'guest' ? Math.max(0, g.saboCdAt - Date.now()) : 0,
    bellUsed: me.g.bellUsed, doing: me.g.doing ? me.g.doing.id : null,
    meetEndsAt: g.meetEndsAt || null, votesIn: Object.keys(g.votes).length,
    myVote: g.votes[i] != null ? g.votes[i] : null,
    bodies: g.bodies, lastEject: g.lastEject, voteOpenAt: g.voteOpenAt || 0,
    vents: me.g.role === 'guest' ? VENTS : [],
    winner: g.winner, reason: g.reason, imp: g.winner ? g.imp : null, log: g.winner ? g.log : [],
    tp: me.g.tp,
    pos: room.players.map(p => p.g ? { x: +p.g.x.toFixed(1), y: +p.g.y.toFixed(1), alive: p.g.alive, left: !!p.g.left } : null),
  };
}
module.exports = { MIN, MAX, TASKS, WALK, ZONES, DOORS, BELL, SPAWN, SPEED, ASPECT, movePlayer, botStep, walkable, init, reset, resume, leave, handle, chatRoute, view };
