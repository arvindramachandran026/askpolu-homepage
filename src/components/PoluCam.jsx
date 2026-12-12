import { useEffect, useState } from 'react';

const REPO = 'arvindramachandran026/askpolu-homepage';

function poluStatus() {
  const h = new Date().getHours();
  if (h < 5) return 'in a very deep nap 🌙';
  if (h < 7) return 'slowly waking up ☕';
  if (h < 10) return 'grudgingly conscious 👁️';
  if (h < 12) return 'judging everyone 😐';
  if (h < 14) return 'post-lunch nap mode 😴';
  if (h < 17) return 'peak loaf configuration 🍞';
  if (h < 19) return 'evening patrol 🐾';
  if (h < 21) return 'demanding dinner 🐱';
  return 'pre-sleep preparation 🌙';
}

function timeAgo(date) {
  const s = Math.floor((Date.now() - date.getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  return Math.floor(s / 86400) + 'd ago';
}

export default function PoluCam({ open, onClose }) {
  const [img, setImg] = useState({ status: 'loading', src: '' });
  const [taken, setTaken] = useState('—');

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setImg({ status: 'loading', src: '' });
    setTaken('—');
    const src = `https://raw.githubusercontent.com/${REPO}/master/polu-live.jpg?v=${Date.now()}`;
    fetch(`https://api.github.com/repos/${REPO}/commits?path=polu-live.jpg&per_page=1`)
      .then(r => r.json())
      .then(d => { const date = d[0]?.commit?.committer?.date; if (alive && date) setTaken('photo ' + timeAgo(new Date(date))); })
      .catch(() => {});
    const probe = new Image();
    probe.onload = () => alive && setImg({ status: 'ok', src });
    probe.onerror = () => alive && setImg({ status: 'error', src: '' });
    probe.src = src;
    return () => { alive = false; };
  }, [open]);

  useEffect(() => {
    const esc = e => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);

  return (
    <div className={'modal-overlay' + (open ? ' open' : '')} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cam-modal">
        <div className="cam-header">
          <span className="cam-title"><span className="rec-dot" />POLU CAM — LIVE</span>
          <button className="cam-close" onClick={onClose}>✕</button>
        </div>
        <div className="cam-body">
          <div className="cam-frame">
            <div className="vf-corner vf-tl" /><div className="vf-corner vf-tr" />
            <div className="vf-corner vf-bl" /><div className="vf-corner vf-br" />
            {img.status === 'ok' && <img src={img.src} alt="Polu live photo" />}
            {img.status === 'loading' && <div className="cam-loading"><span className="spin">🐾</span>loading polu...</div>}
            {img.status === 'error' && <div className="cam-loading"><span style={{ fontSize: '1.6rem' }}>😤</span>{'\npolu is unavailable\nfor comment right now'}</div>}
          </div>
          <div className="cam-status-bar">
            <span className="cam-status-text">POLU STATUS: {poluStatus()}</span>
            <span className="cam-time">{taken}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
