/* 빌드업 시뮬레이터 — 휴대폰 조작 (갤럭시 Z 폴드7 기준)
 *
 * 양손 조작 (h.hands): 화면 아래 좌우의 둥근 패드와 그 바깥의 발 버튼. 왼손 엄지는 왼쪽 일만, 오른손 엄지는 오른쪽 일만 한다.
 *   패드 끌기 = 그쪽 반원 안에서 이동 (0.11초 넘게 누르고 끌 때부터. 두 패드를 함께 끌면 방향이 더해진다)
 *   패드 쓸기 = 그쪽 어깨 너머 확인 (0.23초 안에 42px 넘게. 위로 쓸면 고개만 든다) · 패드 톡 = 몸을 그쪽으로 45도 (0.21초 · 12px 안)
 *   패드 바로 아래 [받기] 톡 = 그 발로 받는다 (끌면 이동). 공을 가진 동안에는 거기도 패드다 · 숏·롱 = 누르고 있는 시간이 세기, 떼면 찬다. 공이 오기 전에 누르면 논스톱
 *   누른 채 옆으로 밀기 = 그쪽 다음 동료로 바꾸기 · 멀리 밀었다 떼기 = 취소
 *
 * 전체 조작:
 *   왼손  : 왼쪽 아래 아무 데나 대면 그 자리가 스틱이 된다.
 *           살짝 밀면 제자리에서 골반만 그쪽으로, 끝까지 밀면 이동(골반은 그대로라 반쯤 열고 뒷걸음도 된다).
 *           톡 = 골반을 지금 보는 쪽으로. 공이 닿는 순간 밀던 쪽으로 첫 터치.
 *   오른손: 발 버튼. 공이 오기 전 톡 = 그 발로 받기, 누르고 있기 = 논스톱.
 *           공을 잡은 뒤 누르고 좌우로 끌기 = 겨냥, 위로 = 강하게, 아래로 = 약하게, 더 아래로 = 취소, 떼면 찬다.
 *           빈 화면 끌기 = 시선, 빠르게 쓸기 = 그쪽 어깨 너머 확인, 톡 = 그 동료 보기 (빈 곳이면 공 보기).
 *   기울기: 시야 위아래만 맡는다. 폰을 눕히면 발밑, 세우면 앞쪽. 시작할 때의 각도가 기준이고, 켜면 화면 끌기는 좌우만 맡는다.
 */
