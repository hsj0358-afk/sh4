/* 빌드업 시뮬레이터 — 양손 조작 (갤럭시 Z 폴드7 기준). 조작 방식은 이것 하나다
 *
 * 화면 아래 좌우의 둥근 패드와 그 바깥의 발 버튼. 왼손 엄지는 왼쪽 일만, 오른손 엄지는 오른쪽 일만 한다.
 *   패드 끌기 = 그쪽 반원 안에서 이동 (0.11초 넘게 누르고 끌 때부터. 두 패드를 함께 끌면 방향이 더해진다)
 *   패드 쓸기 = 그쪽 어깨 너머 확인 (0.23초 안에 42px 넘게. 위로 쓸면 고개만 든다) · 패드 톡 = 몸을 그쪽으로 45도 (0.21초 · 12px 안)
 *   패드 바로 아래 [받기] 톡 = 그 발로 받고 몸도 그쪽으로 연다 (끌면 이동). 한 번 더 톡 = 그쪽으로 45도 더, 0.45초 넘게 누르기 = 취소. 공을 가진 동안에는 그 자리가 돌기다
 *   [공 줘!] = 동료에게 공을 다시 달라고 부르기. 동료가 공을 가진 동안에만 보인다
 *   숏·롱 = 누르고, 줄 쪽으로 밀고(4mm), 뗀다. 위 = 내 몸의 정면이고 밀지 않으면 정면의 동료, 아래로 밀었다 떼면 취소. 누르는 시간은 뜻이 없다
 *            공이 오기 전에 누르면 논스톱, [받기]를 누른 뒤면 받자마자
 * 컴퓨터에서는 같은 일을 자판으로 하고, 화면의 패드와 버튼을 마우스로 눌러도 된다.
 *
 * h: 손짓이 뜻하는 일 { playing, turn, glance, headUp, canTrap, lit, drop, call, press, release, aim, slide, cancel } — main.js 가 넘겨준다 */
