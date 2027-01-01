// Plays the scene. Like a video in a feed, it runs silently until someone turns the sound on.
// All versions play together, so muting a person is instant: it only changes which one you hear.
import { LENGTH, PEOPLE } from './demo.js';

const FILES = ['original', ...PEOPLE.map(p => p.file)];

export function createPlayer(onChange) {
  let at = 0, since = 0, playing = false, sound = false, muted = null;
  let context = null, loading = null, buffers = null, running = [];
  const now = () => context && running.length ? context.currentTime : performance.now() / 1000;
  const time = () => playing ? (at + now() - since) % LENGTH : at;
  const volume = i => (i === (muted === null ? 0 : muted + 1) ? 1 : 0);

  function halt() {
    for (const { source } of running) source.stop();
    running = [];
  }
  function go(from) {
    halt();
    if (sound && buffers && playing) {
      running = buffers.map((buffer, i) => {
        const source = context.createBufferSource(), gain = context.createGain();
        Object.assign(source, { buffer, loop: true, loopEnd: LENGTH });
        gain.gain.value = volume(i);
        source.connect(gain).connect(context.destination);
        source.start(0, from);
        return { source, gain };
      });
    }
    at = from;
    since = now();
  }
  const tell = () => onChange({ playing, sound, loading: sound && !buffers });

  return {
    time,
    play() { const from = time(); playing = true; go(from); tell(); },
    pause() { const from = time(); playing = false; go(from); tell(); },
    seek(to) { go(to); },
    mute(person) {
      muted = person;
      running.forEach(({ gain }, i) => gain.gain.setTargetAtTime(volume(i), context.currentTime, .015));
    },
    async setSound(on) {
      const from = time();
      sound = on;
      if (!on) { go(from); tell(); return; }
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
      context ??= new AudioContext();
      context.resume();
      tell();
      try {
        loading ??= Promise.all(FILES.map(async name =>
          context.decodeAudioData(await (await fetch(`./audio/${name}.mp3`)).arrayBuffer())));
        buffers = await loading;
      } catch {
        loading = null;
        sound = false;
      }
      if (sound) go(time());
      tell();
    },
    destroy() { halt(); context?.close(); },
  };
}
