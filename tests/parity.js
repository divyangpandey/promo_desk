// node tests/parity.js <dir-with-episode-txts>  -> JSON of picks, to diff against the Python pipeline
const fs = require('fs'), path = require('path'), E = require('../js/engine.js');
const dir = process.argv[2];
const eps = fs.readdirSync(dir).filter(f => f.endsWith('.txt')).map(f => E.parseText(fs.readFileSync(path.join(dir, f), 'utf8'), f)).filter(e => e.events.length).sort((a, b) => a.number - b.number);
const by = Object.fromEntries(eps.map(e => [e.number, e]));
let picks = [];
for (const ep of eps) picks.push(...E.select(E.candidatesForEpisode(ep, by), 2));
picks = picks.map(c => [c, E.total(c)]).sort((a, b) => b[1] - a[1]);
console.log(JSON.stringify(picks.map(([c, t]) => [c.ep, c.start, c.end, Math.round(t * 1000) / 1000])));
