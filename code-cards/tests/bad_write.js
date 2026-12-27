// Cards whose "Write it" has one thing wrong each, made from tv-002, and the reason for which run.R must refuse each.   node tests/bad_write.js <new folder>
const fs = require('fs'), path = require('path'), dir = process.argv[2], good = fs.readFileSync(path.join(__dirname, '../cards/tidyverse-1/tv-002.json'), 'utf8');
const line = (...code) => ({ code, why: 'It is wrong.' }), one = w => { w.code = ['sales |>', '  count(store, wt = amount)']; delete w.early; };
const bad = [
  ['needs a goal and a why', w => { delete w.why; }],
  ['the goal is 60 characters, at most 50', w => { w.goal = 'x'.repeat(60); }],
  ['needs at least one wrong line', w => { w.wrong = []; }],
  ['every wrong line needs a why', w => { delete w.wrong[0].why; }],
  ['early names line 1, where no line to choose ends', w => { w.early[1] = 'Too early.'; }],
  ['the line summarise(total = sum(amount)) can be tapped too early, so early needs a sentence for line 3', w => { delete w.early; }],
  ['the line count(store, wt = (amount)) leads to the goal wherever it is tapped, so it is not wrong', w => { one(w); w.wrong = [line('count(store, wt = (amount))')]; }],
  ['the same line twice: group_by(store)', w => { w.wrong = [line('group_by(store)')]; }],
  ['the goal is the table itself, nothing is left to write', w => { one(w); w.code[1] = '  filter(amount > 0)'; }],
  ['has 5 lines to choose from, at most 4', w => { w.wrong = ['a', 'b', 'c'].map(x => line('mutate(' + x + ' = 1)')); }],
  ['the rows of the goal, the lines of code and the lines to choose from are 17 together, at most 16', w => { w.wrong = [line('mutate(', ...'abcdefgh'.split('').map((x, i) => '  ' + x + ' = 1' + (i < 7 ? ',' : '')), ')')]; }],
  ['the lines 2 to 2 are not whole steps', w => { w.code = ['sales |>', '  summarise(', '    total = sum(amount)', '  )']; w.lines = [2, 2]; delete w.early; }],
  ['the lines 3 to 3 are not whole arguments', w => { w.code = ['sales |>', '  summarise(', '    total = sum(', '      amount)', '  )']; w.lines = [3, 3]; delete w.early; }],
  ['the lines cannot be tapped in their own order, because the code stops before the last of them', w => { w.code = ['sales |>', '  pivot_longer(', '    names_to = "what",', '    cols = amount', '  )']; w.lines = [3, 4]; w.wrong = [line('cols = nothing_here')]; delete w.early; }],
  ['the line mutate(total_amount = sum(amount) + 100) is 42 characters in the code, at most 37', w => { w.wrong = [line('mutate(total_amount = sum(amount) + 100)')]; }],
  ['the line mutate(total = as.numeric("x")) gives a warning', w => { w.wrong = [line('mutate(total = as.numeric("x"))')]; }],
  [' failed: ', w => { w.code = ['sales |>', '  filter(nothing_here > 1)']; delete w.early; }],
];
fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(dir + '/pack.json', '{"id": "bad", "lang": "R", "title": "bad"}');
const id = i => 'bad-' + String(i + 1).padStart(3, '0');
bad.forEach(([, f], i) => { const c = JSON.parse(good); c.id = id(i); f(c.write); fs.writeFileSync(dir + '/' + id(i) + '.json', JSON.stringify(c)); });
fs.writeFileSync(dir + '/reasons', bad.map(([why], i) => '  ' + id(i) + ': write it' + (why.startsWith(' ') ? '' : ': ') + why + '\n').join(''));
