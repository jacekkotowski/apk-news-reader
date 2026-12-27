// The screens: home, a topic, a card to read, a question, its answer, a code to write, look up, new idea, more, the token. Everything shown comes
// from the packs, whose tables and pictures were made by running the code. A screen is drawn from `at` and `set` alone; Java keeps both,
// so a call, a change of theme or a full memory does not lose the place. Reading comes first and counts nothing; questions come only when they are asked for.
(function () {
  const A = window.Android, L = window.Logic, el = id => document.getElementById(id), app = el('app'), dock = el('dock'), dlg = el('dlg');
  const SIZE = 5, DOUBLE = 400; // cards in one set; ms after a change in which a tap is the end of a double tap
  let cards = [], progress = L.empty(), broken = false, waiting = null, arrived = [], checking = false, ready = 0, tapped = false;
  let at = { view: 'home' }, set = null, draft = ['', ''], words = '', top = 0; // set: { ids, done: how many are answered, missed: ids, study: its subject, pack: its topic, if it came from one }

  const today = () => L.day(new Date()), byId = id => cards.find(c => c.id === id), many = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  /** A text of a card: names of functions, and the names given, look like code; a sum is not broken at the end of a line. */
  const say = (s, names) => String(s).replace(/(\d) ([-+=/x]) (?=\d)/g, '$1\u00a0$2\u2060\u00a0').split(/([\w.]*\w(?:\(\))?)/).map((x, i) => i % 2 && (/\)$/.test(x) || names && names.includes(x)) ? '<code>' + esc(x) + '</code>' : esc(x)).join('');
  /** The question; a column that the code makes looks like code in it. */
  const asked = c => say(c.ask, (c.steps[c.steps.length - 1].cols || []).filter(x => !c.data.some(d => d.cols.includes(x))));
  const on = (id, f) => { if (el(id)) el(id).onclick = f; };
  /** What is studied now: the subject chosen last. Cards of another one never come by themselves. */
  const study = () => { const all = L.subjects(cards); return all.includes(progress.study) ? progress.study : all[0]; };
  const mine = () => cards.filter(c => c.subject === study()), inPack = id => cards.filter(c => c.pack.id === id);
  const who = c => ({ SQL: 'DuckDB', DAX: 'DAX', M: 'Power Query' }[c.lang] || 'R'); // who ran the code
  const load = () => A ? A.loadProgress() : (localStorage.getItem('progress') || '');
  function save(p) {
    const ok = A ? A.saveProgress(JSON.stringify(p)) : (localStorage.setItem('progress', JSON.stringify(p)), true);
    if (ok) progress = p; else message('Not saved', 'The phone could not save your progress. Is its storage full?');
    return ok;
  }
  function message(title, text, yes, onYes) {
    dlg.innerHTML = '<h2>' + esc(title) + '</h2><p>' + esc(text) + '</p>' + (yes ? '<button class="main" id="d-yes">' + esc(yes) + '</button>' : '') + '<button id="d-no">' + (yes ? 'Cancel' : 'OK') + '</button>';
    on('d-yes', () => { dlg.close(); onYes(); }); on('d-no', () => dlg.close());
    ready = performance.now() + DOUBLE; if (!dlg.open) dlg.showModal();
  }
  // The buttons at the bottom change under the finger: the second tap of a double tap must not choose an answer or skip one.
  for (const x of [dock, dlg]) x.addEventListener('click', e => { if (performance.now() < ready) { e.stopPropagation(); e.preventDefault(); } }, true);

  // Pieces.
  const keep = () => { if (A) A.keepPlace(JSON.stringify({ at, set, draft, words, top })); };
  const go = (view, more) => { at = Object.assign({ view }, more); draw(); };
  const draw = () => { views[at.view](); ready = performance.now() + DOUBLE; keep(); };
  function screen(html, foot) { app.innerHTML = '<div>' + html + '</div>'; dock.innerHTML = foot ? '<div>' + foot + '</div>' : ''; dock.hidden = !foot; app.scrollTop = 0; on('b-back', back); fit(); }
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
  const there = t => !!(t.cols || t.svg || t.words), night = matchMedia('(prefers-color-scheme:dark)');
  /** A chart as R drew it. In the dark theme its greys are turned round, from the colour of the card to the colour of the text; colours stay. */
  const picture = svg => '<img alt="The chart" src="data:image/svg+xml,' + encodeURIComponent(night.matches ? svg.replace(/#([0-9A-Fa-f]{2})\1\1/g, (x, v) => { const k = parseInt(v, 16) / 255; return 'rgb(' + [[23, 237], [30, 241], [39, 247]].map(([a, b]) => Math.round(a * k + b * (1 - k))) + ')'; }) : svg) + '">';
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
  /** Code as large as fits: the card's longest line fills the width, up to 18 px. A table becomes smaller only when it is too wide: down to 12 px,
   * and on a phone with larger text further, to what is 15 px there. */
  function fit() {
    const c = at.id && byId(at.id); let least = 12;
    if (c && app.querySelector('.code')) {
      const p = document.createElement('span'); p.className = 'probe'; p.textContent = '0'.repeat(50); app.append(p); const em = p.getBoundingClientRect().width / 500; p.remove(); // one character at 1 px, the phone's text size included
      least = Math.min(12, 9 / em);
      const w = c.write, long = a => Math.max(...[].concat(...a).map(l => l.length)), size = (wide, chars) => Math.min(18, Math.floor(wide / chars / em * 10) / 10) + 'px';
      app.style.setProperty('--code', size(app.firstChild.clientWidth - 20, long(at.view === 'write' ? [c.given || []].concat(...w.tries.map(t => L.written(w, t.built.concat(t.line), t.ok && !t.done))) : [c.code, c.given || []].concat(c.whatif.concat(c.wrong).map(x => x.code)))));
      const b = dock.querySelector('.line'); if (b) dock.style.setProperty('--line', size(b.clientWidth - 20, long(w.lines.map(l => l.code))));
    }
    // The tables beside each other are 15 px; larger when there is room for it on the screen and beside each other.
    const pair = app.querySelector('.pair'), rows = () => new Set([...pair.children].map(e => e.offsetTop)).size; let base = 17;
    if (pair) { pair.style.fontSize = ''; const n = rows(); for (base = 18; base > 15; base--) { pair.style.fontSize = base + 'px'; if (rows() === n && app.scrollHeight <= app.clientHeight) break; pair.style.fontSize = ''; } }
    app.querySelectorAll('table').forEach(t => { t.style.fontSize = ''; const k = t.parentNode.clientWidth / t.offsetWidth; if (k < 1) t.style.fontSize = Math.max(least, Math.floor(base * 10 * k) / 10) + 'px'; });
  }
  addEventListener('resize', fit);

  /** One circle for each card: empty when new, half full on its way, full when it is known well. */
  const circle = (c, text) => '<i class="' + L.level(progress.cards[c.id]) + '">' + (text || '') + '</i>';
  const topic = p => { const seen = p.cards.filter(c => L.level(progress.cards[c.id])).length; return '<button class="item" data-pack="' + esc(p.id) + '"><b>' + esc(p.title) + '</b><span>' + esc(p.about) + '</span><span class="dots" aria-hidden="true">' + p.cards.map(c => circle(c)).join('') + '</span><span class="gone">' + seen + ' of ' + many(p.cards.length, 'card') + ' read</span></button>'; };
  function home() {
    if (waiting) { const had = new Set(cards.map(c => c.id)); arrived = arrived.concat(waiting.filter(c => !had.has(c.id)).map(c => c.subject)); cards = waiting; waiting = null; if (!whole()) set = null; }
    const now = study(), here = L.bookmark(mine(), progress);
    screen('<h1>Code Cards</h1>' + (broken ? '<div class="say wrong"><b class="top">Your progress file could not be read.</b>It was kept as progress-unreadable.json. You can restore a backup under More.</div>' : '') +
      (arrived.length ? '<div class="say right" id="new"><b>' + esc(L.news(arrived.length, [...new Set(arrived)])) + '</b></div>' : '') +
      '<div class="study" role="group" aria-label="Study today">' + L.subjects(cards).map(s => '<button data-study="' + esc(s) + '" aria-pressed="' + (s === now) + '">' + esc(s) + '</button>').join('') + '</div>' +
      '<div class="three"><button id="b-find">Look up</button><button id="b-learn">Ask me</button><button id="b-more">More</button></div>' + L.chapters(cards, now).map(topic).join(''),
      here ? main('b-read', (progress.place || {})[now] === here.id ? 'Read on: ' + here.pack.title : 'Read ' + now) : '');
    on('b-read', () => go('read', { id: here.id, from: 'home' })); on('b-learn', () => ask()); on('b-find', () => { top = 0; go('find'); }); on('b-more', () => go('more'));
    app.querySelectorAll('[data-study]').forEach(b => b.onclick = () => { if (save(Object.assign({}, progress, { study: b.dataset.study }))) { arrived = []; draw(); } });
    app.querySelectorAll('[data-pack]').forEach(b => b.onclick = () => { top = 0; go('pack', { pack: b.dataset.pack }); });
  }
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
  const whole = () => !set || set.ids.every(byId);
  /** "Ask me": goes on with the set that was left, else starts one; when nothing is to be asked it says so. `from`: only this topic. */
  function ask(from) {
    if (!from && set && set.study === study() && set.done < set.ids.length) return next();
    const some = from ? inPack(from) : mine(), nx = L.next(some, progress); if (L.nextSet(some, progress, today(), SIZE).length) start(from); else message('Nothing to ask now', (nx ? 'The next question comes ' + L.when(nx, today()) + '. ' : '') + 'You can read every card at any time.');
  }
  function start(from) { arrived = []; set = { ids: L.nextSet(from ? inPack(from) : mine(), progress, today(), SIZE), done: 0, missed: [], study: study(), pack: from }; at = {}; next(); }
  /** Back to where a card was opened: 'home', 'find', 'end' or 'pack:' and the topic. */
  const up = from => from.startsWith('pack:') ? go('pack', { pack: from.slice(5) }) : go(from), list = from => ({ home: 'Home', find: 'Look up', end: 'Result' }[from] || 'Topic');
  /** The cards that ‹ and Next go through: what was found, what was missed, else the whole subject. */
  const line = () => (at.from === 'find' ? [].concat(...found()) : at.from === 'end' ? set.missed.map(byId) : cards.filter(c => c.subject === byId(at.id).subject)).filter(c => c.id === at.id || !gone(c));
  /** The card `by` places further on, or undefined. */
  const near = by => { const l = line(); return l[l.findIndex(c => c.id === at.id) + by]; };
  /** Reads the next card or the one before. After the last one of a subject reading begins again at its first. */
  function turn(by) {
    const c = near(by), from = at.from, last = byId(at.id); if (c) return go('read', { id: c.id, from: from.startsWith('pack:') ? 'pack:' + c.pack.id : from });
    if (from !== 'find' && from !== 'end') { const place = Object.assign({}, progress.place); delete place[last.subject]; save(Object.assign({}, progress, { place })); }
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
    go('answer', { id: c.id, from: at.from, pick: right ? -1 : x.wrong, before });
    el('live').textContent = (right ? 'Right. ' : 'Not this time. ') + 'The answer is ' + c.right;
  }
  function answer() {
    const c = byId(at.id);
    explain(c, at.pick < 0 ? null : c.wrong[at.pick], bar(at.from ? 'Card' : 'Home', place(c), '<button class="link" id="b-undo">Undo</button>'), main('b-next', then()));
    on('b-next', next);
    on('b-undo', () => { if (!undo(c.id)) return; if (!at.from) set.done--; go('question', { id: c.id, from: at.from, open: true }); });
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
  const build = (id, from) => go('write', { id, from, built: [], out: [], order: L.offer(byId(id), (progress.cards[id] || {}).seen || 0), missed: !from && set.missed.includes(id) });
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
  function read() {
    const c = byId(at.id), from = at.from, p = progress.cards[c.id] || {}, stay = from !== 'find' && from !== 'end', before = near(-1);
    if (p.read !== today() || stay && (progress.place || {})[c.subject] !== c.id) save(L.read(progress, c, today(), stay));
    explain(c, null, bar(list(from), esc(c.subject)), (before ? '<button id="b-before" aria-label="The card before">‹</button>' : '') + main('b-next', near(1) ? 'Next' : 'Finish')); if (before) dock.firstChild.className = 'turn';
    on('b-next', next); on('b-before', () => turn(-1)); on('b-ask', () => go('question', { id: at.id, from })); on('b-write', () => build(at.id, from));
  }
  /** The code to explore: its lines, and what other code would give. After a question first the answer and why; `w` is the wrong choice that was picked.
   * A card that is read begins with its function and its code, and why stands below the code. */
  function explain(c, w, head, foot) {
    const same = (a, b) => a.code.join('\n') === b.code.join('\n');
    const more = c.whatif.filter(x => !w || !same(x, w)).map(x => [x.label.replace(/\??$/, '?'), x, x.say]).concat(c.wrong.filter(x => x !== w && !c.whatif.some(y => same(x, y))).map(x => ['When is it ' + x.text + '?', x, x.why]));
    if (w) more.unshift(['Your ' + w.text, w, (c.whatif.find(x => same(x, w)) || {}).say]);
    const calm = at.view === 'read', mates = inPack(c.pack.id), chips = '<div class="chips">' + [['The code']].concat(more).map((x, i) => '<button data-t="' + i + '">' + esc(x[0]) + '</button>').join('') + '</div><div id="ex"></div>';
    if (calm) screen(head + '<p class="dim" id="where">' + esc(c.pack.title) + ' · ' + (mates.indexOf(c) + 1) + ' of ' + mates.length + '</p><h2>' + esc(c.topic) + '</h2><p>' + esc(c.title) + '</p>' + chips +
      '<div class="try' + (c.write ? ' two' : '') + '"><button id="b-ask">Ask me this card</button>' + (c.write ? '<button id="b-write">Write it</button>' : '') + '</div>' + doubt(c), foot);
    else screen(head + '<h2>' + esc(c.title) + '</h2><p>' + asked(c) + '</p>' + (w ? '<div class="say wrong" id="miss"><b>✗ ' + esc(w.text) + '</b> ' + say(w.why) + '</div>' : '') +
      '<div class="say right" id="why"><b>✓ ' + esc(c.right) + '</b> ' + say(c.why) + '</div>' + chips + doubt(c), foot);
    const tab = i => {
      at.tab = i; app.querySelectorAll('[data-t]').forEach((b, j) => b.setAttribute('aria-pressed', i === j));
      if (!i) steps(c, at.step === undefined ? c.steps.length - 1 : at.step);
      else { const [, x, text] = more[i - 1]; el('ex').innerHTML = code(c, x.code, c.code) + (text ? '<p>' + say(text) + '</p>' : '') + (there(x) ? beside(c, result(x, old(c, x, c.steps[0].cols))) : x.stop ? '<p class="words">' + who(c) + ' stops: ' + esc(x.stop) + '.</p>' : ''); fit(); }
    };
    app.querySelectorAll('[data-t]').forEach((b, i) => b.onclick = () => { tab(i); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); keep(); });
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
  const found = () => { const hit = L.find(cards, words), own = c => c.subject === study(); return [hit.filter(own), words.trim() ? hit.filter(c => !own(c)) : []]; };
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
    screen(bar(at.up ? 'Look up' : 'More') + '<h1>New idea</h1><p>Copilot writes five cards about it and R runs them. Only for the tidyverse; for the other languages ask Claude.</p>' +
      '<label for="topic">What should the cards be about?</label><input id="topic" maxlength="120" placeholder="joins that repeat rows"><label for="more">What confuses you? (optional)</label><textarea id="more" maxlength="1500"></textarea><h3>What happens next</h3>' +
      '<p>1. On GitHub, submit the request. It is already filled in, and everyone can read it, so write nothing private.</p><p>2. After some minutes, tell Claude: “check the new cards”. Claude reads and corrects them.</p><p>3. The app downloads them the next time you open it.</p>', main('b-send', 'Open GitHub to send it'));
    [el('topic'), el('more')].forEach((x, i) => { x.value = draft[i]; x.oninput = () => { draft[i] = x.value; keep(); }; });
    on('b-send', () => {
      const r = L.idea(draft[0], draft[1]); if (r.error) return message('Not yet', r.error);
      if (!A) return message('Only in the app', 'Ideas are sent from the installed app.');
      if (!A.openIdea(r.title, r.body)) message('Not opened', 'This phone has no browser.');
    });
  }
  function more() {
    const end = A ? A.tokenEnd() : '', inApp = f => () => A ? f() : message('Only in the app', 'This works in the installed app.');
    screen(bar('Home') + '<h1>More</h1>' + item('id="b-check"', 'Check for new cards', 'The app also looks each time it opens') + item('id="b-idea"', 'New idea', 'Ask for cards about something') + item('id="b-share"', 'Share what I got wrong', 'To ask for cards on it') + item('id="b-backup"', 'Save a backup') + item('id="b-restore"', 'Restore a backup') + item('id="b-token"', 'Copilot token', end ? 'Saved, ends in ' + end : 'Not on this phone'));
    on('b-check', inApp(() => check(true))); on('b-idea', () => go('idea')); on('b-token', () => go('token')); on('b-restore', inApp(() => A.openFile()));
    on('b-backup', inApp(() => A.saveFile('code-cards-' + today() + '.json', L.writeBackup(progress, today()))));
    on('b-share', () => A ? A.share(L.summary(cards, progress)) : message('What you got wrong', L.summary(cards, progress)));
  }
  function token() {
    const end = A ? A.tokenEnd() : '';
    screen(bar('More') + '<h1>Copilot token</h1><p>GitHub Copilot needs it to write new cards. It stays on this phone and is not in your backups. Copilot runs on GitHub, so the token must be added there once too.</p>' +
      (end ? '<div class="say right" id="has"><b class="top">Token saved</b>It ends in ' + esc(end) + '</div><p>On GitHub’s page, Name is COPILOT_TOKEN and Secret is what was copied.</p>' + item('id="b-copy"', 'Copy token') + item('id="b-remove"', 'Remove token') + '<h3>Replace it</h3>' : '') +
      '<input id="token" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…" aria-label="Copilot token">' + (end ? item('id="b-save"', 'Save token') : ''), end ? main('b-github', 'Copy and open GitHub') : main('b-save', 'Save token'));
    on('b-save', () => {
      if (!A) return message('Only in the app', 'The token is kept by the installed app.');
      if (A.saveToken(el('token').value)) draw(); else message('Not saved', 'A Copilot token starts with github_pat_ and has only letters, digits and _ after it.');
    });
    el('token').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); el('b-save').click(); } };
    on('b-copy', () => A.copyToken(false) ? message('Copied', 'Paste it where you need it.') : message('Not copied', 'The token could not be read.'));
    on('b-github', () => { if (!A.copyToken(true)) message('Not copied', 'The token could not be read.'); });
    on('b-remove', () => message('Remove the token?', 'Only from this phone. On GitHub it keeps working until you delete it there.', 'Remove', () => { if (A.removeToken()) draw(); }));
  }
  const views = { home, pack, question, answer, write, read, end, find, idea, more, token };
  /** One step up, the same for ‹ and for the phone's own back. False on home: the app closes. */
  function back() {
    if (at.view === 'home') return false;
    if (at.from && at.view !== 'read') go('read', { id: at.id, from: at.from }); else if (at.from) up(at.from); else go(at.up || (at.view === 'token' || at.view === 'idea' ? 'more' : 'home'));
    return true;
  }

  // New cards: the list first, then each pack one by one; the list is kept only when every pack is here.
  const answers = {};
  const call = (event, f) => new Promise((yes, no) => { answers[event] = (ok, text) => ok ? yes(text) : no(new Error(text)); f(); });
  window.onFeed = (ok, text) => answers.onFeed && answers.onFeed(ok, text);
  window.onPack = (ok, text) => answers.onPack && answers.onPack(ok, text);
  async function check(asked) {
    if (checking) { if (asked) message('Checking', 'The app is looking for new cards now.'); return; }
    checking = true;
    try {
      const text = await call('onFeed', () => A.feedIndex()), r = L.readFeed(text);
      if (r.error) throw new Error(r.error);
      for (const p of r.packs) await call('onPack', () => A.feedPack(p.file, p.sha256));
      if (!A.feedKeep(text)) throw new Error('The phone could not save them. Is its storage full?');
      const had = new Set(cards.map(c => c.id)); waiting = await packs();
      const n = waiting.filter(c => !had.has(c.id)).length;
      if (at.view === 'home' && !dlg.open) draw();
      if (asked) message(n ? L.news(n) : 'No new cards yet', n ? 'They wait on the first screen.' : 'You have all the cards that were checked so far.');
    } catch (e) { if (asked) message('No new cards now', e.message); }
    checking = false;
  }
  /** Every pack: those in the app, then the downloaded ones. A downloaded copy of the same pack is the newer one. */
  async function packs() {
    const files = (await (await fetch('packs/index.json')).json()).packs, inApp = new Set(files), more = A && A.feedRead('index.json');
    if (more) for (const p of L.readFeed(more).packs || []) if (!files.includes(p.file)) files.push(p.file);
    const all = [];
    for (const f of files) {
      const got = A ? L.readPack(A.feedRead(f)) : [];
      all.push(got.length ? got : inApp.has(f) ? L.readPack(await (await fetch('packs/' + f)).text()) : []);
    }
    return L.merge(all);
  }

  // Called by Java.
  window.onBack = () => { if (dlg.open) { dlg.close(); return true; } return back(); };
  window.onFile = (ok, text) => {
    if (!ok) return message('That did not work', text);
    const r = L.readBackup(text); if (r.error) return message('Not restored', r.error);
    message('Replace your progress?', 'The backup from ' + (r.saved || 'an unknown day') + ' has ' + many(Object.keys(r.progress.cards).length, 'card') + '. What you have now is replaced.', 'Replace', () => { if (save(r.progress)) { broken = false; set = null; go('home'); } });
  };
  window.onSaved = (ok, text) => message(ok ? 'Backup saved' : 'Not saved', text);

  (async function () {
    try {
      cards = await packs();
      const text = load();
      if (text) { const r = L.readBackup('{"app":"code-cards","progress":' + text + '}'); if (r.error) { broken = true; if (A) A.keepUnreadable(); } else progress = r.progress; }
      try { const s = JSON.parse(A ? A.place() : ''); ({ at, set, draft, words, top } = s); if (!whole() || set && !set.study) throw 0; draw(); } // where the user was before the page was closed by the phone
      catch (e) { at = { view: 'home' }; set = null; draft = ['', '']; words = ''; top = 0; draw(); }
      if (A) check(false);
    } catch (e) { app.innerHTML = '<div><h1>Code Cards</h1><p>The cards could not be opened.</p><p>' + esc(e) + '</p></div>'; }
  })();
})();
