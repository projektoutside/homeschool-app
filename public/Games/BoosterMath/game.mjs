import { firstId, firstName, shopOnly, availablePacks } from './base-first.mjs';
import { connectPlayer, accountError } from './league-player.mjs';
import { openLeague } from './league.mjs';
import { packStock, validPack } from './pack-trades.mjs';
import { playerId } from './league-rules.mjs';
import { signedIn, pauseLeague } from './league-connection.mjs';
import { setupTradeGlow, setupWantGlow } from './trade-glow.mjs';
import { createNudges } from './nudges.mjs';
import { trophyPicker, trophyView } from './trophy-case.mjs';
import { showChain } from './job-chain.mjs';
import { mountGuide, toggleGuide } from './visual-guide.mjs';
import { saveKey } from './save-slot.mjs';
import { season, startingCash } from './season.mjs';
import {
  modes,
  gymsEnabled,
  rules,
  productFor,
  boosterTier,
} from './catalog.mjs';
import { openingPlan, openingBatches, openBatch, recordPulls, newReceipt, highlightPages, collectPicks } from './fast-open.mjs';
import { binderPacks, productKey, productArt, packLabel } from './products.mjs';
import { buyPacks, maxPacks, buyReward } from './vault.mjs';
import { offer, canBuy } from './luck.mjs';
import { rewardPreview, energyInfo } from './desk-shop.mjs';
import { buyEnergy, refillPrices, energyRules, energyStatus, extraBolts, OutOfEnergy, upgradeCosts, upgradeLightning } from './energy.mjs';
import { albumSize } from './card-views.mjs';
import { availablePrices, cashText, loadMarket, marketUpdates } from './card-market.mjs';
import {
  refreshPhotos,
  resetGallery,
  uploadPhoto,
  removePhoto,
  cycleBundledVariant,
} from './print-binder.mjs';
import { sets, setById, cardById, photoIds, defaultSet } from './library.mjs';
import { retryCardImages } from './tcgdex.mjs';
import { syncLiveCatalog } from './tcgdex-live.mjs';
import { currentQuestion } from './math.mjs';
import {
  start,
  answer,
  advance,
  openPack,
  summon,
  openSummon,
  setWanted,
  sealedBoxes,
  openSetBox,
  boxPackCount,
  commonExtras,
  cardCents,
  collectionValue,
  toggleBinderCard,
  placeBinderCard,
  sortBinder,
  undoBinderMove,
  newBinderPage,
  removeEmptyPage,
  pocketsPerPage,
  extraCopies,
  tossCopies,
  sellCard,
  reviewSale,
  confirmSale,
  acceptJob,
  retryJob,
  fresh,
  migrate,
} from './progress.mjs';
import { powerSequence, chargePower, canCharge, hotJobDelay, availableJob, needsJobRefresh, refreshBoard, grades } from './jobs.mjs';
import { jobDetails, jobHelp, jobListings, retryDetails, tickClocks } from './job-view.mjs';
import { transaction } from './store.mjs';
import {
  navigation,
  screen,
  subjectPreview,
  albumGrid,
  binderGrid,
  bindCollection,
  binderSortOptions,
  pagePicker,
  cardFacts,
  btn,
  confirmPack,
  confirmOpening,
  boxPreview,
  variantButton,
  bindPackQuantity,
  packCheckout,
  tossPreview,
  salePreview,
  bulkPreview,
  bulkSummary,
  autoSellOptions,
  fullInspect,
  correctMessage,
} from './ui.mjs';
import { bindPageGestures, turnPage, animatePlacement } from './book.mjs';
import { cue, configure, unlock } from './audio.mjs';
import { ballWait, refillClock } from './ball-cooldowns.mjs';
import { setUpRoom, resetRoom, updateDeskInventory, updateBallCounters } from './desk.mjs';
import { playSummon } from './summon.mjs';
import { bindOpening } from './pack-opening.mjs';
import { presentCard, presentPack, readyCard } from './card-reveal.mjs';
import {adventureController} from './adventure-controller.mjs';
const $ = (id) => document.getElementById(id),
  main = $('main'),
  dialog = $('dialog');
let player, state,
  busy = false,
  noticeTimer,
  tearPack,
  clearJobChain,
  advanceTimer,
  hostPaused = false,
  checkForUpdate,
  confirmAction;
const u = { page: 'home' };
const tapPower = powerSequence();
const asleep = () => document.hidden || hostPaused;
const adventure=adventureController({u,main,read:()=>state,change,draw,route,run,resume,modal,notify,
  asleep});
const channel =
  typeof BroadcastChannel === 'function'
    ? new BroadcastChannel(saveKey('changes'))
    : null;
function notify(text, visitId) {
  clearTimeout(noticeTimer);
  const notice=$('notice');
  if (playerId(visitId)) {
    const visit=document.createElement('button');
    visit.type='button';
    visit.dataset.act='visit-player';
    visit.dataset.player=visitId;
    visit.textContent=text;
    notice.replaceChildren(visit);
  } else notice.textContent=text;
  noticeTimer = setTimeout(() => notice.replaceChildren(), notice.firstElementChild ? 6000 : 3200);
}
let ballTimer;
function refreshBalls() {
  clearTimeout(ballTimer);
  if (!state || document.hidden || hostPaused) return;
  const desk = main.querySelector('collector-desk');
  if (!desk) return;
  const j = state.journey;
  const now = Date.now();
  updateBallCounters(desk, j, now);
  for (const counter of main.querySelectorAll('[data-ball-stock]')) {
    const count = ballWait(j, counter.dataset.ballStock, now) ? '×0' : '×1';
    if (counter.textContent !== count) counter.textContent = count;
  }
  const preview = dialog.open && dialog.querySelector('[data-ball-wait]');
  if (preview) {
    const wait = ballWait(j, preview.dataset.ballWait, now);
    preview.textContent = wait ? 'Free refill in ' + refillClock(wait) : 'Ready on your desk! Use it to summon a pack.';
    if (!wait) {
      dialog.querySelector('[data-offer-cost]')?.remove();
      dialog.querySelector('[data-act=confirm]')?.remove();
      confirmAction = null;
    }
  }
  // One visible clock for the whole desk. No writes or timers while away or full.
  const waits = Object.keys(j.ballCooldowns).map(id => ballWait(j, id, now)).filter(Boolean);
  if (waits.length) ballTimer = setTimeout(refreshBalls, Math.min(1000, ...waits));
}

