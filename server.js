// Keri Vaada Makkale — standalone multiplayer party game server.
// No external dependencies. Run: node server.js  (PORT env var respected)
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const FILMS = require('./films');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');

// Dedupe film pools by title
for (const k of Object.keys(FILMS)) {
  const seen = new Set();
  FILMS[k] = FILMS[k].filter(f => !seen.has(f.title.toLowerCase()) && seen.add(f.title.toLowerCase()));
}

// Films used today (server-wide, resets at midnight) so nothing repeats same day.
let usedDay = new Date().toDateString();
let usedToday = new Set();
function markUsed(title) {
  const today = new Date().toDateString();
  if (today !== usedDay) { usedDay = today; usedToday = new Set(); }
  usedToday.add(title.toLowerCase());
}
function isUsed(title) {
  if (new Date().toDateString() !== usedDay) { usedDay = new Date().toDateString(); usedToday = new Set(); }
  return usedToday.has(title.toLowerCase());
}

const COMMENTARY = {
  start: ["Keri vaada makkale! Show thudangam!", "Lights, camera... abhinayam!", "Ellavarum ready aano? Padam pidicho!"],
  correct: ["Adipoli! Team super aanu!", "Kidu! Ithaanu abhinayam!", "Poli sanam! Point urappu!", "Ente ponno, entha oru guess!"],
  wrong: ["Ayyo! Athalla makkale!", "Close aanu... pakshe alla!", "Enthuva ithu? Veendum try cheyyu!"],
  timeout: ["Samayam kazhinju! Ayyo paavam!", "Time up! Steal chance varunnu!", "Buzzer adichu! Ini matte teaminte chance!"],
  steal: ["Steal cheytho? Kalakki!", "Mattoru team point thookki!", "Ayyo, point poyi makkale!"],
  pass: ["Pass cheythu! Paavam actor!", "Ariyilla alle? Saramilla, next!"],
  swap: ["Swap! Puthiya padam varunnu!", "Aa padam venda, vere onnu!"],
  super: ["SUPER ROUND! Double points makkale!", "Ippo kalichaal double! Keri vaada!"],
  winner: ["Champions! Keri vaada makkale, cup edutho!", "Vijayikal ethiyirikkunnu! Adipoli!"],
};
const pick = a => a[Math.floor(Math.random() * a.length)];

