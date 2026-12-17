import { modes, rules, levelOf, productFor, gymPrizes, boosterTiers } from './catalog.mjs';
import { escapeText, setById } from './library.mjs';
import { productArt, prizeArt } from './products.mjs';
import { icon } from './collectibles.mjs';
import { deskLuck, packChances } from './luck.mjs';
import {
  badges,
  pace,
  combos,
  difficulties,
  tiers,
  mysteryBalls,
  mysteryBallFor,
  guaranteed,
  weekly,
  goods,
  shop,
  sets,
  balls,
  secrets,
  trophies,
  byId,
  allBalls,
  operators,
  gymMaps,
  levelsPerMap,
  gymLevels,
  gymStage,
  gymOpen,
  nextGymStage,
  wonGymMaster,
  rank,
  masterySteps,
  trophyGoal,
  secretEvery,
} from './run-rules.mjs';
import { craftCost, ballInventory } from './vault.mjs';
import {
  scoreRun,
  stageForRun,
  multiplier,
  target,
  isTimed,
  totalTime,
  elapsed,
  hasComboClock,
  comboRemaining,
} from './sprint.mjs';
import { sphere } from './sphere.mjs';
import { counterBall } from './counter-balls.mjs';

const button = (name, action, style = '', attrs = '') =>
  `<button type="button" class="${style}" data-act="${action}" ${attrs}>${name}</button>`;
const tab = (name, action, selected) =>
  button(name, action, '', `aria-pressed="${selected}"`);
const bar = (label, n, total) =>
  `<progress max="${total}" value="${Math.min(n, total)}" aria-label="${label}"></progress>`;
const page = (content, cls = '') =>
  `<section class="quest-page ${cls}">${content}</section>`;
const top = (label, action, title, right = '') =>
  `<div class="quest-top">${button('‹', action, 'back', `aria-label="${label}"`)}<h1>${title}</h1>${right}</div>`;
const info = (label, value) =>
  `<span><small>${label}</small><b>${value}</b></span>`;
const badgeName = (id) => badges.find(([k]) => id === k)?.[1];
const cm = (s, op) => s.stats[op].first;
const progressLine = (title, text, n, max) =>
  `<div class="quest-meter"><b>${title}</b><strong>${Math.min(n, max)}/${max}</strong>${bar(title, n, max)}<small>${text}</small></div>`;
const lootButton = () => button('My balls', 'vault', 'subtle');
export const avatarArt = (id) =>
  id === 'pilot'
    ? '<svg viewBox="0 0 48 48" width="38" height="38" aria-hidden="true"><circle cx="24" cy="24" r="21" fill="#9ddafa" stroke="white" stroke-width="3"/><rect x="6" y="13" width="36" height="23" rx="11" fill="#192044" stroke="#65f4ff" stroke-width="3"/><path d="M14 19Q17 15 23 17M17 24v4m13-4v4" stroke="white" stroke-width="3" stroke-linecap="round"/></svg>'
    : sphere(trophies[0], 'royal');
const gymMaster = '<span class="campus-master" aria-hidden="true"></span>';
const playerEmblem = j => j.equipped.ball
  ? sphere(byId[j.equipped.ball], j.equipped.trim)
  : '<span class="gem-orb">' + gymMaster + '</span>';
const lock = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 10V7a6 6 0 0 1 12 0v3h-3V7a3 3 0 0 0-6 0v3zM4 10h16v12H4zM11 14v4h2v-4z" fill="currentColor" fill-rule="evenodd"/></svg>';
function gymAction(s) {
  const saved = s.journey.run || s.session || (s.reveal && s.reveal.phase !== 'results');
  return saved ? button('Resume', 'resume') : button('Free Play', 'choose');
}

function leaderHint(map, j) {
  if (!gymOpen(j, map * levelsPerMap + 1))
    return 'Beat level ' + map * levelsPerMap;
  const saved = gymStage(j.run?.gymLevel);
  if (saved && saved.map !== map) return 'Finish level ' + saved.level + ' first';
}

