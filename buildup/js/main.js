/* 빌드업 시뮬레이터 — 입력 · 화면 표시 · 진행 */
{
  const BU = window.BU, { DEG, clamp, lerp, wrap, hyp, dist, yawTo, FOOT, footFit, kickPlan, groundSpeed } = BU, T = BU.T;
  const $ = id => document.getElementById(id), body = document.body;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let coarse = BU.likelyTouch(), TC = null;                         // coarse: 손가락 조작, TC: 휴대폰 조작 상태 (touch.js)
  const NAMES = { '4231': '4-2-3-1', '4141': '4-1-4-1', '442': '4-4-2' }, KITS = { red: ['빨간색', '#c7262d'], white: ['흰색', '#f5f6f2'], black: ['검은색', '#1c1d21'] }, Tm = BU.Team, CK = BU.CK;

  /* ------------------------------------------------ 설정 (이 브라우저에만 남는다) */
  const cfg = { form: '4231', side: 'LCB', press: 1, speed: coarse ? 0.6 : 0.8, len: 5, fit: true, calls: true, spot: true, map: true, def: true, sound: true, buzz: true, full: true, sens: 1, tilt: null, ctl: 'hands', gaze: 'feet', slow: true, drill: false, role: 'player', tab: 'pat', ctab: 'team', pat: '', as: '', ckPat: '', ckRole: '', ckSide: 'R', ready: false, seeOpp: true, seeUs: true, hand: 'auto', tips: 0, tipDef: 0, hist: [] };
  try { Object.assign(cfg, JSON.parse(localStorage.getItem('bu4') || '{}')); } catch (e) { /* 저장소를 못 쓰면 기본값 */ }
  try { if (localStorage.getItem('bu4t') && !/"ready"/.test(localStorage.getItem('bu4') || '')) cfg.ready = true; } catch (e) { /* 무시 */ }       // 전부터 쓰던 사람에게는 자리를 다시 묻지 않는다
  if (!T.ATTACK[cfg.form]) cfg.form = '4231'; if (cfg.ctl === 'easy') { cfg.ctl = 'hands'; cfg.drill = false; cfg.tips = 0; }       // 예전의 쉬운 조작은 양손 조작이 됐다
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
  let glance = null, snap = null, ref = 0, turnTo = null, innerT = 0, tempo = 1, drill = null;       // 어깨 너머 확인 · 톡 눌러 보기 · 스틱의 기준 방향
  /* 양손 조작: hip 정해 둔 골반 방향(없으면 공 쪽) · hold 누르고 있는 패스 · armed 공이 오면 바로 나갈 논스톱 · up 고개 들기 · lockT 눌러 고른 동료 */
  let hip = null, hold = null, armed = null, up = 0, lockT = -1, dside = 0, spotV = null, spotS = null;
  const inp = BU.emptyInput(), key = {};
  let trap = null, press = null, oneKick = null, aim = { target: -1, point: { x: 0, z: 0 }, d: 20 }, stick = { x: 0, y: 0 }, callT = 0, raise = new Set(), raiseAt = 0, menuT = 0;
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
  seg('fSpeed', [[0.6, '60%'], [0.8, '80%'], [1, '100%']], 'speed');
  seg('fLen', [[1, '1'], [3, '3'], [5, '5'], [8, '8']], 'len');
  const applyHand = () => { body.dataset.hand = cfg.hand; };
  seg('fHand', [['auto', '자동'], ['low', '아래'], ['mid', '가운데'], ['high', '위']], 'hand', applyHand); applyHand();
  const aids = () => { $('fAid').innerHTML = [['fit', coarse ? '발 각도 표시 (맞는 발 버튼에 흰 테두리)' : '발 각도 표시 (겨냥점 양옆의 하늘색·주황 호)'], ['calls', '동료 콜 (“맨 온!”, 손 들기)'], ['spot', '내가 가면 좋은 자리 (바닥의 흰 원)'], ['map', '미니맵 (내 앞뒤 20m)'], ['seeOpp', '미니맵의 상대: 방금 본 선수만, 본 자리에 3초'], ['seeUs', '미니맵의 우리 팀도 방금 본 선수만 (포백은 흐리게 남음)'], ['def', '공을 뺏기면 3~4초 수비까지 이어서 하기'], ['sound', '소리']].concat(coarse ? [['slow', '양손 조작: 공이 올 때와 받은 직후를 느리게'], ['buzz', '진동'], ['full', '전체 화면으로 하기 (접은 화면은 가로로)']] : []).map(([k, t]) => `<label><input type="checkbox" id="aid-${k}" data-k="${k}" ${cfg[k] ? 'checked' : ''}>${t}</label>`).join(''); };
  $('fAid').onchange = e => { cfg[e.target.dataset.k] = e.target.checked; save(); };
  const kb = s => s.split(' ').map(k => `<kbd>${k}</kbd>`).join(' ');
  /* 양손 조작: 왼손 엄지는 왼쪽 일만, 오른손 엄지는 오른쪽 일만 */
  const hands = () => coarse && cfg.ctl === 'hands';
  const HANDHELP = [
    ['원 밀기', '왼쪽 원은 왼쪽 반원 안에서, 오른쪽 원은 오른쪽 반원 안에서 움직입니다. 똑바로 위로 밀면 어느 쪽이든 앞으로 갑니다. 공이 닿는 순간 밀고 있던 쪽으로 첫 터치가 나갑니다'],
    ['원 톡', '몸을 그쪽으로 45도 돌립니다. 패스할 동료는 내 몸 정면에 가장 가까운 사람입니다. 패스 버튼을 누르고 있을 때 톡 해도 동료가 따라 바뀝니다'], ['원 쓸기', '짧게 휙 쓸면 그쪽 어깨 너머를 보고 돌아옵니다. 위로 쓸면 고개만 듭니다'],
    ['받기 (원 바로 아래)', '공이 오기 전에 누르면 그 발로 받습니다. 거기서 끌면 원처럼 움직입니다. 누르지 않으면 공에서 가까운 발로 받습니다'],
    ['숏패스 · 롱패스', '누르고 있는 시간이 세기입니다. 초록 칸에서 떼면 동료 발밑까지 갑니다. 버튼에서 엄지를 떼지 말고 왼쪽이나 오른쪽으로 조금(6mm쯤) 밀면 눈금 아래에 적힌 옆 동료로 바뀝니다. 위나 아래로 멀리 밀었다 떼면 취소입니다'],
    ['논스톱', '① 원을 톡 해서 줄 쪽으로 몸을 엽니다. 화면에 “다음 LB 16m”처럼 받을 동료가 나옵니다 ② 공이 오기 전에 그 발의 패스를 눌렀다 뗍니다 ③ 공이 닿는 순간 몸이 향한 그 동료에게 바로 찹니다. [받기]를 누르면 취소됩니다'],
    ['버튼의 숫자', '지금 몸 방향과 거리, 압박에서 그 발로 성공할 가능성입니다. 선수 능력표에서 나옵니다'],
    ['흰 원', '지금 가면 좋은 자리입니다. 공을 뺏긴 뒤에는 막을 자리입니다'],
    ['뺏긴 뒤', '고개는 저절로 공을 따라갑니다. 공과 우리 골문 사이에 서고, 닿을 만할 때 그 발의 버튼으로 발을 뻗습니다'],
    ['미니맵', '위가 상대 골문이고 내 앞뒤 20m 를 보여 줍니다. 주황이 나, 파랑이 우리, 나머지가 상대입니다. 고개를 돌려 본 선수만 본 자리에 3초 동안 남습니다. 우리 포백은 흐리게 늘 보입니다. 점선은 지금 패스할 동료입니다']
  ];
  const keysHelp = () => { $('keys').innerHTML = (hands() ? HANDHELP : coarse ? [
    ['이동 · 몸 방향', '왼쪽 아래 아무 데나 엄지를 대세요. 살짝 밀면 제자리에서 골반만 그쪽으로 돌고, 끝까지 밀면 움직입니다. 옆이나 뒤로 움직일 때는 골반이 그대로라 반쯤 연 자세로 물러날 수 있습니다. 톡 누르면 골반이 지금 보는 쪽으로 돕니다'],
    ['첫 터치', '공이 닿는 순간 왼손이 밀고 있는 쪽으로 나갑니다. 몸 그림의 노란 화살표가 그 방향입니다'],
    ['위아래 보기', '폰을 세우면 고개를 들어 앞을, 눕히면 발밑을 봅니다. 기울기를 끄면 화면을 위아래로 끌어 봅니다'], ['좌우 보기', '오른쪽 빈 화면을 옆으로 끌기'], ['어깨 너머', '화면을 옆으로 빠르게 쓸면 그쪽 어깨 너머를 보고 돌아옵니다. 받기 전에는 발 버튼 위에서 쓸어도 됩니다'], ['톡 누르기', '동료를 누르면 그 동료를, 빈 곳을 누르면 공을 봅니다'],
    ['받을 발', '공이 오기 전에 발 버튼을 톡. 누르고 있으면 공이 닿는 순간 논스톱 패스'],
    ['패스', '차고 싶은 발 버튼을 눌렀다가 떼는 순간 찹니다. 누른 채 옆으로 끌면 겨냥'], ['강도', '누른 채 위로 밀면 강하게, 아래로 조금 내리면 약하게, 많이 내리면 취소'],
    ['바깥발 · 롱킥', '둘 다 오른발입니다. 바깥발은 오른쪽 가까운 동료에게 몸을 돌리지 않고 빠르게. 왼발 롱패스는 양손 조작에 있습니다'],
    ['미니맵', '위가 상대 골문이고 내 앞뒤 20m 를 보여 줍니다. 주황이 나, 부채꼴이 내가 보는 쪽, 파랑이 우리, 나머지가 상대입니다. 고개를 돌려 본 선수만 본 자리에 3초 동안 남고, 우리 포백은 흐리게 늘 보입니다'],
    ['뺏긴 뒤 수비', '왼손을 끝까지 밀면 돌아서 전력 질주, 중간까지 밀면 몸을 연 채 옆과 뒤로 움직입니다. 왼발·오른발 버튼은 그 발을 뻗습니다. 빗나가면 잠시 묶입니다']
  ] : [
    ['마우스', '고개 돌리기. 가운데 점이 향한 동료가 받는 사람입니다'], [kb('W A S D'), '움직이기. 공이 닿는 순간 누르고 있던 쪽으로 첫 터치가 나갑니다'], [kb('Q E'), '골반을 왼쪽·오른쪽으로 돌리기. 공이 오기 전에 몸을 열어 두세요'], [kb('Space'), '골반을 보는 쪽으로 맞추기'],
    [kb('Z C'), '누르는 동안 왼쪽·오른쪽 어깨 너머 확인'], ['마우스 왼쪽 버튼', '왼발. 받기 전에는 잡을 발 고르기, 받은 뒤에는 숏패스 (길게 누르면 강하게)'], ['마우스 오른쪽 버튼', '오른발. 쓰는 법은 왼발과 같습니다'], [kb('Shift') + ' + 버튼', '그 발의 롱킥 (오른발은 R 도 됩니다)'], [kb('T'), '오른발 바깥발 패스. 오른쪽 가까운 동료에게 몸을 돌리지 않고 줍니다'],
    [kb('F') + ' + 버튼', '공이 오기 전에 누르면 논스톱 패스'], ['마우스 없이', kb('←') + ' ' + kb('→') + ' 시선, ' + kb('J') + ' 왼발, ' + kb('K') + ' 오른발, ' + kb('L') + ' 롱킥, ' + kb('I') + ' 바깥발'],
    ['미니맵', '위가 상대 골문이고 내 앞뒤 20m 를 보여 줍니다. 주황이 나, 부채꼴이 내가 보는 쪽, 파랑이 우리, 나머지가 상대입니다. 고개를 돌려 본 선수만 본 자리에 3초 동안 남고, 우리 포백은 흐리게 늘 보입니다'],
    ['뺏긴 뒤 수비', '왼발·오른발 버튼으로 그 발을 뻗습니다. ' + kb('Shift') + ' 를 누르고 움직이면 돌아서 전력 질주합니다']
  ]).map(([a, b]) => `<b>${a}</b><span>${b}</span>`).join(''); };

  /* 설정 화면 뒤에서 실제 경기를 돌린다: 내 자리의 눈높이 */
  function dress() { C = Tm.look(team.color); if (V) V.team(C, team.name); $('club').textContent = team.name; board(); demo(); }       // 유니폼이나 팀 이름이 바뀌었을 때
  function demo() {
    if (!V || state !== 'menu') return; seed = (Math.random() * 1e9) | 0;
    W = BU.create({ form: cfg.form, side: cfg.side, oppForm: T.FORMS[seed % 3], press: 1, kit: pickKit(), no: me().no, nos: Tm.numbers(team, me().no), seed }); V.load(W); logAt = 0; menuT = 0; eye.look = 0; eye.pitch = -0.05;
  }

  /* ------------------------------------------------ 시작 */
  function newSet(ev, sure) {
    if (hands() && TC && !cfg.drill) { startDrill(); return; }
    if (coarse && !hands() && cfg.tilt === null && window.DeviceOrientationEvent) { $('askSay').textContent = ''; $('ask').hidden = false; $('askOn').focus(); return; }       // 처음 한 번만 묻는다
    if (TC && !hands() && cfg.tilt && !TC.tilt.live && !sure) { tiltTry('tiltSay').then(() => newSet(null, true)); return; }       // 켜 두었는데 값이 없으면(새로고침 뒤) 한 번 다시 받는다
    set = { opp: T.FORMS[Math.floor(Math.random() * 3)], kit: pickKit(), len: cfg.len, n: 0, list: [] }; big(); nextSeq(); }
  function reset() { hip = hold = armed = spotV = spotS = null; up = dside = 0; lockT = -1; tempo = 1; $('gauge').hidden = true; $('tag').textContent = ''; eye.look = W.user.yaw; eye.pitch = -0.07; eye.off = 0; trap = null; press = null; oneKick = null; glance = snap = turnTo = null; ref = eye.look; mapX = null; if (TC) { TC.reset(); TC.tilt.center(); } inp.kick = null; callT = 0; raise.clear(); }
  function nextSeq(again) {
    if (!again) { set.n++; seed = (Math.random() * 1e9) | 0; }
    if (set.ck) return nextCorner(again);
    const sc = set.scene, base = { press: cfg.press, kit: set.kit, easy: hands(), skill: me(), no: me().no, nos: Tm.numbers(team, me().no), seed };
    W = BU.create(sc ? Object.assign(base, { scene: sc, as: set.as, calm: set.guide }) : Object.assign(base, { form: cfg.form, side: cfg.side, oppForm: set.opp, def: !!cfg.def })); V.load(W); logAt = 0; reset();
    $('seq').textContent = sc ? (set.guide ? '익히기' : '시험') + ` · ${W.user.lab}` : `시퀀스 ${set.n} / ${set.len}`; show('play'); lock(); snd.start(); snd.amb(true); $('coach').hidden = !(sc && set.guide); $('skip').hidden = true;
    const src = W.P[W.ball.owner]; if (sc) { $('toast').style.opacity = 0; if (!set.guide) toast('시험입니다. 표시가 없고, 상대가 실제로 끊습니다', 2600); return; }
    const L = hands() ? HTIPS : TIPS, tip = coarse && cfg.tips < L.length ? L[cfg.tips++] : ''; if (tip) save();
    toast(`${BU.josaI(src.lab)} 공을 갖고 있습니다. ` + (tip || (set.n === 1 ? `상대는 ${KITS[set.kit][0]} 유니폼입니다` : '받기 전에 주변을 보고 몸을 여세요')), tip ? 4200 : 3200);
  }
  /* 코너킥 한 번. 섞어서 시험이면 전술을 무작위로 고르고, 무엇인지는 키커의 신호로만 알려 준다 */
  function nextCorner(again) {
    const q = set.ck, c = team.ck, who = {}; if (again && !q.guide) seed = (Math.random() * 1e9) | 0; if (q.mix) q.t = q.mix[Math.floor(Math.random() * q.mix.length)]; for (const r of CK.ALL) { const p = team.players.find(p => p.id === c.who[r] && p.name !== '나'); if (p && p.id !== me().id) who[r] = p; }
    W = CK.create({ t: q.t, c, role: q.role, side: q.side, calm: q.guide, who, skill: me(), no: me().no, kit: set.kit, seed }); V.load(W); logAt = 0; reset(); eye.look = W.user.yaw;
    $('seq').textContent = `${q.guide ? '익히기' : '시험'} · ${CK.ko(q.role)}`; show('play'); lock(); snd.start(); snd.amb(true); $('coach').hidden = !q.guide; $('skip').hidden = true; $('toast').style.opacity = 0;
    if (!q.guide) toast(q.role === 'K' ? (q.mix ? `이번에는 ‘${q.t.call}’ ${q.t.name}입니다` : '시험입니다. 누르고 있다가 알맞은 세기에서 떼세요') : q.mix ? '시작 자리로 가서 신호를 들으세요. 어느 전술인지는 신호로만 압니다' : `시험입니다. 시작 자리로 가서 ‘${q.t.call}’ 신호를 기다리세요`, 3000);
  }
  const HTIPS = ['공이 오기 전에 원을 휙 쓸어 어깨 너머를 보세요', '원 아래 [받기]로 받을 발을 고르고, 원을 톡 눌러 몸을 열어 두세요', '패스 버튼은 초록 칸에서 떼면 됩니다', '공이 오기 전에 패스를 누르면 논스톱입니다'];
  const TIPS = ['공이 오기 전에 화면을 옆으로 쓸어 어깨 너머를 보세요', '왼손 스틱을 살짝만 밀면 몸만 돌아갑니다. 앞쪽으로 반쯤 여세요', '받을 발을 톡 눌러 두고, 받은 뒤 발 버튼을 떼면 찹니다', '발 버튼을 누른 채 옆으로 끌면 겨냥, 위로 밀면 강한 패스입니다'];
  /* 휴대폰에서는 전체 화면으로. 접은 폴드(좁은 화면)는 가로가 훨씬 넓게 보여 가로로 고정을 시도한다. 막혀 있으면 그대로 한다 */
  let wasFull = false, calm = 0;                                     // calm: 이때까지의 크기 변화는 전체 화면·가로 고정 때문이다
  function big() {
    calm = performance.now() + 2500; if (!coarse || !cfg.full || document.fullscreenElement || !document.documentElement.requestFullscreen) return;
    try { document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => { wasFull = true; const o = screen.orientation; if (!o || !o.lock) return; if (Math.min(screen.width, screen.height) < 560) return o.lock('landscape'); if (cfg.tilt) return o.lock(o.type); /* 폰을 눕힐 때 화면이 돌아가지 않게 */ }).catch(() => {}); } catch (e) { /* 막힌 화면에서는 그대로 */ }
  }
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && wasFull) { wasFull = false; if (state === 'play') pause(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') pause(); });
  const buzz = ms => { if (coarse && cfg.buzz && navigator.vibrate) try { navigator.vibrate(ms); } catch (e) { /* 무시 */ } };
  let toastT = 0; const toast = (t, ms) => { $('toast').textContent = t; $('toast').classList.remove('sign'); $('toast').style.opacity = 1; toastT = performance.now() + (ms || 1600); };

  /* ------------------------------------------------ 입력 */
  const view = $('view'); let locked = false, noLock = false;
  function lock() { if (coarse || noLock) return; try { const r = view.requestPointerLock && view.requestPointerLock(); if (r && r.catch) r.catch(() => { noLock = true; }); } catch (e) { noLock = true; } }
  document.addEventListener('pointerlockchange', () => { const was = locked; locked = document.pointerLockElement === view; if (was && !locked && state === 'play' && (W.phase === 'live' || W.phase === 'def')) pause(); });
  document.addEventListener('pointerlockerror', () => { if (!noLock) { noLock = true; toast('마우스를 화면 왼쪽·오른쪽 끝에 두면 시선이 계속 돕니다', 3500); } });
  const look = (dx, dy, k) => { eye.look = wrap(eye.look + dx * k); eye.pitch = clamp(eye.pitch - dy * k, -1.25, 0.6); };
  let mx = 0.5;
  addEventListener('mousemove', e => { if (state !== 'play' || coarse) return; mx = e.clientX / innerWidth; if (locked || noLock) look(e.movementX, e.movementY, 0.0021 * cfg.sens); });
  function pause() { if (state !== 'play') return; press = null; oneKick = null; hold = null; inp.kick = null; if (TC) TC.reset(); for (const k in key) key[k] = false; $('pauseText').textContent = coarse ? '준비되면 이어서 하세요.' : '이어서 하기를 누르면 마우스가 다시 시선이 됩니다.'; show('pause'); snd.amb(false); }
  $('resume').onclick = () => { big(); if (TC) TC.tilt.center(); show('play'); lock(); snd.start(); snd.amb(true); };
  $('btnPause').onclick = pause;
  const has = () => W && W.ball.owner === W.user.i;
  /* 발 버튼을 누르고 떼기. finger 면 휴대폰 규칙(떼면 차고, 끌어 겨냥하고, 누르고 기다리면 논스톱) */
  /* 코너킥의 단추: 키커는 누르고 있는 시간이 세기, 나머지는 공이 닿기 직전에 한 번 누른다 */
  const ckDown = foot => { if (state !== 'play' || W.ck.st === 'end' || hold) return; if (W.user.k === 'K') { if (W.ck.st === 'set') { hold = { foot, kind: 'long', t: performance.now(), target: -1, off: false }; buzz(6); } } else { inp.act = { side: foot }; buzz(10); } };
  const ckUp = (foot, bad) => { if (!hold || hold.foot !== foot) return; const q = hold; hold = null; if (bad || q.off) return toast('킥을 거뒀습니다', 700); inp.kick = { foot, power: S.power(me(), foot, 'long', (performance.now() - q.t) / 1000) }; };
  const footDown = (foot, kind, finger) => {
    if (W && W.ck) return ckDown(foot);
    if (state === 'play' && W.phase === 'def') { if (!finger || kind === 'short') inp.tackle = foot; return; }       // 뺏긴 뒤에는 그 발을 뻗는다
    if (state !== 'play' || W.phase !== 'live') return; kind = kind || 'short';
    if (has()) { press = { foot, kind, finger, kick: true, power: '', t: performance.now() }; return; }
    if (finger) { press = { foot, kind, finger, kick: false, power: '', was: trap, t: performance.now() }; if (kind !== 'long') trap = foot; return; }
    if (key.f) { oneKick = { foot, kind: kind === 'out' ? 'out' : 'short', t: W.t }; toast(`${FOOT[foot].ko} 논스톱 준비`, 900); return; }
    oneKick = null; trap = foot;
  };
  const PW = { firm: 1, soft: -1 }, PKO = { firm: '강하게', soft: '약하게', cancel: '놓으면 취소', '': '보통' };
  const footUp = (foot, cancelled) => {
    if (W && W.ck) return ckUp(foot, cancelled);
    if (!press || press.foot !== foot) return; const p = press; press = null;
    if (!p.kick) { if (oneKick && oneKick.hold) { oneKick = null; inp.kick = null; } return; }
    if (state !== 'play' || !has()) return;
    if (cancelled || p.power === 'cancel') { toast('패스를 거뒀습니다', 700); return; }
    const kind = p.kind === 'short' && !p.finger && key.shift ? 'long' : p.kind;
    if (!FOOT[p.foot][kind]) { toast('바깥발 패스는 오른발만 됩니다', 1500); return; }
    inp.kick = { foot: p.foot, kind, target: aim.target, point: { x: aim.point.x, z: aim.point.z }, firm: p.finger ? PW[p.power] || 0 : performance.now() - p.t > 260 ? 1 : 0 };
  };
  view.addEventListener('mousedown', e => { if (state !== 'play' || coarse) return; e.preventDefault(); if (!locked && !noLock) { lock(); return; } if (e.button === 0) footDown('L', e.shiftKey ? 'long' : 'short'); else if (e.button === 2) footDown('R', e.shiftKey ? 'long' : 'short'); });
  addEventListener('mouseup', e => { if (e.button === 0) footUp('L'); else if (e.button === 2) footUp('R'); });
  view.addEventListener('contextmenu', e => e.preventDefault());
  const MAP = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', KeyQ: 'q', KeyE: 'e', KeyZ: 'z', KeyC: 'c', KeyF: 'f', Space: 'space', ShiftLeft: 'shift', ShiftRight: 'shift', ArrowLeft: 'al', ArrowRight: 'ar', ArrowUp: 'au', ArrowDown: 'ad' };
  addEventListener('keydown', e => {
    if (state !== 'play') { if (state === 'review' && e.code === 'Space' && !/BUTTON|INPUT/.test(e.target.tagName)) { e.preventDefault(); $('play').click(); } return; }
    const k = MAP[e.code]; if (k) { key[k] = true; e.preventDefault(); }
    if (e.repeat) return;
    if (e.code === 'KeyJ') footDown('L'); else if (e.code === 'KeyK') footDown('R'); else if (e.code === 'KeyL' || e.code === 'KeyR') footDown('R', 'long'); else if (e.code === 'KeyI' || e.code === 'KeyT') footDown('R', 'out'); else if (e.code === 'KeyP' || e.code === 'Escape') pause();
  });
  addEventListener('keyup', e => { const k = MAP[e.code]; if (k) key[k] = false; if (e.code === 'KeyJ') footUp('L'); else if (e.code === 'KeyK' || e.code === 'KeyL' || e.code === 'KeyR' || e.code === 'KeyI' || e.code === 'KeyT') footUp('R'); });
  addEventListener('blur', () => { for (const k in key) key[k] = false; press = null; if (state === 'play') pause(); });
  /* 휴대폰 조작 (touch.js). 노트북 겸용 기기에서는 첫 손가락 터치 때 켠다 */
  function touchOn() {
    if (TC) return; coarse = true; body.classList.add('touch');
    Object.assign(BU.HINT, { scan: '빈 화면을 옆으로 쓸기', turn: '왼손 스틱을 살짝 밀어', trap: '왼발·오른발 버튼을 톡 눌러', one: '발 버튼을 누른 채 기다렸다가', power: '발 버튼을 위로 밀어' });
    TC = BU.Touch({
      playing: () => state === 'play', down: (f, k) => footDown(f, k, true), up: footUp, stickStart: () => { ref = eye.look; },
      look: (dx, dy, k) => { snap = null; look(dx * (press && aim.target >= 0 ? 0.62 : 1), TC.tilt.live ? 0 : dy * 0.8, k * cfg.sens); },      // 겨냥 중 동료 위에서는 조금 뻑뻑하게
      saveLook: () => ({ look: eye.look, pitch: eye.pitch }), restoreLook: o => { eye.look = o.look; eye.pitch = o.pitch; },
      glance: d => { snap = null; glance = { d, t: 0.7, y: hands() ? W.user.yaw : null }; if (drill) drill.glance = true; },
      tap: (x, y) => {
        let b = null, bd = 56; const r = view.getBoundingClientRect();
        for (const m of W.usList) { if (m.user) continue; for (const h of [1.1, 2.1]) { const q = V.project(m.x, h, m.z), d = q.in ? hyp(q.x * r.width - (x - r.left), q.y * r.height - (y - r.top)) : 1e9; if (d < bd) { bd = d; b = m; } } }
        glance = null; if (hands()) { if (b && W.phase === 'live') { hip = yawTo(W.user, b); lockT = b.i; buzz(8); } return; }       // 양손 조작에서 동료를 누르면 몸을 그 동료 쪽으로
        snap = { m: b, t: 0.35 };
      },
      align: () => { turnTo = { a: eye.yaw, t: 0.6 }; },               // 왼쪽을 톡: 골반을 지금 보는 쪽으로
      waiting: () => !!press && !press.kick, undo: () => { trap = press ? press.was : trap; press = null; if (oneKick && oneKick.hold) oneKick = null; inp.kick = null; },
      power: p => { if (press && press.power !== p) { press.power = p; buzz(p ? 10 : 5); if (p === 'cancel' && oneKick && oneKick.hold) { oneKick = null; inp.kick = null; press.off = true; } } },
      /* 양손 조작 */
      turn: d => { if (W.ck) return; if (W.phase === 'def') { dside = d; return; } if (W.phase !== 'live') return; hip = wrap((hip != null ? hip : W.user.yaw) + d * 45 * DEG); lockT = -1; retarget(); buzz(6); if (drill) drill.turned = d; },
      canTrap: () => W.phase === 'live' && !has(),
      headUp: () => { up = 0.9; glance = null; },
      press: (foot, act) => {
        if (W.ck) { if (act !== 'trap') { ckDown(foot); if (hold) hold.act = act; } return; }
        if (W.phase === 'def') { if (act === 'short') inp.tackle = foot; return; } if (W.phase !== 'live') return;
        if (act === 'trap') { trap = foot; armed = null; buzz(8); return; }
        if (hold) return; armed = null; hold = { foot, kind: act, t: performance.now(), target: null, off: false }; takeAim(); hold.target = aim.target; buzz(6);
      },
      release: (foot, act, bad) => {
        if (W.ck) { if (hold && hold.act === act) ckUp(foot, bad); return; }
        if (!hold || hold.foot !== foot || hold.kind !== act) return; const q = hold; hold = null; if (bad) { toast('패스를 거뒀습니다', 700); return; }
        const sec = (performance.now() - q.t) / 1000, k = shot(q, sec); k.slid = q.slid;
        if (has()) inp.kick = Object.assign(k, { prep: sec * cfg.speed * tempo }); else if (W.phase === 'live') armed = Object.assign(k, { t: W.t });
      },
      slide: d => { if (W.ck) return; slideTo(d); if (drill && hold) drill.slid = true; }, cancel: v => { if (hold) hold.off = v; }
    });
    aids(); keysHelp(); $('help').open = false;
    const ctl = () => {
      Object.assign(BU.HINT, hands() ? { scan: '원을 휙 쓸기', turn: '원을 톡 눌러', trap: '원 아래 [받기]를 눌러', one: '공이 오기 전에 패스 버튼을 눌러', power: '패스 버튼을 조금 더 오래 눌러' } : { scan: '빈 화면을 옆으로 쓸기', turn: '왼손 스틱을 살짝 밀어', trap: '왼발·오른발 버튼을 톡 눌러', one: '발 버튼을 누른 채 기다렸다가', power: '발 버튼을 위로 밀어' });
      $('ctlSay').textContent = hands() ? '왼손 엄지는 왼쪽 일만, 오른손 엄지는 오른쪽 일만 합니다.' : '왼손은 이동과 몸, 오른손은 시선과 발. 바깥발 패스와 기울기 시야를 쓸 수 있습니다.'; $('goDrill').hidden = !hands(); $('tiltBox').hidden = hands(); $('gazeBox').hidden = !hands(); body.classList.toggle('hands', hands()); if (TC) TC.tilt.listen(!hands() && !!cfg.tilt); keysHelp();
    };
    seg('fCtl', [['hands', '양손 조작'], ['full', '전체 조작']], 'ctl', ctl); ctl(); seg('fGaze', [['feet', '발밑으로 내려감'], ['front', '앞을 봄']], 'gaze');
    seg('fTilt', [[true, '켜기'], [false, '끄기']], 'tilt', () => { const on = cfg.tilt; $('tiltSay').textContent = ''; if (on) tiltTry('tiltSay'); else TC.tilt.listen(false); });
    if (cfg.tilt && !hands()) { TC.tilt.listen(true); setTimeout(() => { if (!TC.tilt.live) $('tiltSay').textContent = '아직 기울기 값이 들어오지 않습니다. 켜기를 다시 눌러 보세요.'; }, 2500); }
  }
  const drawTilt = () => $('fTilt').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === String(cfg.tilt)));
  const NOTILT = { app: '클로드 앱 안에서는 기울기 센서를 쓸 수 없습니다. 링크를 크롬에서 열면 됩니다.', denied: '기울기 센서가 허용되지 않았습니다.', none: '이 화면에서는 기울기 값이 들어오지 않습니다. 클로드 앱이라면 크롬에서 열어 보세요.' };
  function tiltTry(out) {
    $(out).textContent = '기울기 센서를 확인하고 있습니다. 허용할지 묻는 창이 뜨면 허용을 눌러 주세요.';
    return TC.tilt.ask().then(r => {
      const ok = r === 'ok'; if (!ok) { cfg.tilt = false; save(); TC.tilt.listen(false); } drawTilt();
      $(out).textContent = ok ? '켜졌습니다. 시퀀스가 시작될 때 들고 있던 각도가 기준이 됩니다.' : NOTILT[r] + ' 지금은 화면을 끌어 위아래를 봅니다.'; return ok;
    });
  }
  $('askOn').onclick = () => { cfg.tilt = true; save(); tiltTry('askSay').then(ok => { if (ok) { $('ask').hidden = true; newSet(); } }); };
  $('askOff').onclick = () => { cfg.tilt = false; save(); drawTilt(); $('ask').hidden = true; newSet(); };
  $('go').onclick = newSet; $('toMenu').onclick = $('rMenu').onclick = $('sMenu').onclick = toMenu; function toMenu() { if (drill) stopDrill(); $('coach').hidden = true; snd.amb(false); if (document.fullscreenElement) { wasFull = false; document.exitFullscreen().catch(() => {}); } const t = editing; editing = null; if (t) { if (t.ck) coach.corner.edit(t.ck); else coach.open(t); return; } show('menu'); hist(); demo(); }
  $('next').onclick = () => { if (set.scene || set.ck) set.go[0](); else if (set.n >= set.len) summary(); else nextSeq(); };
  $('again').onclick = () => { if (set.scene || set.ck) return set.go[1](); set.list.pop(); nextSeq(true); }; $('newSet').onclick = newSet;

  /* ------------------------------------------------ 겨냥 */
  /* 양손 조작: 내 몸 정면에 가장 가까운 동료. 시야 가운데와 같지만, 공이 올 때처럼 눈이 공을 따라가는 동안에도 흔들리지 않게 골반 방향으로 잰다.
     패스 버튼을 누르는 순간의 동료로 굳는다. 그 뒤에 톡으로 몸을 돌리면 새 정면의 동료로, 누른 채 옆으로 밀면 그쪽 다음 동료로 바뀐다.
     논스톱도 같은 규칙이다: 공이 닿을 때 몸이 향한 쪽으로 나간다 */
  const front = () => hip != null ? hip : has() && W.ctrl && W.ctrl.state === 'touch' && W.ctrl.turnTo != null ? W.ctrl.turnTo : W.user.yaw;
  function facing(kind, foot) {
    const u = W.user, a = front(), long = kind === 'long', far = long ? S.reach(me(), foot, 'long') : 28; let t = -1, bc = 1e9;
    for (const m of W.usList) {
      if (m.user) continue; const d = dist(u, m), da = Math.abs(wrap(yawTo(u, m) - a)) / DEG; if (da > 34 || d < 3) continue;
      const c = da + Math.max(0, d - far) * 0.9 + (long && d < 16 ? 30 : 0) - (aim.target === m.i ? 5 : 0); if (c < bc) { bc = c; t = m.i; }
    } return t;
  }
  /* 누르고 있거나 논스톱을 걸어 둔 뒤에 몸을 돌렸다: 새 정면의 동료로. 이미 뗀 논스톱의 세기는 거리에 맞춰 같은 비율로 옮긴다. 옆으로 밀어 고른 동료는 그대로 둔다 */
  function retarget() {
    const q = hold || armed; if (!q || q.slid) return; const u = W.user, was = q.target >= 0 ? dist(u, W.P[q.target]) : 0, t = facing(q.kind, q.foot);
    if (q === armed) { if (was && t >= 0) q.power *= dist(u, W.P[t]) / was; const a = front(); q.point = { x: clamp(u.x + Math.cos(a) * q.power, -52, 52), z: clamp(u.z + Math.sin(a) * q.power, -33.8, 33.8) }; } q.target = t;
  }
  function handsAim() {
    const u = W.user, a = front(), long = !!hold && hold.kind === 'long', set = hold && hold.target != null ? hold.target : armed ? armed.target : lockT >= 0 ? lockT : null, t = set != null ? set : facing(hold && hold.kind, hold && hold.foot);
    const m = t >= 0 ? W.P[t] : null, d = m ? dist(u, m) : 14, y = m ? yawTo(u, m) : a;
    aim = { target: t, point: { x: clamp(u.x + Math.cos(a) * d, -52, 52), z: clamp(u.z + Math.sin(a) * d, -33.8, 33.8) }, d, yaw: y, long: long || !!armed && armed.kind === 'long', out: false };
  }
  /* 지금 겨눈 동료의 왼쪽(-1)·오른쪽(1) 옆 동료. 누르고 있는 패스로 닿는 사람만 */
  function beside(d) {
    const u = W.user, a = front(), lo = hold.kind === 'long' ? 14 : 3, hi = S.reach(me(), hold.foot, hold.kind) * 1.1, L = W.usList.filter(m => { const q = dist(u, m); return !m.user && q > lo && q < hi; }).map(m => ({ i: m.i, e: wrap(yawTo(u, m) - a) })).filter(o => Math.abs(o.e) < 80 * DEG).sort((p, q) => p.e - q.e), now = hold.target >= 0 ? wrap(yawTo(u, W.P[hold.target]) - a) : 0;
    const n = d > 0 ? L.find(o => o.e > now + 0.01) : L.filter(o => o.e < now - 0.01).pop(); return n ? n.i : -1;
  }
  function slideTo(d) { if (!hold || hold.off) return; const n = beside(d); if (n >= 0) { hold.target = n; hold.slid = true; buzz(8); } }
  /* 누른 시간으로 만든 한 번의 패스 */
  function shot(q, sec) {
    const u = W.user, p = S.power(me(), q.foot, q.kind, sec), a = front(); return { foot: q.foot, kind: q.kind, target: q.target, firm: 0, power: p, point: { x: clamp(u.x + Math.cos(a) * p, -52, 52), z: clamp(u.z + Math.sin(a) * p, -33.8, 33.8) } };
  }
  function takeAim() {
    if (W.ck) { aim = { target: -1, point: { x: W.ball.x, z: W.ball.z }, d: 0, yaw: eye.yaw, long: false, out: false }; return; }
    if (hands()) return handsAim();
    const u = W.user, a = eye.yaw; const cone = (coarse ? 12 : 9) * DEG;
    let best = null, bc = cone;
    for (const m of W.usList) {
      if (m.user) continue; const d = dist(u, m), da = Math.abs(wrap(yawTo(u, m) - a)); if (da > cone || d < 1.5) continue;
      const c = da + Math.abs(eye.p - Math.atan2(-0.6, d)) * (coarse ? 0.12 : 0.3); if (c < bc) { bc = c; best = m; }
    }
    const L = press && press.kind === 'long' || (key.shift && !coarse), O = !L && (press && press.kind === 'out' || oneKick && oneKick.kind === 'out');
    let d = eye.p < -0.02 ? 1.72 / Math.tan(-eye.p) : 45; d = clamp(d, L ? 20 : 4, L ? 60 : 38);
    aim = { target: best ? best.i : -1, point: { x: clamp(u.x + Math.cos(a) * d, -52, 52), z: clamp(u.z + Math.sin(a) * d, -33.8, 33.8) }, d: best ? dist(u, best) : d, long: L, out: !!O };
  }

  /* ------------------------------------------------ 화면 표시 */
  const bc = $('body').getContext('2d');
  function drawBody() {
    /* 위가 내 몸의 정면이다. 발·공·시선·공이 오는 쪽이 모두 몸 기준으로 그려진다. */
    const x = bc, S = 336, c = S / 2, u = W.user, on = has(); x.clearRect(0, 0, S, S); x.save(); x.translate(c, c);
    x.fillStyle = 'rgba(12,34,20,.5)'; x.beginPath(); x.arc(0, 0, 164, 0, 7); x.fill();
    const up = a => a - Math.PI / 2;
    if (cfg.fit && W.phase !== 'def') for (const [f, kd, r, w] of aim.long ? [['L', 'long', 150, 9], ['R', 'long', 138, 9]] : [['L', 'short', 150, 9], ['R', 'short', 138, 9], ['R', 'out', 127, 4]]) { const k = FOOT[f][kd]; x.lineWidth = w; x.lineCap = 'butt'; x.strokeStyle = f === 'L' ? 'rgba(88,208,248,.95)' : 'rgba(250,140,62,.95)'; x.beginPath(); x.arc(0, 0, r, up(k.lo * DEG), up(k.hi * DEG)); x.stroke(); }
    const h = wrap(eye.yaw - u.yaw); x.fillStyle = 'rgba(255,255,255,.2)'; x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, 128, up(h - 0.55), up(h + 0.55)); x.fill();
    const foot = (sx, col, act) => { x.save(); x.translate(sx, -16); x.fillStyle = col; x.globalAlpha = act ? 1 : 0.55; x.beginPath(); x.ellipse(0, 0, 13, 30, 0, 0, 7); x.fill(); if (act) { x.lineWidth = 5; x.strokeStyle = '#fff'; x.stroke(); } x.restore(); };
    const D = W.phase === 'def' ? W.def : null, rc = f => D && cfg.fit && BU.TR.canReach(W, f), cur = on ? W.ctrl && W.ctrl.foot : D ? (rc('L') ? 'L' : rc('R') ? 'R' : null) : oneKick ? oneKick.foot : trap;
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
     고개를 돌려 본 선수만, 마지막으로 본 자리에 3초 동안 남았다가 흐려지며 사라진다(기본). 우리 포백은 늘 함께 움직이는 줄이라 흐리게 남긴다.
     상대는 번호 없이 유니폼 색 점으로만 — 포메이션 이름은 여전히 알려 주지 않는다 */
  const mc = $('map').getContext('2d'), MINI = { w: 74, h: 41 }, ORDER = { LB: 0, LCB: 1, RCB: 2, RB: 3 }; let mapX = null, mapPts = [];
  const MEMO = 3, memo = p => { const a = W.t - p.seen; return a < MEMO ? clamp((MEMO - a) / 1.5, 0.3, 1) : 0; };       // 기억이 남은 정도
  function drawMap(dt) {
    const on = cfg.map; body.classList.toggle('map', !!on); if (!on) return;
    const cv = $('map'), d = Math.min(devicePixelRatio || 1, 3), cw = cv.clientWidth, ch = cv.clientHeight, w = Math.round(cw * d), h = Math.round(ch * d); if (!w) return; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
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
    const a = eye.yaw; x.fillStyle = 'rgba(255,255,255,.28)'; x.beginPath(); x.moveTo(X(u.z), Y(u.x)); x.arc(X(u.z), Y(u.x), 13 * s, a - Math.PI / 2 - 0.55, a - Math.PI / 2 + 0.55); x.fill();       // 내가 보는 쪽
    x.textAlign = 'center'; x.textBaseline = 'middle'; mapPts = [];
    const put = (p, rr, fill, line, txt, ink, al, at) => { const px = X(at ? at.sz : p.z), y0 = Y(at ? at.sx : p.x), out = y0 < 0 || y0 > h, py = out || F.includes(p) ? edge(y0) : y0; if (out && !F.includes(p)) return; if (al == null) al = 1; mapPts.push({ team: p.team, lab: p.lab, n: p.no, out, al, x: px / w, y: py / h }); x.globalAlpha = al * (out ? 0.6 : 1); x.fillStyle = fill; x.beginPath(); x.arc(px, py, rr, 0, 7); x.fill(); x.lineWidth = 1.4 * d; x.strokeStyle = line; x.stroke(); if (txt) { x.font = `800 ${rr * 1.3}px Archivo,Arial`; x.fillStyle = ink; x.fillText(txt, px, py + 0.5 * d); } x.globalAlpha = 1; };
    if (hands() && (coming() || pointing()) && aim.target >= 0) { const m = W.P[aim.target]; x.strokeStyle = '#fff'; x.lineWidth = 1.6 * d; x.setLineDash([4 * d, 3 * d]); x.beginPath(); x.moveTo(X(u.z), Y(u.x)); x.lineTo(X(m.z), Y(m.x)); x.stroke(); x.setLineDash([]); }       // 지금 패스할 동료
    for (const p of W.oppList) { const k = cfg.seeOpp ? memo(p) : 1; if (k) put(p, ro, p.g === 'GK' ? '#2fa58a' : KITS[W.opt.kit || 'red'][1], W.opt.kit === 'white' ? '#17181b' : 'rgba(255,255,255,.85)', '', '', k, cfg.seeOpp && p); }
    for (const p of W.usList) if (!p.user) { const line = F.includes(p), k = cfg.seeUs ? memo(p) : 1; if (k || line) put(p, r, shirt(p)[0], C.line, p.no, shirt(p)[1], line ? Math.max(0.4, k) : k, cfg.seeUs && !line && p); }
    put(u, r * 1.1, C.me, '#fff', u.no, C.meInk);
    /* 공이 창 밖이면 가장자리에 세모로 */
    const b = W.ball, bx = clamp(X(b.z), 5 * d, w - 5 * d), by = Y(b.x), off = by < 0 ? -1 : by > h ? 1 : 0; x.fillStyle = '#fff'; x.strokeStyle = '#15241b'; x.lineWidth = 1.5 * d; x.beginPath();
    if (off) { const y0 = off < 0 ? 2 * d : h - 2 * d; x.moveTo(bx, y0); x.lineTo(bx - 6 * d, y0 - off * 9 * d); x.lineTo(bx + 6 * d, y0 - off * 9 * d); x.closePath(); } else x.arc(bx, by, 3.6 * d, 0, 7); x.fill(); x.stroke();
  }
  /* 양손 조작의 표시: 발 버튼의 성공 가능성, 바닥 화살표 끝의 이름, 세기 눈금 */
  const KEYS = [...document.querySelectorAll('#hands button')].map(b => [b, b.dataset.foot, b.dataset.act]), word = (b, t) => { if (b._t !== t) { b._t = t; b.innerHTML = t; } };
  const uncorner = () => { body.classList.remove('ck'); delete body.dataset.ck; for (const [b, f, kd] of ACTS) if (kd !== 'short') b.textContent = kd === 'long' ? '롱킥' : '바깥발'; else b.textContent = FOOT[f].ko; };
  const coming = () => W.phase === 'live' && !!W.pass && W.pass.to === W.user.i;
  const pointing = () => W.phase === 'live' && (has() || !!hold || !!armed || (!!W.pass && W.pass.to === W.user.i && dist(W.ball, W.user) < 7));       // 바닥 화살표를 보일 때
  function handsHud(act, arrow) {
    const u = W.user, on = has(), D = W.phase === 'def' ? W.def : null, t = aim.target >= 0 ? W.P[aim.target] : null, sk = me(), pi = act ? BU.pressInfo(W, u) : null, phi = wrap(aim.yaw - (hip != null ? hip : u.yaw)); body.classList.toggle('mine', arrow); body.classList.toggle('got', on);
    for (const [b, f, a] of KEYS) {
      if (a === 'trap') { b.classList.toggle('sel', !on && trap === f); continue; }
      if (D) { word(b, a === 'short' ? FOOT[f].ko + '<br>뻗기' : FOOT[f].ko); b.classList.toggle('good', a === 'short' && cfg.fit && BU.TR.canReach(W, f)); b.classList.toggle('dim', D.slow > W.t); b.classList.remove('sel'); continue; }
      let p = null; if (act && t && !(a === 'long' && aim.d < 13)) { const pl = kickPlan(f, a, phi, { ballFoot: on ? W.ctrl.foot : null, pressDist: pi.d, oneTouch: !on }); p = S.chance(sk, f, a, aim.d, pl.sigma / FOOT[f][a].sigma); }
      word(b, `${FOOT[f].ko}<br>${a === 'long' ? '롱패스' : '숏패스'}` + (cfg.fit && act && t ? `<small>${p == null ? '–' : Math.min(95, Math.round(p * 20) * 5) + '%'}</small>` : ''));
      b.classList.toggle('good', cfg.fit && p != null && p >= 0.6); b.classList.toggle('dim', cfg.fit && !!act && !!t && !(p >= 0.25)); b.classList.toggle('sel', !!armed && armed.foot === f && armed.kind === a);
    }
    /* 화살표 끝의 이름표 */
    /* 공이 오는 동안에도 '지금 차면 누구에게 가는지'를 알 수 있게, 패스가 떠난 순간부터 보여 준다 (논스톱의 방향) */
    const tag = $('tag'); if ((arrow || coming()) && !hold) {
      const q = V.project(u.x + Math.cos(aim.yaw) * 2.7, 0.05, u.z + Math.sin(aim.yaw) * 2.7), ok = arrow && q.in && q.y > 0.14, e = wrap(aim.yaw - eye.yaw), side = ok || Math.abs(e) < (V.half || 0.8) ? 0 : Math.sign(e);
      const txt = (side < 0 ? '◀ ' : '') + (on ? '' : armed ? '논스톱 ' : '다음 ') + (t ? `${t.lab} ${Math.round(aim.d)}m` : '앞에 동료 없음') + (side > 0 ? ' ▶' : ''); if (tag.textContent !== txt) tag.textContent = txt;
      tag.style.left = clamp(ok ? q.x : 0.5 + clamp(e / (V.half || 0.8), -1, 1) * 0.34, 0.16, 0.84) * 100 + '%'; tag.style.top = clamp(ok ? q.y : 0.52, 0.2, 0.6) * 100 + '%';
    } else if (tag.textContent) tag.textContent = '';
    /* 세기 눈금: 초록 칸에서 떼면 동료 발밑 */
    const g = $('gauge'); g.hidden = !hold || W.phase !== 'live'; if (!g.hidden) {
      const sec = (performance.now() - hold.t) / 1000, p = S.power(sk, hold.foot, hold.kind, sec), lo = S.HOLD[hold.kind].lo, hi = S.reach(sk, hold.foot, hold.kind), at = v => clamp((v - lo) / (hi - lo), 0, 1) * 100, s = S.slack(aim.d), ok = t && S.matched(p, aim.d);
      const z = t && aim.d - s < hi ? [at(aim.d - s), at(aim.d + s)] : [0, 0]; $('gZone').style.left = z[0] + '%'; $('gZone').style.width = Math.max(t && z[1] >= z[0] && aim.d - s < hi ? 5 : 0, z[1] - z[0]) + '%'; $('gFill').style.width = at(p) + '%'; g.classList.toggle('off', hold.off); g.classList.toggle('now', !!ok && !hold.off);
      const kd = `${FOOT[hold.foot].ko} ${hold.kind === 'long' ? '롱' : '숏'}`; $('gText').textContent = hold.off ? '떼면 취소' : !t ? `${kd} · 빈 공간으로 ${Math.round(p)}m` : aim.d - s >= hi ? `${t.lab} ${Math.round(aim.d)}m · 힘껏 차도 ${Math.round(hi)}m 입니다` : `${kd} → ${t.lab} ${Math.round(aim.d)}m` + (ok ? ' · 지금!' : '');
      for (const [id, d] of [['gL', -1], ['gR', 1]]) { const n = beside(d), s = n < 0 || hold.off ? '' : d < 0 ? '◀ ' + W.P[n].lab : W.P[n].lab + ' ▶'; if ($(id).textContent !== s) $(id).textContent = s; }       // 옆으로 밀면 바뀔 동료
    }
  }
  /* 코치 패턴의 말풍선. 굵은 줄은 지금 할 일 하나, 작은 줄은 코치의 말. 가기 → 몸 열기 → 받기 → 돌기 → 주기를 한 번에 하나씩 */
  function caption() {
    const Z = W.scene, Q = BU.Scene, n = Q.next(Z), m = Q.want(W), u = W.user, on = has(), taps = a => { const k = Math.round(wrap(a - front()) / (45 * DEG)), d = k < 0 ? '왼쪽' : '오른쪽'; return !k ? '' : hands() ? `${d} 원 톡 ${Math.abs(k)}번` : `몸을 ${d}으로 ${Math.abs(k) * 45}도`; };
    let b = '끝까지 해냈습니다', t = '';
    if (n) {
      const i = Z.i + 1, p = Z.s.steps[Z.i].b, sp = Q.spot(W), far = sp && dist(sp, u) > (sayFar ? 1 : 1.8), lab = k => Q.label(Z.s, k); sayFar = !!far; t = Q.say(Z.s, i, u.k);
      if (on && m && !m.user) { const k = taps(yawTo(u, m)); b = k ? `${k} — ${m.lab} 쪽 보기` : `${m.lab}에게 ${dist(u, m) > 27 ? '롱패스' : dist(u, m) > 18 ? '숏패스, 강하게' : '숏패스'}`; }
      else if (on) b = '공을 몰고 흰 원까지';
      else if (far) b = m && m.user ? `흰 원으로 — ${lab(p)}에게 받을 차례` : `흰 원으로 — ${lab(p)} → ${lab(n.b)}`;
      else if (m && m.user) { const f = Q.face(W), k = f == null ? '' : taps(f); b = W.pass && W.pass.to === u.i ? '공이 옵니다. 받으세요' : k ? `${k} — 몸을 엽니다` : `좋습니다. ${lab(p)}의 패스를 기다리세요`; if (Z.s.steps[Z.i + 2]) t = [t, `다음은 ${lab(Z.s.steps[Z.i + 2].b)}`].filter(Boolean).join(' · '); }
      else b = `좋습니다. ${lab(p)} → ${lab(n.b)}를 지켜보세요`;
      b = `${i}/${Z.s.steps.length - 1} ${b}`;
    }
    const s = `<b>${esc(b)}</b>${t ? `<span>${esc(t)}</span>` : ''}`; if (s !== said) { said = s; $('coachSay').innerHTML = s; } $('coach').classList.toggle('ok', !n);
  }
  let said = '', sayFar = false;
  /* 코너킥의 단추 글자와 세기 눈금 */
  const CKW = { head: s => `헤더<br>${s ? '니어 쪽' : '먼 쪽'}`, foot: (s, f) => `${FOOT[f].ko}<br>슛`, back: () => '되돌려<br>주기', flick: () => '뒤로<br>흘리기', cross: () => '다시<br>띄우기' };
  function cornerHud(now, dt) {
    const Q = W.ck, u = W.user, k = CK.keys(W), left = CK.mineIn(W), guide = set.ck.guide, hot = guide && left != null && left < 0.5 && left > -0.15, D = Q.t.seq[0].at, need = hyp(D[0] - 52.2, D[1] - 33.7), sk = me(); body.classList.add('ck'); body.dataset.ck = k;
    const put = (b, f, big) => { let w = ''; if (k === 'kick') { const inn = (f === 'L') === Q.m > 0; w = `${FOOT[f].ko}<br>${inn ? '안으로' : '밖으로'}<small>${Math.round(S.chance(sk, f, 'long', need) * 20) * 5}%</small>`; } else if (k) w = CKW[k]((f === 'L' ? -1 : 1) * Q.m > 0, f); if (!big) w = w.replace(/<br>/g, '\n').replace(/<small>.*<\/small>/, ''); if (big) word(b, w); else if (b.textContent !== w) b.textContent = w; b.classList.toggle('good', !!hot); b.classList.remove('sel', 'dim'); };
    if (hands()) for (const [b, f, a] of KEYS) { if (a !== 'trap') put(b, f, true); } else if (TC) for (const [b, f, kd] of ACTS) if (kd === 'short') put(b, f, false);
    const g = $('gauge'); g.hidden = !hold; if (hold) {
      const p = S.power(sk, hold.foot, 'long', (performance.now() - hold.t) / 1000), lo = S.HOLD.long.lo, hi = S.reach(sk, hold.foot, 'long'), at = v => clamp((v - lo) / (hi - lo), 0, 1) * 100, s = S.slack(need), ok = S.matched(p, need);
      $('gZone').style.left = at(need - s) + '%'; $('gZone').style.width = Math.max(5, at(need + s) - at(need - s)) + '%'; $('gFill').style.width = at(p) + '%'; g.classList.toggle('off', hold.off); g.classList.toggle('now', ok && !hold.off); $('gText').textContent = hold.off ? '떼면 취소' : need - s >= hi ? `${Math.round(need)}m · 이 발로는 힘껏 차도 ${Math.round(hi)}m 입니다` : `${CK.zone(D)} ${Math.round(need)}m` + (ok ? ' · 지금 떼세요!' : ''); $('gL').textContent = $('gR').textContent = '';
    }
    if (guide) { const [b, t] = CK.say(W), h = `<b>${esc(b)}</b>${t ? `<span>${esc(t)}</span>` : ''}`; if (h !== said) { said = h; $('coachSay').innerHTML = h; } $('coach').classList.toggle('ok', Q.st === 'end' && Q.out.kind === 'goal'); }
    $('tag').textContent = ''; $('aim').textContent = ''; $('arcL').style.opacity = $('arcR').style.opacity = 0; $('callL').style.opacity = $('callR').style.opacity = 0; body.classList.remove('mine', 'defend', 'got'); $('state').textContent = guide ? '' : Q.st === 'set' ? (u.k === 'K' ? '누르고 있다가 알맞은 세기에서 떼기' : '시작 자리로') : ''; if (now > toastT) $('toast').style.opacity = 0;
    raise.clear(); drawBody(); drawMap(dt || 0);
  }
  function hud(now, dt) {
    if (W.ck) return cornerHud(now, dt); if (body.classList.contains('ck')) uncorner();
    const u = W.user, on = has(), inc = W.pass && W.pass.to === u.i, act = on || inc || oneKick || hold || armed;
    if (hands()) handsHud(act && W.phase === 'live', pointing()); if (W.scene && set.guide) caption();
    const L = $('arcL'), R = $('arcR'), t = aim.target >= 0 ? W.P[aim.target] : null;
    if (!hands() && act && W.phase === 'live') {
      const phi = wrap((t ? yawTo(W.ball.owner === u.i ? W.ball : u, t) : eye.yaw) - u.yaw), kind = aim.long ? 'long' : aim.out ? 'out' : 'short', pw = press ? press.power : '';
      for (const [el, f] of [[L, 'L'], [R, 'R']]) { const q = footFit(f, kind, phi), far = aim.d > (f === 'L' ? FOOT.L.short.range : aim.out ? FOOT.R.out.range : 99); el.style.opacity = cfg.fit ? (!q.ok ? 0 : q.turn ? 0.12 : far ? 0.2 : q.fit > 0.95 ? 1 : 0.42) : 0; el.style.strokeWidth = q.ok && q.fit > 0.95 && !far ? 8 : 4; }
      $('aim').textContent = t ? `${t.lab} ${Math.round(aim.d)}m${aim.long ? ' 롱킥' : aim.out ? ' 바깥발' : ''}` : `빈 공간 ${Math.round(aim.d)}m`;
      if (pw) $('aim').textContent = pw === 'cancel' ? PKO[pw] : $('aim').textContent + ' · ' + PKO[pw];
      if (TC) for (const [b, f, kd] of ACTS) { if (!on && !oneKick) { b.classList.remove('good', 'dim'); continue; } const q = footFit(f, kd, phi), near = kd === 'long' ? aim.d > 20 : aim.d <= FOOT[f][kd].range, good = cfg.fit && q.ok && !q.turn && q.fit > 0.95 && near; b.classList.toggle('good', !!good); b.classList.toggle('dim', cfg.fit ? !good && (!q.ok || q.turn > 0 || q.fit < 0.6 || !near) : false); }
    } else { L.style.opacity = R.style.opacity = 0; $('aim').textContent = ''; if (TC) for (const [b] of ACTS) b.classList.remove('good', 'dim'); }
    const D = W.phase === 'def' ? W.def : null; body.classList.toggle('defend', !!D);
    if (TC) for (const [b, f, kd] of ACTS) if (kd === 'short') { const w = FOOT[f].ko + (D ? '\n뻗기' : ''); if (b.textContent !== w) b.textContent = w; if (D) { b.classList.toggle('good', cfg.fit && BU.TR.canReach(W, f)); b.classList.toggle('dim', D.slow > W.t); } }
    if (TC) { body.classList.toggle('mine', !!on); for (const [b, f, kd] of ACTS) b.classList.toggle('sel', !on && (oneKick ? oneKick.foot === f && oneKick.kind === kd : trap === f && kd === 'short')); }
    const h = press && press.finger ? press.kick || oneKick ? { soft: 33, '': 66, firm: 100, cancel: 0 }[press.power] : 0 : press ? clamp((performance.now() - press.t) / 260, 0, 1) * 100 : 0; $('hold').style.strokeDasharray = `${h} 100`;
    let s = '';
    if (W.phase === 'live') {
      if (W.kick) s = `${FOOT[W.kick.foot].ko} ${W.kick.kind === 'long' ? '롱킥' : W.kick.kind === 'out' ? '바깥발 패스' : '패스'} 준비`;
      else if (on) s = `공: ${FOOT[W.ctrl.foot].ko} 앞`;
      else if (armed) s = `${FOOT[armed.foot].ko} 논스톱 준비`;
      else if (oneKick) s = `${oneKick.kind === 'out' ? '바깥발' : FOOT[oneKick.foot].ko} 논스톱` + (oneKick.hold ? ' (떼면 취소)' : '');
      else if (press && press.kind === 'long') s = '롱킥 대기: 먼저 받습니다';
      else s = trap ? `받을 발: ${FOOT[trap].ko}` : inc ? '받을 발을 고르세요' :'';
    } else if (D) s = D.slow > W.t ? (D.robbed && !D.lunges.length ? '균형을 잃었습니다' : '헛발! 다시 자리로') : `뺏겼습니다 · 수비 ${Math.max(0, D.limit - (W.t - D.t0)).toFixed(1)}초`;
    $('state').textContent = s;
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
    drawBody(); drawMap(dt || 0);
  }

  const ACTS = [...document.querySelectorAll('#acts button')].map(b => [b, b.dataset.foot, b.dataset.kind]);
  /* 손가락 상태를 엔진 입력으로 옮긴다 */
  function fingers(dt, ts) {
    /* 스틱: 살짝 = 골반만, 끝까지 = 이동. 보는 쪽을 바꿔도 뛰던 방향은 유지하고, 손을 떼고 보면 천천히 시선에 맞춘다 */
    stick = { x: 0, y: 0 }; inp.face = null; inp.stop = false;
    if (hands()) return handsFingers(dt);
    if (TC.stick && TC.r > TC.DEAD) {
      if (TC.r > TC.INNER) { if (!TC.look && !TC.btn && !glance && !snap) ref = wrap(ref + wrap(eye.look - ref) * (1 - Math.exp(-dt * 3))); const m = lerp(0.45, 1, (TC.r - TC.INNER) / (1 - TC.INNER)); stick = { x: Math.sin(TC.a) * m, y: Math.cos(TC.a) * m }; }
      else if ((innerT += dt) > 0.09) inp.face = wrap(ref + TC.a);       // 끝까지 밀 때 스쳐 지나가는 것은 몸 돌리기로 치지 않는다
      if (TC.r > TC.INNER) innerT = 0; turnTo = null;
    } else innerT = 0;
    if (turnTo) { inp.face = turnTo.a; if ((turnTo.t -= dt) <= 0) turnTo = null; }
    if (TC.edge) look(TC.edge * dt * 1.7, 0, 1);
    /* 톡 누른 동료나 공 쪽으로 고개를 돌린다 */
    if (snap) { const o = snap.m || W.ball, q = 1 - Math.exp(-dt * 15), d = dist(W.user, o); eye.look = wrap(eye.look + wrap(yawTo(W.user, o) - eye.look) * q); eye.pitch += ((snap.m ? -0.07 : clamp(-Math.atan2(1.6, d), -0.75, -0.05)) - eye.pitch) * q; if ((snap.t -= dt) <= 0) snap = null; }
    /* 받기 전에 누르고 있으면 논스톱, 롱킥은 받은 뒤로 넘긴다 */
    if (press && !press.kick) {
      if (has()) { if (press.kind === 'long') press.kick = true; else press = null; }
      else if (!oneKick && !press.off && press.kind !== 'long' && ts - press.t > 220) { oneKick = { foot: press.foot, kind: press.kind, t: W.t, hold: true }; buzz(8); }
    }
  }

  /* 양손 조작: 이동은 두 패드의 합, 골반은 톡으로 정한 방향(정하지 않았으면 공 쪽), 시선은 저절로.
     시선: 공이 멀면 앞을, 공이 오면 공을 따라 발밑으로, 받은 뒤에는 발밑에, 주고 나면 공을 따라 다시 위로 */
  function handsFingers(dt) {
    const u = W.user, b = W.ball, D = W.phase === 'def', on = has(), inc = !!W.pass && W.pass.to === u.i && b.owner < 0, ease = q => 1 - Math.exp(-dt * q), yb = yawTo(u, b), db = dist(u, b), m = TC.move(), half = V.half || 0.8;
    stick = { x: m.x, y: m.y }; inp.hips = !D; inp.stop = true; inp.face = null; if (m.r > 0 && !glance) ref = wrap(ref + wrap(eye.look - ref) * ease(D ? 9 : 3));
    if (W.ck) {                                                       // 코너킥: 자리를 찾을 때는 그 자리를, 그 뒤로는 공을 본다. 뜬 공은 고개를 들어 따라간다
      const o = CK.gaze(W), d = Math.max(1, dist(u, o)); if (!TC.look) { if (!glance) eye.look = wrap(eye.look + wrap(CK.look(W, half, set.ck.guide) - eye.look) * ease(5)); const w = W.ck.st === 'air' && o === b ? clamp(Math.atan2(b.y - 1.5, d) * 0.9, -0.5, 0.5) : up > 0 ? 0.1 : -0.06; eye.pitch += (w - eye.pitch) * ease(6); } if (up > 0) up -= dt; return;
    }
    if (D) inp.face = wrap(yb + (dside || Math.sign(wrap(yawTo(u, BU.TR.GOAL) - yb)) || 1) * 38 * DEG); else if (hip != null) inp.face = hip; else if (!on && Math.abs(wrap(yb - u.yaw)) > 18 * DEG) inp.face = yb;
    let want = D ? yb : hip != null ? hip : on ? u.yaw : yb;
    if (!D && !on) { const e = wrap(yb - want), lim = half * (inc ? 0.5 : 0.8); if (Math.abs(e) > lim) want = wrap(yb - Math.sign(e) * lim); }       // 몸을 돌려도 공은 화면 안에 남긴다
    if (!TC.look) eye.look = wrap(eye.look + wrap(want - eye.look) * ease(D ? 7 : 6));
    let p = -0.07; const feet = cfg.gaze === 'feet';
    if (up > 0) up -= dt; else if (glance) p = -0.06; else if (on) p = feet ? V.at(0.7) - 64 * DEG : -0.13;
    else if (b.owner < 0 && (inc || db < 14) && b.y < 2) p = clamp(V.at(lerp(0.7, 0.6, clamp(db / 9, 0, 1))) - Math.atan2(1.6, Math.max(0.5, db)), feet ? -1.2 : -0.3, -0.06);
    if (!TC.look) eye.pitch += (p - eye.pitch) * ease(glance || up > 0 ? 14 : on ? 7 : 5);
    if (armed && W.t - armed.t > 4 && !inc) armed = null;
  }

  /* ------------------------------------------------ 조작 연습: 손짓 하나씩, 해낼 때까지 기다린다 */
  const STEPS = ['왼쪽 원을 밀어 흰 원까지 가세요', '이번에는 오른쪽 원을 밀어 흰 원까지 가세요', '오른쪽 원을 톡 누르세요. 몸이 45도 돕니다', '왼쪽 원을 짧게 휙 쓸어 보세요. 왼쪽 어깨 너머를 봅니다', '원 아래 [받기]를 누르세요. 누르면 공이 옵니다', '시야가 발밑으로 내려왔습니다. 숏패스를 누르고 있다가 초록 칸에서 떼세요', '받을 동료를 바꿔 봅니다. 공이 오면 숏패스를 누른 채 엄지를 옆으로 조금 밀고 떼세요', '논스톱입니다. 공이 오기 전에 숏패스를 눌렀다 떼세요. 공이 닿으면 바로 찹니다'];
  const drillRing = () => { const u = W.user, d = drill; if (d.i > 1) { d.ring = null; return; } const a = eye.look + (d.i ? 1 : -1) * 30 * DEG; d.ring = { x: clamp(u.x + Math.cos(a) * 5.5, -50, 30), z: clamp(u.z + Math.sin(a) * 5.5, -32, 32) }; };       // 화면 안에 보이게
  function drillWorld() {
    seed = (Math.random() * 1e9) | 0; W = BU.create({ form: cfg.form, side: cfg.side, oppForm: set.opp, press: 0, kit: set.kit, def: false, easy: true, skill: me(), no: me().no, nos: Tm.numbers(team, me().no), seed }); V.load(W); logAt = 0; reset();
    drill.sent = false; drillRing(); show('play'); snd.start(); snd.amb(true);
  }
  function drillSay(ok) { said = ''; const i = Math.min(drill.i, STEPS.length - 1); $('coachSay').innerHTML = `<b>${ok ? '좋습니다!' : STEPS[i]}</b>${!ok && !i && after ? '<span>먼저 조작부터 1분. 끝나면 하려던 연습으로 이어집니다</span>' : ''}`; $('coach').classList.toggle('ok', !!ok); body.dataset.drill = ok ? '' : i; $('seq').textContent = `연습 ${i + 1} / ${STEPS.length}`; }
  let after = null;                                                   // 처음 하는 선수는 조작 연습부터. 끝나면 하려던 것으로 이어진다
  function startDrill(next) { after = typeof next === 'function' ? next : null; set = { opp: T.FORMS[Math.floor(Math.random() * 3)], kit: pickKit(), len: 1, n: 0, list: [] }; drill = { i: 0, ok: 0 }; big(); drillWorld(); $('coach').hidden = false; $('skip').hidden = false; $('toast').style.opacity = 0; drillSay(); }
  function stopDrill() { drill = null; $('coach').hidden = true; delete body.dataset.drill; }
  function endDrill() { stopDrill(); cfg.drill = true; save(); if (after) after(); else newSet(null, true); }
  $('goDrill').onclick = () => startDrill(); $('skip').onclick = endDrill;
  function drillTick(dt) {
    const d = drill, again = () => { drillWorld(); d.trap = d.kick = d.slid = d.one = false; d.miss = 0; }; let u = W.user;
    if (d.ok > 0) { if ((d.ok -= dt) > 0) return; d.ok = 0; d.i++; d.turned = 0; d.glance = false; if (d.i >= STEPS.length) return endDrill(); if (d.i > 5) again(); drillRing(); drillSay(); }
    if (W.phase !== 'live' || W.t > 40) { if (d.i === 5) d.i = 4; again(); drillSay(); return; }
    if (d.i < 4 || (!d.sent && (d.i === 4 ? !trap : d.i === 6 ? W.t < 1.5 : d.i === 7 && !armed && !hold))) W.script = { at: 1e9, dead: 1e9 }; else if (d.i !== 5 && !d.sent) { d.sent = true; W.script = { at: W.t + 0.3, dead: W.t + 5 }; }
    if (d.i < 2 ? dist(u, d.ring) < 1.3 : d.i === 2 ? d.turned > 0 : d.i === 3 ? d.glance : d.i === 4 ? d.trap : d.kick && (d.i < 6 || (d.i === 6 ? d.slid : d.one))) { d.ok = d.i === 3 ? 1.1 : 0.8; buzz(20); drillSay(true); }
    else if ((d.i > 5 && d.kick) || (d.i === 7 && d.trap)) { if ((d.miss = (d.miss || 0) + dt) > 1.2) { again(); toast(d.i === 6 ? '누른 채 옆으로 밀어 보세요' : '공이 닿기 전에 눌러야 합니다', 1600); } }       // 다르게 찼으면 다시
  }

  /* ------------------------------------------------ 한 프레임 */
  function events() {
    for (; logAt < W.log.length; logAt++) {
      const e = W.log[logAt];
      if (e.type === 'sign' && state === 'play') { toast(`${e.call}!`, 1500); $('toast').classList.add('sign'); snd.trap(); buzz(20); continue; }
      if (e.type === 'pass') { if (e.user) { lockT = -1; hip = null; up = 0; } if (!e.head) V.kick(e.from, e.foot); const d = dist(W.user, W.P[e.from]); if (state === 'play') snd.kick(0.5 / (1 + d * 0.09), e.kind === 'long'); if (e.user) buzz(18); }
      if (state !== 'play') continue;
      if (drill) { if (e.type === 'trap') drill.trap = true; if (e.type === 'pass' && e.user) { drill.kick = true; const v = W.inv[W.inv.length - 1]; drill.one = !!(v && v.kick && v.kick.one); } }
      /* 닿기 직전에 톡 했으면 아직 도는 중이다. 첫 터치를 밀지 않았으면 끝까지 돌게 둔다 */
      if (e.type === 'trap') { snd.trap(); buzz(e.heavy ? 34 : 14); trap = null; if (!(hip != null && W.ctrl && W.ctrl.turnTo == null && Math.abs(wrap(hip - W.user.yaw)) > 3 * DEG)) hip = null; armed = null; if (hold) hold = null; if (e.heavy) toast('터치가 길었습니다', 900); }
      if (e.type === 'deny') toast('바깥발 패스는 오른발만 됩니다', 1500);
      if (e.type === 'lost') { press = null; oneKick = null; hold = armed = hip = null; dside = 0; trap = null; inp.kick = null; inp.tackle = null; callT = 0; buzz(45); snd.trap(); const first = cfg.tipDef < 3; if (first) { cfg.tipDef++; save(); } toast(first ? '공을 뺏겼습니다! 공과 우리 골문 사이로 뛰어 막으세요' : '공을 뺏겼습니다!', first ? 2600 : 1100); }
      if (e.type === 'lunge') { V.kick(W.user.i, e.foot); buzz(14); }
      if (drill && e.type === 'end') continue;
      if (e.type === 'end' && e.ck) { hold = null; if (e.ck === 'goal') snd.whistle(); toast({ goal: '골!', saved: '골키퍼가 막았습니다', wide: '빗나갔습니다', blocked: '수비 몸에 맞았습니다', cleared: '수비가 걷어냈습니다', caught: '골키퍼가 잡았습니다', miss: '공이 지나갔습니다' }[e.ck], 1600); continue; }
      if (e.type === 'end' && e.def) { snd.whistle(); toast({ won: '공을 되찾았습니다', block: '슛을 막아냈습니다', clear: '위험이 지나갔습니다', delay: '상대를 늦췄습니다', drive: '밀고 들어왔습니다', danger: '골문 앞이 열렸습니다', shot: { goal: '골을 내줬습니다', save: '슛 허용 · 골키퍼가 막았습니다' }[e.how] || '슛 허용 · 빗나갔습니다' }[e.def], 1600); }
      else if (e.type === 'end') { snd.whistle(); toast({ success: '빌드업 성공', turnover: '공을 잃었습니다', out: '아웃', offside: '오프사이드', hold: '점유 유지' }[e.kind], 1600); }
    }
  }
  let slow = 1 / 60, qual = 1, qualAt = 0;
  function frame(ts) {
    requestAnimationFrame(frame); if (coarse && ts - last < 10) return;                  // 120Hz 화면에서도 60번만 그린다 (발열)
    const raw = (ts - last) / 1000 || 0.016, dt = Math.min(0.05, raw); last = ts; if (!W || !V) return;
    if (coarse && state === 'play' && raw < 0.25) { slow += (raw - slow) * 0.04; if (slow > 1 / 40 && qual > 0.65 && ts > qualAt) { qual -= 0.2; V.quality(qual); qualAt = ts + 2500; slow = 1 / 60; } }
    if (state === 'menu') {
      menuT += dt; const src = yawTo(W.user, W.ball); inp.mv.x = inp.mv.z = 0; inp.turn = 0; inp.kick = null; eye.yaw = eye.look = lerp(eye.look, clamp(src, -0.5, 0.5) * 0.35, 1 - Math.exp(-dt * 0.8)); inp.look = eye.yaw;
      W.user.yaw = 0; BU.step(W, dt * 0.8, inp); events(); V.draw(dt, { look: eye.yaw - (innerWidth > 820 ? 0.42 : 0), pitch: -0.05 }, { target: -1, calls: raise }); if (W.phase === 'done' || menuT > 40) demo(); return;
    }
    if (state !== 'play') return;
    if (TC) fingers(dt, ts);
    inp.run = W.phase === 'def' && (TC ? TC.stick && TC.r >= 0.97 : !!key.shift);
    /* 시선 */
    const k = (key.ar ? 1 : 0) - (key.al ? 1 : 0), v = (key.au ? 1 : 0) - (key.ad ? 1 : 0); if (k || v) look(k * dt * 2.4, -v * dt * 1.2, 1);
    if (noLock && !coarse) { if (mx < 0.06) look(-dt * 2.4, 0, 1); else if (mx > 0.94) look(dt * 2.4, 0, 1); }
    if (glance && (glance.t -= dt) <= 0) glance = null;
    const gl = key.z ? -1 : key.c ? 1 : glance ? glance.d : 0, want = gl ? wrap((glance && glance.y != null ? glance.y : W.user.yaw) + gl * 112 * DEG - eye.look) : 0;
    eye.off += (want - eye.off) * (1 - Math.exp(-dt * 13)); if (!gl && Math.abs(eye.off) < 0.002) eye.off = 0; eye.yaw = wrap(eye.look + eye.off); eye.p = clamp(eye.pitch + (TC ? TC.tilt.pitch() : 0), -1.3, 0.6); inp.fov = Math.max(30 * DEG, V.half || 0.8); { const top = -eye.p + V.at(0); inp.sight = top > 0.03 ? 1.72 / Math.tan(top) : 0; }       // 발밑을 보면 화면 위 끝까지의 바닥만 보인다
    /* 움직임은 시선 기준 */
    const f = (key.w ? 1 : 0) - (key.s ? 1 : 0) + stick.y, r = (key.d ? 1 : 0) - (key.a ? 1 : 0) + stick.x, a = TC && TC.stick ? ref : eye.look;
    inp.mv.x = Math.cos(a) * f - Math.sin(a) * r; inp.mv.z = Math.sin(a) * f + Math.cos(a) * r;
    inp.look = eye.yaw; inp.turn = (key.e ? 1 : 0) - (key.q ? 1 : 0); inp.align = !!key.space; inp.trap = trap;
    takeAim();
    if (W.ck) { /* 코너킥의 킥은 단추에서 바로 온다 */ } else if (oneKick) { if ((!oneKick.hold && W.t - oneKick.t > 3) || has()) { oneKick = null; inp.kick = null; } else inp.kick = { one: true, foot: oneKick.foot, kind: oneKick.kind, target: aim.target, point: aim.point, firm: press && PW[press.power] || 0 }; }
    else if (hands() && !has() && (hold && !hold.off || armed)) inp.kick = Object.assign({ one: true }, hold ? shot(hold, (performance.now() - hold.t) / 1000) : armed);
    else if (inp.kick && !has()) inp.kick = null;
    const cl = W.ck && CK.mineIn(W), near = W.ck ? cfg.slow && cl != null && cl < 0.8 && cl > -0.2 : hands() && cfg.slow && W.phase === 'live' && ((W.pass && W.pass.to === W.user.i && W.ball.owner < 0) || (has() && W.ctrl && W.t - W.ctrl.t0 < 1)); tempo += ((near ? 0.65 : 1) - tempo) * (1 - Math.exp(-dt * 6));       // 판단이 몰리는 순간만 느리게
    const g = dt * cfg.speed * tempo, n = Math.max(1, Math.ceil(g / 0.0168)); for (let i = 0; i < n && W.phase !== 'done'; i++) BU.step(W, g / n, inp);
    if (oneKick && !inp.kick) { if (oneKick.hold) press = null; oneKick = null; }
    if (hands() && !inp.kick && W.pass && W.pass.byUser && (hold || armed) && W.lastUser === W.pass.t0) hold = armed = null;       // 논스톱이 나갔다
    /* 몸이 끌려온 만큼 시선은 그대로 둔다 */
    events();
    spotV = spotNow(dt);
    V.draw(dt * cfg.speed * tempo, { look: eye.yaw, pitch: eye.p }, { target: has() || (W.pass && W.pass.to === W.user.i) || oneKick || lockT >= 0 || hold || armed ? aim.target : -1, calls: raise, spot: spotV, ball: !!W.ck && W.ck.st === 'air', arrow: hands() && pointing() ? { yaw: aim.yaw, long: aim.long } : null });
    hud(ts, dt);
    if (drill) drillTick(dt); else if (W.phase === 'done') openReview();
  }

  /* ------------------------------------------------ 리뷰 */
  const bars = (id, sc, some) => { $(id).innerHTML = Object.keys(BU.CATS).filter(k => !some || sc[k] != null).map(k => sc[k] == null ? `<div><span>${BU.CATS[k]}<em>기록 없음</em></span><i></i></div>` : `<div><span>${BU.CATS[k]}<b>${sc[k]}</b></span><i><b style="width:${sc[k]}%"></b></i></div>`).join(''); };
  function openReview() {
    rev = W.ck ? CK.review(W) : BU.review(W); set.list.push(rev); snd.amb(false); $('coach').hidden = true; show('review'); $('review').scrollTop = 0;
    $('rNum').textContent = W.ck ? `코너킥 · ${CK.ko(W.user.k)} · ${set.ck.guide ? '익히기' : '시험'}` : set.scene ? `${set.scene.name} · ${W.user.lab} · ${set.guide ? '익히기' : '시험'}` : `시퀀스 ${set.n} / ${set.len}`; if (!set.scene && !W.ck) keep(rev); if (TC) TC.reset(); $('rTitle').textContent = rev.title; $('rLine').textContent = rev.line;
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
    const all = rev.kind === 'success' && rev.scene.every(x => x.ok), g = set.guide, k = W.user.k, c = set.trial ? null : Tm.mark(rec, me().id, set.scene, k, g, all); if (c) { saveRec(); coach.drawPat(); coach.drawRoster(); }
    const run = guide => () => { set.guide = guide; nextSeq(true); }, nx = !g && all && !set.trial ? coach.following(set.scene) : null, on = () => { cfg.pat = nx.id; save(); coach.drawPat(); play(nx, true, Tm.near(nx.form, coach.as)); };
    const L = g ? (all ? [['시험 보기', run(false)], ['한 번 더 익히기', run(true)]] : [['다시 익히기', run(true)], ['시험 보기', run(false)]]) : all ? (nx ? [['다음 패턴', on], ['한 번 더 시험', run(false)]] : [['한 번 더 시험', run(false)], ['다시 익히기', run(true)]]) : [['다시 시험', run(false)], ['다시 익히기', run(true)]];
    set.go = L.map(q => q[1]); $('next').textContent = L[0][0]; $('again').textContent = L[1][0]; $('rMenu').textContent = away(set.trial);
    $('rNote').textContent = (rev.stats.inv ? '' : '공을 만지지 않은 자리라, 단계마다 제때 자리에 있었는지만 봅니다. ') + (c ? `${me().name === '나' ? '' : me().name + ' · '}${W.user.lab} 기록: 익히기 ${c[0]}번, ${c[2] ? `시험 ${c[2]}번 가운데 ${c[1]}번 성공` : '시험은 아직'}` : '감독/코치 메뉴에서 해 본 것은 기록에 남지 않습니다.') + (!g && all && !nx && !set.trial ? '. 이 자리의 패턴을 모두 해냈습니다. [내 정보]에서 감독/코치에게 기록을 보내 보세요' : '');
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
      const cone = (ang, wd, len, c) => { x.fillStyle = c; x.beginPath(); x.moveTo(X(mz), Y(mx)); x.arc(X(mz), Y(mx), len * s, ang - Math.PI / 2 - wd, ang - Math.PI / 2 + wd); x.fill(); }; cone(A.h, 0.78, 20, 'rgba(255,255,255,.17)');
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
    show('summary'); $('summary').scrollTop = 0; const L = set.list, ok = L.filter(r => r.kind === 'success').length, ft = { L: { trap: 0, pass: 0, ok: 0, out: 0 }, R: { trap: 0, pass: 0, ok: 0, out: 0 } }, sc = {};
    for (const r of L) for (const f of ['L', 'R']) for (const k in ft[f]) ft[f][k] += r.stats.foot[f][k];
    for (const k in BU.CATS) { const a = L.map(r => r.scores[k]).filter(v => v != null); sc[k] = a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null; }
    const recs = L.reduce((a, r) => a + r.stats.recs, 0), scans = L.reduce((a, r) => a + r.stats.scans, 0);
    $('sHead').textContent = `${L.length}개 시퀀스 정리`; $('sLine').textContent = `${L.length}번 가운데 ${ok}번 빌드업에 성공했습니다. 공을 ${recs}번 받았고, 받기 전 확인은 한 번에 평균 ${recs ? (scans / recs).toFixed(1) : 0}회였습니다.`; const dl = L.filter(r => r.def); if (dl.length) $('sLine').textContent += ` 공을 뺏긴 뒤에는 ${dl.length}번 가운데 ${dl.filter(r => ['won', 'block', 'delay', 'clear'].includes(r.def.kind)).length}번 되찾거나 막아 세웠습니다.`;
    $('sFeet').innerHTML = ['L', 'R'].map(f => `<div class="${f}">${FOOT[f].ko} 패스<strong>${ft[f].ok} / ${ft[f].pass}</strong>연결 / 시도 · 이 발로 받기 ${ft[f].trap}번${ft[f].out ? ` · 바깥발 ${ft[f].out}번` : ''}</div>`).join('');
    bars('sBars', sc); const v = Object.entries(sc).filter(e => e[1] != null).sort((a, b) => a[1] - b[1]);
    const TIP = { scan: '다음 세트에서는 패스가 나에게 출발하는 순간마다 ' + (coarse ? '화면을 옆으로 한 번씩 쓸어' : 'Z 또는 C 를 한 번씩 눌러') + ' 보세요.', body: '다음 세트에서는 공이 굴러오는 동안 골반을 앞쪽으로 반쯤 여는 데만 집중해 보세요.', touch: '다음 세트에서는 공이 온 쪽의 반대 발로 받아, 압박 반대쪽으로 첫 터치를 놓아 보세요.', foot: '다음 세트에서는 ' + (coarse ? '흰 테두리가 켜진 발 버튼을' : '차기 전에 겨냥점 양옆의 호가 굵은 쪽 발을') + ' 골라 보세요.', choice: '다음 세트에서는 받기 전에 열린 동료 두 명을 정해 두고 그중 하나를 고르세요.', exec: '다음 세트에서는 받는 동료 옆에 상대가 있는지까지 보고 차세요.', def: '다음 세트에서는 공을 잃는 순간 공이 아니라, 공과 우리 골문을 잇는 선 위로 먼저 뛰세요.' };
    $('sTip').textContent = v.length ? TIP[v[0][0]] : ''; $('quizOut').textContent = '';
    $('quiz').innerHTML = T.FORMS.map(f => `<button type="button" data-v="${f}" aria-pressed="false">${NAMES[f]}</button>`).join('');
    const WHY = { '442': '최전방 두 명이 나란히 두 센터백을 맡고, 측면 미드필더가 풀백에게 나왔습니다. 두 공격수 사이와 뒤의 수비형 미드필더 자리가 비기 쉽습니다.', '4231': '최전방 한 명이 센터백을 압박하고, 바로 뒤 한 명이 우리 수비형 미드필더를 붙잡았습니다. 반대쪽 센터백과 두 번째 미드필더가 비기 쉽습니다.', '4141': '최전방은 한 명뿐이고, 미드필더 네 명 가운데 한 명이 튀어나와 압박했습니다. 센터백이 몰고 나갈 공간과, 튀어나온 선수의 뒤가 비기 쉽습니다.' };
    $('quiz').onclick = e => { const b = e.target.closest('button'); if (!b || $('quizOut').textContent) return; b.setAttribute('aria-pressed', 'true'); $('quizOut').textContent = (b.dataset.v === set.opp ? '맞았습니다. ' : `정답은 ${NAMES[set.opp]}입니다. `) + WHY[set.opp]; };
  }

  /* ------------------------------------------------ 선수 메뉴와 코치 메뉴 (coach.js) */
  let editing = null;                                                 // 코치가 그리다가 해 보는 패턴. 끝나면 그리기로 돌아간다
  function play(scene, guide, as, trial) { editing = trial === true ? scene : null; const run = () => { set = { scene, guide, as, trial, opp: scene.opp, kit: pickKit(), len: 1, n: 0, list: [] }; big(); nextSeq(); }; if (hands() && TC && !cfg.drill) startDrill(run); else run(); }
  function playCk(t, o) { editing = o.trial === true ? { ck: t } : null; set = { ck: Object.assign({}, o, { t }), kit: pickKit(), len: 1, n: 0, list: [] }; big(); nextSeq(); }
  coach = BU.Coach({
    cfg, team, rec, esc, names: NAMES, me, save: () => { save(); saveTeam(); }, saveRec, show, dress, look: () => C,
    go: (role, tab) => { cfg.role = role; cfg[role === 'coach' ? 'ctab' : 'tab'] = tab; save(); seg('fRole', [['player', '선수'], ['coach', '감독/코치']], 'role', roles); roles(); },
    form: f => { if (cfg.form === f) return; cfg.form = f; fixSide(); save(); forms(); sides(); refresh(); },
    pick: p => { Tm.be(team, rec, p); cfg.side = p.pos; fixSide(); save(); saveTeam(); saveRec(); sides(); refresh(); },
    play, playCk
  });

  /* ------------------------------------------------ 켜기 */
  $('club').textContent = team.name; board(); aids(); keysHelp(); hist(); if (coarse) touchOn(); else addEventListener('pointerdown', e => { if (e.pointerType === 'touch') touchOn(); });
  const fail = t => { $('boot').textContent = t; $('go').disabled = true; };
  if (!window.THREE) fail('3D 라이브러리를 불러오지 못했습니다. 새로고침해 주세요.');
  else try {
    V = BU.View(view, { mobile: coarse }); let w0 = innerWidth; const fit = () => { V.resize(); if (state === 'review' && film) film.draw(); if (coarse && state === 'play' && performance.now() > calm && Math.abs(innerWidth / w0 - 1) > 0.25) pause(); w0 = innerWidth; };      // 접거나 펴거나 돌리면 멈춘다
     fit(); new ResizeObserver(fit).observe(view); addEventListener('resize', fit);
    show('menu'); dress(); $('boot').hidden = true; requestAnimationFrame(frame);
  } catch (e) { console.error(e); fail('이 브라우저에서는 3D 화면(WebGL)을 켤 수 없습니다. 다른 브라우저에서 열어 주세요.'); }
  /* 점검용 (tests/browser.js 가 쓴다) */
  BU.app = { get W() { return W; }, get state() { return state; }, get rev() { return rev; }, get set() { return set; }, eye, cfg, key, inp, footDown, footUp, get aim() { return aim; }, get TC() { return TC; }, get drill() { return drill; }, get lock() { return lockT; }, team, coach, get hold() { return hold; }, get armed() { return armed; }, get hip() { return hip; }, get spot() { return spotV; }, get view() { return V; }, get tempo() { return tempo; }, get mapPts() { return mapPts; }, drawMap, get press() { return press; }, get oneKick() { return oneKick; }, get trap() { return trap; }, get qual() { return qual; }, setNoLock: () => { noLock = true; } };
}
