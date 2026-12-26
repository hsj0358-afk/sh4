/* 화면 점검용 도구: 실제 index.html 을 폴드7 크기의 크롬에 띄우되 시계는 직접 돌리고(__tick) 그리기는 생략한다.
 * 손가락은 __pt(종류, 손가락 번호, x, y) 로 넣는다. thumbs.js 와 touch-check.js 가 쓴다. */
'use strict';
const path = require('path'), fs = require('fs'), http = require('http'), { chromium } = require('playwright'), root = path.join(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
module.exports = async ({ cfg = {}, size = [750, 756], init, motion = true } = {}) => {
  const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); try { let b = fs.readFileSync(f); if (f.endsWith('index.html')) b = String(b).replace('<script src="js/main.js">', '<script>{const o=BU.View;BU.View=(...a)=>{const v=o(...a);v.renderer.render=(s,c)=>c.updateMatrixWorld();window.__V=v;return v;}}</script><script src="js/main.js">'); r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(b); } catch (e) { r.writeHead(404); r.end(); } });
  await new Promise(k => srv.listen(0, '127.0.0.1', k));
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
  const c = await b.newContext({ viewport: { width: size[0], height: size[1] }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 16; SM-F966N) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36' });
  if (motion) await c.grantPermissions(['accelerometer', 'gyroscope', 'magnetometer']);
  const page = await c.newPage(), errs = []; page.on('pageerror', e => errs.push(String(e.stack).split('\n').slice(0, 3).join(' | ')));
  await page.addInitScript(cfg => {
    let now = 0, q = []; performance.now = () => now; window.requestAnimationFrame = f => (q.push(f), q.length);
    window.__tick = n => { for (let i = 0; i < (n || 1); i++) { now += 1000 / 60; const a = q; q = []; for (const f of a) f(now); } };
    let sd = 7; Math.random = () => (sd = sd * 16807 % 2147483647) / 2147483647;
    if (!localStorage.getItem('bu4')) localStorage.setItem('bu4', JSON.stringify(cfg));
    const cap = new Map(); Element.prototype.setPointerCapture = function (i) { cap.set(i, this); };
    window.__pt = (type, id, x, y) => { const el = type === 'pointerdown' ? document.elementFromPoint(x, y) : cap.get(id) || document.elementFromPoint(x, y); if (!el) return; const e = new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true }); Object.defineProperty(e, 'timeStamp', { value: now }); el.dispatchEvent(e); if (type === 'pointerup') cap.delete(id); };
  }, Object.assign({ tilt: false, full: false, tips: 9, ctl: 'full', drill: true, tab: 'play', ready: true }, cfg));
  if (init) await page.addInitScript(init);
  await page.goto(`http://127.0.0.1:${srv.address().port}/index.html`); await page.waitForFunction(() => { window.__tick(); return window.BU && BU.app && document.getElementById('boot').hidden; });
  return { page, errs, cdp: await c.newCDPSession(page), close: async () => { await b.close(); srv.close(); } };
};