let refillTimer;
function refreshEnergy() {
  clearTimeout(refillTimer);
  const meter = main.querySelector('.desk-energy, .jobs-head [data-act=energy]');
  const popup = dialog.open && dialog.querySelector('.energy-info');
  if ((!meter && !popup) || document.hidden || hostPaused) return;
  const { bolts, wait } = energyStatus(state.journey);
  const seconds = Math.ceil(wait / 1000);
  const time = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  const capacity = energyRules(state.journey).capacity;
  const count = Math.min(bolts,capacity) + '/' + capacity + (bolts>capacity?' +'+(bolts-capacity):'');
  if (meter) {
    meter.setAttribute('aria-label', 'Energy ' + count + (wait ? ' · Next bolt in ' + time : ' · Full'));
    meter.querySelector('[data-bolt-count]').textContent = count;
    const timer = meter.querySelector('[data-refill]');
    if (timer) timer.textContent = wait ? time : '';
  }
  if (popup) {
    popup.querySelector('h2').textContent = bolts ? 'Energy' : 'Out of energy';
    popup.querySelector('[data-bolt-count]').textContent = count;
    popup.querySelector('[data-refill]').textContent = wait ? 'Next bolt in ' + time : 'Energy full!';
    popup.querySelector('.energy-shop b').textContent = '★ ' + state.journey.points.toLocaleString('en-US') + ' points';
    for (const b of popup.querySelectorAll('[data-refill-kind]'))
      b.disabled = !wait || state.journey.points < refillPrices[b.dataset.refillKind];
    popup.querySelectorAll('i').forEach((cell, i) => cell.toggleAttribute('data-filled', i < bolts));
  }
  if (wait) refillTimer = setTimeout(refreshEnergy, wait % 1000 || 1000);
}
function route(page) {
  u.page = !gymsEnabled && ['campus', 'leaders', 'gym'].includes(page) ? 'jobs' : page;
  main.scrollTop = 0;
  draw();
  main.focus({ preventScroll: true });
}
function resume() {
  route(state.reveal ? 'reveal' : state.session ? 'round' : state.journey.run ? 'board' : 'home');
}
const feedbackMs = 720;
function scheduleAdvance() {
  clearTimeout(advanceTimer);
  const r = state?.session;
  if (
    u.page !== 'round' ||
    r?.feedback !== 'correct' ||
    hostPaused ||
    document.hidden ||
    dialog.open
  )
    return;
  advanceTimer = setTimeout(() => {
    if (busy) scheduleAdvance();
    else run('advance/' + r.seed);
  }, feedbackMs);
}
let jobTimer;
function updateJobs() {
  clearTimeout(jobTimer);
  if (hostPaused || document.hidden) return;
  const now = Date.now();
  if (u.page === 'home') {
    const icon = main.querySelector('[data-piece=jobs]');
    if (!icon) return;
    const board = state.settings.jobs;
    const hot = board.offers.find(job => job.hot);
    const active = !!hot && hot.expires > now;
    icon.toggleAttribute('data-hot', active);
    if (active) icon.setAttribute('aria-description', 'Hot job! Double packs and points.');
    else icon.removeAttribute('aria-description');
    const remaining = hotJobDelay(board, now);
    if (remaining <= 0 && !busy && !dialog.open) run('job-refresh');
    jobTimer = setTimeout(updateJobs, remaining > 0 ? Math.min(remaining, 1200000) : 1000);
    return;
  }
  if (u.page !== 'jobs') return;
  tickClocks(main, now);
  if (dialog.open) tickClocks(dialog, now);
  if (!busy && needsJobRefresh(state.settings.jobs, now)) run('job-refresh');
  const nextHotChange = hotJobDelay(state.settings.jobs, now);
  const tick = 1000 - now % 1000;
  jobTimer = setTimeout(updateJobs, nextHotChange > 0 ? Math.min(tick, nextHotChange) : tick);
}
let guidePlan;
let showWants;
function draw(releaseLink = false) {
  clearJobChain?.();
  clearJobChain = null;
  if (u.page==='board' && !state.journey.run) u.page=state.journey.last?'finish':'home';
  if (
    (u.page === 'round' && !state.session) ||
    (u.page === 'reveal' && !state.reveal)
  )
    u.page = 'home';
  const focus = ['campus','leaders','gym','board','finish','highlights'].includes(u.page) ||
    (u.page === 'reveal' && state.reveal.phase === 'results');
  const root = $('shell');
  root.dataset.page = u.page === 'highlights' ? 'reveal' : u.page;
  if (u.page !== 'highlights') delete u.receipt;
  for(const slot of ['sleeve','wall','effect','display']) root.dataset[slot]=state.journey.equipped[slot]||'';
  root.dataset.motion = state.settings.motion;
  root.dataset.quality = state.settings.quality;
  root.dataset.holo = state.settings.holo;
  root.dataset.contrast = state.settings.contrast;
  $('nav').innerHTML = focus || u.page === 'home' ? '' : navigation(u.page, u.binderTab, state);
  main.innerHTML = Object.hasOwn(adventure.views,u.page)?adventure.views[u.page](state,u):screen(state, u);
  showWants?.(u.page==='reveal' || u.page==='highlights' ? main : null);
  player?.nudges?.attach(main.querySelector('[data-piece=league]'));
  if (guidePlan) {
    const toggle = main.querySelector('[data-guide]');
    if (toggle?.dataset.guide === guidePlan.token) mountGuide(toggle, guidePlan);
    else guidePlan = null;
  }
  if (u.page === 'round' && state.session.job) {
    const { goal, done } = state.session;
    clearJobChain = showChain(main.querySelector('.job-wrapper'), { goal, done, release: releaseLink }, state.settings, asleep, cue);
  }
  const stream = main.querySelector('.card-stream');
  if (stream) bindCollection(stream, state, u);
  if ((u.page === 'home' || u.page === 'my-binder') && Object.keys(state.owned).length)
    loadMarket().then(updateCardValue, updateCardValue);
  const opening = main.querySelector('.opening');
  tearPack = opening && bindOpening(opening, state.settings, run, () => document.hidden || hostPaused);
  if (u.page === 'reveal' && state.reveal.phase !== 'results')
    readyCard(main.querySelector('.reveal-stage'), state.reveal);
  if (u.page === 'prints' && u.dex !== 'packs') {
    const gallery=main.querySelector('print-binder');
    gallery.collection={...state.settings.dexHistory,...state.owned};
    gallery.wants=state.settings.wants;
    gallery.newCards={...state.settings.newCards};
    gallery.markSeen=id=>change(s=>{
      if (s.settings.newCards) delete s.settings.newCards[id];
    }).catch(()=>notify('Could not save your viewed card.'));
    gallery.changeWant=async (id,selected)=>{
      await change(s=>setWanted(s,id,selected));
      return state.settings.wants;
    };
  }
  if (u.page === 'home') updateDeskInventory(state, async items => {
    await change(s => { s.journey.charms.items = items; });
    refreshEnergy();
    return state.journey;
  });
  refreshEnergy();
  refreshBalls();
  updateJobs();
  adventure.update();
  configure(state.settings, u.page);
  scheduleAdvance();
}
async function sync() {
  const data = await transaction();
  state = data.state;
  player?.schedule();
  if (u.moving && !Object.hasOwn(state.owned, u.moving)) {
    u.moving = null;
    u.moveFrom = null;
  }
  draw();
  if (data.recovered)
    notify(
      'Started a new game. Your unreadable save was kept on this device.',
    );
}
let pendingSave = Promise.resolve();
function queueSave(save) {
  const result = pendingSave.then(save);
  pendingSave = result.catch(() => {});
  return result;
}
function change(edit) {
  return queueSave(() => persist(edit));
}
async function persist(edit) {
  const r = await transaction(edit, state.revision);
  state = r.state;
  if (r.conflict) {
    if(dialog.open)dialog.close();
    if (u.page === 'jobs') draw();
    else resume();
    notify('Progress changed in another tab. Your latest save is ready.');
    throw Error('conflict');
  }
  player?.schedule();
  channel?.postMessage('updated');
  return r.result;
}
let refreshPending = false;
function refreshOtherTab() {
  if (!player) return;
  refreshPending = busy;
  if (!busy) sync().catch(() => notify('Could not refresh progress.'));
}
channel?.addEventListener('message', refreshOtherTab);
function modal(html, confirm, label = 'Confirm', dismiss = 'Close') {
  dialog.querySelector('form > [value=close]').textContent = dismiss;
  confirmAction = confirm;
  $('dialog-body').innerHTML =
    html + (confirm ? btn(label, 'confirm', 'gold wide') : '');
  dialog.showModal();
}
function showPikachuPrize() {
  const revision = state.revision;
  modal(`<section class="pikachu-prize">
    <h2>Pikachu unlocked!</h2>
    <strong>+${extraBolts} max energy</strong>
    <span aria-hidden="true">${productArt(productFor('booster'), firstId)}</span>
    <b>You received 1 sealed pack!</b>
    <div>${firstName}</div>
    <small>Saved in Binder → Packs</small>
  </section>`, () => {
    return revision === state.revision ? openBooster(firstId) : openBinder('packs');
  }, 'Open Pack', 'Go Home');
}
function welcomeSeason() {
  const key = saveKey('welcome');
  const game = state.settings.restartId || 'start';
  if (localStorage.getItem(key) === game) return;
  const gate = $('league');
  const claimed = state.journey.pikachuPackClaimed;
  gate.className = 'league-gate season-gate';
  gate.innerHTML = `<form class="league-form season-welcome" method="dialog">
    <div class="season-medal" aria-hidden="true"><i></i></div>
    <h1 id="league-title">Welcome to this <span>new season!</span></h1>
    <p><bdi></bdi>, you start with <b>$${startingCash / 100}</b> to spend in the shop.</p>
    <div class="season-prize">
      <strong>Unlock Pikachu for ${offer('lightning').cost.toLocaleString('en-US')} points</strong>
      <section class="season-bonus">
        ${claimed ? '' : `<span class="season-pack" aria-hidden="true">${productArt(productFor('booster'), firstId)}</span>`}
        <div><b>+2</b> max energy</div>
        ${claimed ? '' : '<div><b>+1</b> 1999 1st Edition Base Set pack</div>'}
      </section>
      <small>${claimed ? 'You already received your free pack for this game.' : 'One free pack per game. You can’t gift or trade it.'}</small>
    </div>
    <button class="league-go" autofocus>Let’s play!</button>
  </form>`;
  gate.querySelector('bdi').textContent = player.name;
  gate.oncancel = null;
  gate.onclose = () => {
    gate.onclose = null;
    localStorage.setItem(key, game);
  };
  gate.showModal();
}
function sharePack(id, mode) {
  if (!packStock(state, 1).has(id)) return notify('This pack is no longer available.');
  openLeague($('league'), player, null, {pack:id, mode});
}
function unfinishedReveal() {
  if (!state.reveal || state.reveal.phase === 'results') return '';
  return `<p class="previous-pack">Your ${packLabel(state.reveal.pack)} pulls are saved. Opening another pack skips the rest of that reveal.</p>`;
}

function openBooster(pack, master = false) {
  const index = state.summons.findIndex(item => item.pack === pack && item.product === 'booster' &&
    !!item.master === master && availablePacks(item));
  return index >= 0 ? act('open-summon/' + index) : openBinder('packs');
}
function packChoices(html, open, id, dismiss = 'Cancel') {
  modal(html, open, 'Open Pack', dismiss);
  const [, kind, pack] = id.split(':');
  const stack = binderPacks(state).find(row => row.pack === pack && !!row.master === (kind === 'master') &&
    row.action.startsWith('open-earned/') === (kind === 'practice'));
  if (stack?.count > 1) {
    const fast = btn('Open All · ' + stack.count.toLocaleString('en-US') + ' packs', 'fast-open', 'fast-stack');
    $('dialog-body').insertAdjacentHTML('beforeend', fast);
    const button = dialog.querySelector('.fast-stack');
    button.dataset.action = stack.action;
    button.dataset.revision = state.revision;
  }
  if (!validPack(id, set => !!setById[set]) || !packStock(state, 1).has(id)) {
    const note = shopOnly(id.split(':')[2]) ? '1st Edition packs cannot be gifted or traded.'
      : 'This pack stays with you because it carries practice progress.';
    $('dialog-body').insertAdjacentHTML('beforeend','<small>' + note + '</small>');
    return;
  }
  $('dialog-body').insertAdjacentHTML('beforeend',
    '<div class="pack-sharing">' + btn('Send as Gift','gift-pack') + btn('Trade it','trade-pack') + '</div>');
  for (const button of dialog.querySelectorAll('.pack-sharing button'))
    button.dataset.pack = id;
}
function offerRetry(job, justFailed = false) {
  modal(retryDetails(job, justFailed), async () => {
    const started = await change(s => retryJob(s, job.id));
    if (!started) return act('jobs');
    cleanHelp();
    resume();
  }, 'Try again · ⚡ 1', 'Jobs');
}
function showEnergy() {
  modal(energyInfo(state.journey));
  refreshEnergy();
}
function beginPractice() {
  if (state.journey.run || state.reveal) return resume();
  const proceed = () => {
    route('modes');
  };
  if (state.session) {
    if (!energyStatus(state.journey).bolts) return showEnergy();
    modal(
      '<h2>Start a different round?</h2><p>Your earned points and cards are saved. This will end the current round.</p>',
      async () => {
        await change((s) => {
          s.session = null;
        });
        proceed();
      },
    );
    return;
  }
  proceed();
}
function updateCardValue() {
  const prices = availablePrices();
  const trophy = cardById[state.settings.trophyCard];
  if (trophy) {
    const cents = cardCents(prices, trophy.id);
    const price = cents ? cashText(cents) : 'No price';
    for (const label of document.querySelectorAll('[data-trophy-value]')) label.textContent = price;
    const button = main.querySelector('.desk-trophy');
    if (button) {
      button.title = 'Enlarge display card · ' + trophy.name + ' · ' + price;
      button.setAttribute('aria-label', button.title);
    }
  }
  const value = $('card-value');
  if (!value) return;
  const { cents, unpriced } = collectionValue(state.owned, prices);
  value.textContent = unpriced && !cents ? '—' : cashText(cents) + (unpriced ? '+' : '');
  value.classList.toggle('long-total', value.textContent.length > 9);
  value.title = 'All copies at their starting price in USD' +
    (unpriced ? ' · ' + unpriced + ' without a price' : '');
}
marketUpdates.addEventListener('change', updateCardValue);

