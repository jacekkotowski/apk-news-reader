// The whole page of the app in headless Chromium at a phone's size, with stand-ins for both bridges to Java: how cards and texts live together in the
// Feed, the Stash, the search and Topics, and how each leads to the other. The cards' own screens are tested in code-cards/tests/ui_test.js.
// Run: node tests/page_test.js [part ...]. Needs Playwright; CHROME names another browser to use.
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '../app/assets'), read = f => fs.readFileSync(path.join(__dirname, '../code-cards/feed', f), 'utf8'), { readPack } = require('../app/assets/cards/logic.js');
// The app of these tests has four packs, so that a new one changes nothing here: 20 cards of the tidyverse, which is studied first, and one pack of SQL.
const files = ['tidyverse-1.json', 'joins.json', 'window-1.json', 'sql-1.json'], packs = files.map(f => readPack(read(f))), subject = f => f === 'sql-1.json' ? 'SQL' : 'Tidyverse', sql = packs[3];
const DOC = 'https://example.org/joins', guides = [{ title: 'Joining two tables', by: 'A guide', url: DOC, mins: 8, cards: ['tv-001', 'tv-002', 'tv-003'] }];
const list = files.map(file => ({ file, subject: subject(file), sha256: 'c'.repeat(64) })), index = p => JSON.stringify({ format: 1, packs: p, texts: { Tidyverse: ['tidyverse', 'dplyr'], SQL: ['SQL', 'window function'] }, ask: ['left_join', 'nest_join'], guides });
const app = Object.fromEntries(files.map(f => [f, read(f)])); app['index.json'] = index(list);
let n = 0, br, url; const ok = (name, b) => { assert(b, name); n++; }, is = (name, want, got) => { assert.deepStrictEqual(got, want, name); n++; };

