import { useEffect, useState } from 'react';
import Cursor from './components/Cursor.jsx';
import BgCanvas from './components/BgCanvas.jsx';
import SiteCat from './cat/SiteCat.jsx';
import PoluCam from './components/PoluCam.jsx';
import Hero from './components/Hero.jsx';
import ToyShelf from './components/ToyShelf.jsx';
import Apps from './components/Apps.jsx';

function useFadeIns() {
  useEffect(() => {
    const io = new IntersectionObserver(
      es => es.forEach(e => { if (e.isIntersecting) e.target.classList.add('vis'); }),
      { threshold: 0.08 }
    );
    document.querySelectorAll('.fade-in').forEach(el => io.observe(el));
    const t = setTimeout(() => document.querySelectorAll('.hero .fade-in').forEach(el => el.classList.add('vis')), 80);
    return () => { io.disconnect(); clearTimeout(t); };
  }, []);
}

const scrollToToys = () => document.getElementById('toys')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

export default function App() {
  const [camOpen, setCamOpen] = useState(false);
  useFadeIns();

  return (
    <>
      <Cursor />
      <BgCanvas />
      <SiteCat />
      <PoluCam open={camOpen} onClose={() => setCamOpen(false)} />
      <main>
        <Hero onPlay={scrollToToys} onCam={() => setCamOpen(true)} />
        <ToyShelf />
        <Apps />
        <footer>
          <p>powered by <span className="hi">Polu</span> 🤍</p>
          <p>"currently dreaming about paw prints, probably"</p>
        </footer>
      </main>
    </>
  );
}
