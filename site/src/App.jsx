import { useEffect, useRef, useState } from 'react';
import { CHARMS, path } from './charms.js';

const REPO = 'https://github.com/pizzaparth/minusvoice';
const INSTALL = `pip install git+${REPO}`;
// Example numbers for the chat. Total is muted plus overlap, as in the real output.
const SPEAKERS = [
  { total: 84.2, overlap: 4.8, listen: '0:12.4 - 0:31.0' },
  { total: 51.7, overlap: 3.1, listen: '1:05.2 - 1:19.8' },
  { total: 63.9, overlap: 5.3, listen: '2:20.6 - 2:38.1' },
  { total: 22.4, overlap: 1.5, listen: '3:02.3 - 3:09.7' },
];
const STEPS = [
  { role: 'all', from: .1, to: .42, title: 'Everyone’s on one string',
    text: 'Your video has one soundtrack with everybody on it. minusvoice listens through and works out who talks when.' },
  { role: 'chosen', from: .42, to: .1, title: 'Pick who’s going',
    text: 'You get each person’s total time and a moment to listen to. Play it, hear who it is, and choose.' },
  { role: 'muted', from: .1, to: .42, title: 'And they’re off',
    text: 'Wherever only they talk, quiet room tone takes their place. Everyone else stays, and the picture isn’t touched.' },
];

function useStage(canvas) {
  const scene = useRef(null);
  const [live, setLive] = useState(false);
  useEffect(() => {
    let mounted = true;
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const settle = () => scene.current?.setStill(calm.matches);
    // The words, and flat charms drawn in SVG, come first. The scene loads when the browser is idle.
    const start = async () => {
      const [{ createScene }] = await Promise.all([import('./scene.js'), document.fonts.load('40px "Bagel Fat One"')]);
      if (!mounted) return;
      const made = await createScene(canvas.current);
      if (!made) return;                 // no WebGL: the flat charms stay
      if (!mounted) return made.destroy();
      scene.current = made;
      settle();
      setLive(true);
    };
    const idle = window.requestIdleCallback ?? (f => setTimeout(f, 200));
    const wait = idle(start, { timeout: 1500 });
    calm.addEventListener('change', settle);
    return () => {
      mounted = false;
      (window.cancelIdleCallback ?? clearTimeout)(wait);
      calm.removeEventListener('change', settle);
      scene.current?.destroy();
      scene.current = null;
    };
  }, []);
  return [scene, live];
}

function Copy({ text, label }) {
  const [said, say] = useState('');
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); say('Copied'); } catch { say('Press Ctrl+C to copy'); }
    setTimeout(() => say(''), 2400);
  };
  return (
    <>
      <button type="button" className="copy" onClick={copy} aria-label={label}>{said || 'Copy'}</button>
      <span className="quiet" role="status">{said}</span>
    </>
  );
}

/** A flat charm. Without its colour it is only the outline of something missing. */
function Charm({ voice, gone }) {
  const { parts, color } = CHARMS[voice];
  return (
    <svg viewBox="-1.12 -1.12 2.24 2.24" aria-hidden="true" data-gone={gone || undefined}>
      {parts.map((part, i) => <path key={i} d={path(part)} fill={part.center ? '#ffd84a' : color} />)}
    </svg>
  );
}

