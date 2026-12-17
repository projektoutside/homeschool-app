import {
  startRun,
  elapsed,
  roundBudget,
  comboRemaining,
  comboWindow,
  totalTime,
  target,
  isTimed,
  scoreRun,
  expired,
  freeze,
  unfreeze,
  submit,
} from './sprint.mjs';
import { adventureViews, comboPrompt, scoring, odds, packOdds, gymInvite, leaderPreview } from './adventure-view.mjs';
import { claimWeek, purchase, craft, wear } from './vault.mjs';
import { settle } from './progress.mjs';
import { byId, goods, tiers, pace, levelsPerMap, gymStage, gymOpen, nextGymStage, wonGymMaster } from './run-rules.mjs';
import { cue } from './audio.mjs';
import { energyStatus, OutOfEnergy } from './energy.mjs';

export function adventureController({
  u,
  main,
  read,
  change,
  draw,
  route,
  run,
  resume,
  modal,
  notify,
  asleep,
}) {
  let clock,
    revealTimer,
    lastCue,
    feedbackUntil = 0;
  let nextPackPurchase = 0;
  const reduce = () =>
    read().settings.motion === 'reduced' ||
    (read().settings.motion === 'system' &&
      matchMedia('(prefers-reduced-motion: reduce)').matches);
  const vibrate = (ms) => {
    if (
      read().settings.haptics &&
      read().settings.sound &&
      !reduce() &&
      !asleep()
    )
      navigator.vibrate?.(ms);
  };
  function stopReveal() {
    clearTimeout(revealTimer);
    u.phase = 'ready';
  }
  function update() {
    clearInterval(clock);
    if (u.page !== 'finish') stopReveal();
    if (u.page !== 'board') {
      u.feedback = false;
      return;
    }
    const r = read().journey.run;
    if (!r || r.paused) return;
    const score = scoreRun(r);
    const dial = main.querySelector('.run-dial');
    const bar = main.querySelector('.run-line i');
    const counter = main.querySelector('.countdown-number');
    const combo = main.querySelector('.combo-clock');
    const comboBar = combo?.querySelector('i');
    const comboTime = combo?.querySelector('strong');
    let comboActive = combo && score.combo > 0;
    function updateCombo(at) {
      const ms = comboRemaining(score, at);
      comboBar.style.transform =
        'scaleX(' + ms / comboWindow(score.combo, score.comboMs) + ')';
      comboTime.textContent = (Math.ceil(ms / 100) / 10).toFixed(1) + 's';
      combo.classList.toggle('low', ms > 0 && ms <= 1500);
      if (!ms) {
        comboActive = false;
        const streak = main.querySelector('.run-combo');
        if (streak) {
          streak.querySelector('small').textContent = 'Combo · 1×';
          streak.querySelector('b').textContent = '0';
        } else combo.querySelector('span').textContent = 'Combo timer';
        main.querySelector('.problem p').textContent = comboPrompt(score, 0);
      }
    }
    function tick() {
      if (asleep()) return;
      const now = Date.now();
      if (counter) {
        if (now >= r.since) {
          cue('correct', { rate: 1.3, volume: 0.5 });
          return draw();
        }
        const n = Math.ceil((r.since - now) / 800);
        if (lastCue !== n) {
          lastCue = n;
          counter.textContent = n;
          if (!reduce())
            counter.animate(
              [
                { transform: 'scale(.68)', opacity: 0.1 },
                { transform: 'scale(1)', opacity: 1 },
              ],
              { duration: 220 },
            );
          cue('tap', { rate: 1.3 - n * 0.12 });
        }
        return;
      }
      const at = elapsed(r, now),
        remaining = Math.max(0, totalTime(score) - at);
      if (isTimed(r)) dial.textContent = Math.ceil(remaining / 1000);
      const ratio = isTimed(r)
        ? remaining / roundBudget(score)
        : score.count / target(r);
      dial.style.setProperty('--fraction', ratio);
      dial.classList.toggle('near', isTimed(r) && remaining <= 10000);
      bar.style.transform = 'scaleX(' + ratio + ')';
      if (comboActive) updateCombo(at);
      if (u.feedback && now < feedbackUntil) return;
      if (expired(r, score, now)) return run('settle/' + r.seed);
      if (u.feedback) {
        u.feedback = false;
        draw();
      }
    }
    clock = setInterval(tick, 67);
    tick();
  }
  function pause() {
    if (u.page !== 'board' || !read()?.journey.run || read().journey.run.paused)
      return;
    const now = Date.now(),
      seed = read().journey.run.seed;
    u.feedback = false;
    change((s) => {
      const r = s.journey.run;
      if (r?.seed === seed) freeze(r, now);
    })
      .then(draw)
      .catch(() => notify('Could not save. Please try again.'));
  }
  async function launch(mode, depth, style, gymLevel, replace) {
    const s = read();
    if (replace && replace !== s) return notify('Your round changed. Pick a level again.');
    if ((!replace && (s.session || s.journey.run)) ||
        (s.reveal && !(gymLevel && s.reveal.phase === 'results'))) return resume();
    await change((next) => {
      if (replace) {
        next.session = null;
        next.journey.run = null;
      }
      if (gymLevel && next.reveal?.phase === 'results') next.reveal = null;
      // The transaction must keep the original round if the new one cannot start.
      if (!startRun(next, mode, depth, style, Date.now(), gymLevel))
        throw Error('Cannot start this round');
    });
    lastCue = 0;
    u.replay = { mode, depth, style, gymLevel };
    u.feedback = false;
    route('board');
  }
  async function act(key, arg, b) {
    const s = read(),
      j = s.journey,
      r = j.run;
    switch (key) {
      case 'gym':
        if (u.page === 'finish') u.gymMap = gymStage(j.last?.gymLevel)?.map;
        route('gym');
        break;
      case 'gym-map': {
        const map = Number(arg);
        const first = map * levelsPerMap + 1;
        if (!['leaders', 'gym', 'finish'].includes(u.page) || !Number.isInteger(map) || !gymStage(first)) break;
        const savedMap = gymStage(r?.gymLevel)?.map;
        if (!gymOpen(j, first) || (savedMap != null && savedMap !== map)) {
          if (u.page === 'leaders') modal(leaderPreview(map, j));
          break;
        }
        u.gymMap = map;
        route('gym');
        break;
      }
      case 'quest-leo':
      case 'gym-level': {
        const daily = key === 'quest-leo';
        if (u.page !== (daily ? 'quests' : 'gym')) break;
        const stage = gymStage(daily ? Math.min((j.gymWins?.length ?? 0)+1, levelsPerMap) : Number(arg));
        if (!stage || !gymOpen(j, stage.level)) break;
        if (daily && (s.session || r)) {
          resume();
          break;
        }
        if (r?.gymLevel || (s.reveal && s.reveal.phase !== 'results')) {
          resume();
          break;
        }
        if (!energyStatus(j).bolts) throw new OutOfEnergy();
        const replace = r || s.session ? s : null;
        modal(
          gymInvite(stage, j.gymWins?.[stage.level - 1], replace),
          () => launch(stage.ops[0], stage.depth, 'timed', stage.level, replace),
          replace ? 'End round &amp; start level ' + stage.level
            : stage.boss ? 'Challenge ' + stage.name
            : 'Start level ' + stage.level,
        );
        break;
      }
      case 'choose':
        if (r || s.session || s.reveal) resume();
        else route('choose');
        break;
      case 'style':
        u.practice = arg === 'practice';
        draw();
        break;
      case 'op':
        u.op = arg;
        route('level');
        break;
      case 'level':
        await launch(u.op, Number(arg), u.practice ? 'practice' : 'timed');
        break;
      case 'sevens':
        await launch('mul', 1, 'sevens');
        break;
      case 'next-level': {
        const next = nextGymStage(j);
        if (u.page === 'finish' && next)
          await launch(next.ops[0], next.depth, 'timed', next.level);
        break;
      }
      case 'retry-run': {
        const replay = j.last || u.replay;
        const stage = gymStage(replay?.gymLevel);
        if (stage) await launch(stage.ops[0], stage.depth, 'timed', stage.level);
        else if (replay) await launch(replay.mode, replay.depth, replay.style, replay.gymLevel);
        else route('choose');
        break;
      }
      case 'scoring':
        modal(scoring());
        break;
      case 'pack-odds':
        modal(packOdds(s.journey));
        break;
      case 'ball-odds':
        modal(odds(s.journey));
        break;
      case 'hold':
        pause();
        break;
      case 'continue':
        if (r?.paused && !asleep()) {
          lastCue = 0;
          await change((next) => unfreeze(next.journey.run, Date.now()));
          u.feedback = false;
          draw();
        }
        break;
      case 'leave':
        if (r?.paused)
          modal(
            '<h2>End this round?</h2><p>This round will not earn a prize. Your earlier rewards are safe.</p>',
            async () => {
              await change((next) => {
                if (next.journey.run?.seed === r.seed) next.journey.run = null;
              });
              if (r.gymLevel) u.gymMap = gymStage(r.gymLevel).map;
              route(r.gymLevel ? 'gym' : 'choose');
            },
          );
        break;
      case 'pick': {
        if (asleep() || u.feedback || u.page !== 'board' || !r || r.paused)
          break;
        const now = Date.now();
        const [seed, index] = b.dataset.token.split('-').map(Number);
        if (
          !(await change((next) =>
            submit(next.journey.run, seed, index, Number(arg), now),
          ))
        )
          break;
        const score = scoreRun(read().journey.run),
          q = score.last;
        u.feedback = true;
        feedbackUntil = q.ok
          ? now + pace.correctFeedbackMs
          : Date.now() + (isTimed(r) ? 920 : 1500);
        cue(q.ok ? 'correct' : 'retry', {
          rate: Math.min(1.38, 0.97 + score.combo * 0.025),
        });
        if (q.label) {
          cue('badge', { volume: 0.5 });
          vibrate(24);
        } else if (q.ok) vibrate(9);
        draw();
        if (q.ok && !reduce()) {
          const value = main.querySelector('#score-now');
          const t = performance.now();
          function count(at) {
            if (!value?.isConnected) return;
            const progress = Math.min(1, Math.max(0, (at - t) / 255));
            value.textContent =
              score.points - Math.round(q.points * (1 - progress) ** 3);
            if (progress < 1) requestAnimationFrame(count);
          }
          requestAnimationFrame(count);
        }
        break;
      }
      case 'settle': {
        if (u.page !== 'board' || !r || r.paused || asleep()) break;
        u.replay = { mode: r.mode, depth: r.depth, style: r.style, gymLevel: r.gymLevel };
        const result = await change((next) =>
          settle(next, Number(arg), Date.now()),
        );
        if (result === undefined) break;
        stopReveal();
        if (result) cue(result.perfect ? 'level' : 'badge');
        route('finish');
        break;
      }
      case 'discover':
      case 'skip-loot': {
        const loot = j.last;
        if (u.page !== 'finish' || !wonGymMaster(loot) || !loot.drop || loot.revealed)
          break;
        const tier = byId[loot.drop.id].tier;
        if (key === 'discover' && !reduce()) {
          if (u.phase === 'opening') break;
          u.phase = 'opening';
          cue('charge', { rate: tiers[tier].pitch, volume: 0.65 });
          draw();
          const page = u.page;
          revealTimer = setTimeout(
            () => {
              if (u.page === page && u.phase === 'opening') run('skip-loot');
            },
            850 + 110 * tier,
          );
        } else {
          stopReveal();
          await change((next) => {
            if (next.journey.last?.seed === loot.seed)
              next.journey.last.revealed = true;
          });
          cue(['card', 'correct', 'badge', 'rare', 'prize', 'level'][tier], {
            rate: tiers[tier].pitch,
          });
          vibrate(15 + 6 * tier);
          draw();
        }
        break;
      }
      case 'last-result':
        if (j.last && !r && !s.session && !s.reveal) route('finish');
        break;
      case 'vault':
        u.set = 0;
        if (u.page === 'finish' && wonGymMaster(j.last) && j.last.drop) {
          const item = byId[j.last.drop.id];
          u.set = item.secret ? 3 : item.set;
        }
        route('vault');
        break;
      case 'market':
      case 'journey':
        route(key);
        break;
      case 'ball-set':
        u.set = Number(arg);
        draw();
        break;
      case 'week':
        if (await change((next) => claimWeek(next.journey, arg))) cue('badge');
        draw();
        break;
      case 'craft':
      case 'buy':
      case 'wear': {
        const pack = key === 'buy' && arg === 'pack';
        if (pack && performance.now() < nextPackPurchase) break;
        const op =
          key === 'craft'
            ? craft
            : key === 'buy'
              ? purchase
              : (next, id) => wear(next.journey, id);
        const ok = await change((next) => op(next, arg));
        if (!ok) break;
        if (pack) nextPackPurchase = performance.now() + 550;
        const name = (goods[arg] || byId[arg]).name;
        draw();
        if (pack) notify('Booster added to My packs');
        else if (key === 'craft') notify(name + ' crafted!');
        else
          notify(
            name +
              (Object.values(read().journey.equipped).includes(arg)
                ? ' equipped'
                : ' put away'),
          );
        cue(key === 'wear' ? 'tap' : 'prize', { volume: 0.55 });
        break;
      }
      default:
        return false;
    }
    return true;
  }
  return { update, pause, act, views: adventureViews };
}
