/* 스도쿠 엔진: 문제 생성(난수 섞기 + 기법별 난이도), 풀이, 힌트.
 * 화면 코드와 분리되어 있어 Web Worker(importScripts)와 브라우저/Node 어디서나 쓸 수 있다.
 *
 * 격자 크기 N = 2..16. 상자(box)는 가로x세로가 N을 나누는 모양을 쓴다.
 * 소수(2,3,5,7,11,13)는 직사각형 상자를 만들 수 없어 "행/열만 겹치지 않는" 라틴 방진 스도쿠가 된다.
 */
(function (root) {
  'use strict';

  // [상자 세로 칸 수, 상자 가로 칸 수]
  const BOX = { 2: [1, 2], 3: [1, 3], 4: [2, 2], 5: [1, 5], 6: [2, 3], 7: [1, 7],
                8: [2, 4], 9: [3, 3], 10: [2, 5], 11: [1, 11], 12: [3, 4],
                13: [1, 13], 14: [2, 7], 15: [3, 5], 16: [4, 4] };

  /* 그림 스도쿠: 문제·풀이·저장은 모두 숫자 그대로이고, 화면에 보이는 글자와 힌트 문장만 그림으로 바꾼다.
   * iga: 그림 이름 읽는 소리에 맞춘 조사(사과가, 바나나가, 포도가, 귤이 …). 색과 모양이 모두 다른 것끼리 골랐다. */
  const PICTURES = {
    fruit: { icons: ['🍎', '🍌', '🍇', '🍊', '🍉', '🍍'], iga: ['가', '가', '가', '이', '이', '이'] },       // 사과 바나나 포도 귤 수박 파인애플
    animal: { icons: ['🐶', '🐸', '🐷', '🐼', '🐥', '🐰'], iga: ['가', '가', '가', '가', '가', '가'] },      // 강아지 개구리 돼지 판다 병아리 토끼
  };
  const PICTURE_MAX = 6;             // 이보다 큰 판은 칸이 작아 그림(특히 메모)을 알아보기 어려우므로 숫자로 보여 준다
  let pics = null;
  /* theme: 'num' | 'fruit' | 'animal'. 그림으로 보여 주게 되면 true */
  function setTheme(theme, N) {
    pics = (N <= PICTURE_MAX && Object.prototype.hasOwnProperty.call(PICTURES, theme)) ? PICTURES[theme] : null;
    return !!pics;
  }
  const PIC_WORD = { '가': '이', '를': '을', '는': '은', '예요': '이에요', '로': '으로', '와': '과' };
  /* 그림 스도쿠일 때 문장의 "숫자"를 "그림"으로(뒤의 조사도 함께) */
  const word = (t) => (pics ? t.replace(/숫자(예요|가|를|는|로|와)?/g, (_, j) => '그림' + (j ? PIC_WORD[j] : '')).replace('🔢', '🎨') : t);

  const sym = (v) => (pics ? pics.icons[v - 1] : v <= 9 ? String(v) : 'ABCDEFG'[v - 10]);   // 10~16 = A~G
  // 숫자 읽는 소리에 맞춘 조사: 1(일)이, 2(이)가, 3(삼)이 … A(에이)·B·C·D·E·F(에프)·G(지)가
  const IGA = { 1: '이', 2: '가', 3: '이', 4: '가', 5: '가', 6: '이', 7: '이', 8: '이', 9: '가', 10: '가', 11: '가', 12: '가', 13: '가', 14: '가', 15: '가', 16: '가' };
  const igaOf = (v) => (pics ? pics.iga[v - 1] : IGA[v]);
  const iga = (v) => sym(v) + igaOf(v);
  const range = (n) => Array.from({ length: n }, (_, i) => i);
  const pc = (x) => { let c = 0; while (x) { x &= x - 1; c++; } return c; };

  // ---------- 난수 ----------
  function randInt(n) {
    const c = root.crypto;
    if (c && c.getRandomValues) {
      const a = new Uint32Array(1);
      const lim = Math.floor(0x100000000 / n) * n;
      let x;
      do { c.getRandomValues(a); x = a[0]; } while (x >= lim);
      return x % n;
    }
    return Math.floor(Math.random() * n);
  }
  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = randInt(i + 1);
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  // ---------- 격자 구조 ----------
  const GEO = {};
  function geometry(N) {
    if (GEO[N]) return GEO[N];
    const [br, bc] = BOX[N];
    const hasBox = br > 1 && bc > 1;
    const units = [];
    for (let r = 0; r < N; r++) units.push({ kind: 'row', idx: r, cells: range(N).map((c) => r * N + c) });
    for (let c = 0; c < N; c++) units.push({ kind: 'col', idx: c, cells: range(N).map((r) => r * N + c) });
    if (hasBox) {
      for (let b = 0; b < N / br; b++) for (let s = 0; s < N / bc; s++) {
        const cells = [];
        for (let i = 0; i < br; i++) for (let j = 0; j < bc; j++) cells.push((b * br + i) * N + s * bc + j);
        units.push({ kind: 'box', idx: b * (N / bc) + s, cells });
      }
    }
    const sets = range(N * N).map(() => new Set());
    for (const u of units) for (const a of u.cells) for (const b of u.cells) if (a !== b) sets[a].add(b);
    const peers = sets.map((s) => Int16Array.from(s));
    const unitsOf = range(N * N).map(() => []);
    units.forEach((u, ui) => u.cells.forEach((c) => unitsOf[c].push(ui)));
    // 칸 → 가로줄·세로줄·상자 번호 (비트마스크 풀이용)
    const rowOf = Int16Array.from(range(N * N), (i) => Math.floor(i / N));
    const colOf = Int16Array.from(range(N * N), (i) => i % N);
    const boxOf = Int16Array.from(range(N * N), (i) => (hasBox ? Math.floor(rowOf[i] / br) * (N / bc) + Math.floor(colOf[i] / bc) : 0));
    return (GEO[N] = { N, br, bc, hasBox, units, peers, unitsOf, rowOf, colOf, boxOf });
  }

  /* 비트마스크 상태: 가로줄·세로줄·상자마다 이미 쓴 숫자를 비트로 기억 → 칸의 후보를 한 번에 계산 */
  function maskState(a, g) {
    const st = { row: new Int32Array(g.N), col: new Int32Array(g.N), box: new Int32Array(g.N) };
    for (let i = 0; i < a.length; i++) if (a[i]) toggle(st, g, i, 1 << (a[i] - 1), true);
    return st;
  }
  function toggle(st, g, i, bit, on) {
    if (on) { st.row[g.rowOf[i]] |= bit; st.col[g.colOf[i]] |= bit; if (g.hasBox) st.box[g.boxOf[i]] |= bit; }
    else { st.row[g.rowOf[i]] &= ~bit; st.col[g.colOf[i]] &= ~bit; if (g.hasBox) st.box[g.boxOf[i]] &= ~bit; }
  }
  const candOf = (st, g, i, full) => full & ~(st.row[g.rowOf[i]] | st.col[g.colOf[i]] | (g.hasBox ? st.box[g.boxOf[i]] : 0));
  const bitVal = (bit) => 32 - Math.clz32(bit);     // 1<<(v-1) → v

  function candMask(a, g, i) {
    let m = (1 << g.N) - 1;
    const p = g.peers[i];
    for (let k = 0; k < p.length; k++) { const v = a[p[k]]; if (v) m &= ~(1 << (v - 1)); }
    return m;
  }

  // ---------- 해답 판 만들기 (패턴 + 행/열/숫자 섞기) ----------
  function makeSolution(N) {
    const [br, bc] = BOX[N];
    const rowOrder = [], colOrder = [];
    for (const b of shuffle(range(N / br))) for (const i of shuffle(range(br))) rowOrder.push(b * br + i);
    for (const s of shuffle(range(N / bc))) for (const j of shuffle(range(bc))) colOrder.push(s * bc + j);
    const digits = shuffle(range(N)).map((x) => x + 1);
    const sol = new Int8Array(N * N);
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const pr = rowOrder[r], pcol = colOrder[c];
      sol[r * N + c] = digits[(bc * (pr % br) + Math.floor(pr / br) + pcol) % N];
    }
    return sol;
  }

  // ---------- 해의 개수 세기 (MRV 백트래킹, 비트마스크) — 정답이 하나뿐인지 시험할 때 쓴다 ----------
  function countSolutions(grid, N, limit, maxNodes) {
    const g = geometry(N);
    const a = Int8Array.from(grid);
    const full = (1 << N) - 1;
    const st = maskState(a, g);
    const empties = [];
    for (let i = 0; i < a.length; i++) if (!a[i]) empties.push(i);
    const E = empties.length;
    let count = 0, nodes = 0, aborted = false;
    function rec() {
      if (aborted) return;
      if (++nodes > maxNodes) { aborted = true; return; }
      let best = -1, bm = 0, bcnt = 99;
      for (let e = 0; e < E; e++) {
        const i = empties[e];
        if (a[i]) continue;
        const m = candOf(st, g, i, full);
        if (!m) return;
        const c = pc(m);
        if (c < bcnt) { bcnt = c; best = i; bm = m; if (c === 1) break; }
      }
      if (best < 0) { count++; return; }
      let m = bm;
      while (m && count < limit) {
        const bit = m & -m; m ^= bit;
        a[best] = bitVal(bit); toggle(st, g, best, bit, true);
        rec();
        toggle(st, g, best, bit, false); a[best] = 0;
        if (aborted) return;
      }
    }
    rec();
    return { count, aborted };
  }

  // ---------- 사람 방식 풀이 (하나만 남은 칸 / 유일한 자리) ----------
  function logicSolve(grid, N, allowHidden) {
    const g = geometry(N);
    const a = Int8Array.from(grid);
    const full = (1 << N) - 1;
    const st = maskState(a, g);
    const cells = N * N;
    const set = (i, bit) => { a[i] = bitVal(bit); toggle(st, g, i, bit, true); };
    for (;;) {
      let placed = false;
      for (let i = 0; i < cells; i++) {
        if (a[i]) continue;
        const m = candOf(st, g, i, full);
        if (!m) return { solved: false, grid: a };          // 모순
        if ((m & (m - 1)) === 0) { set(i, m); placed = true; }
      }
      if (placed) continue;
      if (allowHidden) {
        for (const u of g.units) {
          let once = 0, twice = 0, used = 0;
          for (const c of u.cells) {
            if (a[c]) { used |= 1 << (a[c] - 1); continue; }
            const m = candOf(st, g, c, full);
            twice |= once & m; once |= m;
          }
          let hid = once & ~twice & ~used;                     // 이 줄에서 한 칸에만 들어갈 수 있는 숫자
          while (hid) {
            const bit = hid & -hid; hid ^= bit;
            for (const c of u.cells) if (!a[c] && (candOf(st, g, c, full) & bit)) { set(c, bit); placed = true; break; }
          }
        }
      }
      if (!placed) break;
    }
    return { solved: a.every((v) => v !== 0), grid: a };
  }

  // ---------- 후보 지우기 기법 ----------
  /* "하나만 남은 칸"도 "유일한 자리"도 없을 때 쓰는 한 단계 추론.
   * 기법 하나로 후보를 지우면 곧바로 답이 나오는 곳을 찾는다(힌트로 이유를 설명할 수 있는 것만).
   *   locked: 한 줄로 모인 숫자 — 어떤 줄·상자에서 v 가 들어갈 칸이 모두 다른 줄·상자 하나에 모여 있다
   *   pair  : 짝꿍 칸       — 두 칸의 후보가 똑같이 두 숫자뿐이다
   *   hpair : 숨은 짝꿍     — 두 숫자가 들어갈 칸이 똑같이 두 칸뿐이다
   * 반환: {tech, unit(기법을 찾은 곳), other(locked 에서 지워지는 곳), cells(근거 칸), vals, cell, value, by, byUnit} | null */
  function findElimination(a, g) {
    const N = g.N, full = (1 << N) - 1;
    const st = maskState(a, g);
    const M = new Int32Array(a.length);
    for (let i = 0; i < a.length; i++) if (!a[i]) M[i] = candOf(st, g, i, full);

    // 지운 뒤 바로 정해지는 칸이 있으면 {cell, value, by, byUnit}
    const settle = (removed) => {
      for (const [c, bits] of removed) M[c] &= ~bits;
      let out = null;
      for (const [c] of removed) if (M[c] && (M[c] & (M[c] - 1)) === 0) { out = { cell: c, value: bitVal(M[c]), by: 'naked' }; break; }
      if (!out) search: for (const [c, bits] of removed) for (const ui of g.unitsOf[c]) for (let m = bits; m; m &= m - 1) {
        const bit = m & -m;
        let only = -1, n = 0;
        for (const k of g.units[ui].cells) if (M[k] & bit) { only = k; if (++n > 1) break; }
        if (n === 1) { out = { cell: only, value: bitVal(bit), by: 'hidden', byUnit: ui }; break search; }
      }
      for (const [c, bits] of removed) M[c] |= bits;
      return out;
    };
    const attempt = (info, removed) => {
      const r = removed.length ? settle(removed) : null;
      return r && Object.assign(info, r);
    };

    // 줄·상자마다 숫자별로 들어갈 수 있는 칸
    const spots = g.units.map((u) => {
      const pos = range(N + 1).map(() => []);
      for (const c of u.cells) for (let m = M[c]; m; m &= m - 1) pos[bitVal(m & -m)].push(c);
      return pos;
    });
    if (g.hasBox) {
      for (let ui = 0; ui < g.units.length; ui++) for (let v = 1; v <= N; v++) {
        const at = spots[ui][v];
        if (at.length < 2) continue;
        for (const wi of g.unitsOf[at[0]]) {
          if (wi === ui || !at.every((c) => g.unitsOf[c].includes(wi))) continue;
          const removed = spots[wi][v].filter((c) => !at.includes(c)).map((c) => [c, 1 << (v - 1)]);
          const r = attempt({ tech: 'locked', unit: ui, other: wi, cells: at, vals: [v] }, removed);
          if (r) return r;
        }
      }
    }
    for (let ui = 0; ui < g.units.length; ui++) {
      const two = g.units[ui].cells.filter((c) => pc(M[c]) === 2);
      for (let x = 0; x < two.length; x++) for (let y = x + 1; y < two.length; y++) {
        const m = M[two[x]];
        if (m !== M[two[y]]) continue;
        const removed = g.units[ui].cells.filter((c) => c !== two[x] && c !== two[y] && (M[c] & m)).map((c) => [c, M[c] & m]);
        const r = attempt({ tech: 'pair', unit: ui, cells: [two[x], two[y]], vals: [bitVal(m & -m), bitVal(m & (m - 1))] }, removed);
        if (r) return r;
      }
    }
    for (let ui = 0; ui < g.units.length; ui++) for (let v = 1; v <= N; v++) for (let w = v + 1; w <= N; w++) {
      const p = spots[ui][v], q = spots[ui][w];
      if (p.length !== 2 || q.length !== 2 || p[0] !== q[0] || p[1] !== q[1]) continue;
      const keep = (1 << (v - 1)) | (1 << (w - 1));
      const removed = p.filter((c) => M[c] & ~keep).map((c) => [c, M[c] & ~keep]);
      const r = attempt({ tech: 'hpair', unit: ui, cells: p.slice(), vals: [v, w] }, removed);
      if (r) return r;
    }
    return null;
  }

  /* 문제를 끝까지 푸는 데 필요한 가장 어려운 기법: 1 하나만 남은 칸 · 2 유일한 자리 · 3 후보 지우기 · 0 이 기법들로는 못 풂.
   * 0 이 아니면 추론만으로 풀린 것이므로 정답은 반드시 하나다. maxLevel 을 넘는 기법이 필요하면 0. */
  function gradeOf(grid, N, maxLevel) {
    if (logicSolve(grid, N, false).solved) return 1;
    if (maxLevel < 2) return 0;
    let r = logicSolve(grid, N, true);
    if (r.solved) return 2;
    if (maxLevel < 3) return 0;
    const g = geometry(N);
    while (!r.solved) {
      const e = findElimination(r.grid, g);
      if (!e) return 0;
      r.grid[e.cell] = e.value;
      r = logicSolve(r.grid, N, true);
    }
    return 3;
  }

  // ---------- 문제 만들기 ----------
  /* 난이도 = 꼭 필요한 기법. 빈칸은 min 비율 이상이면서 필요한 기법이 나올 때까지 늘린다.
   *   easy  : "하나만 남은 칸"만으로 풀림
   *   medium: "유일한 자리"가 꼭 필요함
   *   hard  : "후보 지우기"(한 줄로 모인 숫자·짝꿍 칸·숨은 짝꿍)가 꼭 필요함
   * 어느 난이도든 힌트가 이유를 설명할 수 있는 기법만으로 끝까지 풀린다.
   * 5×5 이하는 판이 작아 어려운 기법이 필요한 문제가 거의 없으므로 빈칸 수로만 난이도를 나눈다. */
  const PLAN = { easy: { level: 1, min: 0.4 }, medium: { level: 2, min: 0.5 }, hard: { level: 3, min: 0.55 } };
  const SMALL_MIN = { easy: 0.35, medium: 0.55, hard: 0.72 };

  function digOnce(N, level, min, needLevel, deadline) {
    const sol = makeSolution(N), cells = N * N;
    const target = Math.max(1, Math.round(cells * min));
    const grid = Int8Array.from(sol);
    let removed = 0, grade = 1;
    for (const i of shuffle(range(cells))) {
      if (removed >= target && (!needLevel || grade >= level)) break;
      if (Date.now() > deadline) break;
      const keep = grid[i];
      grid[i] = 0;
      const gr = gradeOf(grid, N, level);
      if (gr) { removed++; grade = gr; } else grid[i] = keep;
    }
    return { size: N, givens: Array.from(grid), solution: Array.from(sol), grade, blanks: removed, full: removed >= target };
  }

  function generate(N, diff, budgetMs) {
    const deadline = Date.now() + (budgetMs || 2500);      // 느린 기기 대비 시간 상한(그때까지 만든 것 중 가장 나은 문제를 낸다)
    const small = N <= 5;
    const level = small ? 2 : PLAN[diff].level;
    const min = small ? SMALL_MIN[diff] : PLAN[diff].min;
    let best = null;
    for (let k = 0; k < (small ? 20 : 1500); k++) {
      const p = digOnce(N, level, min, !small, deadline);
      const better = !best || p.grade > best.grade || (p.grade === best.grade && p.blanks > best.blanks);
      if (small ? !best || p.blanks > best.blanks : better) best = p;
      if (p.full && (small || p.grade === level)) { best = p; break; }
      if (Date.now() > deadline) break;
    }
    return { size: N, diff, givens: best.givens, solution: best.solution, grade: best.grade };
  }

  // ---------- 힌트 ----------
  const UNIT_KO = { row: '가로줄', col: '세로줄', box: '상자' };
  const UNIT_EUL = { row: '가로줄을', col: '세로줄을', box: '상자를' };
  const UNIT_WA = { row: '가로줄과', col: '세로줄과', box: '상자와' };

  /* values: 학생이 현재 채운 판(0=빈칸). 반환: {type, cells, cell, value, region, text1, text2, text3, pattern?}
   * type: error(틀린 칸) | naked(하나만 남은 칸) | hidden(유일한 자리) | elim(후보 지우기) | reveal(설명할 기법 없음) | null(완성)
   * pattern: 후보 지우기의 근거가 되는 칸(2단계부터 따로 표시) */
  function findHint(values, solution, N) {
    const h = hintOf(values, solution, N);
    if (h) for (const k of ['text1', 'text2', 'text3']) h[k] = word(h[k]);
    return h;
  }
  function hintOf(values, solution, N) {
    const g = geometry(N);
    const a = Int8Array.from(values);
    const wrong = [];
    for (let i = 0; i < a.length; i++) if (a[i] && a[i] !== solution[i]) wrong.push(i);
    if (wrong.length) {
      return { type: 'error', cells: wrong, region: wrong, cell: wrong[0], value: 0,
        text1: '판에 정답과 다른 숫자가 있어요. 지금까지 쓴 숫자를 다시 살펴보세요.',
        text2: '틀린 숫자가 있으면 그 뒤로 풀어도 막혀요. 먼저 틀린 칸을 찾아 고쳐요.',
        text3: `표시된 칸 ${wrong.length}개의 숫자가 틀렸어요. 지우고 다시 생각해 보세요.` };
    }
    const empties = [];
    for (let i = 0; i < a.length; i++) if (!a[i]) empties.push(i);
    if (!empties.length) return null;

    const regionOf = (i) => {
      const s = new Set([i]);
      for (const ui of g.unitsOf[i]) for (const c of g.units[ui].cells) s.add(c);
      return [...s];
    };
    const masks = new Map(empties.map((i) => [i, candMask(a, g, i)]));

    // 1) 하나만 남은 칸
    for (const i of empties) {
      const m = masks.get(i);
      if (m && (m & (m - 1)) === 0) {
        const v = Math.log2(m) + 1;
        const seen = new Set();
        for (const p of g.peers[i]) if (a[p]) seen.add(a[p]);
        const sorted = [...seen].sort((x, y) => x - y);
        const list = sorted.slice(0, -1).map(sym).concat(iga(sorted[sorted.length - 1])).join(', ');
        return { type: 'naked', cell: i, value: v, region: regionOf(i),
          text1: `초록색으로 표시된 가로줄·세로줄${g.hasBox ? '·상자' : ''}에서 이미 쓰인 숫자를 모아 보세요.`,
          text2: '기법 "하나만 남은 칸": 어떤 칸에 들어갈 수 있는 숫자가 하나만 남는 곳을 찾으세요.',
          text3: `표시된 칸의 가로줄·세로줄${g.hasBox ? '·상자' : ''}에 ${list} 이미 있어서 ${sym(v)}만 들어갈 수 있어요.` };
      }
    }
    // 2) 유일한 자리
    for (const u of g.units) {
      for (let v = 1; v <= N; v++) {
        if (u.cells.some((c) => a[c] === v)) continue;
        const spots = u.cells.filter((c) => !a[c] && (masks.get(c) & (1 << (v - 1))));
        if (spots.length === 1) {
          return { type: 'hidden', cell: spots[0], value: v, region: u.cells.slice(),
            text1: `초록색 ${UNIT_EUL[u.kind]} 살펴보세요.`,
            text2: `기법 "유일한 자리": 이 ${UNIT_KO[u.kind]}에서 숫자 ${iga(v)} 들어갈 수 있는 칸이 하나뿐이에요. ${sym(v)}의 자리를 찾아보세요.`,
            text3: `이 ${UNIT_KO[u.kind]}에서 ${iga(v)} 들어갈 수 있는 칸은 표시된 칸뿐이에요.` };
        }
      }
    }
    // 3) 후보 지우기: 기법 하나로 후보를 지우면 바로 정해지는 칸
    const e = findElimination(a, g);
    if (e) return eliminationHint(e, g);
    // 4) 설명할 기법이 없을 때(예전에 저장된 어려움 문제): 후보가 가장 적은 칸을 알려 준다
    let best = empties[0];
    for (const i of empties) if (pc(masks.get(i)) < pc(masks.get(best))) best = i;
    return { type: 'reveal', cell: best, value: solution[best], region: regionOf(best),
      text1: '"하나만 남은 칸", "유일한 자리"만으로는 찾을 수 없는 단계예요. 후보 메모를 적어 비교해 보세요.',
      text2: '표시된 칸의 후보를 메모로 적고, 같은 줄에서 겹치는 후보를 지워 보세요.',
      text3: `후보가 가장 적은 칸이에요. 정답은 ${sym(solution[best])}입니다.` };
  }

  function eliminationHint(e, g) {
    const U = g.units[e.unit], u = UNIT_KO[U.kind];
    const [v, w] = e.vals;
    const region = new Set(U.cells);
    let text1, text2, why;
    if (e.tech === 'locked') {
      const W = g.units[e.other], o = UNIT_KO[W.kind];
      W.cells.forEach((c) => region.add(c));
      text1 = `초록색 ${UNIT_WA[U.kind]} ${UNIT_EUL[W.kind]} 함께 살펴보세요. ${iga(v)} 들어갈 수 있는 칸을 찾아보세요.`;
      text2 = `기법 "한 줄로 모인 숫자": 이 ${u}에서 ${sym(v)}의 자리는 노란 칸뿐이에요. 그래서 노란 칸이 있는 ${o}의 다른 칸에는 ${iga(v)} 못 들어가요.`;
      why = `${o}의 다른 칸에서 ${sym(v)}`;
    } else if (e.tech === 'pair') {
      text1 = `초록색 ${UNIT_EUL[U.kind]} 살펴보세요. 들어갈 수 있는 숫자가 똑같은 두 칸을 찾아보세요.`;
      text2 = `기법 "짝꿍 칸": 노란 두 칸에는 ${sym(v)}, ${sym(w)}만 들어갈 수 있어요. 둘이 나눠 가지니까 이 ${u}의 다른 칸에는 못 들어가요.`;
      why = `${u}의 다른 칸에서 ${sym(v)}, ${sym(w)}`;
    } else {
      text1 = `초록색 ${UNIT_EUL[U.kind]} 살펴보세요. 두 칸에만 들어갈 수 있는 숫자 두 개를 찾아보세요.`;
      text2 = `기법 "숨은 짝꿍": 이 ${u}에서 ${sym(v)}, ${sym(w)}의 자리는 노란 두 칸뿐이에요. 그래서 노란 칸에는 다른 숫자가 못 들어가요.`;
      why = `노란 칸에서 ${sym(v)}, ${sym(w)} 말고 다른 숫자`;
    }
    const end = e.by === 'naked'
      ? `표시된 칸에는 ${sym(e.value)}만 남아요.`
      : `이 칸이 있는 ${UNIT_KO[g.units[e.byUnit].kind]}에서 ${sym(e.value)}의 자리는 표시된 칸뿐이에요.`;
    return { type: 'elim', tech: e.tech, cell: e.cell, value: e.value, region: [...region], pattern: e.cells.slice(),
      text1, text2, text3: `${why}${e.tech === 'hpair' ? '를' : EUL(e.vals)} 지우면, ${end}` };
  }
  // 마지막 숫자 읽는 소리에 맞춘 을/를 (이/가와 받침 규칙이 같다)
  const EUL = (vals) => (igaOf(vals[vals.length - 1]) === '이' ? '을' : '를');

  root.SudokuEngine = { BOX, geometry, makeSolution, countSolutions, logicSolve, gradeOf, findElimination, generate, findHint, sym, iga, word, setTheme, PICTURE_MAX, randInt, shuffle };
})(typeof globalThis !== 'undefined' ? globalThis : this);