const PUNISHMENTS = [
  '🎤 ഒരു മലയാളം പാട്ട് അഭിനയിച്ച് പാടണം!',
  '🕺 ജയിച്ചവർ പറയുന്ന ഡയലോഗിന് ഡാൻസ് ചെയ്യണം!',
  '☕ എല്ലാവർക്കും ചായ ഉണ്ടാക്കി കൊടുക്കണം!',
  '📸 ജയിച്ചവരുടെ കൂടെ ഫണ്ണി പോസ് ഫോട്ടോ എടുത്ത് സ്റ്റാറ്റസ് ഇടണം!',
  '🎭 ഒരു ഫേമസ് സീൻ അഭിനയിക്കണം — ആരും ചിരിക്കാൻ പാടില്ല!',
  '🗣️ ഒരു മിനിറ്റ് ഇംഗ്ലീഷിൽ മാത്രം സംസാരിക്കണം!',
  '👑 ജയിച്ചവരെ "മഹാ രാജാവ്" എന്ന് വിളിച്ച് സല്യൂട്ട് ചെയ്യണം!',
  '🍋 ഒരു നാരങ്ങ കഷ്ണം മുഖം മാറ്റാതെ കഴിക്കണം!',
  '🎬 ഒരു ഡയലോഗ് ഫുൾ സ്റ്റൈലിൽ പറയണം!',
  '🐒 ജയിച്ചവർ പറയുന്ന മൃഗത്തെ അനുകരിക്കണം!',
  '💪 ടീം ഒരുമിച്ച് 20 സ്ക്വാറ്റ്സ് ചെയ്യണം!',
  '🍿 ജയിച്ചവർക്ക് സ്നാക്സ് സെർവ് ചെയ്യണം!',
  '🔤 ഇംഗ്ലീഷ് അക്ഷരമാല തിരിച്ച് പറയാൻ ശ്രമിക്കണം!',
  '💐 ഓരോ ജയിച്ചവരെയും സിനിമാ ഡയലോഗ് സ്റ്റൈലിൽ പ്രശംസിക്കണം!',
];
const NAUGHTY_WHEEL = [
  '🌶️ ജയിച്ചവർ തിരഞ്ഞെടുക്കുന്ന പാർട്ണറുടെ കൂടെ ഒരു റൊമാന്റിക് പാട്ടിന് സ്ലോ ഡാൻസ് ചെയ്യണം! (സമ്മതത്തോടെ മാത്രം)',
  '🌶️ ജയിച്ചവരിൽ ഒരാളുടെ ചെവിയിൽ ഒരു സിനിമാ റൊമാന്റിക് ഡയലോഗ് മന്ത്രിക്കണം!',
  '🌶️ ജയിച്ച ടീമിലെ ഒരാൾക്ക് ഷോൾഡർ മസാജ് കൊടുക്കണം!',
  '🌶️ ജയിച്ചവരിൽ ഒരാൾക്ക് സ്നാക്സ് വായിൽ വെച്ച് കൊടുക്കണം!',
  '🌶️ ഒരു പാർട്ണറുടെ കൂടെ ഫേമസ് റൊമാന്റിക് സീൻ അഭിനയിക്കണം!',
  '🌶️ ഓരോ ജയിച്ചവർക്കും കണ്ണിറുക്കി ഫ്ലൈയിംഗ് കിസ് കൊടുക്കണം!',
  '🌶️ നിന്റെ ക്രഷ് ടൈപ്പ് എങ്ങനെയാണെന്ന് വിശദമായി പറയണം!',
  '🌶️ ജയിച്ചവരിൽ ഒരാളോട് സിനിമാ സ്റ്റൈലിൽ പ്രൊപ്പോസ് ചെയ്യണം!',
  '🌶️ പാർട്ണറുടെ കൈ പിടിച്ച് 30 സെക്കൻഡ് കണ്ണിൽ നോക്കി ചിരിക്കാതെ ഇരിക്കണം!',
  '🌶️ ജയിച്ചവരിൽ ഒരാളുടെ ഏറ്റവും ആകർഷകമായ കാര്യം പറഞ്ഞ് പ്രശംസിക്കണം!',
  '🌶️ ഒരു ഐറ്റം ഡാൻസ് സ്റ്റൈലിൽ കിടിലൻ ഡാൻസ് ചെയ്യണം!',
  '🌶️ പാർട്ണറെ നോക്കി ഒരു റൊമാന്റിക് പാട്ട് പാടണം!',
  '🌶️ ഫസ്റ്റ് ഡേറ്റ് സീൻ അഭിനയിക്കണം — പാർട്ണറെ ഇംപ്രസ് ചെയ്യണം!',
  '🌶️ ജയിച്ചവർ പറയുന്ന പേരിനോട് ഒരു ലവ് ലെറ്റർ ഉറക്കെ വായിക്കണം!',
];
const TRUTH_DARE = {
  truth: {
    funny: [
      '🤔 നീ ചെയ്ത ഏറ്റവും നാണക്കേടുള്ള കാര്യം എന്താണ്?',
      '🤔 കള്ളം പറഞ്ഞ് പിടിക്കപ്പെട്ട ഒരു സംഭവം പറയൂ!',
      '🤔 നിന്റെ ഏറ്റവും വലിയ പേടി എന്താണ്?',
      '🤔 ഫോണിൽ ഏറ്റവും കൂടുതൽ സമയം ചെലവാക്കുന്ന ആപ്പ് ഏതാണ്?',
      '🤔 ആരും അറിയാത്ത നിന്റെ ഒരു രഹസ്യ കഴിവ് പറയൂ!',
      '🤔 സ്കൂളിൽ ചെയ്ത ഏറ്റവും വലിയ കുസൃതി എന്തായിരുന്നു?',
      '🤔 നീ ഏറ്റവും കൂടുതൽ തവണ കണ്ട സിനിമ ഏതാണ്?',
      '🤔 ഉറക്കത്തിൽ സംസാരിക്കാറുണ്ടോ? എന്താണ് പറഞ്ഞത്?',
      '🤔 നിന്റെ ഏറ്റവും മോശം ഫാഷൻ സ്റ്റൈൽ ഏതായിരുന്നു?',
      '🤔 ആരെയെങ്കിലും തെറ്റിദ്ധരിച്ച് മെസ്സേജ് അയച്ചിട്ടുണ്ടോ?',
      '🤔 നിനക്ക് ഏറ്റവും ഇഷ്ടമില്ലാത്ത ഭക്ഷണം ഏതാണ്? എന്തുകൊണ്ട്?',
      '🤔 ഒരു ദിവസം അദൃശ്യനായാൽ ആദ്യം എന്ത് ചെയ്യും?',
    ],
    naughty: [
      '🔥 നിന്റെ ആദ്യത്തെ ക്രഷ് ആരായിരുന്നു? കഥ പറയൂ!',
      '🔥 ആദ്യത്തെ കിസ്സിന്റെ കഥ പറയൂ — എവിടെ, എപ്പോൾ?',
      '🔥 ഏറ്റവും നാണക്കേടായ റൊമാന്റിക് നിമിഷം ഏതാണ്?',
      '🔥 ഇപ്പോൾ മനസ്സിൽ ഒരു ക്രഷ് ഉണ്ടോ? സൂചന തരൂ!',
      '🔥 ഒരു സെലിബ്രിറ്റി ക്രഷ് ആരാണ്? എന്തുകൊണ്ട്?',
      '🔥 ഏറ്റവും റൊമാന്റിക് ആയി ചെയ്ത കാര്യം എന്താണ്?',
      '🔥 ഡേറ്റിൽ പോയി പാളിപ്പോയ ഒരു അനുഭവം പറയൂ!',
      '🔥 നിന്നെ ഏറ്റവും ആകർഷിക്കുന്നത് എന്താണ് — ചിരിയോ, കണ്ണുകളോ, ശബ്ദമോ?',
      '🔥 ആരെങ്കിലും നിന്നോട് പ്രൊപ്പോസ് ചെയ്തിട്ടുണ്ടോ? എന്ത് മറുപടി കൊടുത്തു?',
      '🔥 നിന്റെ ഡ്രീം ഡേറ്റ് എങ്ങനെയായിരിക്കും?',
      '🔥 ഒരു രഹസ്യ പ്രണയ കത്ത് എഴുതിയിട്ടുണ്ടോ? ആർക്ക്?',
      '🔥 ഏറ്റവും ഹോട്ട് ആയ സിനിമാ സീൻ ഏതാണ് നിന്റെ അഭിപ്രായത്തിൽ?',
    ],
  },
  dare: {
    funny: [
      '🎯 ഒരു മിനിറ്റ് കുരങ്ങനെ പോലെ അഭിനയിക്കണം!',
      '🎯 നിന്റെ പേര് പാട്ടായി പാടണം!',
      '🎯 കണ്ണടച്ച് ഒരു ചിത്രം വരയ്ക്കണം, മറ്റുള്ളവർ ഊഹിക്കണം!',
      '🎯 ഒരു വാർത്താ അവതാരകനെ പോലെ ഇന്നത്തെ സംഭവങ്ങൾ പറയണം!',
      '🎯 30 സെക്കൻഡ് ചിരിക്കാതെ എല്ലാവരെയും നോക്കണം!',
      '🎯 ഒരു സിനിമാ ഡയലോഗ് കുഞ്ഞിന്റെ ശബ്ദത്തിൽ പറയണം!',
      '🎯 തലയിൽ ഒരു പുസ്തകം വെച്ച് മുറിയിൽ നടക്കണം!',
      '🎯 നിന്റെ പ്രിയപ്പെട്ട പാട്ട് വായ മൂടി മൂളണം, ടീം ഊഹിക്കണം!',
      '🎯 ഒരു മിനിറ്റ് റോബോട്ട് പോലെ സംസാരിക്കണം!',
      '🎯 എല്ലാവർക്കും ഓരോ വിളിപ്പേര് ഇടണം!',
      '🎯 കസേരയിൽ ഇരുന്ന് ഡാൻസ് ചെയ്യണം!',
      '🎯 ഒരു പരസ്യം അഭിനയിച്ച് കാണിക്കണം — സാധനം ജയിച്ചവർ പറയും!',
    ],
    naughty: [
      '🌶️ ജയിച്ചവരിൽ ഒരാളോട് സിനിമാ സ്റ്റൈലിൽ ഫ്ലർട്ട് ചെയ്യണം!',
      '🌶️ പാർട്ണറുടെ കൂടെ ഒരു റൊമാന്റിക് സീൻ അഭിനയിക്കണം! (സമ്മതത്തോടെ മാത്രം)',
      '🌶️ ഓരോ ജയിച്ചവർക്കും കണ്ണിറുക്കി ഫ്ലൈയിംഗ് കിസ് കൊടുക്കണം!',
      '🌶️ ഒരു ലവ് സോംഗ് പാർട്ണറെ നോക്കി പാടണം!',
      '🌶️ ജയിച്ചവരിൽ ഒരാൾക്ക് ഷോൾഡർ മസാജ് കൊടുക്കണം!',
      '🌶️ ഫസ്റ്റ് ഡേറ്റിൽ പാർട്ണറെ ഇംപ്രസ് ചെയ്യുന്ന സീൻ അഭിനയിക്കണം!',
      '🌶️ ജയിച്ചവരിൽ ഒരാളുടെ ചെവിയിൽ റൊമാന്റിക് ഡയലോഗ് മന്ത്രിക്കണം!',
      '🌶️ ഒരു ഐറ്റം ഡാൻസ് സ്റ്റൈലിൽ ഡാൻസ് ചെയ്യണം!',
      '🌶️ പാർട്ണറുടെ കൈ പിടിച്ച് കണ്ണിൽ നോക്കി ഒരു ഡയലോഗ് പറയണം!',
      '🌶️ ജയിച്ചവരിൽ ഒരാൾക്ക് സ്നാക്സ് വായിൽ വെച്ച് കൊടുക്കണം!',
      '🌶️ റാംപ് വാക്ക് ചെയ്ത് ഒരു മോഡൽ പോസ് കൊടുക്കണം!',
      '🌶️ ജയിച്ചവരിൽ ഒരാളെ പ്രശംസിച്ച് ഒരു ചെറിയ കവിത പറയണം!',
    ],
  },
};
function loserTeams(room) {
  const tc = room.scores.length;
  const low = Math.min(...room.scores.slice(0, tc));
  return room.scores.map((v, i) => v === low ? i : -1).filter(i => i >= 0);
}
const LOSER_MODES = ['wheel', 'truthdare'];
const LOSER_GENRES = ['funny', 'naughty'];
function loserPool(mode, genre, kind) {
  if (mode === 'wheel') return genre === 'naughty' ? NAUGHTY_WHEEL : PUNISHMENTS;
  return TRUTH_DARE[kind][genre];
}
// Host picks mode/genre before the draw; invalid values are ignored.
function selectPunishment(room, body) {
  const prev = room.punishment;
  if (prev && prev.spins >= 1) return; // locked once drawn
  if (body.mode !== undefined && !LOSER_MODES.includes(body.mode)) return;
  if (body.genre !== undefined && !LOSER_GENRES.includes(body.genre)) return;
  room.punishment = {
    mode: body.mode || (prev && prev.mode) || 'wheel',
    genre: body.genre || (prev && prev.genre) || 'funny',
    kind: null, task: null, teams: loserTeams(room), spins: 0, double: false,
  };
}
function spinPunishment(room, body = {}) {
  const prev = room.punishment;
  if (prev && prev.spins >= 2) return; // one re-draw only
  const drawn = !!(prev && prev.spins >= 1);
  // Mode/genre lock after the first draw; before that the spin call may set them.
  if (!drawn) {
    if (body.mode !== undefined && !LOSER_MODES.includes(body.mode)) return;
    if (body.genre !== undefined && !LOSER_GENRES.includes(body.genre)) return;
  }
  const mode = drawn ? (prev.mode || 'wheel') : (body.mode || (prev && prev.mode) || 'wheel');
  const genre = drawn ? (prev.genre || 'funny') : (body.genre || (prev && prev.genre) || 'funny');
  let kind;
  if (mode === 'wheel') kind = 'wheel';
  else {
    kind = drawn ? prev.kind : body.kind;
    if (!['truth', 'dare'].includes(kind)) return; // must pick Truth or Dare
  }
  const pool = loserPool(mode, genre, kind);
  let task = pick(pool);
  if (drawn) { while (task === prev.task) task = pick(pool); }
  room.punishment = {
    mode, genre, kind, task, teams: loserTeams(room),
    spins: drawn ? prev.spins + 1 : 1, double: drawn,
  };
}
const rand = n => crypto.randomBytes(n).toString('hex');
const code4 = () => { const c = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s=''; for (let i=0;i<4;i++) s+=c[Math.floor(Math.random()*c.length)]; return s; };

