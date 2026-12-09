const mix = {
  tap: 0.43,
  correct: 0.85,
  retry: 0.65,
  foil: 0.8,
  flip: 0.62,
  rare: 0.88,
  badge: 0.78,
  level: 0.85,
  arena: 0.48,
};
const host = { muted: false, paused: false, music: 1, sound: 1 };
let settings = { music: 0, sound: 45 };
let context,
  effectsBus,
  musicBus,
  bed,
  startingBed = false;
let generation = 0;
const buffers = new Map();
const voices = new Map();
const quiet = () => document.hidden || host.muted || host.paused;

function load(id) {
  if (!buffers.has(id)) {
    const pending = fetch(new URL('audio/' + id + '.mp3', import.meta.url))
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
function play(buffer, bus, volume, loop, onEnd) {
  const source = context.createBufferSource();
  const gain = context.createGain();
  gain.gain.value = volume;
  source.buffer = buffer;
  source.loop = loop;
  source.connect(gain).connect(bus);
  source.onended = () => {
    source.disconnect();
    gain.disconnect();
    onEnd?.();
  };
  source.start();
  return { source, gain };
}

async function updateBed() {
  const wanted = () =>
    context && !quiet() && settings.music > 0 && host.music > 0;
  if (!wanted()) {
    stop(bed);
    bed = null;
    return;
  }
  if (bed || startingBed) return;
  startingBed = true;
  const buffer = await load('arena');
  startingBed = false;
  if (buffer && wanted() && !bed) bed = play(buffer, musicBus, mix.arena, true);
}

function applyMix() {
  if (!context) return;
  const now = context.currentTime;
  musicBus.gain.setTargetAtTime(
    quiet() ? 0 : (settings.music / 100) * host.music,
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
  if (!context) return;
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
  if (quiet()) return;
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
      for (const id of Object.keys(mix)) if (id !== 'arena') load(id);
      applyMix();
    }
    if (context.state === 'suspended') context.resume().catch(() => {});
  } catch {
    /* Gameplay is available when the browser disables audio. */
  }
}
export function configure(value) {
  const changed =
    settings.music !== value.music || settings.sound !== value.sound;
  settings = { music: value.music, sound: value.sound };
  if (changed) applyMix();
}

export async function cue(id) {
  if (
    !context ||
    quiet() ||
    !settings.sound ||
    !host.sound ||
    !Object.hasOwn(mix, id)
  )
    return;
  const stamp = generation,
    requested = performance.now();
  const buffer = await load(id);
  if (
    !buffer ||
    stamp !== generation ||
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
  const voice = play(buffer, effectsBus, mix[id], false, () => {
    if (voices.get(group) === voice) voices.delete(group);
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
