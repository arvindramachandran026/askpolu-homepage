import { useEffect, useRef, useState } from 'react';

// The toys themselves live in the cat sim (src/cat/catSim.js): this section only
// sends it 'polu:toy' events and shows the 'polu:status' lines it sends back.
const TOYS = [
  {
    id: 'treat', name: 'Treat', hint: 'drops where you tap',
    icon: <svg viewBox="0 0 30 30" stroke="#C8820A"><path d="M5 15c4-6 12-7 17-2l4-4v12l-4-4c-5 5-13 4-17-2z" /><circle cx="10" cy="14" r="1" fill="#C8820A" /></svg>,
  },
  {
    id: 'yarn', name: 'Yarn ball', hint: 'polu bats it around',
    icon: <svg viewBox="0 0 30 30" stroke="#00E5FF"><circle cx="14" cy="15" r="10" /><path d="M6 10c6 2 12 8 14 14M9 6c4 4 10 6 15 6M5 18c5-1 10 1 13 6M24 15c3 1 4 4 3 7" /></svg>,
  },
  {
    id: 'laser', name: 'Laser pointer', hint: 'follows your pointer',
    icon: <svg viewBox="0 0 30 30" stroke="#FF6BF0"><rect x="3" y="11" width="14" height="8" rx="3" /><path d="M17 15h4" /><circle cx="25" cy="15" r="2.5" fill="#FF3B5C" stroke="#FF3B5C" /></svg>,
  },
];

const send = (kind, x, y) => window.dispatchEvent(new CustomEvent('polu:toy', { detail: { kind, x, y } }));

export default function ToyShelf() {
  const [toy, setToy] = useState(null);
  const [status, setStatus] = useState({ msg: 'polu is loafing. pick a toy.', eaten: 0 });

  useEffect(() => {
    const on = e => setStatus(e.detail);
    window.addEventListener('polu:status', on);
    return () => { window.removeEventListener('polu:status', on); send(null); };
  }, []);

  // The ref holds the live choice, so quick successive clicks never read a stale render.
  const current = useRef(null);
  const choose = next => { current.current = next; setToy(next); };

  const pick = id => {
    const next = current.current === id && id !== 'treat' ? null : id; // treat button always drops another treat
    choose(next);
    send(next);
  };
  const putAway = () => { choose(null); send(null); };
  const onRoomDown = e => {
    const kind = current.current || 'treat';
    choose(kind);
    send(kind, e.clientX, e.clientY);
  };

  return (
    <section className="toy-section" id="toys">
      <div className="section-title fade-in">
        <h2>🧶 Play with <span className="hi">Polu</span></h2>
        <p>// pick a toy, then tap in the room. polu does the rest.</p>
      </div>
      <div className="toy-shelf fade-in">
        {TOYS.map(t => (
          <button key={t.id} type="button" className={'toy-btn toy-' + t.id + (toy === t.id ? ' on' : '')} aria-pressed={toy === t.id} onClick={() => pick(t.id)}>
            <span className="toy-icon" aria-hidden="true">{t.icon}</span>
            <span className="toy-text"><span className="toy-name">{t.name}</span><span className="toy-hint">{t.hint}</span></span>
          </button>
        ))}
        <button type="button" className="toy-btn toy-away" onClick={putAway}>put toys away</button>
      </div>
      {/* .fade-in sits on a wrapper React never re-classes: changing className would drop the .vis the observer added. */}
      <div className="fade-in">
        <div className={'toy-room' + (toy === 'laser' ? ' laser' : '')} data-toy-room onPointerDown={onRoomDown}>
          <div className="toy-floor" data-cat-platform data-toy-floor>
            <span className="toy-msg"><span className="toy-who">polu ▸</span> {status.msg}</span>
            <span className="toy-count">treats eaten: {status.eaten}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