const rooms = new Map(); // code -> room

function newRoom() {
  let code; do { code = code4(); } while (rooms.has(code));
  const room = {
    code, hostToken: rand(8), created: Date.now(),
    players: [], // {id,name,team,avatar,stats}
    phase: 'lobby', // lobby | ready | acting | steal | reveal | finished
    language: 'malayalam', timerSec: 90, teamCount: 2,
    scores: [0, 0], swapsLeft: [1, 1],
    turnIndex: 0, totalTurns: 20, suddenDeath: false, sdTeams: [], sdIndex: 0, currentTeamIdx: 0,
    actorId: null, film: null, hintUsed: false, deadline: null,
    commentary: 'Keri vaada makkale!', lastReveal: null,
    reactions: [], reactionSeq: 0, history: [], winner: null, awards: null,
    actorCursor: [0, 0], punishment: null,
  };
  rooms.set(code, room);
  return room;
}

function teamPlayers(room, t) { return room.players.filter(p => p.team === t); }
function teamCountOf(room) { return [2,3,4].includes(room.teamCount) ? room.teamCount : 2; }
function normalizeRoom(room) {
  // Rooms created before multi-team support (or by older clients) get defaults.
  room.teamCount = teamCountOf(room);
  const tc = room.teamCount;
  const fit = (arr, v) => Array.from({length: tc}, (_, i) => arr && arr[i] != null ? arr[i] : v);
  room.scores = fit(room.scores, 0); room.swapsLeft = fit(room.swapsLeft, 1);
  room.actorCursor = fit(room.actorCursor, 0);
  if (!Array.isArray(room.sdTeams)) room.sdTeams = [];
  if (room.sdIndex == null) room.sdIndex = 0;
  if (room.currentTeamIdx == null) room.currentTeamIdx = room.turnIndex % tc;
  return room;
}
function balanceTeams(room) {
  const tc = teamCountOf(room);
  const shuffled = [...room.players].sort(() => Math.random() - 0.5);
  shuffled.forEach((p, i) => p.team = i % tc);
}
function smallestTeam(room) {
  const tc = teamCountOf(room); let best = 0;
  for (let t = 1; t < tc; t++) if (teamPlayers(room, t).length < teamPlayers(room, best).length) best = t;
  return best;
}
function poolFor(room) {
  if (room.language === 'mixed') return [...FILMS.malayalam, ...FILMS.tamil, ...FILMS.hindi, ...FILMS.english];
  return FILMS[room.language] || FILMS.malayalam;
}
function drawFilm(room) {
  const pool = poolFor(room).filter(f => !isUsed(f.title) && !room.history.some(h => h.title === f.title));
  const src = pool.length ? pool : poolFor(room);
  const film = src[Math.floor(Math.random() * src.length)];
  markUsed(film.title);
  return film;
}
function currentTeam(room) {
  return room.currentTeamIdx != null ? room.currentTeamIdx : room.turnIndex % teamCountOf(room);
}
function stealTeamOf(room) { return (currentTeam(room) + 1) % teamCountOf(room); }
function isSuperRound(room) { return !room.suddenDeath && room.turnIndex >= room.totalTurns - teamCountOf(room); }

