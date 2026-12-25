import { usePlayer } from './boosterMath.testProfile.mjs';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const { chromium, webkit, firefox } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const url = new URL('Games/BoosterMath/index.html', process.env.BOOSTER_ROOT || 'http://127.0.0.1:5196/').href;
const out = process.env.BOOSTER_QA;
if (out) await mkdir(out, { recursive: true });
const sizes = [[320,568],[384,824],[390,844],[430,920],[844,390],[768,1024],[1024,768],[1440,900]];
for (const engine of [chromium, webkit, firefox]) {
  const browser = await engine.launch(engine === chromium
    ? { chromiumSandbox: true, executablePath: process.env.QA_CHROME } : {});
  try {
    const ctx = await browser.newContext({
      viewport: { width: 384, height: 824 }, hasTouch: true, reducedMotion: 'reduce',
    });
    const p = await ctx.newPage();
    await usePlayer(p);
    const errors = [];
    p.on('pageerror', error => errors.push(error.message));
    p.setDefaultTimeout(8000);
    const ready = () => p.waitForSelector('#shell[aria-busy=false]');
    const page = name => p.waitForSelector('#shell[data-page="' + name + '"]');
    const button = action => p.locator('[data-act="' + action + '"]:visible').first();
    async function tap(action) {
      await button(action).tap();
      await ready();
    }
    const read = () => p.evaluate(async () => (await (await import('./store.mjs')).transaction()).state);
    async function check(name) {
      for (const [width, height] of sizes) {
        await p.setViewportSize({ width, height });
        await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const overflow = await p.evaluate(() => {
          const doc = document.documentElement;
          const measurable = ['main', 'nav', '.jobs-head', '.job-list', '.job-offer', '.job-title', '.job-labels', '.job-task', '.job-skill', '.job-prize', '.job-end', '.job-filters', '.job-request', '.job-preview', '.job-won', '#dialog[open]'];
          return [doc.scrollWidth - doc.clientWidth, doc.scrollHeight - doc.clientHeight,
            ...[...document.querySelectorAll(measurable.join(','))].map(el => el.scrollWidth - el.clientWidth)];
        });
        assert.ok(Math.max(...overflow) <= 1, name + ' ' + width + ' overflow ' + overflow);
        if (name === 'mystery') {
          const fits = await p.locator('.job-preview .sealed-job').evaluate(el => {
            const card = el.getBoundingClientRect(), box = el.parentElement.getBoundingClientRect();
            return card.height > 0 && card.width > 0 && card.top >= box.top - 1 &&
              card.bottom <= box.bottom + 1 && card.left >= box.left - 1 && card.right <= box.right + 1;
          });
          assert.ok(fits, 'Mystery pack stays within its preview at ' + width);
          await p.locator('#dialog [data-act=confirm]').tap({ trial: true });
        }
        if (name === 'board') {
          const titles = await p.locator('.job-title').evaluateAll(elements => elements.every(el =>
            parseFloat(getComputedStyle(el).borderTopWidth) > 0 && el.scrollHeight <= el.clientHeight + 1));
          assert.ok(titles, 'Job titles fit their borders at ' + width);
          const readable = await p.locator('.job-offer').evaluateAll(notes => notes.every(note => {
            const [grade, difficulty] = note.querySelectorAll('.job-labels span');
            const symbol = note.querySelector('.job-symbol').getBoundingClientRect();
            const skill = note.querySelector('.job-skill').getBoundingClientRect();
            return grade.offsetTop === difficulty.offsetTop &&
              Math.min(symbol.width, symbol.height) >= 26 && symbol.right < skill.left;
          }));
          assert.ok(readable, 'Badges share a row and the math sign has room at ' + width);
          const [first, second, third] = await p.locator('.job-offer').evaluateAll(notes =>
            notes.slice(0, 3).map(note => note.getBoundingClientRect().toJSON()));
          assert.ok(Math.abs(first.top - second.top) < 1 && first.right < second.left &&
            first.bottom < third.top && Math.abs(first.left - third.left) < 1,
            'Two columns of separate job notes at ' + width);
        }
        if (out && engine === chromium)
          await p.screenshot({path: join(out, name + '-' + width + '.png')});
      }
      await p.setViewportSize({width:384, height:824});
    }

    // Start each browser at the beginning of the same shared signup window.
    await p.clock.install({ time: new Date('2026-12-20T12:00:00Z') });
    await p.goto(url);
    await page('home');
    await button('jobs').press('Enter');
    await page('jobs');
    await p.locator('.job-offer').first().waitFor();
    assert.equal(await p.locator('.campus, .leader-face, .gym-node').count(), 0);
    await tap('home');
    await page('home');
    assert.equal(await p.locator('[data-piece=stash],[data-piece=quests],[data-window=stats]').count(), 0);
    await p.evaluate(async () => {
      const {transaction} = await import('./store.mjs');
      await transaction(s => {
        s.settings.autoAdvance = false;
        const board = s.settings.jobs;
        const hot = board.offers.find(j => j.hot);
        Object.assign(hot, { id: 18, role: 2, goal: 5, grade: 0, mode: 'add', difficulty: 0, pack: 'sv03', mystery: false });
        Object.assign(board.offers[6], { id: 2, role: 11, mode: 'div', difficulty: 2, pack: 'sv07', mystery: true });
        board.offers.push({ ...board.offers[6], id: 3, mode: 'mul', difficulty: 1, goal: 20 });
        if (board.offers.length > 9) board.offers.splice(7, 1);
        s.summons.push({pack:'sv03', product:'blister', left:3});
        s.packs.push({id:'base1', xp:0});
      });
    });
    await p.reload();
    await page('home');
    await p.locator('[data-piece=jobs][data-hot]').waitFor();
    await tap('jobs');
    await page('jobs');
    assert.equal(await p.locator('.job-offer[data-hot]').count(), 1);
    assert.equal(await p.locator('.job-offer').first().getAttribute('data-act'), 'job/18');
    assert.equal(await button('job/18').locator('.job-double').innerText(), '×2');
    assert.deepEqual(await p.locator('#nav button').allInnerTexts(), ['Home', 'Jobs', 'Binder', 'Packs']);
    const packsNav = p.locator('#nav').getByRole('button', { name: 'Packs', exact: true });
    const packCount = async n => {
      assert.equal(await packsNav.getAttribute('data-count'), n ? String(n) : null);
      assert.equal(await packsNav.getAttribute('aria-description'), n ? n + ' unopened pack' + (n === 1 ? '' : 's') : null);
    };
    await packCount(4);
    await p.locator('#nav [data-act=home] img').evaluate(img => img.decode());
    await packsNav.locator('img').evaluateAll(images => Promise.all(images.map(img => img.decode())));
    assert.equal(await packsNav.locator('img').count(), 3);
    await p.locator('.job-image img').first().waitFor();
    assert.equal(await button('job/18').locator('.job-title').innerText(), 'Lisa');
    const hotSeconds = await button('job/18').locator('time').innerText();
    assert.match(hotSeconds, /^(?:5:00|4:[0-5]\d)$/);
    const color = locator => locator.evaluate(node => getComputedStyle(node).color);
    const common = 'rgb(85, 229, 163)';
    assert.equal(await color(button('job/18').locator('.pack-name')), common);
    assert.equal(await button('job/2').locator('.pack-name').count(), 0);
    assert.equal(await p.locator('.job-rewards,[data-act^="open-summon/"]').count(), 0);
    const checkGrades = async () => {
      const { offers } = (await read()).settings.jobs;
      assert.equal(new Set(offers.map(job => job.grade)).size, 7);
      assert.equal(await p.locator('.job-offer').count(), offers.length);
    };
    await checkGrades();
    const palette = ['#afe1ff','#bbf7bb','#fff2a3','#ffd1a0','#ffcbe5','#e3d4ff','#e3e5ea'];
    const paper = locator => locator.evaluate(node => getComputedStyle(node).getPropertyValue('--paper').trim());
    for (let i=0; i<palette.length; i++) {
      const offer = p.locator('.job-offer[data-grade="' + i + '"]').first();
      assert.equal(await paper(offer),palette[i]);
      assert.equal(await paper(offer.locator('.grade-tag')),palette[i]);
    }
    await tap('job-help');
    const key = p.locator('.job-help li');
    assert.equal(await key.count(),7);
    for (let i=0; i<palette.length; i++) assert.equal(await paper(key.nth(i)),palette[i]);
    await check('grade-help');
    await p.locator('#dialog [value=close]').tap();
    assert.equal(await p.locator('.job-offer .job-limit').count(), await p.locator('.job-offer').count());
    assert.equal(await button('job/18').locator('.job-limit').innerText(), '1 mistake allowed');
    await check('board');
    await tap('job-filters');
    const filter = (id, value) => p.locator('[data-job-filter=' + id + ']').selectOption(value);
    await filter('to','0');
    await filter('mode','div');
    assert.equal(await p.locator('.job-offer').count(), 0);
    await p.locator('.job-empty button').tap();
    await filter('from','6');
    assert.equal(await paper(p.locator('[data-job-filter=from]')),palette[6]);
    assert.equal(await paper(p.locator('.job-summary .grade-tag')),palette[6]);
    await filter('mode','div');
    await filter('difficulty','2');
    assert.ok(await button('job/2').count());
    await check('filters');
    await tap('job/2');
    assert.equal(await paper(p.locator('.job-detail .grade-tag')),palette[6]);
    assert.equal(await p.locator('.job-preview .sealed-job').count(), 1);
    assert.doesNotMatch(await p.locator('.job-detail').innerText(), /Stellar Crown/);
    assert.equal(await p.locator('.job-detail .pack-name').count(), 0);
    assert.equal(await p.locator('.job-detail h2').innerText(), 'Ben needs help with division.');
    await check('mystery');
    await p.locator('#dialog [value=close]').tap();
    await tap('job-reset');
    await tap('job-filters');
    await button('job/18').locator('.job-view').tap();
    await p.locator('.job-detail img').waitFor();
    assert.match(await p.locator('.job-detail').innerText(), /2 packs.*2× points/);
    assert.match(await p.locator('.job-detail').innerText(), /20 cards total/);
    assert.match(await p.locator('.job-detail').innerText(), /Obsidian Flames/);
    assert.equal(await p.locator('.job-detail h2').innerText(), 'Lisa needs help with addition.');
    assert.equal(await color(p.locator('.job-detail .pack-name')), common);
    assert.equal(await p.locator('.job-detail .job-limit').innerText(), '1 mistake allowed');
    assert.match(await p.locator('.job-detail').innerText(), /One try only!/);
    await check('details');
    await tap('confirm');
    await page('round');
    assert.equal(await paper(p.locator('.round-head .grade-tag')),palette[0]);
    const solve = async (correct = true) => {
      const index = await p.evaluate(async correct => {
        const s = (await (await import('./store.mjs')).transaction()).state;
        const q = (await import('./math.mjs')).currentQuestion(s.session);
        return q.options.findIndex(value => (value === q.answer) === correct);
      }, correct);
      await tap('answer/' + index);
      if (correct) {
        await p.locator('.success').waitFor();
        assert.match(await p.locator('.success').textContent(),/Correct! The answer is /);
        assert.equal(await p.locator('[data-act^="advance/"]').count(),0);
        await p.locator('.success').waitFor({state:'detached'});
        await ready();
      }
    };
    await p.locator('.job-chain').waitFor();
    const chain = () => p.locator('.job-chain').evaluate(c => {
      const ctx = c.getContext('2d');
      const frame = c.parentElement;
      if (!frame.matches('.round-art') || c.clientWidth !== frame.clientWidth ||
          c.clientHeight !== frame.clientHeight) throw Error('Chain must fill the display');
      for (const x of [.14, .86]) for (const y of [.14, .86]) {
        const pixels = ctx.getImageData(c.width*x - 22, c.height*y - 22, 44, 44).data;
        if (!pixels.some((v,i) => i % 4 === 3 && v > 128)) throw Error('Missing diagonal');
      }
      return Number(c.dataset.links);
    });
    const intact = await chain();
    await solve(false);
    assert.match(await p.locator('.equation').innerText(), /0 mistakes left/);
    assert.equal(await chain(), intact, 'A miss leaves the chain intact');
    assert.equal((await read()).session.done,0);
    await solve();
    const shorter = await chain();
    assert.equal(shorter, intact - 1);
    await packsNav.tap();
    await p.locator('.pack-stream').waitFor();
    assert.equal(await packsNav.getAttribute('aria-current'), 'page');
    assert.equal(await p.locator('#nav .active').count(), 1);
    await tap('open-summon/0');
    await p.locator('#dialog [value=close]').tap();
    assert.equal((await read()).summons[0].left, 3);
    await tap('my-binder');
    assert.equal(await button('my-binder').getAttribute('aria-current'), 'page');
    assert.equal(await p.locator('.pack-stream').count(), 0);
    await tap('jobs');
    await checkGrades();
    assert.match(await button('resume').innerText(), /Lisa/);
    await tap('resume');
    await p.reload();
    await page('round');
    assert.equal((await read()).session.done,1);
    assert.equal((await read()).session.jobMistakes,1);
    assert.equal(await chain(), shorter, 'Resume restores exactly the remaining links');
    assert.match(await p.locator('.round-head').innerText(), /Lisa/);
    assert.equal((await read()).journey.energy.bolts,9);
    await p.locator('.round-art img').waitFor();
    await check('math');
    for(let i=1;i<5;i++) {
      assert.equal(await p.locator('.last-question').count(),Number(i === 4));
      assert.equal(await p.locator('.last-lock').count(),0,'reduced motion keeps the lock still');
      await solve();
    }
    await page('unlocked');
    await p.locator('.job-won img').waitFor();
    assert.equal(await p.locator('.job-chain').count(), 0, 'Reduced motion skips the fall');
    await check('reward');
    await packCount(6);
    const reward = await read();
    assert.deepEqual(reward.summons[0], {pack:'sv03', product:'booster', left:2});
    assert.match(await p.locator('.job-won').innerText(), /2 packs · 20 cards/);
    assert.match(await p.locator('.job-won').innerText(), /104 points/);
    assert.equal(await color(p.locator('.job-won h1 .pack-name')), common);
    await tap('job-pack');
    assert.deepEqual(await p.locator('#dialog button').allTextContents(), ['Open Pack','Open All · 5 packs','Send as Gift','Trade it','Send to Binder']);
    await tap('confirm');
    await page('reveal');
    await packCount(5);
    const opened = await read();
    assert.equal(opened.reveal.pack, 'sv03');
    assert.equal(opened.reveal.items.length, 10);
    assert.deepEqual(opened.summons, [{pack:'sv03', product:'booster', left:1}, {pack:'sv03', product:'blister', left:3}]);
    await tap('all');
    await tap('results-packs');
    await p.locator('.pack-stream').waitFor();
    assert.equal(await packsNav.getAttribute('aria-current'), 'page');
    assert.deepEqual((await read()).summons, opened.summons);
    await tap('home');
    await page('home');
    await p.evaluate(async () => {
      const {transaction} = await import('./store.mjs');
      await transaction(s => {
        s.settings.jobs.offers.find(j => j.id === 2).expires = Date.now() + 5000;
        Object.assign(s.settings.jobs.offers.find(j => j.id === 3), {
          grade: 6, difficulty: 2, mode: 'div', goal: 5, mystery: true, pack: 'sv07',
        });
        s.settings.autoAdvance = true;
      });
    });
    await p.reload();
    await page('home');
    assert.equal(await p.locator('[data-piece=jobs][data-hot]').count(), 0);
    await tap('jobs');
    await tap('job/2');
    await p.waitForSelector('#dialog [data-act=confirm]:disabled');
    await p.locator('#dialog [value=close]').tap();
    await p.locator('[data-act="job/2"]').waitFor({state:'detached'});
    await checkGrades();
    assert.equal((await read()).journey.energy.bolts,9);
    // Play through a mystery job with automatic advance. Bank its prize and reload.
    await tap('job/3');
    await tap('confirm');
    await page('round');
    await p.locator('.round-art .sealed-job').waitFor();
    await p.emulateMedia({reducedMotion:'no-preference'});
    for (let i = 0; i < 5; i++) {
      await p.locator('.answer:enabled').first().waitFor();
      const lock = p.locator('.last-lock');
      assert.equal(await lock.count(), Number(i===4));
      if (i===4) {
        assert.equal(await lock.evaluate(el=>getComputedStyle(el).animationName),'lock-rattle');
        assert.equal(await lock.evaluate(el=>getComputedStyle(el).animationDuration),'1.2s');
        const rect=await p.locator('.round-art').boundingBox(), clasp=await lock.boundingBox();
        assert.ok(Math.abs(rect.x + rect.width/2 - clasp.x - clasp.width/2) < 9);
        assert.ok(Math.abs(rect.y + rect.height/2 - clasp.y - clasp.height/2) < 9);
      }
      const s = await read();
      assert.equal(s.session.done, i);
      const q = await p.evaluate(async session => (await import('./math.mjs')).currentQuestion(session), s.session);
      await tap('answer/' + q.options.indexOf(q.answer));
    }
    await page('unlocked');
    assert.match(await p.locator('.job-won h1').innerText(), /Stellar Crown/);
    await p.locator('.job-won .job-chain').waitFor({state:'detached'});
    await p.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await color(p.locator('.job-won h1 .pack-name')), 'rgb(98, 188, 255)');
    await tap('job-pack');
    await p.locator('#dialog [value=close]').tap();
    await page('my-binder');
    await p.reload();
    await page('home');
    await tap('my-binder');
    await tap('binder-tab/packs');
    assert.match(await p.locator('.pack-stream .pack-option').first().innerText(), /Stellar Crown/);
    assert.equal(await color(button('open-summon/1').locator('.pack-name')), common);
    const saved = await read();
    assert.equal(saved.journey.energy.bolts, 8);
    assert.equal(saved.session, null);
    assert.deepEqual(saved.summons[0], {pack:'sv07', product:'booster', left:1});
    assert.equal(saved.summons[1].left, 1);
    await tap('open-summon/1');
    await tap('confirm');
    await page('reveal');
    const secondPack = await read();
    assert.equal(secondPack.reveal.pack, 'sv03');
    assert.equal(secondPack.reveal.items.length, 10);
    assert.equal(secondPack.summons.some(p => p.pack === 'sv03' && p.product === 'booster'), false);
    await tap('all');
    await tap('results-home');
    await page('home');
    await tap('jobs');
    assert.equal(await button('job/3').count(), 0, 'Completed regular job stayed off the board after reload');
    assert.equal(await button('job/18').count(), 0, 'Completed Hot Job stayed off the board after reload');
    const strict = p.locator('.job-offer').filter({ hasText: '0 mistakes allowed' }).first();
    await strict.tap();
    await tap('confirm');
    await page('round');
    const beforeFail = await read();
    await solve(false);
    await page('jobs');
    assert.match(await p.locator('#dialog').innerText(), /Job ended/);
    assert.equal((await read()).session, null);
    assert.deepEqual((await read()).summons, beforeFail.summons);
    assert.match(await button('confirm').innerText(), /Try again.*1/);
    if (out) await p.screenshot({path:join(out, engine.name() + '-retry.png')});
    await p.locator('#dialog [value=close]').tap();
    const failed = beforeFail.session.job;
    assert.equal(await button('job/' + failed.id).count(), 1);
    assert.deepEqual((await read()).journey.energy, beforeFail.journey.energy);
    await p.reload();
    await page('home');
    await tap('jobs');
    await tap('job/' + failed.id);
    await tap('confirm');
    await page('round');
    const retried = await read();
    assert.deepEqual(retried.session.job, failed);
    assert.equal(retried.session.done, 0);
    assert.equal(retried.session.jobMistakes, 0);
    assert.equal(retried.journey.energy.bolts, beforeFail.journey.energy.bolts - 1);
    await solve(false);
    await page('jobs');
    await p.locator('#dialog [value=close]').tap();
    await p.clock.fastForward(360001);
    const savedRetry = button('job-retry/' + failed.id);
    await savedRetry.waitFor();
    await savedRetry.tap();
    await tap('confirm');
    await page('round');
    assert.deepEqual((await read()).session.job, failed);
    await solve(false);
    await page('jobs');
    await p.locator('#dialog [value=close]').tap();
    const hotOffer = p.locator('.job-offer[data-hot]');
    await hotOffer.tap();
    await p.locator('#dialog [value=close]').tap();
    assert.equal(await hotOffer.count(), 1, 'Previewing the Hot Job does not spend the attempt');
    const beforeHot = await read();
    await hotOffer.tap();
    await tap('confirm');
    await page('round');
    const hotLimit = await p.evaluate(async () => {
      const s = (await (await import('./store.mjs')).transaction()).state;
      return (await import('./jobs.mjs')).mistakeLimit(s.session.job);
    });
    for (let i = 0; i <= hotLimit; i++) {
      await solve(false);
      if (i < hotLimit) await solve();
    }
    await page('jobs');
    assert.match(await p.locator('#dialog').innerText(), /Hot Job ended/);
    assert.equal(await button('confirm').count(), 0);
    assert.equal(await hotOffer.count(), 0);
    assert.equal(await p.locator('.job-retry').count(), 0);
    if (out) await p.screenshot({path:join(out, engine.name() + '-hot-ended.png')});
    await p.locator('#dialog [value=close]').tap();
    await p.reload();
    await page('home');
    assert.equal(await p.locator('[data-piece=jobs][data-hot]').count(), 0);
    await tap('jobs');
    await page('jobs');
    assert.equal(await hotOffer.count(), 0);
    const afterHot = await read();
    assert.equal(afterHot.session, null);
    assert.equal(afterHot.settings.jobRetry, undefined);
    assert.equal(afterHot.journey.energy.bolts, beforeHot.journey.energy.bolts - 1);
    assert.deepEqual(afterHot.summons, beforeHot.summons);
    await tap('my-binder');
    await tap('binder-tab/packs');
    await tap('open-earned/base1');
    await tap('confirm');
    await page('reveal');
    assert.equal((await read()).reveal.items.length, 5);
    assert.deepEqual(errors, []);
    console.log(engine.name(), 'jobs, filters, expiry, resume, opening, prior rewards and', sizes.length, 'viewport sizes passed');
  } finally {
    await browser.close();
  }
}
