// Cards and texts in one Feed, and how each leads to the other. The cards' own screens are in cards/app.js; here is what the reader does with them.
// One subject is studied. Its cards stand between the texts, and texts about it rise (Ranker.withStudy). A text shows the cards of the functions it names, a card
// shows the text behind it, and when cards were read, the text behind them comes into the Feed. What is kept, a card or a text, is in the Stash and comes
// back to be read again. Nothing asks and nothing counts. Whatever is open lies over the four tabs, and one Back takes it away.
var C = null; // the cards, or null when this page has none: the reader works without them

function learnStart() {
  if (!window.Cards || !window.CardScreens) return;
  C = CardScreens($('cards').attachShadow({ mode: 'open' }), window.Cards, { close: cardsClose, page: openPage, study: studied, news: cardsNew, tell: function (t) { swBar(t, false); } });
  window.cardEvent = C.event;
  studied();
  if (C.left) { pgStack.push({ cards: true }); overShow(); C.redraw(); } // the phone had closed the app while a card was open
}
/** Tells the ranking what is studied, and the words of texts about it. */
function studied() { if (A.setStudy) A.setStudy(C.study() || '', C.words().join('\n')); }

// ---- What lies over the tabs: pages and the cards' screens, one on top of the other. Only the last one shows. ----
function over() { return pgStack[pgStack.length - 1]; }
/** Something else is laid over what is open now: its place is kept. */
function overLeave() { var p = over(); if (!p) return; if (p.cards) p.place = C.place(); else p.top = $('pgbody').scrollTop; }
function overShow() {
  var p = over();
  $('cards').style.display = p && p.cards ? 'block' : 'none'; $('pg').style.display = p && !p.cards ? 'flex' : 'none';
  [].forEach.call(document.body.children, function (e) { if (e.id !== 'cards' && e.id !== 'pg') e.inert = !!p; }); // what is covered is out of reach for a screen reader too
  if (p && p.cards) { if (p.place) C.again(p.place); } else if (p) pgPaint();
  backState();
}
/** Opens the cards' screens; show draws what is wanted there. */
function openCards(show) { if (!C) return; overLeave(); pgStack.push({ cards: true }); overShow(); show(); }
/** Opens one card. from: 'feed', 'back' (it came back to be read again), 'stash' or 'text'; ids: the cards that Next goes through, else the whole subject. */
function openCard(id, from, ids) { openCards(function () { C.open(id, from, ids); }); }
/** The cards' screens go away; what was under them shows again. */
function cardsClose() {
  var p = over(); if (!p || !p.cards) return;
  pgStack.pop(); C.closed(); overShow(); if (over()) return;
  if (tab === 'feed') return feedRefill(); // cards were read: those further down in the Feed make room for the next ones
  if (document.querySelector('.card.open')) return;
  var m = document.querySelector('main'), y = m.scrollTop; render(); m.scrollTop = y; // what was kept or let go, or the subject, may have changed
}