function setupTurn(room) {
  normalizeRoom(room);
  const team = room.suddenDeath && room.sdTeams.length
    ? room.sdTeams[room.sdIndex % room.sdTeams.length]
    : room.turnIndex % teamCountOf(room);
  room.currentTeamIdx = team;
  const members = teamPlayers(room, team);
  if (!members.length) return;
  const actor = members[room.actorCursor[team] % members.length];
  room.actorCursor[team]++;
  room.actorId = actor.id;
  room.film = drawFilm(room);
  room.hintUsed = false;
  room.phase = 'ready';
  room.deadline = null;
  room.lastReveal = null;
  room.commentary = isSuperRound(room) ? pick(COMMENTARY.super)
    : room.suddenDeath ? 'Sudden death! Aaru jayikkum?' : pick(COMMENTARY.start);
}

function finishGame(room) {
  room.phase = 'finished';
  room.deadline = null;
  const top = Math.max(...room.scores);
  const leaders = room.scores.map((v, i) => v === top ? i : -1).filter(i => i >= 0);
  room.winner = leaders.length === 1 ? leaders[0] : -1;
  room.commentary = pick(COMMENTARY.winner);
  const by = key => [...room.players].sort((a,b) => b.stats[key] - a.stats[key])[0];
  const awards = [];
  const add = (label, p, val) => { if (p && val > 0) awards.push({label, name: p.name, value: val, playerId: p.id, avatar: p.avatar || null}); };
  add('Best Actor', by('actedCorrect'), by('actedCorrect')?.stats.actedCorrect);
  add('Most Passes', by('passes'), by('passes')?.stats.passes);
  add('Steal King/Queen', by('steals'), by('steals')?.stats.steals);
  add('Sticker Star', by('stickers'), by('stickers')?.stats.stickers);
  room.awards = awards;
}