export default function App() {
  const canvas = useRef(null);
  const [chosen, setChosen] = useState(1);
  const [paused, setPaused] = useState(false);
  const [scene, live] = useStage(canvas);
  useEffect(() => { scene.current?.choose(chosen); }, [chosen, live]);
  useEffect(() => { scene.current?.setPaused(paused); }, [paused, live]);

  const { total, overlap } = SPEAKERS[chosen], id = `SPEAKER_0${chosen}`;
  return (
    <div className={live ? 'page live' : 'page'}>
      <a className="quiet skip" href="#how">Skip to how it works</a>
      <canvas ref={canvas} className="scene" aria-hidden="true" />

      <header className="hero">
        <div className="bracelet" data-strand="name" data-from="0" data-to="0" aria-hidden="true" />
        <nav><b>minusvoice</b><a href={REPO}>GitHub</a></nav>
        <div className="charms" aria-hidden="true">
          {CHARMS.map((_, i) => (
            <div key={i} data-charm={i} onClick={() => setChosen(i)}><Charm voice={i} gone={chosen === i} /></div>
          ))}
        </div>
        <div className="words">
          <h1>Put one person on mute</h1>
          <p className="lead">minusvoice finds who’s talking in your video, then mutes the voice you pick.</p>
          <div className="install"><code>pip install <wbr />git+https://github.com/<wbr />pizzaparth/minusvoice</code>
            <Copy text={INSTALL} label="Copy install command" /></div>
          <fieldset>
            <legend>Who’s getting muted?</legend>
            {CHARMS.map((_, i) => (
              <label key={i}>
                <input type="radio" name="voice" className="quiet" value={i} checked={chosen === i} onChange={() => setChosen(i)} />
                <Charm voice={i} gone={chosen === i} />Speaker {i}
              </label>
            ))}
          </fieldset>
          <p className="note">An illustration, not output from the tool.{' '}
            <button type="button" className="link pause" onClick={() => setPaused(!paused)}>
              {paused ? 'Resume motion' : 'Pause motion'}</button></p>
        </div>
      </header>

      <main>
        <section id="how" tabIndex={-1} className="how" aria-labelledby="how-title">
          <h2 id="how-title">How it works</h2>
          <ol>
            {STEPS.map(({ role, from, to, title, text }) => (
              <li key={role}>
                <div className="string" data-strand={role} data-from={from} data-to={to} aria-hidden="true">
                  {[0, 2, 1, 3, 0, 1, 2].map((voice, i) => (
                    <span key={i} data-big={(role === 'chosen' && voice === chosen) || undefined}>
                      <Charm voice={voice} gone={role === 'muted' && voice === chosen} /></span>
                  ))}
                </div>
                <div className="step"><h3>{title}</h3><p>{text}</p></div>
              </li>
            ))}
          </ol>
        </section>

        <section className="use" aria-labelledby="use-title">
          <h2 id="use-title">It’s two texts</h2>
          <div className="chat">
            <p>First, ask who’s in the video.</p>
            <pre className="sent" tabIndex={0} aria-label="Command: list the speakers"><code>minusvoice interview.mp4</code></pre>
            <pre className="got" tabIndex={0} aria-label="Example output: the speakers"><code>Finding speakers. This can take a while.{'\n'}{SPEAKERS.map((s, i) => (
              <span key={i} data-on={chosen === i || undefined}>
                {`SPEAKER_0${i}  ${s.total.toFixed(1).padStart(7)} s total   `}<i>listen at {s.listen}</i>{'\n'}
              </span>))}</code></pre>
            <p>Then say who to mute.</p>
            <pre className="sent" tabIndex={0} aria-label="Command: mute a speaker"><code>minusvoice interview.mp4 <wbr />--speaker {id}</code></pre>
            <pre className="got" tabIndex={0} aria-label="Example output: the muted video"><code>Finding speakers. This can take a while.{'\n'}{`Wrote interview.muted.mp4 (${(total - overlap).toFixed(1)} s muted)\n`}{`${id} is still audible for ${overlap.toFixed(1)} s, while others are speaking.`}</code></pre>
          </div>
        </section>

        <section className="before" aria-labelledby="before-title">
          <h2 id="before-title">Before your first&nbsp;run</h2>
          <div>
            <ol>
              <li>Install Python 3.11 or newer, and <a href="https://ffmpeg.org/download.html">ffmpeg</a>.</li>
              <li>Accept the terms of the <a href="https://huggingface.co/pyannote/speaker-diarization-community-1">speaker model</a>.
                It’s free, but needs a Hugging Face account.</li>
              <li>Create an <a href="https://huggingface.co/settings/tokens">access token</a> and set it as <code>HF_TOKEN</code>.</li>
            </ol>
            <p>The model downloads once. Your video never leaves your computer.</p>
          </div>
        </section>
      </main>

      <footer>
        <p>Free and open source, under the <a href={`${REPO}/blob/main/LICENSE`}>MIT license</a>.</p>
        <p><a href={REPO}>Read the source on GitHub</a></p>
      </footer>
    </div>
  );
}
