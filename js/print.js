/* 인쇄용 문제지(A4 세로): 문제 → 오려 붙일 그림 → 정답.
 * 길이는 모두 --mm 의 배수로 쓴다. 화면 미리보기에서는 --mm 이 몇 px 이고, 인쇄할 때는 1mm 다(style.css). */
(function (root) {
  'use strict';
  const E = root.SudokuEngine;
  const W = 190, H = 277;                       // 여백 10mm 를 뺀 A4
  const HEAD = 27, FOOT = 6, GAP = 8, LABEL = 8;
  const GRID = { 1: [1, 1], 2: [1, 2], 4: [2, 2], 6: [2, 3], 12: [3, 4] };      // 한 장 문제 수 → [가로, 세로]
  const MAX_CELL = 22, MIN_CELL = 7.5;          // 칸이 이보다 작으면 손으로 쓰기 어렵다
  const mm = (x) => `calc(var(--mm) * ${Math.round(x * 100) / 100})`;

  function cellSize(N, per) {
    const [c, r] = GRID[per];
    const w = (W - (c - 1) * GAP) / c, h = (H - HEAD - FOOT) / r - LABEL - GAP / 2;
    return Math.min((w - 1.6) / N, (h - 1.6) / N, MAX_CELL);      // 1.6: 바깥 테두리
  }
  const fits = (N, per) => cellSize(N, per) >= MIN_CELL;

  function el(cls, text, parent) {
    const d = document.createElement('div');
    d.className = cls;
    if (text) d.textContent = text;
    if (parent) parent.appendChild(d);
    return d;
  }
  /* answer: 정답지면 빈칸 자리도 채운다(연하게) */
  function board(p, cell, answer) {
    const N = p.size, g = E.geometry(N), b = el('pz');
    b.style.gridTemplateColumns = `repeat(${N}, ${mm(cell)})`;
    b.style.gridAutoRows = mm(cell);
    b.style.fontSize = mm(cell * 0.62);
    for (let i = 0; i < N * N; i++) {
      const r = Math.floor(i / N), c = i % N, given = p.givens[i];
      const d = el('pc' + (given ? ' given' : '') + (c === N - 1 ? '' : g.hasBox && (c + 1) % g.bc === 0 ? ' r2' : ' r1') + (r === N - 1 ? '' : g.hasBox && (r + 1) % g.br === 0 ? ' b2' : ' b1'), '', b);
      if (given || answer) d.textContent = E.sym(answer ? p.solution[i] : given);
    }
    return b;
  }
  function page(host, title, right, rule, code, no, total) {
    const s = el('sheet', '', host), body = el('sheet-in', '', s);
    const head = el('sh-head', '', body), row = el('sh-row', '', head);
    el('sh-title', title, row); el('sh-name', right, row);
    if (rule) el('sh-rule', rule, head);
    const main = el('sh-main', '', body);
    el('sh-foot', `문제지 번호 ${code} · ${no}/${total}쪽`, body);
    return main;
  }
  function slots(main, list, per, N, answer, first) {
    const [c] = GRID[per], cell = cellSize(N, per);
    main.style.gridTemplateColumns = `repeat(${c}, 1fr)`;
    main.style.gridAutoRows = mm((H - HEAD - FOOT) / GRID[per][1]);
    list.forEach((p, k) => {
      const s = el('slot', '', main);
      el('sl-no', `${first + k + 1}번`, s);
      s.appendChild(board(p, answer ? Math.min(cell, 14) : cell, answer));
    });
  }

  /* o: {size, diffName, theme, per, cut, answers, code}, puzzles: 문제 목록(per × 장수) */
  function build(host, o, puzzles) {
    host.innerHTML = '';
    const N = o.size, pic = E.setTheme(o.theme, N), hasBox = E.geometry(N).hasBox;
    host.classList.toggle('pic', pic);
    const all = pic ? Array.from({ length: N }, (_, k) => E.sym(k + 1)).join(' ') : N <= 9 ? `1부터 ${N}까지의 숫자` : `1부터 9까지의 숫자와 A${N > 10 ? `부터 ${E.sym(N)}까지` : ''}`;
    const where = hasBox ? '가로줄, 세로줄, 굵은 선 상자마다' : '가로줄과 세로줄마다';
    const rule = pic ? `${where} 그림이 한 번씩만 들어가요. ${o.cut ? '그림을 오려 붙이거나 그려 보세요.' : '알맞은 그림을 그려 보세요.'}\n쓸 그림: ${all}` : `${where} ${all}가 한 번씩만 들어가요.`;
    const name = `스도쿠 ${N}×${N} · ${o.diffName}`;
    const sheets = [];
    for (let i = 0; i < puzzles.length; i += o.per) sheets.push(puzzles.slice(i, i + o.per));
    const cut = pic && o.cut, aPer = N <= 9 ? 12 : 4;
    const total = sheets.length * (cut ? 2 : 1) + (o.answers ? Math.ceil(puzzles.length / aPer) : 0);
    let no = 0;
    sheets.forEach((list, k) => slots(page(host, name, '이름 ______________   날짜 ____월 ____일', rule, o.code, ++no, total), list, o.per, N, false, k * o.per));
    if (cut) sheets.forEach((list, k) => {
      const main = page(host, '오려 붙일 그림', `${k + 1}쪽 문제에 붙여요`, '점선을 따라 오린 다음, 빈칸에 붙여 보세요. 그림 수는 빈칸 수와 똑같아요.', o.code, ++no, total);
      const cell = cellSize(N, o.per) - 0.6;
      main.classList.add('cuts');
      main.style.gridTemplateColumns = `repeat(auto-fill, ${mm(cell)})`;
      main.style.gridAutoRows = mm(cell);
      main.style.fontSize = mm(cell * 0.62);
      const need = [];
      for (const p of list) p.givens.forEach((v, i) => { if (!v) need.push(p.solution[i]); });
      need.sort((a, b) => a - b).forEach((v) => el('cut', E.sym(v), main));
    });
    if (o.answers) for (let i = 0; i < puzzles.length; i += aPer) slots(page(host, `정답 · ${name}`, '선생님용', '', o.code, ++no, total), puzzles.slice(i, i + aPer), aPer, N, true, i);
    return total;
  }

  root.SudokuPrint = { build, fits, cellSize, PER: [1, 2, 4, 6] };
})(window);
