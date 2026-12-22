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
  const SELFIE = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAAQABADAREAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAUAQEAAAAAAAAAAAAAAAAAAAAA/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AvwH/2Q==';
  const joinAvatars = {
    Nebin: { type: 'character', id: 'shaji-pappan' },
    Shammi: { type: 'selfie', dataUrl: SELFIE },
    Hennu: { type: 'selfie', dataUrl: 'data:image/jpeg;base64,' + 'A'.repeat(60000) }, // oversized
    Malar: { type: 'character', id: 'malar' },
  };
  for (const name of ['Nebin','Shammi','Hennu','Malar']) {
    const j = await api('/api/join', { code, name, avatar: joinAvatars[name] });
    ok(j.status === 200, 'joined ' + name);
    players.push({ name, id: j.json.playerId });
  }
  let st = (await api('/api/state', { code, hostToken })).json;
  ok(st.players.length === 4, '4 players in lobby');
  ok(st.players.filter(p=>p.team===0).length === 2 && st.players.filter(p=>p.team===1).length === 2, 'teams balanced 2v2');
  const byName = n => st.players.find(p => p.name === n);
  ok(byName('Nebin').avatar?.type === 'character' && byName('Nebin').avatar.id === 'shaji-pappan',
     'character avatar in state (Shaji Pappan)');
  ok(byName('Malar').avatar?.id === 'malar', 'lady character avatar in state (Malar)');
  ok(byName('Shammi').avatar?.type === 'selfie' && byName('Shammi').avatar.dataUrl === SELFIE,
     'selfie avatar in state');
  ok(byName('Hennu').avatar === null, 'oversized selfie rejected safely (default avatar)');
  const youState = (await api('/api/state', { code, playerId: players[0].id })).json;
  ok(youState.you.avatar?.id === 'shaji-pappan', 'you.avatar present for player');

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

  // ---- multi-team: 6 players, 3 teams ----
  const c2 = await api('/api/create');
  const code2 = c2.json.code, host2 = c2.json.hostToken;
  const p2 = [];
  for (const name of ['A','B','C','D','E','F']) {
    const j = await api('/api/join', { code: code2, name });
    p2.push({ name, id: j.json.playerId });
  }
  let st2 = (await api('/api/host', { code: code2, hostToken: host2, action: 'settings', teamCount: 3 })).json;
  ok(st2.teamCount === 3, 'teamCount setting = 3');
  ok([0,1,2].every(t => st2.players.filter(p=>p.team===t).length === 2), '3 teams balanced 2/2/2');
  st2 = (await api('/api/host', { code: code2, hostToken: host2, action: 'start' })).json;
  ok(st2.phase === 'ready' && st2.totalTurns === 30, '3-team game: 30 turns = 10 per team');
  ok(st2.scores.length === 3 && st2.swapsLeft.length === 3, 'scores/swaps sized for 3 teams');
  ok(st2.currentTeam === 0 && st2.stealTeam === 1, 'steal target is next team (0 -> 1)');

  // secret isolation with 3 teams
  const actor3 = p2.find(p => p.id === st2.actorId);
  const a3state = (await api('/api/state', { code: code2, playerId: actor3.id })).json;
  ok(!!a3state.secretFilm?.title, '3-team actor sees secret film');
  ok(!JSON.stringify(st2).includes(a3state.secretFilm.title), '3-team secret absent from TV payload');
  for (const o of p2.filter(p => p.id !== actor3.id)) {
    const os = (await api('/api/state', { code: code2, playerId: o.id })).json;
    ok(os.secretFilm === null && !JSON.stringify(os).includes(a3state.secretFilm.title),
       '3-team secret hidden from ' + o.name);
  }

  // rotation 0 -> 1 -> 2 -> 0, steal target follows next team
  const seenTeams = [st2.currentTeam];
  for (let i = 0; i < 3; i++) {
    const cur = (await api('/api/state', { code: code2, hostToken: host2 })).json;
    ok(cur.stealTeam === (cur.currentTeam + 1) % 3, 'steal goes to next team after team ' + cur.currentTeam);
    await api('/api/act', { code: code2, playerId: cur.actorId, action: 'begin' });
    await api('/api/act', { code: code2, playerId: cur.actorId, action: 'pass' });
    const nx = (await api('/api/host', { code: code2, hostToken: host2, action: 'next' })).json;
    seenTeams.push(nx.currentTeam);
  }
  ok(JSON.stringify(seenTeams) === '[0,1,2,0]', 'turn rotation cycles 0,1,2,0 got ' + seenTeams);

  // full 3-team game: everyone passes -> 0-0-0 tie -> sudden death -> first SD team scores
  let guard = 0, sdTeamsSeen = [], sdScoredTeam = null;
  while (guard++ < 80) {
    const cur = (await api('/api/state', { code: code2, hostToken: host2 })).json;
    if (cur.phase === 'finished') { st2 = cur; break; }
    if (cur.phase === 'reveal') { await api('/api/host', { code: code2, hostToken: host2, action: 'next' }); continue; }
    if (cur.phase === 'ready') {
      await api('/api/act', { code: code2, playerId: cur.actorId, action: 'begin' });
      if (cur.suddenDeath) {
        sdTeamsSeen.push(cur.currentTeam);
        if (sdScoredTeam === null) {
          sdScoredTeam = cur.currentTeam;
          await api('/api/act', { code: code2, playerId: cur.actorId, action: 'correct' });
        } else {
          await api('/api/act', { code: code2, playerId: cur.actorId, action: 'pass' });
        }
      } else {
        await api('/api/act', { code: code2, playerId: cur.actorId, action: 'pass' });
      }
      continue;
    }
    break;
  }
  ok(st2.phase === 'finished', '3-team full game finished');
  ok(sdTeamsSeen.length === 3 && new Set(sdTeamsSeen).size === 3,
     'sudden death gave each tied team a turn: ' + sdTeamsSeen);
  ok(st2.winner === sdScoredTeam, 'sudden-death winner is scoring team ' + sdScoredTeam + ', got ' + st2.winner);

  // ---- 4 teams needs 8 players ----
  const c3 = await api('/api/create');
  const code3 = c3.json.code, host3 = c3.json.hostToken;
  for (const name of ['G','H','I','J','K','L']) await api('/api/join', { code: code3, name });
  await api('/api/host', { code: code3, hostToken: host3, action: 'settings', teamCount: 4 });
  const early = await api('/api/host', { code: code3, hostToken: host3, action: 'start' });
  ok(early.status === 400, '4 teams with 6 players cannot start');
  for (const name of ['M','N']) await api('/api/join', { code: code3, name });
  const st3 = (await api('/api/host', { code: code3, hostToken: host3, action: 'start' })).json;
  ok(st3.phase === 'ready' && st3.totalTurns === 40 && st3.teamCount === 4,
     '4-team game starts with 8 players, 40 turns');
  ok([0,1,2,3].every(t => st3.players.filter(p=>p.team===t).length === 2), '4 teams balanced 2/2/2/2');

  // ---- punishment wheel on finished 3-team game ----
  ok(st2.punishment === null || st2.punishment === undefined, 'no punishment before spin');
  const spin1 = (await api('/api/host', { code: code2, hostToken: host2, action: 'punishmentSpin' })).json;
  ok(!!spin1.punishment?.task, 'punishment spin gives task: ' + spin1.punishment?.task);
  ok(spin1.punishment.spins === 1 && spin1.punishment.double === false, 'first spin tracked');
  const low = Math.min(...spin1.scores);
  const expectedLosers = spin1.scores.map((v,i)=>v===low?i:-1).filter(i=>i>=0);
  ok(JSON.stringify(spin1.punishment.teams) === JSON.stringify(expectedLosers),
     'punishment targets last-place team(s) ' + expectedLosers);
  const playerView = (await api('/api/state', { code: code2, playerId: p2[0].id })).json;
  ok(playerView.punishment?.task === spin1.punishment.task, 'same punishment visible to phones');
  const spin2 = (await api('/api/host', { code: code2, hostToken: host2, action: 'punishmentSpin' })).json;
  ok(spin2.punishment.spins === 2 && spin2.punishment.double === true, 're-spin once, double risk');
  ok(spin2.punishment.task !== spin1.punishment.task, 're-spin gives different task');
  const spin3 = (await api('/api/host', { code: code2, hostToken: host2, action: 'punishmentSpin' })).json;
  ok(spin3.punishment.spins === 2 && spin3.punishment.task === spin2.punishment.task,
     'third spin blocked (re-spin once only)');


  // ---- loser feature: wheel/truth-or-dare x funny/naughty ----
  ok(spin1.punishment.mode === 'wheel' && spin1.punishment.genre === 'funny' && spin1.punishment.kind === 'wheel',
     'default spin is wheel + funny');
  async function finishRoom() {
    const c = await api('/api/create');
    const fcode = c.json.code, fhost = c.json.hostToken, fplayers = [];
    for (const name of ['P1','P2','P3','P4']) {
      const j = await api('/api/join', { code: fcode, name });
      fplayers.push(j.json.playerId);
    }
    await api('/api/host', { code: fcode, hostToken: fhost, action: 'start' });
    let g = 0, sdScored = false, fst = null;
    while (g++ < 80) {
      const cur = (await api('/api/state', { code: fcode, hostToken: fhost })).json;
      if (cur.phase === 'finished') { fst = cur; break; }
      if (cur.phase === 'reveal') { await api('/api/host', { code: fcode, hostToken: fhost, action: 'next' }); continue; }
      if (cur.phase === 'ready') {
        await api('/api/act', { code: fcode, playerId: cur.actorId, action: 'begin' });
        if (cur.suddenDeath && !sdScored) { sdScored = true; await api('/api/act', { code: fcode, playerId: cur.actorId, action: 'correct' }); }
        else await api('/api/act', { code: fcode, playerId: cur.actorId, action: 'pass' });
        continue;
      }
      break;
    }
    ok(fst && fst.phase === 'finished', 'helper room finished ' + fcode);
    return { code: fcode, host: fhost, players: fplayers };
  }
  const hostAct = (r, extra) => api('/api/host', { code: r.code, hostToken: r.host, ...extra }).then(x => x.json);

  // wheel + naughty, invalid selections ignored
  const rA = await finishRoom();
  let pA = await hostAct(rA, { action: 'punishmentSelect', mode: 'bogus' });
  ok(!pA.punishment, 'invalid mode selection ignored');
  pA = await hostAct(rA, { action: 'punishmentSelect', genre: 'spicy' });
  ok(!pA.punishment, 'invalid genre selection ignored');
  pA = await hostAct(rA, { action: 'punishmentSelect', mode: 'wheel', genre: 'naughty' });
  ok(pA.punishment.mode === 'wheel' && pA.punishment.genre === 'naughty' && pA.punishment.spins === 0 && !pA.punishment.task,
     'wheel+naughty selected before spin');
  const phoneA = (await api('/api/state', { code: rA.code, playerId: rA.players[0] })).json;
  ok(phoneA.punishment.genre === 'naughty', 'selection visible to phones');
  pA = await hostAct(rA, { action: 'punishmentSpin' });
  ok(pA.punishment.kind === 'wheel' && pA.punishment.task.startsWith('🌶️'),
     'naughty wheel task drawn: ' + pA.punishment.task);
  const taskA = pA.punishment.task;
  pA = await hostAct(rA, { action: 'punishmentSelect', mode: 'truthdare', genre: 'funny' });
  ok(pA.punishment.mode === 'wheel' && pA.punishment.genre === 'naughty', 'mode/genre locked after draw');
  pA = await hostAct(rA, { action: 'punishmentSpin' });
  ok(pA.punishment.spins === 2 && pA.punishment.double && pA.punishment.task !== taskA && pA.punishment.task.startsWith('🌶️'),
     'naughty wheel re-spin once, different task');

  // truth + funny; kind required and validated
  const rB = await finishRoom();
  let pB = await hostAct(rB, { action: 'punishmentSpin', mode: 'bogus', genre: 'funny' });
  ok(!pB.punishment || !pB.punishment.task, 'invalid mode spin ignored');
  pB = await hostAct(rB, { action: 'punishmentSelect', mode: 'truthdare' });
  ok(pB.punishment.mode === 'truthdare' && pB.punishment.genre === 'funny', 'truth-or-dare + funny selected');
  pB = await hostAct(rB, { action: 'punishmentSpin' });
  ok(pB.punishment.spins === 0 && !pB.punishment.task, 'truth-or-dare draw without kind ignored');
  pB = await hostAct(rB, { action: 'punishmentSpin', kind: 'maybe' });
  ok(pB.punishment.spins === 0 && !pB.punishment.task, 'invalid kind ignored');
  pB = await hostAct(rB, { action: 'punishmentSpin', kind: 'truth' });
  ok(pB.punishment.kind === 'truth' && pB.punishment.genre === 'funny' && pB.punishment.task.startsWith('🤔'),
     'funny truth drawn: ' + pB.punishment.task);
  const phoneB = (await api('/api/state', { code: rB.code, playerId: rB.players[1] })).json;
  ok(phoneB.punishment.task === pB.punishment.task, 'same truth visible to phones');

  // dare + naughty in one spin call, re-draw once, restart clears
  const rC = await finishRoom();
  let pC = await hostAct(rC, { action: 'punishmentSpin', mode: 'truthdare', genre: 'naughty', kind: 'dare' });
  ok(pC.punishment.mode === 'truthdare' && pC.punishment.genre === 'naughty' && pC.punishment.kind === 'dare'
     && pC.punishment.task.startsWith('🌶️'), 'naughty dare drawn: ' + pC.punishment.task);
  const taskC = pC.punishment.task;
  pC = await hostAct(rC, { action: 'punishmentSpin' });
  ok(pC.punishment.spins === 2 && pC.punishment.double && pC.punishment.kind === 'dare'
     && pC.punishment.genre === 'naughty' && pC.punishment.task !== taskC, 'naughty dare re-draw once, different task');
  pC = await hostAct(rC, { action: 'punishmentSpin' });
  ok(pC.punishment.spins === 2, 'third draw blocked');
  pC = await hostAct(rC, { action: 'restart' });
  ok(pC.phase === 'lobby' && pC.punishment === null, 'restart clears punishment');

  // invalid avatar shapes in a fresh room
  const c4 = await api('/api/create');
  await api('/api/join', { code: c4.json.code, name: 'X1', avatar: { type: 'character', id: 'not-real' } });
  await api('/api/join', { code: c4.json.code, name: 'X2', avatar: { type: 'selfie', dataUrl: 'javascript:alert(1)' } });
  await api('/api/join', { code: c4.json.code, name: 'X3', avatar: { type: 'selfie', dataUrl: 'data:text/html;base64,PHNjcmlwdD4=' } });
  await api('/api/join', { code: c4.json.code, name: 'X4', avatar: { type: 'character', id: 'kanchanamala' } });
  const st4 = (await api('/api/state', { code: c4.json.code, hostToken: c4.json.hostToken })).json;
  ok(st4.players.slice(0,3).every(p => p.avatar === null), 'invalid avatars ignored safely');
  ok(st4.players[3].avatar?.id === 'kanchanamala', 'valid lady character accepted');

  // homepage + no forbidden branding
  const home = await (await fetch(BASE + '/')).text();
  ok(home.includes('NEBIN BRODE LOUNGE') && home.includes('KERI VAADA') && home.includes('Chayayum kaliyum free!'), 'homepage serves game with Nebin Brode Lounge badge');
  ok(!home.includes('entryScreen') && !home.includes('entryBtn'), 'no entry voice screen');
  ok(home.includes('keri-vaada-open.mp3') && home.includes('initOpeningVoice') && home.includes('armOpeningOnFirstTap'), 'opening voice autoplay with first-tap fallback');
  ok(!/[\u0D00-\u0D7F]/.test(home), 'homepage fully Manglish (no Malayalam script)');
  ok(!/claude/i.test(home), 'no forbidden branding on page');

  console.log(failures ? `\n${failures} FAILURES` : '\nALL TESTS PASSED');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
