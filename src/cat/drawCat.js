const C = { cyan: '#00E5FF', pink: '#FF6BF0', purple: '#8B2FC9', amber: '#C8820A' };
const FILL = 'rgba(0,229,255,0.07)';

function line(ctx, x1, y1, x2, y2) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }

/**
 * Draws Polu with the feet at (x, y) in canvas pixels.
 * pose: { state, t, facing, walkPhase, squashX, squashY, lookX, lookY, grounded, swing }
 */
export function drawCat(ctx, x, y, pose) {
  const { state, t, facing, walkPhase, squashX, squashY, lookX, lookY, grounded, swing } = pose;
  const seated = state === 'sit' || state === 'sleep';
  const airborne = !grounded;

  // Ground shadow (unflipped, unscaled, only when touching something)
  if (grounded) {
    ctx.fillStyle = 'rgba(0,229,255,0.09)';
    ctx.beginPath(); ctx.ellipse(x, y, 15, 3.5, 0, 0, Math.PI * 2); ctx.fill();
  }

  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  if (swing) ctx.rotate(swing);
  ctx.scale(squashX * (facing < 0 ? -1 : 1), squashY);
  // Local art has its feet at +8 (standing) / +4 (seated); shift so feet sit exactly on y.
  ctx.translate(0, seated ? -4 : -8);

  // Tail
  ctx.strokeStyle = C.purple; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
  ctx.beginPath();
  if (seated) {
    ctx.moveTo(-8, -10); ctx.bezierCurveTo(-28, -4, -26, 10, -8, 4);
  } else if (airborne) {
    ctx.moveTo(-6, -8); ctx.bezierCurveTo(-20, -6, -30, -14, -36, -6);
  } else {
    const sw = Math.sin(t * 5.4) * 7;
    ctx.moveTo(-6, -6); ctx.bezierCurveTo(-22, -16 + sw, -20, -34 + sw, -4, -42 + sw * 0.5);
  }
  ctx.stroke();

  // Body + legs (bob only while moving)
  const moving = (state === 'walk' || state === 'run') && grounded;
  const bob = moving ? Math.sin(walkPhase * 2) * 1.6 : 0;
  ctx.save(); ctx.translate(0, bob);
  ctx.strokeStyle = C.cyan; ctx.fillStyle = FILL; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(-13, -24, 26, 22, [3, 3, 9, 9]); ctx.fill(); ctx.stroke();
  ctx.lineWidth = 2.5;
  if (seated) {
    ctx.beginPath(); ctx.moveTo(-9, -3); ctx.lineTo(-9, 4); ctx.lineTo(-4, 4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(9, -3); ctx.lineTo(9, 4); ctx.lineTo(4, 4); ctx.stroke();
  } else if (state === 'drag') {
    line(ctx, -8, -4, -9, 12); line(ctx, 8, -4, 9, 12);
    line(ctx, -11, -2, -12, 11); line(ctx, 11, -2, 12, 11);
  } else if (airborne) {
    line(ctx, -8, -4, -16, 6); line(ctx, 8, -4, 16, 4);
    line(ctx, -11, -2, -6, 9); line(ctx, 11, -2, 7, 9);
  } else if (state === 'paw') {
    const lift = Math.max(0, Math.sin(t * 14)) * 7;
    line(ctx, -6, -4, -6, 8); line(ctx, -11, -2, -11, 8); line(ctx, 11, -2, 11, 8);
    line(ctx, 6, -4, 12, 6 - lift);
  } else if (moving) {
    const a = Math.sin(walkPhase) * 8, b = -a;
    line(ctx, -6, -4, -6 + a * 0.4, 8); line(ctx, 6, -4, 6 + b * 0.4, 8);
    line(ctx, -11, -2, -11 + b * 0.5, 8); line(ctx, 11, -2, 11 + a * 0.5, 8);
  } else {
    line(ctx, -6, -4, -6, 8); line(ctx, 6, -4, 6, 8);
    line(ctx, -11, -2, -11, 8); line(ctx, 11, -2, 11, 8);
  }
  ctx.restore();

  // Head
  const hy = -36 + bob;
  ctx.strokeStyle = C.cyan; ctx.fillStyle = FILL; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(0, hy, 13, 12, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  // Ears: perk up when running / airborne / alert
  const eh = state === 'run' || airborne || state === 'alert' ? 10 : seated ? 7 : 8;
  ctx.fillStyle = 'rgba(255,107,240,0.15)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(-13, hy - 2); ctx.lineTo(-9, hy - eh - 7); ctx.lineTo(-2, hy - 2); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(2, hy - 2); ctx.lineTo(9, hy - eh - 7); ctx.lineTo(13, hy - 2); ctx.closePath(); ctx.fill(); ctx.stroke();

  // Eyes
  const ey = hy - 2;
  const blink = state !== 'sleep' && (t % 4.1) < 0.12;
  if (state === 'sleep' || blink) {
    ctx.strokeStyle = C.amber; ctx.lineWidth = 1.8;
    if (state === 'sleep') {
      ctx.beginPath(); ctx.arc(-5, ey, 3.5, Math.PI, 0); ctx.stroke();
      ctx.beginPath(); ctx.arc(5, ey, 3.5, Math.PI, 0); ctx.stroke();
    } else {
      line(ctx, -8, ey, -2, ey); line(ctx, 2, ey, 8, ey);
    }
  } else {
    ctx.shadowColor = C.amber; ctx.shadowBlur = 7; ctx.fillStyle = C.amber;
    ctx.beginPath(); ctx.ellipse(-5, ey, 3.8, 4.3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(5, ey, 3.8, 4.3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    const pw = airborne || state === 'alert' ? 2.6 : 1.6;
    // lookX is already in facing space (positive = forward)
    const px = lookX * 1.4, py = lookY * 1.4;
    ctx.fillStyle = '#1A0800';
    ctx.beginPath(); ctx.ellipse(-5 + px, ey + py, pw, pw * 1.3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(5 + px, ey + py, pw, pw * 1.3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.arc(-4 + px, ey - 1.5 + py, 1.1, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(6 + px, ey - 1.5 + py, 1.1, 0, Math.PI * 2); ctx.fill();
  }

  // Nose + whiskers
  ctx.shadowColor = C.pink; ctx.shadowBlur = 5; ctx.fillStyle = C.pink;
  ctx.beginPath(); ctx.moveTo(0, ey + 5); ctx.lineTo(-2.5, ey + 3); ctx.lineTo(2.5, ey + 3); ctx.closePath(); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(232,232,255,0.3)'; ctx.lineWidth = 0.8;
  line(ctx, 4, ey + 4, 20, ey + 2); line(ctx, 4, ey + 5, 20, ey + 7);
  line(ctx, -4, ey + 4, -20, ey + 2); line(ctx, -4, ey + 5, -20, ey + 7);

  ctx.restore();

  // Zzz (screen space, never flipped)
  if (state === 'sleep') {
    const zx = facing > 0 ? x + 20 : x - 26;
    ctx.fillStyle = C.cyan;
    ctx.globalAlpha = 0.5 + 0.4 * Math.sin(t * 1.8);
    ctx.font = 'bold 12px "DM Mono",monospace'; ctx.fillText('z', zx, y - 54);
    ctx.globalAlpha = 0.3 + 0.3 * Math.sin(t * 1.2 + 1);
    ctx.font = 'bold 9px "DM Mono",monospace'; ctx.fillText('z', zx + (facing > 0 ? 9 : -9), y - 66);
    ctx.globalAlpha = 1;
  }
}
