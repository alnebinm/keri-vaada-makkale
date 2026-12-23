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
  for (const [k,v] of Object.entries(films)) {
    // Malayalam classics chosen by NEBIN may be pre-2000; other languages 2000 onwards only.
    if (k !== 'malayalam' && v.some(f=>f.year<2000)) { console.log('FAIL pre-2000 film in',k); process.exit(1); }
    const titles = v.map(f=>f.title.toLowerCase());
    if (new Set(titles).size !== titles.length) { console.log('FAIL duplicate film in',k); process.exit(1); }
  }
  if (films.malayalam.length < 120 || ['tamil','hindi','english'].some(k=>films[k].length<60)) { console.log('FAIL pool too small'); process.exit(1); }
  console.log('Pool sizes:', Object.fromEntries(Object.entries(films).map(([k,v])=>[k,new Set(v.map(f=>f.title.toLowerCase())).size])));

  const created = await api('/api/create');
  const { code, hostToken } = created.json;
  ok(!!code && !!hostToken, 'room created ' + code);

  const players = [];
  const SELFIE = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAAQABADAREAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAUAQEAAAAAAAAAAAAAAAAAAAAA/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AvwH/2Q==';
  const joinAvatars = {
    Nebin: { type: 'character', id: 'ramanan' },
    Shammi: { type: 'selfie', dataUrl: SELFIE },
    Hennu: { type: 'selfie', dataUrl: 'data:image/jpeg;base64,' + 'A'.repeat(60000) }, // oversized
    Malar: { type: 'character', id: 'kittunni' },
  };
  for (const name of ['Nebin','Shammi','Hennu','Malar']) {
    const j = await api('/api/join', { code, name, avatar: joinAvatars[name] });
    ok(j.status === 200, 'joined ' + name);
    players.push({ name, id: j.json.playerId });
  }
  let st = (await api('/api/state', { code, hostToken })).json;
  ok(st.players.length === 4, '4 players in lobby');
  ok(st.moviesPerTeam === 5 && st.totalTurns === 10, 'default 5 padam per team (not 10), 10 turns for 2 teams');
  ok(st.players.filter(p=>p.team===0).length === 2 && st.players.filter(p=>p.team===1).length === 2, 'teams balanced 2v2');
  const byName = n => st.players.find(p => p.name === n);
  ok(byName('Nebin').avatar?.type === 'character' && byName('Nebin').avatar.id === 'ramanan',
     'new character avatar in state (Ramanan), nickname separate');
  ok(byName('Malar').avatar?.id === 'kittunni', 'new character avatar in state (Kittunni)');
  ok(byName('Shammi').avatar?.type === 'selfie' && byName('Shammi').avatar.dataUrl === SELFIE,
     'selfie avatar in state');
  ok(byName('Hennu').avatar === null, 'oversized selfie rejected safely (default avatar)');
  const youState = (await api('/api/state', { code, playerId: players[0].id })).json;
  ok(youState.you.avatar?.id === 'ramanan', 'you.avatar present for player');

  // settings + start: movies-per-team choice syncs, invalid ignored
  let setSt = (await api('/api/host', { code, hostToken, action: 'settings', moviesPerTeam: 7 })).json;
  ok(setSt.moviesPerTeam === 5, 'invalid moviesPerTeam ignored');
  setSt = (await api('/api/host', { code, hostToken, action: 'settings', moviesPerTeam: 15 })).json;
  const phoneSet = (await api('/api/state', { code, playerId: players[0].id })).json;
  ok(setSt.moviesPerTeam === 15 && setSt.totalTurns === 30 && phoneSet.moviesPerTeam === 15,
     'moviesPerTeam 15 synced to phones, 30 turns');
  await api('/api/host', { code, hostToken, action: 'settings', language: 'malayalam', timerSec: 60, moviesPerTeam: 10 });
  st = (await api('/api/host', { code, hostToken, action: 'start' })).json;
  ok(st.phase === 'ready', 'game started, phase ready');
  ok(st.thinkSec === 20 && st.deadline - st.serverNow > 18000 && st.deadline - st.serverNow <= 20000,
     'Abhinaya think time: max 20s countdown from movie given');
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
  ok(actorState.phase === 'ready' && actorState.deadline - actorState.serverNow > 18000
     && actorState.deadline - actorState.serverNow <= 20000,
     'Abhinaya think time: swap new film gets fresh max-20s think');

  // begin + hint + correct
  actorState = (await api('/api/act', { code, playerId: actor.id, action: 'begin' })).json;
  ok(actorState.phase === 'acting' && actorState.deadline > Date.now(), 'acting with deadline');
  actorState = (await api('/api/act', { code, playerId: actor.id, action: 'hint' })).json;
  ok(!!actorState.hint, 'hint shown to actor only: ' + actorState.hint);
  // clue isolation: content must not leak to TV/host or other players
  const hostHintState = (await api('/api/state', { code, hostToken })).json;
  ok(hostHintState.hint === null && hostHintState.hintUsed === true, 'TV/host gets hintUsed flag only, no clue content');
  ok(!JSON.stringify(hostHintState).includes(actorState.hint), 'clue text absent from TV/host payload');
  ok(hostHintState.commentary === 'Clue eduthu (-3)', 'TV indicator: Clue eduthu (-3)');
  for (const o of others) {
    const os = (await api('/api/state', { code, playerId: o.id })).json;
    ok(os.hint === null && os.hintUsed === true, 'non-actor ' + o.name + ' gets hintUsed flag only');
    ok(!JSON.stringify(os).includes(actorState.hint), 'clue text absent from ' + o.name + ' payload');
  }
  const anonHintState = (await api('/api/state', { code })).json;
  ok(anonHintState.hint === null && !JSON.stringify(anonHintState).includes(actorState.hint),
     'anonymous state has no clue content');
  // second hint tap does not re-charge / change clue
  const hintAgain = (await api('/api/act', { code, playerId: actor.id, action: 'hint' })).json;
  ok(hintAgain.hint === actorState.hint && hintAgain.hintUsed === true, 'hint once per turn only');
  const team = actorState.currentTeam;
  actorState = (await api('/api/act', { code, playerId: actor.id, action: 'correct' })).json;
  ok(actorState.phase === 'reveal', 'correct -> reveal');
  ok(actorState.scores[team] === 7, 'score 10-3 hint = 7, got ' + actorState.scores[team]);
  ok(actorState.teamScores.length === 2 && actorState.teamScores[0].team === team
     && actorState.teamScores[0].score === 7 && actorState.teamScores[0].rank === 1
     && actorState.teamScores[1].score === 0 && actorState.teamScores[1].rank === 2,
     'score card: Abhinaya teams sorted with ranks');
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
  ok(passState.lastReveal.points === 0 && passState.scores[1-team] === 0,
     'score card: pass at 0 shows actual 0 point (floor), not -2');

  // ---- Abhinaya think time: 20s kazhinjaal acting thaniye thudangum ----
  {
    const cT = await api('/api/create');
    const codeT = cT.json.code, hostT = cT.json.hostToken;
    for (const name of ['T1','T2','T3','T4']) await api('/api/join', { code: codeT, name });
    await api('/api/host', { code: codeT, hostToken: hostT, action: 'settings', timerSec: 60 });
    const thinkSt = (await api('/api/host', { code: codeT, hostToken: hostT, action: 'start' })).json;
    ok(thinkSt.phase === 'ready' && thinkSt.thinkSec === 20, 'think auto-start room: ready with 20s think');
    const homeThink = await (await fetch(BASE + '/')).text();
    ok(homeThink.includes('Think cheyyu — maximum') && homeThink.includes('Samayam kazhinjaal abhinayam thaniye thudangum')
       && homeThink.includes('Ready aanu, ippo thudangu') && homeThink.includes("['ready','acting','steal'"),
       'think UI: countdown + auto-start text host/player, early begin button');
    await new Promise(r => setTimeout(r, 20600));
    const autoSt = (await api('/api/state', { code: codeT, hostToken: hostT })).json;
    ok(autoSt.phase === 'acting' && autoSt.deadline - autoSt.serverNow > 55000
       && autoSt.deadline - autoSt.serverNow <= 60000,
       'think auto-start: 20s kazhinju acting timer thaniye thudangi');
  }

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
  ok(st2.phase === 'ready' && st2.moviesPerTeam === 5 && st2.totalTurns === 15, '3-team game: 15 turns = default 5 per team');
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
  ok(st3.phase === 'ready' && st3.moviesPerTeam === 5 && st3.totalTurns === 20 && st3.teamCount === 4,
     '4-team game starts with 8 players, 20 turns = default 5 per team');
  ok([0,1,2,3].every(t => st3.players.filter(p=>p.team===t).length === 2), '4 teams balanced 2/2/2/2');

  // ---- default 5-per-team full game length + super round ----
  const cM = await api('/api/create');
  const codeM = cM.json.code, hostM = cM.json.hostToken;
  for (const name of ['Q1','Q2','Q3','Q4']) await api('/api/join', { code: codeM, name });
  let stM = (await api('/api/host', { code: codeM, hostToken: hostM, action: 'start' })).json;
  ok(stM.moviesPerTeam === 5 && stM.totalTurns === 10, '5-per-team game: 10 turns total');
  const superSeen = [];
  let guardM = 0, turnsPlayedM = 0;
  while (guardM++ < 40) {
    const cur = (await api('/api/state', { code: codeM, hostToken: hostM })).json;
    if (cur.phase === 'finished') { stM = cur; break; }
    if (cur.phase === 'reveal') { await api('/api/host', { code: codeM, hostToken: hostM, action: 'next' }); continue; }
    if (cur.phase === 'ready') {
      superSeen.push([cur.turnIndex, cur.superRound]);
      await api('/api/act', { code: codeM, playerId: cur.actorId, action: 'begin' });
      await api('/api/act', { code: codeM, playerId: cur.actorId, action: turnsPlayedM === 0 ? 'correct' : 'pass' });
      turnsPlayedM++;
      continue;
    }
    break;
  }
  ok(stM.phase === 'finished' && turnsPlayedM === 10 && stM.history.length === 10 && !stM.suddenDeath,
     '5-per-team game finished after exactly 10 turns');
  ok(superSeen.length === 10 && superSeen.every(([i, sup]) => sup === (i >= 8)),
     'super round = last turn of each team (turns 9-10 of 10): ' + JSON.stringify(superSeen));
  ok(stM.winner === 0, '5-per-team winner is team 0');

  // ---- punishment wheel on finished 3-team game ----
  ok(st2.punishment === null || st2.punishment === undefined, 'no punishment before spin (step 1)');
  ok(st2.punishmentOpen === false && st2.punishmentReady === false,
     'winner page first: punishment not open before Dhe ingottu nokkiye click');
  let stepSt = (await api('/api/host', { code: code2, hostToken: host2, action: 'punishmentSelect', mode: 'wheel' })).json;
  ok(!stepSt.punishment, 'punishment options blocked before winner-next click');
  stepSt = (await api('/api/host', { code: code2, hostToken: host2, action: 'winnerNext' })).json;
  const phoneOpen = (await api('/api/state', { code: code2, playerId: p2[0].id })).json;
  ok(stepSt.punishmentOpen === true && stepSt.punishmentReady === false && phoneOpen.punishmentOpen === true,
     'Dhe ingottu nokkiye opens punishment page (synced), clip gate still closed');
  stepSt = (await api('/api/host', { code: code2, hostToken: host2, action: 'punishmentSelect', mode: 'wheel' })).json;
  ok(!stepSt.punishment, 'step 1 options blocked while punishment clip plays');
  stepSt = (await api('/api/host', { code: code2, hostToken: host2, action: 'punishmentReady' })).json;
  const phoneReady = (await api('/api/state', { code: code2, playerId: p2[0].id })).json;
  ok(stepSt.punishmentReady === true && phoneReady.punishmentReady === true,
     'clip done -> punishmentReady synced to phones, step 1 appears');
  // step flow: spin blocked until mode (step 1) + genre (step 2) chosen
  stepSt = (await api('/api/host', { code: code2, hostToken: host2, action: 'punishmentSpin' })).json;
  ok(!stepSt.punishment || !stepSt.punishment.task, 'spin blocked at step 1');
  stepSt = (await api('/api/host', { code: code2, hostToken: host2, action: 'punishmentSelect', mode: 'wheel' })).json;
  ok(stepSt.punishment.step === 2 && stepSt.punishment.mode === 'wheel' && !stepSt.punishment.genre,
     'step 1 mode chosen -> step 2 genre');
  const phoneStep = (await api('/api/state', { code: code2, playerId: p2[0].id })).json;
  ok(phoneStep.punishment.step === 2, 'step synced to phones');
  stepSt = (await api('/api/host', { code: code2, hostToken: host2, action: 'punishmentSpin' })).json;
  ok(!stepSt.punishment.task, 'spin blocked at step 2 (no genre yet)');
  stepSt = (await api('/api/host', { code: code2, hostToken: host2, action: 'punishmentBack' })).json;
  ok(stepSt.punishment.step === 1 && !stepSt.punishment.mode, 'back from genre -> step 1');
  await api('/api/host', { code: code2, hostToken: host2, action: 'punishmentSelect', mode: 'wheel' });
  stepSt = (await api('/api/host', { code: code2, hostToken: host2, action: 'punishmentSelect', genre: 'funny' })).json;
  ok(stepSt.punishment.step === 3 && stepSt.punishment.genre === 'funny', 'genre chosen -> step 3 start');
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
  // per-player queue: 2 losing teams x 2 players = 4 punishments, one each
  ok(spin1.punishment.queue.length === 4, 'punishment queue has all 4 losing players');
  ok(spin1.punishment.results.length === 1 && spin1.punishment.name === spin1.punishment.queue[0].name,
     'first task belongs to first losing player ' + spin1.punishment.name);
  let nxt = (await api('/api/host', { code: code2, hostToken: host2, action: 'punishmentNext' })).json;
  ok(nxt.punishment.currentIndex === 1 && !nxt.punishment.task
     && nxt.punishment.name === nxt.punishment.queue[1].name, 'next moves to second losing player');
  nxt = (await api('/api/host', { code: code2, hostToken: host2, action: 'punishmentSpin' })).json;
  ok(nxt.punishment.results.length === 2 && nxt.punishment.results[1].task
     && nxt.punishment.results[1].playerId !== nxt.punishment.results[0].playerId,
     'second losing player gets own task');


  // ---- loser feature: wheel/truth-or-dare x funny/naughty ----
  ok(spin1.punishment.mode === 'wheel' && spin1.punishment.genre === 'funny' && spin1.punishment.kind === 'wheel',
     'wheel + funny chosen via steps');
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
    ok(fst.punishmentOpen === false && fst.punishmentReady === false,
       'helper winner page: punishment closed until button click');
    await api('/api/host', { code: fcode, hostToken: fhost, action: 'winnerNext' }); // Dhe ingottu nokkiye
    await api('/api/host', { code: fcode, hostToken: fhost, action: 'punishmentReady' }); // clip finished
    return { code: fcode, host: fhost, players: fplayers };
  }
  const hostAct = (r, extra) => api('/api/host', { code: r.code, hostToken: r.host, ...extra }).then(x => x.json);

  // wheel + naughty, invalid selections ignored
  const rA = await finishRoom();
  let pA = await hostAct(rA, { action: 'punishmentSelect', mode: 'bogus' });
  ok(!pA.punishment, 'invalid mode selection ignored');
  pA = await hostAct(rA, { action: 'punishmentSelect', genre: 'spicy' });
  ok(!pA.punishment, 'invalid genre selection ignored');
  pA = await hostAct(rA, { action: 'punishmentSelect', mode: 'wheel' });
  ok(pA.punishment.step === 2 && !pA.punishment.genre, 'wheel chosen, genre next');
  pA = await hostAct(rA, { action: 'punishmentSelect', genre: 'naughty' });
  ok(pA.punishment.step === 3 && pA.punishment.mode === 'wheel' && pA.punishment.genre === 'naughty' && pA.punishment.spins === 0 && !pA.punishment.task,
     'wheel+naughty selected before spin');
  pA = await hostAct(rA, { action: 'punishmentBack' });
  ok(pA.punishment.step === 2 && !pA.punishment.genre, 'back from start -> genre step');
  pA = await hostAct(rA, { action: 'punishmentSelect', genre: 'naughty' });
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
  ok(pB.punishment.step === 2 && pB.punishment.mode === 'truthdare' && !pB.punishment.genre,
     'truth-or-dare chosen, genre next');
  pB = await hostAct(rB, { action: 'punishmentSelect', genre: 'funny' });
  ok(pB.punishment.step === 3 && pB.punishment.genre === 'funny', 'truth-or-dare + funny selected');
  pB = await hostAct(rB, { action: 'punishmentSpin' });
  ok(pB.punishment.spins === 0 && !pB.punishment.task, 'truth-or-dare draw without kind ignored');
  pB = await hostAct(rB, { action: 'punishmentSpin', kind: 'maybe' });
  ok(pB.punishment.spins === 0 && !pB.punishment.task, 'invalid kind ignored');
  pB = await hostAct(rB, { action: 'punishmentSpin', kind: 'truth' });
  ok(pB.punishment.kind === 'truth' && pB.punishment.genre === 'funny' && pB.punishment.task.startsWith('🤔'),
     'funny truth drawn: ' + pB.punishment.task);
  const phoneB = (await api('/api/state', { code: rB.code, playerId: rB.players[1] })).json;
  ok(phoneB.punishment.task === pB.punishment.task, 'same truth visible to phones');

  // dare + naughty via steps, re-draw once, restart clears to step 1
  const rC = await finishRoom();
  await hostAct(rC, { action: 'punishmentSelect', mode: 'truthdare' });
  await hostAct(rC, { action: 'punishmentSelect', genre: 'naughty' });
  let pC = await hostAct(rC, { action: 'punishmentSpin', kind: 'dare' });
  ok(pC.punishment.mode === 'truthdare' && pC.punishment.genre === 'naughty' && pC.punishment.kind === 'dare'
     && pC.punishment.task.startsWith('🌶️'), 'naughty dare drawn: ' + pC.punishment.task);
  const taskC = pC.punishment.task;
  pC = await hostAct(rC, { action: 'punishmentSpin' });
  ok(pC.punishment.spins === 2 && pC.punishment.double && pC.punishment.kind === 'dare'
     && pC.punishment.genre === 'naughty' && pC.punishment.task !== taskC, 'naughty dare re-draw once, different task');
  pC = await hostAct(rC, { action: 'punishmentSpin' });
  ok(pC.punishment.spins === 2, 'third draw blocked');
  // second losing player: next, then must pick truth/dare again
  ok(pC.punishment.queue.length === 2, '2-player losing team queue has 2 players');
  pC = await hostAct(rC, { action: 'punishmentNext' });
  ok(pC.punishment.currentIndex === 1 && !pC.punishment.task, 'next losing player up');
  pC = await hostAct(rC, { action: 'punishmentSpin' });
  ok(!pC.punishment.task && pC.punishment.results.length === 1, 'second player must pick truth/dare');
  pC = await hostAct(rC, { action: 'punishmentSpin', kind: 'truth' });
  ok(pC.punishment.kind === 'truth' && pC.punishment.results.length === 2
     && pC.punishment.results[0].playerId !== pC.punishment.results[1].playerId,
     'second player own truth task');
  pC = await hostAct(rC, { action: 'punishmentNext' });
  ok(pC.punishment.done === true, 'punishment done after both players');
  pC = await hostAct(rC, { action: 'punishmentSpin', kind: 'dare' });
  ok(pC.punishment.results.length === 2, 'spin blocked when done');
  pC = await hostAct(rC, { action: 'restart' });
  ok(pC.phase === 'lobby' && pC.punishment === null && pC.punishmentOpen === false && pC.punishmentReady === false && pC.moviesPerTeam === 5 && pC.totalTurns === 10, 'restart clears punishment gate, keeps 5 padam default');

  // explicit: losing team of 2 gets 2 separate wheel punishments
  const rD = await finishRoom();
  await hostAct(rD, { action: 'punishmentSelect', mode: 'wheel' });
  await hostAct(rD, { action: 'punishmentSelect', genre: 'funny' });
  let pD = await hostAct(rD, { action: 'punishmentSpin' });
  const loserPlayersD = pD.players.filter(pl => pD.punishment.teams.includes(pl.team));
  ok(loserPlayersD.length === 2 && pD.punishment.queue.length === 2,
     'losing team has 2 players in queue');
  ok(pD.punishment.results.length === 1
     && loserPlayersD.some(pl => pl.id === pD.punishment.results[0].playerId),
     'first punishment for a losing player');
  const firstTaskD = pD.punishment.task;
  // one spin is enough: current player taps Adutha aal on own phone
  const currentD = pD.punishment.queue[0].playerId;
  const otherD = rD.players.find(id => id !== currentD);
  pD = (await api('/api/act', { code: rD.code, playerId: otherD, action: 'punishmentNext' })).json;
  ok(pD.punishment.currentIndex === 0, 'non-current player cannot advance punishment');
  pD = (await api('/api/act', { code: rD.code, playerId: currentD, action: 'punishmentNext' })).json;
  ok(pD.punishment.currentIndex === 1 && !pD.punishment.task,
     'current player Adutha aal after one spin (no second spin needed)');
  pD = await hostAct(rD, { action: 'punishmentSpin' });
  ok(pD.punishment.results.length === 2
     && pD.punishment.results[0].playerId !== pD.punishment.results[1].playerId
     && pD.punishment.results[1].task !== firstTaskD,
     'both losing players get separate tasks');
  const phoneD = (await api('/api/state', { code: rD.code, playerId: rD.players[0] })).json;
  ok(phoneD.punishment.results.length === 2, 'punishment list visible to phones');
  const lastD = pD.punishment.queue[1].playerId;
  pD = (await api('/api/act', { code: rD.code, playerId: lastD, action: 'punishmentNext' })).json;
  ok(pD.punishment.done === true, 'last player Kazhinju finish from own phone');

  // invalid avatar shapes in a fresh room
  const c4 = await api('/api/create');
  await api('/api/join', { code: c4.json.code, name: 'X1', avatar: { type: 'character', id: 'not-real' } });
  await api('/api/join', { code: c4.json.code, name: 'X2', avatar: { type: 'selfie', dataUrl: 'javascript:alert(1)' } });
  await api('/api/join', { code: c4.json.code, name: 'X3', avatar: { type: 'selfie', dataUrl: 'data:text/html;base64,PHNjcmlwdD4=' } });
  await api('/api/join', { code: c4.json.code, name: 'X4', avatar: { type: 'character', id: 'kanchanamala' } });
  const st4 = (await api('/api/state', { code: c4.json.code, hostToken: c4.json.hostToken })).json;
  ok(st4.players.every(p => p.avatar === null), 'invalid + old-set character avatars ignored safely');
  // new character set (13, uploaded by NEBIN): all ids whitelisted, names derived
  const c5 = await api('/api/create');
  const NEW_IDS = ['thengakkaran','gafoor-ka-dosth','thrivikraman-pideli','ramanan','braanthu',
    'violet-annan','moythootty','pipe-saab','kittunni','rdp-annan','chain-annan','mundu-annan','kuda-annan',
    'manja-annan','orange-annan','police-annan','chuvappu-annan','pink-annan','chair-annan','neela-annan','meesha-annan','pacha-annan','thoppi-annan','aadu-annan','penkutty','kannada-saab',
    'raktha-kannu','iruttu-yakshi','vampire-chechi','karthumbi','chembarathi-annan','chuvanna-chechi','violet-chechi','churuli-chechi','alari-annan','yodha-annan','vella-saree-ammachi','rani-chechi','manja-kannada-chechi','delulu','clara','tessa','vella-shirt-chechi','dude','saathaan-xavier','sarbath-shameer','baasanthi','aayisha','moidooty-haaji','kulapulli-leela','pathivratha','indumathi'];
  // room cap is 20 players, so split the 52 avatars across three rooms
  const c5c = await api('/api/create');
  for (const [i, id] of NEW_IDS.slice(0, 19).entries())
    await api('/api/join', { code: c5.json.code, name: 'Player' + (i + 1), avatar: { type: 'character', id } });
  for (const [i, id] of NEW_IDS.slice(19, 39).entries())
    await api('/api/join', { code: c5c.json.code, name: 'Player' + (i + 20), avatar: { type: 'character', id } });
  const c5d = await api('/api/create');
  for (const [i, id] of NEW_IDS.slice(39).entries())
    await api('/api/join', { code: c5d.json.code, name: 'Player' + (i + 40), avatar: { type: 'character', id } });
  const st5a = (await api('/api/state', { code: c5.json.code, hostToken: c5.json.hostToken })).json;
  const st5b2 = (await api('/api/state', { code: c5c.json.code, hostToken: c5c.json.hostToken })).json;
  const st5d = (await api('/api/state', { code: c5d.json.code, hostToken: c5d.json.hostToken })).json;
  const st5 = { players: [...st5a.players, ...st5b2.players, ...st5d.players] };
  ok(st5.players.map(p=>p.avatar?.id).join(',') === NEW_IDS.join(','),
     'all 52 new character avatars accepted (incl. Baasanthi, Aayisha, Moidooty Haaji, Kulapulli Leela, Pathivratha, Indumathi)');
  ok(st5.players.map(p=>p.name).join('|') ===
     Array.from({length:52},(_,i)=>'Player'+(i+1)).join('|'),
     'entered player names shown for all 52 avatars');
  // custom upload avatar type accepted (normalized to selfie)
  const c5b = await api('/api/create');
  const jUp = await api('/api/join', { code: c5b.json.code, name: 'Uploader', avatar: { type: 'upload', dataUrl: SELFIE } });
  const st5b = (await api('/api/state', { code: c5b.json.code, hostToken: c5b.json.hostToken })).json;
  ok(jUp.json.name === 'Uploader' && st5b.players[0].avatar?.type === 'selfie',
     'custom photo upload avatar accepted with nickname');

  // player enters own name: required server-side, preset names never shown
  const c6 = await api('/api/create');
  const jNoName = await api('/api/join', { code: c6.json.code, avatar: { type: 'character', id: 'ramanan' } });
  ok(jNoName.status === 400, 'join without entered name rejected (400)');
  const j6a = await api('/api/join', { code: c6.json.code, name: 'Mr Ponjikkara', avatar: { type: 'character', id: 'ramanan' } });
  ok(j6a.status === 200 && j6a.json.name === 'Mr Ponjikkara', 'entered name used, not preset character name');
  const j6b = await api('/api/join', { code: c6.json.code, name: 'Mr Ponjikkara', avatar: { type: 'character', id: 'ramanan' } });
  ok(j6b.json.name === 'Mr Ponjikkara 2', 'duplicate entered name deduped');
  const j6f = await api('/api/join', { code: c6.json.code, name: 'Nebin', avatar: { type: 'selfie', dataUrl: SELFIE } });
  ok(j6f.json.name === 'Nebin', 'selfie with entered name used');
  const j6g = await api('/api/join', { code: c6.json.code, name: 'Nebin', avatar: { type: 'character', id: 'braanthu' } });
  ok(j6g.json.name === 'Nebin 2', 'explicit duplicate name deduped (backward compatible)');
  const j6h = await api('/api/join', { code: c6.json.code, name: '   ' });
  ok(j6h.status === 400, 'blank name rejected (400)');
  const st6 = (await api('/api/state', { code: c6.json.code, hostToken: c6.json.hostToken })).json;
  ok(st6.players.map(p=>p.name).join('|') ===
     'Mr Ponjikkara|Mr Ponjikkara 2|Nebin|Nebin 2',
     'entered names in lobby state, no preset names');


  // Kadakk Purathu removes the player; rejoin as a new character, no duplicate old
  const c7 = await api('/api/create');
  const j7 = {};
  for (const id of ['ramanan','kittunni','moythootty','braanthu']) {
    const j = await api('/api/join', { code: c7.json.code, name: 'P-' + id, avatar: { type: 'character', id } });
    j7[id] = j.json;
  }
  let st7 = (await api('/api/state', { code: c7.json.code, hostToken: c7.json.hostToken })).json;
  ok(st7.players.length === 4 && st7.players.some(p => p.name === 'P-ramanan'),
     'leave test room: 4 players incl. Sethurama Iyer');
  const lv7 = await api('/api/leave', { code: c7.json.code, playerId: j7['ramanan'].playerId });
  ok(lv7.status === 200 && lv7.json.removed === true, 'leave removes player (removed:true)');
  st7 = (await api('/api/state', { code: c7.json.code, hostToken: c7.json.hostToken })).json;
  ok(st7.players.length === 3 && !st7.players.some(p => p.name === 'P-ramanan'),
     'state after leave: Ramanan gone, 3 players');
  const counts7 = [0,1].map(t => st7.players.filter(p => p.team === t).length);
  ok(Math.abs(counts7[0] - counts7[1]) <= 1, 'team counts rebalanced after leave: ' + counts7.join('v'));
  const j7re = await api('/api/join', { code: c7.json.code, name: 'P-kuda', avatar: { type: 'character', id: 'kuda-annan' } });
  ok(j7re.status === 200 && j7re.json.name === 'P-kuda', 'rejoin as new character Aadu Thoma');
  st7 = (await api('/api/state', { code: c7.json.code, hostToken: c7.json.hostToken })).json;
  ok(st7.players.length === 4 && st7.players.some(p => p.name === 'P-kuda')
     && !st7.players.some(p => p.name === 'P-ramanan')
     && new Set(st7.players.map(p => p.id)).size === 4,
     'rejoin does not duplicate old player (4 unique, no Ramanan)');
  const counts7b = [0,1].map(t => st7.players.filter(p => p.team === t).length);
  ok(counts7b[0] === 2 && counts7b[1] === 2, 'teams back to 2v2 after rejoin');
  const lv7again = await api('/api/leave', { code: c7.json.code, playerId: j7['ramanan'].playerId });
  ok(lv7again.status === 200 && lv7again.json.removed === false, 'leave again is idempotent (removed:false)');
  const lv7host = await api('/api/leave', { code: c7.json.code, hostToken: c7.json.hostToken });
  ok(lv7host.status === 200 && lv7host.json.host === true && lv7host.json.removed === false,
     'host leave keeps room (host:true, removed:false)');
  st7 = (await api('/api/state', { code: c7.json.code, hostToken: c7.json.hostToken })).json;
  ok(st7.players.length === 4, 'room + players intact after host leave');

  // actor leaving mid-turn ends the turn instead of hanging the game
  const c8 = await api('/api/create');
  const j8 = [];
  for (const id of ['ramanan','kittunni','braanthu','moythootty'])
    j8.push((await api('/api/join', { code: c8.json.code, name: 'P8-' + id, avatar: { type: 'character', id } })).json);
  let st8 = (await api('/api/host', { code: c8.json.code, hostToken: c8.json.hostToken, action: 'start' })).json;
  ok(st8.phase === 'ready' && !!st8.actorId, 'actor-leave room started');
  const lv8 = await api('/api/leave', { code: c8.json.code, playerId: st8.actorId });
  ok(lv8.json.removed === true, 'actor leave removed');
  st8 = (await api('/api/state', { code: c8.json.code, hostToken: c8.json.hostToken })).json;
  ok(st8.players.length === 3 && st8.phase === 'reveal',
     'actor left mid-turn: turn ended (reveal), 3 players remain');

  // ---- presence: screen-off stays till game end, only leave exits ----
  {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const cP = await api('/api/create');
    const codeP = cP.json.code, hostP = cP.json.hostToken;
    const jp = [];
    for (const id of ['kittunni','moythootty','thengakkaran','braanthu','gafoor-ka-dosth','chain-annan'])
      jp.push((await api('/api/join', { code: codeP, name: 'PP-' + id, avatar: { type: 'character', id } })).json);
    // teams by join order: 0,1,0,1,0,1. Keep 0,1,2,4 polling (heartbeat);
    // 3 (Braanthu, team 1) and 5 (Chain Annan, team 1) go silent.
    const active = [jp[0], jp[1], jp[2], jp[4]];
    const stale = [jp[3], jp[5]];
    const t0 = Date.now();
    let mid = null;
    while (Date.now() - t0 < 7300) {
      for (const a of active) await api('/api/state', { code: codeP, playerId: a.playerId });
      mid = (await api('/api/state', { code: codeP, hostToken: hostP })).json;
      if (Date.now() - t0 > 4200 && mid.players.length === 6) break;
      await sleep(700);
    }
    ok(mid.players.length === 6, 'presence: silent players still listed (screen off)');
    ok(stale.every(sp => mid.players.find(p => p.id === sp.playerId)?.connected === false),
       'presence: silent players connected=false internally (UI always active)');
    ok(active.every(ap => mid.players.find(p => p.id === ap.playerId)?.connected === true),
       'presence: polling players connected (green dot)');
    while (Date.now() - t0 < 7400) {
      for (const a of active) await api('/api/state', { code: codeP, playerId: a.playerId });
      await api('/api/state', { code: codeP, hostToken: hostP });
      await sleep(700);
    }
    let stP = (await api('/api/state', { code: codeP, hostToken: hostP })).json;
    ok(stP.players.length === 6 && stale.every(sp => stP.players.some(p => p.id === sp.playerId)),
       'session till end: lobby players NOT removed after ~6s+ no heartbeat (screen off stays)');
    ok(stP.players.filter(p => p.team === 0).length === 3
       && stP.players.filter(p => p.team === 1).length === 3
       && stale.every(sp => stP.players.find(p => p.id === sp.playerId)?.team === 1),
       'session till end: teams unchanged 3v3, silent players keep their team');
    ok(stale.every(sp => stP.players.find(p => p.id === sp.playerId)?.connected === false),
       'session till end: silent players still in team (UI always green active)');
    // Reconnect: same code + stored playerId restores same player/team.
    const rec = await api('/api/join', { code: codeP, playerId: stale[0].playerId });
    ok(rec.status === 200 && rec.json.reconnected === true
       && rec.json.playerId === stale[0].playerId && rec.json.team === 1
       && rec.json.name === 'PP-braanthu',
       'reconnect after screen off: same player, same team (Team Manga)');
    stP = (await api('/api/state', { code: codeP, hostToken: hostP })).json;
    ok(stP.players.length === 6
       && stP.players.find(p => p.id === stale[0].playerId)?.connected === true,
       'reconnect: player back live, no duplicate');
    // Pre-deploy join (avatar rejected -> P fallback) heals on rejoin.
    const heal = await api('/api/join', { code: codeP, playerId: stale[0].playerId, name: 'Changed', avatar: { type: 'character', id: 'pathivratha' } });
    stP = (await api('/api/state', { code: codeP, hostToken: hostP })).json;
    const healed = stP.players.find(p => p.id === stale[0].playerId);
    ok(heal.json.reconnected === true && healed.avatar?.id === 'pathivratha'
       && healed.name === 'PP-braanthu' && healed.team === 1,
       'reconnect avatar heal: Pathivratha icon, name/team preserved');
    const badHeal = await api('/api/join', { code: codeP, playerId: stale[0].playerId, avatar: { type: 'character', id: 'bogus' } });
    stP = (await api('/api/state', { code: codeP, hostToken: hostP })).json;
    ok(stP.players.find(p => p.id === stale[0].playerId)?.avatar?.id === 'pathivratha',
       'reconnect invalid avatar: existing icon kept');
    // Only Kadakk Purathu exits: silent stale[1] leaves explicitly.
    const lvP = await api('/api/leave', { code: codeP, playerId: stale[1].playerId });
    stP = (await api('/api/state', { code: codeP, hostToken: hostP })).json;
    ok(lvP.json.removed === true && stP.players.length === 5
       && !stP.players.some(p => p.id === stale[1].playerId),
       'only Kadakk Purathu exits a player');
    // Host kick still works in lobby.
    const kickP = await api('/api/host', { code: codeP, hostToken: hostP, action: 'kick', playerId: active[3].playerId });
    ok(kickP.json.players.length === 4 && !kickP.json.players.some(p => p.id === active[3].playerId),
       'host kick still removes player in lobby');
    // Mid-game reconnect allowed for existing player; new join blocked.
    const startedP = await api('/api/host', { code: codeP, hostToken: hostP, action: 'start' });
    ok(startedP.json.phase === 'ready', 'presence room game started');
    const rec2 = await api('/api/join', { code: codeP, playerId: active[0].playerId });
    ok(rec2.status === 200 && rec2.json.reconnected === true
       && rec2.json.playerId === active[0].playerId,
       'reconnect mid-game: existing player allowed back');
    const newJoin = await api('/api/join', { code: codeP, name: 'Late', avatar: { type: 'character', id: 'kuda-annan' } });
    ok(newJoin.status === 409, 'new player join still blocked after game started');
  }

  // ---- host award marking: anytime, presets, bonus points ----
  {
    const cA = await api('/api/create');
    const codeA = cA.json.code, hostA = cA.json.hostToken;
    const ja = [];
    for (const id of ['ramanan','kittunni','braanthu','moythootty'])
      ja.push((await api('/api/join', { code: codeA, name: 'PA-' + id, avatar: { type: 'character', id } })).json);
    // lobby award with +10 bonus (ja[0] team 0)
    let stA = (await api('/api/host', { code: codeA, hostToken: hostA, action: 'awardMark',
      playerId: ja[0].playerId, award: 'Mass Entry', points: 10 })).json;
    ok(stA.markedAwards.length === 1 && stA.markedAwards[0].award === 'Mass Entry'
       && stA.markedAwards[0].playerId === ja[0].playerId && stA.markedAwards[0].points === 10
       && stA.scores[0] === 10 && stA.scores[1] === 0,
       'awardMark lobby: stored + team score +10');
    // invalid award / bad points ignored or zeroed; non-host blocked
    stA = (await api('/api/host', { code: codeA, hostToken: hostA, action: 'awardMark',
      playerId: ja[1].playerId, award: 'Bogus Award', points: 10 })).json;
    ok(stA.markedAwards.length === 1 && stA.scores[1] === 0, 'awardMark: invalid preset ignored');
    const notHost = await api('/api/host', { code: codeA, hostToken: 'wrong', action: 'awardMark',
      playerId: ja[1].playerId, award: 'Best Actor', points: 10 });
    ok(notHost.status === 403, 'awardMark: non-host blocked');
    stA = (await api('/api/host', { code: codeA, hostToken: hostA, action: 'awardMark',
      playerId: ja[1].playerId, award: 'Comedy King/Queen', points: 7 })).json;
    ok(stA.markedAwards.length === 2 && stA.markedAwards[1].points === 0 && stA.scores[1] === 0,
       'awardMark: non-preset points zeroed, award still stored');
    // all phones see marked awards
    const phoneView = (await api('/api/state', { code: codeA, playerId: ja[2].playerId })).json;
    ok(phoneView.markedAwards.length === 2, 'awardMark: visible to all phones');
    // host manual point correction: miss aaya point add / kurakku
    stA = (await api('/api/host', { code: codeA, hostToken: hostA, action: 'scoreAdjust', team: 1, delta: 5 })).json;
    ok(stA.scores[1] === 5, 'scoreAdjust lobby: +5 to Team Manga');
    stA = (await api('/api/host', { code: codeA, hostToken: hostA, action: 'scoreAdjust', team: 1, delta: -2 })).json;
    ok(stA.scores[1] === 3, 'scoreAdjust lobby: -2 correction');
    stA = (await api('/api/host', { code: codeA, hostToken: hostA, action: 'scoreAdjust', team: 1, delta: 99 })).json;
    ok(stA.scores[1] === 3, 'scoreAdjust: out-of-range delta ignored');
    stA = (await api('/api/host', { code: codeA, hostToken: hostA, action: 'scoreAdjust', team: 9, delta: 10 })).json;
    ok(stA.scores[1] === 3 && stA.scores[0] === 10, 'scoreAdjust: invalid team ignored');
    stA = (await api('/api/host', { code: codeA, hostToken: hostA, action: 'scoreAdjust', team: 0, delta: 0 })).json;
    ok(stA.scores[0] === 10, 'scoreAdjust: zero delta ignored');
    const notHostScore = await api('/api/host', { code: codeA, hostToken: 'wrong', action: 'scoreAdjust', team: 1, delta: 10 });
    ok(notHostScore.status === 403, 'scoreAdjust: non-host blocked');
    const phoneScore = (await api('/api/state', { code: codeA, playerId: ja[2].playerId })).json;
    ok(phoneScore.scores[1] === 3, 'scoreAdjust: visible to all phones immediately');
    // start preserves lobby bonus
    stA = (await api('/api/host', { code: codeA, hostToken: hostA, action: 'start' })).json;
    ok(stA.phase === 'ready' && stA.scores[0] === 10 && stA.scores[1] === 3, 'awardMark + scoreAdjust: lobby bonus/correction survive game start');
    // mid-game award +5 (ja[1] team 1)
    stA = (await api('/api/host', { code: codeA, hostToken: hostA, action: 'awardMark',
      playerId: ja[1].playerId, award: 'Super Guess', points: 5 })).json;
    ok(stA.markedAwards.length === 3 && stA.scores[1] === 8, 'awardMark mid-game: +5 to team (3+5)');
    // screen-off player stays mid-game too: ja[3] never polls again
    const sleepA = ms => new Promise(r => setTimeout(r, ms));
    await sleepA(4200);
    stA = (await api('/api/state', { code: codeA, hostToken: hostA })).json;
    ok(stA.players.length === 4 && stA.players.find(p => p.id === ja[3].playerId)?.connected === false,
       'session till end: mid-game screen-off player stays (UI always active)');
    // play out the game (all correct, no tie) to winner screen
    for (let guard = 0; guard < 40 && stA.phase !== 'finished'; guard++) {
      if (stA.phase === 'ready') await api('/api/act', { code: codeA, playerId: stA.actorId, action: 'begin' });
      else if (stA.phase === 'acting') await api('/api/act', { code: codeA, playerId: stA.actorId, action: 'correct' });
      else if (stA.phase === 'reveal') await api('/api/host', { code: codeA, hostToken: hostA, action: 'next' });
      else if (stA.phase === 'steal') await api('/api/act', { code: codeA, playerId: stA.actorId, action: 'stealFail' });
      stA = (await api('/api/state', { code: codeA, hostToken: hostA })).json;
    }
    ok(stA.phase === 'finished' && stA.markedAwards.length === 3,
       'awardMark: marked awards carried to winner screen');
    // winner-screen award, no points
    stA = (await api('/api/host', { code: codeA, hostToken: hostA, action: 'awardMark',
      playerId: ja[2].playerId, award: 'Best Actor', points: 0 })).json;
    ok(stA.markedAwards.length === 4 && stA.markedAwards[3].award === 'Best Actor',
       'awardMark winner screen: stored');
    // winner-screen point correction recomputes winner
    const beforeAdj = stA.scores[0];
    stA = (await api('/api/host', { code: codeA, hostToken: hostA, action: 'scoreAdjust', team: 0, delta: 20 })).json;
    const topAdj = Math.max(...stA.scores);
    const leadersAdj = stA.scores.map((v,i)=>v===topAdj?i:-1).filter(i=>i>=0);
    ok(stA.scores[0] === beforeAdj + 20 && stA.winner === (leadersAdj.length===1?leadersAdj[0]:-1),
       'scoreAdjust finished: +20 applied, winner recomputed');
    stA = (await api('/api/host', { code: codeA, hostToken: hostA, action: 'scoreAdjust', team: 0, delta: -20 })).json;
    ok(stA.scores[0] === beforeAdj, 'scoreAdjust finished: -20 correction back');
    // restart clears marked awards
    stA = (await api('/api/host', { code: codeA, hostToken: hostA, action: 'restart' })).json;
    ok(stA.phase === 'lobby' && stA.markedAwards.length === 0 && stA.players.length === 4 && stA.scores[0] === 0 && stA.scores[1] === 0,
       'restart: marked awards cleared, players stay for next game');
  }

  // homepage + no forbidden branding
  const homeRes = await fetch(BASE + '/');
  const home = await homeRes.text();
  // Regression (blank player screen, room VJQ6): HTML cached 1h left a
  // phone on a pre-Imposter client that rendered topbar-only for imp-clue.
  ok((homeRes.headers.get('cache-control')||'').includes('no-store'),
     'index.html served no-store (stale client cannot blank imposter phases)');
  ok(home.includes('KNOWN_PHASES') && home.includes("'imp-clue'") && home.includes('kvmStaleReload')
     && home.includes('Puthiya game vannu') && home.includes('render(); lastSig=sig;'),
     'unknown phase: refresh card + auto-reload once, never blank; render errors retry');
  ok(home.includes('NEBIN BRODE LOUNGE') && home.includes('KERI VAADA') && home.includes('🥤 NEBIN BRODE LOUNGE') && home.includes('Pepsiyum kaliyum free!') && !home.includes('Chayayum kaliyum'), 'homepage serves game with Nebin Brode Lounge badge');
  ok(!home.includes('entryScreen') && !home.includes('entryBtn'), 'no entry voice screen');
  ok(home.includes('Phone + TV lobby UI fix')
     && home.includes('.phase-lobby.is-player .codecard{display:none}')
     && home.includes('.phase-lobby .teams{grid-template-columns:minmax(0,1fr)')
     && home.includes('class="pname"') && home.includes('text-overflow:ellipsis')
     && home.includes('env(safe-area-inset-right,0px)'),
     'phone lobby: single waiting card, no duplicate code card, stacked teams, pill ellipsis, safe-area');
  ok(home.includes('body[data-phase="lobby"]')
     && home.includes('.phase-lobby .card,.phase-lobby .codecard{background:#ffffff!important')
     && home.includes('.phase-lobby .chip{min-height:48px!important')
     && home.includes('.wrap.phase-lobby{padding-bottom:calc(2.6vh + 58px)}')
     && home.includes('.awardfab{left:4vw;right:auto'),
     'TV lobby: cream cards, readable chips, Point mark reserved clear of Start');
  ok(home.includes('TV lobby root fix v2')
     && home.includes('grid-auto-rows:minmax(48px,auto)!important')
     && home.includes('.phase-lobby .lobbygrid .card{flex:none!important;overflow:visible!important}')
     && home.includes('.phase-lobby .seg{display:grid!important')
     && home.includes('.phase-lobby .gamecard .gc-body{background:#ffffff!important}')
     && !home.includes('--bg:#0d0f1a') && !home.includes('rgba(13,15,26'),
     'TV lobby root fix: no dark vars, cream forced any width, 48px seg rows, card never shrinks');
  ok(home.includes('TV lobby scale-down v3')
     && home.includes('<meta name="color-scheme" content="only light">')
     && home.includes(':root{color-scheme:light}')
     && home.includes('body[data-phase="lobby"] .wrap.phase-lobby .card,')
     && home.includes('background:#ffffff!important;color:#2b2118!important;border-color:#f0ddc4!important}')
     && home.includes('html{font-size:clamp(13px,2vh,16px)}')
     && home.includes('.wrap.phase-lobby .seg{grid-template-columns:repeat(3,minmax(0,1fr))!important')
     && home.includes('grid-auto-rows:minmax(clamp(30px,5vh,36px),auto)!important')
     && home.includes('.wrap.phase-lobby .chip{min-height:clamp(30px,5vh,36px)!important')
     && home.includes('.wrap.phase-lobby .lobbygrid .gamecard .gc-art{height:clamp(30px,6vh,44px)}')
     && home.includes('.wrap.phase-lobby .lobbyactions .btn{min-height:44px')
     && home.includes('@media (min-width:900px) and (orientation:landscape) and (max-height:620px){\n  .wrap.phase-lobby{padding:1.2vh'),
     'TV lobby v3: color-scheme light, forced light descendants, vh scale-down, 3-col 36px chips, imposter lobby fits 720/540');
  ok(home.includes('Imposter TV fit v1')
     && home.includes('body[data-phase^="imp-"]')
     && home.includes('body[data-phase^="imp-"] .bgart{display:none!important}')
     && home.includes('.wrap[class*="phase-imp-"]{height:100dvh;overflow:hidden')
     && home.includes('.impscores{display:flex;flex-wrap:wrap')
     && home.includes('.impnextbtn{position:sticky')
     && home.includes('class="card revealcard impreveal"')
     && home.includes('btn impnextbtn" id="impNextBtn"'),
     'imposter TV: cream all imp phases, reveal one screen, horizontal scores, sticky Next');
  ok(home.includes('Global TV fit v4')
     && home.includes('html{font-size:clamp(12px,1.9vh,15px)}')
     && home.includes('.wrap{height:100dvh;max-height:100dvh;overflow:hidden;display:flex;')
     && home.includes('.hero h1{font-size:clamp(34px,min(5.4vw,8.2vh),62px)')
     && home.includes('.timernum{font-size:clamp(40px,min(10vh,8vw),76px)')
     && home.includes('.wheelstage{width:min(210px,27vh,24vw)')
     && home.includes('.punishlist{max-height:15vh;overflow-y:auto}')
     && home.includes('.stickercard{display:none}'),
     'global TV v4: all phases 100dvh vh-compact, home/gameplay/imposter/winner/punishment fit 720/540');
  ok(home.includes("closest('#leaveBtn')") && home.includes('sessionGen')
     && home.includes("localStorage.removeItem('kvm')") && home.includes('Kadakk Purathu'),
     'leave button: delegated handler + session clear (works in winner phase too)');
  ok(home.includes('/api/leave') && home.includes('leave(false)'),
     'leave notifies server (best effort), room-gone poll skips notify');
  ok(home.includes("addEventListener('touchend'") && home.includes('if(isLeaveTarget(ev)) leave()')
     && !home.includes('isLeaveTarget(ev) && me')
     && home.includes('.wrap[class*="phase-mini-"] .leavebtn')
     && home.includes("location.replace('/?home=1')"),
     'Kadakk Purathu works in mini games (Dialogue Master): no me guard, touch+remote, topbar above mini card, hard home');
  ok(!home.includes('Padam maattam baakki'),
     'lobby team cards clean: no Padam maattam baakki line');
  ok(home.includes('keri-vaada-winner.mp3') && home.includes('ensurePunishmentClip') && home.includes('winnerNextBtn')
     && home.includes('👀 Dhe ingottu nokkiye') && home.includes("hostAction('winnerNext')")
     && home.includes("hostAction('punishmentReady')") && !home.includes('winnerSkipBtn'),
     'winner button -> punishment page clip -> step 1 (no skip/auto-open)');
  ok(home.includes('Oro team-inum etra padam?') && home.includes('data-movies')
     && home.includes('[5,10,15,20]'), 'lobby movies-per-team choice 5/10/15/20');
  const winnerMp3 = await fetch(BASE + '/keri-vaada-winner.mp3');
  ok(winnerMp3.status === 200 && (winnerMp3.headers.get('content-type')||'').includes('audio'), 'winner mp3 served audio');
  ok(home.includes('keri-vaada-open.mp3') && home.includes('initOpeningVoice') && home.includes('armOpeningOnFirstTap'), 'opening voice autoplay with first-tap fallback');
  ok(home.includes("matchMedia('(min-width:900px) and (orientation:landscape)')")
     && home.includes('function isMainScreen(){ return mainScreenMq.matches && !deepJoinPending; }')
     && home.includes('if(!isMainScreen()) return; // mobile join screen: no opening clip')
     && home.includes('if(openingPlayed || muted || !isMainScreen()) return;')
     && home.includes('(!onHome && !gameBgm) || (onHome && !isMainScreen())')
     && home.includes('onMainScreenChange'),
     'opening clip + lofi main/TV screen only, silent on mobile join screen');
  ok(home.includes("new Audio('/keri-vaada-lofi.mp3')") && home.includes('lofiAudio.loop = true')
     && home.includes('HOME_LOFI_VOLUME=0.35') && home.includes('BGM_LOFI_VOLUME=0.12')
     && home.includes('BGM_DUCK_VOLUME=0.04') && home.includes('initLofi()')
     && home.includes('armLofiOnFirstTap') && home.includes('syncBackgroundMusic()')
     && home.includes("document.body.dataset.phase==='home' && !me")
     && home.includes('openingPlaying=true; stopLofi()')
     && home.includes('host TV BGM ella game-ilum; phones silent')
     && home.includes('back on main page: lofi loop resumes')
     && home.includes('unmute in game: BGM resumes')
     && home.includes('interaction unlock: BGM/home lofi may start now'),
     'BGM: home lofi + very low game loop, first-tap start, ducked under voices, mute respected');
  // Functional: background-music choice for every game/phase/role.
  {
    const bgmSrc = home.slice(home.indexOf('// ---- Background music'),
                              home.indexOf('// ---- Dialogue voice'));
    let lofiSyncs = 0, mainScreen = true;
    const timers = [];
    const bgm = new Function('beep','noiseHit','isMainScreen','document','syncLofi',
      'setInterval','clearInterval',
      'let me=null, state=null, muted=false, testPunishment=false;' + bgmSrc
      + '; return {backgroundMusicWanted, syncBackgroundMusic,'
      + ' set:(m,st,mu)=>{me=m;state=st;muted=!!mu}, get spyLevel(){return spyLevel}};')(
      ()=>{}, ()=>{}, ()=>mainScreen, { visibilityState:'visible' },
      ()=>{ lofiSyncs++; },
      (fn,ms)=>{ timers.push({fn,ms}); return timers.length; }, ()=>{});
    const host = { role:'host' }, player = { role:'player' };
    for (const gt of ['keri','imposter','dialogue','emoji','oruvakkil']) {
      bgm.set(host, { gameType:gt, phase:'lobby' });
      ok(bgm.backgroundMusicWanted() === 'lofi', 'BGM lobby lofi: ' + gt);
    }
    for (const ph of ['ready','acting','steal','reveal']) {
      bgm.set(host, { gameType:'keri', phase:ph });
      ok(bgm.backgroundMusicWanted() === 'lofi', 'BGM Abhinaya lofi: ' + ph);
    }
    for (const gt of ['dialogue','emoji','oruvakkil'])
      for (const ph of ['mini-clue','mini-question','mini-reveal']) {
        bgm.set(host, { gameType:gt, phase:ph });
        ok(bgm.backgroundMusicWanted() === 'lofi', 'BGM mini lofi: ' + gt + ' ' + ph);
      }
    for (const ph of ['imp-clue','imp-discuss','imp-vote']) {
      bgm.set(host, { gameType:'imposter', phase:ph });
      ok(bgm.backgroundMusicWanted() === 'spy', 'BGM Kallan spy: ' + ph);
    }
    for (const [gt,ph] of [['keri','finished'],['imposter','imp-guess'],
        ['imposter','imp-reveal'],['imposter','imp-finished'],
        ['dialogue','mini-finished'],['emoji','mini-finished'],
        ['oruvakkil','mini-finished']]) {
      bgm.set(host, { gameType:gt, phase:ph });
      ok(bgm.backgroundMusicWanted() === null,
         'BGM off for winner/punishment: ' + gt + ' ' + ph);
    }
    bgm.set(player, { gameType:'dialogue', phase:'mini-question' });
    ok(bgm.backgroundMusicWanted() === null, 'BGM silent on player phone');
    bgm.set(host, { gameType:'dialogue', phase:'mini-question' }, true);
    ok(bgm.backgroundMusicWanted() === null, 'BGM mute respected');
    mainScreen = false;
    bgm.set(host, { gameType:'keri', phase:'acting' });
    ok(bgm.backgroundMusicWanted() === null, 'BGM host phone/small screen silent');
    mainScreen = true;
    bgm.set(host, { gameType:'imposter', phase:'imp-clue' });
    bgm.syncBackgroundMusic();
    ok(bgm.spyLevel === 2 && timers.length === 1 && lofiSyncs === 1,
       'BGM sync starts spy groove + lofi sync (stops lofi in Kallan)');
    bgm.set(host, { gameType:'imposter', phase:'imp-vote' });
    bgm.syncBackgroundMusic();
    ok(bgm.spyLevel === 1, 'BGM spy quieter in vote');
    bgm.set(host, { gameType:'imposter', phase:'imp-reveal' });
    bgm.syncBackgroundMusic();
    ok(bgm.spyLevel === 0, 'BGM spy stops on reveal');
  }
  const lofiMp3 = await fetch(BASE + '/keri-vaada-lofi.mp3');
  const lofiBuf = Buffer.from(await lofiMp3.arrayBuffer());
  ok(lofiMp3.status === 200 && (lofiMp3.headers.get('content-type')||'').includes('audio/mpeg')
     && lofiBuf.length > 100000, 'lofi mp3 served audio/mpeg (' + lofiBuf.length + ' bytes)');
  ok(home.includes('<span class="gc-mltitle" lang="ml">അഭിനയ സാമ്രാട്ട്</span>')
     && home.includes('.gamecard.keri .gc-mltitle')
     && !/[\u0D00-\u0D7F]/.test(home.replaceAll('അഭിനയ സാമ്രാട്ട്','')),
     'Malayalam title only on Abhinaya Samrat card blank art, Manglish everywhere else');
  ok(!/claude/i.test(home), 'no forbidden branding on page');
  ok(home.includes('livedot') && !home.includes('offline') && !home.includes('connection illa')
     && !home.includes('livedot off') && home.includes('<span class="livedot"></span>'),
     'always green active dot, no offline/grey UI until Kadakk Purathu');
  ok(home.includes('🏆 Award kodukku') && home.includes('awardPanelHtml') && home.includes('awardFabBtn')
     && home.includes("hostAction('awardMark'") && home.includes('data-awardplayer')
     && home.includes('data-awardname') && home.includes('data-awardpoints')
     && ['Best Actor','Comedy King/Queen','Mass Entry','Super Guess','Sticker Star'].every(a => home.includes(a)),
     'host award panel: player + preset + bonus points, host-only floating');
  ok(home.includes('✏️ Point mark cheyyu') && home.includes('data-scoreteam')
     && home.includes('data-scoredelta') && home.includes('[10,5,2,-2,-5,-10]')
     && home.includes("hostAction('scoreAdjust'"),
     'host point mark panel: team choose + +/- point buttons');
  ok(home.includes('punishnextbtn') && home.includes('Adutha aal 👉') && home.includes('Kazhinju ✅')
     && home.includes('isCurrentPlayer') && home.includes("act('punishmentNext')")
     && home.includes('punishrespinbtn') && home.includes('Double risk, optional')
     && home.includes('Final punishment compact UI'),
     'punishment: big Adutha aal for host+current player, small optional re-spin, compact fonts');
  ok(home.includes('showAwardPops') && home.includes('awardpop') && home.includes('markedAwards'),
     'award popup banner for TV + phones, marked awards in winner section');
  ok(home.includes('kvmReconnect') && home.includes('storedReconnect(code)')
     && home.includes("api('/api/join',{code:sess.code,playerId:sess.playerId,avatar:uploadedAvatar||savedCharAvatar||undefined})"),
     'client stores playerId+code and reconnects to same team');
  ok(home.includes('setInterval(()=>{ if(!testPunishment && me && !deepJoinPending) poll(); }, 1000)'),
     'client heartbeat poll every 1s');
  ok(home.includes("navigator.wakeLock.request('screen')")
     && home.includes('function syncWakeLock()')
     && home.includes("(!state || state.phase!=='finished')")
     && home.includes('releaseWakeLock(); // session over')
     && home.includes('syncWakeLock(); // lobby/game: hold screen on; finished: release'),
     'screen wake lock held through lobby/game, released on leave/finish');
  ok(home.includes("document.addEventListener('visibilitychange'")
     && home.includes("window.addEventListener('focus',syncSessionNow)")
     && home.includes("window.addEventListener('online',syncSessionNow)")
     && home.includes("window.addEventListener('pageshow',ev=>{")
     && home.includes('function syncSessionNow()')
     && home.includes('pollQueued=true'),
     'visibility/focus/online/pageshow: instant resync + reconnect, queued behind in-flight poll');
  ok(home.includes('function validStoredSession(s)')
     && home.includes("localStorage.getItem('kvmReconnect')")
     && home.includes('auto-restored session: hold screen + resync'),
     'stored session auto-restores on reload (kvm, else kvmReconnect same team)');
  ok(home.includes('Party-yil keru!') && home.includes('Playing as')
     && home.includes('id="joinName"') && home.includes('NINTE PERU *')
     && home.includes('data-char') && home.includes('joinbar'),
     'phone join: Party-yil keru + Playing as + required name + character grid + sticky join');
  ok(home.indexOf('Party-yil keru!') < home.indexOf('>ROOM CODE</label>')
     && home.indexOf('>ROOM CODE</label>') < home.indexOf('Playing as', home.indexOf('Party-yil keru!'))
     && home.indexOf('id="joinName"') < home.indexOf('data-char')
     && home.indexOf('data-char') < home.indexOf('📸 Selfie')
     && home.includes('Koottukar entha vilikkunne?')
     && home.includes('required aria-required="true"'),
     'join order: title/ROOM CODE/Playing as/name/characters/selfie-upload, name required');
  ok(home.includes("location.replace('/?home=1')")
     && home.includes("new URLSearchParams(location.search).get('home')==='1'")
     && home.includes("localStorage.removeItem('kvmReconnect')")
     && home.includes("sessionStorage.removeItem('kvmAvatarSession')")
     && home.includes('pollQueued=false'),
     'TV Kadakk Purathu: clear session/local/reconnect, stop polling, hard navigate /?home=1');
  ok(home.includes('function armBackGuard()')
     && home.includes("history.pushState({kvmBackGuard:true},'',location.href)")
     && home.includes("window.addEventListener('popstate'")
     && home.includes('if(!me){ renderHome(); syncLofi(); }')
     && home.includes('function resetToHomeInPlace()')
     && home.includes("history.replaceState({kvmBackGuard:true},'','/?home=1')")
     && home.includes('if(ev.persisted && !testPunishment)')
     && home.includes('const sameSession=')
     && home.includes('function hideOverlays()')
     && home.includes("startAudio.preload = 'metadata'")
     && home.includes("lofiAudio.preload = 'metadata'"),
     'TV remote Back: guard entry + popstate stays home/game, bfcache stale session resets home in place, overlays cleared, no full audio preload loading');
  ok(!home.includes('Math.floor(Math.random()*CHARACTERS.length)')
     && home.includes('let uploadedAvatar = null;')
     && home.includes("localStorage.removeItem('kvmAvatar')")
     && home.includes("'Aadyam peru adikku'")
     && home.includes("renderHome('Aadyam ninte peru adikku bhai!')")
     && home.includes('Peru must aanu bhai'),
     'no auto-selected avatar: Join disabled until nickname entered, avatar optional');
  ok(home.includes('const paintJoin=') && home.includes('paintJoin();')
     && home.includes('id="uploadInput"') && home.includes('🖼️ Photo upload')
     && home.includes('id="selfieInput"') && home.includes('capture="user"'),
     'join: in-place name paint, selfie + custom photo upload optional');
  ok(['Mr Ponjikkara','Gafoor ka Dosth','Member','Ramanan','Anjooraan','Sulaimaan',
      'Sakhaav','Maayinkutty','Kunjikoonan','Sir C P','Appukuttan','Shammi','Raayamaanikyam',
      'Aadu thoma','Kunjiraman','Thalathil Dineshan','Daasan','Dashamoolam Damu','Arakkal Abu',
      'Shaji Pappan','Naagavalli','Poland','Neeli','Ganga','Rosy','Kaarthumbi','Dasappettan',
      'Maya Mohini','Gunda Binu','Kaalakeyan','Bahubali','Aanapaara Ammachi','Sivagaami Devi',
      'UDC Kumari','Delulu','Thangamma','Clara','Tessa','Dude','Saathaan Xavier','Sarbath Shameer','Baasanthi','Aayisha','Moidooty Haaji','Kulapulli Leela','Pathivratha','Indumathi'].every(nm => home.includes(nm))
     && ['violet-annan','pipe-saab','kittunni','chuvanna-chechi'].every(id => home.includes("id:'"+id+"',name:''"))
     && !home.includes('Thengakkaran') && !home.includes('Movie Stars')
     && !home.includes('Sethurama Iyer') && !home.includes('Nagavalli'),
     '52-character roster with NEBIN names, 4 PLAYER (name empty), old names gone');
  ok(home.includes('/avatars-new.webp?v=52-names') && !home.includes('/avatars-movie.webp')
     && !home.includes('/avatars-classics.webp') && !home.includes('/avatars-extra.webp')
     && home.includes('charSpriteStyle') && home.includes('av-sprite'),
     'new avatar sprite sheet wired, old sheets gone');
  ok(home.includes('class="cname"') && home.includes('${c.name?`<span class="cname">${esc(c.name)}</span>`:\'\'}')
     && home.includes('Character grid: named labels v14')
     && !home.includes('.charbtn .cname{display:none!important}')
     && home.includes("esc(c.name)+' choose cheyyu'")
     && home.includes('peru nee thanne idu')
     && home.includes('if(c && c.name) joinDraft.name=c.name;')
     && home.includes("joinDraft.name=''; // PLAYER avatar: player must enter own name")
     && home.includes('Peru ulla avatar choose cheythaal aa peru fill aavum, edit-um cheyyam')
     && home.includes('.chargrid .charbtn .av{display:flex;width:min(100%,132px);height:auto;')
     && home.includes('body[data-phase="home"] .charbtn .av{width:100%;height:auto;')
     && home.includes('id="joinName"') && home.includes('NINTE PERU *')
     && home.includes('character-inu nee idunna peru')
     && home.includes('title="${esc(name)}"'),
     'character grid: named label under photo + click fills editable name, PLAYER no label own name');
  ok(home.includes('Lobby redesign v15')
     && home.includes('grid-template-columns:minmax(0,.82fr) minmax(0,1.35fr)')
     && home.includes('.wrap.phase-lobby .lobbygrid .gamecards{flex:1 1 auto;min-height:0;')
     && home.includes('.wrap.phase-lobby .lobbygrid .gamecard:nth-child(-n+2){grid-column:span 3}')
     && home.includes('.wrap.phase-lobby .lobbygrid .gamecard:nth-child(n+3){grid-column:span 2}')
     && home.includes('linear-gradient(140deg,#7c3aed,#e91e63)')
     && home.includes('linear-gradient(140deg,#f59e0b,#f97316 60%,#e11d48)')
     && home.includes('linear-gradient(140deg,#0d9488,#2563eb)'),
     'lobby v15: big colourful game cards fill TV screen, vibrant light cinema theme');
  ok(home.includes('Avatar sprite fix v13')
     && home.includes('.av-sprite{aspect-ratio:1/1;background-origin:border-box;')
     && home.includes('body[data-phase="home"] .chargrid .charbtn .av{flex:none;')
     && home.includes("img:'/avatars-new.webp?v=52-names',cols:5,rows:11"),
     'avatar sprite v13: versioned sheet URL (no stale-sheet split faces), square-locked circles');
  ok(home.includes("url('/kerala-bg.webp')")
     && home.includes('body[data-phase="home"]::before')
     && home.includes('body[data-phase="home"] .bgart{display:none}')
     && home.includes('rel="preload" as="image" href="/kerala-bg.webp"'),
     'Kerala movie theme background on main/home screen only, quotes hidden there');
  for (const img of ['avatars-new.webp','kerala-bg.webp']) {
    const r = await fetch(BASE + '/' + img);
    const buf = Buffer.from(await r.arrayBuffer());
    ok(r.status === 200 && (r.headers.get('content-type')||'').includes('image/webp')
       && buf.length > 30000 && buf.toString('ascii',0,4) === 'RIFF',
       img + ' served 200 image/webp (' + buf.length + ' bytes)');
  }


  // ---- QR deep-link join (?code=XXXX) ----
  const deepHome = await (await fetch(BASE + '/?code=' + code)).text();
  ok(deepHome === home, 'deep-link URL serves the game page');
  ok(home.includes("new URLSearchParams(location.search)") && home.includes("deepParams.has('code')"),
     'client parses ?code= deep link');
  ok(home.includes('deepJoinPending') && home.includes('codeLocked') && home.includes('readonly'),
     'deep link: join-only form with locked room code');
  ok(home.includes('roomlock"><input id="joinCode"') && home.includes('Party-yil keru!')
     && home.includes('Join cheyyu — TV-yil keru'),
     'deep link: Room display + avatar details + Join');
  ok(home.includes('TV-yil nee keri!'), 'join success waiting screen copy present');
  ok(home.includes('id="joinName"') && home.includes('NINTE PERU *')
     && home.includes('Koottukar entha vilikkunne?'),
     'nickname input present and required');
  ok(!home.includes('id="selfieName"') && home.includes('Photo optional'),
     'selfie/photo upload optional, no separate selfie name');
  ok(home.includes("JOIN_URL_BASE = 'https://keri-vaada-makkale.alnebin-4f2.workers.dev/'")
     && home.includes("qrSvg(JOIN_URL_BASE+'?code='+encodeURIComponent(code))")
     && home.includes('qrSvgForCode(state.code)'),
     'lobby QR encodes per-room ?code= deep link');
  ok(!home.includes('QR_SVG'), 'static QR replaced by dynamic generator');
  ok(home.includes('friendlyJoinError') && home.includes('Ee room kittiyilla bhai'),
     'invalid/expired code shows Manglish error and unlocks code');

  // QR generator: extract pure functions and fully decode a sample code
  const qrSrc = home.slice(home.indexOf('// QR-GEN-START'), home.indexOf('// QR-GEN-END'));
  const { qrMatrix, qrSvg } = new Function(qrSrc + '; return {qrMatrix, qrSvg};')();
  const sampleUrl = 'https://keri-vaada-makkale.alnebin-4f2.workers.dev/?code=MYVX';
  const qm = qrMatrix(sampleUrl);
  ok(qm.length === 33 && qm.every(r => r.length === 33), 'QR matrix is 33x33 (version 4)');
  const finderOk = (cx, cy) => qm[cy][cx] && qm[cy-3][cx-3] && !qm[cy-2][cx-2] && qm[cy][cx-3];
  ok(finderOk(3,3) && finderOk(29,3) && finderOk(3,29), 'QR finder patterns present');
  ok(qm[25][8] === true, 'QR dark module set');
  const svg = qrSvg(sampleUrl);
  ok(svg.startsWith('<svg viewBox="-4 -4 41 41"') && svg.includes('<path d="M'),
     'QR SVG with quiet zone generated');
  ok(svg.includes('fill="#000000"') && svg.includes('fill:#000000')
     && svg.includes('fill="#ffffff"') && svg.includes('fill:#ffffff')
     && svg.includes('forced-color-adjust:none') && svg.includes('color-scheme:light')
     && !svg.includes('#0d0f1a') && !svg.includes('currentColor'),
     'QR modules pure black on white, forced-color opt-out (TV force-dark safe)');
  ok(home.includes('QR visibility fix')
     && home.includes('.qrbox{background:#ffffff!important;color-scheme:light;forced-color-adjust:none}')
     && home.includes('.qrbox svg path{fill:#000000!important;forced-color-adjust:none}')
     && home.includes('.wrap.phase-lobby .qrbox svg{width:clamp(104px,17vh,150px)}'),
     'QR container light-pinned with scannable TV size');
  ok(home.includes('Punishment separate screen')
     && home.includes("state.phase==='finished' && state.punishmentOpen")
     && home.includes('class="card punishscreen ${punishScreenClass()}"')
     && home.includes('.punishscreen .restartwrap{position:static!important')
     && home.includes('.punishscreen .tdcard{aspect-ratio:auto;min-height:150px'),
     'punishment full separate screen, restart below cards no overlap');
  ok(home.includes('function stateSig(st)')
     && home.includes("'_fetchedAt','serverNow','lastSeen'")
     && home.includes('const sig = stateSig(state);')
     && home.includes('lastTdRevealKey')
     && home.includes("const tdFlip = mode==='truthdare' && tdKey!==lastTdRevealKey;"),
     'render-skip strips volatile poll fields, truth flip once only');
  ok(!home.includes("if(!['finished','imp-finished'].includes(state.phase)) lastPunishSpins=0")
     && home.includes('if(spins<lastPunishSpins) lastPunishSpins=spins;')
     && home.includes('function stopPunishmentWheel(targetDeg)')
     && home.includes("wheelStopTimer=setTimeout(()=>{ stopPunishmentWheel(targetDeg); sfx.correct(); },4700);")
     && home.includes('.wheel.wheelstopped{transition:none!important}'),
     'wheel spin guard: no phase reset (mini-finished infinite spin), fallback force-stop');
  // Functional: simulate 1s polls in mini-finished — the
  // wheel must spin exactly once, stop at ~4.7s, task + Adutha aal ready.
  {
    const mkEl = () => { const classes=new Set();
      return { style:{}, classList:{ add:c=>classes.add(c), remove:c=>classes.delete(c),
        contains:c=>classes.has(c) } }; };
    const wheelEl=mkEl(), cardEl=mkEl(), nextEl=mkEl(), timers=[];
    const fxSrc = home.slice(home.indexOf('let prevScores'),
                             home.indexOf('// Render-skip signature'));
    const fx = new Function('$','sfx','confetti','showAwardPops','syncBackgroundMusic',
      'resetPunishmentClip','playStartLine','requestAnimationFrame',
      'setTimeout','clearTimeout','setInterval','clearInterval',
      'let state=null;' + fxSrc
      + '; return {effects, setState:st=>{state=st},'
      + ' get wheelDeg(){return wheelDeg}, get lastPunishSpins(){return lastPunishSpins}};')(
      sel => sel==='#punishWheel' ? wheelEl : sel==='.punishcard' ? cardEl
           : sel==='#punishNextBtn' ? nextEl : null,
      { tick(){}, correct(){}, fanfare(){}, win(){}, suspense(){}, clueDing(){},
        superRound(){}, stealAlarm(){}, cheer(){}, passSad(){}, buzzer(){},
        heartbeat(){}, revealCaught(){}, revealEscaped(){}, guessGood(){}, guessBad(){} },
      ()=>{}, ()=>{}, ()=>{}, ()=>{}, ()=>{}, fn=>fn(),
      (fn,ms)=>{ timers.push({fn,ms}); return timers.length; }, ()=>{},
      ()=>1, ()=>{});
    fx.setState({ phase:'mini-finished', punishment:{ mode:'wheel', totalSpins:1 } });
    fx.effects();
    const degAfterSpin = fx.wheelDeg;
    ok(degAfterSpin>=1800 && wheelEl.style.transform==='rotate('+degAfterSpin+'deg)'
       && wheelEl.classList.contains('wheelspinning'),
       'mini-finished wheel spins once to target angle');
    for(let i=0;i<5;i++) fx.effects(); // 1s polls, unchanged state
    ok(fx.wheelDeg===degAfterSpin && fx.lastPunishSpins===1
       && timers.filter(t=>t.ms===4700).length===1,
       'polls do not restart wheel spin (no infinite karakkam)');
    timers.find(t=>t.ms===4700).fn(); // fallback force-stop fires
    ok(wheelEl.classList.contains('wheelstopped')
       && !wheelEl.classList.contains('wheelspinning')
       && wheelEl.style.transition==='none'
       && wheelEl.style.transform==='rotate('+degAfterSpin+'deg)'
       && cardEl.classList.contains('punishrevealed')
       && nextEl.classList.contains('punishready'),
       'wheel force-stops ~4.7s, task card + Adutha aal ready');
    fx.setState({ phase:'mini-finished', punishment:{ mode:'wheel', totalSpins:2 } });
    fx.effects();
    ok(fx.wheelDeg>degAfterSpin && timers.filter(t=>t.ms===4700).length===2,
       'next player spin animates again');
    fx.setState({ phase:'lobby', punishment:null });
    fx.effects();
    fx.setState({ phase:'mini-finished', punishment:{ mode:'wheel', totalSpins:1 } });
    fx.effects();
    ok(fx.lastPunishSpins===1 && timers.filter(t=>t.ms===4700).length===3,
       'restart re-arms wheel spin count');
  }
  ok(home.includes("get('test')==='punishment'")
     && home.includes('function renderTestPunishment()')
     && home.includes('href="/?test=punishment"')
     && home.includes('if(testPunishment || !me || deepJoinPending) return;')
     && home.includes("if(testPunishment){ location.replace('/'); return; }"),
     'punishment test screen URL, home link, no server polling, safe leave');
  // Run the dummy punishment flow locally with render/effects stubbed.
  const testSrc = home.slice(home.indexOf('// ---- Punishment test screen'),
                             home.indexOf('async function hostAction'));
  const tp = new Function(
    'let state=null, me=null, wheelDeg=0, lastPunishSpins=0, lastTdRevealKey="", prevPhase="", lastSig="";'
    + 'const render=()=>{}, effects=()=>{}, stateSig=st=>JSON.stringify(st);'
    + testSrc
    + '; return {renderTestPunishment, testPunishmentAction, TEST_PUNISHMENTS, TEST_TRUTH_DARE, get state(){return state}};')();
  tp.renderTestPunishment();
  ok(tp.state.phase==='finished' && tp.state.punishmentOpen && tp.state.punishmentReady
     && tp.state.punishment.step===1
     && tp.state.punishment.queue.map(q=>q.name).join(',')==='Malar,Nebin',
     'test screen dummy losers queue at step 1');
  tp.testPunishmentAction('punishmentSelect',{mode:'wheel'});
  ok(tp.state.punishment.step===2, 'test screen mode -> genre step');
  tp.testPunishmentAction('punishmentSelect',{genre:'funny'});
  tp.testPunishmentAction('punishmentSpin');
  ok(tp.state.punishment.step===3 && tp.state.punishment.results.length===1
     && tp.TEST_PUNISHMENTS.includes(tp.state.punishment.results[0].task),
     'test screen wheel spin gives funny task');
  tp.testPunishmentAction('punishmentNext');
  ok(tp.state.punishment.currentIndex===1, 'test screen Adutha aal advances queue');
  tp.testPunishmentAction('punishmentSpin');
  tp.testPunishmentAction('punishmentNext');
  ok(tp.state.punishment.done===true && tp.state.punishment.results.filter(Boolean).length===2,
     'test screen both dummy players punished, done');
  tp.testPunishmentAction('restart');
  ok(tp.state.punishment.step===1 && tp.state.punishment.results.length===0,
     'test screen restart resets to step 1');
  tp.testPunishmentAction('punishmentSelect',{mode:'truthdare'});
  tp.testPunishmentAction('punishmentSelect',{genre:'naughty'});
  tp.testPunishmentAction('punishmentSpin',{kind:'truth'});
  ok(tp.state.punishment.results[0].kind==='truth'
     && tp.TEST_TRUTH_DARE.truth.naughty.includes(tp.state.punishment.results[0].task),
     'test screen truth card draws naughty truth');
  ok(JSON.stringify(qrMatrix(sampleUrl)) !== JSON.stringify(qrMatrix(sampleUrl.replace('MYVX','ABCD'))),
     'different room codes produce different QR matrices');
  // Decode: read format bits -> mask, unmask, zigzag-read codewords,
  // deinterleave 2 blocks, parse byte-mode payload, check RS syndromes.
  const fmtCoords = [[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],
                     [5,8],[4,8],[3,8],[2,8],[1,8],[0,8]];
  let fmtBits = 0;
  fmtCoords.forEach(([x,y],i)=>{ if(qm[y][x]) fmtBits |= (1<<i); });
  const fmtData = (fmtBits ^ 0x5412) >>> 10;
  ok((fmtData >>> 3) === 0, 'QR format EC level is M');
  const mask = fmtData & 7;
  const maskBit = (x,y) => [
    (x+y)%2===0, y%2===0, x%3===0, (x+y)%3===0,
    (Math.floor(y/2)+Math.floor(x/3))%2===0,
    (x*y)%2+(x*y)%3===0, ((x*y)%2+(x*y)%3)%2===0,
    ((x+y)%2+(x*y)%3)%2===0][mask];
  const fn = Array.from({length:33},()=>Array(33).fill(false));
  for(let i=0;i<33;i++){ fn[6][i]=true; fn[i][6]=true; }
  const markFinder=(cx,cy)=>{ for(let dy=-4;dy<=4;dy++) for(let dx=-4;dx<=4;dx++){
    const x=cx+dx,y=cy+dy; if(x>=0&&x<33&&y>=0&&y<33) fn[y][x]=true; } };
  markFinder(3,3); markFinder(29,3); markFinder(3,29);
  for(let dy=-2;dy<=2;dy++) for(let dx=-2;dx<=2;dx++) fn[26+dy][26+dx]=true;
  for(let i=0;i<9;i++){ fn[8][i]=true; fn[i][8]=true; }
  for(let i=0;i<8;i++){ fn[8][32-i]=true; fn[32-i][8]=true; }
  const readBits=[];
  for(let right=32;right>=1;right-=2){
    if(right===6) right=5;
    const upward=((right+1)&2)===0;
    for(let vert=0;vert<33;vert++) for(let j=0;j<2;j++){
      const x=right-j, y=upward?32-vert:vert;
      if(!fn[y][x]) readBits.push(qm[y][x] ^ maskBit(x,y) ? 1 : 0);
    }
  }
  ok(readBits.length===807 && readBits.slice(800).every(b=>b===0),
     'QR data bits + 7 remainder bits read back');
  const cw=[];
  for(let i=0;i<800;i+=8) cw.push(parseInt(readBits.slice(i,i+8).join(''),2));
  const qblocks=[0,1].map(j=>Array.from({length:32},(_,i)=>cw[i*2+j]));
  const qeccs=[0,1].map(j=>Array.from({length:18},(_,i)=>cw[64+i*2+j]));
  const dataBits=(qblocks[0].concat(qblocks[1])).map(b=>b.toString(2).padStart(8,'0')).join('');
  const payloadLen=parseInt(dataBits.slice(4,12),2);
  let payload='';
  for(let i=0;i<payloadLen;i++)
    payload+=String.fromCharCode(parseInt(dataBits.slice(12+i*8,20+i*8),2));
  ok(dataBits.slice(0,4)==='0100' && payload===sampleUrl,
     'QR decodes to deep-link URL: ' + payload);
  const gexp=new Array(512), glog=new Array(256); let gx=1;
  for(let i=0;i<255;i++){ gexp[i]=gx; glog[gx]=i; gx<<=1; if(gx&256) gx^=0x11d; }
  for(let i=255;i<512;i++) gexp[i]=gexp[i-255];
  const gmul=(a,b)=>a&&b?gexp[glog[a]+glog[b]]:0;
  let syndOk=true;
  qblocks.forEach((block,bi)=>{
    const msg=block.concat(qeccs[bi]);
    for(let i=0;i<18;i++){
      let y=0; for(const c of msg) y=gmul(y,gexp[i])^c;
      if(y!==0) syndOk=false;
    }
  });
  ok(syndOk, 'QR Reed-Solomon syndromes all zero (both blocks)');


  // ---- Kallan Kappalil Thanne (second inbuilt game) ----
  const impWords = require('./imposter-words');
  const impPairs = Object.values(impWords).flat();
  ok(impPairs.length >= 192 && Object.keys(impWords).length === 8
     && ['dialogue','paattu','sthalam'].every(k=>impWords[k].length>=24),
     'imposter word pairs 192+ across 8 categories incl Dialogue/Paattu/Sthalam (' + impPairs.length + ')');
  ok(home.includes("['dialogue','Dialogue']") && home.includes("['paattu','Paattu']")
     && home.includes("['sthalam','Sthalam']") && home.includes('6+ per, 8+ best'),
     'new categories + double imposter (6+, 8+ best) in lobby UI');
  ok(['suspense','clueDing','heartbeat','voteTap','drumroll','revealCaught','revealEscaped',
      'guessGood','guessBad','fanfare','cheer','passSad','stealAlarm','superRound']
      .every(k=>home.includes(k+'('))
     && home.includes("on('#leaveBtn'") && home.includes('isLeaveTarget')
     && home.includes("document.addEventListener('pointerup'")
     && home.includes("document.activeElement.id==='leaveBtn'")
     && home.includes('.topbar{z-index:80}') && home.includes('focusId')
     && home.includes("location.replace('/?home=1')") && home.includes('forceHome')
     && home.includes('syncSpyMusic') && home.includes('original light spy groove')
     && home.includes("me.role==='host'") && home.includes('lastClueKey'),
     'SFX + spy loop + TV Kadakk Purathu leave/focus guards');
  ok(home.includes('TV one-screen v5')
     && home.includes('.wrap.phase-home #hostBtn{margin-top:auto;position:sticky;bottom:0')
     && home.includes('.wrap.phase-lobby .lobbyactions{margin-top:auto;position:sticky;bottom:0')
     && home.includes('.wrap.phase-lobby .lobbygrid .gamecard .gc-art{height:clamp(22px,4vh,30px)}')
     && home.includes('.wrap.phase-acting .actions')
     && home.includes('.impnextbtn,#miniNextBtn')
     && home.includes('.restartwrap{margin-top:auto;position:sticky;bottom:0'),
     'TV one-screen v5: home/lobby/charades/imposter/mini/winner fit, buttons sticky bottom');
  ok(home.includes('Full UI audit v6') && home.includes('only light')
     && home.includes('forced-color-adjust:none') && home.includes('prefers-reduced-motion')
     && home.includes('focusKey') && home.includes('clueVal')
     && home.includes("'mini-clue','mini-question','mini-reveal'")
     && home.includes('jayichu!') && home.includes('miniopt static'),
     'UI audit v6: force-dark, focus/input preserve, countdowns, winner pill, sticky phone actions');
  ok(home.includes('Punishment TV fit v8')
     && home.includes('.punishscreen .impwords{display:flex;flex-wrap:wrap')
     && home.includes('.punishscreen .tdcard{min-height:clamp(72px,15vh,118px)')
     && home.includes('.punishscreen .restartwrap{position:static;margin-top:auto')
     && home.includes('.punishscreen #restartBtn{min-height:40px;max-width:400px')
     && home.includes('.phase-imp-finished .impwrap,.phase-mini-finished .miniwrap'),
     'Punishment TV fit v8: winner/words compact, Truth-Dare/wheel visible, Veendum small bottom, no scroll');
  ok(home.includes('Punishment overlap v10')
     && home.includes('function punishmentDone()')
     && home.includes('<div class="loserspill">${winnerNamesHtml(im.scores||[])}</div>${impScoreList(true)}')
     && home.includes('punishmentDone()?impWordsHtml(im)')
     && home.includes('<div class="loserspill">${winnerNamesHtml(m.scores||[])}</div>${miniScoreList(true)}')
     && home.includes('<div class="loserspill">${winnerNamesHtml(w.scores||[])}</div>${whScoreList(true)}')
     && home.includes('Final scoreboard punishment kazhiyum vare hide cheyyaruthu')
     && (home.match(/punishRestartHtml\(isHost\)/g)||[]).length===5
     && home.includes('.punishscreen .restartwrap{position:static!important;bottom:auto!important')
     && home.includes('.phase-imp-finished .turnline,.phase-mini-finished .turnline{display:none!important}')
     && home.includes('.punishscreen .wheelstage{width:min(300px,38vh,34vw)'),
     'Punishment overlap v10: final scoreboard first ella finished phase, restart only after done, never sticky');
  ok(impPairs.every(([a,b]) => a && b && a !== b), 'every imposter pair has a different similar word');
  ok(home.includes('Abhinaya Samrat') && home.includes('Kallan Kappalil Thanne') && !home.includes('Mallu Imposter')
     && home.includes('<title>Keri Vaada Makkale</title>') && home.includes('KERI VAADA')
     && home.includes('data-homegame') && home.includes('data-game')
     && home.includes('Clue paranjhu') && home.includes('data-impvote') && home.includes('data-impguess'),
     'Abhinaya Samrat + Kallan Kappalil Thanne cards (main title kept) + clue/vote/guess UI present');
  ok(home.includes('gameCardsHtml') && home.includes('class="gamecards"')
     && home.includes('gamecard ${cls}') && home.includes('gc-check')
     && home.includes("url('/kerala-bg.webp') center 32%/cover")
     && home.includes('4+ kalikkar · 2-4 team') && home.includes('clue paranjhu pidikku'),
     'game cards picker: illustrated cards, players needed, selected ring/check');
  ok(/\.seg\{display:grid;grid-template-columns:repeat\(auto-fit,minmax\(92px,1fr\)\)/.test(home)
     && home.includes('.chip{min-width:0;white-space:normal')
     && /@media \(max-width:720px\)\{[^}]*\.gamecards\{grid-template-columns:minmax\(0,1fr\)\}/.test(home),
     'segmented controls wrap as grid (no pill overflow); game cards stack on phone');
  ok(home.includes('Main page big game cards v11')
     && home.includes('.wrap.phase-home .hostcard .gamecards{\n  grid-template-columns:repeat(6,minmax(0,1fr))')
     && home.includes('.wrap.phase-home .hostcard .gamecard:nth-child(-n+2){grid-column:span 3}')
     && home.includes('.wrap.phase-home .hostcard .gamecard:nth-child(n+3){grid-column:span 2}')
     && home.includes('grid-auto-rows:minmax(0,1fr)')
     && home.includes('.wrap.phase-home:not(.phase-deepjoin){\n    height:100dvh;max-height:100dvh;overflow:hidden}')
     && home.includes('min-height:clamp(156px,20dvh,196px)')
     && home.includes('.wrap.phase-home .hostcard .gamecard:nth-child(5){grid-column:span 2}'),
     'main page big game cards v11: 5 games fill TV one screen (2 big + 3 wide), tall phone cards');

  const impCreated = await api('/api/create', { gameType: 'imposter' });
  const impCode = impCreated.json.code, impHost = impCreated.json.hostToken;
  const impPlayers = [];
  for (const nm of ['ImpA','ImpB','ImpC','ImpD','ImpE']) {
    const j = await api('/api/join', { code: impCode, name: nm });
    impPlayers.push({ name: nm, id: j.json.playerId });
  }
  let impSt = (await api('/api/host', { code: impCode, hostToken: impHost, action: 'settings',
    gameType: 'imposter', impCategory: 'food', impRounds: 3, impCount: 1 })).json;
  ok(impSt.gameType === 'imposter' && impSt.imposter.category === 'food' && impSt.imposter.rounds === 3,
     'imposter settings synced (food, 3 rounds)');
  impSt = (await api('/api/host', { code: impCode, hostToken: impHost, action: 'start' })).json;
  ok(impSt.imposter.clueSec === 30 && impSt.deadline > impSt.serverNow + 25000
     && impSt.deadline <= impSt.serverNow + 30000,
     'clue phase 30 sec deadline for current person');
  const firstClue = impPlayers.find(pl => pl.id === impSt.imposter.currentClueId);
  ok(!!firstClue && impSt.commentary.includes(firstClue.name + ' clue parayu'),
     'commentary names current clue person: ' + impSt.commentary);
  ok(home.includes('impcluestage') && home.includes("avatarHtml(cur,'av-xl')")
     && home.includes('clue parayu!') && home.includes('Ninte chance! Clue parayu!')
     && home.includes("'imp-clue','imp-guess'") && !home.includes('timer illa'),
     'client big centre avatar + name + 30s countdown for clue turn');
  ok(impSt.phase === 'imp-clue' && impSt.imposter.round === 1 && impSt.imposter.clueRound === 1 && impSt.imposter.clueRounds === 3,
     'imposter game started, word 1 clue round 1/3');
  ok(home.includes('Clue round') && home.includes('Ethra word?') && home.includes('Kalicha words'),
     'client shows Word + Clue round 1/3 and kalicha words list');
  ok(home.includes('impVoteBreakdown') && home.includes('Aaru aarkku vote cheythu')
     && home.includes('✓ Sheri +5') && home.includes('Oru correct vote mathi'),
     'client vote breakdown voter->target + one-correct-vote rule text');
  ok(home.includes('impVoteStatus') && home.includes('Voting status')
     && home.includes('Vote cheythu ✅') && home.includes('Waiting ⏳')
     && home.includes('h+=impVoteStatus(im);'),
     'client real-time voting status list (who voted / waiting) on TV + phones');
  ok(impSt.imposter.myWord === null, 'TV/host has NO imposter word');
  const impViews = [];
  for (const pl of impPlayers)
    impViews.push({ pl, st: (await api('/api/state', { code: impCode, playerId: pl.id })).json });
  const imposterView = impViews.find(v => v.st.imposter.isImposter);
  const normalViews = impViews.filter(v => !v.st.imposter.isImposter);
  ok(!!imposterView && normalViews.length === 4, 'exactly 1 imposter among 5');
  const secretWord = normalViews[0].st.imposter.myWord;
  ok(normalViews.every(v => v.st.imposter.myWord === secretWord), 'all normal players same secret word: ' + secretWord);
  ok(imposterView.st.imposter.myWord && imposterView.st.imposter.myWord !== secretWord,
     'imposter gets similar word: ' + imposterView.st.imposter.myWord);
  ok(impWords.food.some(([a,b]) => a === secretWord && b === imposterView.st.imposter.myWord),
     'similar word is the paired word for the secret');
  ok(!JSON.stringify(impSt).includes(secretWord) && !JSON.stringify(impSt).includes(imposterView.st.imposter.myWord),
     'both words absent from TV/host payload');
  for (const v of normalViews)
    ok(!JSON.stringify(v.st).includes(imposterView.st.imposter.myWord),
       'similar word absent from normal player ' + v.pl.name + ' payload');
  ok(!JSON.stringify(imposterView.st).includes(secretWord),
     'secret word absent from imposter payload');

  // Same word goes 3 clue rounds (everyone clues each round), then discussion
  for (let cr = 1; cr <= 3; cr++) {
    ok(impSt.phase === 'imp-clue' && impSt.imposter.clueRound === cr && impSt.imposter.round === 1,
       'word 1 clue round ' + cr + '/3');
    const seen = new Set();
    for (let i = 0; i < 5; i++) {
      const cur = impSt.imposter.currentClueId;
      seen.add(cur);
      impSt = (await api('/api/act', { code: impCode, playerId: cur, action: 'impClueDone' })).json;
      if (cr === 1 && i === 0)
        ok(impSt.phase === 'imp-clue' && impSt.imposter.currentClueId !== cur
           && impSt.deadline > impSt.serverNow + 25000,
           'clue done -> next person with fresh 30 sec');
    }
    ok(seen.size === 5, 'clue round ' + cr + ': all 5 players clued');
    if (cr < 3) {
      const v = (await api('/api/state', { code: impCode, playerId: normalViews[0].pl.id })).json;
      ok(v.imposter.myWord === secretWord && v.imposter.history.length === 0,
         'clue round ' + (cr + 1) + ': same secret word, history still hidden');
    }
  }
  ok(impSt.phase === 'imp-vote' && impSt.deadline === null, '3 clue rounds done -> straight voting, no discussion phase');
  // Everyone votes the imposter; imposter votes a normal player
  for (const v of normalViews)
    impSt = (await api('/api/act', { code: impCode, playerId: v.pl.id, action: 'impVote', targetId: imposterView.pl.id })).json;
  ok(impSt.phase === 'imp-vote' && impSt.imposter.votedIds.length === 4, 'votes hidden till all voted (still voting)');
  ok(impSt.imposter.reveal === null, 'no reveal before all votes in');
  // Real-time voting status: who voted / waiting live, targets hidden.
  const hostVoteSt = (await api('/api/state', { code: impCode, hostToken: impHost })).json;
  const waitVoteSt = (await api('/api/state', { code: impCode, playerId: imposterView.pl.id })).json;
  ok(hostVoteSt.imposter.votedCount === 4
     && JSON.stringify([...hostVoteSt.imposter.votedIds].sort()) === JSON.stringify(normalViews.map(v=>v.pl.id).sort())
     && JSON.stringify(hostVoteSt.imposter.waitingIds) === JSON.stringify([imposterView.pl.id]),
     'voting status: 4 voted, imposter waiting (host/TV view)');
  ok(waitVoteSt.imposter.votedCount === 4 && waitVoteSt.imposter.myVote === null
     && JSON.stringify(waitVoteSt.imposter.waitingIds) === JSON.stringify([imposterView.pl.id]),
     'voting status same on waiting player phone');
  ok(!('votes' in hostVoteSt.imposter) && !('votes' in waitVoteSt.imposter)
     && hostVoteSt.imposter.myVote === null && hostVoteSt.imposter.reveal === null,
     'vote targets hidden until reveal (no votes map in payload)');
  impSt = (await api('/api/act', { code: impCode, playerId: imposterView.pl.id, action: 'impVote', targetId: normalViews[0].pl.id })).json;
  ok(impSt.phase === 'imp-guess', 'imposter caught -> guess chance');
  const guessView = (await api('/api/state', { code: impCode, playerId: imposterView.pl.id })).json;
  ok(Array.isArray(guessView.imposter.guessOptions) && guessView.imposter.guessOptions.length === 4
     && guessView.imposter.guessOptions.includes(secretWord), 'imposter guess options: 4 incl secret');
  const normalGuessView = (await api('/api/state', { code: impCode, playerId: normalViews[0].pl.id })).json;
  ok(normalGuessView.imposter.guessOptions === null, 'guess options only for caught imposter');
  impSt = (await api('/api/act', { code: impCode, playerId: imposterView.pl.id, action: 'impGuess', word: secretWord })).json;
  ok(impSt.phase === 'imp-reveal' && impSt.imposter.guessResult.correct === true, 'imposter guessed word +5');
  ok(impSt.imposter.reveal.secretWord === secretWord && impSt.imposter.reveal.caughtIds.includes(imposterView.pl.id),
     'reveal shows imposter + words');
  ok(impSt.imposter.history.length === 1 && impSt.imposter.history[0].secretWord === secretWord,
     'reveal history lists word 1');
  const scoreOf = id => impSt.imposter.scores.find(x => x.playerId === id).score;
  ok(normalViews.every(v => scoreOf(v.pl.id) === 5), 'correct voters +5 each');
  ok(scoreOf(imposterView.pl.id) === 5, 'caught imposter guess +5');
  ok(impSt.imposter.scores.length === 5
     && impSt.imposter.scores.every(x=>x.score===5 && x.rank===1),
     'score card: Kallan tie all rank 1 (not 1,2,3...)');

  // Round 2: only ONE correct vote (majority wrong) still catches imposter.
  // Round 3: zero correct votes, imposter escapes (+10), then finish.
  for (let round = 2; round <= 3; round++) {
    impSt = (await api('/api/host', { code: impCode, hostToken: impHost, action: 'impNext' })).json;
    ok(impSt.phase === 'imp-clue' && impSt.imposter.round === round, 'imposter round ' + round + ' started');
    const views2 = [];
    for (const pl of impPlayers)
      views2.push({ pl, st: (await api('/api/state', { code: impCode, playerId: pl.id })).json });
    const imp2 = views2.find(v => v.st.imposter.isImposter);
    const norm2 = views2.filter(v => !v.st.imposter.isImposter);
    // Host skip advances one clue round at a time: 3 skips -> discussion
    impSt = (await api('/api/host', { code: impCode, hostToken: impHost, action: 'impDiscuss' })).json;
    ok(impSt.phase === 'imp-clue' && impSt.imposter.clueRound === 2, 'word ' + round + ' host skip -> clue round 2/3');
    impSt = (await api('/api/host', { code: impCode, hostToken: impHost, action: 'impDiscuss' })).json;
    ok(impSt.phase === 'imp-clue' && impSt.imposter.clueRound === 3, 'word ' + round + ' host skip -> clue round 3/3');
    impSt = (await api('/api/host', { code: impCode, hostToken: impHost, action: 'impDiscuss' })).json;
    ok(impSt.phase === 'imp-vote' && impSt.deadline === null, 'word ' + round + ' 3 clue rounds -> straight voting');
    if (round === 2) {
      // Majority votes a normal player; exactly one normal finds the imposter.
      for (const v of views2) {
        let target;
        if (v.pl.id === norm2[0].pl.id) target = imp2.pl.id;            // the 1 correct vote
        else if (v.pl.id === norm2[1].pl.id) target = norm2[2].pl.id;   // wrong
        else target = norm2[1].pl.id;                                   // wrong (incl imposter)
        impSt = (await api('/api/act', { code: impCode, playerId: v.pl.id, action: 'impVote', targetId: target })).json;
      }
      ok(impSt.phase === 'imp-guess' && impSt.imposter.reveal.caughtIds.includes(imp2.pl.id),
         'round 2: 1 correct vote catches imposter despite wrong majority');
      ok(JSON.stringify(impSt.imposter.reveal.correctVoterIds) === JSON.stringify([norm2[0].pl.id])
         && impSt.imposter.reveal.points[norm2[0].pl.id] === 5
         && norm2.slice(1).every(v => !impSt.imposter.reveal.points[v.pl.id]),
         'round 2: only the correct voter gets +5');
      ok(impSt.imposter.reveal.votes[norm2[0].pl.id] === imp2.pl.id
         && Object.keys(impSt.imposter.reveal.votes).length === 5,
         'round 2: reveal vote breakdown voter->target for everyone');
      const secret2 = norm2[0].st.imposter.myWord;
      impSt = (await api('/api/act', { code: impCode, playerId: imp2.pl.id, action: 'impGuess', word: 'thetti-word' })).json;
      ok(impSt.phase === 'imp-reveal' && impSt.imposter.guessResult.correct === false
         && impSt.imposter.reveal.secretWord === secret2,
         'round 2: caught imposter got word-guess chance');
    } else {
      // All vote one normal player (wrong), imposter joins in: zero correct.
      for (const v of views2) {
        const target = v.pl.id === norm2[0].pl.id ? norm2[1].pl.id : norm2[0].pl.id;
        impSt = (await api('/api/act', { code: impCode, playerId: v.pl.id, action: 'impVote', targetId: target })).json;
      }
      ok(impSt.phase === 'imp-reveal' && impSt.imposter.reveal.caughtIds.length === 0
         && impSt.imposter.reveal.correctVoterIds.length === 0,
         'round ' + round + ' imposter escapes only with zero correct votes');
      ok(impSt.imposter.reveal.points[imp2.pl.id] === 10, 'escaped imposter +10');
    }
  }
  impSt = (await api('/api/host', { code: impCode, hostToken: impHost, action: 'impNext' })).json;
  ok(impSt.phase === 'imp-finished' && impSt.imposter.winners.length >= 1,
     'imposter finished after 3 words, winner: ' + impSt.imposter.winners.map(w=>w.name).join('+'));
  ok(impSt.imposter.scores.length === impPlayers.length
     && impSt.imposter.scores.every((x,i)=>i===0 || impSt.imposter.scores[i-1].score>=x.score)
     && impSt.imposter.scores.every(x=>x.rank===1+impSt.imposter.scores.filter(y=>y.score>x.score).length)
     && impSt.imposter.winners.length===impSt.imposter.scores.filter(x=>x.score===impSt.imposter.scores[0].score).length,
     'Kallan final score card: all players, sorted, tie ranks, all winners');
  ok(impSt.imposter.history.length === 3 && impSt.imposter.history.every((w,i) => w.round === i + 1 && w.secretWord && w.similarWord),
     'finished screen history reveals all 3 words: ' + impSt.imposter.history.map(w=>w.secretWord).join(', '));
  // Imposter punishment: lowest score queue, wheel/truth-dare reuse
  ok(impSt.punishment && impSt.punishment.step === 1 && impSt.punishment.queue.length >= 1
     && impSt.punishmentOpen && impSt.punishmentReady,
     'imposter punishment ready, lowest-score queue ' + impSt.punishment.queue.map(q=>q.name).join('+'));
  const lowScore = Math.min(...impSt.imposter.scores.map(x=>x.score));
  ok(impSt.punishment.queue.every(q =>
       impSt.imposter.scores.find(x=>x.playerId===q.playerId).score === lowScore),
     'punishment queue is exactly the lowest-score player(s)');
  impSt = (await api('/api/host', { code: impCode, hostToken: impHost, action: 'punishmentSelect', mode: 'wheel' })).json;
  ok(impSt.punishment.step === 2, 'imposter punishment step2 genre');
  impSt = (await api('/api/host', { code: impCode, hostToken: impHost, action: 'punishmentSelect', genre: 'funny' })).json;
  impSt = (await api('/api/host', { code: impCode, hostToken: impHost, action: 'punishmentSpin' })).json;
  ok(impSt.punishment.task && impSt.punishment.results.length === 1,
     'imposter punishment wheel task: ' + impSt.punishment.task);
  const firstPunished = impSt.punishment.queue[0];
  impSt = (await api('/api/act', { code: impCode, playerId: firstPunished.playerId, action: 'punishmentNext' })).json;
  ok(impSt.punishment.currentIndex === 1, 'imposter punishment Adutha aal by punished player');
  impSt = (await api('/api/host', { code: impCode, hostToken: impHost, action: 'restart' })).json;
  ok(impSt.phase === 'lobby' && impSt.gameType === 'imposter' && !impSt.punishment,
     'imposter restart back to lobby, game kept, punishment cleared');

  // Double imposter: 6+ allowed, exactly 2 imposters, same similar word
  const dbl = await api('/api/create', { gameType: 'imposter' });
  const dblCode = dbl.json.code, dblHost = dbl.json.hostToken, dblPlayers = [];
  for (const nm of ['D1','D2','D3','D4','D5']) {
    const j = await api('/api/join', { code: dblCode, name: nm });
    dblPlayers.push({ name: nm, id: j.json.playerId });
  }
  await api('/api/host', { code: dblCode, hostToken: dblHost, action: 'settings',
    gameType: 'imposter', impCategory: 'dialogue', impRounds: 3, impCount: 2 });
  const dblEarly = await api('/api/host', { code: dblCode, hostToken: dblHost, action: 'start' });
  ok(dblEarly.status === 400 && /6 kalikkar/.test(dblEarly.json.error||''),
     'double imposter blocked below 6 players');
  const j6 = await api('/api/join', { code: dblCode, name: 'D6' });
  dblPlayers.push({ name: 'D6', id: j6.json.playerId });
  let dblSt = (await api('/api/host', { code: dblCode, hostToken: dblHost, action: 'start' })).json;
  ok(dblSt.phase === 'imp-clue' && dblSt.imposter.category === 'dialogue'
     && dblSt.imposter.imposterCount === 2, 'double imposter started with 6, Dialogue category');
  const dblViews = [];
  for (const pl of dblPlayers)
    dblViews.push({ pl, st: (await api('/api/state', { code: dblCode, playerId: pl.id })).json });
  const dblImps = dblViews.filter(v=>v.st.imposter.isImposter);
  const dblNorm = dblViews.filter(v=>!v.st.imposter.isImposter);
  ok(dblImps.length === 2 && dblNorm.length === 4, 'exactly 2 imposters among 6');
  ok(dblImps[0].st.imposter.myWord === dblImps[1].st.imposter.myWord
     && dblNorm.every(v=>v.st.imposter.myWord === dblNorm[0].st.imposter.myWord)
     && dblImps[0].st.imposter.myWord !== dblNorm[0].st.imposter.myWord,
     'both imposters same similar word, normals same secret');
  ok(impWords.dialogue.some(([a,b])=>a===dblNorm[0].st.imposter.myWord && b===dblImps[0].st.imposter.myWord),
     'dialogue pair secret/similar matched');


  // ---- Three mini games E2E (Pazhamchollu/Reverse Paattu/Kallan Katha/Thallu Master deleted) ----
  ok(['Dialogue Master','Emoji Padam','Oru Vakkil']
     .every(n=>home.includes(n)), 'home game cards: all 3 mini games (5 games total)');
  ok(!home.includes('Pazhamchollu') && !home.includes('pazhamchollu'), 'Pazhamchollu deleted from home/lobby');
  ok(!['Reverse Paattu','Kallan Katha','Thallu Master','kallankatha',"'thallu'"].some(n=>home.includes(n)),
     'Reverse Paattu/Kallan Katha/Thallu Master deleted from home/lobby');
  const miniData = require('./mini-games');
  ok(miniData.dialogue.length === 60
     && new Set(miniData.dialogue.map(d=>d.q)).size === 60
     && miniData.dialogue.every(d=>d.options.length===4
        && new Set(d.options).size===4 && d.options[d.a] && /^".*"$/.test(d.q)),
     'Dialogue Master pool: 60 unique famous dialogues, 4 movie options each');
  // Functional deck test (server twin): shuffled deck kept across
  // restarts — no repeat within a game, next game disjoint from last,
  // including after the deck refills.
  {
    const fs = require('fs');
    const serverSrc = fs.readFileSync(__dirname + '/server.js', 'utf8');
    const deckSrc = serverSrc.slice(serverSrc.indexOf('function normalizeMini'),
                                    serverSrc.indexOf('function miniVoters'));
    const pool20 = Array.from({length:20}, (_,i)=>
      ({ q:'Q'+i, options:['A'+i,'B'+i,'C'+i,'D'+i], a:0 }));
    const deckApi = new Function('MINI_DATA','MINI_LABELS','impShuffle','pick',
      deckSrc + '; return {startMini, setupMiniRound};')(
      { dialogue:pool20 }, { dialogue:'Dialogue Master' },
      a=>{ const x=[...a]; for(let i=x.length-1;i>0;i--){
        const j=Math.floor(Math.random()*(i+1)); [x[i],x[j]]=[x[j],x[i]]; } return x; },
      a=>a[Math.floor(Math.random()*a.length)]);
    const room = { gameType:'dialogue', phase:'lobby',
      players:[{id:'p1'},{id:'p2'},{id:'p3'}],
      mini:{ rounds:10, scores:{}, used:[], votes:{}, round:0, actorIndex:0 } };
    const playSet = () => {
      deckApi.startMini(room);
      const qs=[room.mini.prompt];
      for(let i=1;i<10;i++){ deckApi.setupMiniRound(room); qs.push(room.mini.prompt); }
      return qs;
    };
    const set1=playSet(), set2=playSet(), set3=playSet(), set4=playSet();
    ok(new Set(set1).size===10 && new Set(set2).size===10
       && new Set(set3).size===10 && new Set(set4).size===10,
       'Dialogue deck: no repeat within any game (10 rounds x4)');
    ok(set2.every(q=>!set1.includes(q)) && set3.every(q=>!set2.includes(q))
       && set4.every(q=>!set3.includes(q)),
       'Dialogue deck: next game disjoint from previous set, refill included');
  }
  ok(home.includes('Ee dialogue ethu movie?'), 'Dialogue Master UI asks Ee dialogue ethu movie?');
  ok(home.includes('miniHtml') && home.includes('data-minianswer') && home.includes('mini-clue'),
     'client mini screens wired');
  for (const gt of ['dialogue','emoji','oruvakkil']) {
    const cr = await api('/api/create', { gameType: gt });
    const code = cr.json.code, host = cr.json.hostToken, pls = [];
    for (const nm of ['M1','M2','M3','M4']) {
      const j = await api('/api/join', { code, name: nm + gt });
      pls.push({ name: nm, id: j.json.playerId });
    }
    await api('/api/host', { code, hostToken: host, action: 'settings', gameType: gt, miniRounds: 3 });
    let st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
    ok(st.gameType === gt && st.mini && st.mini.round === 1, gt + ' started round 1 phase ' + st.phase);
    const prompts = [];
    for (let round = 1; round <= 3; round++) {
      if (st.mini.prompt) prompts.push(st.mini.prompt);
      if (gt === 'oruvakkil') {
        ok(st.phase === 'mini-clue', 'oruvakkil clue phase round ' + round);
        const actorId = st.mini.actorId;
        const actorView = (await api('/api/state', { code, playerId: actorId })).json;
        const secret = actorView.mini.mySecret;
        ok(!!secret, 'oruvakkil secret only actor: ' + secret);
        ok(!JSON.stringify(st).includes(secret), 'oruvakkil secret absent host payload');
        const other = pls.find(p=>p.id!==actorId);
        const otherView = (await api('/api/state', { code, playerId: other.id })).json;
        ok(!otherView.mini.mySecret && !JSON.stringify(otherView.mini).includes(secret),
           'oruvakkil secret absent other player');
        st = (await api('/api/act', { code, playerId: actorId, action: 'miniClue', clue: 'HintWord extra' })).json;
        ok(st.phase === 'mini-question' && st.mini.clue === 'HintWord', 'oruvakkil one-word clue accepted');
      }
      // All voters answer choice 0; actor/speaker excluded where applicable
      const voters = pls.filter(p=>p.id!==st.mini.actorId || gt!=='oruvakkil');
      for (const v of voters)
        st = (await api('/api/act', { code, playerId: v.id, action: 'miniAnswer', choice: 0 })).json;
      ok(st.phase === 'mini-reveal' && st.mini.reveal && st.mini.reveal.answerText,
         gt + ' reveal round ' + round + ': ' + (st.mini.reveal && st.mini.reveal.answerText));
      st = (await api('/api/host', { code, hostToken: host, action: 'miniNext' })).json;
    }
    ok(st.phase === 'mini-finished' && st.mini.winners.length >= 1, gt + ' finished, winner present');
    ok(st.mini.scores.length === pls.length
       && st.mini.scores.every((x,i)=>i===0 || st.mini.scores[i-1].score>=x.score)
       && st.mini.scores.every(x=>x.rank===1+st.mini.scores.filter(y=>y.score>x.score).length)
       && st.mini.winners.every(w=>w.rank===1 && w.score===st.mini.scores[0].score)
       && st.mini.winners.length===st.mini.scores.filter(x=>x.score===st.mini.scores[0].score).length,
       gt + ' final score card: all players, sorted, tie ranks, all winners');
    ok(st.punishment && st.punishment.queue.length >= 1 && st.punishmentOpen && st.punishmentReady,
       gt + ' punishment lowest-score queue ready');
    const low = Math.min(...st.mini.scores.map(x=>x.score));
    ok(st.punishment.queue.every(q=>st.mini.scores.find(x=>x.playerId===q.playerId).score===low),
       gt + ' punishment queue is lowest score');
    st = (await api('/api/host', { code, hostToken: host, action: 'restart' })).json;
    ok(st.phase === 'lobby' && st.gameType === gt && !st.punishment, gt + ' restart lobby game kept');
    if (gt === 'dialogue') {
      ok(new Set(prompts).size === prompts.length && prompts.length === 3,
         'Dialogue E2E: no repeat within game');
      st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
      const prompts2 = [];
      for (let round = 1; round <= 3; round++) {
        prompts2.push(st.mini.prompt);
        for (const v of pls)
          st = (await api('/api/act', { code, playerId: v.id, action: 'miniAnswer', choice: 0 })).json;
        st = (await api('/api/host', { code, hostToken: host, action: 'miniNext' })).json;
      }
      ok(st.phase === 'mini-finished' && new Set(prompts2).size === 3
         && prompts2.every(q=>!prompts.includes(q)),
         'Dialogue E2E: next game questions disjoint from previous game');
      st = (await api('/api/host', { code, hostToken: host, action: 'restart' })).json;
      ok(st.phase === 'lobby', 'Dialogue E2E: second game restart lobby');
    }
  }

  // ---- Mini speed scoring: 10-point pool split by answer speed ----
  {
    const cr = await api('/api/create', { gameType: 'dialogue' });
    const code = cr.json.code, host = cr.json.hostToken, pls = [];
    for (const nm of ['Fast1','Fast2','Fast3','Wrong1']) {
      const j = await api('/api/join', { code, name: nm });
      pls.push({ name: nm, id: j.json.playerId });
    }
    await api('/api/host', { code, hostToken: host, action: 'settings', gameType: 'dialogue', miniRounds: 3 });
    let st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
    const item = miniData.dialogue.find(d=>d.q===st.mini.prompt);
    const correctIdx = st.mini.options.indexOf(item.options[item.a]);
    const wrongIdx = st.mini.options.findIndex((_,i)=>i!==correctIdx);
    const sleep = ms => new Promise(r=>setTimeout(r,ms));
    for (let i=0;i<3;i++){ st=(await api('/api/act',{code,playerId:pls[i].id,action:'miniAnswer',choice:correctIdx})).json; await sleep(60); }
    st=(await api('/api/act',{code,playerId:pls[3].id,action:'miniAnswer',choice:wrongIdx})).json;
    const r=st.mini.reveal;
    ok(st.phase==='mini-reveal' && r.correctCount===3 && r.fastestId===pls[0].id,
       'speed scoring: fastest correct identified');
    ok(r.points[pls[0].id]===5 && r.points[pls[1].id]===3 && r.points[pls[2].id]===2 && !r.points[pls[3].id],
       'speed scoring: 10 pool split 5/3/2 by speed rank ('+JSON.stringify(r.points)+')');
    ok(r.speedRank[pls[0].id]===1 && r.speedRank[pls[2].id]===3 && r.answerMs[pls[0].id] < r.answerMs[pls[2].id],
       'speed scoring: server timestamps rank + answerMs');
  }


  // ---- Final score card UI + Emoji speed split + tie game ----
  {
    const scSrc = home.slice(home.indexOf('// ---- Score card:'),
                             home.indexOf('// ---- end score card ----'));
    const sc = new Function('state','TEAM_NAMES','avatarHtml','esc','teamCount',
      scSrc + '; return {rankedClientRows,scoreCardHtml,playerScoreCardHtml,teamScoreCardHtml,winnerNamesHtml};')(
      { scores:[10,10,5], teamScores:[{team:0,score:10,rank:1},{team:1,score:10,rank:1},{team:2,score:5,rank:3}] },
      ['Chakka','Manga','Pazham','Thenga'],
      pl=>'<span class="av">'+pl.name[0]+'</span>',
      x=>String(x), ()=>3);
    const rows = sc.rankedClientRows([
      {name:'A',score:10},{name:'B',score:10},{name:'C',score:5},{name:'D',score:5},{name:'E',score:0}]);
    ok(rows.map(r=>r.rank).join(',') === '1,1,3,3,5',
       'score card client: competition ranking ties 1,1,3,3,5');
    const card = sc.playerScoreCardHtml([
      {name:'A',score:10},{name:'B',score:10},{name:'C',score:5}], 'x', true);
    ok(card.includes('🏁 Final scoreboard') && card.includes('#1') && card.includes('#3')
       && card.includes('Samanila: A + B') && card.includes('10 <small>point</small>'),
       'score card client: final heading, ranks, tie note, totals');
    const teamCard = sc.teamScoreCardHtml('x', true);
    ok(teamCard.includes('Chakka') && teamCard.includes('Manga') && teamCard.includes('Pazham')
       && teamCard.includes('Samanila: Chakka + Manga'),
       'score card client: Abhinaya team tie card');
    ok(sc.winnerNamesHtml([{name:'A',score:7},{name:'B',score:7},{name:'C',score:1}])
         .includes('A + B samanila'),
       'score card client: tied winners both named');
    const roundCard = sc.playerScoreCardHtml([
      {playerId:'a',name:'A',score:12},{playerId:'b',name:'B',score:5}],
      '📊 Round 2/5 scoreboard', false, {a:7});
    ok(roundCard.includes('Round 2/5 scoreboard') && roundCard.includes('+7 ee round')
       && roundCard.includes('0 ee round'),
       'scoreboard client: each round own board with round points + totals');
    ok(home.includes('miniScoreList(false,r.points||{})')
       && home.includes('impScoreList(false,r.points||{})')
       && home.includes("'📊 Chain '+(r.chainIndex+1)+'/'+r.chainCount+' scoreboard'")
       && home.includes("lastRound?'🏁 Last round scoreboard'")
       && home.includes('${teamScoreCardHtml(\'🏁 Final scoreboard\',true)}')
       && home.includes('${miniScoreList(true)}')
       && home.includes('${impScoreList(true)}')
       && home.includes('${whScoreList(true)}')
       && !home.includes('punishmentDone()?teamScoreCardHtml'),
       'scoreboard UI: each round/chain/word board + final immediately, ella game');
  }
  {
    // Emoji Padam: same fastest-answer 10-point speed split as Dialogue.
    const cr = await api('/api/create', { gameType: 'emoji' });
    const code = cr.json.code, host = cr.json.hostToken, pls = [];
    for (const nm of ['EmojiFast1','EmojiFast2','EmojiFast3','EmojiWrong']) {
      const j = await api('/api/join', { code, name: nm });
      pls.push({ name: nm, id: j.json.playerId });
    }
    await api('/api/host', { code, hostToken: host, action: 'settings', gameType: 'emoji', miniRounds: 3 });
    let st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
    const item = miniData.emoji.find(d=>d.q===st.mini.prompt);
    const correctIdx = st.mini.options.indexOf(item.options[item.a]);
    const wrongIdx = st.mini.options.findIndex((_,i)=>i!==correctIdx);
    const sleep = ms => new Promise(r=>setTimeout(r,ms));
    for (let i=0;i<3;i++){ st=(await api('/api/act',{code,playerId:pls[i].id,action:'miniAnswer',choice:correctIdx})).json; await sleep(60); }
    st=(await api('/api/act',{code,playerId:pls[3].id,action:'miniAnswer',choice:wrongIdx})).json;
    const r=st.mini.reveal;
    ok(st.phase==='mini-reveal' && r.correctCount===3 && r.fastestId===pls[0].id
       && r.points[pls[0].id]===5 && r.points[pls[1].id]===3 && r.points[pls[2].id]===2
       && !r.points[pls[3].id],
       'Emoji Padam speed scoring: same 10 pool split 5/3/2 fastest first');
    ok(st.mini.scores.map(x=>x.score).join(',')==='5,3,2,0'
       && st.mini.scores.map(x=>x.rank).join(',')==='1,2,3,4',
       'Emoji Padam score card totals match speed split');
  }
  {
    // All-wrong mini game: everyone tied 0, all winners rank 1.
    const cr = await api('/api/create', { gameType: 'dialogue' });
    const code = cr.json.code, host = cr.json.hostToken, pls = [];
    for (const nm of ['Tie1','Tie2','Tie3']) {
      const j = await api('/api/join', { code, name: nm });
      pls.push({ name: nm, id: j.json.playerId });
    }
    await api('/api/host', { code, hostToken: host, action: 'settings', gameType: 'dialogue', miniRounds: 3 });
    let st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
    for (let round=1; round<=3; round++) {
      const item = miniData.dialogue.find(d=>d.q===st.mini.prompt);
      const correctIdx = st.mini.options.indexOf(item.options[item.a]);
      const wrongIdx = st.mini.options.findIndex((_,i)=>i!==correctIdx);
      for (const v of pls)
        st=(await api('/api/act',{code,playerId:v.id,action:'miniAnswer',choice:wrongIdx})).json;
      if (round<3) st=(await api('/api/host',{code,hostToken:host,action:'miniNext'})).json;
    }
    ok(st.phase==='mini-reveal' && st.mini.round===3
       && st.mini.scores.every(x=>x.score===0 && x.rank===1),
       'score card last round: all tied rank 1 before final');
    st=(await api('/api/host',{code,hostToken:host,action:'miniNext'})).json;
    ok(st.phase==='mini-finished' && st.mini.winners.length===3
       && st.mini.scores.every(x=>x.score===0 && x.rank===1)
       && st.punishment.queue.length===3,
       'score card final tie: 3 winners, all rank 1, punishment queue all');
  }


  // ---- Malayali Whispers: draw/describe chain + local semantic scoring ----
  {
    ok(miniData.whispers && miniData.whispers.length>=60
       && miniData.whispers.every(x=>x.p&&Array.isArray(x.k)&&x.k.length>=3),
       'Whispers prompt pool 60+ funny prompts with keywords ('+(miniData.whispers||[]).length+')');
    ok(home.includes('Malayali Whispers') && home.includes('whispersHtml')
       && home.includes('whCanvas') && home.includes('data-whcolor')
       && home.includes('whUndoBtn') && home.includes('whClearBtn')
       && home.includes("'wh-play','wh-reveal'"),
       'Whispers client: card, canvas, colours, undo/clear, BGM phases wired');
    // Local semantic check unit test (synonyms/spelling/one-match pass).
    const fs2 = require('fs');
    const srv = fs2.readFileSync(__dirname + '/server.js', 'utf8');
    const whSrc = srv.slice(srv.indexOf('// ---- Malayali Whispers'),
                            srv.indexOf('function publicImposter'));
    const whApi = new Function('MINI_DATA','impShuffle','rankedScoreList','freshPunishment',
      whSrc + '; return {whSimilarity,whSanitizeStrokes,whTotalSteps,whAssigneeIndex};')(
      miniData, a=>a, x=>x, ()=>({}));
    const syn = whApi.whSimilarity('Chayakkadayil aana chaaya kudikkunnu',
      ['aana','chaaya','chayakkada'], 'elephant drinking tea at a tea shop');
    ok(syn.anyMatch && syn.score>0.5, 'Whispers AI check: English synonyms match ('+Math.round(syn.score*100)+'%)');
    const spell = whApi.whSimilarity('Aana chaaya kudikkunnu',['aana','chaaya'],'aanna chaya kudikunnu');
    ok(spell.anyMatch && spell.score>0.4, 'Whispers AI check: spelling variants match ('+Math.round(spell.score*100)+'%)');
    const one = whApi.whSimilarity('Kozhi bike odikkunnu helmet vechu',
      ['kozhi','bike','helmet'], 'oru kozhi mathram kandu');
    ok(one.anyMatch && one.score>=0.18, 'Whispers scoring: one word match = point pass');
    const none = whApi.whSimilarity('Kozhi bike odikkunnu',['kozhi','bike'],'kadalil vallam pokunnu');
    ok(!none.anyMatch && none.score===0, 'Whispers scoring: no match = no points');
    ok(whApi.whTotalSteps(4)===4 && whApi.whTotalSteps(5)===4
       && whApi.whTotalSteps(6)===6 && whApi.whTotalSteps(12)===8,
       'Whispers chain length: even steps, final guess, cap 8');
    let rotationOk=true;
    for (const n of [4,5,6,7,8,12]) {
      const steps=whApi.whTotalSteps(n);
      for (let c=0;c<n;c++) for (let s2=0;s2<steps;s2++) {
        const who=whApi.whAssigneeIndex(c,s2,n);
        if (s2>0 && who===c) rotationOk=false; // never own chain back
        if (s2>0 && who===whApi.whAssigneeIndex(c,s2-1,n)) rotationOk=false;
      }
      for (let s2=0;s2<steps;s2++) {
        const seen=new Set([...Array(n).keys()].map(c=>whApi.whAssigneeIndex(c,s2,n)));
        if (seen.size!==n) rotationOk=false; // parallel: everyone busy
      }
    }
    ok(rotationOk, 'Whispers rotation: never own/consecutive, all parallel');
    const clean = whApi.whSanitizeStrokes([{c:99,w:99,pts:[[0,0],[5,5],[2000,-5],[500,500]]},
      {c:2,w:10,pts:[[100,100]]},'junk',{pts:'no'}]);
    ok(clean.length===2 && clean[0].c===0 && clean[0].w===6
       && clean[0].pts.every(p=>p[0]>=0&&p[0]<=1000&&p[1]>=0&&p[1]<=1000),
       'Whispers strokes sanitized/clamped efficient data');

    // E2E 4 players: draw -> describe -> draw -> final guess.
    const cr = await api('/api/create', { gameType: 'whispers' });
    const code = cr.json.code, host = cr.json.hostToken, pls = [];
    for (const nm of ['Wh1','Wh2','Wh3','Wh4']) {
      const j = await api('/api/join', { code, name: nm });
      pls.push({ name: nm, id: j.json.playerId });
    }
    await api('/api/host', { code, hostToken: host, action: 'settings', gameType: 'whispers', whDrawSec: 45 });
    let st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
    ok(st.phase==='wh-play' && st.whispers.step===0 && st.whispers.totalSteps===4
       && st.whispers.stepType==='draw' && st.whispers.drawSec===45,
       'Whispers started: step 1/4 draw, 45s setting');
    const prompts=[];
    for (const pl of pls) {
      const view=(await api('/api/state',{code,playerId:pl.id})).json;
      ok(view.whispers.myTask && view.whispers.myTask.type==='draw'
         && view.whispers.myTask.inputKind==='prompt' && view.whispers.myTask.text,
         'Whispers secret prompt only own phone: '+pl.name);
      prompts.push(view.whispers.myTask.text);
    }
    ok(new Set(prompts).size===4, 'Whispers: 4 different secret prompts');
    ok(prompts.every(pr=>!JSON.stringify(st).includes(pr)),
       'Whispers prompts absent host/TV payload');
    const strokes=[{c:1,w:6,pts:[[100,100],[300,200],[500,500],[700,300]]},
                   {c:5,w:10,pts:[[200,800],[800,800]]}];
    for (const pl of pls)
      st=(await api('/api/act',{code,playerId:pl.id,action:'whSubmit',strokes})).json;
    ok(st.phase==='wh-play' && st.whispers.step===1 && st.whispers.stepType==='describe',
       'Whispers all drew -> describe step');
    for (const pl of pls) {
      const view=(await api('/api/state',{code,playerId:pl.id})).json;
      ok(view.whispers.myTask.inputKind==='drawing'
         && view.whispers.myTask.strokes.length===2,
         'Whispers drawing passed to different player: '+pl.name);
    }
    for (const pl of pls)
      st=(await api('/api/act',{code,playerId:pl.id,action:'whSubmit',
        text:'aana chaaya kudikkunnu chayakkadayil'})).json;
    ok(st.whispers.step===2 && st.whispers.stepType==='draw',
       'Whispers descriptions -> draw again');
    for (const pl of pls) {
      const view=(await api('/api/state',{code,playerId:pl.id})).json;
      ok(view.whispers.myTask.inputKind==='text'
         && view.whispers.myTask.text.includes('aana'),
         'Whispers description passed on: '+pl.name);
    }
    for (const pl of pls)
      st=(await api('/api/act',{code,playerId:pl.id,action:'whSubmit',strokes})).json;
    ok(st.whispers.step===3 && st.whispers.stepType==='describe',
       'Whispers final guess step');
    for (const pl of pls)
      st=(await api('/api/act',{code,playerId:pl.id,action:'whSubmit',
        text:'elephant drinking tea'})).json;
    ok(st.phase==='wh-reveal' && st.whispers.reveal
       && st.whispers.reveal.chainCount===4 && st.whispers.reveal.revealStep===0,
       'Whispers chains done -> reveal');
    // Walk every reveal step of every chain.
    let guard=0, sawScored=false, sawDrawing=false, sawText=false;
    let whRunningExpected=0;
    ok(st.whispers.scores.every(x=>x.score===0),
       'Whispers scoreboard: chain 1 reveal munpe final totals leak illa');
    while (st.phase==='wh-reveal' && guard++<60) {
      const r=st.whispers.reveal;
      if (r.steps.some(x=>x.type==='draw'&&x.strokes&&x.strokes.length)) sawDrawing=true;
      if (r.steps.some(x=>x.type==='describe'&&x.text)) sawText=true;
      if (r.scored) {
        if (!sawScored) {
          whRunningExpected=(r.guesserPoints||0)+(r.ownerPoints||0);
          ok(r.scores.reduce((a,x)=>a+x.score,0)===whRunningExpected
             && Object.values(r.points||{}).reduce((a,x)=>a+x,0)===whRunningExpected,
             'Whispers chain 1 scoreboard: running total + ee-chain points mathram');
        }
        sawScored=true;
        if (r.anyMatch)
          ok(r.guesserPoints>=5 && r.ownerPoints>=2,
             'Whispers point pass: one match min points chain '+(r.chainIndex+1));
      }
      st=(await api('/api/host',{code,hostToken:host,action:'whNext'})).json;
    }
    ok(sawDrawing&&sawText&&sawScored, 'Whispers reveal step-by-step drawings+texts+score');
    ok(st.phase==='wh-finished' && st.whispers.winners.length>=1
       && st.whispers.summaries.length===4,
       'Whispers finished winners + summaries');
    ok(st.whispers.scores.length===4
       && st.whispers.scores.every(x=>x.rank===1+st.whispers.scores.filter(y=>y.score>x.score).length),
       'Whispers final scorecard ranks');
    const low=Math.min(...st.whispers.scores.map(x=>x.score));
    ok(st.punishment && st.punishment.queue.length>=1
       && st.punishment.queue.every(q=>st.whispers.scores.find(x=>x.playerId===q.playerId).score===low),
       'Whispers punishment lowest-score queue');
    st=(await api('/api/host',{code,hostToken:host,action:'restart'})).json;
    ok(st.phase==='lobby' && st.gameType==='whispers' && !st.punishment,
       'Whispers restart lobby game kept');
    // Minimum 4 enforced.
    const cr2=await api('/api/create',{gameType:'whispers'});
    const code2=cr2.json.code, host2=cr2.json.hostToken;
    for (const nm of ['Only1','Only2','Only3'])
      await api('/api/join',{code:code2,name:nm});
    const bad=await api('/api/host',{code:code2,hostToken:host2,action:'start'});
    ok(bad.status===400 && /Minimum 4/.test(bad.json.error||''),
       'Whispers minimum 4 players enforced');
  }

  console.log(failures ? `\n${failures} FAILURES` : '\nALL TESTS PASSED');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
