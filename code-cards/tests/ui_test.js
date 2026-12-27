// The real screens of the cards in headless Chromium at a phone's size, with a stand-in for the bridge to Java. The parts run side by side.
// How they work together with the Feed, the Stash and the texts is tested in tests/page_test.js of the reader.
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '../../app/assets/cards'), feed = path.join(__dirname, '../feed/index.json');
const { readPack } = require('../../app/assets/cards/logic.js'), read = f => fs.readFileSync(path.join(__dirname, '../feed', f), 'utf8');
// The app of these tests has four packs, so that a new one changes no test: 20 cards of the tidyverse, which is studied first, and one pack of SQL.
const files = ['tidyverse-1.json', 'window-1.json', 'joins.json', 'sql-1.json'], cards = [].concat(...files.slice(0, 3).map(f => readPack(read(f)))), N = cards.length, sql = readPack(read('sql-1.json')), Q = sql.length;
const app = Object.fromEntries(files.map(f => [f, read(f)])); app['index.json'] = JSON.stringify({ format: 1, packs: files.map(file => ({ file, subject: file === 'sql-1.json' ? 'SQL' : 'Tidyverse', sha256: 'c'.repeat(64) })) });
// Every card that a phone can download, and a phone that has downloaded a part of each pack.
const packs = JSON.parse(fs.readFileSync(feed)).packs.map(p => JSON.parse(read(p.file))), every = [].concat(...packs.map(p => readPack(JSON.stringify(p)))), PAGES = 3, share = i => every.filter((c, j) => j % PAGES === i), sizes = [100, 150].flatMap(zoom => Array.from({ length: PAGES }, (x, i) => [zoom, i]));
const pictures = packs.flatMap((p, i) => (p.pictures || []).map(s => [i, s]));
const having = list => { const disk = { 'index.json': JSON.stringify({ format: 1, packs: packs.map(p => ({ file: p.id + '.json', subject: p.subject || 'Tidyverse', sha256: 'a'.repeat(64) })) }) }; for (const p of packs) disk[p.id + '.json'] = JSON.stringify(Object.assign({}, p, { cards: p.cards.filter(c => list.some(x => x.id === c.id)) })); return { disk }; };
let n = 0, br, url; const ok = (name, b) => { assert(b, name); n++; }, same = (a, b) => { try { assert.deepEqual(a, b); return true; } catch (e) { return false; } }, exact = t => new RegExp('^' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$');

/** Runs in the page before it: what Java offers. Progress and place outlive a reload, as they do in the app. */
function bridge(o) {
  const S = sessionStorage; if (o.saved && !S.file) S.file = o.saved; if (o.place && !S.place) S.place = o.place;
  window.T = Object.assign({ saved: [], shared: '', net: {}, disk: {}, app: {} }, o.T); window.Reader = o.reader && { close: () => { T.closed = true; }, page: u => { T.page = u; } };
  const later = f => setTimeout(f, 2), tell = (...a) => cards.event(...a);
  window.Cards = {
    loadProgress: () => S.file || '', saveProgress: x => { if (T.full) return false; S.file = x; return true; }, keepUnreadable: () => { T.kept = true; }, keepPlace: x => { S.place = x; }, place: () => S.place || '',
    saveFile: (a, b) => T.saved.push([a, b]), openFile: () => { T.opened = true; }, share: x => { T.shared = x; },
    feedIndex: () => { if (T.wait) { T.go = () => tell('index', true, T.feed); return; } later(() => T.feed ? tell('index', true, T.feed) : tell('index', false, 'GitHub could not be reached. Is the phone online?')); },
    feedPack: x => later(() => { if (T.net[x]) T.disk[x] = T.net[x]; tell('pack', T.net[x] !== undefined || T.disk[x] !== undefined || T.app[x] !== undefined, 'GitHub answered 404.'); }),
    feedKeep: x => { T.disk['index.json'] = x; return true; }, feedRead: x => T.disk[x] || '', inApp: x => T.app[x] || '', openIdea: (t, b) => { T.idea = [t, b]; return true; }
  };
  if (!o.clock) { let t = 0; const real = performance.now.bind(performance); performance.now = () => real() + (t += 1000); } // the wait after a change is over at once
  if (o.zoom) addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = 'html{-webkit-text-size-adjust:' + o.zoom + '%;text-size-adjust:' + o.zoom + '%}'; document.head.append(s); });
}
async function open(o = {}) {
  const p = await (await br.newContext({ viewport: { width: o.width || 360, height: o.height || 660 }, isMobile: true, hasTouch: true, colorScheme: o.dark ? 'dark' : 'light' })).newPage();
  p.setDefaultTimeout(30000); p.errors = []; p.on('pageerror', e => p.errors.push(String(e))); await p.addInitScript(bridge, Object.assign({}, o, { T: Object.assign({ app }, o.T) }));
  // The words of the bar at the top do not touch each other, whatever the size of the text.
  await p.addInitScript(() => { window.apart = () => { const r = [...document.querySelectorAll('.bar>*')].map(e => { const t = document.createRange(); t.selectNodeContents(e); return [...t.getClientRects()].filter(x => x.width); }); return r.every((a, i) => r.slice(i + 1).every(b => a.every(x => b.every(y => x.right <= y.left || y.right <= x.left || x.bottom <= y.top + 1 || y.bottom <= x.top + 1)))); }; });
  await p.goto(url); if (!o.reader) await p.waitForSelector('h1,h2'); // the reader draws nothing before a card is opened
  p.text = s => p.textContent(s || '#app'); p.dock = () => p.textContent('#dock'); p.back = () => p.evaluate(() => onBack()); p.kept = id => p.evaluate(i => (JSON.parse(sessionStorage.file || '{"cards":{}}').cards)[i], id);
  p.pick = async t => { await p.click('#b-guess'); await p.locator('.choice', { hasText: exact(t) }).click(); };
  p.at = () => p.evaluate(() => JSON.parse(sessionStorage.place).at); p.tap = i => p.click('[data-l="' + i + '"]'); p.lines = () => p.locator('[data-l]').allTextContents();
  p.right = async () => { const { view, id } = await p.at(), c = every.find(x => x.id === id); if (view === 'question') await p.pick(c.right); else for (let k = 0; k < c.write.steps; k++) await p.tap(k); return id; }; // does what the card that is open asks for
  p.study = async s => { while (await p.back()); await p.click('[data-study="' + s + '"]'); };
  p.card = async id => { while (await p.back()); await p.click('#b-find'); await p.click('[data-id="' + id + '"]'); }; p.quiz = async id => { await p.card(id); await p.click('#b-ask'); };
  p.wide = () => p.evaluate(() => { const a = document.getElementById('app'); return a.scrollWidth > a.clientWidth || [...document.querySelectorAll('.code,.box')].some(e => e.scrollWidth > e.clientWidth); });
  p.seen = s => p.evaluate(q => { const r = document.querySelector(q).getBoundingClientRect(); return r.top >= 0 && r.bottom <= document.getElementById('dock').getBoundingClientRect().top; }, s);
  p.done = name => ok('no script errors ' + name, p.errors.length === 0 || console.log(p.errors)); return p;
}
/** Runs in the page: goes through a whole card by tapping and measures every screen. Taps from outside would take a minute more. */
function walk({ c, zoom }) {
  const one = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)], tap = s => one(s).click(), out = [], say = (what, good) => out.push([what, !!good]), at = e => e.getBoundingClientRect();
  const fits = () => !all('#app,.code,.box,.line').some(e => e.scrollWidth > e.clientWidth), end = () => at(one('#dock')).top, seen = s => at(one(s)).top >= 0 && at(one(s)).bottom <= end(), card = () => { while (onBack()); tap('[data-study="' + c.subject + '"]'); tap('#b-find'); tap('[data-id="' + c.id + '"]'); };
  card(); say(': read, nothing goes sideways, the words at the top do not touch, and it is told why', fits() && apart() && one('#why').textContent.includes(c.right)); say(': its function and the first line of its code are on the screen, without scrolling', seen('h2') && at(one('.code>*')).bottom <= end());
  tap('#b-ask'); say(': the question is on the screen, nothing goes sideways', seen('.ask') && fits()); if (zoom === 100) say(': all of its code is on the screen with it', seen('.code'));
  tap('#b-guess'); all('.choice').find(b => b.textContent === c.wrong[0].text).click(); if (zoom === 100) say(': the reason is on the screen after the answer', seen('#why')); say(': the words at the top do not touch', apart());
  all('[data-t]').forEach((b, i) => { b.click(); say(': button ' + i + ' shows code and what it gives, and both fit', all('#ex .code').length === 1 && all('#ex table,#ex img,#ex .words').length && fits()); });
  tap('[data-t="0"]'); c.steps.forEach((x, i) => { tap('[data-s="' + i + '"]'); say(': line ' + x.line + ' shows what there is after it', one('[data-s="' + i + '"]').getAttribute('aria-pressed') === 'true' && all('#ex table,#ex img,#ex .words').length && fits()); });
  if (!c.write) return out;
  const look = what => {
    const top = at(one('.ask')).bottom, free = e => !e || at(e).top >= top - 1 && at(e).bottom <= end() + 1;
    say(what + ': nothing goes sideways, the place of the next line and the reason are on the screen', fits() && free(one('.on')) && free(one('.say')) && innerHeight - at(one('#dock')).bottom > -1);
    say(what + ': no name above a table is cut', !all('.pair figcaption>*').some(e => { const letters = document.createRange(); letters.selectNodeContents(e); return at(letters).top < at(e.parentNode).bottom && at(letters).bottom > at(e.parentNode).bottom; }));
    if (zoom === 100) say(what + ': the goal is on the screen', free(one('.pic') || all('.pair figure').find(f => f.querySelector('b').textContent === 'goal')));
  };
  card(); tap('#b-write'); look(', nothing written');
  for (const t of c.write.tries) { onBack(); if (one('#q')) tap('[data-id="' + c.id + '"]'); tap('#b-write'); for (const l of t.built.concat(t.line)) tap('[data-l="' + l + '"]'); look(', lines ' + t.built.concat(t.line) + (t.ok ? '' : ', the last one wrong')); }
  return out;
}
const parts = {
  /** The main way: one function after the other, with its code, what it gives and why. Nothing is asked and nothing is counted. */
  async reading() {
    let p = await open(); const id = async () => (await p.at()).view + ' ' + (await p.at()).id, restart = async () => { await p.evaluate(() => { delete sessionStorage.place; }); await p.reload(); await p.waitForSelector('h1'); };
    await p.click('#b-read'); ok('reading begins with the first card and asks nothing', await id() === 'read tv-001' && await p.locator('.ask,.choice').count() === 0 && await p.dock() === 'Next');
    ok('it shows where the card stands, its function, its code and what that gives', await p.text('#where') === 'First ten · 1 of 10' && await p.text('h2') === cards[0].topic && await p.locator('[data-s]').count() === cards[0].steps.length && await p.locator('#ex table').count() > 0);
    ok('why stands between the code and its result, the question with its answer', await p.evaluate(() => { const y = s => document.querySelector(s).getBoundingClientRect(); return y('.code').bottom <= y('#why').top && y('#why').bottom <= y('#ex table').top; }) && (await p.text('#why')).startsWith(cards[0].ask + ' ' + cards[0].right));
    await p.click('[data-s="0"]'); ok('an earlier line has its own table, without the reason for the last one', await p.locator('#why').count() === 0 && await p.locator('#ex table').count() > 0);
    await p.click('#b-next'); ok('Next is the next card, from its beginning', await id() === 'read tv-002' && await p.dock() === '‹Next' && await p.locator('#why').count() === 1); await p.click('#b-before'); ok('‹ is the one before', await id() === 'read tv-001'); await p.click('#b-next'); await p.click('#b-next');
    await p.back(); ok('home goes on where reading stopped', await p.dock() === 'Read on: First ten' && await p.locator('.dots .half').count() === 3); await p.card('tv-020'); await restart(); await p.click('#b-read'); ok('also after a restart, and a card that was looked up in between does not move it', await id() === 'read tv-003');
    await p.back(); await p.click('#b-learn'); ok('a card that was only read is still new to the questions', await id() === 'question tv-001' && Object.keys(await p.kept('tv-001')).join() === 'read'); await p.back();
    await p.click('#b-read'); await p.click('#b-wrong'); await p.click('#d-yes'); ok('a card marked as unclear is left for the next one', await id() === 'read tv-004'); await p.click('#b-before'); ok('and passed over from then on', await id() === 'read tv-002');
    // A topic flows into the next one; after the last card of the subject reading begins again.
    await p.back(); await p.click('[data-pack="tidyverse-1"]'); await p.click('[data-id="tv-010"]'); await p.click('#b-next'); ok('after the last card of a topic comes the first of the next', await id() === 'read tv-011' && /^Window functions · 1 of/.test(await p.text('#where'))); await p.back(); ok('and ‹ Topic is that topic', await p.text('h1') === 'Window functions');
    const all = []; await p.click('#b-read'); for (let i = 0; i < 99 && await p.dock() !== '‹Finish'; i++) { await p.click('#b-next'); all.push((await p.at()).id); } ok('every card comes once', all.join() === cards.slice(11).map(c => c.id).join()); await p.click('#b-next'); await p.back(); ok('after the last one reading begins again at the first', await p.dock() === 'Read Tidyverse'); await p.click('#b-read'); ok('it does', await id() === 'read tv-001');
    // From a card to its question and its goal, and on.
    await p.click('#b-ask'); await p.pick(cards[0].right); ok('after a question reading goes on', await p.dock() === 'Read on'); await p.click('#b-next'); ok('with the next card', await id() === 'read tv-002'); await p.click('#b-write'); await p.tap(0); await p.tap(1); await p.click('#b-next'); ok('so it does after writing, and past a hidden card', await id() === 'read tv-004');
    while (await p.back()); await p.click('#b-find'); await p.fill('#q', 'join NA'); const hits = await p.locator('[data-id]').evaluateAll(a => a.map(e => e.dataset.id)); await p.click('[data-id="' + hits[0] + '"]'); await p.click('#b-next'); ok('from Look up, Next is the next card that was found', await id() === 'read ' + hits[1]); p.done('while reading');
    p = await open({ T: having(every) }); for (const s of await p.locator('[data-study]').allTextContents()) { await p.study(s); const own = every.filter(c => c.subject === s); await p.click('#b-read'); const n = await p.evaluate(() => { let k = 1; while (document.querySelector('#b-next').textContent === 'Next') { document.querySelector('#b-next').click(); k++; } return k; }); ok('all ' + own.length + ' cards of ' + s + ' can be read one after the other', n === own.length); } p.done('while reading everything');
  },
  async learning() {
    const p = await open();
    ok('home counts nothing that waits; reading is its main button, questions are beside it', !/\bnew\b|to repeat|to write|\d/.test((await p.text()).replace(/0 of \d+ cards read/g, '')) && await p.dock() === 'Read Tidyverse' && await p.text('#b-learn') === 'Ask me');
    await p.click('#b-learn');
    ok('the choices are hidden until you have a guess', await p.locator('.choice').count() === 0);
    ok('neither the answer nor the title that gives it away is on the page before that', !/0\.25|Share within/.test(await p.text())); ok('a column in the question looks like code', await p.text('.ask code') === 'share');
    const tall = () => p.evaluate(() => document.getElementById('dock').offsetHeight), h = await tall(); await p.click('#b-guess');
    ok('the choices stand side by side where the button was', await tall() === h && await p.evaluate(() => new Set([...document.querySelectorAll('.choice')].map(e => e.getBoundingClientRect().top)).size === 1));
    await p.locator('.choice', { hasText: '0.17' }).click();
    ok('a wrong pick says what was done and what is right', /✗ 0\.17.*divides by the total of all stores/.test(await p.text('#miss')) && /✓ 0\.25.*works inside each store/.test(await p.text('#why')));
    const c = await p.kept('tv-001'); ok('the mistake is saved for tomorrow', c.box === 0 && c.right === 0 && c.pick === '0.17');
    await p.click('#b-undo'); ok('undo forgets the answer and shows the choices again', await p.kept('tv-001') === undefined && await p.locator('.choice').count() === 3 && /1 of 5/.test(await p.text()));
    await p.locator('.choice', { hasText: '0.17' }).click();
    await p.click('[data-s="1"]'); ok('a tap on a line shows the table after it', /grouped by store/.test(await p.text('#ex')) && !/0\.75/.test(await p.text('#ex')));
    await p.click('[data-t="1"]'); ok('the picked answer has its own code and table', /mutate/.test(await p.text('#ex')) && !/group_by/.test(await p.text('#ex .code')) && /0\.17/.test(await p.text('#ex table')));
    await p.click('[data-t="2"]'); ok('a what-if shows its own code and result, and marks what is different', /summarise/.test(await p.text('.code .new')) && /40/.test(await p.text('#ex table')) && await p.text('th.made') === 'total');
    ok('the same code is not offered twice', await p.locator('[data-t]').count() === 4); await p.click('[data-t="0"]'); ok('the first button brings the code back', await p.locator('[data-s]').count() === 3);
    await p.click('#b-next'); await p.pick(cards[1].right); ok('a right pick needs only the reason', await p.locator('#miss').count() === 0 && /✓ 2/.test(await p.text('#why')));
    await p.click('#b-back'); await p.click('#b-learn'); ok('a set left in the middle goes on with the next card', /3 of 5/.test(await p.text()) && await p.text('.ask') === cards[2].ask);
    for (let i = 2; i < 5; i++) { await p.pick(cards[i].right); await p.click('#b-next'); }
    ok('the end says how it went and names the missed card', await p.text('#done') === '4 of 5 right' && /Share within a store/.test(await p.text())); ok('five more are one tap away', await p.dock() === '5 more cards');
    await p.click('[data-id="tv-001"]'); ok('a missed card can be read at once', /\? 0\.25/.test(await p.text('#why'))); await p.back(); ok('and back is the end of the set', await p.locator('#done').count() === 1);
    // From here on a set first writes what was read right, then reads new cards.
    const did = []; for (let i = 0; i < 99 && await p.dock() !== 'Done'; i++) {
      if (await p.locator('#done').count()) { await p.click('#b-learn'); ok('a new set starts with its first card', /1 of \d/.test(await p.text())); }
      const { view, id } = await p.at(), c = cards.find(x => x.id === id); did.push(view + ' ' + id);
      if (view === 'question') { ok(id + ' asks its question', await p.text('.ask') === c.ask); await p.pick(c.right); }
      else { ok(id + ' names its goal', await p.text('.ask') === 'Write it: ' + c.write.goal); for (let k = 0; k < c.write.steps; k++) await p.tap(k); }
      ok(id + ' accepts what is right', await p.locator('#why').count() === 1 && await p.locator('#miss').count() === 0); await p.click('#b-next');
    }
    ok('the next set writes the four that were read right, then a new card is read', did.slice(0, 5).join() === ['write tv-002', 'write tv-003', 'write tv-004', 'write tv-005', 'question tv-006'].join());
    ok('in the end every card was read and written once, only the missed one waits', did.slice().sort().join() === cards.slice(5).map(c => 'question ' + c.id).concat(cards.slice(1).map(c => 'write ' + c.id)).sort().join());
    const w = await p.kept('tv-002'); ok('writing it right on the same day does not move its day', w.box === 1 && w.seen === 2 && w.turn === 'read');
    ok('after the last card there is nothing more', await p.dock() === 'Done'); await p.click('#b-learn'); await p.click('#b-learn'); ok('asked for more, home says when the next question comes, and that every card can be read', /^Nothing to ask nowThe next question comes tomorrow\. You can read every card/.test(await p.text('#dlg')) && await p.dock() === 'Read Tidyverse'); p.done('while learning');
  },
  /** Every card on a small phone, at the normal and at a large size of the phone's text: read, then every state of "Write it" that can be reached. */
  async small() {
    ok('there are many states to look at', every.reduce((k, c) => k + (c.write ? c.write.tries.length + 1 : 0), 0) > 100);
    const bad = [];
    await Promise.all(sizes.map(async ([zoom, i]) => {
      const p = await open({ zoom, T: having(share(i)) });
      for (const c of share(i)) for (const [what, good] of await p.evaluate(walk, { c, zoom })) if (good) n++; else bad.push(c.id + what + ' at ' + zoom + ' %');
      p.done('on a small phone');
    }));
    ok(bad.join('\n  '), !bad.length);
  },
  /** "Write it" from the list, with every kind of tap; then in a set. */
  async writing() {
    const read = { box: 1, due: '2999-01-01', seen: 1, right: 1, pick: '2' }, saved = JSON.stringify({ format: 1, cards: { 'tv-002': read } }), flat = s => s.replace(/\s+/g, ' ').trim();
    let p = await open({ saved }); const text = async s => flat(await p.text(s)); await p.card('tv-002'); await p.click('#b-write'); ok('the goal, the table and the lines are there, the code only begins', await p.text('.ask') === 'Write it: the total of each store' && /sales 3 rows.*goal 2 rows/.test(await text('.pair')) && (await p.lines()).length === 3 && await text('.code') === 'sales |> tap the next line …');
    ok('the column that the goal adds is marked', await p.text('.pair .made') === 'total');
    await p.tap(2); ok('a wrong line is answered with a reason and with what it gives', await text('#miss') === 'Not yet. mutate() keeps every row. This gives 3 rows, the goal has 2.' && /^yours 3 rows/.test(await text('.pair')) && await text('.off') === 'mutate(total = sum(amount))');
    let c = await p.kept('tv-002'); ok('it is saved: the card comes tomorrow, to be written again', c.box === 0 && c.seen === 2 && c.right === 1 && c.turn === 'write' && c.wrote === 'mutate(total = sum(amount))');
    await p.click('#b-undo'); ok('undo forgets it and offers every line again', same(Object.assign({}, await p.kept('tv-002'), { read: undefined }), Object.assign({ read: undefined }, read)) && (await p.lines()).length === 3);
    await p.tap(1); ok('a right line that comes too early has a reason of its own', await text('#miss') === 'Not yet. Without group_by() first, the whole table is one group. This gives 1 row, the goal has 2.'); await p.click('#b-again'); ok('the refused line is gone at this place', !(await p.lines()).join().includes('summarise') && (await p.lines()).length === 2);
    await p.tap(2); ok('a second wrong line is not counted again', (await p.kept('tv-002')).seen === 2 && await p.locator('#b-undo').count() === 0); await p.click('#b-again');
    await p.tap(0); ok('a right line joins the code and the table after it is shown', /^now 3 rows.*grouped by store.*goal 2 rows/.test(await text('.pair')) && await text('.code') === 'sales |> group_by(store) |> tap the next line'); ok('lines refused at one place are offered at the next', (await p.lines()).length === 2);
    await p.tap(1); ok('at the goal: the reason, the table and the whole code', /^✓ group_by\(\) makes the groups/.test(await text('#why')) && /^goal 2 rows/.test(await text('.pair')) && await text('.code') === 'sales |> group_by(store) |> summarise(total = sum(amount))' && await p.dock() === 'Read on');
    c = await p.kept('tv-002'); ok('reaching it after a mistake does not count as right', c.box === 0 && c.right === 1); await p.back(); ok('back is the card', await p.locator('#b-write').count() === 1); await p.click('#b-write'); for (const i of [0, 1]) await p.tap(i); await p.click('#b-next'); ok('and reading goes on with the next one', (await p.at()).view === 'read' && (await p.at()).id === 'tv-003');
    await p.card('tv-010'); await p.click('#b-write'); await p.tap(0); await p.tap(2); await p.tap(1); ok('another right order is right, and the code is in that order', await text('.code') === 'orders |> mutate(size = case_when( amount > 100 ~ "big", .default = "small", amount > 10 ~ "medium" ))');
    c = await p.kept('tv-010'); ok('a new card written right counts as right', c.box === 1 && c.seen === 1 && c.turn === 'read'); await p.card('tv-010'); await p.click('#b-write'); for (const i of [0, 1, 2]) await p.tap(i); ok('written again before its day nothing moves', same(await p.kept('tv-010'), c));
    await p.card('tv-008'); await p.click('#b-write'); await p.tap(0); await p.tap(2); ok('when R stops its reason is said, and the last table stays', await text('#miss') === 'Not yet. names_to is for the old headings: jan, feb and mar. R stops: names_to is given twice.' && /^now 6 rows/.test(await text('.pair')));
    await p.back(); ok('back from a half written code is the card', await p.locator('#b-write').count() === 1); await p.back(); ok('and then the list', await p.locator('#q').count() === 1); p.done('while writing');

    p = await open({ saved: JSON.stringify({ format: 1, cards: { 'tv-002': read, 'tv-003': read } }) }); await p.click('#b-learn'); ok('a set begins with what can be written', /1 of 5/.test(await p.text()) && await p.text('.ask') === 'Write it: the total of each store');
    await p.tap(2); await p.click('#b-again'); await p.back(); await p.click('#b-learn'); ok('a half written card is still first in its set', /1 of 5/.test(await p.text())); await p.tap(2); ok('and its mistake is not counted twice', (await p.kept('tv-002')).seen === 2); await p.click('#b-again'); await p.tap(0); await p.tap(1); ok('one of five is done', /1 of 5/.test(await p.text()) && await p.dock() === 'Next card'); await p.click('#b-next');
    await p.tap(1); await p.click('#b-wrong'); await p.click('#d-yes'); ok('a card marked as unclear in the middle is passed over', /3 of 5/.test(await p.text()) && (await p.kept('tv-003')).hidden);
    for (const id of ['tv-001', 'tv-004', 'tv-005']) { await p.pick(cards.find(x => x.id === id).right); await p.click('#b-next'); } ok('the end names what was written wrong, not what was marked', await p.text('#done') === '3 of 5 right' && await p.locator('[data-id]').count() === 1 && /Write it: the total of each store/.test(await p.text('[data-id="tv-002"]'))); p.done('while writing in a set');
  },
  /** One language at a time: what is chosen on home decides which cards come. */
  async subjects() {
    const p = await open({ saved: JSON.stringify({ format: 1, cards: { 'sql-002': { box: 1, due: '2000-01-01', seen: 1, right: 1 } } }) }), chosen = async s => await p.getAttribute('[data-study="' + s + '"]', 'aria-pressed') === 'true', count = s => p.locator(s).count();
    ok('home offers every subject, without a number, and has chosen the first', same(await p.locator('[data-study]').allTextContents(), ['Tidyverse', 'SQL']) && await chosen('Tidyverse')); ok('its topics have a circle for each card', await count('[data-pack]') === 3 && await count('.dots i') === N);
    await p.click('#b-learn'); await p.pick(cards[0].right); ok('the bar names the subject', /Tidyverse · 1 of 5/.test(await p.text('.bar'))); await p.back(); ok('a card that was right has half a circle', await count('.dots .half') === 1);
    await p.click('[data-study="SQL"]'); ok('another subject has its own cards and topics', await chosen('SQL') && await count('[data-pack]') === 1 && await p.dock() === 'Read SQL');
    await p.click('[data-study="Tidyverse"]'); await p.click('#b-learn'); ok('a set that was left in the middle waits in its subject', /Tidyverse · 2 of 5/.test(await p.text('.bar'))); await p.back(); await p.click('[data-study="SQL"]'); await p.evaluate(() => { delete sessionStorage.place; }); await p.reload(); await p.waitForSelector('h1'); ok('after a restart the same subject is chosen', await chosen('SQL'));
    await p.click('#b-learn'); const ids = []; for (let i = 0; i < 5; i++) { ids.push(await p.right()); await p.click('#b-next'); } ok('a set has cards of one subject only, first what is to be repeated', ids[0] === 'sql-002' && ids.every(id => /^sql-/.test(id)) && await p.text('#done') === '5 of 5 right'); await p.back();
    await p.click('#b-find'); ok('look up lists the chosen subject', await count('[data-id]') === Q); await p.fill('#q', 'lag'); const hits = await p.locator('[data-id]').evaluateAll(a => a.map(e => e.dataset.id)); ok('words find it first there, then in the others', /^sql-/.test(hits[0]) && hits.some(id => /^tv-/.test(id)) && hits.map(id => id.slice(0, 3)).join().search(/tv-.*sql/) < 0 && await p.text('#list h3') === 'Not in SQL'); await p.fill('#q', ''); await p.back();
    // A topic: its rules, and its cards under the names of their functions.
    await p.click('[data-pack="sql-1"]'); const item = id => p.text('[data-id="' + id + '"]'), c = sql[0], late = sql.find(x => !ids.includes(x.id)); ok('a topic lists its cards, the function first, then what the card is about', await count('[data-id]') === Q && (await item(c.id)).endsWith(c.topic + c.title) && (await item(late.id)).endsWith(late.topic + late.title)); ok('its rules are open, and one tap folds them', await p.isVisible('li') && !(await p.wide())); await p.click('summary'); ok('they are folded', !(await p.isVisible('li')));
    await p.click('[data-id="' + late.id + '"]'); ok('a new card is explained, not asked', await count('#why') === 1 && await count('.ask') === 0); await p.back(); ok('back is the topic', await count('[data-id]') === Q); await p.click('[data-id="' + c.id + '"]'); await p.click('#b-ask'); ok('it asks when that is wanted', await p.text('.ask') === c.ask); await p.back(); ok('back from the question is the card', await count('#why') === 1); await p.back(); ok('and back again the topic', await count('[data-id]') === Q);
    await p.study('Tidyverse'); await p.click('[data-pack="joins"]'); await p.click('#b-learn'); for (let i = 0; i < 5; i++) { const id = await p.right(); ok(id + ' is of the topic', id >= 'tv-016' && id <= 'tv-020'); await p.click('#b-next'); } ok('a set started in a topic stays in it: next its cards are written', await p.dock() === '5 more cards'); await p.click('#b-learn'); ok('the first of them is', (await p.at()).view === 'write' && (await p.at()).id === 'tv-016'); p.done('with subjects');
  },
  /** SQL is not worked out from the top down, so its steps have numbers. */
  async order() {
    const p = await open(); await p.study('SQL'); await p.card('sql-001'); const n = await p.locator('#ex .code button>i').allTextContents(), c = sql[0], flat = s => s.replace(/\s+/g, ' ').trim();
    ok('the lines are in the order they are written, their numbers in the order of work', n.join() === c.steps.map((s, i) => [s.from, i + 1]).sort((a, b) => a[0] - b[0]).map(x => x[1]).join() && n.join() !== n.slice().sort().join() && await p.getAttribute('[data-s="' + (c.steps.length - 1) + '"]', 'aria-pressed') === 'true'); ok('a hint says who works in that order', /DuckDB works in the order of the numbers/.test(await p.text('#ex')));
    ok('the code is whole', flat((await p.locator('#ex .code').evaluate(e => { e = e.cloneNode(true); e.querySelectorAll('i').forEach(x => x.remove()); return [...e.children].map(x => x.textContent).join('\n'); }))) === flat(c.code.join('\n')));
    await p.click('[data-s="0"]'); ok('the first step is the table itself, and it stands there once', /FROM/.test(await p.text('#ex .on')) && await p.locator('#ex table').count() === 1); p.done('with SQL');
  },
  /** Results that are no plain tables: a report of Power BI, a chart, a recipe, a warning, code that stops. */
  async kinds() {
    const ids = ['dax-014', 'dax-023', 'dax-013', 'gg-009', 'gg-012', 'tm-001', 'tm-005', 'tm-007', 'ply-013', 'pq-007', 'lf-018', 'st-001'], all = ids.map(id => every.find(c => c.id === id)), [report, plan, back, box, legend, recipe, shop, logs, label, menu] = all, T = having(all);
    const p = await open({ T }), flat = s => s.replace(/\s+/g, ' ').trim(), text = async s => flat(await p.text(s)), count = s => p.locator(s).count(), src = () => p.getAttribute('.pic img', 'src'), show = i => p.click('[data-t="' + i + '"]');
    ok('home has the subjects inside the app and those that were downloaded, in the order of the feed', same(await p.locator('[data-study]').allTextContents(), ['Tidyverse', 'SQL', 'DAX', 'Power Query', 'ggplot2', 'plotly', 'leaflet', 'Tidymodels', 'Statistics']));
    // DAX: the tables beside each other, the relationships, the measures that are given.
    await p.study('DAX'); await p.quiz(report.id); ok('a question on a report shows every table, how they are joined and the measures that are given', await count('.pair figure') === report.data.length && await text('.model') === report.model[0] && await text('.given') === report.given[0] && !(await p.wide())); await p.pick(report.right);
    ok('the total is no row and stands out', flat(await p.text('#ex figcaption')) === '2 rows' && await p.evaluate(() => getComputedStyle(document.querySelector('#ex .total td')).fontWeight) === '700'); ok('its steps have the order in which DAX works them out', /DAX works in the order of the numbers/.test(await p.text('#ex')));
    ok("only the card's own measure is marked in a report", same(await p.locator('#ex th.made').allTextContents(), ['Planned'])); await p.card(back.id); await p.click('[data-s="1"]'); ok('rows are compared where a step looks at the same table again', flat(await p.text('#ex figcaption')) === '1 row, was 4');
    await p.card(plan.id); await p.click('#b-write'); ok('the goal stands alone above the code, the tables below it', await text('.tabs') === flat(await p.text('.tabs')) && /^goal 3 rows/.test(await text('.tabs')) && await count('.code + .pair figure') === plan.data.length); const wrong = plan.write.tries.find(t => !t.ok && t.cols && !t.built.length);
    await p.tap(wrong.line); ok('the first difference is said', /Diff is 20 in row 3, the goal has blank\./.test(await p.text('#miss'))); ok('yours and the goal are beside each other, only the measure marked', /^yours 3 rows.*goal 3 rows/.test(await text('.tabs')) && same(await p.locator('.tabs th.made').allTextContents(), ['Diff', 'Diff']));
    // ggplot2: one chart at a time, as wide as the screen.
    await p.study('ggplot2'); await p.quiz(box.id); ok('a question on a chart does not show the chart', await count('.pic') === 0); await p.pick(box.right); ok('the answer does', await count('.pic img') === 1 && (await p.locator('.pic img').evaluate(e => e.naturalWidth)) > 0); const last = await src(); await p.click('[data-s="0"]'); ok('and an earlier line has another one', await src() !== last);
    await show(2); ok('what R warned of stands under the chart', /^R warns: Removed 1 row/.test(await p.text('.says')));
    await p.card(box.id); await p.click('#b-write'); const goal = await src(), lost = box.write.tries.find(t => t.says); await p.tap(lost.line); ok('a wrong line shows its own chart, and the warning with the reason', await src() !== goal && await p.getAttribute('[data-side="1"]', 'aria-pressed') === 'true' && /R warns: Removed 1 row/.test(await p.text('#miss')));
    await p.click('[data-side="0"]'); ok('one tap shows the goal in its place', await src() === goal); await p.click('[data-side="1"]'); ok('and one more yours', await src() !== goal); await p.click('#b-again'); await p.tap(0); ok('at the goal there is only the goal', await src() === goal && await count('.pic') === 1 && await count('#why') === 1);
    await p.card(legend.id); await p.click('#b-write'); ok('the chart so far stands below the code', flat(await p.text('.code + .pic figcaption')) === 'now');
    // plotly: a language that this version does not know by name is coloured as R, and its chart is drawn.
    await p.study('plotly'); await p.quiz(label.id); await p.pick(label.right); ok('a chart of plotly is drawn with the label under the finger', await p.locator('.pic img').evaluate(e => e.naturalWidth) > 0 && /3\.1 euros/.test(decodeURIComponent(await src())) && await count('#ex .code .fn') > 0 && !(await p.wide()));
    const broken = await p.evaluate(list => Promise.all(list.map(([f, s]) => new Promise(r => { const i = new Image(); i.onload = () => r(i.naturalWidth ? '' : f); i.onerror = () => r(f); i.src = 'data:image/svg+xml,' + encodeURIComponent(s); }))).then(a => a.filter(Boolean)), pictures); ok(pictures.length + ' pictures of all packs can be drawn, not: ' + broken, pictures.length > 200 && !broken.length);
    // tidymodels: a value that is no table is named, code that has to stop says why.
    await p.study('Tidymodels'); await p.card(recipe.id); const split = []; for (let w = 320; w <= 420; w += 4) { await p.setViewportSize({ width: w, height: 660 }); if (await p.evaluate(() => { const e = document.querySelector('#why'), t = [...e.childNodes].reverse().find(x => /10.-/.test(x.data || '')), r = document.createRange(), i = t.data.search(/10.-/); r.setStart(t, i); r.setEnd(t, i + 8); return new Set([...r.getClientRects()].map(x => Math.round(x.top))).size > 1; })) split.push(w); } ok('a sum stays on one line: 10 - 11, broken at ' + split, !split.length); await p.setViewportSize({ width: 360, height: 660 });
    await p.click('[data-s="0"]'); ok('a recipe is named, not drawn', await p.text('#ex .words') === 'a recipe without steps'); await p.card(recipe.id); await p.click('#b-write'); ok('its tables stay on the screen while it is written', same(await p.locator('.pair figcaption b').allTextContents(), ['now', 'train', 'new', 'goal']) && await p.text('.pair .words') === 'a recipe without steps');
    await p.card(shop.id); ok('a warning stands under a table too', /^R warns: /.test(await p.text('.says')) && await count('#ex table') > 0); await p.card(logs.id); const stop = logs.whatif.findIndex(w => w.stop); await show(stop + 1); ok('code that has to stop says why', await p.text('#ex .words') === 'R stops: ' + logs.whatif[stop].stop + '.');
    // Power Query: each step of a let is a step of the card, a bad cell says Error, and it is Power Query that stops.
    await p.study('Power Query'); await p.quiz(menu.id); await p.pick(menu.right); ok('the steps of a let are steps to tap, in their own order and without numbers', await count('#ex [data-s]') === 2 && await count('#ex .code button>i') === 0 && /3 \| ?Error|3\s*Error/.test(await text('#ex table'))); ok('no line of its code is missing', (await p.text('#ex .code')).replace(/\s/g, '') === menu.code.join('').replace(/\s/g, ''));
    await p.click('[data-s="0"]'); ok('what a step gives is shown before the last one', /jam\s*Error/.test(await text('#ex table'))); await show(1); ok('Power Query stops, not R', /^Power Query stops: /.test(await p.text('#ex .words')) && !(await p.wide())); p.done('with every kind of result');
    // In a set the bar has the most words: the subject, the place in the set, Undo.
    for (const zoom of [150, 200]) { const big = await open({ T, zoom }); for (const s of ['Tidyverse', 'SQL', 'DAX', 'Power Query', 'ggplot2', 'plotly', 'leaflet', 'Tidymodels', 'Statistics']) { await big.study(s); await big.click('#b-learn'); await big.right(); ok('in a set of ' + s + ' at ' + zoom + ' % the words at the top do not touch', await big.evaluate(() => apart() && document.querySelectorAll('.bar button').length === 2)); } big.done('with large text'); }
    // A chart is drawn for the light theme; in the dark one its greys change, its colours do not.
    const night = await open({ T, dark: true }); await night.study('ggplot2'); await night.card(legend.id); const svg = decodeURIComponent(await night.getAttribute('.pic img', 'src')); ok('in the dark theme the white of a chart is gone and its colours stay', !/#FFFFFF|#000000/i.test(svg) && /#F8766D/i.test(svg));
    const drawn = every.find(c => c.id === 'lf-018'); await night.study('leaflet'); await night.card(drawn.id); const map = decodeURIComponent(await night.getAttribute('.pic img', 'src')); ok('a map keeps its own colours in the dark theme, or its legend would be dark on dark', pictures.some(([i, s]) => map.endsWith(s))); night.done('with a chart in the dark');
  },
  /** Contrast, size and touch targets of everything on every screen. */
  async legible() {
    await Promise.all([false, true].map(async dark => {
      let p = await open({ dark }); const theme = dark ? 'dark' : 'light';
      const look = async where => {
        const bad = await p.evaluate(() => {
          const rgb = s => (s.match(/[\d.]+/g) || []).map(Number), out = [];
          const back = e => { for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length < 4 || c[3] > 0) return c.slice(0, 3); } return [255, 255, 255]; };
          const lum = c => { const v = c.map(x => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
          const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          while (w.nextNode()) {
            const e = w.currentNode.parentElement, t = w.currentNode.data.trim(); if (!t || /SCRIPT|STYLE/.test(e.tagName) || e.closest('#live') || !e.getBoundingClientRect().width) continue;
            const s = getComputedStyle(e), a = lum(rgb(s.color).slice(0, 3)), b = lum(back(e)), r = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
            if (r < 7) out.push(t.slice(0, 20) + ' contrast ' + r.toFixed(1)); if (parseFloat(s.fontSize) < 15) out.push(t.slice(0, 20) + ' ' + s.fontSize);
          }
          document.querySelectorAll('input,textarea').forEach(e => { const a = lum(rgb(getComputedStyle(e, '::placeholder').color).slice(0, 3)), b = lum(back(e)), r = (Math.max(a, b) + .05) / (Math.min(a, b) + .05); if (e.placeholder && r < 7) out.push('hint ' + e.placeholder + ' contrast ' + r.toFixed(1)); });
          document.querySelectorAll('button,input').forEach(b => { const r = b.getBoundingClientRect(); if (r.width && (r.height < 47.9 || r.width < 47.9)) out.push(b.textContent + ' ' + r.width + 'x' + r.height); }); return out;
        });
        ok(theme + ' ' + where + ': contrast 7, text from 15 px, targets from 48 px: ' + bad.join(' | '), bad.length === 0);
      };
      await look('home'); await p.click('#b-learn'); await look('question'); await p.click('#b-guess'); await look('choices'); await p.locator('.choice', { hasText: '0.17' }).click(); await look('answer');
      await p.click('[data-t="2"]'); await look('what if'); await p.click('#b-wrong'); await look('dialog'); await p.click('#d-no'); await p.click('#b-next'); await p.pick(cards[1].right); await look('right answer');
      await p.back(); await p.click('#b-find'); await look('look up'); await p.click('[data-id="tv-020"]'); await look('card to read'); await p.card('tv-010'); await p.click('#b-write'); await look('lines to tap'); await p.tap(3); await look('a wrong line'); await p.click('#b-again'); await p.tap(0); await look('a right line'); await p.tap(1); await p.tap(2); await look('the goal reached'); await p.card('tv-015'); await p.click('#b-write'); await p.tap(0); await look('a grouped table'); while (await p.back()); await p.click('[data-pack="tidyverse-1"]'); await look('a topic'); await p.click('#b-read'); await p.click('#b-next'); await look('a card between two others'); await p.study('SQL'); await look('home with SQL'); await p.card('sql-001'); await look('steps with numbers'); while (await p.back()); await p.click('#b-more'); await look('more'); await p.click('#b-idea'); await look('new idea'); p.done('in ' + theme);
      p = await open({ dark, T: having(['dax-014', 'dax-023', 'gg-009', 'tm-001', 'tm-007', 'ply-013', 'pq-007', 'pq-013', 'lf-018', 'fun-007', 'fun-001'].map(id => every.find(c => c.id === id))) }); const written = async (id, line) => { await p.card(id); await p.click('#b-write'); await look(id + ' to write'); await p.tap(line); await look(id + ' with a wrong line'); };
      await p.study('DAX'); await p.quiz('dax-014'); await look('a report'); await p.card('dax-014'); await look('a report explained'); await written('dax-023', 1); await p.study('ggplot2'); await p.card('gg-009'); await p.click('[data-t="2"]'); await look('a chart with a warning'); await written('gg-009', 2);
      await p.study('Tidymodels'); await p.card('tm-001'); await p.click('[data-s="0"]'); await look('a recipe'); await written('tm-001', 2); await p.card('tm-007'); await p.click('[data-t="2"]'); await look('code that stops'); await p.study('plotly'); await p.card('ply-013'); await look('a chart of plotly'); await written('ply-013', 1); await p.study('leaflet'); await p.card('lf-018'); await look('a map'); await p.study('Tidyverse'); await p.card('fun-007'); await look('a function of your own'); await written('fun-001', 1); await p.study('Power Query'); await p.card('pq-007'); await look('steps of Power Query'); await written('pq-013', 1); p.done('with other results in ' + theme);
    }));
  },
  /** A card that the reader opened from its Feed, its Stash or a text: back leads there, Next goes through the right cards, and it can be kept. */
  async outside() {
    const guide = { title: 'Window functions', by: 'dplyr', url: 'https://cran.r-project.org/web/packages/dplyr/vignettes/window-functions.html', mins: 9, cards: ['tv-003', 'tv-004'] }, index = JSON.stringify(Object.assign(JSON.parse(app['index.json']), { guides: [guide, { title: 'x', by: 'y', url: 'javascript:alert(1)', cards: ['tv-005'] }] }));
    const p = await open({ reader: true, T: { app: Object.assign({}, app, { 'index.json': index }) } }), id = async () => (await p.at()).view + ' ' + (await p.at()).id, closed = () => p.evaluate(() => { const c = !!T.closed; T.closed = false; return c; }), out = (...a) => p.evaluate(x => cards.open(...x), a), marks = async i => { const c = await p.kept(i); return c ? Object.keys(c).sort().join() : ''; };
    await out('tv-003', 'feed'); ok('from the Feed it is a card to read, and the bar names the way back', await id() === 'read tv-003' && /^‹ Feed/.test(await p.text('#b-back')) && await p.evaluate(() => apart()) && !(await p.wide())); await p.click('#b-next'); ok('Next goes on through the subject', await id() === 'read tv-004'); await p.back(); ok('back is the Feed', await closed()); ok('and reading goes on there', JSON.parse(await p.evaluate(() => sessionStorage.file)).place.Tidyverse === 'tv-004');
    await out('tv-012', 'text', ['tv-012', 'sql-001']); await p.click('#b-next'); ok('from a text Next goes through its cards only, of any subject', await id() === 'read sql-001' && await p.dock() === '‹Finish'); await p.click('#b-ask'); await p.back(); ok('back from the question is the card, with the same cards around it', await id() === 'read sql-001' && await p.dock() === '‹Finish'); await p.click('#b-next'); ok('after the last one the text is there again', await closed()); ok('a card of a text does not move the place', JSON.parse(await p.evaluate(() => sessionStorage.file)).place.Tidyverse === 'tv-004');
    await out('tv-003', 'back'); ok('a card that has a text behind it says so', /^Read about itWindow functions · dplyr · 9 min$/.test(await p.text('#b-text')) && await p.locator('#b-text').evaluate(e => e.offsetHeight >= 48)); await p.click('#b-text'); ok('and one tap opens the text', await p.evaluate(() => T.page) === guide.url); await out('tv-005', 'feed'); ok('an address that is no web page is left out', await p.locator('#b-text').count() === 0);
    await p.click('#b-keep'); const day = n => p.evaluate(k => Logic.addDays(Logic.day(new Date()), k), n), c = await p.kept('tv-005'); ok('a card can be kept, and comes back tomorrow', await p.text('#b-keep') === '✓ Kept' && c.kept > 1e12 && c.step === 0 && c.again === await day(1)); await p.click('#b-keep'); ok('and let go again', await p.text('#b-keep') === 'Keep' && await marks('tv-005') === 'read');
    ok('the Feed gets the cards that were not read, from the place on', (await p.evaluate(() => cards.coming().map(c => c.id))).slice(0, 3).join() === 'tv-006,tv-007,tv-008'); await p.evaluate(() => { cards.skip('tv-006'); cards.keep('tv-007'); cards.seen('tv-008'); }); ok('not one that was swiped away, kept or seen', (await p.evaluate(() => cards.coming().map(c => c.id)))[0] === 'tv-009'); await p.evaluate(() => cards.put('tv-006', undefined)); ok('undo brings it back', await p.kept('tv-006') === undefined);
    ok('the Stash has what was kept', (await p.evaluate(() => cards.kept())).map(c => [c.id, c.ran, c.subject].join()).join() === 'tv-007,R,Tidyverse'); ok('words find cards of the studied subject first', (await p.evaluate(() => cards.find('lag').map(c => c.subject))).join() === [].concat(cards.filter(x => 0), Array(await p.evaluate(() => cards.find('lag').filter(c => c.subject === 'Tidyverse').length)).fill('Tidyverse'), Array(await p.evaluate(() => cards.find('lag').filter(c => c.subject === 'SQL').length)).fill('SQL')).join());
    ok('a text names its functions', (await p.evaluate(() => cards.named(['case_when(x > 1 ~ "a")', 'pivot_longer()'], 'Use pivot_longer() to look.'))).map(c => c.fn).sort().join() === 'case_when,pivot_longer');
    await p.evaluate(() => cards.idea('slide_index()', 'From the text: Sliding')); ok('an idea from a text is filled in, and back is the text', await p.inputValue('#topic') === 'slide_index()' && await p.inputValue('#more') === 'From the text: Sliding' && /Text/.test(await p.text('#b-back')) && !(await p.wide())); await p.back(); ok('it is', await closed());
    await p.evaluate(() => cards.home()); ok('all cards are one step away, and ‹ leads out', await p.text('h1') === 'Learning cards' && /^‹ Topics/.test(await p.text('#b-back'))); await p.click('#b-back'); ok('it does', await closed()); ok('so does the phone\'s own button', await p.back() === false);
    await out('tv-011', 'feed'); await p.click('[data-s="0"]'); const there = await p.evaluate(() => { document.getElementById('app').scrollTop = 40; return cards.place(); }); await out('sql-001', 'text', ['sql-001']); await p.evaluate(x => cards.again(x), there); ok('a card that was left for a text is there again, at the same line', await id() === 'read tv-011' && await p.getAttribute('[data-s="0"]', 'aria-pressed') === 'true' && await p.evaluate(() => document.getElementById('app').scrollTop) === 40); p.done('from outside');
  },
  /** A card as the Feed shows it: every card, at the width of a card there. Nothing goes sideways, and its code, why and result are there. */
  async brief() {
    const bad = []; await Promise.all(sizes.map(async ([zoom, i]) => {
      const p = await open({ zoom, T: having(share(i)) }), got = await p.evaluate(async list => {
        const out = [], box = document.createElement('div'); box.style.cssText = 'position:fixed;left:16px;top:0;width:298px'; document.body.append(box); const two = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        for (let i = 0; i < list.length; i += 12) { const some = list.slice(i, i + 12).map(c => { const d = document.createElement('div'); box.append(d); const why = cards.brief(d, c.id); return [c, d, why]; }); await two(); await two();
          for (const [c, d, why] of some) { const r = d.shadowRoot, b = r.querySelector('.brief'); if (![...r.querySelectorAll('.code,.box')].every(e => e.scrollWidth <= e.clientWidth) || [...r.querySelectorAll('.brief *')].some(e => e.getBoundingClientRect().right > 328.5)) out.push(c.id + ' goes sideways'); if (!why.textContent.includes(c.right) || !r.querySelector('table,img,.words') || b.querySelectorAll('.code>div').length !== c.code.length + (c.given || []).length) out.push(c.id + ' is not whole'); d.remove(); } }
        return out; }, share(i).map(c => ({ id: c.id, right: c.right, code: c.code, given: c.given })));
      n += share(i).length; bad.push(...got.map(x => x + ' at ' + zoom + ' %')); p.done('in the Feed');
    })); ok(bad.slice(0, 20).join('\n  '), !bad.length);
  },
  async lookup() {
    const p = await open({ saved: JSON.stringify({ format: 1, cards: { 'tv-002': { box: 1, due: '2999-01-01', seen: 1, right: 1 }, 'tv-004': { box: 1, due: '2999-01-01', seen: 1, right: 1, hidden: true } } }) }); await p.click('#b-find');
    ok('look up lists every card', await p.locator('[data-id]').count() === N); await p.fill('#q', 'join NA'); const hits = await p.locator('[data-id]').allTextContents();
    ok('words narrow the list, the card about both comes first', hits.length < 6 && /Missing keys match/.test(hits[0])); await p.click('[data-id="tv-020"]');
    ok('a card opened there explains at once and asks nothing', /\? 3/.test(await p.text('#why')) && await p.text('.try') === 'Ask me this cardWrite it' && Object.keys(await p.kept('tv-020')).join() === 'read'); await p.back(); ok('back is the same list', await p.inputValue('#q') === 'join NA' && await p.locator('[data-id]').count() === hits.length);
    await p.fill('#q', 'pivot sideways'); ok('words that no card has lead to a new idea', /No card has these words yet/.test(await p.text())); await p.click('#b-new'); ok('with the words filled in', await p.inputValue('#topic') === 'pivot sideways');
    await p.evaluate(() => { while (onBack()); }); await p.click('#b-find'); await p.fill('#q', ''); await p.click('[data-id="tv-002"]'); await p.click('#b-ask'); ok('asked from the list, back is the card', await p.back() && await p.locator('#b-ask').count() === 1);
    await p.click('#b-ask'); await p.pick('2'); ok('right before its day does not move the card', (await p.kept('tv-002')).seen === 1); await p.click('#b-undo'); await p.locator('.choice', { hasText: exact('3') }).click(); ok('a mistake always counts', (await p.kept('tv-002')).box === 0); await p.back(); await p.back(); ok('back is the card, then the list again', await p.locator('#q').count() === 1);
    ok('a hidden card says so', /hidden as wrong or unclear/.test(await p.text('[data-id="tv-004"]'))); await p.click('[data-id="tv-004"]'); await p.click('#b-wrong'); ok('and can be brought back', !(await p.kept('tv-004')).hidden && /This card is wrong or unclear/.test(await p.text('#b-wrong'))); await p.back(); ok('then the list no longer says it', !/hidden/.test(await p.text('[data-id="tv-004"]')));
    await p.evaluate(() => { document.getElementById('app').scrollTop = 500; }); await p.click('[data-id="tv-010"]'); await p.back(); ok('the list stays where it was', await p.evaluate(() => document.getElementById('app').scrollTop > 300)); p.done('in look up');
  },
  async more() {
    let p = await open(); await p.click('#b-learn'); await p.pick('0.17'); await p.back(); await p.click('#b-more');
    await p.click('#b-share'); ok('the summary to share names the missed card', /tv-001/.test(await p.evaluate(() => T.shared)));
    await p.click('#b-backup'); const saved = await p.evaluate(() => T.saved[0]); ok('the backup has a dated name', /^cards-\d{4}-\d\d-\d\d\.json$/.test(saved[0])); await p.back();
    ok('back on home leaves the screens', await p.back() === false);
    await p.quiz('tv-003'); await p.pick('2'); await p.click('#b-wrong'); await p.click('#d-yes'); ok('a card that is marked is hidden, and the next one is read', (await p.at()).view === 'read' && (await p.at()).id === 'tv-004'); await p.back(); ok('the list says so', /hidden as wrong/.test(await p.text('[data-id="tv-003"]'))); const now = await p.evaluate(() => sessionStorage.file);
    await p.evaluate(() => cards.event('file', true, 'hello')); ok('a wrong file is refused', /not a Code Cards backup/.test(await p.text('#dlg'))); await p.click('#d-no'); await p.evaluate(s => cards.event('file', true, s), saved[1]); ok('nothing is replaced before yes', await p.evaluate(x => sessionStorage.file === x, now)); await p.click('#d-yes'); ok('yes restores the backup', await p.kept('tv-003') === undefined && (await p.kept('tv-001')).box === 0);
    await p.quiz('tv-004'); await p.evaluate(() => { T.full = true; }); await p.pick('4'); ok('a failed save is said', /Not saved/.test(await p.text('#dlg'))); p.done('in more');
    p = await open({ saved: JSON.stringify({ format: 1, cards: Object.fromEntries(cards.slice(0, 10).map(c => [c.id, { box: 1, due: '2999-01-01', seen: 1, right: 1 }])) }) }); ok('after an update what was learned with an older version still has its circles', await p.locator('.dots .half').count() === 10);
    p = await open({ saved: 'not json' }); ok('an unreadable file is kept and named', await p.evaluate(() => T.kept) && /could not be read/.test(await p.text()));
  },
  /** The phone may close the page at any time: a call, a change of theme, a full memory. */
  async interrupted() {
    let p = await open(); const again = async () => { await p.reload(); await p.waitForSelector('h1,h2'); };
    await p.click('#b-learn'); await again(); ok('a reloaded page shows the same question', await p.text('.ask') === cards[0].ask && /1 of 5/.test(await p.text())); await p.click('#b-guess'); const order = await p.locator('.choice').allTextContents(); await again(); ok('with its choices still open, in the same order', (await p.locator('.choice').allTextContents()).join() === order.join());
    await p.locator('.choice', { hasText: '0.17' }).click(); await p.click('[data-s="0"]'); const before = await p.evaluate(() => sessionStorage.file); await again(); ok('the same answer, line and count, and nothing is counted twice', /✗ 0\.17/.test(await p.text('#miss')) && await p.getAttribute('[data-s="0"]', 'aria-pressed') === 'true' && /1 of 5/.test(await p.text()) && await p.evaluate(x => sessionStorage.file === x, before));
    await p.click('#b-undo'); ok('undo still works after it', await p.kept('tv-001') === undefined); await p.back(); await p.click('#b-more'); await p.click('#b-idea'); await p.fill('#topic', 'half a thou'); await again(); ok('half an idea is still there', await p.inputValue('#topic') === 'half a thou');
    await p.card('tv-010'); await p.click('#b-write'); await p.tap(0); const lines = await p.lines(), code = await p.text('.code'); await again(); ok('a half written code is the same after it, with the lines in the same order', (await p.lines()).join() === lines.join() && await p.text('.code') === code);
    await p.tap(3); const miss = await p.text('#miss'), file = await p.evaluate(() => sessionStorage.file); await again(); ok('so is a wrong line, and it is not counted twice', await p.text('#miss') === miss && await p.evaluate(x => sessionStorage.file === x, file)); await p.click('#b-undo'); ok('its undo still works', Object.keys(await p.kept('tv-010')).join() === 'read' && (await p.lines()).join() === lines.join()); p.done('after a reload');
    p = await open({ place: JSON.stringify({ at: { view: 'answer', id: 'gone-001', pick: 7 }, set: null, draft: ['', ''], words: '', top: 0 }) }); ok('a place that no longer exists is home', await p.text('h1') === 'Learning cards'); p.done('with an old place');
    p = await open({ place: JSON.stringify({ at: { view: 'question', id: 'tv-001' }, set: { ids: ['tv-001', 'gone-001'], done: 0, missed: [], study: 'Tidyverse' }, draft: ['', ''], words: '', top: 0 }) }); ok('a set with a card that was taken out starts anew', await p.text('h1') === 'Learning cards' && await p.dock() === 'Read Tidyverse'); p.done('with an old set');
  },
  async doubletap() {
    const p = await open({ clock: true }); await p.waitForTimeout(450); await p.dblclick('#b-learn'); ok('a double tap on Start does not guess', await p.locator('.choice').count() === 0); await p.waitForTimeout(450);
    await p.dblclick('#b-guess'); ok('a double tap on the guess does not choose an answer', await p.locator('.choice').count() === 3 && await p.kept('tv-001') === undefined); await p.waitForTimeout(450);
    await p.locator('.choice').first().dblclick(); ok('a double tap on a choice does not skip the reason', await p.locator('#why').count() === 1);
    await p.card('tv-001'); await p.waitForTimeout(450); await p.dblclick('#b-next'); ok('a double tap on Next does not skip a card', (await p.at()).id === 'tv-002');
    await p.card('tv-010'); await p.waitForTimeout(450); await p.click('#b-write'); await p.waitForTimeout(450); await p.locator('[data-l="0"]').dblclick(); ok('a double tap on a line does not tap a second one', (await p.at()).built.join() === '0' && (await p.at()).miss === undefined); await p.waitForTimeout(450);
    await p.locator('[data-l="3"]').dblclick(); ok('a double tap on a wrong line does not skip its reason', await p.locator('#miss').count() === 1); p.done('with double taps');
  },
  async ideas() {
    const list = JSON.parse(fs.readFileSync(feed, 'utf8')), extra = Object.assign({}, cards[0], { id: 'tv-901', title: 'A downloaded card', write: undefined, wrong: cards[0].wrong.map(w => ({ text: w.text, code: w.code, why: w.why })) }), broken = { id: 'tv-902', title: 'half a card' };
    list.packs = list.packs.filter(x => files.includes(x.file)); const same = JSON.stringify(list); list.packs.push({ file: 'idea-900.json', title: 'x', cards: 2, sha256: 'a'.repeat(64) });
    let p = await open(); await p.click('#b-more'); await p.click('#b-idea'); await p.click('#b-send'); ok('an empty idea is not sent', /Write a topic first/.test(await p.text('#dlg')) && await p.evaluate(() => !T.idea)); await p.click('#d-no');
    await p.fill('#topic', '  joins & "keys"  '); await p.fill('#more', 'Why do rows repeat?'); await p.click('#b-back'); await p.click('#b-idea'); ok('a written idea is still there after a look at More', /joins/.test(await p.inputValue('#topic')));
    await p.click('#b-send'); ok('the idea goes to GitHub as it was written', await p.evaluate(() => T.idea[0] === 'joins & "keys"' && T.idea[1] === 'Why do rows repeat?')); await p.back();
    const check = async () => { await p.click('#b-check'); await p.waitForSelector('dialog[open]'); const t = await p.text('#dlg'); await p.click('#d-no'); return t; };
    ok('without a connection it says so', /Is the phone online/.test(await check())); await p.evaluate(x => { T.feed = x; }, same); ok('nothing new is said plainly', /No new cards yet/.test(await check()));
    await p.evaluate(x => { T.feed = x; }, JSON.stringify(list)); ok('a pack that does not arrive changes nothing', /404/.test(await check()) && !/idea-900/.test(await p.evaluate(() => T.disk['index.json'])));
    await p.evaluate(x => { T.net['idea-900.json'] = x; }, JSON.stringify({ format: 1, cards: [extra, broken, cards[1]] })); ok('a new card arrives, a broken one and a second copy do not', /1 new card arrived/.test(await check())); await p.back(); ok('and waits on home', /1 new card arrived/.test(await p.text('#new')) && await p.locator('.dots i').count() === N + 1);
    await p.card('tv-901'); ok('a downloaded card without a goal is only read and asked', await p.text('.try') === 'Ask me this card'); await p.click('#b-ask'); await p.pick('0.17'); ok('a downloaded card without tables for its wrong choices still works', /✓ 0\.25/.test(await p.text('#why'))); await p.click('[data-t="1"]'); ok('its wrong code is shown without one', await p.locator('#ex .code').count() === 1 && await p.locator('#ex table').count() === 0); p.done('with downloads');
    // Opened without a connection, with downloaded cards on the phone; then new ones arrive in the middle of a card.
    const later = JSON.stringify(Object.assign({}, list, { packs: list.packs.concat([{ file: 'idea-901.json', sha256: 'b'.repeat(64) }]) }));
    p = await open({ T: { wait: true, feed: later, disk: { 'index.json': JSON.stringify(list), 'idea-900.json': JSON.stringify({ format: 1, cards: [extra] }) }, net: { 'idea-901.json': JSON.stringify({ format: 1, cards: [Object.assign({}, extra, { id: 'tv-903' })] }) } } });
    ok('downloaded cards are there without a connection', await p.locator('.dots i').count() === N + 1); await p.click('#b-learn'); const q = await p.text('.ask'); await p.evaluate(() => T.go()); await p.waitForTimeout(200); ok('new cards do not interrupt a card', await p.text('.ask') === q);
    await p.click('#b-back'); ok('they are announced on home', /1 new card arrived/.test(await p.text('#new')) && await p.locator('.dots i').count() === N + 2); p.done('with late downloads');
  }
};
(async () => {
  const srv = http.createServer((q, r) => { const f = q.url === '/' ? path.join(__dirname, 'page.html') : path.join(root, q.url); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : 'text/javascript' }); r.end(fs.readFileSync(f)); }).listen(0);
  url = 'http://localhost:' + srv.address().port + '/'; br = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const only = process.argv.slice(2), run = Object.keys(parts).filter(k => !only.length || only.includes(k));
  const got = await Promise.all(run.map(k => parts[k]().then(() => null, e => k + ': ' + (e.message || e)))); await br.close(); srv.close();
  const bad = got.filter(Boolean); bad.forEach(x => console.error('FAILED in ' + x)); console.log('screens: ' + n + ' passed' + (bad.length ? ', ' + bad.length + ' parts failed' : '')); process.exit(bad.length ? 1 : 0);
})();
