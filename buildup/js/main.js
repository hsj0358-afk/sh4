/* 빌드업 시뮬레이터 — 입력 · 화면 표시 · 진행 */
{
  const BU = window.BU, { DEG, clamp, lerp, wrap, hyp, dist, yawTo, FOOT, footFit, kickPlan, groundSpeed } = BU, T = BU.T;
  const $ = id => document.getElementById(id), body = document.body;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const coarse = matchMedia('(pointer:coarse)').matches && !matchMedia('(any-pointer:fine)').matches;
  const NAMES = { '4231': '4-2-3-1', '4141': '4-1-4-1', '442': '4-4-2' }, SETN = 5;

  /* ------------------------------------------------ 설정 (이 브라우저에만 남는다) */
  const cfg = { form: '4231', side: 'LCB', press: 1, speed: 0.8, fit: true, calls: true, spot: true, sound: true, sens: 1 };
  try { Object.assign(cfg, JSON.parse(localStorage.getItem('bu4') || '{}')); } catch (e) { /* 저장소를 못 쓰면 기본값 */ }
  if (!T.ATTACK[cfg.form]) cfg.form = '4231';
  const save = () => { try { localStorage.setItem('bu4', JSON.stringify(cfg)); } catch (e) { /* 무시 */ } };

  /* ------------------------------------------------ 상태 */
  let state = 'menu', W = null, V = null, set = null, seed = 1, last = 0, logAt = 0, rev = null, film = null;
  const eye = { look: 0, pitch: -0.07, off: 0, yaw: 0 };
  const inp = BU.emptyInput(), key = {};
  let trap = null, press = null, one = false, oneKick = null, aim = { target: -1, point: { x: 0, z: 0 }, d: 20 }, stick = { x: 0, y: 0 }, callT = 0, raise = new Set(), raiseAt = 0, menuT = 0;
  const show = s => { state = s; body.dataset.state = s; for (const id of ['menu', 'review', 'summary', 'pause']) $(id).hidden = id !== s; $('hud').hidden = !(s === 'play' || s === 'pause'); if (s !== 'play' && document.pointerLockElement) document.exitPointerLock(); };

  /* ------------------------------------------------ 소리 */
  const snd = (() => {
    let ac = null, noise = null, amb = null;
    const start = () => {
      if (!cfg.sound) return; try {
        if (!ac) {
          ac = new (window.AudioContext || window.webkitAudioContext)(); noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
          const s = ac.createBufferSource(), f = ac.createBiquadFilter(); amb = ac.createGain(); s.buffer = noise; s.loop = true; f.type = 'bandpass'; f.frequency.value = 520; f.Q.value = 0.4; amb.gain.value = 0; s.connect(f).connect(amb).connect(ac.destination); s.start();
        } ac.resume();
      } catch (e) { ac = null; }
    };
    const hit = (vol, f0, dur, nz) => { if (!ac || !cfg.sound) return; const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.45, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur);
      const s = ac.createBufferSource(), h = ac.createGain(), fl = ac.createBiquadFilter(); s.buffer = noise; fl.type = 'lowpass'; fl.frequency.value = nz; h.gain.setValueAtTime(vol * 0.5, t); h.gain.exponentialRampToValueAtTime(0.001, t + 0.05); s.connect(fl).connect(h).connect(ac.destination); s.start(t, Math.random()); s.stop(t + 0.06); };
    const whistle = () => { if (!ac || !cfg.sound) return; const t = ac.currentTime; for (const f of [2350, 2480]) { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.022, t + 0.03); g.gain.setValueAtTime(0.022, t + 0.3); g.gain.linearRampToValueAtTime(0.0001, t + 0.38); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.4); } };
    return { start, kick: (v, long) => hit(clamp(v, 0.02, 0.5), long ? 150 : 190, long ? 0.16 : 0.09, long ? 1500 : 2600), trap: () => hit(0.16, 130, 0.07, 900), whistle, amb: on => { if (amb) amb.gain.setTargetAtTime(on && cfg.sound ? 0.035 : 0, ac.currentTime, 0.4); } };
  })();

  /* ------------------------------------------------ 설정 화면 */
  const seg = (id, list, k, cb) => {
    const draw = () => { $(id).innerHTML = list.map(([v, t]) => `<button type="button" data-v="${v}" aria-pressed="${String(cfg[k]) === String(v)}">${t}</button>`).join(''); };
    $(id).onclick = e => { const b = e.target.closest('button'); if (!b) return; const v = list.find(x => String(x[0]) === b.dataset.v)[0]; cfg[k] = v; save(); draw(); if (cb) cb(); $(id).querySelector('[aria-pressed=true]').focus(); }; draw();
  };
  function board() {
    const pos = T.ATTACK[cfg.form].map(s => ({ s, x: s.m[1] + 34, y: 56 - (s.m[0] + 36) * 0.7, me: s.k === cfg.side }));
    $('board').innerHTML = `<svg viewBox="-6 0 80 65"><g fill="none" stroke="#fff" stroke-opacity=".55" stroke-width=".35"><path d="M0 -4V63H68V-4"/><path d="M13.8 63V51H54.2V63"/><path d="M24.8 63V58H43.2V63"/><path d="M0 34H68"/><circle cx="34" cy="34" r="7.6"/></g>` +
      pos.map(p => `<circle cx="${p.x}" cy="${p.y}" r="${p.me ? 3.9 : 3.1}" fill="${p.me ? '#f0792a' : p.s.g === 'GK' ? '#f2c230' : '#f6f7f4'}"/><text x="${p.x}" y="${p.y + 1.15}" text-anchor="middle" font-family="Archivo,Arial" font-weight="800" font-size="3.2" fill="${p.me ? '#fff' : '#1c3f7d'}">${p.me ? 4 : p.s.no}</text><text x="${p.x}" y="${p.y + 6.6}" text-anchor="middle" font-family="Archivo,Arial" font-weight="800" font-size="2.7" fill="#fff">${p.s.lab}</text>`).join('') + '</svg>';
  }
  const refresh = () => { board(); demo(); };
  seg('fForm', T.FORMS.map(f => [f, NAMES[f]]), 'form', refresh);
  seg('fSide', [['LCB', '왼쪽 센터백'], ['RCB', '오른쪽 센터백']], 'side', refresh);
  seg('fPress', [[1, '낮음'], [2, '보통'], [3, '높음']], 'press');
  seg('fSpeed', [[0.6, '60%'], [0.8, '80%'], [1, '100%']], 'speed');
  $('fAid').innerHTML = [['fit', '발 각도 표시 (겨냥점 양옆의 파랑·주황 호)'], ['calls', '동료 콜 (“맨 온!”, 손 들기)'], ['spot', '내 위치 안내 고리'], ['sound', '소리']].map(([k, t]) => `<label><input type="checkbox" id="aid-${k}" data-k="${k}" ${cfg[k] ? 'checked' : ''}>${t}</label>`).join('');
  $('fAid').onchange = e => { cfg[e.target.dataset.k] = e.target.checked; save(); };
  const kb = s => s.split(' ').map(k => `<kbd>${k}</kbd>`).join(' ');
  $('keys').innerHTML = (coarse ? [
    ['화면 끌기', '고개 돌리기'], ['왼쪽 원판', '움직이기. 공이 닿는 순간 밀고 있던 쪽으로 첫 터치가 나갑니다'], ['몸 ◀ ▶', '골반 돌리기. 공이 오기 전에 몸을 열어 두세요'], ['어깨 ◀ ▶', '누르는 동안 어깨 너머 확인'],
    ['왼발 / 오른발', '받기 전에는 잡을 발 고르기, 받은 뒤에는 그 발로 숏패스. 길게 누르면 강하게'], ['롱킥', '오른발 롱킥'], ['논스톱', '켜 두고 발을 누르면 잡지 않고 바로 패스']
  ] : [
    ['마우스', '고개 돌리기. 가운데 점이 향한 동료가 받는 사람입니다'], [kb('W A S D'), '움직이기. 공이 닿는 순간 누르고 있던 쪽으로 첫 터치가 나갑니다'], [kb('Q E'), '골반을 왼쪽·오른쪽으로 돌리기. 공이 오기 전에 몸을 열어 두세요'], [kb('Space'), '골반을 보는 쪽으로 맞추기'],
    [kb('Z C'), '누르는 동안 왼쪽·오른쪽 어깨 너머 확인'], ['마우스 왼쪽 버튼', '왼발. 받기 전에는 잡을 발 고르기, 받은 뒤에는 숏패스 (길게 누르면 강하게)'], ['마우스 오른쪽 버튼', '오른발. 쓰는 법은 왼발과 같습니다'], [kb('Shift') + ' + 오른쪽 버튼', '오른발 롱킥 (또는 R). 왼발 롱킥은 없습니다'],
    [kb('F') + ' + 버튼', '공이 오기 전에 누르면 논스톱 패스'], ['마우스 없이', kb('←') + ' ' + kb('→') + ' 시선, ' + kb('J') + ' 왼발, ' + kb('K') + ' 오른발, ' + kb('L') + ' 롱킥']
  ]).map(([a, b]) => `<b>${a}</b><span>${b}</span>`).join('');

  /* 설정 화면 뒤에서 실제 경기를 돌린다: 내 자리의 눈높이 */
  function demo() {
    if (!V || state !== 'menu') return; seed = (Math.random() * 1e9) | 0;
    W = BU.create({ form: cfg.form, side: cfg.side, oppForm: T.FORMS[seed % 3], press: 1, seed }); V.load(W); logAt = 0; menuT = 0; eye.look = 0; eye.pitch = -0.05;
  }

  /* ------------------------------------------------ 시작 */
  function newSet() { set = { opp: T.FORMS[Math.floor(Math.random() * 3)], n: 0, list: [], tries: 0 }; nextSeq(); }
  function nextSeq(again) {
    if (!again) { set.n++; seed = (Math.random() * 1e9) | 0; }
    W = BU.create({ form: cfg.form, side: cfg.side, oppForm: set.opp, press: cfg.press, seed }); V.load(W); logAt = 0;
    eye.look = W.user.yaw; eye.pitch = -0.07; eye.off = 0; trap = null; press = null; oneKick = null; one = false; $('tOne').setAttribute('aria-pressed', 'false'); inp.kick = null; callT = 0; raise.clear();
    $('seq').textContent = `시퀀스 ${set.n} / ${SETN}`; show('play'); lock(); snd.start(); snd.amb(true);
    const src = W.P[W.ball.owner]; toast(`${BU.josaI(src.lab)} 공을 갖고 있습니다. 받기 전에 주변을 보고 몸을 여세요`, 3200);
  }
  let toastT = 0; const toast = (t, ms) => { $('toast').textContent = t; $('toast').style.opacity = 1; toastT = performance.now() + (ms || 1600); };

  /* ------------------------------------------------ 입력 */
  const view = $('view'); let locked = false, noLock = false;
  function lock() { if (coarse || noLock) return; try { const r = view.requestPointerLock && view.requestPointerLock(); if (r && r.catch) r.catch(() => { noLock = true; }); } catch (e) { noLock = true; } }
  document.addEventListener('pointerlockchange', () => { const was = locked; locked = document.pointerLockElement === view; if (was && !locked && state === 'play' && W.phase === 'live') pause(); });
  document.addEventListener('pointerlockerror', () => { if (!noLock) { noLock = true; toast('마우스를 화면 왼쪽·오른쪽 끝에 두면 시선이 계속 돕니다', 3500); } });
  const look = (dx, dy, k) => { eye.look = wrap(eye.look + dx * k); eye.pitch = clamp(eye.pitch - dy * k, -1.25, 0.6); };
  let mx = 0.5;
  addEventListener('mousemove', e => { if (state !== 'play' || coarse) return; mx = e.clientX / innerWidth; if (locked || noLock) look(e.movementX, e.movementY, 0.0021 * cfg.sens); });
  function pause() { if (state !== 'play') return; press = null; inp.kick = null; for (const k in key) key[k] = false; $('pauseText').textContent = coarse ? '준비되면 이어서 하세요.' : '이어서 하기를 누르면 마우스가 다시 시선이 됩니다.'; show('pause'); snd.amb(false); }
  $('resume').onclick = () => { show('play'); lock(); snd.start(); snd.amb(true); };
  $('btnPause').onclick = pause;
  const has = () => W && W.ball.owner === W.user.i;
  const footDown = (foot, long) => {
    if (state !== 'play') return;
    if (has()) { press = { foot, long, t: performance.now() }; return; }
    if (one || key.f) { oneKick = { foot, t: W.t }; toast(`${FOOT[foot].ko} 논스톱 준비`, 900); return; }
    oneKick = null; trap = foot;
  };
  const footUp = foot => {
    if (!press || press.foot !== foot) return; const p = press; press = null; if (state !== 'play' || !has()) return;
    inp.kick = { foot: p.foot, kind: p.long || (p.foot === 'R' && key.shift) ? 'long' : 'short', target: aim.target, point: { x: aim.point.x, z: aim.point.z }, firm: performance.now() - p.t > 260 };
    if (p.foot === 'L' && (p.long || key.shift)) { inp.kick = null; toast('왼발은 숏패스만 할 수 있습니다', 1500); }
  };
  view.addEventListener('mousedown', e => { if (state !== 'play' || coarse) return; e.preventDefault(); if (!locked && !noLock) { lock(); return; } if (e.button === 0) footDown('L'); else if (e.button === 2) footDown('R', e.shiftKey); });
  addEventListener('mouseup', e => { if (e.button === 0) footUp('L'); else if (e.button === 2) footUp('R'); });
  view.addEventListener('contextmenu', e => e.preventDefault());
  const MAP = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', KeyQ: 'q', KeyE: 'e', KeyZ: 'z', KeyC: 'c', KeyF: 'f', Space: 'space', ShiftLeft: 'shift', ShiftRight: 'shift', ArrowLeft: 'al', ArrowRight: 'ar', ArrowUp: 'au', ArrowDown: 'ad' };
  addEventListener('keydown', e => {
    if (state !== 'play') { if (state === 'review' && e.code === 'Space' && !/BUTTON|INPUT/.test(e.target.tagName)) { e.preventDefault(); $('play').click(); } return; }
    const k = MAP[e.code]; if (k) { key[k] = true; e.preventDefault(); }
    if (e.repeat) return;
    if (e.code === 'KeyJ') footDown('L'); else if (e.code === 'KeyK') footDown('R'); else if (e.code === 'KeyL' || e.code === 'KeyR') footDown('R', true); else if (e.code === 'KeyP' || e.code === 'Escape') pause();
  });
  addEventListener('keyup', e => { const k = MAP[e.code]; if (k) key[k] = false; if (e.code === 'KeyJ') footUp('L'); else if (e.code === 'KeyK' || e.code === 'KeyL' || e.code === 'KeyR') footUp('R'); });
  addEventListener('blur', () => { for (const k in key) key[k] = false; press = null; if (state === 'play') pause(); });
  /* 손가락 */
  if (coarse) {
    body.classList.add('touch'); let id = null, px = 0, py = 0;
    view.addEventListener('pointerdown', e => { if (state === 'play') { id = e.pointerId; px = e.clientX; py = e.clientY; } });
    addEventListener('pointermove', e => { if (e.pointerId === id && state === 'play') { look(e.clientX - px, e.clientY - py, 0.0058 * cfg.sens); px = e.clientX; py = e.clientY; } });
    for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { if (e.pointerId === id) id = null; });
    const st = $('stick'), kn = st.firstElementChild; let sid = null;
    const mv = e => { const r = st.getBoundingClientRect(); let x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2); const l = hyp(x, y); if (l > 1) { x /= l; y /= l; } stick = { x, y }; kn.style.transform = `translate(${x * 36}px,${y * 36}px)`; };
    st.addEventListener('pointerdown', e => { sid = e.pointerId; st.setPointerCapture(sid); mv(e); }); st.addEventListener('pointermove', e => { if (e.pointerId === sid) mv(e); });
    for (const n of ['pointerup', 'pointercancel']) st.addEventListener(n, () => { sid = null; stick = { x: 0, y: 0 }; kn.style.transform = ''; });
    document.querySelectorAll('[data-hold]').forEach(b => { b.addEventListener('pointerdown', e => { e.preventDefault(); key[b.dataset.hold] = true; }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, () => { key[b.dataset.hold] = false; }); });
    document.querySelectorAll('[data-foot]').forEach(b => { const f = b.dataset.foot; b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); if (f === 'K') { if (has()) footDown('R', true); else toast('롱킥은 공을 잡은 뒤에 찰 수 있습니다', 1300); } else footDown(f); }); for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, () => footUp(f === 'L' ? 'L' : 'R')); });
    $('tOne').onclick = () => { one = !one; $('tOne').setAttribute('aria-pressed', one); };
  }
  $('go').onclick = newSet; $('toMenu').onclick = $('rMenu').onclick = $('sMenu').onclick = () => { snd.amb(false); show('menu'); demo(); };
  $('next').onclick = () => { if (set.n >= SETN) summary(); else nextSeq(); };
  $('again').onclick = () => { set.list.pop(); nextSeq(true); }; $('newSet').onclick = newSet;

  /* ------------------------------------------------ 겨냥 */
  function takeAim() {
    const u = W.user, a = eye.yaw; let best = null, bc = 9 * DEG;
    for (const m of W.usList) {
      if (m.user) continue; const d = dist(u, m), da = Math.abs(wrap(yawTo(u, m) - a)); if (da > 9 * DEG || d < 1.5) continue;
      const c = da + Math.abs(eye.pitch - Math.atan2(-0.6, d)) * 0.3; if (c < bc) { bc = c; best = m; }
    }
    const L = press && press.long || (key.shift && !coarse);
    let d = eye.pitch < -0.02 ? 1.72 / Math.tan(-eye.pitch) : 45; d = clamp(d, L ? 20 : 4, L ? 60 : 38);
    aim = { target: best ? best.i : -1, point: { x: clamp(u.x + Math.cos(a) * d, -52, 52), z: clamp(u.z + Math.sin(a) * d, -33.8, 33.8) }, d: best ? dist(u, best) : d, long: L };
  }

  /* ------------------------------------------------ 화면 표시 */
  const bc = $('body').getContext('2d');
  function drawBody() {
    /* 위가 내 몸의 정면이다. 발·공·시선·공이 오는 쪽이 모두 몸 기준으로 그려진다. */
    const x = bc, S = 336, c = S / 2, u = W.user, on = has(); x.clearRect(0, 0, S, S); x.save(); x.translate(c, c);
    x.fillStyle = 'rgba(12,34,20,.5)'; x.beginPath(); x.arc(0, 0, 164, 0, 7); x.fill();
    const up = a => a - Math.PI / 2;
    if (cfg.fit) for (const f of aim.long ? ['R'] : ['L', 'R']) { const k = FOOT[f][aim.long ? 'long' : 'short'], r = f === 'L' ? 150 : 138; x.lineWidth = 9; x.lineCap = 'butt'; x.strokeStyle = f === 'L' ? 'rgba(80,168,245,.95)' : 'rgba(250,140,62,.95)'; x.beginPath(); x.arc(0, 0, r, up(k.lo * DEG), up(k.hi * DEG)); x.stroke(); }
    const h = wrap(eye.yaw - u.yaw); x.fillStyle = 'rgba(255,255,255,.2)'; x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, 128, up(h - 0.55), up(h + 0.55)); x.fill();
    const foot = (sx, col, act) => { x.save(); x.translate(sx, -16); x.fillStyle = col; x.globalAlpha = act ? 1 : 0.55; x.beginPath(); x.ellipse(0, 0, 13, 30, 0, 0, 7); x.fill(); if (act) { x.lineWidth = 5; x.strokeStyle = '#fff'; x.stroke(); } x.restore(); };
    const cur = on ? W.ctrl && W.ctrl.foot : oneKick ? oneKick.foot : trap;
    foot(-25, '#2f8fe0', cur === 'L'); foot(25, '#f0792a', cur === 'R');
    x.fillStyle = '#f6f7f4'; x.beginPath(); x.ellipse(0, 14, 46, 21, 0, 0, 7); x.fill(); x.fillStyle = '#1c3f7d'; x.font = '900 27px Archivo,Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('4', 0, 16);
    const b = W.ball, a = wrap(yawTo(u, b) - u.yaw), d = dist(u, b);
    if (d < 1.6) { const r = 24 + d * 44; x.fillStyle = '#fff'; x.strokeStyle = '#15241b'; x.lineWidth = 3; x.beginPath(); x.arc(Math.sin(a) * r, -Math.cos(a) * r - 6, 12, 0, 7); x.fill(); x.stroke(); }
    else { x.save(); x.rotate(a); const inc = W.pass && W.pass.to === u.i; x.fillStyle = inc ? '#fff' : 'rgba(255,255,255,.6)'; x.beginPath(); x.moveTo(0, inc ? -84 : -96); x.lineTo(-13, -118); x.lineTo(13, -118); x.fill(); x.restore(); }
    x.restore();
  }
  function hud(now) {
    const u = W.user, on = has(), inc = W.pass && W.pass.to === u.i, act = on || inc || oneKick;
    const L = $('arcL'), R = $('arcR'), t = aim.target >= 0 ? W.P[aim.target] : null;
    if (act && W.phase === 'live') {
      const phi = wrap((t ? yawTo(W.ball.owner === u.i ? W.ball : u, t) : eye.yaw) - u.yaw), kind = aim.long ? 'long' : 'short';
      for (const [el, f] of [[L, 'L'], [R, 'R']]) { const q = footFit(f, kind, phi), far = f === 'L' && aim.d > FOOT.L.short.range; el.style.opacity = cfg.fit ? (!q.ok ? 0 : q.turn ? 0.12 : far ? 0.2 : q.fit > 0.95 ? 1 : 0.42) : 0; el.style.strokeWidth = q.ok && q.fit > 0.95 && !far ? 8 : 4; }
      $('aim').textContent = t ? `${t.lab} ${Math.round(aim.d)}m${aim.long ? ' 롱킥' : ''}` : `빈 공간 ${Math.round(aim.d)}m`;
    } else { L.style.opacity = R.style.opacity = 0; $('aim').textContent = ''; }
    const h = press ? clamp((performance.now() - press.t) / 260, 0, 1) * 100 : 0; $('hold').style.strokeDasharray = `${h} 100`;
    let s = '';
    if (W.phase === 'live') {
      if (W.kick) s = `${FOOT[W.kick.foot].ko} ${W.kick.kind === 'long' ? '롱킥' : '패스'} 준비`;
      else if (on) s = `공: ${FOOT[W.ctrl.foot].ko} 앞`;
      else if (oneKick) s = `${FOOT[oneKick.foot].ko} 논스톱`;
      else s = trap ? `받을 발: ${FOOT[trap].ko}` : inc ? '받을 발을 고르세요' : '';
    } $('state').textContent = s;
    /* 동료 콜: 못 본 압박이 가까우면 그쪽에서 외친다 */
    const cl = $('callL'), cr = $('callR');
    if (cfg.calls && act && W.phase === 'live') {
      const pi = BU.pressInfo(W, u);
      if (pi.d < 5.5 && pi.seen > 0.6 && now > callT) { const el = wrap(pi.ang - eye.yaw) < 0 ? cl : cr, ot = el === cl ? cr : cl; el.textContent = '맨 온!'; el.classList.remove('calm'); el.style.opacity = 1; ot.style.opacity = 0; callT = now + 900; }
      else if (on && W.ctrl.state === 'touch' && pi.d > 11 && now > callT) { cr.textContent = '시간 있어!'; cr.classList.add('calm'); cr.style.opacity = 1; callT = now + 900; }
    }
    if (now > callT) { cl.style.opacity = 0; cr.style.opacity = 0; }
    if (now > toastT) $('toast').style.opacity = 0;
    if (on && cfg.calls && now > raiseAt) { raiseAt = now + 350; raise = new Set(W.usList.filter(m => !m.user && m.g !== 'GK' && m.g !== 'CB' && dist(m, u) < 34 && BU.nearest(W.oppList, m).d > 4.5 && T.laneOpen(W.oppList, W.ball, m) > 0.55).map(m => m.i)); } else if (!on) raise.clear();
    drawBody();
  }

  /* ------------------------------------------------ 한 프레임 */
  function events() {
    for (; logAt < W.log.length; logAt++) {
      const e = W.log[logAt];
      if (e.type === 'pass') { V.kick(e.from, e.foot); const d = dist(W.user, W.P[e.from]); if (state === 'play') snd.kick(0.5 / (1 + d * 0.09), e.kind === 'long'); }
      if (state !== 'play') continue;
      if (e.type === 'trap') { snd.trap(); trap = null; if (e.heavy) toast('터치가 길었습니다', 900); }
      if (e.type === 'deny') toast('왼발은 숏패스만 할 수 있습니다', 1500);
      if (e.type === 'end') { snd.whistle(); toast({ success: '빌드업 성공', turnover: '공을 잃었습니다', out: '아웃', offside: '오프사이드', hold: '점유 유지' }[e.kind], 1600); }
    }
  }
  function frame(ts) {
    requestAnimationFrame(frame); const dt = Math.min(0.05, (ts - last) / 1000 || 0.016); last = ts; if (!W || !V) return;
    if (state === 'menu') {
      menuT += dt; const src = yawTo(W.user, W.ball); inp.mv.x = inp.mv.z = 0; inp.turn = 0; inp.kick = null; eye.yaw = eye.look = lerp(eye.look, clamp(src, -0.5, 0.5) * 0.35, 1 - Math.exp(-dt * 0.8)); inp.look = eye.yaw;
      W.user.yaw = 0; BU.step(W, dt * 0.8, inp); events(); V.draw(dt, { look: eye.yaw - (innerWidth > 820 ? 0.42 : 0), pitch: -0.05 }, { target: -1, calls: raise }); if (W.phase === 'done' || menuT > 40) demo(); return;
    }
    if (state !== 'play') return;
    /* 시선 */
    const k = (key.ar ? 1 : 0) - (key.al ? 1 : 0), v = (key.au ? 1 : 0) - (key.ad ? 1 : 0); if (k || v) look(k * dt * 2.4, -v * dt * 1.2, 1);
    if (noLock && !coarse) { if (mx < 0.06) look(-dt * 2.4, 0, 1); else if (mx > 0.94) look(dt * 2.4, 0, 1); }
    const gl = key.z ? -1 : key.c ? 1 : 0, want = gl ? wrap(W.user.yaw + gl * 112 * DEG - eye.look) : 0;
    eye.off += (want - eye.off) * (1 - Math.exp(-dt * 13)); if (!gl && Math.abs(eye.off) < 0.002) eye.off = 0; eye.yaw = wrap(eye.look + eye.off);
    /* 움직임은 시선 기준 */
    const f = (key.w ? 1 : 0) - (key.s ? 1 : 0) - stick.y, r = (key.d ? 1 : 0) - (key.a ? 1 : 0) + stick.x, a = eye.look;
    inp.mv.x = Math.cos(a) * f - Math.sin(a) * r; inp.mv.z = Math.sin(a) * f + Math.cos(a) * r;
    inp.look = eye.yaw; inp.turn = (key.e ? 1 : 0) - (key.q ? 1 : 0); inp.align = !!key.space; inp.trap = trap;
    takeAim();
    if (oneKick) { if (W.t - oneKick.t > 3 || has()) oneKick = null; else inp.kick = { one: true, foot: oneKick.foot, kind: 'short', target: aim.target, point: aim.point, firm: false }; }
    else if (inp.kick && !has()) inp.kick = null;
    const g = dt * cfg.speed, n = Math.max(1, Math.ceil(g / 0.0168)); for (let i = 0; i < n && W.phase !== 'done'; i++) BU.step(W, g / n, inp);
    if (oneKick && !inp.kick) oneKick = null;
    /* 몸이 끌려온 만큼 시선은 그대로 둔다 */
    events();
    const base = cfg.spot && !has() && W.phase === 'live' ? T.attackBase(W, W.user) : null;
    V.draw(dt * cfg.speed, { look: eye.yaw, pitch: eye.pitch }, { target: has() || (W.pass && W.pass.to === W.user.i) || oneKick ? aim.target : -1, calls: raise, spot: base && dist(base, W.user) > 5 ? base : null });
    hud(ts);
    if (W.phase === 'done') openReview();
  }

  /* ------------------------------------------------ 리뷰 */
  const bars = (id, sc) => { $(id).innerHTML = Object.keys(BU.CATS).map(k => sc[k] == null ? `<div><span>${BU.CATS[k]}<em>기록 없음</em></span><i></i></div>` : `<div><span>${BU.CATS[k]}<b>${sc[k]}</b></span><i><b style="width:${sc[k]}%"></b></i></div>`).join(''); };
  function openReview() {
    rev = BU.review(W); set.list.push(rev); snd.amb(false); show('review'); $('review').scrollTop = 0;
    $('rNum').textContent = `시퀀스 ${set.n} / ${SETN}`; $('rTitle').textContent = rev.title; $('rLine').textContent = rev.line;
    const li = (x, i, g) => `<li><button type="button" data-g="${g}" data-i="${i}">${esc(x.title)}</button><p>${esc(x.text)}</p>${x.fix ? `<p>${esc(x.fix)}</p>` : ''}</li>`;
    $('rGood').innerHTML = rev.good.map((x, i) => li(x, i, 'good')).join('') || `<li class="none">${rev.stats.inv ? '이번 시퀀스에서 뚜렷하게 잘된 장면은 없었습니다.' : '공을 받기 전에 끝나 평가할 플레이가 없습니다.'}</li>`;
    $('rBad').innerHTML = rev.bad.map((x, i) => li(x, i, 'bad')).join('') || '<li class="none">크게 고칠 점은 보이지 않았습니다.</li>';
    bars('rBars', rev.scores); $('next').textContent = set.n >= SETN ? '세트 정리 보기' : '다음 시퀀스';
    openFilm(); $('next').focus({ preventScroll: true });
  }
  $('review').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (!b) return; const x = rev[b.dataset.g][+b.dataset.i]; film.to(x.t, `${x.title}. ${x.text}`); if (innerWidth <= 820) $('review').scrollTo({ top: 0, behavior: 'smooth' }); });
  function openFilm() {
    const F = W.frames, P = W.P, cv = $('tactic'), x = cv.getContext('2d'), end = F[F.length - 1].t, topX = clamp(Math.max(W.bestX, W.result ? W.result.x : -20) + 16, 10, 52.5);
    let t = 0, on = false, prev = 0;
    $('chips').innerHTML = rev.moments.map((m, i) => `<button type="button" data-m="${i}">${esc(m.label)}</button>`).join('');
    const draw = () => {
      const r = cv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); if (!r.width) return; const w = cv.width = r.width * d, h = cv.height = r.height * d;
      const s = Math.min(w / 72, h / (topX + 55.5)), ox = w / 2, oy = h - 2 * s, X = z => ox + z * s, Y = a => oy - (a + 52.5) * s;
      x.clearRect(0, 0, w, h); x.save(); x.beginPath(); x.rect(X(-34), Y(topX), 68 * s, (topX + 55.5) * s); x.clip();
      for (let i = 0; i < 18; i++) { x.fillStyle = i % 2 ? '#4f8f3d' : '#589945'; x.fillRect(X(-34), Y(-52.5 + (i + 1) * 105 / 18), 68 * s, 105 / 18 * s + 1); }
      x.strokeStyle = 'rgba(255,255,255,.7)'; x.lineWidth = 1.4 * d; const rc = (a, b, c, e) => x.strokeRect(X(a), Y(b), (c - a) * s, (b - e) * s); rc(-34, 52.5, 34, -52.5); rc(-20.15, -36, 20.15, -52.5); rc(-9.15, -47, 9.15, -52.5); x.beginPath(); x.moveTo(X(-34), Y(0)); x.lineTo(X(34), Y(0)); x.stroke(); x.beginPath(); x.arc(X(0), Y(0), 9.15 * s, 0, 7); x.stroke();
      let i = 0; while (i < F.length - 2 && F[i + 1].t < t) i++; const A = F[i], B = F[Math.min(i + 1, F.length - 1)], q = clamp((t - A.t) / ((B.t - A.t) || 1), 0, 1);
      const at = (n, o) => lerp(A.a[n * 3 + o], B.a[n * 3 + o], q), bx = lerp(A.b[0], B.b[0], q), bz = lerp(A.b[1], B.b[1], q), me = W.user.i, mx = at(me, 0), mz = at(me, 1);
      /* 내 시야 */
      const cone = (ang, wd, len, c) => { x.fillStyle = c; x.beginPath(); x.moveTo(X(mz), Y(mx)); x.arc(X(mz), Y(mx), len * s, ang - Math.PI / 2 - wd, ang - Math.PI / 2 + wd); x.fill(); }; cone(A.h, 0.78, 20, 'rgba(255,255,255,.17)');
      /* 차는 순간: 내가 고른 길과 가장 좋았던 길 */
      const v = W.inv.find(v => v.kick && Math.abs(v.kick.t - t) < 0.45);
      if (v) { const K = v.kick, ln = (o, c, dash) => { x.strokeStyle = c; x.lineWidth = 3 * d; x.setLineDash(dash ? [7 * d, 6 * d] : []); x.beginPath(); x.moveTo(X(K.z), Y(K.x)); x.lineTo(X(o.z), Y(o.x)); x.stroke(); x.setLineDash([]); }; const b = K.opts[0]; if (b && b.rec !== K.target) ln(b.to, '#bfe3ff', true); ln(K.mine ? K.mine.to : K.aim, K.foot === 'L' ? '#7cc4ff' : '#ffae6b'); }
      x.textAlign = 'center'; x.textBaseline = 'middle';
      P.forEach((p, n) => {
        const a = at(n, 0), z = at(n, 1), yaw = A.a[n * 3 + 2], rr = (p.user ? 2.1 : 1.65) * s, cx = X(z), cy = Y(a);
        x.fillStyle = p.team ? '#b8262b' : p.user ? '#f0792a' : p.g === 'GK' ? '#f2c230' : '#f6f7f4'; if (p.team && p.g === 'GK') x.fillStyle = '#2fa58a';
        x.beginPath(); x.arc(cx, cy, rr, 0, 7); x.fill(); x.strokeStyle = p.team ? 'rgba(255,255,255,.55)' : 'rgba(20,40,80,.6)'; x.lineWidth = d; x.stroke();
        x.strokeStyle = p.user ? '#fff' : p.team ? '#fff' : '#1c3f7d'; x.lineWidth = 2 * d; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.sin(yaw) * rr * 1.45, cy - Math.cos(yaw) * rr * 1.45); x.stroke();
        if (!p.team) { x.font = `800 ${Math.max(9 * d, 2.1 * s)}px Archivo,Arial`; x.lineWidth = 3 * d; x.strokeStyle = 'rgba(30,70,25,.85)'; x.strokeText(p.lab, cx, cy + rr + 1.5 * s); x.fillStyle = '#fff'; x.fillText(p.lab, cx, cy + rr + 1.5 * s); }
      });
      x.fillStyle = '#fff'; x.strokeStyle = '#111'; x.lineWidth = 1.4 * d; x.beginPath(); x.arc(X(bz), Y(bx), 0.95 * s * (1 + A.b[2] * 0.06), 0, 7); x.fill(); x.stroke(); x.restore();
      $('scrub').value = Math.round(t / end * 1000);
      let cur = -1; rev.moments.forEach((m, i) => { if (m.t <= t + 0.06) cur = i; }); $('chips').querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', i === cur));
    };
    const tick = ts => { if (!on || state !== 'review' || film !== me2) return; t += Math.min(0.05, (ts - prev) / 1000); prev = ts; if (t >= end) { t = end; stop(); } draw(); if (on) requestAnimationFrame(tick); };
    const stop = () => { on = false; $('play').textContent = '재생'; }, go = () => { if (t >= end) t = 0; on = true; prev = performance.now(); $('play').textContent = '멈춤'; requestAnimationFrame(tick); };
    const me2 = film = { to: (tt, n) => { stop(); t = clamp(tt, 0, end); $('note').textContent = n || ''; draw(); }, draw };
    $('play').onclick = () => { if (on) stop(); else { $('note').textContent = '주황 점이 나, 밝은 부채꼴이 보고 있던 쪽입니다. 실선은 내 패스, 하늘색 점선은 더 좋았던 길입니다.'; go(); } };
    $('scrub').oninput = e => { stop(); t = e.target.value / 1000 * end; draw(); };
    $('chips').onclick = e => { const b = e.target.closest('button'); if (b) { const m = rev.moments[+b.dataset.m]; film.to(m.t, ''); } };
    const f0 = rev.bad[0] || rev.good[0]; requestAnimationFrame(() => { if (f0) film.to(f0.t, `${f0.title}. ${f0.text}`); else { $('note').textContent = ''; draw(); } });
  }

  /* ------------------------------------------------ 세트 정리 */
  function summary() {
    show('summary'); $('summary').scrollTop = 0; const L = set.list, ok = L.filter(r => r.kind === 'success').length, ft = { L: { trap: 0, pass: 0, ok: 0 }, R: { trap: 0, pass: 0, ok: 0 } }, sc = {};
    for (const r of L) for (const f of ['L', 'R']) for (const k in ft[f]) ft[f][k] += r.stats.foot[f][k];
    for (const k in BU.CATS) { const a = L.map(r => r.scores[k]).filter(v => v != null); sc[k] = a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null; }
    const recs = L.reduce((a, r) => a + r.stats.recs, 0), scans = L.reduce((a, r) => a + r.stats.scans, 0);
    $('sLine').textContent = `다섯 번 가운데 ${ok}번 빌드업에 성공했습니다. 공을 ${recs}번 받았고, 받기 전 확인은 한 번에 평균 ${recs ? (scans / recs).toFixed(1) : 0}회였습니다.`;
    $('sFeet').innerHTML = ['L', 'R'].map(f => `<div class="${f}">${FOOT[f].ko} 패스<strong>${ft[f].ok} / ${ft[f].pass}</strong>연결 / 시도 · 이 발로 받기 ${ft[f].trap}번</div>`).join('');
    bars('sBars', sc); const v = Object.entries(sc).filter(e => e[1] != null).sort((a, b) => a[1] - b[1]);
    const TIP = { scan: '다음 세트에서는 패스가 나에게 출발하는 순간마다 Z 또는 C 를 한 번씩 눌러 보세요.', body: '다음 세트에서는 공이 굴러오는 동안 골반을 앞쪽으로 반쯤 여는 데만 집중해 보세요.', touch: '다음 세트에서는 공이 온 쪽의 반대 발로 받아, 압박 반대쪽으로 첫 터치를 놓아 보세요.', foot: '다음 세트에서는 차기 전에 겨냥점 양옆의 호가 굵은 쪽 발을 골라 보세요.', choice: '다음 세트에서는 받기 전에 열린 동료 두 명을 정해 두고 그중 하나를 고르세요.', exec: '다음 세트에서는 받는 동료 옆에 상대가 있는지까지 보고 차세요.' };
    $('sTip').textContent = v.length ? TIP[v[0][0]] : ''; $('quizOut').textContent = '';
    $('quiz').innerHTML = T.FORMS.map(f => `<button type="button" data-v="${f}" aria-pressed="false">${NAMES[f]}</button>`).join('');
    const WHY = { '442': '최전방 두 명이 나란히 두 센터백을 맡고, 측면 미드필더가 풀백에게 나왔습니다. 두 공격수 사이와 뒤의 수비형 미드필더 자리가 비기 쉽습니다.', '4231': '최전방 한 명이 센터백을 압박하고, 바로 뒤 한 명이 우리 수비형 미드필더를 붙잡았습니다. 반대쪽 센터백과 두 번째 미드필더가 비기 쉽습니다.', '4141': '최전방은 한 명뿐이고, 미드필더 네 명 가운데 한 명이 튀어나와 압박했습니다. 센터백이 몰고 나갈 공간과, 튀어나온 선수의 뒤가 비기 쉽습니다.' };
    $('quiz').onclick = e => { const b = e.target.closest('button'); if (!b || $('quizOut').textContent) return; b.setAttribute('aria-pressed', 'true'); $('quizOut').textContent = (b.dataset.v === set.opp ? '맞았습니다. ' : `정답은 ${NAMES[set.opp]}입니다. `) + WHY[set.opp]; };
  }

  /* ------------------------------------------------ 켜기 */
  board();
  const fail = t => { $('boot').textContent = t; $('go').disabled = true; };
  if (!window.THREE) fail('3D 라이브러리를 불러오지 못했습니다. 새로고침해 주세요.');
  else try {
    V = BU.View(view, { mobile: coarse }); const fit = () => { V.resize(); if (state === 'review' && film) film.draw(); }; fit(); new ResizeObserver(fit).observe(view); addEventListener('resize', fit);
    show('menu'); demo(); $('boot').hidden = true; requestAnimationFrame(frame); if (coarse) $('help').open = false;
  } catch (e) { console.error(e); fail('이 브라우저에서는 3D 화면(WebGL)을 켤 수 없습니다. 다른 브라우저에서 열어 주세요.'); }
  /* 점검용 (tests/browser.js 가 쓴다) */
  BU.app = { get W() { return W; }, get state() { return state; }, get rev() { return rev; }, get set() { return set; }, eye, cfg, key, inp, footDown, footUp, get aim() { return aim; }, setNoLock: () => { noLock = true; } };
}
