/* 빌드업 시뮬레이터 — 양손 조작 (갤럭시 Z 폴드7 기준). 조작 방식은 이것 하나다
 *
 * 왼손 엄지는 이동, 오른손 엄지는 공. 그래서 움직이면서 패스를 누를 수 있다. 사용자가 그린 배치다.
 *   왼쪽 원    끌기 = 갈 곳, 그리고 패스를 줄 곳 (0.11초 넘게 누르고 끌 때부터) · 휙 쓸기 = 그쪽 어깨 너머 확인 (0.23초 안에 42px 넘게. 위로 쓸면 고개만 든다)
 *              패스는 원이 가리키는 동료에게 간다. 원을 놓고 있으면 정면의 동료다. 뜻이 겹치지 않게 하는 규칙은 main.js 의 '줄 곳' 에 있다
 *   오른쪽 단추 다섯. 왼쪽 열은 왼발, 오른쪽 열은 오른발이고 위에서부터 터치 · 숏패스 · 롱패스(주발)다
 *     터치     = 그 발로 받고 몸도 그쪽으로 연다. 불이 켜진 것을 한 번 더 = 그쪽으로 45도 더, 0.45초 넘게 누르기 = 취소. 공을 가진 동안에는 돌기,
 *                뺏긴 뒤에는 그 발 뻗기, 코너킥에서는 그 발로 차기(누른 채 원으로 고르고 → 떼기)나 헤더·슛
 *     숏·롱    = 눌렀다 떼면 나간다. 누르고 있는 동안에는 원이 줄 곳만 바꾸고 발은 하던 대로 움직인다. 엄지를 단추 밖으로 빼고 떼면 취소. 누르는 시간은 뜻이 없다
 *                공이 오기 전에 누르면 논스톱(몸이 줄 동료 쪽으로 저절로 열린다), 터치를 누른 뒤면 받자마자
 *     빈 곳    = 단추에서 6mm 안이면 가장 가까운 단추. 그보다 멀면 원과 같은 쓸기(움직이는 중에 어깨 너머를 볼 때)
 *   [공 줘!] = 동료에게 공을 다시 달라고 부르기. 동료가 공을 가진 동안에만 보인다
 * 컴퓨터에서는 같은 일을 자판으로 하고, 화면의 원과 단추를 마우스로 눌러도 된다.
 *
 * h: 손짓이 뜻하는 일 { playing, glance, unlook, headUp, unaim, kicks, lit, drop, call, press, release, slide, cancel } — main.js 가 넘겨준다 */