export function leaderPreview(map, j) {
  const { master, name, theme } = gymMaps[map];
  const hint = gymOpen(j, map * levelsPerMap + 1) ? leaderHint(map, j)
    : 'Beat ' + gymMaps[map - 1].master + ' at level ' + map * levelsPerMap;
  return `<div class="gym-invite${theme}">${gymMaster}
    <strong>${name}</strong><h2>${master}</h2>
    <p>${hint}. Then come challenge me!</p></div>`;
}

function mathType(stage) {
  return modes[stage.ops[0]][0];
}

function leaders(s) {
  const j = s.journey;
  const wins = j.gymWins?.length ?? 0;
  const tiles = gymMaps.map(({ name, master, theme, difficulty }, map) => {
    const first = map * levelsPerMap + 1, last = first + levelsPerMap - 1;
    const hint = leaderHint(map, j);
    const stage = gymStage(first);
    const status = hint ? lock + hint : j.run?.gymLevel ? 'Resume level ' + j.run.gymLevel
      : wins >= last ? '★ Play again' : 'Play level ' + (wins + 1);
    return button(
      `<span class="leader-face">${gymMaster}</span>
       <span class="leader-info"><small>${name} · Levels ${first}–${last}</small><b>${master}</b>
       <span class="leader-skill"><span>${difficulty}</span>${mathType(stage)}</span></span>
       <span class="leader-status">${status}${hint ? '' : ' ›'}</span>`,
      'gym-map/' + map, 'leader-card' + theme + (hint ? ' gated' : ''),
      hint ? 'aria-haspopup="dialog"' : '',
    );
  }).join('');
  return `<section class="leader-picker" aria-labelledby="leader-title">
    <header>${button('‹ Gyms', 'campus')}<span>Math</span>${gymAction(s)}</header>
    <h1 id="leader-title">Choose a leader</h1>
    <div class="leader-list">${tiles}</div>
  </section>`;
}

