import * as THREE from 'three';
import type { EnemyStatus } from './status-effects.ts';

/** Original, reusable high-contrast icons; sprites stay readable at the fixed isometric angle. */
export function makeStatusIconMaterial(status: EnemyStatus) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const color = { slowed: '#6ed4df', burning: '#ffac50', frozen: '#dcf4ff' }[status];
  ctx.fillStyle = '#263d40';
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(32, 32, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.lineJoin = ctx.lineCap = 'round';
  if (status === 'slowed') {
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(20, 16);
    ctx.lineTo(44, 16);
    ctx.lineTo(20, 48);
    ctx.lineTo(44, 48);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(20, 48);
    ctx.lineTo(44, 16);
    ctx.stroke();
  } else if (status === 'burning') {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(33, 12);
    ctx.bezierCurveTo(45, 28, 52, 35, 43, 47);
    ctx.bezierCurveTo(34, 58, 15, 50, 17, 37);
    ctx.bezierCurveTo(17, 29, 25, 26, 25, 21);
    ctx.lineTo(29, 31);
    ctx.bezierCurveTo(35, 25, 34, 19, 33, 12);
    ctx.fill();
    ctx.fillStyle = '#fff1bb';
    ctx.beginPath();
    ctx.moveTo(32, 32);
    ctx.quadraticCurveTo(43, 49, 32, 49);
    ctx.quadraticCurveTo(23, 47, 32, 32);
    ctx.fill();
  } else {
    ctx.lineWidth = 4;
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.translate(32, 32);
      ctx.rotate((i * Math.PI) / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -19);
      ctx.moveTo(-6, -12);
      ctx.lineTo(0, -7);
      ctx.lineTo(6, -12);
      ctx.stroke();
      ctx.restore();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
}