(function (root) {
  'use strict';
  const BU = root.BU, { hyp } = BU, DEAD = 0.16, LONG = 450, PUSH = 24;       // DEAD: 패드의 이 안쪽은 멈춤 · LONG: 받기를 이만큼(ms) 누르고 있으면 취소 · PUSH: 패스를 누른 채 이만큼(px) 밀면 방향

  /* 터치가 주 입력인 기기인가. 삼성 기기는 펜 때문에 any-pointer:fine 을 참으로 알리기도 해서 그것으로 가르지 않는다. */
  BU.likelyTouch = () => matchMedia('(pointer:coarse)').matches || (navigator.maxTouchPoints > 1 && /Android|iPhone|iPad|Mobile/.test(navigator.userAgent));

  BU.Touch = function (h) {
    const S = { pads: {} }, free = [], btn = (foot, act) => document.querySelector(`#hands button[data-foot=${foot}][data-act=${act}]`);

    /* ---------------------------------------------- 패드 둘. 아래쪽은 받기 */
    document.querySelectorAll('#hands .pad').forEach(z => {
      const side = z.dataset.side, dir = side === 'L' ? -1 : 1, ring = z.querySelector('.ring'), kn = ring.firstElementChild, P = S.pads[side] = { on: false, x: 0, y: 0, t0: 0, low: false, done: false }, rb = btn(side, 'trap'); let pid = null, ox = 0, oy = 0, x0 = 0, y0 = 0, R = 60;
      const off = () => { pid = null; P.on = P.low = false; P.x = P.y = 0; ring.classList.remove('on', 'run'); rb.classList.remove('down'); kn.style.transform = ''; }; free.push(off);
      /* 원 밖 아래쪽이면 받기 자리. 단추보다 조금 넓게 잡아, 보지 않고 눌러도 빗나가지 않게 한다 */
      const under = e => { const q = ring.getBoundingClientRect(), b = rb.getBoundingClientRect(); return h.canTrap() && e.clientY > b.top - 8 && hyp(e.clientX - q.left - R, e.clientY - q.top - R) > R; };
      const mv = e => {
        let dx = e.clientX - ox, dy = e.clientY - oy; const l = hyp(dx, dy); if (l > R * 1.25) { const k = (l - R * 1.25) / l; ox += dx * k; oy += dy * k; dx -= dx * k; dy -= dy * k; }       // 엄지가 멀리 가면 기준점이 따라온다
        const x = dir * Math.max(0, dir * dx), n = Math.max(1, hyp(x, dy) / R); P.x = x / R / n; P.y = -dy / R / n;       // 그쪽 반원만: 반대쪽으로 끈 만큼은 버린다
        kn.style.transform = `translate(${P.x * R * 0.72}px,${-P.y * R * 0.72}px)`; ring.classList.toggle('run', hyp(P.x, P.y) > DEAD);
      };
      z.addEventListener('pointerdown', e => { e.preventDefault(); if (pid != null || !h.playing()) return; pid = e.pointerId; z.setPointerCapture(pid); R = ring.offsetWidth / 2; ox = x0 = e.clientX; oy = y0 = e.clientY; P.t0 = performance.now(); P.on = true; P.done = false; P.low = under(e); (P.low ? rb : ring).classList.add(P.low ? 'down' : 'on'); });
      z.addEventListener('pointermove', e => { if (e.pointerId !== pid) return; if (P.low) { if (P.done || hyp(e.clientX - x0, e.clientY - y0) < 14) return; P.low = false; rb.classList.remove('down'); ring.classList.add('on'); } mv(e); });
      for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) z.addEventListener(n, e => {
        if (e.pointerId !== pid) return; const ms = performance.now() - P.t0, dx = e.clientX - x0, dy = e.clientY - y0, d = hyp(dx, dy), low = P.low; off(); if (n !== 'pointerup') return; if (low) { if (!P.done) h.press(side, 'trap'); return; }
        if (ms < 210 && d < 12) h.turn(dir); else if (ms < 230 && d > 42) { if (-dy > Math.abs(dx) * 1.3) h.headUp(); else h.glance(dir); }
      });
      z.addEventListener('contextmenu', e => e.preventDefault());
    });

    /* ---------------------------------------------- 발 버튼 넷 */
    document.querySelectorAll('#hands .keys button').forEach(b => {
      const foot = b.dataset.foot, act = b.dataset.act; let bid = null, x0 = 0, y0 = 0, way = false; const off = () => { bid = null; b.classList.remove('down'); }; free.push(off);
      b.addEventListener('pointerdown', e => { e.preventDefault(); if (bid != null || !h.playing()) return; bid = e.pointerId; b.setPointerCapture(bid); x0 = e.clientX; y0 = e.clientY; way = false; b.classList.add('down'); h.press(foot, act); });
      b.addEventListener('pointermove', e => { if (e.pointerId !== bid) return; const dx = e.clientX - x0, dy = e.clientY - y0, r = hyp(dx, dy); if (r > (way ? PUSH * 0.6 : PUSH)) { way = true; h.aim(foot, act, Math.atan2(dx, -dy), Math.abs(dy)); } else if (way) { way = false; h.aim(foot, act, null, 0); } });
      for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, e => { if (e.pointerId !== bid) return; off(); h.release(foot, act, n !== 'pointerup'); });
      b.addEventListener('contextmenu', e => e.preventDefault());
    });

    /* ---------------------------------------------- 공 달라고 부르기: 두 패드 사이 위. 어느 엄지로든 톡 */
    { const b = document.getElementById('ask'); b.addEventListener('pointerdown', e => { e.preventDefault(); if (h.playing()) h.call(); }); b.addEventListener('contextmenu', e => e.preventDefault()); }

    /* ---------------------------------------------- 자판: 같은 손짓을 글쇠로. U·J·N 과 I·K·M 은 화면의 왼쪽·오른쪽 세로줄과 같은 순서다 */
    const GO = { KeyW: [0, 1], KeyS: [0, -1], KeyA: [-1, 0], KeyD: [1, 0] }, FEET = { KeyU: ['L', 'long'], KeyJ: ['L', 'short'], KeyN: ['L', 'trap'], KeyI: ['R', 'long'], KeyK: ['R', 'short'], KeyM: ['R', 'trap'] }, held = new Set(), recv = { L: null, R: null };       // recv: 받기 글쇠를 누른 때. 화면의 버튼처럼 떼는 순간에 뜻이 정해진다
    const ONCE = { KeyQ: () => h.turn(-1), KeyE: () => h.turn(1), KeyZ: () => h.glance(-1), KeyC: () => h.glance(1), ArrowUp: () => h.headUp(), ArrowLeft: () => h.slide(-1), ArrowRight: () => h.slide(1), ArrowDown: () => h.cancel(true), Space: () => h.call() };
    const lift = c => { held.delete(c); const f = FEET[c]; if (f) btn(...f).classList.remove('down'); return f; }; free.push(() => { held.forEach(lift); recv.L = recv.R = null; });
    addEventListener('keydown', e => {
      const c = e.code, f = FEET[c]; if (!h.playing() || e.ctrlKey || e.metaKey || e.altKey || !(f || GO[c] || ONCE[c])) return; e.preventDefault(); if (e.repeat || held.has(c)) return; held.add(c);
      if (ONCE[c]) ONCE[c](); else if (f && f[1] === 'trap') { if (h.canTrap()) { btn(...f).classList.add('down'); recv[f[0]] = { t0: performance.now(), done: false }; } } else if (f) { btn(...f).classList.add('down'); h.press(...f); }
    });
    addEventListener('keyup', e => { if (!held.has(e.code)) return; const f = lift(e.code); if (e.code === 'ArrowDown') h.cancel(false); else if (f && f[1] === 'trap') { const q = recv[f[0]]; recv[f[0]] = null; if (q && !q.done && h.playing()) h.press(...f); } else if (f) h.release(f[0], f[1], held.has('ArrowDown')); });

    /* 두 패드(와 자판)를 더한 이동. 쓸기와 톡이 이동으로 새지 않게 0.11초 뒤부터 */
    S.move = () => { let x = 0, y = 0; const t = performance.now(), long = (q, f) => { if (q && !q.done && t - q.t0 > LONG && h.lit(f)) { q.done = true; h.drop(); } }; for (const k in S.pads) { const P = S.pads[k]; if (P.low) long(P, k); long(recv[k], k); if (P.on && t - P.t0 > 110 && hyp(P.x, P.y) > DEAD) { x += P.x; y += P.y; } } for (const c in GO) if (held.has(c)) { x += GO[c][0]; y += GO[c][1]; } const r = hyp(x, y), n = Math.max(1, r); return { x: x / n, y: y / n, r: Math.min(1, r) }; };
    S.reset = () => free.forEach(f => f());
    return S;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