function endTurn(room, result, pointsTeam, points) {
  const actor = room.players.find(p => p.id === room.actorId);
  room.history.push({ title: room.film.title, team: currentTeam(room), actor: actor?.name, result });
  room.lastReveal = { title: room.film.title, year: room.film.year, result, points, pointsTeam };
  room.phase = 'reveal';
  room.deadline = Date.now() + 6000; // auto-advance after 6s (or host taps next)
}

function advance(room) {
  normalizeRoom(room);
  if (!room.suddenDeath) {
    room.turnIndex++;
    if (room.turnIndex >= room.totalTurns) {
      const top = Math.max(...room.scores);
      const tied = room.scores.map((v, i) => v === top ? i : -1).filter(i => i >= 0);
      if (tied.length > 1) {
        room.suddenDeath = true; room.sdTeams = tied; room.sdIndex = 0; setupTurn(room);
      } else finishGame(room);
    } else setupTurn(room);
  } else {
    // Sudden death: every tied team gets one turn per round; after a full
    // round a unique leader wins, otherwise tied leaders play another round.
    room.turnIndex++; room.sdIndex++;
    if (room.sdIndex % room.sdTeams.length === 0) {
      const top = Math.max(...room.sdTeams.map(t => room.scores[t]));
      const leaders = room.sdTeams.filter(t => room.scores[t] === top);
      if (leaders.length === 1) { finishGame(room); return; }
      room.sdTeams = leaders; room.sdIndex = 0;
    }
    setupTurn(room);
  }
}

