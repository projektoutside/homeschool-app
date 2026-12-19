import { modes, boosterTier, productFor, rules } from './catalog.mjs';
import { grades, difficulties, skills, jobNames, matchingJobs, jobMultiplier } from './jobs.mjs';
import { escapeText } from './library.mjs';
import { packLabel, productArt, prizeArt } from './products.mjs';
import { energyStatus, maxEnergy } from './energy.mjs';
import { navArt } from './desk-art.mjs';

const booster = productFor('booster');
const packName = job => job.mystery ? 'Mystery pack' : packLabel(job.pack);
const clock = '<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="10" r="8"/><path d="M10 5v5l3 2"/></svg>';
const filterIcon = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 6h5m5 0h10M2 17h10m5 0h5"/><circle cx="9" cy="6" r="2.5"/><circle cx="15" cy="17" r="2.5"/></svg>';
function timeLeft(seconds) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
function timer(job) {
  return `<span class="job-clock">${clock}<time data-expires="${job.expires}">${timeLeft(Math.max(0, Math.ceil((job.expires - Date.now()) / 1000)))}</time></span>`;
}
export function tickClocks(root, now) {
  for (const time of root.querySelectorAll('[data-expires]')) {
    const left = Math.ceil((Number(time.dataset.expires) - now) / 1000);
    time.textContent = left > 0 ? timeLeft(left) : 'Closed';
    time.parentElement.classList.toggle('ending', left <= 60);
    if (left <= 0 && time.closest('[data-signup]')) {
      const confirm = time.closest('#dialog-body')?.querySelector('[data-act=confirm]');
      if (confirm) { confirm.disabled = true; confirm.textContent = 'Job closed'; }
    }
  }
}
export function jobArt(job, full = false) {
  return job.mystery
    ? '<span class="sealed-job" aria-hidden="true"><b>?</b></span>'
    : productArt(booster, job.pack, full);
}
const labels = j => `<span class="job-labels"><span>${grades[j.grade]}</span><span data-diff="${j.difficulty}">${difficulties[j.difficulty]}</span></span>`;
const symbols = {
  add: 'M7 16h18M16 7v18',
  sub: 'M7 16h18',
  mul: 'M9.5 9.5l13 13M22.5 9.5l-13 13',
  div: 'M7 16h18M16 8v.2M16 23.8v.2',
};
function jobTask(job) {
  const [subject] = modes[job.mode];
  return `<span class="job-task">
    <svg class="job-symbol" aria-hidden="true" viewBox="0 0 32 32">
      <path d="${symbols[job.mode]}" stroke="currentColor" stroke-width="4.2" stroke-linecap="round"/>
    </svg>
    <span class="job-skill">${subject}</span>
    <span>${job.goal} problems</span>
  </span>`;
}
function jobButton(job) {
  return `<button type="button" class="job-offer" data-act="job/${job.id}"${job.hot ? ' data-hot' : ''}>
    ${job.hot ? '<span class="job-fire" aria-hidden="true"></span><span class="job-banner">HOT JOB<span class="sr-only"> · Double packs and points</span></span>'
      : '<span class="job-pin" aria-hidden="true"></span>'}
    ${labels(job)}
    <strong class="job-title">${jobNames[job.role]}</strong>
    ${jobTask(job)}
    <span class="job-image" aria-hidden="true">${jobArt(job)}${job.hot ? '<b class="job-double">×2</b>' : ''}</span>
    <span class="job-prize"><span class="sr-only">Reward: </span>${packName(job)}</span>
    <span class="job-end"><span class="sr-only">Sign up within </span>${timer(job)}
      <span class="job-view">View <span aria-hidden="true">›</span></span></span>
  </button>`;
}
export function jobDetails(job, signup = true) {
  const reward = job.mystery ? 'Surprise set' :
    boosterTier(job.pack).name + ' booster';
  return `<section class="job-detail" ${signup ? `data-signup="${job.id}"` : ''}>
    <h2 class="job-request"><strong>${jobNames[job.role]}</strong> needs help with ${modes[job.mode][0].toLowerCase()}.</h2>
    ${labels(job)}
    ${jobTask(job)}
    ${job.hot ? '<p class="job-bonus">HOT JOB · 2 packs + 2× points!</p>' : ''}
    <div class="job-preview">${jobArt(job, true)}</div>
    <h3>${packName(job)}</h3><p>${reward} · ${rules.collectorSize * jobMultiplier(job)} cards${job.hot ? ' total' : ''}</p>
    <div class="job-deadline">Join within ${timer(job)}</div>
    <small>Once you start, take all the time you need.</small>
  </section>`;
}

