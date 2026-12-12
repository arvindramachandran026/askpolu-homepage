import { useEffect, useImperativeHandle, useRef, useState } from 'react';

const CATCH_Q = ['🐾!', 'mine!', '✓', 'caught!', 'aha!', 'yes!'];
const MISS_Q = ['ugh.', 'noo!', '😤', 'missed!', 'come back!'];
const FACES = { neutral: '◕  ◕', happy: '◕ ω ◕', sad: '— . —', excited: '◕◡◕', sleep: '— z —' };
const RING_R = 24, RING_C = 2 * Math.PI * RING_R;
const HS_KEY = 'polu-hs2';

const fmt4 = n => String(Math.max(0, n)).padStart(4, '0');
const fmtTime = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
const pick = a => a[Math.floor(Math.random() * a.length)];
const pawLife = score => Math.max(1600, 3000 - score * 3);
const spawnEvery = score => Math.max(500, 1600 - score * 2.5);
const maxPaws = score => (score < 60 ? 2 : score < 180 ? 3 : 4);

function rate(score) {
  if (score === 0) return { rating: 'polu is unimpressed 😑', msg: 'you caught zero paws. zero.', face: 'sleep' };
  if (score < 50) return { rating: 'polu is skeptical 😐', msg: 'those paws deserved better.', face: 'sad' };
  if (score < 120) return { rating: 'polu finds you acceptable 🤍', msg: 'adequate paw collection.', face: 'neutral' };
  if (score < 250) return { rating: 'polu is pleased ✨', msg: 'impressive paw coordination.', face: 'happy' };
  return { rating: 'polu is briefly impressed 👑', msg: 'you may pet the floof.', face: 'excited' };
}

