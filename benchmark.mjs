// Offline paired tests. Run from the directory containing work/ with the official
// arena-sim.mjs, s301.json (API response) and reference.js (starter opponent).
// Usage: node benchmark.mjs [sets=5] [first=1] [opponents] [controller path]
// Only run trusted controller files. This local runner does not enforce QuickJS limits.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [n = '5', from = '1', list = 'starter,holder,hunter,brawler', file] = process.argv.slice(2);
const count = Number(n), start = Number(from);
const rivals = list.split(',').map(s => s.trim());
if (![count, start].every(Number.isSafeInteger) || count < 1 || start < 1 || start + count > 2 ** 32 ||
    new Set(rivals).size !== rivals.length ||
    rivals.some(x => !['starter', 'holder', 'hunter', 'brawler', 'random'].includes(x))) {
  throw new Error('Expected positive set count and first index, then distinct comma-separated opponent names.');
}

const { runMatch, makeHouseBot, verifyReplay, urbanFamilyFor, ENGINE_VERSION } =
  await import(pathToFileURL(resolve('work/arena-sim.mjs')).href);
const { rules, rules_hash, engine } = JSON.parse(readFileSync('work/s301.json', 'utf8'));
if (engine !== ENGINE_VERSION || rules.version !== 's3.0.1') {
  throw new Error('Check that the local SDK matches the s3.0.1 rules file.');
}

// One fresh controller per side per game. Use separate globalThis objects so
// neither contestant overwrites the other when assigning its entry point.
function load(path) {
  const build = new Function('globalThis', readFileSync(path, 'utf8'));
  return () => {
    const scope = {};
    build(scope);
    if (typeof scope.controller?.tick !== 'function') throw new Error('Missing controller.tick in ' + path);
    return scope.controller;
  };
}
const makePlayer = load(file || new URL('./controller.js', import.meta.url));
const makeReference = rivals.includes('starter') ? load('work/reference.js') : null;
const row = () => ({ game: [0, 0, 0], set: [0, 0, 0] });
const total = row();
const familySets = Object.fromEntries(rules.urban.families.map(([family]) => [family, 0]));
let verified = 0, errors = 0, blocked = 0, hullTicks = 0, refused = 0;

// The SDK catches draft and tick errors. Wrap both sides so a broken opponent
// cannot silently produce a successful run.
function checked(bot, label) {
  const wrapped = { hello: h => bot.hello?.(h) };
  for (const method of ['draft', 'tick']) {
    if (!bot[method]) continue;
    wrapped[method] = input => {
      try { return bot[method](input); }
      catch (err) {
        if (++errors <= 3) console.error(label, method, input.tick, err.message);
        return undefined;
      }
    };
  }
  return wrapped;
}

function play(seed, side, rival) {
  const player = checked(makePlayer(), 'candidate');
  const other = checked(rival === 'starter' ? makeReference() : makeHouseBot({ style: rival, seed: 7 }), rival);
  const [left, right] = side === 0 ? [player, other] : [other, player];
  const { final, replay } = runMatch(seed, left, right, {
    rules,
    onTick(state, events) {
      for (const u of state.units) {
        if (u.side === side && u.alive && !rules.units[u.kind].air) ++hullTicks;
      }
      for (const e of events) {
        if (e.kind === 'refused' && e.side === side) ++refused;
        if (e.kind === 'blocked' && (e.reason === 'building' || e.reason === 'corner') &&
            state.units.some(u => u.side === side && u.id === e.unit)) ++blocked;
      }
    },
  });
  if (replay.header.rulesHash !== rules_hash) throw new Error('Rules fingerprint mismatch');
  const verify = verifyReplay(replay, { rules });
  if (!verify.ok) throw new Error('Replay mismatch, seed ' + seed + ', tick ' + verify.firstMismatch);
  ++verified;
  return final.winner === side ? 1 : final.winner === 1 - side ? -1 : 0;
}

function tally(counter, value) {
  ++counter[value > 0 ? 0 : value < 0 ? 1 : 2];
}
function report(name, stats) {
  console.log(name.padEnd(10), stats.game.join('/').padEnd(15), stats.set.join('/'));
}

console.log('Offline', rules.version, rules_hash, '| seed indices', start, 'to', start + count - 1);
console.log('Opponent    Games W/L/D     Sets W/L/D');
for (const rival of rivals) {
  const stats = row();
  for (let i = start; i < start + count; ++i) {
    const seed = Math.imul(i, 2654435761) >>> 0;
    ++familySets[urbanFamilyFor(seed, rules.urban.families)];
    let margin = 0;
    for (const side of [0, 1]) {
      const result = play(seed, side, rival);
      tally(stats.game, result);
      tally(total.game, result);
      margin += result;
    }
    tally(stats.set, margin);
    tally(total.set, margin);
  }
  report(rival, stats);
}
report('Total', total);
console.log('Sets by map family', familySets);
console.log('Verified replays', verified, '| controller errors', errors, '| candidate refusals', refused);
console.log('Building/corner blocks per ground unit tick', blocked + '/' + hullTicks,
  '(' + (100 * blocked / Math.max(1, hullTicks)).toFixed(3) + '%)');
if (errors) process.exitCode = 1;
