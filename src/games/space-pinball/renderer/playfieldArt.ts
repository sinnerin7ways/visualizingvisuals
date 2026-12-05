import * as THREE from 'three';
import { TABLE_BOUNDS, WORMHOLE } from '../tableLayout';

/** Paints the crisp high-res sci-fi star-chart & circuit playfield texture. */
export function createPlayfieldArtTexture(): THREE.CanvasTexture {
  const W = 1024;
  const H = 1800;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  const deckW = TABLE_BOUNDS.right - TABLE_BOUNDS.left + 0.72;
  const deckH = TABLE_BOUNDS.bottom - TABLE_BOUNDS.top + 0.72;
  const toU = (tx: number): number => ((tx + deckW / 2) / deckW) * W;
  const toV = (ty: number): number => ((ty + deckH / 2) / deckH) * H;
  const scaleX = W / deckW;

  // Base dark obsidian gradient
  const bg = ctx.createRadialGradient(toU(-0.44), toV(-1.5), 40, toU(-0.44), toV(0), H * 0.65);
  bg.addColorStop(0, '#141824');
  bg.addColorStop(0.55, '#0e1018');
  bg.addColorStop(1, '#090b10');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle coordinate grid lines
  ctx.strokeStyle = 'rgba(130, 155, 195, 0.045)';
  ctx.lineWidth = 1.5;
  for (let gx = -4; gx <= 4; gx += 1) {
    const u = toU(gx);
    ctx.beginPath();
    ctx.moveTo(u, 0);
    ctx.lineTo(u, H);
    ctx.stroke();
  }
  for (let gy = -8; gy <= 8; gy += 1) {
    const v = toV(gy);
    ctx.beginPath();
    ctx.moveTo(0, v);
    ctx.lineTo(W, v);
    ctx.stroke();
  }

  // Deep-space radial star-chart arcs centered around bumper cluster
  const cx = toU(TABLE_BOUNDS.playfieldCenterX);
  const cy = toV(-1.85);
  const radii = [1.45, 2.55, 3.65, 4.75];
  radii.forEach((r, idx) => {
    ctx.save();
    ctx.strokeStyle = idx % 2 === 0 ? 'rgba(75, 241, 172, 0.11)' : 'rgba(56, 232, 255, 0.08)';
    ctx.lineWidth = idx === 1 ? 2.5 : 1.5;
    if (idx === 2) ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.arc(cx, cy, r * scaleX, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  });

  // Diagonal constellation/circuit traces linking Wormhole -> Bumpers -> Flippers
  const traces: [number, number][][] = [
    [[-3.35, -3.45], [-1.72, -2.75], [-0.42, -0.95], [0.8, -2.65]],
    [[-3.8, 0.7], [-2.5, 0.7], [-1.8, 1.8], [-0.44, 1.8]],
    [[2.5, -1.2], [1.6, 0.6], [1.6, 2.3], [0.8, 3.1]],
  ];
  ctx.strokeStyle = 'rgba(180, 92, 255, 0.14)';
  ctx.lineWidth = 2;
  for (const path of traces) {
    ctx.beginPath();
    path.forEach(([px, py], i) => {
      if (i === 0) ctx.moveTo(toU(px), toV(py));
      else ctx.lineTo(toU(px), toV(py));
    });
    ctx.stroke();
    for (const [px, py] of path) {
      ctx.fillStyle = 'rgba(56, 232, 255, 0.25)';
      ctx.beginPath();
      ctx.arc(toU(px), toV(py), 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Center table emblem ("EVENT HORIZON") between bumpers and multiplier arc
  ctx.save();
  ctx.translate(cx, toV(1.9));
  ctx.strokeStyle = 'rgba(75, 241, 172, 0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 118, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(180, 92, 255, 0.15)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 155, 42, -0.22, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(207, 211, 220, 0.22)';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('EVENT', 0, -14);
  ctx.fillStyle = 'rgba(75, 241, 172, 0.28)';
  ctx.font = '800 26px system-ui, -apple-system, sans-serif';
  ctx.fillText('HORIZON', 0, 15);
  ctx.restore();

  // Multiplier pip labels (2X, 3X, 4X, 5X)
  ctx.font = '700 17px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(207, 211, 220, 0.34)';
  const labels = ['2×', '3×', '4×', '5×'];
  for (let i = 0; i < 4; i++) {
    const ox = TABLE_BOUNDS.playfieldCenterX + (i - 1.5) * 0.56;
    const oz = 3.55 + Math.abs(i - 1.5) * 0.16 + 0.42;
    ctx.fillText(labels[i], toU(ox), toV(oz));
  }

  // Subtle zone decals
  ctx.font = '700 15px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = 'rgba(180, 92, 255, 0.32)';
  ctx.fillText('WORMHOLE', toU(WORMHOLE.x + 0.15), toV(WORMHOLE.y + 0.88));

  ctx.fillStyle = 'rgba(75, 241, 172, 0.28)';
  ctx.fillText('WARP SHIELD', cx, toV(7.72));

  // Shooter lane calibration ticks
  ctx.strokeStyle = 'rgba(75, 241, 172, 0.22)';
  ctx.lineWidth = 2;
  for (let y = 5.2; y <= 8.2; y += 0.35) {
    const v = toV(y);
    ctx.beginPath();
    ctx.moveTo(toU(3.85), v);
    ctx.lineTo(toU(4.02), v);
    ctx.moveTo(toU(4.3), v);
    ctx.lineTo(toU(4.47), v);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}
