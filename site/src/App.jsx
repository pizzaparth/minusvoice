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
const LIMITS = [
  ['It can’t lift a voice out of a crowd.',
    'When two people talk at once, minusvoice leaves that moment alone, so you still hear both. It tells you how many seconds that is.'],
  ['It can’t keep the music.',
    'Anything behind the voice is muted with it: music, laughter, traffic. Room tone softens the gap, but it can’t bring back what was there.'],
  ['It can’t promise it has the right person.',
    'The model can confuse two speakers, and then the wrong words go quiet. Listen to the whole result before you share it.'],
  ['It can’t decide what’s fair.',
    'Removing someone’s words can change what people think was said. Only edit recordings you have the right to edit, and say that you did.'],
];

function useStage(canvas, heading, labels) {
  const scene = useRef(null);
  const [state, setState] = useState('');     // '', 'live', or 'plain' without WebGL
  useEffect(() => {
    let live = true;
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const settle = () => scene.current?.setStill(calm.matches);
    // The words come first. The scene loads once the browser has nothing better to do.
    const start = async () => {
      const [{ createScene }] = await Promise.all([import('./scene.js'), document.fonts.ready]);
      if (!live) return;
      scene.current = createScene(canvas.current, {
        onLanes: (tops, shown) => {
          const box = labels.current[0]?.parentElement;
          if (!box) return;
          box.style.opacity = shown;
          tops.forEach((y, i) => { labels.current[i].style.transform = `translateY(${y.toFixed(1)}px)`; });
        },
      });
      if (!scene.current) { setState('plain'); return; }
      settle();
      scene.current.setHeading(heading.current);
      if (import.meta.env.DEV) window.stage = scene.current;
      setState('live');
    };
    const idle = window.requestIdleCallback ?? (f => setTimeout(f, 200));
    const wait = idle(start, { timeout: 1500 });
    calm.addEventListener('change', settle);
    return () => {
      live = false;
      (window.cancelIdleCallback ?? clearTimeout)(wait);
      calm.removeEventListener('change', settle);
      scene.current?.destroy();
      scene.current = null;
    };
  }, []);
  return [scene, state];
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
  const canvas = useRef(null), heading = useRef(null), labels = useRef([]);
  const [chosen, setChosen] = useState(2);
  const [paused, setPaused] = useState(false);
  const [scene, state] = useStage(canvas, heading, labels);
  useEffect(() => { scene.current?.choose(chosen); }, [chosen, state]);
  useEffect(() => { scene.current?.setPaused(paused); }, [paused, state]);

  const { total, overlap } = SPEAKERS[chosen], id = `SPEAKER_0${chosen}`;
  return (
    <div className={`page ${state}`}>
      <a className="quiet skip" href="#how">Skip to how it works</a>
      <canvas ref={canvas} className="scene" aria-hidden="true" />

      <header className="hero" data-pose="hero">
        <nav><a href={REPO}>GitHub</a></nav>
        <h1 ref={heading} aria-label="minusvoice"><span>minus</span><span>voice</span></h1>
        <div className="foot">
          <div>
            <p className="lede">Mute one person’s voice in a video.</p>
            <p className="install"><code>pip install <wbr />git+https://github.com/<wbr />pizzaparth/minusvoice</code>
              <Copy text={INSTALL} label="Copy install command" /></p>
          </div>
          <fieldset>
            <legend>Choose who goes quiet</legend>
            <div className="voices">
              {SPEAKERS.map((_, i) => (
                <label key={i} data-voice={i}>
                  <input type="radio" name="voice" checked={chosen === i} onChange={() => setChosen(i)} />
                  <span>Speaker {i}</span>
                </label>
              ))}
            </div>
            <p className="note">An illustration, not output from the tool.{' '}
              <button type="button" className="link pause" onClick={() => setPaused(!paused)}>
                {paused ? 'Resume motion' : 'Pause motion'}</button></p>
          </fieldset>
        </div>
      </header>

      <main>
        <section id="how" tabIndex={-1} className="how" aria-labelledby="how-title">
          <h2 id="how-title" className="quiet">How it works</h2>
          <div className="step" data-pose="rope">
            <h3>Everyone is in one sound.</h3>
            <p>minusvoice listens to the whole recording and detects who speaks, and when.</p>
          </div>
          <div className="step" data-pose="lanes">
            <div className="labels" aria-hidden="true">
              {SPEAKERS.map((_, i) => (
                <b key={i} ref={el => { labels.current[i] = el; }} data-on={chosen === i || undefined}>Speaker {i}</b>
              ))}
            </div>
            <h3>You choose a voice.</h3>
            <p>It gives you each speaker’s total time and a moment to listen to. Play it, and decide who to mute.</p>
          </div>
          <div className="step" data-pose="mute">
            <h3>That voice is muted.</h3>
            <p>Wherever only that person speaks, quiet room tone takes their place. The picture is copied as it is.</p>
          </div>
        </section>

        <section className="use" data-pose="part" aria-labelledby="use-title">
          <div className="between">
            <h2 id="use-title">Two commands.</h2>
            <div className="runs">
              <div>
                <p>List the speakers.</p>
                <pre tabIndex={0} aria-label="Example: list the speakers"><code><b>minusvoice interview.mp4</b>{'\n'}Finding speakers. This can take a while.{'\n'}{SPEAKERS.map((s, i) => (
                    <span key={i} data-on={chosen === i || undefined}>
                      {`SPEAKER_0${i}  ${s.total.toFixed(1).padStart(7)} s total   `}<i>listen at {s.listen}</i>{'\n'}
                    </span>
                  ))}</code></pre>
              </div>
              <div>
                <p>Mute one of them.</p>
                <pre tabIndex={0} aria-label="Example: mute a speaker"><code><b>minusvoice interview.mp4 --speaker <span data-on>{id}</span></b>{'\n'}Finding speakers. This can take a while.{'\n'}{`Wrote interview.muted.mp4 (${(total - overlap).toFixed(1)} s muted)\n`}{`${id} is still audible for ${overlap.toFixed(1)} s, while others are speaking.`}</code></pre>
              </div>
            </div>
            <div className="before">
              <h3>Before the first run</h3>
              <ol>
                <li>Install Python 3.11 or newer, and <a href="https://ffmpeg.org/download.html">ffmpeg</a>.</li>
                <li>Accept the terms of the <a href="https://huggingface.co/pyannote/speaker-diarization-community-1">speaker model</a>.
                  It’s free, but needs a Hugging Face account.</li>
                <li>Create an <a href="https://huggingface.co/settings/tokens">access token</a> and set it as <code>HF_TOKEN</code>.</li>
              </ol>
              <p>The model is downloaded once. Your video and its audio stay on your computer.</p>
            </div>
          </div>
        </section>

        <section className="limits" data-pose="aside" aria-labelledby="limits-title">
          <h2 id="limits-title">What it can’t do.</h2>
          <dl>
            {LIMITS.map(([title, text]) => <div key={title}><dt>{title}</dt><dd>{text}</dd></div>)}
          </dl>
        </section>
      </main>

      <footer data-pose="rest">
        <p className="lede">Free and open source.</p>
        <p><a href={`${REPO}/blob/main/LICENSE`}>MIT license</a> <a href={REPO}>GitHub</a></p>
      </footer>
    </div>
  );
}
