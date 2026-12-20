const summonMix = {
  fly: 0.68,
  land: 0.92,
  latch: 0.83,
  servo: 0.38,
  charge: 0.54,
  puff: 1,
  prize: 0.68,
};
const chainMix = {
  'chain-link': 1.6,
  'chain-unlock': 1.18,
  'chain-fall': 2,
};
const studio = {
  ...chainMix,
  ...summonMix,
  tap: 0.43,
  foil: 0.89,
  card: 0.94,
};
const mix = {
  ...studio,
  correct: 0.85,
  retry: 0.65,
  rare: 0.88,
  badge: 0.78,
  level: 0.85,
  arena: 0.48,
};
const host = { muted: false, paused: false, music: 1, sound: 1 };
const homeTrack = document.getElementById('home-track');
const AudioEngine = window.AudioContext || window.webkitAudioContext;
const answerCues = new Set(['correct', 'retry', 'chain-link']);
const fallbackPlayers = new Map();
let screen = '';
let settings = { music: 0, homeMusic: 0, sound: 45 };
let context,
  effectsBus,
  musicBus,
  homeSource,
  bed,
  startingBed = false;
let generation = 0;
let summonGeneration = 0;
let answerGeneration = 0;
const buffers = new Map();
const voices = new Map();
const quiet = () => document.hidden || host.muted || host.paused;

function soundUrl(id) {
  const folder = Object.hasOwn(studio, id) ? 'audio/studio/' : 'audio/';
  return new URL(folder + id + '.mp3', import.meta.url);
}
function load(id) {
  if (!buffers.has(id)) {
    const pending = fetch(soundUrl(id))
      .then((response) => {
        if (!response.ok) throw Error('Missing audio cue');
        return response.arrayBuffer();
      })
      .then((bytes) => context.decodeAudioData(bytes))
      .catch(() => {
        buffers.delete(id);
        return null;
      });
    buffers.set(id, pending);
  }
  return buffers.get(id);
}

function stop(voice) {
  if (!voice) return;
  const now = context.currentTime;
  voice.gain.gain.cancelScheduledValues(now);
  voice.gain.gain.setTargetAtTime(0, now, 0.008);
  voice.source.stop(now + 0.045);
}
function play(buffer, bus, volume, { loop = false, rate = 1, onEnd }) {
  const source = context.createBufferSource();
  const gain = context.createGain();
  gain.gain.value = volume;
  source.buffer = buffer;
  source.loop = loop;
  source.playbackRate.value = rate;
  source.connect(gain).connect(bus);
  source.onended = () => {
    source.disconnect();
    gain.disconnect();
    onEnd?.();
  };
  source.start();
  return { source, gain };
}

// Stream the full song without keeping the decoded audio in memory.
// A blocked autoplay request is retried on the next interaction with the desk.
function updateHomeTrack() {
  if (screen !== 'home' || quiet() || !settings.homeMusic || !host.music) {
    if (!homeTrack.paused) homeTrack.pause();
    return;
  }
  if (!homeSource) homeTrack.volume = (settings.homeMusic / 100) * host.music;
  if (homeTrack.paused) homeTrack.play().catch(() => {});
}

// WebKit can pause at zero after the automatic seek at the end of a loop.
homeTrack.addEventListener('seeked', () => {
  if (homeTrack.paused && homeTrack.currentTime < 0.1) updateHomeTrack();
});

async function updateBed() {
  const wanted = () =>
    context && screen !== 'home' && screen !== 'summon' &&
    !quiet() && settings.music > 0 && host.music > 0;
  if (!wanted()) {
    stop(bed);
    bed = null;
    return;
  }
  if (bed || startingBed) return;
  startingBed = true;
  const buffer = await load('arena');
  startingBed = false;
  if (buffer && wanted() && !bed)
    bed = play(buffer, musicBus, mix.arena, { loop: true });
}

