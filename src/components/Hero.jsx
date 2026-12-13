import { useEffect, useRef, useState } from 'react';

const LINES = [
  'Polu is napping. The server is not. 😴',
  'Currently wearing pearls. Currently ignoring you. 👑',
  'Floor is for napping. Server is for running. ✨',
  'Polu saw you. Polu chose not to react. 🤍',
  'Fur: white. Eyes: amber. Opinion of you: pending. 🐾',
  'Vibes: regal. Mood: chaotic. Status: napping. 🌙',
];
const QUIPS = ['😴 i was napping.', '👑 i am royalty.', '🤍 do not touch the floof.', '😹 fine. ONE pet.', '🙄 i have places to be.', '✨ yes i look this good.', '😤 unacceptable.', '🌙 this is MY server.'];

function Typewriter() {
  const [text, setText] = useState('');
  useEffect(() => {
    let li = 0, ci = 0, del = false, t;
    const step = () => {
      const line = LINES[li];
      if (!del) {
        ci++;
        setText(line.slice(0, ci));
        if (ci === line.length) { del = true; t = setTimeout(step, 2800); return; }
      } else {
        ci--;
        setText(line.slice(0, ci));
        if (ci === 0) { del = false; li = (li + 1) % LINES.length; }
      }
      t = setTimeout(step, del ? 26 : 52);
    };
    t = setTimeout(step, 1400);
    return () => clearTimeout(t);
  }, []);
  return <p className="tagline fade-in d4">{text}<span className="tb" /></p>;
}

function AsciiCat() {
  const [closed, setClosed] = useState(false);
  const [reaction, setReaction] = useState({ n: 0, text: '' });
  const qi = useRef(0);

  useEffect(() => {
    let t1, t2;
    const blink = () => {
      setClosed(true);
      t2 = setTimeout(() => setClosed(false), 140);
      t1 = setTimeout(blink, 1800 + Math.random() * 3800);
    };
    t1 = setTimeout(blink, 2000);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, []);

  const react = () => setReaction(r => ({ n: r.n + 1, text: QUIPS[qi.current++ % QUIPS.length] }));

  return (
    <div className="cat-wrap fade-in d3" onClick={react}>
      <div key={reaction.n} className={'cat-reaction' + (reaction.n ? ' show' : '')}>{reaction.text}</div>
      <div className="cat">{'   /\\ ~~~~~ /\\\n  ( '}<span className="amber-eye">{closed ? '—   —' : '◕   ◕'}</span>{' )\n   \\   '}<span style={{ color: '#FFB0C8' }}>ω</span>{'   /\n  '}<span className="floof">~~~~~~~~~~~</span>{'\n  '}<span className="bandana">[ ◇ ◇ ◇ ◇ ◇ ]</span></div>
    </div>
  );
}

export default function Hero({ onPlay, onCam }) {
  return (
    <section className="hero">
      <div className="status-pill fade-in d1"><span className="dot" />🌙 polu is napping &nbsp;·&nbsp; server is running</div>
      <div className="domain fade-in d2" data-cat-platform>
        <span className="ask">ask</span><span className="polu-part">polu</span><span className="tld">.com</span>
      </div>
      <AsciiCat />
      <Typewriter />
      <div className="hero-ctas fade-in d5">
        <button className="btn-neon btn-game" data-cat-platform onClick={onPlay}>🧶 Play with Polu</button>
        <button className="btn-neon btn-cam" data-cat-platform onClick={onCam}>📸 Spy on Polu</button>
      </div>
      <div className="scroll-hint fade-in d6"><span>scroll</span><span>↓</span></div>
    </section>
  );
}
