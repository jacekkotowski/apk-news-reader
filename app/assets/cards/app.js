// The learning cards: all of them, what was read, their own screens, and what the reader shows of them (a card in the Feed, the cards of a text).
// Everything shown comes from the packs, whose tables and pictures were made by running the code. The screens are home, a topic, a card to read, a
// question, its answer, a code to write, look up, new idea and more. A screen is drawn from `at` and `set` alone; Java keeps both, so a call or a full
// memory does not lose the place. Reading comes first and counts nothing; questions come only when they are asked for.
// root: where the screens are drawn, a part of the reader's page that is closed off from its styles, or the page of the tests. A: what Java offers
// (CardBridge.java). H: what the reader offers: close() takes the screens away, page(url) shows a text, study() says that another subject is studied,
// news(cards) that new cards have come, tell(text) says something while the screens are away. What it gives the reader is at the end.
window.CardScreens = function (root, A, H) {
  H = H || {}; const L = window.Logic, el = id => root.getElementById(id), body = root.body || root;
  /** The style of the cards for a part of a page. */
  const dress = r => { const s = document.createElement('style'); s.textContent = window.CARD_CSS; r.append(s); };
  dress(root.head || root); body.append(Object.assign(document.createElement('div'), { className: 'page', innerHTML: '<main id="app"></main><footer id="dock" hidden></footer><div id="live" role="status" class="gone"></div><dialog id="dlg"></dialog>' }));
  const app = el('app'), dock = el('dock'), dlg = el('dlg');
  const SIZE = 5, DOUBLE = 400; // cards in one set; ms after a change in which a tap is the end of a double tap
  let cards = [], guides = new Map(), ideas = new Map(), trail = [], texts = {}, askable = [], files = [], whole = false, progress = L.empty(), broken = false, waiting = null, arrived = [], checking = false, ready = 0, tapped = false;
  let at = { view: 'home' }, set = null, draft = ['', ''], words = '', top = 0; // set: { ids, done: how many are answered, missed: ids, study: its subject, pack: its topic, if it came from one }

  const today = () => L.day(new Date()), byId = id => cards.find(c => c.id === id), many = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  /** A text of a card: names of functions, and the names given, look like code; a sum is not broken at the end of a line. */
  const say = (s, names) => String(s).replace(/(\d) ([-+=/x]) (?=\d)/g, '$1\u00a0$2\u2060\u00a0').split(/([\w.]*\w(?:\(\))?)/).map((x, i) => i % 2 && (/\)$/.test(x) || names && names.includes(x)) ? '<code>' + esc(x) + '</code>' : esc(x)).join('');
  /** The question; a column that the code makes looks like code in it. */
  const asked = c => say(c.ask, (c.steps[c.steps.length - 1].cols || []).filter(x => !c.data.some(d => d.cols.includes(x))));
  const on = (id, f) => { if (el(id)) el(id).onclick = f; };
  /** What can be studied, in the order of the packs, and what is studied now: the subject chosen last. Cards of another one never come by themselves. */
  const subjects = () => whole ? L.subjects(cards) : [...new Set(files.map(f => f.subject).filter(Boolean))], study = () => { const all = subjects(); return all.includes(progress.study) ? progress.study : all[0]; };
  const mine = () => cards.filter(c => c.subject === study()), inPack = id => cards.filter(c => c.pack.id === id);
  const who = c => ({ SQL: 'DuckDB', DAX: 'DAX', M: 'Power Query' }[c.lang] || 'R'); // who ran the code
  function save(p) {
    const ok = A.saveProgress(JSON.stringify(p));
    if (ok) progress = p; else message('Not saved', 'The phone could not save your progress. Is its storage full?');
    return ok;
  }
  function message(title, text, yes, onYes) {
    if (H.tell && !app.clientWidth) return H.tell(title + '. ' + text); // the screens are away: a dialog would lock the page unseen
    dlg.innerHTML = '<h2>' + esc(title) + '</h2><p>' + esc(text) + '</p>' + (yes ? '<button class="main" id="d-yes">' + esc(yes) + '</button>' : '') + '<button id="d-no">' + (yes ? 'Cancel' : 'OK') + '</button>';
    on('d-yes', () => { dlg.close(); onYes(); }); on('d-no', () => dlg.close());
    ready = performance.now() + DOUBLE; if (!dlg.open) dlg.showModal();
  }
  // The buttons at the bottom change under the finger: the second tap of a double tap must not choose an answer or skip one.
  for (const x of [dock, dlg]) x.addEventListener('click', e => { if (performance.now() < ready) { e.stopPropagation(); e.preventDefault(); } }, true);

  // Pieces.
  const keep = () => A.keepPlace(JSON.stringify({ at, set, draft, words, top, trail }));
  const go = (view, more) => { at = Object.assign({ view }, more); draw(); };
  const draw = () => { views[at.view](); ready = performance.now() + DOUBLE; keep(); };
  function screen(html, foot) { all(); app.innerHTML = '<div>' + html + '</div>'; dock.innerHTML = foot ? '<div>' + foot + '</div>' : ''; dock.hidden = !foot; app.scrollTop = 0; on('b-back', () => back() || H.close && H.close()); fit(); }
  const bar = (to, middle, right) => '<div class="bar"><button class="link" id="b-back">‹ ' + to + '</button><span class="dim">' + (middle || '') + '</span><span>' + (right || '') + '</span></div>';
  const main = (id, text) => '<button class="main" id="' + id + '">' + esc(text) + '</button>';
  const item = (attr, title, text) => '<button class="item" ' + attr + '><b>' + esc(title) + '</b>' + (text ? '<span>' + esc(text) + '</span>' : '') + '</button>';
  const paint = (l, c) => L.tokens(l, c.lang).map(k => k.t ? '<span class="' + k.t + '">' + esc(k.s) + '</span>' : esc(k.s)).join('') || ' ';
  /** Code to read, after the code that is given with it; lines that are not in the other code are marked. */
  const given = c => (c.given || []).map(l => '<div class="given">' + esc(l) + '</div>').join('');
  function code(c, lines, other) { const m = other ? L.changed(lines, other) : []; return '<div class="code">' + given(c) + lines.map((l, i) => '<div' + (m[i] ? ' class="new"' : '') + '>' + paint(l, c) + '</div>').join('') + '</div>'; }
  /** What the code gave: a table, a picture (with what R warned of) or a few words. */
  const warns = t => t.says ? '<p class="says">R warns: ' + esc(t.says) + '</p>' : '';
  const result = (t, old, was) => (t.svg ? '<figure class="pic">' + picture(t.svg) + '</figure>' : t.words ? '<p class="words">' + esc(t.words) + '</p>' : table(t, '', old, was)) + warns(t);
  const there = t => !!(t.cols || t.svg || t.words), night = () => document.documentElement.dataset.theme === 'dark';
  /** A chart as R drew it. In the dark theme its greys are turned round, from the colour of the card to the colour of the text; colours stay. */
  const picture = svg => '<img alt="The chart" src="data:image/svg+xml,' + encodeURIComponent(night() ? svg.replace(/#([0-9A-Fa-f]{2})\1\1/g, (x, v) => { const k = parseInt(v, 16) / 255; return 'rgb(' + [[36, 238], [54, 242], [79, 247]].map(([a, b]) => Math.round(a * k + b * (1 - k))) + ')'; }) : svg) + '">';
  /** A table and its number of rows; columns that are not among the old ones are marked. */
  function table(t, head, old, was) {
    const n = L.rows(t);
    return '<figure><figcaption>' + head + many(n, 'row') + (was !== undefined && was !== n ? ', was ' + was : '') + (t.groups.length ? ', grouped by ' + esc(t.groups.join(', ')) : '') + '</figcaption>' + grid(t, look(t, old)) + '</figure>';
  }
  const look = (t, old) => (i, v) => ' class="' + (t.num[i] ? 'r' : '') + (old && !old.includes(t.cols[i]) ? ' made' : '') + (/^(NA|NULL|blank)$/.test(v) ? ' na' : '') + '"';
  const grid = (t, cls) => '<div class="box"><table><tr>' + t.cols.map((c, i) => '<th' + cls(i) + '>' + esc(c) + '</th>').join('') + '</tr>' + t.rows.map((r, k) => '<tr' + (k < L.rows(t) ? '' : ' class="total"') + '>' + r.map((v, i) => '<td' + cls(i, v) + '>' + esc(v) + '</td>').join('') + '</tr>').join('') + '</table></div>';
  /** A report of DAX is worked out anew, not from the table before: only the card's own measure is marked in it, and rows are compared only between two looks at the same table. */
  const old = (c, t, before) => c.lang === 'DAX' && t.cols ? t.cols.filter(x => x !== (c.code[0].match(/^(.+?)\s*=/) || [])[1]) : before;
  const report = c => c.lang === 'DAX', input = d => table(d, '<b>' + esc(d.name) + '</b> '), model = c => (c.model || []).map(x => '<p class="model">' + esc(x) + '</p>').join('');
  /** A small table to compare with the one beside it; columns that are not among the old ones are marked. The number of rows is left out when the table is narrower than it. */
  const small = (t, name, old) => t.words ? '<figure><figcaption><b>' + esc(name) + '</b></figcaption><p class="words">' + esc(t.words) + '</p></figure>' : '<figure><figcaption><b>' + esc(name) + '</b> <i>' + many(L.rows(t), 'row') + '</i></figcaption>' + grid(t, look(t, old)) + (t.groups.length ? '<span class="made">grouped by ' + esc(t.groups.join(', ')) + '</span>' : '') + '</figure>';
  /** The width of one character of code at 1 px, the phone's text size included; the size at which the longest of these lines fills the width, up to 18 px; and tables that are too wide made smaller. */
  const em = box => { const p = document.createElement('span'); p.className = 'probe'; p.textContent = '0'.repeat(50); box.append(p); const w = p.getBoundingClientRect().width / 500; p.remove(); return w; };
  const size = (wide, lines, em) => Math.min(18, Math.floor(wide / Math.max(...[].concat(...lines).map(l => l.length)) / em * 10) / 10) + 'px';
  const shrink = (box, base, least) => box.querySelectorAll('table').forEach(t => { t.style.fontSize = ''; const k = t.parentNode.clientWidth / t.offsetWidth; if (k < 1) t.style.fontSize = Math.max(least, Math.floor(base * 10 * k) / 10) + 'px'; });
  /** Code as large as fits. A table becomes smaller only when it is too wide: down to 12 px, and on a phone with larger text further, to what is 15 px there. */
  function fit() {
    const c = at.id && byId(at.id); let least = 12;
    if (c && app.querySelector('.code')) {
      const e = em(app), w = c.write; least = Math.min(12, 9 / e);
      app.style.setProperty('--code', size(app.firstChild.clientWidth - 20, at.view === 'write' ? [c.given || []].concat(...w.tries.map(t => L.written(w, t.built.concat(t.line), t.ok && !t.done))) : [c.code, c.given || []].concat(c.whatif.concat(c.wrong).map(x => x.code)), e));
      const b = dock.querySelector('.line'); if (b) dock.style.setProperty('--line', size(b.clientWidth - 20, w.lines.map(l => l.code), e));
    }
    // The tables beside each other are 15 px; larger when there is room for it on the screen and beside each other.
    const pair = app.querySelector('.pair'), rows = () => new Set([...pair.children].map(e => e.offsetTop)).size; let base = 17;
    if (pair) { pair.style.fontSize = ''; const n = rows(); for (base = 18; base > 15; base--) { pair.style.fontSize = base + 'px'; if (rows() === n && app.scrollHeight <= app.clientHeight) break; pair.style.fontSize = ''; } }
    shrink(app, base, least);
  }
  addEventListener('resize', () => { if (app.clientWidth) fit(); });

  /** One circle for each card: empty when new, half full on its way, full when it is known well. */
  const circle = (c, text) => '<i class="' + L.level(progress.cards[c.id]) + '">' + (text || '') + '</i>';
  const topic = p => { const seen = p.cards.filter(c => L.level(progress.cards[c.id])).length; return '<button class="item" data-pack="' + esc(p.id) + '"><b>' + esc(p.title) + '</b><span>' + esc(p.about) + '</span><span class="dots" aria-hidden="true">' + p.cards.map(c => circle(c)).join('') + '</span><span class="gone">' + seen + ' of ' + many(p.cards.length, 'card') + ' read</span></button>'; };
  function home() {
    take();
    const now = study(), here = L.bookmark(mine(), progress);
    screen((H.close ? bar('Topics') : '') + '<h1>Learning cards</h1>' + (broken ? '<div class="say wrong"><b class="top">Your progress file could not be read.</b>It was kept as cards-progress-unreadable.json. You can restore a backup under More.</div>' : '') +
      (arrived.length ? '<div class="say right" id="new"><b>' + esc(L.news(arrived.length, [...new Set(arrived)])) + '</b></div>' : '') +
      '<div class="study" role="group" aria-label="Study today">' + subjects().map(s => '<button data-study="' + esc(s) + '" aria-pressed="' + (s === now) + '">' + esc(s) + '</button>').join('') + '</div>' +
      '<div class="three"><button id="b-find">Look up</button><button id="b-learn">Ask me</button><button id="b-more">More</button></div>' + L.chapters(cards, now).map(topic).join(''),
      here ? main('b-read', (progress.place || {})[now] === here.id ? 'Read on: ' + here.pack.title : 'Read ' + now) : '');
    on('b-read', () => go('read', { id: here.id, from: 'home' })); on('b-learn', () => ask()); on('b-find', () => { top = 0; go('find'); }); on('b-more', () => go('more'));
    app.querySelectorAll('[data-study]').forEach(b => b.onclick = () => choose(b.dataset.study));
    app.querySelectorAll('[data-pack]').forEach(b => b.onclick = () => { top = 0; go('pack', { pack: b.dataset.pack }); });
  }
  /** Another subject is studied from now on. */
  function choose(s) { if (!save(Object.assign({}, progress, { study: s }))) return; arrived = []; if (at.view === 'home') draw(); if (H.study) H.study(); }
  /** One topic: its rules in short, and its cards, each under the name of its function. */
  function pack() {
    const list = inPack(at.pack), p = list[0] && list[0].pack; if (!p) return go('home');
    screen(bar('Home', esc(list[0].subject)) + '<h1>' + esc(p.title) + '</h1><p>' + esc(p.about) + '</p>' + (p.rules.length ? '<details open><summary>In short</summary><ul>' + p.rules.map(r => '<li>' + say(r) + '</li>').join('') + '</ul></details>' : '') +
      list.map((c, i) => '<button class="item card" data-id="' + c.id + '">' + circle(c, i + 1) + '<b>' + esc(c.topic) + '</b><span>' + esc(c.title + state(c)) + '</span></button>').join(''), '<button id="b-learn">Ask me</button>' + main('b-read', 'Read')); dock.firstChild.className = 'two';
    app.scrollTop = top; on('b-learn', () => ask(p.id)); on('b-read', () => { top = 0; go('read', { id: (L.bookmark(list, progress) || list[0]).id, from: 'pack:' + p.id }); });
    app.querySelectorAll('[data-id]').forEach(b => b.onclick = () => { top = app.scrollTop; go('read', { id: b.dataset.id, from: 'pack:' + p.id }); });
  }
  /** What a list says of a card after its title: only that it was hidden. */
  const state = c => gone(c) ? ' · hidden as wrong or unclear' : '';
  /** Are all cards of the set still there? A card can be taken out of the feed. */
  const sound = () => !set || set.ids.every(byId);
  /** "Ask me": goes on with the set that was left, else starts one; when nothing is to be asked it says so. `from`: only this topic. */
  function ask(from) {
    if (!from && set && set.study === study() && set.done < set.ids.length) return next();
    const some = from ? inPack(from) : mine(), nx = L.next(some, progress); if (L.nextSet(some, progress, today(), SIZE).length) start(from); else message('Nothing to ask now', (nx ? 'The next question comes ' + L.when(nx, today()) + '. ' : '') + 'You can read every card at any time.');
  }
  function start(from) { arrived = []; set = { ids: L.nextSet(from ? inPack(from) : mine(), progress, today(), SIZE), done: 0, missed: [], study: study(), pack: from }; at = {}; next(); }
  /** Where a card was opened: 'home', 'find', 'end', 'same' (from the card of the same idea in another tool) or 'pack:' and the topic; or outside of these screens, in the reader: its Feed (`back`: a kept card
   * that came back there), its Stash, or a text. */
  const OUT = { feed: 'Feed', back: 'Feed', stash: 'Stash', text: 'Text' }, NAMES = Object.assign({ home: 'Home', find: 'Look up', end: 'Result', more: 'More', same: 'Card' }, OUT), list = from => NAMES[from] || 'Topic';
  /** The card of the same idea in another tool: it lies over the card it was opened from (`trail`), and one step back is that card again, at the same place. */
  function follow(id) {
    const last = trail[trail.length - 1]; if (last && last.at.id === id) return up('same');
    trail.push({ at, y: app.scrollTop }); go('read', { id, from: 'same', ids: [id] });
  }
  /** Back there. */
  const up = from => { if (from === 'same') { const t = trail.pop(); if (!t) return go('home'); at = t.at; draw(); app.scrollTop = t.y; } else if (OUT[from]) { at = { view: 'home' }; if (H.close) H.close(); } else if (from.startsWith('pack:')) go('pack', { pack: from.slice(5) }); else go(from); };
  /** The cards that ‹ and Next go through: what was found, what was missed, the cards of a text, else the whole subject. */
  const line = () => (at.from === 'find' ? [].concat(...found()) : at.from === 'end' ? set.missed.map(byId) : at.ids ? at.ids.map(byId).filter(Boolean) : cards.filter(c => c.subject === byId(at.id).subject)).filter(c => c.id === at.id || !gone(c));
  /** Does reading go on here next time? Not from a card that was only looked up. */
  const stays = from => from === 'home' || from === 'feed' || from.startsWith('pack:');
  /** The card `by` places further on, or undefined. */
  const near = by => { const l = line(); return l[l.findIndex(c => c.id === at.id) + by]; };
  /** Reads the next card or the one before. After the last one of a subject reading begins again at its first. */
  function turn(by) {
    const c = near(by), from = at.from, last = byId(at.id); if (c) return go('read', { id: c.id, from: from.startsWith('pack:') ? 'pack:' + c.pack.id : from, ids: at.ids });
    if (stays(from)) { const place = Object.assign({}, progress.place); delete place[last.subject]; save(Object.assign({}, progress, { place })); }
    up(from);
  }
  function next() { if (at.from) turn(1); else if (set.done === set.ids.length) go('end'); else { const id = set.ids[set.done]; if (L.writes(byId(id), progress.cards[id])) build(id); else go('question', { id }); } }

  /** The subject, and how far the set is; `more` counts the card that is open. */
  const place = (c, more) => esc(c.subject) + (at.from ? '' : ' · <span>' + (set.done + (more || 0)) + ' of ' + set.ids.length + '</span>');
  function question() {
    const c = byId(at.id);
    screen(bar(at.from ? 'Card' : 'Home', place(c, 1)) + '<h2 class="ask">' + asked(c) + '</h2><div class="tabs' + (report(c) ? ' pair">' + c.data.map(d => small(d, d.name)).join('') : '">' + c.data.map(input).join('')) + '</div>' + model(c) + code(c, c.code), main('b-guess', 'I have a guess'));
    if (at.open) choices(c); else on('b-guess', () => { at.open = true; choices(c); keep(); });
  }
  /** The choices take the place of the button: beside each other when they fit, else below each other. */
  function choices(c) {
    const list = L.choices(c, (progress.cards[c.id] || {}).seen || 0), box = dock.firstChild;
    box.innerHTML = list.map((x, i) => '<button class="choice" data-i="' + i + '">' + esc(x.text) + '</button>').join('');
    box.style.gridTemplateColumns = 'repeat(' + list.length + ',minmax(0,1fr))';
    if ([...box.children].some(b => b.scrollWidth > b.clientWidth)) { box.style.gridTemplateColumns = ''; box.className = 'long'; }
    ready = performance.now() + DOUBLE;
    box.querySelectorAll('button').forEach(b => b.onclick = () => pick(c, list[+b.dataset.i]));
  }
  function pick(c, x) {
    const before = progress.cards[c.id] || null, right = !!x.right;
    // A card looked at before its day does not move its date when it is right; a mistake always counts.
    if (!(right && at.from && before && before.seen && before.due > today())) save(L.answer(progress, c.id, right, x.text, today()));
    if (!at.from) { set.done++; if (!right) set.missed.push(c.id); }
    go('answer', { id: c.id, from: at.from, ids: at.ids, pick: right ? -1 : x.wrong, before });
    el('live').textContent = (right ? 'Right. ' : 'Not this time. ') + 'The answer is ' + c.right;
  }
  function answer() {
    const c = byId(at.id);
    explain(c, at.pick < 0 ? null : c.wrong[at.pick], bar(at.from ? 'Card' : 'Home', place(c), '<button class="link" id="b-undo">Undo</button>'), main('b-next', then()));
    on('b-next', next);
    on('b-undo', () => { if (!undo(c.id)) return; if (!at.from) set.done--; go('question', { id: c.id, from: at.from, ids: at.ids, open: true }); });
  }
  /** As if the answer had not been given. */
  function undo(id) {
    const p = Object.assign({}, progress.cards); if (at.before) p[id] = at.before; else delete p[id];
    if (!save(Object.assign({}, progress, { cards: p }))) return false;
    if (!at.from) set.missed = set.missed.filter(x => x !== id);
    return true;
  }

  /** Write it: from the table to the goal, line by line. R has run every line that can be tapped, so each tap is answered with what it gives.
   * at: built = the lines that were right, order = all of them as they are offered, out = those that were wrong at this place, miss = the wrong one
   * now shown, missed = a mistake was counted, first = it is the one now shown, over = the goal is reached. */
  const build = (id, from) => go('write', { id, from, ids: from && at.ids, built: [], out: [], order: L.offer(byId(id), (progress.cards[id] || {}).seen || 0), missed: !from && set.missed.includes(id) });
  function write() {
    const c = byId(at.id), w = c.write, k = at.built.length, miss = at.miss !== undefined, bad = miss && L.tap(w, at.built, at.miss), stands = miss || at.over;
    const start = c.data.find(d => d.name === w.first[0].replace(/\s*\|>\s*$/, '')), had = start ? start.cols : [].concat(...c.data.map(d => d.cols)), whole = t => t && !t.stop && !t.part ? t : undefined, first = whole(w.now); // `now`: what the given code makes, where that is no table of the card; code that is not whole yet makes nothing
    const inGoal = d => !start && w.result.cols && d.rows.length === w.result.rows.length && d.cols.every((x, i) => { const j = w.result.cols.indexOf(x); return j >= 0 && d.rows.every((r, y) => r[i] === w.result.rows[y][j]); }); // the goal shows the whole table already
    const rest = c.data.filter(d => first && first.words || d !== start && !inGoal(d) && (report(c) || !first)).map(d => small(d, d.name)).join('') + model(c), last = k ? whole(L.tap(w, at.built.slice(0, -1), at.built[k - 1])) : first;
    const why = miss ? '<div class="say wrong" id="miss"><b>Not yet.</b> ' + say(w.lines[at.miss].why) + ' ' + say(L.differs(bad, w.result, who(c)), bad.cols && w.result.cols ? w.result.cols.concat(bad.cols) : []) + '</div>' : at.over ? '<div class="say right" id="why"><b>✓</b> ' + say(w.why) + '</div>' : '';
    const lines = L.written(w, miss ? at.built.concat(at.miss) : at.built, !stands).map((part, i) => part.map(x => '<div' + (miss && i === k + 1 ? ' class="off"' : '') + '>' + paint(x, c) + '</div>').join(''));
    // Tables stand beside each other. A picture needs the whole width: the goal stands above the code, what there is now below it, and after a wrong line a tap changes between the goal and yours.
    const charts = w.result.svg, turn = charts && miss && bad.svg, side = at.side === undefined ? 1 : at.side;
    const goal = charts ? '' : small(w.result, 'goal', old(c, w.result, had)), now = charts ? '' : last ? small(last, 'now', old(c, last, had)) : start ? small(start, start.name) : '';
    const shown = charts ? (turn ? '<div class="flip" role="group">' + ['goal', 'yours'].map((x, i) => '<button data-side="' + i + '" aria-pressed="' + (i === side) + '">' + x + '</button>').join('') + '</div>' : '') + '<figure class="pic">' + picture(turn && side ? bad.svg : w.result.svg) + '</figure>' : '';
    if (!stands) lines.splice(k + 1, 0, '<div class="on">' + esc(w.indent) + '<i>tap the next line</i></div>' + ('<div>' + esc(w.indent) + '…</div>').repeat(w.steps - k - 1));
    screen(bar(at.from ? 'Card' : 'Home', place(c, !at.over), at.first ? '<button class="link" id="b-undo">Undo</button>' : '') + '<h2 class="ask">Write it: ' + esc(w.goal) + '</h2>' + why +
      (charts ? shown : '<div class="tabs pair">' + (at.over ? goal : miss ? (whole(bad) ? small(bad, 'yours', old(c, bad, had)) : now) + goal + (report(c) ? '' : rest) : report(c) ? now + goal : now + rest + goal) + '</div>') + '<div class="code">' + given(c) + lines.join('') + '</div>' + (report(c) && !at.over ? '<div class="tabs pair">' + rest + '</div>' : '') + (charts && !stands && last && last.svg ? '<figure class="pic"><figcaption><b>now</b></figcaption>' + picture(last.svg) + '</figure>' : '') + (stands ? doubt(c) : ''),
      miss ? main('b-again', 'Try another line') : at.over ? main('b-next', then()) : at.order.filter(i => !at.built.includes(i) && !at.out.includes(i)).map(i => '<button class="line" data-l="' + i + '">' + w.lines[i].code.map(x => paint(x, c)).join('\n') + '</button>').join(''));
    if (!stands) app.querySelector('.on').scrollIntoView({ block: 'nearest' }); // on a small phone the place of the next line matters more than the bar at the top
    dock.querySelectorAll('[data-l]').forEach(b => b.onclick = () => put(c, +b.dataset.l)); on('b-next', next);
    app.querySelectorAll('[data-side]').forEach(b => b.onclick = () => { const y = app.scrollTop; at.side = +b.dataset.side; draw(); app.scrollTop = y; });
    on('b-again', () => { at.out.push(at.miss); delete at.miss; delete at.side; at.first = false; draw(); });
    on('b-undo', () => { if (!undo(c.id)) return; delete at.miss; delete at.side; at.first = at.missed = false; draw(); });
    doubts(c, () => { if (!at.from && !at.over) set.done++; next(); });
  }
  /** A line was tapped. The first wrong one counts as a mistake; without one the card was right. */
  function put(c, i) {
    const w = c.write, p = progress.cards[c.id] || null, t = L.tap(w, at.built, i); delete at.side;
    if (t.ok) { at.built.push(i); at.out = []; at.over = t.done; } else { at.miss = i; at.first = !at.missed; }
    if (at.first) { at.missed = true; at.before = p; save(L.answer(progress, c.id, false, w.lines[i].code.map(x => x.trim()).join(' '), today(), true)); if (!at.from) set.missed.push(c.id); }
    if (at.over) { if (!at.from) set.done++; if (!at.missed && !(at.from && p && p.seen && p.due > today() && !L.waits(c, p))) save(L.answer(progress, c.id, true, '', today(), true)); }
    draw(); el('live').textContent = t.ok ? at.over ? 'Right. ' + w.why : 'Right. Now the next line.' : app.querySelector('#miss').textContent;
  }
  /** The main button after a card. */
  const then = () => at.from ? near(1) ? 'Read on' : 'Finish' : set.done < set.ids.length ? 'Next card' : 'Finish';
  /** The card was read, here or in the Feed. */
  function seen(c, stay) {
    const p = progress.cards[c.id] || {}; if (p.read !== today() || p.again && p.again <= today() || stay && (progress.place || {})[c.subject] !== c.id) save(L.read(progress, c, today(), stay));
  }
  function read() {
    const c = byId(at.id), from = at.from, stay = stays(from), before = near(-1), text = H.page && guides.get(c.id);
    seen(c, stay); const kept = !!(progress.cards[c.id] || {}).kept;
    explain(c, null, bar(list(from), esc(c.subject), '<button class="link" id="b-keep" aria-pressed="' + kept + '">' + (kept ? '✓ Kept' : 'Keep') + '</button>'), (before ? '<button id="b-before" aria-label="The card before">‹</button>' : '') + main('b-next', near(1) ? 'Next' : 'Finish'), text); if (before) dock.firstChild.className = 'turn';
    on('b-next', next); on('b-before', () => turn(-1)); on('b-ask', () => go('question', { id: at.id, from, ids: at.ids })); on('b-write', () => build(at.id, from));
    on('b-keep', () => { if (!save(L.keep(progress, c.id, kept ? 0 : Date.now()))) return; const y = app.scrollTop; draw(); app.scrollTop = y; }); on('b-text', () => { save(L.text(progress, text.url, today())); H.page(text.url); });
  }
  /** The code to explore: its lines, and what other code would give. After a question first the answer and why; `w` is the wrong choice that was picked.
   * A card that is read begins with its function and its code, and why stands below the code. */
  function explain(c, w, head, foot, text) {
    const equal = (a, b) => a.code.join('\n') === b.code.join('\n');
    const more = c.whatif.filter(x => !w || !equal(x, w)).map(x => [x.label.replace(/\??$/, '?'), x, x.say]).concat(c.wrong.filter(x => x !== w && !c.whatif.some(y => equal(x, y))).map(x => ['When is it ' + x.text + '?', x, x.why]));
    if (w) more.unshift(['Your ' + w.text, w, (c.whatif.find(x => equal(x, w)) || {}).say]);
    const calm = at.view === 'read', mates = inPack(c.pack.id), idea = ideas.get(c.id), others = calm ? L.mates(cards, progress, idea, c) : [], chips = '<div class="chips">' + [['The code']].concat(more).map((x, i) => '<button data-t="' + i + '">' + esc(x[0]) + '</button>').join('') + '</div><div id="ex"></div>';
    const same = others.length ? '<p class="dim" id="same"><b>Same idea, other tool:</b> ' + say(idea.differs) + '</p>' + others.map(x => '<button class="link same" data-same="' + x.id + '">' + esc(x.topic) + ' in ' + esc(x.subject) + ' ›</button>').join('') : '';
    if (calm) screen(head + '<p class="dim" id="where">' + esc(c.pack.title) + ' · ' + (mates.indexOf(c) + 1) + ' of ' + mates.length + '</p><h2>' + esc(c.topic) + '</h2><p>' + esc(c.title) + '</p>' + chips +
      '<div class="try' + (c.write ? ' two' : '') + '"><button id="b-ask">Ask me this card</button>' + (c.write ? '<button id="b-write">Write it</button>' : '') + '</div>' + (text ? item('id="b-text"', 'Read about it', text.title + ' · ' + text.by + (text.mins ? ' · ' + text.mins + ' min' : '')) : '') + same + doubt(c), foot);
    else screen(head + '<h2>' + esc(c.title) + '</h2><p>' + asked(c) + '</p>' + (w ? '<div class="say wrong" id="miss"><b>✗ ' + esc(w.text) + '</b> ' + say(w.why) + '</div>' : '') +
      '<div class="say right" id="why"><b>✓ ' + esc(c.right) + '</b> ' + say(c.why) + '</div>' + chips + doubt(c), foot);
    const tab = i => {
      at.tab = i; app.querySelectorAll('[data-t]').forEach((b, j) => b.setAttribute('aria-pressed', i === j));
      if (!i) steps(c, at.step === undefined ? c.steps.length - 1 : at.step);
      else { const [, x, text] = more[i - 1]; el('ex').innerHTML = code(c, x.code, c.code) + (text ? '<p>' + say(text) + '</p>' : '') + (there(x) ? beside(c, result(x, old(c, x, c.steps[0].cols))) : x.stop ? '<p class="words">' + who(c) + ' stops: ' + esc(x.stop) + '.</p>' : ''); fit(); }
    };
    app.querySelectorAll('[data-t]').forEach((b, i) => b.onclick = () => { tab(i); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); keep(); });
    app.querySelectorAll('[data-same]').forEach(b => b.onclick = () => follow(b.dataset.same));
    tab(at.tab || 0); doubts(c, next);
  }
  /** A card that is wrong or unclear can be hidden, and brought back. */
  const gone = c => !!(progress.cards[c.id] || {}).hidden, doubt = c => '<button class="link" id="b-wrong">' + (gone(c) ? 'Bring this card back' : 'This card is wrong or unclear') + '</button>';
  const doubts = (c, after) => on('b-wrong', () => {
    const hidden = gone(c), done = () => { if (save(L.hide(progress, c.id, true))) after(); };
    if (hidden) { if (save(L.hide(progress, c.id, false))) draw(); } else message('Hide this card?', 'It will not come back. It is named in “Share what I got wrong”, so it can be fixed.', 'Hide it', done);
  });
  /** A result, and beside it the tables of the card, without the one that the code starts from: the first step shows it. */
  const beside = (c, html) => '<div class="tabs">' + html + c.data.filter(d => ['cols', 'rows'].some(k => JSON.stringify(d[k]) !== JSON.stringify(c.steps[0][k]))).map(input).join('') + '</div>' + model(c);
  /** The card's code in steps to tap, and what there is after the marked one. R works from the top down. SQL and DAX do not, so there each step
   * has its number, and a line that is only a frame belongs to none. */
  function steps(c, k) {
    const s = c.steps[k], was = c.steps[k - 1], order = !!s.from, parts = c.steps.map((x, j) => ({ a: x.from || (j ? c.steps[j - 1].line + 1 : 1), b: x.line, j })).sort((x, y) => x.a - y.a); let done = 0;
    const lines = (a, b) => c.code.slice(a - 1, b).map(l => paint(l, c)), frame = b => lines(done + 1, b).map(l => '<div>' + l + '</div>').join('');
    const html = parts.map(({ a, b, j }) => { const x = frame(a - 1) + '<button data-s="' + j + '" aria-pressed="' + (j === k) + '"' + (j === k ? ' class="on"' : '') + '>' + (order ? '<i>' + (j + 1) + '</i>' : '') + lines(a, b).join('\n') + '</button>'; done = b; return x; }).join('') + frame(c.code.length);
    el('ex').innerHTML = '<div class="code">' + given(c) + html + '</div>' + (at.view === 'read' && k === c.steps.length - 1 ? '<div class="say note" id="why">' + asked(c) + ' <b>' + esc(c.right) + '</b><br>' + say(c.why) + '</div>' : '') + (s.note ? '<p>' + say(s.note) + '</p>' : '') + beside(c, result(s, old(c, s, was && was.cols), was && was.cols && (!report(c) || String(was.cols) === String(s.cols)) ? was.rows.length : undefined)) +
      (tapped ? '' : '<p class="dim">' + (order ? who(c) + ' works in the order of the numbers. ' : '') + 'Tap another line to see what there is after it.</p>');
    app.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { tapped = true; at.step = +b.dataset.s; steps(c, at.step); keep(); }); fit();
  }
  function end() {
    const n = L.nextSet(set.pack ? inPack(set.pack) : mine(), progress, today(), SIZE).length, again = set.missed.map(byId).filter(c => !gone(c));
    screen(bar('Home', esc(set.study)) + '<h1 id="done">' + (set.ids.length - set.missed.length) + ' of ' + set.ids.length + ' right</h1>' + (again.length ? '<p>You will see ' + (again.length === 1 ? 'this one' : 'these') + ' again tomorrow:</p>' + again.map(c => item('data-id="' + c.id + '"', c.title, progress.cards[c.id].turn === 'write' ? 'Write it: ' + c.write.goal : c.ask)).join('') : ''),
      n ? main('b-learn', many(n, 'more card')) : main('b-learn', 'Done'));
    on('b-learn', n ? () => start(set.pack) : () => go('home')); app.querySelectorAll('[data-id]').forEach(b => b.onclick = () => go('read', { id: b.dataset.id, from: 'end' }));
  }

  /** The cards with these words: those of the subject that is studied, then the others, which come only when something is asked for. */
  const found = (text = words) => { const hit = L.find(cards, text), own = c => c.subject === study(); return [hit.filter(own), text.trim() ? hit.filter(c => !own(c)) : []]; };
  function find() {
    screen(bar('Home') + '<input id="q" type="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" aria-label="Look up a card" placeholder="join, NA, running total…"><div id="list"></div>');
    const q = el('q'), rows = (some, all) => some.map(c => item('data-id="' + c.id + '"', c.topic, (all ? c.subject + ' · ' : '') + c.title + state(c))).join(''), show = () => {
      const [here, other] = found();
      el('list').innerHTML = rows(here) + (other.length ? '<h3>Not in ' + esc(study()) + '</h3>' + rows(other, true) : '') || '<p>No card has these words yet.</p>' + item('id="b-new"', 'New idea', 'Ask for cards on this');
      app.querySelectorAll('[data-id]').forEach(b => b.onclick = () => { top = app.scrollTop; go('read', { id: b.dataset.id, from: 'find' }); });
      on('b-new', () => { draft = [words.trim(), draft[1]]; go('idea', { up: 'find' }); });
    };
    q.value = words; q.oninput = () => { words = q.value; show(); keep(); }; q.onkeydown = e => { if (e.key === 'Enter') q.blur(); };
    show(); app.scrollTop = top;
  }
  function idea() {
    screen(bar(list(at.up || 'more')) + '<h1>New idea</h1><p>Copilot writes five cards about it and R runs them. Only for the tidyverse; for the other languages ask Claude.</p>' +
      '<label for="topic">What should the cards be about?</label><input id="topic" maxlength="120" placeholder="joins that repeat rows"><label for="more">What confuses you? (optional)</label><textarea id="more" maxlength="1500"></textarea><h3>What happens next</h3>' +
      '<p>1. On GitHub, submit the request. It is already filled in, and everyone can read it, so write nothing private.</p><p>2. After some minutes, tell Claude: “check the new cards”. Claude reads and corrects them.</p><p>3. The app downloads them the next time you open it.</p>', main('b-send', 'Open GitHub to send it'));
    [el('topic'), el('more')].forEach((x, i) => { x.value = draft[i]; x.oninput = () => { draft[i] = x.value; keep(); }; });
    on('b-send', () => {
      const r = L.idea(draft[0], draft[1]); if (r.error) return message('Not yet', r.error);
      if (!A.openIdea(r.title, r.body)) message('Not opened', 'This phone has no browser.');
    });
  }
  function more() {
    screen(bar('Home') + '<h1>More</h1>' + item('id="b-check"', 'Check for new cards', 'The app also looks each time it opens') + item('id="b-idea"', 'New idea', 'Ask for cards about something') + item('id="b-share"', 'Share what I got wrong', 'To ask for cards on it') + item('id="b-backup"', 'Save a backup') + item('id="b-restore"', 'Restore a backup', 'Also one from the app Code Cards'));
    on('b-check', () => check(true)); on('b-idea', () => go('idea')); on('b-restore', () => A.openFile());
    on('b-backup', () => A.saveFile('cards-' + today() + '.json', L.writeBackup(progress, today()))); on('b-share', () => A.share(L.summary(cards, progress)));
  }
  const views = { home, pack, question, answer, write, read, end, find, idea, more };
  /** One step up, the same for ‹ and for the phone's own back. False on home: the screens close. */
  function back() {
    if (at.view === 'home') return false;
    if (at.from && at.view !== 'read') go('read', { id: at.id, from: at.from, ids: at.ids }); else if (at.from) up(at.from); else up(at.up || (at.view === 'idea' ? 'more' : 'home'));
    return true;
  }

  // New cards: the list first, then each pack one by one; the list is kept only when every pack is here.
  const answers = {}, call = (event, f) => new Promise((yes, no) => { answers[event] = (ok, text) => ok ? yes(text) : no(new Error(text)); f(); });
  async function check(asked) {
    if (checking) { if (asked) message('Checking', 'The app is looking for new cards now.'); return; }
    checking = true;
    try {
      const text = await call('index', () => A.feedIndex()), r = L.readFeed(text);
      if (r.error) throw new Error(r.error);
      for (const p of r.packs) await call('pack', () => A.feedPack(p.file, p.sha256));
      if (!A.feedKeep(text)) throw new Error('The phone could not save them. Is its storage full?');
      all(); const had = new Set(cards.map(c => c.id)); readList(); waiting = L.merge(files.map(readPack)); const fresh = waiting.filter(c => !had.has(c.id));
      if (at.view === 'home' && !dlg.open) { if (H.close) take(); else draw(); }
      if (asked) message(fresh.length ? L.news(fresh.length) : 'No new cards yet', fresh.length ? 'They wait on the first screen.' : 'You have all the cards that were checked so far.');
      if (fresh.length && H.news) H.news(fresh);
    } catch (e) { if (asked) message('No new cards now', e.message); }
    checking = false;
  }
  /** The packs: those that were downloaded, then those that are only in the app. A downloaded copy of the same pack is the newer one. */
  function readList() {
    const [got, own] = [A.feedRead('index.json'), A.inApp('index.json')].map(t => t ? L.readFeed(t) : {}), first = got.packs ? got : own, seen = new Set(); if (!first.packs) throw new Error(first.error || 'There are no cards in the app.');
    files = first.packs.concat(got.packs && own.packs || []).filter(p => !seen.has(p.file) && seen.add(p.file)); guides = first.guides; ideas = first.ideas; texts = first.texts; askable = first.ask;
  }
  const readPack = f => { const got = L.readPack(A.feedRead(f.file)); return got.length ? got : L.readPack(A.inApp(f.file)); };
  /** Takes in the cards that came while a card was open. */
  function take() { if (!waiting) return; const had = new Set(cards.map(c => c.id)); arrived = arrived.concat(waiting.filter(c => !had.has(c.id)).map(c => c.subject)); cards = waiting; waiting = null; if (!sound()) set = null; }
  /** At the start only the cards of the subject that is studied are read, so the Feed has its first one at once; all of them when they are needed, or a moment later. */
  function all() { if (!whole) { cards = L.merge(files.map(readPack)); whole = true; } }

  // What Java answers, and what the reader asks for.
  const EVENTS = {
    index: (ok, text) => answers.index && answers.index(ok, text), pack: (ok, text) => answers.pack && answers.pack(ok, text), saved: (ok, text) => message(ok ? 'Backup saved' : 'Not saved', text),
    file(ok, text) {
      if (!ok) return message('That did not work', text);
      const r = L.readBackup(text); if (r.error) return message('Not restored', r.error);
      message('Replace your progress?', 'The backup from ' + (r.saved || 'an unknown day') + ' has ' + many(Object.keys(r.progress.cards).length, 'card') + '. What you have now is replaced.', 'Replace', () => { if (save(r.progress)) { broken = false; set = null; go('home'); if (H.study) H.study(); } });
    } };
  const about = c => ({ id: c.id, subject: c.subject, topic: c.topic, title: c.title, pack: c.pack.title, ran: { DAX: 'Power BI' }[who(c)] || who(c), kept: (progress.cards[c.id] || {}).kept || 0, star: !!(progress.cards[c.id] || {}).star }), entry = id => progress.cards[id];
  const api = {
    /** `left`: the screens were open when the phone closed the app. The phone's back button: false when there is no step back in here. */
    back() { if (dlg.open) { dlg.close(); return true; } return back(); },
    event(name, ok, text) { if (EVENTS[name]) EVENTS[name](ok, text); },
    subjects, study, choose, guide: id => guides.get(id),
    /** Words that a text about the studied subject has. */
    words: () => texts[study()] || [],
    /** The screens: all cards, one card, or a request for new ones. `from` and `ids`: where it was opened, and the cards that Next goes through. */
    home() { all(); trail = []; go('home'); }, open(id, from, ids) { all(); trail = []; if (byId(id)) go('read', { id, from, ids }); }, idea(topic, more) { all(); draft = [topic, more]; go('idea', { up: 'text' }); },
    /** Where these screens are, to come back to later. */
    place: () => JSON.stringify({ at, trail, y: app.scrollTop }), again(p) { const s = JSON.parse(p); at = s.at; trail = s.trail || []; draw(); app.scrollTop = s.y; }, closed() { at = { view: 'home' }; trail = []; A.keepPlace(''); take(); },
    /** The theme or the size of the text was changed. */
    redraw() { const y = app.scrollTop; draw(); app.scrollTop = y; },
    /** What the Feed shows: the cards that come next in the subject, and the kept ones that come back today. */
    coming: () => L.coming(mine(), progress).map(about), returning: () => L.returning(mine(), progress, today()).map(about),
    seen(id, came) { const c = byId(id); if (c) seen(c, !came); }, entry, put(id, old) { const c = Object.assign({}, progress.cards); if (old) c[id] = old; else delete c[id]; save(Object.assign({}, progress, { cards: c })); },
    keep: id => save(L.keep(progress, id, Date.now())), skip: id => save(L.skip(progress, id)), star: (id, on) => save(L.star(progress, id, on)),
    /** The text to read after the cards of the subject that were read, or null: { title, by, url, mins, cards: the names of their functions }; and that it was opened or swiped away, or not after all. */
    behind() { const t = L.behind(mine(), progress, guides); return t && Object.assign(t, { cards: t.cards.map(c => c.topic) }); }, text: (url, done) => save(L.text(progress, url, done && today())),
    /** For the Stash: what was kept, and what has these words, the studied subject first. */
    kept() { all(); return L.kept(cards, progress).map(about); }, find(text) { all(); return [].concat(...found(text)).map(about); },
    /** The cards of the functions that a text names, and those of its functions that have none. */
    named(code, text) { all(); return L.named(cards, code, text, study()).map(x => Object.assign({ fn: x.fn }, about(x.card))); }, unknown(code) { all(); return L.unknown(cards, code, askable); },
    brief };
  /** A card as the Feed shows it: its code, why, and what the code gives. `box`: an empty part of the reader's page. Gives back the reason, which was read when it has been on the screen for a while. */
  function brief(box, id) {
    const c = byId(id), k = c.steps.length - 1, s = c.steps[k], was = c.steps[k - 1], r = box.shadowRoot || box.attachShadow({ mode: 'open' }), d = document.createElement('div'); d.className = 'brief';
    d.innerHTML = '<p>' + esc(c.title) + '</p>' + code(c, c.code) + '<p class="why">' + asked(c) + ' <b>' + esc(c.right) + '</b><br>' + say(c.why) + '</p>' + result(s, old(c, s, was && was.cols), was && was.cols && (!report(c) || String(was.cols) === String(s.cols)) ? was.rows.length : undefined);
    r.textContent = ''; dress(r); r.append(d); let last = '';
    new ResizeObserver(() => { const w = d.clientWidth, e = w && em(d); if (!w || last === w + ' ' + e) return; last = w + ' ' + e; d.style.setProperty('--code', size(w, [c.code, c.given || []], e)); const least = Math.min(12, 9 / e), boxes = [...d.querySelectorAll('.box')]; boxes.forEach(b => b.classList.remove('wide')); shrink(d, 16, least); if (boxes.filter(b => b.scrollWidth > b.clientWidth).map(b => b.classList.add('wide')).length) shrink(d, 16, least); }).observe(d);
    return d.querySelector('.why');
  }

  try {
    const text = A.loadProgress(); if (text) { const r = L.readBackup('{"app":"code-cards","progress":' + text + '}'); if (r.error) { broken = true; A.keepUnreadable(); } else progress = r.progress; }
    readList(); const now = study(); cards = L.merge(files.filter(f => f.subject === now).map(readPack)); let s; try { s = JSON.parse(A.place()); } catch (e) { s = null; }
    if (s || !H.close) { all(); try { ({ at, set, draft, words, top } = s); trail = s.trail || []; if (!sound() || set && !set.study) throw 0; draw(); } catch (e) { at = { view: 'home' }; trail = []; set = null; draft = ['', '']; words = ''; top = 0; draw(); } } // where the user was before the page was closed by the phone
    api.left = !!s; setTimeout(() => { all(); check(false); }, H.close ? 1500 : 0);
  } catch (e) { api.broken = e; app.innerHTML = '<div><h1>Learning cards</h1><p>The cards could not be opened.</p><p>' + esc(e) + '</p></div>'; }
  return api;
};
