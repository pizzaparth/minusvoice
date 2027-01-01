import { useEffect, useRef, useState } from 'react';

const REPO = 'https://github.com/pizzaparth/minusvoice';
const INSTALL = `pip install git+${REPO}`;
// Example numbers for the terminal. Total is muted plus overlap, as in the real output.
const SPEAKERS = [
  { total: 84.2, overlap: 4.8, listen: '0:12.4 - 0:31.0' },
  { total: 51.7, overlap: 3.1, listen: '1:05.2 - 1:19.8' },
  { total: 63.9, overlap: 5.3, listen: '2:20.6 - 2:38.1' },
  { total: 22.4, overlap: 1.5, listen: '3:02.3 - 3:09.7' },
];
const STEPS = [
  { role: 'all', title: 'Everyone is in one sound.',
    text: 'minusvoice listens to the whole recording and detects who speaks, and when.' },
  { role: 'chosen', title: 'You choose a voice.',
    text: 'It gives you each speaker’s total time and a moment to listen to. Play it, and decide who to mute.' },
  { role: 'muted', title: 'That voice is muted.',
    text: 'Wherever only that person speaks, quiet room tone takes their place. The picture is copied as it is.' },
];

function useStage(canvas) {
  const scene = useRef(null);
  const [live, setLive] = useState(false);
  useEffect(() => {
    let mounted = true;
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const settle = () => scene.current?.setStill(calm.matches);
    // The words, and flat drivers drawn in CSS, come first. The scene loads when the browser is idle.
    const start = async () => {
      const [{ createScene }] = await Promise.all([import('./scene.js'), document.fonts.ready]);
      if (!mounted) return;
      const made = await createScene(canvas.current);
      if (!made) return;                 // no WebGL: the flat drivers stay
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
      <button type="button" className="link" onClick={copy} aria-label={label}>{said || 'Copy'}</button>
      <span className="quiet" role="status">{said}</span>
    </>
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
        <nav><b>minusvoice</b><a href={REPO}>GitHub</a></nav>
        <div className="front" aria-hidden="true">
          {SPEAKERS.map((_, i) => (
            <div key={i} data-driver="hero" data-voice={i} data-gone={chosen === i || undefined} onClick={() => setChosen(i)} />
          ))}
          <i data-park />
        </div>
        <div className="words">
          <h1>Mute one person’s voice in a video.</h1>
          <p className="install"><code>pip install <wbr />git+https://github.com/<wbr />pizzaparth/minusvoice</code>
            <Copy text={INSTALL} label="Copy install command" /></p>
          <fieldset>
            <legend>Choose who goes quiet</legend>
            {SPEAKERS.map((_, i) => (
              <label key={i}>
                <input type="radio" name="voice" checked={chosen === i} onChange={() => setChosen(i)} />
                Speaker {i}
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
            {STEPS.map(({ role, title, text }) => (
              <li key={role}>
                <div><h3>{title}</h3><p>{text}</p></div>
                <div className="row" aria-hidden="true">
                  {SPEAKERS.map((_, i) => (
                    <div key={i} data-driver={role} data-voice={i}
                      data-hot={(role === 'chosen' && chosen === i) || undefined}
                      data-gone={(role === 'muted' && chosen === i) || undefined} />
                  ))}
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="use" aria-labelledby="use-title">
          <div className="well" data-well="" aria-hidden="true" />
          <div className="inside">
            <h2 id="use-title">Two commands</h2>
            <p>List the speakers.</p>
            <pre tabIndex={0} aria-label="Example: list the speakers"><code><b>minusvoice interview.mp4</b>{'\n'}Finding speakers. This can take a while.{'\n'}{SPEAKERS.map((s, i) => (
              <span key={i} data-on={chosen === i || undefined}>
                {`SPEAKER_0${i}  ${s.total.toFixed(1).padStart(7)} s total   `}<i>listen at {s.listen}</i>{'\n'}
              </span>))}</code></pre>
            <p>Mute one of them.</p>
            <pre tabIndex={0} aria-label="Example: mute a speaker"><code><b>minusvoice interview.mp4 --speaker <span data-on>{id}</span></b>{'\n'}Finding speakers. This can take a while.{'\n'}{`Wrote interview.muted.mp4 (${(total - overlap).toFixed(1)} s muted)\n`}{`${id} is still audible for ${overlap.toFixed(1)} s, while others are speaking.`}</code></pre>
          </div>
        </section>

        <section className="before" aria-labelledby="before-title">
          <h2 id="before-title">Before the first run</h2>
          <ol>
            <li>Install Python 3.11 or newer, and <a href="https://ffmpeg.org/download.html">ffmpeg</a>.</li>
            <li>Accept the terms of the <a href="https://huggingface.co/pyannote/speaker-diarization-community-1">speaker model</a>.
              It’s free, but needs a Hugging Face account.</li>
            <li>Create an <a href="https://huggingface.co/settings/tokens">access token</a> and set it as <code>HF_TOKEN</code>.</li>
          </ol>
          <p>The model is downloaded once. Your video and its audio stay on your computer.</p>
        </section>
      </main>

      <footer>
        <p>Free and open source, under the <a href={`${REPO}/blob/main/LICENSE`}>MIT license</a>.</p>
        <p><a href={REPO}>Read the source on GitHub</a></p>
      </footer>
    </div>
  );
}
