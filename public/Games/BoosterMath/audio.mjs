const summonMix = {
  fly: 0.68,
  land: 0.92,
  latch: 0.83,
  servo: 0.38,
  charge: 0.54,
  puff: 1,
  prize: 0.68,
};
const studio = {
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
const buffers = new Map();
const voices = new Map();
const quiet = () => document.hidden || host.muted || host.paused;
let narrator;
const musicLevel = () => host.music * (narrator ? 0.22 : 1);

export function stopGuideVoice() {
  if (!narrator) return;
  const current = narrator;
  narrator = null;
  current.cancel?.();
  applyMix();
}

export async function readGuide(id, text, onError) {
  stopGuideVoice();
  if (quiet() || !settings.sound || !host.sound) return onError('Sound is muted');
  // Read updated steps whose recordings describe older screens.
  if (['binder', 'star', 'jobs', 'reward', 'open-job', 'ready'].includes(id)) return readCaption(text, onError);
  if (context && effectsBus) {
    const current = narrator = {};
    const key = 'guide/' + id;
    const buffer = await load(key);
    // Keep only the playing clip decoded. The worker caches the small MP3s.
    buffers.delete(key);
    if (current !== narrator) return;
    if (buffer && context.state !== 'closed') {
      const voice = play(buffer, effectsBus, 1, {
        onEnd() {
          if (narrator !== current) return;
          narrator = null;
          applyMix();
        },
      });
      current.cancel = () => stop(voice);
      applyMix();
      return;
    }
    narrator = null;
  } else {
    // Some WebKit ports can play MP3s but have no AudioContext or speech engine.
    const track = new Audio('audio/guide/' + id + '.mp3');
    const current = narrator = { cancel: () => track.pause() };
    track.volume = settings.sound / 100 * host.sound;
    track.onended = () => {
      if (current !== narrator) return;
      narrator = null;
      applyMix();
    };
    applyMix();
    try {
      await track.play();
      return;
    } catch {
      if (current !== narrator) return;
      narrator = null;
      applyMix();
    }
  }
  return readCaption(text, onError);
}

function readCaption(text, onError) {
  try {
    const synth = window.speechSynthesis;
    if (!synth) return onError('Voice unavailable');
    const line = new SpeechSynthesisUtterance(text);
    const voices = synth.getVoices().filter(v => /^en[-_]/i.test(v.lang) && v.localService);
    const voice = voices.find(v => /\b(Evan|Alex|Ryan|Daniel|Guy|Aaron|David)\b/i.test(v.name)) || voices[0];
    line.lang = voice?.lang || 'en-US';
    if (voice) line.voice = voice;
    line.pitch = 1.18;
    line.rate = 0.98;
    line.volume = settings.sound / 100 * host.sound;
    const current = narrator = {cancel() {
      line.onend = line.onerror = null;
      synth.cancel();
    }};
    line.onend = line.onerror = e => {
      if (narrator !== current) return;
      narrator = null;
      applyMix();
      if (e.type === 'error') onError('Voice unavailable');
    };
    applyMix();
    synth.speak(line);
  } catch {
    stopGuideVoice();
    onError('Voice unavailable');
  }
}

function load(id) {
  if (!buffers.has(id)) {
    const folder = Object.hasOwn(studio, id) ? 'audio/studio/' : 'audio/';
    const pending = fetch(new URL(folder + id + '.mp3', import.meta.url))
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

// Stream the full song without keeping three minutes of decoded audio in memory.
// A blocked autoplay request is retried on the next interaction with the desk.
function updateHomeTrack() {
  if (screen !== 'home' || quiet() || !settings.homeMusic || !host.music) {
    if (!homeTrack.paused) homeTrack.pause();
    return;
  }
  if (!homeSource) homeTrack.volume = (settings.homeMusic / 100) * musicLevel();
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

function applyMix() {
  updateHomeTrack();
  if (!context) return;
  const now = context.currentTime;
  const volume = screen === 'home' ? settings.homeMusic : settings.music;
  musicBus.gain.setTargetAtTime(
    quiet() ? 0 : (volume / 100) * musicLevel(),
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
  if (quiet() || !host.sound) stopGuideVoice();
  if (!context) return updateHomeTrack();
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
  if (document.hidden || host.paused || (host.muted && context)) return;
  try {
    if (!context) {
      context = new (window.AudioContext || window.webkitAudioContext)();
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
  screen = page;
  settings = { music: value.music, homeMusic: value.homeMusic, sound: value.sound };
  if (!settings.sound) stopGuideVoice();
  if (changed) applyMix();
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
    !context ||
    quiet() ||
    !settings.sound ||
    !host.sound ||
    !Object.hasOwn(mix, id)
  )
    return;
  const stamp = generation,
    summonStamp = summonGeneration,
    requested = performance.now();
  const buffer = await load(id);
  if (
    !buffer ||
    stamp !== generation ||
    (summonStamp !== summonGeneration && Object.hasOwn(summonMix, id)) ||
    quiet() ||
    !settings.sound ||
    !host.sound ||
    performance.now() - requested > 450
  )
    return;
  const group = ['level', 'badge', 'rare'].includes(id)
    ? 'reward'
    : ['correct', 'retry'].includes(id)
      ? 'answer'
      : id;
  if (group === 'answer' && voices.has('reward')) return;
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
