/* 빌드업 시뮬레이터 — 양손 조작 (갤럭시 Z 폴드7 기준). 조작 방식은 이것 하나다
 *
 * 왼손 엄지는 이동, 오른손 엄지는 공. 그래서 움직이면서 패스를 누를 수 있다. 사용자가 그린 배치다.
 *   왼쪽 원    끌기 = 이동 (0.11초 넘게 누르고 끌 때부터) · 휙 쓸기 = 그쪽 어깨 너머 확인 (0.23초 안에 42px 넘게. 위로 쓸면 고개만 든다)
 *              원의 왼쪽·오른쪽 톡 = 몸을 그쪽으로 45도 (0.21초 · 12px 안)
 *   오른쪽 단추 다섯. 왼쪽 열은 왼발, 오른쪽 열은 오른발이고 위에서부터 터치 · 숏패스 · 롱패스(주발)다
 *     터치     = 그 발로 받고 몸도 그쪽으로 연다. 불이 켜진 것을 한 번 더 = 그쪽으로 45도 더, 0.45초 넘게 누르기 = 취소. 공을 가진 동안에는 돌기,
 *                뺏긴 뒤에는 그 발 뻗기, 코너킥에서는 그 발로 차기(누르고 → 밀고 → 떼기)나 헤더·슛
 *     숏·롱    = 누르고, 줄 쪽으로 밀고(4mm), 뗀다. 위 = 내 몸의 정면이고 밀지 않으면 정면의 동료, 아래로 밀었다 떼면 취소. 누르는 시간은 뜻이 없다
 *                공이 오기 전에 누르면 논스톱, 터치를 누른 뒤면 받자마자
 *     빈 곳    = 단추에서 6mm 안이면 가장 가까운 단추. 그보다 멀면 원과 같은 쓸기(움직이는 중에 어깨 너머를 볼 때)
 *   [공 줘!] = 동료에게 공을 다시 달라고 부르기. 동료가 공을 가진 동안에만 보인다
 * 컴퓨터에서는 같은 일을 자판으로 하고, 화면의 원과 단추를 마우스로 눌러도 된다.
 *
 * h: 손짓이 뜻하는 일 { playing, turn, glance, headUp, kicks, lit, drop, call, press, release, aim, slide, cancel } — main.js 가 넘겨준다 */
