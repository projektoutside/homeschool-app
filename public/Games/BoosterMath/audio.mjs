let context,
  loop,
  index = 0,
  volumes = { music: 0, sound: 45 },
  enabled = false;
const host = { muted: false, paused: false, music: 1, sound: 1 };
function tone(hz, volume, delay = 0, length = 0.17, type = 'sine') {
  if (
    !context ||
    context.state !== 'running' ||
    !volume ||
    document.hidden ||
    host.muted ||
    host.paused
  )
    return;
  const osc = context.createOscillator(),
    gain = context.createGain(),
    t = context.currentTime + delay;
  osc.type = type;
  osc.frequency.value = hz;
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(
    Math.max(0.0002, volume * 0.0013),
    t + 0.025,
  );
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(gain);
  gain.connect(context.destination);
  osc.start(t);
  osc.stop(t + length + 0.02);
  osc.onended = () => {
    osc.disconnect();
    gain.disconnect();
  };
}
function music() {
  clearInterval(loop);
  if (
    !enabled ||
    !volumes.music ||
    document.hidden ||
    host.muted ||
    host.paused
  )
    return;
  const phrase = [220, 329.63, 392, 293.66, 246.94, 369.99, 440, 329.63];
  const play = () =>
    tone(
      phrase[index++ % phrase.length],
      volumes.music * host.music * 0.27,
      0,
      1.6,
    );
  play();
  loop = setInterval(play, 1250);
}
export function unlock() {
  try {
    if (!enabled) {
      context = new (window.AudioContext || window.webkitAudioContext)();
      enabled = true;
      music();
    }
    if (context?.state === 'suspended') context.resume().catch(() => {});
  } catch {
    /* Audio is optional. */
  }
}
export function configure(settings) {
  const changed = volumes.music !== settings.music;
  volumes = { ...settings };
  if (changed) music();
}
export function cue(id) {
  const notes = {
    tap: [440],
    correct: [523, 659, 784],
    retry: [330, 294],
    foil: [220, 392, 587, 880],
    flip: [523, 698],
    rare: [523, 659, 784, 1046],
    badge: [392, 523, 784],
    level: [523, 784, 1046],
  };
  (notes[id] || notes.tap).forEach((hz, i) =>
    tone(
      hz,
      volumes.sound * host.sound,
      i * 0.075,
      id === 'foil' ? 0.21 : 0.15,
      id === 'foil' ? 'triangle' : 'sine',
    ),
  );
}
window.addEventListener('message', (e) => {
  if (
    window.parent === window ||
    e.origin !== location.origin ||
    e.source !== window.parent
  )
    return;
  if (e.data?.type === 'LAHS_HOST_LIFECYCLE') {
    host.paused = e.data.phase !== 'resume';
    document.body.classList.toggle('host-paused', host.paused);
  } else if (e.data?.type === 'APP_SOUND_SETTINGS_UPDATE') {
    const settings = e.data.payload || {};
    if (typeof settings.muted === 'boolean') host.muted = settings.muted;
    if (Number.isFinite(settings.musicVolume))
      host.music = Math.max(0, Math.min(1, settings.musicVolume));
    if (Number.isFinite(settings.sfxVolume))
      host.sound = Math.max(0, Math.min(1, settings.sfxVolume));
  } else return;
  if (host.paused || host.muted) context?.suspend().catch(() => {});
  else if (enabled && !document.hidden) context?.resume().catch(() => {});
  music();
});
document.addEventListener('visibilitychange', () => {
  music();
  if (document.hidden) context?.suspend().catch(() => {});
  else if (enabled) context?.resume().catch(() => {});
});
