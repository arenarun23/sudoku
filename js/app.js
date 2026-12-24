/* 스도쿠 화면 · 저장 · 진행도 */
(function () {
  'use strict';
  const E = window.SudokuEngine;
  const Fx = window.SudokuFx;
  const $ = (s) => document.querySelector(s);
  const sym = E.sym;
  const SIZES = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
  const DIFFS = ['easy', 'medium', 'hard'];
  const DIFF_KO = { easy: '쉬움', medium: '보통', hard: '어려움' };
  const tier = (n) => (n <= 4 ? '초급' : n <= 8 ? '중급' : n <= 12 ? '고급' : '최고급');
  const keyOf = (size, diff) => size + '-' + diff;
  const fmtTime = (s) => {
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0');
  };
  const boxLabel = (n) => {
    const [br, bc] = E.BOX[n];
    return br > 1 && bc > 1 ? `상자 ${bc}×${br}` : '상자 없음 (가로·세로만)';
  };

  // ================= 저장소 =================
  const NS = 'aiedu.sudoku.v1';
  const mem = {};
  const unsaved = new Set();       // 기기에 저장하지 못해 메모리에만 있는 항목(기기에 남은 예전 값보다 새것)
  let storageOK = true;
  function load(k, def) {
    if (unsaved.has(k)) return JSON.parse(mem[k]);
    try {
      const v = localStorage.getItem(k);
      if (v != null) return JSON.parse(v);
    } catch (e) { storageOK = false; }
    return k in mem ? JSON.parse(mem[k]) : def;
  }
  function store(k, v) {
    const s = JSON.stringify(v);
    mem[k] = s;
    const was = storageOK;
    try { localStorage.setItem(k, s); storageOK = true; unsaved.delete(k); } catch (e) { storageOK = false; unsaved.add(k); }
    $('#storageWarn').hidden = storageOK;
    if (was && !storageOK) toast('⚠️ 기기에 저장할 수 없어요. 저장 공간을 확인해 주세요.');
    return storageOK;
  }
  function remove(k) {
    delete mem[k]; unsaved.delete(k);
    try { localStorage.removeItem(k); } catch (e) { /* 무시 */ }
  }
  const dataKey = (name) => NS + '.p.' + name;
  const blankData = () => ({
    saves: {}, progress: {},
    settings: { unlockAll: false, showMistakes: true, autoCands: false, seenGuide: false, fullscreen: true, sound: true, motion: true, theme: 'num' },
  });

  const S = {
    profiles: [], profile: '', data: null,
    game: null, cells: [], sel: -1, notesMode: false,
    undo: [], hint: null, flash: null, timer: null, busy: false,
    screen: 'home', guideFrom: 'home', guidePending: null,
  };

  function loadProfiles() {
    S.profiles = load(NS + '.profiles', null) || ['학생 1'];
    S.profile = load(NS + '.current', null) || S.profiles[0];
    if (!S.profiles.includes(S.profile)) S.profile = S.profiles[0];
    selectProfile(S.profile);
  }
  /* 한 학생의 기록을 읽어 빠진 항목을 채운다 */
  function readData(name) {
    let d = load(dataKey(name), null);
    if (!d || typeof d !== 'object') d = blankData();
    if (!d.saves || typeof d.saves !== 'object') d.saves = {};
    if (!d.progress || typeof d.progress !== 'object') d.progress = {};
    d.settings = Object.assign(blankData().settings, d.settings || {});
    // 예전 버전에서 "이어하기 100%"로 남은, 이미 다 푼 문제를 정리한다(완성 기록은 progress 에 따로 있다)
    for (const [k, g] of Object.entries(d.saves)) if (cleared(g.size, g.diff, d) && progressPct(g) === 100) delete d.saves[k];
      else if (!g.touched && !g.hints && !g.checks && g.values.every((v, i) => v === g.givens[i]) && !g.notes.some(Boolean)) delete d.saves[k];   // 열기만 하고 나간 문제
      else g.touched = true;
    return d;
  }
  function selectProfile(name) {
    S.profile = name;
    store(NS + '.current', name);
    S.data = readData(name);
    syncFx();
  }
  /* 효과음·축하 애니메이션 설정을 적용하고 게임 화면의 소리 버튼을 맞춘다 */
  function syncFx() {
    Fx.opt.sound = S.data.settings.sound; Fx.opt.motion = S.data.settings.motion;
    const b = $('#btnSound');
    b.textContent = Fx.opt.sound ? '🔊' : '🔇';
    b.setAttribute('aria-label', Fx.opt.sound ? '효과음 끄기' : '효과음 켜기');
  }
  const persist = () => store(dataKey(S.profile), S.data);

  // ================= 공통 UI =================
  function show(id) {
    for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id;
    S.screen = id;
    document.body.dataset.screen = id;
    applyTheme();
    if (id === 'home') renderHome();
    if (id === 'levels') renderLevels();
    if (id === 'teacher') renderTeacher();
    window.scrollTo(0, 0);
  }
  /* 그림 스도쿠: 게임 화면에서만 그림을 쓴다(게임 방법의 연습판은 숫자) */
  function applyTheme() {
    const on = E.setTheme(S.screen === 'game' && S.game ? S.data.settings.theme : 'num', S.game ? S.game.size : 0);
    if (S.screen !== 'game') return;
    $('#board').classList.toggle('pic', on);
    $('#pad').classList.toggle('pic', on);
  }
  let toastT;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('on'), 1800);
  }
  /* buttons: [{label, value, cls, guard}] → 누른 버튼의 value (ESC는 null). guard() 가 false 면 닫지 않는다 */
  function ask(title, body, buttons) {
    return new Promise((res) => {
      const d = $('#dlg');
      d.innerHTML = '';
      const h = document.createElement('h2'); h.textContent = title; d.appendChild(h);
      if (body) { const p = document.createElement('div'); p.className = 'dlg-body'; p.innerHTML = body; d.appendChild(p); }
      const box = document.createElement('div'); box.className = 'dlg-btns'; d.appendChild(box);
      let done = false;
      const finish = (v) => { if (done) return; done = true; if (d.open) d.close(); res(v); };
      for (const b of buttons) {
        const el = document.createElement('button');
        el.type = 'button'; el.textContent = b.label; el.className = b.cls || '';
        el.onclick = () => { if (!b.guard || b.guard()) finish(b.value); };
        box.appendChild(el);
      }
      // 대화상자를 연달아 열 때(완성 → "이어할까요?") 앞 창의 close 이벤트가 늦게 도착해
      // 새 창을 '취소'로 닫아 버리는 일이 있었다. 이벤트가 왔을 때 창이 실제로 닫혀 있을 때만 취소로 본다.
      d.onclose = () => { if (!d.open) finish(null); };
      d.showModal();
      const first = box.querySelector('.primary') || box.firstChild;
      if (first) first.focus();
    });
  }

  /* 글자를 입력받는 대화상자 → 입력값 | null(취소) | extra.value
   * opt: {value, ok, digits(숫자만 이만큼), secret, extra: {label, value}, check(v, setBody) → 오류 문장 | ''(통과)} */
  async function askInput(title, body, opt) {
    const input = document.createElement('input');
    const err = document.createElement('p');
    let value = '';
    const guard = () => {
      value = input.value.trim().replace(/\s+/g, ' ');
      const msg = opt.check(value, (html) => { $('#dlg .dlg-body').innerHTML = html; });
      err.textContent = msg;
      if (msg) input.select();
      return !msg;
    };
    const answer = ask(title, body, [{ label: opt.ok || '확인', value: true, cls: 'primary', guard }]
      .concat(opt.extra ? [{ label: opt.extra.label, value: opt.extra.value }] : [], [{ label: '취소', value: null, cls: 'ghost' }]));
    input.type = 'text';
    input.className = 'dlg-input' + (opt.secret ? ' secret' : '');
    input.value = opt.value || '';
    input.autocomplete = 'off';
    input.maxLength = opt.digits || 20;
    if (opt.digits) input.inputMode = 'numeric';
    input.setAttribute('aria-label', title);
    err.className = 'dlg-err';
    err.setAttribute('role', 'alert');
    const btns = $('#dlg .dlg-btns');
    btns.before(input, err);
    input.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); btns.firstChild.click(); } };
    input.focus(); input.select();
    const r = await answer;
    return r === true ? value : r;
  }

  function renderProfiles() {
    const sel = $('#profileSel');
    sel.innerHTML = '';
    for (const p of S.profiles) {
      const o = document.createElement('option');
      o.value = p; o.textContent = p; o.selected = p === S.profile;
      sel.appendChild(o);
    }
  }

  // ================= 진행도 / 해금 =================
  const prog = (size, diff) => S.data.progress[keyOf(size, diff)];
  const cleared = (size, diff, data) => { const p = (data || S.data).progress[keyOf(size, diff)]; return !!(p && p.cleared); };
  function unlocked(size, diff) {
    if (S.data.settings.unlockAll) return true;
    const di = DIFFS.indexOf(diff);
    if (di > 0) return unlocked(size, DIFFS[di - 1]) && cleared(size, DIFFS[di - 1]);
    if (size === SIZES[0]) return true;
    return DIFFS.some((d) => cleared(size - 1, d));
  }
  function nextLevel(size, diff) {
    const di = DIFFS.indexOf(diff);
    if (di < 2) return { size, diff: DIFFS[di + 1] };
    if (size < SIZES[SIZES.length - 1]) return { size: size + 1, diff: 'easy' };
    return null;
  }
  /* 아직 안 푼 단계 중 열려 있는 가장 앞 단계 */
  function suggestedLevel() {
    for (const size of SIZES) for (const diff of DIFFS) {
      if (!cleared(size, diff) && unlocked(size, diff)) return { size, diff };
    }
    return null;
  }
  /* 별: 힌트와 틀린 횟수를 합쳐 0번 3개, 2번까지 2개, 그보다 많으면 1개(찍어서 맞히면 별이 줄게) */
  const starsOf = (g) => { const n = g.hints + (g.mistakes || 0); return n === 0 ? 3 : n <= 2 ? 2 : 1; };
  const starsText = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);

  // ================= 처음 화면 =================
  function progressPct(g) {
    let blanks = 0, ok = 0;
    for (let i = 0; i < g.givens.length; i++) {
      if (g.givens[i]) continue;
      blanks++;
      if (g.values[i] === g.solution[i]) ok++;
    }
    return blanks ? Math.round((ok / blanks) * 100) : 100;
  }
  function renderHome() {
    const box = $('#resumeBox');
    const saves = Object.values(S.data.saves).sort((a, b) => b.updatedAt - a.updatedAt);
    box.innerHTML = '';
    if (saves.length) {
      const h = document.createElement('h2'); h.className = 'sec-title'; h.textContent = '이어하기'; box.appendChild(h);
      const list = document.createElement('div'); list.className = 'resume-list';
      for (const g of saves) {
        const pct = progressPct(g);
        const when = new Date(g.updatedAt);
        const card = document.createElement('div');
        card.className = 'resume-card';
        card.innerHTML = `
          <div class="rc-main">
            <strong>${g.size}×${g.size} · ${DIFF_KO[g.diff]}</strong>
            <span class="muted">${tier(g.size)} · ${fmtTime(g.elapsed)} · 힌트 ${g.hints} · ${when.toLocaleDateString('ko-KR')} ${when.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}</span>
            <div class="bar"><i style="width:${pct}%"></i></div>
          </div>
          <div class="rc-btns">
            <button type="button" class="primary" data-act="resume">이어하기 ${pct}%</button>
            <button type="button" class="ghost small" data-act="restart">처음부터</button>
            <button type="button" class="ghost small" data-act="new">새 문제</button>
            <button type="button" class="ghost small danger" data-act="del" aria-label="저장 삭제">삭제</button>
          </div>`;
        card.addEventListener('click', async (e) => {
          const act = e.target.dataset && e.target.dataset.act;
          if (act === 'resume') startGame(g);
          else if (act === 'restart') startGame(resetGame(g));
          else if (act === 'new') launch(g.size, g.diff, true);
          else if (act === 'del') {
            const ok = await ask('저장 삭제', `${g.size}×${g.size} ${DIFF_KO[g.diff]} 문제의 저장을 지울까요?`,
              [{ label: '취소', value: false, cls: 'ghost' }, { label: '삭제', value: true, cls: 'danger' }]);
            if (ok) { delete S.data.saves[g.key]; persist(); renderHome(); }
          }
        });
        list.appendChild(card);
      }
      box.appendChild(list);
    }
    const sg = suggestedLevel();
    $('#nextLabel').textContent = sg ? `${sg.size}×${sg.size} ${DIFF_KO[sg.diff]} (${tier(sg.size)})` : '모든 단계를 풀었어요!';
    $('#startNext').disabled = !sg;
    $('#guideBadge').hidden = !!S.data.settings.seenGuide;
    const st = S.data.settings;
    $('#optMistakes').checked = st.showMistakes;
    $('#optCands').checked = st.autoCands;
    $('#optFull').checked = st.fullscreen;
    for (const b of document.querySelectorAll('#themeRow button')) b.setAttribute('aria-pressed', String(b.dataset.theme === st.theme));
    $('#optSound').checked = st.sound;
    $('#optMotion').checked = st.motion;
    $('#optFullRow').hidden = !fsSupported;
  }

  // ================= 단계 선택 =================
  function renderLevels() {
    const list = $('#levelList');
    list.innerHTML = '';
    let lastTier = '';
    for (const size of SIZES) {
      if (tier(size) !== lastTier) {
        lastTier = tier(size);
        const h = document.createElement('h3'); h.className = 'tier'; h.textContent = lastTier; list.appendChild(h);
      }
      const row = document.createElement('div');
      row.className = 'level-row';
      const name = document.createElement('div');
      name.className = 'lv-name';
      name.innerHTML = `<strong>${size}×${size}</strong><span class="muted">${boxLabel(size)}</span>`;
      row.appendChild(name);
      for (const diff of DIFFS) {
        const b = document.createElement('button');
        b.type = 'button';
        const open = unlocked(size, diff);
        const p = prog(size, diff);
        const saved = S.data.saves[keyOf(size, diff)];
        b.className = 'lv-btn' + (p && p.cleared ? ' done' : '') + (saved ? ' saved' : '');
        b.disabled = !open;
        b.innerHTML = `<span>${open ? '' : '🔒 '}${DIFF_KO[diff]}</span>` +
          `<small>${p && p.cleared ? starsText(p.stars) + ' · ' + fmtTime(p.bestTime) : saved ? '풀던 중 ' + progressPct(saved) + '%' : open ? '도전!' : '잠김'}</small>`;
        b.onclick = () => launch(size, diff);
        row.appendChild(b);
      }
      list.appendChild(row);
    }
  }

  // ================= 문제 만들기 / 시작 =================
  function makePuzzle(size, diff) {
    const fallback = (res) => setTimeout(() => res(E.generate(size, diff)), 20);
    return new Promise((res) => {
      let w;
      try { w = new Worker('js/worker.js'); } catch (e) { return fallback(res); }
      const t = setTimeout(() => { w.terminate(); fallback(res); }, 8000);
      w.onmessage = (e) => { clearTimeout(t); w.terminate(); res(e.data); };
      w.onerror = (e) => { e.preventDefault(); clearTimeout(t); w.terminate(); fallback(res); };
      w.postMessage({ size, diff });
    });
  }
  function freshGame(p) {
    const n = p.size * p.size;
    return {
      key: keyOf(p.size, p.diff), size: p.size, diff: p.diff,
      givens: p.givens, solution: p.solution, values: p.givens.slice(),
      notes: new Array(n).fill(0), elapsed: 0, hints: 0, checks: 0, mistakes: 0,
      createdAt: Date.now(), updatedAt: Date.now(),
    };
  }
  function resetGame(g) {
    return Object.assign({}, g, { values: g.givens.slice(), notes: new Array(g.givens.length).fill(0),
      elapsed: 0, hints: 0, checks: 0, mistakes: 0, touched: false, updatedAt: Date.now() });
  }

  /* 단계 시작: 저장된 문제가 있으면 이어하기 / 처음부터 / 새 문제 중 고르게 한다 */
  async function launch(size, diff, forceNew) {
    if (S.busy) return;
    if (!S.data.settings.seenGuide) {
      const c = await ask('스도쿠가 처음이에요?', '게임 방법을 먼저 보면 훨씬 쉬워요. 직접 해 보는 연습 문제도 있어요!',
        [{ label: '📖 게임 방법 먼저 보기', value: 'guide', cls: 'primary' },
         { label: '바로 시작할래요', value: 'go' }]);
      if (c === null) return;
      S.data.settings.seenGuide = true;
      persist();
      if (c === 'guide') { openGuide({ size, diff, forceNew }); return; }
    }
    const saved = S.data.saves[keyOf(size, diff)];
    if (saved && !forceNew) {
      const pct = progressPct(saved);
      const choice = await ask(`${size}×${size} ${DIFF_KO[diff]}`,
        `풀던 문제가 저장되어 있어요. (${pct}% · ${fmtTime(saved.elapsed)})<br>어떻게 할까요?`,
        [{ label: '멈춘 곳부터 이어하기', value: 'resume', cls: 'primary' },
         { label: '같은 문제 처음부터', value: 'restart' },
         { label: '새 문제 섞기', value: 'new' },
         { label: '취소', value: null, cls: 'ghost' }]);
      if (choice === 'resume') return startGame(saved);
      if (choice === 'restart') return startGame(resetGame(saved));
      if (choice !== 'new') return;
    }
    S.busy = true;
    $('#loading').hidden = false;
    try {
      const p = await makePuzzle(size, diff);
      startGame(freshGame(p));
    } finally {
      $('#loading').hidden = true;
      S.busy = false;
    }
  }

  function startGame(g) {
    stopTimer();
    S.game = g;
    S.sel = -1; S.undo = []; S.hint = null; S.flash = null; S.notesMode = false;
    saveGame();
    logEvent('start', g);
    if (S.data.settings.fullscreen && touchDevice()) enterFull();
    show('game');
    buildBoard();
    layoutGame();
    render();
    startTimer();
  }

  // ================= 저장 =================
  function saveGame() {
    const g = S.game;
    if (!g || !g.touched) return storageOK;  // 열기만 하고 아무것도 안 한 문제는 저장하지 않는다(같은 단계의 예전 저장도 그대로 둔다)
    if (g.done) return storageOK;      // 다 푼 문제는 다시 저장하지 않는다(완성 창이 떠 있을 때 앱을 닫는 경우)
    g.updatedAt = Date.now();
    S.data.saves[g.key] = g;
    return persist();
  }
  function startTimer() {
    let tick = 0;
    S.timer = setInterval(() => {
      if (document.hidden || !S.game || $('#game').hidden) return;
      S.game.elapsed++;
      $('#timer').textContent = fmtTime(S.game.elapsed);
      if (++tick % 10 === 0) saveGame();
    }, 1000);
  }
  function stopTimer() { clearInterval(S.timer); S.timer = null; }

  // ================= 판 그리기 =================
  function buildBoard() {
    const g = S.game, N = g.size, geo = E.geometry(N);
    const board = $('#board');
    board.style.setProperty('--n', N);
    board.style.setProperty('--nc', N <= 4 ? 2 : N <= 9 ? 3 : 4);
    board.innerHTML = '';
    S.cells = [];
    for (let i = 0; i < N * N; i++) {
      const r = Math.floor(i / N), c = i % N;
      const el = document.createElement('div');
      el.className = 'cell';
      el.setAttribute('role', 'gridcell');
      el.dataset.i = i;
      if (geo.hasBox && (c + 1) % geo.bc === 0 && c < N - 1) el.classList.add('bR');
      if (geo.hasBox && (r + 1) % geo.br === 0 && r < N - 1) el.classList.add('bB');
      board.appendChild(el);
      S.cells.push(el);
    }
    $('#gameTitle').textContent = `${N}×${N} · ${DIFF_KO[g.diff]}`;
    const pad = $('#pad');
    pad.innerHTML = '';
    for (let v = 1; v <= N; v++) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'num'; b.dataset.v = v;
      b.innerHTML = `${sym(v)}<small></small>`;
      pad.appendChild(b);
    }
  }

  function candidates(i) {
    const g = S.game, N = g.size, geo = E.geometry(N);
    let m = (1 << N) - 1;
    for (const p of geo.peers[i]) { const v = g.values[p]; if (v) m &= ~(1 << (v - 1)); }
    return m;
  }

  function render() {
    const g = S.game, N = g.size, geo = E.geometry(N), st = S.data.settings;
    const sel = S.sel;
    const selVal = sel >= 0 ? g.values[sel] : 0;
    const peerSet = sel >= 0 ? new Set(geo.peers[sel]) : new Set();
    const h = S.hint;
    const region = h && h.level < 3 ? new Set(h.region) : new Set(h && h.type === 'error' ? h.cells : []);
    const pattern = new Set(h && h.pattern && h.level >= 2 ? h.pattern : []);     // 후보 지우기 힌트의 근거 칸(노란색, 후보도 보여 줌)
    const flash = S.flash ? new Set(S.flash) : null;
    for (let i = 0; i < N * N; i++) {
      const el = S.cells[i];
      const v = g.values[i], given = !!g.givens[i];
      const wrong = v && v !== g.solution[i];
      el.classList.toggle('given', given);
      el.classList.toggle('sel', i === sel);
      el.classList.toggle('peer', peerSet.has(i));
      el.classList.toggle('same', !!selVal && v === selVal && i !== sel);
      el.classList.toggle('wrong', !!wrong && (st.showMistakes || (flash && flash.has(i))));
      el.classList.toggle('hint-region', region.has(i));
      el.classList.toggle('hint-pattern', pattern.has(i));
      el.classList.toggle('hint-target', !!h && h.level >= 3 && h.type !== 'error' && i === h.cell);
      let html;
      if (v) html = `<span class="v">${sym(v)}</span>`;
      else {
        const own = pattern.has(i) ? 0 : g.notes[i];
        const m = own || (st.autoCands || pattern.has(i) ? candidates(i) : 0);
        if (m) {
          const auto = !own;
          html = `<span class="notes${auto ? ' auto' : ''}">`;
          for (let k = 1; k <= N; k++) html += `<i>${m & (1 << (k - 1)) ? sym(k) : ''}</i>`;
          html += '</span>';
        } else html = '';
      }
      if (el._html !== html) { el.innerHTML = html; el._html = html; }
      el.setAttribute('aria-label', `${Math.floor(i / N) + 1}행 ${i % N + 1}열 ${v ? sym(v) : '빈칸'}${given ? ' (고정)' : ''}`);
    }
    // 숫자판: 남은 개수
    const counts = new Array(N + 1).fill(0);
    for (const v of g.values) if (v) counts[v]++;
    for (const b of document.querySelectorAll('#pad .num')) {
      const v = +b.dataset.v, left = N - counts[v];
      b.querySelector('small').textContent = left > 0 ? left : '';
      b.classList.toggle('used', left <= 0);
    }
    $('#btnNotes').setAttribute('aria-pressed', String(S.notesMode));
    $('#btnNotes').classList.toggle('on', S.notesMode);
    $('#timer').textContent = fmtTime(g.elapsed);
    $('#hintCount').textContent = g.hints;
    $('#missWrap').hidden = !st.showMistakes;            // "틀린 숫자 바로 표시"를 껐으면 횟수로도 알려 주지 않는다
    $('#missCount').textContent = g.mistakes || 0;
    $('#btnUndo').disabled = !S.undo.length;
    // 안내 말풍선: 힌트가 있으면 힌트, 없으면 지금 할 일을 알려 준다
    const panel = $('#hintPanel');
    panel.classList.toggle('on', !!h);
    panel.querySelector('.hint-steps').hidden = !h;
    if (h) {
      $('#hintText').textContent = h['text' + h.level];
      panel.scrollTop = 0;
      for (const s of panel.querySelectorAll('[data-l]')) s.classList.toggle('on', +s.dataset.l <= h.level);
      if (h.level < 3) setTool('#btnHint', '💡', '더 보기');
      else if (h.type === 'error') setTool('#btnHint', '🧹', '지우기');
      else setTool('#btnHint', '✔️', '넣기');
    } else {
      let msg;
      if (S.notesMode) msg = '✏️ 메모 중이에요. 숫자를 누르면 칸에 작게 적혀요.';
      else if (sel < 0) msg = '👆 빈칸을 누르고, 숫자 버튼을 골라요.';
      else if (g.givens[sel]) msg = '처음부터 있던 숫자예요. 빈칸을 골라 주세요.';
      else if (!g.values[sel]) msg = '🔢 이 칸에 들어갈 숫자를 골라요. 막히면 💡 힌트!';
      else if (st.showMistakes && g.values[sel] !== g.solution[sel]) msg = '앗! 이 숫자는 여기가 아니에요. ⌫ 로 지우고 다시 생각해 봐요.';
      else msg = '다른 숫자로 바꾸려면 숫자를 누르고, 지우려면 ⌫ 를 눌러요.';
      $('#hintText').textContent = E.word(msg);
      setTool('#btnHint', '💡', '힌트');
    }
  }

  // ================= 화면 꽉 채우기 (레이싱 게임처럼) =================
  /* 기기 화면 크기와 방향을 재서 기준 크기 --u(버튼·글자)와 판 크기 --board 를 정한다.
   * 세로: 위 메뉴 → 판 → 안내 → 숫자 → 도구.  가로: 왼쪽 판, 오른쪽 메뉴·안내·숫자·도구.
   * 아래 K 값은 판을 뺀 나머지 줄들의 높이 합(u 단위)으로, style.css 의 #game 높이 값과 짝을 이룬다. */
  const ICON_W = 52;          // 왼쪽 위 허브 복귀 아이콘 자리
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  function layoutGame() {
    if (S.screen !== 'game' || !S.game) return;
    const vv = window.visualViewport;
    const W = Math.round(vv ? vv.width : window.innerWidth);
    const H = Math.round(vv ? vv.height : window.innerHeight);
    const N = S.game.size;
    const land = W > H * 1.05;
    const GAP = 0.45, SLACK = 0.4;     // SLACK: 반올림·테두리 여유(u)
    const rowsOf = (c) => Math.ceil(N / c);
    let cols = N <= 6 ? N : Math.ceil(N / 2);
    let u, board, sideW;
    if (!land) {
      // 머리 2.8 + 안내 3.9 + 숫자 2.6×줄(남으면 더 커짐) + 도구 3.2 + 아래 줄 2.2 + 틈
      const K = 2.8 + 3.9 + rowsOf(cols) * 2.6 + (rowsOf(cols) - 1) * GAP + 3.2 + 2.2 + GAP * 7 + SLACK;
      u = clamp(W / 21, 12, 30);
      board = Math.min(W - 2 * GAP * u, H - K * u);
      if (board < W * 0.82) {           // 판이 작아지면 버튼을 조금 줄여 판을 키운다
        u = clamp((H - W * 0.82) / K, 10, u);
        board = Math.min(W - 2 * GAP * u, H - K * u);
      }
      sideW = W;
    } else {
      // 오른쪽 칸: 머리 2.8 + 안내(최소 3.4) + 숫자 2.8×줄 + 도구 3.2 + 아래 줄 2.2 + 틈
      const fit = (c) => {
        const K = 2.8 + 3.4 + rowsOf(c) * 2.8 + (rowsOf(c) - 1) * GAP + 3.2 + 2.2 + GAP * 6 + SLACK;
        const uu = clamp(Math.min(H / K, (W - ICON_W) / 34), 10, 30);   // 낮거나 좁은 가로 화면이면 버튼을 줄인다
        let bb = H - 2 * GAP * uu;
        const sideMin = Math.max(16 * uu, 230);   // 제목·버튼 이름이 잘리지 않을 만큼
        const room = W - ICON_W - 3 * GAP * uu - bb;
        if (room < sideMin) bb -= sideMin - room;
        return { u: uu, board: bb, side: W - ICON_W - 3 * GAP * uu - bb };
      };
      let f = fit(cols);
      // 오른쪽 칸이 좁아 숫자 버튼이 너무 가늘면 숫자판을 한 줄 더 늘려 버튼을 넓힌다
      if (N > 6 && (f.side - (cols - 1) * GAP * f.u) / cols < 2.4 * f.u) {
        const c2 = Math.ceil(N / 3), f2 = fit(c2);
        if (f2.board >= f.board * 0.85) { cols = c2; f = f2; }
      }
      u = f.u; board = f.board; sideW = f.side;
    }
    board = Math.floor(Math.max(board, 120));
    const el = $('#game');
    el.classList.toggle('land', land);
    el.classList.toggle('port', !land);
    el.style.setProperty('--u', u.toFixed(2) + 'px');
    el.style.setProperty('--board', board + 'px');
    $('#pad').style.setProperty('--cols', cols);
    el.classList.toggle('roomy', sideW > 22 * u);
  }
  let layoutRaf = 0;
  const relayout = () => { cancelAnimationFrame(layoutRaf); layoutRaf = requestAnimationFrame(layoutGame); };

  // ================= 전체화면 =================
  const docEl = document.documentElement;
  const fsSupported = !!(docEl.requestFullscreen || docEl.webkitRequestFullscreen);
  const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  const touchDevice = () => window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  function enterFull() {
    if (!fsSupported || isFull()) return;
    try {
      const r = (docEl.requestFullscreen || docEl.webkitRequestFullscreen).call(docEl, { navigationUI: 'hide' });
      if (r && r.catch) r.catch(() => {});      // 사용자 동작 없이 부르면 브라우저가 거절할 수 있다(무시)
    } catch (e) { /* 무시 */ }
  }
  function exitFull() {
    if (!isFull()) return;
    try {
      const r = (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      if (r && r.catch) r.catch(() => {});
    } catch (e) { /* 무시 */ }
  }
  function syncFullBtn() {
    const b = $('#btnFull');
    b.hidden = !fsSupported;
    b.classList.toggle('on', isFull());
    b.setAttribute('aria-label', isFull() ? '전체 화면 끄기' : '전체 화면');
    b.querySelector('.ic').textContent = isFull() ? '🗗' : '⛶';
  }

  function setTool(sel, icon, label) {
    const b = $(sel);
    b.querySelector('.ti').textContent = icon;
    b.querySelector('.tl').textContent = label;
  }

  // ================= 게임 방법 =================
  // 4×4 예시 판(상자 2×2). 0 = 연습판의 빈칸
  const G_SOL = [1, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 2, 1];
  const G_BLANK = [1, 6, 8, 11, 15];
  const G_RULE = { row: [4, 5, 6, 7], col: [2, 6, 10, 14], box: [10, 11, 14, 15] };
  const P = { values: [], sel: -1, cells: [], done: false };

  function miniBoard(el, values, cls) {
    el.style.setProperty('--n', 4);
    el.innerHTML = '';
    const cells = [];
    for (let i = 0; i < 16; i++) {
      const c = document.createElement('div');
      const r = Math.floor(i / 4), col = i % 4;
      c.className = 'cell' + (col === 1 ? ' bR' : '') + (r === 1 ? ' bB' : '') + (values[i] ? ' given' : '');
      if (cls && cls[i]) c.classList.add(cls[i]);
      c.textContent = values[i] ? String(values[i]) : '';
      el.appendChild(c);
      cells.push(c);
    }
    return cells;
  }
  function buildGuide() {
    const q = G_SOL.map((v, i) => (G_BLANK.includes(i) ? 0 : v));
    miniBoard($('#gDemoQ'), q);
    miniBoard($('#gDemoA'), G_SOL);
    for (const [id, key] of [['#gRuleRow', 'row'], ['#gRuleCol', 'col'], ['#gRuleBox', 'box']]) {
      const cls = {};
      G_RULE[key].forEach((i) => (cls[i] = 'rule-hl'));
      miniBoard($(id), G_SOL, cls);
    }
    const pad = $('#pPad');
    pad.innerHTML = '';
    for (let v = 1; v <= 4; v++) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'num'; b.dataset.v = v; b.textContent = v;
      pad.appendChild(b);
    }
    resetPractice();
  }
  function resetPractice() {
    P.values = G_SOL.map((v, i) => (G_BLANK.includes(i) ? 0 : v));
    P.sel = -1; P.done = false;
    P.cells = miniBoard($('#pBoard'), P.values);
    P.cells.forEach((c, i) => { c.dataset.i = i; if (!P.values[i]) c.classList.add('blank'); });
    practiceMsg('빈칸을 하나 골라 보세요.', '');
    renderPractice();
  }
  function renderPractice(bad) {
    const geo = E.geometry(4);
    const peers = P.sel >= 0 ? new Set(geo.peers[P.sel]) : new Set();
    P.cells.forEach((c, i) => {
      c.classList.toggle('sel', i === P.sel);
      c.classList.toggle('peer', peers.has(i));
      c.classList.toggle('wrong', !!bad && bad.includes(i));
      if (!c.classList.contains('given')) c.textContent = P.values[i] ? String(P.values[i]) : '';
    });
  }
  function practiceMsg(text, kind) {
    const m = $('#pMsg');
    m.textContent = text;
    m.className = 'p-msg' + (kind ? ' ' + kind : '');
  }
  function practiceInput(v) {
    if (P.done) return;
    const i = P.sel;
    if (i < 0 || !G_BLANK.includes(i)) { practiceMsg('먼저 빈칸을 눌러 주세요.', 'warn'); return; }
    if (P.values[i] === G_SOL[i]) { practiceMsg('이 칸은 벌써 맞혔어요! 다른 빈칸을 골라요.', ''); return; }
    if (v === G_SOL[i]) {
      P.values[i] = v;
      P.cells[i].classList.add('ok');
      const left = G_BLANK.filter((k) => P.values[k] !== G_SOL[k]).length;
      if (!left) {
        P.done = true; P.sel = -1;
        renderPractice();
        Fx.play('win'); Fx.wave(P.cells, (k) => (Math.floor(k / 4) + k % 4) * 60);
        practiceMsg('🎉 다 채웠어요! 약속 3가지를 모두 지켰어요. 이제 진짜 문제를 풀어 볼까요?', 'good');
        return;
      }
      renderPractice();
      Fx.play('good');
      practiceMsg(`딩동댕! ${E.iga(v)} 맞았어요 👏 빈칸이 ${left}개 남았어요.`, 'good');
      return;
    }
    // 어느 약속을 어겼는지 알려 준다
    const geo = E.geometry(4);
    const r = Math.floor(i / 4), c = i % 4;
    const row = [0, 1, 2, 3].map((k) => r * 4 + k), col = [0, 1, 2, 3].map((k) => k * 4 + c);
    const box = geo.units.find((u) => u.kind === 'box' && u.cells.includes(i)).cells;
    const hit = (cells) => cells.filter((k) => k !== i && P.values[k] === v);
    let msg, bad;
    if ((bad = hit(row)).length) msg = `앗! 이 가로줄에 ${E.iga(v)} 벌써 있어요.`;
    else if ((bad = hit(col)).length) msg = `앗! 이 세로줄에 ${E.iga(v)} 벌써 있어요.`;
    else if ((bad = hit(box)).length) msg = `앗! 이 굵은 선 상자에 ${E.iga(v)} 벌써 있어요.`;
    else { bad = []; msg = `${v}도 들어갈 것 같지만 정답이 아니에요. 다른 빈칸부터 채우고 다시 생각해 봐요.`; }
    renderPractice(bad);
    Fx.play('bad');
    practiceMsg(msg, 'warn');
  }
  function openGuide(pending) {
    if (S.screen !== 'guide') S.guideFrom = S.screen;
    S.guidePending = pending || null;
    if (!S.data.settings.seenGuide) { S.data.settings.seenGuide = true; persist(); }
    if (S.game && S.screen === 'game') saveGame();
    show('guide');
    $('#guideStart').textContent = S.guideFrom === 'game' && S.game ? '🎮 풀던 문제로 돌아가기' : '🎮 이제 문제 풀러 가기';
  }
  function closeGuide(start) {
    const pending = S.guidePending;
    S.guidePending = null;
    if (pending) { if (start) launch(pending.size, pending.diff, pending.forceNew); else show('home'); return; }
    if (S.guideFrom === 'game' && S.game) { show('game'); layoutGame(); render(); return; }
    if (start) { const sg = suggestedLevel() || { size: 2, diff: 'easy' }; launch(sg.size, sg.diff); return; }
    show(S.guideFrom === 'levels' ? 'levels' : 'home');
  }

  // ================= 입력 =================
  function change(list) {
    // list: [{i, v, n}] 바꿀 값. 되돌리기를 위해 이전 값을 함께 기록한다.
    const g = S.game;
    const rec = list.map((c) => ({ i: c.i, v: g.values[c.i], n: g.notes[c.i] }));
    let changed = false;
    for (const c of list) {
      if (g.values[c.i] !== c.v || g.notes[c.i] !== c.n) changed = true;
      g.values[c.i] = c.v; g.notes[c.i] = c.n;
    }
    if (!changed) return;
    g.touched = true;
    S.undo.push(rec);
    if (S.undo.length > 300) S.undo.shift();
    S.hint = null; S.flash = null;
    saveGame();
    render();
    checkWin();
  }

  /* 숫자를 넣은 뒤의 소리와 움직임. 줄을 다 채우면 그 줄이 통통 튄다.
   * "틀린 숫자 바로 표시"를 껐으면 맞고 틀림이 드러나지 않게 겹치는 숫자가 없는지만 본다. */
  function placed(i) {
    const g = S.game;
    if (g.done) return;                  // 완성하면 checkWin 이 축하한다
    const show = S.data.settings.showMistakes, v = g.values[i];
    if (show && v !== g.solution[i]) { Fx.play('bad'); Fx.shake(S.cells[i]); return; }
    const geo = E.geometry(g.size);
    const full = geo.unitsOf[i].map((ui) => geo.units[ui].cells).filter((cells) => (show
      ? cells.every((c) => g.values[c] === g.solution[c])
      : cells.every((c) => g.values[c]) && new Set(cells.map((c) => g.values[c])).size === g.size));
    if (!full.length) { Fx.play(show ? 'good' : 'tap'); return; }
    Fx.play('line');
    const cells = [...new Set(full.flat())], N = g.size;
    const far = (c) => Math.abs(Math.floor(c / N) - Math.floor(i / N)) + Math.abs(c % N - i % N);      // 넣은 칸에서 퍼져 나가게
    Fx.wave(cells.map((c) => S.cells[c]), (k) => far(cells[k]) * Math.min(45, 360 / N));
  }

  function input(v) {
    const g = S.game, i = S.sel;
    if (i < 0 || g.givens[i] || g.done) return;
    if (S.notesMode && !g.values[i]) {
      change([{ i, v: 0, n: g.notes[i] ^ (1 << (v - 1)) }]);
      Fx.play('note');
      return;
    }
    if (g.values[i] === v) { change([{ i, v: 0, n: g.notes[i] }]); Fx.play('erase'); return; }
    if (v !== g.solution[i]) g.mistakes = (g.mistakes || 0) + 1;      // 되돌리거나 지워도 줄지 않는다
    const list = [{ i, v, n: 0 }];
    // 같은 줄·상자 메모에서 이 숫자를 지워 준다
    const bit = 1 << (v - 1);
    for (const p of E.geometry(g.size).peers[i]) if (g.notes[p] & bit) list.push({ i: p, v: g.values[p], n: g.notes[p] & ~bit });
    change(list);
    placed(i);
  }
  function erase() {
    const g = S.game, i = S.sel;
    if (i < 0 || g.givens[i] || g.done) return;
    if (g.values[i] || g.notes[i]) Fx.play('erase');
    change([{ i, v: 0, n: 0 }]);
  }
  function undo() {
    const rec = S.game.done ? null : S.undo.pop();
    if (!rec) return;
    Fx.play('erase');
    const g = S.game;
    for (let k = rec.length - 1; k >= 0; k--) { g.values[rec[k].i] = rec[k].v; g.notes[rec[k].i] = rec[k].n; }
    S.hint = null;
    saveGame();
    render();
  }
  function moveSel(dr, dc) {
    const N = S.game.size;
    if (S.sel < 0) S.sel = 0;
    else {
      const r = (Math.floor(S.sel / N) + dr + N) % N, c = (S.sel % N + dc + N) % N;
      S.sel = r * N + c;
    }
    render();
  }

  // ================= 힌트 / 검사 =================
  function hint() {
    const g = S.game;
    const h = S.hint;
    if (h && h.level < 3) { h.level++; if (h.type !== 'error') S.sel = h.level >= 3 ? h.cell : S.sel; Fx.play('hint'); render(); return; }
    if (h && h.level >= 3) {
      if (h.type === 'error') { change(h.cells.map((i) => ({ i, v: 0, n: 0 }))); Fx.play('erase'); }
      else {
        S.sel = h.cell;
        const bit = 1 << (h.value - 1);
        const list = [{ i: h.cell, v: h.value, n: 0 }];
        for (const p of E.geometry(g.size).peers[h.cell]) if (g.notes[p] & bit) list.push({ i: p, v: g.values[p], n: g.notes[p] & ~bit });
        change(list);
        placed(h.cell);
      }
      return;
    }
    const found = E.findHint(g.values, g.solution, g.size);
    if (!found) return;
    found.level = 1;
    S.hint = found;
    g.touched = true;
    Fx.play('hint');
    g.hints++;
    saveGame();
    render();
  }
  let flashT;
  function check() {
    const g = S.game;
    const wrong = [];
    g.values.forEach((v, i) => { if (v && v !== g.solution[i]) wrong.push(i); });
    g.touched = true;
    g.checks++;
    Fx.play(wrong.length ? 'bad' : 'good');
    if (!wrong.length) { toast(E.word('지금까지 틀린 숫자가 없어요! 👍')); saveGame(); return; }
    S.flash = wrong;
    render();
    toast(`틀린 칸이 ${wrong.length}개 있어요`);
    clearTimeout(flashT);
    flashT = setTimeout(() => { if (S.game === g && S.flash === wrong) { S.flash = null; render(); } }, 2500);
    saveGame();
  }

  // ================= 완료 =================
  async function checkWin() {
    const g = S.game;
    for (let i = 0; i < g.values.length; i++) if (g.values[i] !== g.solution[i]) return;
    stopTimer();
    g.done = true;
    const stars = starsOf(g);
    const p = S.data.progress[g.key] || { cleared: 0, bestTime: null, stars: 0 };
    const newBest = p.bestTime == null || g.elapsed < p.bestTime;
    p.cleared++;
    if (newBest) p.bestTime = g.elapsed;
    p.stars = Math.max(p.stars, stars);
    p.lastAt = Date.now();
    S.data.progress[g.key] = p;
    delete S.data.saves[g.key];
    persist();
    logEvent('finish', g);
    S.cells.forEach((el) => el.classList.add('win'));
    Fx.play('win');
    if (Fx.canMove()) {                  // 판이 물결치는 것을 보여 준 다음 완성 창을 띄운다. 그동안은 누르지 못하게
      const N = g.size, box = $('#game');
      Fx.wave(S.cells, (k) => (Math.floor(k / N) + k % N) / (2 * N - 2) * 450);
      box.inert = true;
      await new Promise((r) => setTimeout(r, 950));
      box.inert = false;
    }
    const nx = nextLevel(g.size, g.diff);
    const canNext = nx && unlocked(nx.size, nx.diff);
    const btns = [];
    if (canNext) btns.push({ label: `다음 단계 (${nx.size}×${nx.size} ${DIFF_KO[nx.diff]})`, value: 'next', cls: 'primary' });
    btns.push({ label: '같은 단계 새 문제', value: 'again', cls: canNext ? '' : 'primary' });
    btns.push({ label: '단계 선택', value: 'levels', cls: 'ghost' });
    const pops = [];
    const answer = ask(stars === 3 ? '완벽해요! 🎉' : '완성했어요! 🎉',
      `<p class="stars${Fx.canMove() ? ' pop' : ''}" role="img" aria-label="별 ${stars}개">${[...starsText(stars)].map((s) => `<span>${s}</span>`).join('')}</p><p>${g.size}×${g.size} ${DIFF_KO[g.diff]} · 걸린 시간 ${fmtTime(g.elapsed)}${newBest ? ' (최고 기록!)' : ''} · 힌트 ${g.hints}번 · 틀림 ${g.mistakes || 0}번</p>` +
      '<p class="muted">힌트와 틀린 횟수를 합쳐 0번이면 별 3개, 2번까지는 별 2개예요.</p>', btns);
    if (Fx.canMove()) {
      Fx.confetti($('#dlg'), stars);
      for (let k = 1; k <= stars; k++) pops.push(setTimeout(() => Fx.play('star' + k), 150 + k * 250));      // style.css 의 별 등장 시간과 짝
    }
    const choice = await answer;
    pops.forEach(clearTimeout);
    Fx.stop();
    S.game = null;
    if (choice === 'next') await launch(nx.size, nx.diff);
    else if (choice === 'again') await launch(g.size, g.diff, true);
    else show(choice === 'levels' ? 'levels' : 'home');
    if (!S.game && S.screen === 'game') show('levels');      // "이어할까요?"에서 취소: 끝난 판에 남지 않게
  }

  // ================= 학생 추가 · 선생님 메뉴 =================
  const nameError = (v, self) => (!v ? '이름을 써 주세요.' : v !== self && S.profiles.includes(v) ? '이미 있는 이름이에요. 다른 이름을 써 주세요.' : '');
  async function addStudent() {
    const name = await askInput('새 학생', '학생 이름이나 번호를 써 주세요.', { ok: '추가', check: (v) => nameError(v) });
    if (!name) return;
    S.profiles.push(name);
    store(NS + '.profiles', S.profiles);
    if (S.screen === 'teacher') { renderProfiles(); renderTeacher(); toast(`${name} 학생을 추가했어요`); return; }
    selectProfile(name); renderProfiles(); show('home');
  }

  /* 잠금은 아이가 실수로 누르는 것을 막는 용도다. 기록과 비밀번호가 모두 이 브라우저에 있으므로 보안 장치는 아니다. */
  const PIN_KEY = NS + '.teacher';
  const pin = () => { const t = load(PIN_KEY, null); return t && /^\d{4}$/.test(t.pin) ? t.pin : ''; };
  async function passQuiz(lead) {
    const two = () => { let n; do n = 13 + E.randInt(37); while (n % 10 === 0); return n; };
    let a, b;
    const make = () => { a = two(); b = two(); return `${lead}<p class="quiz">${a} × ${b} = ?</p>`; };
    return (await askInput('🔒 선생님 확인', make(), { digits: 4, check: (v, setBody) => {
      if (Number(v) === a * b) return '';
      if (!v) return '답을 써 주세요.';
      setBody(make());                   // 찍어서 맞히지 못하게 문제를 바꾼다
      return '답이 달라요. 새 문제를 풀어 주세요.';
    } })) !== null;
  }
  async function openTeacher() {
    if (pin()) {
      const r = await askInput('🔒 선생님 메뉴', '비밀번호 4자리를 눌러 주세요.', { digits: 4, secret: true, extra: { label: '비밀번호를 잊었어요', value: false },
        check: (v) => (v === pin() ? '' : '비밀번호가 달라요.') });
      if (r === null) return;
      if (r === false) {
        if (!(await passQuiz('이 문제를 풀면 비밀번호를 지우고 들어가요. 학생 기록은 그대로예요.'))) return;
        remove(PIN_KEY);
        toast('비밀번호를 지웠어요. 새로 정해 주세요.');
      }
    } else if (!(await passQuiz('아이가 실수로 들어오지 않게 막아 두었어요. 계산기를 써도 괜찮아요.'))) return;
    show('teacher');
  }
  async function changePin() {
    const v = await askInput('비밀번호 정하기', '숫자 4자리를 정해 주세요. 은행이나 휴대폰에서 쓰는 비밀번호는 쓰지 마세요.', { ok: '저장', digits: 4, check: (x) => (/^\d{4}$/.test(x) ? '' : '숫자 4자리로 써 주세요.') });
    if (!v) return;
    toast(store(PIN_KEY, { pin: v }) ? '비밀번호를 저장했어요' : '⚠️ 저장하지 못했어요');
    renderTeacher();
  }
  function clearPin() { remove(PIN_KEY); renderTeacher(); toast('비밀번호를 없앴어요'); }

  function renderTeacher() {
    const has = !!pin();
    $('#pinState').textContent = has ? '비밀번호로 열도록 되어 있어요.' : '아직 비밀번호가 없어요. 들어올 때마다 곱셈 문제를 풀어야 해요.';
    $('#btnPin').textContent = has ? '비밀번호 바꾸기' : '비밀번호 정하기';
    $('#btnPinOff').hidden = !has;
    const list = $('#studentList');
    list.innerHTML = '';
    for (const name of S.profiles) {
      const d = name === S.profile ? S.data : readData(name);
      const done = Object.values(d.progress).filter((x) => x && x.cleared);
      const row = document.createElement('div');
      row.className = 'student';
      row.innerHTML = `<div class="st-main"><strong></strong><span class="muted">푼 단계 ${done.length}/${SIZES.length * DIFFS.length} · ★ ${done.reduce((n, x) => n + (x.stars || 0), 0)} · 풀던 문제 ${Object.keys(d.saves).length}</span></div>
        <label><input type="checkbox"> 모든 단계 열기</label>
        <div class="st-btns"><button type="button" class="ghost small" data-act="rename">이름 바꾸기</button><button type="button" class="ghost small danger" data-act="reset">기록 지우기</button><button type="button" class="ghost small danger" data-act="del">학생 지우기</button></div>`;
      row.querySelector('strong').textContent = name;
      for (const b of row.querySelectorAll('button')) b.setAttribute('aria-label', `${name} ${b.textContent}`);
      const box = row.querySelector('input');
      box.checked = d.settings.unlockAll;
      box.onchange = () => { d.settings.unlockAll = box.checked; store(dataKey(name), d); };
      row.querySelector('[data-act=rename]').onclick = () => renameStudent(name, d);
      row.querySelector('[data-act=reset]').onclick = () => resetStudent(name, d);
      const del = row.querySelector('[data-act=del]');
      del.disabled = S.profiles.length < 2;          // 적어도 한 명은 있어야 한다
      del.onclick = () => deleteStudent(name);
      list.appendChild(row);
    }
  }
  async function renameStudent(name, d) {
    const to = await askInput('이름 바꾸기', `<b>${escapeHtml(name)}</b> 학생의 새 이름을 써 주세요. 기록은 그대로 옮겨져요.`, { ok: '바꾸기', value: name, check: (v) => nameError(v, name) });
    if (!to || to === name) return;
    if (!store(dataKey(to), d)) { remove(dataKey(to)); toast('⚠️ 저장 공간이 모자라 바꾸지 못했어요'); return; }    // 새 이름으로 옮긴 것을 확인한 뒤 예전 것을 지운다
    S.profiles[S.profiles.indexOf(name)] = to;
    store(NS + '.profiles', S.profiles);
    if (S.profile === name) selectProfile(to);
    remove(dataKey(name));
    renderProfiles(); renderTeacher();
    toast('이름을 바꿨어요');
  }
  async function resetStudent(name, d) {
    const ok = await ask('기록 지우기', `<b>${escapeHtml(name)}</b> 학생의 별, 푼 단계, 풀던 문제를 모두 지울까요? 되돌릴 수 없어요. 설정은 그대로예요.`,
      [{ label: '취소', value: false, cls: 'ghost' }, { label: '기록 지우기', value: true, cls: 'danger' }]);
    if (!ok) return;
    d.saves = {}; d.progress = {};
    store(dataKey(name), d);
    renderTeacher(); toast('기록을 지웠어요');
  }
  async function deleteStudent(name) {
    const ok = await ask('학생 지우기', `<b>${escapeHtml(name)}</b> 학생과 모든 기록을 지울까요? 되돌릴 수 없어요.`,
      [{ label: '취소', value: false, cls: 'ghost' }, { label: '학생 지우기', value: true, cls: 'danger' }]);
    if (!ok || S.profiles.length < 2) return;
    S.profiles = S.profiles.filter((x) => x !== name);
    store(NS + '.profiles', S.profiles);
    remove(dataKey(name));
    if (S.profile === name) selectProfile(S.profiles[0]);
    renderProfiles(); renderTeacher();
    toast('학생을 지웠어요');
  }

  // ================= 인쇄용 문제지 =================
  const Pr = window.SudokuPrint;
  const PO = { size: 4, diff: 'easy', theme: 'num', per: 4, sheets: 1, cut: true, answers: true };
  let printTitle = '';
  function openPrint() {
    PO.theme = S.data.settings.theme;
    $('#prSize').innerHTML = SIZES.map((n) => `<option value="${n}">${n}×${n} (${tier(n)})</option>`).join('');
    $('#prSheets').innerHTML = Array.from({ length: 10 }, (_, k) => `<option value="${k + 1}">${k + 1}장</option>`).join('');
    clearSheets();
    show('print');
    syncPrint();
  }
  function clearSheets() { $('#sheets').innerHTML = ''; $('#printBar').hidden = true; printTitle = ''; }
  /* 고른 값에 맞춰 선택지를 정리한다: 7×7부터는 그림 없음, 칸이 너무 작아지는 문제 수는 막음 */
  function syncPrint() {
    if (PO.size > E.PICTURE_MAX) PO.theme = 'num';
    if (!Pr.fits(PO.size, PO.per)) PO.per = Pr.PER.filter((n) => Pr.fits(PO.size, n)).pop();
    $('#prSize').value = PO.size;
    $('#prSheets').value = PO.sheets;
    const mark = (sel, key, off) => { for (const b of document.querySelectorAll(sel + ' button')) { b.setAttribute('aria-pressed', String(b.dataset.v === String(PO[key]))); b.disabled = !!off && off(b.dataset.v); } };
    mark('#prDiff', 'diff');
    mark('#prTheme', 'theme', (v) => v !== 'num' && PO.size > E.PICTURE_MAX);
    mark('#prPer', 'per', (v) => !Pr.fits(PO.size, +v));
    $('#prCutRow').hidden = PO.theme === 'num';
    $('#prCut').checked = PO.cut;
    $('#prAns').checked = PO.answers;
  }
  async function makeSheets() {
    if (S.busy) return;
    S.busy = true;
    clearSheets();
    const o = Object.assign({}, PO), total = o.per * o.sheets, list = new Array(total), seen = new Set();
    const label = $('#loading p'), was = label.textContent;
    $('#loading').hidden = false;
    let next = 0, done = 0;
    const work = async () => {
      while (next < total) {
        const k = next++;
        let p;
        for (let t = 0; t < 12; t++) {                 // 한 묶음 안에 똑같은 문제가 없게(2×2처럼 가짓수가 적으면 어쩔 수 없다)
          p = await makePuzzle(o.size, o.diff);
          if (!seen.has(p.givens.join())) break;
        }
        seen.add(p.givens.join());
        list[k] = p;
        label.textContent = `문제를 만드는 중… ${++done}/${total}`;
      }
    };
    try {
      await Promise.all([work(), work(), work()]);
      if (S.screen !== 'print') return;
      const code = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[E.randInt(32)]).join('');
      const pages = Pr.build($('#sheets'), Object.assign(o, { diffName: DIFF_KO[o.diff], code }), list);
      printTitle = `스도쿠 ${o.size}×${o.size} ${DIFF_KO[o.diff]} ${code}`;
      $('#printInfo').textContent = `A4 ${pages}쪽 · 문제 ${total}개`;
      $('#printBar').hidden = false;
      fitSheets();
      $('#printBar').scrollIntoView({ block: 'start' });
    } finally {
      applyTheme();
      $('#loading').hidden = true; label.textContent = was;
      S.busy = false;
    }
  }
  function fitSheets() { const w = $('#sheets').clientWidth; if (w) $('#sheets').style.setProperty('--mm', Math.min(w, 700) / 210 + 'px'); }
  function printSheets() {
    if (typeof window.print !== 'function') { toast('브라우저 메뉴에서 "인쇄"를 골라 주세요.'); return; }
    try { if (window.aieduLog) window.aieduLog('use', 'print'); } catch (e) { /* 기록 실패는 무시 */ }
    window.print();
  }

  // ================= 이벤트 연결 =================
  function exitGame() {
    if (S.game && S.game.touched) toast(saveGame() ? '저장했어요. 다음에 이어서 풀 수 있어요.' : '⚠️ 저장하지 못했어요. 창을 닫으면 사라져요.');
    stopTimer();
    S.game = null;
    show('home');
  }

  function bind() {
    $('#homeBtn').onclick = () => (S.game ? exitGame() : show('home'));
    document.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => show(b.dataset.go)));
    $('#startPick').onclick = () => show('levels');
    $('#openGuide').onclick = () => openGuide();
    $('#gameGuide').onclick = () => openGuide();
    $('#guideBack').onclick = () => closeGuide(false);
    $('#guideStart').onclick = () => closeGuide(true);
    $('#pReset').onclick = resetPractice;
    $('#pBoard').addEventListener('click', (e) => {
      const c = e.target.closest('.cell');
      if (!c || P.done) return;
      const i = +c.dataset.i;
      P.sel = i;
      renderPractice();
      if (!G_BLANK.includes(i)) practiceMsg('이 칸은 처음부터 있던 숫자예요. 빈칸을 골라 주세요.', '');
      else if (P.values[i]) practiceMsg('이 칸은 벌써 맞혔어요!', 'good');
      else practiceMsg('좋아요! 이제 아래에서 숫자를 골라요. 가로줄·세로줄·상자에 없는 숫자는 뭘까요?', '');
    });
    $('#pPad').addEventListener('click', (e) => {
      const b = e.target.closest('.num');
      if (b) practiceInput(+b.dataset.v);
    });
    $('#startFirst').onclick = () => launch(2, 'easy');
    $('#startNext').onclick = () => { const s = suggestedLevel(); if (s) launch(s.size, s.diff); };
    $('#optMistakes').onchange = (e) => { S.data.settings.showMistakes = e.target.checked; persist(); };
    $('#optCands').onchange = (e) => { S.data.settings.autoCands = e.target.checked; persist(); };
    $('#optFull').onchange = (e) => { S.data.settings.fullscreen = e.target.checked; persist(); };
    $('#themeRow').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      S.data.settings.theme = b.dataset.theme;
      persist(); renderHome(); Fx.play('good');
    });
    const setSound = (on) => { S.data.settings.sound = on; persist(); syncFx(); Fx.play('good'); };
    $('#optSound').onchange = (e) => setSound(e.target.checked);
    $('#btnSound').onclick = () => { setSound(!S.data.settings.sound); toast(S.data.settings.sound ? '효과음을 켰어요' : '효과음을 껐어요'); };
    $('#optMotion').onchange = (e) => { S.data.settings.motion = e.target.checked; persist(); syncFx(); };
    $('#btnFull').onclick = () => (isFull() ? exitFull() : enterFull());
    for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => { syncFullBtn(); relayout(); });
    window.addEventListener('resize', relayout);
    window.addEventListener('orientationchange', relayout);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', relayout);
    $('#openPrint').onclick = openPrint;
    $('#prSize').onchange = (e) => { PO.size = +e.target.value; PO.per = PO.size <= 6 ? 4 : 2; clearSheets(); syncPrint(); };
    $('#prSheets').onchange = (e) => { PO.sheets = +e.target.value; clearSheets(); };
    for (const [id, key] of [['#prDiff', 'diff'], ['#prTheme', 'theme'], ['#prPer', 'per']]) $(id).addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      PO[key] = key === 'per' ? +b.dataset.v : b.dataset.v;
      clearSheets(); syncPrint();
    });
    $('#prCut').onchange = (e) => { PO.cut = e.target.checked; clearSheets(); };
    $('#prAns').onchange = (e) => { PO.answers = e.target.checked; clearSheets(); };
    $('#prMake').onclick = makeSheets;
    $('#prPrint').onclick = printSheets;
    window.addEventListener('resize', () => { if (S.screen === 'print') fitSheets(); });
    // PDF 로 저장할 때 파일 이름이 되도록 인쇄하는 동안만 문서 제목을 바꾼다
    const docTitle = document.title;
    window.addEventListener('beforeprint', () => { if (S.screen === 'print' && printTitle) document.title = printTitle; });
    window.addEventListener('afterprint', () => { document.title = docTitle; });
    $('#openTeacher').onclick = openTeacher;
    $('#teacherAdd').onclick = addStudent;
    $('#btnPin').onclick = changePin;
    $('#btnPinOff').onclick = clearPin;
    $('#profileSel').onchange = (e) => { if (S.game) exitGame(); selectProfile(e.target.value); renderProfiles(); show('home'); };
    $('#addProfile').onclick = addStudent;

    $('#board').addEventListener('click', (e) => {
      const c = e.target.closest('.cell');
      if (!c) return;
      S.sel = +c.dataset.i;
      render();
    });
    $('#pad').addEventListener('click', (e) => {
      const b = e.target.closest('.num');
      if (b) input(+b.dataset.v);
    });
    $('#btnNotes').onclick = () => { S.notesMode = !S.notesMode; render(); };
    $('#btnErase').onclick = erase;
    $('#btnUndo').onclick = undo;
    $('#btnHint').onclick = hint;
    $('#btnCheck').onclick = check;
    $('#btnSave').onclick = () => { S.game.touched = true; toast(saveGame() ? '저장했어요' : '⚠️ 저장하지 못했어요. 저장 공간을 확인해 주세요.'); };
    $('#exitGame').onclick = exitGame;
    $('#btnRestart').onclick = async () => {
      const ok = await ask('이 문제 처음부터', E.word('지금까지 쓴 숫자와 메모, 시간이 지워지고 같은 문제를 처음부터 풀어요.'),
        [{ label: '취소', value: false, cls: 'ghost' }, { label: '처음부터', value: true, cls: 'primary' }]);
      if (ok) startGame(Object.assign(resetGame(S.game), { touched: true }));     // 지우겠다고 확인했으므로 바로 저장
    };
    $('#btnNew').onclick = async () => {
      const g = S.game;
      const ok = await ask('새 문제', '지금 문제는 버리고 같은 단계의 새 문제를 섞어요.',
        [{ label: '취소', value: false, cls: 'ghost' }, { label: '새 문제', value: true, cls: 'primary' }]);
      if (ok) { delete S.data.saves[g.key]; S.game.touched = false; persist(); launch(g.size, g.diff, true); }
    };

    document.addEventListener('keydown', (e) => {
      if (!S.game || S.game.done || $('#game').hidden || $('#dlg').open) return;
      const k = e.key;
      const N = S.game.size;
      if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      let v = 0;
      if (/^[1-9]$/.test(k)) v = +k;
      else if (/^[a-gA-G]$/.test(k)) v = 10 + 'abcdefg'.indexOf(k.toLowerCase());   // 10~16 = A~G
      if (v) { if (v <= N) { input(v); e.preventDefault(); } return; }
      const mv = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[k];
      if (mv) { e.preventDefault(); moveSel(mv[0], mv[1]); return; }
      if (k === 'Backspace' || k === 'Delete' || k === '0') { e.preventDefault(); erase(); return; }
      if (k === 'n' || k === 'N') { S.notesMode = !S.notesMode; render(); }
    });
    // 탭을 닫거나 숨길 때 저장
    const flush = () => { if (S.game) saveGame(); };
    document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
    window.addEventListener('pagehide', flush);
  }
  /* AIEDU 익명 이용 기록: 이벤트 종류와 "크기-난이도" 태그만 보낸다(학생 이름·입력 숫자는 보내지 않음) */
  function logEvent(type, g) {
    try { if (window.aieduLog) window.aieduLog(type, g.size + '-' + g.diff); } catch (e) { /* 기록 실패는 무시 */ }
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // ================= 시작 =================
  loadProfiles();
  renderProfiles();
  bind();
  buildGuide();
  syncFullBtn();
  if (location.hash === '#guide') { S.data.settings.seenGuide = true; persist(); show('guide'); } else show('home');
})();
