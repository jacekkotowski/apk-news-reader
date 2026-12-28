// The emulator's script for the learning cards (tests/smoke_cards.sh) here, in a minute, without an emulator: "adb" is answered from the real page in Chromium.
// It finds what the script expects wrongly and what the page does not do. What only Android does (its own screens, the network, being closed) is imitated, so
// the emulator in CI stays the proof, and this is only a quick try before a push. Run: node tests/phone.js [the script]
const { open, start, read } = require('./page_test.js'), http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process');
const W = 320, H = 640, PORT = 45037, page = '<html><head><title>Two-table verbs</title></head><body><article><h1>Two-table verbs</h1>' + '<p>It is rare that a data analysis involves only a single table.</p>'.repeat(9) + '</article></body></html>';
const index = read('index.json'), app = Object.assign({ 'index.json': index }, ...JSON.parse(index).packs.map(p => ({ [p.file]: read(p.file) })));
let p, on = false, net = true, xml = '', file = null, ask = null; // ask: a screen of the phone itself, to save or to open a file

/** What a screen reader finds on the page, as [text, left, top, right, bottom]; what is covered or below the edge has no size. A line with bold words in it comes whole and in pieces. */
const nodes = () => p.evaluate(() => {
  const out = [], norm = s => s.replace(/\s+/g, ' ').trim(), inline = k => /^(B|I|EM|STRONG|SPAN|CODE|BR|MARK|SMALL)$/.test(k.tagName) && getComputedStyle(k).display === 'inline';
  const add = (e, t) => { const r = e.getBoundingClientRect(), b = [r.left, r.top, r.right, r.bottom], cut = q => { b[0] = Math.max(b[0], q.left); b[1] = Math.max(b[1], q.top); b[2] = Math.min(b[2], q.right); b[3] = Math.min(b[3], q.bottom); };
    for (let a = e.parentNode; a; a = a.parentNode || a.host) if (a.nodeType === 1 && /auto|scroll|hidden/.test(getComputedStyle(a).overflow)) cut(a.getBoundingClientRect()); cut({ left: 0, top: 0, right: innerWidth, bottom: innerHeight }); out.push([t, ...b.map(x => Math.max(0, Math.round(x)))]); };
  const walk = e => {
    if (e.nodeType === 3) return e.data.trim() && add(e.parentNode, norm(e.data)); if (e.nodeType !== 1 || e.inert || e.getAttribute('aria-hidden') === 'true' || /^(SCRIPT|STYLE)$/.test(e.tagName)) return;
    const s = getComputedStyle(e), kids = [...e.childNodes]; if (s.display === 'none' || s.visibility === 'hidden') return;
    if (/^(INPUT|TEXTAREA)$/.test(e.tagName)) return add(e, e.value || e.placeholder); if (/^(BUTTON|H[1-4]|A|LABEL)$/.test(e.tagName)) return add(e, norm(e.getAttribute('aria-label') || e.innerText));
    if (!e.shadowRoot && kids.some(k => k.nodeType === 3 && k.data.trim()) && [...e.children].every(inline)) add(e, norm(e.innerText)); [...(e.shadowRoot ? e.shadowRoot.childNodes : []), ...kids].forEach(walk);
  }; walk(document.body); return out;
});
const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const tellNet = () => p.evaluate(([n, x]) => { Cards.feedIndex = () => setTimeout(() => n ? cardEvent('index', true, x) : cardEvent('index', false, 'GitHub could not be reached. Is the phone online?'), 5); }, [net, index]);
async function swipe(x, y, x2, y2, ms) {
  const c = await p.context().newCDPSession(p), send = (type, x, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y }] });
  await send('touchStart', x, y); for (let i = 1; i <= 12; i++) { await send('touchMove', x + (x2 - x) * i / 12, y + (y2 - y) * i / 12); await p.waitForTimeout(Math.min(ms, 300) / 12); } await send('touchEnd'); await c.detach(); await p.waitForTimeout(150);
}
async function tap(x, y) {
  if (ask) { const a = ask, hit = a.nodes.find(n => x >= n[1] && x <= n[3] && y >= n[2] && y <= n[4]); ask = null; if (hit && a.save && hit[0] === 'SAVE') { file = a.save; await p.evaluate(() => cardEvent('saved', true, '')); } else if (hit && !a.save) await p.evaluate(t => cardEvent('file', true, t), file[1]); return; }
  await p.touchscreen.tap(x, y); await p.waitForTimeout(120); const w = await p.evaluate(() => { const w = window.phone; window.phone = {}; return w; });
  if (w.save) ask = { save: w.save, nodes: [[w.save[0], 10, 540, 200, 560], ['SAVE', 230, 540, 310, 560]] }; else if (w.open && file) ask = { nodes: [[file[0], 10, 200, 300, 240]] };
}
async function begin() { if (on) return; await p.goto(p.at); await p.waitForSelector('#feedlist .empty', { state: 'attached' }); await p.evaluate(() => { window.phone = {}; Cards.saveFile = (name, text) => { phone.save = [name, text]; }; Cards.openFile = () => { phone.open = true; }; }); await tellNet(); on = true; }
async function stop() { if (on) await p.goto('about:blank'); on = false; }
/** One command of adb. */
async function adb(a) {
  if (a[0] === 'install') return 'Success'; if (a[0] === 'exec-out') return p.screenshot(); if (a[0] !== 'shell') return ''; const q = a.slice(1).join(' '), n = (q.match(/\d+/g) || []).map(Number);
  if (q === 'wm size') return 'Physical size: ' + W + 'x' + H; if (q.startsWith('cat ')) return xml; if (q.startsWith('input tap')) await tap(n[0], n[1]); if (q.startsWith('input swipe')) await swipe(...n); if (q === 'input keyevent 4') await p.evaluate(() => { pageBack(); });
  if (q.startsWith('uiautomator')) xml = '<hierarchy><node text="" bounds="[0,0][' + W + ',' + H + ']">' + (ask ? ask.nodes : on ? await nodes() : []).map(x => '<node text="' + esc(x[0]) + '" bounds="[' + x[1] + ',' + x[2] + '][' + x[3] + ',' + x[4] + ']"/>').join('') + '</node></hierarchy>';
  if (q.startsWith('am start')) { await begin(); return 'Status: ok'; } if (q.startsWith('am kill')) await stop(); if (q.startsWith('am force-stop')) { if (on) await p.evaluate(() => { sessionStorage.removeItem('place'); }); await stop(); }
  if (q.startsWith('svc')) { net = q.endsWith('enable'); if (on) await tellNet(); } if (q.startsWith('dumpsys connectivity')) return 'Active default network: ' + (net ? '100' : 'none'); return q.startsWith('pidof') && on ? '4242' : '';
}
(async () => {
  const end = await start(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phone-')), put = (name, text) => fs.writeFileSync(path.join(dir, name), text, { mode: 0o755 });
  p = await open({ app, items: [], width: W, height: H, page }); // not "slow": what stands in the Feed is read at once, as in the emulator, where every step takes seconds
  p.at = p.url(); await p.evaluate(() => { Cards.saveProgress = () => true; sessionStorage.clear(); }); await p.goto('about:blank'); // nothing was read yet: a slow computer had read the first card here
  const srv = http.createServer((q, r) => { let b = ''; q.on('data', d => { b += d; }); q.on('end', async () => { try { r.end(await adb(b.split('\n'))); } catch (e) { console.log('phone.js: ' + b.split('\n').join(' ').slice(0, 80) + ': ' + String(e).slice(0, 200)); r.end(); } }); }).listen(PORT, '127.0.0.1');
  put('adb', '#!/bin/bash\nprintf -v b "%s\\n" "$@"\nexec curl -s --noproxy "*" --data-binary "${b%$\'\\n\'}" http://127.0.0.1:' + PORT + '/\n'); put('sleep', '#!/bin/bash\nexec /bin/sleep 0.15\n');
  // a copy of the scripts in a folder of its own: they write their files beside themselves
  fs.mkdirSync(path.join(dir, 'tests')); for (const f of ['emulator.sh', 'smoke_cards.sh']) fs.copyFileSync(path.join(__dirname, f), path.join(dir, 'tests', f));
  const sh = spawn('bash', [path.join(dir, 'tests', process.argv[2] || 'smoke_cards.sh')], { env: Object.assign({}, process.env, { PATH: dir + ':' + process.env.PATH, PICTURES: '' }) }); let out = ''; sh.stdout.on('data', d => { out += d; }); sh.stderr.on('data', d => { out += d; });
  sh.on('close', async code => { const l = out.split('\n').filter(x => x); console.log(code ? out : 'phone: ' + l.filter(x => /^(seen|tapped|swiped)/.test(x)).length + ' steps of the emulator script passed here'); srv.close(); await end(); fs.rmSync(dir, { recursive: true, force: true }); process.exit(code); });
})();