// Show the receipt beside the controls so the three updated balances stay visible.
function saleReceipt(points, cents) {
  const receipt = $('sale-receipt');
  const score = '+' + points + (points === 1 ? ' point' : ' points');
  const cash = '+' + cashText(cents);
  if (!receipt) return notify('Sold · ' + score + ' · ' + cash);
  $('notice').textContent = '';
  receipt.textContent = score + '\n' + cash;
  setTimeout(() => { receipt.textContent = ''; }, 2200);
}

// Fetch before the atomic save so an automatic sale credits cash exactly once.
async function openWithPrices(pack, size, edit, master = false) {
  const {autoSellCents, autoSellTiers, autoToss} = state.settings;
  const autoSell = autoSellCents || autoSellTiers.length || autoToss;
  const revision = state.revision;
  // Never send a player's personal photo list to the service.
  const local = !pack || setById[pack]?.cards.some(card => photoIds.has(card.id));
  const [prices, deal] = await Promise.all([
    (autoSell || master) ? loadMarket().catch(() => null) : undefined,
    local ? undefined : player?.draw(pack, size).catch(() => undefined),
  ]);
  if (revision !== state.revision) {
    notify('Your packs changed. Pick a pack again.');
    throw Error('conflict');
  }
  if (master && !prices) return false;
  if (autoSell && !prices) notify('Prices unavailable. Your new cards will be kept.');
  return change(s => edit(s, prices, deal));
}
// Keep the deal policy used for a single pack. Never send personal photo choices.
async function collectDeals(batch) {
  const remote = new Map();
  for (const row of new Set(batch))
    remote.set(row, !setById[row.pack].cards.some(card => photoIds.has(card.id)));
  const requested = batch.filter(row => remote.get(row))
    .map(row => ({pack:row.pack, size:row.cards}));
  if (!requested.length) return [];
  // Offline openings use the same local fallback as a single pack.
  const packs = await player.drawBatch(requested).catch(() => null);
  if (!Array.isArray(packs) || packs.length !== requested.length) return [];
  let index = 0;
  return batch.map(row => remote.get(row) ? packs[index++] : undefined);
}

async function openFast(plan, revision) {
  if (state.revision !== revision) return notify('Your packs changed. Check the new total.');
  const receipt = newReceipt();
  const count = plan.count.toLocaleString('en-US');
  modal('<h2>Opening packs…</h2><p role="status">Checking your packs…</p>' +
    '<progress aria-label="Packs opened" value="0" max="' + plan.count + '"></progress>', null, '', 'Stop');
  const status = dialog.querySelector('[role=status]');
  const bar = dialog.querySelector('progress');
  let error;
  try {
    const prices = await loadMarket().catch(() => null);
    const auto = state.settings.autoSellCents || state.settings.autoSellTiers.length || state.settings.autoToss;
    if (!prices && (auto || plan.rows.some(row => row.master)))
      return notify('Prices unavailable. Your packs are still sealed. Try again when online.');
    const quotes = prices || availablePrices();
    for (const batch of openingBatches(plan.rows)) {
      if (!dialog.open) break;
      status.textContent = receipt.packs.toLocaleString('en-US') + ' of ' + count + ' opened';
      const deals = await collectDeals(batch);
      if (!dialog.open) break;
      if (revision !== state.revision) throw Error('Packs changed');
      const reveals = await change(s => {
        // Only replace the previous reveal when the first confirmed batch commits.
        if (!receipt.packs) s.reveal = null;
        return openBatch(s, batch, quotes, deals, photoIds);
      });
      revision = state.revision;
      recordPulls(receipt, reveals, quotes);
      bar.value = receipt.packs;
    }
  } catch (e) {
    error = e;
  } finally {
    if (dialog.open) dialog.close();
  }
  if (error?.message === 'conflict') return;
  if (error) notify('Opening stopped. Check your remaining packs.');
  else if (receipt.packs && receipt.packs < plan.count) notify('Stopped. The rest are still sealed.');
  if (!receipt.packs) return;
  receipt.pages = highlightPages(receipt);
  u.receipt = receipt;
  u.hitPage = 0;
  route('highlights');
  while (receipt.pages.length && u.page === 'highlights') {
    const finished = await presentPack(main, 0, state.settings, () => hostPaused);
    if (!finished || u.hitPage + 1 >= receipt.pages.length) break;
    u.hitPage++;
    draw();
  }
}

async function takePack(id) {
  await openWithPrices(id, rules.packSize, (s, prices, deal) => openPack(s, id, Math.random, photoIds, prices, deal));
  resume();
}
function saleChoices() {
  const mode = dialog.querySelector('[name=sale-mode]:checked').value;
  const tiers = mode === 'price' ? [] :
    [...dialog.querySelectorAll('[data-sell-tier]:checked')].map(el => el.dataset.sellTier);
  if (mode !== 'price' && !tiers.length) return null;
  let cents = 0;
  if (mode !== 'rarity') {
    const price = dialog.querySelector('[data-sell-price]').value.trim().replace(',', '.');
    if (!/^\d*(?:\.\d{1,2})?$/.test(price)) return null;
    cents = Math.round(Number(price) * 100);
    if (cents < 1 || cents > 1e9) return null;
  }
  return { tiers, cents };
}
function resetAlbum() {
  Object.assign(u, {
    archive: false,
    albumSet: null,
    albumPage: 0,
    search: '',
    ownedOnly: false,
    missingOnly: false,
    favs: false,
    duplicates: false,
    filters: false,
  });
}
async function reviewCollection(mode) {
  if (u.page !== 'my-binder' || u.binderTab !== 'all' || u.pickSlot != null ||
      !['matches', 'all'].includes(mode)) return;
  const { autoSellTiers, autoSellCents, autoToss } = state.settings;
  if (mode === 'matches' && !autoSellTiers.length && !autoSellCents && !autoToss)
    return act('auto-sell');
  const market = await loadMarket().catch(() => null);
  if (!market) return notify('Couldn’t load prices. No cards sold. Try again.');
  // Freeze only the quotes for owned cards. Live price updates must not change the offer.
  const prices = new Map(Object.keys(state.owned).map(id => [id, market.get(id)]));
  const player = state;
  let quote = reviewSale(player, mode, prices);
  modal(bulkPreview(player.settings, quote), async () => {
    if (quote.revision !== state.revision || !await change(s => confirmSale(s, quote, prices)))
      return notify('Your cards changed. Review the sale again.');
    u.lastMove = null;
    u.collectionScroll = u.collectionLimit = 0;
    draw();
    saleReceipt(quote.count, quote.cents);
  });
  const confirm = dialog.querySelector('[data-act=confirm]');
  function updateButton() {
    confirm.disabled = !quote.count;
    confirm.textContent = quote.count
      ? 'Sell ' + quote.count.toLocaleString('en-US') + (quote.count === 1 ? ' card' : ' cards')
      : 'Nothing to sell';
  }
  const include = dialog.querySelector('[data-include-protected]');
  include?.addEventListener('change', () => {
    quote = reviewSale(player, include.checked ? 'everything' : 'all', prices);
    dialog.querySelector('.bulk-summary').innerHTML = bulkSummary(quote);
    updateButton();
  });
  updateButton();
  dialog.querySelector('[value=close]').focus({preventScroll:true});
}