// Timer engine: check deadlines every 500ms
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (!room.deadline || now < room.deadline) continue;
    if (room.phase === 'acting') {
      room.phase = 'steal';
      room.deadline = now + 15000;
      room.commentary = pick(COMMENTARY.timeout);
    } else if (room.phase === 'steal') {
      endTurn(room, 'timeout', null, 0);
    } else if (room.phase === 'reveal') {
      advance(room);
    }
  }
  // Clean rooms older than 6 hours
  for (const [code, room] of rooms) if (now - room.created > 6 * 3600 * 1000) rooms.delete(code);
}, 500);

function publicState(room, viewer) {
  // viewer: {host:boolean, playerId}
  const actor = room.players.find(p => p.id === room.actorId);
  const isActor = viewer.playerId && viewer.playerId === room.actorId;
  return {
    code: room.code, phase: room.phase, language: room.language, timerSec: room.timerSec,
    teamCount: teamCountOf(room), stealTeam: stealTeamOf(room),
    players: room.players.map(p => ({ id: p.id, name: p.name, team: p.team, avatar: p.avatar })),
    scores: room.scores, swapsLeft: room.swapsLeft,
    turnIndex: room.turnIndex, totalTurns: room.totalTurns, suddenDeath: room.suddenDeath,
    superRound: isSuperRound(room), currentTeam: room.phase === 'lobby' ? null : currentTeam(room),
    actorId: room.actorId, actorName: actor?.name || null,
    deadline: room.deadline, serverNow: Date.now(),
    commentary: room.commentary, lastReveal: room.lastReveal,
    hintUsed: room.hintUsed,
    // Secret film ONLY for the actor's own phone. Never for host/TV or other players.
    secretFilm: isActor && room.film && ['ready','acting','steal'].includes(room.phase)
      ? { title: room.film.title, year: room.film.year } : null,
    hint: room.hintUsed && room.film ? `${room.film.year} film, lead: ${room.film.hint}` : null,
    reactions: room.reactions.slice(-12),
    history: room.history.slice(-40),
    winner: room.winner, awards: room.awards, punishment: room.punishment || null,
    you: viewer.playerId ? (() => { const p = room.players.find(x => x.id === viewer.playerId);
      return p ? { id: p.id, name: p.name, team: p.team, avatar: p.avatar || null } : null; })() : null,
    isHost: !!viewer.host,
  };
}

function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(body);
}

