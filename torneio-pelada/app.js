/* ============================================================
   Torneio da Pelada — pontos corridos em 1 campo
   Site 100% estático: tudo roda no navegador e salva no
   localStorage do aparelho. Sem backend, sem cadastro.
   ============================================================ */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'torneio-pelada-v1';
  const MIN_TEAMS = 4;
  const MAX_TEAMS = 10;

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
  const initials = (name) => {
    const w = String(name || '?').trim().split(/\s+/).filter(Boolean);
    if (!w.length) return '?';
    return (w.length >= 2 ? w[0][0] + w[1][0] : w[0].slice(0, 2)).toUpperCase();
  };
  const teamName = (S, i) => (S.teamNames[i] || '').trim() || 'Time ' + (i + 1);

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

  function normalize(raw) {
    const d = defaultState();
    const s = raw && raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
    const names = Array.isArray(s.teamNames)
      ? s.teamNames.map((n) => String(n == null ? '' : n).slice(0, 24))
      : d.settings.teamNames.slice();
    while (names.length < MIN_TEAMS) names.push('Time ' + (names.length + 1));
    if (names.length > MAX_TEAMS) names.length = MAX_TEAMS;
    const settings = {
      name: typeof s.name === 'string' && s.name.trim() ? s.name.trim().slice(0, 40) : d.settings.name,
      teamNames: names,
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
      if (v && Number.isInteger(v.a) && Number.isInteger(v.b) && v.a >= 0 && v.b >= 0) results[k] = { a: v.a, b: v.b };
    });
    return { settings, results };
  }

  const api = { defaultState, normalize, generateRounds, buildSchedule, computeStandings, countPlayed, nextGame, matchKey, fmtHM, fmtDur, parseHM };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return;

  /* ============================================================
     Daqui pra baixo: interface
     ============================================================ */
  const $ = (sel) => document.querySelector(sel);
  const topbar = $('#topbar');
  const viewJogos = $('#view-jogos');
  const viewClassificacao = $('#view-classificacao');
  const viewMais = $('#view-mais');
  const nav = $('#nav');
  const sheetEl = $('#sheet');
  const toastEl = $('#toast');

  const ICON = {
    play: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>',
    reset: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg>',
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
  let showGoals = false;      // colunas GP/GC na classificação
  let celebrated = false;     // confete só uma vez
  let toastTimer = null;

  /* ---------------- render ---------------- */
  function render() {
    const sch = buildSchedule(state.settings);
    renderHeader(sch);
    renderJogos(sch);
    renderClassificacao(sch);
    renderMais(sch);
    maybeCelebrate(sch);
  }

  function renderHeader(sch) {
    const S = state.settings;
    const played = countPlayed(sch, state.results);
    const total = sch.games.length;
    const pct = total ? Math.round((played / total) * 100) : 0;
    const next = nextGame(sch, state.results);
    topbar.innerHTML =
      '<div class="brand"><div class="ball">⚽</div><div style="min-width:0">' +
        '<h1>' + esc(S.name) + '</h1>' +
        '<div class="sub">' + S.teamNames.length + ' times · 1 campo · ' + total + ' jogos · todos contra todos</div>' +
      '</div></div>' +
      '<div class="progress"><i style="width:' + pct + '%"></i></div>' +
      '<div class="progress-label"><span>' + played + ' de ' + total + ' jogos</span><span>' +
        (played === total ? 'Torneio encerrado' : next ? 'Próximo às ' + fmtHM(next.start) : '') +
        ' · fim ' + fmtHM(sch.end) + '</span></div>';
  }

  function championHTML(st) {
    const tied = st.filter((r) => r.pos === 1);
    if (tied.length > 1) {
      return '<div class="banner"><div class="trophy">🤝</div><div><b>Empate no topo!</b><span>' +
        esc(tied.map((r) => r.name).join(' e ')) + ' terminaram empatados em tudo — decida no sorteio (moeda).</span></div></div>';
    }
    const c = st[0];
    return '<div class="banner"><div class="trophy">🏆</div><div><b>' + esc(c.name) + ' é o campeão!</b><span>' +
      c.pts + ' pontos · ' + c.v + 'V ' + c.e + 'E ' + c.d + 'D · saldo ' + fmtSg(c.sg) + '</span></div></div>';
  }

  function renderJogos(sch) {
    const S = state.settings, R = state.results;
    const next = nextGame(sch, R);
    const played = countPlayed(sch, R);
    const finished = played === sch.games.length && sch.games.length > 0;
    let html = '';
    if (finished) html += championHTML(computeStandings(S, R, sch));
    else if (next) {
      html += '<div class="next-banner">▶ Próximo jogo: <b>' + esc(teamName(S, next.a)) + ' × ' +
        esc(teamName(S, next.b)) + '</b> às ' + fmtHM(next.start) + '</div>';
    }
    sch.rounds.forEach((pairs, r) => {
      const games = sch.games.filter((g) => g.round === r + 1);
      if (!games.length) return;
      html += '<div class="round"><div class="round-head"><span><b>Rodada ' + (r + 1) + '</b> · ' + games.length +
        ' jogo' + (games.length > 1 ? 's' : '') + '</span><span>' + fmtHM(games[0].start) + ' – ' + fmtHM(games[games.length - 1].end) + '</span></div>';
      for (const g of games) {
        const res = R[g.key];
        const isNext = !!(next && next.key === g.key);
        const isLive = timer.key === g.key && timer.running;
        const cls = 'match' + (res ? ' done' : '') + (isNext ? ' next' : '') + (isLive ? ' live' : '');
        const status = isLive
          ? '<span class="live"><i></i>' + fmtTimer(timer.remaining) + '</span>'
          : res ? '<span class="status done">✓ Finalizado</span>'
          : isNext ? '<span class="status next">Próximo</span>' : '';
        const aWin = res && res.a > res.b, bWin = res && res.b > res.a;
        const nA = teamName(S, g.a), nB = teamName(S, g.b);
        html += '<button class="' + cls + '" data-match="' + g.key + '" aria-label="' + esc(nA) + ' contra ' + esc(nB) + ', ' + fmtHM(g.start) + '">' +
          '<div class="match-top"><span class="chip time">' + fmtHM(g.start) + '</span><span class="chip">R' + g.round + '</span>' + status + '</div>' +
          '<div class="match-body">' +
            '<div class="team a"><span class="avatar" style="' + avStyle(g.a) + '">' + esc(initials(nA)) + '</span><span class="tname ' + (aWin ? 'win' : res ? 'lose' : '') + '">' + esc(nA) + '</span></div>' +
            '<div class="score ' + (res ? '' : 'pending') + '"><span class="s">' + (res ? res.a : '–') + '</span><span class="sep">×</span><span class="s">' + (res ? res.b : '–') + '</span></div>' +
            '<div class="team b"><span class="tname ' + (bWin ? 'win' : res ? 'lose' : '') + '">' + esc(nB) + '</span><span class="avatar" style="' + avStyle(g.b) + '">' + esc(initials(nB)) + '</span></div>' +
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
      const lead = r.pos === 1 && r.pj > 0;
      rows += '<div class="st-row' + (lead ? ' leader' : '') + '">' +
        '<div class="pos' + (lead ? ' gold' : '') + '">' + (finished && r.pos === 1 ? '👑' : r.pos) + '</div>' +
        '<div class="st-team"><span class="avatar sm" style="' + avStyle(r.idx) + '">' + esc(initials(r.name)) + '</span><span class="st-name">' + esc(r.name) + '</span></div>' +
        '<div class="st-num pts">' + r.pts + '</div><div class="st-num">' + r.pj + '</div><div class="st-num">' + r.v + '</div>' +
        '<div class="st-num">' + r.e + '</div><div class="st-num">' + r.d + '</div>' +
        '<div class="st-num gx">' + r.gp + '</div><div class="st-num gx">' + r.gc + '</div>' +
        '<div class="st-num">' + fmtSg(r.sg) + '</div></div>';
    }
    viewClassificacao.innerHTML = head +
      '<div class="standings' + (showGoals ? ' show-goals' : '') + '">' + cols + rows + '</div>' +
      '<div class="legend">Pts = pontos · J = jogos · V/E/D = vitórias, empates e derrotas · SG = saldo de gols. ' +
      'Desempate: saldo → gols pró → confronto direto → sorteio. ' +
      '<button class="link-btn" data-toggle="goals">' + (showGoals ? 'Ocultar gols' : 'Mostrar gols pró/contragols') + '</button></div>';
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
          '<label class="field"><span>Quantidade de times</span><select data-set="teamCount">' + opts + '</select></label>' +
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
      '<div class="card"><h2>👥 Times</h2>' + teamInputs + '</div>' +
      '<div class="card"><h2>📲 Compartilhar e backup</h2>' +
        '<button class="btn primary" data-act="share">Compartilhar classificação</button>' +
        '<div class="grid2" style="margin-top:10px"><button class="btn ghost" data-act="export">Exportar backup</button><button class="btn ghost" data-act="import">Importar backup</button></div>' +
        '<div class="grid2" style="margin-top:10px"><button class="btn ghost danger" data-act="clear-scores">Limpar placares</button><button class="btn ghost danger" data-act="reset">Restaurar padrão</button></div>' +
        '<input type="file" id="import-file" accept="application/json,.json" hidden>' +
      '</div>' +
      '<div class="card"><h2>📋 Regras</h2><ul class="rules">' +
        '<li>Todos contra todos em turno único: ' + total + ' jogos, cada time joga ' + (n - 1) + ' vezes.</li>' +
        '<li>' + S.matchMinutes + ' min por jogo em tempo único + ' + S.transitionMinutes + ' min de troca, em 1 campo, sempre no horário marcado.</li>' +
        '<li>Vitória vale ' + S.pointsWin + ' ponto' + (S.pointsWin > 1 ? 's' : '') + ', empate ' + S.pointsDraw + (S.pointsDraw === 1 ? ' ponto' : ' pontos') + ', derrota 0.</li>' +
        '<li>Desempate: saldo de gols → gols pró → confronto direto → sorteio (moeda).</li>' +
        '<li>Se atrasar, corte o tempo dos últimos jogos — nunca corte jogo ou rodada.</li>' +
        '<li>Os placares ficam salvos neste celular/navegador. Use "Exportar backup" para guardar ou levar para outro aparelho.</li>' +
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
    draft = { key, a: res ? res.a : 0, b: res ? res.b : 0, had: !!res };
    timerSetupFor(key);
    renderSheet(g, sch);
    sheetEl.hidden = false;
    document.body.classList.add('sheet-open');
  }

  function renderSheet(g, sch) {
    const S = state.settings;
    const others = sch.games.filter((x) => x.key !== g.key && !state.results[x.key]);
    const nA = teamName(S, g.a), nB = teamName(S, g.b);
    const picker = (side, idx, name) =>
      '<div class="sheet-team"><span class="avatar lg" style="' + avStyle(idx) + '">' + esc(initials(name)) + '</span>' +
        '<div class="sheet-name">' + esc(name) + '</div>' +
        '<div class="stepper">' +
          '<button class="step" data-step="' + side + ':-1" aria-label="Menos um gol">−</button>' +
          '<input class="step-val" data-score="' + side + '" inputmode="numeric" pattern="[0-9]*" maxlength="2" value="' + draft[side] + '" aria-label="Gols de ' + esc(name) + '">' +
          '<button class="step" data-step="' + side + ':1" aria-label="Mais um gol">+</button>' +
        '</div></div>';
    sheetEl.innerHTML =
      '<div class="sheet-backdrop" data-close></div>' +
      '<div class="sheet-panel" role="dialog" aria-modal="true" aria-label="Lançar placar">' +
        '<div class="sheet-handle"></div>' +
        '<div class="sheet-head"><span class="chip time">' + fmtHM(g.start) + '</span><span class="chip">Rodada ' + g.round + '</span>' +
          '<button class="icon-btn" data-close aria-label="Fechar">✕</button></div>' +
        '<div class="sheet-teams">' + picker('a', g.a, nA) + '<div class="sheet-vs">×</div>' + picker('b', g.b, nB) + '</div>' +
        '<div class="timer-box" id="timer-box">' +
          '<div><div class="timer-label">Cronômetro</div><div class="timer-display" id="timer-display">' + fmtTimer(timer.remaining) + '</div></div>' +
          '<div class="timer-btns">' +
            '<button class="tbtn primary" id="timer-toggle" aria-label="Iniciar cronômetro">' + (timer.running ? ICON.pause : ICON.play) + '</button>' +
            '<button class="tbtn" id="timer-reset" aria-label="Reiniciar cronômetro">' + ICON.reset + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="sheet-actions">' +
          '<button class="btn primary" data-save>Salvar placar</button>' +
          '<div class="grid2">' +
            '<button class="btn ghost" data-next' + (others.length ? '' : ' disabled') + '>Salvar e abrir o próximo</button>' +
            '<button class="btn ghost danger" data-clear' + (draft.had ? '' : ' disabled') + '>Limpar placar</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    updateTimerUI();
  }

  function closeSheet() {
    sheetEl.hidden = true;
    sheetEl.innerHTML = '';
    document.body.classList.remove('sheet-open');
    draft = null;
  }

  function saveResult(goNext) {
    if (!draft) return;
    const key = draft.key;
    state.results[key] = { a: clamp(toInt(draft.a, 0), 0, 99), b: clamp(toInt(draft.b, 0), 0, 99) };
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

  function timerReset() {
    if (timer.iv) clearInterval(timer.iv);
    timer.iv = null; timer.running = false;
    timer.total = state.settings.matchMinutes * 60;
    timer.remaining = timer.total;
    timer.endAt = 0;
  }
  function timerSetupFor(key) {
    if (timer.key !== key) { timer.key = key; timerReset(); }
  }
  function timerToggle() {
    if (timer.running) {
      timer.running = false;
      if (timer.iv) clearInterval(timer.iv);
      timer.iv = null;
    } else {
      if (timer.remaining <= 0) timer.remaining = timer.total;
      timer.endAt = Date.now() + timer.remaining * 1000;
      timer.running = true;
      if (timer.iv) clearInterval(timer.iv);
      timer.iv = setInterval(timerTick, 250);
      ensureAudio();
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
    document.querySelectorAll('.live').forEach((el) => { el.innerHTML = '<i></i>' + fmtTimer(timer.remaining); });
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

  /* ---------------- compartilhar / backup ---------------- */
  function buildShareText(sch) {
    const S = state.settings, R = state.results;
    const st = computeStandings(S, R, sch);
    const played = countPlayed(sch, R), total = sch.games.length;
    const lines = ['🏆 *' + S.name + '* — Classificação', S.teamNames.length + ' times · ' + played + '/' + total + ' jogos', ''];
    st.forEach((r) => lines.push(r.pos + '. ' + r.name + ' — *' + r.pts + ' pts* (' + r.v + 'V ' + r.e + 'E ' + r.d + 'D, SG ' + fmtSg(r.sg) + ')'));
    const next = nextGame(sch, R);
    if (next) lines.push('', '▶ Próximo: ' + teamName(S, next.a) + ' × ' + teamName(S, next.b) + ' às ' + fmtHM(next.start));
    else {
      const tied = st.filter((r) => r.pos === 1);
      lines.push('', tied.length > 1 ? '👑 Empate no topo — sorteio entre ' + tied.map((r) => r.name).join(' e ') : '👑 Campeão: ' + st[0].name + '!');
    }
    const done = sch.games.filter((g) => R[g.key]);
    if (done.length) {
      lines.push('', 'Resultados:');
      done.forEach((g) => { const r = R[g.key]; lines.push('• ' + teamName(S, g.a) + ' ' + r.a + ' × ' + r.b + ' ' + teamName(S, g.b)); });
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

  /* ---------------- toast / confete ---------------- */
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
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
    const m = e.target.closest('[data-match]');
    if (m) openSheet(m.dataset.match);
  });

  viewClassificacao.addEventListener('click', (e) => {
    if (e.target.closest('[data-toggle="goals"]')) {
      showGoals = !showGoals;
      renderClassificacao(buildSchedule(state.settings));
    }
  });

  viewMais.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    switch (b.dataset.act) {
      case 'share': share(); break;
      case 'export': exportBackup(); break;
      case 'import': document.getElementById('import-file').click(); break;
      case 'clear-scores':
        if (global.confirm('Apagar todos os placares? A tabela de jogos continua a mesma.')) {
          state.results = {}; save(); render(); toast('Placares apagados');
        }
        break;
      case 'reset':
        if (global.confirm('Restaurar todos os ajustes e apagar os placares?')) {
          state = defaultState(); save(); render(); toast('Tudo restaurado');
        }
        break;
      default: break;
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
      renderHeader(sch); renderJogos(sch); renderClassificacao(sch);
    }
  });

  // seletores / números / hora: redesenha tudo
  viewMais.addEventListener('change', (e) => {
    const el = e.target;
    if (el.id === 'import-file') { if (el.files && el.files[0]) importBackup(el.files[0]); el.value = ''; return; }
    const S = state.settings;
    const key = el.dataset.set;
    if (key === 'teamCount') {
      const n = clamp(toInt(el.value, S.teamNames.length), MIN_TEAMS, MAX_TEAMS);
      if (n === S.teamNames.length) return;
      if (Object.keys(state.results).length && !global.confirm('Mudar a quantidade de times apaga os placares lançados. Continuar?')) { render(); return; }
      while (S.teamNames.length < n) S.teamNames.push('Time ' + (S.teamNames.length + 1));
      S.teamNames.length = n;
      state.results = {};
    } else if (key === 'startTime') {
      if (!/^\d{2}:\d{2}$/.test(el.value)) return;
      S.startTime = el.value;
    } else if (key === 'matchMinutes') {
      S.matchMinutes = clamp(toInt(el.value, S.matchMinutes), 1, 60);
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
    if (key === 'matchMinutes' || key === 'teamCount') { timer.key = null; timerReset(); timer.key = null; }
    save(); render();
  });

  sheetEl.addEventListener('click', (e) => {
    if (!draft) return;
    const t = e.target;
    if (t.closest('[data-close]')) { closeSheet(); return; }
    const step = t.closest('[data-step]');
    if (step) {
      const [side, delta] = step.dataset.step.split(':');
      draft[side] = clamp((toInt(draft[side], 0)) + (+delta), 0, 99);
      const input = sheetEl.querySelector('[data-score="' + side + '"]');
      if (input) input.value = draft[side];
      return;
    }
    if (t.id === 'timer-toggle') { timerToggle(); return; }
    if (t.id === 'timer-reset') { timerReset(); updateTimerUI(); renderJogos(buildSchedule(state.settings)); return; }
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
      const v = toInt(el.value, 0);
      draft[el.dataset.score] = clamp(v, 0, 99);
    }
  });
  sheetEl.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset && el.dataset.score && draft) el.value = draft[el.dataset.score];
  });

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheetEl.hidden) closeSheet(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && timer.running) timerTick(); });

  /* ---------------- start ---------------- */
  render();
})(typeof window !== 'undefined' ? window : globalThis);
