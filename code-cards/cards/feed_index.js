// Writes feed/index.json: what the installed app may download, each pack with its SHA-256; the words of texts about each subject (subjects.json); what new cards can be asked for (ask.txt); the texts behind the cards (guides.txt); and the same idea in other tools (ideas.txt).   node cards/feed_index.js [check]
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const dir = path.join(__dirname, '../feed'), out = path.join(dir, 'index.json');
const old = JSON.parse(fs.readFileSync(out)).packs.map(p => p.file);
const have = fs.readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'index.json').sort();
const files = old.filter(f => have.includes(f)).concat(have.filter(f => !old.includes(f)));   // the order stays, new packs go last
const ids = [];
const packs = files.map(f => {
  if (!/^[a-z0-9-]{1,40}\.json$/.test(f)) throw new Error('the app refuses the name ' + f);
  const b = fs.readFileSync(path.join(dir, f)), p = JSON.parse(b); ids.push(...p.cards.map(c => c.id));
  return { file: f, title: p.title, subject: p.subject || 'Tidyverse', cards: p.cards.length, sha256: crypto.createHash('sha256').update(b).digest('hex') };
});
const twice = ids.filter((x, i) => ids.indexOf(x) !== i); if (twice.length) throw new Error('used twice: ' + twice);
const texts = JSON.parse(fs.readFileSync(path.join(__dirname, 'subjects.json')));
for (const s of new Set(packs.map(p => p.subject))) if (!texts[s]) throw new Error('subjects.json has no words for ' + s);
const ask = [].concat(...fs.readFileSync(path.join(__dirname, 'ask.txt'), 'utf8').split('\n').filter(l => l && l[0] !== '#').map(l => l.replace(/^\w+: /, '').split(' ')));
if (!ask.every((f, i) => /^[a-z][A-Za-z0-9_.]+$/.test(f) && ask.indexOf(f) === i)) throw new Error('ask.txt: a name that is no function, or stands there twice');
const known = new Set(), guides = fs.readFileSync(path.join(__dirname, 'guides.txt'), 'utf8').split('\n').filter(l => l && l[0] !== '#').map(l => {
  const [url, mins, by, title, cards] = l.split('|').map(x => x.trim());
  if (!/^https:\/\/[\w.-]+\/\S*$/.test(url) || !/^\d*$/.test(mins) || !by || !title || !cards) throw new Error('guides.txt: ' + l);
  for (const id of cards.split(' ')) { if (!ids.includes(id)) throw new Error('guides.txt names ' + id + ', which is no card'); if (known.has(id)) throw new Error('guides.txt has two texts for ' + id); known.add(id); }
  return { title, by, url, ...(mins ? { mins: +mins } : {}), cards: cards.split(' ') };
});
const subject = new Map([].concat(...packs.map(p => JSON.parse(fs.readFileSync(path.join(dir, p.file))).cards.map(c => [c.id, p.subject])))), taken = new Set();
const ideas = fs.readFileSync(path.join(__dirname, 'ideas.txt'), 'utf8').split('\n').filter(l => l && l[0] !== '#').map(l => {
  const [idea, differs, cards, more] = l.split('|').map(x => x.trim()), list = (cards || '').split(' '); if (!idea || !differs || !cards || more !== undefined) throw new Error('ideas.txt: ' + l);
  for (const id of list) { if (!ids.includes(id)) throw new Error('ideas.txt names ' + id + ', which is no card'); if (taken.has(id)) throw new Error('ideas.txt has two ideas for ' + id); taken.add(id); }
  if (new Set(list.map(id => subject.get(id))).size < 2) throw new Error('ideas.txt: only one subject has "' + idea + '"');
  return { idea, differs, cards: list };
});
const lines = list => list.map(x => '  ' + JSON.stringify(x)).join(',\n');
const text = '{\n "format": 1,\n "packs": [\n' + lines(packs) + '\n ],\n "texts": ' + JSON.stringify(texts) + ',\n "ask": ' + JSON.stringify(ask) + ',\n "guides": [\n' + lines(guides) + '\n ],\n "ideas": [\n' + lines(ideas) + '\n ]\n}\n';
if (process.argv[2] === 'check') { if (fs.readFileSync(out, 'utf8') !== text) { console.log('feed/index.json is old; run: node cards/feed_index.js'); process.exit(1); } console.log('feed: ' + packs.length + ' packs, ' + ids.length + ' cards, ' + known.size + ' of them with a text to read'); }
else fs.writeFileSync(out, text);
