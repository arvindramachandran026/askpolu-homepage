import { drawCat } from './drawCat.js';

// World units are CSS pixels and seconds. Positions are DOCUMENT coordinates
// (viewport + scrollY), so platforms stay put while scrolling and the cat rides
// whatever it is standing on. The floor is the bottom edge of the viewport.
const G = 2400;
const MAX_FALL = 1600;
const WALK = 95;
const RUN = 260;
const ACCEL = 1600;
const STEP = 1 / 120;
const HALF_W = 13;
const MAX_RISE = 280;
const MAX_JUMP_VX = 560;
const LAND_MARGIN = 18;
const EDGE_SLACK = 6;
const THROW_MAX = 1400;

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createCat(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  };
  resize();

  const c = {
    x: W * 0.3, y: window.scrollY - 8, vx: 0, vy: 60, desiredVx: 0,
    grounded: false, ground: null,
    state: 'fall', stateT: 0, facing: 1, walkPhase: 0, t: 0,
    targetX: 0, chasing: false, jump: null, nextThink: 1.2, sitDur: 4, pawed: false,
    reactCd: 0, squashX: 1, squashY: 1, swing: 0, ignoreKey: null, ignoreT: 0,
  };
  const ptr = { x: W / 2, y: H / 2, lastMove: -1e9, pending: false };
  const drag = { active: false, offX: 0, offY: 0, samples: [], suppressClick: false, vx: 0 };
  let surfaces = [];
  let visible = true;

  // ---------- world ----------
  function readSurfaces() {
    const sy = window.scrollY;
    const list = [{ key: 'floor', el: null, top: sy + H, bottom: Infinity, l: -Infinity, r: Infinity }];
    for (const el of document.querySelectorAll('[data-cat-platform]')) {
      const fade = el.closest('.fade-in');
      if (fade && !fade.classList.contains('vis')) continue; // still invisible
      const r = el.getBoundingClientRect();
      if (r.width < 40 || r.height < 4 || r.bottom < -600 || r.top > H + 600) continue;
      list.push({ key: el, el, top: r.top + sy, bottom: r.bottom + sy, l: r.left, r: r.right });
    }
    return list;
  }
  const surface = key => surfaces.find(s => s.key === key);

  function setState(s, keepTimer) {
    c.state = s;
    if (!keepTimer) c.stateT = 0;
    c.pawed = false;
  }

  function restartClass(el, cls) {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    el.addEventListener('animationend', () => el.classList.remove(cls), { once: true });
  }

  // ---------- physics ----------
  function land(s) {
    const impact = c.vy;
    c.y = s.top; c.vy = 0;
    c.grounded = true; c.ground = s.key; c.jump = null;
    c.vx *= 0.3; c.desiredVx = 0;
    if (impact > 250 && s.el) restartClass(s.el, 'cat-landed');
    setState(impact > 500 ? 'land' : 'idle');
    c.nextThink = rand(0.4, 1.6);
  }

  function step(dt) {
    if (drag.active) return;
    if (c.grounded) {
      // Plant the feet hard when crouching or landing so the cat never slides through a turn.
      const brake = c.state === 'crouch' || c.state === 'land' ? 4 : 1;
      const dv = c.desiredVx - c.vx, max = ACCEL * brake * dt;
      c.vx += clamp(dv, -max, max);
    } else {
      c.vy = Math.min(c.vy + G * dt, MAX_FALL);
    }
    const prevY = c.y;
    c.x += c.vx * dt;
    c.y += c.vy * dt;

    if (c.x < HALF_W) { c.x = HALF_W; if (c.vx < 0) c.vx = c.grounded ? 0 : -c.vx * 0.3; }
    if (c.x > W - HALF_W) { c.x = W - HALF_W; if (c.vx > 0) c.vx = c.grounded ? 0 : -c.vx * 0.3; }

    if (c.grounded) {
      const s = surface(c.ground);
      const floor = surfaces[0];
      if (!s || c.x < s.l - EDGE_SLACK || c.x > s.r + EDGE_SLACK) {
        c.grounded = false; c.ground = null; c.vy = 0;
        setState('fall');
      } else if (s !== floor && s.top >= floor.top) {
        c.ground = 'floor'; c.y = floor.top; c.vy = 0; // perch sank below the screen edge: step onto the floor
      } else if (s !== floor && s.top - window.scrollY < -6) {
        dropIn(); // perch already jumped far off-screen (instant scroll)
      } else if (s !== floor && s.top - window.scrollY < 70) {
        // Perch is scrolling off the top: hop off and drop through it into view.
        c.grounded = false; c.ground = null; c.jump = null;
        c.ignoreKey = s.key; c.ignoreT = 0.5;
        c.vy = -160; c.vx = (c.x < W / 2 ? 1 : -1) * 70; c.facing = Math.sign(c.vx);
        setState('jump');
      } else {
        c.y = s.top; // carries the cat when its perch moves (scroll, hover lift, fade-in)
        c.vy = 0;
      }
    } else if (c.vy >= 0) {
      // One-way platforms: only land on a top edge crossed from above this step.
      let best = null;
      for (const s of surfaces) {
        if (c.x < s.l || c.x > s.r) continue;
        if (s.key === c.ignoreKey && c.ignoreT > 0) continue;
        const crossed = s.key === 'floor' ? c.y >= s.top : prevY <= s.top + 0.5 && c.y >= s.top;
        if (crossed && (!best || s.top < best.top)) best = s;
      }
      if (best) land(best);
    }
  }

  // ---------- jumping ----------
  // Ballistic solution from the cat's current spot to (tx, s.top) with `extra` px of clearance.
  function solveJump(s, tx, extra) {
    const rise = c.y - s.top;
    if (rise > MAX_RISE) return null;
    const apex = Math.max(rise, 0) + extra;
    const vy = -Math.sqrt(2 * G * apex);
    const tUp = -vy / G;
    const T = tUp + Math.sqrt(2 * (apex - rise) / G);
    const vx = (tx - c.x) / T;
    if (Math.abs(vx) > MAX_JUMP_VX) return null;
    // Jumping down/level from a ledge: we must clear our own ledge on the way down.
    const g = c.grounded && c.ground !== 'floor' ? surface(c.ground) : null;
    if (g && rise <= 0) {
      const xBack = c.x + vx * 2 * tUp;
      if (xBack >= g.l - 1 && xBack <= g.r + 1) return null;
    }
    return { vx, vy };
  }

  function planJump(s, preferX) {
    if (!s || s.key === c.ground) return false;
    const sy = window.scrollY;
    if (s.top < sy + 70) return false; // landing spot would be under the top edge
    const l = Math.max(s.l + LAND_MARGIN, HALF_W + 4), r = Math.min(s.r - LAND_MARGIN, W - HALF_W - 4);
    if (r < l) return false;
    const tx = clamp(preferX ?? c.x + rand(-90, 90), l, r);
    const extra = rand(30, 60);
    if (!solveJump(s, tx, extra)) return false;
    c.jump = { key: s.key, tx, extra };
    c.desiredVx = 0;
    setState('crouch');
    return true;
  }

  function launch() {
    const j = c.jump, s = j && surface(j.key);
    const v = s && solveJump(s, j.tx, j.extra);
    if (!v) { c.jump = null; setState('idle'); return; }
    c.vx = v.vx; c.vy = v.vy;
    c.grounded = false; c.ground = null;
    setState('jump');
  }

  function jumpCandidates() {
    const sy = window.scrollY;
    return surfaces.filter(s => {
      if (s.key === c.ground || s.key === 'floor') return false;
      if (s.top < sy + 80 || s.top > sy + H - 20) return false;
      const gap = c.x < s.l ? s.l - c.x : c.x > s.r ? c.x - s.r : 0;
      return gap < 380 && c.y - s.top < MAX_RISE;
    });
  }

  function walkTo(x, chasing) {
    c.targetX = clamp(x, HALF_W + 2, W - HALF_W - 2);
    c.chasing = chasing;
    if (Math.abs(c.targetX - c.x) < 6) return false;
    if (Math.abs(c.vx) < 40) c.facing = c.targetX > c.x ? 1 : -1;
    setState(Math.abs(c.targetX - c.x) > 220 ? 'run' : 'walk');
    return true;
  }

  function hopDown() {
    const g = surface(c.ground);
    if (!g || g.key === 'floor') return false;
    const side = c.x - g.l < g.r - c.x ? -1 : 1;
    const edge = side < 0 ? g.l : g.r;
    const tx = edge + side * rand(30, 90);
    const lower = surfaces
      .filter(s => s.key !== g.key && s.top > g.top + 20 && tx >= s.l && tx <= s.r)
      .sort((a, b) => a.top - b.top)[0];
    if (lower && planJump(lower, tx)) return true;
    return walkTo(edge + side * 20, false); // just step off the edge
  }

  function nearbyPokeables() {
    const sy = window.scrollY;
    const px = c.x + c.facing * 16, py = c.y - sy - 6;
    return [...document.querySelectorAll('button, .tag, .card-icon')].filter(el => {
      const r = el.getBoundingClientRect();
      const dx = Math.max(r.left - px, 0, px - r.right), dy = Math.max(r.top - py, 0, py - r.bottom);
      return Math.hypot(dx, dy) < 40;
    });
  }

  // Platform under the pointer (viewport coords), if any.
  function surfaceAtPointer() {
    const sy = window.scrollY, py = ptr.y + sy;
    return surfaces.find(s => s.el && ptr.x >= s.l && ptr.x <= s.r && py >= s.top - 50 && py <= s.bottom);
  }

  function reactToPointer() {
    if (!ptr.pending || c.reactCd > 0) return false;
    ptr.pending = false;
    c.reactCd = 0.25;
    const target = surfaceAtPointer();
    if (target && target.key !== c.ground && target.top < c.y - 20 && planJump(target, ptr.x)) return true;
    if (Math.abs(ptr.x - c.x) > 60) return walkTo(ptr.x, true);
    return false;
  }

  function decide() {
    const r = Math.random();
    const onLedge = c.ground && c.ground !== 'floor';
    if (r < 0.3) {
      const cands = jumpCandidates().sort(() => Math.random() - 0.5);
      for (const s of cands) if (planJump(s)) return;
    }
    if (onLedge && r < 0.45 && hopDown()) return;
    if (r < 0.65) {
      const g = surface(c.ground);
      const lo = g && g.key !== 'floor' ? g.l + 16 : 40, hi = g && g.key !== 'floor' ? g.r - 16 : W - 40;
      if (walkTo(rand(lo, hi), false)) return;
    }
    if (r < 0.78 && nearbyPokeables().length) { setState('paw'); return; }
    c.sitDur = rand(3, 7);
    setState('sit');
  }

  // ---------- behaviour ----------
  function think(dt) {
    c.t += dt; c.stateT += dt;
    c.reactCd = Math.max(0, c.reactCd - dt);
    c.ignoreT = Math.max(0, c.ignoreT - dt);
    if (drag.active) { pinToPointer(); return; }
    const sy = window.scrollY;
    const cursorNear = Math.hypot(ptr.x - c.x, ptr.y + sy - (c.y - 30)) < 150;

    switch (c.state) {
      case 'crouch':
        c.desiredVx = 0;
        if (Math.abs(c.vx) < 40 && c.jump && Math.abs(c.jump.tx - c.x) > 2) c.facing = c.jump.tx > c.x ? 1 : -1;
        if (c.stateT >= 0.13 && Math.abs(c.vx) < 40) launch();
        break;
      case 'land':
        c.desiredVx = 0;
        if (c.stateT >= 0.16) setState('idle');
        break;
      case 'idle':
        c.desiredVx = 0;
        if (c.grounded && c.stateT > 0.2 && reactToPointer()) break;
        if (c.grounded && c.stateT > c.nextThink) decide();
        break;
      case 'walk':
      case 'run': {
        if (!c.grounded) break;
        if (c.chasing && ptr.pending && c.reactCd <= 0) {
          const target = surfaceAtPointer();
          if (target && target.key !== c.ground && target.top < c.y - 20 && planJump(target, ptr.x)) { ptr.pending = false; break; }
          ptr.pending = false; c.reactCd = 0.15;
          c.targetX = clamp(ptr.x, HALF_W + 2, W - HALF_W - 2);
        }
        const dx = c.targetX - c.x;
        if (Math.abs(dx) < 6 || c.stateT > 8) {
          c.desiredVx = 0; setState('idle'); c.nextThink = rand(0.8, 2.2);
          break;
        }
        const want = dx > 0 ? 1 : -1;
        // Skid to a stop before turning around instead of moonwalking backwards.
        if (Math.abs(c.vx) < 40 || Math.sign(c.vx) === want) c.facing = want;
        const speed = c.state === 'run' ? RUN : WALK;
        c.desiredVx = want * Math.min(speed, Math.abs(dx) * 4 + 30);
        if (c.state === 'walk' && Math.abs(dx) > 260) setState('run', true);
        if (c.state === 'run' && Math.abs(dx) < 70) setState('walk', true);
        break;
      }
      case 'sit':
        c.desiredVx = 0;
        if (ptr.pending && cursorNear) { ptr.pending = false; setState('alert'); }
        else if (c.stateT > c.sitDur) Math.random() < 0.55 ? setState('sleep') : setState('idle');
        break;
      case 'sleep':
        c.desiredVx = 0;
        if ((ptr.pending && Math.hypot(ptr.x - c.x, ptr.y + sy - (c.y - 30)) < 110) || c.stateT > 30) {
          ptr.pending = false; setState('alert');
        } else ptr.pending = false; // ignore far-away movement while asleep
        break;
      case 'alert':
        c.desiredVx = 0;
        if (Math.abs(ptr.x - c.x) > 4) c.facing = ptr.x > c.x ? 1 : -1;
        if (c.stateT > 0.8) { setState('idle'); c.nextThink = rand(0.5, 1.5); }
        break;
      case 'paw':
        c.desiredVx = 0;
        if (!c.pawed && c.stateT > 0.25) { c.pawed = true; nearbyPokeables().forEach(el => restartClass(el, 'cat-wobble')); }
        if (c.stateT > 0.85) setState('idle');
        break;
      default: // 'fall', 'jump': physics decides when we land
        break;
    }
    if (c.grounded) c.walkPhase += Math.abs(c.vx) * dt * 0.11;
  }

  function keepOnScreen() {
    if (drag.active) return;
    if (!Number.isFinite(c.x + c.y + c.vx + c.vy)) { dropIn(); return; }
    const feet = c.y - window.scrollY;
    if (c.grounded ? feet < -6 : feet < -700) dropIn(); // perch scrolled away above: fall back in
    else if (feet - 60 > H + 40) popUp(); // perch scrolled away below: hop up from the bottom
  }
  function dropIn() {
    Object.assign(c, { x: clamp(c.x, 40, W - 40), y: window.scrollY - 8, vx: 0, vy: 60, grounded: false, ground: null, jump: null });
    setState('fall');
  }
  function popUp() {
    Object.assign(c, { x: clamp(c.x, 40, W - 40), y: window.scrollY + H + 40, vx: 0, vy: -720, grounded: false, ground: null, jump: null });
    setState('jump');
  }

  // ---------- rendering ----------
  function render(dt) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!visible) return;

    let sx = 1, sy = 1;
    if (c.state === 'crouch') { sx = 1.12; sy = 0.82; }
    else if (c.state === 'land') { const k = Math.min(1, c.stateT / 0.16); sx = 1.15 - 0.15 * k; sy = 0.8 + 0.2 * k; }
    else if (!c.grounded && !drag.active) { if (c.vy < -200) { sx = 0.9; sy = 1.12; } else if (c.vy > 400) { sx = 0.95; sy = 1.06; } }
    else if (drag.active) { sx = 0.94; sy = 1.08; }
    const k = Math.min(1, dt * 25);
    c.squashX += (sx - c.squashX) * k;
    c.squashY += (sy - c.squashY) * k;
    const swingTarget = drag.active ? clamp(-drag.vx / 2200, -0.45, 0.45) : 0;
    c.swing += (swingTarget - c.swing) * Math.min(1, dt * 10);

    const feet = c.y - window.scrollY;
    const fresh = performance.now() - ptr.lastMove < 4000;
    drawCat(ctx, c.x, feet, {
      state: c.state, t: c.t, facing: c.facing, walkPhase: c.walkPhase,
      squashX: c.squashX, squashY: c.squashY, swing: c.swing,
      grounded: c.grounded, lookX: fresh ? clamp((ptr.x - c.x) / 120, -1, 1) * c.facing : 0,
      lookY: fresh ? clamp((ptr.y - (feet - 38)) / 120, -1, 1) : 0,
    });
  }

  // ---------- input ----------
  const hits = (x, y, touch) => {
    if (!visible) return false;
    const pad = touch ? 10 : 2, feet = c.y - window.scrollY;
    return x >= c.x - 18 - pad && x <= c.x + 18 + pad && y >= feet - 64 - pad && y <= feet + 6 + pad;
  };

  // Keep a held cat under the pointer, also while the page scrolls underneath it.
  function pinToPointer() {
    c.x = clamp(ptr.x + drag.offX, HALF_W, W - HALF_W);
    c.y = Math.min(ptr.y + drag.offY, H) + window.scrollY;
  }
  function onPointerMove(e) {
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.lastMove = performance.now(); ptr.pending = true;
    if (!drag.active) return;
    if (e.pointerType === 'mouse' && e.buttons === 0) { onPointerUp(); return; } // button released outside the window
    const now = performance.now();
    pinToPointer();
    drag.samples.push({ x: e.clientX, y: e.clientY, t: now });
    while (drag.samples.length > 2 && now - drag.samples[0].t > 100) drag.samples.shift();
    const a = drag.samples[0], b = drag.samples[drag.samples.length - 1];
    drag.vx = b.t > a.t ? ((b.x - a.x) / (b.t - a.t)) * 1000 : 0;
  }
  function onPointerDown(e) {
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.lastMove = performance.now(); ptr.pending = true;
    if (!hits(e.clientX, e.clientY, e.pointerType !== 'mouse')) return;
    e.preventDefault(); e.stopPropagation();
    Object.assign(drag, { active: true, offX: c.x - e.clientX, offY: c.y - window.scrollY - e.clientY, samples: [{ x: e.clientX, y: e.clientY, t: performance.now() }], vx: 0 });
    c.grounded = false; c.ground = null; c.jump = null; c.vx = c.vy = 0;
    setState('drag');
  }
  function onPointerUp() {
    if (!drag.active) return;
    drag.active = false;
    drag.suppressClick = true;
    setTimeout(() => { drag.suppressClick = false; }, 400);
    const a = drag.samples[0], b = drag.samples[drag.samples.length - 1];
    const dt = (b.t - a.t) / 1000;
    let vx = 0, vy = 0;
    if (dt > 0.01 && performance.now() - b.t < 120) { vx = (b.x - a.x) / dt; vy = (b.y - a.y) / dt; }
    const sp = Math.hypot(vx, vy);
    if (sp > THROW_MAX) { vx *= THROW_MAX / sp; vy *= THROW_MAX / sp; }
    c.vx = vx; c.vy = vy;
    setState('fall');
  }
  function onClickCapture(e) {
    if (!drag.suppressClick) return;
    drag.suppressClick = false;
    e.preventDefault(); e.stopPropagation();
  }
  function onTouchStart(e) {
    const t = e.touches[0];
    if (t && hits(t.clientX, t.clientY, true)) e.preventDefault(); // stop the page scrolling while grabbing Polu
  }
  function onTouchMove(e) {
    const t = e.touches[0];
    if (t && !drag.active) { ptr.x = t.clientX; ptr.y = t.clientY; ptr.lastMove = performance.now(); ptr.pending = true; }
  }
  function onKey(e) {
    if (e.altKey && e.code === 'KeyC') {
      visible = !visible;
      canvas.classList.toggle('hidden', !visible);
    }
  }
  function onResize() {
    resize();
    c.x = clamp(c.x, HALF_W, W - HALF_W);
  }

  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerdown', onPointerDown, { capture: true });
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('click', onClickCapture, { capture: true });
  window.addEventListener('touchstart', onTouchStart, { capture: true, passive: false });
  window.addEventListener('touchmove', onTouchMove, { passive: true });
  window.addEventListener('keydown', onKey);
  window.addEventListener('resize', onResize);
  window.addEventListener('blur', onPointerUp);

  // ---------- loop ----------
  let raf = 0, last = performance.now(), acc = 0;
  function tick(dt) {
    surfaces = readSurfaces();
    think(dt);
    acc += dt;
    while (acc >= STEP) { step(STEP); acc -= STEP; }
    keepOnScreen();
    render(dt);
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    tick(dt);
  }
  raf = requestAnimationFrame(frame);

  // Debug handle: inspect state, or step the sim deterministically (e.g. in a throttled background tab).
  window.__poluCat = {
    cat: c,
    get surfaces() { return surfaces; },
    advance(frames, onFrame) { for (let i = 0; i < frames; i++) { tick(1 / 60); onFrame?.(i); } },
  };

  return function destroy() {
    cancelAnimationFrame(raf);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerdown', onPointerDown, { capture: true });
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    window.removeEventListener('click', onClickCapture, { capture: true });
    window.removeEventListener('touchstart', onTouchStart, { capture: true });
    window.removeEventListener('touchmove', onTouchMove);
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('blur', onPointerUp);
    delete window.__poluCat;
  };
}