(function (root) {
  'use strict';
  const BU = root.BU, { hyp } = BU, DEAD = 0.16, LONG = 450, PUSH = 24;       // DEAD: 원의 이 안쪽은 멈춤 · LONG: 터치를 이만큼(ms) 누르고 있으면 취소 · PUSH: 패스를 누른 채 이만큼(px) 밀면 방향

  /* 터치가 주 입력인 기기인가. 삼성 기기는 펜 때문에 any-pointer:fine 을 참으로 알리기도 해서 그것으로 가르지 않는다. */
  BU.likelyTouch = () => matchMedia('(pointer:coarse)').matches || (navigator.maxTouchPoints > 1 && /Android|iPhone|iPad|Mobile/.test(navigator.userAgent));

  BU.Touch = function (h) {
    const S = {}, free = [], now = () => performance.now(), pad = document.querySelector('#hands .pad'), keys = document.querySelector('#hands .keys'), KEYS = [...keys.querySelectorAll('button')];
    const btn = (foot, act) => KEYS.find(b => b.dataset.act === act && (act === 'long' || b.dataset.foot === foot));       // 롱패스는 주발 하나뿐이다
    const off3 = ['pointerup', 'pointercancel', 'lostpointercapture'];
    /* 짧게 휙 쓸었나. 위로 = 고개 들기, 옆으로 = 그쪽 어깨 너머, 아래로는 뜻이 없다 */
    const flick = (ms, dx, dy) => { if (ms >= 230 || hyp(dx, dy) <= 42) return; if (Math.abs(dy) > Math.abs(dx) * 1.3) { if (dy < 0) h.headUp(); } else h.glance(Math.sign(dx)); };

    /* ---------------------------------------------- 왼쪽: 이동 원. 손을 댄 곳이 가운데가 된다 */
    const P = { on: false, x: 0, y: 0, t0: 0 };
    { const ring = pad.querySelector('.ring'), kn = ring.firstElementChild; let pid = null, ox = 0, oy = 0, x0 = 0, y0 = 0, R = 60;
      const off = () => { pid = null; P.on = false; P.x = P.y = 0; ring.classList.remove('on', 'run'); kn.style.transform = ''; }; free.push(off);
      pad.addEventListener('pointerdown', e => { e.preventDefault(); if (pid != null || !h.playing()) return; pid = e.pointerId; pad.setPointerCapture(pid); R = ring.offsetWidth / 2; ox = x0 = e.clientX; oy = y0 = e.clientY; P.t0 = now(); P.on = true; ring.classList.add('on'); });
      pad.addEventListener('pointermove', e => {
        if (e.pointerId !== pid) return;
        let dx = e.clientX - ox, dy = e.clientY - oy; const l = hyp(dx, dy); if (l > R * 1.25) { const k = (l - R * 1.25) / l; ox += dx * k; oy += dy * k; dx -= dx * k; dy -= dy * k; }       // 엄지가 멀리 가면 기준점이 따라온다
        const n = Math.max(1, hyp(dx, dy) / R); P.x = dx / R / n; P.y = -dy / R / n; kn.style.transform = `translate(${P.x * R * 0.72}px,${-P.y * R * 0.72}px)`; ring.classList.toggle('run', hyp(P.x, P.y) > DEAD);
      });
      for (const n of off3) pad.addEventListener(n, e => {
        if (e.pointerId !== pid) return; const ms = now() - P.t0, dx = e.clientX - x0, dy = e.clientY - y0, q = ring.getBoundingClientRect(); off(); if (n !== 'pointerup') return;
        if (ms < 210 && hyp(dx, dy) < 12) h.turn(x0 < q.left + R ? -1 : 1); else flick(ms, dx, dy);
      });
      pad.addEventListener('contextmenu', e => e.preventDefault());
    }

    /* ---------------------------------------------- 오른쪽: 단추 다섯과 그 둘레. 누르고 있는 단추를 손가락(또는 글쇠)마다 적어 둔다 */
    const D = new Map(); free.push(() => { D.forEach(q => q.b.classList.remove('down')); D.clear(); });
    /* aim: 밀어서 고르고 뗄 때 정해지는 단추(패스 · 코너킥 키커). 나머지는 누르는 순간이다. 불이 켜진 터치만은 더 돌기와 길게(취소)를 가르려고 뗄 때 정한다 */
    const start = (id, b, x, y) => {
      if ([...D.values()].some(q => q.b === b)) return; const foot = b.dataset.foot, act = b.dataset.act, aim = act !== 'trap' || h.kicks(), lit = !aim && h.lit(foot);
      D.set(id, { b, foot, act, aim, lit, x, y, way: false, t0: now(), done: false }); b.classList.add('down'); if (!lit) h.press(foot, act);
    };
    const end = (id, bad) => { const q = D.get(id); if (!q) return; D.delete(id); q.b.classList.remove('down'); if (q.aim) h.release(q.foot, q.act, bad); else if (q.lit && !q.done && !bad) h.press(q.foot, q.act); };
    const near = (x, y) => { let b = null, d = 0; for (const k of KEYS) { if (getComputedStyle(k).visibility === 'hidden') continue; const r = k.getBoundingClientRect(), e = hyp(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)); if (e < r.width * 0.35 && (!b || e < d)) { b = k; d = e; } } return b; };
    { const F = new Map(); free.push(() => F.clear());                 // F: 빈 곳에 댄 손가락
      keys.addEventListener('pointerdown', e => { e.preventDefault(); if (!h.playing()) return; const b = near(e.clientX, e.clientY); keys.setPointerCapture(e.pointerId); if (b) start(e.pointerId, b, e.clientX, e.clientY); else F.set(e.pointerId, { x: e.clientX, y: e.clientY, t0: now() }); });
      keys.addEventListener('pointermove', e => { const q = D.get(e.pointerId); if (!q || !q.aim) return; const dx = e.clientX - q.x, dy = e.clientY - q.y, r = hyp(dx, dy); if (r > (q.way ? PUSH * 0.6 : PUSH)) { q.way = true; h.aim(q.foot, q.act, Math.atan2(dx, -dy)); } else if (q.way) { q.way = false; h.aim(q.foot, q.act, null); } });
      for (const n of off3) keys.addEventListener(n, e => { const f = F.get(e.pointerId); if (f) { F.delete(e.pointerId); if (n === 'pointerup') flick(now() - f.t0, e.clientX - f.x, e.clientY - f.y); } else end(e.pointerId, n !== 'pointerup'); });
      keys.addEventListener('contextmenu', e => e.preventDefault());
    }

    /* ---------------------------------------------- 공 달라고 부르기. 어느 엄지로든 톡 */
    { const b = document.getElementById('ask'); b.addEventListener('pointerdown', e => { e.preventDefault(); if (h.playing()) h.call(); }); b.addEventListener('contextmenu', e => e.preventDefault()); }

    /* ---------------------------------------------- 자판: 같은 손짓을 글쇠로. U I · J K · M 은 화면의 단추와 같은 순서다 */
    const GO = { KeyW: [0, 1], KeyS: [0, -1], KeyA: [-1, 0], KeyD: [1, 0] }, FEET = { KeyU: ['L', 'trap'], KeyI: ['R', 'trap'], KeyJ: ['L', 'short'], KeyK: ['R', 'short'], KeyM: ['', 'long'] }, held = new Set(); free.push(() => held.clear());
    const ONCE = { KeyQ: () => h.turn(-1), KeyE: () => h.turn(1), KeyZ: () => h.glance(-1), KeyC: () => h.glance(1), ArrowUp: () => h.headUp(), ArrowLeft: () => h.slide(-1), ArrowRight: () => h.slide(1), ArrowDown: () => h.cancel(true), Space: () => h.call() };
    addEventListener('keydown', e => {
      const c = e.code, f = FEET[c]; if (!h.playing() || e.ctrlKey || e.metaKey || e.altKey || !(f || GO[c] || ONCE[c])) return; e.preventDefault(); if (e.repeat || held.has(c)) return; held.add(c);
      if (ONCE[c]) ONCE[c](); else if (f) { const b = btn(...f); if (getComputedStyle(b).visibility !== 'hidden') start(c, b, 0, 0); }
    });
    addEventListener('keyup', e => { if (!held.delete(e.code)) return; if (e.code === 'ArrowDown') h.cancel(false); else end(e.code, held.has('ArrowDown')); });

    /* 이동(원과 자판). 쓸기와 톡이 이동으로 새지 않게 0.11초 뒤부터. 장면마다 불리므로 '길게 눌러 취소'도 여기서 본다 */
    S.move = () => {
      let x = 0, y = 0; const t = now(); D.forEach(q => { if (q.lit && !q.done && t - q.t0 > LONG && h.lit(q.foot)) { q.done = true; h.drop(); } });
      if (P.on && t - P.t0 > 110 && hyp(P.x, P.y) > DEAD) { x = P.x; y = P.y; } for (const c in GO) if (held.has(c)) { x += GO[c][0]; y += GO[c][1]; }
      const r = hyp(x, y), n = Math.max(1, r); return { x: x / n, y: y / n, r: Math.min(1, r) };
    };
    S.reset = () => free.forEach(f => f());
    return S;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