export default function PawCatcher({ ref }) {
  const [phase, setPhase] = useState('idle');
  const [score, setScore] = useState(0);
  const [missed, setMissed] = useState(0);
  const [time, setTime] = useState(60);
  const [paws, setPaws] = useState([]);
  const [pops, setPops] = useState([]);
  const [face, setFace] = useState('neutral');
  const [mood, setMood] = useState('');
  const [speech, setSpeech] = useState({ text: '', show: false });
  const [glow, setGlow] = useState(false);
  const [bump, setBump] = useState(0);
  const [flash, setFlash] = useState(0);
  const [hs, setHs] = useState(() => parseInt(localStorage.getItem(HS_KEY) || '0', 10));
  const [result, setResult] = useState({ rating: '', msg: '' });

  const areaRef = useRef(null);
  const sectionRef = useRef(null);
  // Mutable game state lives in a ref so timer callbacks never read stale values.
  const g = useRef({ phase: 'idle', score: 0, missed: 0, time: 60, id: 0, live: new Map(), spawnT: 0, timerI: 0, timers: new Set(), speechT: 0 });

  const later = (fn, ms) => {
    const s = g.current;
    const id = setTimeout(() => { s.timers.delete(id); fn(); }, ms);
    s.timers.add(id);
    return id;
  };
  const clearAll = () => {
    const s = g.current;
    s.timers.forEach(clearTimeout); s.timers.clear();
    clearInterval(s.timerI);
  };
  useEffect(() => clearAll, []);

  const say = text => {
    setSpeech({ text, show: true });
    clearTimeout(g.current.speechT);
    g.current.speechT = later(() => setSpeech(sp => ({ ...sp, show: false })), 950);
  };

  const endGame = () => {
    const s = g.current;
    if (s.phase !== 'playing') return;
    s.phase = 'over';
    clearTimeout(s.spawnT); clearInterval(s.timerI);
    s.live.forEach(p => clearTimeout(p.tmo)); s.live.clear();
    setPaws([]);
    const best = Math.max(s.score, parseInt(localStorage.getItem(HS_KEY) || '0', 10));
    localStorage.setItem(HS_KEY, best);
    setHs(best);
    const r = rate(s.score);
    setResult(r); setFace(r.face); setMood('');
    setPhase('over');
  };

  const removePawLater = (id, ms) => later(() => setPaws(p => p.filter(q => q.id !== id)), ms);

  const missPaw = id => {
    const s = g.current;
    if (s.phase !== 'playing' || !s.live.has(id)) return;
    s.live.delete(id);
    s.missed++;
    setMissed(s.missed); setFlash(f => f + 1);
    setPaws(p => p.map(q => (q.id === id ? { ...q, status: 'missing' } : q)));
    removePawLater(id, 500);
    setMood('sad'); setFace('sad'); say(pick(MISS_Q));
    later(() => { setMood(''); setFace('neutral'); }, 750);
    if (s.missed >= 5) endGame();
  };

  const catchPaw = id => {
    const s = g.current;
    const paw = s.live.get(id);
    if (s.phase !== 'playing' || !paw) return;
    clearTimeout(paw.tmo); s.live.delete(id);
    s.score += paw.pts;
    setScore(s.score); setBump(b => b + 1);
    setPaws(p => p.map(q => (q.id === id ? { ...q, status: 'catching' } : q)));
    removePawLater(id, 360);
    setPops(p => [...p, { id, x: paw.x, y: paw.y, pts: paw.pts }]);
    later(() => setPops(p => p.filter(q => q.id !== id)), 900);
    setMood('happy'); setFace('happy'); say(pick(CATCH_Q));
    later(() => { setMood(''); setFace('neutral'); }, 600);
    setGlow(true); later(() => setGlow(false), 320);
  };

  const spawnPaw = () => {
    const s = g.current;
    if (s.phase !== 'playing') return;
    if (s.live.size >= maxPaws(s.score)) { s.spawnT = later(spawnPaw, 300); return; }
    const gold = Math.random() < 0.08, pts = gold ? 30 : 10, id = s.id++;
    const r = areaRef.current.getBoundingClientRect(), m = 50;
    let x, y;
    do {
      x = m + Math.random() * (r.width - m * 2);
      y = m + Math.random() * (r.height - m * 2);
    } while (x < 120 && y > r.height - 120); // keep clear of the in-game Polu
    const life = pawLife(s.score);
    s.live.set(id, { x, y, pts, tmo: later(() => missPaw(id), life) });
    setPaws(p => [...p, { id, x, y, gold, life, status: 'appearing' }]);
    s.spawnT = later(spawnPaw, spawnEvery(s.score));
  };

  const startGame = () => {
    clearAll();
    const s = g.current;
    Object.assign(s, { phase: 'playing', score: 0, missed: 0, time: 60, id: 0, live: new Map() });
    setPhase('playing'); setScore(0); setMissed(0); setTime(60);
    setPaws([]); setPops([]); setFace('neutral'); setMood(''); setSpeech({ text: '', show: false });
    s.spawnT = later(spawnPaw, 500);
    s.timerI = setInterval(() => {
      s.time--; setTime(s.time);
      if (s.time <= 0) endGame();
    }, 1000);
  };

  useImperativeHandle(ref, () => ({
    scrollAndStart() {
      sectionRef.current.scrollIntoView({ behavior: 'smooth' });
      later(() => { if (g.current.phase !== 'playing') startGame(); }, 650);
    },
  }));

  return (
    <section className="game-section fade-in d6" ref={sectionRef}>
      <div className="section-title">
        <h2>🐾 Paw Catcher</h2>
        <p>// polu's paw prints are appearing everywhere. catch them before they fade.</p>
      </div>
      <div className={'game-terminal' + (glow ? ' glow' : '')} data-cat-platform>
        <div className="game-hud">
          <span className="hud-item">SCORE: <strong key={'s' + bump} className={bump ? 'bump' : ''}>{fmt4(score)}</strong></span>
          <span className="hud-item">MISSED: <strong key={'m' + flash} className={flash ? 'red-flash' : ''}>{missed}</strong>/5</span>
          <span className="hud-item">TIME: <strong className={phase === 'playing' && time <= 10 ? 'urgent' : ''}>{fmtTime(time)}</strong></span>
        </div>
        <div className="game-area" ref={areaRef}>
          <div className={'game-screen' + (phase === 'idle' ? '' : ' hidden')}>
            <h3>🐾 PAW CATCHER</h3>
            <p className="gs-sub">polu's paw prints are appearing everywhere!<br />click them before they fade. miss 5 and polu hides.<br /><br />🐾 = 10pts &nbsp;·&nbsp; ✨🐾 = 30pts (rare gold paw)</p>
            <p className="hs-label">HIGH SCORE: {fmt4(hs)}</p>
            <button className="btn-neon btn-game" style={{ animation: 'none' }} onClick={startGame}>▶ START</button>
          </div>
          <div className={'game-screen' + (phase === 'over' ? '' : ' hidden')}>
            <div className="score-big">{fmt4(score)}</div>
            <div className="polu-rating">{result.rating}</div>
            <p className="end-subline">{result.msg}</p>
            <p className="hs-label">HIGH SCORE: {fmt4(hs)}</p>
            <button className="btn-neon btn-game" style={{ animation: 'none' }} onClick={startGame}>▶ PLAY AGAIN</button>
          </div>

          {paws.map(p => (
            <div
              key={p.id}
              className={`paw-print ${p.status}${p.gold ? ' golden' : ''}`}
              style={{ left: p.x, top: p.y }}
              onPointerDown={e => { e.stopPropagation(); catchPaw(p.id); }}
            >
              <svg viewBox="0 0 56 56">
                <circle className="ring-track" cx="28" cy="28" r={RING_R} />
                <circle className="ring-fill" cx="28" cy="28" r={RING_R} strokeDasharray={RING_C.toFixed(1)} strokeDashoffset="0" style={{ animation: `ring-drain ${p.life}ms linear forwards` }} />
              </svg>
              <span className="paw-icon">{p.gold ? '✨' : '🐾'}</span>
            </div>
          ))}
          {pops.map(p => (
            <div key={'pop' + p.id} className="catch-pts" style={{ left: p.x, top: p.y, color: p.pts >= 30 ? '#FFD700' : 'var(--green)' }}>+{p.pts}</div>
          ))}

          <div className={'game-polu' + (mood ? ' ' + mood : '')}>{'  /\\ ~~~ /\\\n( '}{FACES[face]}{' )\n \\  ω  /\n[◇ ◇ ◇]'}</div>
          <div className={'game-speech' + (speech.show ? ' show' : '')}>{speech.text}</div>
        </div>
      </div>
    </section>
  );
}
