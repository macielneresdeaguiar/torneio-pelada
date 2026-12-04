/* ============================================================
   Torneio da Pelada — pontos corridos em 1 campo
   Site 100% estático: tudo roda no navegador e salva no
   localStorage do aparelho. Sem backend, sem cadastro.
   ============================================================ */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'torneio-pelada-v1';
  const UNDO_KEY = 'torneio-pelada-undo';   // último torneio zerado (Desfazer)
  const MIN_TEAMS = 4;       // mínimo de times
  const MAX_TEAMS = 6;       // máximo de times
  const MIN_PER_TEAM = 5;    // mínimo de jogadores por time
  const MAX_PLAYERS = 36;    // máximo de jogadores

  const PALETTE = [
    ['#16a34a', '#15803d'], ['#2563eb', '#1d4ed8'], ['#f59e0b', '#d97706'], ['#dc2626', '#b91c1c'],
    ['#7c3aed', '#6d28d9'], ['#0891b2', '#0e7490'], ['#db2777', '#be185d'], ['#65a30d', '#4d7c0f'],
    ['#ea580c', '#c2410c'], ['#0d9488', '#0f766e'],
  ];

  function defaultState() {
    return {
      settings: {
        name: 'Copa da Pelada',
        teamNames: ['Time 1', 'Time 2', 'Time 3', 'Time 4', 'Time 5', 'Time 6'],
        players: [],
        teamPlayers: [[], [], [], [], [], []],
        startTime: '09:00',
        matchMinutes: 8,
        transitionMinutes: 2,
        pointsWin: 3,
        pointsDraw: 1,
        availableMinutes: 150,
      },
      results: {},
    };
  }

  /* ---------------- utilidades ---------------- */
  const pad = (n) => String(n).padStart(2, '0');
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const toInt = (v, fallback) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : fallback; };
  const parseHM = (s) => {
    const parts = String(s || '').split(':').map((x) => parseInt(x, 10));
    return (parts[0] || 0) * 60 + (parts[1] || 0);
  };
  const fmtHM = (mins) => pad(Math.floor(mins / 60) % 24) + ':' + pad(mins % 60);
  const fmtDur = (mins) => (mins >= 60 ? Math.floor(mins / 60) + 'h' + pad(mins % 60) : mins + ' min');
  const fmtTimer = (sec) => pad(Math.floor(sec / 60)) + ':' + pad(sec % 60);
  const fmtSg = (n) => (n > 0 ? '+' : '') + n;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
  const matchKey = (a, b) => Math.min(a, b) + '-' + Math.max(a, b);
  const colors = (i) => PALETTE[i % PALETTE.length];
  const avStyle = (i) => { const c = colors(i); return '--c1:' + c[0] + ';--c2:' + c[1]; };
  const cleanName = (p) => String(p == null ? '' : p).replace(/\s+/g, ' ').trim().slice(0, 40);
  const uniq = (arr) => { const seen = new Set(); const out = []; for (const x of arr) { if (!seen.has(x)) { seen.add(x); out.push(x); } } return out; };
  const initials = (name) => {
    const w = String(name || '?').trim().split(/\s+/).filter(Boolean);
    if (!w.length) return '?';
    return (w.length >= 2 ? w[0][0] + w[1][0] : w[0].slice(0, 2)).toUpperCase();
  };
  const teamName = (S, i) => (S.teamNames[i] || '').trim() || 'Time ' + (i + 1);
  const teamPlayers = (S, i) => (Array.isArray(S.teamPlayers) && Array.isArray(S.teamPlayers[i])) ? S.teamPlayers[i] : [];
  // cor estável por nome de jogador (pra diferenciar as bolinhas)
  const playerColor = (name) => {
    let h = 0;
    for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return PALETTE[h % PALETTE.length];
  };

  /* ---------------- lógica pura (testável no Node) ---------------- */

  // Todos contra todos pelo método do círculo. Times ímpares ganham "bye" (-1).
  function generateRounds(n) {
    const hasBye = n % 2 === 1;
    const base = Array.from({ length: n }, (_, i) => i);
    const list = hasBye ? base.concat([-1]) : base;
    const count = list.length;
    const half = count / 2;
    const rounds = [];
    let arr = list.slice();
    let prev = null; // último jogo lançado na sequência do campo
    for (let r = 0; r < count - 1; r++) {
      let pairs = [];
      for (let i = 0; i < half; i++) {
        const x = arr[i], y = arr[count - 1 - i];
        if (x === -1 || y === -1) continue;
        pairs.push((r + i) % 2 === 0 ? { a: x, b: y } : { a: y, b: x });
      }
      // Ninguém joga duas vezes seguidas: começa a rodada por um par que não envolve
      // os times do último jogo (com 4 times é impossível; aí mantém a ordem).
      if (prev && pairs.length > 1) {
        const i = pairs.findIndex((p) => p.a !== prev.a && p.a !== prev.b && p.b !== prev.a && p.b !== prev.b);
        if (i > 0) pairs = pairs.slice(i).concat(pairs.slice(0, i));
      }
      rounds.push(pairs);
      if (pairs.length) prev = pairs[pairs.length - 1];
      arr = [arr[0], arr[count - 1]].concat(arr.slice(1, count - 1));
    }
    return rounds;
  }

  function buildSchedule(S) {
    const rounds = generateRounds(S.teamNames.length);
    const block = S.matchMinutes + S.transitionMinutes;
    const start = parseHM(S.startTime);
    const games = [];
    rounds.forEach((pairs, r) => pairs.forEach((p) => {
      const s = start + games.length * block;
      games.push({ key: matchKey(p.a, p.b), a: p.a, b: p.b, round: r + 1, start: s, end: s + S.matchMinutes });
    }));
    return { rounds, games, block, start, end: games.length ? games[games.length - 1].end : start };
  }

  const countPlayed = (sch, results) => sch.games.reduce((n, g) => n + (results[g.key] ? 1 : 0), 0);
  const nextGame = (sch, results) => sch.games.find((g) => !results[g.key]) || null;

  // Pontos → saldo → gols pró → confronto direto → nome (sorteio fica por conta do organizador)
  function computeStandings(S, results, sch) {
    const pw = S.pointsWin, pd = S.pointsDraw;
    const rows = S.teamNames.map((_, idx) => ({
      idx, name: teamName(S, idx), pj: 0, v: 0, e: 0, d: 0, gp: 0, gc: 0, sg: 0, pts: 0, h2h: 0, pos: 0,
    }));
    for (const g of sch.games) {
      const r = results[g.key];
      if (!r) continue;
      const A = rows[g.a], B = rows[g.b];
      A.pj++; B.pj++;
      A.gp += r.a; A.gc += r.b; B.gp += r.b; B.gc += r.a;
      if (r.a > r.b) { A.v++; B.d++; A.pts += pw; }
      else if (r.a < r.b) { B.v++; A.d++; B.pts += pw; }
      else { A.e++; B.e++; A.pts += pd; B.pts += pd; }
    }
    rows.forEach((x) => { x.sg = x.gp - x.gc; });

    const groups = {};
    rows.forEach((x) => { const k = x.pts + '|' + x.sg + '|' + x.gp; (groups[k] = groups[k] || []).push(x.idx); });
    Object.keys(groups).forEach((k) => {
      const members = groups[k];
      if (members.length < 2) return;
      const set = new Set(members);
      for (const g of sch.games) {
        if (!set.has(g.a) || !set.has(g.b)) continue;
        const r = results[g.key];
        if (!r) continue;
        const A = rows[g.a], B = rows[g.b];
        if (r.a > r.b) A.h2h += pw;
        else if (r.a < r.b) B.h2h += pw;
        else { A.h2h += pd; B.h2h += pd; }
      }
    });

    rows.sort((x, y) =>
      y.pts - x.pts || y.sg - x.sg || y.gp - x.gp || y.h2h - x.h2h || x.name.localeCompare(y.name, 'pt-BR'));
    let pos = 0, prev = null;
    rows.forEach((x, i) => {
      const k = x.pts + '|' + x.sg + '|' + x.gp + '|' + x.h2h;
      if (k !== prev) { pos = i + 1; prev = k; }
      x.pos = pos;
    });
    return rows;
  }

  // Artilharia: gols por jogador (gol contra não conta pra artilharia; vai numa lista separada)
  function computeScorers(S, results, sch) {
    const goals = new Map(), own = new Map();
    for (const g of sch.games) {
      const r = results[g.key];
      if (!r || !Array.isArray(r.goals)) continue;
      for (const goal of r.goals) {
        const forIdx = goal.s === 'a' ? g.a : g.b;      // time que o gol conta
        const againstIdx = goal.s === 'a' ? g.b : g.a;  // time do autor, quando é gol contra
        const map = goal.o ? own : goals;
        const e = map.get(goal.n) || { name: goal.n, goals: 0, teams: new Set() };
        e.goals++;
        e.teams.add(goal.o ? againstIdx : forIdx);
        map.set(goal.n, e);
      }
    }
    const list = (m) => Array.from(m.values())
      .map((e) => ({ name: e.name, goals: e.goals, teams: Array.from(e.teams) }))
      .sort((x, y) => y.goals - x.goals || x.name.localeCompare(y.name, 'pt-BR'));
    return { scorers: list(goals), own: list(own) };
  }

  // "João 2, Pedro" / "Marcos" — resumo dos autores de um jogo
  function goalGroups(goals, own) {
    const out = [];
    (goals || []).forEach((g) => {
      if (!!g.o !== !!own) return;
      const last = out[out.length - 1];
      if (last && last.n === g.n) last.c++;
      else out.push({ n: g.n, c: 1 });
    });
    return out;
  }
  const goalsText = (goals, own) => goalGroups(goals, own).map((x) => x.n + (x.c > 1 ? ' ' + x.c : '')).join(', ');

  /* ---- jogadores e sorteio ---- */
  function shuffle(arr, rnd) {
    const r = rnd || Math.random;
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  // Tamanhos "redondos": com 33 jogadores em 6 times → [6,6,6,5,5,5] (ninguém com menos de 5).
  function teamSizes(count, teamCount) {
    const base = Math.floor(count / teamCount);
    const rem = count % teamCount;
    return Array.from({ length: teamCount }, (_, t) => base + (t < rem ? 1 : 0));
  }

  // Sorteia os jogadores entre os times de forma equilibrada: a diferença máxima
  // entre times é 1 jogador, e quais times ficam com o jogador a mais também é sorteado.
  function drawTeams(players, teamCount, rnd) {
    const sh = shuffle(players.filter(Boolean), rnd);
    const sizes = shuffle(teamSizes(sh.length, teamCount), rnd);
    const teams = [];
    let k = 0;
    for (let t = 0; t < teamCount; t++) {
      teams.push(sh.slice(k, k + sizes[t]));
      k += sizes[t];
    }
    return teams;
  }

  // Coloca cada nome no time que tem menos jogadores (empate: o primeiro).
  function distribute(teams, names, rnd) {
    const t = teams.map((x) => x.slice());
    for (const n of shuffle(names, rnd)) {
      let best = 0;
      for (let i = 1; i < t.length; i++) if (t[i].length < t[best].length) best = i;
      t[best].push(n);
    }
    return t;
  }

  const unassignedPlayers = (players, teams) => {
    const set = new Set(teams.flat());
    return players.filter((p) => !set.has(p));
  };

  function parsePlayers(text) {
    return uniq(String(text == null ? '' : text).split(/\r?\n|,|;|•|\t/).map(cleanName).filter(Boolean));
  }

  const plural = (n, s, p) => n + ' ' + (n === 1 ? s : p);

  // "3 times com 6 e 3 com 5"
  function sizesSummary(count, teamCount) {
    const base = Math.floor(count / teamCount), rem = count % teamCount;
    if (rem === 0) return plural(teamCount, 'time', 'times') + ' com ' + base;
    return plural(rem, 'time', 'times') + ' com ' + (base + 1) + ' e ' + plural(teamCount - rem, 'time', 'times') + ' com ' + base;
  }

  // Regras: até MAX_PLAYERS jogadores; cada time com pelo menos MIN_PER_TEAM.
  function playersStatus(S) {
    const n = S.teamNames.length, count = S.players.length;
    const min = n * MIN_PER_TEAM;
    const feasible = Math.min(MAX_TEAMS, Math.floor(count / MIN_PER_TEAM));
    const canDraw = count > 0 && count >= min && count <= MAX_PLAYERS;
    let cls = 'ok', msg = '';
    if (count === 0) {
      cls = 'info';
      msg = 'Cole a lista ou adicione os jogadores. Mínimo de ' + (MIN_TEAMS * MIN_PER_TEAM) + ' (' + MIN_TEAMS + ' times × ' + MIN_PER_TEAM + '), máximo de ' + MAX_PLAYERS + '.';
    } else if (count > MAX_PLAYERS) {
      const extra = count - MAX_PLAYERS;
      cls = 'warn';
      msg = '⚠️ Máximo de ' + MAX_PLAYERS + ' jogadores — tire ' + plural(extra, 'nome', 'nomes') + ' da lista.';
    } else if (count < min) {
      cls = 'warn';
      msg = '⚠️ ' + n + ' times precisam de pelo menos ' + min + ' jogadores (' + MIN_PER_TEAM + ' em cada). Faltam ' + (min - count) + '.' +
        (feasible >= MIN_TEAMS ? ' <button type="button" class="link-btn" data-act="fix-teams">Usar ' + feasible + ' times</button>' : '');
    } else {
      msg = '✅ ' + count + ' jogadores em ' + n + ' times → ' + sizesSummary(count, n) + '.';
    }
    return { cls, msg, canDraw, feasible };
  }

  function normalize(raw) {
    const d = defaultState();
    const s = raw && raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
    const names = Array.isArray(s.teamNames)
      ? s.teamNames.map((n) => String(n == null ? '' : n).slice(0, 24))
      : d.settings.teamNames.slice();
    while (names.length < MIN_TEAMS) names.push('Time ' + (names.length + 1));
    if (names.length > MAX_TEAMS) names.length = MAX_TEAMS;
    const players = Array.isArray(s.players) ? uniq(s.players.map(cleanName).filter(Boolean)).slice(0, MAX_PLAYERS) : [];
    const tpRaw = Array.isArray(s.teamPlayers) ? s.teamPlayers : [];
    const tp = names.map((_, i) => (Array.isArray(tpRaw[i]) ? uniq(tpRaw[i].map(cleanName).filter(Boolean)) : []));
    const settings = {
      name: typeof s.name === 'string' && s.name.trim() ? s.name.trim().slice(0, 40) : d.settings.name,
      teamNames: names,
      players,
      teamPlayers: tp,
      startTime: typeof s.startTime === 'string' && /^\d{1,2}:\d{2}$/.test(s.startTime) ? s.startTime : d.settings.startTime,
      matchMinutes: clamp(toInt(s.matchMinutes, d.settings.matchMinutes), 1, 60),
      transitionMinutes: clamp(toInt(s.transitionMinutes, d.settings.transitionMinutes), 0, 20),
      pointsWin: clamp(toInt(s.pointsWin, d.settings.pointsWin), 1, 10),
      pointsDraw: clamp(toInt(s.pointsDraw, d.settings.pointsDraw), 0, 10),
      availableMinutes: clamp(toInt(s.availableMinutes, d.settings.availableMinutes), 10, 1440),
    };
    const results = {};
    const r = raw && raw.results && typeof raw.results === 'object' ? raw.results : {};
    Object.keys(r).forEach((k) => {
      const v = r[k];
      if (!(v && Number.isInteger(v.a) && Number.isInteger(v.b) && v.a >= 0 && v.b >= 0)) return;
      // gols com autor: { s: 'a'|'b' = time que o gol conta, n: nome de quem marcou, o: gol contra }
      const goals = Array.isArray(v.goals) ? v.goals
        .filter((g) => g && (g.s === 'a' || g.s === 'b') && cleanName(g.n))
        .slice(0, 60)
        .map((g) => ({ s: g.s, n: cleanName(g.n), o: !!g.o })) : [];
      const out = { a: v.a, b: v.b };
      if (goals.length) out.goals = goals;
      results[k] = out;
    });
    return { settings, results };
  }

  const api = {
    defaultState, normalize, generateRounds, buildSchedule, computeStandings, countPlayed, nextGame, matchKey,
    fmtHM, fmtDur, parseHM, drawTeams, distribute, unassignedPlayers, parsePlayers, shuffle, teamSizes,
    sizesSummary, playersStatus, computeScorers, goalGroups, goalsText, MIN_TEAMS, MAX_TEAMS, MIN_PER_TEAM, MAX_PLAYERS,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return;

  /* ============================================================
     Daqui pra baixo: interface
     ============================================================ */
  const $ = (sel) => document.querySelector(sel);
  const topbar = $('#topbar');
  const viewJogos = $('#view-jogos');
  const viewClassificacao = $('#view-classificacao');
  const viewTimes = $('#view-times');
  const viewMais = $('#view-mais');
  const nav = $('#nav');
  const sheetEl = $('#sheet');
  const toastEl = $('#toast');

  const ICON = {
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>',
    reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg>',
  };

  function load() {
    try { const raw = global.localStorage.getItem(STORAGE_KEY); return raw ? JSON.parse(raw) : null; }
    catch (e) { return null; }
  }
  function save() {
    try { global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* sem espaço / modo privado */ }
  }

  let state = normalize(load());
  let draft = null;           // placar sendo editado na folha
  let showGoals = true;       // colunas GP/GC na classificação
  let celebrated = false;     // confete só uma vez
  let toastTimer = null;
  let playersChangeTimer = null;

  /* ---------------- render ---------------- */
  function render() {
    const sch = buildSchedule(state.settings);
    renderHeader(sch);
    renderJogos(sch);
    renderClassificacao(sch);
    renderTimes();
    renderMais(sch);
    maybeCelebrate(sch);
  }

  function renderHeader(sch) {
    const S = state.settings;
    const played = countPlayed(sch, state.results);
    const total = sch.games.length;
    const pct = total ? Math.round((played / total) * 100) : 0;
    const next = nextGame(sch, state.results);
    const drawn = S.teamPlayers.some((t) => t.length);
    topbar.innerHTML =
      '<div class="brand"><div class="ball">⚽</div><div class="brand-txt">' +
        '<h1>' + esc(S.name) + '</h1>' +
        '<div class="chips-row"><span class="hchip">' + S.teamNames.length + ' times</span><span class="hchip">' + total +
          ' jogos</span><span class="hchip">1 campo</span>' + (drawn ? '<span class="hchip gold">🎰 times sorteados</span>' : '') + '</div>' +
      '</div></div>' +
      '<div class="progress"><i style="width:' + pct + '%"></i></div>' +
      '<div class="progress-label"><span>' + played + ' de ' + total + ' jogos</span><span>' +
        (played === total ? 'Torneio encerrado' : next ? 'Próximo às ' + fmtHM(next.start) : '') +
        ' · fim ' + fmtHM(sch.end) + '</span></div>';
  }

  function bannerActionsHTML() {
    return '<div class="banner-actions">' +
      '<button type="button" class="btn ghost sm" data-act="pdf">📄 Relatório em PDF</button>' +
      '<button type="button" class="btn primary sm" data-act="finalize">🏁 Finalizar torneio</button></div>';
  }

  function championHTML(st) {
    const tied = st.filter((r) => r.pos === 1);
    const head = tied.length > 1
      ? '<b>Empate no topo!</b><span>' + esc(tied.map((r) => r.name).join(' e ')) + ' terminaram empatados em tudo — decida no sorteio (moeda).</span>'
      : '<b>' + esc(st[0].name) + ' é o campeão!</b><span>' + st[0].pts + ' pontos · ' + st[0].v + 'V ' + st[0].e + 'E ' + st[0].d + 'D · saldo ' + fmtSg(st[0].sg) + '</span>';
    return '<div class="banner"><div class="trophy">' + (tied.length > 1 ? '🤝' : '🏆') + '</div><div class="banner-body"><div>' + head + '</div>' +
      bannerActionsHTML() + '</div></div>';
  }

  function playersPills(list) {
    if (!list.length) return '<div class="hero-players none">sem lista de jogadores</div>';
    return '<div class="hero-players">' + list.map((p) => '<span>' + esc(p) + '</span>').join('') + '</div>';
  }

  function stackHTML(list) {
    if (!list || !list.length) return '';
    const shown = list.slice(0, 6);
    let html = '<div class="stack" aria-hidden="true">';
    shown.forEach((p) => { const c = playerColor(p); html += '<span style="--c1:' + c[0] + ';--c2:' + c[1] + '">' + esc(initials(p)) + '</span>'; });
    if (list.length > 6) html += '<span class="more">+' + (list.length - 6) + '</span>';
    return html + '</div>';
  }

  function heroHTML(g) {
    const S = state.settings;
    const nA = teamName(S, g.a), nB = teamName(S, g.b);
    const cA = colors(g.a), cB = colors(g.b);
    const live = timer.key === g.key && timer.running;
    const showSec = timer.key === g.key ? timer.remaining : S.matchMinutes * 60;
    return '<div class="hero' + (live ? ' is-live' : '') + '" data-match="' + g.key + '" style="--ca1:' + cA[0] + ';--ca2:' + cA[1] + ';--cb1:' + cB[0] + ';--cb2:' + cB[1] + '">' +
      '<div class="hero-top"><span class="hero-label">' + (live ? 'AO VIVO' : 'PRÓXIMO JOGO') + '</span>' +
        '<span class="hero-time">Rodada ' + g.round + ' · ' + fmtHM(g.start) + '</span>' +
        '<button type="button" class="hero-timer' + (live ? ' running' : '') + '" data-timer="' + g.key + '" aria-label="' + (live ? 'Pausar' : 'Iniciar') + ' cronômetro">' +
          '<span class="ht-ico">' + (live ? ICON.pause : ICON.play) + '</span><span data-timer-time>' + fmtTimer(showSec) + '</span></button></div>' +
      '<div class="hero-teams">' +
        '<div class="hero-team"><span class="avatar xl" style="' + avStyle(g.a) + '">' + esc(initials(nA)) + '</span><b>' + esc(nA) + '</b>' + playersPills(teamPlayers(S, g.a)) + '</div>' +
        '<div class="hero-vs">VS</div>' +
        '<div class="hero-team"><span class="avatar xl" style="' + avStyle(g.b) + '">' + esc(initials(nB)) + '</span><b>' + esc(nB) + '</b>' + playersPills(teamPlayers(S, g.b)) + '</div>' +
      '</div></div>';
  }

  /* ---- cadastro de jogadores + sorteio (aparece na 1ª tela e na aba Times) ---- */
  function playersCardHTML() {
    const S = state.settings;
    const hasDraw = S.teamPlayers.some((t) => t.length);
    const st = playersStatus(S);
    let seg = '';
    for (let v = MIN_TEAMS; v <= MAX_TEAMS; v++) {
      seg += '<button type="button" class="seg-btn' + (v === S.teamNames.length ? ' is-active' : '') + '" data-teams="' + v + '" aria-pressed="' + (v === S.teamNames.length) + '">' + v + '</button>';
    }
    return '<div class="card players-card' + (hasDraw ? '' : ' first') + '">' +
      '<h2>' + (hasDraw ? '✍️ Jogadores presentes' : '🎰 Monte os times') + '</h2>' +
      (hasDraw ? '' : '<p class="hint" style="margin-bottom:10px">Cole os nomes (um por linha) ou adicione um a um, escolha quantos times e sorteie. Cada time fica com pelo menos ' + MIN_PER_TEAM + ' jogadores.</p>') +
      '<textarea class="players-input" data-players rows="' + (hasDraw ? 6 : 7) + '" placeholder="João\nPedro\nAna\nCarlos\n..." aria-label="Lista de jogadores">' + esc(S.players.join('\n')) + '</textarea>' +
      '<form class="add-player" data-add-pool><input type="text" maxlength="40" placeholder="＋ Adicionar jogador" aria-label="Adicionar jogador à lista"><button class="tbtn primary" type="submit" aria-label="Adicionar">＋</button></form>' +
      '<div class="players-row"><div class="players-meta" style="margin:0"><b>' + S.players.length + '</b>/' + MAX_PLAYERS + ' jogadores</div>' +
        '<div class="seg" role="group" aria-label="Quantidade de times">' + seg + '<span class="seg-label">times</span></div></div>' +
      '<div class="players-msg ' + st.cls + '">' + st.msg + '</div>' +
      '<button type="button" class="btn primary" data-act="draw"' + (st.canDraw ? '' : ' disabled') + '>🎰 Sortear times</button>' +
      (hasDraw ? '<button type="button" class="btn ghost danger sm" data-act="clear-teams" style="margin-top:8px">Limpar sorteio</button>' : '') +
      '</div>';
  }

  // atualiza só contador/aviso/botão enquanto a pessoa digita (sem redesenhar o textarea)
  function updatePlayersCardLive(card) {
    const S = state.settings;
    const st = playersStatus(S);
    const meta = card.querySelector('.players-meta');
    if (meta) meta.innerHTML = '<b>' + S.players.length + '</b>/' + MAX_PLAYERS + ' jogadores';
    const msg = card.querySelector('.players-msg');
    if (msg) { msg.className = 'players-msg ' + st.cls; msg.innerHTML = st.msg; }
    const btn = card.querySelector('[data-act="draw"]');
    if (btn) btn.disabled = !st.canDraw;
  }

  function renderJogos(sch) {
    const S = state.settings, R = state.results;
    const next = nextGame(sch, R);
    const played = countPlayed(sch, R);
    const finished = played === sch.games.length && sch.games.length > 0;
    const hasDraw = S.teamPlayers.some((t) => t.length);
    let html = '';
    if (finished) html += championHTML(computeStandings(S, R, sch));
    else if (!hasDraw) html += playersCardHTML();      // 1ª tela: cadastrar e sortear
    else if (next) html += heroHTML(next);
    sch.rounds.forEach((pairs, r) => {
      const games = sch.games.filter((g) => g.round === r + 1);
      if (!games.length) return;
      html += '<div class="round"><div class="round-head"><b>Rodada ' + (r + 1) + '</b><span>' + games.length +
        ' jogo' + (games.length > 1 ? 's' : '') + ' · ' + fmtHM(games[0].start) + '–' + fmtHM(games[games.length - 1].end) + '</span></div>';
      for (const g of games) {
        const res = R[g.key];
        const isNext = !!(next && next.key === g.key);
        const isLive = timer.key === g.key && timer.running;
        const cls = 'match' + (res ? ' done' : '') + (isNext ? ' next' : '') + (isLive ? ' is-live' : '');
        const status = isLive
          ? '<span class="live"><i></i>' + fmtTimer(timer.remaining) + '</span>'
          : res ? '<span class="status done">✓ Finalizado</span>'
          : isNext ? '<span class="status next">Próximo</span>' : '';
        const aWin = res && res.a > res.b, bWin = res && res.b > res.a;
        const nA = teamName(S, g.a), nB = teamName(S, g.b);
        const cA = colors(g.a), cB = colors(g.b);
        html += '<button type="button" class="' + cls + '" data-match="' + g.key + '" style="--ca1:' + cA[0] + ';--ca2:' + cA[1] + ';--cb1:' + cB[0] + ';--cb2:' + cB[1] + '" aria-label="' + esc(nA) + ' contra ' + esc(nB) + ', ' + fmtHM(g.start) + '">' +
          '<div class="match-top"><span class="chip time">' + fmtHM(g.start) + '</span><span class="chip">R' + g.round + '</span>' + status + '</div>' +
          '<div class="match-body">' +
            '<div class="team a"><span class="avatar" style="' + avStyle(g.a) + '">' + esc(initials(nA)) + '</span><div class="tcol"><span class="tname ' + (aWin ? 'win' : res ? 'lose' : '') + '">' + esc(nA) + '</span>' + stackHTML(teamPlayers(S, g.a)) + '</div></div>' +
            '<div class="score ' + (res ? '' : 'pending') + '"><span class="s">' + (res ? res.a : '–') + '</span><span class="sep">×</span><span class="s">' + (res ? res.b : '–') + '</span></div>' +
            '<div class="team b"><div class="tcol"><span class="tname ' + (bWin ? 'win' : res ? 'lose' : '') + '">' + esc(nB) + '</span>' + stackHTML(teamPlayers(S, g.b)) + '</div><span class="avatar" style="' + avStyle(g.b) + '">' + esc(initials(nB)) + '</span></div>' +
          '</div></button>';
      }
      html += '</div>';
    });
    viewJogos.innerHTML = html;
  }

  function renderClassificacao(sch) {
    const S = state.settings, R = state.results;
    const st = computeStandings(S, R, sch);
    const played = countPlayed(sch, R);
    const finished = played === sch.games.length && sch.games.length > 0;
    const leaders = st.filter((r) => r.pos === 1);
    const maxPts = Math.max(1, ...st.map((r) => r.pts));
    // melhor ataque = mais gols pró · melhor defesa = menos gols sofridos (só entre quem já jogou)
    const playedRows = st.filter((r) => r.pj > 0);
    const bestAtt = playedRows.filter((r) => r.gp > 0 && r.gp === Math.max(...playedRows.map((x) => x.gp)));
    const bestDef = playedRows.filter((r) => r.gc === Math.min(...playedRows.map((x) => x.gc)));
    let head = '';
    if (finished) head += championHTML(st);
    else {
      head += '<p class="hint">A classificação atualiza sozinha conforme os placares são lançados.' +
        (played > 0 && leaders.length === 1 ? ' Líder: <b>' + esc(leaders[0].name) + '</b> com ' + leaders[0].pts + ' pts.' : '') + '</p>';
    }
    const cols = '<div class="st-row st-head"><div>#</div><div class="tl">Time</div><div>Pts</div><div>J</div><div>V</div><div>E</div><div>D</div>' +
      '<div class="gx">GP</div><div class="gx">GC</div><div>SG</div></div>';
    let rows = '';
    for (const r of st) {
      const hasPts = r.pj > 0;
      const lead = r.pos === 1 && hasPts;
      const second = r.pos === 2 && hasPts, third = r.pos === 3 && hasPts;
      const posLabel = lead ? '🥇' : second ? '🥈' : third ? '🥉' : r.pos;
      const width = Math.round((r.pts / maxPts) * 100);
      const isAtt = bestAtt.some((x) => x.idx === r.idx), isDef = bestDef.some((x) => x.idx === r.idx);
      rows += '<div class="st-row' + (lead ? ' leader' : second ? ' second' : third ? ' third' : '') + '">' +
        '<div class="pos' + (lead ? ' gold' : '') + '">' + posLabel + '</div>' +
        '<div class="st-team"><span class="avatar sm" style="' + avStyle(r.idx) + '">' + esc(initials(r.name)) + '</span><span class="st-name">' + esc(r.name) + '</span></div>' +
        '<div class="st-num pts">' + r.pts + '</div><div class="st-num">' + r.pj + '</div><div class="st-num">' + r.v + '</div>' +
        '<div class="st-num">' + r.e + '</div><div class="st-num">' + r.d + '</div>' +
        '<div class="st-num gx' + (isAtt ? ' best' : '') + '" title="' + (isAtt ? 'melhor ataque' : '') + '">' + r.gp + '</div>' +
        '<div class="st-num gx' + (isDef ? ' best def' : '') + '" title="' + (isDef ? 'melhor defesa' : '') + '">' + r.gc + '</div>' +
        '<div class="st-num">' + fmtSg(r.sg) + '</div>' +
        '<i class="st-bar" style="width:' + width + '%"></i></div>';
    }
    const sc = computeScorers(S, R, sch);
    const bestLine = playedRows.length &&
      '<div class="best-line">⚔️ Melhor ataque: <b>' + esc(bestAtt.length ? bestAtt.map((r) => r.name).join(' e ') + '</b> (' + bestAtt[0].gp + (bestAtt[0].gp === 1 ? ' gol)' : ' gols)') : '—') +
      ' · 🛡️ Melhor defesa: <b>' + esc(bestDef.map((r) => r.name).join(' e ')) + '</b> (' + bestDef[0].gc + (bestDef[0].gc === 1 ? ' sofrido)' : ' sofridos)') + '</div>';
    viewClassificacao.innerHTML = head +
      '<div class="standings' + (showGoals ? ' show-goals' : '') + '">' + cols + rows + '</div>' +
      '<div class="legend">Pts = pontos · J = jogos · V/E/D = vitórias, empates e derrotas · GP = gols marcados · GC = gols sofridos · SG = saldo. ' +
      'Desempate: saldo → gols pró → confronto direto → sorteio. ' +
      '<button type="button" class="link-btn" data-toggle="goals">' + (showGoals ? 'Ocultar gols' : 'Mostrar gols') + '</button>' +
      (bestLine || '') + '</div>' +
      scorersCardHTML(sc);
  }

  function scorersCardHTML(sc) {
    const S = state.settings;
    if (!sc.scorers.length && !sc.own.length) {
      return '<div class="card"><h2>⚽ Artilharia</h2><p class="hint" style="margin:0">Nenhum gol com autor ainda. Ao lançar o placar, toque no nome de quem marcou — a artilharia monta sozinha aqui e vai no relatório em PDF.</p></div>';
    }
    const max = Math.max(1, ...sc.scorers.map((p) => p.goals));
    const top = sc.scorers.slice(0, 12);
    let html = '<div class="card"><h2>⚽ Artilharia <small>' + plural(sc.scorers.length, 'autor de gol', 'autores de gol') + '</small></h2><ol class="scorers">';
    top.forEach((p, i) => {
      const ti = p.teams[0];
      html += '<li class="scorer' + (i === 0 ? ' top' : '') + '">' +
        '<span class="s-pos">' + (i === 0 ? '👑' : i + 1) + '</span>' +
        '<span class="avatar sm" style="' + avStyle(ti) + '">' + esc(initials(p.name)) + '</span>' +
        '<span class="s-name">' + esc(p.name) + '<small>' + esc(p.teams.map((t) => teamName(S, t)).join(' / ')) + '</small></span>' +
        '<b class="s-goals">' + p.goals + '</b>' +
        '<i class="s-bar" style="width:' + Math.round((p.goals / max) * 100) + '%"></i></li>';
    });
    if (sc.scorers.length > top.length) {
      const g = sc.scorers[top.length].goals;
      html += '<li class="scorer more">+ ' + (sc.scorers.length - top.length) + ' com ' + g + ' gol' + (g > 1 ? 'es' : '') + '</li>';
    }
    html += '</ol>';
    if (sc.own.length) {
      html += '<div class="own-list"><span>🤚 Gols contra</span>' + sc.own.map((p) =>
        '<span class="own-chip">' + esc(p.name) + ' <small>' + esc(teamName(S, p.teams[0])) + '</small>' + (p.goals > 1 ? ' ×' + p.goals : '') + '</span>').join('') + '</div>';
    }
    return html + '</div>';
  }

  const pillStyle = (p) => { const c = playerColor(p); return '--c1:' + c[0] + ';--c2:' + c[1]; };

  function renderTimes() {
    const S = state.settings;
    const teams = S.teamPlayers.map((t) => t.slice());
    const unassigned = unassignedPlayers(S.players, teams);
    let html = playersCardHTML();
    if (unassigned.length) {
      html += '<div class="card warn"><h2>⚠️ Sem time (' + unassigned.length + ')</h2><div class="team-card-body" style="padding:0">' +
        unassigned.map((p) => '<span class="pill"><i style="' + pillStyle(p) + '">' + esc(initials(p)) + '</i><span class="pname">' + esc(p) + '</span>' +
          '<button type="button" class="pill-x" data-pool-remove="' + esc(p) + '" aria-label="Tirar ' + esc(p) + ' da lista">×</button></span>').join('') +
        '</div><button type="button" class="btn ghost sm" data-act="distribute" style="margin-top:12px">Distribuir entre os times</button></div>';
    }
    teams.forEach((players, i) => {
      const c = colors(i);
      const name = teamName(S, i);
      html += '<div class="team-card">' +
        '<div class="team-card-head" style="--c1:' + c[0] + ';--c2:' + c[1] + '"><span class="avatar lg" style="' + avStyle(i) + '">' + esc(initials(name)) + '</span>' +
          '<div style="min-width:0"><b>' + esc(name) + '</b><small>' + players.length + ' jogador' + (players.length === 1 ? '' : 'es') + '</small></div></div>' +
        '<div class="team-card-body">' +
          (players.length
            ? players.map((p) => '<span class="pill"><i style="' + pillStyle(p) + '">' + esc(initials(p)) + '</i><span class="pname">' + esc(p) + '</span>' +
                '<button type="button" class="pill-x" data-remove-team="' + i + '" data-remove-name="' + esc(p) + '" aria-label="Tirar ' + esc(p) + ' do time">×</button></span>').join('')
            : '<p class="hint" style="margin:0;width:100%">Nenhum jogador sorteado ainda.</p>') +
          '<form class="add-player" data-add-team="' + i + '"><input type="text" maxlength="40" placeholder="＋ Adicionar jogador" aria-label="Adicionar jogador em ' + esc(name) + '"><button class="tbtn primary" type="submit" aria-label="Adicionar">＋</button></form>' +
        '</div></div>';
    });
    viewTimes.innerHTML = html;
  }

  function renderMais(sch) {
    const S = state.settings;
    const n = S.teamNames.length;
    const total = sch.games.length;
    const dur = total * sch.block - S.transitionMinutes;
    const ok = dur <= S.availableMinutes;
    let opts = '';
    for (let v = MIN_TEAMS; v <= MAX_TEAMS; v++) opts += '<option value="' + v + '"' + (v === n ? ' selected' : '') + '>' + v + ' times</option>';
    let teamInputs = '';
    S.teamNames.forEach((name, i) => {
      const c = colors(i);
      teamInputs += '<label class="team-edit"><span class="dot" style="background:linear-gradient(145deg,' + c[0] + ',' + c[1] + ')"></span>' +
        '<input type="text" maxlength="24" data-team="' + i + '" value="' + esc(name) + '" placeholder="Time ' + (i + 1) + '" aria-label="Nome do time ' + (i + 1) + '"></label>';
    });
    viewMais.innerHTML =
      '<div class="card"><h2>⚙️ Ajustes do torneio</h2>' +
        '<label class="field"><span>Nome do torneio</span><input type="text" maxlength="40" data-set="name" value="' + esc(S.name) + '"></label>' +
        '<div class="grid2">' +
          '<label class="field"><span>Quantidade de times (4 a 6)</span><select data-set="teamCount">' + opts + '</select></label>' +
          '<label class="field"><span>Início</span><input type="time" data-set="startTime" value="' + esc(S.startTime) + '"></label>' +
          '<label class="field"><span>Minutos por jogo</span><input type="number" inputmode="numeric" min="1" max="60" data-set="matchMinutes" value="' + S.matchMinutes + '"></label>' +
          '<label class="field"><span>Minutos de troca</span><input type="number" inputmode="numeric" min="0" max="20" data-set="transitionMinutes" value="' + S.transitionMinutes + '"></label>' +
          '<label class="field"><span>Pontos por vitória</span><input type="number" inputmode="numeric" min="1" max="10" data-set="pointsWin" value="' + S.pointsWin + '"></label>' +
          '<label class="field"><span>Pontos por empate</span><input type="number" inputmode="numeric" min="0" max="10" data-set="pointsDraw" value="' + S.pointsDraw + '"></label>' +
        '</div>' +
        '<div class="summary ' + (ok ? 'ok' : 'warn') + '">' + total + ' jogos em ' + sch.rounds.length + ' rodadas · ' + fmtHM(sch.start) + ' → ' + fmtHM(sch.end) +
          ' · duração <b>' + fmtDur(dur) + '</b> ' + (ok ? '✅ cabe em ' + fmtDur(S.availableMinutes) : '⚠️ passa de ' + fmtDur(S.availableMinutes) + ' em ' + fmtDur(dur - S.availableMinutes)) + '</div>' +
        '<label class="field" style="margin-top:12px"><span>Tempo disponível para o torneio (min)</span><input type="number" inputmode="numeric" min="10" max="1440" data-set="availableMinutes" value="' + S.availableMinutes + '"></label>' +
      '</div>' +
      '<div class="card"><h2>🏷️ Nomes dos times</h2>' + teamInputs + '</div>' +
      '<div class="card"><h2>📲 Compartilhar e backup</h2>' +
        '<button type="button" class="btn primary" data-act="share">Compartilhar classificação</button>' +
        '<div class="grid2" style="margin-top:10px"><button type="button" class="btn ghost" data-act="export">Exportar backup</button><button type="button" class="btn ghost" data-act="import">Importar backup</button></div>' +
        '<div class="grid2" style="margin-top:10px"><button type="button" class="btn ghost danger" data-act="clear-scores">Limpar placares</button><button type="button" class="btn ghost danger" data-act="reset">♻️ Zerar tudo</button></div>' +
        '<input type="file" id="import-file" accept="application/json,.json" hidden>' +
      '</div>' +
      '<div class="card"><h2>🏁 Encerrar o torneio</h2>' +
        '<p class="hint">Quando a pelada acabar: o app gera o <b>relatório em PDF</b> com a classificação, os times e os resultados, você envia no grupo e ele <b>zera tudo sozinho</b> para a próxima.</p>' +
        '<button type="button" class="btn primary" data-act="finalize">🏁 Finalizar torneio</button>' +
        '<button type="button" class="btn ghost" data-act="pdf" style="margin-top:8px">📄 Só gerar o PDF (não zera)</button>' +
        (hasUndo() ? '<button type="button" class="btn ghost sm" data-act="undo-reset" style="margin-top:8px">↩️ Restaurar o último torneio</button>' : '') +
      '</div>' +
      '<div class="card"><h2>📋 Regras</h2><ul class="rules">' +
        '<li>' + MIN_TEAMS + ' a ' + MAX_TEAMS + ' times, todos contra todos em turno único: ' + total + ' jogos, cada time joga ' + (n - 1) + ' vezes.</li>' +
        '<li>Até ' + MAX_PLAYERS + ' jogadores, com no mínimo ' + MIN_PER_TEAM + ' por time. O sorteio equilibra: a diferença entre times é de no máximo 1 jogador.</li>' +
        '<li>' + S.matchMinutes + ' min por jogo em tempo único + ' + S.transitionMinutes + ' min de troca, em 1 campo, sempre no horário marcado.</li>' +
        '<li>Vitória vale ' + S.pointsWin + ' ponto' + (S.pointsWin > 1 ? 's' : '') + ', empate ' + S.pointsDraw + (S.pointsDraw === 1 ? ' ponto' : ' pontos') + ', derrota 0.</li>' +
        '<li>Desempate: saldo de gols → gols pró → confronto direto → sorteio (moeda).</li>' +
        '<li>Se atrasar, corte o tempo dos últimos jogos — nunca corte jogo ou rodada.</li>' +
        '<li>Jogadores, sorteio e placares ficam salvos neste celular/navegador. Use "Exportar backup" para guardar ou levar para outro aparelho. Ao finalizar o torneio, o app gera o relatório em PDF e zera tudo.</li>' +
      '</ul></div>';
  }

  function maybeCelebrate(sch) {
    const finished = countPlayed(sch, state.results) === sch.games.length && sch.games.length > 0;
    if (finished && !celebrated) { celebrated = true; confetti(); }
    if (!finished) celebrated = false;
  }

  /* ---------------- abas ---------------- */
  function setTab(tab) {
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('is-active', v.dataset.view === tab));
    nav.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === tab));
    window.scrollTo(0, 0);
  }

  /* ---------------- folha de placar ---------------- */
  function openSheet(key) {
    const sch = buildSchedule(state.settings);
    const g = sch.games.find((x) => x.key === key);
    if (!g) return;
    const res = state.results[key];
    const goals = res && Array.isArray(res.goals) ? res.goals.map((g) => ({ s: g.s, n: g.n, o: !!g.o })) : [];
    draft = { key, a: res ? res.a : 0, b: res ? res.b : 0, goals, had: !!res };
    timerSetupFor(key);
    renderSheet(g, sch);
    sheetEl.hidden = false;
    document.body.classList.add('sheet-open');
  }

  // chips com quem marcou em cada lado ("João ×2", "🤚 Marcos" quando é gol contra)
  function goalsChipsHTML(goals, side) {
    const groups = [];
    (goals || []).forEach((g, i) => {
      if (g.s !== side) return;
      const last = groups[groups.length - 1];
      if (last && last.n === g.n && last.o === g.o) { last.c++; last.idx = i; }
      else groups.push({ n: g.n, o: g.o, c: 1, idx: i });
    });
    return groups.map((gp) =>
      '<span class="goal-chip' + (gp.o ? ' own' : '') + '" title="' + (gp.o ? 'gol contra' : gp.c + ' gol' + (gp.c > 1 ? 's' : '')) + '">' +
        (gp.o ? '🤚 ' : '') + esc(gp.n) + (gp.c > 1 ? ' <b>×' + gp.c + '</b>' : '') +
        '<button type="button" class="pill-x" data-goal-remove="' + gp.idx + '" aria-label="Tirar 1 gol de ' + esc(gp.n) + '">×</button></span>').join('');
  }

  // "Quem marcou?": listas dos dois times — tocar no nome soma 1 gol pro time dele
  function scorerBoxHTML(g) {
    const S = state.settings;
    const col = (idx, side) => {
      const list = teamPlayers(S, idx);
      const name = teamName(S, idx);
      return '<div class="sp" data-side="' + side + '" style="--c1:' + colors(idx)[0] + ';--c2:' + colors(idx)[1] + '"><div class="sp-head">' + esc(name) + '</div><ul>' +
        (list.length
          ? list.map((p) => '<li><button type="button" class="scorer-btn" data-goal="' + side + '" data-name="' + esc(p) + '">' + esc(p) + '</button></li>').join('')
          : '<li class="none">sem lista de jogadores</li>') +
        '</ul><form class="add-player" data-goal-other="' + side + '"><input type="text" maxlength="40" placeholder="＋ Outro nome (reserva)" aria-label="Nome de quem marcou pelo ' + esc(name) + '"><button class="tbtn primary" type="submit" aria-label="Adicionar gol">＋</button></form></div>';
    };
    return '<div class="scorer-box"><div class="scorer-head"><span data-scorer-hint>⚽ <b>Quem marcou?</b> Toque no nome.</span>' +
      '<button type="button" class="pill-toggle" data-own-toggle aria-pressed="false">🤚 gol contra</button></div>' +
      '<div class="sheet-players scorers-pick">' + col(g.a, 'a') + col(g.b, 'b') + '</div></div>';
  }

  function renderSheet(g, sch) {
    const S = state.settings;
    const others = sch.games.filter((x) => x.key !== g.key && !state.results[x.key]);
    const nA = teamName(S, g.a), nB = teamName(S, g.b);
    const picker = (side, idx, name) =>
      '<div class="sheet-team" data-side="' + side + '" style="--c1:' + colors(idx)[0] + ';--c2:' + colors(idx)[1] + '"><span class="avatar lg" style="' + avStyle(idx) + '">' + esc(initials(name)) + '</span>' +
        '<div class="sheet-name">' + esc(name) + '</div>' +
        '<div class="stepper">' +
          '<button type="button" class="step" data-step="' + side + ':-1" aria-label="Tirar um gol">−</button>' +
          '<input class="step-val" data-score="' + side + '" inputmode="numeric" readonly tabindex="-1" value="' + draft[side] + '" aria-label="Gols de ' + esc(name) + '">' +
          '<button type="button" class="step" data-step="' + side + ':1" aria-label="Mais um gol: escolher quem marcou">+</button>' +
        '</div>' +
        '<div class="goals-list" data-goals="' + side + '">' + goalsChipsHTML(draft.goals, side) + '</div></div>';
    sheetEl.innerHTML =
      '<div class="sheet-backdrop" data-close></div>' +
      '<div class="sheet-panel" role="dialog" aria-modal="true" aria-label="Lançar placar">' +
        '<div class="sheet-handle"></div>' +
        '<div class="sheet-head"><span class="chip time">' + fmtHM(g.start) + '</span><span class="chip">Rodada ' + g.round + '</span>' +
          '<button type="button" class="icon-btn" data-close aria-label="Fechar">✕</button></div>' +
        '<div class="sheet-teams">' + picker('a', g.a, nA) + '<div class="sheet-vs">×</div>' + picker('b', g.b, nB) + '</div>' +
        scorerBoxHTML(g) +
        '<div class="timer-box" id="timer-box">' +
          '<div><div class="timer-label">Cronômetro</div><div class="timer-display" id="timer-display">' + fmtTimer(timer.remaining) + '</div></div>' +
          '<div class="timer-btns">' +
            '<button type="button" class="tbtn primary" id="timer-toggle" aria-label="Iniciar cronômetro">' + (timer.running ? ICON.pause : ICON.play) + '</button>' +
            '<button type="button" class="tbtn" id="timer-reset" aria-label="Reiniciar cronômetro">' + ICON.reset + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="sheet-actions">' +
          '<button type="button" class="btn primary" data-save>Salvar placar</button>' +
          '<div class="grid2">' +
            '<button type="button" class="btn ghost" data-next' + (others.length ? '' : ' disabled') + '>Salvar e abrir o próximo</button>' +
            '<button type="button" class="btn ghost danger" data-clear' + (draft.had ? '' : ' disabled') + '>Limpar placar</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    updateTimerUI();
  }

  // atualiza só placares e chips (sem redesenhar a folha, pra não perder a rolagem)
  function updateSheetScores() {
    if (!draft) return;
    sheetEl.querySelectorAll('[data-score]').forEach((inp) => { inp.value = draft[inp.dataset.score]; });
    sheetEl.querySelectorAll('[data-goals]').forEach((box) => { box.innerHTML = goalsChipsHTML(draft.goals, box.dataset.goals); });
  }

  const otherSide = (side) => (side === 'a' ? 'b' : 'a');
  const isOwnMode = () => !!(draft && sheetEl.querySelector('.scorer-box.own-mode'));
  function setOwnMode(on) {
    const box = sheetEl.querySelector('.scorer-box');
    if (!box) return;
    box.classList.toggle('own-mode', on);
    const btn = box.querySelector('[data-own-toggle]');
    if (btn) { btn.classList.toggle('is-on', on); btn.setAttribute('aria-pressed', String(on)); }
    const hint = box.querySelector('[data-scorer-hint]');
    if (hint) hint.innerHTML = on ? '🤚 <b>Gol contra:</b> toque no jogador que marcou contra o próprio time.' : '⚽ <b>Quem marcou?</b> Toque no nome.';
  }
  function flashSide(side) {
    const sp = sheetEl.querySelector('.sp[data-side="' + side + '"]');
    if (!sp) return;
    sp.classList.remove('flash');
    void sp.offsetWidth;
    sp.classList.add('flash');
    setTimeout(() => sp.classList.remove('flash'), 1500);
    try { if (sp.scrollIntoView) sp.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* jsdom */ }
  }
  // gol: side = time do jogador tocado; em modo "gol contra" o gol conta pro adversário
  function addGoal(side, name, own) {
    if (!draft || !name) return;
    const counts = own ? otherSide(side) : side;
    draft.goals.push({ s: counts, n: name, o: !!own });
    draft[counts] = clamp(toInt(draft[counts], 0) + 1, 0, 99);
    if (own) setOwnMode(false);
    updateSheetScores();
  }
  function removeLastGoal(side) {
    if (!draft) return;
    for (let i = draft.goals.length - 1; i >= 0; i--) {
      if (draft.goals[i].s === side) { draft.goals.splice(i, 1); break; }
    }
    draft[side] = clamp(toInt(draft[side], 0) - 1, 0, 99);
    updateSheetScores();
  }
  function removeGoalAt(i) {
    if (!draft || !draft.goals[i]) return;
    const side = draft.goals[i].s;
    draft.goals.splice(i, 1);
    draft[side] = clamp(toInt(draft[side], 0) - 1, 0, 99);
    updateSheetScores();
  }

  function closeSheet() {
    if (confirmFinish) { const f = confirmFinish; confirmFinish = null; f(false); return; } // confirmação aberta = "cancelar"
    sheetEl.hidden = true;
    sheetEl.innerHTML = '';
    document.body.classList.remove('sheet-open');
    draft = null;
  }

  function saveResult(goNext) {
    if (!draft) return;
    const key = draft.key;
    const out = { a: clamp(toInt(draft.a, 0), 0, 99), b: clamp(toInt(draft.b, 0), 0, 99) };
    if (draft.goals.length) out.goals = draft.goals.slice();
    state.results[key] = out;
    save();
    closeSheet();
    render();
    toast('Placar salvo ✓');
    if (goNext) {
      const next = nextGame(buildSchedule(state.settings), state.results);
      if (next) openSheet(next.key);
    }
  }

  /* ---------------- cronômetro ---------------- */
  const timer = { key: null, total: 0, remaining: 0, endAt: 0, running: false, iv: null, ctx: null };
  let wakeLock = null;

  async function holdScreenAwake() {
    try {
      if ('wakeLock' in navigator && !wakeLock) wakeLock = await navigator.wakeLock.request('screen');
    } catch (e) { wakeLock = null; }
  }
  function releaseScreen() {
    try { if (wakeLock) wakeLock.release(); } catch (e) { /* ignore */ }
    wakeLock = null;
  }

  function timerReset() {
    if (timer.iv) clearInterval(timer.iv);
    timer.iv = null; timer.running = false;
    timer.total = state.settings.matchMinutes * 60;
    timer.remaining = timer.total;
    timer.endAt = 0;
    releaseScreen();
  }
  function timerSetupFor(key) {
    if (timer.key !== key) { timer.key = key; timerReset(); }
  }
  function timerToggle(key) {
    if (key && timer.key !== key) timerSetupFor(key); // vem do botão do próximo jogo
    if (timer.running) {
      timer.running = false;
      if (timer.iv) clearInterval(timer.iv);
      timer.iv = null;
      releaseScreen();
    } else {
      if (timer.remaining <= 0) timer.remaining = timer.total;
      timer.endAt = Date.now() + timer.remaining * 1000;
      timer.running = true;
      if (timer.iv) clearInterval(timer.iv);
      timer.iv = setInterval(timerTick, 250);
      ensureAudio();
      holdScreenAwake();
    }
    updateTimerUI();
    renderJogos(buildSchedule(state.settings));
  }
  function timerTick() {
    timer.remaining = Math.max(0, Math.ceil((timer.endAt - Date.now()) / 1000));
    if (timer.remaining <= 0) {
      timer.running = false;
      if (timer.iv) clearInterval(timer.iv);
      timer.iv = null;
      timeUp();
    }
    updateTimerUI();
  }
  function timeUp() {
    releaseScreen();
    beep();
    try { if (navigator.vibrate) navigator.vibrate([300, 120, 300, 120, 500]); } catch (e) { /* ignore */ }
    toast('⏱ Fim do tempo!');
    render();
  }
  function updateTimerUI() {
    const d = document.getElementById('timer-display');
    if (d) d.textContent = fmtTimer(timer.remaining);
    const box = document.getElementById('timer-box');
    if (box) box.classList.toggle('running', timer.running);
    const t = document.getElementById('timer-toggle');
    if (t) {
      t.innerHTML = timer.running ? ICON.pause : ICON.play;
      t.setAttribute('aria-label', timer.running ? 'Pausar cronômetro' : 'Iniciar cronômetro');
    }
    // só o selo pequeno dos cards (os cards em si usam .is-live)
    document.querySelectorAll('.match .live').forEach((el) => { el.innerHTML = '<i></i>' + fmtTimer(timer.remaining); });
    document.querySelectorAll('[data-timer]').forEach((b) => {
      const live = timer.key === b.dataset.timer && timer.running;
      b.classList.toggle('running', live);
      const ico = b.querySelector('.ht-ico');
      if (ico) ico.innerHTML = live ? ICON.pause : ICON.play;
      const tm = b.querySelector('[data-timer-time]');
      if (tm) tm.textContent = fmtTimer(timer.key === b.dataset.timer ? timer.remaining : state.settings.matchMinutes * 60);
    });
  }
  function ensureAudio() {
    if (!timer.ctx) {
      const AC = global.AudioContext || global.webkitAudioContext;
      if (AC) { try { timer.ctx = new AC(); } catch (e) { timer.ctx = null; } }
    }
    if (timer.ctx && timer.ctx.state === 'suspended') timer.ctx.resume().catch(() => {});
  }
  function beep() {
    let ctx = timer.ctx;
    if (!ctx) {
      const AC = global.AudioContext || global.webkitAudioContext;
      try { ctx = AC ? new AC() : null; } catch (e) { ctx = null; }
    }
    if (!ctx) return;
    const t0 = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'square'; o.frequency.value = 880;
      const t = t0 + i * 0.4;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      o.connect(g); g.connect(ctx.destination);
      o.start(t); o.stop(t + 0.3);
    }
  }

  /* ---------------- times: quantidade ---------------- */
  function setTeamCount(n) {
    const S = state.settings;
    n = clamp(toInt(n, S.teamNames.length), MIN_TEAMS, MAX_TEAMS);
    if (n === S.teamNames.length) { render(); return; }
    if (Object.keys(state.results).length && !global.confirm('Mudar a quantidade de times apaga os placares lançados. Continuar?')) { render(); return; }
    while (S.teamNames.length < n) S.teamNames.push('Time ' + (S.teamNames.length + 1));
    S.teamNames.length = n;
    while (S.teamPlayers.length < n) S.teamPlayers.push([]);
    S.teamPlayers.length = n; // quem sobrou continua na lista e aparece em "Sem time"
    state.results = {};
    timer.key = null; timerReset(); timer.key = null;
    save(); render();
  }

  /* ---------------- compartilhar / backup ---------------- */
  function buildShareText(sch) {
    const S = state.settings, R = state.results;
    const st = computeStandings(S, R, sch);
    const played = countPlayed(sch, R), total = sch.games.length;
    const lines = ['🏆 *' + S.name + '* — Classificação', S.teamNames.length + ' times · ' + played + '/' + total + ' jogos', ''];
    st.forEach((r) => lines.push(r.pos + '. ' + r.name + ' — *' + r.pts + ' pts* (' + r.v + 'V ' + r.e + 'E ' + r.d + 'D, SG ' + fmtSg(r.sg) + ')'));
    const next = nextGame(sch, R);
    if (next) {
      lines.push('', '▶ Próximo: ' + teamName(S, next.a) + ' × ' + teamName(S, next.b) + ' às ' + fmtHM(next.start));
      const pa = teamPlayers(S, next.a), pb = teamPlayers(S, next.b);
      if (pa.length) lines.push('   ' + teamName(S, next.a) + ': ' + pa.join(', '));
      if (pb.length) lines.push('   ' + teamName(S, next.b) + ': ' + pb.join(', '));
    } else {
      const tied = st.filter((r) => r.pos === 1);
      lines.push('', tied.length > 1 ? '👑 Empate no topo — sorteio entre ' + tied.map((r) => r.name).join(' e ') : '👑 Campeão: ' + st[0].name + '!');
    }
    const done = sch.games.filter((g) => R[g.key]);
    if (done.length) {
      lines.push('', 'Resultados:');
      done.forEach((g) => {
        const r = R[g.key];
        const who = r.goals && r.goals.length ? goalsText(r.goals, false) : '';
        const own = r.goals && r.goals.length ? goalsText(r.goals, true) : '';
        lines.push('• ' + teamName(S, g.a) + ' ' + r.a + ' × ' + r.b + ' ' + teamName(S, g.b) +
          (who || own ? '  (' + [who, own ? 'contra: ' + own : ''].filter(Boolean).join(' · ') + ')' : ''));
      });
    }
    const sc = computeScorers(S, R, sch);
    if (sc.scorers.length) lines.push('', '⚽ Artilharia: ' + sc.scorers.slice(0, 6).map((p) => p.name + ' (' + teamName(S, p.teams[0]) + ') ' + p.goals).join(' · '));
    if (sc.own.length) lines.push('🤚 Gols contra: ' + sc.own.map((p) => p.name + ' (' + teamName(S, p.teams[0]) + ') ' + p.goals).join(' · '));
    if (S.teamPlayers.some((t) => t.length)) {
      lines.push('', '👥 Times:');
      S.teamNames.forEach((_, i) => { const t = teamPlayers(S, i); if (t.length) lines.push('*' + teamName(S, i) + '*: ' + t.join(', ')); });
    }
    return lines.join('\n');
  }

  async function share() {
    const text = buildShareText(buildSchedule(state.settings));
    if (navigator.share) {
      try { await navigator.share({ title: state.settings.name, text }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(text); toast('Classificação copiada! É só colar no WhatsApp.'); }
    catch (e) { global.prompt('Copie o texto abaixo:', text); }
  }

  function exportBackup() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'torneio-pelada-backup.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('Backup exportado');
  }

  function importBackup(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        const s = data && data.settings;
        if (!s || !Array.isArray(s.teamNames) || s.teamNames.length < MIN_TEAMS) throw new Error('inválido');
        if (!global.confirm('Importar este backup? Os ajustes e placares atuais serão substituídos.')) return;
        state = normalize(data);
        save(); render();
        toast('Backup importado');
      } catch (e) {
        global.alert('Arquivo inválido. Use um backup exportado por este site.');
      }
    };
    reader.readAsText(file);
  }

  /* ---------------- confirmação (folha) ---------------- */
  let confirmFinish = null;
  function askConfirm(o) {
    return new Promise((resolve) => {
      closeSheet();
      let done = false;
      const finish = (v) => { if (done) return; done = true; confirmFinish = null; resolve(v); closeSheet(); };
      confirmFinish = finish;
      sheetEl.innerHTML =
        '<div class="sheet-backdrop" data-close></div>' +
        '<div class="sheet-panel confirm" role="alertdialog" aria-modal="true" aria-label="' + esc(o.title) + '">' +
          '<div class="sheet-handle"></div>' +
          '<div class="confirm-icon">' + o.icon + '</div>' +
          '<h3 class="confirm-title">' + esc(o.title) + '</h3>' +
          '<p class="confirm-text">' + o.text + '</p>' +
          '<div class="confirm-actions">' +
            '<button type="button" class="btn ghost" data-cancel>' + esc(o.cancelLabel || 'Cancelar') + '</button>' +
            '<button type="button" class="btn ' + (o.danger ? 'danger-solid' : 'primary') + '" data-ok>' + esc(o.okLabel || 'Confirmar') + '</button>' +
          '</div></div>';
      sheetEl.hidden = false;
      document.body.classList.add('sheet-open');
      sheetEl.querySelector('[data-ok]').addEventListener('click', () => finish(true));
      sheetEl.querySelector('[data-cancel]').addEventListener('click', () => finish(false));
      sheetEl.querySelector('.sheet-backdrop').addEventListener('click', () => finish(false));
    });
  }

  /* ---------------- relatório em PDF ---------------- */
  function slugify(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  }

  // dados do relatório: classificação, jogadores por time e resultados por rodada
  function reportData() {
    const S = state.settings, R = state.results;
    const sch = buildSchedule(S);
    const st = computeStandings(S, R, sch);
    const played = countPlayed(sch, R), total = sch.games.length;
    const finished = played === total && total > 0;
    const leaders = finished ? st.filter((r) => r.pos === 1) : [];
    const now = new Date();
    const dateText = now.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }) + ' · ' + pad(now.getHours()) + ':' + pad(now.getMinutes());
    const champ = leaders.length === 1 ? leaders[0] : null;
    const playedRows = st.filter((r) => r.pj > 0);
    const bestAttack = playedRows.length ? playedRows.reduce((m, r) => (r.gp > m.gp ? r : m)) : null;
    const bestDefense = playedRows.length ? playedRows.reduce((m, r) => (r.gc < m.gc ? r : m)) : null;
    const sc = computeScorers(S, R, sch);
    return {
      title: S.name,
      subtitle: finished ? 'Relatório final' : 'Relatório parcial (' + played + ' de ' + total + ' jogos)',
      dateText,
      footer: 'Gerado pelo Torneio da Pelada',
      meta: [
        S.teamNames.length + ' times', total + ' jogos', S.matchMinutes + ' min por jogo',
        'Vitória ' + S.pointsWin + ' pts · empate ' + S.pointsDraw, 'Início ' + fmtHM(sch.start) + ' · fim ' + fmtHM(sch.end),
      ],
      champion: champ ? { name: champ.name, line: champ.pts + ' pontos · ' + champ.v + 'V ' + champ.e + 'E ' + champ.d + 'D · saldo ' + fmtSg(champ.sg) } : null,
      attackDefense: bestDefense
        ? (bestAttack && bestAttack.gp > 0 ? 'Melhor ataque: ' + bestAttack.name + ' (' + bestAttack.gp + (bestAttack.gp === 1 ? ' gol)' : ' gols)') : '') +
          (bestAttack && bestAttack.gp > 0 ? '   ·   ' : '') + 'Melhor defesa: ' + bestDefense.name + ' (' + bestDefense.gc + (bestDefense.gc === 1 ? ' sofrido)' : ' sofridos)')
        : '',
      scorers: sc.scorers.map((p) => ({ name: p.name, team: p.teams.map((t) => teamName(S, t)).join(' / '), color: colors(p.teams[0])[0], goals: p.goals })),
      own: sc.own.map((p) => ({ name: p.name, team: p.teams.map((t) => teamName(S, t)).join(' / '), goals: p.goals })),
      standings: st.map((r) => ({
        pos: r.pos, name: r.name, color: colors(r.idx)[0], pts: r.pts, pj: r.pj, v: r.v, e: r.e, d: r.d, gp: r.gp, gc: r.gc, sg: r.sg,
        champion: !!champ && r.idx === champ.idx,
      })),
      playersByTeam: S.teamNames.map((_, i) => ({ name: teamName(S, i), color: colors(i)[0], players: teamPlayers(S, i) })),
      rounds: sch.rounds.map((pairs, r) => {
        const games = sch.games.filter((g) => g.round === r + 1);
        return {
          label: 'Rodada ' + (r + 1) + '  ·  ' + fmtHM(games[0].start) + '–' + fmtHM(games[games.length - 1].end),
          games: games.map((g) => {
            const res = R[g.key];
            const gl = res && Array.isArray(res.goals) ? res.goals : [];
            return {
              time: fmtHM(g.start), a: teamName(S, g.a), b: teamName(S, g.b), sa: res ? res.a : null, sb: res ? res.b : null,
              sc: goalsText(gl, false) || null, so: goalsText(gl, true) || null,
            };
          }),
        };
      }),
    };
  }

  function buildPdf() {
    const Ctor = global.jspdf && global.jspdf.jsPDF;
    if (!Ctor || typeof global.buildReportPdf !== 'function') throw new Error('gerador de PDF não carregou — confira a conexão e recarregue a página');
    return global.buildReportPdf(Ctor, reportData());
  }

  function pdfFile(doc) {
    const d = new Date();
    const name = 'Relatorio-' + (slugify(state.settings.name) || 'torneio') + '-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '.pdf';
    return new File([doc.output('arraybuffer')], name, { type: 'application/pdf' });
  }

  function canShareFiles(file) {
    try { return !!(navigator.share && navigator.canShare && navigator.canShare({ files: [file] })); } catch (e) { return false; }
  }
  function downloadFile(file) {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url; a.download = file.name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  }
  // manda o PDF: compartilhar (WhatsApp etc.) quando o celular permite, senão baixa
  function deliverPdf(file) {
    if (canShareFiles(file)) {
      navigator.share({ files: [file], title: state.settings.name + ' — classificação', text: 'Relatório do ' + state.settings.name })
        .catch((e) => { if (!(e && e.name === 'AbortError')) { try { downloadFile(file); } catch (e2) { /* ignore */ } } });
      return 'share';
    }
    downloadFile(file);
    toast('📄 PDF salvo em Downloads/Arquivos: ' + file.name, { duration: 4000 });
    return 'download';
  }

  /* ---------------- zerar / finalizar ---------------- */
  function hasUndo() {
    try { return !!global.localStorage.getItem(UNDO_KEY); } catch (e) { return false; }
  }

  function resetAll(snapshot, msg) {
    state = defaultState();
    save();
    try { global.localStorage.setItem(UNDO_KEY, snapshot); } catch (e) { /* sem espaço */ }
    timerReset(); timer.key = null;
    closeSheet();
    render(); setTab('jogos');
    toast(msg || 'Tudo zerado para a próxima pelada.', { duration: 10000, action: { label: 'Desfazer', onClick: undoReset } });
  }

  function undoReset() {
    let snap = null;
    try { snap = JSON.parse(global.localStorage.getItem(UNDO_KEY) || 'null'); } catch (e) { snap = null; }
    if (!snap) { toast('Nada para desfazer'); return; }
    state = normalize(snap);
    save();
    try { global.localStorage.removeItem(UNDO_KEY); } catch (e) { /* ignore */ }
    render(); setTab('jogos');
    toast('Torneio restaurado ✓');
  }

  // Finalizar: gera o PDF (compartilhar/baixar) e só então zera tudo
  async function finalizeTournament() {
    const sch = buildSchedule(state.settings);
    const pending = sch.games.length - countPlayed(sch, state.results);
    const ok = await askConfirm({
      icon: '🏁', title: 'Finalizar o torneio?', okLabel: 'Gerar PDF e zerar', cancelLabel: 'Agora não',
      text: 'O app gera o <b>relatório em PDF</b> (classificação, times e resultados) para você enviar no grupo da pelada. ' +
        'Em seguida ele <b>zera tudo sozinho</b> — jogadores, times, sorteio e placares — deixando tudo pronto para a próxima.' +
        (pending > 0 ? '<br><br>⚠️ Ainda falta(m) <b>' + pending + ' jogo(s)</b> sem placar: o relatório sai como parcial.' : '') +
        '<br><br>Se tocar por engano, dá pra <b>desfazer</b> no aviso que aparece depois.',
    });
    if (!ok) return;
    let file;
    try { file = pdfFile(buildPdf()); }
    catch (e) { global.alert('Não consegui gerar o PDF (' + e.message + '). Nada foi apagado.'); return; }
    const snapshot = JSON.stringify(state);
    if (canShareFiles(file)) {
      try {
        await navigator.share({ files: [file], title: state.settings.name + ' — classificação', text: 'Relatório do ' + state.settings.name });
      } catch (e) {
        if (e && e.name === 'AbortError') { toast('Relatório não enviado. Nada foi apagado — toque em Finalizar de novo quando quiser.', { duration: 4500 }); return; }
        try { downloadFile(file); } catch (e2) { /* ignore */ }
      }
    } else {
      try { downloadFile(file); } catch (e) { /* ignore */ }
    }
    resetAll(snapshot, '🏁 Torneio finalizado! Relatório gerado e tudo zerado para a próxima.');
  }

  /* ---------------- toast / confete ---------------- */
  // toast com botão opcional (ex.: "Desfazer")
  function toast(msg, opts) {
    opts = opts || {};
    toastEl.className = 'toast' + (opts.action ? ' has-action' : '');
    toastEl.innerHTML = '<span>' + esc(msg) + '</span>' +
      (opts.action ? '<button type="button" class="toast-btn">' + esc(opts.action.label) + '</button>' : '');
    if (opts.action) toastEl.querySelector('.toast-btn').addEventListener('click', () => { hideToast(); opts.action.onClick(); });
    void toastEl.offsetWidth; // reinicia a transição
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, opts.duration || 2200);
  }
  function hideToast() {
    toastEl.classList.remove('show');
    clearTimeout(toastTimer);
    toastTimer = null;
  }
  function confetti() {
    const wrap = document.createElement('div');
    wrap.className = 'confetti';
    const palette = ['#22c55e', '#f59e0b', '#2563eb', '#ef4444', '#a855f7', '#facc15', '#ffffff'];
    for (let i = 0; i < 90; i++) {
      const s = document.createElement('i');
      s.style.left = Math.random() * 100 + '%';
      s.style.background = palette[i % palette.length];
      s.style.width = s.style.height = (6 + Math.random() * 7).toFixed(0) + 'px';
      s.style.animationDelay = (Math.random() * 0.9).toFixed(2) + 's';
      s.style.animationDuration = (2.4 + Math.random() * 1.6).toFixed(2) + 's';
      s.style.setProperty('--x', (Math.random() * 80 - 40).toFixed(0) + 'px');
      wrap.appendChild(s);
    }
    document.body.appendChild(wrap);
    setTimeout(() => wrap.remove(), 5000);
  }

  /* ---------------- eventos ---------------- */
  nav.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (b) setTab(b.dataset.tab);
  });

  viewJogos.addEventListener('click', (e) => {
    const tb = e.target.closest('[data-timer]');
    if (tb) { e.stopPropagation(); timerToggle(tb.dataset.timer); return; }
    const m = e.target.closest('[data-match]');
    if (m) openSheet(m.dataset.match);
  });

  viewClassificacao.addEventListener('click', (e) => {
    if (e.target.closest('[data-toggle="goals"]')) {
      showGoals = !showGoals;
      renderClassificacao(buildSchedule(state.settings));
    }
  });

  // Ações globais (sorteio, times, backup…) — valem pra qualquer aba
  function handleAct(act) {
    const S = state.settings;
    switch (act) {
      case 'draw': {
        const st = playersStatus(S);
        if (!st.canDraw) { toast('Confira a lista de jogadores'); return; }
        if (S.teamPlayers.some((t) => t.length) && !global.confirm('Sortear de novo? Os times atuais serão refeitos.')) return;
        S.teamPlayers = drawTeams(S.players, S.teamNames.length);
        save(); render(); setTab('times');
        toast('Times sorteados! 🎰');
        break;
      }
      case 'clear-teams':
        if (global.confirm('Limpar o sorteio? A lista de jogadores continua.')) {
          S.teamPlayers = S.teamNames.map(() => []);
          save(); render(); toast('Sorteio limpo');
        }
        break;
      case 'distribute': {
        const un = unassignedPlayers(S.players, S.teamPlayers);
        S.teamPlayers = distribute(S.teamPlayers, un);
        save(); render();
        toast(plural(un.length, 'jogador distribuído', 'jogadores distribuídos'));
        break;
      }
      case 'fix-teams':
        setTeamCount(playersStatus(S).feasible);
        break;
      case 'share': share(); break;
      case 'export': exportBackup(); break;
      case 'import': document.getElementById('import-file').click(); break;
      case 'clear-scores':
        if (global.confirm('Apagar todos os placares? A tabela de jogos continua a mesma.')) {
          state.results = {}; save(); render(); toast('Placares apagados');
        }
        break;
      case 'reset':
        askConfirm({
          icon: '♻️', title: 'Zerar tudo?', danger: true, okLabel: 'Zerar tudo',
          text: 'Jogadores, times, sorteio, placares e ajustes voltam ao padrão. Se tocar por engano, use <b>Desfazer</b> no aviso que aparece depois.',
        }).then((ok) => { if (ok) resetAll(JSON.stringify(state), 'Tudo zerado para a próxima pelada.'); });
        break;
      case 'pdf':
        try { deliverPdf(pdfFile(buildPdf())); }
        catch (e) { toast('Não consegui gerar o PDF: ' + e.message, { duration: 4000 }); }
        break;
      case 'finalize': finalizeTournament(); break;
      case 'undo-reset': undoReset(); break;
      default: break;
    }
  }

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!t || typeof t.closest !== 'function') return;
    const act = t.closest('[data-act]');
    if (act) { handleAct(act.dataset.act); return; }
    const seg = t.closest('[data-teams]');
    if (seg) { setTeamCount(seg.dataset.teams); return; }
    const rm = t.closest('[data-remove-team]');
    if (rm) {
      const S = state.settings;
      const i = +rm.dataset.removeTeam, name = rm.dataset.removeName;
      S.teamPlayers[i] = S.teamPlayers[i].filter((p) => p !== name);
      S.players = S.players.filter((p) => p !== name);
      save(); render(); toast(name + ' saiu do torneio');
      return;
    }
    const pr = t.closest('[data-pool-remove]');
    if (pr) {
      const S = state.settings;
      const name = pr.dataset.poolRemove;
      S.players = S.players.filter((p) => p !== name);
      save(); render();
    }
  });

  document.addEventListener('submit', (e) => {
    const poolForm = e.target.closest('[data-add-pool]');
    if (poolForm) {
      e.preventDefault();
      const input = poolForm.querySelector('input');
      const name = cleanName(input ? input.value : '');
      if (!name) return;
      const S = state.settings;
      if (!S.players.includes(name)) {
        if (S.players.length >= MAX_PLAYERS) { toast('Máximo de ' + MAX_PLAYERS + ' jogadores'); return; }
        S.players.push(name);
      }
      save(); render();
      const active = document.querySelector('.view.is-active [data-add-pool] input');
      if (active) active.focus();
      return;
    }
    const goalForm = e.target.closest('[data-goal-other]');
    if (goalForm) {
      e.preventDefault();
      const input = goalForm.querySelector('input');
      const name = cleanName(input ? input.value : '');
      if (!name || !draft) return;
      addGoal(goalForm.dataset.goalOther, name, false);
      if (input) { input.value = ''; input.focus(); }
      return;
    }
    const teamForm = e.target.closest('[data-add-team]');
    if (teamForm) {
      e.preventDefault();
      const input = teamForm.querySelector('input');
      const name = cleanName(input ? input.value : '');
      if (!name) return;
      const S = state.settings;
      const i = +teamForm.dataset.addTeam;
      if (!S.players.includes(name)) {
        if (S.players.length >= MAX_PLAYERS) { toast('Máximo de ' + MAX_PLAYERS + ' jogadores'); return; }
        S.players.push(name);
      }
      S.teamPlayers[i] = S.teamPlayers[i].filter((p) => p !== name).concat([name]);
      save(); render(); toast(name + ' no ' + teamName(S, i));
    }
  });

  // lista de jogadores: atualiza o estado a cada tecla; só redesenha ao sair do campo
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset && el.dataset.players !== undefined) {
      state.settings.players = parsePlayers(el.value);
      save();
      const card = el.closest('.players-card');
      if (card) updatePlayersCardLive(card);
    }
  });
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset && el.dataset.players !== undefined) {
      const S = state.settings;
      S.players = parsePlayers(el.value);
      S.teamPlayers = S.teamPlayers.map((t) => t.filter((p) => S.players.includes(p)));
      save();
      // redesenha um pouco depois: se a pessoa saiu do campo pra tocar em "Sortear",
      // o toque chega antes e não se perde
      clearTimeout(playersChangeTimer);
      playersChangeTimer = setTimeout(render, 250);
    }
  });

  // texto: atualiza o estado sem redesenhar a aba (pra não perder o foco do teclado)
  viewMais.addEventListener('input', (e) => {
    const el = e.target;
    const S = state.settings;
    if (el.dataset.set === 'name') {
      S.name = el.value.slice(0, 40); save(); renderHeader(buildSchedule(S)); return;
    }
    if (el.dataset.team !== undefined) {
      S.teamNames[+el.dataset.team] = el.value.slice(0, 24); save();
      const sch = buildSchedule(S);
      renderHeader(sch); renderJogos(sch); renderClassificacao(sch); renderTimes();
    }
  });

  // seletores / números / hora: redesenha tudo
  viewMais.addEventListener('change', (e) => {
    const el = e.target;
    if (el.id === 'import-file') { if (el.files && el.files[0]) importBackup(el.files[0]); el.value = ''; return; }
    const S = state.settings;
    const key = el.dataset.set;
    if (key === 'teamCount') { setTeamCount(el.value); return; }
    if (key === 'startTime') {
      if (!/^\d{2}:\d{2}$/.test(el.value)) return;
      S.startTime = el.value;
    } else if (key === 'matchMinutes') {
      S.matchMinutes = clamp(toInt(el.value, S.matchMinutes), 1, 60);
      timer.key = null; timerReset(); timer.key = null;
    } else if (key === 'transitionMinutes') {
      S.transitionMinutes = clamp(toInt(el.value, S.transitionMinutes), 0, 20);
    } else if (key === 'pointsWin') {
      S.pointsWin = clamp(toInt(el.value, S.pointsWin), 1, 10);
    } else if (key === 'pointsDraw') {
      S.pointsDraw = clamp(toInt(el.value, S.pointsDraw), 0, 10);
    } else if (key === 'availableMinutes') {
      S.availableMinutes = clamp(toInt(el.value, S.availableMinutes), 10, 1440);
    } else if (key === 'name') {
      S.name = el.value.trim() || 'Torneio da Pelada';
    } else if (el.dataset.team !== undefined) {
      const i = +el.dataset.team;
      S.teamNames[i] = el.value.trim() || 'Time ' + (i + 1);
    } else {
      return;
    }
    save(); render();
  });

  sheetEl.addEventListener('click', (e) => {
    if (!draft) return;
    const t = e.target;
    if (t.closest('[data-close]')) { closeSheet(); return; }
    const step = t.closest('[data-step]');
    if (step) {
      const parts = step.dataset.step.split(':');
      const side = parts[0], delta = +parts[1];
      if (delta > 0) flashSide(side);   // "+" só indica onde escolher quem marcou
      else removeLastGoal(side);
      return;
    }
    const gb = t.closest('[data-goal]');
    if (gb) { addGoal(gb.dataset.goal, gb.dataset.name, isOwnMode()); return; }
    if (t.closest('[data-own-toggle]')) { setOwnMode(!isOwnMode()); return; }
    const gr = t.closest('[data-goal-remove]');
    if (gr) { removeGoalAt(+gr.dataset.goalRemove); return; }
    // IMPORTANTE: usar closest() — o clique pode cair no ícone SVG dentro do botão
    if (t.closest('#timer-toggle')) { timerToggle(draft.key); return; }
    if (t.closest('#timer-reset')) { timerReset(); updateTimerUI(); renderJogos(buildSchedule(state.settings)); return; }
    if (t.closest('[data-save]')) { saveResult(false); return; }
    if (t.closest('[data-next]')) { saveResult(true); return; }
    if (t.closest('[data-clear]')) {
      delete state.results[draft.key];
      save(); closeSheet(); render(); toast('Placar removido');
    }
  });

  sheetEl.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset && el.dataset.score && draft) {
      draft[el.dataset.score] = clamp(toInt(el.value, 0), 0, 99);
    }
  });
  sheetEl.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset && el.dataset.score && draft) el.value = draft[el.dataset.score];
  });

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheetEl.hidden) closeSheet(); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && timer.running) { holdScreenAwake(); timerTick(); }
  });

  /* ---------------- start ---------------- */
  render();
})(typeof window !== 'undefined' ? window : globalThis);