const CHARACTER_IDS = new Set(['shaji-pappan','saathan-xavier','vaasu-annan','dasan','vijayan','ramanan','pavanayi','bellari-raja','malar','kanchanamala','bhanumathi','sarojini','thankam','lathika','annie','molly']);
const MAX_SELFIE_CHARS = 45000; // ~33KB binary; client downscales to <30KB
function sanitizeAvatar(a) {
  if (!a || typeof a !== 'object') return null;
  if (a.type === 'character' && CHARACTER_IDS.has(a.id)) return { type: 'character', id: a.id };
  if (a.type === 'selfie' && typeof a.dataUrl === 'string' && a.dataUrl.length <= MAX_SELFIE_CHARS
      && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(a.dataUrl)) {
    return { type: 'selfie', dataUrl: a.dataUrl };
  }
  return null; // invalid/oversized -> default initial avatar, join still works
}

const api = {
  'POST /api/create': (req, res) => {
    const room = newRoom();
    send(res, 200, { code: room.code, hostToken: room.hostToken });
  },
  'POST /api/join': (req, res, body) => {
    const room = rooms.get((body.code || '').toUpperCase().trim());
    if (!room) return send(res, 404, { error: 'Room kittiyilla. Code check cheyyu!' });
    if (room.phase !== 'lobby') return send(res, 409, { error: 'Game thudangi kazhinju!' });
    const name = String(body.name || '').trim().slice(0, 20);
    if (!name) return send(res, 400, { error: 'Peru adikku!' });
    if (room.players.length >= 20) return send(res, 409, { error: 'Room full aanu!' });
    normalizeRoom(room);
    const player = { id: rand(8), name, team: smallestTeam(room),
      avatar: sanitizeAvatar(body.avatar),
      stats: { actedCorrect: 0, passes: 0, steals: 0, stickers: 0 } };
    room.players.push(player);
    send(res, 200, { code: room.code, playerId: player.id });
  },
  'POST /api/state': (req, res, body) => {
    const room = rooms.get((body.code || '').toUpperCase().trim());
    if (!room) return send(res, 404, { error: 'Room illa' });
    const host = body.hostToken && body.hostToken === room.hostToken;
    send(res, 200, publicState(room, { host, playerId: body.playerId }));
  },
  'POST /api/host': (req, res, body) => {
    const room = rooms.get((body.code || '').toUpperCase().trim());
    if (!room || body.hostToken !== room.hostToken) return send(res, 403, { error: 'Host alla' });
    const a = body.action;
    if (a === 'settings' && room.phase === 'lobby') {
      if (['malayalam','tamil','hindi','english','mixed'].includes(body.language)) room.language = body.language;
      if ([60,90,120].includes(body.timerSec)) room.timerSec = body.timerSec;
      if ([2,3,4].includes(body.teamCount) && body.teamCount !== room.teamCount) {
        room.teamCount = body.teamCount;
        normalizeRoom(room);
        balanceTeams(room);
      }
    } else if (a === 'shuffle' && room.phase === 'lobby') {
      balanceTeams(room);
    } else if (a === 'start' && room.phase === 'lobby') {
      normalizeRoom(room);
      const tc = teamCountOf(room);
      if (room.players.length < tc * 2) return send(res, 400, { error: `Minimum ${tc * 2} players venam (${tc} teams)!` });
      if ([...Array(tc).keys()].some(t => teamPlayers(room, t).length < 2)) balanceTeams(room);
      room.turnIndex = 0; room.totalTurns = tc * 10;
      room.scores = Array(tc).fill(0); room.swapsLeft = Array(tc).fill(1);
      room.actorCursor = Array(tc).fill(0);
      room.history = []; room.suddenDeath = false; room.sdTeams = []; room.sdIndex = 0;
      room.winner = null; room.awards = null;
      setupTurn(room);
    } else if (a === 'next' && room.phase === 'reveal') {
      advance(room);
    } else if (a === 'restart' && room.phase === 'finished') {
      normalizeRoom(room);
      const tc = teamCountOf(room);
      room.phase = 'lobby'; room.scores = Array(tc).fill(0); room.swapsLeft = Array(tc).fill(1);
      room.actorCursor = Array(tc).fill(0);
      room.turnIndex = 0; room.totalTurns = tc * 10; room.history = []; room.winner = null; room.awards = null; room.punishment = null;
      room.suddenDeath = false; room.sdTeams = []; room.sdIndex = 0; room.currentTeamIdx = 0;
      room.actorId = null; room.film = null;
      room.players.forEach(p => p.stats = { actedCorrect:0, passes:0, steals:0, stickers:0 });
    } else if (a === 'punishmentSelect' && room.phase === 'finished') {
      selectPunishment(room, body);
    } else if (a === 'punishmentSpin' && room.phase === 'finished') {
      spinPunishment(room, body);
    } else if (a === 'kick' && room.phase === 'lobby') {
      room.players = room.players.filter(p => p.id !== body.playerId);
    }
    send(res, 200, publicState(room, { host: true }));
  },
  'POST /api/act': (req, res, body) => {
    const room = rooms.get((body.code || '').toUpperCase().trim());
    if (!room) return send(res, 404, { error: 'Room illa' });
    const player = room.players.find(p => p.id === body.playerId);
    if (!player) return send(res, 403, { error: 'Player alla' });
    const isActor = player.id === room.actorId;
    const team = currentTeam(room);
    const mult = isSuperRound(room) ? 2 : 1;
    const a = body.action;

    if (a === 'reaction') {
      const text = String(body.text || '').slice(0, 60);
      if (text) {
        room.reactions.push({ id: ++room.reactionSeq, name: player.name, text, at: Date.now() });
        player.stats.stickers++;
      }
    } else if (a === 'begin' && isActor && room.phase === 'ready') {
      room.phase = 'acting';
      room.deadline = Date.now() + room.timerSec * 1000;
      room.commentary = 'Abhinayam thudangi! Guess cheyyu makkale!';
    } else if (a === 'swap' && isActor && ['ready','acting'].includes(room.phase)) {
      if (room.swapsLeft[team] > 0) {
        room.swapsLeft[team]--;
        room.film = drawFilm(room);
        room.hintUsed = false;
        room.commentary = pick(COMMENTARY.swap);
        if (room.phase === 'acting') room.deadline = Date.now() + room.timerSec * 1000;
      }
    } else if (a === 'hint' && isActor && room.phase === 'acting' && !room.hintUsed) {
      room.hintUsed = true;
      room.commentary = 'Hint eduthu! Points kurayum ketto!';
    } else if (a === 'correct' && isActor && room.phase === 'acting') {
      const pts = Math.max(1, (10 - (room.hintUsed ? 3 : 0)) * mult);
      room.scores[team] += pts;
      player.stats.actedCorrect++;
      room.commentary = pick(COMMENTARY.correct);
      endTurn(room, 'correct', team, pts);
    } else if (a === 'pass' && isActor && room.phase === 'acting') {
      room.scores[team] = Math.max(0, room.scores[team] - 2);
      player.stats.passes++;
      room.commentary = pick(COMMENTARY.pass);
      endTurn(room, 'pass', team, -2);
    } else if ((a === 'stealCorrect' || a === 'stealFail') && room.phase === 'steal') {
      // Actor or any player of the stealing team can mark it; actor is the referee.
      const stealTeam = stealTeamOf(room);
      if (isActor || player.team === stealTeam) {
        if (a === 'stealCorrect') {
          const pts = 5 * mult;
          room.scores[stealTeam] += pts;
          const sp = room.players.find(p => p.team === stealTeam);
          if (sp) sp.stats.steals++;
          room.commentary = pick(COMMENTARY.steal);
          endTurn(room, 'steal', stealTeam, pts);
        } else {
          room.commentary = pick(COMMENTARY.wrong);
          endTurn(room, 'timeout', null, 0);
        }
      }
    }
    send(res, 200, publicState(room, { playerId: player.id }));
  },
};