(function (root) {
  'use strict';
  const BU = root.BU, { DEG, clamp, hyp } = BU;
  const DEAD = 0.16, INNER = 0.52;                                 // 스틱: 이 안쪽이면 멈춤 / 몸만 돌리기

  /* 터치가 주 입력인 기기인가. 삼성 기기는 펜 때문에 any-pointer:fine 을 참으로 알리기도 해서 그것으로 가르지 않는다. */
  BU.likelyTouch = () => matchMedia('(pointer:coarse)').matches || (navigator.maxTouchPoints > 1 && /Android|iPhone|iPad|Mobile/.test(navigator.userAgent));

  BU.Touch = function (h) {
    const $ = id => document.getElementById(id), S = { r: 0, a: 0, stick: false, look: false, dx: 0, edge: 0, btn: null };

    /* ---------------------------------------------- 왼손 스틱 */
    const zone = $('zone'), st = $('stick'), kn = st.firstElementChild; let sid = null, ox = 0, oy = 0, R = 60, zt = 0, zx = 0, zy = 0;
    const rest = () => { sid = null; S.r = 0; S.stick = false; st.classList.remove('on', 'run'); st.style.left = st.style.top = st.style.bottom = ''; kn.style.transform = ''; };
    const mv = e => {
      let dx = e.clientX - ox, dy = e.clientY - oy; const l = hyp(dx, dy);
      if (l > R * 1.25) { const k = (l - R * 1.25) / l; ox += dx * k; oy += dy * k; dx -= dx * k; dy -= dy * k; place(); }     // 엄지가 멀리 가면 스틱이 따라온다
      const m = Math.min(1, hyp(dx, dy) / R); S.r = m; S.a = Math.atan2(dx, -dy);
      const n = hyp(dx, dy) || 1, q = m * R * 0.72; kn.style.transform = `translate(${dx / n * q}px,${dy / n * q}px)`; st.classList.toggle('run', m > INNER);
    };
    const place = () => { const z = zone.getBoundingClientRect(); st.style.bottom = 'auto'; st.style.left = ox - z.left - st.offsetWidth / 2 + 'px'; st.style.top = oy - z.top - st.offsetHeight / 2 + 'px'; };
    zone.addEventListener('pointerdown', e => { if (sid != null || !h.playing()) return; e.preventDefault(); sid = e.pointerId; zone.setPointerCapture(sid); R = st.offsetWidth / 2; const z = zone.getBoundingClientRect(); ox = Math.max(e.clientX, z.left + R * 0.8); oy = Math.min(e.clientY, z.bottom - R * 0.6); zt = performance.now(); zx = e.clientX; zy = e.clientY; S.stick = true; h.stickStart(); st.classList.add('on'); place(); mv(e); });
    zone.addEventListener('pointermove', e => { if (e.pointerId === sid) mv(e); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(n, e => { if (e.pointerId !== sid) return; const tap = n === 'pointerup' && performance.now() - zt < 200 && hyp(e.clientX - zx, e.clientY - zy) < 12; rest(); if (tap) h.align(); });

    /* ---------------------------------------------- 오른손: 빈 화면 = 시선 */
    const view = $('view'); let id = null, px = 0, py = 0, x0 = 0, y0 = 0, t0 = 0, te = 0, axis = '', look0 = null;
    view.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' || id != null || !h.playing()) return; id = e.pointerId; view.setPointerCapture(id); px = x0 = e.clientX; py = y0 = e.clientY; t0 = performance.now(); te = e.timeStamp; axis = ''; look0 = h.saveLook(); S.look = true; });
    view.addEventListener('pointermove', e => { if (e.pointerId !== id) return; const dx = e.clientX - px, dy = e.clientY - py, g = accel(dx, e.timeStamp - te); px = e.clientX; py = e.clientY; te = e.timeStamp;
      /* 엄지는 둥글게 움직여 옆으로 쓸어도 위아래가 섞인다. 처음 14px 의 방향으로 축을 정하고 옆이면 위아래는 버린다 */
      if (!axis && hyp(px - x0, py - y0) > 14) axis = Math.abs(px - x0) > Math.abs(py - y0) * 1.2 ? 'x' : 'xy';
      h.look(dx * g, axis === 'xy' ? dy : 0, 0.0056); });
    const lift = e => {
      if (e.pointerId !== id) return; id = null; S.look = false;
      const dx = e.clientX - x0, dy = e.clientY - y0;
      if (e.type === 'pointerup' && performance.now() - t0 < 230 && Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.4) { h.restoreLook(look0); h.glance(Math.sign(dx)); }      // 쓸기 = 어깨 너머 확인
      else if (e.type === 'pointerup' && performance.now() - t0 < 230 && hyp(dx, dy) < 12) { h.restoreLook(look0); h.tap(e.clientX, e.clientY); }
    };
    for (const n of ['pointerup', 'pointercancel']) view.addEventListener(n, lift);
    const accel = (d, ms) => 1 + Math.min(1.1, Math.abs(d) / clamp(ms, 4, 60) / 1.6);        // 빨리 끌면 더 많이 돈다. 속도로 재서 60Hz 와 120Hz 화면이 같게

    /* ---------------------------------------------- 오른손: 발 버튼 */
    const free = [];
    document.querySelectorAll('#acts button').forEach(b => {
      const foot = b.dataset.foot, kind = b.dataset.kind; let bid = null, bx = 0, by = 0, lx = 0, bt = 0, le = 0, pw = '', keep = null; free.push(() => { bid = null; });
      b.addEventListener('pointerdown', e => { e.preventDefault(); if (bid != null || S.btn) return; bid = e.pointerId; b.setPointerCapture(bid); bx = lx = e.clientX; by = e.clientY; bt = performance.now(); le = e.timeStamp; pw = ''; keep = h.saveLook(); S.btn = b; b.classList.add('down'); h.down(foot, kind); });
      b.addEventListener('pointermove', e => {
        if (e.pointerId !== bid) return; const dx = e.clientX - lx, up = by - e.clientY, g = accel(dx, e.timeStamp - le); lx = e.clientX; le = e.timeStamp;
        if (Math.abs(e.clientX - bx) > 7) h.look(dx * g, 0, 0.0056);
        S.edge = e.clientX > innerWidth - 26 ? 1 : e.clientX < 26 ? -1 : 0;             // 화면 끝에 닿으면 계속 돈다
        /* 경계에서 떨려도 바뀌지 않게, 들어갈 때와 나올 때의 문턱을 다르게 둔다 */
        const lv = { firm: up > 22, cancel: up < -58, soft: up < -18 && up > -84 };
        if (!pw || !lv[pw]) pw = up > 34 ? 'firm' : up < -84 ? 'cancel' : up < -28 ? 'soft' : '';
        h.power(pw);
      });
      const end = e => { if (e.pointerId !== bid) return; bid = null; S.btn = null; S.edge = 0; b.classList.remove('down');
        /* 받기 전에 버튼 위에서 옆으로 쓸어도 어깨 너머 확인으로 읽는다 (엄지를 옮기지 않아도 되게) */
        const dx = e.clientX - bx; if (e.type === 'pointerup' && performance.now() - bt < 230 && Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(e.clientY - by) * 1.4 && h.waiting()) { h.undo(); h.restoreLook(keep); h.glance(Math.sign(dx)); return; }
        h.up(foot, e.type !== 'pointerup'); };
      for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, end);
      b.addEventListener('contextmenu', e => e.preventDefault());
    });

    /* ---------------------------------------------- 양손 조작: 패드 둘(아래쪽은 받기)과 발 버튼 넷 */
    S.pads = {};
    document.querySelectorAll('#hands .pad').forEach(z => {
      const dir = z.dataset.side === 'L' ? -1 : 1, ring = z.querySelector('.ring'), kn = ring.firstElementChild, P = S.pads[z.dataset.side] = { on: false, x: 0, y: 0, t0: 0 }, rb = document.querySelector(`#hands .recv[data-side=${z.dataset.side}]`); let pid = null, ox = 0, oy = 0, x0 = 0, y0 = 0, R = 60, low = false;
      const off = () => { pid = null; P.on = false; P.x = P.y = 0; ring.classList.remove('on', 'run'); rb.classList.remove('down'); kn.style.transform = ''; };
      /* 원 밖 아래쪽이면 받기 자리. 단추보다 조금 넓게 잡아, 보지 않고 눌러도 빗나가지 않게 한다 */
      const under = e => { const q = ring.getBoundingClientRect(), b = rb.getBoundingClientRect(); return h.canTrap() && e.clientY > b.top - 8 && hyp(e.clientX - q.left - R, e.clientY - q.top - R) > R; }; free.push(off);
      const mv = e => {
        let dx = e.clientX - ox, dy = e.clientY - oy; const l = hyp(dx, dy); if (l > R * 1.25) { const k = (l - R * 1.25) / l; ox += dx * k; oy += dy * k; dx -= dx * k; dy -= dy * k; }
        const x = dir * Math.max(0, dir * dx), n = Math.max(1, hyp(x, dy) / R); P.x = x / R / n; P.y = -dy / R / n;       // 그쪽 반원만: 반대쪽으로 끈 만큼은 버린다
        kn.style.transform = `translate(${P.x * R * 0.72}px,${-P.y * R * 0.72}px)`; ring.classList.toggle('run', hyp(P.x, P.y) > DEAD);
      };
      z.addEventListener('pointerdown', e => { e.preventDefault(); if (pid != null || !h.playing()) return; pid = e.pointerId; z.setPointerCapture(pid); R = ring.offsetWidth / 2; ox = x0 = e.clientX; oy = y0 = e.clientY; P.t0 = performance.now(); P.on = true; low = under(e); if (low) rb.classList.add('down'); else ring.classList.add('on'); h.stickStart(); });
      z.addEventListener('pointermove', e => { if (e.pointerId !== pid) return; if (low) { if (hyp(e.clientX - x0, e.clientY - y0) < 14) return; low = false; rb.classList.remove('down'); ring.classList.add('on'); } mv(e); });
      for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) z.addEventListener(n, e => {
        if (e.pointerId !== pid) return; const ms = performance.now() - P.t0, dx = e.clientX - x0, dy = e.clientY - y0, d = hyp(dx, dy), trap = low; off(); if (n !== 'pointerup') return; if (trap) { h.press(rb.dataset.foot, 'trap'); return; }
        if (ms < 210 && d < 12) h.turn(dir); else if (ms < 230 && d > 42) { if (-dy > Math.abs(dx) * 1.3) h.headUp(); else h.glance(dir); }
      });
      z.addEventListener('contextmenu', e => e.preventDefault());
    });
    /* 두 패드를 더한 이동. 쓸기와 톡이 이동으로 새지 않게 0.11초 뒤부터 */
    S.move = () => { let x = 0, y = 0; const t = performance.now(); for (const k in S.pads) { const P = S.pads[k]; if (P.on && t - P.t0 > 110 && hyp(P.x, P.y) > DEAD) { x += P.x; y += P.y; } } const n = Math.max(1, hyp(x, y)); return { x: x / n, y: y / n, r: Math.min(1, hyp(x, y)) }; };
    document.querySelectorAll('#hands .keys button').forEach(b => {
      const foot = b.dataset.foot, act = b.dataset.act; let bid = null, x0 = 0, y0 = 0, step = 0, far = false; const off = () => { bid = null; b.classList.remove('down'); }; free.push(off);
      b.addEventListener('pointerdown', e => { e.preventDefault(); if (bid != null || !h.playing()) return; bid = e.pointerId; b.setPointerCapture(bid); x0 = e.clientX; y0 = e.clientY; step = 0; far = false; b.classList.add('down'); h.press(foot, act); });
      b.addEventListener('pointermove', e => { if (e.pointerId !== bid) return; const dx = e.clientX - x0, n = Math.trunc(dx / 38); if (n !== step) { h.slide(Math.sign(n - step)); step = n; } const f = Math.abs(e.clientY - y0) > (far ? 70 : 95); if (f !== far) { far = f; h.cancel(far); } });
      for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, e => { if (e.pointerId !== bid) return; off(); h.release(foot, act, far || n !== 'pointerup'); });
      b.addEventListener('contextmenu', e => e.preventDefault());
    });

    /* ---------------------------------------------- 기울기 */
    const tilt = { raw: null, val: null, base: null, live: false, on: false };
    /* 화면이 누운 정도: 바닥에 눕히면 0, 똑바로 세우면 90도. 가로·세로로 돌려도 같은 값이 나온다. */
    const ori = e => { if (e.beta == null || e.gamma == null) return; const v = Math.acos(clamp(Math.cos(e.beta * DEG) * Math.cos(e.gamma * DEG), -1, 1)); tilt.raw = v; if (tilt.val == null) tilt.val = v; tilt.live = true; if (tilt.base == null) tilt.base = tilt.val; };
    tilt.listen = on => { if (on === tilt.on) return; tilt.on = on; if (on) addEventListener('deviceorientation', ori); else { removeEventListener('deviceorientation', ori); tilt.raw = tilt.val = tilt.base = null; tilt.live = false; } };
    tilt.center = () => { tilt.base = tilt.val = tilt.raw; };
    /* 프레임마다 한 번 부른다. 센서 신호가 드물어도 같은 빠르기로 따라간다 */
    tilt.pitch = () => { if (!tilt.on || !tilt.live || tilt.base == null) return 0; tilt.val += (tilt.raw - tilt.val) * 0.25; const d = tilt.val - tilt.base, q = Math.sign(d) * Math.max(0, Math.abs(d) - 2.5 * DEG); return clamp(q * (q < 0 ? 1.5 : 1.0), -1.15, 0.3); };
    /* 켜기: 클로드 게시 화면이면 먼저 허용을 받는다. 앱 안에서는 센서가 막혀 있다. */
    tilt.ask = async () => {
      const wait = (p, ms) => Promise.race([Promise.resolve(p).catch(() => null), new Promise(r => setTimeout(() => r(null), ms))]);
      const E = root.DeviceOrientationEvent; if (!E) return 'none';
      if (root.claude && typeof root.claude.use === 'function') {
        const perm = await wait(root.claude.use('permissions'), 5000);
        if (perm) { const s = await wait(perm.state && perm.state('motion'), 3000); if (s === 'unavailable') return 'app'; if (s !== 'granted' && perm.request) await wait(perm.request(['motion']), 60000); }
      }
      if (typeof E.requestPermission === 'function') { const r = await wait(E.requestPermission(), 20000); if (r !== 'granted') return 'denied'; }      // 최근 크롬과 아이폰은 브라우저 허용이 따로 있다
      tilt.listen(true); await new Promise(r => setTimeout(r, 1200)); if (!tilt.live) { tilt.listen(false); return 'none'; } return 'ok';
    };
    S.tilt = tilt; S.reset = () => { rest(); free.forEach(f => f()); id = null; S.look = false; S.btn = null; S.edge = 0; document.querySelectorAll('#acts .down').forEach(b => b.classList.remove('down')); };
    S.DEAD = DEAD; S.INNER = INNER;
    return S;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