// Some embedded browsers can play MP3s but have no Web Audio engine.
function fallbackVolume(id) {
  return Math.min(1, mix[id] * settings.sound / 100 * host.sound);
}
function applyMix() {
  updateHomeTrack();
  if (!context) {
    for (const [id, player] of fallbackPlayers) {
      player.volume = fallbackVolume(id);
      if (quiet() || !settings.sound || !host.sound) player.pause();
    }
    return;
  }
  const now = context.currentTime;
  const volume = screen === 'home' ? settings.homeMusic : settings.music;
  musicBus.gain.setTargetAtTime(
    quiet() ? 0 : (volume / 100) * host.music,
    now,
    0.015,
  );
  effectsBus.gain.setTargetAtTime(
    quiet() ? 0 : (settings.sound / 100) * host.sound,
    now,
    0.01,
  );
  updateBed();
}
function lifecycle() {
  if (!context) return applyMix();
  if (quiet()) {
    generation++;
    for (const v of voices.values()) stop(v);
    voices.clear();
    stop(bed);
    bed = null;
    context.suspend().catch(() => {});
  } else {
    context.resume().catch(() => {});
  }
  applyMix();
}

export function unlock() {
  // A muted tap still provides the gesture needed if the host unmutes mid-summon.
  if (!AudioEngine || document.hidden || host.paused || (host.muted && context)) return;
  try {
    if (!context) {
      context = new AudioEngine();
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -7;
      limiter.ratio.value = 5;
      limiter.attack.value = 0.004;
      limiter.release.value = 0.15;
      effectsBus = context.createGain();
      musicBus = context.createGain();
      effectsBus.connect(limiter);
      musicBus.connect(limiter);
      limiter.connect(context.destination);
      try {
        homeSource = context.createMediaElementSource(homeTrack);
        homeSource.connect(musicBus);
        homeTrack.volume = 1;
      } catch {
        // Some browsers can play the MP3 only through the audio element.
      }
      for (const id of Object.keys(mix)) if (id !== 'arena') load(id);
      applyMix();
    }
    if (context.state === 'suspended') context.resume().catch(() => {});
  } catch {
    /* Gameplay is available when the browser disables audio. */
  }
}
export function configure(value, page) {
  const changed =
    page !== screen || settings.homeMusic !== value.homeMusic ||
    settings.music !== value.music || settings.sound !== value.sound;
  if (screen !== page) {
    answerGeneration++;
    for (const key of ['answer', 'chain-unlock', 'chain-fall']) stop(voices.get(key));
    for (const player of fallbackPlayers.values()) player.pause();
  }
  screen = page;
  settings = { music: value.music, homeMusic: value.homeMusic, sound: value.sound };
  if (changed) applyMix();
}

// A short electric rise and a single low thunderclap, routed through the normal effects mix.
const discharges = new Map();
export function electricSound(impact) {
  if (!context || quiet() || !settings.sound || !host.sound || screen !== 'home') return;
  let discharge=discharges.get(impact);
  if (!discharge) {
    const hz=22050;
    discharge=context.createBuffer(1,Math.ceil((impact+1.6)*hz),hz);
    discharges.set(impact,discharge);
    const data=discharge.getChannelData(0);
    let rumble=0;
    for(let i=0;i<data.length;i++) {
      const t=i/hz, age=t-impact, noise=Math.random()*2-1;
      rumble=.91*rumble+.09*noise;
      if (age<0) {
        const swell=(t/impact)**2;
        data[i]=swell*(.09*Math.sin(6.283*(120*t+53*t*t))+.19*noise*Math.sin(t*57)**12);
      } else {
        const bass=Math.sin(6.283*(45*age+4*(1-Math.exp(-age*12))));
        data[i]=.42*noise*Math.exp(-age*18)+(.43*bass+rumble)*Math.exp(-age*3.9);
      }
    }
  }
  const voice=play(discharge,effectsBus,.75,{});
  return () => stop(voice);
}