function gym(s, u = {}) {
  const j = s.journey;
  const wins = j.gymWins ?? [];
  const furthest = Math.min(Math.floor(wins.length / levelsPerMap), gymMaps.length - 1);
  const map = gymStage(j.run?.gymLevel)?.map ?? Math.min(u.gymMap ?? furthest, furthest);
  const { name, master, theme, intro } = gymMaps[map];
  const offset = map * levelsPerMap;
  const stages = gymLevels.slice(offset, offset + levelsPerMap);
  const cleared = Math.min(wins.length - offset, levelsPerMap);
  const next = stages[cleared];
  const openingPack = s.reveal && s.reveal.phase !== 'results';
  const inGym = j.run?.gymLevel;
  const active = openingPack ? null : inGym || next?.level;
  const message = openingPack ? 'Finish opening your pack!'
    : inGym ? 'Ready to finish your round?'
    : !next ? 'You beat me! Pick any level for a rematch.'
    : next.boss ? 'Level ' + next.level + ' is open! Ready to face me?'
    : !cleared ? intro
    : 'Nice work! ' + (6 - cleared) + ' more to go before we face off!';
  const nodes = stages.map(stage => {
    const { level, name, boss } = stage;
    const won = level <= wins.length;
    const locked = !gymOpen(j, level);
    const current = level === active;
    const status = locked ? 'locked' : won ? 'cleared' : 'ready';
    const label = inGym ? 'Resume' : boss ? 'Challenge' : level === offset + 1 ? 'Start' : name;
    return button(
      `<b>${level}</b>${locked ? '<i>' + lock + '</i>' : won ? '<i>✓</i>' : ''}
       ${current ? '<span><em>' + label + '</em> ›</span>' : ''}`,
      'gym-level/' + level,
      'gym-node ' + (locked ? 'locked' : won ? 'cleared' : 'available') +
        (current ? ' current' : '') + (boss ? ' boss' : '') + (inGym ? ' saved' : ''),
      `aria-label="Level ${level} · ${name} · ${current && inGym ? 'Resume' : status}" title="${mathType(stage)} · ${gymMaps[map].difficulty}" ${locked || openingPack || (inGym && !current) ? 'disabled' : ''}`,
    );
  }).join('');
  return `<section class="gym-map${theme}" aria-labelledby="gym-title">
    <div class="gym-trail">${nodes}</div>
    <header>${button('‹ Leaders', 'leaders')}<h1 id="gym-title">${name}</h1>
      ${gymAction(s)}</header>
    ${!inGym && map > 0 ? button('‹ ' + gymMaps[map - 1].name, 'gym-map/' + (map - 1), 'gym-switch') : ''}
    ${!inGym && map < furthest ? button(gymMaps[map + 1].name + ' ›', 'gym-map/' + (map + 1), 'gym-switch forward') : ''}
    <div class="gym-guide">${gymMaster}<div>
      <strong>${master} <small>${next ? cleared + ' / 6' : '★ Champion'}</small></strong>
      <p>${message}</p>
    </div></div>
  </section>`;
}
export function gymInvite(stage, best, replace) {
  const task = stage.boss ? 'Can you beat me?' : 'Ready to play?';
  const skill = mathType(stage);
  const hint = stage.totals
    ? (stage.map === 0 ? 'Sums' : 'Start numbers') + ' from ' + stage.totals.join(' to ')
    : (stage.map === 2 ? 'Factors' : 'Divisors and answers') + ' from ' + stage.factors.join(' to ');
  return `<div class="gym-invite${gymMaps[stage.map].theme}">${gymMaster}
    <strong>Level ${stage.level} · ${stage.name}</strong>
    <small class="gym-skill">${skill === stage.name ? '' : skill + ' · '}${gymMaps[stage.map].difficulty}</small>
    <h2>${task}</h2>
    <small>${hint}</small>
    <p>Get <b>${stage.goal} of ${stage.count}</b> right in <b>${stage.seconds} seconds</b>.<br>
      <b>${stage.base} points</b> per correct answer.</p>
    <small class="gym-cost">1 energy bolt to start</small>
    ${stage.boss ? '<small>Win a Mystery Ball and a surprise box of packs!</small>' : ''}
    ${best ? '<small>Best so far · ' + best + ' / ' + stage.count + '</small>' : ''}
    ${replace ? '<p>Starting this level ends your saved round. Your cards and earned points stay safe.</p>' : ''}
  </div>`;
}
function choose(s, u) {
  const j = s.journey;
  return page(
    top('Back to Math Gym', 'gym', 'Free Play') +
      `<div class="run-tabs">${tab('60 seconds', 'style/timed', !u.practice)}${tab('Practice · no timer', 'style/practice', !!u.practice)}</div>
    <div class="run-ops">${operators
      .map((op) => {
        const [name, sign] = modes[op];
        return button(
          `<span class="run-sign" aria-hidden="true">${sign}</span><b>${name}</b><small>Mastery ${rank(cm(s, op))}</small>`,
          'op/' + op,
          'op op-' + op,
        );
      })
      .join('')}</div>
    <div class="run-more">${button('×7 Challenge', 'sevens')}${button('More math', 'lessons')}</div>
    ${button(`${playerEmblem(j)}<span>My balls<small>${j.owned.length} / ${allBalls.length} designs</small></span><b>›</b>`, 'vault', 'run-prize')}`,
    'run-picker',
  );
}
function level(s, u) {
  const [name, sign] = modes[u.op],
    math = operators.indexOf(u.op) < 2;
  return page(
    top('Change operation', 'choose', name) +
      `<div class="run-heading"><small>${u.practice ? 'Untimed practice' : '60-second round'}</small><h2>Choose difficulty</h2></div>
    <div class="run-levels">${difficulties
      .map((d, i) => {
        const record =
          s.journey.records[
            [u.op, i, u.practice ? 'practice' : 'timed'].join('-')
          ];
        return button(
          `<i aria-hidden="true">${sign}</i><span>${d.name}<small>${math ? 'Numbers to ' : 'Tables to '}${(math ? d.range : d.table)[1]}${record ? ' · Best ' + record : ''}</small></span><strong>${d.base} pts</strong>`,
          'level/' + i,
          'run-level op-' + operators[i],
        );
      })
      .join('')}</div>
    ${button('How to score', 'scoring', 'subtle')}`,
    'run-picker',
  );
}
export function scoring() {
  return `<h2>Build a combo</h2><p>Get one right to start your combo. In timed rounds, beat the blue timer to keep it going! It starts at ${pace.comboStartMs / 1000} seconds and speeds up to ${pace.comboMinMs / 1000}. If it runs out, you can still score and start a new combo.</p>
  <div class="run-data">${[...combos]
    .reverse()
    .map(([n, x]) => info(n + ' right', x + '×'))
    .join('')}</div>
  <p>A miss ends your combo. In timed rounds you also lose 1 second, then 2, then 3 and so on. Get one right to reset the penalty.</p>
  <p>Every seventh question is worth double. Get three in a row right after a miss for +${pace.comeback}. In timed Free Play, each time your combo grows by 10, you get ${pace.bonusTime} more seconds, up to ${pace.maxTime} extra.</p>
  <p>Answer at least five without a miss for +${pace.perfect}. Solve five in a round for a booster pack. Each correct answer adds ${pace.timedBonus} bonus points in timed play or ${pace.practiceBonus} without a timer.</p>`;
}
export function comboPrompt(score, combo) {
  if (score.next.double) return 'Bonus question · Double points!';
  if (combo > 1) return combo + ' in a row!';
  if (combo) return 'Combo started!';
  return score.combo ? 'Start a new combo!' : 'Pick the answer';
}
function board(s, u) {
  const r = s.journey.run,
    score = scoreRun(r),
    timed = isTimed(r);
  const old = u.feedback && score.last;
  const q = old || score.next;
  const now = Date.now(),
    start = now < r.since,
    at = elapsed(r, now);
  const left = Math.max(0, Math.ceil((totalTime(score) - at) / 1000));
  const clock = hasComboClock(r);
  const combo = clock && !comboRemaining(score, at) ? 0 : score.combo;
  const penalty = old && q.penalty;
  const stage = stageForRun(r);
  const title =
    stage ? 'Level ' + stage.level + ' · ' + stage.name :
    r.style === 'sevens'
      ? '×7 challenge'
      : modes[r.mode][0] + ' · ' + difficulties[r.depth].name;
  const status = old
    ? q.ok
      ? `${q.label || 'Great work!'} +${q.points}${q.extra ? ' · +' + q.extra + 's' : ''}`
      : `Good try! ${q.expression} = ${q.answer}`
    : stage && !score.count && r.gymScoring === 2 ? 'Pick the answer · ' + stage.base + ' points'
    : comboPrompt(score, combo);
  return page(
    `<div class="run-header">${button(icon('home'), 'hold', 'hold', 'aria-label="Home menu" title="Pause and open the home menu"')}${penalty ? `<b class="time-lost" role="status">−${penalty} ${penalty === 1 ? 'second' : 'seconds'}</b>` : `<b>${title}${stage && timed ? '<small class="gym-question">Question ' + Math.min(stage.count, score.count + (old ? 0 : 1)) + ' of ' + stage.count + '</small>' : ''}</b>`}
    <span class="run-dial" role="timer" aria-label="${timed ? 'Seconds left' : 'Questions'}">${timed ? left : score.count + '/' + target(r)}</span></div>
    <div class="run-line"><i></i></div>
    <div class="run-totals"><span><small>Score</small><b id="score-now">${score.points}</b></span>
    ${stage ? gymMaster : playerEmblem(s.journey)}
    ${stage ? `<span><small>${score.correct >= stage.goal ? 'Goal met!' : 'Goal'}</small><b>${Math.min(score.correct, stage.goal)}/${stage.goal}</b></span>` :
      `<span class="run-combo"><small>Combo · ${multiplier(combo)}×</small><b>${combo}</b></span>`}
    ${clock ? `<div class="combo-clock"><span>${stage && combo ? 'Combo · ' + multiplier(combo) + '×' : 'Combo timer'}</span><div><i></i></div><strong role="timer" aria-label="Combo time left">Ready</strong></div>` : ''}</div>
    <div class="problem ${old ? (q.ok ? 'good' : 'again') : ''} ${q.double ? 'double' : ''}">
    <h1>${start || r.paused ? 'Ready?' : q.expression}</h1>
    <p role="status">${status}</p></div>
    <div class="run-answers">${q.choices
      .map((value, i) =>
        button(
          start || r.paused ? '•' : value,
          'pick/' + i,
          'pick ' +
            (old
              ? value === q.answer
                ? 'right'
                : i === q.pick
                  ? 'miss'
                  : ''
              : ''),
          `data-token="${r.seed}-${score.count}" ${old || start || r.paused ? 'disabled' : ''}`,
        ),
      )
      .join('')}</div>
    ${
      r.paused
        ? `<div class="run-cover"><div class="run-pause"><h1>Paused</h1><p>${score.correct} correct · ${score.points} points</p>
      ${button('Resume', 'continue', 'gold')}${button('Save &amp; go home', 'home')}${button('End this round', 'leave', 'subtle')}</div></div>`
        : start
          ? `<div class="run-cover" role="status"><div class="countdown-number">3</div></div>`
          : ''
    }`,
    'run-board op-' + r.mode + (stage ? ' gym-board' + gymMaps[stage.map].theme : '') + (stage?.boss ? ' gym-duel' : ''),
  );
}
function shardCount(count) {
  return count === 1 ? '1 shard' : count + ' shards';
}
function giftText(drop) {
  return drop.fresh ? 'NEW' : '+' + shardCount(drop.shards);
}
export const bonusDesign = gift => `Bonus design · ${byId[gift.id].name} ${giftText(gift)}`;
export function summonView(s, loot, phase = 'ready') {
  if (!wonGymMaster(loot) || !loot.drop) return '';
  const b = byId[loot.drop.id],
    ball = mysteryBallFor(b.tier),
    shown = phase === 'shown';
  const particles = Array.from(
    { length: 14 },
    (_, i) => `<i style="--i:${i}"></i>`,
  ).join('');
  return `<div class="loot ${shown ? 'shown' : 'loot-' + phase} tier-${b.tier}" style="--light:${phase === 'ready' ? '#90caff' : ball.glow}">
    <div class="loot-burst" aria-hidden="true">${particles}</div>
    ${
      shown
        ? `<div class="loot-img"><span class="gem-orb">${counterBall(ball.counter, 'reveal')}</span></div>
      <div><h2>${ball.name}</h2>
      <span class="loot-label">${b.name} design · ${giftText(loot.drop)}</span>
      <small>${ballInventory(s.journey)[ball.id]} in your inventory</small>
      ${loot.gift ? `<small>${bonusDesign(loot.gift)}</small>` : ''}
      ${button('View collection ›', 'vault', 'loot-link')}</div>`
        : `<button type="button" class="loot-tap" data-act="discover" ${phase === 'opening' ? 'disabled' : ''}>
      <span class="mystery-shell">${sphere()}${phase === 'opening' ? sphere() : ''}<i></i></span><span><b>Mystery ball</b><small>${phase === 'opening' ? 'Opening…' : 'Tap to reveal'}</small></span></button>
      ${button('Skip', 'skip-loot', 'subtle')}`
    }
  </div>`;
}
function gymPrize(s, prize) {
  if (!prize) return '';
  const product = productFor(prize.product);
  const name = escapeText(setById[prize.pack].name);
  const stored = s.summons.some(p => p.pack === prize.pack && p.product === prize.product);
  const label = `<span><b>${product.name}</b><small>${name} · ${product.count} packs</small></span>`;
  const content = `<span class="prize-art">${prizeArt(product, prize.pack)}</span>` + label;
  return stored
    ? button(content + '<strong>Stash ›</strong>', 'stash', 'gym-prize')
    : `<div class="gym-prize">${content}<strong>Opened</strong></div>`;
}
function finish(s, u) {
  const j = s.journey,
    v = j.last;
  if (!v)
    return page(
      `<h1>Time’s up!</h1><p>Answer a question to score points.</p>${button('Play Again', 'retry-run', 'gold')}${button('Change Challenge', 'choose')}${button('Home', 'home')}`,
      'run-picker',
    );
  const stage = stageForRun(v);
  const passed = stage && v.correct >= stage.goal;
  const next = nextGymStage(j);
  const nextMap = passed && stage.boss && gymMaps[stage.map + 1];
  const message = !stage ? ''
    : v.timedOut && !passed ? 'Time’s up! Aim for ' + stage.goal + ' correct.'
    : !passed ? 'Get ' + stage.goal + ' of ' + stage.count + ' right to win.'
    : nextMap ? nextMap.name + ' unlocked!'
    : stage.boss ? 'You beat ' + stage.name + '!' : 'Level ' + (stage.level + 1) + ' is open!';
  const result = stage && (passed ? (stage.boss ? 'Gym Champion!' : 'Level cleared!') : 'Try again!');
  const notes = [
    v.correct >= 5 && !v.prize && 'Booster pack',
    v.gift && !wonGymMaster(v) && bonusDesign(v.gift),
    ...v.awards.map(badgeName),
    ...v.items.map((id) => goods[id].name),
    ...v.trophies.map((id) => byId[id].name),
    ...v.sets.map((i) => sets[i] + ' +' + pace.setPoints),
    ...v.badges.map((k) => u.badgeLabels[k]),
  ].filter(Boolean);
  return page(
    `<div class="finish-title"><small>${stage ? 'Level ' + stage.level + ' · ' + stage.name : v.style === 'sevens' ? '×7 challenge' : modes[v.mode][0] + ' · ' + difficulties[v.depth].name}</small>
    <h1>${result || (v.perfect ? 'Perfect Round' : v.record && v.prior ? 'Personal Best' : 'Round complete')}</h1>
    ${stage ? '<small>' + message + '</small>' : ''}
    <b class="final-score">${v.points}</b><small>Score · Best ${Math.max(v.points, v.prior)}${v.record ? ' ★' : ''}</small></div>
    <div class="run-data">${info('Correct', v.correct + '/' + (stage?.count ?? v.count))}${info('Accuracy', Math.round((100 * v.correct) / (stage?.count ?? v.count)) + '%')}${info('Best combo', v.best)}</div>
    <div class="finish-level"><b>+${v.earned} points</b><span>Level ${levelOf(s.journey.lifetimePoints)}</span>${bar('Level progress', s.journey.lifetimePoints % rules.levelPoints, rules.levelPoints)}</div>
    ${summonView(s, v, v.revealed ? 'shown' : u.phase)}
    ${gymPrize(s, v.prize)}
    ${notes.length ? `<div class="round-medals">${notes.map((n) => `<span>★ ${n}</span>`).join('')}</div>` : ''}
    <div class="finish-actions">${next ? button('Next Level', 'next-level', 'gold')
      : nextMap ? button('Next Map', 'gym-map/' + (stage.map + 1), 'gold') : ''}${v.gymLevel === levelsPerMap && s.daily.leo === 'ready'
      ? button('Claim daily bundle', 'quests', 'gold') : ''}${passed
      ? button('Gym Map', 'gym', next || nextMap ? '' : 'gold') + button('Replay', 'retry-run')
      : button('Play Again', 'retry-run', 'gold') + (stage ? button('Gym Map', 'gym') : button('Change Challenge', 'choose'))}${button('Home', 'home')}</div>`,
    stage ? 'finish gym-finish' + gymMaps[stage.map].theme : 'finish',
  );
}

