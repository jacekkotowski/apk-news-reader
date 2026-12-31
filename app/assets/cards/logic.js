// What to show and when. No page and no Android in here, so code-cards/tests/logic_test.js runs it on a PC.
// Progress: { format: 1, study: "SQL", cards: { "tv-001": { box, due, seen, right, last, pick, hidden, turn, wrote } } }, keyed by the card's
// permanent id, so new versions and new packs never touch what was learned. study: the subject that was chosen last. place: { SQL: 'sql-004' }, the
// card that reading goes on with in each subject. read: the day a card was last read; that says nothing about how well it is known. turn: how the card comes
// next, 'read' or 'write', missing until it was written once. pick: the last choice in reading; wrote: the wrong line that was tapped last in writing.
// kept: when it was kept, in ms (it is in the Stash); again: the day it comes back to be read, step: how often it came back; skip: swiped left, the Feed leaves it out; star: it stands first in the Stash.
// texts: { address: day }, the texts behind the cards that were opened or swiped away.
(function (root) {
  const DAYS = [1, 3, 7, 21, 60];            // box 0..4: days until the card comes back
  const empty = () => ({ format: 1, cards: {} });
  const day = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  function addDays(s, n) { const p = s.split('-').map(Number); return day(new Date(p[0], p[1] - 1, p[2] + n, 12)); }

  /** The state after an answer: right moves one box up, wrong goes back to the first. `wrote`: the card was written, not read. */
  function answer(progress, id, right, pick, today, wrote) {
    const old = progress.cards[id] || {}, early = wrote && right && old.due > today; // written before its day: the day stays
    const box = early ? old.box : right ? (old.seen ? Math.min((old.box || 0) + 1, DAYS.length - 1) : 1) : 0;
    const c = Object.assign({}, old, { box, due: early ? old.due : addDays(today, DAYS[box]), seen: (old.seen || 0) + 1, right: (old.right || 0) + (right ? 1 : 0), last: today });
    if (!wrote) c.pick = pick; else if (right) delete c.wrote; else c.wrote = pick;
    if (wrote || old.turn) c.turn = right === !!wrote ? 'read' : 'write'; // right: the other way round next time; wrong: the same again
    return put(progress, id, c);
  }
  /** The progress with one card changed. */
  const put = (progress, id, c) => Object.assign({}, progress, { cards: Object.assign({}, progress.cards, { [id]: c }) });
  const hide = (progress, id, hidden) => put(progress, id, Object.assign({}, progress.cards[id], { hidden }));
  /** The card was read. Nothing is counted: a card that was only read is still new to the questions. `stay`: reading goes on here next time.
   * A kept card that was to come back today has done so: it comes again later, each time after a longer wait. */
  function read(progress, card, today, stay) {
    const c = Object.assign({}, progress.cards[card.id], { read: today }); if (c.again && c.again <= today) { c.step = (c.step || 0) + 1; c.again = addDays(today, DAYS[Math.min(c.step, DAYS.length - 1)]); }
    return Object.assign(put(progress, card.id, c), stay ? { place: Object.assign({}, progress.place, { [card.subject]: card.id }) } : {});
  }
  /** Keep a card, as an article is kept: it is in the Stash, and comes back to be read tomorrow, then after 3, 7, 21 and 60 days. `now` in ms, or 0 to let it go. */
  function keep(progress, id, now) {
    const c = Object.assign({}, progress.cards[id]); delete c.kept; delete c.step; delete c.again; delete c.skip; if (!now) delete c.star;
    return put(progress, id, now ? Object.assign(c, { kept: now, step: 0, again: addDays(day(new Date(now)), DAYS[0]) }) : c);
  }
  /** The star of a kept card: it stands first in the Stash. */
  function star(progress, id, on) { const c = Object.assign({}, progress.cards[id]); delete c.star; if (on && c.kept) c.star = true; return put(progress, id, c); }
  /** Swiped left: a kept card stays in the Stash and comes back no more, any other one is left out of the Feed. */
  function skip(progress, id) { const c = Object.assign({}, progress.cards[id]); if (c.kept) { delete c.again; delete c.step; } else c.skip = true; return put(progress, id, c); }
  /** The kept cards, the newest first, and those that come back today, the longest waiting first. */
  const kept = (cards, progress) => cards.filter(c => (progress.cards[c.id] || {}).kept).sort((a, b) => progress.cards[b.id].kept - progress.cards[a.id].kept);
  const returning = (cards, progress, today) => { const again = c => (progress.cards[c.id] || {}).again; return cards.filter(c => again(c) && again(c) <= today && !progress.cards[c.id].hidden).sort((a, b) => again(a) < again(b) ? -1 : again(a) > again(b) ? 1 : 0); };
  /** What the Feed shows of a subject, one after the other: the cards that were never read, from where reading stopped to the end and round to there; when all were read, the one read longest ago. */
  function coming(cards, progress) {
    const st = c => progress.cards[c.id] || {}, at = cards.findIndex(c => c.id === (progress.place || {})[c.subject]), last = c => [st(c).read, st(c).last].filter(Boolean).sort().pop() || '';
    const round = cards.slice(at + 1).concat(cards.slice(0, at + 1)).filter(c => !st(c).hidden && !st(c).skip && !st(c).again);
    return round.filter(c => !level(st(c))).concat(round.filter(c => level(st(c))).sort((a, b) => last(a) < last(b) ? -1 : last(a) > last(b) ? 1 : 0));
  }
  /** The text to read after these cards: one that stands behind two of them that were read (or behind its only one), first the one whose cards were read last.
   * A text that was opened or swiped away does not come again. guides: a Map from a card's id to its text. */
  function behind(cards, progress, guides) {
    const by = new Map(), done = progress.texts || {}; for (const c of cards) { const g = guides.get(c.id); if (g && !done[g.url]) by.set(g.url, (by.get(g.url) || []).concat(c)); }
    const day = c => { const p = progress.cards[c.id] || {}; return [p.read, p.last].filter(Boolean).sort().pop() || ''; };
    const some = [...by.values()].map(all => ({ text: guides.get(all[0].id), all, read: all.filter(day) })).filter(x => x.read.length >= Math.min(2, x.all.length)).map(x => Object.assign(x, { day: x.read.map(day).sort().pop() }));
    const best = some.sort((a, b) => a.day < b.day ? 1 : a.day > b.day ? -1 : b.read.length - a.read.length)[0]; return best ? Object.assign({ cards: best.read }, best.text) : null;
  }
  /** The text at this address was opened or swiped away; without a day it may come again. */
  function text(progress, url, day) { const texts = Object.assign({}, progress.texts); if (day) texts[url] = day; else delete texts[url]; return Object.assign({}, progress, { texts }); }
  /** Where reading goes on among these cards: the one that was open last, else the first. */
  const bookmark = (cards, progress) => { const open = cards.filter(c => !(progress.cards[c.id] || {}).hidden); return open.find(c => (progress.place || {})[c.subject] === c.id) || open[0]; };
  /** What can be studied, in the order of the packs, and the packs of one subject with their cards. */
  const subjects = cards => [...new Set(cards.map(c => c.subject))];
  const chapters = (cards, subject) => [...new Set(cards.filter(c => c.subject === subject).map(c => c.pack))].map(p => Object.assign({}, p, { cards: cards.filter(c => c.pack === p) }));
  /** How well a card is known: '' new, 'half' read or on its way, 'full' right three times in a row or more. */
  const level = p => !p || !p.seen && !p.read ? '' : p.box > 2 ? 'full' : 'half';
  /** Is the card written this time, not read? First it is read; once that went right it is written, and then the two take turns. */
  const writes = (card, p) => !!(card.write && p && p.seen) && (p.turn ? p.turn === 'write' : p.box > 0);
  /** Was it read well and never written? Then it need not wait for its day. */
  const waits = (card, p) => writes(card, p) && !p.turn;
  /** Ids to show now: cards that are due (longest waiting first), then those to write for the first time, then cards never seen, in pack order. */
  function queue(cards, progress, today) {
    const st = id => progress.cards[id] || {};
    const open = cards.filter(c => !st(c.id).hidden);
    const order = (a, b) => st(a.id).due < st(b.id).due ? -1 : st(a.id).due > st(b.id).due ? 1 : 0, ids = x => x.map(c => c.id);
    const due = open.filter(c => st(c.id).seen && st(c.id).due <= today).sort(order), write = open.filter(c => waits(c, st(c.id)) && st(c.id).due > today).sort(order);
    return { due: ids(due), write: ids(write), fresh: ids(open.filter(c => !st(c.id).seen)) };
  }
  /** The next few cards: what is due first, then what can be written now, then new ones. */
  function nextSet(cards, progress, today, size) { const q = queue(cards, progress, today); return q.due.concat(q.write, q.fresh).slice(0, size); }
  /** A day in words, seen from today. */
  function when(due, today) {
    const n = Math.round((new Date(due + 'T12:00:00') - new Date(today + 'T12:00:00')) / 864e5);
    return n <= 0 ? 'today' : n === 1 ? 'tomorrow' : 'in ' + n + ' days';
  }
  /** Cards that hold every word of the question, those with all of them in the title or the code first. */
  function find(cards, text) {
    const words = String(text).toLowerCase().split(/\s+/).filter(Boolean), has = t => words.every(w => t.includes(w));
    const head = c => [c.title, c.topic, c.subject].concat(c.code).join(' ').toLowerCase();
    const all = c => [head(c), c.ask, c.why].concat(...c.wrong.map(w => w.code.concat(w.why)), ...c.whatif.map(w => w.code.concat(w.label, w.say)), c.write ? [c.write.goal, c.write.why].concat(...c.write.lines.map(l => l.code.concat(l.why))) : []).join(' ').toLowerCase();
    const hit = cards.filter(c => has(all(c)));
    return hit.filter(c => has(head(c))).concat(hit.filter(c => !has(head(c))));
  }
  /** For each line: is it not in the other code? A pipe, a plus or a comma at the end does not count as a change. */
  function changed(lines, other) { const bare = l => l.replace(/\s*(\|>|,|\+)\s*$/, ''), set = new Set(other.map(bare)); return lines.map(l => !set.has(bare(l))); }
  /** The day the next card comes back, or null. */
  function next(cards, progress) {
    const d = cards.map(c => progress.cards[c.id]).filter(c => c && c.seen && !c.hidden).map(c => c.due).sort();
    return d.length ? d[0] : null;
  }
  /** The same list in an order that depends only on the key. */
  function mix(list, key) {
    const all = list.slice(); let h = 2166136261; for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    for (let i = all.length - 1; i > 0; i--) { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; const j = Math.floor(h / 4294967296 * (i + 1)); const t = all[i]; all[i] = all[j]; all[j] = t; }
    return all;
  }
  /** Choices in an order that changes with each showing, so the place of the answer cannot be learned. */
  const choices = (card, seen) => mix([{ text: card.right, right: true }].concat(card.wrong.map((w, i) => ({ text: w.text, wrong: i }))), card.id + ':' + seen);
  /** "Write it": the numbers of the lines to choose from, in an order that changes too. */
  const offer = (card, seen) => mix(card.write.lines.map((l, i) => i), card.id + ' write ' + seen);
  /** What R gave when this line was put after the built ones: { ok, done, a table or stop }. */
  const tap = (write, built, line) => write.tries.find(t => t.line === line && t.built.join() === built.join());
  /** The code with these lines in it, in parts: what is given before them, each line, what is given after them. A pipe or a comma ends every line that `more` lines follow. */
  const written = (write, built, more) => [write.first].concat(built.map((n, i) => { const l = write.lines[n].code.map(x => write.indent + x); l[l.length - 1] += more || i < built.length - 1 ? write.sep : write.end; return l; }), [write.last]);
  /** How many rows a table has; the total of a report is none of them. */
  const rows = t => t.rows.length - (t.rows.length > 1 && t.rows[t.rows.length - 1][0] === 'Total' ? 1 : 0);
  /** What keeps a result from being the goal, in one sentence; for a picture only what R warned of, the eye sees the rest. `who` ran the code. */
  function differs(mine, goal, who) {
    if (mine.stop) return (who || 'R') + ' stops: ' + mine.stop + '.';
    if (mine.part) return ''; if (mine.words) return 'This is ' + mine.words + '.';
    if (!mine.cols || !goal.cols) return mine.says ? (who || 'R') + ' warns: ' + mine.says : '';
    const n = rows(mine), all = mine.rows.length, not = (a, b) => a.filter(c => !b.includes(c)).join(' and no column ');
    if (all !== goal.rows.length) return 'This gives ' + n + (n === 1 ? ' row' : ' rows') + ', the goal has ' + rows(goal) + '.';
    if (not(goal.cols, mine.cols)) return 'There is no column ' + not(goal.cols, mine.cols) + '.';
    if (not(mine.cols, goal.cols)) return 'The goal has no column ' + not(mine.cols, goal.cols) + '.';
    const cells = []; for (const [j, c] of goal.cols.entries()) for (let i = 0; i < all; i++) { const a = mine.rows[i][mine.cols.indexOf(c)], b = goal.rows[i][j]; if (a !== b) cells.push([MISSING.test(a), c + ' is ' + a + (i >= n ? ' in the total' : n > 1 ? ' in row ' + (i + 1) : '') + ', the goal has ' + b + '.']); }
    return (cells.find(x => !x[0]) || cells[0] || [0, 'The columns stand in another order.'])[1]; // a missing value may only mean that a later line fills it
  }
  const MISSING = /^(NA|NULL|blank|null)$/; // in R, SQL, DAX and M
  /** A backup file's text -> progress, or an error in words. Only known fields are kept. */
  function readBackup(text) {
    let o; try { o = JSON.parse(text); } catch (e) { return { error: 'This file is not a Code Cards backup.' }; }
    if (!o || o.app !== 'code-cards' || !o.progress || typeof o.progress.cards !== 'object' || !o.progress.cards) return { error: 'This file is not a Code Cards backup.' };
    if (o.progress.format !== 1) return { error: 'This backup is from a newer version of the app.' };
    const cards = {};
    for (const id of Object.keys(o.progress.cards)) {
      const c = o.progress.cards[id];
      if (!/^[a-z]+-\d{3}$/.test(id) || !c || typeof c !== 'object') continue;
      const k = {};
      for (const f of ['box', 'seen', 'right', 'kept', 'step']) if (Number.isInteger(c[f]) && c[f] >= 0) k[f] = c[f];
      for (const f of ['due', 'last', 'read', 'again']) if (/^\d{4}-\d\d-\d\d$/.test(c[f])) k[f] = c[f];
      if (typeof c.pick === 'string') k.pick = c.pick.slice(0, 80);
      if (c.turn === 'read' || c.turn === 'write') k.turn = c.turn;
      if (typeof c.wrote === 'string') k.wrote = c.wrote.slice(0, 200);
      for (const f of ['hidden', 'skip', 'star']) if (c[f] === true) k[f] = true;
      if (k.box > DAYS.length - 1) k.box = DAYS.length - 1;
      if (k.seen && !k.due) k.due = '2000-01-01';
      cards[id] = k;
    }
    const p = o.progress.place, place = p && typeof p === 'object' ? Object.entries(p).filter(([s, id]) => s.length <= 40 && s !== '__proto__' && /^[a-z]+-\d{3}$/.test(id)).slice(0, 40) : [];
    const t = o.progress.texts, texts = t && typeof t === 'object' ? Object.entries(t).filter(([u, d]) => /^https:\/\/\S{1,300}$/.test(u) && /^\d{4}-\d\d-\d\d$/.test(d)).slice(0, 1000) : [];
    return { progress: Object.assign({ format: 1 }, typeof o.progress.study === 'string' ? { study: o.progress.study.slice(0, 40) } : {}, place.length ? { place: Object.fromEntries(place) } : {}, texts.length ? { texts: Object.fromEntries(texts) } : {}, { cards }), saved: String(o.saved || '') };
  }
  const writeBackup = (progress, today) => JSON.stringify({ app: 'code-cards', saved: today, progress }, null, 1);
  /** What went wrong, in words, to share when asking for new cards. */
  function summary(cards, progress) {
    const missed = [], marked = [];
    for (const c of cards) {
      const p = progress.cards[c.id]; if (!p) continue;
      if (p.seen > (p.right || 0)) missed.push('- ' + c.id + ' ' + c.topic + ' ("' + c.title + '"): right ' + (p.right || 0) + ' of ' + p.seen + (p.pick ? ', last answer ' + p.pick + ', correct ' + c.right : '') + (p.wrote && c.write ? ', wrote ' + p.wrote + ' for "' + c.write.goal + '"' : ''));
      if (p.hidden) marked.push('- ' + c.id + ' ' + c.title);
    }
    return 'Code Cards: what I got wrong\n' + (missed.join('\n') || '- nothing yet') + (marked.length ? '\n\nCards I marked as wrong or unclear\n' + marked.join('\n') : '');
  }
  /** The feed's list -> its packs, or an error in words. */
  function readFeed(text) {
    let o; try { o = JSON.parse(text); } catch (e) { return { error: 'The list of cards could not be read.' }; }
    if (!o || !Array.isArray(o.packs)) return { error: 'The list of cards could not be read.' };
    if (o.format !== 1) return { error: 'These cards need a newer version of the app.' };
    if (!o.packs.every(p => p && /^[a-z0-9-]{1,40}\.json$/.test(p.file) && p.file !== 'index.json' && /^[0-9a-f]{64}$/.test(p.sha256))) return { error: 'The list of cards could not be read.' };
    const words = Object.entries(o.texts && typeof o.texts === 'object' ? o.texts : {}).filter(([k, w]) => k !== '__proto__' && Array.isArray(w) && w.every(x => typeof x === 'string'));
    return { packs: o.packs, guides: guides(o.guides), ideas: ideas(o.ideas), texts: Object.fromEntries(words), ask: Array.isArray(o.ask) ? o.ask.filter(f => typeof f === 'string') : [] }; // texts: for each subject the words that a text about it has; ask: the functions new cards can be asked for
  }
  /** The same idea in other tools: a Map from a card's id to { idea, differs, cards }. One that is not sound is left out. */
  function ideas(list) {
    const by = new Map(), str = x => typeof x === 'string' && x !== '';
    for (const i of Array.isArray(list) ? list : []) if (i && str(i.idea) && str(i.differs) && Array.isArray(i.cards)) for (const id of i.cards) if (str(id) && !by.has(id)) by.set(id, { idea: i.idea, differs: i.differs, cards: i.cards.filter(str) });
    return by;
  }
  /** The cards of an idea in the other subjects: of each subject the first one that is there and was not hidden. */
  function mates(cards, progress, idea, card) {
    const out = []; for (const id of idea ? idea.cards : []) { const c = cards.find(x => x.id === id); if (c && c.subject !== card.subject && !(progress.cards[id] || {}).hidden && !out.some(x => x.subject === c.subject)) out.push(c); }
    return out;
  }
  /** The texts behind the cards: a Map from a card's id to { title, by, url, mins }. One that is not sound is left out. */
  function guides(list) {
    const by = new Map(), str = x => typeof x === 'string' && x !== '';
    for (const g of Array.isArray(list) ? list : []) if (g && str(g.title) && str(g.by) && /^https:\/\/[\w.-]+\/\S*$/.test(g.url) && Array.isArray(g.cards)) for (const id of g.cards) if (!by.has(id)) by.set(id, { title: g.title, by: g.by, url: g.url, mins: Number.isInteger(g.mins) ? g.mins : 0 });
    return by;
  }
  /** A pack's text -> the cards this version can show, each with its subject, language and pack. A card with a missing part is left out, so it can
   * never break the page; without a sound "write" it is only read. A result is a table, `svg` (a picture, first the number of one in the pack; `says`: a warning) or `words`. */
  function readPack(text) {
    let o; try { o = JSON.parse(text); } catch (e) { return []; }
    if (!o || ![1, 2, 3].includes(o.format) || !Array.isArray(o.cards)) return [];
    const str = x => typeof x === 'string', strs = x => Array.isArray(x) && x.length > 0 && x.every(str), pics = Array.isArray(o.pictures) ? o.pictures : [];
    const pack = { id: String(o.id || ''), title: String(o.title || ''), about: str(o.about) ? o.about : '', rules: strs(o.rules) ? o.rules : [] }, subject = str(o.subject) ? o.subject : 'Tidyverse', lang = str(o.lang) ? o.lang : 'R';
    const tab = t => { // is it a result that can be drawn?
      if (!t) return false; if (Number.isInteger(t.svg)) t.svg = pics[t.svg - 1]; if (!str(t.says)) delete t.says;
      return t.svg !== undefined ? str(t.svg) && /^<svg /.test(t.svg) : t.cols === undefined ? str(t.words) && t.words !== '' : strs(t.cols) && Array.isArray(t.rows) && t.rows.every(r => strs(r) && r.length === t.cols.length) && Array.isArray(t.num) && Array.isArray(t.groups) && t.groups.every(str); };
    const list = Array.isArray, ends = (w, built) => { // whatever is tapped has a result, and every right line leads to the end
      const next = w.lines.map((l, i) => i).filter(i => !built.includes(i)).map(i => tap(w, built, i)); return built.length < w.steps && next.every(Boolean) && next.some(t => t.ok) && next.every(t => !t.ok || t.done || ends(w, built.concat(t.line))); };
    const sound = w => w && ['goal', 'why', 'indent', 'sep', 'end'].every(k => str(w[k])) && strs(w.first) && list(w.last) && w.last.every(str) && Number.isInteger(w.steps) && tab(w.result) && (!w.now || str(w.now.stop) || tab(w.now)) && list(w.lines) && w.lines.every(l => l && strs(l.code) && str(l.why)) && list(w.tries) && w.tries.every(t => t && list(t.built) && (str(t.stop) || tab(t))) && ends(w, []);
    return o.cards.filter(c => c && /^[a-z]+-\d{3}$/.test(c.id) && ['topic', 'title', 'ask', 'right', 'why'].every(k => str(c[k])) && strs(c.code) && [c.given, c.model].every(x => x === undefined || strs(x)) &&
      Array.isArray(c.data) && c.data.every(d => tab(d) && strs(d.cols) && str(d.name)) && Array.isArray(c.wrong) && c.wrong.length > 0 && c.wrong.every(w => w && str(w.text) && strs(w.code) && str(w.why)) &&
      Array.isArray(c.steps) && c.steps.length > 0 && c.steps.every(s => tab(s) && Number.isInteger(s.line) && (s.from === undefined || Number.isInteger(s.from) && s.from > 0 && s.from <= s.line && s.line <= c.code.length)) && Array.isArray(c.whatif) && c.whatif.every(w => w && (str(w.stop) || tab(w)) && str(w.label) && strs(w.code) && str(w.say)))
      .map(c => Object.assign({}, c, { subject, lang, pack, wrong: c.wrong.map(w => tab(w) ? w : { text: w.text, code: w.code, why: w.why }), write: sound(c.write) ? c.write : undefined })); // packs before 0.3 have no tables here
  }
  /** All packs' cards in order; an id that comes twice counts once. */
  function merge(packs) { const seen = new Set(); return [].concat(...packs).filter(c => !seen.has(c.id) && seen.add(c.id)); }
  const news = (n, what) => n + (n === 1 ? ' new card' : ' new cards') + ' arrived' + (what && what.length ? ': ' + what.join(', ') : '');
  /** What GitHub's page is filled with, or an error in words. */
  function idea(topic, more) {
    const t = String(topic).replace(/\s+/g, ' ').trim(), b = String(more).trim();
    if (t.length < 3) return { error: 'Write a topic first, for example "joins that repeat rows".' };
    if (t.length > 120 || b.length > 1500) return { error: 'This is too long. Up to 120 characters for the topic and 1500 for the rest.' };
    return { title: t, body: b };
  }
  /** Code -> pieces [{t: kind, s: text}] for colouring. The pieces joined are the line, unchanged. */
  const WORDS = { // words with a meaning of their own; a word right before a ( is a function
    R: /^(TRUE|FALSE|NA|NULL|if|else|function|for|in)$/,
    SQL: /^(WITH|SELECT|DISTINCT|FROM|WHERE|GROUP|BY|HAVING|WINDOW|QUALIFY|ORDER|OVER|PARTITION|ROWS|RANGE|GROUPS|BETWEEN|UNBOUNDED|PRECEDING|FOLLOWING|CURRENT|ROW|EXCLUDE|TIES|IGNORE|NULLS|FIRST|LAST|FILTER|INTERVAL|DAY|DESC|ASC|AS|AND|OR|NOT|IN|IS|NULL|CASE|WHEN|THEN|ELSE|END|JOIN|LEFT|ON|USING|LIMIT)$/,
    DAX: /^(VAR|RETURN|IN|ASC|DESC|BOTH|NONE|ONEWAY)$/,
    M: /^(let|in|each|if|then|else|try|otherwise|and|or|not|is|as|type|true|false|null|error)$/ };
  const PARTS = {}; // a comment, a text, a sign, a name in brackets (DAX: Sales[Amount], M: [Amount] and #"Sorted Rows"), a word, a number
  for (const [lang, note, name] of [['R', '#', '(?!)'], ['SQL', '--', '(?!)'], ['DAX', '(?://|--)', '\\[[^\\]]*\\]'], ['M', '//', '\\[\\w+\\]|#"[^"]*"']]) PARTS[lang] = new RegExp('(' + note + '.*$)|("(?:[^"\\\\]|\\\\.)*"|\'(?:[^\'\\\\]|\\\\.)*\')|(\\|>|<-|~|=>)|(' + name + ')|(#?[A-Za-z_.][\\w.]*)|(\\d+(?:\\.\\d+)?)', 'g');
  function tokens(line, lang) {
    lang = PARTS[lang] ? lang : 'R'; const out = []; let at = 0;
    for (const m of line.matchAll(PARTS[lang])) {
      const [s, note, text, sign, name, word] = m, call = line[m.index + s.length] === '(';
      if (m.index > at) out.push({ t: '', s: line.slice(at, m.index) }); at = m.index + s.length;
      out.push({ t: note ? 'com' : text ? 'str' : sign ? 'pipe' : name ? '' : !word ? 'num' : WORDS[lang].test(s) && (lang === 'R' || !call) ? 'kw' : call ? 'fn' : '', s });
    }
    if (at < line.length) out.push({ t: '', s: line.slice(at) });
    return out;
  }
  /** The functions a card is about: the names in its topic that its own code calls, or that have a ( after them there. In SQL and DAX words like QUALIFY too. */
  function about(card) {
    const kind = { SQL: SQL_WORD, DAX: /^[A-Z][A-Z0-9.]+$/, M: /\./ }[card.lang], used = new Set([].concat(...card.code.map(l => tokens(l, card.lang).filter(k => k.t === 'fn' || kind && k.t === 'kw').map(k => k.s))));
    return [...new Set([...card.topic.matchAll(/#?[A-Za-z_][\w.]*/g)].filter(m => (used.has(m[0]) || card.topic[m.index + m[0].length] === '(') && (kind ? kind.test(m[0]) || card.lang === 'SQL' && !/^[A-Z]/.test(m[0]) : m[0].length > 1) && !/= $/.test(card.topic.slice(0, m.index)) && !EVERY.test(m[0])).map(m => m[0]))];
  }
  const SQL_WORD = /^(QUALIFY|WINDOW|GROUPS|EXCLUDE|IGNORE|ASOF|RECURSIVE|ROLLUP|PIVOT|UNPIVOT|LATERAL)$/, EVERY = /^(list|max|min|sum|mean|log|exp|seq|length|set\.seed|labs|count|avg)$/, COMMON = 25; // functions of every text, and how many cards use one that says nothing about a text
  /** The cards of the functions that a text writes about: [{ fn, card }], the rarest function first, each card once. `code`: the pieces of code in it, `text`: all of it.
   * A word in a sentence does not count ("a filter", "the mean"), nor does a column with that name: it is a call, name(, or a piece of code that is nothing but the name. */
  function named(cards, code, text, study, most) {
    const all = code.join('\n'), sql = /\bselect\b[^;]{0,600}\bfrom\b/i.test(all), dax = /\b(CALCULATE|SUMX|AVERAGEX|DIVIDE|DAX)\b/.test(text), uses = new Map(), by = new Map();
    const calls = new Map(), low = new Map(), upper = new Map(), add = (m, k) => m.set(k, (m.get(k) || 0) + 1), key = (c, f) => c.lang === 'SQL' ? 'sql ' + f.toLowerCase() : f;
    for (const c of cards) for (const f of new Set([].concat(...c.code.map(l => tokens(l, c.lang).filter(k => k.t === 'fn').map(k => key(c, k.s)))))) uses.set(f, (uses.get(f) || 0) + 1);
    for (const p of code) { const m = /^\s*([A-Za-z_][\w.]*)(\(\))?\s*$/.exec(p); if (m && !m[2]) add(calls, m[1]); }
    for (const m of (all + '\n' + text).matchAll(/(?<![\w.])([A-Za-z_][\w.]*)\(/g)) add(calls, m[1]); // not .map(, which is another language
    if (sql) for (const m of all.matchAll(/([A-Za-z_]\w*)\(|\b[A-Z]{4,}\b/g)) add(low, m[1] ? m[1].toLowerCase() : m[0]); // a function in any letters, a word of SQL only in capitals
    if (dax) for (const m of text.matchAll(/\b[A-Z][A-Z0-9.]{2,}\b/g)) add(upper, m[0]);
    for (const c of cards) for (const f of about(c)) {
      const n = c.lang === 'SQL' ? low.get(SQL_WORD.test(f) ? f : f.toLowerCase()) : c.lang === 'DAX' ? upper.get(f) : calls.get(f), k = key(c, f), u = uses.get(k) || 0; if (!n || u >= COMMON) continue;
      const score = Math.log(1 + n) / (1 + u) + (c.subject === study ? 1 : 0), old = by.get(k); if (!old || score > old.score) by.set(k, { fn: f, card: c, score });
    }
    const seen = new Set(); return [...by.values()].sort((x, y) => y.score - x.score).filter(x => !seen.has(x.card.id) && seen.add(x.card.id)).slice(0, most || 6).map(x => ({ fn: x.fn, card: x.card }));
  }
  /** What new cards could be about: the functions a text calls that Copilot can write cards for and that no card has yet, the most used first. ask: their names (cards/ask.txt). Nothing when the code is of another language. */
  function unknown(cards, code, ask) {
    const all = code.join('\n'), may = new Set(ask), n = new Map(); if (!/<-|\|>|%>%|\blibrary\(/.test(all)) return [];
    for (const c of cards) for (const l of c.code.concat(...c.whatif.map(w => w.code), ...c.wrong.map(w => w.code))) for (const k of tokens(l, c.lang)) if (k.t === 'fn') may.delete(k.s);
    for (const m of all.replace(/#.*$/gm, '').matchAll(/(?<![\w.:])(?:[\w.]+::)?([a-z][\w.]+)\(/g)) if (may.has(m[1])) n.set(m[1], (n.get(m[1]) || 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]).map(x => x[0]);
  }
  const api = { DAYS, empty, day, addDays, answer, put, hide, read, keep, star, skip, kept, returning, coming, behind, mates, text, bookmark, subjects, chapters, level, writes, waits, queue, nextSet, when, find, changed, next, choices, offer, tap, written, rows, differs, readBackup, writeBackup, summary, readFeed, readPack, merge, news, idea, tokens, about, named, unknown };
  if (typeof module !== 'undefined') module.exports = api; else root.Logic = api;
})(this);