// ---- In the Feed ----
// One place before the first text and one after every fourth. Every second place is for something that comes back to be read again, a kept card and a passage
// of a kept text in turn; all others are for the next card of the subject. When the texts are at their end, cards go on. A filter leaves only texts, or only cards.
var EVERY = 4, mix = { next: [], back: [], at: 0 };
/** had: what stands in the Feed already, by its id, when only the rest of it is put together anew. */
function mixStart(had) {
  var plain = !fCount(), only = fF.type === 'cards', q = only ? fF.query.trim() : '', free = function (x) { return !(had && had[x.id]); }, i;
  var cards = C && (plain || only && !q) ? C.returning() : [], notes = plain ? J(A.recall ? A.recall() : '[]') : [], ids = cards.map(function (x) { return x.id; }), back = [];
  for (i = 0; i < Math.max(cards.length, notes.length); i++) { if (cards[i]) back.push(cards[i]); if (notes[i]) back.push({ id: 'note ' + notes[i].id, note: notes[i] }); }
  mix = { next: (!C ? [] : q ? C.find(q) : plain || only ? C.coming() : []).filter(free), back: back.filter(free), ids: ids, at: 0, only: only, found: !!q, guide: C && plain && !(had && had.guide) ? C.behind() : null };
}
function mixLeft() { return mix.next.length + mix.back.length > 0; }
/** What stands at the next place, or null when nothing is left. */
function mixNext() {
  var again = mix.back.length && (mix.only || mix.at % 2 || !mix.next.length), x = again ? mix.back.shift() : mix.next.shift(); mix.at++;
  var c = !x ? null : x.note ? noteCard(x.note) : learnCard(x, again ? mix.ids : mix.found ? [] : null); if (c) c.place = x.id; return c;
}
/** n texts stand in the list now. The text behind the cards comes after two of them, one each time the Feed is drawn. */
function putCards(list, before, n) {
  while (mix.at * EVERY <= n) { var c = mixNext(); if (!c) break; list.insertBefore(c, before); }
  if (mix.guide && n >= Math.min(2, fItems.length)) { var g = guideCard(mix.guide); g.place = 'guide'; list.insertBefore(g, before); mix.guide = null; }
}
/** After the last text: three more cards. The first time a line says that the texts are at their end. */
function mixMore(list, end, line) {
  if (!mix.only && !mix.told && line) list.insertBefore(el('div', 'empty', line), end); mix.told = true;
  for (var i = 0; i < 3; i++) { var c = mixNext(); if (c) list.insertBefore(c, end); }
}
/** A card in the Feed: its function, its code, why, and what the code gives. ids: the cards it stands among, when it came back or was searched for. */
function learnCard(x, ids) {
  var c = el('div', 'card learn'), m = el('div', 'meta'), box = el('div'), came = ids && ids.length, old;
  m.appendChild(el('b', null, x.subject)); m.appendChild(el('span', null, x.pack)); m.appendChild(el('span', null, '\u2713 run in ' + x.ran)); c.appendChild(m);
  c.appendChild(el('h3', 'fn', x.topic));
  if (came) { var row = el('div', 'pills'); row.appendChild(pill('\u21BA you kept this', 'like')); c.appendChild(row); }
  c.appendChild(box); c.paint = function () { readWatch(C.brief(box, x.id), function () { C.seen(x.id, !!ids); }); }; c.paint();
  c.onclick = function () { openCard(x.id, ids ? 'back' : 'feed', came ? ids : undefined); };
  swipeable(c, { id: x.id, hold: slides, own: {
    go: function (right) { old = C.entry(x.id); if (right) C.keep(x.id); else C.skip(x.id); return right ? 'Kept. It comes back tomorrow.' : came ? 'It stays in your Stash and comes back no more.' : 'Skipped'; },
    undo: function () { C.put(x.id, old); } } }, function () { return false; });
  return c;
}
/** Is the finger on a table or a code that itself moves sideways? */
function slides(e) { var t = e.composedPath && e.composedPath()[0], b = t && t.closest && t.closest('.box,.code'); return !!b && b.scrollWidth > b.clientWidth + 1; }
/** The text behind the cards that were read. Opened or swiped it does not come again; swiped right it is in the Stash. */
function guideCard(t) {
  var c = el('div', 'card'), m = el('div', 'meta'), row = el('div', 'pills');
  m.appendChild(el('b', null, t.by)); if (t.mins) m.appendChild(el('span', null, t.mins + ' min')); c.appendChild(m); c.appendChild(el('h3', null, t.title));
  row.appendChild(pill('\u21BA behind cards you read: ' + t.cards.slice(0, 2).join(', '), 'like')); c.appendChild(row);
  c.onclick = function () { C.text(t.url, true); openPage(t.url); }; var kept = false;
  swipeable(c, { id: t.url, own: {
    go: function (right) { kept = right; C.text(t.url, true); return right ? 'Kept' : 'It will not come again.'; },
    end: function () { if (kept && A.keepPage) A.keepPage(t.url, t.title, ''); }, undo: function () { C.text(t.url, false); } } }, function () { return false; });
  return c;
}
/** A passage of a text you kept, or a question about it with its answer, to be read again. */
function noteCard(n) {
  var c = el('div', 'card'), m = el('div', 'meta'), row = el('div', 'pills'), a = el('p', null, n.back), foot = el('div', 'acts'), src = el('div', 'asksrc', n.title + (n.link ? ' \u203A' : '')), no = el('button', 'btn quiet', 'Not useful');
  m.appendChild(el('b', null, n.source)); c.appendChild(m); row.appendChild(pill('\u21BA you kept this', 'like')); c.appendChild(row);
  if (n.front) c.appendChild(el('h3', null, n.front)); a.style.whiteSpace = 'pre-wrap'; c.appendChild(a);
  if (n.link) src.onclick = function () { openPage(n.link); }; src.style.flex = '1'; foot.appendChild(src);
  no.onclick = function () { if (A.recallDrop) A.recallDrop(n.id); gone(c); }; foot.appendChild(no); c.appendChild(foot); // this one goes for good; the text and its other passages stay
  readWatch(foot, function () { A.recallAnswer(n.id, true); });
  return c;
}
/** Puts the Feed together anew below the edge of the screen: new texts have come, or cards were read. What is on the screen and above it stays, so nothing
 * jumps under the eyes. */
function feedRefill() {
  var list = $('feedlist'), low = document.querySelector('main').getBoundingClientRect().bottom, had = {}, texts = [], places = 0;
  [].slice.call(list.children).forEach(function (c) {
    var below = c.className === 'empty' || c.getBoundingClientRect().top > low, step = c.text && c.text.path;
    if (below) { if (step) fPath = { card: c.text, slot: 0 }; c.remove(); return; }
    if (c.text && !step) { had[c.text.id] = 1; texts.push(c.text); } if (c.place) { had[c.place] = 1; if (c.place !== 'guide') places++; }
  });
  mixStart(had); mix.at = places; fItems = texts.concat(feedAsk().filter(function (x) { return !had[x.id]; })); fShown = texts.length;
  list.appendChild(feedEnd(null)); putCards(list, $('fend'), fShown); feedMore();
}
/** New cards have come from GitHub: one line above the Feed opens them. */
var newIds = [], newOf = [];
function cardsNew(list) {
  list.forEach(function (c) { newIds.push(c.id); if (newOf.indexOf(c.subject) < 0) newOf.push(c.subject); });
  var b = $('newcards'), x = el('button', 'lrow', Logic.news(newIds.length, newOf) + ' \u203A'); b.textContent = '';
  x.onclick = function () { var ids = newIds; newIds = []; newOf = []; b.textContent = ''; openCard(ids[0], 'back', ids); }; b.appendChild(x);
}

