/* 효과음과 축하 애니메이션.
 * 소리는 파일 없이 Web Audio 로 만든다(외부 요청 없음, 오프라인에서도 동작).
 * 움직임은 설정을 끄거나 기기의 "동작 줄이기"가 켜져 있으면 나오지 않는다. */
(function (root) {
  'use strict';
  const opt = { sound: true, motion: true };
  const calm = () => !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const canMove = () => opt.motion && !calm();

  // ---------- 효과음 ----------
  // [주파수(Hz), 시작(초), 길이(초), 크기, 파형]
  const C5 = 523, D5 = 587, E5 = 659, G5 = 784, A5 = 880, C6 = 1047, E6 = 1319, G6 = 1568;
  const SOUNDS = {
    tap: [[E5, 0, 0.09, 0.5]],                                        // 숫자 넣기(맞고 틀림을 알려 주지 않는 소리)
    good: [[E5, 0, 0.09, 0.6], [A5, 0.07, 0.14, 0.6]],                // 맞음
    bad: [[233, 0, 0.13, 0.5, 'triangle'], [196, 0.11, 0.2, 0.5, 'triangle']],   // 틀림(놀라지 않게 낮고 부드럽게)
    note: [[C6, 0, 0.05, 0.3]],                                       // 메모
    erase: [[D5, 0, 0.06, 0.35], [392, 0.05, 0.08, 0.35]],            // 지우기·되돌리기
    hint: [[G5, 0, 0.1, 0.4], [C6, 0.09, 0.1, 0.4], [E6, 0.18, 0.16, 0.35]],
    line: [[C5, 0, 0.1, 0.55], [E5, 0.07, 0.1, 0.55], [G5, 0.14, 0.1, 0.55], [C6, 0.21, 0.2, 0.55]],   // 한 줄 완성
    win: [[C5, 0, 0.14, 0.6], [C5, 0.15, 0.1, 0.6], [E5, 0.27, 0.14, 0.6], [G5, 0.4, 0.14, 0.6], [C6, 0.55, 0.5, 0.65], [E5, 0.55, 0.5, 0.35], [G5, 0.55, 0.5, 0.35]],
    star1: [[C6, 0, 0.22, 0.5]],
    star2: [[E6, 0, 0.22, 0.5]],
    star3: [[G6, 0, 0.35, 0.5], [C6, 0, 0.35, 0.3]],
  };
  let ctx = null, master = null;
  function schedule(notes) {
    const t0 = ctx.currentTime + 0.01;
    for (const [f, at, dur, vol, type] of notes) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + at);
      g.gain.exponentialRampToValueAtTime(vol, t0 + at + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
      o.connect(g); g.connect(master);
      o.start(t0 + at); o.stop(t0 + at + dur + 0.02);
    }
  }
  function play(name) {
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!opt.sound || !AC || !SOUNDS[name]) return;
    try {
      if (!ctx) { ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.3; master.connect(ctx.destination); }
      if (ctx.state === 'running') { schedule(SOUNDS[name]); return; }
      // 처음 누를 때나 다른 앱에 다녀온 뒤: 깨운 다음 낸다(너무 늦게 깨어나면 버린다)
      const asked = Date.now();
      ctx.resume().then(() => { if (opt.sound && Date.now() - asked < 400) schedule(SOUNDS[name]); }).catch(() => {});
    } catch (e) { /* 소리가 안 나도 게임은 그대로 */ }
  }

  // ---------- 칸 움직임 ----------
  /* 칸들이 차례로 통통 튄다. delayOf(k): k번째 칸이 기다리는 시간(ms) */
  function wave(cells, delayOf) {
    if (!canMove()) return;
    cells.forEach((el, k) => {
      const v = el.firstElementChild;
      if (!v || !v.animate) return;
      v.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.4)', offset: 0.35 }, { transform: 'scale(1)' }], { duration: 480, delay: delayOf(k), easing: 'ease-out' });
    });
  }
  function shake(el) {
    if (!canMove() || !el || !el.animate) return;
    const v = el.firstElementChild || el;
    v.animate([0, -14, 12, -8, 5, 0].map((x) => ({ transform: `translateX(${x}%)` })), { duration: 320, easing: 'ease-out' });
  }

  // ---------- 색종이 ----------
  let conf = null;
  function stop() {
    if (!conf) return;
    cancelAnimationFrame(conf.raf);
    conf.canvas.remove();
    conf = null;
  }
  /* host(대화상자) 안에 화면 전체 크기의 투명한 판을 얹고 색종이를 뿌린다. 누르기를 막지 않는다. */
  function confetti(host, stars) {
    stop();
    if (!canMove()) return;
    const canvas = document.createElement('canvas');
    canvas.className = 'confetti';
    canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(canvas);
    const c = canvas.getContext('2d');
    if (!c) { canvas.remove(); return; }
    const W = root.innerWidth, H = root.innerHeight, dpr = Math.min(2, root.devicePixelRatio || 1);
    canvas.width = W * dpr; canvas.height = H * dpr;
    c.scale(dpr, dpr);
    const colors = ['#ff7aa8', '#ffd166', '#5cc8ff', '#7bd88f', '#b79cff', '#ff9f5a'];
    const rnd = (a, b) => a + Math.random() * (b - a);
    const size = Math.max(7, Math.min(W, H) / 48);
    const bits = Array.from({ length: 40 + stars * 30 }, (_, k) => {
      const left = k % 2 === 0;                           // 양쪽 아래에서 가운데 위로 쏘아 올린다
      return { x: left ? -10 : W + 10, y: H * rnd(0.55, 0.8), vx: (left ? 1 : -1) * W * rnd(0.15, 0.75), vy: -H * rnd(0.6, 1.25),
        s: size * rnd(0.7, 1.3), a: rnd(0, 6.28), va: rnd(-9, 9), color: colors[k % colors.length], round: k % 3 === 0, wait: rnd(0, 0.35) };
    });
    const LIFE = 3.2;
    let t0 = 0, last = 0;
    const me = { canvas, raf: 0 };
    conf = me;
    const frame = (now) => {
      if (conf !== me) return;
      if (!t0) { t0 = last = now; }
      const t = (now - t0) / 1000, dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (t > LIFE) { stop(); return; }
      c.clearRect(0, 0, W, H);
      c.globalAlpha = Math.min(1, (LIFE - t) / 0.6);
      for (const b of bits) {
        if (t < b.wait) continue;
        b.vy += H * 1.5 * dt; b.vx *= 1 - 0.9 * dt;
        b.vy = Math.min(b.vy, H * 0.45);                  // 종이처럼 천천히 떨어지게
        b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.va * dt;
        c.save();
        c.translate(b.x, b.y); c.rotate(b.a); c.scale(1, Math.cos(b.a * 1.7));
        c.fillStyle = b.color;
        if (b.round) { c.beginPath(); c.arc(0, 0, b.s * 0.5, 0, 6.29); c.fill(); } else c.fillRect(-b.s * 0.5, -b.s * 0.3, b.s, b.s * 0.6);
        c.restore();
      }
      me.raf = requestAnimationFrame(frame);
    };
    me.raf = requestAnimationFrame(frame);
  }

  root.SudokuFx = { opt, canMove, play, wave, shake, confetti, stop };
})(window);