(function (root) {
  'use strict';
  const BU = root.BU, { hyp } = BU, DEAD = 0.16, LONG = 450, SLIP = 24, REACH = 0.35;       // DEAD: 원의 이 안쪽은 멈춤 · LONG: 터치를 이만큼(ms) 누르고 있으면 취소 · REACH: 단추 둘레로 단추 폭의 이만큼까지는 그 단추 · SLIP: 그 밖으로, 누른 곳에서 이만큼(px) 넘게 빠지면 취소

  /* 터치가 주 입력인 기기인가. 삼성 기기는 펜 때문에 any-pointer:fine 을 참으로 알리기도 해서 그것으로 가르지 않는다. */
  BU.likelyTouch = () => matchMedia('(pointer:coarse)').matches || (navigator.maxTouchPoints > 1 && /Android|iPhone|iPad|Mobile/.test(navigator.userAgent));

  BU.Touch = function (h) {
    const S = {}, free = [], now = () => performance.now(), pad = document.querySelector('#hands .pad'), keys = document.querySelector('#hands .keys'), KEYS = [...keys.querySelectorAll('button')];
    const btn = (foot, act) => KEYS.find(b => b.dataset.act === act && (act === 'long' || b.dataset.foot === foot));       // 롱패스는 주발 하나뿐이다
    const off3 = ['pointerup', 'pointercancel', 'lostpointercapture'];
    /* 짧게 휙 쓸었나. 위로 = 고개 들기, 옆으로 = 그쪽 어깨 너머, 아래로는 뜻이 없다 */
    const flick = (ms, dx, dy, right) => { if (ms >= 230 || hyp(dx, dy) <= 42) return false; if (Math.abs(dy) <= Math.abs(dx) * 1.3) h.glance(Math.sign(dx), false, right); else if (dy < 0) h.headUp(); else return false; return true; };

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
        if (e.pointerId !== pid) return; const ms = now() - P.t0; off(); if (n === 'pointerup' && flick(ms, e.clientX - x0, e.clientY - y0)) h.unaim();
      });
      pad.addEventListener('contextmenu', e => e.preventDefault());
    }

    /* ---------------------------------------------- 오른쪽: 단추 일곱과 그 둘레. 누르고 있는 단추를 손가락(또는 글쇠)마다 적어 둔다 */
    const D = new Map(); free.push(() => { D.forEach(q => q.b.classList.remove('down')); D.clear(); });
    /* aim: 누른 채 원으로 고르고 뗄 때 정해지는 단추(패스 · 코너킥 키커). 나머지는 누르는 순간이다. 불이 켜진 터치만은 더 돌기와 길게(취소)를 가르려고 뗄 때 정한다 */
    const start = (id, b, x, y) => {
      if ([...D.values()].some(q => q.b === b)) return; const foot = b.dataset.foot, act = b.dataset.act; if (act === 'view') { D.set(id, { b, view: foot === 'L' ? -1 : 1 }); b.classList.add('down'); h.glance(foot === 'L' ? -1 : 1, true, true); return; }       // 보기: 누르는 순간 본다. 떼는 것은 더 보기를 그만두는 것뿐이다
      const aim = act !== 'trap' || h.kicks(), lit = !aim && h.lit(foot);
      D.set(id, { b, foot, act, aim, lit, x, y, out: false, t0: now(), done: false }); b.classList.add('down'); if (!lit) h.press(foot, act);
    };
    const end = (id, bad) => { const q = D.get(id); if (!q) return; D.delete(id); q.b.classList.remove('down'); if (q.view) h.unlook(q.view); else if (q.aim) h.release(q.foot, q.act, bad); else if (q.lit && !q.done && !bad) h.press(q.foot, q.act); };
    const gap = (k, x, y) => { const r = k.getBoundingClientRect(), e = hyp(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)); return e < r.width * REACH ? e : -1; };       // 단추까지의 거리(px). 멀면 -1
    const near = (x, y) => { let b = null, d = 0; for (const k of KEYS) { if (getComputedStyle(k).visibility === 'hidden') continue; const e = gap(k, x, y); if (e >= 0 && (!b || e < d)) { b = k; d = e; } } return b; };
    { const F = new Map(); free.push(() => F.clear());                 // F: 빈 곳에 댄 손가락
      keys.addEventListener('pointerdown', e => { e.preventDefault(); if (!h.playing()) return; const b = near(e.clientX, e.clientY); keys.setPointerCapture(e.pointerId); if (b) start(e.pointerId, b, e.clientX, e.clientY); else F.set(e.pointerId, { x: e.clientX, y: e.clientY, t0: now() }); });
      keys.addEventListener('pointermove', e => { const q = D.get(e.pointerId); if (!q || !q.aim) return; const out = gap(q.b, e.clientX, e.clientY) < 0 && hyp(e.clientX - q.x, e.clientY - q.y) > SLIP; if (out !== q.out) { q.out = out; h.cancel(out, q.foot, q.act); } });
      for (const n of off3) keys.addEventListener(n, e => { const f = F.get(e.pointerId); if (f) { F.delete(e.pointerId); if (n === 'pointerup') flick(now() - f.t0, e.clientX - f.x, e.clientY - f.y, true); } else end(e.pointerId, n !== 'pointerup'); });
      keys.addEventListener('contextmenu', e => e.preventDefault());
    }

    /* ---------------------------------------------- 공 달라고 부르기. 어느 엄지로든 톡 */
    { const b = document.getElementById('ask'); b.addEventListener('pointerdown', e => { e.preventDefault(); if (h.playing()) h.call(); }); b.addEventListener('contextmenu', e => e.preventDefault()); }

    /* ---------------------------------------------- 자판: 같은 손짓을 글쇠로. U I · J K · M 은 화면의 단추와 같은 순서다 */
    const GO = { KeyW: [0, 1], KeyS: [0, -1], KeyA: [-1, 0], KeyD: [1, 0] }, FEET = { KeyU: ['L', 'trap'], KeyI: ['R', 'trap'], KeyJ: ['L', 'short'], KeyK: ['R', 'short'], KeyM: ['', 'long'], KeyZ: ['L', 'view'], KeyC: ['R', 'view'] }, held = new Set(); free.push(() => held.clear());
    const ONCE = { ArrowUp: () => h.headUp(), ArrowLeft: () => h.slide(-1), ArrowRight: () => h.slide(1), ArrowDown: () => h.cancel(true), Space: () => h.call() };
    addEventListener('keydown', e => {
      const c = e.code, f = FEET[c]; if (!h.playing() || e.ctrlKey || e.metaKey || e.altKey || !(f || GO[c] || ONCE[c])) return; e.preventDefault(); if (e.repeat || held.has(c)) return; held.add(c);
      if (ONCE[c]) ONCE[c](); else if (f) { const b = btn(...f); if (getComputedStyle(b).visibility !== 'hidden') start(c, b, 0, 0); else if (f[1] === 'view') h.glance(f[0] === 'L' ? -1 : 1); }
    });
    addEventListener('keyup', e => { if (!held.delete(e.code)) return; if (e.code === 'ArrowDown') h.cancel(false); else end(e.code, held.has('ArrowDown')); });

    /* 원과 자판이 가리키는 쪽. 쓸기가 이동이나 겨눔으로 새지 않게 0.11초 뒤부터. 장면마다 불리므로 '길게 눌러 취소'도 여기서 본다 */
    S.move = () => {
      let x = 0, y = 0; const t = now(); D.forEach(q => { if (q.lit && !q.done && t - q.t0 > LONG && h.lit(q.foot)) { q.done = true; h.drop(); } });
      if (P.on && t - P.t0 > 110 && hyp(P.x, P.y) > DEAD) { x = P.x; y = P.y; } for (const c in GO) if (held.has(c)) { x += GO[c][0]; y += GO[c][1]; }
      const r = hyp(x, y), n = Math.max(1, r); return { x: x / n, y: y / n, r: Math.min(1, r) };
    };
    S.reset = () => free.forEach(f => f());
    return S;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
