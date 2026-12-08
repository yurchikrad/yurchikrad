import * as THREE from 'three';

/** Overlapping-scale pattern, used as albedo modulation and bump. */
export function scaleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d')!;
  x.fillStyle = '#555';
  x.fillRect(0, 0, 256, 256);
  const s = 32;
  for (let row = -1; row < 256 / (s / 2) + 1; row++) {
    for (let col = -1; col < 256 / s + 1; col++) {
      const cx = col * s + (row % 2 ? s / 2 : 0), cy = row * (s / 2);
      const g = x.createRadialGradient(cx, cy - s * 0.15, 2, cx, cy, s * 0.62);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.7, '#b8b8b8');
      g.addColorStop(1, '#3a3a3a');
      x.fillStyle = g;
      x.beginPath();
      x.arc(cx, cy, s * 0.6, 0, Math.PI);
      x.closePath();
      x.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 1.2);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Translucent fin with rays and a pale-gold edge. */
export function finTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#2bb3b8');
  g.addColorStop(0.6, '#5fd8d0');
  g.addColorStop(1, '#f0e0a0');
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 256);
  x.strokeStyle = 'rgba(255,255,255,0.55)';
  x.lineWidth = 2;
  for (let i = 0; i <= 24; i++) {
    x.beginPath();
    x.moveTo(128, 0);
    x.quadraticCurveTo(128 + (i - 12) * 6, 128, (i / 24) * 256, 256);
    x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
