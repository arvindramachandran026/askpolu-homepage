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
const MAX_RISE_FAR = 650;
const MAX_JUMP_VX_FAR = 950;

const C_PINK = '#FF6BF0';
const C_AMBER = '#C8820A';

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
      const brake = c.state === 'crouch' || c.state === 'land' || c.state === 'eat' || c.state === 'paw' ? 4 : 1;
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
  // `far` relaxes the limits: Polu will make a heroic leap to reach a toy.
  function solveJump(s, tx, extra, far) {
    const rise = c.y - s.top;
    if (rise > (far ? MAX_RISE_FAR : MAX_RISE)) return null;
    const apex = Math.max(rise, 0) + extra;
    const vy = -Math.sqrt(2 * G * apex);
    const tUp = -vy / G;
    const T = tUp + Math.sqrt(2 * (apex - rise) / G);
    const vx = (tx - c.x) / T;
    if (Math.abs(vx) > (far ? MAX_JUMP_VX_FAR : MAX_JUMP_VX)) return null;
    // Jumping down/level from a ledge: we must clear our own ledge on the way down.
    const g = c.grounded && c.ground !== 'floor' ? surface(c.ground) : null;
    if (g && rise <= 0) {
      const xBack = c.x + vx * 2 * tUp;
      if (xBack >= g.l - 1 && xBack <= g.r + 1) return null;
    }
    return { vx, vy };
  }

  function planJump(s, preferX, far) {
    if (!s || s.key === c.ground) return false;
    const sy = window.scrollY;
    if (s.top < sy + 70) return false; // landing spot would be under the top edge
    const l = Math.max(s.l + LAND_MARGIN, HALF_W + 4), r = Math.min(s.r - LAND_MARGIN, W - HALF_W - 4);
    if (r < l) return false;
    const tx = clamp(preferX ?? c.x + rand(-90, 90), l, r);
    const extra = rand(30, 60);
    if (!solveJump(s, tx, extra, far)) return false;
    c.jump = { key: s.key, tx, extra, far };
    c.desiredVx = 0;
    setState('crouch');
    return true;
  }

  function launch() {
    const j = c.jump, s = j && surface(j.key);
    if (j && j.pounce) {
      // Pounce at the laser dot: up and back down onto the same floor.
      const vy = -Math.sqrt(2 * G * clamp(j.extra, 30, 320));
      c.vx = clamp((j.tx - c.x) / (2 * -vy / G), -700, 700); c.vy = vy;
      c.grounded = false; c.ground = null; c.pouncing = true; c.pounceBest = Infinity;
      setState('jump');
      return;
    }
    const v = s && solveJump(s, j.tx, j.extra, j.far);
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

  // ---------- toys (the "Play with Polu" section) ----------
  // Toy positions are document coordinates, kept inside the [data-toy-room] box.
  const toy = { kind: null, x: 0, y: 0, vx: 0, vy: 0, rot: 0, still: 0, ground: false, auto: 0, eaten: 0, msg: '', cd: 0 };
  let room = null;

  function readRoom() {
    const el = document.querySelector('[data-toy-room]'), fl = el && el.querySelector('[data-toy-floor]');
    if (!fl) return null;
    const r = el.getBoundingClientRect(), f = fl.getBoundingClientRect(), sy = window.scrollY;
    return { l: r.left, r: r.right, top: r.top + sy, floor: f.top + sy, key: fl };
  }

  function say(msg) {
    if (msg === toy.msg) return;
    toy.msg = msg;
    window.dispatchEvent(new CustomEvent('polu:status', { detail: { msg, eaten: toy.eaten } }));
  }

  function onToy(e) {
    const { kind, x, y } = e.detail || {};
    room = readRoom();
    if (!kind || !room) { toy.kind = null; say('toys away. polu returns to loafing.'); return; }
    const sy = window.scrollY, w = room.r - room.l;
    // No tap position (a shelf button): put the toy on the far side of the room from Polu.
    const px = x ?? (c.x < room.l + w / 2 ? room.r - w * 0.2 : room.l + w * 0.2);
    const py = y != null ? y + sy : kind === 'laser' ? room.floor - 120 : room.top + 30;
    Object.assign(toy, {
      kind, x: clamp(px, room.l + 12, room.r - 12), y: clamp(py, room.top + 12, room.floor - 12),
      vx: 0, vy: 0, still: 0, ground: false, auto: 0,
    });
    if (kind === 'yarn') { toy.vx = x != null ? (px > c.x ? 1 : -1) * 160 : (px > c.x ? -1 : 1) * 380; toy.vy = -150; }
    if (kind === 'laser') say('a red dot appeared. polu is very interested.');
  }

  function stepToy(dt) {
    if (!toy.kind || !room) return;
    toy.cd = Math.max(0, toy.cd - dt);
    if (toy.kind === 'laser') {
      const sy = window.scrollY, py = ptr.y + sy;
      const inRoom = ptr.x >= room.l && ptr.x <= room.r && py >= room.top && py <= room.floor && performance.now() - ptr.lastMove < 2500;
      let tx, ty;
      if (inRoom) { tx = ptr.x; ty = py; }
      else { // nobody's holding the pointer: the dot wanders, and now and then it stops
        toy.auto += dt;
        const w = room.r - room.l;
        tx = room.l + w / 2 + Math.sin(toy.auto * 0.6) * w * 0.36;
        ty = room.floor - 14 - Math.abs(Math.sin(toy.auto * 1.1)) * 150;
        if (Math.sin(toy.auto * 0.37) > 0.6) { tx = toy.x; ty = toy.y; }
      }
      ty = clamp(ty, room.top + 8, room.floor - 5);
      const ox = toy.x, oy = toy.y, k = Math.min(1, dt * 16);
      toy.x += (tx - toy.x) * k; toy.y += (ty - toy.y) * k;
      toy.still = Math.hypot(toy.x - ox, toy.y - oy) / dt < 40 ? toy.still + dt : 0;
      return;
    }
    const r = toy.kind === 'yarn' ? 11 : 7;
    toy.vy += G * dt; toy.x += toy.vx * dt; toy.y += toy.vy * dt;
    if (toy.y > room.floor - r) {
      toy.y = room.floor - r;
      toy.vy = Math.abs(toy.vy) > 140 ? -toy.vy * 0.45 : 0;
      toy.vx *= 1 - 2.4 * dt; // rolling friction
    }
    if (toy.y < room.top + r) { toy.y = room.top + r; toy.vy = Math.abs(toy.vy) * 0.5; }
    if (toy.x < room.l + r) { toy.x = room.l + r; toy.vx = Math.abs(toy.vx) * 0.7; }
    if (toy.x > room.r - r) { toy.x = room.r - r; toy.vx = -Math.abs(toy.vx) * 0.7; }
    toy.rot += toy.vx * dt / r;
    toy.ground = toy.vy === 0 && toy.y >= room.floor - r - 0.5;
  }

  // Walk/run toward x inside the room. Same skid-before-turn rule as the free walk.
  function moveToward(x, speed) {
    const tx = clamp(x, room.l + HALF_W + 6, room.r - HALF_W - 6), dx = tx - c.x;
    if (Math.abs(dx) < 6) {
      c.desiredVx = 0;
      if (c.state === 'walk' || c.state === 'run') setState('idle');
      return;
    }
    const want = dx > 0 ? 1 : -1;
    if (Math.abs(c.vx) < 40 || Math.sign(c.vx) === want) c.facing = want;
    c.desiredVx = want * Math.min(speed, Math.abs(dx) * 4 + 30);
    const st = speed >= RUN && Math.abs(dx) > 70 ? 'run' : 'walk';
    if (c.state !== st) setState(st, true);
  }

  // Returns true when the toy is in charge of this frame's behaviour.
  function play() {
    if (!toy.kind || !room) return false;
    const sy = window.scrollY;
    if (room.floor < sy + 80 || room.floor > sy + H - 10) return false; // room off-screen: normal cat life
    if (!c.grounded) return true; // airborne: physics decides
    if (c.state === 'crouch' || c.state === 'land') return false; // let the jump/landing play out

    if (c.ground !== room.key) {
      const s = surface(room.key), tx = toy.x;
      if (planJump(s, tx) || planJump(s, tx, true)) { say('polu heard a toy...'); return true; }
      Object.assign(c, { x: clamp(tx, room.l + 30, room.r - 30), y: sy - 8, vx: 0, vy: 60, grounded: false, ground: null, jump: null });
      setState('fall'); // too far to leap: drop in from the top, right above the room
      say('polu heard a toy...');
      return true;
    }

    const d = toy.x - c.x;
    if (c.pouncing) { // just landed from a pounce
      c.pouncing = false;
      toy.cd = 1.2; toy.still = 0; // wait for the dot to settle again before the next pounce
      say(c.pounceBest < 34 ? 'got it... wait, where did it go?' : 'missed. polu pretends that was on purpose.');
    }

    if (toy.kind === 'treat') {
      if (c.state === 'eat') {
        c.desiredVx = 0;
        if (c.stateT > 1.1) { toy.kind = null; toy.eaten++; toy.msg = ''; say('nom. drop another one?'); setState('happy'); }
        return true;
      }
      if (toy.ground && Math.abs(d) < 22) {
        if (Math.abs(c.vx) < 40) { c.desiredVx = 0; setState('eat'); say('polu found the treat...'); }
        else c.desiredVx = 0; // skid to a stop over the treat first
        return true;
      }
      moveToward(toy.x, RUN);
      say('treat spotted. polu is sprinting.');
      return true;
    }

    if (toy.kind === 'yarn') {
      if (c.state === 'paw') {
        c.desiredVx = 0;
        if (!c.pawed && c.stateT > 0.18) {
          c.pawed = true;
          if (Math.abs(toy.x - c.x) < 42 && toy.y > room.floor - 60) {
            toy.vx = c.facing * rand(320, 660); toy.vy = -rand(240, 600); toy.cd = 0.5;
            say('bap! the yarn goes flying.');
          }
        }
        if (c.stateT > 0.5) setState('idle');
        return true;
      }
      if (Math.abs(d) < 30 && toy.y > room.floor - 50 && toy.cd <= 0 && Math.abs(c.vx) < 60) {
        c.desiredVx = 0; c.facing = d >= 0 ? 1 : -1;
        setState('paw');
        return true;
      }
      moveToward(toy.x - Math.sign(d) * 16, Math.abs(d) > 200 ? RUN : 160);
      if (Math.abs(d) > 40) say('chasing the yarn ball.');
      return true;
    }

    // laser
    if (toy.still > 0.35 && Math.abs(d) < 300 && toy.cd <= 0 && Math.abs(c.vx) < 40) {
      // Aim so the front paws meet the dot at the top of the arc.
      c.jump = { pounce: true, tx: clamp(toy.x - Math.sign(d) * 14, room.l + 30, room.r - 30), extra: Math.max(30, room.floor - toy.y - 24) };
      c.desiredVx = 0; c.facing = d >= 0 ? 1 : -1;
      setState('crouch');
      say('locked on. butt wiggle...');
      return true;
    }
    if (Math.abs(d) > 40) { moveToward(toy.x - Math.sign(d) * 30, Math.abs(d) > 220 ? RUN : 130); say('stalking the red dot.'); }
    else { c.desiredVx = 0; if (c.state === 'walk' || c.state === 'run') setState('idle'); }
    return true;
  }

  // ---------- behaviour ----------
  function think(dt) {
    c.t += dt; c.stateT += dt;
    c.reactCd = Math.max(0, c.reactCd - dt);
    c.ignoreT = Math.max(0, c.ignoreT - dt);
    if (drag.active) { pinToPointer(); return; }
    const sy = window.scrollY;
    const cursorNear = Math.hypot(ptr.x - c.x, ptr.y + sy - (c.y - 30)) < 150;
    if (c.grounded) c.walkPhase += Math.abs(c.vx) * dt * 0.11;
    if (play()) return;

    switch (c.state) {
      case 'crouch': {
        c.desiredVx = 0;
        if (Math.abs(c.vx) < 40 && c.jump && Math.abs(c.jump.tx - c.x) > 2) c.facing = c.jump.tx > c.x ? 1 : -1;
        const wiggle = c.jump && c.jump.pounce ? 0.5 : 0.13; // a proper butt wiggle before a pounce
        if (c.stateT >= wiggle && Math.abs(c.vx) < 40) launch();
        break;
      }
      case 'eat':
      case 'happy':
        c.desiredVx = 0;
        if (c.stateT > 1.4) { setState('idle'); c.nextThink = rand(0.6, 1.6); }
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

    drawToy();
    const feet = c.y - window.scrollY;
    const fresh = performance.now() - ptr.lastMove < 4000;
    const seatedPose = c.state === 'eat' || c.state === 'happy';
    drawCat(ctx, c.x, feet, {
      state: seatedPose ? 'sit' : c.state, t: c.t, facing: c.facing, walkPhase: c.walkPhase,
      squashX: c.squashX, squashY: c.squashY, swing: c.swing,
      grounded: c.grounded, lookX: fresh ? clamp((ptr.x - c.x) / 120, -1, 1) * c.facing : 0,
      lookY: fresh ? clamp((ptr.y - (feet - 38)) / 120, -1, 1) : 0,
    });
    const bubble = { eat: 'nom nom', happy: '♥', paw: toy.kind === 'yarn' ? 'bap' : '' }[c.state]
      ?? (c.state === 'crouch' && c.jump && c.jump.pounce ? '!' : '');
    if (bubble) {
      ctx.font = '500 12px "DM Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = C_PINK;
      ctx.shadowColor = C_PINK; ctx.shadowBlur = 8;
      ctx.fillText(bubble, c.x + c.facing * 10, feet - 70);
      ctx.shadowBlur = 0;
    }
  }

  function drawToy() {
    if (!toy.kind) return;
    const x = toy.x, y = toy.y - window.scrollY;
    if (y < -20 || y > H + 20) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.lineWidth = 1.8; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (toy.kind === 'treat') {
      ctx.fillStyle = '#2A1C05'; ctx.strokeStyle = C_AMBER;
      ctx.shadowColor = C_AMBER; ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.moveTo(-10, 0); ctx.bezierCurveTo(-7, -6, 0, -7, 4, -2); ctx.lineTo(9, -5); ctx.lineTo(9, 5); ctx.lineTo(4, 2);
      ctx.bezierCurveTo(0, 7, -7, 6, -10, 0); ctx.closePath();
      ctx.fill(); ctx.stroke();
    } else if (toy.kind === 'yarn') {
      ctx.rotate(toy.rot);
      ctx.fillStyle = '#0A2A33'; ctx.strokeStyle = '#00E5FF';
      ctx.shadowColor = '#00E5FF'; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.shadowBlur = 0; ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-8, -4); ctx.quadraticCurveTo(0, -1, 3, 9);
      ctx.moveTo(-5, -9); ctx.quadraticCurveTo(1, -4, 9, -4);
      ctx.moveTo(-10, 3); ctx.quadraticCurveTo(-3, 3, -1, 10);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#FF3B5C';
      ctx.shadowColor = '#FF3B5C'; ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#FFD0D8'; ctx.shadowBlur = 0;
      ctx.beginPath(); ctx.arc(0, 0, 2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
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
  window.addEventListener('polu:toy', onToy);

  // ---------- loop ----------
  let raf = 0, last = performance.now(), acc = 0;
  function tick(dt) {
    surfaces = readSurfaces();
    room = toy.kind ? readRoom() : null;
    think(dt);
    acc += dt;
    while (acc >= STEP) {
      step(STEP); stepToy(STEP); acc -= STEP;
      // Closest the paws (front of the head) came to the dot during a pounce.
      if (c.pouncing && toy.kind) c.pounceBest = Math.min(c.pounceBest, Math.hypot(toy.x - (c.x + c.facing * 14), toy.y - (c.y - 30)));
    }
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
    toy,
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
    window.removeEventListener('polu:toy', onToy);
    delete window.__poluCat;
  };
}