// Something in the Feed that was on the screen for four seconds, with nothing over it, was read.
var readObs = null, READ = 4;
function readWatch(e, f) {
  if (!window.IntersectionObserver) return;
  if (!readObs) readObs = new IntersectionObserver(function (es) { es.forEach(function (x) {
    var t = x.target; clearInterval(t.beat); if (x.intersectionRatio < 0.6) return;
    t.beat = setInterval(function () {
      if (!t.isConnected) return clearInterval(t.beat);
      if (over() || document.hidden || ++t.secs < READ) return; clearInterval(t.beat); if (readObs) readObs.unobserve(t); t.done();
    }, 1000);
  }); }, { root: document.querySelector('main'), threshold: [0, 0.6] });
  e.secs = 0; e.done = f; readObs.observe(e);
}
function readReset() { if (readObs) readObs.disconnect(); readObs = null; }

// ---- In the Stash, in the search, and under a text ----
/** A card in a list: its function and what it says. */
function learnRow(x, from, ids, tag) {
  var c = el(tag || 'div', tag ? 'lrow' : 'card'), m = el('div', 'meta'); m.appendChild(el('b', null, x.subject)); m.appendChild(el('span', null, x.pack)); if (x.kept && from !== 'text') m.appendChild(el('span', null, '\u2713 kept'));
  if (!tag) c.appendChild(m); c.appendChild(el(tag ? 'b' : 'h3', 'fn', x.topic)); c.appendChild(el(tag ? 'span' : 'p', tag ? '' : 'ex', x.title));
  c.onclick = function (e) { e.stopPropagation(); openCard(x.id, from, ids); };
  return c;
}
/** The cards with these words, above the passages of the Stash: three, and the others at a tap. */
function searchCards(box, q) {
  var xs = C ? C.find(q) : [], ids = xs.map(function (x) { return x.id; }); if (!xs.length) return;
  box.appendChild(el('div', 'label', xs.length + (xs.length === 1 ? ' card' : ' cards')));
  xs.slice(0, 3).forEach(function (x) { box.appendChild(learnRow(x, 'stash', ids)); }); if (xs.length <= 3) return;
  var all = el('button', 'btn', 'All ' + xs.length + ' cards'); all.style.marginBottom = '12px';
  all.onclick = function () { all.remove(); xs.slice(3).forEach(function (x) { box.appendChild(learnRow(x, 'stash', ids)); }); }; box.appendChild(all);
}
/** At the end of a text: the cards of the functions it names, and those of its functions that no card has yet. text: where it stands; into: where the cards go. */
function cardsFor(text, into, title, link) {
  into.textContent = ''; if (!C) return;
  var code = [].map.call(text.querySelectorAll('pre,code'), function (e) { return e.textContent; }), xs = C.named(code, text.textContent), ids = xs.map(function (x) { return x.id; }), none = C.unknown(code).slice(0, 3);
  if (xs.length) { into.appendChild(el('div', 'label', 'Cards for this text')); xs.forEach(function (x) { into.appendChild(learnRow(x, 'text', ids, 'button')); }); }
  if (!none.length) return;
  var names = none.map(function (f) { return f + '()'; }).join(', '), ask = el('button', 'lrow'); ask.appendChild(el('span', null, 'No card yet: ' + names)); ask.appendChild(el('b', null, 'Ask for cards \u203A'));
  ask.onclick = function (e) { e.stopPropagation(); openCards(function () { C.idea(names, 'From the text: ' + title + (link ? '\n' + link : '')); }); }; into.appendChild(ask);
}

// ---- In Topics: what is studied, and the way to all cards ----
function renderStudy() {
  var p = $('study'); p.textContent = ''; p.style.display = C ? '' : 'none'; if (!C) return;
  var row = el('div', 'acts'), all = el('button', 'btn', 'All cards \u203A');
  p.appendChild(el('div', 'label', 'Study now'));
  C.subjects().forEach(function (s) { var on = s === C.study(), b = el('button', 'btn' + (on ? ' main' : ''), s); b.setAttribute('aria-pressed', on); b.onclick = function () { C.choose(s); render(); }; row.appendChild(b); });
  p.appendChild(row); p.appendChild(el('p', 'meta', 'Its cards stand in the Feed, and texts about it move up there.'));
  all.onclick = function () { openCards(C.home); }; p.appendChild(all);
}
/** The theme or the size of the text was changed. */
function learnRedraw(theme) { if (!C) return; var p = over(); if (p && p.cards) C.redraw(); if (theme) document.querySelectorAll('#feedlist .learn').forEach(function (c) { c.paint(); }); }