const MIME = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json',
  '.png':'image/png', '.svg':'image/svg+xml', '.ico':'image/x-icon', '.webmanifest':'application/manifest+json',
  '.mp3':'audio/mpeg' };

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const key = `${req.method} ${url.pathname}`;
  if (api[key]) {
    let data = '';
    req.on('data', c => { data += c; if (data.length > 1e6) req.destroy(); });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(data || '{}'); } catch {}
      try { api[key](req, res, body); } catch (e) { send(res, 500, { error: 'Server error' }); }
    });
    return;
  }
  if (url.pathname === '/health') return send(res, 200, { ok: true, rooms: rooms.size });
  let file = url.pathname === '/' ? '/index.html' : url.pathname;
  const fp = path.join(PUBLIC, path.normalize(file));
  if (!fp.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  fs.readFile(fp, (err, buf) => {
    if (err) { // SPA fallback
      return fs.readFile(path.join(PUBLIC, 'index.html'), (e2, b2) => {
        if (e2) { res.writeHead(404); return res.end('Not found'); }
        res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(b2);
      });
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream',
      'Cache-Control': 'public, max-age=3600' });
    res.end(buf);
  });
});

server.listen(PORT, () => console.log(`Keri Vaada Makkale running on http://localhost:${PORT}`));
