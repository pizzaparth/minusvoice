import { useEffect, useRef, useState } from 'react';
import { LENGTH, LINES, LOUDNESS, PEOPLE } from './demo.js';
import { flat } from './mouth.js';
import { createPlayer } from './player.js';

const REPO = 'https://github.com/pizzaparth/minusvoice';
const INSTALL = `pip install git+${REPO}`;
const TYLER = 2;
// Lip colour, tile colour, the tone a muted mouth fades to, and how full the lips are
const LOOKS = [
  { lips: '#c20a22', tile: '#b7cde2', gone: '#8eabc8', full: 1, gloss: true },
  { lips: '#8a2f2b', tile: '#f0dc8b', gone: '#d3b85a', full: 1.12, gloss: true },
  { lips: '#c98378', tile: '#5b1a24', gone: '#8a3540', full: .74, gloss: false },
];
const clock = seconds => `0:${String(Math.floor(seconds)).padStart(2, '0')}`;

// The recording as bars, each a tenth of a second wide
const BARS = Math.floor(LOUDNESS[0].length / 2);
const bars = person => Array.from({ length: BARS }, (_, i) => {
  const high = Math.max(+LOUDNESS[person][i * 2], +LOUDNESS[person][i * 2 + 1]);
  return high ? `M${i + .5} ${20 - high * 2}V${20 + high * 2}` : '';
}).join('');
const WAVES = PEOPLE.map((_, i) => bars(i));
const ROOM = Array.from({ length: BARS }, (_, i) => `M${i + .5} ${19.2 - i * 7 % 3 * .25}V${20.8 + i * 7 % 3 * .25}`).join('');

/** The sound of the scene. `colours` tells the voices apart, and `muted` takes one out. */
function Wave({ colours, muted }) {
  return (
    <svg className="wave" viewBox={`0 0 ${BARS} 40`} preserveAspectRatio="none" aria-hidden="true">
      <path d={ROOM} className="room" />
      {WAVES.map((d, i) => muted !== i && <path key={i} d={d} style={colours && { stroke: `var(--voice-${i})` }} />)}
    </svg>
  );
}

