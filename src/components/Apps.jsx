const APPS = [
  {
    href: 'https://doctools.askpolu.com', icon: '🛠️', title: 'DocTools', url: 'doctools.askpolu.com', delay: 'd6',
    desc: 'Utility tools for documents, text & files. Convert, transform, and wrangle your data into submission — all in one place.',
    tags: ['tools', 'utilities'],
  },
  {
    href: 'https://reeltrips.askpolu.com', icon: '🎬', title: 'ReelTrips', url: 'reeltrips.askpolu.com', delay: 'd7',
    desc: "Turn Instagram reels into real trip itineraries. AI-powered travel planning from the places you've already saved.",
    tags: ['ai', 'travel', 'reels'],
  },
  {
    href: 'https://spliit.askpolu.com', icon: '🧾', title: 'Spliit', url: 'spliit.askpolu.com', delay: 'd8',
    desc: 'Split expenses with friends and family — no account needed. Multi-currency support with live exchange rates.',
    tags: ['finance', 'groups'],
  },
];

function spotlight(e) {
  const card = e.currentTarget, r = card.getBoundingClientRect();
  card.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100) + '%');
  card.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100) + '%');
}

export default function Apps() {
  return (
    <section className="apps">
      <div className="apps-label fade-in">
        <h2>Polu's Apps 🤍</h2>
        <p>// built by humans. approved by polu (after napping on the keyboard).</p>
      </div>
      <div className="cards">
        {APPS.map(a => (
          <a key={a.title} className={`card fade-in ${a.delay}`} href={a.href} target="_blank" rel="noopener" onMouseMove={spotlight} data-cat-platform>
            <span className="arrow-icon">↗</span>
            <span className="card-icon">{a.icon}</span>
            <div className="card-title">{a.title}</div>
            <div className="card-url">{a.url}</div>
            <p className="card-desc">{a.desc}</p>
            <div className="card-tags">{a.tags.map(t => <span key={t} className="tag">{t}</span>)}</div>
          </a>
        ))}
      </div>
    </section>
  );
}
