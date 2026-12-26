/* 빌드업 시뮬레이터 — 1인칭 3D 화면 (three.js r160 UMD)
 * 시뮬레이션 상태(W)를 읽기만 한다. */
(function (root) {
  'use strict';
  const BU = root.BU, { DEG, clamp, lerp, wrap, hyp } = BU;
  const LEFT = 0x45c8f5, RIGHT = 0xf0792a;                          // 왼발 하늘색, 오른발 주황 — 화면 전체가 같은 약속을 쓴다 (파랑 유니폼과 구분되게 밝은 쪽)

  function View(canvas, o) {
    const THREE = root.THREE, V = {}, mobile = !!(o && o.mobile);
    const R = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    R.setPixelRatio(Math.min(root.devicePixelRatio || 1, mobile ? 1.6 : 2));
    R.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0xb9d7ea); scene.fog = new THREE.Fog(0xc4dcea, 90, 230);
    const cam = new THREE.PerspectiveCamera(); cam.rotation.order = 'YXZ';
    scene.add(new THREE.HemisphereLight(0xe9f4ff, 0x5d7a45, 1.9));
    const sun = new THREE.DirectionalLight(0xfff0d2, 2.3); sun.position.set(-60, 70, -45); scene.add(sun);
    const SH = { x: 0.62, z: 0.46 };                                 // 그림자가 눕는 쪽

    /* ------------------------------------------------ 작은 도구 */
    const col = new THREE.Color();
    function part(g, hex, m) {
      g = g.index ? g.toNonIndexed() : g; if (m) g.applyMatrix4(m);
      const n = g.attributes.position.count, c = new Float32Array(n * 3); col.set(hex).convertSRGBToLinear();
      col.set(hex); for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
    }
    function merge(L) {
      const out = new THREE.BufferGeometry();
      for (const k of ['position', 'normal', 'color']) {
        let n = 0; for (const g of L) n += g.attributes[k].array.length; const a = new Float32Array(n); n = 0;
        for (const g of L) { a.set(g.attributes[k].array, n); n += g.attributes[k].array.length; }
        out.setAttribute(k, new THREE.BufferAttribute(a, 3));
      }
      return out;
    }
    const mat = (x, y, z, sx, sy, sz, rx, rz) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, 0, rz || 0)), new THREE.Vector3(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz));
    const cyl = (a, b, h, s) => new THREE.CylinderGeometry(a, b, h, s || 10), ball = (r, s) => new THREE.SphereGeometry(r, s || 12, 9);
    const skinMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    let club = '', worn = '', sign = () => {};
    function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

    /* ------------------------------------------------ 경기장 */
    (function pitch() {
      const N = mobile ? 1024 : 2048;
      const grass = canvasTex(N, N, (x, w, h) => {
        const n = 18; for (let i = 0; i < n; i++) { x.fillStyle = i % 2 ? '#4f8f3d' : '#5a9b45'; x.fillRect(i * w / n, 0, w / n + 1, h); }
        const im = x.getImageData(0, 0, w, h), d = im.data; let s = 7;
        for (let i = 0; i < d.length; i += 4) { s = s * 16807 % 2147483647; const v = (s / 2147483647 - 0.5) * 20; d[i] += v; d[i + 1] += v; d[i + 2] += v * 0.6; } x.putImageData(im, 0, 0);
      });
      const g = new THREE.Mesh(new THREE.PlaneGeometry(105, 80), new THREE.MeshLambertMaterial({ map: grass })); g.rotation.x = -Math.PI / 2; scene.add(g);
      const blades = canvasTex(256, 256, (x, w, h) => { x.clearRect(0, 0, w, h); let s = 3; const r = () => (s = s * 16807 % 2147483647) / 2147483647; for (let i = 0; i < 2600; i++) { const a = r() * w, b = r() * h, l = 3 + r() * 7; x.strokeStyle = r() < 0.5 ? 'rgba(24,60,16,.20)' : 'rgba(190,220,130,.16)'; x.lineWidth = 1; x.beginPath(); x.moveTo(a, b); x.lineTo(a + (r() - 0.5) * 4, b - l); x.stroke(); } });
      blades.wrapS = blades.wrapT = THREE.RepeatWrapping; blades.repeat.set(70, 54);
      const b = new THREE.Mesh(new THREE.PlaneGeometry(105, 80), new THREE.MeshBasicMaterial({ map: blades, transparent: true, depthWrite: false })); b.rotation.x = -Math.PI / 2; b.position.y = 0.004; scene.add(b);
      const out = new THREE.Mesh(new THREE.PlaneGeometry(190, 150), new THREE.MeshLambertMaterial({ color: 0x47803a })); out.rotation.x = -Math.PI / 2; out.position.y = -0.03; scene.add(out);
      const L = [], W = 0.12, y = 0.012, add = (cx, cz, w, d) => { const q = new THREE.PlaneGeometry(w, d); q.rotateX(-Math.PI / 2); q.translate(cx, y, cz); L.push(part(q, 0xf4f7ee)); };
      const arc = (cx, cz, r, a, len) => { const q = new THREE.RingGeometry(r - W / 2, r + W / 2, 72, 1, a, len); q.rotateX(-Math.PI / 2); q.translate(cx, y, cz); L.push(part(q, 0xf4f7ee)); };
      add(0, -34, 105, W); add(0, 34, 105, W); add(0, 0, W, 68); add(-52.5, 0, W, 68); add(52.5, 0, W, 68);
      for (const s of [-1, 1]) {
        add(s * 36, 0, W, 40.3); add(s * 44.25, -20.15, 16.5, W); add(s * 44.25, 20.15, 16.5, W);
        add(s * 47, 0, W, 18.3); add(s * 49.75, -9.15, 5.5, W); add(s * 49.75, 9.15, 5.5, W); add(s * 41.5, 0, 0.24, 0.24);
        const t = Math.acos(5.5 / 9.15); arc(s * 41.5, 0, 9.15, s < 0 ? -t : Math.PI - t, 2 * t);
      }
      arc(0, 0, 9.15, 0, Math.PI * 2); for (const a of [-1, 1]) for (const b of [-1, 1]) arc(a * 52.5, b * 34, 1, a > 0 ? (b > 0 ? Math.PI / 2 : Math.PI) : b > 0 ? 0 : Math.PI * 1.5, Math.PI / 2);       // 코너 아크
      add(0, 0, 0.26, 0.26);
      const lines = new THREE.Mesh(merge(L), new THREE.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); scene.add(lines);
      /* 골대 */
      const net = canvasTex(64, 64, (x) => { x.clearRect(0, 0, 64, 64); x.strokeStyle = 'rgba(255,255,255,.75)'; x.lineWidth = 2; x.strokeRect(0, 0, 64, 64); }); net.wrapS = net.wrapT = THREE.RepeatWrapping;
      for (const s of [-1, 1]) {
        const P = []; for (const z of [-3.66, 3.66]) P.push(part(cyl(0.06, 0.06, 2.44), 0xffffff, mat(s * 52.5, 1.22, z)));
        P.push(part(cyl(0.06, 0.06, 7.44), 0xffffff, mat(s * 52.5, 2.44, 0, 1, 1, 1, Math.PI / 2)));
        scene.add(new THREE.Mesh(merge(P), skinMat));
        const nm = new THREE.MeshBasicMaterial({ map: net.clone(), transparent: true, side: THREE.DoubleSide, depthWrite: false }); nm.map.repeat.set(48, 16); nm.map.needsUpdate = true;
        const back = new THREE.Mesh(new THREE.PlaneGeometry(7.32, 2.9), nm); back.position.set(s * 53.6, 1.2, 0); back.rotation.set(0, Math.PI / 2, 0); back.rotateX(s * 0.42); scene.add(back);
      }
      /* 코너 깃발 */
      for (const x of [-52.5, 52.5]) for (const z of [-34, 34]) scene.add(new THREE.Mesh(merge([part(cyl(0.02, 0.02, 1.5, 6), 0xf6e27a, mat(x, 0.75, z)), part(new THREE.BoxGeometry(0.34, 0.24, 0.01), 0xd6402f, mat(x + 0.17, 1.38, z))]), skinMat));
    })();
    (function stands() {
      const crowd = canvasTex(1024, 256, (x, w, h) => {
        x.fillStyle = '#5a6672'; x.fillRect(0, 0, w, h); let s = 11; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
        const C = ['#e8ecef', '#cfd6db', '#c2382f', '#8f2b27', '#23405f', '#d9c07a', '#39434d', '#e8ecef', '#a7b0b8'], S = ['#e3b791', '#c98f66', '#8d5a3b', '#f0cba8'];
        for (let row = 0; row < 16; row++) for (let i = 0; i < 128; i++) { if (r() < 0.1) continue; const a = i * 8 + (row % 2) * 4, b = row * 16 + 4; x.fillStyle = C[Math.floor(r() * C.length)]; x.fillRect(a, b + 5, 6, 8); x.fillStyle = S[Math.floor(r() * 4)]; x.fillRect(a + 1.5, b, 3.4, 5); }
      });
      crowd.wrapS = crowd.wrapT = THREE.RepeatWrapping;
      const make = (len, x, z, ry, tiers) => {
        const g = new THREE.Group();
        const t = crowd.clone(); t.repeat.set(len / 30, 1); t.needsUpdate = true;
        const m = new THREE.Mesh(new THREE.PlaneGeometry(len, 17), new THREE.MeshLambertMaterial({ map: t })); m.position.set(0, 6.2, -7); m.rotation.x = -0.62; g.add(m);
        if (tiers) { const m2 = m.clone(); m2.position.set(0, 18.5, -19); g.add(m2); const f = new THREE.Mesh(new THREE.BoxGeometry(len, 2.2, 0.5), new THREE.MeshLambertMaterial({ color: 0xe9edf0 })); f.position.set(0, 12.6, -13); g.add(f);
          const roof = new THREE.Mesh(new THREE.BoxGeometry(len + 4, 0.7, 22), new THREE.MeshBasicMaterial({ color: 0x93a2ad })); roof.position.set(0, 27, -20); g.add(roof); }
        const wall = new THREE.Mesh(new THREE.BoxGeometry(len, 1.2, 0.3), new THREE.MeshLambertMaterial({ color: 0x31404c })); wall.position.set(0, 0.6, 0.6); g.add(wall);
        g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
      };
      make(120, 0, -43, 0, true); make(120, 0, 43, Math.PI, true); make(86, -63, 0, Math.PI / 2, false); make(86, 63, 0, -Math.PI / 2, false);
      /* A 보드 */
      const words = [club || 'BUILD UP', '스캔 · 오픈 · 패스', '먼 발로 받기', 'PLAY FORWARD'], bg = ['#f3f5f1', '#c9382c', '#f3f5f1', '#1f3f63'], fg = ['#1f3f63', '#fff', '#c9382c', '#fff'];
      const paint = (x) => { words.forEach((t, i) => { x.fillStyle = bg[i]; x.fillRect(i * 512, 0, 512, 64); x.fillStyle = fg[i]; x.font = '800 40px "Gothic A1","Noto Sans KR",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, i * 512 + 256, 34, 480); }); };
      const tx = canvasTex(2048, 64, paint), boards = []; tx.wrapS = THREE.RepeatWrapping;
      sign = name => { words[0] = name || 'BUILD UP'; paint(tx.image.getContext('2d')); boards.forEach(t => { t.needsUpdate = true; }); };       // 광고판에 우리 팀 이름
      const bd = (len, x, z, ry) => { const t = tx.clone(); t.repeat.set(len / 40, 1); t.needsUpdate = true; boards.push(t); const m = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.95), new THREE.MeshBasicMaterial({ map: t })); m.position.set(x, 0.48, z); m.rotation.y = ry; scene.add(m); };
      bd(108, 0, -38, 0); bd(108, 0, 38, Math.PI); bd(74, -57, 0, Math.PI / 2); bd(74, 57, 0, -Math.PI / 2);
      /* 하늘 */
      const sky = new THREE.Mesh(new THREE.SphereGeometry(380, 20, 12), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, map: canvasTex(16, 256, (x) => { const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#4d93c9'); g.addColorStop(0.42, '#a9d0e8'); g.addColorStop(0.52, '#e6eee8'); g.addColorStop(1, '#dfe8dc'); x.fillStyle = g; x.fillRect(0, 0, 16, 256); }) })); scene.add(sky);
    })();

    /* ------------------------------------------------ 선수 */
    const KIT = {
      /* 우리 팀은 상의·하의·양말이 한 가지 색(처음에는 파랑, V.team 이 바꾼다). 상대는 세트마다 한 벌을 무작위로 입는다 (포메이션과 무관하게 뽑는다) */
      us: { shirt: 0x1f57c8, trim: 0x163f95, shorts: 0x1f57c8, sock: 0x1f57c8, num: '#ffffff' },
      red: { shirt: 0xc7262d, trim: 0x8c171c, shorts: 0xc7262d, sock: 0xc7262d, num: '#ffffff' },
      white: { shirt: 0xf5f6f2, trim: 0xb9beb8, shorts: 0xf5f6f2, sock: 0xf5f6f2, num: '#17181b' },
      black: { shirt: 0x1c1d21, trim: 0x4a4d55, shorts: 0x1c1d21, sock: 0x1c1d21, num: '#ffffff' },
      gkus: { shirt: 0xf2c230, trim: 0xb98c10, shorts: 0x2d2f33, sock: 0xf2c230, num: '#2b2410' },
      gkop: { shirt: 0x2fa58a, trim: 0x1c6f5d, shorts: 0x1d3f3a, sock: 0x2fa58a, num: '#ffffff' }
    };
    const SKIN = [0xe7b48d, 0xc98d63, 0x8a5636, 0xf0c5a2, 0x6d4329], HAIR = [0x1d1713, 0x3a2719, 0x17120f, 0x6d4a26, 0x0f0c0b];
    const geoCache = {}, hexOf = h => parseInt(h.slice(1), 16), dim = h => { const v = hexOf(h), f = c => Math.round(c * 0.72); return f(v >> 16) << 16 | f(v >> 8 & 255) << 8 | f(v & 255); };
    /* 우리 유니폼과 팀 이름. 다음에 불러오는 경기부터 입는다 */
    V.team = (k, name) => {
      const key = k.kit + k.gk; if (key !== worn) { worn = key; for (const g in geoCache) if (/^(us|gkus)/.test(g)) { for (const p in geoCache[g]) if (geoCache[g][p].dispose) geoCache[g][p].dispose(); delete geoCache[g]; } }
      Object.assign(KIT.us, { shirt: hexOf(k.kit), trim: dim(k.kit), shorts: hexOf(k.kit), sock: hexOf(k.kit), num: k.ink }); Object.assign(KIT.gkus, { shirt: hexOf(k.gk), trim: dim(k.gk), sock: hexOf(k.gk), num: k.gkInk });
      if (name !== club) { club = name; sign(name); }
    };
    function bodyGeo(kit, s) {
      const key = kit + s; if (geoCache[key]) return geoCache[key];
      const K = KIT[kit], sk = SKIN[s % 5], hr = HAIR[s % 5], G = {};
      G.torso = merge([
        part(cyl(0.205, 0.165, 0.5, 14), K.shirt, mat(0, 0.29, 0, 0.72, 1, 1)), part(ball(0.2, 14), K.shirt, mat(0, 0.53, 0, 0.7, 0.42, 1.03)),
        part(cyl(0.168, 0.168, 0.035, 14), K.trim, mat(0, 0.055, 0, 0.74, 1, 1.02)), part(cyl(0.05, 0.058, 0.13, 8), sk, mat(0, 0.64, 0)),
        part(cyl(0.165, 0.18, 0.2, 14), K.shorts, mat(0, -0.05, 0, 0.78, 1, 1.02))
      ]);
      G.head = merge([part(ball(0.105, 14), sk, mat(0.008, 0.115, 0, 1, 1.2, 0.86)), part(ball(0.112, 14), hr, mat(-0.018, 0.15, 0, 1, 1.02, 0.9)), part(ball(0.02, 6), sk, mat(0.108, 0.1, 0))]);
      G.thigh = merge([part(cyl(0.098, 0.078, 0.27, 10), K.shorts, mat(0, -0.12, 0)), part(cyl(0.07, 0.056, 0.22, 10), sk, mat(0, -0.32, 0))]);
      G.shin = merge([part(ball(0.056, 8), sk, mat(0, 0, 0)), part(cyl(0.056, 0.04, 0.38, 10), K.sock, mat(0, -0.2, 0))]);
      G.arm = merge([part(ball(0.066, 8), K.shirt, mat(0, 0, 0)), part(cyl(0.064, 0.056, 0.22, 8), K.shirt, mat(0, -0.11, 0)), part(cyl(0.043, 0.038, 0.12, 8), sk, mat(0, -0.26, 0))]);
      G.fore = merge([part(cyl(0.038, 0.03, 0.25, 8), kit.startsWith('gk') ? K.shirt : sk, mat(0, -0.12, 0)), part(ball(0.042, 8), kit.startsWith('gk') ? 0xf4f4f0 : sk, mat(0, -0.27, 0))]);
      G.boot = c => merge([part(new THREE.BoxGeometry(0.25, 0.07, 0.092), c, mat(0.055, 0.035, 0)), part(ball(0.047, 8), c, mat(0.17, 0.037, 0, 1, 0.78, 1)), part(ball(0.05, 8), c, mat(-0.05, 0.05, 0))]);
      return geoCache[key] = G;
    }
    const bootC = [0x1b1b1d, 0xf2f2ee, 0x1b1b1d, 0xd83f2d, 0xf2f2ee];
    const numTex = {};
    function numberTex(n, c) { const k = n + c; return numTex[k] || (numTex[k] = canvasTex(128, 128, (x) => { x.clearRect(0, 0, 128, 128); x.fillStyle = c; x.font = '900 104px "Archivo Black","Arial Black",Arial,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n, 64, 70); })); }
    const blob = new THREE.MeshBasicMaterial({ map: canvasTex(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, 'rgba(10,30,8,.55)'); g.addColorStop(0.55, 'rgba(10,30,8,.34)'); g.addColorStop(1, 'rgba(10,30,8,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }), transparent: true, depthWrite: false });

    /* 이름표·축구화·등번호는 한 번만 만들어 시퀀스마다 다시 쓴다 (안 그러면 그래픽 메모리가 계속 는다) */
    const cache = {}, once = (k, f) => cache[k] || (cache[k] = f());
    const labelTex = (txt, bg, fg) => once('l' + txt + bg, () => canvasTex(256, 112, (x) => {
        x.font = '900 66px "Archivo","Gothic A1",Arial,sans-serif'; const w = Math.min(250, x.measureText(txt).width + 44), a = (256 - w) / 2;
        x.fillStyle = bg; x.beginPath(); x.roundRect ? x.roundRect(a, 6, w, 78, 16) : x.rect(a, 6, w, 78); x.fill();
        x.beginPath(); x.moveTo(114, 83); x.lineTo(142, 83); x.lineTo(128, 102); x.closePath(); x.fill();
        x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(txt, 128, 48);
      }));

    function makePlayer(p) {
      const kit = p.g === 'GK' ? (p.team ? 'gkop' : 'gkus') : p.team ? (KIT[world.opt.kit] ? world.opt.kit : 'red') : 'us', s = (p.i * 7 + 3) % 5, G = bodyGeo(kit, s), K = KIT[kit], A = { g: new THREE.Group() };
      const mk = (geo, par, x, y, z) => { const m = new THREE.Mesh(geo, skinMat); m.position.set(x, y, z); par.add(m); return m; };
      const tall = 0.97 + ((p.i * 13) % 7) * 0.012 + (p.g === 'CB' || p.g === 'GK' ? 0.03 : 0);
      A.hip = new THREE.Group(); A.hip.position.y = 0.95; A.g.add(A.hip);
      A.torso = mk(G.torso, A.hip, 0, 0, 0); A.head = mk(G.head, A.torso, 0, 0.67, 0);
      const bt0 = c => once('b' + c, () => G.boot(c)), boot = p.user ? null : bt0(bootC[(p.i * 3) % 5]);
      A.legs = [-1, 1].map(sd => { const th = mk(G.thigh, A.hip, 0, -0.06, sd * 0.095), sh = mk(G.shin, th, 0, -0.43, 0), bt = mk(boot || bt0(sd < 0 ? LEFT : RIGHT), sh, 0, -0.455, 0); return { th, sh, bt }; });
      A.arms = [-1, 1].map(sd => { const u = mk(G.arm, A.torso, 0, 0.52, sd * 0.225), f = mk(G.fore, u, 0, -0.32, 0); return { u, f }; });
      if (!p.user) {
        const nb = new THREE.Mesh(once('p27', () => new THREE.PlaneGeometry(0.27, 0.27)), once('n' + p.no + K.num, () => new THREE.MeshLambertMaterial({ map: numberTex(p.no, K.num), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }))); nb.position.set(-0.152, 0.36, 0); nb.rotation.y = -Math.PI / 2; A.torso.add(nb);
        const nf = new THREE.Mesh(once('p12', () => new THREE.PlaneGeometry(0.12, 0.12)), nb.material); nf.position.set(0.15, 0.4, 0); nf.rotation.y = Math.PI / 2; A.torso.add(nf);
      }
      A.sh = new THREE.Mesh(once('p1', () => new THREE.PlaneGeometry(1, 1)), blob); A.sh.rotation.x = -Math.PI / 2; A.sh.position.y = 0.02; scene.add(A.sh);
      A.g.scale.setScalar(tall); A.tall = tall; A.ph = p.phase; scene.add(A.g);
      if (p.team === 0 && !p.user) {
        A.tex = [labelTex(p.lab, 'rgba(24,62,122,.93)', '#fff'), labelTex(p.lab, '#f0792a', '#fff')];
        A.lab = new THREE.Sprite(new THREE.SpriteMaterial({ map: A.tex[0], depthTest: false, transparent: true, fog: false })); A.lab.renderOrder = 20; scene.add(A.lab);
      }
      if (p.user) { A.torso.visible = false; A.arms.forEach(a => { a.u.visible = false; }); const belt = new THREE.Mesh(once('belt' + K.shorts, () => merge([part(cyl(0.165, 0.18, 0.2, 14), K.shorts, mat(0, -0.05, 0, 0.78, 1, 1.02))])), skinMat); A.hip.add(belt); A.belt = belt; }
      return A;
    }
    /* 한 명의 자세: 달리기 주기 · 차기 · 팔 들기 */
    function pose(A, p, W, dt, x, z, yaw) {
      const v = hyp(p.vx, p.vz), run = clamp(v / 6.5, 0, 1), fw = Math.cos(Math.atan2(p.vz, p.vx) - yaw);
      A.ph += dt * (v > 0.25 ? 4.2 + v * 1.55 : 0) * (fw < -0.3 ? -1 : 1);
      const s = Math.sin(A.ph), amp = v < 0.25 ? 0 : 0.25 + run * 0.72;
      A.g.position.set(x, Math.abs(Math.cos(A.ph)) * 0.045 * run + (p.hop || 0), z); A.g.rotation.y = -yaw;
      A.hip.rotation.z = -run * 0.13 * Math.max(0, fw); A.hip.position.y = 0.95 - (v < 0.25 && p.team ? 0.03 : 0.012);
      const kick = A.kick > 0 ? A.kick : 0; A.kick = Math.max(0, (A.kick || 0) - dt * 3.2);
      A.legs.forEach((L, i) => {
        const q = i ? s : -s; let th = q * amp, kn = Math.max(0, -Math.sin(A.ph + (i ? 0 : Math.PI) - 0.9)) * (0.25 + run * 1.35) * (v < 0.25 ? 0 : 1);
        if (v < 0.25) { th = 0.1; kn = 0.2; }
        if (kick && i === A.kf) { const k = 1 - kick; th = k < 0.35 ? lerp(0, -0.75, k / 0.35) : lerp(-0.75, 0.95, clamp((k - 0.35) / 0.3, 0, 1)) * (k > 0.75 ? (1 - k) / 0.25 : 1); kn = k < 0.35 ? 1.1 * k / 0.35 : Math.max(0, 1.1 - (k - 0.35) * 4); }
        L.th.rotation.z = th; L.sh.rotation.z = -kn; L.bt.rotation.z = -Math.min(0.5, Math.max(-0.4, th - kn)) * 0.8;
      });
      A.arms.forEach((L, i) => {
        const q = i ? -s : s; L.u.rotation.z = q * amp * 0.85 + 0.05; L.u.rotation.x = (i ? -1 : 1) * (0.16 + run * 0.08); L.f.rotation.z = 0.35 + run * 1.05;
        if (A.call > 0 && i === 1 || p.sign) { L.u.rotation.z = 2.5; L.f.rotation.z = 0.3; }
      });
      A.torso.rotation.y = s * 0.12 * run;
      A.head.rotation.y = -clamp(wrap((p.head == null ? yaw : p.head) - yaw), -1.25, 1.25);
      A.sh.position.x = x + SH.x * 0.5; A.sh.position.z = z + SH.z * 0.5; A.sh.scale.set(1.75, 0.72, 1); A.sh.rotation.z = -Math.atan2(SH.z, SH.x);
    }

    /* ------------------------------------------------ 공 */
    const ballM = new THREE.Mesh(new THREE.SphereGeometry(0.125, 22, 16), new THREE.MeshLambertMaterial({ map: canvasTex(256, 128, (x) => { x.fillStyle = '#fbfbf7'; x.fillRect(0, 0, 256, 128); x.fillStyle = '#23272d'; for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) { const a = c * 43 + (r % 2) * 21, b = 12 + r * 34; x.beginPath(); for (let k = 0; k < 5; k++) { const t = k / 5 * 6.283 - 1.57; x.lineTo(a + Math.cos(t) * 9, b + Math.sin(t) * 9); } x.fill(); } }) })); scene.add(ballM);
    const ballS = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), blob); ballS.rotation.x = -Math.PI / 2; scene.add(ballS);
    /* 뜬 공의 테두리: 앞사람 머리에 가려도 공이 어디 있는지 보인다 (코너킥) */
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(128, 128, (x) => { x.strokeStyle = '#ffe27a'; x.lineWidth = 9; x.beginPath(); x.arc(64, 64, 54, 0, 7); x.stroke(); }), depthTest: false, transparent: true, fog: false })); halo.renderOrder = 40; halo.visible = false; scene.add(halo);
    /* 위치 안내 고리 */
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.9, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; ring.visible = false; scene.add(ring);
    /* 줄 동료의 방향: 내 발에서 뻗는 바닥 화살표. 숏은 이어진 흰 선, 롱은 끊어진 노란 선 */
    const strip = (q, tip) => { const v = []; for (const [a, b] of q) v.push(a, 0, -0.07, b, 0, -0.07, b, 0, 0.07, a, 0, -0.07, b, 0, 0.07, a, 0, 0.07); v.push(tip - 0.42, 0, -0.24, tip, 0, 0, tip - 0.42, 0, 0.24); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); return g; };
    const arrows = [[[[0.75, 2.2]], 0xffffff], [[[0.75, 1.1], [1.3, 1.65], [1.85, 2.2]], 0xffe27a]].map(([q, c]) => { const m = new THREE.Mesh(strip(q, 2.6), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide })); m.position.y = 0.035; m.visible = false; scene.add(m); return m; });

    const ghost = new THREE.MeshBasicMaterial({ visible: false });
    let actors = [], world = null, bob = 0;
    const tmp = new THREE.Vector3();
    V.load = W => {
      actors.forEach(A => { scene.remove(A.g); scene.remove(A.sh); if (A.lab) { scene.remove(A.lab); A.lab.material.dispose(); } });
      world = W; actors = W.P.map(makePlayer);
    };
    V.kick = (i, foot) => { const A = actors[i]; if (A) { A.kick = 1; A.kf = foot === 'L' ? 0 : 1; } };
    /* ------------------------------------------------ 사람의 시야
     * 두 눈으로 함께 보는 좌우 120도를 한 화면에 담는다. 보통의 원근 투영은 이만큼 넓히면 가장자리 사람이 네 배로 늘어나므로,
     * 왼쪽 절반과 오른쪽 절반을 따로 그린 뒤 파니니 투영으로 편다. 세로선은 곧게 남고 사람은 제 비율로 보인다.
     * 위아래도 같은 이유로 끝으로 갈수록 좁혀 담는다(발밑의 공이 길쭉해지지 않는다). 얼마나 보이는지는 화면 모양이 정하고, 눈높이에서 위와 아래로 보이는 각도는 실제 눈처럼 60 대 75 로 나눈다. */
    const eyes = [1, -1].map(s => { const c = new THREE.PerspectiveCamera(60, 1, 0.06, 420); c.userData.s = s; cam.add(c); return c; });
    const half = eyes.map(() => { const t = new THREE.WebGLRenderTarget(4, 4, { samples: 4 }); t.isXRRenderTarget = true; t.texture.colorSpace = THREE.SRGBColorSpace; t.texture.internalFormat = 'RGBA8'; return t; });       // 화면에 바로 그릴 때와 같은 색으로 담는다
    { const c = scene.fog.color.getHex(); scene.fog.color.setRGB((c >> 16) / 255, (c >> 8 & 255) / 255, (c & 255) / 255); }                    // 담아 그릴 때 안개색은 따로 바꿔 주지 않으므로 화면 색 그대로 넣는다
    const flat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { L: { value: half[0].texture }, R: { value: half[1].texture }, box: { value: [1, 1, 1, 1] }, k: { value: [1, 1, 1] }, s: { value: 0 } },
      vertexShader: 'uniform vec4 box; varying vec2 p; void main() { p = vec2(position.x * box.x, mix(box.y, box.z, uv.y)); gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `uniform sampler2D L, R; uniform vec4 box; uniform vec3 k; uniform float s; varying vec2 p;
        void main() { float a = 2. * atan(p.x * .5), v = sinh(p.y) / mix(2. / (1. + cos(a)), 1. / cos(a), s), b = a < 0. ? a + box.w : a - box.w; vec2 q = vec2(tan(b) * k.x + .5, (v / cos(b) - k.y) * k.z); gl_FragColor = vec4((a < 0. ? texture2D(L, q) : texture2D(R, q)).rgb, 1.); }` });
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), flat), page = new THREE.Scene(); sheet.frustumCulled = false; page.add(sheet);
    let F = 300, H = 1, bend = 0;                                       // 화면 가운데에서 1라디안이 차지하는 픽셀 · 화면 높이
    V.resize = () => {
      const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1, a = w / h; R.setSize(w, h, false); H = h;
      V.half = lerp(42, 60, clamp((a - 0.55) / 0.35, 0, 1)) * DEG;                                    // 화면에 보이는 좌우 폭의 절반. 세로로 긴 화면은 너무 작아져서 84도까지만
      F = w / 4 / Math.tan(V.half / 2);
      let lo = 0, hi = 80 * DEG; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (Math.asinh(Math.tan(m)) + Math.asinh(Math.tan(m * 0.8)) < h / F) lo = m; else hi = m; }
      const dn = Math.tan(lo), up = Math.tan(lo * 0.8); V.lift = 0.5 - Math.asinh(up) * F / h; V.view = [V.half * 2 / DEG, lo * 0.8 / DEG, lo / DEG];
      V.foot = a > 2 ? 0.9 : lerp(0.89, 0.95, clamp((a - 1) * 4, 0, 1));                              // 발밑의 공을 화면 높이의 어디에 둘까
      /* 절반 화면 둘. 이음매에서 끊기지 않게 조금 넉넉히 그린다 */
      const m = V.half / 2, x = Math.tan(m + 0.012), c = 1 / Math.cos(m + 0.012), n = 0.06, q0 = R.getPixelRatio() * F * 1.08, q = q0 * Math.min(1, Math.sqrt(8e6 / (4 * x * (up + dn) * c * q0 * q0)));       // 큰 모니터에서도 둘을 합쳐 800만 화소까지만
      eyes.forEach((e, i) => { e.rotation.y = e.userData.s * m; e.projectionMatrix.makePerspective(-x * n, x * n, up * c * n, -dn * c * n, n, 420); e.projectionMatrixInverse.copy(e.projectionMatrix).invert(); half[i].setSize(Math.ceil(2 * x * q), Math.ceil((up + dn) * c * q)); });
      flat.uniforms.box.value = [w / 2 / F, -Math.asinh(dn), Math.asinh(up), m]; flat.uniforms.k.value = [0.5 / x, -dn * c, 1 / ((up + dn) * c)];
    };
    V.at = q => Math.atan(Math.sinh((q - 0.5 + V.lift) * H / F));              // 화면 위에서 q(0~1) 되는 높이가 눈높이 가운데보다 몇 라디안 아래인가
    /* 넓은 시야를 작은 화면에 담으면 먼 선수가 너무 작아진다. 4m 부터 키우기 시작해 15m 밖은 1.5배로 그린다. 서 있는 자리와 판정은 그대로다.
     * 골키퍼와 골문 앞에 선 선수는 골대보다 커 보이지 않게 1.25배까지만 키운다 */
    V.grow = (d, keeper, x) => 1 + 0.5 * clamp((d - 4) / 11, 0, 1) * (keeper ? 0.5 : lerp(1, 0.5, clamp((Math.abs(x || 0) - 42) / 5, 0, 1)));
    /* pose: {look, pitch} — 1인칭 눈의 방향 */
    V.draw = (dt, eye, ui) => {
      const W = world; if (!W) return;
      const u = W.user, v = hyp(u.vx, u.vz); bob += dt * (4.2 + v * 1.55);
      const amp = clamp(v / 6, 0, 1) * (ui.bob === false ? 0 : 0.028);
      const bk = clamp((-eye.pitch - 0.14) / 0.18, 0, 1) * 0.12;                     // 발밑을 볼 때는 눈을 조금 뒤로 빼 두 발과 공이 함께 보이게
      const ex = u.x + Math.cos(u.yaw) * 0.05 + Math.cos(eye.look) * (0.07 - bk), ez = u.z + Math.sin(u.yaw) * 0.05 + Math.sin(eye.look) * (0.07 - bk);
      cam.position.set(ex, 1.72 + (u.hop || 0) + Math.abs(Math.sin(bob)) * amp - amp * 0.5, ez); cam.rotation.set(eye.pitch, -eye.look - Math.PI / 2, Math.sin(bob) * amp * 0.12);
      W.P.forEach((p, i) => {
        const A = actors[i]; A.call = ui.calls && ui.calls.has(i) ? 1 : 0; pose(A, p, W, dt, p.x, p.z, p.yaw);
        /* 발밑을 볼 때: 내 바지와 허벅지가 두 발을 가리지 않게 빼고, 발은 조금 앞에 그린다 */
        if (p.user) { A.belt.visible = bk < 0.05; A.legs.forEach(L => { L.th.material = bk < 0.05 ? skinMat : ghost; }); A.g.position.x += Math.cos(p.yaw) * bk * 0.7; A.g.position.z += Math.sin(p.yaw) * bk * 0.7; }
        const d = hyp(p.x - ex, p.z - ez), gr = p.user ? 1 : V.grow(d, p.g === 'GK', p.x); A.g.scale.setScalar(A.tall * gr); A.sh.scale.set(1.75 * gr, 0.72 * gr, 1);
        if (A.lab) {
          const k = 2 * clamp(canvas.clientWidth / 60, 12, 17) * Math.max(7.6, d) / F; A.lab.scale.set(k * 2.28 * 0.5, k * 0.5, 1); A.lab.position.set(p.x, 1.98 * A.tall * gr + k * 0.17 + (p.hop || 0), p.z);
          A.lab.material.map = A.tex[ui.target === i ? 1 : 0]; A.lab.material.opacity = d < 1.2 ? 0.2 : 1; A.lab.renderOrder = ui.target === i ? 30 : 20 - d * 0.01;
        }
      });
      const b = W.ball, bg = V.grow(hyp(b.x - ex, b.z - ez)), y = 0.125 * bg + b.y; ballM.scale.setScalar(bg); const mx = b.x - ballM.position.x, mz = b.z - ballM.position.z, m = hyp(mx, mz);
      if (m > 0.0005 && m < 2) ballM.rotateOnWorldAxis(tmp.set(mz / m, 0, -mx / m), m / 0.125 / bg);
      ballM.position.set(b.x, y, b.z); const ss = 0.42 + b.y * 0.05; ballS.position.set(b.x + SH.x * (0.08 + b.y), 0.022, b.z + SH.z * (0.08 + b.y)); ballS.scale.set(ss * bg, ss * bg, 1);
      halo.visible = !!ui.ball; if (ui.ball) { const d = hyp(b.x - ex, b.z - ez), k = Math.max(0.42, d * 20 / F); halo.position.set(b.x, y, b.z); halo.scale.set(k, k, 1); }
      ring.visible = !!ui.spot; if (ui.spot) { ring.position.set(ui.spot.x, 0.03, ui.spot.z); ring.scale.setScalar(clamp(hyp(ui.spot.x - ex, ui.spot.z - ez) / 6, 1, 2)); }
      arrows.forEach((m, i) => { m.visible = !!ui.arrow && !!ui.arrow.long === !!i; if (m.visible) { m.position.x = u.x; m.position.z = u.z; m.rotation.y = -ui.arrow.yaw; } });
      flat.uniforms.s.value = bend = clamp(-eye.pitch / 0.6, 0, 1) * 0.6;            // 고개를 숙이면 지평선과 가로줄이 둥글게 휘므로 그만큼 편다
      cam.updateMatrixWorld(true); half.forEach((t, i) => { R.setRenderTarget(t); R.render(scene, eyes[i]); }); R.setRenderTarget(null); R.render(page, eyes[0]);
    };
    /* 화면 좌표 (바닥 화살표 끝의 이름표용) */
    V.project = (x, y, z) => { tmp.set(x, y, z); cam.worldToLocal(tmp); const a = Math.atan2(tmp.x, -tmp.z), px = 0.5 + 2 * Math.tan(a / 2) * F / (canvas.clientWidth || 1), py = 0.5 - V.lift - Math.asinh(tmp.y / Math.max(0.01, hyp(tmp.x, tmp.z)) * lerp(2 / (1 + Math.cos(a)), 1 / Math.max(0.2, Math.cos(a)), bend)) * F / H; return { x: px, y: py, in: Math.abs(a) < 1.6 && px > -0.025 && px < 1.025 && py > -0.025 && py < 1.025 }; };
    /* 느린 기기에서는 해상도를 낮춘다 (1 = 기본) */
    const ratio = Math.min(root.devicePixelRatio || 1, mobile ? 1.6 : 2); V.quality = q => { R.setPixelRatio(Math.max(0.75, ratio * q)); V.resize(); };
    V.cam = cam; V.renderer = R; V.dispose = () => R.dispose();
    return V;
  }
  BU.View = View;
})(typeof globalThis !== 'undefined' ? globalThis : this);
