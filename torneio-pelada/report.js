/* ============================================================
   Relatório em PDF — classificação, jogadores por time e resultados
   Depende do jsPDF (lib/jspdf.umd.min.js). Roda no navegador e no Node (testes).
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.buildReportPdf = factory().buildReportPdf;   // navegador: window.buildReportPdf(jsPDF, dados)
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PAGE_W = 210, PAGE_H = 297, M = 14;   // A4 em mm
  const W = PAGE_W - M * 2;
  const BOTTOM = PAGE_H - 18;
  const INK = '#0f172a', BODY = '#334155', MUTED = '#64748b', LINE = '#e2e8f0';
  const GREEN_DARK = '#14532d', GREEN = '#166534';
  const GOLD_BG = '#fef3c7', GOLD_LN = '#fcd34d', GOLD_TX = '#78350f', GOLD_TX2 = '#92400e';

  // A fonte padrão do PDF só desenha Latin-1/WinAnsi: troca travessões/aspas e remove emojis
  function safe(s) {
    return String(s == null ? '' : s)
      .replace(/[\u2013\u2014]/g, '-')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/\u2022/g, '-')
      .replace(/\u2026/g, '...')
      .replace(/[^\u0000-\u00FF]/g, '');
  }

  function buildReportPdf(jsPDF, d) {
    const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
    let y = 0;

    const font = (style, size, color) => { doc.setFont('helvetica', style); doc.setFontSize(size); doc.setTextColor(color); };
    const text = (str, x, yy, opt) => doc.text(safe(str), x, yy, Object.assign({ baseline: 'top' }, opt || {}));
    // corta nomes compridos com "..." em vez de quebrar a linha
    const fit = (str, maxW) => {
      const lines = doc.splitTextToSize(safe(str), maxW);
      return lines.length > 1 ? String(lines[0]).replace(/\s+\S*$/, '') + '...' : String(lines[0]);
    };
    const need = (h) => { if (y + h > BOTTOM) newPage(); };

    function newPage() {
      doc.addPage();
      font('normal', 8.5, MUTED);
      text(d.title + ' · ' + d.subtitle, M, 9);
      doc.setDrawColor(LINE); doc.setLineWidth(0.2); doc.line(M, 13, PAGE_W - M, 13);
      y = 18;
    }
    function section(title) {
      need(24);
      y += 3;
      font('bold', 12.5, GREEN);
      text(title, M, y);
      doc.setDrawColor('#bbf7d0'); doc.setLineWidth(0.7); doc.line(M, y + 6.2, M + 24, y + 6.2);
      y += 11;
    }

    // ---- cabeçalho (1ª página) ----
    doc.setFillColor(GREEN_DARK); doc.rect(0, 0, PAGE_W, 38, 'F');
    doc.setFillColor('#4ade80'); doc.rect(0, 38, PAGE_W, 1.4, 'F');
    font('bold', 19, '#ffffff'); text(fit(d.title, W - 58), M, 9);
    font('normal', 10, '#bbf7d0'); text(d.subtitle, M, 21.5);
    font('normal', 9, '#dcfce7'); text(d.dateText, PAGE_W - M, 10, { align: 'right' });
    y = 48;

    // ---- números do torneio ----
    font('normal', 9, MUTED);
    doc.splitTextToSize(safe(d.meta.join('   ·   ')), W).forEach((ln) => { text(ln, M, y); y += 4.6; });
    y += 3;

    // ---- campeão ----
    if (d.champion) {
      need(22);
      doc.setFillColor(GOLD_BG); doc.setDrawColor(GOLD_LN); doc.setLineWidth(0.3);
      doc.roundedRect(M, y, W, 15, 2, 2, 'FD');
      font('bold', 12.5, GOLD_TX); text('Campeão: ' + d.champion.name, M + 5, y + 3.4);
      font('normal', 9, GOLD_TX2); text(d.champion.line, M + 5, y + 9.4);
      y += 20;
    }

    // ---- classificação ----
    section('Classificação');
    const numCols = [
      { t: 'Pts', x: 118 }, { t: 'J', x: 130 }, { t: 'V', x: 141 }, { t: 'E', x: 152 },
      { t: 'D', x: 163 }, { t: 'GP', x: 175 }, { t: 'GC', x: 187 }, { t: 'SG', x: 196 },
    ];
    const NAME_X = M + 17, NAME_W = 114 - NAME_X;
    const RH = 7.6;
    need(RH * (d.standings.length + 1) + 6);
    doc.setFillColor('#f1f5f9'); doc.rect(M, y, W, RH, 'F');
    font('bold', 8.5, '#475569');
    text('#', M + 4, y + 2.3); text('Time', NAME_X, y + 2.3);
    numCols.forEach((c) => text(c.t, c.x, y + 2.3, { align: 'right' }));
    y += RH;
    let hasChampionRow = false;
    d.standings.forEach((r, i) => {
      if (r.champion) { doc.setFillColor(GOLD_BG); doc.rect(M, y, W, RH, 'F'); hasChampionRow = true; }
      else if (i % 2 === 1) { doc.setFillColor('#f8fafc'); doc.rect(M, y, W, RH, 'F'); }
      doc.setDrawColor(LINE); doc.setLineWidth(0.2); doc.line(M, y + RH, PAGE_W - M, y + RH);
      doc.setFillColor(r.color); doc.rect(M + 9.5, y + 2.2, 3.2, 3.2, 'F');
      font('bold', 9, INK); text(String(r.pos) + (r.champion ? ' *' : ''), M + 4, y + 2.2);
      font(r.champion ? 'bold' : 'normal', 9.2, r.champion ? GOLD_TX : INK);
      text(fit(r.name, NAME_W), NAME_X, y + 2.1);
      font('bold', 9.2, GREEN); text(String(r.pts), 118, y + 2.1, { align: 'right' });
      font('normal', 9, BODY);
      text(String(r.pj), 130, y + 2.2, { align: 'right' }); text(String(r.v), 141, y + 2.2, { align: 'right' });
      text(String(r.e), 152, y + 2.2, { align: 'right' }); text(String(r.d), 163, y + 2.2, { align: 'right' });
      text(String(r.gp), 175, y + 2.2, { align: 'right' }); text(String(r.gc), 187, y + 2.2, { align: 'right' });
      text((r.sg > 0 ? '+' : '') + r.sg, 196, y + 2.2, { align: 'right' });
      y += RH;
    });
    if (hasChampionRow) { font('normal', 7.5, MUTED); text('* campeão', M + 4, y + 1.4); }
    y += 9;
    if (d.attackDefense) {
      need(8);
      doc.setFillColor('#f0fdf4'); doc.setDrawColor('#bbf7d0'); doc.setLineWidth(0.25);
      doc.roundedRect(M, y, W, 8, 1.5, 1.5, 'FD');
      font('bold', 8.8, GREEN); text(d.attackDefense, PAGE_W / 2, y + 2.4, { align: 'center' });
      y += 13;
    }

    // ---- artilharia ----
    section('Artilharia');
    const scorers = d.scorers || [], own = d.own || [];
    if (!scorers.length && !own.length) {
      font('normal', 9, MUTED); text('Nenhum gol registrado com autor.', M, y); y += 8;
    } else {
      const SRH = 6.8, top = scorers.slice(0, 15);
      need(SRH * top.length + 12);
      top.forEach((p, i) => {
        if (i === 0) { doc.setFillColor(GOLD_BG); doc.rect(M, y, W, SRH, 'F'); }
        doc.setDrawColor(LINE); doc.setLineWidth(0.2); doc.line(M, y + SRH, PAGE_W - M, y + SRH);
        doc.setFillColor(p.color || '#334155'); doc.rect(M + 9.5, y + 1.9, 3.2, 3.2, 'F');
        font('bold', 9, i === 0 ? GOLD_TX : INK); text(String(i + 1) + (i === 0 ? ' (artilheiro)' : ''), M + 4, y + 1.9);
        font(i === 0 ? 'bold' : 'normal', 9.3, i === 0 ? GOLD_TX : INK); text(fit(p.name, 58), M + 16, y + 1.7);
        font('normal', 8.5, MUTED); text(fit(p.team || '', 72), 92, y + 2.1);
        font('bold', 10, GREEN); text(String(p.goals), PAGE_W - M, y + 1.5, { align: 'right' });
        y += SRH;
      });
      if (scorers.length > top.length) {
        const g = scorers[top.length].goals;
        font('normal', 8, MUTED); text('... e mais ' + (scorers.length - top.length) + ' com ' + g + ' gol' + (g > 1 ? 'es' : ''), M + 4, y + 1);
        y += 5.5;
      }
      if (own.length) {
        const ownText = 'Gols contra: ' + own.map((p) => p.name + ' (' + (p.team || '') + ')' + (p.goals > 1 ? ' ' + p.goals : '')).join(', ');
        doc.splitTextToSize(safe(ownText), W).slice(0, 2).forEach((ln) => { text(ln, M, y + 1.5); y += 4.4; });
        y += 2;
      }
      y += 5;
    }

    // ---- jogadores por time ----
    section('Jogadores por time');
    d.playersByTeam.forEach((t) => {
      font('normal', 8.8, BODY);
      const lines = doc.splitTextToSize(safe(t.players.length ? t.players.join(', ') : 'sem lista de jogadores'), W - 6).slice(0, 3);
      const h = 5.5 + lines.length * 4.3 + 2.5;
      need(h);
      doc.setFillColor(t.color); doc.rect(M, y + 0.3, 2.4, h - 3, 'F');
      font('bold', 10, INK);
      text(t.name + '  (' + t.players.length + (t.players.length === 1 ? ' jogador)' : ' jogadores)'), M + 5, y);
      y += 5.5;
      font('normal', 8.8, BODY);
      lines.forEach((ln) => { text(ln, M + 5, y); y += 4.3; });
      y += 2.5;
    });
    y += 4;

    // ---- resultados ----
    section('Resultados');
    const L_X = 94, C_X = 105, R_X = 116, NAME_W2 = 70;
    const detail = (g) => [g.sc, g.so ? 'gol contra: ' + g.so : ''].filter(Boolean).join('   ·   ') || '';
    d.rounds.forEach((r) => {
      need(7 + r.games.reduce((h, g) => h + 5.8 + (detail(g) ? 4.2 : 0), 0));
      font('bold', 9.5, GREEN); text(r.label, M, y); y += 6.2;
      r.games.forEach((g) => {
        font('normal', 8, MUTED); text(g.time, M, y + 0.6);
        font('bold', 9.5, INK); text(fit(g.a, NAME_W2), L_X, y, { align: 'right' });
        if (g.sa === null || g.sa === undefined) { font('normal', 10, '#94a3b8'); text('×', C_X, y, { align: 'center' }); }
        else { font('bold', 10.5, GREEN); text(g.sa + ' × ' + g.sb, C_X, y, { align: 'center' }); }
        font('bold', 9.5, INK); text(fit(g.b, NAME_W2), R_X, y);
        y += 5.8;
        const dt = detail(g);
        if (dt) { font('normal', 7.5, MUTED); text(fit(dt, 150), C_X, y, { align: 'center' }); y += 4.2; }
      });
      y += 3.5;
    });

    // ---- rodapé em todas as páginas ----
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      doc.setPage(i);
      doc.setDrawColor(LINE); doc.setLineWidth(0.2); doc.line(M, PAGE_H - 12, PAGE_W - M, PAGE_H - 12);
      font('normal', 8, MUTED);
      text(d.footer, M, PAGE_H - 9.5);
      text('Página ' + i + ' de ' + n, PAGE_W - M, PAGE_H - 9.5, { align: 'right' });
    }
    return doc;
  }

  return { buildReportPdf, safe };
});