export function starterSound(leaf,impact) {
  if (!context || quiet() || !settings.sound || !host.sound || screen !== 'home') return;
  const hz=22050, key=leaf?'leaf':'water';
  if (!discharges.has(key)) {
    const sound=context.createBuffer(1,Math.ceil(hz*(impact+1.65)),hz);
    const data=sound.getChannelData(0);
    let wind=0, ripple=0;
    for (let i=0;i<data.length;i++) {
      const t=i/hz-impact, noise=Math.random()*2-1;
      wind=wind*.81+.19*noise;
      ripple=.95*ripple+.05*wind;
      const swell=Math.max(0,Math.min(1,(t+.42)/.46,(1.63-t)*1.65));
      data[i]=leaf ? swell*(wind-ripple)*(.21+.58*Math.sin(t*11)**6)
        : swell*(.37*wind+.51*ripple+.058*Math.sin(6.283*(300*t+680*(t%.12)**2))*Math.sin(26*t)**8);
    }
    discharges.set(key,sound);
  }
  const voice=play(discharges.get(key),effectsBus,.68,{});
  return ()=>stop(voice);
}

export function stopSummonAudio() {
  // Skip also cancels a cue that is still downloading or decoding.
  summonGeneration++;
  for (const [key, voice] of voices) {
    if (Object.hasOwn(summonMix, key)) stop(voice);
  }
}

export async function cue(id, { rate = 1, volume = 1 } = {}) {
  if (
    quiet() ||
    !settings.sound ||
    !host.sound ||
    !Object.hasOwn(mix, id)
  )
    return;
  const answer = answerCues.has(id);
  if (!context) {
    if (AudioEngine || (!answer && !Object.hasOwn(chainMix, id))) return;
    if (answer) for (const key of answerCues) fallbackPlayers.get(key)?.pause();
    const player = fallbackPlayers.get(id) ?? new Audio(soundUrl(id).href);
    fallbackPlayers.set(id, player);
    player.volume = fallbackVolume(id);
    player.playbackRate = rate;
    player.currentTime = 0;
    player.play().catch(() => {});
    return;
  }
  // A slow first decode must not play a previous mistake over a newer answer.
  const answerStamp = answer ? ++answerGeneration : 0;
  const stamp = generation,
    summonStamp = summonGeneration,
    requested = performance.now();
  const buffer = await load(id);
  if (
    !buffer ||
    stamp !== generation ||
    (answer && answerStamp !== answerGeneration) ||
    (Object.hasOwn(chainMix, id) && screen !== (id === 'chain-link' ? 'round' : 'unlocked')) ||
    (summonStamp !== summonGeneration && Object.hasOwn(summonMix, id)) ||
    quiet() ||
    !settings.sound ||
    !host.sound ||
    performance.now() - requested > 450
  )
    return;
  const group = ['level', 'badge', 'rare'].includes(id)
    ? 'reward'
    : answer
      ? 'answer'
      : id;
  if (answer && voices.has('reward') && screen !== 'round' && screen !== 'board') return;
  if (group === 'reward') stop(voices.get('answer'));
  stop(voices.get(group));
  const voice = play(buffer, effectsBus, mix[id] * volume, {
    rate,
    onEnd() {
      if (voices.get(group) === voice) voices.delete(group);
    },
  });
  voices.set(group, voice);
}

window.addEventListener('message', (event) => {
  if (
    window.parent === window ||
    event.source !== window.parent ||
    event.origin !== location.origin
  )
    return;
  if (event.data?.type === 'LAHS_HOST_LIFECYCLE') {
    host.paused = event.data.phase !== 'resume';
    document.body.classList.toggle('host-paused', host.paused);
  } else if (event.data?.type === 'APP_SOUND_SETTINGS_UPDATE') {
    const value = event.data.payload || {};
    if (typeof value.muted === 'boolean') host.muted = value.muted;
    if (Number.isFinite(value.musicVolume))
      host.music = Math.max(0, Math.min(1, value.musicVolume));
    if (Number.isFinite(value.sfxVolume))
      host.sound = Math.max(0, Math.min(1, value.sfxVolume));
  } else return;
  lifecycle();
});
document.addEventListener('visibilitychange', lifecycle);
function startMenuAudio() {
  if (screen !== 'home' || quiet() || !settings.homeMusic || !host.music) return;
  if (!context || context.state === 'suspended') unlock();
  if (homeTrack.paused) updateHomeTrack();
}
document.addEventListener('pointerup', startMenuAudio);
document.addEventListener('keydown', startMenuAudio);