function openBinder(tab = 'saved', page = 0, packPicks, pullSet = packPicks?.keys().next().value) {
  u.collectionScroll = u.collectionLimit = 0;
  Object.assign(u, { binderTab:tab, binderPage:page, packPicks, pullSet, pickSlot:null, arranging:false, moving:null, moveFrom:null, lastMove:null });
  route('my-binder');
}
function cancelMove() {
  const id = u.moving;
  if (u.moveFrom) {
    u.binderTab = u.moveFrom.tab;
    u.binderPage = u.moveFrom.page;
    u.arranging = false;
    u.moveFrom = null;
  }
  u.moving = null;
  draw();
  main.querySelector('[data-act="move-card/' + CSS.escape(id) + '"]')?.focus({preventScroll:true});
}
async function chooseSet(id) {
  if (!sets.some((set) => set.id === id)) return;
  if (!shopOnly(id)) await change(s => { s.selected = id; });
  resetAlbum();
  if (shopOnly(id)) u.albumSet = id;
  draw();
}
function showReward(reward, finalAnswer) {
  const pack = main.querySelector('.job-wrapper');
  const origin = pack?.getBoundingClientRect();
  const bounds = pack?.parentElement.getBoundingClientRect();
  cleanHelp();
  u.reward = reward;
  if (reward.style !== 'job') cue('badge');
  route('unlocked');
  if (finalAnswer !== undefined) {
    // The prize is already saved. Confirm the answer while the chains fall.
    const win = main.querySelector('.job-won');
    win.insertAdjacentHTML('beforeend', correctMessage(finalAnswer));
    const message = win.querySelector('.success');
    setTimeout(() => message.remove(), feedbackMs);
  }
  if (reward.style === 'job' && origin) {
    clearJobChain = showChain(main.querySelector('.job-wrapper'), {
      goal: reward.goal, done: reward.goal, release: true, origin, bounds, cover: pack.querySelector('.sealed-job'),
    }, state.settings, asleep, cue);
  }
}
function cleanHelp() {
  guidePlan = null;
}
const pages = [
  'home',
  'campus',
  'leaders',
  'gym',
  'products',
  'prints',
  'collection',
  'jobs',
  'dashboard',
  'settings',
];
async function act(action, button) {
  if (action === 'model' && button?.hasAttribute('data-guide')) {
    guidePlan = toggleGuide(button, guidePlan);
    if (guidePlan && button.matches(':focus-visible'))
      (main.querySelector('.digit:enabled, [data-group], .lesson-step') || main.querySelector('.guide-reset')).focus({preventScroll:true});
    return;
  }
  if (action === 'unlock-pikachu') return act('shop-offer/lightning', button);
  if (action === 'league' && u.page==='home') return openLeague($('league'),player);
  if (action === 'visit-player' && u.page==='home') {
    $('notice').replaceChildren();
    return openLeague($('league'),player,button.dataset.player);
  }
  if (action === 'energy') return showEnergy();
  if (action === 'retry-images') return retryCardImages();
  const [key, arg] = action.split('/');
  const n = Number(arg);
  if (key === 'gift-pack' || key === 'trade-pack') {
    if (!dialog.open || !button?.dataset.pack) return;
    confirmAction = null;
    dialog.close('share');
    return sharePack(button.dataset.pack, key === 'gift-pack' ? 'gift' : 'trade');
  }
  // Visiting the gym map alone keeps the last pack summary available.
  if (['gym', 'leaders'].includes(u.page) && ['choose', 'resume'].includes(key) &&
      state.reveal?.phase === 'results')
    await change(s => { if (s.reveal?.phase === 'results') s.reveal = null; });
  if(await adventure.act(key,arg,button)) return;
  if (key === 'confirm') {
    if (!dialog.open || button?.disabled) return;
    const fn = confirmAction;
    confirmAction = null;
    dialog.close();
    await fn?.();
    return;
  }
  if (key === 'refill-energy') {
    if (!dialog.open || !dialog.querySelector('.energy-info') || !Object.hasOwn(refillPrices,arg)) return;
    const {journey:j, revision} = state, cost = refillPrices[arg];
    const {bolts, wait} = energyStatus(j);
    if (!wait || j.points < cost) return refreshEnergy();
    const max = energyRules(j).capacity;
    const target = arg === 'one' ? bolts + 1 : max;
    const cheaper = arg === 'full' && (max-bolts)*refillPrices.one < cost;
    modal(`<section class="energy-confirm"><h2>${arg==='one'?'Buy 1 bolt?':'Fill energy?'}</h2>
      <div>${bolts} → ${target}/${max}</div>
      <p>You will have ${(j.points-cost).toLocaleString('en-US')} points left.</p>
      ${cheaper?'<p>Buying one bolt at a time costs less right now.</p>':''}</section>`,
      async () => {
        const bought = revision === state.revision && await change(s=>buyEnergy(s.journey, arg, Date.now(), bolts));
        if (bought) cue('badge');
        if (u.page==='home') updateDeskInventory(state);
        refreshEnergy();
        notify(bought ? (arg==='one'?'+1 energy!':'Energy full!') : 'No points spent. Check your energy.');
      }, 'Spend ' + cost.toLocaleString('en-US') + ' points', 'Cancel');
    return;
  }
  if (key === 'upgrade-lightning') {
    const desk = main.querySelector('collector-desk');
    const j = state.journey;
    const level = j.lightning?.level;
    const cost = upgradeCosts[level];
    if (!desk || !cost || (desk.editing && !desk.shop.open)) return;
    const enough = j.points >= cost;
    const upgrade = {...offer('lightning'), kind:'upgrade', cost};
    modal(rewardPreview(upgrade, j), async () => {
      if (!enough) {
        desk.shop.close();
        return act('jobs');
      }
      if (!await change(s => upgradeLightning(s.journey, level)))
        return notify('Check your points and upgrade level.');
      cue('badge');
      updateDeskInventory(state);
      refreshEnergy();
      if (desk.shop.open) desk.openShop('props');
      else notify('Pikachu upgraded! Level ' + (level+1) + ' of ' + upgradeCosts.length);
    }, enough ? 'Upgrade for ★ ' + cost : 'Earn points in Jobs');
    return;
  }
  if (key === 'preview-booster') {
    if (u.page !== 'products' || !boosterTier(arg)) return;
    const item = offer(arg);
    const j = state.journey;
    const max = maxPacks(state, item);
    const hasCards = Object.keys(state.owned).length > 0;
    const preview = packCheckout(item, j, max, hasCards);
    if (!max) {
      if (canBuy(j, item)) return modal(preview);
      if (item.cost) return modal(preview, () => act('jobs'), 'Earn points in Jobs');
      return modal(preview, () => hasCards ? openBinder('all') : act('home'),
        hasCards ? 'Sell cards in Binder' : 'Get cards');
    }
    modal(preview, async () => {
      const count = quantity();
      if (!await change(s => buyPacks(s, arg, count))) {
        draw();
        return notify('Balance or pack count changed. Please check the total again.');
      }
      cue('badge');
      draw();
      const receipt = count === 1 ? '<h2>Pack purchased!</h2><p>Open your pack now or later in Binder → Packs.</p>'
        : `<h2>${count.toLocaleString('en-US')} packs purchased!</h2><p>All saved in Binder → Packs. Open one, open the stack or save them for later.</p>`;
      packChoices(receipt, () => openBooster(arg), 'pack:booster:' + arg, 'Send to Binder');
    }, 'Buy packs', 'Cancel');
    const quantity = bindPackQuantity(dialog, item, j, max);
    return;
  }
  if (key === 'shop-offer') {
    const item = offer(arg);
    if (!item || item.kind === 'pack' || u.page !== 'home') return;
    const j = state.journey;
    if (item.kind === 'power' && j.lightning) return;
    if (item.kind === 'ball' && !ballWait(j, arg)) {
      modal(rewardPreview(item, j));
      refreshBalls();
      return;
    }
    const enough = canBuy(j, item);
    const label = enough
      ? (item.kind === 'power' ? 'Unlock · ★ ' : 'Buy for ★ ') + item.cost.toLocaleString('en-US')
      : 'Earn points in Jobs';
    modal(rewardPreview(item, j), async () => {
      const desk = main.querySelector('collector-desk');
      if (item.kind === 'ball' && !ballWait(state.journey, arg)) {
        refreshBalls();
        return;
      }
      const fromShop = desk?.shop.open;
      if (fromShop) desk.shop.close();
      if (!enough) return act('jobs');
      const claimed = state.journey.pikachuPackClaimed;
      if (!await change(s => buyReward(s,arg))) {
        draw();
        if (item.kind === 'ball' && !ballWait(state.journey, arg)) return notify(item.name + ' is ready!');
        return notify('Check your balance and try again.');
      }
      cue('badge');
      if (desk?.isConnected) updateDeskInventory(state);
      else draw();
      if (item.kind === 'power') {
        refreshEnergy();
        const room = main.querySelector('collector-desk');
        room.querySelector('[data-piece="figure"] desk-companion').activate({
          purchase: true,
          onComplete: claimed ? () => notify('Pikachu unlocked! +2 max energy') : showPikachuPrize,
        });
      } else if (item.kind === 'prop') {
        refreshBalls();
        notify(item.name + ' joined your desk! Tap for ' + item.move + '!');
      } else if (item.kind === 'ball') {
        refreshBalls();
        notify('+1 ' + item.name + ' on your desk!');
      }
    }, label);
    if (item.kind === 'ball') refreshBalls();
    return;
  }
  if (key === 'shop') {
    if (u.page !== 'home') route('home');
    main.querySelector('collector-desk').openShop();
    return;
  }
  if (pages.includes(key)) {
    if (key === 'collection' && !['collection', 'detail'].includes(u.page)) {
      resetAlbum();
      // Open a set the player has started without changing their practice pack.
      if (u.page === 'my-binder' && u.binderTab === 'pulls') {
        u.albumSet = u.pullSet;
        u.archive = u.pullSet === 'archive';
      } else if (!setById[state.selected].cards.some(card => state.owned[card.id])) {
        const latest = Object.keys(state.owned).at(-1);
        if (latest) {
          u.albumSet = cardById[latest].series;
          u.archive = u.albumSet === 'archive';
        }
      }
    }
    if (key === 'jobs' && needsJobRefresh(state.settings.jobs))
      await change(s => refreshBoard(s.settings.jobs));
    if (key === 'prints') {
      u.dex = u.page === 'home' ? 'packs' : '';
      u.photo = null;
      u.photoSet = null;
    }
    route(key);
    return;
  }
  switch (key) {
    case 'enlarge-trophy': {
      const card = cardById[state.settings.trophyCard];
      if (u.page !== 'home' || !card) break;
      modal(trophyView(card, state.owned[card.id]?.holo), () => act('show-trophy'), 'Change card');
      updateCardValue();
      break;
    }
    case 'show-trophy': {
      if (u.page !== 'home') break;
      button?.closest('dialog')?.close();
      if (!Object.keys(state.owned).length) {
        const hasPacks = binderPacks(state).length;
        modal('<h2>Trophy case</h2><p>Open a pack to find your first card. Then pick one to show here!</p>',
          () => act(hasPacks ? 'my-binder/packs' : 'jobs'), hasPacks ? 'My packs' : 'Find a job');
        break;
      }
      modal('<section class="trophy-picker"></section>');
      trophyPicker(dialog.querySelector('.trophy-picker'), state);
      break;
    }
    case 'display-card': {
      if (u.page !== 'home' || !dialog.open || !button.closest('.trophy-picker')) break;
      const id = button.dataset.card || null;
      if (id && !Object.hasOwn(state.owned, id)) break;
      if (id !== state.settings.trophyCard) await change(s => {
        if (!id || Object.hasOwn(s.owned, id)) s.settings.trophyCard = id;
      });
      dialog.close();
      draw();
      main.querySelector('.desk-trophy')?.focus({preventScroll:true});
      break;
    }
    case 'my-binder':
    case 'binder-tab':
      openBinder(arg);
      break;
    case 'binder-return':
      route('my-binder');
      break;
    case 'binder-page':
    case 'album-page': {
      if (dialog.open) dialog.close();
      const binder = key === 'binder-page';
      u[binder ? 'binderPage' : 'albumPage'] = n;
      const html = binder ? binderGrid(state, u) : albumGrid(state, u);
      await turnPage($('grid'), html, state.settings);
      break;
    }
    case 'page-picker':
      modal(pagePicker(state, u));
      break;
    case 'new-page': {
      if (dialog.open) dialog.close();
      const page = await change(newBinderPage);
      if (page === undefined) return notify('Your binder is full.');
      if (u.lastMove?.before) u.lastMove = null;
      u.binderPage = page;
      draw();
      break;
    }
    case 'remove-empty-page': {
      dialog.close();
      const page = await change(s => removeEmptyPage(s, u.binderPage));
      if (page === undefined) return notify('Only empty pages can be removed.');
      u.binderPage = page;
      u.lastMove = null;
      draw();
      notify('Empty page removed');
      break;
    }
    case 'sort-binder': {
      if (u.page !== 'my-binder' || u.binderTab !== 'saved' || u.arranging) break;
      const revision = state.revision;
      modal(binderSortOptions(), async () => {
        const order = dialog.querySelector('[name=binder-order]:checked').value;
        const byPrice = order.startsWith('price-');
        const prices = byPrice ? await loadMarket().catch(() => null) : null;
        if (byPrice && !prices) return notify('Prices unavailable. Your binder stayed the same.');
        if (state.revision !== revision) return notify('Your binder changed. Please sort again.');
        const move = await change(s => sortBinder(s, order, prices));
        if (move === undefined) return notify(byPrice ? 'No prices for these cards yet.' : 'No rarities for these cards yet.');
        if (move) u.lastMove = {...move, page:u.binderPage};
        u.binderPage = 0;
        draw();
        main.querySelector('[data-act=sort-binder]')?.focus({preventScroll:true});
        notify(move ? (byPrice ? 'Sorted by price' : 'Sorted by rarity') : 'Already in that order');
      }, 'Sort cards', 'Cancel');
      break;
    }
    case 'arrange-binder':
      u.arranging = true;
      u.moving = null;
      u.lastMove = null;
      draw();
      break;
    case 'arrange-done':
      openBinder('saved', u.binderPage);
      break;
    case 'move-card': {
      if (u.page !== 'my-binder' || u.arranging || !Object.hasOwn(state.owned, arg)) break;
      const source = state.settings.binderCards.indexOf(arg);
      u.moveFrom = {tab:u.binderTab, page:u.binderPage};
      u.binderPage = source < 0 ? 0 : Math.floor(source / pocketsPerPage);
      u.binderTab = 'saved';
      u.arranging = true;
      u.moving = arg;
      draw();
      (main.querySelector('.moving') || main.querySelector('.book-leaf button'))?.focus({preventScroll:true});
      break;
    }
    case 'cancel-move':
      if (u.moving) cancelMove();
      break;
    case 'pick-slot':
      u.collectionScroll = u.collectionLimit = 0;
      u.pickSlot = n;
      u.binderTab = 'all';
      u.binderPage = 0;
      draw();
      break;
    case 'cancel-pick':
    case 'choose-print': {
      const slot = u.pickSlot;
      if (slot == null) break;
      if (key === 'choose-print') {
        const placed = await change(s => placeBinderCard(s, arg, slot));
        if (!placed) notify('Pick another empty pocket.');
      }
      openBinder('saved', Math.floor(slot / pocketsPerPage));
      break;
    }
    case 'place': {
      if (!u.arranging || u.binderTab !== 'saved') break;
      const current = state.settings.binderCards[n];
      if (u.moving && u.moving === current) return cancelMove();
      let move;
      if (!u.moving) {
        u.moving = current;
      } else {
        move = await change(s => placeBinderCard(s, u.moving, n, {replace:!!u.moveFrom}));
        if (!move) return notify('Pick another pocket.');
        u.lastMove = move;
        cue('correct');
        if (u.moveFrom) u.arranging = false;
        u.moveFrom = null;
        u.moving = null;
      }
      draw();
      const pocket = main.querySelector('[data-act="' + (u.arranging ? 'place/' + n : 'card/' + CSS.escape(move.id)) + '"]');
      if (move) animatePlacement(main, move, state.settings);
      pocket?.focus({preventScroll:true});
      break;
    }
    case 'undo-move': {
      if (!u.lastMove) break;
      const undone = await change(s => undoBinderMove(s, u.lastMove));
      if (undone) u.binderPage = u.lastMove.page ?? Math.floor((u.lastMove.source < 0 ? u.lastMove.target : u.lastMove.source) / pocketsPerPage);
      u.moving = null;
      u.lastMove = null;
      draw();
      if (!undone) notify('The cards have changed.');
      break;
    }
    case 'keep': {
      const scroll = main.scrollTop;
      const saved = await change(s => toggleBinderCard(s, arg));
      if (saved === undefined) break;
      u.lastMove = null;
      draw();
      main.scrollTop = scroll;
      main.querySelector('[data-act="' + CSS.escape(action) + '"]')?.focus({preventScroll:true});
      break;
    }
    case 'sell-many':
      return reviewCollection(arg);
    case 'sell-card': {
      if (u.page !== 'my-binder' || u.arranging || !Object.hasOwn(state.owned, arg)) break;
      if (state.owned[arg].count === 1 && state.reveal?.items.some(i => i.id === arg && !i.tossed))
        return notify('Finish opening your pack before selling this card.');
      const revision = state.revision;
      const prices = await loadMarket().catch(availablePrices);
      const cents = cardCents(prices, arg);
      const reward = '1 point' + (cents ? ' + ' + cashText(cents) : ' only');
      modal(salePreview(state, arg), async () => {
        if (revision !== state.revision) return notify('Your cards changed. Check the sale again.');
        if (!await change(s => sellCard(s, arg, cents))) return notify('Card kept. Check your binder.');
        const pulls = u.packPicks?.get(u.pullSet);
        if (pulls?.has(arg)) pulls.set(arg, pulls.get(arg) - 1);
        u.lastMove = null;
        draw();
        u.binderPage = Number(main.querySelector('.book-leaf')?.dataset.index || 0);
        saleReceipt(1, cents);
      }, 'Sell for ' + reward);
      dialog.querySelector('[value=close]').focus({preventScroll:true});
      break;
    }
    case 'auto-sell': {
      const revision = state.revision;
      modal(autoSellOptions(state.settings), async () => {
        if (revision !== state.revision) return notify('Your settings changed. Check Auto Sell again.');
        const choices = saleChoices();
        if (!choices) return;
        await change(s => {
          s.settings.autoToss = false;
          s.settings.autoSellTiers = choices.tiers;
          s.settings.autoSellCents = choices.cents;
        });
        draw();
        notify('Auto Sell on · Earn points and cash');
      }, state.settings.autoSellTiers.length || state.settings.autoSellCents ? 'Save choices' : 'Turn on Auto Sell');
      break;
    }
    case 'stop-selling':
      dialog.close();
      await change(s => {
        s.settings.autoToss = false;
        s.settings.autoSellTiers = [];
        s.settings.autoSellCents = 0;
      });
      draw();
      notify('Auto Sell is off');
      break;
    case 'toss-one':
    case 'review-extras': {
      const rows = key === 'toss-one' ? [{ id: u.card, count: 1 }] : commonExtras(state);
      if (!rows.length || !extraCopies(state, rows[0].id)) break;
      const revision = state.revision;
      const prices = await loadMarket().catch(availablePrices);
      const sales = rows.map(row => ({ ...row, cents: cardCents(prices, row.id) }));
      const cents = sales.reduce((sum, row) => sum + row.cents * row.count, 0);
      modal(tossPreview(rows, cents), async () => {
        if (revision !== state.revision) {
          notify('Your binder changed. Review your extras again.');
          return;
        }
        const points = await change(s => sales.reduce((total, row) =>
          total + tossCopies(s, row.id, row.count, row.cents), 0));
        draw();
        saleReceipt(points, cents);
      });
      break;
    }
    case 'set-box': {
      if(u.page!=='my-binder' || u.binderTab!=='packs') break;
      const earnedFor=sealedBoxes(state).at(-1);
      modal(boxPreview(earnedFor), earnedFor ? async () => {
        const opened = await change(s => openSetBox(s, earnedFor));
        openBinder('packs');
        notify(opened ? boxPackCount + ' packs added to your Binder!' : 'Box unavailable. Check your packs again.');
      } : undefined, 'Open box · 36 packs');
      dialog.querySelector('[value=close]').focus({preventScroll:true});
      break;
    }
    case 'box-view': {
      if(!dialog.open || !button?.closest('.box-angles')) break;
      const preview=dialog.querySelector('.box-preview');
      preview.querySelector('.box-stage').replaceChildren(button.firstElementChild.cloneNode(true));
      for(const b of preview.querySelectorAll('.box-angles button')) b.setAttribute('aria-pressed',String(b===button));
      break;
    }
    case 'fast-open': {
      const stack = button.dataset.action;
      if (stack) {
        if (!dialog.open || !dialog.contains(button)) break;
        if (Number(button.dataset.revision) !== state.revision) {
          dialog.close();
          return notify('Your packs changed. Check the new total.');
        }
      } else if (u.page !== 'my-binder' || u.binderTab !== 'packs') break;
      const plan = openingPlan(state, stack);
      if (plan.count < 2) return notify('Check your available packs.');
      const revision = state.revision;
      modal(confirmOpening(plan, state.settings) + unfinishedReveal(), () => openFast(plan, revision), 'Open All', 'Cancel');
      break;
    }
    case 'hit-page':
      if (u.page === 'highlights' && Math.abs(n) === 1 && u.hitPage + n >= 0 &&
          u.hitPage + n < u.receipt.pages.length) {
        u.hitPage += n;
        draw();
        main.focus({preventScroll:true});
      }
      break;
    case 'hits-home':
    case 'hits-packs':
    case 'hits-album': {
      if (u.page !== 'highlights') break;
      if (key === 'hits-home') return route('home');
      if (key === 'hits-album') return openBinder('pulls', 0, u.receipt.picks, u.receipt.pages[u.hitPage]?.pack);
      const earnedBox = u.receipt.completed && sealedBoxes(state).length;
      openBinder('packs');
      if (earnedBox) await act('set-box');
      break;
    }
    case 'open-earned':
    case 'open-summon': {
      const earned = key === 'open-earned';
      const selected = earned ? null : state.summons[n];
      const pack = earned ? arg : selected?.pack;
      if (!pack || (earned ? shopOnly(pack) : !availablePacks(selected))) return;
      const cards = earned ? rules.packSize : rules.collectorSize;
      const revision = state.revision;
      const open = async () => {
        if (revision !== state.revision) return notify('Your packs changed. Pick a pack again.');
        const opened = await openWithPrices(pack, cards, (s, prices, deal) => {
          const previous = s.reveal;
          s.reveal = null;
          if (earned) openPack(s, pack, Math.random, photoIds, prices, deal);
          else {
            const item = s.summons[n];
            if (item?.pack !== pack || item.product !== selected.product || !!item.master !== !!selected.master)
              throw Error('Packs changed');
            if (openSummon(s, n, Math.random, photoIds, prices, deal) === false) {
              s.reveal = previous;
              return false;
            }
          }
          if (s.reveal?.pack !== pack || s.reveal.items.length !== cards) throw Error('Packs changed');
        }, !!selected?.master);
        if (opened === false) return notify('Can’t verify a $30+ card yet. Your pack is safe in Binder → Packs.');
        resume();
      };
      const previous = unfinishedReveal();
      if (u.page !== 'my-binder') {
        if (previous) return modal(confirmPack(pack, cards, false, selected?.master) + previous, open, 'Open Pack', 'Cancel');
        return open();
      }
      const stack = binderPacks(state).find(p => p.action === action);
      if (stack) packChoices(confirmPack(stack.pack, stack.cards, false, stack.master) + previous, open,
        'pack:' + (stack.master ? 'master:' : key === 'open-earned' ? 'practice:' : 'booster:') + stack.pack);
      break;
    }
    case 'summon': {
      if (u.page !== 'home') break;
      if (ballWait(state.journey, arg)) return act('shop-offer/' + arg);
      const item = await change(s => summon(s, arg));
      updateDeskInventory(state);
      refreshBalls();
      if (!item) break;
      $('shell').setAttribute('aria-busy', 'false');
      configure(state.settings, 'summon');
      try {
        const choice = await playSummon(arg, item, state.settings, () => hostPaused);
        // The summon transaction already saved the pack. Keeping it never awards a second copy.
        if (choice === 'open') await openBooster(item.pack, !!item.master);
        else if (choice === 'gift' || choice === 'trade')
          sharePack('pack:' + (item.master ? 'master:' : 'booster:') + item.pack, choice);
        else notify('Saved in Binder → Packs');
      } finally {
        configure(state.settings, u.page);
      }
      break;
    }
    case 'tcgdex-sync': {
      notify('Checking TCGdex updates…');
      try {
        const summary = await syncLiveCatalog();
        draw();
        if (summary.changed) {
          const cardsText =
            summary.newCards + ' new card' + (summary.newCards === 1 ? '' : 's');
          const setsText = summary.newSets
            ? ' · ' + summary.newSets + ' new set' + (summary.newSets === 1 ? '' : 's')
            : '';
          notify('TCGdex updated · ' + cardsText + setsText);
        } else if (summary.errors.length) {
          notify('TCGdex unavailable. Using the cached catalog.');
        } else {
          notify('TCGdex catalog is up to date.');
        }
      } catch {
        notify('TCGdex unavailable. Using the cached catalog.');
      }
      break;
    }
    case 'archive': {
      const show = !u.archive;
      resetAlbum();
      u.archive = show;
      route('collection');
      break;
    }
    case 'set-photos':
      u.dex = '';
      u.photo = null;
      u.photoSet = state.selected;
      route('prints');
      break;
    case 'cover': {
      if (
        arg !== productKey(productFor('booster'), state.selected) &&
        arg !== 'sleeve:' + state.selected
      )
        break;
      const exists = photoIds.has(arg);
      modal(
        '<h2>' +
          (arg.startsWith('pack:') || arg.startsWith('product:booster:')
            ? 'Pack art'
            : arg.startsWith('sleeve:')
              ? 'Card sleeve'
              : 'Product photo') +
          '</h2><p>Use your own JPG, PNG or WebP up to 12 MB. Photos stay in this browser, separate from save files.</p><label>' +
          (exists ? 'Replace photo' : 'Add photo') +
          '<input id="cover-file" type="file" accept="image/jpeg,image/png,image/webp"></label><p role="status"></p>' +
          (exists ? btn('Remove photo', 'remove-cover/' + arg, 'wide') : ''),
      );
      $('cover-file').onchange = async (e) => {
        const [file] = e.target.files;
        if (!file) return;
        const status = dialog.querySelector('[role=status]');
        e.target.disabled = true;
        try {
          await uploadPhoto(arg, file);
          if (dialog.contains(status)) dialog.close();
          draw();
        } catch {
          status.textContent =
            'Could not save. Check the file type and free space.';
          e.target.disabled = false;
          e.target.value = '';
        }
      };
      break;
    }
    case 'variant': {
      if (!/^(pack|sleeve|product):/.test(arg)) break;
      const chosen = cycleBundledVariant(arg);
      const preview = button?.closest('.pack-preview');
      if (preview) {
        // Keep the scroll position in the shop or Binder while changing the wrapper.
        for (const photo of document.querySelectorAll('local-photo'))
          if (photo.dataset.id === arg) photo.replaceWith(photo.cloneNode(false));
        button.outerHTML = variantButton(arg, 'Pack design');
        preview.querySelector('[data-act^="variant/"]')?.focus({preventScroll:true});
      } else draw();
      notify('Design ' + (chosen + 1) + ' selected');
      break;
    }
    case 'card-info':
      modal(cardFacts(state, u));
      break;
    case 'inspect-card':
      modal(fullInspect(state, u));
      break;
    case 'remove-cover':
      dialog.close();
      modal(
        '<h2>Remove this photo?</h2><p>Your source file stays untouched.</p>',
        async () => {
          await removePhoto(arg);
          draw();
        },
      );
      break;
    case 'photo':
      u.dex = '';
      u.photoSet = null;
      u.photo = u.card;
      route('prints');
      break;
    case 'subject':
      if (arg !== 'math') return modal(subjectPreview(arg));
      u.practice = false;
      u.gymMap = undefined;
      return route('leaders');
    case 'play':
      if (u.page === 'home') return act(gymsEnabled ? 'campus' : 'my-binder/packs');
      if (state.session || state.reveal || state.journey.run) resume();
      else {
        u.practice = false;
        route('choose');
      }
      break;
    case 'resume':
      resume();
      break;
    case 'practice':
      beginPractice();
      break;
    case 'weak': {
      if (state.session || state.reveal) {
        beginPractice();
        break;
      }
      cleanHelp();
      u.mode = Object.keys(modes).sort((a, b) => {
        const score = (id) => {
          const v = state.stats[id];
          return v.attempts ? v.first / v.attempts : -1;
        };
        return score(a) - score(b);
      })[0];
      route('difficulty');
      break;
    }
    case 'mode':
      u.mode = arg;
      route('difficulty');
      break;
    case 'depth':
      if (u.page !== 'difficulty') break;
      await change(s => start(s, {style: 'practice', mode: u.mode, depth: n, pack: s.selected}));
      resume();
      break;
    case 'browse-pack':
      if (u.page !== 'prints' || (arg !== 'all' && arg !== 'wants' && !boosterTier(arg))) break;
      u.dexScroll = main.scrollTop;
      u.dex = arg;
      route('prints');
      break;
    case 'back-to-packs': {
      const previous = u.dex;
      u.dex = 'packs';
      route('prints');
      main.scrollTop = u.dexScroll || 0;
      main.querySelector(`[data-act="browse-pack/${previous}"]`)?.focus({ preventScroll: true });
      break;
    }
    case 'charge-job': {
      const seed = Number(button.dataset.seed);
      if (u.page !== 'round' || !main.contains(button) || seed !== state.session?.seed ||
          !canCharge(state.session, arg)) break;
      const taps = tapPower(button, performance.now());
      button.classList.toggle('resonating', taps >= 3);
      if (taps < 5 || !await change(s => chargePower(s.session, arg, seed))) break;
      draw();
      cue('correct');
      notify(arg === 'shield' ? 'Shield! Your next mistake is free.' : '50/50! Two choices for the rest of this job.');
      (main.querySelector('.answer:enabled') || main).focus({ preventScroll: true });
      break;
    }
    case 'answer': {
      const r = state.session;
      if (!r || r.seed !== Number(button.dataset.seed)) break;
      const q = currentQuestion(r);
      const { correct, reward, failed } = await change(s => {
        const activeJob = s.session?.job;
        const correct = answer(s, q.seed, q.options[n]);
        if (activeJob && !s.session) return { failed: true };
        // A job pays on the last answer, even if the player leaves immediately.
        const finished = correct && s.session.job && s.session.done === s.session.goal;
        return { correct, reward: finished ? advance(s) : undefined };
      });
      if (reward) return showReward(reward, q.answer);
      if (failed) {
        cleanHelp();
        await act('jobs');
        cue('retry');
        if (r.job.hot) {
          modal('<h2>Hot Job ended</h2><p>Too many mistakes. You kept your points!</p><p>Hot Jobs get one try. Look for the next one!</p>', null, undefined, 'Back to jobs');
        } else offerRetry(r.job, true);
        break;
      }
      if (r.shield === 'ready' && state.session?.shield === 'spent')
        notify('Shield used! Try again. Your mistake limit is unchanged.');
      if (correct) cleanHelp();
      if (!correct || !r.job) cue(correct ? 'correct' : 'retry');
      draw(correct);
      (main.querySelector('.answer:enabled') || main).focus({ preventScroll: true });
      break;
    }
    case 'advance': {
      if (
        u.page !== 'round' ||
        state.session?.seed !== n ||
        state.session.feedback !== 'correct'
      )
        break;
      const reward = await change((s) =>
        s.session?.seed === n ? advance(s) : undefined,
      );
      if (reward) return showReward(reward);
      cleanHelp();
      route('round');
      break;
    }
    case 'hint': {
      if (u.page !== 'round' || !state.session) break;
      const q = currentQuestion(state.session);
      modal('<h2>Hint</h2><p>' + q.hint + '</p>');
      break;
    }
    case 'job-pack': {
      if (u.page !== 'unlocked' || u.reward?.style !== 'job') break;
      packChoices(confirmPack(u.reward.pack, rules.collectorSize, u.reward.packs === 2),
        () => act('reward-open'), 'pack:booster:' + u.reward.pack, 'Send to Binder');
      // Only the explicit secondary choice navigates. Escape returns to the prize.
      dialog.returnValue = '';
      dialog.addEventListener('close', () => {
        if (dialog.returnValue === 'close' && u.page === 'unlocked') openBinder('packs');
      }, {once:true});
      break;
    }
    case 'reward-open':
      if (u.page !== 'unlocked' || !u.reward) break;
      if (u.reward.style === 'job') {
        return openBooster(u.reward.pack);
      }
      await takePack(u.reward.pack);
      break;
    case 'tear':
      if (state.reveal?.phase === 'opening') tearPack?.();
      break;
    case 'finish-tear':
      if (!tearPack || state.reveal?.phase !== 'opening') break;
      await change((s) => {
        if (s.reveal?.phase === 'opening') s.reveal.phase = 'reveal';
      });
      draw();
      break;
    case 'flip': {
      if (state.reveal?.phase !== 'reveal' || state.reveal.flipped) break;
      const back = main.querySelector('.display-card .card-back');
      await change((s) => {
        if (s.reveal?.phase === 'reveal') s.reveal.flipped = true;
      });
      draw();
      presentCard(main, back, state.settings);
      break;
    }
    case 'next-card':
      await change((s) => {
        const v = s.reveal;
        if (!v?.flipped) return;
        if (v.index === v.items.length - 1) v.phase = 'results';
        else {
          v.index++;
          v.flipped = false;
        }
      });
      draw();
      break;
    case 'all': {
      const v = state.reveal;
      if (!v || v.phase === 'results') break;
      const start = v.index + Number(v.flipped);
      // The cards and sales were committed on opening. Only animate unseen pulls.
      await change((s) => {
        s.reveal.phase = 'results';
      });
      draw();
      await presentPack(main, start, state.settings, () => hostPaused);
      break;
    }
    case 'results-packs':
    case 'results-home':
    case 'results-album': {
      if (state.reveal?.phase !== 'results') break;
      const earnedBox=state.reveal.completed && sealedBoxes(state).includes(state.reveal.pack);
      const picks = await change(s => {
        const { pack } = s.reveal;
        const kept = collectPicks(new Map(), s.reveal);
        if (key === 'results-album' && pack !== 'archive' && !shopOnly(pack)) s.selected = pack;
        s.reveal = null;
        return kept;
      });
      if (key === 'results-home') route('home');
      else if (key === 'results-packs') {
        openBinder('packs');
        if(earnedBox) await act('set-box');
      }
      else openBinder('pulls', 0, picks);
      break;
    }
    case 'card':
      u.fromBinder = u.page === 'my-binder';
      u.card = arg;
      u.showBack = false;
      u.zoom = false;
      route('detail');
      break;
    case 'turn-card': {
      const face = button.closest('.card-reader, .gallery-dialog').querySelector('.card-face');
      const back = face.toggleAttribute('data-back');
      if (u.page === 'detail') u.showBack = back;
      button.setAttribute('aria-pressed', String(back));
      break;
    }
    case 'zoom':
      u.zoom = !u.zoom;
      button.classList.toggle('zoom', u.zoom);
      button.setAttribute('aria-pressed', String(u.zoom));
      button.setAttribute('aria-label', u.zoom ? 'Zoom out' : 'Zoom in');
      break;
    case 'favorite': {
      const id = u.card;
      await change((s) => {
        if (s.owned[id])
          s.favorites = s.favorites.includes(id)
            ? s.favorites.filter((card) => card !== id)
            : [...s.favorites, id];
      });
      draw();
      break;
    }
    case 'job-refresh': {
      if (u.page !== 'jobs' && u.page !== 'home') break;
      await change(s => refreshBoard(s.settings.jobs));
      if (u.page === 'home') {
        updateJobs();
        break;
      }
      const list = main.querySelector('.job-list');
      if (list) {
        const focused = list.contains(document.activeElement) && document.activeElement.dataset.act;
        list.innerHTML = jobListings(state, u);
        if (focused) (list.querySelector('[data-act="' + CSS.escape(focused) + '"]') ||
          list.querySelector('button'))?.focus({ preventScroll: true });
      }
      break;
    }
    case 'job-help':
      if (u.page === 'jobs') modal(jobHelp(), null, undefined, 'Got it!');
      break;
    case 'job-filters':
    case 'job-reset':
      if (u.page !== 'jobs') break;
      if (key === 'job-reset') u.jobFilters = {};
      else u.jobFiltersOpen = !u.jobFiltersOpen;
      draw();
      main.querySelector('[data-act=job-filters]')?.focus({ preventScroll: true });
      break;
    case 'job-leave': {
      const id = state.session?.job?.id;
      if (u.page !== 'jobs' || !id) break;
      modal('<h2>Leave this job?</h2><p>You’ll keep your points, but lose this job and its reward. Your energy won’t be refunded.</p>',
        async () => {
          await change(s => { if (s.session?.job?.id === id) s.session = null; });
          cleanHelp();
          draw();
        }, 'Leave job');
      break;
    }
    case 'job-retry':
    case 'job': {
      if (u.page !== 'jobs') break;
      const retry = state.settings.jobRetry?.job;
      const job = retry?.id === n ? retry : availableJob(state.settings.jobs, n, Date.now());
      if (!job) {
        notify('This job closed. Pick a new one!');
        return act('job-refresh');
      }
      const ongoing = state.session || state.journey.run || (state.reveal && state.reveal.phase !== 'results');
      if (ongoing) {
        modal(jobDetails(job, false) + '<p>Finish your current activity before starting another job.</p>', resume, 'Resume');
        break;
      }
      if (job === retry) return offerRetry(job);
      modal(jobDetails(job), async () => {
        const started = await change(s => acceptJob(s, n));
        if (!started) {
          notify('This job is no longer available.');
          return act('jobs');
        }
        cleanHelp();
        resume();
      }, 'Sign up · ⚡ 1');
      break;
    }
    case 'export': {
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(state, null, 2)], {
          type: 'application/json',
        }),
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = 'booster-math-save.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      break;
    }
    case 'import':
      $('import').click();
      break;
    case 'reset':
      modal(
        '<h2>Start a new game?</h2><p>You keep your player name. This permanently clears your cards, packs, points, upgrades, saved photos, room and trade inbox ' +
        (signedIn ? 'on all your XiO devices.' : 'for this guest.') +
        ' Your cash resets to $' + startingCash / 100 + '. This cannot be undone.</p>' +
        '<p>Unlock Pikachu for 500 points in your new game to get one free 1999 pack.</p>',
        async () => {
          await change(s => {
            const next = fresh();
            next.settings.restartId = crypto.randomUUID().replaceAll('-', '');
            for (const key of Object.keys(s)) if (!(key in next)) delete s[key];
            Object.assign(s, next, { revision: s.revision });
          });
          for (const key of ['layout','design-choice','gallery-size','album-size','welcome'])
            localStorage.removeItem(saveKey(key));
          const cleared = await Promise.allSettled([resetRoom(), resetGallery()]);
          if (cleared.some(item => item.status==='rejected')) notify('Game restarted. Some local photos could not be cleared.');
          resetAlbum();
          route('home');
          welcomeSeason();
        },
        'Start new game', 'Cancel',
      );
      break;
    case 'exit':
      if (window.parent !== window)
        window.parent.postMessage(
          {
            type: 'LAHS_GAME_EXIT_TO_HOME',
            source: 'booster-math',
            gameId: 'booster-math',
            tab: 'games',
          },
          location.origin,
        );
      break;
  }
}
async function run(action, button) {
  if (busy || $('league').open) return;
  busy = true;
  $('shell').setAttribute('aria-busy', 'true');
  try {
    const key = action.split('/')[0];
    if (!['advance','finish-tear','settle','job-refresh'].includes(key)) unlock();
    if (
      !['answer', 'flip', 'tear', 'job-refresh', 'advance', 'finish-tear','pick','settle'].includes(
        key,
      )
    )
      cue('tap');
    await act(action, button);
  } catch (e) {
    if (e instanceof OutOfEnergy) showEnergy();
    else if (e.message !== 'conflict')
      notify('Action could not be saved. Please retry.');
  } finally {
    busy = false;
    if (refreshPending) refreshOtherTab();
    $('shell').setAttribute('aria-busy', 'false');
  }
}
main.addEventListener('toggle', (e) => {
  if (e.target.matches('.album-options') && e.target.isConnected)
    u.filters = e.target.open;
}, true);
document.addEventListener('click', (e) => {
  const size = e.target.closest('.album-tools [data-size-choice]');
  if (size) {
    albumSize.choose(size, $('grid'));
    return;
  }
  const b = e.target.closest('[data-act]');
  if (b && !b.disabled) run(b.dataset.act, b);
});
document.addEventListener('input', (e) => {
  if (e.target.closest('.sale-options'))
    dialog.querySelector('[data-act=confirm]').disabled = !saleChoices();
  if (e.target.dataset.field === 'search') {
    u.search = e.target.value;
    u.albumPage = 0;
    $('grid').innerHTML = albumGrid(state, u);
  }
});
document.addEventListener('change', async (e) => {
  const el = e.target,
    id = el.dataset.field;
  if (el.matches('[data-pull-set]') && u.page === 'my-binder' && u.binderTab === 'pulls' &&
      u.packPicks.has(el.value)) {
    openBinder('pulls', 0, u.packPicks, el.value);
    main.querySelector('[data-pull-set]')?.focus({preventScroll:true});
    return;
  }
  if (el.dataset.jobFilter && u.page === 'jobs') {
    const key = el.dataset.jobFilter;
    const filters = u.jobFilters ??= {};
    if (key === 'from' || key === 'to') {
      filters[key] = Number(el.value);
      if ((filters.from ?? 0) > (filters.to ?? grades.length - 1))
        filters[key === 'from' ? 'to' : 'from'] = filters[key];
    } else filters[key] = el.value;
    draw();
    main.querySelector('[data-job-filter="' + key + '"]')?.focus({ preventScroll: true });
    return;
  }
  if (el.id === 'import') {
    try {
      const file = el.files[0];
      if (!file) return;
      if (file.size > 8e6) throw Error('Save file is too large.');
      const data = JSON.parse(await file.text());
      if (data?.settings?.season !== season || data.settings.restartId !== state.settings.restartId)
        return notify('Choose a save from this season and this game.');
      const imported = migrate(data);
      // A paused round from an older save must not strand a player in a hidden gym.
      if (!gymsEnabled && imported.journey.run?.gymLevel) imported.journey.run = null;
      modal(
        '<h2>Import this save?</h2><p>This replaces your game progress ' +
          (signedIn ? 'for your XiO account on every device.' : 'on this device.') + '</p>',
        async () => {
          await change(s => {
            if (s.journey.pikachuPackClaimed) imported.journey.pikachuPackClaimed = true;
            Object.assign(s, imported, { revision: s.revision });
          });
          resume();
          notify('Save imported');
        },
      );
    } catch {
      notify('Choose a valid Booster Math save file.');
    } finally {
      el.value = '';
    }
    return;
  }
  if (!id) return;
  const value = el.type === 'checkbox' ? el.checked : el.value;
  if (Object.hasOwn(state.settings, id)) {
    try {
      await change((s) => {
        s.settings[id] = ['sound', 'music', 'homeMusic', 'difficulty'].includes(id)
          ? Number(value)
          : value;
      });
      draw();
      main
        .querySelector('[data-field="' + id + '"]')
        ?.focus({ preventScroll: true });
    } catch {
      draw();
    }
    return;
  }
  if (['language', 'selected', 'binder'].includes(id)) {
    try {
      await chooseSet(
        id === 'language'
          ? value === 'en'
            ? defaultSet
            : sets.find((set) => set.lang === value).id
          : value,
      );
      main
        .querySelector('[data-field="' + id + '"]')
        ?.focus({ preventScroll: true });
    } catch {
      draw();
    }
    return;
  }
  if (id !== 'search') {
    u[id] = value;
    u.albumPage = 0;
    u.filters = true;
    if ($('grid')) $('grid').innerHTML = albumGrid(state, u);
  }
});
bindPageGestures(main, dialog);
let gesture;
main.addEventListener('dragstart', (e) => {
  if (e.target.closest('[data-swipe]')) e.preventDefault();
});
main.addEventListener('pointerdown', (e) => {
  const zone = e.target.closest('[data-swipe]');
  if (zone && zone.dataset.swipe !== 'tear')
    gesture = {
      x: e.clientX,
      y: e.clientY,
      id: e.pointerId,
      zone,
    };
});
main.addEventListener('pointercancel', () => {
  gesture = null;
});
main.addEventListener('pointerup', (e) => {
  if (!gesture || gesture.id !== e.pointerId) return;
  const { x, y, zone } = gesture;
  gesture = null;
  if (
    Math.abs(e.clientX - x) < 35 ||
    Math.abs(e.clientX - x) < Math.abs(e.clientY - y)
  )
    return;
  // A swipe may synthesize a click on the same card.
  zone.addEventListener('click', (ev) => ev.stopPropagation(), {
    once: true,
    capture: true,
    signal: AbortSignal.timeout(300),
  });
  run(state.reveal?.flipped ? 'next-card' : 'flip');
});
function tiltArtwork(e) {
  const el = e.target.closest('[data-tilt],.pack:not(.tearable),.display-card');
  if (
    !el ||
    state.settings.motion === 'reduced' ||
    (state.settings.motion === 'system' &&
      matchMedia('(prefers-reduced-motion: reduce)').matches) ||
    state.settings.quality === 'light'
  )
    return;
  const r = el.getBoundingClientRect();
  el.style.setProperty(
    '--shine-y',
    Math.round(((e.clientY - r.top) / r.height) * 100) + '%',
  );
  el.style.setProperty(
    '--pitch',
    6 - ((e.clientY - r.top) / r.height) * 12 + 'deg',
  );
  el.style.setProperty(
    '--shine',
    Math.round(((e.clientX - r.left) / r.width) * 100) + '%',
  );
  el.style.setProperty(
    '--tilt',
    ((e.clientX - r.left) / r.width) * 12 - 6 + 'deg',
  );
}
for (const container of [main, dialog]) {
  container.addEventListener('pointermove', tiltArtwork);
  container.addEventListener('pointerout', (e) => {
    const stage = e.target.closest('.package-viewer');
    if (stage && !stage.contains(e.relatedTarget)) {
      stage.style.removeProperty('--pitch');
      stage.style.removeProperty('--tilt');
    }
  });
}
document.addEventListener('visibilitychange', () => {
  document.body.classList.toggle('asleep', document.hidden);
  if(document.hidden) adventure.pause();
  else retryCardImages();
  refreshEnergy();
  refreshBalls();
  if (state) { updateJobs(); scheduleAdvance(); }
});
window.addEventListener('pageshow', refreshEnergy);
window.addEventListener('pageshow', refreshBalls);
window.addEventListener('pageshow', updateJobs);
window.addEventListener('online', retryCardImages);
window.addEventListener('pagehide',adventure.pause);
window.addEventListener('booster-wall-changed',()=>{
  if(state?.journey.equipped.wall)
    change(s=>{delete s.journey.equipped.wall;}).then(draw).catch(()=>notify('Could not update wallpaper.'));
});
document.addEventListener('keydown',e=>{
  if($('league').open)return;
  if (guidePlan && !dialog.open && e.key === 'Escape' && !e.repeat) {
    const button = main.querySelector('[data-guide]');
    button?.click();
    button?.focus();
    return;
  }
  if (u.page === 'my-binder' && u.moving && !dialog.open && e.key === 'Escape' && !e.repeat)
    run('cancel-move');
  if (['campus', 'leaders', 'gym'].includes(u.page) && !dialog.open && e.key === 'Escape' && !e.repeat)
    run({ gym: 'leaders', leaders: 'campus', campus: 'home' }[u.page]);
  if (u.page === 'detail' && u.zoom && e.key === 'Escape' && !dialog.open)
    main.querySelector('.detail-art.zoom')?.click();
  if (u.page!=='board'||dialog.open||e.repeat||e.altKey||e.ctrlKey||e.metaKey)return;
  if (e.key==='Escape') run('hold');
  if (/^[1-4]$/.test(e.key)) main.querySelectorAll('.pick')[Number(e.key)-1]?.click();
});
window.addEventListener('booster-art-missing', () => {
  // Local fallbacks keep the gallery, desk editor, and dialogs open.
  if (!state || u.page === 'prints' || u.page === 'home') return;
  draw();
  if (dialog.open && dialog.querySelector('.card-lightbox'))
    modal(fullInspect(state, u));
});
window.addEventListener('message', (e) => {
  if (
    window.parent === window ||
    e.source !== window.parent ||
    e.origin !== location.origin ||
    e.data?.type !== 'LAHS_HOST_LIFECYCLE'
  )
    return;
  hostPaused = e.data.phase !== 'resume';
  pauseLeague(hostPaused);
  $('shell').classList.toggle('host-paused', hostPaused);
  if (!hostPaused) {
    retryCardImages();
    checkForUpdate?.();
  }
  refreshEnergy();
  refreshBalls();
  if (hostPaused) {
    main.querySelector('collector-desk')?.interruptDrag();
    adventure.pause();
  }
  if (state) { updateJobs(); scheduleAdvance(); }
});
dialog.addEventListener('close', () => {
  refreshEnergy();
  refreshBalls();
  if (state) { updateJobs(); scheduleAdvance(); }
});
function useOfflineLibrary() {
  if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return false;
  // Play delivers the native library. A second browser cache can serve an old game after an update.
  try {
    return !window.parent.Capacitor?.isNativePlatform?.();
  } catch {
    // An unrelated embedding site cannot expose its parent window.
    return true;
  }
}
let startupFailed = false;
function startWebUpdates() {
  const workers = navigator.serviceWorker;
  const script = new URL('./sw.js', location.href).href;
  let controller = workers.controller;
  let registration, checking = false, pending = false, retry;

  async function applyWhenSafe() {
    clearTimeout(retry);
    if (!pending || asleep()) return;
    await pendingSave;
    if (!pending || asleep()) return;
    const desk = main.querySelector('collector-desk');
    if (startupFailed) {
      pending = false;
      location.reload();
      return;
    }
    if (!state || busy || player?.syncing || u.page !== 'home' || state.reveal ||
        document.querySelector('dialog[open]') || desk?.editing || desk?.saving) {
      retry = setTimeout(applyWhenSafe, 1000);
      return;
    }
    pending = false;
    location.reload();
  }
  function checkController() {
    const next = workers.controller;
    // The first install can take over from the Hub. Only refresh an older game.
    if (next !== controller && controller?.scriptURL === script && next?.scriptURL === script)
      pending = true;
    controller = next;
    if (pending) void applyWhenSafe();
  }
  async function check() {
    checkController();
    if (pending || checking || asleep() || navigator.onLine === false) return;
    checking = true;
    try {
      if (!registration)
        registration = await workers.register('./sw.js', { scope: './', updateViaCache: 'none' });
      else if (!registration.installing)
        await registration.update();
    } catch {
      // Keep the offline game playable. Retry on the next return or reconnect.
      registration = undefined;
    } finally {
      checking = false;
    }
  }
  workers.addEventListener('controllerchange', checkController);
  document.addEventListener('visibilitychange', check);
  window.addEventListener('pageshow', e => { if (e.persisted) check(); });
  window.addEventListener('focus', check);
  window.addEventListener('online', check);
  check();
  return check;
}
try {
  const gate=$('league');
  gate.oncancel=e=>e.preventDefault();
  gate.className='league-gate';
  gate.innerHTML='<p class="league-loading">Getting your desk ready…</p>';
  gate.showModal();
  if (useOfflineLibrary()) checkForUpdate = startWebUpdates();
  player=await connectPlayer(gate,()=>state,notify,(updated,delivery)=>{
    state=updated;
    channel?.postMessage('updated');
    if(!delivery && u.page==='unlocked' && u.reward?.style==='job')return openBinder('packs');
    if(!delivery || (!busy && ['home','my-binder','prints'].includes(u.page))) draw();
  },queueSave);
  setupTradeGlow(()=>state?.owned,player.privateRequest);
  showWants=setupWantGlow(player.privateRequest);
  player.nudges=createNudges(notify,player.receiveDelivery,player.privateRequest);
  if(gate.open)gate.close();
  setUpRoom();
  await refreshPhotos().catch(() =>
    notify('Photos unavailable. Showing numbered sleeves.'),
  );
  await sync();
  if (state.reveal || state.session || state.journey.run) resume();
  welcomeSeason();
} catch(error) {
  startupFailed = true;
  if(error.message==='pendingTrade') accountError($('league'),false,true);
  else if(signedIn && !player) accountError($('league'));
  else {
    $('league').close();
    main.textContent =
      'Your browser could not open local storage. Allow site storage and reload to play.';
  }
}