function Mouth({ look, closed }) {
  const [top, bottom, gap] = flat(closed ? { press: 1, full: look.full } : { open: .5, full: look.full });
  return (
    <svg viewBox="-1.05 -.75 2.1 1.9" aria-hidden="true">
      {!closed && <path d={gap} fill="#1c0207" />}
      <path d={top} fill={closed ? look.gone : look.lips} /><path d={bottom} fill={closed ? look.gone : look.lips} />
    </svg>
  );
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

/** What the person is saying, word by word. A muted person's words are blocked out. */
function Caption({ person, t, muted }) {
  const line = LINES.find(l => l.who === person && t >= l.start - .05 && t < l.end + .35);
  if (!line) return null;
  const words = line.text.split(' '), said = Math.ceil((t - line.start) / (line.end - line.start) * words.length * 1.08);
  return words.map((word, i) => <span key={i} data-said={i < said || undefined}>{muted ? <s>{word}</s> : word} </span>);
}

export default function App() {
  const canvas = useRef(null), scene = useRef(null), player = useRef(null), head = useRef(null), slider = useRef(null), touched = useRef(false);
  const [muted, setMuted] = useState(TYLER);
  const [last, setLast] = useState(TYLER);        // so the headline still makes sense when nobody is muted
  const [live, setLive] = useState(false);
  const [state, setState] = useState({ playing: false, sound: false, loading: false });
  const [t, setT] = useState(9.9);

  const pick = person => {
    touched.current = true;
    setMuted(person === muted ? null : person);
    setLast(person);
  };

  useEffect(() => {
    let mounted = true, frame = 0;
    const p = player.current = createPlayer(next => mounted && setState(next));
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const settle = () => { scene.current?.setStill(calm.matches); if (calm.matches) p.pause(); };
    const tick = () => {
      const now = p.time();
      if (head.current) head.current.style.left = `${now / LENGTH * 100}%`;
      if (slider.current && document.activeElement !== slider.current) slider.current.value = now;
      setT(Math.round(now * 10) / 10);           // React redraws only when this changes
      frame = setTimeout(() => requestAnimationFrame(tick), 30);
    };
    // The words, and flat mouths drawn in SVG, come first. The scene loads when the browser is idle.
    const start = async () => {
      const { createScene } = await import('./scene.js');
      if (!mounted) return;
      const made = await createScene(canvas.current, LOOKS, p);
      if (!mounted) return made?.destroy();
      scene.current = made;
      settle();
      if (made) setLive(true);                   // no WebGL: the flat mouths stay
      if (calm.matches) { p.seek(9.9); return tick(); }
      // The opening: Tyler gets going, and is cut off in the middle of his sentence
      p.seek(8.3);
      p.play();
      if (!touched.current) {
        setMuted(null);
        setTimeout(() => mounted && !touched.current && setMuted(TYLER), 1900);
      }
      tick();
    };
    const idle = window.requestIdleCallback ?? (f => setTimeout(f, 200));
    const wait = idle(start, { timeout: 1500 });
    calm.addEventListener('change', settle);
    return () => {
      mounted = false;
      (window.cancelIdleCallback ?? clearTimeout)(wait);
      clearTimeout(frame);
      calm.removeEventListener('change', settle);
      scene.current?.destroy();
      scene.current = null;
      p.destroy();
    };
  }, []);
  useEffect(() => { scene.current?.mute(muted); player.current?.mute(muted); }, [muted, live]);

  const sound = () => {
    const on = !state.sound;
    player.current.setSound(on);
    if (on && !state.playing) player.current.play();
  };
  const shown = PEOPLE[last], order = [...PEOPLE].sort((a, b) => a.id.localeCompare(b.id));

  return (
    <div className={live ? 'page live' : 'page'}>
      <a className="quiet skip" href="#how">Skip to how it works</a>
      <header>
        <nav><b>minusvoice</b><a href={REPO}>GitHub</a></nav>
        <h1><span>Keep the video.</span> <span>Lose {shown.her} voice.</span></h1>

        <section className="demo" aria-label="Demo: mute one of three people">
          <div className="tiles">
            {PEOPLE.map(({ name }, i) => (
              <div key={name} className="tile" data-muted={muted === i || undefined} style={{ '--tile': LOOKS[i].tile }}>
                <h2>{name}</h2>
                <button type="button" aria-pressed={muted === i} onClick={() => pick(i)}>{muted === i ? 'Unmute' : 'Mute'}<span className="quiet"> {name}</span></button>
                <div className="mouth" data-mouth={i}><Mouth look={LOOKS[i]} closed={muted === i} /></div>
                <p className="caption" aria-hidden="true"><Caption person={i} t={t} muted={muted === i} /></p>
              </div>
            ))}
            <canvas ref={canvas} aria-hidden="true" />
          </div>
          <div className="controls">
            <button type="button" className="sound" onClick={sound} aria-pressed={state.sound}>
              {state.loading ? 'Loading…' : state.sound ? 'Sound off' : 'Play with sound'}</button>
            <button type="button" className="play" onClick={() => state.playing ? player.current.pause() : player.current.play()}>
              {state.playing ? 'Pause' : 'Play'}</button>
            <div className="track">
              <Wave colours muted={muted} />
              <i ref={head} style={{ left: `${9.9 / LENGTH * 100}%` }} />
              <input ref={slider} type="range" min="0" max={LENGTH} step=".1" defaultValue="9.9" aria-label="Position in the clip"
                aria-valuetext={clock(t)} onChange={e => player.current.seek(+e.target.value)} />
            </div>
          </div>
        </section>

        <div className="intro">
          <p className="lead">minusvoice finds everyone who talks in your video, then mutes the one you pick. It’s free, and it runs on your own computer.</p>
          <div>
            <div className="install"><code>pip install <wbr />git+https://github.com/<wbr />pizzaparth/minusvoice</code>
              <Copy text={INSTALL} label="Copy install command" /></div>
            <p className="note">Computer voices and drawn mouths, but the muting is real minusvoice output.</p>
          </div>
        </div>
      </header>

      <main>
        <section id="how" tabIndex={-1} className="how" aria-labelledby="how-title">
          <h2 id="how-title" className="quiet">How it works</h2>
          <ol>
            <li>
              <h3>It listens.</h3>
              <p>This is the sound of that clip. One recording, with everybody in it.</p>
              <div className="strip"><Wave /></div>
            </li>
            <li>
              <h3>It works out who’s who.</h3>
              <p>You get each voice, how long it talks, and a moment to listen to.</p>
              <div className="strip">
                {LINES.map(({ who, start }, i) => <b key={i} style={{ left: `${start / LENGTH * 100}%`, color: `var(--voice-${who})` }}>{PEOPLE[who].name}</b>)}
                <Wave colours />
              </div>
            </li>
            <li>
              <h3>You pick. {shown.name}’s gone.</h3>
              <p>Quiet room sound fills the gaps, so it doesn’t go dead. The picture is never touched. If two people talk at once, that part stays as it was.</p>
              <div className="strip">
                {LINES.map(({ who, start }, i) => who !== last && <b key={i} style={{ left: `${start / LENGTH * 100}%`, color: `var(--voice-${who})` }}>{PEOPLE[who].name}</b>)}
                <Wave colours muted={last} />
              </div>
            </li>
          </ol>
        </section>

        <section className="who" aria-labelledby="who-title">
          <h2 id="who-title">Who would you mute?</h2>
          <ul>
            <li>The ex in your birthday video.</li>
            <li>The friend who narrates everything.</li>
            <li>You, asking the questions off camera.</li>
          </ul>
        </section>

        <section className="use" aria-labelledby="use-title">
          <h2 id="use-title">Two commands. That’s the whole thing.</h2>
          <div>
            <p>Ask who’s in the video. {shown.id} is {shown.name}: go to {shown.listen.split(' ')[0]} in the clip above and listen.</p>
            <pre tabIndex={0} aria-label="List the speakers"><code><b>minusvoice birthday.mp4</b>{'\n'}Finding speakers. This can take a while.{'\n'}{order.map(p => (
              <span key={p.id} data-on={p === shown || undefined}>{`${p.id}  ${p.total.toFixed(1).padStart(7)} s total   `}<i>listen at {p.listen}</i>{'\n'}</span>))}</code></pre>
          </div>
          <div>
            <p>Then mute {shown.her === 'his' ? 'him' : 'her'}. You get a new file, and your original stays as it is.</p>
            <pre tabIndex={0} aria-label="Mute a speaker"><code><b>minusvoice birthday.mp4 <wbr />--speaker <span data-on>{shown.id}</span></b>{'\n'}Finding speakers. This can take a while.{'\n'}{`Wrote birthday.muted.mp4 (${shown.total.toFixed(1)} s muted)`}</code></pre>
          </div>
        </section>

        <section className="before" aria-labelledby="before-title">
          <h2 id="before-title">Before your first run</h2>
          <ol>
            <li>Install Python 3.11 or newer, and <a href="https://ffmpeg.org/download.html">ffmpeg</a>.</li>
            <li>Accept the terms of the <a href="https://huggingface.co/pyannote/speaker-diarization-community-1">speaker model</a>. It’s free, but needs a Hugging Face account.</li>
            <li>Create an <a href="https://huggingface.co/settings/tokens">access token</a> and set it as <code>HF_TOKEN</code>.</li>
          </ol>
        </section>
      </main>

      <footer>
        <p>Free and open source, under the <a href={`${REPO}/blob/main/LICENSE`}>MIT license</a>. <a href={REPO}>Read the source on GitHub</a>.</p>
        <p className="name" aria-hidden="true">minusvoice</p>
      </footer>
    </div>
  );
}
