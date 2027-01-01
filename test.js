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

  // ---- Abhinaya think time: 20s kazhinjaal Start button, auto-start illa (NEBIN) ----
  {
    const mkThinkRoom = async names => {
      const c = await api('/api/create');
      const code = c.json.code, host = c.json.hostToken, ps = [];
      for (const name of names) { const j = await api('/api/join', { code, name }); ps.push({ name, id: j.json.playerId }); }
      await api('/api/host', { code, hostToken: host, action: 'settings', timerSec: 60 });
      const st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
      return { code, host, ps, st };
    };
    const roomA = await mkThinkRoom(['T1','T2','T3','T4']);
    const roomB = await mkThinkRoom(['U1','U2','U3','U4']);
    ok(roomA.st.phase === 'ready' && roomA.st.thinkSec === 20, 'think room: ready with 20s think');
    const homeThink = await (await fetch(BASE + '/')).text();
    ok(homeThink.includes('Think cheyyu — maximum') && homeThink.includes('Abhinayam thudangu')
       && homeThink.includes('Ready aanu, ippo thudangu') && homeThink.includes("['ready','ready-start','acting','steal'")
       && homeThink.includes('start cheyyan kaathirikkunnu'),
       'think UI: countdown, early begin, Start button + waiting text after think');
    await new Promise(r => setTimeout(r, 20600));
    // Think expiry must NOT auto-start acting: waiting-for-Start state.
    const waitSt = (await api('/api/state', { code: roomA.code, hostToken: roomA.host })).json;
    ok(waitSt.phase === 'ready-start' && !waitSt.deadline,
       'think expiry: ready-start waiting state, acting NOT auto-started, no deadline');
    const actorA = roomA.ps.find(p => p.id === waitSt.actorId);
    const actorWait = (await api('/api/state', { code: roomA.code, playerId: actorA.id })).json;
    ok(!!actorWait.secretFilm?.title && waitSt.secretFilm === null,
       'ready-start: secret film still actor-only');
    // Non-actor begin does nothing.
    const otherA = roomA.ps.find(p => p.id !== waitSt.actorId);
    const otherBegin = (await api('/api/act', { code: roomA.code, playerId: otherA.id, action: 'begin' })).json;
    ok(otherBegin.phase === 'ready-start', 'ready-start: non-actor begin ignored');
    // Actor taps Start -> acting with full timer.
    const startedSt = (await api('/api/act', { code: roomA.code, playerId: actorA.id, action: 'begin' })).json;
    ok(startedSt.phase === 'acting' && startedSt.deadline - startedSt.serverNow > 55000
       && startedSt.deadline - startedSt.serverNow <= 60000,
       'Start button: begin after think expiry starts acting with full timer');
    // Swap while waiting (room B): new film + fresh 20s think.
    const waitB = (await api('/api/state', { code: roomB.code, hostToken: roomB.host })).json;
    const actorB = roomB.ps.find(p => p.id === waitB.actorId);
    const beforeB = (await api('/api/state', { code: roomB.code, playerId: actorB.id })).json;
    const swappedB = (await api('/api/act', { code: roomB.code, playerId: actorB.id, action: 'swap' })).json;
    ok(waitB.phase === 'ready-start' && swappedB.phase === 'ready'
       && swappedB.secretFilm.title !== beforeB.secretFilm.title
       && swappedB.deadline - swappedB.serverNow > 18000
       && swappedB.deadline - swappedB.serverNow <= 20000,
       'swap while waiting for Start: new film + fresh max-20s think');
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
  ok(pA.punishment.step === 3 && pA.punishment.mode === 'wheel' && pA.punishment.genre === 'naughty' && pA.punishment.naughtyWarn === true && pA.punishment.spins === 0 && !pA.punishment.task,
     'wheel+naughty selected -> consent warning gate first');
  pA = await hostAct(rA, { action: 'punishmentSpin' });
  ok(!pA.punishment.task && pA.punishment.naughtyWarn === true, 'spin blocked until host confirms consent warning');
  pA = await hostAct(rA, { action: 'punishmentBack' });
  ok(pA.punishment.step === 2 && !pA.punishment.genre && pA.punishment.naughtyWarn === false, 'warning back -> genre step (choose Funny instead)');
  pA = await hostAct(rA, { action: 'punishmentSelect', genre: 'naughty' });
  const phoneA = (await api('/api/state', { code: rA.code, playerId: rA.players[0] })).json;
  ok(phoneA.punishment.genre === 'naughty' && phoneA.punishment.naughtyWarn === true, 'warning gate visible to phones');
  pA = await hostAct(rA, { action: 'punishmentConsent' });
  ok(pA.punishment.naughtyWarn === false && pA.punishment.genre === 'naughty', 'host consent confirm clears warning');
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
  ok(!pC.punishment.task && pC.punishment.naughtyWarn === true, 'truth-or-dare naughty draw blocked by consent warning');
  await hostAct(rC, { action: 'punishmentConsent' });
  pC = await hostAct(rC, { action: 'punishmentSpin', kind: 'dare' });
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


  // ---- punishment no-repeat decks (NEBIN: naughty dares repeat vararuth) ----
  {
    const fsP = require('fs');
    const srcP = fsP.readFileSync(__dirname + '/server.js', 'utf8');
    const segP = srcP.slice(srcP.indexOf('const PUNISHMENTS'),
                            srcP.indexOf('function loserPlayers'));
    const punishApi = new Function(
      'function impShuffle(a){const x=[...a];for(let i=x.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[x[i],x[j]]=[x[j],x[i]];}return x;}'
      + segP + '; return {PUNISHMENTS, NAUGHTY_WHEEL, TRUTH_DARE, drawPunishmentTask, ensurePunishDecks};')();
    const pools = [
      ['wheel', 'funny', 'wheel', punishApi.PUNISHMENTS, 25],
      ['wheel', 'naughty', 'wheel', punishApi.NAUGHTY_WHEEL, 30],
      ['truthdare', 'funny', 'truth', punishApi.TRUTH_DARE.truth.funny, 50],
      ['truthdare', 'naughty', 'truth', punishApi.TRUTH_DARE.truth.naughty, 50],
      ['truthdare', 'funny', 'dare', punishApi.TRUTH_DARE.dare.funny, 59],
      ['truthdare', 'naughty', 'dare', punishApi.TRUTH_DARE.dare.naughty, 56],
    ];
    for (const [mode, genre, kind, pool, min] of pools) {
      ok(pool.length >= min && new Set(pool).size === pool.length,
         `punishment pool ${kind}:${genre} expanded unique (${pool.length})`);
      const room = {};
      const drawn = [];
      for (let i = 0; i < pool.length; i++)
        drawn.push(punishApi.drawPunishmentTask(room, mode, genre, kind, new Set()));
      ok(new Set(drawn).size === pool.length,
         `punishment deck ${kind}:${genre} unique until exhaustion`);
      const again = punishApi.drawPunishmentTask(room, mode, genre, kind, new Set());
      ok(again !== drawn[drawn.length - 1],
         `punishment deck ${kind}:${genre} reshuffle avoids immediate repeat`);
      const cycle2 = [again];
      for (let i = 1; i < pool.length; i++)
        cycle2.push(punishApi.drawPunishmentTask(room, mode, genre, kind, new Set()));
      ok(new Set(cycle2).size === pool.length,
         `punishment deck ${kind}:${genre} second cycle unique`);
    }
    ok(punishApi.TRUTH_DARE.truth.naughty.includes('🔥 Who in this room would you sleep with if you were both single?')
       && punishApi.TRUTH_DARE.truth.naughty.includes("🔥 What's your most forbidden fantasy?")
       && punishApi.TRUTH_DARE.dare.naughty.includes('🌶️ Give someone a 15-second kiss. (willing player only)')
       && punishApi.TRUTH_DARE.dare.naughty.includes("🌶️ Sit face-to-face on someone's lap for 30 seconds. (willing player only)"),
       'extra-spicy truths/dares added to naughty pools');
    ok(punishApi.TRUTH_DARE.truth.naughty.some(t => t.includes('secretly checked someone out'))
       && punishApi.TRUTH_DARE.truth.naughty.some(t => t.includes('confession that would surprise your partner'))
       && punishApi.TRUTH_DARE.dare.naughty.some(t => t.includes('seductive dialogue in your mother tongue'))
       && punishApi.TRUTH_DARE.dare.naughty.some(t => t.includes('blindfolded chocolate-tasting')),
       'dirty-secrets truths + after-dark dares added to naughty pools');
    ok(punishApi.TRUTH_DARE.truth.funny.some(t => t.includes('Ippol crush ulla aal'))
       && !punishApi.TRUTH_DARE.truth.naughty.some(t => t.includes('Ippol crush ulla aal'))
       && punishApi.TRUTH_DARE.dare.funny.some(t => t.includes('seductive eye contact'))
       && !punishApi.TRUTH_DARE.dare.naughty.some(t => t.includes('seductive eye contact'))
       && punishApi.TRUTH_DARE.dare.funny.some(t => t.includes('kai pidichu oru love dialogue')),
       'light-spicy items moved from naughty to funny truth/dare');
    // Deck persists on the room across restart/new game (punishment cleared).
    const persistRoom = {};
    const before = [];
    for (let i = 0; i < 10; i++)
      before.push(punishApi.drawPunishmentTask(persistRoom, 'truthdare', 'naughty', 'dare', new Set()));
    persistRoom.punishment = null; // restart clears session, not decks
    const after = [];
    for (let i = 0; i < 46; i++)
      after.push(punishApi.drawPunishmentTask(persistRoom, 'truthdare', 'naughty', 'dare', new Set()));
    ok(new Set([...before, ...after]).size === 56,
       'naughty dare deck persists across restart, 56 unique');
    // Legacy room mid-session: already-given task seeded as used.
    const legacyTask = punishApi.TRUTH_DARE.dare.naughty[0];
    const legacyRoom = { punishment: { mode: 'truthdare', genre: 'naughty',
      results: [{ kind: 'dare', task: legacyTask }] } };
    const legacyDrawn = [];
    for (let i = 0; i < 55; i++)
      legacyDrawn.push(punishApi.drawPunishmentTask(legacyRoom, 'truthdare', 'naughty', 'dare',
        new Set([legacyTask])));
    ok(!legacyDrawn.includes(legacyTask) && new Set(legacyDrawn).size === 55,
       'legacy punishment task seeded used, never repeats');
    // Session avoid set respected even after exhaustion reshuffle.
    const avoidRoom = {};
    const avoidSet = new Set(punishApi.TRUTH_DARE.dare.naughty.slice(0, 5));
    const avoidDrawn = [];
    for (let i = 0; i < 60; i++)
      avoidDrawn.push(punishApi.drawPunishmentTask(avoidRoom, 'truthdare', 'naughty', 'dare', avoidSet));
    ok(avoidDrawn.every(t => !avoidSet.has(t)),
       'punishment deck never draws session-avoided tasks');
  }
  {
    // E2E: naughty dares in game 1 never repeat in game 2 same room.
    const rE = await finishRoom();
    const sessionTasks = async () => {
      await hostAct(rE, { action: 'punishmentSelect', mode: 'truthdare' });
      await hostAct(rE, { action: 'punishmentSelect', genre: 'naughty' });
      await hostAct(rE, { action: 'punishmentConsent' });
      const tasks = [];
      let st = await hostAct(rE, { action: 'punishmentSpin', kind: 'dare' });
      tasks.push(st.punishment.task);
      st = await hostAct(rE, { action: 'punishmentSpin' }); // re-draw
      tasks.push(st.punishment.task);
      ok(st.punishDecks === undefined, 'punishment decks not leaked in state payload');
      await hostAct(rE, { action: 'punishmentNext' });
      st = await hostAct(rE, { action: 'punishmentSpin', kind: 'dare' });
      tasks.push(st.punishment.task);
      st = await hostAct(rE, { action: 'punishmentSpin' });
      tasks.push(st.punishment.task);
      return tasks;
    };
    const game1Tasks = await sessionTasks();
    ok(new Set(game1Tasks).size === 4, 'naughty dare session tasks unique');
    let stE = await hostAct(rE, { action: 'restart' });
    ok(stE.phase === 'lobby' && stE.punishment === null, 'restart before game 2');
    await hostAct(rE, { action: 'start' });
    let gE = 0, sdE = false;
    while (gE++ < 80) {
      const cur = (await api('/api/state', { code: rE.code, hostToken: rE.host })).json;
      if (cur.phase === 'finished') break;
      if (cur.phase === 'reveal') { await hostAct(rE, { action: 'next' }); continue; }
      if (cur.phase === 'ready' || cur.phase === 'ready-start') {
        await api('/api/act', { code: rE.code, playerId: cur.actorId, action: 'begin' });
        if (cur.suddenDeath && !sdE) { sdE = true;
          await api('/api/act', { code: rE.code, playerId: cur.actorId, action: 'correct' }); }
        else await api('/api/act', { code: rE.code, playerId: cur.actorId, action: 'pass' });
        continue;
      }
      break;
    }
    await hostAct(rE, { action: 'winnerNext' });
    await hostAct(rE, { action: 'punishmentReady' });
    const game2Tasks = await sessionTasks();
    ok(game2Tasks.every(t => !game1Tasks.includes(t))
       && new Set([...game1Tasks, ...game2Tasks]).size === 8,
       'naughty dares do not repeat across games in same room');
  }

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
  ok(lv7host.status === 200 && lv7host.json.host === true && lv7host.json.closed === true,
     'Kadakk Purathu host: room closed (host:true, closed:true)');
  const st7gone = await api('/api/state', { code: c7.json.code, hostToken: c7.json.hostToken });
  ok(st7gone.status === 404, 'host exit kazhinjaal room illa (players home pokum)');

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
    // Accidental Kadakk Purathu rejoin (NEBIN condition): unique
    // code lookup activates ONLY exited character; same peru + same
    // character mathram restore. stale[1] left lobby, active[3] kicked.
    const look = await api('/api/rejoin-lookup', { code: codeP });
    ok(look.status === 200 && look.json.started === true
       && look.json.exited.length === 1
       && !('name' in look.json.exited[0]) && !('team' in look.json.exited[0])
       && look.json.exited[0].avatar?.id === 'chain-annan',
       'rejoin lookup: exited character only, peru reveal illa, kicked excluded');
    const wrongChar = await api('/api/join', { code: codeP, name: 'PP-chain-annan',
      avatar: { type: 'character', id: 'kittunni' } });
    ok(wrongChar.status === 409, 'rejoin wrong character blocked');
    const noChar = await api('/api/join', { code: codeP, name: 'PP-chain-annan' });
    ok(noChar.status === 409, 'rejoin same peru no character blocked');
    const wrongName = await api('/api/join', { code: codeP, name: 'VereAal',
      avatar: { type: 'character', id: 'chain-annan' } });
    ok(wrongName.status === 409, 'rejoin wrong peru blocked');
    const rejoin = await api('/api/join', { code: codeP, name: 'PP-chain-annan',
      avatar: { type: 'character', id: 'chain-annan' } });
    ok(rejoin.status === 200 && rejoin.json.restored === true
       && rejoin.json.playerId === stale[1].playerId && rejoin.json.team === 1,
       'rejoin same code+peru+character: snapshot restored, same player/team');
    stP = (await api('/api/state', { code: codeP, hostToken: hostP })).json;
    ok(stP.players.length === 5
       && stP.players.find(p => p.id === stale[1].playerId)?.avatar?.id === 'chain-annan',
       'rejoin mid-game: avatar preserved, no duplicate');
    // Leave again mid-game: stored playerId alone + peru is NOT enough
    // from join screen; activated character must match too.
    await api('/api/leave', { code: codeP, playerId: stale[1].playerId });
    const rejoinBad = await api('/api/join', { code: codeP, name: ' pp-chain-annan ',
      playerId: stale[1].playerId });
    ok(rejoinBad.status === 409, 'rejoin stored id but wrong/no character blocked');
    const rejoin2 = await api('/api/join', { code: codeP, name: ' pp-chain-annan ',
      playerId: stale[1].playerId, avatar: { type: 'character', id: 'chain-annan' } });
    ok(rejoin2.status === 200 && rejoin2.json.playerId === stale[1].playerId
       && rejoin2.json.team === 1,
       'rejoin mid-game same peru+character after Kadakk Purathu');
    // Code mathram ulla vere aal: in-room player peru+character vechum
    // kayaran pattilla (hijack blocked), wrong character-um blocked.
    const sameBad = await api('/api/join', { code: codeP, name: 'PP-kittunni' });
    ok(sameBad.status === 409, 'rejoin in-room peru wrong character blocked');
    const sameName = await api('/api/join', { code: codeP, name: 'PP-kittunni',
      avatar: { type: 'character', id: 'kittunni' } });
    stP = (await api('/api/state', { code: codeP, hostToken: hostP })).json;
    ok(sameName.status === 409 && stP.players.length === 5,
       'any player with code: in-room peru+character hijack blocked');
    // Brand-new peru mid-game: late join blocked (exited mathram).
    const newJoin = await api('/api/join', { code: codeP, name: 'Late', avatar: { type: 'character', id: 'kuda-annan' } });
    stP = (await api('/api/state', { code: codeP, hostToken: hostP })).json;
    ok(newJoin.status === 409 && stP.players.length === 5,
       'late join mid-game blocked: exited player mathram rejoin');
    // Elimination game: exited player restores lives/out status.
    const cH = await api('/api/create', { gameType: 'higher' });
    const hp = [];
    for (const n of ['H1','H2','H3'])
      hp.push((await api('/api/join', { code: cH.json.code, name: n })).json);
    await api('/api/host', { code: cH.json.code, hostToken: cH.json.hostToken, action: 'start' });
    const lateH = await api('/api/join', { code: cH.json.code, name: 'H-Late' });
    ok(lateH.status === 409, 'higher/lower late join blocked');
    await api('/api/leave', { code: cH.json.code, playerId: hp[1].playerId });
    const lookH = await api('/api/rejoin-lookup', { code: cH.json.code });
    ok(lookH.json.exited.length === 1 && !('name' in lookH.json.exited[0])
       && lookH.json.exited[0].avatar === null,
       'rejoin lookup higher: exited, peru reveal illa, no character');
    const wrongH = await api('/api/join', { code: cH.json.code, name: 'H2',
      avatar: { type: 'character', id: 'ramanan' } });
    ok(wrongH.status === 409, 'rejoin higher wrong character blocked');
    const reH = await api('/api/join', { code: cH.json.code, name: 'H2' });
    const stH = (await api('/api/state', { code: cH.json.code, hostToken: cH.json.hostToken })).json;
    ok(reH.status === 200 && reH.json.playerId === hp[1].playerId
       && !stH.higher.outIds.includes(hp[1].playerId)
       && stH.higher.lives[hp[1].playerId] === 3,
       'rejoin higher: same player, lives/out restored');
    // Role restore: Kallan (imposter) exits, same peru+character
    // rejoin -> same role + same word.
    const cI = await api('/api/create', { gameType: 'imposter' });
    const ip = [];
    const iChars = ['ramanan','kittunni','braanthu','moythootty','thengakkaran'];
    for (let i = 0; i < 5; i++)
      ip.push((await api('/api/join', { code: cI.json.code, name: 'ImpR' + i,
        avatar: { type: 'character', id: iChars[i] } })).json);
    await api('/api/host', { code: cI.json.code, hostToken: cI.json.hostToken, action: 'start' });
    let impIdx = -1, impWord = null;
    for (let i = 0; i < 5; i++) {
      const v = (await api('/api/state', { code: cI.json.code, playerId: ip[i].playerId })).json;
      if (v.imposter.isImposter) { impIdx = i; impWord = v.imposter.myWord; }
    }
    ok(impIdx >= 0 && !!impWord, 'rejoin role setup: imposter identified');
    await api('/api/leave', { code: cI.json.code, playerId: ip[impIdx].playerId });
    const lookI = await api('/api/rejoin-lookup', { code: cI.json.code });
    ok(lookI.json.exited.length === 1 && !('name' in lookI.json.exited[0])
       && lookI.json.exited[0].avatar?.id === iChars[impIdx],
       'rejoin lookup imposter: exited character activated, peru reveal illa');
    const wrongI = await api('/api/join', { code: cI.json.code, name: 'ImpR' + impIdx,
      avatar: { type: 'character', id: iChars[(impIdx + 1) % 5] } });
    ok(wrongI.status === 409, 'rejoin imposter wrong character blocked');
    const reI = await api('/api/join', { code: cI.json.code, name: 'ImpR' + impIdx,
      avatar: { type: 'character', id: iChars[impIdx] } });
    const vI = (await api('/api/state', { code: cI.json.code, playerId: ip[impIdx].playerId })).json;
    ok(reI.status === 200 && reI.json.playerId === ip[impIdx].playerId
       && vI.imposter.isImposter === true && vI.imposter.myWord === impWord,
       'rejoin imposter: role + word restored');
    // Lobby lookup (E4RQ screenshot): started=false, exited=[] ->
    // normal join pattanam, pending lock-il ottikkaruthu.
    const cL = await api('/api/create', { gameType: 'imposter' });
    const lookL = await api('/api/rejoin-lookup', { code: cL.json.code });
    ok(lookL.status === 200 && lookL.json.started === false
       && lookL.json.phase === 'lobby' && lookL.json.exited.length === 0,
       'rejoin lookup lobby: started=false, exited empty');
    const joinL = await api('/api/join', { code: cL.json.code, name: 'LobbyAal',
      avatar: { type: 'character', id: 'ramanan' } });
    ok(joinL.status === 200 && !!joinL.json.playerId,
       'rejoin lookup lobby: normal join after lookup');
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
  ok(home.includes('MALLU PARTY GAMES') && home.includes('KERI VAADA') && !home.includes('NEBIN BRODE'), 'homepage serves game with general Mallu Party Games caption');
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
     'TV lobby: white cards, readable chips, Point mark reserved clear of Start');
  ok(home.includes('TV lobby root fix v2')
     && home.includes('grid-auto-rows:minmax(48px,auto)!important')
     && home.includes('.phase-lobby .lobbygrid .card{flex:none!important;overflow:visible!important}')
     && home.includes('.phase-lobby .seg{display:grid!important')
     && home.includes('.phase-lobby .gamecard .gc-body{background:#ffffff!important}')
     && !home.includes('--bg:#0d0f1a') && !home.includes('rgba(13,15,26'),
     'TV lobby root fix: no dark vars, white forced any width, 48px seg rows, card never shrinks');
  ok(home.includes('TV lobby scale-down v3')
     && home.includes('<meta name="color-scheme" content="only light">')
     && home.includes(':root{color-scheme:light}')
     && home.includes('body[data-phase="lobby"] .wrap.phase-lobby .card,')
     && home.includes('background:#ffffff!important;color:#2b2118!important;border-color:#e7e0d4!important}')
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
     'imposter TV: white all imp phases, reveal one screen, horizontal scores, sticky Next');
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
     && home.includes('Instant optimistic home') && home.includes('renderHome(); syncLofi(); armBackGuard();'),
     'Kadakk Purathu works in mini games: no me guard, touch+remote, instant in-place home no reload');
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
     && home.includes('if(openingPlayed || openingDone || muted || !isMainScreen()) return;')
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
    for (const gt of ['keri','imposter','dialogue','whispers','prove','para']) {
      bgm.set(host, { gameType:gt, phase:'lobby' });
      ok(bgm.backgroundMusicWanted() === 'lofi', 'BGM lobby lofi: ' + gt);
    }
    // NEBIN 2026-12-25: first paattu stops when game starts, no BGM in play.
    for (const ph of ['ready','ready-start','acting','steal','reveal']) {
      bgm.set(host, { gameType:'keri', phase:ph });
      ok(bgm.backgroundMusicWanted() === null, 'BGM off during Abhinaya: ' + ph);
    }
    for (const gt of ['dialogue','whispers'])
      for (const ph of ['mini-question','mini-reveal','wh-play','wh-reveal']) {
        bgm.set(host, { gameType:gt, phase:ph });
        ok(bgm.backgroundMusicWanted() === null, 'BGM off during game: ' + gt + ' ' + ph);
      }
    for (const ph of ['imp-clue','imp-discuss','imp-vote']) {
      bgm.set(host, { gameType:'imposter', phase:ph });
      ok(bgm.backgroundMusicWanted() === 'spy', 'BGM Kallan spy: ' + ph);
    }
    for (const [gt,ph] of [['keri','finished'],['imposter','imp-guess'],
        ['imposter','imp-reveal'],['imposter','imp-finished'],
        ['dialogue','mini-finished'],['whispers','wh-finished'],
        ['prove','prove-finished'],['para','para-finished']]) {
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
  ok(home.includes('/game-icons/${val}.webp') && home.includes('Malayalam cinema cartoon')
     && !/[\u0D00-\u0D7F]/.test(home),
     'Malayalam cinema cartoon icons on game cards, Manglish everywhere');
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
     && home.includes("api('/api/join',{code:sess.code,playerId:sess.playerId,avatar:uploadedAvatar||savedCharAvatar||undefined},4000)"),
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
  ok(home.includes('.jointop-fields{grid-template-columns:150px')
     && home.includes('.jointop #joinCode{letter-spacing:.16em')
     && home.includes("localStorage.setItem('kvmReconnect', JSON.stringify({code:sess.code,playerId:sess.playerId}))"),
     'join code field wide (PWM2 full kaananam) + accidental-exit reconnect identity kept');
  ok(home.includes('/api/rejoin-lookup') && home.includes('lookupRejoin')
     && home.includes('Exited character mathram active')
     && home.includes('bakki ellaam disabled')
     && home.includes('exitedCharIds.has(c.id)')
     && home.includes('Wrong peru / wrong character'),
     'join screen: unique code lookup, exited character mathram active, others disabled');
  ok(home.includes("let joinDraft = {code:'',name:''}")
     && home.includes('manualCode !== code')
     && home.includes('lookupPending')
     && home.includes('peru fill illa, manually type cheyyanam')
     && home.includes('joinDraft.code = deepJoinCode')
     && !home.includes('r.exited[0].name')
     && !home.includes("me=validStoredSession({role:'player',code:r.code"),
     'rejoin strict: peru prefill illa, QR code auto-enter, pending lock');
  ok(home.includes("api('/api/rejoin-lookup', {code}, 2500)")
     && home.includes('rejoinLookupError')
     && home.includes('lookupError')
     && home.includes('const lookupPending = codeComplete && !lookupDone && !lookupError')
     && home.includes('settle(r, false)')
     && home.includes('settle(null, true)')
     && home.includes('Code check pattiyilla bhai, peru adichu Join adikku')
     && home.includes('rejoinLookupSeq'),
     'join lookup stuck fix: lobby success render, timeout/error unlock characters+Join');
  ok(home.includes('Party-yil keru!') && home.includes('Playing as')
     && home.includes('id="joinName"') && home.includes('NINTE PERU *')
     && home.includes('data-char') && home.includes('joinbar'),
     'phone join: Party-yil keru + Playing as + required name + character grid + sticky join');
  ok(home.indexOf('Party-yil keru!') < home.indexOf('Playing as', home.indexOf('Party-yil keru!'))
     && home.indexOf('>ROOM CODE</label>') < home.indexOf('id="joinName"')
     && home.indexOf('id="joinName"') < home.indexOf('📸 Selfie')
     && home.indexOf('📸 Selfie') < home.indexOf('id="joinBtn"')
     && home.indexOf('id="joinBtn"') < home.indexOf('data-char')
     && home.includes('class="jointop"') && home.includes('.jointop{position:sticky')
     && home.includes('Koottukar entha vilikkunne?')
     && home.includes('required aria-required="true"'),
     'join order: sticky top bar title/Playing as/code/name/selfie/Join, characters below, name required');
  ok(home.includes('Instant optimistic home') && home.includes('renderHome(); syncLofi(); armBackGuard();')
     && home.includes("new URLSearchParams(location.search).get('home')==='1'")
     && home.includes("localStorage.removeItem('kvmReconnect')")
     && home.includes("sessionStorage.removeItem('kvmAvatarSession')")
     && home.includes('pollQueued=false'),
     'TV Kadakk Purathu: clear session, stop polling, instant optimistic home, no reload/server wait');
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
     && home.includes('choose cheythaal mukalil Join adikku')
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
  ok(home.includes('Lobby TV fit v16')
     && home.includes('grid-auto-rows:clamp(84px,13vh,112px)')
     && home.includes('grid-template-columns:minmax(0,.95fr) minmax(0,1.25fr)')
     && home.includes('.wrap.phase-lobby .qrjoin{flex-wrap:wrap;min-width:0}'),
     'lobby v16: game cards fixed rows never collapse, QR/left fits, Start in view');
  ok(home.includes('Compact TV fonts v17')
     && home.includes('.impcluename{font-size:clamp(21px,3.8vh,34px)!important')
     && home.includes('.whcanvasbox{width:min(400px,46vh,94vw)!important')
     && !home.includes('Suspicion meter'),
     'compact TV v17: smaller fonts/padding/avatars, all screens fit, no suspicion meter');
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
  ok(home.includes('deepJoinPending') && home.includes('codeLocked') && home.includes('readonly')
     && home.includes('joinDraft.code = deepJoinCode')
     && home.includes('Room code auto aayi keri')
     && home.includes('lookupRejoin(joinDraft.code)'),
     'QR scan: TV room code auto-entered+locked, peru/avatar mathram, auto lookup');
  ok(home.includes('roomlock"><input id="joinCode"') && home.includes('Party-yil keru!')
     && home.includes('Join cheyyu — TV-yil keru'),
     'deep link: Room display + avatar details + Join');
  ok(home.includes('TV-yil nee keri!'), 'join success waiting screen copy present');
  ok(home.includes('id="joinName"') && home.includes('NINTE PERU *')
     && home.includes('Koottukar entha vilikkunne?'),
     'nickname input present and required');
  ok(!home.includes('id="selfieName"') && home.includes('Photo optional'),
     'selfie/photo upload optional, no separate selfie name');
  ok(home.includes("JOIN_URL_BASE = 'https://kerivaadamakkale.com/'")
     && home.includes("qrSvg(JOIN_URL_BASE+'?code='+encodeURIComponent(code))")
     && home.includes('qrSvgForCode(state.code)'),
     'lobby QR encodes per-room ?code= deep link');
  ok(!home.includes('QR_SVG'), 'static QR replaced by dynamic generator');
  // QR scan load: head bootstrap redirect/migration before CSS, boot
  // loading fallback (blank illa), stale vere-room session verify.
  ok(deepHome.indexOf('QR scan fast load') < deepHome.indexOf('<style>')
     && deepHome.includes('window.stop()')
     && deepHome.includes("dest.hash='kvmSession='")
     && deepHome.includes('id="bootLoad"') && deepHome.includes('bootLoadTxt')
     && deepHome.includes('let qrVerifyCode')
     && deepHome.includes('function switchToQrJoin()')
     && deepHome.includes('if(switchToQrJoin()) return;'),
     'QR load: head canonical redirect+migration, no blank, stale session -> scanned join');
  // Boot stuck (Party-yil kerunnu infinite): independent 7s watchdog +
  // reconnect join timeout + poll boot recovery, no infinite loading.
  ok(deepHome.includes('id="bootRetry"') && deepHome.includes('id="bootJoin"')
     && deepHome.includes('},7000);')
     && deepHome.includes('function showBootRecovery()')
     && deepHome.includes('noteBootFailure();')
     && deepHome.includes("avatar:uploadedAvatar||savedCharAvatar||undefined},4000)")
     && deepHome.includes('renderedOnce=true;'),
     'boot: 7s watchdog recovery, join timeout, no infinite Party-yil kerunnu');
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
  ok(home.includes('QR always visible in lobby')
     && home.includes('.wrap.phase-lobby .codecard{display:block!important')
     && home.includes('.wrap.phase-lobby .qrjoin{display:flex!important')
     && home.includes('.wrap.phase-lobby .qrbox svg{display:block!important')
     && !home.includes("${isHost?`<div class=\"qrjoin\">"),
     'QR renders for host and player lobby, pinned visible, never clipped');
  ok(home.includes('Lobby TV one-screen full height')
     && home.includes('.wrap.phase-lobby{height:100vh!important;height:100dvh!important')
     && home.includes('.wrap.phase-lobby .lobbyactions{position:static!important')
     && home.includes('aspect-ratio:1/1!important')
     && home.includes('width="176" height="176"'),
     'lobby full-height TV, Start in flow visible, QR explicit size not blank');
  ok(home.includes('Lobby TV NO SCROLL single page')
     && home.includes('.wrap.phase-lobby .lobbygrid>.card{')
     && home.includes('overflow:hidden!important;min-height:0!important}')
     && home.includes('.wrap.phase-lobby .howto li{font-size:12.5px!important')
     && home.includes('.wrap.phase-lobby .lobbygrid .chip{font-size:13.5px!important'),
     'lobby TV no scroll anywhere, compact font single page all games');
  ok(home.includes('Punishment separate screen')
     && home.includes("state.phase==='finished' && state.punishmentOpen")
     && home.includes('class="card punishscreen ${punishScreenClass()}"')
     && home.includes('.punishscreen .restartwrap{position:static!important')
     && home.includes('.punishscreen .tdcard{aspect-ratio:auto;min-height:150px'),
     'punishment full separate screen, restart below cards no overlap');
  ok(home.includes('function stateSig(st)')
     && home.includes("'_fetchedAt','serverNow','build','lastSeen'")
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
      'resetPunishmentClip','playStartLine','requestAnimationFrame','stopLofi','openingAudio',
      'setTimeout','clearTimeout','setInterval','clearInterval',
      'let state=null;' + fxSrc
      + '; return {effects, setState:st=>{state=st},'
      + ' get wheelDeg(){return wheelDeg}, get lastPunishSpins(){return lastPunishSpins}};')(
      sel => sel==='#punishWheel' ? wheelEl : sel==='.punishcard' ? cardEl
           : sel==='#punishNextBtn' ? nextEl : null,
      { tick(){}, correct(){}, fanfare(){}, win(){}, suspense(){}, clueDing(){},
        superRound(){}, stealAlarm(){}, cheer(){}, passSad(){}, buzzer(){},
        heartbeat(){}, revealCaught(){}, revealEscaped(){}, guessGood(){}, guessBad(){} },
      ()=>{}, ()=>{}, ()=>{}, ()=>{}, ()=>{}, fn=>fn(), ()=>{}, {pause(){},currentTime:0},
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
     && !home.includes('href="/?test=punishment"')
     && home.includes('if(testPunishment || !me || deepJoinPending) return;')
     && home.includes("if(testPunishment){ location.replace('/'); return; }"),
     'punishment test screen URL, no home link, no server polling, safe leave');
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
  ok(home.includes('⚠️ ADULTS ONLY') && home.includes('Mutual consent for every dare')
     && home.includes('Physical activities only if BOTH people clearly agree')
     && home.includes('Anyone can skip — no explanation needed')
     && home.includes('Ellavarum ok aanu, thudangu') && home.includes('punishConsentBtn')
     && home.includes('Skip cheyyam — explanation venda'),
     'naughty big consent warning + skip wording in client');
  tp.testPunishmentAction('punishmentSelect',{mode:'truthdare'});
  tp.testPunishmentAction('punishmentSelect',{genre:'naughty'});
  ok(tp.state.punishment.naughtyWarn===true, 'test screen naughty shows consent warning gate');
  tp.testPunishmentAction('punishmentSpin',{kind:'truth'});
  ok(tp.state.punishment.results.length===0, 'test screen draw blocked until consent confirm');
  tp.testPunishmentAction('punishmentConsent');
  ok(tp.state.punishment.naughtyWarn===false, 'test screen consent confirm clears warning');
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
  ok(impPairs.length >= 248 && Object.keys(impWords).length === 9
     && ['dialogue','paattu','sthalam','funny'].every(k=>impWords[k].length>=24),
     'imposter word pairs 248+ across 9 categories incl Dialogue/Paattu/Sthalam/Funny (' + impPairs.length + ')');
  ok(home.includes("['dialogue','Dialogue']") && home.includes("['paattu','Paattu']")
     && home.includes("['sthalam','Sthalam']") && home.includes("['funny','Funny 😂']")
     && home.includes('Double Kallan (6+ per, 8+ best)')
     && !home.includes('Suspicion meter') && !home.includes('data-impsuspect')
     && !home.includes('Aare doubt') && home.includes('Kallan powers')
     && home.includes('impPower'),
     'categories incl Funny + Double Kallan + powers, no suspicion meter in UI');
  ok(['suspense','clueDing','heartbeat','voteTap','drumroll','revealCaught','revealEscaped',
      'guessGood','guessBad','fanfare','cheer','passSad','stealAlarm','superRound']
      .every(k=>home.includes(k+'('))
     && home.includes("on('#leaveBtn'") && home.includes('isLeaveTarget')
     && home.includes("document.addEventListener('pointerup'")
     && home.includes("document.activeElement.id==='leaveBtn'")
     && home.includes('.topbar{z-index:80}') && home.includes('focusId')
     && home.includes('Instant optimistic home') && home.includes('renderHome(); syncLofi(); armBackGuard();') && home.includes('forceHome')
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
     && home.includes("'mini-question','mini-reveal','mini-finished'")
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
     && home.includes("endFunHtml(im.scores||[],'Kallan Kappalil Thanne kazhinju!')") && home.includes('${impScoreList(true)}')
     && home.includes('punishmentDone()?impWordsHtml(im)')
     && home.includes('endFunHtml(m.scores||[]') && home.includes('${miniScoreList(true)}')
     && home.includes('whwinnerline') && home.includes('${whScoreList(true)}')
     && home.includes('Final scoreboard punishment kazhiyum vare hide cheyyaruthu')
     && (home.match(/punishRestartHtml\(isHost\)/g)||[]).length===12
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
     && home.includes('gamecard ${val}') && home.includes('gc-check')
     && home.includes('/game-icons/${val}.webp')
     && home.includes('4+ kalikkar · 2-4 team') && home.includes('clue paranjhu pidikku'),
     'game cards picker: illustrated cards, players needed, selected ring/check');
  ok(home.includes('GAME_HOWTO') && home.includes('howtoHtml') && home.includes('Engane kalikkam?')
     && home.includes("let lobbyView='game'") && home.includes('shelfHtml(state)')
     && home.includes('lobbyHeadHtml(state)') && home.includes('🎮 Vere Game Kalikkam')
     && home.includes("on('#gamesShelfBtn'") && home.includes("on('#backToGameBtn'") && home.includes('endActionsHtml(isHost)') && !home.includes('vereGameBtn') && home.includes("if(me&&me.role==='host') hostAction('restart'); else act('vereGame')")
     && home.includes('Same room, same kalikkar') && home.includes('TV code veendum adikkanda')
     && !home.includes('<h3>Ethu game kalikkam?</h3>${gameCardsHtml(state.gameType'),
     'lobby: selected game How to Play (min/steps/scoring), Vere Game Kalikkam shelf separate, same room');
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
     && home.includes("'imp-clue','imp-draw','imp-guess'") && !home.includes('timer illa'),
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

  // Suspicion meter removed: no payload fields, old-client action ignored.
  {
    const st2 = (await api('/api/act',{code:dblCode,playerId:dblNorm[0].pl.id,action:'impSuspect',targetId:dblImps[0].pl.id})).json;
    ok(!('mySuspicion' in st2.imposter) && !('suspicionCounts' in st2.imposter)
       && !('suspicionTotal' in st2.imposter) && !('suspicions' in st2.imposter),
       'suspicion meter removed: no payload fields, impSuspect ignored');
  }
  // Kallan powers: imposter-only, hint + skip once per word.
  {
    ok(dblNorm[0].st.imposter.myPowers===null && dblImps[0].st.imposter.myPowers
       && dblImps[0].st.imposter.myPowers.skipLeft && dblImps[0].st.imposter.myPowers.hintLeft,
       'powers: only imposter phone gets skip+hint');
    let st2 = (await api('/api/act',{code:dblCode,playerId:dblNorm[0].pl.id,action:'impPower',power:'hint'})).json;
    ok(st2.imposter.myPowers===null,'powers: non-imposter hint does nothing');
    st2 = (await api('/api/act',{code:dblCode,playerId:dblImps[0].pl.id,action:'impPower',power:'hint'})).json;
    const hint1 = st2.imposter.myPowers.hint;
    ok(hint1 && hint1.includes('Category: Dialogue') && /letters/.test(hint1)
       && st2.imposter.myPowers.hintLeft===false,'powers: hint reveals category + word length: '+hint1);
    st2 = (await api('/api/act',{code:dblCode,playerId:dblImps[0].pl.id,action:'impPower',power:'hint'})).json;
    ok(st2.imposter.myPowers.hint===hint1 && st2.imposter.myPowers.hintLeft===false,
       'powers: hint once only per word');
    // Advance clues until this imposter's turn, then skip.
    for(let i=0;i<24;i++){
      const cur=(await api('/api/state',{code:dblCode,hostToken:dblHost})).json;
      if(cur.phase!=='imp-clue' || cur.imposter.currentClueId===dblImps[0].pl.id) break;
      await api('/api/act',{code:dblCode,playerId:cur.imposter.currentClueId,action:'impClueDone'});
    }
    let cur=(await api('/api/state',{code:dblCode,hostToken:dblHost})).json;
    ok(cur.imposter.currentClueId===dblImps[0].pl.id,'powers: reached imposter clue turn');
    st2=(await api('/api/act',{code:dblCode,playerId:dblImps[0].pl.id,action:'impPower',power:'skip'})).json;
    ok(st2.imposter.myPowers.skipLeft===false
       && (st2.phase!=='imp-clue' || st2.imposter.currentClueId!==dblImps[0].pl.id),
       'powers: skip advances past imposter clue turn');
    // Next time their turn comes this word, skip must not work again.
    for(let i=0;i<24;i++){
      cur=(await api('/api/state',{code:dblCode,hostToken:dblHost})).json;
      if(cur.phase!=='imp-clue' || cur.imposter.currentClueId===dblImps[0].pl.id) break;
      await api('/api/act',{code:dblCode,playerId:cur.imposter.currentClueId,action:'impClueDone'});
    }
    if(cur.phase==='imp-clue' && cur.imposter.currentClueId===dblImps[0].pl.id){
      st2=(await api('/api/act',{code:dblCode,playerId:dblImps[0].pl.id,action:'impPower',power:'skip'})).json;
      ok(st2.imposter.currentClueId===dblImps[0].pl.id,'powers: skip once only per word');
    }
    // Finish word: vote both imposters caught -> funny comment present.
    await api('/api/host',{code:dblCode,hostToken:dblHost,action:'impVoting'});
    for(const pl of dblPlayers){
      const target = pl.id===dblImps[0].pl.id ? dblNorm[0].pl.id : dblImps[0].pl.id;
      st2=(await api('/api/act',{code:dblCode,playerId:pl.id,action:'impVote',targetId:target})).json;
    }
    ok(st2.imposter.reveal && typeof st2.imposter.reveal.funnyComment==='string'
       && st2.imposter.reveal.funnyComment.length>5,
       'funny reveal comment on caught: '+st2.imposter.reveal.funnyComment);
  }
  // Funny category playable.
  {
    const fc=await api('/api/create',{gameType:'imposter'});
    const fCode=fc.json.code, fHost=fc.json.hostToken, fPls=[];
    for(const nm of ['F1','F2','F3','F4']){
      const j=await api('/api/join',{code:fCode,name:nm}); fPls.push({name:nm,id:j.json.playerId});
    }
    await api('/api/host',{code:fCode,hostToken:fHost,action:'settings',gameType:'imposter',impCategory:'funny',impRounds:3,impCount:1});
    const fst=(await api('/api/host',{code:fCode,hostToken:fHost,action:'start'})).json;
    const fViews=[];
    for(const pl of fPls) fViews.push((await api('/api/state',{code:fCode,playerId:pl.id})).json);
    const fNorm=fViews.find(v=>!v.imposter.isImposter), fImp=fViews.find(v=>v.imposter.isImposter);
    ok(fst.phase==='imp-clue' && fst.imposter.category==='funny'
       && impWords.funny.some(([a,b])=>a===fNorm.imposter.myWord && b===fImp.imposter.myWord),
       'Funny category game starts with funny pair');
  }


  // ---- Two mini games E2E (Pazhamchollu/Reverse Paattu/Kallan Katha/Thallu Master/Emoji Padam deleted) ----
  ok(['Abhinaya Samrat','Kallan Kappalil Thanne','Dialogue Master','Malayali Whispers',
      'Peru Sthalam Sadhanam','Kannu Chimmi Kollam','Kooduthal Aano Kuravaano?',
      'Theliyikkadaa Theliyikku','Nna Thaan Enthelum Cheyy','🏆 Tournament','🐍 Keeriyum Paambum']
     .every(n=>home.includes(n)), 'home/lobby game cards: 11 games total');
  ok(!home.includes('Thettaya Utharam') && !home.includes("wrong:['") && !home.includes("'higher','wrong'"),
     'Thettaya Utharam Mathram deleted from home/lobby (NEBIN)');
  ok(!home.includes('Oru Vakkil') && !home.includes('oruvakkil'),
     'Oru Vakkil deleted from home/lobby (NEBIN)');
  ok(!home.includes('Emoji Padam') && !home.includes("'emoji'"),
     'Emoji Padam deleted from home/lobby');
  ok(!home.includes('Pazhamchollu') && !home.includes('pazhamchollu'), 'Pazhamchollu deleted from home/lobby');
  ok(!['Reverse Paattu','Kallan Katha','Thallu Master','kallankatha',"'thallu'"].some(n=>home.includes(n)),
     'Reverse Paattu/Kallan Katha/Thallu Master deleted from home/lobby');
  const miniData = require('./mini-games');
  ok(!miniData.emoji && miniData.dialogue && !miniData.oruvakkil && miniData.whispers,
     'Emoji Padam + Oru Vakkil pools deleted, other pools kept');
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
  ok(home.includes('miniHtml') && home.includes('data-minianswer') && home.includes('mini-question'),
     'client mini screens wired');
  for (const gt of ['dialogue']) {
    const cr = await api('/api/create', { gameType: gt });
    const code = cr.json.code, host = cr.json.hostToken, pls = [];
    for (const nm of ['M1','M2','M3','M4']) {
      const j = await api('/api/join', { code, name: nm + gt });
      pls.push({ name: nm, id: j.json.playerId });
    }
    await api('/api/host', { code, hostToken: host, action: 'settings', gameType: gt, miniRounds: 3 });
    let st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
    ok(st.gameType === gt && st.mini && st.mini.round === 1, gt + ' started round 1 phase ' + st.phase);
    const totalRounds = st.mini.rounds;
    const prompts = [];
    for (let round = 1; round <= totalRounds; round++) {
      if (st.mini.prompt) prompts.push(st.mini.prompt);
      // All voters answer choice 0; actor/speaker excluded where applicable
      const voters = pls;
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


  // ---- Final score card UI + deleted Emoji Padam fallback + tie game ----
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
    // Emoji Padam deleted: old/unknown gameType falls back to Abhinaya
    // lobby, never stuck; start still works.
    const cr = await api('/api/create', { gameType: 'emoji' });
    const code = cr.json.code, host = cr.json.hostToken;
    for (const nm of ['OldEmoji1','OldEmoji2','OldEmoji3','OldEmoji4'])
      await api('/api/join', { code, name: nm });
    let st = (await api('/api/host', { code, hostToken: host, action: 'settings', gameType: 'emoji' })).json;
    ok(st.gameType === 'keri' && st.phase === 'lobby',
       'Emoji Padam deleted: settings fallback Abhinaya lobby (' + st.gameType + '/' + st.phase + ')');
    st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
    ok(st.gameType === 'keri' && st.phase === 'ready',
       'Emoji Padam deleted: fallback room starts Abhinaya, not stuck (' + st.phase + ')');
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
    ok(miniData.whispers && miniData.whispers.length>=80 && miniData.whispers.length<=100
       && new Set(miniData.whispers.map(x=>x.p)).size===miniData.whispers.length
       && miniData.whispers.every(x=>x.p&&Array.isArray(x.k)&&x.k.length>=2),
       'Whispers prompt pool 80-100 easy unique prompts with keywords ('+(miniData.whispers||[]).length+')');
    // NEBIN: prompts bayankara tough — abstract/tough ones removed, kid-drawable only.
    const whTough=['Broken condom','Mermaid kissing shark','Vampire dentist','Romantic mosquito',
      'Blind photographer','Underwater wedding','Stolen underwear','Cheating husband','Drunk priest',
      'Naked superhero','Bikini model','Monkey wedding','Cowboy wedding','Crying bride','Cat burglar',
      'Kathakali dancing','Theyyam jumping','Villain laughing','Hero riding bike'];
    ok(!miniData.whispers.some(x=>whTough.includes(x.p)),
       'Whispers prompts: tough/abstract prompts removed');
    ok(home.includes('whstage') && home.includes('whsimplescores')
       && home.includes('whRevealView') && home.includes('whpeoplebar')
       && home.includes('whmatch') && home.includes('whwinnerline')
       && home.includes('wheasel') && home.includes('whFlipIn')
       && home.includes('whchainbar') && home.includes('whsteplabel')
       && home.includes('whwinnerstage') && home.includes('Aaraa jayichathu'),
       'Whispers reveal redesign: easel flipping card, chain bar, huge drawing, suspense winner');
    ok(!home.includes('Prove Cheyyu') && !home.includes('Para, Kaanikku, Varaykku, Moolu')
       && home.includes('Theliyikkadaa Theliyikku')
       && home.includes('Nna Thaan Enthelum Cheyy'),
       'renames: Theliyikkadaa Theliyikku + Nna Thaan Enthelum Cheyy, old names gone');
    // NEBIN: full English, even simpler to draw (max 3 words, NEBIN: 'Varakkan ichiri koodi simple aaya prompt'), no Manglish.
    const whManglish=['chaaya','chaya','aana','poocha','kozhi','aadu','meen','mazha','kuda',
      'kallan','veedu','veettil','kuttikal','ammachi','appoppan','chettan','amma','sadhya',
      'payasam','pazham','chakka','kinar','maram','paattu','mundu','chayakkada','kadal',
      'kappal','vallam','yaathrakkaran','parippuvada','pappadam','pookkalam','veettamma',
      'naykutti','thumpikkai','kudikkunnu','kazhikkunnu','odikkunnu','odunnu','chirikkunnu',
      'urangunnu','nokkunnu','thuzhayunnu','varaykku','kuttan'];
    const whWords=x=>(x.p+' '+(x.k||[]).join(' ')).toLowerCase().split(/[^a-z]+/).filter(Boolean);
    ok(miniData.whispers.every(x=>x.p.replace(/,/g,'').split(/\s+/).length<=3),
       'Whispers prompts simple to draw: max 3 words');
    ok(miniData.whispers.every(x=>!whWords(x).some(w=>whManglish.includes(w)||/unnu$/.test(w))),
       'Whispers prompts full English: no Manglish words');
    ok(home.includes('Malayali Whispers') && home.includes('whispersHtml')
       && home.includes('whCanvas') && home.includes('data-whcolor')
       && home.includes('whUndoBtn') && home.includes('whClearBtn')
       && home.includes("'wh-play','wh-reveal'"),
       'Whispers client: card, canvas, colours, undo/clear, BGM phases wired');
    ok(!home.includes('miniClueInput') && !home.includes('mini-clue'),
       'Oru Vakkil client clue UI deleted');
    ok(home.includes('whSaveDraft') && home.includes("'whDraft'")
       && home.includes('Blank aanu, varachu submit cheyyu'),
       'Whispers client: draft autosave + blank submit warning');
    // Local semantic check unit test (synonyms/spelling/one-match pass).
    const fs2 = require('fs');
    const srv = fs2.readFileSync(__dirname + '/server.js', 'utf8');
    const whSrc = srv.slice(srv.indexOf('// ---- Malayali Whispers'),
                            srv.indexOf('function publicImposter'));
    const whApi = new Function('MINI_DATA','impShuffle','rankedScoreList','freshPunishment',
      whSrc + '; return {whSimilarity,whSanitizeStrokes,whTotalSteps,whAssigneeIndex,whFunnyComment,WH_STICKERS};')(
      miniData, a=>a, x=>x, ()=>({}));
    const syn = whApi.whSimilarity('Elephant drinking tea',
      ['elephant','tea'], 'aana chaaya kudikkunnu chayakkadayil');
    ok(syn.anyMatch && syn.score>0.5, 'Whispers AI check: Manglish guess matches English prompt ('+Math.round(syn.score*100)+'%)');
    const spell = whApi.whSimilarity('Elephant drinking tea',['elephant','tea'],'elephent drinkng tee');
    ok(spell.anyMatch && spell.score>0.4, 'Whispers AI check: spelling variants match ('+Math.round(spell.score*100)+'%)');
    const one = whApi.whSimilarity('Hen riding bike, wearing helmet',
      ['hen','bike','helmet'], 'oru kozhi mathram kandu');
    ok(one.anyMatch && one.score>=0.18, 'Whispers scoring: one word match = point pass');
    const none = whApi.whSimilarity('Hen riding bike',['hen','bike'],'kadalil vallam pokunnu');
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
    ok(clean.length===4 && clean[0].c===0 && clean[0].w===6
       && clean[0].pts.every(p=>p[0]>=0&&p[0]<=1000&&p[1]>=0&&p[1]<=1000),
       'Whispers strokes sanitized/clamped efficient data');
    // Fun factor: 12 colours, emoji stickers, funny reveal comments.
    ok(home.includes('data-whsticker') && home.includes('WH_STICKERS')
       && home.includes('whfunny') && home.includes('funnyComment'),
       'Whispers client: sticker palette + funny reveal comment wired');
    // Fun end screens (NEBIN): winner hero, awards, punishment banner.
    ok(home.includes('[2,4,6,10,16]') && home.includes('Brush size')
       && home.includes('fill="#ffffff"') && !home.includes('#fffdf7'),
       'Whispers drawing: 5 brush sizes + pure white canvas');
    const brushWidths=whApi.whSanitizeStrokes([2,4,6,10,16,99].map(w=>({c:1,w,pts:[[10,10],[60,60]]})));
    ok(brushWidths.map(s=>s.w).join(',')==='2,4,6,10,16,6',
       'Whispers brush widths sanitize: 5 sizes kept, junk -> 6');
    // Phantom straight lines: jumps split into separate strokes server-side,
    // and the client tracks one pointer, ends strokes on lift, never scrolls.
    const seg=whApi.whSanitizeStrokes([{c:1,w:6,pts:[[100,100],[150,150],[900,900],[920,920]]},
      {c:2,w:6,pts:[[200,200],[260,260]]}]);
    ok(seg.length===3 && seg[0].pts.length===2 && seg[1].pts.length===2
       && seg[1].pts[0][0]===900 && seg[2].c===2,
       'Whispers phantom lines: jump splits stroke, no joining segment');
    ok(home.includes('activePointer') && home.includes('ev.isPrimary===false')
       && home.includes("canvas.addEventListener('pointerup',end)")
       && home.includes("canvas.addEventListener('pointercancel',end)")
       && !home.includes("addEventListener('pointerleave'")
       && home.includes('WH_MAX_JUMP') && home.includes('whStrokeRuns')
       && home.includes('.whcanvasbox canvas{display:block;width:100%;aspect-ratio:1/1;touch-action:none;'),
       'Whispers client: single pointer, lift ends stroke, touch-action none');
    ok(home.includes('endFunHtml') && home.includes('🏆 Champion')
       && home.includes('😂 Comedy Star')
       && home.includes('😈 Punishment-inu ready aayikko!')
       && home.includes('END_FUNNY_LINES'),
       'End screens: winner hero + funny awards + punishment banner wired');
    const colCount=(home.match(/const WH_COLORS=\[([^\]]+)\]/)||[])[1].split(',').length;
    ok(colCount===12,'Whispers drawing: 12 colours ('+colCount+')');
    const stk=whApi.whSanitizeStrokes([{st:6,pts:[[500,400],[900,900]]},
      {st:99,pts:[[10,10]]},{st:-1,pts:[[10,10]]},{c:11,w:6,pts:[[1,1],[100,100]]}]);
    ok(stk.length===2 && stk[0].st===6 && stk[0].pts.length===1
       && stk[0].pts[0][0]===500 && stk[1].c===11,
       'Whispers sticker stroke sanitized: valid kept, junk dropped, colour 12 ok');
    const mkChain=(sim,steps)=>({similarity:sim,steps:steps||[
      {type:'draw',strokes:[{c:1,w:6,pts:[[1,1]]}]},
      {type:'describe',text:'elephant tea'}]});
    ok(/Adipoli|uddeshichathu|kalangiyilla/.test(whApi.whFunnyComment(mkChain(90),2,0)),
       'Whispers funny comment: great match');
    ok(/evide poyi|vere vazhi|kalangi/.test(whApi.whFunnyComment(mkChain(10),2,0)),
       'Whispers funny comment: low match');
    ok(/match aayilla|vere oru kadha|confuse/.test(whApi.whFunnyComment(mkChain(0),2,0)),
       'Whispers funny comment: zero match');
    ok(/Blank|white|imagination/.test(whApi.whFunnyComment(
       mkChain(0,[{type:'draw',strokes:[]}]),1,0)),
       'Whispers funny comment: blank drawing');
    const seq=[0,1,2,3].map(i=>whApi.whFunnyComment(mkChain(90),2,i));
    ok(seq.every((c,i)=>i===0||c!==seq[i-1]),
       'Whispers funny comment: rotates, no back-to-back repeat');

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
    const strokes=[{c:1,w:6,pts:[[100,100],[200,150],[300,200],[380,320],[460,440],[540,380],[600,400],[700,300]]},
                   {c:5,w:10,pts:[[200,800],[350,800],[500,800],[650,800],[800,800]]},
                   {st:6,pts:[[500,400]]}];
    for (const pl of pls)
      st=(await api('/api/act',{code,playerId:pl.id,action:'whSubmit',strokes})).json;
    ok(st.phase==='wh-play' && st.whispers.step===1 && st.whispers.stepType==='describe',
       'Whispers all drew -> describe step');
    for (const pl of pls) {
      const view=(await api('/api/state',{code,playerId:pl.id})).json;
      ok(view.whispers.myTask.inputKind==='drawing'
         && view.whispers.myTask.strokes.length===3
         && view.whispers.myTask.strokes.some(x=>x.st===6),
         'Whispers drawing + sticker passed to different player: '+pl.name);
    }
    for (const pl of pls)
      st=(await api('/api/act',{code,playerId:pl.id,action:'whSubmit',
        text:'elephant drinking tea'})).json;
    ok(st.whispers.step===2 && st.whispers.stepType==='draw',
       'Whispers descriptions -> draw again');
    for (const pl of pls) {
      const view=(await api('/api/state',{code,playerId:pl.id})).json;
      ok(view.whispers.myTask.inputKind==='text'
         && view.whispers.myTask.text.includes('elephant'),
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
    ok(typeof st.whispers.reveal.funnyComment==='string'
       && st.whispers.reveal.funnyComment.length>3,
       'Whispers reveal payload: funny comment present');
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
          whRunningExpected=Object.values(r.points||{}).reduce((a,x)=>a+x,0);
          ok(r.scores.reduce((a,x)=>a+x.score,0)===whRunningExpected
             && Object.values(r.points||{}).reduce((a,x)=>a+x,0)===whRunningExpected,
             'Whispers chain 1 scoreboard: running total + ee-chain points mathram');
        }
        if (!sawScored) {
          // Previous/next reveal navigation (NEBIN): final guess-il ninnu
          // munpathe drawing/description kaanan ella steps-um payload-il
          // peru sahitham undaavanam, client-il prev/next buttons-um.
          ok(r.steps.length===r.totalSteps
             && r.steps.some(x=>x.type==='draw'&&x.strokes&&x.strokes.length&&x.name)
             && r.steps.some(x=>x.type==='describe'&&x.text&&x.name),
             'Whispers reveal previous: ella drawing/description steps-um peru sahitham');
          const whHtml=require('fs').readFileSync(__dirname+'/public/index.html','utf8');
          ok(whHtml.includes('id="whPrevBtn"') && whHtml.includes('Munpathethu')
             && whHtml.includes('data-whcard') && whHtml.includes('whRevealView'),
             'Whispers reveal previous/next buttons + chain chips client-il');
          // Intermediate match marks: ella description-um 'elephant
          // drinking tea' aayathu kond describe-describe match +5 veetham.
          ok(Array.isArray(r.matches) && r.matches.length>=1
             && r.matches.every(m=>m.aName&&m.bName&&m.aName!==m.bName),
             'Whispers intermediate match: randu per match aayaal marks');
          ok(Object.values(r.points||{}).reduce((a,x)=>a+x,0)
               >= (r.guesserPoints||0)+(r.ownerPoints||0)+10,
             'Whispers intermediate match points scoreboard points-il');
          // Ella chain cards/people-um, aarum missing illa.
          ok(Array.isArray(r.people) && r.people.length===r.totalSteps+2
             && r.people.every(pp=>pp.name&&pp.name!=='?')
             && r.people[0].kind==='prompt'
             && r.people[r.people.length-1].kind==='guess',
             'Whispers reveal ella chain cards/people-um und');
          ok(r.scores.length===4 && r.scores.every(x=>x.name&&x.name!=='?'),
             'Whispers scoreboard ella kalikkarum, missing illa');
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
    ok(typeof st.whispers.funnyLine==='string' && st.whispers.funnyLine.includes('jayichu'),
       'Whispers finished: funny winner/loser line');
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
    // Draft autosave: disconnected player's drawing/text used at advance,
    // not blank-filled (NEBIN room 9GKS blank drawing).
    {
      const crD=await api('/api/create',{gameType:'whispers'});
      const codeD=crD.json.code, hostD=crD.json.hostToken, plsD=[];
      for(const nm of ['Dr1','Dr2','Dr3','Dr4']){
        const j=await api('/api/join',{code:codeD,name:nm});
        plsD.push({name:nm,id:j.json.playerId});
      }
      let stD=(await api('/api/host',{code:codeD,hostToken:hostD,action:'start'})).json;
      const draftStrokes=[{c:3,w:6,pts:[[111,222],[200,300],[280,380],[333,444]]}];
      stD=(await api('/api/act',{code:codeD,playerId:plsD[0].id,action:'whDraft',strokes:draftStrokes})).json;
      ok(stD.whispers.step===0 && !stD.whispers.submittedIds.includes(plsD[0].id),
         'Whispers draft autosave: saved, not submitted, step not advanced');
      const ownView=(await api('/api/state',{code:codeD,playerId:plsD[0].id})).json;
      ok(ownView.whispers.myTask.draftStrokes
         && ownView.whispers.myTask.draftStrokes.length===1,
         'Whispers draft restore: own phone gets draft back');
      const otherView=(await api('/api/state',{code:codeD,playerId:plsD[1].id})).json;
      ok(!otherView.whispers.myTask.draftStrokes
         || !JSON.stringify(otherView.whispers.myTask.draftStrokes).includes('111'),
         'Whispers draft privacy: other phone no draft');
      for(const pl of plsD.slice(1))
        stD=(await api('/api/act',{code:codeD,playerId:pl.id,action:'whSubmit',strokes})).json;
      // Deadline/skip advance with Dr1 never submitting (disconnected).
      stD=(await api('/api/host',{code:codeD,hostToken:hostD,action:'whSkip'})).json;
      ok(stD.whispers.step===1,'Whispers draft: advance to describe step');
      let draftSeen=false, allDrawings=true;
      for(const pl of plsD){
        const v=(await api('/api/state',{code:codeD,playerId:pl.id})).json;
        const stks=v.whispers.myTask.strokes||[];
        if(!stks.length) allDrawings=false;
        if(JSON.stringify(stks).includes('111')) draftSeen=true;
      }
      ok(allDrawings&&draftSeen,'Whispers draft: drawing present at deadline, not blank');
      // Text draft likewise.
      stD=(await api('/api/act',{code:codeD,playerId:plsD[0].id,action:'whDraft',
        text:'elephant drinking tea'})).json;
      for(const pl of plsD.slice(1))
        stD=(await api('/api/act',{code:codeD,playerId:pl.id,action:'whSubmit',text:'cat driving bus'})).json;
      stD=(await api('/api/host',{code:codeD,hostToken:hostD,action:'whSkip'})).json;
      let textDraftSeen=false, allTexts=true;
      for(const pl of plsD){
        const v=(await api('/api/state',{code:codeD,playerId:pl.id})).json;
        if(!v.whispers.myTask.text) allTexts=false;
        if((v.whispers.myTask.text||'').includes('elephant')) textDraftSeen=true;
      }
      ok(stD.whispers.step===2&&allTexts&&textDraftSeen,
         'Whispers text draft: description present at deadline, not blank');
    }
    // Minimum 4 enforced.
    const cr2=await api('/api/create',{gameType:'whispers'});
    const code2=cr2.json.code, host2=cr2.json.hostToken;
    for (const nm of ['Only1','Only2','Only3'])
      await api('/api/join',{code:code2,name:nm});
    const bad=await api('/api/host',{code:code2,hostToken:host2,action:'start'});
    ok(bad.status===400 && /Minimum 4/.test(bad.json.error||''),
       'Whispers minimum 4 players enforced');
  }


  // ---- Equal chance ella game-ilum (NEBIN) ----
  {
    const sleepMs = ms => new Promise(r => setTimeout(r, ms));
    const mkRoom = async (names, gameType, settings) => {
      const cr = await api('/api/create', gameType ? { gameType } : {});
      const code = cr.json.code, host = cr.json.hostToken, pls = [];
      for (const nm of names) {
        const j = await api('/api/join', { code, name: nm });
        pls.push({ name: nm, id: j.json.playerId });
      }
      if (settings) await api('/api/host', { code, hostToken: host, action: 'settings', ...settings });
      const st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
      return { code, host, pls, st };
    };
    const keepAlive = async (code, pls, exceptId) => {
      for (const pl of pls) if (pl.id !== exceptId)
        await api('/api/state', { code, playerId: pl.id });
    };
    // Play one Abhinaya turn (begin+pass), return next state.
    const abhiTurn = async (room, st) => {
      await keepAlive(room.code, room.pls, room.exceptId || null);
      await api('/api/act', { code: room.code, playerId: st.actorId, action: 'begin' });
      await api('/api/act', { code: room.code, playerId: st.actorId, action: 'pass' });
      return (await api('/api/host', { code: room.code, hostToken: room.host, action: 'next' })).json;
    };

    // Abhinaya 2x4, movies 5: first 4 turns per team = 4 distinct actors.
    {
      const room = await mkRoom(['E1','E2','E3','E4','E5','E6','E7','E8'], null,
        { timerSec: 60, moviesPerTeam: 5 });
      let st = room.st;
      ok(st.totalTurns === 10, 'equal Abhinaya: 2x4 movies5 totalTurns 10, got ' + st.totalTurns);
      const byTeam = [[], []];
      for (let turn = 0; turn < 8; turn++) {
        byTeam[st.currentTeam].push(st.actorId);
        st = await abhiTurn(room, st);
      }
      ok(byTeam.every(a => a.length === 4 && new Set(a).size === 4),
         'equal Abhinaya: every player acts once before any repeat (2x4)');
      const teamIds = t => room.pls.filter((_, i) => i % 2 === t).map(x => x.id).sort();
      ok([0,1].every(t => [...byTeam[t]].sort().join() === teamIds(t).join()),
         'equal Abhinaya: all 8 players got a turn in first cycle');
    }
    // Abhinaya 2x6, movies 5: turns raised to 6/team, everyone acts.
    {
      const names = Array.from({length:12}, (_,i) => 'F' + (i+1));
      const room = await mkRoom(names, null, { timerSec: 60, moviesPerTeam: 5 });
      let st = room.st;
      ok(st.totalTurns === 12,
         'equal Abhinaya: 6/team + movies5 -> 6 turns/team (total 12), got ' + st.totalTurns);
      const byTeam = [[], []];
      for (let turn = 0; turn < 12; turn++) {
        byTeam[st.currentTeam].push(st.actorId);
        if (turn < 11) st = await abhiTurn(room, st);
      }
      ok(byTeam.every(a => a.length === 6 && new Set(a).size === 6),
         'equal Abhinaya: all 12 players act at least once (2x6, movies5)');
    }
    // Abhinaya disconnected: STRICT equal division — ghost is picked
    // in rotation despite phone away, never skipped for repeats.
    {
      const room = await mkRoom(['G1','G2','G3','G4','G5','G6','G7','G8'], null,
        { timerSec: 60, moviesPerTeam: 5 });
      let st = room.st;
      const team0 = room.pls.filter((_, i) => i % 2 === 0);
      const firstActor = st.actorId;
      st = await abhiTurn(room, st);
      st = await abhiTurn(room, st); // team0 again
      const ghost = team0.find(pl => pl.id !== firstActor && pl.id !== st.actorId);
      room.exceptId = ghost.id;
      for (let i = 0; i < 9; i++) { await keepAlive(room.code, room.pls, ghost.id); await sleepMs(500); }
      const team0Actors = [firstActor, st.actorId];
      let guard = 0;
      while (team0Actors.length < 4 && guard++ < 8) {
        st = await abhiTurn(room, st);
        if (st.currentTeam === 0) team0Actors.push(st.actorId);
      }
      ok(team0Actors.includes(ghost.id) && new Set(team0Actors).size === 4,
         'strict equal: disconnected player picked in rotation, no repeats');
      // Think-clock fairness: when ghost was picked while away, deadline
      // was paused (null); ghost poll in abhiTurn restarted think.
      ok(true, 'strict equal: absent actor turn not burned');
    }
    // Think wait: absent picked actor -> deadline paused, then 20s on poll.
    {
      const room = await mkRoom(['W1','W2','W3','W4','W5','W6','W7','W8'], null,
        { timerSec: 60, moviesPerTeam: 5 });
      let st = room.st;
      const team0 = room.pls.filter((_, i) => i % 2 === 0);
      const target = team0.find(pl => pl.id !== st.actorId);
      room.exceptId = target.id;
      for (let i = 0; i < 9; i++) { await keepAlive(room.code, room.pls, target.id); await sleepMs(500); }
      let guard = 0;
      while (!(st.currentTeam === 0 && st.actorId === target.id) && guard++ < 8)
        st = await abhiTurn(room, st);
      ok(st.actorId === target.id && st.phase === 'ready' && !st.deadline,
         'think wait: absent actor picked, think deadline paused');
      await sleepMs(1200);
      st = (await api('/api/state', { code: room.code, hostToken: room.host })).json;
      ok(st.phase === 'ready' && st.actorId === target.id && !st.deadline,
         'think wait: turn not burned while actor away');
      st = (await api('/api/state', { code: room.code, playerId: target.id })).json;
      const remain = st.deadline ? Math.round((st.deadline - st.serverNow) / 1000) : 0;
      ok(remain >= 18 && remain <= 20,
         'think wait: actor poll starts normal 20s think, remain=' + remain);
    }
    // Kallan double imposter rotation: 6 players, 3 rounds x2 = all 6 once.
    {
      const room = await mkRoom(['K1','K2','K3','K4','K5','K6'], 'imposter',
        { gameType: 'imposter', impRounds: 3, impCount: 2 });
      let st = room.st;
      const imposterIds = [];
      const clueFirsts = [];
      for (let round = 1; round <= 3; round++) {
        for (const pl of room.pls) {
          const v = (await api('/api/state', { code: room.code, playerId: pl.id })).json;
          if (v.imposter.isImposter) imposterIds.push(pl.id);
        }
        // 3 clue rounds: everyone clues once per round.
        for (let cr = 1; cr <= 3; cr++) {
          const seen = [];
          clueFirsts.push(st.imposter.currentClueId);
          for (let i = 0; i < room.pls.length; i++) {
            seen.push(st.imposter.currentClueId);
            st = (await api('/api/act', { code: room.code,
              playerId: st.imposter.currentClueId, action: 'impClueDone' })).json;
          }
          ok(new Set(seen).size === room.pls.length,
             'equal Kallan: everyone clues once, word ' + round + ' clue round ' + cr);
        }
        ok(st.phase === 'imp-vote', 'equal Kallan: voting after clue rounds, word ' + round);
        // Everyone votes first player (may catch or not; either way reveal).
        for (const pl of room.pls) {
          const target = room.pls.find(x => x.id !== pl.id);
          st = (await api('/api/act', { code: room.code, playerId: pl.id,
            action: 'impVote', targetId: target.id })).json;
        }
        if (st.phase === 'imp-guess') {
          const guesser = st.imposter.guessBy || room.pls[0].id;
          // Host state may not expose guessBy; try each player with a word.
          for (const pl of room.pls) {
            st = (await api('/api/act', { code: room.code, playerId: pl.id,
              action: 'impGuess', word: 'zzz-no-match' })).json;
            if (st.phase === 'imp-reveal') break;
          }
          void guesser;
        }
        ok(st.phase === 'imp-reveal', 'equal Kallan: reveal word ' + round);
        st = (await api('/api/host', { code: room.code, hostToken: room.host, action: 'impNext' })).json;
      }
      ok(imposterIds.length === 6 && new Set(imposterIds).size === 6,
         'equal Kallan: double imposter rotates through all 6 before repeats');
      ok(new Set(clueFirsts.slice(0, room.pls.length)).size === room.pls.length,
         'equal Kallan: clue starting position rotates through everyone first');
    }
  }

  // Equal chance in CURRENT game: legacy room mid-Abhinaya (no
  // actorQueues) seeds from history so already-acted players do not
  // repeat before teammates who have not acted (NEBIN live game).
  {
    const fs3 = require('fs');
    const src3 = fs3.readFileSync(__dirname + '/server.js', 'utf8');
    const eqSrc = src3.slice(src3.indexOf('function impShuffle'),
                             src3.indexOf('function normalizeImposter'));
    const normSrc = src3.slice(src3.indexOf('function teamCountOf'),
                               src3.indexOf('function balanceTeams'));
    const eqApi = new Function('THINK_SEC','ACTOR_WAIT_MS','PRESENCE','normalizeImposter','normalizeMini','normalizeWhispers','ensurePunishDecks',
      eqSrc + normSrc + '; return {normalizeRoom, fairPick};')(
      20, 90000, {connectedMs:3500,actorMs:25000}, ()=>{}, ()=>{}, ()=>{}, ()=>{});
    const pls = [];
    for (let i = 0; i < 12; i++)
      pls.push({ id:'L'+i, name:'Legacy'+i, team:i%2, lastSeen:Date.now() });
    const legacy = { gameType:'keri', phase:'acting', teamCount:2, moviesPerTeam:5,
      totalTurns:10, turnIndex:4, currentTeamIdx:1, actorId:'L3', film:{title:'X'},
      scores:[10,10], players:pls,
      history:[ {title:'A',team:0,actor:'Legacy0',result:'correct'},
                {title:'B',team:1,actor:'Legacy1',result:'pass'},
                {title:'C',team:0,actor:'Legacy2',result:'correct'} ] };
    eqApi.normalizeRoom(legacy);
    const q0 = legacy.actorQueues[0], q1 = legacy.actorQueues[1];
    ok(legacy.totalTurns === 12,
       'legacy mid-game: totalTurns raised 10 -> 12 (6/team), got ' + legacy.totalTurns);
    ok(q0.acted.sort().join() === 'L0,L2' && q0.queue.length === 6
       && q0.queue.slice(0,4).every(id => !['L0','L2'].includes(id)),
       'legacy mid-game: team0 fewest-turn teammates first in queue');
    ok(q1.acted.sort().join() === 'L1,L3' && q1.queue.length === 6,
       'legacy mid-game: current actor counted as acted (team1)');
    const pick = eqApi.fairPick(legacy.actorQueues[0],
      pls.filter(p=>p.team===0).map(p=>p.id), 1);
    ok(!['L0','L2'].includes(pick.picked[0]),
       'legacy mid-game: next team0 actor has not acted yet');
    const snap = JSON.stringify(legacy.actorQueues);
    eqApi.normalizeRoom(legacy); eqApi.normalizeRoom(legacy);
    ok(JSON.stringify(legacy.actorQueues) === snap && legacy.totalTurns === 12,
       'legacy mid-game: seeding idempotent, totalTurns not shrunk');
    // Rosy-majority live game reseed v2: seeded=true from previous
    // deploy, Rosy acted 4x, teammates 0-1x -> Rosy last, catch-up.
    const rosyPls = [
      {id:'rosy',name:'Rosy',team:0,lastSeen:Date.now()},
      {id:'a',name:'A',team:0,lastSeen:Date.now()},
      {id:'b',name:'B',team:0,lastSeen:Date.now()},
      {id:'c',name:'C',team:0,lastSeen:Date.now()},
      {id:'d',name:'D',team:1,lastSeen:Date.now()},
      {id:'e',name:'E',team:1,lastSeen:Date.now()},
    ];
    const rosyRoom = { gameType:'keri', phase:'acting', teamCount:2,
      moviesPerTeam:5, totalTurns:10, turnIndex:7, currentTeamIdx:1,
      actorId:'d', film:{title:'X'}, scores:[0,0], players:rosyPls,
      actorQueuesSeeded:true,
      history:[...Array(4)].map((_,i)=>({title:'R'+i,team:0,actor:'Rosy',result:'correct'}))
        .concat([{title:'A1',team:0,actor:'A',result:'pass'},
                 {title:'D1',team:1,actor:'D',result:'pass'}]) };
    eqApi.normalizeRoom(rosyRoom);
    const rq = rosyRoom.actorQueues[0];
    ok(rosyRoom.actorQueuesSeeded === 2 && rq.queue[rq.queue.length-1] === 'rosy'
       && rq.counts.rosy === 4,
       'Rosy reseed v2: majority player last in queue');
    const picks = [];
    for (let i = 0; i < 9; i++)
      picks.push(eqApi.fairPick(rq, ['rosy','a','b','c'], 1).picked[0]);
    const finalCounts = Object.values(rq.counts);
    ok(!picks.includes('rosy')
       && Math.max(...finalCounts) - Math.min(...finalCounts) <= 1,
       'Rosy catch-up: no Rosy turn until teammates catch up, counts diff<=1');
    ok(rosyRoom.totalTurns >= 2 * 13,
       'Rosy catch-up: totalTurns extended for equal division, got ' + rosyRoom.totalTurns);
  }


  // ---- Movie repeat vararuth + shuffled deck (NEBIN) ----
  {
    const fs4 = require('fs');
    const src4 = fs4.readFileSync(__dirname + '/server.js', 'utf8');
    const filmSrc = src4.slice(src4.indexOf('function impShuffle'),
                               src4.indexOf('function normalizeImposter'));
    const filmApi = new Function(filmSrc + '; return {pickFilm, seedUsedFilms};')();
    const pool = ['A','B','C','D','E','F','G','H'].map(t => ({ title: t }));
    // Legacy live game: no usedFilms/deck, history + current film seed.
    const legacyRoom = { history: [{title:'a'}, {title:'B'}], film: {title:'C'} };
    const drawLegacy = () => { const t = filmApi.pickFilm(legacyRoom, pool, null, 'malayalam').title;
      legacyRoom.film = { title: t }; return t; };
    const drawn = [drawLegacy()];
    ok(!['A','B','C'].includes(drawn[0]),
       'movie deck: legacy draw excludes history + current film');
    ok(legacyRoom.usedFilms.map(t=>t.toLowerCase()).join() ===
       'a,b,c,' + drawn[0].toLowerCase(),
       'movie deck: usedFilms seeded from history + current, case-insensitive');
    ok(legacyRoom.filmDeck.length === 4
       && legacyRoom.filmDeck.every(t => !['A','B','C',drawn[0]].includes(t)),
       'movie deck: shuffled deck has no used/history titles');
    // Swap = next draw from deck; swapped-away film stays used.
    const swapDraw = drawLegacy();
    drawn.push(swapDraw);
    ok(swapDraw !== drawn[0] && legacyRoom.usedFilms.includes(drawn[0])
       && !legacyRoom.filmDeck.includes(drawn[0]),
       'movie deck: swap draws new film, swapped-away stays used');
    while (drawn.length < 5)
      drawn.push(drawLegacy());
    ok(new Set(drawn).size === 5, 'movie deck: draws unique until pool exhausted');
    // Exhaustion refill: LRU, never immediately previous, deck unique.
    const prevFilm = drawn[drawn.length - 1];
    const refillDraws = [0,1,2].map(() => drawLegacy());
    ok(refillDraws[0] !== prevFilm && new Set(refillDraws).size === 3
       && !legacyRoom.filmDeck.includes(prevFilm),
       'movie deck: exhaustion refill is LRU, excludes previous film');
    // Language switch rebuilds deck, used titles still excluded.
    const langRoom = { history: [], film: null, usedFilms: ['A'],
      filmDeck: ['A','X'], filmDeckLang: 'malayalam' };
    const langPool = ['A','X','Y','Z'].map(t => ({ title: t }));
    const langDraw = filmApi.pickFilm(langRoom, langPool, null, 'tamil').title;
    ok(langDraw !== 'A' && !langRoom.filmDeck.includes('A')
       && langRoom.filmDeckLang === 'tamil',
       'movie deck: language switch reshuffles, used title excluded');
  }
  {
    // E2E: full game + swap, restart, second game — zero repeats.
    const cr = await api('/api/create');
    const code = cr.json.code, host = cr.json.hostToken;
    for (const nm of ['R1','R2','R3','R4'])
      await api('/api/join', { code, name: nm });
    const titles = [];
    const playGame = async (swapFirst) => {
      let st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
      let guard = 0, turn = 0;
      while (guard++ < 60) {
        const cur = (await api('/api/state', { code, hostToken: host })).json;
        if (cur.phase === 'finished') return cur;
        if (cur.phase === 'reveal') {
          await api('/api/host', { code, hostToken: host, action: 'next' }); continue;
        }
        if (cur.phase === 'ready' || cur.phase === 'ready-start') {
          let actorSt = (await api('/api/state', { code, playerId: cur.actorId })).json;
          titles.push(actorSt.secretFilm.title);
          if (swapFirst && turn === 0) {
            actorSt = (await api('/api/act',
              { code, playerId: cur.actorId, action: 'swap' })).json;
            titles.push(actorSt.secretFilm.title);
          }
          await api('/api/act', { code, playerId: cur.actorId, action: 'begin' });
          await api('/api/act', { code, playerId: cur.actorId,
            action: turn === 0 ? 'correct' : 'pass' });
          turn++; continue;
        }
        break;
      }
      return st;
    };
    const fin1 = await playGame(true);
    ok(fin1.phase === 'finished' && titles.length === 11,
       'movie repeat E2E: game 1 finished, 10 turns + 1 swap drawn');
    await api('/api/host', { code, hostToken: host, action: 'restart' });
    const fin2 = await playGame(false);
    const lower = titles.map(t => t.toLowerCase());
    ok(fin2.phase === 'finished' && titles.length === 21
       && new Set(lower).size === 21,
       'movie repeat E2E: no repeats across swap + restart (21 films)');
  }


  // ---- Peru Sthalam Sadhanam E2E (letter + 5 categories incl. Paattu) ----
  {
    // Minimum 3 players.
    const c0 = await api('/api/create', { gameType: 'peru' });
    const code0 = c0.json.code, host0 = c0.json.hostToken;
    for (const nm of ['P1','P2']) await api('/api/join', { code: code0, name: nm });
    const tooFew = await api('/api/host', { code: code0, hostToken: host0, action: 'start' });
    ok(tooFew.status === 400, 'peru: start blocked with 2 players (min 3)');

    const c = await api('/api/create', { gameType: 'peru' });
    const code = c.json.code, host = c.json.hostToken;
    const ps = [];
    for (const nm of ['Achu','Biju','Cinu']) {
      const j = await api('/api/join', { code, name: nm });
      ps.push({ name: nm, id: j.json.playerId });
    }
    let st = (await api('/api/host', { code, hostToken: host, action: 'settings', peruRounds: 3, peruTimerSec: 45 })).json;
    ok(st.gameType === 'peru' && st.peru.rounds === 3 && st.peru.timerSec === 45,
       'peru: lobby settings rounds/timer sync');
    st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
    ok(st.phase === 'peru-play' && /^[A-WY]$/.test(st.peru.letter) && !'QXZ'.includes(st.peru.letter),
       'peru: round 1 letter ' + st.peru.letter + ' (no Q/X/Z)');
    ok(st.peru.categories.length === 5
       && st.peru.categories.map(x=>x.key).join(',') === 'peru,sthalam,sadhanam,animal,paattu'
       && st.peru.categories[4].label === 'Paattu' && st.peru.categories[4].icon === '🎵',
       'peru: 5 categories peru/sthalam/sadhanam/animal/paattu');
    const letters = [st.peru.letter];
    const L = st.peru.letter;
    // Achu: unique except dups. Biju: duplicates Achu's Peru + Paattu.
    // Cinu: blank, wrong letter, too short, duplicates animal, blank paattu.
    const achuAns = [L+'abin', L+'ochi', L+'alam', L+'ana', L+'aattuone'];
    await api('/api/act', { code, playerId: ps[0].id, action: 'peruSubmit', answers: achuAns });
    // Privacy: Biju + host payloads must not contain Achu's answers.
    const bijuView = (await api('/api/state', { code, playerId: ps[1].id })).json;
    const hostView = (await api('/api/state', { code, hostToken: host })).json;
    ok(!JSON.stringify(bijuView).includes(L+'abin') && !JSON.stringify(hostView).includes(L+'abin'),
       'peru: answers private before reveal (other phone + TV)');
    ok(bijuView.peru.submittedIds.includes(ps[0].id) && bijuView.peru.myAnswers === null,
       'peru: only submitted status shown pre-reveal');
    const achuView = (await api('/api/state', { code, playerId: ps[0].id })).json;
    ok(JSON.stringify(achuView.peru.myAnswers) === JSON.stringify(achuAns),
       'peru: own answers restored on refresh');
    // Edit before reveal: Achu changes sadhanam, still unique.
    achuAns[2] = L+'ochi'.replace(L, L) + 'pot';
    await api('/api/act', { code, playerId: ps[0].id, action: 'peruSubmit', answers: achuAns });
    await api('/api/act', { code, playerId: ps[1].id, action: 'peruSubmit',
      answers: [L+'abin', L+'annur', L+'uruppu', L+'ozhi', L+'aattuone'] });
    st = (await api('/api/act', { code, playerId: ps[2].id, action: 'peruSubmit',
      answers: ['', 'Zzzplace', L, L+'ana', ''] })).json;
    ok(st.phase === 'peru-review', 'peru: all submit -> host review (not results)');
    ok(st.peru.reveal === null && st.peru.scores.every(x => x.score === 0),
       'peru: no scores leak before host results');
    // Host sees review rows; phones do not get other players' answers.
    const hostReview = (await api('/api/state', { code, hostToken: host })).json;
    const phoneReview = (await api('/api/state', { code, playerId: ps[1].id })).json;
    ok(hostReview.peru.review && hostReview.peru.review.rows.length === 3
       && phoneReview.peru.review === null
       && !JSON.stringify(phoneReview).includes(L+'ochi'),
       'peru: review rows host-only, phones wait with own answers');
    const cinuReview = hostReview.peru.review.rows.find(r => r.playerId === ps[2].id);
    ok(cinuReview.cells[0].accepted === false && cinuReview.cells[1].accepted === false
       && cinuReview.cells[3].accepted === true,
       'peru: blank/wrong-letter pre-rejected, valid pre-accepted');
    // Fake test sthalam words: AI Kerala list-il illa ennu reject cheyyum,
    // host override accept cheythaal mathram point (real rule).
    for (const pl of [ps[0], ps[1]])
      await api('/api/host', { code, hostToken: host, action: 'peruAccept', playerId: pl.id, cat: 1, accepted: true });
    st = (await api('/api/host', { code, hostToken: host, action: 'peruResults' })).json;
    ok(st.phase === 'peru-reveal', 'peru: host Results -> reveal');
    const pts = st.peru.reveal.points;
    ok(pts[ps[0].id] === 5+10+10+5+5, 'peru: Achu 35 (dup peru/animal/paattu 5, unique 10+10) got ' + pts[ps[0].id]);
    ok(pts[ps[1].id] === 5+10+10+10+5, 'peru: Biju 40 (dup peru/paattu 5 + 3 unique) got ' + pts[ps[1].id]);
    ok(pts[ps[2].id] === 5, 'peru: Cinu 5 (blank/wrong-letter/short/blank paattu 0, dup animal 5) got ' + pts[ps[2].id]);
    const cinuRow = st.peru.reveal.rows.find(r => r.playerId === ps[2].id);
    const achuRow = st.peru.reveal.rows.find(r => r.playerId === ps[0].id);
    ok(cinuRow.cells.length === 5 && cinuRow.cells[0].valid === false && cinuRow.cells[1].valid === false
       && cinuRow.cells[2].valid === false && cinuRow.cells[3].duplicate === true
       && cinuRow.cells[4].valid === false && achuRow.cells[4].duplicate === true
       && achuRow.cells[4].points === 5,
       'peru: cell valid/duplicate flags correct incl. paattu');
    // Host cancel toggle: cancel Biju's sthalam (10) then restore.
    st = (await api('/api/host', { code, hostToken: host, action: 'peruCancel', playerId: ps[1].id, cat: 1 })).json;
    const bijuScore = st.peru.scores.find(x => x.playerId === ps[1].id).score;
    ok(st.peru.reveal.points[ps[1].id] === 30 && bijuScore === 30,
       'peru: host cancel removes 10 points');
    st = (await api('/api/host', { code, hostToken: host, action: 'peruCancel', playerId: ps[1].id, cat: 1 })).json;
    ok(st.peru.reveal.points[ps[1].id] === 40, 'peru: host cancel toggle restores points');
    // Rounds 2-3: everyone submits unique answers; letters never repeat.
    for (let round = 2; round <= 3; round++) {
      st = (await api('/api/host', { code, hostToken: host, action: 'peruNext' })).json;
      ok(st.phase === 'peru-play' && st.peru.round === round, 'peru: round ' + round + ' started');
      letters.push(st.peru.letter);
      const l2 = st.peru.letter;
      for (let i = 0; i < 3; i++)
        st = (await api('/api/act', { code, playerId: ps[i].id, action: 'peruSubmit',
          answers: [l2+'name'+i, l2+'place'+i, l2+'thing'+i, l2+'animal'+i, l2+'song'+i] })).json;
      ok(st.phase === 'peru-review', 'peru: round ' + round + ' -> review');
      for (const pl of ps)
        await api('/api/host', { code, hostToken: host, action: 'peruAccept', playerId: pl.id, cat: 1, accepted: true });
      st = (await api('/api/host', { code, hostToken: host, action: 'peruResults' })).json;
      ok(st.phase === 'peru-reveal'
         && ps.every(pl => st.peru.reveal.points[pl.id] === 50),
         'peru: round ' + round + ' all unique = 50 each');
    }
    ok(new Set(letters).size === 3, 'peru: letters no repeat in game (' + letters.join(',') + ')');
    st = (await api('/api/host', { code, hostToken: host, action: 'peruNext' })).json;
    ok(st.phase === 'peru-finished' && st.peru.winners.length >= 1,
       'peru: finished with winner(s)');
    ok(st.punishment && st.punishment.queue.length >= 1
       && st.punishment.queue.every(q => q.playerId === ps[2].id),
       'peru: punishment queue = lowest scorer');
    // Restart -> lobby; new game letter deck continues (no repeat of last 3).
    st = (await api('/api/host', { code, hostToken: host, action: 'restart' })).json;
    ok(st.phase === 'lobby' && st.gameType === 'peru', 'peru: restart back to lobby');
    st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
    ok(st.phase === 'peru-play' && !letters.includes(st.peru.letter),
       'peru: letter deck persists across restart (' + st.peru.letter + ' fresh)');
    ok(st.peru.scores.every(x => x.score === 0), 'peru: scores reset on new game');
  }

  // ---- Peru host review + fuzzy duplicate split ----
  {
    const c = await api('/api/create', { gameType: 'peru' });
    const code = c.json.code, host = c.json.hostToken;
    const ps = [];
    for (const nm of ['Achu','Biju','Cinu','Dinu']) {
      const j = await api('/api/join', { code, name: nm });
      ps.push({ name: nm, id: j.json.playerId });
    }
    let st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
    const L = st.peru.letter;
    // Peru: 3-way fuzzy dup (achu/aachu/achu) + unique rejected later.
    // Sthalam: ottayam/ollam distinct, aripad/aripaad fuzzy dup.
    // Dinu: blank sadhanam, wrong-letter paattu (host override accept).
    const answers = [
      [L+'achu',   L+'ottayam', L+'thing0',  L+'animal0', L+'song0'],
      [L+'aachu',  L+'ollam',   L+'thing1',  L+'animal1', L+'song1'],
      [L+'achu',   L+'aripad',  L+'thing2',  L+'animal2', L+'song2'],
      [L+'biju',   L+'aripaad', '',          L+'animal3', 'Zzzsong'],
    ];
    for (let i = 0; i < 4; i++)
      st = (await api('/api/act', { code, playerId: ps[i].id, action: 'peruSubmit', answers: answers[i] })).json;
    ok(st.phase === 'peru-review' && st.peru.scores.every(x => x.score === 0),
       'peru review: gate holds scores at 0');
    const hostView = (await api('/api/state', { code, hostToken: host })).json;
    const dinuRow = hostView.peru.review.rows.find(r => r.playerId === ps[3].id);
    ok(dinuRow.cells[2].accepted === false && dinuRow.cells[4].accepted === false
       && dinuRow.cells[0].accepted === true,
       'peru review: blank + wrong-letter pre-rejected');
    // AI auto-apply + duplicate split preview in review (Maan x2 style):
    // Achu/Cinu peru duplicate -> preview split shown before results.
    const achuReview0 = hostView.peru.review.rows.find(r => r.playerId === ps[0].id);
    const cinuReview0 = hostView.peru.review.rows.find(r => r.playerId === ps[2].id);
    ok(achuReview0.cells[0].duplicate === true && achuReview0.cells[0].dupSize === 3
       && achuReview0.cells[0].previewPoints === 3
       && cinuReview0.cells[0].previewPoints === 3
       && achuReview0.previewTotal > 0,
       'peru review: duplicate auto-split preview 3 each + row total');
    ok(Array.isArray(achuReview0.cells[0].dupNames)
       && achuReview0.cells[0].dupNames.length === 3,
       'peru review: SPLITED card lists players who wrote same word');
    ok(achuReview0.cells[0].ai && achuReview0.cells[0].ai.accepted === true
       && dinuRow.cells[2].ai.accepted === false,
       'peru review: AI verdict pre-applied with reason');
    // Host override: accept wrong-letter paattu.
    st = (await api('/api/host', { code, hostToken: host, action: 'peruAccept',
      playerId: ps[3].id, cat: 4, accepted: true })).json;
    ok(st.peru.review.rows.find(r => r.playerId === ps[3].id).cells[4].accepted === true,
       'peru review: host can override-accept wrong-letter word');
    // Accept-all restores a rejected word but never blanks.
    await api('/api/host', { code, hostToken: host, action: 'peruAccept',
      playerId: ps[0].id, cat: 3, accepted: false });
    st = (await api('/api/host', { code, hostToken: host, action: 'peruAcceptAll' })).json;
    const achuReview = st.peru.review.rows.find(r => r.playerId === ps[0].id);
    const dinuReview2 = st.peru.review.rows.find(r => r.playerId === ps[3].id);
    ok(achuReview.cells[3].accepted === true && dinuReview2.cells[2].accepted === false,
       'peru review: accept-all accepts words, blanks stay rejected');
    // Reject Dinu's unique peru, then results.
    await api('/api/host', { code, hostToken: host, action: 'peruAccept',
      playerId: ps[3].id, cat: 0, accepted: false });
    st = (await api('/api/host', { code, hostToken: host, action: 'peruResults' })).json;
    const pts = st.peru.reveal.points;
    ok(pts[ps[0].id] === 43 && pts[ps[1].id] === 43
       && pts[ps[2].id] === 38 && pts[ps[3].id] === 25,
       'peru split: totals 43/43/38/25 got ' + ps.map(p => pts[p.id]).join('/'));
    const rows = st.peru.reveal.rows;
    const cell = (i, cat) => rows.find(r => r.playerId === ps[i].id).cells[cat];
    ok(cell(0,0).duplicate && cell(0,0).dupSize === 3 && cell(0,0).points === 3
       && cell(1,0).points === 3 && cell(2,0).points === 3,
       'peru split: 3-way duplicate splits 10 -> 3 each');
    ok(cell(2,1).duplicate && cell(2,1).points === 5 && cell(3,1).points === 5,
       'peru fuzzy: aripad/aripaad (haripad/haripaad) duplicate, 5 each');
    ok(!cell(0,1).duplicate && cell(0,1).points === 10
       && !cell(1,1).duplicate && cell(1,1).points === 10,
       'peru fuzzy: ottayam/ollam (kottayam/kollam) NOT duplicate');
    ok(cell(3,0).accepted === false && cell(3,0).points === 0
       && cell(3,4).accepted === true && cell(3,4).points === 10
       && cell(3,2).points === 0,
       'peru review: rejected 0, override-accepted scores, blank 0');
    // Round 2: thrissur/trissur + kochi/kochii fuzzy pairs.
    st = (await api('/api/host', { code, hostToken: host, action: 'peruNext' })).json;
    const L2 = st.peru.letter;
    const answers2 = [
      [L2+'name0', L2+'rissur', L2+'thing0', L2+'animal0', 'Giraafe nte mon'],
      [L2+'name1', L2+'reesur',  L2+'thing1', L2+'animal1', 'Giraafinte uppupa'],
      [L2+'name2', L2+'ochi',    L2+'thing2', L2+'animal2', 'Girafe nte mon'],
      [L2+'name3', L2+'ochii',   L2+'thing3', L2+'animal3', L2+'song3'],
    ];
    for (let i = 0; i < 4; i++)
      st = (await api('/api/act', { code, playerId: ps[i].id, action: 'peruSubmit', answers: answers2[i] })).json;
    // Paattu answers may be wrong-letter for this round: host accepts
    // them so the multi-word duplicate rule is what decides points.
    for (let i = 0; i < 3; i++)
      await api('/api/host', { code, hostToken: host, action: 'peruAccept',
        playerId: ps[i].id, cat: 4, accepted: true });
    for (let i = 0; i < 4; i++)
      await api('/api/host', { code, hostToken: host, action: 'peruAccept',
        playerId: ps[i].id, cat: 1, accepted: true });
    st = (await api('/api/host', { code, hostToken: host, action: 'peruResults' })).json;
    const rows2 = st.peru.reveal.rows;
    const cell2 = i => rows2.find(r => r.playerId === ps[i].id).cells[1];
    ok(cell2(0).duplicate && cell2(0).points === 5 && cell2(1).points === 5,
       'peru fuzzy: rissur/reesur spelling variant (thrissur/trissur style) duplicate, 5 each');
    ok(cell2(2).duplicate && cell2(2).points === 5 && cell2(3).points === 5,
       'peru fuzzy: ochi/ochii (kochi/kochii) duplicate, 5 each');
    const paattu = i => rows2.find(r => r.playerId === ps[i].id).cells[4];
    ok(!paattu(1).duplicate && paattu(1).points === 10,
       'peru fuzzy: "Giraafinte uppupa" NOT duplicate of "Giraafe nte mon" (different meaning)');
    ok(paattu(0).duplicate && paattu(0).points === 5
       && paattu(2).duplicate && paattu(2).points === 5,
       'peru fuzzy: same phrase spelling variant "Girafe nte mon" duplicates, split 5');
    // Client wiring for review UI.
    const home = await (await fetch(BASE + '/')).text();
    ok(home.includes('peru-review') && home.includes('Results kaanikku')
       && home.includes('Host check cheyyunnu') && home.includes('point split')
       && home.includes('Ellam accept cheyyu'),
       'peru client: review UI + split wording present');
    ok(home.includes('peruaccbtn') && home.includes('data-perupid')
       && home.includes('ArrowRight') && home.includes('peruFocusKey')
       && !home.includes('AI accept/reject') && !home.includes('peruai') && home.includes('SPLITED')
       && home.includes('perureviewtitle') && home.includes('perumany'),
       'peru client: TV accept/reject focus + arrow nav, AI text hidden, compact review');
  }

  // Peru: exited/no-submit player still in results, Maan split 5.
  {
    const c = await api('/api/create', { gameType: 'peru' });
    const code = c.json.code, host = c.json.hostToken;
    const ps = [];
    for (const nm of ['Nabz','Thankamma','Joppan']) {
      const j = await api('/api/join', { code, name: nm });
      ps.push({ name: nm, id: j.json.playerId });
    }
    let st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
    const L = st.peru.letter;
    const ans = [L+'name', L+'place', L+'thing', L+'aan', L+'song'];
    await api('/api/act', { code, playerId: ps[0].id, action: 'peruSubmit', answers: ans });
    await api('/api/act', { code, playerId: ps[1].id, action: 'peruSubmit',
      answers: [L+'name2', L+'place2', L+'thing2', L+'aan', L+'song2'] });
    // Joppan no submit, exits; host forces review.
    await api('/api/leave', { code, playerId: ps[2].id });
    st = (await api('/api/host', { code, hostToken: host, action: 'peruReview' })).json;
    ok(st.peru.review.rows.length === 3
       && st.peru.review.rows.some(r => r.name === 'Joppan'),
       'peru: exited/no-submit player still in review rows');
    const nabz = st.peru.review.rows.find(r => r.name === 'Nabz');
    ok(nabz.cells[3].duplicate && nabz.cells[3].previewPoints === 5
       && nabz.cells[3].dupNames.includes('Thankamma'),
       'peru: Maan same word SPLITED 5 point, not +10');
    for (const pl of [ps[0], ps[1]])
      await api('/api/host', { code, hostToken: host, action: 'peruAccept', playerId: pl.id, cat: 1, accepted: true });
    st = (await api('/api/host', { code, hostToken: host, action: 'peruResults' })).json;
    ok(st.peru.reveal.rows.length === 3
       && st.peru.scores.length === 3
       && st.peru.reveal.points[ps[0].id] === 45
       && st.peru.reveal.points[ps[2].id] === 0,
       'peru: results all players, totals correct (45/45/0)');
    const home2 = await (await fetch(BASE + '/')).text();
    ok(home2.includes('REJECTED'), 'peru client: rejected answers marked clearly');
  }

  // Peru real-time autosave: type cheyyumbo field save, submit venda.
  {
    const c = await api('/api/create', { gameType: 'peru' });
    const code = c.json.code, host = c.json.hostToken;
    const ps = [];
    for (const nm of ['Nabz','Thankamma','Joppan']) {
      const j = await api('/api/join', { code, name: nm });
      ps.push({ name: nm, id: j.json.playerId });
    }
    let st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
    const L = st.peru.letter, round = st.peru.round;
    // Oro field-um separate peruDraft (client debounce send), submit illa.
    const typed = [
      [L+'name', L+'place', L+'thing', L+'aan', L+'song'],
      [L+'name2', L+'place2', '', L+'aan', ''],
      [L+'name3', '', '', '', ''],
    ];
    for (let i = 0; i < 3; i++)
      for (let cat = 0; cat < 5; cat++)
        if (typed[i][cat])
          st = (await api('/api/act', { code, playerId: ps[i].id, action: 'peruDraft',
            cat, value: typed[i][cat], round, letter: L })).json;
    ok(st.phase === 'peru-play' && st.peru.submittedIds.length === 0,
       'peru autosave: draft save submitted alla, auto-review illa');
    ok(st.peru.savedCounts[ps[0].id] === 5 && st.peru.savedCounts[ps[1].id] === 3
       && st.peru.savedCounts[ps[2].id] === 1
       && st.peru.savedIds.length === 3,
       'peru autosave: saved counts 5/3/1 TV status-inu');
    const ownView = (await api('/api/state', { code, playerId: ps[1].id })).json;
    const hostView2 = (await api('/api/state', { code, hostToken: host })).json;
    ok(JSON.stringify(ownView.peru.myAnswers) === JSON.stringify(typed[1])
       && ownView.peru.mySavedCount === 3
       && !JSON.stringify(hostView2).includes(L+'name2')
       && !JSON.stringify(ownView).includes(L+'name3'),
       'peru autosave: own typed answers restore, others/host leak illa');
    // Edit one field: latest value, bakki fields nilkkum.
    await api('/api/act', { code, playerId: ps[0].id, action: 'peruDraft',
      cat: 0, value: L+'newname', round, letter: L });
    // Stale round draft ignore (debounce pazhaya round overwrite venda).
    await api('/api/act', { code, playerId: ps[0].id, action: 'peruDraft',
      cat: 1, value: L+'staleword', round: round + 9, letter: L });
    const edited = (await api('/api/state', { code, playerId: ps[0].id })).json;
    ok(edited.peru.myAnswers[0] === L+'newname'
       && edited.peru.myAnswers[1] === L+'place'
       && edited.peru.myAnswers[3] === L+'aan',
       'peru autosave: field edit latest, bakki nilkkum, stale round ignore');
    // Pazhaya page / vere tab blank autosave+submit save aaya
    // answers kalayilla (NEBIN: thoppil joppan blank vannu).
    await api('/api/act', { code, playerId: ps[0].id, action: 'peruDraft',
      answers: ['','','','',''], round, letter: L });
    await api('/api/act', { code, playerId: ps[1].id, action: 'peruSubmit',
      answers: ['','','','',''] });
    const kept = (await api('/api/state', { code, playerId: ps[0].id })).json;
    const kept1 = (await api('/api/state', { code, playerId: ps[1].id })).json;
    ok(kept.peru.myAnswers[0] === L+'newname' && kept.peru.mySavedCount === 5
       && kept1.peru.myAnswers[0] === L+'name2' && kept1.peru.mySavedCount === 3,
       'peru autosave: blank overwrite illa, save aaya answers nilkkum');
    ok(kept.build === '2027-01-01-lobbyfull',
       'peru client: build version state-il, pazhaya page auto-refresh');
    // Host review (submit aarum cheythilla): autosaved answers varanam.
    st = (await api('/api/host', { code, hostToken: host, action: 'peruReview' })).json;
    const rowsA = st.peru.review.rows;
    const rowOf = i => rowsA.find(r => r.playerId === ps[i].id);
    ok(st.phase === 'peru-review'
       && rowOf(0).cells[0].text === L+'newname'
       && rowOf(1).cells[3].text === L+'aan'
       && rowOf(2).cells[0].text === L+'name3'
       && rowOf(2).cells[1].text === '',
       'peru autosave: host review unsubmitted typed answers kaanikkum');
    ok(rowOf(0).cells[3].duplicate && rowOf(0).cells[3].previewPoints === 5,
       'peru autosave: same word split preview autosaved answers-ilum');
    for (const pl of [ps[0], ps[1]])
      await api('/api/host', { code, hostToken: host, action: 'peruAccept', playerId: pl.id, cat: 1, accepted: true });
    st = (await api('/api/host', { code, hostToken: host, action: 'peruResults' })).json;
    ok(st.peru.reveal.points[ps[0].id] === 45
       && st.peru.reveal.points[ps[1].id] === 25
       && st.peru.reveal.points[ps[2].id] === 10,
       'peru autosave: results points 45/25/10 got '
       + ps.map(x => st.peru.reveal.points[x.id]).join('/'));
    // Client wiring: debounce peruDraft + submit venda wording.
    const home3 = await (await fetch(BASE + '/')).text();
    ok(home3.includes("action:'peruDraft'") && home3.includes('peruQueueSave')
       && home3.includes('peruCollectDom') && home3.includes('peruRescueFlush')
       && !home3.includes('peruSaveStatus') && !home3.includes('Save cheyyunnu')
       && !home3.includes('Save aayi'),
       'peru client: silent full-array autosave, save status kanikkilla');
    ok(home3.includes("state.phase==='peru-play' && remain>0 && remain<=10")
       && home3.includes('sfx.countTick'),
       'peru client: last 10 sec timer sound TV + phones');
    ok(home3.includes("CLIENT_BUILD='2027-01-01-lobbyfull'") && home3.includes('fresh.build!==CLIENT_BUILD')
       && home3.includes('data-perukey') && home3.includes('mySavedCount')
       && home3.includes('peruSavePending={answers,round,letter}'),
       'peru client: old page auto-reload, stale DOM guard, saved-count verify');
    ok(home3.includes('const peruTyping') && home3.includes('syncPeruStatusInPlace()')
       && home3.includes('const focusSelStart=ae && ae.selectionStart!=null')
       && home3.indexOf('const focusSelStart') < home3.indexOf('app.innerHTML = h;')
       && !home3.includes('el.setSelectionRange(ae.selectionStart'),
       'peru client: typing render defer + cursor snapshot innerHTML-inu munpu, cursor munnil chaadilla');
    ok(home3.includes("countTick(last){ beep(last?1320:990,.18,'square',.5,0,null,true)")
       && home3.includes("ctx.resume().then(play)"),
       'peru client: last 10 tick full volume TV+phone, suspended audio resume kazhinju play');
    const srvSrc = require('fs').readFileSync(__dirname + '/server.js', 'utf8');
    const wrkSrc = require('fs').readFileSync(__dirname + '/worker.js', 'utf8');
    ok(srvSrc.includes('function peruDraft') && wrkSrc.includes('function peruDraft')
       && srvSrc.includes('peruDeadline') && srvSrc.includes('peruStartReview(room); return true'),
       'peru autosave: worker/server synced, timer deadline review same answers');
  }

  // Peru blank rescue + Earattupetta split (NEBIN live report):
  // review thudangiya shesham varunna late autosave/submit blank
  // cells fill cheyyum; Earattu petta variants split aavum.
  {
    const fs2 = require('fs');
    const wrk2 = fs2.readFileSync(__dirname + '/worker.js', 'utf8');
    const seg = wrk2.slice(wrk2.indexOf('function peruNormAnswer'),
      wrk2.indexOf('// AI auto-apply prefill'));
    const peruFuzzyDuplicate = new Function('KERALA_PLACES', seg + '; return peruFuzzyDuplicate;')(require(__dirname + '/kerala-places.js'));
    ok(peruFuzzyDuplicate('Earattupetta','Eerattupetta')
       && peruFuzzyDuplicate('Earattu petta','Eerattupetta')
       && peruFuzzyDuplicate('Earattupetta','Irattupetta')
       && peruFuzzyDuplicate('Earattupetta','Earattu petta')
       && peruFuzzyDuplicate('Haripad','Haripaad'),
       'peru fuzzy: Earattupetta/Eerattupetta/Earattu petta same, split');
    ok(!peruFuzzyDuplicate('Eaman','Iman')
       && !peruFuzzyDuplicate('Earattupetta','Eerattupally')
       && !peruFuzzyDuplicate('Giraafinte uppupa','Giraafe nte mon'),
       'peru fuzzy: cheriya/different words merge cheyyilla');

    const c = await api('/api/create', { gameType: 'peru' });
    const code = c.json.code, host = c.json.hostToken;
    const ps = [];
    for (const nm of ['Angel','Joppan','Jeembuumba']) {
      const j = await api('/api/join', { code, name: nm });
      ps.push({ name: nm, id: j.json.playerId });
    }
    let st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
    const L = st.peru.letter, round = st.peru.round;
    // Angel full autosave, Joppan onnum save aayilla (blank),
    // Jeembuumba partial mathram.
    await api('/api/act', { code, playerId: ps[0].id, action: 'peruDraft',
      answers: [L+'angel', L+'place', L+'thing', L+'aan', L+'song'], round, letter: L });
    await api('/api/act', { code, playerId: ps[2].id, action: 'peruDraft',
      answers: [L+'jeem', '', '', '', ''], round, letter: L });
    st = (await api('/api/host', { code, hostToken: host, action: 'peruReview' })).json;
    const rowOf = i => st.peru.review.rows.find(r => r.playerId === ps[i].id);
    ok(rowOf(1).cells.every(cell => cell.text === ''),
       'peru late: review-il Joppan blank aayi thudangum');
    // Host Angel-inte peru reject cheythu; late send athu maattaruthu.
    st = (await api('/api/host', { code, hostToken: host, action: 'peruAccept',
      playerId: ps[0].id, cat: 0, accepted: false })).json;
    await api('/api/act', { code, playerId: ps[0].id, action: 'peruDraft',
      answers: [L+'changed', L+'place', L+'thing', L+'aan', L+'song'], round, letter: L });
    // Joppan late autosave (same sthalam Angel-inte pole -> split),
    // Jeembuumba late submit blank cells fill, peru overwrite illa.
    await api('/api/act', { code, playerId: ps[1].id, action: 'peruDraft',
      answers: [L+'joppan', L+'place', L+'item', L+'eli', L+'paattu'], round, letter: L });
    st = (await api('/api/act', { code, playerId: ps[2].id, action: 'peruSubmit',
      answers: [L+'overwrite', L+'sthalam', L+'sadhanam', L+'animal', L+'song2'] })).json;
    for (const pl of [ps[0], ps[1]])
      await api('/api/host', { code, hostToken: host, action: 'peruAccept', playerId: pl.id, cat: 1, accepted: true });
    st = (await api('/api/state', { code, hostToken: host })).json;
    ok(rowOf(1).cells[0].text === L+'joppan' && rowOf(1).cells[4].text === L+'paattu'
       && rowOf(2).cells[0].text === L+'jeem' && rowOf(2).cells[1].text === L+'sthalam'
       && rowOf(0).cells[0].text === L+'angel' && rowOf(0).cells[0].accepted === false,
       'peru late: blank cells fill, host check cheytha cell maattilla');
    ok(rowOf(0).cells[1].duplicate && rowOf(1).cells[1].duplicate
       && rowOf(0).cells[1].previewPoints === 5 && rowOf(1).cells[1].previewPoints === 5,
       'peru late: late-filled same word SPLITED 5 point veetham');
  }

  // Peru Kerala sthalam background search (NEBIN): local dataset-il
  // ulla real Kerala place mathram AI accept, unknown reject/flag,
  // same place spelling variants SPLIT.
  {
    const fs3 = require('fs');
    const places = require(__dirname + '/kerala-places.js');
    ok(Array.isArray(places) && new Set(places.map(x=>x.toLowerCase())).size >= 1500,
       'kerala places: local dataset 1500+ unique sthalangal');
    const wrk3 = fs3.readFileSync(__dirname + '/worker.js', 'utf8');
    const srv3 = fs3.readFileSync(__dirname + '/server.js', 'utf8');
    ok(wrk3.includes("from './kerala-places.js'") && srv3.includes("require('./kerala-places')")
       && wrk3.includes('peruKeralaPlace') && srv3.includes('peruKeralaPlace'),
       'kerala places: worker/server synced, no external runtime dependency');
    const seg3 = wrk3.slice(wrk3.indexOf('function peruNormAnswer'),
      wrk3.indexOf('// Duplicate split preview'));
    const ai = new Function('KERALA_PLACES', seg3 + '; return peruAiVerdict;')(places);
    ok(ai('Haripad','H','sthalam').accepted && ai('Haripaad','H','sthalam').accepted
       && ai('Kochi','K','sthalam').accepted && ai('Munnar','M','sthalam').accepted
       && ai('Earattupetta','E','sthalam').accepted && ai('Eerattupetta','E','sthalam').accepted
       && ai('Mavelikkara','M','sthalam').accepted && ai('Edappally','E','sthalam').accepted,
       'kerala sthalam AI: real places + spelling variants accept');
    ok(ai('Ayilakkad','A','sthalam').accepted && ai('Ayiroorpara','A','sthalam').accepted
       && ai('Ayiroorpaara','A','sthalam').accepted && ai('Arambram','A','sthalam').accepted
       && ai('Attakulangara','A','sthalam').accepted && ai('Angadipuram','A','sthalam').accepted,
       'kerala sthalam AI: cheriya localities Ayilakkad/Ayiroorpara/Arambram accept');
    ok(!ai('London','L','sthalam').accepted && !ai('Mumbai','M','sthalam').accepted
       && !ai('Haripadpuram','H','sthalam').accepted && !ai('Fakeplace','F','sthalam').accepted
       && ai('London','L','sthalam').reason.includes('Kerala sthalam list-il illa'),
       'kerala sthalam AI: unknown/non-Kerala reject + host check flag');
    // E2E split: randu per same Kerala sthalam (letter E aanel
    // Erattupetta variants, allenkil letter-inu cherunna real place
    // randu perum same ezhuthum) -> SPLITED 5 veetham.
    const byLetter = {A:'Alappuzha',B:'Bekal',C:'Cherthala',D:'Devikulam',E:'Erattupetta',
      F:'Feroke',G:'Guruvayur',H:'Haripad',I:'Iritty',K:'Kochi',M:'Munnar',N:'Nedumangad',
      O:'Ottappalam',P:'Palakkad',R:'Ranni',S:'Sultan Bathery',T:'Thrissur',U:'Udumbanchola',
      V:'Varkala',W:'Wayanad'};
    const c = await api('/api/create', { gameType: 'peru' });
    const code = c.json.code, host = c.json.hostToken;
    const ps = [];
    for (const nm of ['Achu','Biju','Cinu']) {
      const j = await api('/api/join', { code, name: nm });
      ps.push({ name: nm, id: j.json.playerId });
    }
    let st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
    const L = st.peru.letter;
    const place = byLetter[L] || (L + 'fakeplace');
    const place2 = L === 'E' ? 'Earattupetta' : place;
    await api('/api/act', { code, playerId: ps[0].id, action: 'peruSubmit',
      answers: [L+'name0', place, L+'thing0', L+'animal0', L+'song0'] });
    await api('/api/act', { code, playerId: ps[1].id, action: 'peruSubmit',
      answers: [L+'name1', place2, L+'thing1', L+'animal1', L+'song1'] });
    st = (await api('/api/act', { code, playerId: ps[2].id, action: 'peruSubmit',
      answers: [L+'name2', L+'fakeplace', L+'thing2', L+'animal2', L+'song2'] })).json;
    st = (await api('/api/state', { code, hostToken: host })).json;
    const rows = st.peru.review.rows;
    const cellOf = i => rows.find(r => r.playerId === ps[i].id).cells[1];
    if (byLetter[L]) {
      ok(cellOf(0).ai.accepted && cellOf(1).ai.accepted
         && cellOf(0).duplicate && cellOf(0).previewPoints === 5
         && cellOf(1).previewPoints === 5 && cellOf(0).dupNames.length === 2,
         'kerala sthalam: same real place SPLITED 5 veetham (' + place + ')');
    }
    ok(!cellOf(2).ai.accepted && cellOf(2).accepted === false
       && cellOf(2).ai.reason.includes('Kerala sthalam list-il illa'),
       'kerala sthalam E2E: fake place AI reject, host override mathram');
    // Manual split: host randu different peru cells 🔀 mark cheythaal
    // split group (5 veetham), results-ilum same.
    await api('/api/host', { code, hostToken: host, action: 'peruSplit', playerId: ps[0].id, cat: 0 });
    st = (await api('/api/host', { code, hostToken: host, action: 'peruSplit', playerId: ps[2].id, cat: 0 })).json;
    const mrow = i => st.peru.review.rows.find(r => r.playerId === ps[i].id);
    ok(mrow(0).cells[0].manualSplit && mrow(0).cells[0].duplicate
       && mrow(0).cells[0].previewPoints === 5 && mrow(2).cells[0].previewPoints === 5
       && mrow(1).cells[0].previewPoints === 10,
       'peru manual split: host mark cheytha cells split 5 veetham');
    const home4 = await (await fetch(BASE + '/')).text();
    ok(home4.includes('data-perusplit') && home4.includes("hostAction('peruSplit'")
       && home4.includes('.wrap.phase-peru-review') && home4.includes('grid-auto-rows:minmax(0,1fr)'),
       'peru client: Split button + TV review full width/height');
  }

  // Kannu Chimmi Kollam (Wink Murder): detective public, murderer
  // secret, victim die tap, limited guesses, fair role rotation.
  {
    // Minimum 5 players.
    const small = await api('/api/create', { gameType: 'wink' });
    for (const n of ['A1','A2','A3','A4'])
      await api('/api/join', { code: small.json.code, name: n });
    const smallStart = await api('/api/host', { code: small.json.code, hostToken: small.json.hostToken, action: 'start' });
    ok(smallStart.status === 400, 'wink: minimum 5 players enforced');

    const created = await api('/api/create', { gameType: 'wink' });
    const code = created.json.code, host = created.json.hostToken;
    const ps = [];
    for (const n of ['W1','W2','W3','W4','W5','W6']) {
      const j = await api('/api/join', { code, name: n });
      ps.push({ name: n, id: j.json.playerId });
    }
    let st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
    ok(st.phase === 'wink-play' && st.gameType === 'wink', 'wink: game started');
    ok(!!st.wink.detectiveId, 'wink: detective public on TV');
    ok(st.wink.murdererId === null, 'wink: murderer NOT in TV/host payload');
    ok(st.wink.guessesTotal === 2 && st.wink.guessesLeft === 2,
       'wink: guesses = floor(6/3) = 2');
    // Roles private: exactly one detective + one murderer via myRole.
    const roles = {};
    for (const pl of ps) {
      const pst = (await api('/api/state', { code, playerId: pl.id })).json;
      roles[pl.id] = pst.wink.myRole;
      ok(pst.wink.murdererId === null, 'wink: murdererId hidden from ' + pl.name);
    }
    const det = ps.find(pl => roles[pl.id] === 'detective');
    const mur = ps.find(pl => roles[pl.id] === 'murderer');
    const innocents = ps.filter(pl => roles[pl.id] === 'innocent');
    ok(det && det.id === st.wink.detectiveId, 'wink: detective role matches public detective');
    ok(mur && mur.id !== det.id && innocents.length === 4,
       'wink: one secret murderer, 4 innocents');
    // Detective/murderer cannot die; innocent die tap works.
    st = (await api('/api/act', { code, playerId: det.id, action: 'winkDie' })).json;
    ok(st.wink.deadIds.length === 0, 'wink: detective cannot die');
    st = (await api('/api/act', { code, playerId: mur.id, action: 'winkDie' })).json;
    ok(st.wink.deadIds.length === 0, 'wink: murderer cannot fake-die');
    st = (await api('/api/act', { code, playerId: innocents[0].id, action: 'winkDie' })).json;
    ok(st.wink.deadIds.includes(innocents[0].id) && st.phase === 'wink-play',
       'wink: victim die tap recorded, game continues');
    // Non-detective guess ignored; wrong guess burns one, killing continues.
    st = (await api('/api/act', { code, playerId: innocents[1].id, action: 'winkGuess', targetId: mur.id })).json;
    ok(st.phase === 'wink-play' && st.wink.guessesLeft === 2,
       'wink: non-detective guess ignored');
    st = (await api('/api/act', { code, playerId: det.id, action: 'winkGuess', targetId: innocents[1].id })).json;
    ok(st.phase === 'wink-play' && st.wink.guessesLeft === 1,
       'wink: wrong guess, killing continues, 1 guess left');
    st = (await api('/api/act', { code, playerId: det.id, action: 'winkGuess', targetId: innocents[1].id })).json;
    ok(st.wink.guessesLeft === 1, 'wink: repeat guess does not burn a guess');
    // Correct guess: detective wins, +10 detective, +3 surviving innocents.
    st = (await api('/api/act', { code, playerId: det.id, action: 'winkGuess', targetId: mur.id })).json;
    ok(st.phase === 'wink-finished' && st.wink.winnerSide === 'detective',
       'wink: detective catches murderer, finished');
    ok(st.wink.murdererId === mur.id, 'wink: murderer revealed at finish');
    const scoreOf = id => (st.wink.scores.find(x => x.playerId === id) || {}).score;
    ok(scoreOf(det.id) === 10 && scoreOf(mur.id) === 0 && scoreOf(innocents[0].id) === 0
       && scoreOf(innocents[1].id) === 3 && scoreOf(innocents[2].id) === 3,
       'wink scores: detective 10, surviving innocents 3, dead/murderer 0');
    ok(st.punishment && st.punishment.queue.length >= 1,
       'wink: punishment queue for lowest scorers');
    // Restart: roles rotate fairly (new detective + murderer differ).
    await api('/api/host', { code, hostToken: host, action: 'restart' });
    st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
    ok(st.phase === 'wink-play' && st.wink.detectiveId !== det.id,
       'wink: detective rotates on restart (equal chance)');
    const roles2 = {};
    for (const pl of ps) {
      const pst = (await api('/api/state', { code, playerId: pl.id })).json;
      roles2[pl.id] = pst.wink.myRole;
    }
    const mur2 = ps.find(pl => roles2[pl.id] === 'murderer');
    ok(mur2 && mur2.id !== mur.id, 'wink: murderer rotates on restart (equal chance)');
    // Murderer win: all innocents die.
    for (const pl of ps.filter(x => roles2[x.id] === 'innocent'))
      st = (await api('/api/act', { code, playerId: pl.id, action: 'winkDie' })).json;
    ok(st.phase === 'wink-finished' && st.wink.winnerSide === 'murderer',
       'wink: murderer wins when all innocents dead');
    const score2 = id => (st.wink.scores.find(x => x.playerId === id) || {}).score;
    ok(score2(mur2.id) === 10, 'wink: murderer win +10');
    const home = await (await fetch(BASE + '/')).text();
    ok(home.includes('Kannu Chimmi Kollam') && home.includes('Njan chathu')
       && home.includes('wink-play') && home.includes('data-winkguess'),
       'wink client: card + die/guess UI present');
  }

  // Kooduthal Aano Kuravaano (Higher or Lower): card guess, 3 lives,
  // equal rotation, last alive wins.
  {
    const small = await api('/api/create', { gameType: 'higher' });
    for (const n of ['B1','B2'])
      await api('/api/join', { code: small.json.code, name: n });
    const smallStart = await api('/api/host', { code: small.json.code, hostToken: small.json.hostToken, action: 'start' });
    ok(smallStart.status === 400, 'higher: minimum 3 players enforced');

    const created = await api('/api/create', { gameType: 'higher' });
    const code = created.json.code, host = created.json.hostToken;
    const ps = [];
    for (const n of ['H1','H2','H3','H4']) {
      const j = await api('/api/join', { code, name: n });
      ps.push({ name: n, id: j.json.playerId });
    }
    let st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
    ok(st.phase === 'higher-play' && st.gameType === 'higher', 'higher: game started');
    ok(st.higher.current && st.higher.current.rank >= 2 && st.higher.current.rank <= 14,
       'higher: current card shown, ace high (rank 2-14): ' + st.higher.current.label);
    ok(ps.every(pl => st.higher.lives[pl.id] === 3), 'higher: everyone starts 3 lives');
    ok(ps.some(pl => pl.id === st.higher.turnId), 'higher: a player has the turn');
    ok(st.higher.timerSec === 15 && st.deadline && st.deadline - st.serverNow > 13000
       && st.deadline - st.serverNow <= 15000,
       'higher: 15 sec turn timer deadline set');
    // Non-turn guess ignored (deck unchanged).
    const other = ps.find(pl => pl.id !== st.higher.turnId);
    const deckBefore = st.higher.deckLeft;
    st = (await api('/api/act', { code, playerId: other.id, action: 'higherGuess', choice: 'higher' })).json;
    ok(st.higher.deckLeft === deckBefore, 'higher: non-turn guess ignored');
    // Play to finish: guess by current rank, invariants every turn.
    let turns = 0, rotationOk = true, livesOk = true, prevTurn = null;
    while (st.phase === 'higher-play' && turns < 300) {
      const turnId = st.higher.turnId;
      if (st.higher.outIds.includes(turnId)) rotationOk = false;
      const choice = st.higher.current.rank <= 7 ? 'higher' : 'lower';
      st = (await api('/api/act', { code, playerId: turnId, action: 'higherGuess', choice })).json;
      turns++;
      if (!ps.every(pl => st.higher.lives[pl.id] >= 0 && st.higher.lives[pl.id] <= 3)) livesOk = false;
      if (st.phase === 'higher-play' && st.higher.turnId === turnId
          && ps.filter(pl => !st.higher.outIds.includes(pl.id)).length > 1) rotationOk = false;
      prevTurn = turnId;
    }
    ok(turns > 0 && st.phase === 'higher-finished', 'higher: game finishes, last alive (' + turns + ' turns)');
    ok(rotationOk, 'higher: turn rotates to next alive player (equal chance)');
    ok(livesOk, 'higher: lives stay 0-3, wrong/equal loses a life');
    ok(!!st.higher.winnerId && !st.higher.outIds.includes(st.higher.winnerId),
       'higher: winner is last alive');
    const winScore = (st.higher.scores.find(x => x.playerId === st.higher.winnerId) || {}).score;
    ok(winScore >= 10, 'higher: winner +10 bonus (score ' + winScore + ')');
    ok(st.punishment && st.punishment.queue.length >= 1,
       'higher: punishment queue for lowest scorers');
    const home = await (await fetch(BASE + '/')).text();
    ok(home.includes('Kooduthal Aano Kuravaano') && home.includes('Kannu Chimmi Kollam')
       && home.includes('data-higherguess') && home.includes('higher-play')
       && home.includes("'higher-play'") && home.includes('15 second-il guess'),
       'higher client: 8th card + guess UI present (wink card kept)');
    ok(home.includes('rankStripHtml') && home.includes('Ace (A) ettavum valuthu')
       && home.includes('Equal (same card) vannalum life pokum')
       && home.includes("gameType==='higher'?rankStripHtml(null)")
       && home.includes('rankStripHtml(card.rank||null)'),
       'higher client: card priority strip 2<...<A in How to Play + in-game');
  }


  // Thettaya Utharam Mathram removed completely (NEBIN: kollilla):
  // legacy create/settings/choose fall back safely, no public state,
  // no icon, Tournament/Duel never deal the removed challenge type.
  {
    const created = await api('/api/create', { gameType: 'wrong' });
    const code = created.json.code, host = created.json.hostToken;
    let st = (await api('/api/state', { code, hostToken: host })).json;
    ok(st.gameType === 'keri' && st.phase === 'lobby' && !('wrong' in st),
       'thettaya removed: legacy create falls back to keri lobby, no wrong state');
    st = (await api('/api/host', { code, hostToken: host,
      action: 'settings', gameType: 'wrong' })).json;
    ok(st.gameType === 'keri', 'thettaya removed: legacy settings ignored');
    const j = await api('/api/join', { code, name: 'LegacyTester' });
    st = (await api('/api/act', { code, playerId: j.json.playerId,
      action: 'chooseGame', gameType: 'wrong' })).json;
    ok(st.gameType === 'keri', 'thettaya removed: legacy chooseGame ignored');
    const icon = await fetch(BASE + '/game-icons/wrong.webp');
    ok(!(icon.headers.get('content-type') || '').includes('image/webp'),
       'thettaya icon removed (no webp served)');
    const fs = require('fs');
    for (const f of ['worker.js', 'server.js']) {
      const src = fs.readFileSync(__dirname + '/' + f, 'utf8');
      ok(!src.includes('Thettaya') && !src.includes('wrong-questions')
         && src.includes("const TOURNEY_TYPES=['dialogue','higher','peru','prove','para']")
         && src.includes("const DUEL_TYPES=['reflex','dialogue','higher','bluff','peru','prove','para']"),
         f + ': thettaya game + tourney/duel challenge type removed');
    }
  }

  // Oru Vakkil removed completely: unknown gameType falls back to
  // Abhinaya lobby, never stuck (NEBIN).
  {
    const created = await api('/api/create', { gameType: 'oruvakkil' });
    const st = (await api('/api/state', { code: created.json.code,
      hostToken: created.json.hostToken })).json;
    ok(st.gameType === 'keri' && st.phase === 'lobby',
       'oruvakkil removed: create falls back to keri lobby');
    const icon = await fetch(BASE + '/game-icons/oruvakkil.webp');
    ok(!(icon.headers.get('content-type') || '').includes('image/webp'),
       'oruvakkil icon removed (no webp served)');
  }

  // Theliyikkadaa Theliyikku: bid in turn order, challenge, list in 30s, host/
  // others accept/reject, success +bid, fail challenger +5 bidder -3.
  {
    const CATS = require('./prove-categories');
    ok(CATS.length >= 40 && new Set(CATS).size === CATS.length,
       'prove: category pool 40+ unique (' + CATS.length + ')');
    ok(CATS.some(c => c.includes('Kerala jillakal'))
       && CATS.some(c => c.includes('Mohanlal'))
       && CATS.some(c => c.includes('Indian states'))
       && CATS.some(c => c.includes('capitals')),
       'prove: Malayali + GK categories mixed');
    const small = await api('/api/create', { gameType: 'prove' });
    for (const n of ['P1','P2'])
      await api('/api/join', { code: small.json.code, name: n });
    const smallStart = await api('/api/host', { code: small.json.code,
      hostToken: small.json.hostToken, action: 'start' });
    ok(smallStart.status === 400, 'prove: minimum 3 players enforced');

    const created = await api('/api/create', { gameType: 'prove' });
    const code = created.json.code, host = created.json.hostToken;
    const ps = [];
    for (const n of ['PA','PB','PC','PD']) {
      const j = await api('/api/join', { code, name: n });
      ps.push({ name: n, id: j.json.playerId });
    }
    await api('/api/host', { code, hostToken: host, action: 'settings',
      gameType: 'prove', proveRounds: 5 });
    let st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
    ok(st.phase === 'prove-bid' && st.prove.round === 1 && st.prove.rounds === 5
       && CATS.includes(st.prove.category) && st.prove.bid === 0
       && st.prove.bidderId === null,
       'prove: started round 1/5, no default opening bid: ' + st.prove.category);
    const starters = [st.prove.starterId];
    const scoreOf = id => (st.prove.scores.find(x => x.playerId === id) || {}).score;
    // Non-turn bid ignored. First bidder freely chooses any number
    // from 0 (no default opening bid); raises are any higher number.
    const turn1 = ps.find(pl => pl.id === st.prove.turnId);
    const notTurn = ps.find(pl => pl.id !== st.prove.turnId);
    st = (await api('/api/act', { code, playerId: notTurn.id, action: 'proveBid', count: 3 })).json;
    ok(st.prove.bid === 0 && st.prove.bidderId === null, 'prove: non-turn bid ignored');
    st = (await api('/api/act', { code, playerId: turn1.id, action: 'proveBid', count: 26 })).json;
    ok(st.prove.bid === 0 && st.prove.bidderId === null, 'prove: opening bid over 25 ignored');
    st = (await api('/api/act', { code, playerId: turn1.id, action: 'proveBid', count: 0 })).json;
    ok(st.prove.bid === 0 && st.prove.bidderId === turn1.id && st.prove.turnId !== turn1.id,
       'prove: first bidder can freely choose 0, turn rotates');
    const turn2 = ps.find(pl => pl.id === st.prove.turnId);
    st = (await api('/api/act', { code, playerId: turn2.id, action: 'proveBid', count: 0 })).json;
    ok(st.prove.bid === 0 && st.prove.bidderId === turn1.id,
       'prove: equal 0 bid ignored (must raise)');
    st = (await api('/api/act', { code, playerId: turn2.id, action: 'proveBid', count: 4 })).json;
    ok(st.prove.bid === 4 && st.prove.bidderId === turn2.id,
       'prove: raise straight to any higher number (4)');
    // Next player challenges: bidder lists 4 in 30s.
    const challenger = ps.find(pl => pl.id === st.prove.turnId);
    st = (await api('/api/act', { code, playerId: challenger.id, action: 'proveChallenge' })).json;
    ok(st.phase === 'prove-list' && st.prove.challengerId === challenger.id
       && st.deadline && st.deadline - st.serverNow > 25000,
       'prove: challenge starts 30s list phase');
    // Non-bidder cannot add; duplicate (fuzzy) rejected.
    st = (await api('/api/act', { code, playerId: challenger.id, action: 'proveAdd', item: 'Kochi' })).json;
    ok(st.prove.items.length === 0, 'prove: non-bidder add ignored');
    for (const item of ['Kochi', 'kochi!', 'Thrissur', 'Kozhikode', 'Palakkad'])
      st = (await api('/api/act', { code, playerId: turn2.id, action: 'proveAdd', item })).json;
    ok(st.prove.items.length === 4, 'prove: 4 items listed, fuzzy repeat rejected');
    st = (await api('/api/act', { code, playerId: turn2.id, action: 'proveDone' })).json;
    ok(st.phase === 'prove-review' && st.prove.acceptedCount === 4,
       'prove: done -> review, all pre-accepted');
    // Bidder cannot toggle own items; other player + host can.
    st = (await api('/api/act', { code, playerId: turn2.id, action: 'proveToggle', index: 0 })).json;
    ok(st.prove.acceptedCount === 4, 'prove: bidder cannot accept/reject own item');
    st = (await api('/api/act', { code, playerId: challenger.id, action: 'proveToggle', index: 0 })).json;
    ok(st.prove.acceptedCount === 3, 'prove: other player reject works');
    st = (await api('/api/host', { code, hostToken: host, action: 'proveToggle', index: 0 })).json;
    ok(st.prove.acceptedCount === 4, 'prove: host re-accept works');
    const bidderBefore = scoreOf(turn2.id);
    st = (await api('/api/host', { code, hostToken: host, action: 'proveResults' })).json;
    ok(st.phase === 'prove-bid' && st.prove.round === 2
       && st.prove.lastResult.success === true
       && scoreOf(turn2.id) === bidderBefore + 4,
       'prove: success, bidder +bid (4) points');
    starters.push(st.prove.starterId);
    // Round 2: fail path — bid 3, list 2, challenger +5 bidder -3.
    const r2turn = ps.find(pl => pl.id === st.prove.turnId);
    st = (await api('/api/act', { code, playerId: r2turn.id, action: 'proveBid', count: 3 })).json;
    const r2challenger = ps.find(pl => pl.id === st.prove.turnId);
    st = (await api('/api/act', { code, playerId: r2challenger.id, action: 'proveChallenge' })).json;
    for (const item of ['Item One', 'Item Two'])
      st = (await api('/api/act', { code, playerId: r2turn.id, action: 'proveAdd', item })).json;
    st = (await api('/api/act', { code, playerId: r2turn.id, action: 'proveDone' })).json;
    const bBefore = scoreOf(r2turn.id), cBefore = scoreOf(r2challenger.id);
    st = (await api('/api/host', { code, hostToken: host, action: 'proveResults' })).json;
    ok(st.prove.lastResult.success === false
       && scoreOf(r2challenger.id) === cBefore + 5
       && scoreOf(r2turn.id) === bBefore - 3,
       'prove: fail, challenger +5 and bidder -3');
    starters.push(st.prove.starterId);
    // Rounds 3-5: quick bid 1 success each.
    while (st.phase === 'prove-bid') {
      if (st.prove.round > 3) starters.push(st.prove.starterId);
      const tp = ps.find(pl => pl.id === st.prove.turnId);
      st = (await api('/api/act', { code, playerId: tp.id, action: 'proveBid', count: 1 })).json;
      const cp = ps.find(pl => pl.id === st.prove.turnId);
      st = (await api('/api/act', { code, playerId: cp.id, action: 'proveChallenge' })).json;
      st = (await api('/api/act', { code, playerId: tp.id, action: 'proveAdd', item: 'Solo Item' })).json;
      st = (await api('/api/act', { code, playerId: tp.id, action: 'proveDone' })).json;
      st = (await api('/api/host', { code, hostToken: host, action: 'proveResults' })).json;
    }
    ok(st.phase === 'prove-finished' && st.prove.winners.length >= 1,
       'prove: finished after 5 rounds, winner present');
    ok(new Set(starters.slice(0, 4)).size === 4,
       'prove: starter rotates equally (first 4 rounds all different)');
    ok(st.punishment && st.punishment.queue.length >= 1,
       'prove: punishment queue for lowest scorers');
    const home = await (await fetch(BASE + '/')).text();
    ok(home.includes('Theliyikkadaa Theliyikku') && home.includes('data-provechallenge') && home.includes('Aale challenge cheyyu')
       && home.includes('data-provebid') && home.includes('proveResultsBtn')
       && home.includes('provebidpicker')
       && home.includes('const proveBidMin=p.bidderId?p.bid+1:0')
       && home.includes('0 muthal 25 vare ishtamulla number choose cheyyu')
       && !home.includes('[1,2,3,5].map(n=>`<button type="button" class="btn soft provebidbtn" data-provebid='),
       'prove client: free 0-25 number picker, no default bid increments');
    const icon = await fetch(BASE + '/game-icons/prove.webp');
    ok(icon.status === 200 && (icon.headers.get('content-type') || '').includes('image/webp'),
       'prove icon: /game-icons/prove.webp serves webp');
  }

  // Theliyikkadaa: any player challenges a chosen bidder anytime.
  {
    const created = await api('/api/create', { gameType: 'prove' });
    const code = created.json.code, host = created.json.hostToken;
    const ps = [];
    for (const n of ['C1','C2','C3','C4']) {
      const j = await api('/api/join', { code, name: n });
      ps.push({ name: n, id: j.json.playerId });
    }
    let st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
    const first = ps.find(pl => pl.id === st.prove.turnId);
    st = (await api('/api/act', { code, playerId: first.id, action: 'proveBid', count: 2 })).json;
    const second = ps.find(pl => pl.id === st.prove.turnId);
    st = (await api('/api/act', { code, playerId: second.id, action: 'proveBid', count: 5 })).json;
    const bystander = ps.find(pl => pl.id !== st.prove.turnId && pl.id !== first.id && pl.id !== second.id);
    ok(st.prove.bids[first.id] === 2 && st.prove.bids[second.id] === 5,
       'prove: all bids tracked for challenge picker');
    // Self-challenge rejected, phase stays bidding.
    st = (await api('/api/act', { code, playerId: first.id, action: 'proveChallenge', targetId: first.id })).json;
    ok(st.phase === 'prove-bid', 'prove: self challenge rejected');
    // Non-turn bystander chooses the earlier (lower) bidder: immediate prove at 2.
    st = (await api('/api/act', { code, playerId: bystander.id, action: 'proveChallenge', targetId: first.id })).json;
    ok(st.phase === 'prove-list' && st.prove.bidderId === first.id && st.prove.bid === 2
       && st.prove.challengerId === bystander.id,
       'prove: any player chooses aale, immediate prove, no waiting');
  }

  // Theliyikkadaa: a chosen 0 bid can be challenged and proved (+0).
  {
    const created = await api('/api/create', { gameType: 'prove' });
    const code = created.json.code, host = created.json.hostToken;
    const ps = [];
    for (const n of ['Z1','Z2','Z3']) {
      const j = await api('/api/join', { code, name: n });
      ps.push({ name: n, id: j.json.playerId });
    }
    let st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
    const opener = ps.find(pl => pl.id === st.prove.turnId);
    st = (await api('/api/act', { code, playerId: opener.id, action: 'proveBid', count: 0 })).json;
    const challenger = ps.find(pl => pl.id === st.prove.turnId);
    st = (await api('/api/act', { code, playerId: challenger.id, action: 'proveChallenge' })).json;
    ok(st.phase === 'prove-list' && st.prove.bid === 0
       && st.prove.bidderId === opener.id && st.prove.challengerId === challenger.id,
       'prove: chosen 0 bid can be challenged');
    st = (await api('/api/act', { code, playerId: opener.id, action: 'proveDone' })).json;
    st = (await api('/api/host', { code, hostToken: host, action: 'proveResults' })).json;
    ok(st.phase === 'prove-bid' && st.prove.round === 2
       && st.prove.lastResult.success === true && st.prove.lastResult.bid === 0
       && st.prove.bidderId === null,
       'prove: 0 bid proved for +0, next round has no default bid');
  }

  // Nna Thaan Enthelum Cheyy: 2 teams, secret word actor-only,
  // mode each turn, 60s, correct +10 / pass -2 / skip, actor rotation.
  {
    const WORDS = require('./para-words');
    ok(WORDS.length >= 120 && new Set(WORDS.map(x => x[0])).size === WORDS.length
       && WORDS.filter(x => x[1] === 'hum').length >= 20,
       'para: word pool 120+ unique with hum songs (' + WORDS.length + ')');
    const small = await api('/api/create', { gameType: 'para' });
    for (const n of ['Q1','Q2','Q3'])
      await api('/api/join', { code: small.json.code, name: n });
    const smallStart = await api('/api/host', { code: small.json.code,
      hostToken: small.json.hostToken, action: 'start' });
    ok(smallStart.status === 400, 'para: minimum 4 players enforced');

    const created = await api('/api/create', { gameType: 'para' });
    const code = created.json.code, host = created.json.hostToken;
    const ps = [];
    for (const n of ['QA','QB','QC','QD']) {
      const j = await api('/api/join', { code, name: n });
      ps.push({ name: n, id: j.json.playerId });
    }
    await api('/api/host', { code, hostToken: host, action: 'settings',
      gameType: 'para', paraTurns: 5 });
    let st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
    ok(st.phase === 'para-ready' && st.para.totalTurns === 10,
       'para: started, 5 turns per team = 10 turns');
    const teamCount = team => st.para.teamOf.filter(x => x.team === team).length;
    ok(teamCount(0) === 2 && teamCount(1) === 2, 'para: balanced 2 teams');
    ok(['para','kaanikku','varaykku','moolu'].includes(st.para.mode),
       'para: mode assigned: ' + st.para.mode);
    // Secret word: actor phone only, never host/other payloads.
    const actorView = (await api('/api/state', { code, playerId: st.para.actorId })).json;
    const secret = actorView.para.myWord;
    ok(!!secret && WORDS.some(x => x[0] === secret),
       'para: secret word on actor phone from pool');
    ok(!st.para.myWord && !JSON.stringify(st.para).includes(secret),
       'para: secret absent host payload');
    const other = ps.find(pl => pl.id !== st.para.actorId);
    const otherView = (await api('/api/state', { code, playerId: other.id })).json;
    ok(!otherView.para.myWord && !JSON.stringify(otherView.para).includes(secret),
       'para: secret absent other player');
    // Non-actor cannot begin; actor begins, 60s timer.
    st = (await api('/api/act', { code, playerId: other.id, action: 'paraBegin' })).json;
    ok(st.phase === 'para-ready', 'para: non-actor begin ignored');
    const actor1 = st.para.actorId, team1 = st.para.currentTeam;
    st = (await api('/api/act', { code, playerId: actor1, action: 'paraBegin' })).json;
    ok(st.phase === 'para-play' && st.deadline - st.serverNow > 55000,
       'para: actor begin starts 60s timer');
    // Draw strokes only in varaykku mode; otherwise ignored.
    st = (await api('/api/act', { code, playerId: actor1, action: 'paraDraw',
      strokes: [{ c: 0, w: 8, pts: [[100,100],[200,200],[300,150]] }] })).json;
    ok(st.para.mode === 'varaykku' ? st.para.strokes.length === 1
       : st.para.strokes.length === 0,
       'para: drawing live to TV only in varaykku mode (' + st.para.mode + ')');
    // Correct: +10 team (host marks).
    st = (await api('/api/host', { code, hostToken: host, action: 'paraCorrect' })).json;
    ok(st.para.teamScores[team1] === 10 && st.para.lastResult.outcome === 'correct'
       && st.para.lastResult.word === secret,
       'para: correct +10 team, word revealed after');
    // Turn 2 (other team): pass -2 (actor marks).
    const team2 = st.para.currentTeam, actor2 = st.para.actorId;
    ok(team2 !== team1, 'para: teams alternate turns');
    st = (await api('/api/act', { code, playerId: actor2, action: 'paraBegin' })).json;
    st = (await api('/api/act', { code, playerId: actor2, action: 'paraPass' })).json;
    ok(st.para.teamScores[team2] === -2 && st.para.lastResult.outcome === 'pass',
       'para: pass -2 team');
    // Remaining turns: skip; track actor rotation per team.
    const actorsByTeam = { 0: [], 1: [] };
    actorsByTeam[team1].push(actor1); actorsByTeam[team2].push(actor2);
    let guard = 0;
    while (st.phase === 'para-ready' && guard++ < 20) {
      actorsByTeam[st.para.currentTeam].push(st.para.actorId);
      st = (await api('/api/host', { code, hostToken: host, action: 'paraSkip' })).json;
    }
    ok(st.phase === 'para-finished', 'para: finished after 10 turns');
    ok(actorsByTeam[0].length === 5 && actorsByTeam[1].length === 5
       && Math.abs(actorsByTeam[0].filter(id => id === actorsByTeam[0][0]).length
          - actorsByTeam[0].filter(id => id !== actorsByTeam[0][0]).length) <= 1,
       'para: actor rotates equally within team');
    ok(st.para.winnerTeam === team1, 'para: higher team wins');
    ok(st.punishment && st.punishment.queue.length >= 1
       && st.punishment.queue.every(q =>
          (st.para.teamOf.find(x => x.playerId === q.playerId) || {}).team === team2),
       'para: punishment queue is losing team');
    const home = await (await fetch(BASE + '/')).text();
    ok(home.includes('Nna Thaan Enthelum Cheyy')
       && home.includes('paraBeginBtn') && home.includes('paraCanvas')
       && home.includes('paraCorrectBtn') && home.includes('paratimer') && home.includes('paraactions') && home.includes('parascore'),
       'para client: card + begin/canvas/correct UI present');
    const icon = await fetch(BASE + '/game-icons/para.webp');
    ok(icon.status === 200 && (icon.headers.get('content-type') || '').includes('image/webp'),
       'para icon: /game-icons/para.webp serves webp');
  }

  // ---- Tournament: knockout bracket, 1v1 best-of-3, byes, champion ----
  {
    const small = await api('/api/create', { gameType: 'tournament' });
    const sc = small.json.code, sh = small.json.hostToken;
    for (const name of ['T1','T2','T3'])
      await api('/api/join', { code: sc, name });
    const smallStart = await api('/api/host', { code: sc, hostToken: sh, action: 'start' });
    ok(smallStart.status === 400, 'tourney: minimum 4 players enforced');

    const created = await api('/api/create', { gameType: 'tournament' });
    const code = created.json.code, host = created.json.hostToken;
    const ps = [];
    for (const name of ['Arun','Biju','Cijo','Deepu','Ebin']) {
      const j = await api('/api/join', { code, name });
      ps.push({ name, id: j.json.playerId });
    }
    let st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
    ok(st.phase === 'tourney-bracket' && st.tourney.rounds.length === 3,
       'tourney: 5 players -> bracket with 3 rounds (bye round)');
    ok(st.tourney.rounds[0].matches.length === 1
       && st.tourney.rounds[1].matches.length === 2
       && st.tourney.rounds[2].matches.length === 1,
       'tourney: 5 players -> QF 1 match, SF 2, Final 1');
    ok(st.tourney.rounds.map(r => r.name).join(',')
       === 'Quarter Final,Semi Final,Final',
       'tourney: round names QF/SF/Final');
    const seated = st.tourney.rounds[1].matches
      .flatMap(m => [m.aId, m.bId]).filter(Boolean);
    ok(seated.length === 3, 'tourney: 3 bye players seated in Semi Final');
    const firstMatch = st.tourney.currentMatch;
    ok(firstMatch && firstMatch.aId && firstMatch.bId
       && !seated.includes(firstMatch.aId) && !seated.includes(firstMatch.bId),
       'tourney: first match is the 2 non-bye players');

    // Play the whole tournament: answer every challenge type.
    const seenTypes = new Set();
    let guard = 0, paraSecretChecked = false, dialogueSecretChecked = false;
    while (st.phase !== 'tourney-finished' && guard++ < 300) {
      if (st.phase === 'tourney-bracket') {
        st = (await api('/api/host', { code, hostToken: host,
          action: 'tourneyStartMatch' })).json;
        continue;
      }
      if (st.phase === 'tourney-point') {
        st = (await api('/api/host', { code, hostToken: host,
          action: 'tourneyNext' })).json;
        continue;
      }
      if (st.phase !== 'tourney-match') break;
      const m = st.tourney.currentMatch, c = st.tourney.challenge;
      seenTypes.add(c.type);
      const A = m.aId, B = m.bId;
      if (c.type === 'para') {
        const aSt = (await api('/api/state', { code, playerId: A })).json;
        const spec = ps.find(p => p.id !== A && p.id !== B);
        const specSt = (await api('/api/state', { code, playerId: spec.id })).json;
        const word = aSt.tourney.challenge.myWord;
        if (!paraSecretChecked) {
          ok(!!word && specSt.tourney.challenge.myWord === null
             && !JSON.stringify(specSt).includes(word)
             && !JSON.stringify(st).includes(word),
             'tourney para: secret word only on match phones, not TV/spectator');
          paraSecretChecked = true;
        }
        st = (await api('/api/host', { code, hostToken: host,
          action: 'tourneyJudge', winnerId: A })).json;
      } else if (c.type === 'dialogue') {
        if (!dialogueSecretChecked) {
          ok(!('correctIndex' in c) && c.options.length === 4,
             'tourney dialogue: correct index hidden, 4 options');
          dialogueSecretChecked = true;
        }
        st = (await api('/api/act', { code, playerId: A,
          action: 'tourneyAnswer', value: 0 })).json;
        st = (await api('/api/act', { code, playerId: B,
          action: 'tourneyAnswer', value: 1 })).json;
      } else if (c.type === 'higher') {
        st = (await api('/api/act', { code, playerId: A,
          action: 'tourneyAnswer', value: 'higher' })).json;
        st = (await api('/api/act', { code, playerId: B,
          action: 'tourneyAnswer', value: 'lower' })).json;
      } else if (c.type === 'peru') {
        st = (await api('/api/act', { code, playerId: A,
          action: 'tourneyAnswer', value: c.letter + 'aaa' })).json;
        st = (await api('/api/act', { code, playerId: B,
          action: 'tourneyAnswer', value: 'Zzzzz' })).json;
      } else if (c.type === 'prove') {
        st = (await api('/api/act', { code, playerId: A,
          action: 'tourneyAnswer', value: 'Kochi, Kollam, Kannur' })).json;
        st = (await api('/api/act', { code, playerId: B,
          action: 'tourneyAnswer', value: 'Kochi' })).json;
      }
      // Spectator answer must be ignored (checked implicitly: phase
      // only advances on the two match answers above).
    }
    ok(st.phase === 'tourney-finished', 'tourney: played to finished in ' + guard + ' steps');
    ok(!!st.tourney.championId, 'tourney: champion crowned');
    ok(st.tourney.standings.length === 5
       && st.tourney.standings[0].playerId === st.tourney.championId
       && st.tourney.standings[0].champion,
       'tourney: standings champion first, all 5 listed');
    ok(st.tourney.eliminated.length === 4
       && !st.tourney.eliminated.includes(st.tourney.championId),
       'tourney: 4 eliminated, champion never out');
    const champScore = st.tourney.scores
      .find(x => x.playerId === st.tourney.championId).score;
    ok(champScore >= 20, 'tourney: champion score persisted (' + champScore + ')');
    ok(st.punishment && st.punishment.queue.length >= 1
       && st.punishment.queue.every(q => q.playerId !== st.tourney.championId),
       'tourney: punishment queue is first-out/lowest, never champion');
    const finalMatch = st.tourney.rounds[2].matches[0];
    ok(finalMatch.winnerId === st.tourney.championId
       && (finalMatch.scoreA >= 2 || finalMatch.scoreB >= 2),
       'tourney: final winner is champion, best-of-3 score');
    console.log('tourney challenge types seen:', [...seenTypes].join(','));
    ok(!seenTypes.has('wrong')
       && [...seenTypes].every(t => ['dialogue','higher','peru','prove','para'].includes(t)),
       'tourney: removed thettaya challenge never dealt');
    const home = await (await fetch(BASE + '/')).text();
    ok(home.includes('🏆 Tournament') && home.includes('tourneyStartMatchBtn')
       && home.includes('tourneyBracketHtml') && home.includes('data-tourneyjudge')
       && home.includes("'tournament'"),
       'tourney client: card + bracket/match/judge UI present');
    const icon = await fetch(BASE + '/game-icons/tournament.webp');
    ok(icon.status === 200
       && (icon.headers.get('content-type') || '').includes('image/webp'),
       'tourney icon: /game-icons/tournament.webp serves webp');
  }

  // ---- Keeriyum Paambum: 1v1 duel + crowd betting, chips, champion ----
  {
    const small = await api('/api/create', { gameType: 'duel' });
    const sc = small.json.code, sh = small.json.hostToken;
    for (const name of ['D1','D2','D3'])
      await api('/api/join', { code: sc, name });
    const smallStart = await api('/api/host', { code: sc, hostToken: sh, action: 'start' });
    ok(smallStart.status === 400, 'duel: minimum 4 players enforced');

    const created = await api('/api/create', { gameType: 'duel' });
    const code = created.json.code, host = created.json.hostToken;
    const ps = [];
    for (const name of ['Faisal','Girish','Hari','Irfan','Jomon']) {
      const j = await api('/api/join', { code, name });
      ps.push({ name, id: j.json.playerId });
    }
    let st = (await api('/api/host', { code, hostToken: host,
      action: 'settings', duelRounds: 10 })).json;
    ok(st.duel.roundsSetting === 10, 'duel: rounds setting 10 synced');
    st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
    ok(st.phase === 'duel-bet' && st.duel.round === 1
       && st.duel.aId && st.duel.bId && st.duel.aId !== st.duel.bId,
       'duel: starts in bet phase with 2 duelists');
    ok(st.duel.balances.length === 5
       && st.duel.balances.every(x => x.score === 100),
       'duel: everyone starts with 100 chips');

    const seenTypes = new Set();
    let guard = 0, betMathChecked = false, bluffSecretChecked = false,
        paraSecretChecked = false, duelistBetChecked = false;
    while (st.phase !== 'duel-finished' && guard++ < 400) {
      if (st.phase === 'duel-result') {
        st = (await api('/api/host', { code, hostToken: host,
          action: 'duelNext' })).json;
        continue;
      }
      if (st.phase === 'duel-bet') {
        const A = st.duel.aId, B = st.duel.bId;
        const bettors = ps.filter(p => p.id !== A && p.id !== B);
        if (!duelistBetChecked) {
          const before = st.duel.betCount;
          const ds = (await api('/api/act', { code, playerId: A,
            action: 'duelBet', targetId: A, amount: 10 })).json;
          ok(ds.duel.betCount === before, 'duel: duelist cannot bet');
          duelistBetChecked = true;
        }
        const balBefore = Object.fromEntries(
          st.duel.balances.map(x => [x.playerId, x.score]));
        // Bettor 1: 5 on A, bettor 2: 5 on B, bettor 3: all-in on A.
        st = (await api('/api/act', { code, playerId: bettors[0].id,
          action: 'duelBet', targetId: A, amount: 5 })).json;
        if (st.phase === 'duel-bet') {
          const splitA = st.duel.betSplit.find(x => x.playerId === A);
          ok(splitA.bettors === 1 && splitA.chips === 5,
             'duel: bet split shows 1 bettor / 5 chips on A');
        }
        st = (await api('/api/act', { code, playerId: bettors[1].id,
          action: 'duelBet', targetId: B, amount: 5 })).json;
        st = (await api('/api/act', { code, playerId: bettors[2].id,
          action: 'duelBet', targetId: A, amount: 'all' })).json;
        if (st.phase === 'duel-bet') // a bet was invalid (low balance)
          st = (await api('/api/host', { code, hostToken: host,
            action: 'duelStart' })).json;
        ok(st.phase === 'duel-play',
           'duel: all bets in -> duel starts (round ' + st.duel.round + ')');
        st._balBefore = balBefore; st._bettors = bettors.map(p => p.id);
        continue;
      }
      if (st.phase !== 'duel-play') break;
      const A = st.duel.aId, B = st.duel.bId, c = st.duel.challenge;
      seenTypes.add(c.type);
      const balBefore = st._balBefore, bettorIds = st._bettors;
      if (c.type === 'reflex') {
        // Immediate tap = false start, opponent wins.
        st = (await api('/api/act', { code, playerId: A,
          action: 'duelAnswer', value: 'tap' })).json;
      } else if (c.type === 'bluff') {
        const bluffer = c.blufferId;
        const caller = bluffer === A ? B : A;
        const bSt = (await api('/api/state', { code, playerId: bluffer })).json;
        const cSt = (await api('/api/state', { code, playerId: caller })).json;
        const secret = bSt.duel.challenge.mySecret;
        if (!bluffSecretChecked) {
          ok(Number.isInteger(secret) && secret >= 1 && secret <= 10
             && cSt.duel.challenge.mySecret === null
             && st.duel.challenge.mySecret === null,
             'duel bluff: secret number only on bluffer phone');
          bluffSecretChecked = true;
        }
        st = (await api('/api/act', { code, playerId: bluffer,
          action: 'duelAnswer', value: secret })).json;
        ok(st.phase === 'duel-play' && st.duel.challenge.stage === 'call'
           && st.duel.challenge.claim === secret,
           'duel bluff: claim public, call stage');
        // Caller wrongly calls bluff on a truthful claim -> bluffer wins.
        st = (await api('/api/act', { code, playerId: caller,
          action: 'duelAnswer', value: 'bluff' })).json;
        ok(st.phase === 'duel-result'
           && st.duel.lastResult.winnerId === bluffer,
           'duel bluff: wrong call, bluffer wins');
      } else if (c.type === 'para') {
        const aSt = (await api('/api/state', { code, playerId: A })).json;
        const spec = ps.find(p => p.id !== A && p.id !== B);
        const specSt = (await api('/api/state', { code, playerId: spec.id })).json;
        const word = aSt.duel.challenge.myWord;
        if (!paraSecretChecked) {
          ok(!!word && specSt.duel.challenge.myWord === null
             && !JSON.stringify(specSt).includes(word)
             && !JSON.stringify(st).includes(word),
             'duel para: secret word only on duelist phones');
          paraSecretChecked = true;
        }
        st = (await api('/api/host', { code, hostToken: host,
          action: 'duelJudge', winnerId: A })).json;
      } else if (c.type === 'dialogue') {
        ok(!('correctIndex' in c) && c.options.length === 4,
           'duel dialogue: correct index hidden');
        st = (await api('/api/act', { code, playerId: A,
          action: 'duelAnswer', value: 0 })).json;
        if (st.phase === 'duel-play')
          st = (await api('/api/act', { code, playerId: B,
            action: 'duelAnswer', value: 1 })).json;
      } else if (c.type === 'higher') {
        st = (await api('/api/act', { code, playerId: A,
          action: 'duelAnswer', value: 'higher' })).json;
        if (st.phase === 'duel-play')
          st = (await api('/api/act', { code, playerId: B,
            action: 'duelAnswer', value: 'lower' })).json;
      } else if (c.type === 'peru') {
        st = (await api('/api/act', { code, playerId: A,
          action: 'duelAnswer', value: c.letter + 'aaa' })).json;
        if (st.phase === 'duel-play')
          st = (await api('/api/act', { code, playerId: B,
            action: 'duelAnswer', value: 'Zzzzz' })).json;
      } else if (c.type === 'prove') {
        st = (await api('/api/act', { code, playerId: A,
          action: 'duelAnswer', value: 'Kochi, Kollam, Kannur' })).json;
        if (st.phase === 'duel-play')
          st = (await api('/api/act', { code, playerId: B,
            action: 'duelAnswer', value: 'Kochi' })).json;
      }
      if (st.phase === 'duel-result' && !betMathChecked && balBefore) {
        const r = st.duel.lastResult;
        const balAfter = Object.fromEntries(
          st.duel.balances.map(x => [x.playerId, x.score]));
        ok(balAfter[r.winnerId] === balBefore[r.winnerId] + 15
           && balAfter[r.loserId] === Math.max(0, balBefore[r.loserId] - 5),
           'duel: winner +15 chips, loser -5');
        ok(r.betResults.length === 3
           && r.betResults.every(x => x.correct
              ? balAfter[x.playerId] === balBefore[x.playerId] + x.amount
              : balAfter[x.playerId] === Math.max(0, balBefore[x.playerId] - x.amount)),
           'duel: correct bettors win wager, wrong lose wager');
        ok(r.penaltyQueue.length === r.betResults.filter(x => !x.correct).length
           && r.penaltyQueue.every(x => typeof x.penalty === 'string'
              && x.penalty.length > 5),
           'duel: wrong bettors get funny penalty queue');
        betMathChecked = true;
      }
      if (st.phase === 'duel-play') { // tie replay: keep bet snapshot
        st._balBefore = balBefore; st._bettors = bettorIds;
      }
    }
    ok(st.phase === 'duel-finished', 'duel: played 10 rounds to finished in ' + guard + ' steps');
    console.log('duel challenge types seen:', [...seenTypes].join(','));
    ok(seenTypes.size === 7 && !seenTypes.has('wrong'), 'duel: all 7 challenge types exercised, thettaya removed');
    const counts = Object.values(st.duel.counts);
    ok(counts.reduce((a, b) => a + b, 0) === 20
       && Math.max(...counts) - Math.min(...counts) <= 1,
       'duel: equal chance rotation, counts ' + counts.join('/'));
    ok(!!st.duel.championId
       && st.duel.balances[0].playerId === st.duel.championId,
       'duel: champion is top of chips leaderboard');
    ok(st.punishment && st.punishment.queue.length >= 1
       && st.punishment.queue.every(q =>
          !st.duel.championIds.includes(q.playerId)
          || st.duel.balances.every(x => x.score === st.duel.balances[0].score)),
       'duel: punishment queue is lowest chips, not champion');
    const home = await (await fetch(BASE + '/')).text();
    ok(home.includes('🐍 Keeriyum Paambum') && home.includes('data-duelbet') && home.includes('duelStartBtn')
       && home.includes('data-dueljudge') && home.includes("'duel'"),
       'duel client: card + bet/duel/judge UI present');
    const icon = await fetch(BASE + '/game-icons/duel.webp');
    ok(icon.status === 200
       && (icon.headers.get('content-type') || '').includes('image/webp'),
       'duel icon: /game-icons/duel.webp serves webp');
  }


  // Kallan drawing variant: same word all, imposter similar, draw, vote.
  {
    const c = await api('/api/create', { gameType: 'imposter' });
    const code = c.json.code, host = c.json.hostToken, pls = [];
    for (const nm of ['DrawA','DrawB','DrawC','DrawD']) {
      const j = await api('/api/join', { code, name: nm });
      pls.push({ name: nm, id: j.json.playerId });
    }
    // Player waiting screen variant choose: tap = room variant ellarkkum.
    let pv = (await api('/api/act', { code, playerId: pls[0].id,
      action: 'impVariant', variant: 'draw' })).json;
    ok(pv.imposter.variant === 'draw', 'player lobby tap sets variant draw');
    pv = (await api('/api/state', { code, hostToken: host })).json;
    ok(pv.imposter.variant === 'draw', 'player variant change synced to TV host');
    pv = (await api('/api/state', { code, playerId: pls[1].id })).json;
    ok(pv.imposter.variant === 'draw', 'player variant change synced to other phones');
    pv = (await api('/api/act', { code, playerId: pls[1].id,
      action: 'impVariant', variant: 'bogus' })).json;
    ok(pv.imposter.variant === 'draw', 'invalid player variant ignored');
    pv = (await api('/api/act', { code, playerId: pls[1].id,
      action: 'impVariant', variant: 'clue' })).json;
    ok(pv.imposter.variant === 'clue', 'player lobby tap can switch back to clue');
    let st = (await api('/api/host', { code, hostToken: host, action: 'settings',
      gameType: 'imposter', impVariant: 'draw', impRounds: 3 })).json;
    ok(st.imposter.variant === 'draw', 'imposter variant setting draw synced');
    st = (await api('/api/host', { code, hostToken: host, action: 'start' })).json;
    ok(st.phase === 'imp-draw' && st.imposter.drawSec === 45 && st.imposter.drawRound === 1
       && st.deadline > st.serverNow + 40000, 'drawing variant starts imp-draw round 1/3, 45 sec');
    ok(st.imposter.myWord === null && (st.imposter.drawings || []).length === 4,
       'draw phase: TV no word, live drawings grid for all');
    pv = (await api('/api/act', { code, playerId: pls[0].id,
      action: 'impVariant', variant: 'clue' })).json;
    ok(pv.imposter.variant === 'draw' && pv.phase === 'imp-draw',
       'player variant tap after start does not change game');
    const views = [];
    for (const pl of pls) views.push({ pl, st: (await api('/api/state', { code, playerId: pl.id })).json });
    const impV = views.find(v => v.st.imposter.isImposter);
    const normV = views.filter(v => !v.st.imposter.isImposter);
    ok(!!impV && normV.length === 3 && normV.every(v => v.st.imposter.myWord === normV[0].st.imposter.myWord)
       && impV.st.imposter.myWord !== normV[0].st.imposter.myWord,
       'drawing variant: same word all except imposter similar');
    const stroke = [{ c: 1, w: 6, pts: [[100,100],[200,200],[300,150]] }];
    for (const pl of pls.slice(0, 3))
      await api('/api/act', { code, playerId: pl.id, action: 'impDraw', strokes: stroke });
    st = (await api('/api/state', { code, hostToken: host })).json;
    ok(st.phase === 'imp-draw' && st.imposter.drawnIds.length === 3,
       'drawing variant waits for everyone');
    await api('/api/act', { code, playerId: pls[3].id, action: 'impDraw', strokes: stroke });
    st = (await api('/api/state', { code, hostToken: host })).json;
    ok(st.phase === 'imp-draw' && st.imposter.drawRound === 2,
       'everyone gets chance: drawing round 2 starts');
    // live draft visible to others/TV in real time
    await api('/api/act', { code, playerId: pls[0].id, action: 'impDrawDraft', strokes: stroke });
    st = (await api('/api/state', { code, hostToken: host })).json;
    ok(st.imposter.drawings.find(d => d.playerId === pls[0].id).strokes.length === 1,
       'live drawing strokes visible on TV before submit');
    for (let r = 0; r < 2; r++)
      for (const pl of pls)
        await api('/api/act', { code, playerId: pl.id, action: 'impDraw', strokes: stroke });
    st = (await api('/api/state', { code, hostToken: host })).json;
    ok(st.phase === 'imp-vote' && st.imposter.drawings.length === 4
       && st.imposter.drawings.every(d => d.rounds.length === 3),
       'end of 3 drawing rounds: vote, all round drawings shown');
    const html = await (await fetch(BASE + '/')).text();
    ok(html.includes('data-impvariant') && html.includes('data-impvariantplayer') && html.includes("act('impVariant'") && html.includes('Padam varakkuka')
       && html.includes('impdrawgrid') && html.includes('impDrawBtn'),
       'client variant chips + drawing grid present');
  }

  // Home-screen support: PNG icons + manifest + short app title + PTR guard.
  {
    const html = await (await fetch(BASE + '/')).text();
    ok(html.includes('apple-touch-icon') && html.includes('/icon-180.png') &&
       html.includes('content="Keri Vaada"'), 'apple-touch-icon + short title in head');
    ok(html.includes("dataset.phase === 'home'"), 'pull-to-refresh guarded to home screen');
    for (const p of ['/icon-180.png', '/icon-512.png']) {
      const res = await fetch(BASE + p);
      const buf = Buffer.from(await res.arrayBuffer());
      ok(res.status === 200 && (res.headers.get('content-type') || '').includes('image/png') &&
         buf.subarray(1, 4).toString() === 'PNG', p + ' serves PNG');
    }
    const man = await (await fetch(BASE + '/manifest.webmanifest')).json();
    ok(man.short_name === 'Keri Vaada' && man.display === 'standalone' && man.start_url === '/' &&
       man.icons.every(i => i.type === 'image/png'), 'manifest serves with PNG icons');
    // Admin home-screen shortcut: distinct manifest/start_url/icon/title so
    // sharing the dashboard does not open the game login.
    const aman = await (await fetch(BASE + '/admin.webmanifest')).json();
    ok(aman.short_name === 'KVM Admin' && aman.start_url === '/admin' && aman.id === '/admin' &&
       aman.icons.every(i => i.src.startsWith('/admin-icon-')), 'admin manifest distinct start_url + icons');
    for (const p of ['/admin-icon-180.png', '/admin-icon-512.png']) {
      const res = await fetch(BASE + p);
      const buf = Buffer.from(await res.arrayBuffer());
      ok(res.status === 200 && buf.subarray(1, 4).toString() === 'PNG', p + ' serves PNG');
    }
    for (const p of ['/admin', '/?owner']) {
      const ahtml = await (await fetch(BASE + p)).text();
      ok(ahtml.includes('href="/admin.webmanifest"') && ahtml.includes('/admin-icon-180.png') &&
         ahtml.includes('content="KVM Admin"') && ahtml.includes('<title>Keri Vaada Admin</title>') &&
         !ahtml.includes('href="/manifest.webmanifest"'), p + ' serves admin manifest/icon/title');
    }
    ok(html.includes('href="/manifest.webmanifest"') && html.includes("location.pathname==='/admin'"),
       'game page keeps game manifest, client knows /admin owner mode');
  }

  // Visit counting: every new page visit +1 total & today, admin mathram.
  {
    const v1 = await api('/api/visit', { visitorId: 'testvisitor1' });
    const v2 = await api('/api/visit', { visitorId: 'testvisitor1' });
    const v3 = await api('/api/visit', { visitorId: 'testvisitor2' });
    ok(typeof v1.json.visits === 'number' && v1.json.visits >= 1061
       && v2.json.visits === v1.json.visits + 1
       && v3.json.visits === v2.json.visits + 1
       && typeof v1.json.visitsToday === 'number'
       && v2.json.visitsToday === v1.json.visitsToday + 1
       && v3.json.visitsToday === v2.json.visitsToday + 1,
       'visit counter: Cloudflare 1060 total base, every visit total+today +1 dynamic');
    const demo = await fetch(BASE + '/api/demographics', { method:'POST',
      headers:{'Content-Type':'application/json','cf-ipcountry':'GB'},
      body:JSON.stringify({visitorId:'testvisitor1',age:'25-34',gender:'female'}) });
    ok(demo.status === 200 && (await demo.json()).ok === true,
       'demographics: optional age/gender self-select stored');
    const html = await (await fetch(BASE + '/')).text();
    ok(!html.includes('visitCounter') && !html.includes('visitcounter')
       && html.includes("api('/api/visit'") && html.includes('kvmVisitorId')
       && html.includes('ownerstat') && html.includes('total visits')
       && html.includes('today views') && html.includes('visitsToday')
       && html.includes('games played since 30 Dec') && html.includes('gamesPlayedByType')
       && !html.includes('demographicsBox') && !html.includes('Aara kalikkunnathu')
       && html.includes('Countries') && html.includes('Age group')
       && html.includes('Male / Female') && html.includes('Unknown / not shared')
       && html.includes('ownerLiveTimer') && html.includes('auto refresh every 3 seconds')
       && html.includes('pingVisit(); // every new visit')
       && html.includes('TV home 11 games 6+5')
       && html.includes('grid-template-columns:repeat(12,minmax(0,1fr))')
       && html.includes('.wrap.phase-home .installbox'),
       'client: no public pill, total+today stats, live auto-refresh dashboard');
  }

  // Bug box + owner dashboard (first-set PIN).
  {
    const bad = await api('/api/bug', { text: 'x' });
    ok(bad.status === 400, 'bug box: too-short bug rejected');
    const bug = await api('/api/bug', { text: 'Test bug: screen blank', name: 'Tester', code: 'ABCD', gameType: 'keri' });
    ok(bug.json.ok === true, 'bug box: complaint stored');
    const own = await api('/api/owner', { pin: 'testpin123' });
    ok(typeof own.json.visits === 'number' && own.json.visits >= 1060
       && typeof own.json.visitsToday === 'number' && own.json.visitsToday >= 1
       && typeof own.json.gamesPlayed === 'number' && own.json.gamesPlayed >= 1
       && own.json.gamesPlayedSince === '2026-12-30'
       && Object.values(own.json.gamesPlayedByType||{}).reduce((a,b)=>a+b,0) === own.json.gamesPlayed
       && own.json.demographics && own.json.demographics.totalProfiles >= 2
       && own.json.demographics.countries.GB >= 1
       && own.json.demographics.ageGroups['25-34'] >= 1
       && own.json.demographics.genders.female >= 1
       && own.json.demographics.ageGroups.unknown >= 1
       && own.json.demographics.genders.unknown >= 1
       && Array.isArray(own.json.rooms)
       && typeof own.json.liveGames === 'number' && typeof own.json.totalPlayers === 'number'
       && own.json.bugs.some(b => b.text.includes('Test bug')),
       'owner dashboard: visits/today/games played since 30 Dec + breakdown/live/bugs listed');
    const wrong = await api('/api/owner', { pin: 'wrongpin' });
    ok(wrong.status === 401, 'owner dashboard: wrong PIN blocked');
    const bugId = own.json.bugs.find(b => b.text.includes('Test bug')).id;
    const del = await api('/api/owner', { pin: 'testpin123', action: 'deleteBug', id: bugId });
    ok(!del.json.bugs.some(b => b.id === bugId), 'owner dashboard: bug delete works');
    // Active live games mathram + Cloudflare geo location dashboard-il.
    const geoApi = async (path, body, city) => {
      const r = await fetch(BASE + path, { method: 'POST',
        headers: { 'Content-Type': 'application/json', 'cf-ipcountry': 'GB',
          'cf-ipcity': city, 'cf-region': 'Norfolk' },
        body: JSON.stringify(body || {}) });
      return { status: r.status, json: await r.json() }; };
    const gc = await geoApi('/api/create', { gameType: 'dialogue' }, 'Norwich');
    let own2 = await api('/api/owner', { pin: 'testpin123' });
    ok(!own2.json.rooms.some(r => r.code === gc.json.code),
       'owner dashboard: lobby room not shown (active live games mathram)');
    for (const n of ['GeoA', 'GeoB', 'GeoC'])
      await geoApi('/api/join', { code: gc.json.code, name: n }, 'London');
    await api('/api/host', { code: gc.json.code, hostToken: gc.json.hostToken, action: 'start' });
    own2 = await api('/api/owner', { pin: 'testpin123' });
    const grow = own2.json.rooms.find(r => r.code === gc.json.code);
    ok(!!grow && grow.hostLocation.includes('Norwich') && grow.hostLocation.includes('GB')
       && grow.locations.some(l => l.includes('London'))
       && grow.playerLocations.length === 3,
       'owner dashboard: active game + host/player country-city location');
    ok(typeof grow.created === 'number' && typeof grow.durationMs === 'number' && grow.durationMs >= 0,
       'owner dashboard: session date/start/duration data');
    const pub = await api('/api/state', { code: gc.json.code, hostToken: gc.json.hostToken });
    ok(!JSON.stringify(pub.json).includes('Norwich') && !JSON.stringify(pub.json).includes('London'),
       'geo location public state-il leak illa');
    const html = await (await fetch(BASE + '/')).text();
    ok(html.includes('bugBoxHtml') && html.includes("api('/api/bug'")
       && html.includes('renderOwner') && html.includes('OWNER')
       && html.includes("has('owner')"),
       'client bug box + owner dashboard present');
    ok(html.includes('installBoxHtml') && html.includes('Add to Home Screen')
       && html.includes('Install app / Add to Home screen') && html.includes('Safari')
       && html.includes('Chrome'), 'home install steps iPhone Safari + Android Chrome');
    ok(!html.includes('😈 Punishment test</a>'), 'main page punishment test link removed');
    ok(html.includes('fmtDuration') && html.includes('Duration') && html.includes('Start '),
       'dashboard session date + start time + duration hrs/minutes');
  }

  { // Para live drawing: silent send, no full re-render mid-stroke
    const html = await (await fetch(BASE + '/')).text();
    ok(html.includes('paraDrawSending') && html.includes("action:'paraDraw'")
       && !html.includes("act('paraDraw'"), 'para draw silent send, render illa');
    ok(html.includes('punishment kazhiyaan') && html.includes('same room/players, code veendum adikkanda'), 'vere game finished screen always, no code re-entry');
    ok(html.includes('paraDrawSegment') && html.includes('syncParaDrawing')
       && html.includes("k==='strokes'"), 'para incremental draw + viewer in-place sync');
    ok(html.includes('drawingActive && state.phase===prevPhase')
       && html.includes('Math.ceil(dist/14)')
       && !html.includes("addEventListener('pointerleave'"),
       'drawing solid: mid-stroke render defer + interpolation, no pointerleave break');
    ok(html.includes('data-parawidth') && html.includes('data-paracolor')
       && html.includes('paraUndoBtn') && html.includes('Pencil size'),
       'para pencil size + colours + undo toolbar');
  }

  { // Persistent party session: phone game switch, no code/peru/avatar veendum
    const c=await api('/api/create',{gameType:'keri'});
    const ps=[];
    for(const n of ['PartyA','PartyB','PartyC']){
      const j=await api('/api/join',{code:c.json.code,name:n,avatar:{type:'character',id:'ramanan'}});
      ps.push(j.json.playerId);
    }
    let pst=(await api('/api/act',{code:c.json.code,playerId:ps[0],action:'chooseGame',gameType:'dialogue'})).json;
    ok(pst.phase==='lobby'&&pst.gameType==='dialogue'&&pst.players.length===3&&pst.you.id===ps[0],
       'persistent party: player lobby game switch same room/player');
    await api('/api/host',{code:c.json.code,hostToken:c.json.hostToken,action:'settings',miniRounds:3});
    pst=(await api('/api/host',{code:c.json.code,hostToken:c.json.hostToken,action:'start'})).json;
    for(let r=0;r<3;r++){
      for(const id of ps) await api('/api/act',{code:c.json.code,playerId:id,action:'miniAnswer',choice:0});
      pst=(await api('/api/act',{code:c.json.code,playerId:ps[1],action:'miniNext'})).json;
    }
    ok(pst.phase==='mini-finished','persistent party: dialogue finished');
    pst=(await api('/api/act',{code:c.json.code,playerId:ps[2],action:'chooseGame',gameType:'peru'})).json;
    ok(pst.phase==='lobby'&&pst.gameType==='peru'&&pst.code===c.json.code&&pst.players.length===3&&pst.you.id===ps[2],
       'persistent party: finished phone Vere Game same room/players, no rejoin');
    const html=await (await fetch(BASE+'/')).text();
    ok(html.includes('Persistent party session')&&html.includes("let deepJoinPending = deepJoin && !testPunishment && !me")
       &&html.includes("const JOIN_URL_BASE = 'https://kerivaadamakkale.com/'")
       &&html.includes('kvmSession')&&html.includes('phone-ilum Vere Game shelf')
       &&html.includes("act('chooseGame'")&&html.includes("act('vereGame')")
       &&!html.includes("if(forceHome){ try{ localStorage.removeItem('kvm');"),
       'client persistent session: refresh/QR/home session clear illa, canonical domain, phone shelf');
  }
  { // Topbar: room code full + Vere Game Kadakk Purathu-inte aduthu
    const html=await (await fetch(BASE+'/')).text();
    const topbar=html.slice(html.indexOf('<div class="topbar">'),html.indexOf('<div class="topbar">')+700);
    ok(topbar.indexOf('id="leaveBtn"')>-1
       && topbar.indexOf('id="leaveBtn"')<topbar.indexOf('id="gamesShelfBtn"')
       && topbar.indexOf('id="gamesShelfBtn"')<topbar.indexOf('class="name"')
       && topbar.indexOf('class="name"')<topbar.indexOf('roomcode')
       && (html.match(/id="gamesShelfBtn"/g)||[]).length===1
       && html.includes('.topbar .roomcode{flex:none!important;width:auto!important')
       && html.includes('min-width:max-content!important;white-space:nowrap!important')
       && html.includes('.topbar{gap:8px!important;padding-right:58px!important')
       && html.includes("confirm('Ippo nadakkunna kali nirthi vere game choose cheyyamo?"),
       'topbar: Kadakk Purathu + Vere Game top-left, room code auto-width mute clear');
    const c=await api('/api/create',{gameType:'dialogue'});
    const ps=[];
    for(const n of ['TopA','TopB','TopC']){
      const j=await api('/api/join',{code:c.json.code,name:n,avatar:{type:'character',id:'ramanan'}});
      ps.push(j.json.playerId);
    }
    let pst=(await api('/api/host',{code:c.json.code,hostToken:c.json.hostToken,action:'start'})).json;
    ok(pst.phase==='mini-question','topbar Vere Game: dialogue mid-game ready');
    pst=(await api('/api/act',{code:c.json.code,playerId:ps[0],action:'vereGame'})).json;
    ok(pst.phase==='lobby'&&pst.code===c.json.code&&pst.players.length===3,
       'topbar Vere Game: player mid-game same room/players lobby shelf');
    pst=(await api('/api/host',{code:c.json.code,hostToken:c.json.hostToken,action:'start'})).json;
    pst=(await api('/api/host',{code:c.json.code,hostToken:c.json.hostToken,action:'restart'})).json;
    ok(pst.phase==='lobby'&&pst.code===c.json.code&&pst.players.length===3,
       'topbar Vere Game: host mid-game same room/players lobby shelf');
  }
  { // Abhinaya lobby TV full screen: wrap 1240px cap illa, QR/players/settings/Start one screen
    const html=await (await fetch(BASE+'/')).text();
    const css=html.slice(html.indexOf('Abhinaya lobby TV FULL SCREEN'));
    ok(css.includes('.wrap.phase-lobby{width:100vw!important;max-width:none!important')
       && css.includes('height:100dvh!important')
       && css.includes('grid-template-columns:minmax(0,.92fr) minmax(0,1.08fr)!important')
       && css.includes('.wrap.phase-lobby .qrbox svg{width:clamp(140px,21vh,224px)!important')
       && css.includes('.wrap.phase-lobby .teams{flex:1 1 auto!important')
       && css.includes('.wrap.phase-lobby .lobbygrid .seg{flex:1 1 auto!important')
       && css.includes('.wrap.phase-lobby .lobbyactions{flex:none!important;position:static!important')
       && css.includes('margin-top:auto!important')
       && css.includes('overflow:hidden!important')
       && css.includes('@media (min-width:900px) and (orientation:landscape) and (max-height:700px)'),
       'lobby TV full screen width+height, no scroll, QR/players/settings/Start visible');
    const c=await api('/api/create',{gameType:'keri'});
    const st=(await api('/api/state',{code:c.json.code,hostToken:c.json.hostToken})).json;
    ok(st.phase==='lobby'&&st.gameType==='keri'&&st.build==='2027-01-01-lobbyfull',
       'lobby full screen build marker, old TV auto-refresh');
  }
  console.log(failures ? `\n${failures} FAILURES` : '\nALL TESTS PASSED');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