function ballRow(scope, value) {
  return `<div class="ball-row">${mysteryBalls.map((b) => `<div>${counterBall(b.counter, scope)}<span>${b.name}</span><b>${value(b)}</b></div>`).join('')}</div>`;
}
export function packOdds(j) {
  const {total} = deskLuck(j?.charms);
  return `<h2>Ball odds · Luck ${total}%</h2><p>Each ball gives one pack. Luck is the chance to move up one group, up to your ball’s best group. Master Balls always give Mythical packs.</p>
    <table class="pack-odds">
      <thead><tr><th scope="col">Pack</th>${mysteryBalls.map(b =>
        `<th scope="col" aria-label="${b.name}">${counterBall(b.counter, 'pack-table')}${b.name.split(' ')[0]}</th>`
      ).join('')}</tr></thead>
      <tbody>${boosterTiers.map(tier => `<tr><th scope="row" style="color:${tier.color}">${tier.name}</th>
        ${mysteryBalls.map(b => `<td>${tier.odds[b.id] ? packChances(b,total).find(t => t.name === tier.name).chance + '%' : '—'}</td>`).join('')}</tr>`).join('')}</tbody>
    </table>`;
}
export function odds(j) {
  return `<h2>Mystery ball odds</h2><p>Beat the leader on the last level of any gym to win a Mystery Ball and a special prize. Rematches count too!</p>
   ${ballRow('odds', (b) => b.weight / 100 + '%')}
   ${packOdds(j)}
   <h2>Gym prizes</h2><p>Your prize goes straight to your Stash. All packs inside share one random set.</p>
   <div class="run-data">${gymPrizes.map(({product, chance}) => info(product.name, chance + '%')).join('')}</div>
   <h2>Collectible designs</h2><p>Each ball comes with a design you can equip.</p>
   <div class="run-data">${tiers.map((t) => info(t.name, t.weight / 100 + '%')).join('')}</div>
   <p>Each set is equally likely. One in ${secretEvery} Mythic drops is a secret variant. Craft one for 120 shards.</p>
   <h2>Bonus designs</h2><p>Every ${[...guaranteed]
     .reverse()
     .map(([n, i]) => n + ' rounds · ' + tiers[i].name)
     .join('<br>Every ')}. Only the highest bonus applies each round.</p>
   <p>Duplicates turn into ${tiers.map((t) => t.shards).join(' / ')} shards in rarity order. Craft any missing design. Earn crowns through mastery.</p>`;
}
function vault(s, u) {
  const j = s.journey;
  const pending = wonGymMaster(j.last) && !j.last.revealed;
  const inventory = ballInventory(j);
  const contents =
    u.set === 3
      ? [...trophies, ...secrets]
      : balls.filter((b) => b.set === u.set);
  const n = contents.filter((b) => j.owned.includes(b.id)).length;
  return page(
    top('Home', 'home', 'My balls', button('Odds', 'ball-odds')) +
      `${ballRow('vault', (b) => '×' + inventory[b.id])}
    <div class="wallet"><b>${j.owned.length}/${allBalls.length} designs</b><b>◆ ${shardCount(j.shards)}</b></div>
    ${j.last && !j.run && !s.session && !s.reveal ? button(pending ? 'Reveal your mystery ball' : 'Last round', 'last-result', pending ? 'gold' : 'subtle') : ''}
    <div class="ball-tabs">${[...sets, 'Special'].map((name, i) => tab(name, 'ball-set/' + i, u.set === i)).join('')}</div>
    ${progressLine(u.set === 3 ? 'Trophies & secrets' : sets[u.set], u.set === 3 ? 'Master a skill or craft a secret' : n === 6 ? 'Complete!' : 'Finish for +' + pace.setPoints + ' points', n, contents.length)}
    <div class="vault-grid">${contents
      .map((b) => {
        const has = j.owned.includes(b.id),
          cost = craftCost(b),
          tier = tiers[b.tier];
        const label = b.secret && !has ? 'Secret ' + (b.set + 1) : b.name;
        const action = has
          ? j.equipped.ball === b.id
            ? 'Unequip'
            : 'Equip'
          : b.op
            ? cm(s, b.op) + '/' + trophyGoal
            : 'Craft · ' + cost + ' ◆';
        return `<article style="--hue:${tier.tint}" class="${has ? 'found' : 'waiting'}">
        ${sphere(b.secret && !has ? null : b, has ? j.equipped.trim : '')}<small>${b.op ? modes[b.op][0] : tier.name}</small>
        <h2>${label}</h2><small>${b.op && !has ? 'First tries' : has ? b.mood : sets[b.set]}</small>
        ${button(action, (has ? 'wear/' : 'craft/') + b.id, has && j.equipped.ball === b.id ? 'gold' : '', `aria-label="${label} · ${action}" ${!has && (b.op || j.shards < cost) ? 'disabled' : ''}`)}</article>`;
      })
      .join('')}</div>
    ${button('Trophies & records', 'journey')}${button('Point shop', 'market')}`,
  );
}
export function weeklyView(s) {
  const w = s.journey.week;
  return `<h2>This week</h2>${weekly.map(([id, label, goal]) => `<div class="quest-week">${progressLine(label, '', w[id], goal)}${button(w.claimed.includes(id) ? 'Claimed' : '+' + pace.weeklyPoints + ' pts', 'week/' + id, '', w[id] < goal || w.claimed.includes(id) ? 'disabled' : '')}</div>`).join('')}`;
}
function journey(s) {
  const j = s.journey,
    next = Math.min(...guaranteed.map(([step]) => step - (j.rounds % step)));
  const tier = guaranteed.find(([step]) => (j.rounds + next) % step === 0)[1];
  return page(
    top('Home', 'home', 'My progress', lootButton()) +
      `<div class="wallet"><b>${j.rounds} rounds</b><b>${next} to a ${tiers[tier].name} gift</b></div>
    ${button('Play the ×7 challenge', 'sevens', 'gold')}
    <h2>Mastery trophies</h2><div class="mastery-grid">${operators
      .map((op, i) => {
        const count = cm(s, op),
          best = Math.max(
            0,
            ...Object.entries(j.records)
              .filter(([id]) => id.startsWith(op + '-'))
              .map(([, points]) => points),
          );
        return `<div>${sphere(trophies[i])}${progressLine(modes[op][0] + ' · ' + rank(count), 'First tries · Best ' + best, count, masterySteps[rank(count)] || trophyGoal)}</div>`;
      })
      .join('')}</div>
    <h2>Badges · +${rules.badgePoints} points</h2>
    ${badges.map(([id, name, desc, total, count]) => progressLine((j.awards.includes(id) ? '★ ' : '') + name, desc, count(s), total)).join('')}
    ${button('Daily & weekly quests', 'quests')}${button('Point shop', 'market')}`,
  );
}
function store(s) {
  const j = s.journey;
  return page(
    top('Shop', 'shop', 'Point shop', lootButton()) +
      `<div class="wallet"><b>★ ${j.points.toLocaleString('en-US')} points</b>${button('My packs · ' + s.packs.length, 'packs')}</div>
    <div class="goods-grid"><article>
      <div class="goods-art">${productArt(productFor('booster'), boosterTiers[0].sets[0])}</div>
      <h2>Card Packs</h2><small>Green cash + points</small>
      ${button('See packs', 'products')}</article>${shop
      .map((item) => {
        const { id, slot, cost, detail } = item,
          owned = j.items.includes(id),
          wearing = j.equipped[slot] === id;
        const locked = j.rounds < item.rounds;
        const label = owned
          ? wearing
            ? 'Unequip'
            : 'Equip'
          : locked
            ? j.rounds + '/' + item.rounds + ' rounds'
            : cost
              ? cost.toLocaleString('en-US') + ' pts'
              : 'Locked';
        const art =
          slot === 'trim'
              ? sphere(byId[j.equipped.ball] || balls[0], id)
              : slot === 'avatar'
                ? avatarArt(id)
                : slot === 'decor'
                  ? jar()
                  : `<i class="sample art-${slot} sample-${id} ${id}"></i>`;
        return `<article><div class="goods-art">${art}</div><h2>${item.name}</h2><small>${detail}</small>
      ${button(label, (owned ? 'wear/' : 'buy/') + id, wearing ? 'gold' : '', `aria-label="${item.name} · ${label}" ${!owned && (locked || !cost || j.points < cost) ? 'disabled' : ''}`)}</article>`;
      })
      .join('')}</div>${button('Earn more points', 'play', 'gold')}`,
  );
}
export const jar = () =>
  '<span class="firefly-jar" aria-hidden="true"><i></i><i></i><i></i></span>';
export const adventureViews = {
  leaders,
  gym,
  choose,
  level,
  board,
  finish,
  vault,
  market: store,
  journey,
};