function filterSelect(label, key, options, value) {
  return `<label>${label}<select data-job-filter="${key}">${options.map(([id, name]) =>
    `<option value="${id}" ${String(id) === String(value) ? 'selected' : ''}>${name}</option>`).join('')}</select></label>`;
}
const indexed = values => values.map((name, i) => [i, name]);
export function jobListings(s, u) {
  const jobs = matchingJobs(s.settings.jobs.offers, u.jobFilters ?? {});
  jobs.sort((a, b) => Number(!!b.hot) - Number(!!a.hot));
  return jobs.length ? jobs.map(jobButton).join('') : `<div class="job-empty">
    <h2>No matches yet</h2><p>New jobs arrive as the timers run out.</p>
    <button type="button" data-act="job-reset">Show all jobs</button></div>`;
}

// Earned rewards are opened directly here, including unopened items from older saves.
function rewards(s) {
  if (!s.summons.length && !s.packs.length) return '';
  const rounds = new Map();
  for (const p of s.packs) rounds.set(p.id, (rounds.get(p.id) || 0) + 1);
  const rows = [
    ...s.summons.map((item, i) => ({ ...item, action: 'open-summon/' + i })),
    ...Array.from(rounds, ([pack, left]) => ({ pack, left, action: 'open-earned/' + pack })),
  ];
  return `<section class="job-rewards" aria-label="Earned rewards"><h2>Ready to open</h2>
    <div>${rows.map(({pack, product, left, action}) => {
      const item = productFor(product || 'booster');
      return `<button type="button" data-act="${escapeText(action)}">
        <span class="prize-art">${prizeArt(item, pack)}</span>
        <span>${packLabel(pack)}<small>${product ? item.name : 'Practice pack'}${left > 1 ? ' · ' + left + ' left' : ''}</small>
        <b>Open ${product ? rules.collectorSize : rules.packSize} cards ›</b></span></button>`;
    }).join('')}</div></section>`;
}
export function jobBoard(s, u) {
  const { from = 0, to = grades.length - 1, mode = '', difficulty = '' } = u.jobFilters ?? {};
  const summary = [from || to !== grades.length - 1 ? from === to ? grades[from] : grades[from] + ' – ' + grades[to] : '',
    mode && modes[mode][0], difficulties[difficulty]].filter(Boolean).join(' · ');
  const active = s.session?.job;
  const unfinished = s.reveal && s.reveal.phase !== 'results';
  const resume = unfinished ? 'Finish opening' : active ? (active.hot ? 'HOT · ' : '') + jobNames[active.role] + ' · ' + s.session.done + '/' + active.goal
    : s.session || s.journey.run ? 'Finish your round' : '';
  return `<header class="jobs-head">
    ${navArt('jobs')}<div><h1>Job Board</h1><p>Pick a job. Earn a pack!</p></div>
    <button type="button" data-act="energy" aria-label="Energy">⚡ <span data-bolt-count>${energyStatus(s.journey).bolts}/${maxEnergy}</span></button>
    <button type="button" class="job-filter-toggle" data-act="job-filters" aria-label="Filters" aria-expanded="${!!u.jobFiltersOpen}">${filterIcon}<span>Filters</span></button>
  </header>
  ${u.jobFiltersOpen || summary ? `<section class="job-tools" aria-label="Job filters">
    ${u.jobFiltersOpen ? `<div class="job-filters">
      ${filterSelect('From grade', 'from', indexed(grades), from)}
      ${filterSelect('To grade', 'to', indexed(grades), to)}
      ${filterSelect('Math skill', 'mode', [['','All skills'], ...skills.map(k => [k, modes[k][0]])], mode)}
      ${filterSelect('Difficulty', 'difficulty', [['','All levels'], ...indexed(difficulties)], difficulty)}
    </div>` : ''}
    ${summary ? `<div class="job-summary">${summary}<button type="button" data-act="job-reset">Clear ×</button></div>` : ''}
  </section>` : ''}
  ${resume ? `<div class="job-resume"><button type="button" data-act="resume">${resume} <b>Resume ›</b></button>
    ${active && !unfinished ? '<button type="button" data-act="job-leave">Leave</button>' : ''}</div>` : ''}
  ${unfinished ? '' : rewards(s)}
  <section class="job-list" aria-label="Open jobs">${jobListings(s, u)}</section>
  <div class="duo job-extras"><button type="button" data-act="challenges">Challenges</button><button type="button" data-act="achievements">Achievements</button></div>`;
}
