// End-to-end test: host + 4 players, secret-film isolation, swap, scoring.
const BASE = process.env.BASE || 'http://localhost:3210';
let failures = 0;
const ok = (cond, label) => { console.log((cond ? 'PASS' : 'FAIL') + ' ' + label); if (!cond) failures++; };
async function api(path, body) {
  const r = await fetch(BASE + path, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body||{}) });
  return { status: r.status, json: await r.json() };
}
(async () => {
  const films = require('./films');
  console.log('Pool sizes:', Object.fromEntries(Object.entries(films).map(([k,v])=>[k,new Set(v.map(f=>f.title.toLowerCase())).size])));

  const created = await api('/api/create');
  const { code, hostToken } = created.json;
  ok(!!code && !!hostToken, 'room created ' + code);

  const players = [];
  for (const name of ['Nebin','Shammi','Hennu','Malar']) {
    const j = await api('/api/join', { code, name });
    ok(j.status === 200, 'joined ' + name);
    players.push({ name, id: j.json.playerId });
  }
  let st = (await api('/api/state', { code, hostToken })).json;
  ok(st.players.length === 4, '4 players in lobby');
  ok(st.players.filter(p=>p.team===0).length === 2 && st.players.filter(p=>p.team===1).length === 2, 'teams balanced 2v2');

  // settings + start
  await api('/api/host', { code, hostToken, action: 'settings', language: 'malayalam', timerSec: 60 });
  st = (await api('/api/host', { code, hostToken, action: 'start' })).json;
  ok(st.phase === 'ready', 'game started, phase ready');
  ok(st.secretFilm === null, 'TV/host state has NO secret film');
  ok(st.totalTurns === 20, '20 turns = 10 films per team');

  const actor = players.find(p => p.id === st.actorId);
  const others = players.filter(p => p.id !== st.actorId);
  let actorState = (await api('/api/state', { code, playerId: actor.id })).json;
  ok(!!actorState.secretFilm?.title, 'actor sees secret film: ' + actorState.secretFilm?.title);
  for (const o of others) {
    const os = (await api('/api/state', { code, playerId: o.id })).json;
    ok(os.secretFilm === null, 'non-actor ' + o.name + ' cannot see secret film');
    ok(!JSON.stringify(os).includes(actorState.secretFilm.title), 'secret title absent from ' + o.name + ' payload');
  }
  ok(!JSON.stringify(st).includes(actorState.secretFilm.title), 'secret title absent from TV payload');

  // swap
  const beforeSwap = actorState.secretFilm.title;
  actorState = (await api('/api/act', { code, playerId: actor.id, action: 'swap' })).json;
  ok(actorState.secretFilm.title !== beforeSwap, 'swap gave new film: ' + actorState.secretFilm.title);
  ok(actorState.swapsLeft[actorState.currentTeam] === 0, 'swap consumed for team');

  // begin + hint + correct
  actorState = (await api('/api/act', { code, playerId: actor.id, action: 'begin' })).json;
  ok(actorState.phase === 'acting' && actorState.deadline > Date.now(), 'acting with deadline');
  actorState = (await api('/api/act', { code, playerId: actor.id, action: 'hint' })).json;
  ok(!!actorState.hint, 'hint shown: ' + actorState.hint);
  const team = actorState.currentTeam;
  actorState = (await api('/api/act', { code, playerId: actor.id, action: 'correct' })).json;
  ok(actorState.phase === 'reveal', 'correct -> reveal');
  ok(actorState.scores[team] === 7, 'score 10-3 hint = 7, got ' + actorState.scores[team]);
  ok(actorState.lastReveal.title.length > 0, 'film revealed after turn');

  // reaction sticker
  const other = others[0];
  const rs = (await api('/api/act', { code, playerId: other.id, action: 'reaction', text: 'Adipoli!' })).json;
  ok(rs.reactions.some(r => r.text === 'Adipoli!'), 'dialogue sticker reaction stored');

  // advance to next turn, other team acts, pass penalty
  st = (await api('/api/host', { code, hostToken, action: 'next' })).json;
  ok(st.phase === 'ready' && st.currentTeam === 1 - team, 'next turn alternates team');
  const actor2 = players.find(p => p.id === st.actorId);
  await api('/api/act', { code, playerId: actor2.id, action: 'begin' });
  const passState = (await api('/api/act', { code, playerId: actor2.id, action: 'pass' })).json;
  ok(passState.phase === 'reveal' && passState.lastReveal.result === 'pass', 'pass works');

  // homepage + no forbidden branding
  const home = await (await fetch(BASE + '/')).text();
  ok(home.includes('KERI VAADA'), 'homepage serves game');
  ok(!/claude/i.test(home), 'no forbidden branding on page');

  console.log(failures ? `\n${failures} FAILURES` : '\nALL TESTS PASSED');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