const CODE = '<p>First we clean the table, then we join it. ' + 'Words about data. '.repeat(30) + '</p><pre>library(dplyr)\norders |&gt;\n  left_join(customers, by = "id") |&gt;\n  nest_join()</pre><p>The function <code>pivot_longer()</code> makes it long.</p>';
/** Runs in the page before it: what Java offers. Progress and place outlive a reload, as they do in the app. */
function bridge(o) {
  const S = sessionStorage; if (o.progress && !S.file) S.file = JSON.stringify(o.progress);
  const T = window.T = Object.assign({ calls: [], app: {}, disk: {}, net: {}, kept: [], gone: [], items: [], notes: [] }, o), later = f => setTimeout(f, 2), call = (...a) => T.calls.push(a.join(' ')), item = id => T.items.concat(T.kept).find(x => x.id === '' + id) || {};
  window.Android = {
    dark: () => !!T.dark, status: () => JSON.stringify({ refreshing: !!T.busy, failed: T.failed || 0 }), version: () => 'test', setBack: b => { T.back = b; }, refresh: () => { T.busy = true; call('refresh'); },
    feedFiltered: (type, topic, source, q) => JSON.stringify(T.items.filter(x => !T.gone.includes(x.id) && (!type || type === x.kind) && (!q || x.title.toLowerCase().includes(q.toLowerCase())))), kept: () => JSON.stringify(T.kept),
    item: id => JSON.stringify(Object.assign({ html: '', full: false, link: 'https://example.org/' + id, excerpt: 'About ' + id, article: '', note: '', ai: '' }, item(id).more)),
    swipe: (ids, right) => { call('swipe', ids, right); T.gone.push(...ids.split(',')); }, swipeUndo: () => { call('undo'); T.gone.pop(); }, swipeCommit: () => call('commit'), keep: id => call('keep', id), highlights: () => '[]', topics: () => JSON.stringify([{ id: 1, phrase: 'tidyverse', weight: 3 }]), sources: () => JSON.stringify((T.sources || []).filter(s => !s.removed)), removeSource: id => { call('remove', id); T.sources.find(s => s.id === id).removed = true; }, restoreSource: (id, on) => { call('restore', id, on); Object.assign(T.sources.find(s => s.id === id), { removed: false, enabled: on }); }, setSourceEnabled: (id, on) => call('enabled', id, on), star: (id, on) => { call('star', id, on); T.kept.find(x => x.id === id).star = on; }, unkeep: id => { call('unkeep', id); T.kept = T.kept.filter(x => x.id !== id); },
    recall: () => JSON.stringify(T.notes), recallAnswer: (id, right) => call('read again', id, right), recallDrop: id => call('drop', id), setStudy: (s, w) => call('study', s, w.replace(/\n/g, ',')), openUrl: u => call('browser', u),
    fetchUrl: u => call('page', u), pageResult: () => 'ok:' + T.page, cleanHtml: h => h, keepPage: (u, t, h) => { call('keepPage', u, t, h.length); return '900'; },
    searchStash: q => JSON.stringify(T.passages && T.passages.filter(x => x.text.includes(q)) || []), textZoom: () => 100, seen: ids => call('seen', ids), queryKinds: () => '[]'
  };
  const tell = (...a) => cardEvent(...a);
  if (!o.none) window.Cards = {
    loadProgress: () => S.file || '', saveProgress: x => { if (T.full) return false; S.file = x; return true; }, keepUnreadable: () => {}, keepPlace: x => { S.place = x; }, place: () => S.place || '', saveFile: () => {}, openFile: () => {}, share: () => {},
    feedIndex: () => later(() => T.feed ? tell('index', true, T.feed) : tell('index', false, 'GitHub could not be reached. Is the phone online?')), feedPack: x => later(() => { if (T.net[x]) T.disk[x] = T.net[x]; tell('pack', true, ''); }),
    feedKeep: x => { T.disk['index.json'] = x; return true; }, feedRead: x => T.disk[x] || '', inApp: x => T.app[x] || '', openIdea: (t, b) => { T.idea = [t, b]; return true; }
  };
  const every = window.setInterval; window.setInterval = (f, ms) => every(f, ms === 1000 && !o.slow ? 60 : ms); // four seconds on the screen are over at once
  let t = 0; const real = performance.now.bind(performance); performance.now = () => real() + (t += 1000); // and so is the wait after a change in the cards' screens
}
const texts = (k, more) => Array.from({ length: k }, (x, i) => Object.assign({ id: '' + (i + 1), title: 'Text ' + (i + 1), source: 'A blog', topic: '', kind: 'article', pub: Date.now() - 36e5 * i, mins: 5, why: 'Recent' }, i === 0 ? { more: { html: CODE, full: true } } : {}, more));
async function open(o = {}) {
  const p = await (await br.newContext({ viewport: { width: o.width || 390, height: o.height || 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })).newPage();
  p.setDefaultTimeout(8000); p.errors = []; p.on('pageerror', e => p.errors.push(String(e)));
  await p.addInitScript(bridge, Object.assign({ app, items: texts(12), page: '<html><head><title>Joining two tables</title></head><body><article>' + CODE.repeat(3) + '</article></body></html>' }, o)); await p.goto(url); await p.waitForSelector('#feedlist .empty', { state: 'attached' });
  /** What stands in the Feed, from its top: the function of a card (↺ when it came back), the title of a text. */
  p.feed = k => p.evaluate(k => [...document.querySelectorAll('#feedlist>.card')].slice(0, k).map(c => (c.querySelector('.pills')?.textContent.startsWith('↺') ? '↺ ' : '') + (c.querySelector('h3') || c.querySelector('p')).textContent), k);
  p.card = () => p.evaluate(() => { const s = document.querySelector('#cards'); return s.style.display === 'block' ? JSON.parse(sessionStorage.place || '{"at":{}}').at : null; }); p.inside = s => p.locator('#cards ' + s); p.back = () => p.evaluate(() => pageBack());
  p.of = id => p.evaluate(i => (JSON.parse(sessionStorage.file || '{"cards":{}}').cards)[i], id); p.calls = w => p.evaluate(w => T.calls.filter(x => x.startsWith(w)), w); p.top = () => p.evaluate(() => document.querySelector('main').scrollTop);
  p.tab = t => p.click('nav [data-t="' + t + '"]');
  p.swipe = (k, dx, list = '#feedlist') => p.evaluate(([k, dx, list]) => { const c = document.querySelectorAll(list + '>.card')[k], t = x => new Touch({ identifier: 1, target: c, clientX: x, clientY: 200 }), f = (n, x, up) => c.dispatchEvent(new TouchEvent(n, { touches: up ? [] : [t(x)], changedTouches: [t(x)], bubbles: true, cancelable: true })); f('touchstart', 200); f('touchmove', 200 + dx / 2); f('touchmove', 200 + dx); f('touchend', 200 + dx, true); }, [k, dx, list]);
  p.done = name => ok('no script errors ' + name, p.errors.length === 0 || console.log(p.errors)); return p;
}
const T1 = packs[0].map(c => c.topic), today = new Date(), day = (k = 0) => { const d = new Date(today); d.setDate(d.getDate() + k); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const wait = (p, f, a) => p.waitForFunction(f, a);

const parts = {
  /** One Feed: the next card of the subject, four texts, the next card, and so on; a tap opens the card, Next goes on, Back is the Feed again. */
  async feed() {
    const p = await open();
    is('the next card stands first, and another after every four texts', [T1[0], 'Text 1', 'Text 2', 'Text 3', 'Text 4', T1[1], 'Text 5', 'Text 6', 'Text 7', 'Text 8', T1[2], 'Text 9'], await p.feed(12));
    is('it says what it is, and that it was run', 'Tidyverse|' + packs[0][0].pack.title + '|✓ run in R', await p.evaluate(() => [...document.querySelectorAll('#feedlist .learn .meta')[0].children].map(e => e.textContent).join('|')));
    ok('it shows the code, why, and what the code gives, and asks nothing', await p.evaluate(() => { const r = document.querySelector('.learn>div:last-child').shadowRoot; return !!r.querySelector('.code') && !!r.querySelector('.why') && !!r.querySelector('table,img,.words') && !r.querySelector('button'); }));
    is('texts about the subject rise: Java is told its words', ['study Tidyverse tidyverse,dplyr'], await p.calls('study'));
    await wait(p, () => (JSON.parse(sessionStorage.file || '{"cards":{}}').cards)['tv-001']); is('a card that was on the screen for a while was read; nothing is counted', { read: day() }, await p.of('tv-001'));
    is('one that is further down was not', undefined, await p.of('tv-002'));
    await p.locator('.learn').first().click(); is('a tap opens the card over the Feed', ['read', 'tv-001', 'feed'], Object.values(await p.card()).slice(0, 3)); ok('and the phone’s Back is taken', await p.evaluate(() => T.back === true));
    await p.inside('#b-next').click(); await p.inside('#b-next').click(); is('Next goes on through the subject', 'tv-003', (await p.card()).id);
    await p.back(); is('Back is the Feed again', null, await p.card()); ok('at the same place', await p.top() === 0 && await p.evaluate(() => T.back === false));
    is('the card stays where it was; those further down are the next ones', [T1[0], 'Text 1', 'Text 2', 'Text 3', 'Text 4', T1[3]], (await p.feed(8)).filter(x => !x.startsWith('↺')).slice(0, 6));
    await p.reload(); await p.waitForSelector('.learn'); is('next time the Feed begins where reading stopped', T1[3], (await p.feed(1))[0]);
    await p.evaluate(() => { document.querySelector('main').scrollTop = 1e6; }); await wait(p, () => document.querySelectorAll('.learn').length > 6); ok('after the last text cards go on', (await p.feed()).slice(-3).every(x => !x.startsWith('Text')) && (await p.locator('#feedlist').textContent()).includes('That is every new text for now.'));
    p.done('in the Feed');
  },
  /** The same swipe for both. */
  async swipe() {
    const p = await open(); await p.swipe(0, 200); is('a card swiped right is kept and comes back tomorrow', [0, day(1), 'number'], [(await p.of('tv-001')).step, (await p.of('tv-001')).again, typeof (await p.of('tv-001')).kept]); is('it leaves the Feed, and the bar says so', ['Text 1', 'Kept. It comes back tomorrow.'], [(await p.feed(1))[0], await p.textContent('#swtext')]);
    await p.click('#swundo'); ok('Undo brings it back', (await p.feed(1))[0] === T1[0] && !(await p.of('tv-001') || {}).kept); is('and nothing of it goes to the texts', [], [...await p.calls('swipe'), ...await p.calls('undo')]);
    await p.swipe(0, -200); is('swiped left it is left out', [true, 'Skipped', 'Text 1'], [(await p.of('tv-001')).skip, await p.textContent('#swtext'), (await p.feed(1))[0]]);
    await p.swipe(0, 200); is('a text swiped right is kept as before', ['swipe 1 true'], await p.calls('swipe')); is('and the swipe of the card before it is not undone', true, (await p.of('tv-001')).skip);
    await p.reload(); await p.waitForSelector('.learn'); is('a skipped card does not come again', T1[1], (await p.feed(1))[0]); p.done('with swipes');
  },
  /** What was kept comes back to be read again, a card and a passage in turn, and moves on by itself. */
  async again() {
    const p = await open({ progress: { format: 1, study: 'Tidyverse', cards: { 'tv-003': { read: day(-2), kept: 5, step: 0, again: day() }, 'tv-004': { read: day(-2), kept: 6, step: 1, again: day(-1) }, 'tv-005': { kept: 7, step: 0, again: day(3) } } }, notes: [{ id: '7', title: 'A kept text', source: 'A blog', link: 'https://example.org/k', front: 'What does it mean?', back: 'That it is so.' }, { id: '8', title: 'Another one', source: 'A blog', link: '', front: '', back: 'A passage you marked.' }], items: texts(30) });
    is('every second place is for what comes back: the longest waiting card, then a passage', [T1[0], '↺ ' + T1[3], T1[1], '↺ What does it mean?'], (await p.feed()).filter(x => !x.startsWith('Text')));
    ok('a passage shows its question with the answer; nothing is asked', await p.evaluate(() => { const c = [...document.querySelectorAll('#feedlist>.card')].find(x => x.textContent.includes('What does it mean?')); return c.textContent.includes('That it is so.') && [...c.querySelectorAll('button')].map(b => b.textContent).join() === 'Not useful'; }));
    is('it was not read yet', [], await p.calls('read again')); await p.locator('.card', { hasText: 'That it is so.' }).scrollIntoViewIfNeeded(); await wait(p, () => T.calls.includes('read again 7 true')); ok('read, it comes back later', true);
    await p.locator('.learn', { hasText: 'you kept this' }).first().click(); is('a tap on a card that came back goes through those that came back', ['tv-004', 'back', ['tv-004', 'tv-003']], [(await p.card()).id, (await p.card()).from, (await p.card()).ids]);
    is('and it waits longer now', [2, day(7)], [(await p.of('tv-004')).step, (await p.of('tv-004')).again]); await p.inside('#b-next').click(); await p.inside('#b-next').click(); is('after the last one the Feed is there again', null, await p.card()); ok('reading in the subject goes on where it was', await p.evaluate(() => (JSON.parse(sessionStorage.file).place || {}).Tidyverse !== 'tv-003'));
    p.done('with what comes back');
  },
  /** A text shows the cards of its functions, a card shows the text behind it, and one Back leads out of all of it. */
  async links() {
    const p = await open(); await p.click('text=Text 1'); await p.waitForSelector('.card.open .lrow'); const rows = await p.locator('.card.open .lrow').allTextContents();
    ok('under a text stand the cards of the functions it names', ['left_join', 'pivot_longer'].every(f => rows.some(r => r.startsWith(f)))); ok('and the function that no card has', rows[rows.length - 1].startsWith('No card yet: nest_join()'));
    await p.locator('.card.open .lrow').first().click(); const first = await p.card(); is('a tap opens the card, and Next goes through the cards of the text', ['text', rows.length - 1], [first.from, first.ids.length]); await p.inside('#b-back').click(); ok('Back is the text, still open', await p.card() === null && await p.locator('.card.open').count() === 1);
    await p.locator('.card.open .lrow').last().click(); is('new cards can be asked for, with the function filled in', 'nest_join()', await p.inside('#topic').inputValue()); await p.inside('#b-send').click(); is('the request names the text', ['nest_join()', 'From the text: Text 1\nhttps://example.org/1'], await p.evaluate(() => T.idea)); await p.back(); is('Back is the text again', null, await p.card());
    await p.tab('feed'); await p.locator('.learn').first().click(); const id = (await p.card()).id; await p.inside('#b-text').scrollIntoViewIfNeeded(); const y = await p.inside('#app').evaluate(e => e.scrollTop); await p.inside('#b-text').click(); await p.waitForSelector('#pgbody pre'); is('a card opens the text behind it, inside the app', ['page ' + DOC], await p.calls('page')); is('the card is not over it', null, await p.card());
    await p.waitForSelector('#pgbody .lrow'); await p.locator('#pgbody').evaluate(e => { e.scrollTop = 1e6; }); const z = await p.locator('#pgbody').evaluate(e => e.scrollTop); await p.locator('#pgbody .lrow').first().click(); is('that text has its cards too', 'text', (await p.card()).from);
    await p.back(); ok('Back is the text, at the same place', await p.isVisible('#pgbody pre') && Math.abs(await p.locator('#pgbody').evaluate(e => e.scrollTop) - z) < 2); await p.back(); is('Back is the card, at the same place', [id, y], [(await p.card()).id, await p.inside('#app').evaluate(e => e.scrollTop)]); await p.back(); ok('Back is the Feed', await p.card() === null && !await p.isVisible('#pg') && await p.evaluate(() => T.back === false));
    is('the last Back leaves the app', false, await p.back()); p.done('from texts to cards and back');
  },
  /** When cards were read, the text behind them comes into the Feed: once, until it is opened or swiped away. */
  async behind() {
    const seen = { format: 1, study: 'Tidyverse', cards: { 'tv-001': { read: day(-1) }, 'tv-002': { read: day() } } }; let p = await open({ progress: seen });
    is('it comes after two texts', [T1[2], 'Text 1', 'Text 2', '↺ Joining two tables', 'Text 3', 'Text 4', T1[3]], await p.feed(7)); ok('and says behind which cards it is', (await p.locator('.card', { hasText: 'Joining two tables' }).textContent()).includes('behind cards you read: ' + T1[1].slice(0, 5)) || (await p.locator('.card', { hasText: 'Joining two tables' }).textContent()).includes(T1[0]));
    await p.click('text=Joining two tables'); await p.waitForSelector('#pgbody pre'); await p.back(); await p.reload(); await p.waitForSelector('.learn'); is('opened, it does not come again', [], (await p.feed(8)).filter(x => x.startsWith('↺')));
    p.done('with the text behind the cards'); p = await open({ progress: seen }); await p.swipe(3, 200); await p.click('#swundo'); is('swiped by mistake it is there again, and was not kept', ['↺ Joining two tables', []], [(await p.feed(4))[3], await p.calls('keepPage')]); await p.swipe(3, 200); await p.swipe(3, 200); is('swiped right it is in the Stash', ['keepPage ' + DOC + ' Joining two tables 0'], await p.calls('keepPage'));
    p = await open({ progress: Object.assign({}, seen, { cards: { 'tv-001': { read: day() } } }) }); is('one card read of three is not enough', [], (await p.feed(8)).filter(x => x.startsWith('↺')));
  },
  /** The star in the Stash, for a text and a card alike: the same swipe sets it and takes it off. */
  async star() {
    const now = Date.now(), text = (id, title, k) => ({ id, title, source: 'A blog', pub: now, mins: 3, kind: 'article', topic: 'tidyverse', topics: ['tidyverse'], keptAt: now - k }), p = await open({ progress: { format: 1, study: 'Tidyverse', cards: { 'tv-002': { read: day(), kept: now - 5000, step: 0, again: day(1) } } }, kept: [text('51', 'The newest text', 1000), text('52', 'An old text', 60000)] });
    const heads = () => p.locator('#keptlist h3').allTextContents(), chips = () => p.locator('#chips .chip').allTextContents(), stars = () => p.evaluate(() => [...document.querySelectorAll('#keptlist>.card')].map(c => !!c.querySelector('.star'))), sw = (k, dx) => p.swipe(k, dx, '#keptlist');
    await p.tab('kept'); is('a line says once how to set a star', 'Swipe right to star what matters most', await p.textContent('#swtext')); ok('and no other star is in the Stash', !(await p.locator('#keptlist').textContent()).includes('★')); is('without a star there is no filter for it', ['Notes', 'All', 'tidyverse (3)'], await chips());
    await sw(2, 200); is('a text swiped right has a star, and stays where it is', [['The newest text', T1[1], 'An old text'], [false, false, true], 'Starred. It stands first in your Stash.'], [await heads(), await stars(), await p.textContent('#swtext')]); is('the filter is there now', ['Notes', 'All', '★ Starred (1)', 'tidyverse (3)'], await chips());
    await p.click('#swundo'); is('Undo takes it off', [['star 52 true', 'star 52 false'], [false, false, false]], [await p.calls('star'), await stars()]); is('and the line does not come again', false, await p.isVisible('#swbar')); await sw(2, 200); await sw(1, 200); is('a card has one too', true, (await p.of('tv-002')).star);
    await p.tab('feed'); await p.tab('kept'); is('next time the starred ones stand first, the last one kept before the others', [T1[1], 'An old text', 'The newest text'], await heads()); await sw(0, -200); is('a swipe to the left does nothing', [3, true], [(await heads()).length, (await p.of('tv-002')).star]);
    await p.click('#chips >> text=Starred'); is('the filter shows only them', [T1[1], 'An old text'], await heads()); await sw(0, 200); is('the same swipe takes the star off', [undefined, 'The star is off', 2], [(await p.of('tv-002')).star, await p.textContent('#swtext'), (await heads()).length]);
    await p.locator('#keptlist h3', { hasText: 'An old text' }).click(); await p.click('#keptlist .card.open >> text=✓ Kept'); is('what is let go loses its star', [['unkeep 52'], [false, false]], [await p.calls('unkeep'), await stars()]); await p.tab('feed'); await p.tab('kept'); is('and without a star all is shown again', [['The newest text', T1[1]], ['Notes', 'All', 'tidyverse (2)']], [await heads(), await chips()]);
    is('nothing of it is a swipe of the Feed', [], await p.calls('swipe')); p.done('with stars');
  },
  /** Every source can be removed, also one that came with the app. */
  async sources() {
    const src = (id, more) => Object.assign({ id, url: 'https://example.org/' + id, name: 'Source ' + id, topic: '', custom: false, enabled: true, lastOk: Date.now(), error: '', count: 5, kind: 'rss', query: '', stats: '', mute: false, keptAll: 0 }, more);
    const p = await open({ sources: [src('1'), src('2', { custom: true }), src('3', { kind: 'arxiv', query: 'x' }), src('4', { enabled: false }), src('5', { kind: 'path' })] }), names = () => p.locator('#srclist .sname').allTextContents();
    await p.tab('sources'); is('no source shows a button', 0, await p.locator('#srclist .btn').count()); for (const k of [1, 2, 3, 4, 5]) { await p.click('text=Source ' + k); is('a tap on the name of source ' + k + ' shows Remove', 1, await p.locator('#srclist .btn').count()); await p.click('text=Source ' + k); } is('and a second one hides it', 0, await p.locator('#srclist .btn').count());
    await p.click('text=Source 1'); await p.click('#srclist >> text="Remove"'); is('removed, it leaves the list', ['Source 2', 'Source 3', 'Source 4', 'Source 5'], await names()); is('and the bar says what stays', 'Removed. What you kept from it stays.', await p.textContent('#swtext'));
    await p.click('#swundo'); is('Undo brings it back', ['remove 1', 'restore 1 true', 5], [...await p.calls('remove'), ...await p.calls('restore'), (await names()).length]); await p.click('text=Source 4'); await p.click('#srclist >> text="Remove"'); await p.click('#swundo'); is('one that was paused comes back paused', 'restore 4 false', (await p.calls('restore')).pop());
    await p.click('text=Source 5'); await p.click('#srclist >> text="Remove"'); is('a learning path goes at once, with no Undo', [4, false], [(await names()).length, await p.isVisible('#swbar')]); await p.click('text=Source 2'); await p.click('#srclist >> text="Remove"'); await p.tab('feed'); is('it is gone from the filter of the Feed too', 0, await p.evaluate(() => { buildPanel(); return [...document.querySelectorAll('option')].filter(o => o.textContent === 'Source 2').length; })); p.done('in Sources');
  },
  /** A source that was added but does not answer yet is added: the field is empty again and the note stands under it. */
  async adding() {
    const p = await open(), add = async (typed, says) => { await p.evaluate(s => { T.says = s; Android.addSource = u => { T.calls.push('add ' + u); return ''; }; Android.addStatus = () => 'done:' + T.says; }, says); await p.fill('#url', typed); await p.click('#add'); await wait(p, () => !document.querySelector('#add').disabled); return [await p.inputValue('#url'), await p.textContent('#msg')]; };
    await p.tab('sources'); is('added: nothing more to say', ['', ''], await add('youtube.com/@guyinacube', ''));
    is('added while YouTube is away: the note, without its sign', ['', 'Added. Later.'], await add('youtube.com/@guyinacube', '+Added. Later.')); is('not added: what was typed stays', ['example.org', 'No feed found'], await add('example.org', 'No feed found')); p.done('while adding');
  },
  /** The Stash and the search hold both; Topics says what is studied. */
  async stash() {
    const now = Date.now(), p = await open({ progress: { format: 1, study: 'Tidyverse', cards: { 'tv-002': { read: day(), kept: now - 5000, step: 0, again: day(1) }, 'sql-001': { read: day(), kept: now - 90000, step: 0, again: day(1) } } }, kept: [{ id: '51', title: 'The newest text', source: 'A blog', pub: now, mins: 3, kind: 'article', topics: ['tidyverse'], keptAt: now - 1000 }, { id: '52', title: 'An old text', source: 'A blog', pub: now, mins: 3, kind: 'article', topics: [], keptAt: now - 60000 }], passages: [{ n: 1, id: '51', kind: 'text', text: 'We join two tables here.', title: 'The newest text', link: '', source: 'A blog' }] });
    await p.tab('kept'); is('kept cards and texts stand together, the last one kept first', ['The newest text', T1[1], 'An old text', sql[0].topic], await p.locator('#keptlist h3').allTextContents()); is('the subject of a card is one of the topics', ['Notes', 'All', 'SQL (1)', 'tidyverse (2)'], await p.locator('#chips .chip').allTextContents());
    await p.click('text=tidyverse (2)'); is('and filters both', ['The newest text', T1[1]], await p.locator('#keptlist h3').allTextContents()); await p.click('#chips >> text=All'); await p.locator('#keptlist .card').nth(1).click(); is('a kept card opens', ['tv-002', 'stash', ['tv-002', 'sql-001']], [(await p.card()).id, (await p.card()).from, (await p.card()).ids]);
    await p.inside('#b-keep').click(); await p.back(); is('let go there, it is no longer in the Stash', ['The newest text', 'An old text', sql[0].topic], await p.locator('#keptlist h3').allTextContents());
    await p.fill('#ask', 'join'); await p.waitForSelector('#askres .label'); const label = await p.locator('#askres .label').allTextContents(); ok('one search finds cards first, then passages', / cards$/.test(label[0]) && label[1] === '1 passage from your Stash'); is('three of the cards at first', 3, await p.locator('#askres h3').count()); await p.click('#askres >> text=/^All \\d+ cards$/'); is('and all at a tap', parseInt(label[0]), await p.locator('#askres h3').count());
    await p.locator('#askres .card').first().click(); is('a card that was found opens', 'stash', (await p.card()).from); await p.back(); ok('and Back is the search', await p.inputValue('#ask') === 'join' && await p.locator('#askres h3').count() === parseInt(label[0]));
    await p.tab('topics'); is('Topics says what is studied', ['Tidyverse'], await p.locator('#study .main').allTextContents()); await p.click('#study >> text="SQL"'); is('another subject is one tap', [['SQL'], 'study SQL SQL,window function'], [await p.locator('#study .main').allTextContents(), (await p.calls('study')).pop()]); await p.tab('feed'); is('then its cards come in the Feed', sql[1].topic, (await p.feed(1))[0]);
    await p.tab('topics'); await p.click('text=All cards'); ok('all cards have their own screens, with questions only when asked for', (await p.inside('#app').textContent()).includes('Ask me') && (await p.card()).view === 'home'); await p.inside('[data-study="Tidyverse"]').click(); await p.back(); is('a subject chosen there is chosen here', ['Tidyverse'], await p.locator('#study .main').allTextContents()); p.done('in the Stash, the search and Topics');
  },
  /** The header does not press: it says when something loads, and names a source that fails only where something can be done about it. */
  async quiet() {
    const p = await open(), says = () => p.textContent('#stat'); is('the header has no number of what waits', '', await says());
    await p.evaluate(() => { T.failed = 2; show('sources'); }); is('a source that fails is named in Sources, at once', '2 sources with an error', await says());
    await p.evaluate(() => show('feed')); is('and not over the Feed', '', await says()); await p.evaluate(() => { T.failed = 1; show('sources'); }); is('one is one', '1 source with an error', await says());
    await p.evaluate(() => { show('feed'); T.busy = true; status(); }); is('while it loads it says so', 'Refreshing...', await says());
    await p.evaluate(() => { T.busy = false; status(); }); const covered = () => p.evaluate(() => ['header', 'main', 'nav'].map(s => document.querySelector(s).inert)); await p.locator('.learn').first().click();
    is('what a card covers is out of reach for a screen reader too', [true, true, true], await covered()); await p.back(); is('and back when it is closed', [false, false, false], await covered()); p.done('with the header');
  },
  /** Filters: cards stand among all texts, also among the short ones, and can be had alone. */
  async filter() {
    const p = await open({ slow: true }); await p.click('#fm5'); is('with a time filter cards stay', T1[0], (await p.feed(1))[0]); await p.click('#fm5'); await p.click('#fmore'); await p.click('#fopts >> text="Videos"'); is('with a filter for texts there are none', 0, await p.locator('.learn').count()); await p.click('#fopts >> text="Cards"'); await wait(p, () => document.querySelectorAll('.learn').length > 2); is('cards alone, in their order', T1.slice(0, 3), await p.feed(3)); is('and no text', 0, await p.locator('#feedlist .card:not(.learn)').count());
    await p.fill('#fq', 'pivot'); await wait(p, () => [...document.querySelectorAll('.learn h3')].every(h => h.textContent.includes('pivot')) && document.querySelector('.learn')); ok('words find cards here too', true); await p.fill('#fq', 'nothing like this'); await wait(p, () => document.querySelector('#feedlist').textContent.includes('No card matches.')); ok('or say that there is none', true); p.done('with filters');
  },
  /** Texts that come while the Feed is read, cards that come from GitHub, a change of the theme, and a phone that closes the app. */
  async change() {
    let p = await open(); await wait(p, () => sessionStorage.file); const before = await p.feed(3); await p.evaluate(() => { T.busy = true; status(); T.items = [Object.assign({}, T.items[0], { id: '99', title: 'Brand new' })].concat(T.items); T.busy = false; status(); }); const after = await p.feed(9);
    ok('new texts come in below the screen; the card that is being read stays', after[0] === before[0] && after[0] === T1[0] && after.includes('Brand new') && await p.top() === 0); is('each text stands there once', after.length, new Set(after).size);
    await p.evaluate(() => { $('refresh').click(); status(); T.busy = false; status(); }); is('after Refresh the Feed is drawn from its top', [T1[1], 'Brand new'], (await p.feed(2)));
    await p.locator('.learn').first().click(); await p.evaluate(() => { T.busy = true; status(); T.busy = false; T.items.length = 1; status(); }); is('nothing is drawn under a card that is open', 'read', (await p.card()).view); await p.evaluate(() => setTheme(true)); ok('the theme changes under it', await p.inside('.page').evaluate(e => getComputedStyle(e).backgroundColor) === 'rgb(27, 42, 65)');
    await p.reload(); await p.waitForSelector('#cards .page h2'); is('a phone that closed the app gives the card back', ['tv-002', true], [(await p.card()).id, await p.evaluate(() => T.back)]); ok('in full size', await p.inside('.code').evaluate(e => e.clientWidth > 300 && parseFloat(getComputedStyle(e).fontSize) > 11)); await p.back(); ok('and Back is the Feed', await p.card() === null && (await p.feed(1)).length === 1); p.done('with changes');
    const fresh = ['tidyverse-2.json'], all = list.concat(fresh.map(file => ({ file, subject: 'Tidyverse', sha256: 'd'.repeat(64) }))); p = await open({ feed: index(all), net: Object.fromEntries(fresh.map(f => [f, read(f)])) }); await p.waitForSelector('#newcards .lrow'); const k = readPack(read(fresh[0])).length; is('new cards are one line above the Feed', k + ' new cards arrived: Tidyverse ›', await p.textContent('#newcards'));
    await p.click('#newcards .lrow'); is('a tap reads them', [readPack(read(fresh[0]))[0].id, k], [(await p.card()).id, (await p.card()).ids.length]); await p.back(); ok('then the line is gone', await p.textContent('#newcards') === ''); p.done('with new cards');
    p = await open({ full: true }); await p.swipe(0, 200); ok('a full phone is told in words, and nothing is locked', (await p.textContent('#swtext')).startsWith('Not saved.') || (await p.textContent('#swtext')).startsWith('Kept')); await p.tab('kept'); ok('the page still answers', await p.isVisible('#keptlist')); p.done('on a full phone');
    p = await open({ none: true }); is('without cards the reader is as it was', ['Text 1', 'Text 2'], await p.feed(2)); await p.tab('topics'); ok('and does not speak of them', !await p.isVisible('#study')); await p.tab('kept'); await p.fill('#ask', 'join'); await wait(p, () => document.querySelector('#askres').textContent.includes('Nothing in your Stash')); p.done('without cards');
  },
  /** On a narrow phone with large text nothing goes sideways, in both themes. */
  async fits() {
    for (const dark of [false, true]) for (const zoom of [100, 150]) {
      const p = await open({ width: 360, height: 640, dark, progress: { format: 1, study: 'Tidyverse', cards: { 'tv-003': { kept: 5, step: 0, again: day() }, 'tv-001': { read: day(-1) }, 'tv-002': { read: day(-1) } } } }), wide = () => p.evaluate(() => { const m = document.querySelector('main'); return m.scrollWidth > m.clientWidth || [...document.querySelectorAll('.card,.lrow,.panel,.btn')].some(e => e.getBoundingClientRect().right > innerWidth + 1); });
      if (zoom !== 100) await p.addStyleTag({ content: 'html{-webkit-text-size-adjust:' + zoom + '%;text-size-adjust:' + zoom + '%}' }); const say = zoom + '%' + (dark ? ', dark' : ''); await p.waitForTimeout(100);
      ok('the Feed fits, ' + say, !await wide()); await p.click('text=Text 1'); await p.waitForSelector('.lrow'); ok('a text with its cards fits, ' + say, !await wide()); await p.tab('topics'); ok('Topics fits, ' + say, !await wide()); await p.tab('kept'); await p.fill('#ask', 'join'); await p.waitForSelector('#askres h3'); ok('the search fits, ' + say, !await wide()); p.done('at ' + say); if (process.env.SHOTS) { await p.tab('feed'); await p.screenshot({ path: path.join(process.env.SHOTS, 'fit-' + zoom + (dark ? '-dark' : '') + '.png') }); } await p.context().close();
    }
  }
};
/** The page behind an address of its own, and a browser. */
async function start() {
  const types = { html: 'text/html', js: 'text/javascript' }, server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': (types[path.extname(f).slice(1)] || 'text/plain') + '; charset=utf-8' }); r.end(fs.readFileSync(f)); });
  await new Promise(f => server.listen(0, '127.0.0.1', f)); url = 'http://127.0.0.1:' + server.address().port + '/index.html'; br = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  return () => { server.close(); return br.close(); };
}
if (require.main !== module) module.exports = { open, start, read }; else (async () => {
  const stop = await start();
  const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(parts); let bad = 0;
  await Promise.all(names.map(async x => { try { await parts[x](); } catch (e) { bad++; console.log('FAIL page, ' + x + ': ' + (e.message || e).split('\n').slice(0, 14).join('\n')); } }));
  await stop(); console.log('page: ' + n + ' passed' + (bad ? ', ' + bad + ' parts failed' : '')); process.exit(bad ? 1 : 0);
})();
