// Writes feed/index.json: what the installed app may download, each pack with its SHA-256.   node cards/feed_index.js [check]
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const dir = path.join(__dirname, '../feed'), out = path.join(dir, 'index.json');
const old = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out)).packs.map(p => p.file) : JSON.parse(fs.readFileSync(path.join(__dirname, '../app/assets/packs/index.json'))).packs;
const have = fs.readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'index.json').sort();
const files = old.filter(f => have.includes(f)).concat(have.filter(f => !old.includes(f)));   // the order stays, new packs go last
const ids = [];
const packs = files.map(f => {
  if (!/^[a-z0-9-]{1,40}\.json$/.test(f)) throw new Error('the app refuses the name ' + f);
  const b = fs.readFileSync(path.join(dir, f)), p = JSON.parse(b); ids.push(...p.cards.map(c => c.id));
  return { file: f, title: p.title, cards: p.cards.length, sha256: crypto.createHash('sha256').update(b).digest('hex') };
});
const twice = ids.filter((x, i) => ids.indexOf(x) !== i); if (twice.length) throw new Error('used twice: ' + twice);
const text = JSON.stringify({ format: 1, packs }, null, 1) + '\n';
if (process.argv[2] === 'check') { if (!fs.existsSync(out) || fs.readFileSync(out, 'utf8') !== text) { console.log('feed/index.json is old; run: node cards/feed_index.js'); process.exit(1); } console.log('feed: ' + packs.length + ' packs, ' + ids.length + ' cards'); }
else fs.writeFileSync(out, text);
