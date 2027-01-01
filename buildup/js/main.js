/* 빌드업 시뮬레이터 — 입력 · 화면 표시 · 진행 */
{
  const BU = window.BU, { DEG, clamp, lerp, wrap, hyp, dist, yawTo, FOOT, kickPlan } = BU, T = BU.T;
  const $ = id => document.getElementById(id), body = document.body;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const coarse = BU.likelyTouch();                                   // 휴대폰·태블릿: 전체 화면, 진동, 60프레임 제한
  const NAMES = { '4231': '4-2-3-1', '4141': '4-1-4-1', '442': '4-4-2' }, KITS = { red: ['빨간색', '#c7262d'], white: ['흰색', '#f5f6f2'], black: ['검은색', '#1c1d21'] }, Tm = BU.Team, CK = BU.CK;

  /* ------------------------------------------------ 설정 (이 브라우저에만 남는다) */
  const cfg = { form: '4231', side: 'LCB', press: 1, speed: 1, len: 5, fit: true, calls: true, spot: true, map: true, def: true, sound: true, buzz: true, full: true, gaze: 'feet', slow: true, drill: false, role: 'player', tab: 'pat', ctab: 'team', pat: '', as: '', ckPat: '', ckRole: '', ckSide: 'R', ready: false, seeOpp: true, seeUs: true, hand: 'auto', tips: 0, tipLost: 0, hist: [] };
  try { Object.assign(cfg, JSON.parse(localStorage.getItem('bu4') || '{}')); } catch (e) { /* 저장소를 못 쓰면 기본값 */ }
  try { if (localStorage.getItem('bu4t') && !/"ready"/.test(localStorage.getItem('bu4') || '')) cfg.ready = true; } catch (e) { /* 무시 */ }       // 전부터 쓰던 사람에게는 자리를 다시 묻지 않는다
  let paced = !cfg.pace && cfg.speed === 0.6; if (!cfg.pace) { cfg.pace = 1; if (paced) cfg.speed = 1; }       // 예전 기본값 60% 로 쓰던 사람은 실제 속도로 한 번 옮기고 알려 준다
  if (!T.ATTACK[cfg.form]) cfg.form = '4231'; if (cfg.ctl && cfg.ctl !== 'hands') { cfg.drill = false; cfg.tips = 0; } for (const k of ['ctl', 'tilt', 'sens', 'tipDef']) delete cfg[k]; if (cfg.keys !== 6) { cfg.keys = 6; cfg.drill = false; }       // 없어진 조작 방식을 쓰던 사람은 조작 연습부터 (keys 5: 왼쪽 원 하나와 오른쪽 단추 다섯 · 6: 줄 곳을 왼쪽 원으로 가리킨다)
  const save = () => { try { localStorage.setItem('bu4', JSON.stringify(cfg)); } catch (e) { /* 무시 */ } };
  /* 우리 팀(team.js): 이름 · 유니폼 · 선수 · 패턴, 그리고 패턴 기록. 이것도 이 브라우저에만 남고, 팀 코드로 옮긴다 */
  const S = BU.Skill, read = k => { try { return JSON.parse(localStorage.getItem(k) || '{}'); } catch (e) { return {}; } }, team = Tm.clean(read('bu4t')), rec = Tm.cleanRec(read('bu4r'));
  if (!team.players.length) team.players = [S.clean({ name: '나', no: 4, pos: cfg.side })];
  const store = (k, o) => { try { localStorage.setItem(k, JSON.stringify(o)); } catch (e) { toast('이 브라우저에 저장하지 못했습니다', 2500); } }, saveTeam = () => store('bu4t', team), saveRec = () => store('bu4r', rec), me = () => team.players.find(p => p.id === team.me) || team.players[0];
  const fixSide = () => { if (!T.REAR(cfg.form).some(s => s.k === cfg.side)) cfg.side = 'LCB'; }; fixSide();       // 앞쪽 자리는 코치 패턴에서만
  let coach = null, C = Tm.look(team.color);                                          // 우리 유니폼에서 정한 색: 점 · 나 · 골키퍼 · 상대로 나올 수 있는 색
  const pickKit = () => C.rivals[Math.floor(Math.random() * C.rivals.length)], shirt = p => p.g === 'GK' ? [C.gk, C.gkInk] : [C.kit, C.ink];       // 상대 유니폼은 포메이션과 따로 뽑는다

  /* ------------------------------------------------ 상태 */
  let state = 'menu', W = null, V = null, set = null, seed = 1, last = 0, logAt = 0, rev = null, film = null;
  const eye = { look: 0, pitch: -0.07, p: -0.07, off: 0, yaw: 0 };
  /* glance 어깨 너머 확인 · up 고개 들기 · hip 정해 둔 골반 방향(없으면 공 쪽) · trap 받을 발 · stance [터치]로 연 몸(그 발 쪽. 공을 따라 돈다) · wide [터치]로 연 각도(더 돌아도 남는다) · hold 누르고 있는 패스 · armed 공이 오면 나갈 패스(논스톱. after 면 받자마자) · lock 겨누느라 돌린 원(놓거나 새로 돌릴 때까지 이동이 아니다) · snap 원에 손을 댄 때의 겨눔 · opened 논스톱이라 저절로 연 몸 · dauto 막을 때 몸을 여는 쪽 · push 원을 민 만큼 */
  let glance = null, up = 0, hip = null, trap = null, stance = null, wide = null, hold = null, armed = null, lock = null, snap = null, opened = false, dauto = 0, push = { x: 0, y: 0, r: 0 }, spotV = null, spotS = null, tempo = 1, drill = null;
  const inp = BU.emptyInput();
  let aim = { target: -1, see: false, side: false, d: 14, far: 14, yaw: 0, real: 0, long: false }, callT = 0, raise = new Set(), raiseAt = 0, menuT = 0;
  /* 휴대폰의 '뒤로': 앱을 나가지 않고 한 칸씩 물러난다. 경기 → 일시정지 → 메뉴, 리뷰 → 메뉴, 그리기 → 저장하고 메뉴 */
  let held = false; const hook = () => { if (held) return; try { history.pushState({ bu: 1 }, ''); held = true; } catch (e) { /* 막힌 곳에서는 그대로 */ } };
  addEventListener('popstate', () => { if (!held) return; held = false; if (state === 'menu') return; if (state === 'edit') coach.back(); else if (state === 'ckedit') coach.corner.back(); else if (state === 'play') pause(); else toMenu(); if (state !== 'menu') hook(); });
  const show = s => { if (s !== 'menu') hook(); state = s; body.dataset.state = s; for (const id of ['menu', 'edit', 'ckedit', 'review', 'summary', 'pause']) $(id).hidden = id !== s; $('hud').hidden = !(s === 'play' || s === 'pause'); if (s !== 'play' && document.pointerLockElement) document.exitPointerLock(); };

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
    const pos = T.ATTACK[cfg.form].map(s => ({ s, x: s.m[1] * (s.g === 'CB' ? 1.4 : 1) + 34, y: 56 - (s.m[0] + 36) * 0.7 + (s.g === 'CB' ? 2.5 : 0), me: s.k === cfg.side }));
    $('board').innerHTML = `<svg viewBox="-6 0 80 65"><g fill="none" stroke="#fff" stroke-opacity=".55" stroke-width=".35"><path d="M0 -4V63H68V-4"/><path d="M13.8 63V51H54.2V63"/><path d="M24.8 63V58H43.2V63"/><path d="M0 34H68"/><circle cx="34" cy="34" r="7.6"/></g>` +
      pos.map(p => `<circle cx="${p.x}" cy="${p.y}" r="${p.me ? 3.9 : 3.1}" fill="${p.me ? C.me : shirt(p.s)[0]}" stroke="${p.me ? '#fff' : C.line}" stroke-width=".45"/><text x="${p.x}" y="${p.y + 1.15}" text-anchor="middle" font-family="Archivo,Arial" font-weight="800" font-size="3.2" fill="${p.me ? C.meInk : shirt(p.s)[1]}">${p.me ? me().no : Tm.numbers(team, me().no)[p.s.k] || p.s.no}</text><text x="${p.x}" y="${p.y + 6.6}" text-anchor="middle" font-family="Archivo,Arial" font-weight="800" font-size="2.7" fill="#fff">${p.s.lab}</text>`).join('') + '</svg>';
  }
  const refresh = () => { board(); demo(); };
  /* 첫 화면: 선수 메뉴와 코치 메뉴를 나눈다. 잠그는 것은 아니다 — 이 폰 안의 자료뿐이라 비밀번호는 뜻이 없다 */
  const TABS = { player: [['pat', '빌드업', 'tabPat'], ['ck', '코너킥', 'tabCk'], ['me', '내 정보', 'tabMe'], ['set', '설정', 'tabSet']], coach: [['team', '1 팀', 'tabTeam'], ['roster', '2 선수단', 'tabRoster'], ['plan', '3 빌드업', 'tabPlan'], ['ckplan', '4 코너킥', 'tabCkPlan'], ['share', '5 보내기', 'tabShare']] };
  /* 빌드업 메뉴 안의 두 가지: 약속된 순서를 외우는 패턴 연습과, 정답 없이 스스로 정하는 자유 연습. 예전에는 자유 연습이 따로 있는 메뉴였다 */
  const PRAC = [['pat', '패턴 연습', 'tabPat'], ['play', '자유 연습', 'tabPlay']]; if (cfg.tab === 'play') { cfg.tab = 'pat'; cfg.prac = 'play'; } if (!PRAC.some(q => q[0] === cfg.prac)) cfg.prac = 'pat';
  const tabs = () => { const now = cfg.role === 'coach' ? cfg.ctab : cfg.tab, bu = cfg.role === 'player' && now === 'pat', free = bu && cfg.prac === 'play'; for (const r in TABS) for (const [k, , id] of TABS[r]) $(id).hidden = r !== cfg.role || k !== now; $('fPrac').hidden = !bu; $('tabPlay').hidden = !free; if (free) $('tabPat').hidden = true; $('menu').scrollTop = 0; if (state === 'menu' && free) board(); if (coach) coach.drawAll(); };
  const roles = () => { const c = cfg.role === 'coach', L = TABS[c ? 'coach' : 'player'], k = c ? 'ctab' : 'tab'; if (!L.some(t => t[0] === cfg[k])) cfg[k] = L[0][0]; seg('fTab', L, k, tabs); seg('fPrac', PRAC, 'prac', tabs); $('fTab').setAttribute('aria-label', c ? '감독/코치 메뉴' : '선수 메뉴'); tabs(); };
  if (!TABS[cfg.role]) cfg.role = 'player';
  const sides = () => seg('fSide', T.REAR(cfg.form).map(s => [s.k, /^(CM|ST)[LR]$/.test(s.k) ? (s.k.endsWith('L') ? '왼쪽 ' : '오른쪽 ') + s.lab : s.lab]), 'side', refresh);
  seg('fRole', [['player', '선수'], ['coach', '감독/코치']], 'role', roles); roles();
  const forms = () => seg('fForm', T.FORMS.map(f => [f, NAMES[f]]), 'form', () => { fixSide(); sides(); refresh(); }); forms(); sides();
  seg('fPress', [[0, '없음'], [1, '낮음'], [2, '보통'], [3, '높음']], 'press');
  seg('fSpeed', [[0.6, '천천히 60%'], [0.8, '80%'], [1, '실제 100%']], 'speed');
  const rate = () => drill ? 0.6 : cfg.speed;                         // 조작 연습은 늘 천천히
  seg('fLen', [[1, '1'], [3, '3'], [5, '5'], [8, '8']], 'len');
  const applyHand = () => { body.dataset.hand = cfg.hand; };
  seg('fHand', [['low', '아래'], ['auto', '가운데'], ['high', '위']], 'hand', applyHand); applyHand();
  const aids = () => { $('fAid').innerHTML = [['fit', '성공 가능성 표시 (패스 버튼의 숫자와 흰 테두리)'], ['calls', '동료 콜 (“맨 온!”, 손 들기)'], ['spot', '내가 가면 좋은 자리 (바닥의 흰 원)'], ['map', '미니맵 (내 앞뒤 20m)'], ['seeOpp', '상대는 방금 본 선수만 미니맵에 (본 자리에 2초)'], ['seeUs', '우리 팀도 방금 본 선수만 미니맵과 패스 안내에 (3초. 미니맵의 포백은 흐리게 남음)'], ['def', '공을 뺏기면 3~4초 수비까지 이어서 하기'], ['slow', '공이 닿기 직전과 받은 직후 1초를 조금 느리게'], ['sound', '소리']].concat(coarse ? [['buzz', '진동'], ['full', '전체 화면으로 하기 (접은 화면은 가로로)']] : []).map(([k, t]) => `<label><input type="checkbox" id="aid-${k}" data-k="${k}" ${cfg[k] ? 'checked' : ''}>${t}</label>`).join(''); };
  $('fAid').onchange = e => { cfg[e.target.dataset.k] = e.target.checked; save(); };
  const kb = s => s.split(' ').map(k => `<kbd>${k}</kbd>`).join(' ');
  /* 조작법. 컴퓨터에서는 같은 일을 하는 글쇠를 먼저 보여 준다 */
  const HELP = [
    ['원 밀기 (왼손)', '미는 쪽으로 움직입니다. 위로 밀면 앞입니다. 공이 닿는 순간 밀고 있던 쪽으로 첫 터치가 나갑니다. 공이 조금 옆으로 와도 발은 저절로 맞춥니다'],
    ['원으로 겨누기', '패스는 원이 가리키는 동료에게 갑니다. 화면에 보이는 그대로, 위가 화면 한가운데입니다. 원을 놓고 있으면 내 몸 정면의 동료입니다. 패스를 누르고 있는 동안에는 원이 줄 곳만 바꾸고 발은 하던 대로 갑니다. 그래서 왼쪽으로 몰면서 오른쪽 동료에게 줄 수 있습니다. 패스하고 나서 다시 움직이려면 원을 놓았다가 밀거나 다른 쪽으로 돌리세요'],
    ['원 쓸기 (서 있을 때)', '왼쪽이나 오른쪽으로 짧게 휙 쓸면 그쪽 어깨 너머를 보고 돌아옵니다. 위로 쓸면 고개만 듭니다. 쓸어도 겨눈 동료는 바뀌지 않습니다. 공을 기다릴 때는 오른손이 터치와 패스를 눌러야 하니 왼손으로 쓰는 편이 빠릅니다'],
    ['보기 (움직일 때)', '원을 밀며 움직이거나 공을 몰 때 오른손으로 [왼쪽 보기]나 [오른쪽 보기]를 누르면, 멈추지 않고 그쪽 어깨 너머를 봅니다. 톡 누르면 잠깐 보고 돌아오고, 누르고 있으면 1초까지 더 봅니다. 접은 가로 화면에는 자리가 없어 버튼이 없습니다. 대신 오른쪽 버튼 옆의 빈 곳을 휙 쓸면 됩니다'],
    ['본 동료만 보입니다', '패스 안내와 이름, 화살표에는 3초 안에 본 동료만 나옵니다. 보지 않은 쪽으로도 줄 수 있지만 누가 있는지는 “안 본 쪽”으로만 뜹니다. 공이 오기 전에 한 번씩 봐 두세요'],
    ['터치 (오른손)', '공이 오기 전에 누르면 그 발로 받고, 몸도 그 발 쪽으로 반쯤 열립니다. 동료가 주기 전에 미리 눌러 두면 공을 따라 연 자세를 지킵니다. 같은 버튼을 한 번 더 누를 때마다 그쪽으로 45도 더 돕니다. 공이 오는 동안은 공이 옆에 보이는 만큼만 돌고 받은 뒤에 마저 돕니다. 공이 화면 밖이면 가장자리에 “공 ▶”이 뜹니다. 공을 받은 뒤에는 [왼쪽으로 돌기]·[오른쪽으로 돌기]가 됩니다. 취소는 불이 켜진 버튼을 길게 누르기입니다. 누르지 않으면 공에서 가까운 발로 받습니다'],
    ['공 줘!', '동료가 공을 가진 동안 가운데에 나옵니다. 누르면 나에게 다시 달라고 부릅니다. 패스길이 열려 있고 상대가 붙어 있지 않으면 바로 줍니다. 못 주면 까닭을 알려 주고, 3초 안에 비켜서면 그때 줍니다. 패턴 연습에서는 내가 받을 차례에만 나옵니다'],
    ['숏패스 · 롱패스', '버튼에 적힌 발로 찹니다. 받은 발과 달라도 됩니다. 눌렀다 떼면 나갑니다. 누르고 있는 동안 가운데에 방향 안내가 뜨고, 왼손 원으로 줄 동료를 바꿀 수 있습니다. 세기는 저절로 맞으니 오래 누를 필요가 없습니다. 같은 방향에 둘이 겹치면 숏패스는 가까운 동료, 롱패스는 먼 동료에게 갑니다. 밝은 부채꼴은 그 발로 편하게 줄 수 있는 쪽이고, 벗어날수록 버튼의 숫자가 내려갑니다. 엄지를 버튼 밖으로 뺐다가 떼면 취소입니다. 롱패스는 능력표에서 롱패스가 더 나은 발로 찹니다'],
    ['받자마자 패스', '[터치]를 누른 뒤에는 공이 오는 동안 패스를 미리 누를 수 있습니다. 원으로 줄 동료를 가리키고 떼 두면, 공을 잡아 놓는 대로 나갑니다. 공이 닿을 때까지 떼지 않고 이어서 눌러도 됩니다'],
    ['논스톱', '[터치]를 누르지 않고 합니다. 공이 오기 전에 패스를 누르고, 원으로 줄 동료를 가리키고, 뗍니다. 몸이 그 동료 쪽으로 저절로 열리고, 공이 닿는 순간 바로 찹니다. 일찍 정할수록 몸이 더 열려 정확합니다. 떼지 않고 누르고 있어도 닿는 순간 나갑니다. 그 사이에 [터치]를 누르면 받아 놓고 차는 것으로 바뀝니다'],
    ['버튼의 숫자', '지금 몸 방향과 거리, 압박에서 그 발로 성공할 가능성입니다. 선수 능력표에서 나옵니다'],
    ['뺏긴 뒤', '고개는 저절로 공을 따라갑니다. 흰 원이 멀면 그쪽으로 원을 끝까지 미세요. 몸을 돌려 전력으로 뜁니다. 가까워지면 저절로 공을 보며, 우리 골문이 보이는 쪽으로 몸을 반쯤 열고 옆걸음으로 막습니다. [터치]가 [뻗기]로 바뀌는데, 흰 테두리가 켜지면 눌러서 그 발을 뻗습니다'],
    ['코너킥', '원을 밀어 흰 원으로 가고, 신호를 들으면 뜁니다. 공이 닿기 직전에 [터치] 자리의 버튼(헤더 · 슛 · 흘리기)을 한 번 누릅니다. 차는 사람은 패스와 같습니다: 발 버튼을 누른 채 원으로 보낼 곳을 고르고, 뗍니다. 가운데 지도의 위쪽이 골문이고, 원을 놓고 있으면 골문 앞 가운데로 갑니다. 엄지를 버튼 밖으로 빼면 취소입니다'],
    ['흰 원', '지금 가면 좋은 자리입니다. 공을 뺏긴 뒤에는 막을 자리입니다'],
    ['미니맵', '위가 상대 골문이고 내 앞뒤 20m 를 보여 줍니다. 주황이 나, 파랑이 우리, 나머지가 상대입니다. 고개를 돌려 본 선수만 본 자리에 남았다가 흐려지며 사라집니다(우리 팀 3초, 상대 2초. 상대가 더 많이 움직입니다). 우리 포백은 흐리게 늘 보입니다. 점선은 지금 패스할 동료입니다']
  ], KEYHELP = [
    [kb('W A S D'), '원 밀기 (화면의 원과 버튼을 마우스로 눌러도 됩니다)'], [kb('U I'), '왼발·오른발 터치. 몸도 그쪽으로 열립니다. 한 번 더 누르면 45도 더, 길게 누르면 취소. 공을 가진 동안에는 돌기, 뺏긴 뒤에는 발 뻗기'], [kb('J K'), '왼발·오른발 숏패스. 누른 채 W A S D 로 줄 동료를 가리키고 뗍니다. 가리키지 않으면 정면의 동료'], [kb('M'), '롱패스'], [kb('Z C'), '왼쪽·오른쪽 보기. 누르고 있으면 1초까지 더 봅니다. ' + kb('↑') + ' 는 고개 들기'],
    [kb('Space'), '공 줘! 동료에게 다시 달라고 부르기'], [kb('← →'), '누르고 있는 패스의 동료 바꾸기. ' + kb('↓') + ' 를 누른 채 떼면 취소'], [kb('P'), '일시정지']
  ];
  $('keys').innerHTML = (coarse ? [] : KEYHELP).concat(HELP).map(([a, b]) => `<b>${a}</b><span>${b}</span>`).join(''); $('help').open = !coarse;
  if (!coarse) Object.assign(BU.HINT, { scan: 'Z·C 키', turn: 'U·I 키로', trap: 'U·I 키로', one: '공이 오기 전에 패스 키를 눌러' });

  /* 설정 화면 뒤에서 실제 경기를 돌린다: 내 자리의 눈높이 */
  function dress() { C = Tm.look(team.color); if (V) V.team(C, team.name); $('club').textContent = team.name; board(); demo(); }       // 유니폼이나 팀 이름이 바뀌었을 때
  function demo() {
    if (!V || state !== 'menu') return; seed = (Math.random() * 1e9) | 0;
    W = BU.create({ form: cfg.form, side: cfg.side, oppForm: T.FORMS[seed % 3], press: 1, kit: pickKit(), no: me().no, nos: Tm.numbers(team, me().no), seed }); V.load(W); logAt = 0; menuT = 0; eye.look = 0; eye.pitch = -0.05;
  }

  /* ------------------------------------------------ 시작 */
  function newSet() {
    if (!cfg.drill) { startDrill(); return; }
    set = { opp: T.FORMS[Math.floor(Math.random() * 3)], kit: pickKit(), len: cfg.len, n: 0, list: [] }; big(); nextSeq(); }
  function reset() { hip = hold = armed = lock = snap = trap = stance = wide = glance = spotV = spotS = null; opened = false; up = dauto = 0; tempo = 1; fan.hidden = true; body.classList.remove('aim'); $('tag').textContent = ''; eye.look = W.user.yaw; eye.pitch = -0.07; eye.off = 0; mapX = null; turnN = 0; TC.reset(); inp.kick = null; inp.run = false; callT = 0; raise.clear(); }
  function nextSeq(again) {
    if (!again) { set.n++; seed = (Math.random() * 1e9) | 0; }
    if (set.ck) return nextCorner(again);
    const sc = set.scene, base = { press: cfg.press, kit: set.kit, skill: me(), no: me().no, nos: Tm.numbers(team, me().no), seed };
    W = BU.create(sc ? Object.assign(base, { scene: sc, as: set.as, calm: set.guide }) : Object.assign(base, { form: cfg.form, side: cfg.side, oppForm: set.opp, def: !!cfg.def })); V.load(W); logAt = 0; reset();
    $('seq').textContent = sc ? (set.guide ? '익히기' : '시험') + ` · ${W.user.lab}` : `시퀀스 ${set.n} / ${set.len}`; show('play'); snd.start(); snd.amb(true); $('coach').hidden = !(sc && set.guide); $('skip').hidden = true;
    const src = W.P[W.ball.owner]; if (sc) { $('toast').style.opacity = 0; if (!set.guide) toast('시험입니다. 표시가 없고, 상대가 실제로 끊습니다', 2600); told(); return; }
    const tip = cfg.tips < TIPS.length ? TIPS[cfg.tips++] : ''; if (tip) save();
    toast(`${BU.josaI(src.lab)} 공을 갖고 있습니다. ` + (tip || (set.n === 1 ? `상대는 ${KITS[set.kit][0]} 유니폼입니다` : '받기 전에 주변을 보고 몸을 여세요')), tip ? 4200 : 3200); told();
  }
  const TOLD = ['', '', '', '', '줄 곳은 왼손 원으로 가리킵니다. 오른손은 눌렀다 떼기만 하면 됩니다', '움직이는 중에는 오른손 [왼쪽\u00a0보기]·[오른쪽\u00a0보기]를 누르세요. 멈추지 않고 어깨 너머를 봅니다'];
  const told = () => { if (paced && !drill) { paced = false; save(); toast('경기 속도를 실제 속도로 바꿨습니다. [설정]에서 늦출 수 있습니다', 4200); } else if (!(cfg.tipOpen >= TOLD.length) && cfg.drill && !drill) { const n = Math.max(4, cfg.tipOpen || 0); cfg.tipOpen = n + 1; save(); toast(n === 5 && innerHeight < 560 ? '움직이는 중에는 오른손으로 오른쪽 빈 곳을 휙 쓸면 멈추지 않고 볼 수 있습니다' : TOLD[n], 5600); } };       // 조작이 바뀐 것을 모르거나 조작 연습을 건너뛴 사람에게 한 번
  /* 코너킥 한 번. 섞어서 시험이면 전술을 무작위로 고르고, 무엇인지는 키커의 신호로만 알려 준다 */
  function nextCorner(again) {
    const q = set.ck, c = team.ck, who = {}; if (again && !q.guide) seed = (Math.random() * 1e9) | 0; if (q.mix) q.t = q.mix[Math.floor(Math.random() * q.mix.length)]; for (const r of CK.ALL) { const p = team.players.find(p => p.id === c.who[r] && p.name !== '나'); if (p && p.id !== me().id) who[r] = p; }
    W = CK.create({ t: q.t, c, role: q.role, side: q.side, calm: q.guide, who, skill: me(), no: me().no, kit: set.kit, seed }); V.load(W); logAt = 0; reset(); eye.look = W.user.yaw;
    $('seq').textContent = `${q.guide ? '익히기' : '시험'} · ${CK.ko(q.role)}`; show('play'); snd.start(); snd.amb(true); $('coach').hidden = !q.guide; $('skip').hidden = true; $('toast').style.opacity = 0;
    if (q.guide) { if (!cfg.drill && q.role !== 'K') toast('원을 흰 원 쪽으로 밀면 움직입니다', 3200); } else toast(q.role === 'K' ? (q.mix ? `이번에는 ‘${q.t.call}’ ${q.t.name}입니다` : '시험입니다. 발 버튼을 누른 채 원으로 보낼 곳을 고르고, 떼세요') : q.mix ? '시작 자리로 가서 신호를 들으세요. 어느 전술인지는 신호로만 압니다' : `시험입니다. 시작 자리로 가서 ‘${q.t.call}’ 신호를 기다리세요`, 3000);
  }
  const TIPS = ['공이 오기 전에 원을 휙 쓸어 어깨 너머를 보세요. 움직이는 중이면 오른손 [보기] 버튼입니다', '[터치]를 누르면 받을 발과 몸 열기가 한 번에 됩니다. 한 번 더 누르면 더 돕니다', '패스는 왼손 원이 가리키는 동료에게 갑니다. 원을 놓고 있으면 정면의 동료입니다', '[터치]를 누른 뒤 공이 오는 동안 패스를 미리 누르면, 받자마자 나갑니다', '[터치] 없이 공이 오기 전에 패스를 누르면 논스톱입니다', '몰면서 패스를 누르면 발은 가던 쪽으로 계속 갑니다. 그동안 원으로 줄 동료를 고르세요', '패스 안내에는 방금 본 동료만 이름이 나옵니다. 공이 오기 전에 한 번씩 쓸어서 봐 두세요'];
  /* 휴대폰에서는 전체 화면으로. 접은 폴드(좁은 화면)는 가로가 훨씬 넓게 보여 가로로 고정을 시도한다. 막혀 있으면 그대로 한다 */
  let wasFull = false, calm = 0;                                     // calm: 이때까지의 크기 변화는 전체 화면·가로 고정 때문이다
  function big() {
    calm = performance.now() + 2500; if (!coarse || !cfg.full || document.fullscreenElement || !document.documentElement.requestFullscreen) return;
    try { document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => { wasFull = true; const o = screen.orientation; if (!o || !o.lock) return; if (Math.min(screen.width, screen.height) < 560) return o.lock('landscape'); }).catch(() => {}); } catch (e) { /* 막힌 화면에서는 그대로 */ }
  }
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && wasFull) { wasFull = false; if (state === 'play') pause(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') pause(); });
  const buzz = ms => { if (coarse && cfg.buzz && navigator.vibrate) try { navigator.vibrate(ms); } catch (e) { /* 무시 */ } };
  let toastT = 0; const toast = (t, ms) => { $('toast').textContent = t; $('toast').classList.remove('sign'); $('toast').style.opacity = 1; toastT = performance.now() + (ms || 1600); };

  /* ------------------------------------------------ 입력 */
  const view = $('view'); view.addEventListener('contextmenu', e => e.preventDefault());
  function pause() { if (state !== 'play') return; hold = lock = snap = glance = null; inp.kick = null; fan.hidden = true; body.classList.remove('aim'); TC.reset(); show('pause'); snd.amb(false); }
  $('resume').onclick = () => { big(); show('play'); snd.start(); snd.amb(true); };
  $('btnPause').onclick = pause;
  const has = () => W && W.ball.owner === W.user.i;
  /* 코너킥의 단추(터치 둘): 키커는 패스와 같이 누른 채 원으로 보낼 곳을 고르고, 뗀다. 나머지는 공이 닿기 직전에 한 번 누른다 */
  const ckDown = foot => { if (state !== 'play' || W.ck.st === 'end' || hold) return; if (W.user.k === 'K') { if (W.ck.st === 'set') { hold = { foot, kind: 'long', t: performance.now(), target: -1, off: false, ang: null, slid: false, to: CK.pick(W, null), look: 0, own: false, go: null, mv: { x: 0, z: 0 } }; circle(); buzz(6); } } else { inp.act = { side: foot }; buzz(10); } };
  const ckUp = (foot, bad) => { if (!hold || hold.foot !== foot) return; const q = hold; hold = null; if (bad || q.off) return toast('킥을 거뒀습니다', 700); if (!q.to) return toast('그쪽에는 보낼 곳이 없습니다', 1200); inp.kick = { foot, at: q.to.at }; };
  addEventListener('keydown', e => { if (state === 'play' && (e.code === 'KeyP' || e.code === 'Escape')) pause(); else if (state === 'review' && e.code === 'Space' && !/BUTTON|INPUT/.test(e.target.tagName)) { e.preventDefault(); $('play').click(); } });
  addEventListener('blur', pause);
  /* 롱패스를 차는 발: 능력표에서 롱패스가 더 나은 쪽. 같으면 오른발. 롱패스 단추는 이 발 하나뿐이다 */
  const strong = () => { const m = me(), sum = f => m[f].long.reduce((a, b) => a + b, 0); return sum('L') > sum('R') ? 'L' : 'R'; };
  const swivel = d => { hip = wrap((hip != null ? hip : W.user.yaw) + d * 45 * DEG); stance = null; opened = false; retarget(); buzz(6); };       // 몸을 45도 더
  /* 손짓(touch.js)이 뜻하는 일 */
  const TC = BU.Touch({
    playing: () => state === 'play', kicks: () => !!W.ck && W.user.k === 'K', lit: f => !has() && trap === f,
    /* [터치]를 길게: 없던 일로. 누르고 있던 패스는 논스톱이 된다 */
    drop: () => { trap = armed = hip = stance = wide = null; if (hold) hold.after = false; buzz(30); toast('터치를 취소했습니다', 900); },
    /* 어깨 너머를 본다. on: [보기]를 누르고 있는 동안(1초까지) 더 본다. right: 오른손으로 했다. from: 보는 중에 다시 부르면 지금 눈이 있는 데서 이어 돈다(처음부터 돌면 화면이 한 번에 100도 넘게 튄다) */
    glance: (d, on, right) => { const f = eye.off, far = 112 * DEG; glance = { d, t: 0, age: 0, on, y: W.user.yaw, from: f, lead: PEEK[0] * (Math.abs(f) < 0.03 ? 1 : clamp(Math.abs(d * far - f) / far, 0.25, 2)) }; if (on) buzz(6); if (drill) { drill.glance = true; drill.run = !!right && push.r > 0.3; } },
    unlook: d => { if (glance && glance.d === d) glance.on = false; },
    headUp: () => { up = 0.9; glance = null; },
    /* 방금 원으로 한 것은 쓸기였다: 겨눔을 손대기 전으로. 쓸고 있는 사이에 누른 패스면 원을 놓고 누른 것과 같다 */
    unaim: () => { if (hold && snap) { Object.assign(hold, snap.q === hold ? snap.was : { ang: null, slid: false, target: W.ck ? -1 : facing(hold.kind, hold.foot), to: W.ck && CK.pick(W, null) }); if (snap.q !== hold && !W.ck) decide(hold); } snap = lock = null; },
    call: () => { if (!asking()) return; inp.call = true; buzz(12); },
    press: (foot, act) => {
      if (W.ck) { if (act === 'trap') { ckDown(foot); if (hold) hold.act = act; } return; }
      if (W.phase === 'def') { if (act === 'trap') inp.tackle = foot; return; } if (W.phase !== 'live') return;       // 뺏긴 뒤에는 그 발을 뻗는다
      /* 터치: 받을 발과 몸 열기를 함께 정한다. 한 번 더 누르거나 공을 가진 동안에 누르면 그쪽으로 45도 더 돈다 */
      if (act === 'trap') {
        if (has() || trap === foot) return swivel(foot === 'R' ? 1 : -1); trap = foot; armed = null; buzz(8);
        stance = foot; hip = null; opened = false; openUp(); if (hold) hold.after = true; return;
      }
      /* after: 받을 발을 정해 두었으면 받은 뒤에 나가고, 아니면 논스톱 */
      if (hold) return; armed = null; hold = { foot, kind: act, t: performance.now(), target: null, off: false, slid: false, ang: null, after: !has() && !!trap, look: eye.look, own: has(), go: lock ? null : way(), mv: { x: inp.mv.x, z: inp.mv.z } }; if (drill && hold.after) drill.early = true;
      circle(); if (!hold.slid) hold.target = facing(act, foot); decide(hold); takeAim(); buzz(6);
    },
    release: (foot, act, bad) => {
      if (W.ck) { if (hold && hold.act === act) ckUp(foot, bad); return; }
      if (!hold || hold.foot !== foot || hold.kind !== act) return; const q = hold; hold = null; if (bad || q.off) { toast('패스를 거뒀습니다', 700); return; } if (drill && q.own && hyp(q.mv.x, q.mv.z) > 0.3) drill.moved = true;
      if (!(q.target >= 0)) { toast(q.slid ? '그쪽에 닿는 동료가 없습니다' : '정면에 닿는 동료가 없습니다. 원으로 줄 동료를 가리키세요', 1600); return; }
      const k = shot(q); if (has()) inp.kick = Object.assign(k, { prep: (performance.now() - q.t) / 1000 * rate() * tempo }); else if (W.phase === 'live') armed = Object.assign(k, { t: W.t, after: q.after });
    },
    slide: d => { if (W.ck) { if (hold && !hold.off) { const L = CK.drops(W), i = L.findIndex(p => hold.to && p.lab === hold.to.lab), n = L[i + d]; if (n) { hold.to = n; buzz(8); } } return; } slideTo(d); if (drill && hold) drill.slid = true; },
    cancel: (v, foot, act) => { if (!hold || foot != null && (hold.foot !== foot || (hold.act || hold.kind) !== act)) return; hold.off = v; buzz(v ? 16 : 8); }       // 엄지가 단추 밖으로 빠졌다(자판은 ↓). 다시 들어오면 되살아난다
  });
  seg('fGaze', [['feet', '발밑으로 내려감'], ['front', '앞을 봄']], 'gaze');
  $('go').onclick = newSet; $('toMenu').onclick = $('rMenu').onclick = $('sMenu').onclick = toMenu; function toMenu() { if (drill) stopDrill(); $('coach').hidden = true; snd.amb(false); if (document.fullscreenElement) { wasFull = false; document.exitFullscreen().catch(() => {}); } const t = editing; editing = null; if (t) { if (t.ck) coach.corner.edit(t.ck); else coach.open(t); return; } show('menu'); hist(); demo(); }
  $('next').onclick = () => { if (set.scene || set.ck) set.go[0](); else if (set.n >= set.len) summary(); else nextSeq(); };
  $('again').onclick = () => { if (set.scene || set.ck) return set.go[1](); set.list.pop(); nextSeq(true); }; $('newSet').onclick = newSet;

  /* ------------------------------------------------ 누구에게 줄까 */
  /* 원이 가리키는 동료. 원을 놓고 있으면 내 몸 정면에 가장 가까운 동료다(눈이 공을 따라가는 동안에도 흔들리지 않게 골반 방향으로 잰다).
     원 하나가 '갈 곳'과 '줄 곳'을 함께 뜻하므로, 꼬이지 않게 이렇게 가른다.
       누르기 전       원은 이동이다. 지금 누르면 누구에게 가는지는 이름과 화살표가 미리 알려 준다
       누르고 있는 동안 원은 줄 곳만 바꾼다. 발은 누르던 순간에 하던 대로 간다(몰던 쪽으로. 공이 오는 중이면 공에 맞춘다)
       뗀 뒤           겨누느라 돌린 원은, 놓거나 25도 넘게 새로 돌릴 때까지 이동이 아니다(lock). 이것이 없으면 준 쪽으로 0.7초에 1.1m 끌려간다
       휙 쓸기         어깨 너머를 보려던 것이므로 겨눔을 손대기 전으로 되돌린다(snap) */
  const TURN = 25 * DEG, way = () => push.r > 0.3 ? Math.atan2(push.x, push.y) : null;       // 원이 가리키는 쪽. 화면 기준이고 위가 0
  const toward = (q, a) => seek(q, wrap(a - front()), 60);       // 경기장 방향 a 에 가장 가까운 동료
  const decide = q => { q.at = W.t; q.miss = W.usList.filter(m => !m.user && W.t - m.seen >= MEMO[0]).map(m => m.i); q.knew = q.target >= 0 && known(W.P[q.target]); };       // 누구에게 줄지 정한 때와, 그때 보지 못한 동료들. 리뷰가 쓴다
  function circle() {
    const a = way(); if (push.r < 0.1) snap = null; else if (!snap) snap = { q: hold, was: hold && { ang: hold.ang, slid: hold.slid, target: hold.target, to: hold.to, at: hold.at, miss: hold.miss, knew: hold.knew } };
    if (!hold) { if (lock && (push.r < 0.1 || W.t > lock.end || a != null && Math.abs(wrap(a - lock.a)) > TURN)) lock = null; return; }
    if (a == null || hold.off) return; lock = hold.own && hold.go != null && Math.abs(wrap(a - hold.go)) < TURN ? null : { a, own: hold.own, mv: hold.mv, end: 1e9 };       // 몰던 쪽 그대로면 여전히 이동이다
    if (hold.ang != null && Math.abs(wrap(a - hold.ang)) < 6 * DEG) return; hold.ang = a; hold.slid = true;       // 엄지의 떨림(6도)은 넘긴다
    if (W.ck) { const to = CK.pick(W, a); if ((to && to.lab) !== (hold.to && hold.to.lab)) buzz(8); hold.to = to; return; }
    const t = toward(hold, hold.look + a); if (t === hold.target) return; hold.target = t; decide(hold); buzz(8); if (drill && t >= 0 && t !== facing(hold.kind, hold.foot)) drill.slid = true;
  }
  /* 누르고 있는 동안과 뗀 직후의 발 */
  const feet = q => q.own ? (has() ? q.mv : STILL) : has() || coming() ? STILL : q.mv, STILL = { x: 0, z: 0 };
  /* 논스톱: 고른 동료 쪽으로 몸을 저절로 연다. 공이 온 쪽에서 80도까지다. 도는 데 시간이 걸리므로 일찍 정할수록 더 열린다. 거두면 다시 공을 본다 */
  function openFor() {
    const q = has() || trap || W.ck || W.phase !== 'live' ? null : hold ? (hold.off ? null : hold) : armed; if (!q || !(q.target >= 0)) { if (opened) hip = null; opened = false; return; }
    const u = W.user, b = W.ball, src = coming() && b.owner < 0 && hyp(b.vx, b.vz) > 1 ? Math.atan2(-b.vz, -b.vx) : yawTo(u, b); hip = wrap(src + clamp(wrap(yawTo(u, W.P[q.target]) - src), -80 * DEG, 80 * DEG)); stance = wide = null; opened = true;
  }
  /* [터치]로 여는 몸: 고른 발이 공에서 먼 발이 되게, 공을 옆 45~80도에 두고 선다(등 뒤에서 오면 88도까지). 그 안에서 앞쪽(패턴에서는 공과 다음 동료의 가운데)이 가장 잘 보이는 각도다. 공을 가진 동료가 움직이면 따라 돈다 */
  function openUp() {
    const u = W.user, b = W.ball; if (!stance || has() || hip != null && b.owner < 0 && dist(b, u) < 4) return;
    const a = yawTo(u, b), s = stance === 'R' ? 1 : -1, f = W.scene ? BU.Scene.face(W) : null, e = wrap((f == null ? 0 : f) - a) * s / DEG; const q = e < -113 ? e + 360 : e; wide = clamp(Math.max(Math.min(q, 80), q - 92), 45, 88); hip = wrap(a + s * wide * DEG);
  }
  const front = () => hip != null ? hip : has() && W.ctrl && W.ctrl.state === 'touch' && W.ctrl.turnTo != null ? W.ctrl.turnTo : W.user.yaw;
  /* q(발·숏롱)로 닿는 동료 가운데 몸 정면에서 a 만큼 튼 쪽에 가장 가까운 사람. lim 도보다 벗어나면 없다.
     14도 안에 겹치면 숏패스는 가까운 동료, 롱패스는 먼 동료다. 누가 더 열렸는지는 골라 주지 않는다: 그것을 보는 것이 연습이다 */
  const near = (q, m) => { const d = dist(W.user, m); return !m.user && d > (q.kind === 'long' ? 14 : 3) && d < S.reach(me(), q.foot, q.kind) * 1.1; };
  const same = (p, q) => Math.abs(wrap(p.e - q.e)) < 14 * DEG, first = (q, p, o) => q.kind === 'long' ? p.d > o.d : p.d < o.d;
  const around = q => { const u = W.user, f = front(); return W.usList.filter(m => near(q, m)).map(m => ({ i: m.i, m, d: dist(u, m), e: wrap(yawTo(u, m) - f) })); };
  function seek(q, a, lim) {
    const L = around(q); let b = null, bc = lim * DEG; for (const o of L) { const c = Math.abs(wrap(o.e - a)) - (o.i === aim.target ? 4 * DEG : 0); if (c < bc) { bc = c; b = o; } } if (!b) return -1;
    return L.reduce((p, o) => same(o, b) && first(q, o, p) ? o : p, b).i;
  }
  /* 원을 놓고 있을 때의 동료: 정면 34도 안, 없으면 75도 안에서 정면에 가장 가까운 사람. 아직 누르기 전이면 숏패스로, 정면에 숏패스로 닿는 사람이 없으면 롱패스로 본다 */
  function facing(kind, foot) { const q = { kind: kind || 'short', foot: foot || strong() }, t = seek(q, 0, 34), far = t >= 0 || kind ? -1 : seek({ kind: 'long', foot: strong() }, 0, 34); return t >= 0 ? t : far >= 0 ? far : seek(q, 0, 75); }
  /* 누르고 있거나 미리 걸어 둔 패스가 있는데 몸을 돌렸다: 새 정면의 동료로. 원으로 고른 동료는 그대로 둔다 */
  function retarget() { const q = hold || armed; if (!q || q.slid) return; const t = facing(q.kind, q.foot); if (t >= 0 && t !== q.target) { q.target = t; decide(q); if (q === armed) q.point = { x: W.P[t].x, z: W.P[t].z }; } }
  /* 지금 누르면(또는 이미 누른 것이) 누구에게 가나. see: 최근에 본 동료인가. 보지 않았으면 이름도 거리도 자리도 알려 주지 않는다. 보고 고른 동료의 이름은 3초가 지나도 고른 동안 남는다(자리는 본 자리). yaw·far 는 화면에 보일 방향과 거리(본 자리), real·d 는 실제 */
  function takeAim() {
    if (W.ck) { aim = { target: -1, see: false, side: false, d: 0, far: 0, yaw: eye.yaw, real: eye.yaw, long: false }; return; }
    const u = W.user, q = hold || armed, c = !q && !lock && (has() || coming()) ? way() : null, a = q ? (q.ang != null ? q.look + q.ang : front()) : c != null ? eye.look + c : front(), foot = strong();
    let t = q ? q.target : c == null ? facing() : toward({ kind: 'short', foot }, a); if (c != null && t < 0) t = toward({ kind: 'long', foot }, a);
    const m = t >= 0 ? W.P[t] : null, see = !!m && (known(m) || !!q && q.knew), p = see && recall(m);
    aim = { target: t, see, side: c != null || !!q && q.slid, d: m ? dist(u, m) : 14, real: m ? yawTo(u, m) : a, far: p ? dist(u, p) : 14, yaw: p ? yawTo(u, p) : wrap(a), long: !!q && q.kind === 'long' };
  }
  /* 자판의 ← →: 지금 겨눈 동료의 왼쪽(-1)·오른쪽(1) 옆 동료 */
  function slideTo(d) {
    if (!hold || hold.off) return; const L = around(hold).sort((p, q) => p.e - q.e), now = hold.target >= 0 ? wrap(yawTo(W.user, W.P[hold.target]) - front()) : 0, n = d > 0 ? L.find(o => o.e > now + 0.01) : L.filter(o => o.e < now - 0.01).pop(); if (n) { hold.target = n.i; hold.slid = true; decide(hold); buzz(8); }
  }
  /* 한 번의 패스. 세기는 엔진이 받을 동료의 발밑에 맞춘다. 정확도는 선수 능력표에서 나온다 */
  const shot = q => { const m = W.P[q.target]; return { foot: q.foot, kind: q.kind, target: q.target, firm: 0, point: { x: m.x, z: m.z }, at: q.at, miss: q.miss, knew: q.knew, slid: q.slid, ang: q.ang, look: q.look }; };

  /* ------------------------------------------------ 화면 표시 */
  const bc = $('body').getContext('2d');
  function drawBody() {
    /* 위가 내 몸의 정면이다. 발·공·시선·공이 오는 쪽이 모두 몸 기준으로 그려진다. */
    const x = bc, S = 336, c = S / 2, u = W.user, on = has(); x.clearRect(0, 0, S, S); x.save(); x.translate(c, c);
    x.fillStyle = 'rgba(12,34,20,.5)'; x.beginPath(); x.arc(0, 0, 164, 0, 7); x.fill();
    const up = a => a - Math.PI / 2;
    if (cfg.fit && W.phase !== 'def' && !W.ck) for (const [f, kd, r, w] of aim.long ? [['L', 'long', 150, 9], ['R', 'long', 138, 9]] : [['L', 'short', 150, 9], ['R', 'short', 138, 9]]) { const k = FOOT[f][kd]; x.lineWidth = w; x.lineCap = 'butt'; x.strokeStyle = f === 'L' ? 'rgba(88,208,248,.95)' : 'rgba(250,140,62,.95)'; x.beginPath(); x.arc(0, 0, r, up(k.lo * DEG), up(k.hi * DEG)); x.stroke(); }
    const h = wrap(eye.yaw - u.yaw); x.fillStyle = 'rgba(255,255,255,.2)'; x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, 128, up(h - V.half), up(h + V.half)); x.fill();
    const foot = (sx, col, act) => { x.save(); x.translate(sx, -16); x.fillStyle = col; x.globalAlpha = act ? 1 : 0.55; x.beginPath(); x.ellipse(0, 0, 13, 30, 0, 0, 7); x.fill(); if (act) { x.lineWidth = 5; x.strokeStyle = '#fff'; x.stroke(); } x.restore(); };
    const D = W.phase === 'def' ? W.def : null, rc = f => D && cfg.fit && BU.TR.canReach(W, f), cur = on ? W.ctrl && W.ctrl.foot : D ? (rc('L') ? 'L' : rc('R') ? 'R' : null) : trap;
    if (D) {                                                          // 우리 골문이 있는 쪽. 공 화살표와 반대편에 두는 것이 막는 자리다
      x.save(); x.rotate(wrap(yawTo(u, BU.TR.GOAL) - u.yaw)); x.strokeStyle = '#ffe27a'; x.lineWidth = 9; x.lineJoin = 'miter'; x.beginPath(); x.moveTo(-38, -106); x.lineTo(-38, -142); x.lineTo(38, -142); x.lineTo(38, -106); x.stroke(); x.fillStyle = 'rgba(255,226,122,.3)'; x.fillRect(-34, -138, 68, 32); x.restore();
      const ds = D.spot ? dist(D.spot, u) : 0;                        // 갈 자리: 바닥의 고리가 등 뒤에 있어도 방향을 알 수 있게
      if (cfg.spot && ds > 1.2) { x.save(); x.rotate(wrap(yawTo(u, D.spot) - u.yaw)); x.strokeStyle = '#fff'; x.fillStyle = '#ffe27a'; x.lineWidth = 3; x.beginPath(); x.moveTo(0, -100); x.lineTo(-17, -66); x.lineTo(17, -66); x.closePath(); x.fill(); x.stroke(); x.restore(); }
    }
    if (!D && spotV && dist(spotV, u) > 2) { x.save(); x.rotate(wrap(yawTo(u, spotV) - u.yaw)); x.strokeStyle = '#15241b'; x.fillStyle = '#fff'; x.lineWidth = 3; x.beginPath(); x.moveTo(0, -100); x.lineTo(-15, -70); x.lineTo(15, -70); x.closePath(); x.fill(); x.stroke(); x.restore(); }       // 갈 자리의 방향
    foot(-25, '#45c8f5', cur === 'L'); foot(25, '#f0792a', cur === 'R');
    const own = shirt(u); x.fillStyle = own[0]; x.beginPath(); x.ellipse(0, 14, 46, 21, 0, 0, 7); x.fill(); x.lineWidth = 2; x.strokeStyle = C.line === '#ffffff' ? 'rgba(255,255,255,.75)' : C.line; x.stroke(); x.fillStyle = own[1]; x.font = '900 27px Archivo,Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(u.no, 0, 16);
    /* 지금 공이 닿으면 첫 터치가 나갈 쪽 */
    const td = on ? null : hyp(inp.mv.x, inp.mv.z) > 0.3 ? Math.atan2(inp.mv.z, inp.mv.x) : inp.face;
    if (td != null && W.pass && W.pass.to === u.i) { x.save(); x.rotate(wrap(td - u.yaw)); x.strokeStyle = x.fillStyle = '#ffe27a'; x.lineWidth = 7; x.beginPath(); x.moveTo(0, -40); x.lineTo(0, -84); x.stroke(); x.beginPath(); x.moveTo(0, -104); x.lineTo(-14, -80); x.lineTo(14, -80); x.fill(); x.restore(); }
    const b = W.ball, a = wrap(yawTo(u, b) - u.yaw), d = dist(u, b);
    if (d < 1.6) { const r = 24 + d * 44; x.fillStyle = '#fff'; x.strokeStyle = '#15241b'; x.lineWidth = 3; x.beginPath(); x.arc(Math.sin(a) * r, -Math.cos(a) * r - 6, 12, 0, 7); x.fill(); x.stroke(); }
    else { x.save(); x.rotate(a); const inc = (W.pass && W.pass.to === u.i) || D; x.fillStyle = inc ? '#fff' : 'rgba(255,255,255,.6)'; x.beginPath(); x.moveTo(0, inc ? -84 : -96); x.lineTo(-13, -118); x.lineTo(13, -118); x.fill(); x.restore(); }
    x.restore();
  }
  /* 내가 가야 할 자리 (바닥의 흰 원 · 몸 그림의 화살표 · 미니맵이 같은 값을 쓴다)
     코치 패턴이면 코치가 그린 자리, 빌드업이면 패스길이 열리고 상대에게서 떨어진 자리, 뺏긴 뒤에는 막을 길목 */
  function spotNow(dt) {
    if (drill) return drill.ring || null; if (W.ck) { const q = set.ck && set.ck.guide ? CK.spot(W) : null; return q && dist(q, W.user) > 0.7 ? q : null; } if (!cfg.spot) return null; const u = W.user;
    if (W.phase === 'def') return W.def.spot && dist(W.def.spot, u) > 1.2 ? W.def.spot : null; if (W.phase !== 'live') return null;
    if (W.scene) { if (!set.guide) return null; const q = BU.Scene.spot(W); return q && dist(q, u) > 0.8 ? q : null; }
    if (has() || (W.pass && W.pass.to === u.i)) { spotS = null; return null; }
    const q = T.userSpot(W), k = 1 - Math.exp(-dt * 3); if (!spotS) spotS = { x: q.x, z: q.z, on: false }; spotS.x += (q.x - spotS.x) * k; spotS.z += (q.z - spotS.z) * k;
    const d = dist(spotS, u); spotS.on = d > (spotS.on ? 1.3 : 2.4); return spotS.on ? spotS : null;
  }
  /* 미니맵: 위가 상대 골문. 내 앞뒤 20m 와 경기장 폭 전체를 창으로 삼아 양 팀과 공을 그린다.
     고개를 돌려 본 선수만, 마지막으로 본 자리에 남았다가 흐려지며 사라진다(기본). 우리 팀은 3초, 상대는 2초다: 3초 뒤면 우리 팀은 보통 1.8m, 상대는 4.2m 움직여 있다. 패스 안내와 이름도 같은 기억을 쓴다. 우리 포백은 늘 함께 움직이는 줄이라 흐리게 남긴다.
     상대는 번호 없이 유니폼 색 점으로만 — 포메이션 이름은 여전히 알려 주지 않는다 */
  const mc = $('map').getContext('2d'), MINI = { w: 74, h: 41 }, ORDER = { LB: 0, LCB: 1, RCB: 2, RB: 3 }; let mapX = null, mapKey = '', mapW = 0, mapH = 0, mapPts = [];
  const MEMO = [3, 2], memo = p => { const n = MEMO[p.team], a = W.t - p.seen; return a < n ? clamp((n - a) / n * 2, 0.3, 1) : 0; };       // 기억이 남은 정도. [우리, 상대]
  const known = m => !cfg.seeUs || W.t - m.seen < MEMO[0], recall = m => cfg.seeUs ? { x: m.sx, z: m.sz } : m;       // 최근에 본 동료인가 · 본 자리
  function drawMap(dt) {
    const on = cfg.map; body.classList.toggle('map', !!on); if (!on) return;
    /* 크기를 묻는 일은 화면을 다시 재게 해서 비싸다. 화면 크기가 바뀌었을 때만 묻는다 */
    const cv = $('map'), d = Math.min(devicePixelRatio || 1, 3), k0 = innerWidth + 'x' + innerHeight; if (k0 !== mapKey || !mapW) { mapKey = k0; mapW = cv.clientWidth; mapH = cv.clientHeight; } const w = Math.round(mapW * d), h = Math.round(mapH * d); if (!w) return; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const x = mc, Z = W.ck ? { w: 54, h: 30, z: 9.5 * W.ck.m, x: 26 } : MINI, s = w / Z.w, u = W.user, F = W.usList.filter(p => p.g === 'CB' || p.g === 'FB').sort((a, b) => ORDER[a.lab] - ORDER[b.lab]);
    const want = W.ck ? Z.x : clamp(u.x - MINI.h / 2, -55, 55 - MINI.h); mapX = mapX == null ? want : mapX + (want - mapX) * (1 - Math.exp(-dt * 6));
    const X = z => w / 2 + (z - (Z.z || 0)) * s, Y = a => h - (a - mapX) * s, r = Math.max(6.5 * d, 2.5 * s), ro = r * 0.78;
    x.clearRect(0, 0, w, h); x.fillStyle = 'rgba(14,48,26,.74)'; x.fillRect(0, 0, w, h);
    x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = d; x.setLineDash([]); x.strokeRect(X(-34), Y(52.5), 68 * s, 105 * s); x.beginPath(); x.moveTo(X(-34), Y(0)); x.lineTo(X(34), Y(0)); x.moveTo(X(9.15), Y(0)); x.arc(X(0), Y(0), 9.15 * s, 0, 7); x.stroke();
    for (const g of [-1, 1]) { const e = 52.5 * g; x.strokeRect(X(-20.16), Math.min(Y(e), Y(e - 16.5 * g)), 40.32 * s, 16.5 * s); x.strokeRect(X(-9.16), Math.min(Y(e), Y(e - 5.5 * g)), 18.32 * s, 5.5 * s); }
    x.fillStyle = '#fff'; x.fillRect(X(-3.66), Y(-52.5), 7.32 * s, 2.5 * d);                    // 우리 골문
    const edge = v => clamp(v, r + d, h - r - d);
    x.strokeStyle = 'rgba(143,208,255,.8)'; x.lineWidth = 2 * d; x.lineJoin = 'round'; x.beginPath(); F.forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](X(p.z), edge(Y(p.x)))); x.stroke();       // 포백 라인
    const sp = spotV; if (sp) { x.strokeStyle = '#fff'; x.lineWidth = 2 * d; x.setLineDash([3 * d, 3 * d]); x.beginPath(); x.arc(X(sp.z), edge(Y(sp.x)), r, 0, 7); x.stroke(); x.setLineDash([]); }
    const a = eye.yaw; x.fillStyle = 'rgba(255,255,255,.28)'; x.beginPath(); x.moveTo(X(u.z), Y(u.x)); x.arc(X(u.z), Y(u.x), 13 * s, a - Math.PI / 2 - V.half, a - Math.PI / 2 + V.half); x.fill();       // 내가 보는 쪽
    x.textAlign = 'center'; x.textBaseline = 'middle'; mapPts = [];
    const put = (p, rr, fill, line, txt, ink, al, at) => { const px = X(at ? at.sz : p.z), y0 = Y(at ? at.sx : p.x), out = y0 < 0 || y0 > h, py = out || F.includes(p) ? edge(y0) : y0; if (out && !F.includes(p)) return; if (al == null) al = 1; mapPts.push({ team: p.team, lab: p.lab, n: p.no, out, al, x: px / w, y: py / h }); x.globalAlpha = al * (out ? 0.6 : 1); x.fillStyle = fill; x.beginPath(); x.arc(px, py, rr, 0, 7); x.fill(); x.lineWidth = 1.4 * d; x.strokeStyle = line; x.stroke(); if (txt) { x.font = `800 ${rr * 1.3}px Archivo,Arial`; x.fillStyle = ink; x.fillText(txt, px, py + 0.5 * d); } x.globalAlpha = 1; };
    if ((coming() || pointing()) && aim.see) { const q = W.P[aim.target], m = F.includes(q) ? q : recall(q); x.strokeStyle = '#fff'; x.lineWidth = 1.6 * d; x.setLineDash([4 * d, 3 * d]); x.beginPath(); x.moveTo(X(u.z), Y(u.x)); x.lineTo(X(m.z), Y(m.x)); x.stroke(); x.setLineDash([]); }       // 지금 패스할 동료
    for (const p of W.oppList) { const k = cfg.seeOpp ? memo(p) : 1; if (k) put(p, ro, p.g === 'GK' ? '#2fa58a' : KITS[W.opt.kit || 'red'][1], W.opt.kit === 'white' ? '#17181b' : 'rgba(255,255,255,.85)', '', '', k, cfg.seeOpp && p); }
    for (const p of W.usList) if (!p.user) { const line = F.includes(p), k = cfg.seeUs ? memo(p) : 1; if (k || line) put(p, r, shirt(p)[0], C.line, p.no, shirt(p)[1], line ? Math.max(0.4, k) : k, cfg.seeUs && !line && p); }
    put(u, r * 1.1, C.me, '#fff', u.no, C.meInk);
    /* 공이 창 밖이면 가장자리에 세모로 */
    const b = W.ball, bx = clamp(X(b.z), 5 * d, w - 5 * d), by = Y(b.x), off = by < 0 ? -1 : by > h ? 1 : 0; x.fillStyle = '#fff'; x.strokeStyle = '#15241b'; x.lineWidth = 1.5 * d; x.beginPath();
    if (off) { const y0 = off < 0 ? 2 * d : h - 2 * d; x.moveTo(bx, y0); x.lineTo(bx - 6 * d, y0 - off * 9 * d); x.lineTo(bx + 6 * d, y0 - off * 9 * d); x.closePath(); } else x.arc(bx, by, 3.6 * d, 0, 7); x.fill(); x.stroke();
  }
  /* 발 버튼의 성공 가능성, 바닥 화살표 끝의 이름, 방향 안내 */
  const KEYS = [...document.querySelectorAll('#hands [data-act]:not([data-act=view])')].map(b => [b, b.dataset.act]), VIEWS = [...document.querySelectorAll('#hands [data-act=view]')], LONG = KEYS.find(k => k[1] === 'long')[0], word = (b, t) => { if (b._t !== t) { b._t = t; b.innerHTML = t; } };
  const asking = () => !drill && !hold && BU.canCall(W);       // [공 줘!] 를 보일 때
  const coming = () => W.phase === 'live' && !!W.pass && W.pass.to === W.user.i;
  const pointing = () => W.phase === 'live' && (has() || !!hold || !!armed || (!!W.pass && W.pass.to === W.user.i && dist(W.ball, W.user) < 7));       // 바닥 화살표를 보일 때
  /* 오른쪽 단추 묶음의 왼쪽 끝과 위쪽 끝, 이동 원의 오른쪽 끝(r)과 위쪽 끝(t) (px). 화면 크기나 버튼 높이가 바뀔 때만 다시 잰다 */
  let kbK = '', kbV = null; const keyBox = () => { const k = innerWidth + 'x' + innerHeight + cfg.hand; if (k !== kbK) { const box = L => L.map(b => b.getBoundingClientRect()), R = box(KEYS.map(q => q[0])), E = innerHeight < 560 ? [] : box(VIEWS), P = document.querySelector('.ring').getBoundingClientRect(); kbK = k; kbV = { x: Math.min(...R.map(r => r.left)), y: Math.min(...R.concat(E).map(r => r.top)), e: Math.min(...KEYS.filter(q => q[1] === 'trap').map(q => q[0].getBoundingClientRect()).concat(E).map(r => r.left)), r: P.right, t: P.top }; } return kbV; };
  function passHud(act, arrow) {
    const u = W.user, on = has(), D = W.phase === 'def' ? W.def : null, t = aim.see ? W.P[aim.target] : null, sk = me(), pi = act ? BU.pressInfo(W, u) : null, phi = wrap(aim.real - (hip != null ? hip : u.yaw)); body.classList.toggle('mine', arrow); body.classList.toggle('got', on); { const a = asking(); body.classList.toggle('ask', a); $('ask').classList.toggle('sel', !!W.call); if (a && !cfg.tipAsk && $('toast').style.opacity < 0.1) { cfg.tipAsk = true; save(); toast('[공 줘!]를 누르면 동료가 나에게 다시 줍니다', 2600); } }
    let pf = null; LONG.dataset.foot = strong(); for (const [b, a] of KEYS) {
      const f = b.dataset.foot; if (a === 'trap') { word(b, D ? `${FOOT[f].ko}<br>뻗기` : on ? `${f === 'L' ? '왼쪽' : '오른쪽'}으로<br>돌기` : `${FOOT[f].ko}<br>터치`); b.classList.toggle('sel', !D && !on && trap === f); b.classList.toggle('good', !!D && cfg.fit && BU.TR.canReach(W, f)); b.classList.toggle('dim', !!D && D.slow > W.t); continue; }
      if (D) continue;
      let p = null; const mine = hold && hold.foot === f && hold.kind === a; if (act && t && !(a === 'long' && aim.d < 13)) { const pl = kickPlan(f, a, phi, { ballFoot: on ? W.ctrl.foot : null, pressDist: pi.d, oneTouch: !on && !trap }); p = S.chance(sk, f, a, aim.d, pl.sigma / FOOT[f][a].sigma); }
      word(b, `${FOOT[f].ko}<br>${a === 'long' ? '롱패스' : '숏패스'}` + (cfg.fit && act && t ? `<small>${p == null ? '–' : Math.min(95, Math.round(p * 20) * 5) + '%'}</small>` : ''));
      b.classList.toggle('good', cfg.fit && p != null && p >= 0.6); b.classList.toggle('dim', cfg.fit && !!act && !!t && !(p >= 0.25)); b.classList.toggle('sel', !!armed && armed.foot === f && armed.kind === a); if (mine) pf = p;
    }
    /* 공이 화면 밖이면 어느 쪽에 있는지 가장자리에 알린다 */
    { const q = $('ballAt'), e = wrap(yawTo(u, W.ball) - eye.yaw), out = W.phase === 'live' && !on && !glance && Math.abs(e) > (V.half || 0.8) * 0.97; if (q.hidden === out) q.hidden = !out; if (out) { word(q, e < 0 ? '◀ 공' : '공 ▶'); q.classList.toggle('r', e > 0); } }
    /* 화살표 끝의 이름표 */
    /* 공이 오는 동안에도 '지금 차면 누구에게 가는지'를 알 수 있게, 패스가 떠난 순간부터 보여 준다 (논스톱의 방향) */
    const tag = $('tag'); if ((arrow || coming()) && !hold) {
      const q = V.project(u.x + Math.cos(aim.yaw) * 2.7, 0.05, u.z + Math.sin(aim.yaw) * 2.7), ok = arrow && q.in && q.y > 0.14, e = wrap(aim.yaw - eye.yaw), side = ok || Math.abs(e) < (V.half || 0.8) ? 0 : Math.sign(e);
      const txt = (side < 0 ? '◀ ' : '') + (on ? '' : armed ? (armed.after ? '받고 ' : '논스톱 ') : '다음 ') + (t ? `${t.lab} ${Math.round(aim.far)}m` : aim.target >= 0 ? '안 본 쪽' : aim.side ? '그쪽에 동료 없음' : '앞에 동료 없음') + (side > 0 ? ' ▶' : ''); if (tag.textContent !== txt) tag.textContent = txt;
      /* 안내 상자 아래로. 오른쪽 단추에 가리면 접은 세로 화면에서는 그 위로, 넓은 화면에서는 그 왼쪽으로(위로 올리면 서 있는 선수를 가린다). 원에 가리면 왼손 엄지가 덮으므로 그 오른쪽으로 */
      let tx = clamp(ok ? q.x : 0.5 + clamp(e / (V.half || 0.8), -1, 1) * 0.34, 0.16, 0.84) * innerWidth, ty = clamp(ok ? q.y : 0.52, $('coach').hidden ? 0.2 : 0.32, 0.6) * innerHeight; const kb = keyBox();
      const kx = innerHeight < 560 ? kb.x : kb.e; if (tx > kx - 80 && ty > kb.y) { if (innerHeight < 560 || innerWidth >= 600) tx = kx - 80; else ty = kb.y; } if (tx < kb.r + 80 && ty > kb.t) tx = kb.r + 80; tag.style.left = tx + 'px'; tag.style.top = ty + 'px';
    } else if (tag.textContent) tag.textContent = '';
    drawFan(pf);
  }
  /* 패스를 누르고 있는 동안의 방향 안내. 원과 같은 방향이다: 위가 누르던 순간의 화면 한가운데. 밝은 부채꼴이 그 발로 편하게 줄 수 있는 쪽이다. 닿지 않는 동료와 겹쳐서 다른 패스로 줘야 하는 동료는 흐리다.
     최근에 본 동료만 본 자리에 나온다. 보지 않은 동료를 골랐으면 원이 가리키는 쪽에 '안 봄' 으로만 알린다 */
  const fan = $('fan'), fx = fan.getContext('2d');
  function drawFan(p) {
    const on = !!hold && (W.phase === 'live' || !!W.ck); if (fan.hidden === on) { fan.hidden = !on; body.classList.toggle('aim', on); } if (!on) return; if (W.ck) return drawBox(p);
    const x = fx, u = W.user, K = FOOT[hold.foot][hold.kind], cx = 260, cy = 258, at = (a, r) => [cx + Math.sin(a) * r, cy - Math.cos(a) * r], L = around(hold).filter(o => known(o.m)), kd = hold.kind === 'long' ? '롱' : '숏', any = hold.target >= 0, t = any && aim.see ? W.P[hold.target] : null, up = a => a - Math.PI / 2, f0 = wrap(front() - hold.look), turned = p => wrap(yawTo(u, p) - hold.look);
    x.clearRect(0, 0, 520, 420); x.fillStyle = 'rgba(255,255,255,.2)'; x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, 178, up(f0 + K.lo * DEG), up(f0 + K.hi * DEG)); x.fill();
    const te = t ? turned(recall(t)) : hold.ang != null ? hold.ang : any ? f0 : null; if (te != null) { x.strokeStyle = hold.off || !any ? '#ff8a7a' : '#ffe27a'; x.lineWidth = 9; x.lineCap = 'round'; x.beginPath(); x.moveTo(cx, cy); x.lineTo(...at(te, 74)); x.stroke(); } x.fillStyle = '#fff'; x.beginPath(); x.arc(cx, cy, 11, 0, 7); x.fill();
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '800 27px Archivo,Pretendard,Arial,sans-serif';
    /* 이름표: k 2 고른 동료 · 1 줄 수 있는 동료 · 0 흐리게. by = 이 사람을 가린 동료의 이름표(겹치면 그 옆으로 비킨다) */
    const pill = (s, a, d, k, by) => { const [ax, ay] = at(a, 84 + Math.min(1, d / 34) * 114), w = x.measureText(s).width + 26, h = 40, py = Math.min(ay, 366), gap = by && (w + by.w) / 2 + 4, px = clamp(by && Math.abs(py - by.y) < h && Math.abs(ax - by.x) < gap ? by.x + (ax < by.x ? -gap : gap) : ax, w / 2 + 4, 516 - w / 2); x.globalAlpha = k ? 1 : 0.5; x.fillStyle = k === 2 ? '#ffe27a' : '#f4f7f2'; x.beginPath(); x[x.roundRect ? 'roundRect' : 'rect'](px - w / 2, py - h / 2, w, h, 12); x.fill(); if (k === 2) { x.strokeStyle = '#fff'; x.lineWidth = 5; x.stroke(); } x.fillStyle = '#15241b'; x.fillText(s, px, py + 2); x.globalAlpha = 1; return { x: px, y: py, w }; };
    for (const m of W.usList) if (!m.user && known(m) && !L.some(o => o.m === m) && dist(u, recall(m)) < 45) pill(m.lab, turned(recall(m)), dist(u, recall(m)), 0);
    const by = {}; for (const o of L.sort((p, q) => first(hold, p, q) ? -1 : 1)) if (o.m !== t) { const hid = L.find(q => q !== o && same(q, o) && first(hold, q, o)); by[o.i] = pill(o.m.lab + (hid ? (kd === '숏' ? ' 롱' : ' 숏') : ''), turned(recall(o.m)), dist(u, recall(o.m)), hid ? 0 : 1, hid && by[hid.i]); }
    if (t) pill(t.lab, te, aim.far, 2); else if (any) pill('안 봄', te, 14, 2);
    x.fillStyle = '#fff'; x.font = '800 30px Archivo,Pretendard,Arial,sans-serif'; x.fillText(hold.off ? '떼면 취소' : t ? `${FOOT[hold.foot].ko} ${kd} → ${t.lab} ${Math.round(aim.far)}m${cfg.fit && p != null ? ` · ${Math.min(95, Math.round(p * 20) * 5)}%` : ''}` : any ? `${FOOT[hold.foot].ko} ${kd} → 안 본 쪽` : hold.ang == null ? '원으로 가리키세요' : '그쪽에 닿는 동료 없음', cx, 26); x.globalAlpha = 0.75; x.font = '700 24px Archivo,Pretendard,Arial,sans-serif'; x.fillText('엄지를 빼면 취소', cx, 402); x.globalAlpha = 1;
  }
  /* 코너킥의 방향 안내: 전술 그림과 같은 방향의 골문 앞 지도. 익히기에서는 약속한 곳에 ★ */
  function drawBox(p) {
    const x = fx, L = CK.drops(W), t = hold.off ? null : hold.to, x0 = L[0].x0, k = Math.min(22, 187 / (52.5 - x0)), m = W.ck.m, X = z => 260 + z * k, Y = a => 84 + (52.5 - a) * k, O = [260, Y(x0)]; x.clearRect(0, 0, 520, 420); x.textAlign = 'center'; x.textBaseline = 'middle';
    x.strokeStyle = 'rgba(255,255,255,.5)'; x.lineWidth = 3; x.beginPath(); x.moveTo(0, 84); x.lineTo(520, 84); x.rect(X(-9.16), 84, 18.32 * k, 5.5 * k); x.stroke(); x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(X(-3.66), 70, 7.32 * k, 14); x.fillStyle = '#fff'; x.beginPath(); x.arc(m > 0 ? 508 : 12, 84, 11, 0, 7); x.fill();
    const a = t ? Math.atan2(X(t.at[1] * m) - O[0], O[1] - Y(t.at[0])) : hold.ang; if (a != null) { x.strokeStyle = t ? '#ffe27a' : '#ff8a7a'; x.lineWidth = 9; x.lineCap = 'round'; x.beginPath(); x.moveTo(...O); x.lineTo(O[0] + Math.sin(a) * 60, O[1] - Math.cos(a) * 60); x.stroke(); } x.fillStyle = '#fff'; x.beginPath(); x.arc(...O, 11, 0, 7); x.fill();
    x.font = '800 25px Archivo,Pretendard,Arial,sans-serif'; for (const q of L) { const s = q.lab + (q.ok && set.ck.guide ? ' ★' : ''), on = t && t.lab === q.lab, w = x.measureText(s).width + 24, px = clamp(X(q.at[1] * m), w / 2 + 4, 516 - w / 2), py = clamp(Y(q.at[0]), 106, 366); x.fillStyle = on ? '#ffe27a' : '#f4f7f2'; x.beginPath(); x[x.roundRect ? 'roundRect' : 'rect'](px - w / 2, py - 19, w, 38, 12); x.fill(); if (on) { x.strokeStyle = '#fff'; x.lineWidth = 5; x.stroke(); } x.fillStyle = '#15241b'; x.fillText(s, px, py + 2); }
    x.fillStyle = '#fff'; x.font = '800 30px Archivo,Pretendard,Arial,sans-serif'; x.fillText(hold.off ? '떼면 취소' : t ? `${FOOT[hold.foot].ko} → ${CK.zone(t.at)} ${Math.round(t.d)}m · ${Math.round(p * 20) * 5}%` : '그쪽에는 보낼 곳이 없습니다', 260, 26); x.globalAlpha = 0.75; x.font = '700 24px Archivo,Pretendard,Arial,sans-serif'; x.fillText('엄지를 빼면 취소', 260, 402); x.globalAlpha = 1;
  }

  /* 코치 패턴의 말풍선. 굵은 줄은 지금 할 일 하나, 작은 줄은 코치의 말. 가기 → 몸 열기 → 받기 → 돌기 → 주기를 한 번에 하나씩 */
  function caption() {
    const Z = W.scene, Q = BU.Scene, n = Q.next(Z), m = Q.want(W), u = W.user, on = has(), taps = (a, free) => { const e = wrap(a - front()) / DEG, k = Math.max(0, Math.ceil((Math.abs(e) - (free || 22.5)) / 45)), d = e < 0 ? '왼쪽' : '오른쪽', f = e < 0 ? 'L' : 'R'; return !k ? '' : on ? `[${d}으로 돌기] ${k}번` : trap && trap !== f ? '' : `[${FOOT[f].ko} 터치]${trap ? ` ${k}번 더` : ''}`; };
    /* 줄 동료 g 에게 어느 발의 무슨 패스를, 원을 어느 쪽으로 가리켜 줄까. 맞는 발이면 옆 60도까지는 몸을 더 돌리지 않아도 된다(EASE). 겹쳐서 숏패스로 고를 수 없으면 롱패스다 */
    const EASE = 62, how = g => { const e = wrap(yawTo(u, g) - front()), s = wrap(yawTo(u, g) - (hold ? hold.look : eye.look)), d = dist(u, g), a = Math.abs(s) / DEG, to = q => seek(q, e, 60) === g.i, kinds = d > 27 ? ['long', 'short'] : ['short', 'long']; let best = null;
      for (const kind of kinds) { for (const foot of kind === 'long' ? [strong()] : ['R', 'L']) if (to({ kind, foot })) { const c = S.chance(me(), foot, kind, d, kickPlan(foot, kind, e, { ballFoot: on ? W.ctrl.foot : trap, pressDist: 9 }).sigma / FOOT[foot][kind].sigma); if (!best || c > best.c) best = { kind, foot, c }; } if (best) break; }
      if (!best) return `${g.lab}에게 패스`; const side = s < 0 ? '왼쪽' : '오른쪽', free = way() == null; return `${g.lab}에게 ${FOOT[best.foot].ko} ${best.kind === 'long' ? '롱패스' : '숏패스'}` + (free && facing(best.kind, best.foot) === g.i ? '' : ` — 원을 ${a < 20 ? '위로' : a < 65 ? `${side} 위로` : a < 115 ? `${side}으로` : a < 160 ? `${side} 아래로` : '아래로'}`); };
    let b = '끝까지 해냈습니다', t = '';
    if (n) {
      const i = Z.i + 1, p = Z.s.steps[Z.i].b, sp = Q.spot(W), far = sp && dist(sp, u) > (sayFar ? 1 : 1.8), lab = k => Q.label(Z.s, k); back = Q.hold(W, u); sayFar = !!far; t = Q.say(Z.s, back ? i - 1 : i, u.k);
      const go = on && !hold && (W.kick || inp.kick); if (go && go.target >= 0) b = `${W.P[go.target].lab}에게 나갑니다`;
      else if (on && m && !m.user) { const k = taps(yawTo(u, m), EASE); b = k ? `${k} — ${m.lab} 쪽 보기` : hold && aim.target === m.i ? `${m.lab} — 떼세요` : how(m); }
      else if (on) b = '공을 몰고 흰 원까지';
      else if (back) b = far ? `흰 원으로 — ${lab(p)} 뒤 받치기` : `좋습니다. ${lab(p)}의 패스가 떠나면 따라 올라갑니다`;
      else if (far) b = m && m.user ? `흰 원으로 — ${lab(p)}에게 받을 차례` : `흰 원으로 — ${p === n.b ? `${lab(p)} 몰고 나가는 중` : `${lab(p)} → ${lab(n.b)}`}`;
      else if (m && m.user) { const f = Q.face(W), nn = Z.s.steps[Z.i + 2], to = nn && nn.b !== u.k ? lab(nn.b) : '', turn = to && trap && !hold && !armed ? taps(yawTo(Q.at(Z.s, i, u.k), Q.at(Z.s, i + 1, nn.b)), EASE) : '', g = to && W.usList.find(q => q.k === nn.b), k = f == null || trap ? '' : taps(f) && `[${FOOT[wrap(f - yawTo(u, W.ball)) > 0 ? 'R' : 'L'].ko} 터치]`;
        b = turn ? `${turn} — ${to} 쪽 겨누기` : W.pass && W.pass.to === u.i ? (armed && armed.after && armed.target >= 0 ? `받자마자 ${W.P[armed.target].lab}에게 나갑니다` : trap && g ? (hold && aim.target === g.i ? `${g.lab} — 떼세요` : `공이 옵니다. 미리 눌러도 됩니다: ${how(g)}`) : '공이 옵니다. 받으세요') : k ? `${k} — 몸을 엽니다` : `좋습니다. ${lab(p)}의 패스를 기다리세요`; if (Z.s.steps[Z.i + 2]) t = [t, `다음은 ${lab(Z.s.steps[Z.i + 2].b)}`].filter(Boolean).join(' · '); }
      else b = p === n.b ? `좋습니다. ${BU.josaI(lab(p))} 몰고 나갑니다` : `좋습니다. ${lab(p)} → ${lab(n.b)}를 지켜보세요`;
      b = `${i}/${Z.s.steps.length - 1} ${b}`;
    }
    const s = `<b>${esc(b)}</b>${t ? `<span>${esc(t)}</span>` : ''}`; if (s !== said) { said = s; $('coachSay').innerHTML = s; } $('coach').classList.toggle('ok', !n);
  }
  let said = '', sayFar = false;
  /* 코너킥의 단추 글자와 방향 안내 */
  const CKW = { head: s => `헤더<br>${s ? '니어 쪽' : '먼 쪽'}`, foot: (s, f) => `${FOOT[f].ko}<br>슛`, back: () => '되돌려<br>주기', flick: () => '뒤로<br>흘리기', cross: () => '다시<br>띄우기' };
  function cornerHud(now, dt) {
    const Q = W.ck, u = W.user, k = CK.keys(W), left = CK.mineIn(W), guide = set.ck.guide, hot = guide && left != null && left < 0.5 && left > -0.15, D = Q.t.seq[0].at, need = hyp(D[0] - 52.2, D[1] - 33.7), sk = me(); body.classList.add('ck'); body.dataset.ck = k;
    for (const [b, a] of KEYS) if (a === 'trap') { const f = b.dataset.foot; word(b, k === 'kick' ? `${FOOT[f].ko}<br>${(f === 'L') === Q.m > 0 ? '안으로' : '밖으로'}<small>${Math.round(S.chance(sk, f, 'long', need) * 20) * 5}%</small>` : k ? CKW[k]((f === 'L' ? -1 : 1) * Q.m > 0, f) : ''); b.classList.toggle('good', !!hot); b.classList.remove('sel', 'dim'); }
    drawFan(hold && hold.to ? S.chance(sk, hold.foot, 'long', hold.to.d) : 0);
    if (guide) { const [b0, t] = CK.say(W), b = hold && hold.to && hold.to.ok && !hold.off ? `${CK.zone(hold.to.at)} — 떼세요` : b0, h = `<b>${esc(b)}</b>${t ? `<span>${esc(t)}</span>` : ''}`; if (h !== said) { said = h; $('coachSay').innerHTML = h; } $('coach').classList.toggle('ok', Q.st === 'end' && Q.out.kind === 'goal'); }
    $('tag').textContent = ''; $('ballAt').hidden = true; $('callL').style.opacity = $('callR').style.opacity = 0; body.classList.remove('mine', 'defend', 'got', 'ask'); $('state').textContent = guide ? '' : Q.st === 'set' ? (u.k === 'K' ? '누른 채 원으로 고르고, 떼기' : '시작 자리로') : ''; if (now > toastT) $('toast').style.opacity = 0;
    raise.clear(); paint(dt);
  }
  function hud(now, dt) {
    if (W.ck) return cornerHud(now, dt); if (body.classList.contains('ck')) { body.classList.remove('ck'); delete body.dataset.ck; }
    const u = W.user, on = has(), inc = W.pass && W.pass.to === u.i, act = on || inc || hold || armed, arrow = pointing(), D = W.phase === 'def' ? W.def : null; body.classList.toggle('defend', !!D);
    passHud(act && W.phase === 'live', arrow); if (W.scene && set.guide) caption();
    $('state').textContent = D ? (D.slow > W.t ? (D.robbed && !D.lunges.length ? '균형을 잃었습니다' : '헛발! 다시 자리로') : `뺏겼습니다 · 수비 ${Math.max(0, D.limit - (W.t - D.t0)).toFixed(1)}초`) : W.phase !== 'live' || arrow ? '' : trap ? `받을 발: ${FOOT[trap].ko}` : inc ? '받을 발을 고르세요' : '';
    /* 동료 콜: 못 본 압박이 가까우면 그쪽에서 외친다 */
    const cl = $('callL'), cr = $('callR');
    if (cfg.calls && act && W.phase === 'live') {
      const pi = BU.pressInfo(W, u);
      if (pi.d < 5.5 && pi.seen > 0.6 && now > callT) { const el = wrap(pi.ang - eye.yaw) < 0 ? cl : cr, ot = el === cl ? cr : cl; el.textContent = '맨 온!'; el.classList.remove('calm'); el.style.opacity = 1; ot.style.opacity = 0; callT = now + 900; }
      else if (on && W.ctrl.state === 'touch' && pi.d > 11 && now > callT) { cr.textContent = '시간 있어!'; cr.classList.add('calm'); cr.style.opacity = 1; callT = now + 900; }
    }
    if (cfg.calls && D && W.t - D.t0 > 0.35 && W.t - D.t0 < 2.4 && now > callT) {       // 동료가 할 일을 외친다: 내가 가장 가까우면 막아서기, 아니면 뒤 받치기
      const el = wrap(yawTo(u, W.ball) - eye.yaw) < 0 ? cl : cr, ot = el === cl ? cr : cl; el.textContent = D.role === 'press' ? '막아서!' : '뒤 받쳐!'; el.classList.toggle('calm', D.role !== 'press'); el.style.opacity = 1; ot.style.opacity = 0; callT = now + 700;
    }
    if (now > callT) { cl.style.opacity = 0; cr.style.opacity = 0; }
    if (now > toastT) $('toast').style.opacity = 0;
    if (on && cfg.calls && now > raiseAt) { raiseAt = now + 350; raise = new Set(W.usList.filter(m => !m.user && m.g !== 'GK' && m.g !== 'CB' && dist(m, u) < 34 && BU.nearest(W.oppList, m).d > 4.5 && T.laneOpen(W.oppList, W.ball, m) > 0.55).map(m => m.i)); } else if (!on) raise.clear();
    paint(dt);
  }
  /* 몸 그림과 미니맵은 한 장면씩 번갈아 그린다. 발밑을 볼 때 몸 그림은 가려져 있어 그리지 않는다 */
  let turnN = 0, mapDt = 0;
  function paint(dt) { mapDt += dt || 0; if (turnN ^= 1) { drawMap(mapDt); mapDt = 0; } else if (!body.classList.contains('mine')) drawBody(); }

  /* 손짓을 엔진 입력으로 옮긴다. 이동은 원, 골반은 터치와 고른 동료로 정한 방향(정하지 않았으면 공 쪽), 시선은 저절로.
     막을 때는 반쯤 옆으로 서고, 발이 닿을 만큼 가까우면 조금 더 정면으로 선다(눌렀을 때 덜 헛친다).
     시선: 공이 멀면 앞을, 공이 오면 공을 따라 발밑으로, 받은 뒤에는 발밑에, 주고 나면 공을 따라 다시 위로 */
  function thumbs(dt) {
    const u = W.user, b = W.ball, D = W.phase === 'def', on = has(), inc = !!W.pass && W.pass.to === u.i && b.owner < 0, ease = q => 1 - Math.exp(-dt * q), yb = yawTo(u, b), db = dist(u, b), half = V.half || 0.8;
    push = TC.move(); circle(); openFor(); inp.face = null; inp.run = D && dash(); if (up > 0) up -= dt;
    if (W.ck) {                                                       // 코너킥: 자리를 찾을 때는 그 자리를, 그 뒤로는 공을 본다. 뜬 공은 고개를 들어 따라간다
      const o = CK.gaze(W), d = Math.max(1, dist(u, o)), w = W.ck.st === 'air' && o === b ? clamp(Math.atan2(b.y - 1.5, d) * 0.9, -0.5, 0.5) : up > 0 ? 0.1 : -0.06;
      if (!glance) eye.look = wrap(eye.look + wrap(CK.look(W, half, set.ck.guide) - eye.look) * ease(5)); eye.pitch += (w - eye.pitch) * ease(6); return;
    }
    /* 막을 때: 골문이 보이는 쪽으로 반쯤 연다. 내가 공과 골문 사이에 똑바로 서면 그쪽이 분명하지 않으므로, 15도 넘게 기울 때만 바꾼다(몸이 좌우로 뒤집히지 않는다) */
    if (D) { const g = Math.sin(yawTo(u, BU.TR.GOAL) - yb); if (!dauto || Math.abs(g) > 0.26) dauto = Math.sign(g) || 1; inp.face = wrap(yb + dauto * (db < 1.9 ? 25 : 38) * DEG); } else if (hip != null) { const from = inc && hyp(b.vx, b.vz) > 1 ? Math.atan2(-b.vz, -b.vx) : yb, g = wrap(hip - from), one = armed && !armed.after || hold && !hold.after, lim = stance ? 90 : Math.max(80, wide || 0); inp.face = !on && (inc || trap) && !one && Math.abs(g) > lim * DEG ? from + Math.sign(g) * lim * DEG : hip; } else if (!on && Math.abs(wrap(yb - u.yaw)) > 18 * DEG) inp.face = yb;
    /* 터치를 여러 번 눌러도, 받기 전에는 공이 옆에 보이는 만큼만 돌고 받은 뒤에 마저 돈다. 다 돌면 공이 등 뒤에서 와 첫 터치가 길어진다. 논스톱은 찰 쪽으로 다 돈다 */
    let want = D ? yb : hip != null ? hip : on ? u.yaw : yb;
    /* 몸을 열고 받을 때의 시야. 공이 떠나기 전에는 몸이 향한 쪽을 본다. 시선은 공에서 72도까지라 연 쪽은 공에서 132도까지 보이고, 공이 화면을 벗어나면 가장자리에 '공'이라고 알린다.
       공이 오는 동안은 공을 화면 가장자리에 두어 연 쪽을 112도까지 보고, 발밑에 가까워질수록 공을 가운데로 옮긴다 */
    if (!D && !on) { const e = wrap(yb - want), lim = inc ? half * lerp(0.5, 0.87, clamp((db - 3) / 6, 0, 1)) : 72 * DEG; if (Math.abs(e) > lim) want = wrap(yb - Math.sign(e) * lim); }
    eye.look = wrap(eye.look + wrap(want - eye.look) * ease(D ? 7 : 6));
    const feet = cfg.gaze === 'feet'; let p = up > 0 ? -0.07 : glance ? -0.06 : on ? (feet ? V.at(V.foot) - 72 * DEG : -0.13) : -0.07;
    if (up <= 0 && !glance && !on && b.owner < 0 && (inc || db < 14) && b.y < 2) p = clamp(V.at(lerp(V.foot, 0.62, clamp(db / 6, 0, 1))) - Math.atan2(1.6, Math.max(0.52, db)), feet ? -1.2 : -0.3, -0.06);
    eye.pitch += (p - eye.pitch) * ease(glance ? 30 : up > 0 ? 14 : on ? 7 : 5);
    if (armed && W.t - armed.t > 4 && !inc) armed = null;
  }
  /* 뺏긴 뒤: 막을 자리가 멀고 그쪽으로 끝까지 밀고 있으면 몸을 돌려 전력으로 뛴다. 가까워지면 저절로 공을 보며 옆걸음으로 막는다 */
  function dash() { const q = W.def.spot, u = W.user, was = inp.run; return !!q && push.r > 0.9 && dist(q, u) > (was ? 1.6 : 2.8) && Math.abs(wrap(eye.look + Math.atan2(push.x, push.y) - yawTo(u, q))) < (was ? 75 : 60) * DEG; }

  /* ------------------------------------------------ 조작 연습: 손짓 하나씩, 해낼 때까지 기다린다 */
  /* 0 이동 → 1 쓸기 → 2 움직이며 보기 → 3 터치 → 4 패스 → 5 옆 동료 → 6 미리 누르기 → 7 논스톱 → 8 몰면서 다른 쪽에 */
  const STEPS = ['왼손으로 원을 밀어 흰 원까지 가세요', '서 있을 때: 원을 짧게 휙 쓸어 보세요. 그쪽 어깨 너머를 봅니다', '움직일 때: 원을 민 채 오른손으로 [왼쪽 보기]나 [오른쪽 보기]를 누르세요', '[왼발 터치]나 [오른발 터치]를 누르세요. 그 발로 받고 몸도 열립니다', '숏패스를 눌렀다 떼세요. 몸 정면의 동료에게 갑니다', '옆의 동료에게: 숏패스를 누른 채 원으로 줄 동료를 가리키고 떼세요', '미리 누르기: [터치]를 누르고, 공이 오는 동안 숏패스를 눌렀다 떼세요', '논스톱: [터치] 없이, 공이 오기 전에 숏패스를 눌렀다 떼세요', '몰면서 주기: 원을 밀다가, 숏패스를 누른 채 원을 줄 쪽으로 돌리고 떼세요'];
  const drillRing = () => { const u = W.user, d = drill; if (d.i > 0) { d.ring = null; return; } const a = eye.look - 30 * DEG; d.ring = { x: clamp(u.x + Math.cos(a) * 5.5, -50, 30), z: clamp(u.z + Math.sin(a) * 5.5, -32, 32) }; };       // 화면 안에 보이게
  function drillWorld() {
    seed = (Math.random() * 1e9) | 0; W = BU.create({ form: cfg.form, side: cfg.side, oppForm: set.opp, press: 0, kit: set.kit, def: false, skill: me(), no: me().no, nos: Tm.numbers(team, me().no), seed }); V.load(W); logAt = 0; reset();
    drill.sent = false; drillRing(); show('play'); snd.start(); snd.amb(true);
  }
  function drillSay(ok) { said = ''; const i = Math.min(drill.i, STEPS.length - 1); $('coachSay').innerHTML = `<b>${ok ? '좋습니다!' : i === 2 && innerHeight < 560 ? '움직일 때: 원을 민 채 오른손으로 오른쪽 빈 곳을 휙 쓸어 보세요' : STEPS[i]}</b>${!ok && !i && after ? '<span>먼저 조작부터 1분. 끝나면 하려던 연습으로 이어집니다</span>' : ''}`; $('coach').classList.toggle('ok', !!ok); body.dataset.drill = ok ? '' : i; $('seq').textContent = `연습 ${i + 1} / ${STEPS.length}`; }
  let after = null;                                                   // 처음 하는 선수는 조작 연습부터. 끝나면 하려던 것으로 이어진다
  function startDrill(next) { after = typeof next === 'function' ? next : null; set = { opp: T.FORMS[Math.floor(Math.random() * 3)], kit: pickKit(), len: 1, n: 0, list: [] }; drill = { i: 0, ok: 0 }; big(); drillWorld(); $('coach').hidden = false; $('skip').hidden = false; $('toast').style.opacity = 0; drillSay(); }
  function stopDrill() { drill = null; $('coach').hidden = true; delete body.dataset.drill; }
  function endDrill() { stopDrill(); cfg.drill = true; save(); if (after) after(); else newSet(); }
  $('goDrill').onclick = () => startDrill(); $('skip').onclick = endDrill;
  function drillTick(dt) {
    const d = drill, again = () => { drillWorld(); d.trap = d.kick = d.slid = d.one = d.early = d.pre = d.moved = false; d.miss = 0; }; let u = W.user;
    if (d.ok > 0) { if ((d.ok -= dt) > 0) return; d.ok = 0; d.i++; d.glance = d.run = false; if (d.i >= STEPS.length) { cfg.tipOpen = TOLD.length; return endDrill(); } if (d.i > 4) again(); drillRing(); drillSay(); }
    if (W.phase !== 'live' || W.t > 40) { if (d.i === 4) d.i = 3; again(); drillSay(); return; }
    if (d.i < 3 || (!d.sent && (d.i === 3 || d.i === 6 ? !trap : d.i === 5 || d.i === 8 ? W.t < 1.5 : d.i === 7 && !armed && !hold))) W.script = { at: 1e9, dead: 1e9 }; else if (d.i !== 4 && !d.sent) { d.sent = true; W.script = { at: W.t + 0.3, dead: W.t + 5 }; }
    if (d.i === 2 && d.glance && !d.run) { d.glance = false; toast('왼손으로 원을 밀면서 해 보세요', 1600); }
    if (d.i === 0 ? dist(u, d.ring) < 1.3 : d.i === 1 ? d.glance : d.i === 2 ? d.run : d.i === 3 ? d.trap : d.kick && (d.i === 4 || [d.slid, d.pre, d.one, d.moved][d.i - 5])) { d.ok = d.i === 1 || d.i === 2 ? 1.1 : 0.8; buzz(20); drillSay(true); }
    else if ((d.i > 4 && d.kick) || (d.i === 7 && d.trap)) { if ((d.miss = (d.miss || 0) + dt) > 1.2) { again(); toast(['숏패스를 누른 채 원을 다른 동료 쪽으로 밀어 보세요', '[터치]를 누르고, 공이 오는 동안 숏패스를 누르세요', '[터치] 없이, 공이 닿기 전에 눌러야 합니다', '원을 밀어 공을 몰고 있을 때 숏패스를 누르세요'][d.i - 5], 1600); } }       // 다르게 찼으면 다시
  }

  /* ------------------------------------------------ 한 프레임 */
  const DEAF = { lane: '사이에 상대가 있어 못 줍니다. 옆으로 비켜서세요', mark: '상대가 붙어 있어 못 줍니다. 떨어져서 받으세요', off: '오프사이드 자리입니다. 내려오세요', far: '너무 멉니다. 가까이 가세요', place: '흰 원으로 들어가면 줍니다' };       // 불러도 주지 않는 까닭
  const LOST = ['원을 흰 원 쪽으로 끝까지 밀어 뛰세요', '공과 우리 골문 사이로 가서 막아서세요', '[뻗기]에 흰 테두리가 켜지면 눌러 발을 뻗으세요'];
  function events() {
    for (; logAt < W.log.length; logAt++) {
      const e = W.log[logAt];
      if (e.type === 'sign' && state === 'play') { toast(`${e.call}!`, 1500); $('toast').classList.add('sign'); snd.trap(); buzz(20); continue; }
      if (e.type === 'pass') { if (e.user) { hip = stance = wide = null; opened = false; up = 0; } if (!e.head) V.kick(e.from, e.foot); const d = dist(W.user, W.P[e.from]); if (state === 'play') snd.kick(0.5 / (1 + d * 0.09), e.kind === 'long'); if (e.user) buzz(18); }
      if (state !== 'play') continue;
      if (drill) { if (e.type === 'trap') drill.trap = true; if (e.type === 'pass' && e.user) { drill.kick = true; const v = W.inv[W.inv.length - 1]; drill.one = !!(v && v.kick && v.kick.one); drill.pre = drill.early && !drill.one; } }
      /* 닿기 직전에 더 돌렸으면 아직 도는 중이다. 첫 터치를 밀지 않았으면 끝까지 돌게 둔다 */
      if (e.type === 'trap') { snd.trap(); buzz(e.heavy ? 34 : 14); trap = null; if (!(hip != null && W.ctrl && W.ctrl.turnTo == null && Math.abs(wrap(hip - W.user.yaw)) > 3 * DEG)) hip = null; stance = wide = null; if (armed && !armed.after) armed = null; if (hold && !hold.after) hold = null; if (e.heavy) toast('터치가 길었습니다', 900); }
      if (e.type === 'lost') { if (lock || hold && hold.slid && push.r > 0.1) lock = { a: way() || 0, own: true, mv: STILL, end: W.t + 0.4 }; hold = armed = hip = trap = stance = wide = null; opened = false; dauto = 0; inp.kick = null; inp.tackle = null; callT = 0; buzz(45); snd.trap(); const say = LOST[cfg.tipLost]; if (say) { cfg.tipLost++; save(); } toast('공을 뺏겼습니다! ' + (say || ''), say ? 2600 : 1100); }
      if (e.type === 'deaf') toast(DEAF[e.why], 1700);
      if (e.type === 'lunge') { V.kick(W.user.i, e.foot); buzz(14); }
      if (drill && e.type === 'end') continue;
      if (e.type === 'end' && e.ck) { hold = null; if (e.ck === 'goal') snd.whistle(); toast({ goal: '골!', saved: '골키퍼가 막았습니다', wide: '빗나갔습니다', blocked: '수비 몸에 맞았습니다', cleared: '수비가 걷어냈습니다', caught: '골키퍼가 잡았습니다', miss: '공이 지나갔습니다' }[e.ck], 1600); continue; }
      if (e.type === 'end' && e.def) { snd.whistle(); toast({ won: '공을 되찾았습니다', block: '슛을 막아냈습니다', clear: '위험이 지나갔습니다', delay: '상대를 늦췄습니다', drive: '밀고 들어왔습니다', danger: '골문 앞이 열렸습니다', shot: { goal: '골을 내줬습니다', save: '슛 허용 · 골키퍼가 막았습니다' }[e.how] || '슛 허용 · 빗나갔습니다' }[e.def], 1600); }
      else if (e.type === 'end') { snd.whistle(); toast({ success: W.scene ? '패턴을 끝까지 이었습니다' : '빌드업 성공', turnover: '공을 잃었습니다', out: '아웃', offside: '오프사이드', hold: !W.scene ? '점유 유지' : W.scene.fail ? '약속과 다른 동료에게 갔습니다' : '공을 너무 오래 갖고 있었습니다' }[e.kind], 1600); }
    }
  }
  /* 어깨 너머 확인(초): 0.15초에 돌아보고, 0.45초까지 보고, 0.62초에 돌아온다. [보기]를 누르고 있으면 누른 지 1초까지 보고 돌아온다 */
  const PEEK = [0.15, 0.45, 0.62, 1], soft = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  let slow = 1 / 60, qual = 1, qualAt = 0;
  function frame(ts) {
    requestAnimationFrame(frame); if (coarse && ts - last < 10) return;                  // 120Hz 화면에서도 60번만 그린다 (발열)
    const raw = (ts - last) / 1000 || 0.016, dt = Math.min(0.05, raw); last = ts; if (!W || !V) return;
    if (coarse && state === 'play' && raw < 0.25) { slow += (raw - slow) * 0.04; if (slow > 1 / 40 && qual > 0.65 && ts > qualAt) { qual -= 0.2; V.quality(qual); qualAt = ts + 2500; slow = 1 / 60; } }
    if (state === 'menu') {
      menuT += dt; const src = yawTo(W.user, W.ball); inp.mv.x = inp.mv.z = 0; inp.kick = null; inp.face = null; eye.yaw = eye.look = lerp(eye.look, clamp(src, -0.5, 0.5) * 0.35, 1 - Math.exp(-dt * 0.8)); inp.look = eye.yaw;
      W.user.yaw = 0; BU.step(W, dt * 0.8, inp); events(); V.draw(dt, { look: eye.yaw - (innerWidth > 820 ? 0.42 : 0), pitch: -0.05 }, { target: -1, calls: raise }); if (W.phase === 'done' || menuT > 40) demo(); return;
    }
    if (state !== 'play') return;
    thumbs(dt);
    /* 시선 */
    if (glance) { const g = glance, end = g.lead + PEEK[1] - PEEK[0]; g.age += dt; g.t += dt; if (g.on && g.age < PEEK[3]) g.t = Math.min(g.t, end); if (g.t >= end + PEEK[2] - PEEK[1]) glance = null; }
    if (glance) { const g = glance, back = 1 - soft((g.t - g.lead - PEEK[1] + PEEK[0]) / (PEEK[2] - PEEK[1])); let q = wrap(glance.y + glance.d * 112 * DEG - eye.look); if (q * glance.d < 0) q += glance.d * 2 * Math.PI; eye.off = lerp(g.from, q, soft(g.t / g.lead)) * back; }       // 언제나 쓸어 본 쪽으로 돈다
    else { eye.off *= Math.exp(-dt * 13); if (Math.abs(eye.off) < 0.002) eye.off = 0; } eye.yaw = wrap(eye.look + eye.off); eye.p = clamp(eye.pitch, -1.3, 0.6); inp.fov = Math.max(30 * DEG, V.half || 0.8); { const top = -eye.p + V.at(0); inp.sight = top > 0.03 ? 1.72 / Math.tan(top) : 0; }       // 발밑을 보면 화면 위 끝까지의 바닥만 보인다
    /* 움직임은 시선 기준 */
    const a = eye.look; inp.mv.x = Math.cos(a) * push.y - Math.sin(a) * push.x; inp.mv.z = Math.sin(a) * push.y + Math.cos(a) * push.x; { const q = hold || lock; if (q) { const m = feet(q); inp.mv.x = m.x; inp.mv.z = m.z; } } inp.look = eye.yaw; inp.trap = trap;
    openUp(); takeAim();
    if (W.ck) { /* 코너킥의 킥은 단추에서 바로 온다 */ }
    else if (has()) { if (armed && armed.after) { inp.kick = Object.assign(armed, { prep: 0.3 }); armed = null; } }       // 미리 눌러 둔 패스: 첫 터치가 가라앉는 대로 나간다
    else { const now = hold && !hold.off && !hold.after && hold.target >= 0; inp.kick = now || !hold && armed && !armed.after ? Object.assign({ one: true }, now ? shot(hold) : armed) : null; }
    const cl = W.ck && CK.mineIn(W), near = W.ck ? cfg.slow && cl != null && cl < 0.8 && cl > -0.2 : cfg.slow && W.phase === 'live' && ((W.pass && W.pass.to === W.user.i && W.ball.owner < 0 && dist(W.ball, W.user) < 0.5 * hyp(W.ball.vx, W.ball.vz) + 0.8) || (has() && W.ctrl && W.t - W.ctrl.t0 < 1)); tempo += ((near ? 0.65 : 1) - tempo) * (1 - Math.exp(-dt * 6));       // 판단이 몰리는 순간만 느리게: 공이 닿기 0.5초 전부터 받고 1초까지. 날아오는 내내 늦추면 패스가 느려 보인다
    const g = dt * rate() * tempo, n = Math.max(1, Math.ceil(g / 0.0168)); for (let i = 0; i < n && W.phase !== 'done'; i++) BU.step(W, g / n, inp);
    if (!inp.kick && W.pass && W.pass.byUser && (hold || armed) && W.lastUser === W.pass.t0) hold = armed = null;       // 논스톱이 나갔다
    events(); spotV = spotNow(dt);
    V.draw(dt * rate() * tempo, { look: eye.yaw, pitch: eye.p }, { target: has() || (W.pass && W.pass.to === W.user.i) || hold || armed ? aim.target : -1, calls: raise, spot: spotV, ball: !!W.ck && W.ck.st === 'air', arrow: pointing() ? { yaw: aim.yaw, long: aim.long } : null });
    hud(ts, dt);
    if (drill) drillTick(dt); else if (W.phase === 'done') openReview();
  }

  /* ------------------------------------------------ 리뷰 */
  const bars = (id, sc, some) => { $(id).innerHTML = Object.keys(BU.CATS).filter(k => !some || sc[k] != null).map(k => sc[k] == null ? `<div><span>${BU.CATS[k]}<em>기록 없음</em></span><i></i></div>` : `<div><span>${BU.CATS[k]}<b>${sc[k]}</b></span><i><b style="width:${sc[k]}%"></b></i></div>`).join(''); };
  function openReview() {
    rev = W.ck ? CK.review(W) : BU.review(W); set.list.push(rev); snd.amb(false); $('coach').hidden = true; show('review'); $('review').scrollTop = 0;
    $('rNum').textContent = W.ck ? `코너킥 · ${CK.ko(W.user.k)} · ${set.ck.guide ? '익히기' : '시험'}` : set.scene ? `${set.scene.name} · ${W.user.lab} · ${set.guide ? '익히기' : '시험'}` : `시퀀스 ${set.n} / ${set.len}`; if (!set.scene && !W.ck) keep(rev); TC.reset(); $('rTitle').textContent = rev.title; $('rLine').textContent = rev.line;
    const li = (x, i, g) => `<li><button type="button" data-g="${g}" data-i="${i}">${esc(x.title)}</button><p>${esc(x.text)}</p>${x.fix ? `<p>${esc(x.fix)}</p>` : ''}</li>`;
    $('rGood').innerHTML = rev.good.map((x, i) => li(x, i, 'good')).join('') || `<li class="none">${rev.stats.inv ? '이번 시퀀스에서 뚜렷하게 잘된 장면은 없었습니다.' : '공을 받기 전에 끝나 평가할 플레이가 없습니다.'}</li>`;
    $('rBad').innerHTML = rev.bad.map((x, i) => li(x, i, 'bad')).join('') || '<li class="none">크게 고칠 점은 보이지 않았습니다.</li>';
    const Z = rev.scene; $('rScene').hidden = !Z; $('review').classList.toggle('off', !!Z && !rev.stats.inv); if (Z) $('rSteps').innerHTML = Z.map((x, i) => `<li class="${x.ok ? '' : 'no'}"><button type="button" data-g="sc" data-i="${i}">${esc(x.title)}</button><p>${esc(x.text)}</p></li>`).join('');
    const df = rev.def; $('rDef').hidden = !df;
    if (df) { $('rDefLine').textContent = `${df.title}. ${df.line}`; $('rDefGood').innerHTML = df.good.map((x, i) => li(x, i, 'dg')).join(''); $('rDefBad').innerHTML = df.bad.map((x, i) => li(x, i, 'db')).join(''); }
    bars('rBars', rev.scores, Z); $('next').textContent = set.n >= set.len ? '세트 정리 보기' : '다음 시퀀스'; $('again').textContent = '같은 장면 다시'; $('rMenu').textContent = '메뉴로'; $('rNote').textContent = ''; $('rScene').querySelector('h3').textContent = W.ck ? '내 역할을 했나' : '패턴대로 했나'; if (W.ck) scoredCorner(); else if (Z) scored();
    openFilm(); $('next').focus({ preventScroll: true });
  }
  /* 패턴이 끝났을 때: 이 선수의 이 자리 기록에 남기고, 다음에 할 것을 고른다. 익히기 → 시험 → 다음 패턴의 차례다. set.go = [큰 단추, 작은 단추]가 할 일 */
  const away = trial => trial === 'see' ? '목록으로' : trial ? '고치러 가기' : '메뉴로';       // 'see': 목록에서 해 본 것, true: 그리다가 해 본 것
  function scored() {
    const all = rev.kind === 'success' && rev.scene.every(x => x.ok), g = set.guide, k = W.user.k, c = set.trial || rev.mates ? null : Tm.mark(rec, me().id, set.scene, k, g, all); if (c) { saveRec(); coach.drawPat(); coach.drawRoster(); }
    const run = guide => () => { set.guide = guide; nextSeq(true); }, nx = !g && all && !set.trial ? coach.following(set.scene) : null, on = () => { cfg.pat = nx.id; save(); coach.drawPat(); play(nx, true, Tm.near(nx.form, coach.as)); };
    const L = g ? (all ? [['시험 보기', run(false)], ['한 번 더 익히기', run(true)]] : [['다시 익히기', run(true)], ['시험 보기', run(false)]]) : all ? (nx ? [['다음 패턴', on], ['한 번 더 시험', run(false)]] : [['한 번 더 시험', run(false)], ['다시 익히기', run(true)]]) : [['다시 시험', run(false)], ['다시 익히기', run(true)]];
    set.go = L.map(q => q[1]); $('next').textContent = L[0][0]; $('again').textContent = L[1][0]; $('rMenu').textContent = away(set.trial);
    $('rNote').textContent = (rev.stats.inv ? '' : '공을 만지지 않은 자리라, 단계마다 제때 자리에 있었는지만 봅니다. ') + (c ? `${me().name === '나' ? '' : me().name + ' · '}${W.user.lab} 기록: 익히기 ${c[0]}번, ${c[2] ? `시험 ${c[2]}번 가운데 ${c[1]}번 성공` : '시험은 아직'}` : rev.mates && !set.trial ? '동료끼리 주고받다 끊긴 판이라 기록에 넣지 않았습니다. 한 번 더 해 보세요.' : '감독/코치 메뉴에서 해 본 것은 기록에 남지 않습니다.') + (!g && all && !nx && !set.trial ? '. 이 자리의 패턴을 모두 해냈습니다. [내 정보]에서 감독/코치에게 기록을 보내 보세요' : '');
  }
  function scoredCorner() {
    const q = set.ck, t = q.t, all = rev.kind === 'success', g = q.guide, c = q.trial ? null : Tm.mark(rec, me().id, coach.corner.key(t), q.role, g, all); if (c) { saveRec(); coach.corner.draw(); coach.drawRoster(); }
    const run = guide => () => { q.guide = guide; nextSeq(true); }, nx = !g && all && !q.trial && !q.mix ? coach.corner.following(t) : null, on = () => { cfg.ckPat = nx.id; save(); playCk(nx, { role: q.role, side: cfg.ckSide, guide: true }); };
    const L = q.mix ? [['다음 신호', run(false)], ['이 전술 익히기', () => { q.mix = null; run(true)(); }]] : g ? (all ? [['시험 보기', run(false)], ['한 번 더 익히기', run(true)]] : [['다시 익히기', run(true)], ['시험 보기', run(false)]]) : all ? (nx ? [['다음 전술', on], ['한 번 더 시험', run(false)]] : [['한 번 더 시험', run(false)], ['다시 익히기', run(true)]]) : [['다시 시험', run(false)], ['다시 익히기', run(true)]];
    set.go = L.map(q => q[1]); $('next').textContent = L[0][0]; $('again').textContent = L[1][0]; $('rMenu').textContent = away(q.trial);
    $('rNote').textContent = '골이 들어갔는지가 아니라 내 역할을 했는지를 기록합니다. ' + (c ? `${me().name === '나' ? '' : me().name + ' · '}${CK.ko(q.role)} 기록: 익히기 ${c[0]}번, ${c[2] ? `시험 ${c[2]}번 가운데 ${c[1]}번 성공` : '시험은 아직'}` : '감독/코치 메뉴에서 해 본 것은 기록에 남지 않습니다.');
  }
  $('review').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (!b) return; const g = b.dataset.g, x = (g === 'sc' ? rev.scene : g === 'dg' ? rev.def.good : g === 'db' ? rev.def.bad : rev[g])[+b.dataset.i]; film.to(x.t, `${x.title}. ${x.text}`); if (innerWidth <= 820) $('review').scrollTo({ top: 0, behavior: 'smooth' }); });
  function openFilm() {
    const F = W.frames, P = W.P, cv = $('tactic'), x = cv.getContext('2d'), end = F[F.length - 1].t, box = W.ck ? { x0: 28, x1: 55, z0: W.ck.m > 0 ? 9.5 : -9.5, w: 52 } : null, topX = box ? box.x1 : clamp(Math.max(W.bestX, W.result ? W.result.x : -20) + 16, 10, 52.5);       // 코너킥은 박스와 코너만 크게
    cv.style.setProperty('--ar', (box ? box.w / (box.x1 - box.x0) : 72 / (topX + 58)).toFixed(3));       // 세로 화면에서는 그림 높이를 내용에 맞춰, 결과가 첫 화면에 들어오게 한다
    let t = 0, on = false, prev = 0;
    $('chips').innerHTML = rev.moments.map((m, i) => `<button type="button" data-m="${i}">${esc(m.label)}</button>`).join('');
    const draw = () => {
      const r = cv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); if (!r.width) return; const w = cv.width = r.width * d, h = cv.height = r.height * d;
      const s = box ? Math.min(w / box.w, h / (box.x1 - box.x0)) : Math.min(w / 72, h / (topX + 55.5)), ox = box ? w / 2 - box.z0 * s : w / 2, oy = box ? (h + (box.x1 - box.x0) * s) / 2 + (box.x0 + 52.5) * s : h - 2 * s, X = z => ox + z * s, Y = a => oy - (a + 52.5) * s;
      x.clearRect(0, 0, w, h); x.save(); x.beginPath(); if (box) x.rect(X(box.z0 - box.w / 2), Y(box.x1), box.w * s, (box.x1 - box.x0) * s); else x.rect(X(-34), Y(topX), 68 * s, (topX + 55.5) * s); x.clip(); if (box) { x.fillStyle = '#47803a'; x.fillRect(0, 0, w, h); }
      for (let i = 0; i < 18; i++) { x.fillStyle = i % 2 ? '#4f8f3d' : '#589945'; x.fillRect(X(-34), Y(-52.5 + (i + 1) * 105 / 18), 68 * s, 105 / 18 * s + 1); }
      x.strokeStyle = 'rgba(255,255,255,.7)'; x.lineWidth = 1.4 * d; const rc = (a, b, c, e) => x.strokeRect(X(a), Y(b), (c - a) * s, (b - e) * s); rc(-34, 52.5, 34, -52.5); rc(-20.15, -36, 20.15, -52.5); rc(-9.15, -47, 9.15, -52.5); if (box) { rc(-20.15, 52.5, 20.15, 36); rc(-9.15, 52.5, 9.15, 47); x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(X(-3.66), Y(54.3), 7.32 * s, 1.8 * s); } x.beginPath(); x.moveTo(X(-34), Y(0)); x.lineTo(X(34), Y(0)); x.stroke(); x.beginPath(); x.arc(X(0), Y(0), 9.15 * s, 0, 7); x.stroke();
      let i = 0; while (i < F.length - 2 && F[i + 1].t < t) i++; const A = F[i], B = F[Math.min(i + 1, F.length - 1)], q = clamp((t - A.t) / ((B.t - A.t) || 1), 0, 1);
      const at = (n, o) => lerp(A.a[n * 3 + o], B.a[n * 3 + o], q), bx = lerp(A.b[0], B.b[0], q), bz = lerp(A.b[1], B.b[1], q), me = W.user.i, mx = at(me, 0), mz = at(me, 1);
      /* 내 시야 */
      const cone = (ang, wd, len, c) => { x.fillStyle = c; x.beginPath(); x.moveTo(X(mz), Y(mx)); x.arc(X(mz), Y(mx), len * s, ang - Math.PI / 2 - wd, ang - Math.PI / 2 + wd); x.fill(); }; cone(A.h, V ? V.half : 1, 20, 'rgba(255,255,255,.17)');
      /* 차는 순간: 내가 고른 길과 가장 좋았던 길 */
      const v = W.inv.find(v => v.kick && Math.abs(v.kick.t - t) < 0.45);
      if (v) { const K = v.kick, ln = (o, c, dash) => { x.strokeStyle = c; x.lineWidth = 3 * d; x.setLineDash(dash ? [7 * d, 6 * d] : []); x.beginPath(); x.moveTo(X(K.z), Y(K.x)); x.lineTo(X(o.z), Y(o.x)); x.stroke(); x.setLineDash([]); }; const b = K.opts[0]; if (b && b.rec !== K.target && !W.scene) ln(b.to, '#fff', true); ln(K.mine ? K.mine.to : K.aim, K.foot === 'L' ? '#6fd6fa' : '#ffae6b'); }
      /* 뺏긴 뒤: 공과 우리 골문을 잇는 선. 이 선 위가 막는 자리다 */
      if (rev.def && t >= rev.def.t0 - 0.02) { x.strokeStyle = '#ffe27a'; x.lineWidth = 2.5 * d; x.setLineDash([5 * d, 6 * d]); x.beginPath(); x.moveTo(X(bz), Y(bx)); x.lineTo(X(0), Y(-52.5)); x.stroke(); x.setLineDash([]); }
      x.textAlign = 'center'; x.textBaseline = 'middle';
      P.forEach((p, n) => {
        const a = at(n, 0), z = at(n, 1), yaw = A.a[n * 3 + 2], rr = (p.user ? 2.1 : 1.65) * s * (box ? 0.62 : 1), cx = X(z), cy = Y(a);
        x.fillStyle = p.team ? KITS[W.opt.kit || 'red'][1] : p.user ? C.me : shirt(p)[0]; if (p.team && p.g === 'GK') x.fillStyle = '#2fa58a';
        x.beginPath(); x.arc(cx, cy, rr, 0, 7); x.fill(); x.strokeStyle = (p.team ? W.opt.kit === 'white' : !p.user && C.line !== '#ffffff') ? '#17181b' : 'rgba(255,255,255,.8)'; x.lineWidth = 1.2 * d; x.stroke();
        x.strokeStyle = (p.team ? W.opt.kit === 'white' : !p.user && C.line !== '#ffffff') && p.g !== 'GK' ? '#17181b' : '#fff'; x.lineWidth = 2 * d; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.sin(yaw) * rr * 1.45, cy - Math.cos(yaw) * rr * 1.45); x.stroke();
        if (!p.team) { if (box && p.k[0] === 'R') return; x.font = `800 ${Math.max(9 * d, (box ? 1.25 : 2.1) * s)}px Archivo,Arial`; x.lineWidth = 3 * d; x.strokeStyle = 'rgba(30,70,25,.85)'; x.strokeText(p.lab, cx, cy + rr + 1.5 * s); x.fillStyle = '#fff'; x.fillText(p.lab, cx, cy + rr + 1.5 * s); }
      });
      x.fillStyle = '#fff'; x.strokeStyle = '#111'; x.lineWidth = 1.4 * d; x.beginPath(); x.arc(X(bz), Y(bx), (box ? 0.55 : 0.95) * s * (1 + A.b[2] * (box ? 0.16 : 0.06)), 0, 7); x.fill(); x.stroke(); x.restore();
      $('scrub').value = Math.round(t / end * 1000);
      let cur = -1; rev.moments.forEach((m, i) => { if (m.t <= t + 0.06) cur = i; }); $('chips').querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', i === cur));
    };
    const tick = ts => { if (!on || state !== 'review' || film !== me2) return; t += Math.min(0.05, (ts - prev) / 1000); prev = ts; if (t >= end) { t = end; stop(); } draw(); if (on) requestAnimationFrame(tick); };
    const stop = () => { on = false; $('play').textContent = '재생'; }, go = () => { if (t >= end) t = 0; on = true; prev = performance.now(); $('play').textContent = '멈춤'; requestAnimationFrame(tick); };
    const me2 = film = { to: (tt, n) => { stop(); t = clamp(tt, 0, end); $('note').textContent = n || ''; draw(); }, draw };
    $('play').onclick = () => { if (on) stop(); else { $('note').textContent = W.ck ? '큰 점이 나입니다. 공이 클수록 높이 떠 있습니다.' : '큰 점이 나, 밝은 부채꼴이 보고 있던 쪽입니다. 실선은 내 패스' + (W.scene ? '입니다.' : ', 흰 점선은 더 좋았던 길입니다.') + (rev.def ? ' 뺏긴 뒤의 노란 점선은 공과 우리 골문을 잇는 선입니다.' : ''); go(); } };
    $('scrub').oninput = e => { stop(); t = e.target.value / 1000 * end; draw(); };
    $('chips').onclick = e => { const b = e.target.closest('button'); if (b) { const m = rev.moments[+b.dataset.m]; film.to(m.t, ''); } };
    const f0 = W.ck ? rev.scene.find(x => !x.ok) || rev.scene[rev.scene.length - 1] : rev.bad[0] || rev.good[0]; requestAnimationFrame(() => { if (f0) film.to(f0.t, `${f0.title}. ${f0.text}`); else { $('note').textContent = ''; draw(); } });
  }

  /* 최근 기록: 이 브라우저에만 남는다 */
  function keep(r) { cfg.hist = (cfg.hist || []).concat([[r.kind === 'success' ? 1 : 0, r.scores]]).slice(-20); save(); }
  function hist() {
    const H = cfg.hist || []; if (H.length < 3) { $('hist').textContent = ''; return; }
    const lo = Object.keys(BU.CATS).map(k => { const a = H.map(h => h[1][k]).filter(v => v != null); return [BU.CATS[k], a.length ? a.reduce((x, y) => x + y, 0) / a.length : 999]; }).sort((a, b) => a[1] - b[1])[0];
    $('hist').textContent = `최근 ${H.length}번 가운데 ${H.filter(h => h[0]).length}번 성공 · 가장 낮은 항목은 ${lo[0]} ${Math.round(lo[1])}점`;
  }

  /* ------------------------------------------------ 세트 정리 */
  function summary() {
    show('summary'); $('summary').scrollTop = 0; const L = set.list, ok = L.filter(r => r.kind === 'success').length, ft = { L: { trap: 0, pass: 0, ok: 0 }, R: { trap: 0, pass: 0, ok: 0 } }, sc = {};
    for (const r of L) for (const f of ['L', 'R']) for (const k in ft[f]) ft[f][k] += r.stats.foot[f][k];
    for (const k in BU.CATS) { const a = L.map(r => r.scores[k]).filter(v => v != null); sc[k] = a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null; }
    const recs = L.reduce((a, r) => a + r.stats.recs, 0), scans = L.reduce((a, r) => a + r.stats.scans, 0), leads = L.flatMap(r => r.stats.leads), early = leads.filter(v => v > 0).length;
    $('sHead').textContent = `${L.length}개 시퀀스 정리`; $('sLine').textContent = `${L.length}번 가운데 ${ok}번 빌드업에 성공했습니다. 공을 ${recs}번 받았고, 받기 전 확인은 한 번에 평균 ${recs ? (scans / recs).toFixed(1) : 0}회였습니다.` + (leads.length ? ` 패스 ${leads.length}번 가운데 ${early}번은 공이 닿기 전에 줄 곳을 정했습니다.` : ''); const dl = L.filter(r => r.def); if (dl.length) $('sLine').textContent += ` 공을 뺏긴 뒤에는 ${dl.length}번 가운데 ${dl.filter(r => ['won', 'block', 'delay', 'clear'].includes(r.def.kind)).length}번 되찾거나 막아 세웠습니다.`;
    $('sFeet').innerHTML = ['L', 'R'].map(f => `<div class="${f}">${FOOT[f].ko} 패스<strong>${ft[f].ok} / ${ft[f].pass}</strong>연결 / 시도 · 이 발로 받기 ${ft[f].trap}번</div>`).join('');
    bars('sBars', sc); const v = Object.entries(sc).filter(e => e[1] != null).sort((a, b) => a[1] - b[1]);
    const TIP = { scan: '다음 세트에서는 패스가 나에게 출발하는 순간마다 원을 한 번씩 휙 쓸어 보세요.', body: '다음 세트에서는 공이 굴러오는 동안 골반을 앞쪽으로 반쯤 여는 데만 집중해 보세요.', touch: '다음 세트에서는 공이 온 쪽의 반대 발로 받아, 압박 반대쪽으로 첫 터치를 놓아 보세요.', foot: '다음 세트에서는 흰 테두리가 켜진 발 버튼을 골라 보세요.', choice: '다음 세트에서는 받기 전에 열린 동료 두 명을 정해 두고 그중 하나를 고르세요.', exec: '다음 세트에서는 받는 동료 옆에 상대가 있는지까지 보고 차세요.', def: '다음 세트에서는 공을 잃는 순간 공이 아니라, 공과 우리 골문을 잇는 선 위로 먼저 뛰세요.' };
    $('sTip').textContent = v.length ? TIP[v[0][0]] : ''; $('quizOut').textContent = '';
    $('quiz').innerHTML = T.FORMS.map(f => `<button type="button" data-v="${f}" aria-pressed="false">${NAMES[f]}</button>`).join('');
    const WHY = { '442': '최전방 두 명이 나란히 두 센터백을 맡고, 측면 미드필더가 풀백에게 나왔습니다. 두 공격수 사이와 뒤의 수비형 미드필더 자리가 비기 쉽습니다.', '4231': '최전방 한 명이 센터백을 압박하고, 바로 뒤 한 명이 우리 수비형 미드필더를 붙잡았습니다. 반대쪽 센터백과 두 번째 미드필더가 비기 쉽습니다.', '4141': '최전방은 한 명뿐이고, 미드필더 네 명 가운데 한 명이 튀어나와 압박했습니다. 센터백이 몰고 나갈 공간과, 튀어나온 선수의 뒤가 비기 쉽습니다.' };
    $('quiz').onclick = e => { const b = e.target.closest('button'); if (!b || $('quizOut').textContent) return; b.setAttribute('aria-pressed', 'true'); $('quizOut').textContent = (b.dataset.v === set.opp ? '맞았습니다. ' : `정답은 ${NAMES[set.opp]}입니다. `) + WHY[set.opp]; };
  }

  /* ------------------------------------------------ 선수 메뉴와 코치 메뉴 (coach.js) */
  let editing = null;                                                 // 코치가 그리다가 해 보는 패턴. 끝나면 그리기로 돌아간다
  function play(scene, guide, as, trial) { editing = trial === true ? scene : null; const run = () => { set = { scene, guide, as, trial, opp: scene.opp, kit: pickKit(), len: 1, n: 0, list: [] }; big(); nextSeq(); }; if (!cfg.drill) startDrill(run); else run(); }
  function playCk(t, o) { editing = o.trial === true ? { ck: t } : null; set = { ck: Object.assign({}, o, { t }), kit: pickKit(), len: 1, n: 0, list: [] }; big(); nextSeq(); }
  coach = BU.Coach({
    cfg, team, rec, esc, names: NAMES, me, save: () => { save(); saveTeam(); }, saveRec, show, dress, look: () => C,
    go: (role, tab) => { cfg.role = role; cfg[role === 'coach' ? 'ctab' : 'tab'] = tab; save(); seg('fRole', [['player', '선수'], ['coach', '감독/코치']], 'role', roles); roles(); },
    form: f => { if (cfg.form === f) return; cfg.form = f; fixSide(); save(); forms(); sides(); refresh(); },
    pick: p => { Tm.be(team, rec, p); cfg.side = p.pos; fixSide(); save(); saveTeam(); saveRec(); sides(); refresh(); },
    play, playCk
  });

  /* ------------------------------------------------ 켜기 */
  /* 글꼴은 첫 화면을 막지 않게 뒤에서 받는다. 못 받으면 기본 글꼴로 그대로 쓴다 */
  { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Archivo:wght@800;900&family=Black+Han+Sans&family=Gothic+A1:wght@400;700&display=swap'; document.head.append(l); }
  $('club').textContent = team.name; board(); aids(); hist();
  const fail = t => { $('boot').textContent = t; $('go').disabled = true; };
  if (!window.THREE) fail('3D 라이브러리를 불러오지 못했습니다. 새로고침해 주세요.');
  else try {
    V = BU.View(view, { mobile: coarse }); let w0 = innerWidth; const fit = () => { V.resize(); if (state === 'review' && film) film.draw(); if (coarse && state === 'play' && performance.now() > calm && Math.abs(innerWidth / w0 - 1) > 0.25) pause(); w0 = innerWidth; };      // 접거나 펴거나 돌리면 멈춘다
     fit(); new ResizeObserver(fit).observe(view); addEventListener('resize', fit);
    show('menu'); dress(); $('boot').hidden = true; requestAnimationFrame(frame);
  } catch (e) { console.error(e); fail('이 브라우저에서는 3D 화면(WebGL)을 켤 수 없습니다. 다른 브라우저에서 열어 주세요.'); }
  /* 점검용 (tests/browser.js 가 쓴다) */
  BU.app = { get W() { return W; }, get state() { return state; }, get rev() { return rev; }, get set() { return set; }, eye, cfg, inp, TC, get aim() { return aim; }, get drill() { return drill; }, team, coach, get hold() { return hold; }, get armed() { return armed; }, get hip() { return hip; }, get spot() { return spotV; }, get view() { return V; }, get tempo() { return tempo; }, get mapPts() { return mapPts; }, drawMap, get trap() { return trap; }, get stance() { return stance; }, get wide() { return wide; }, get qual() { return qual; } };
}
