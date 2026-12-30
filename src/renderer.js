import { faces, PALETTE, shade } from './palette.js';

// Projection isométrique oblique façon Crossy Road :
// +x va à droite et légèrement vers le bas, +y va en haut et à droite,
// +z est la hauteur verticale des blocs voxel.
const BASE = { dx: 46, dy: 8, sx: 11, h: 30, z: 18 };

function hash2(x, y) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export class CanvasRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.resize();
  }

  resize() {
    const width = this.canvas.clientWidth || 760;
    const height = this.canvas.clientHeight || 720;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.viewW = width;
    this.viewH = height;
    const s = Math.max(0.58, Math.min(1.45, Math.min(width / 760, height / 720)));
    this.dx = BASE.dx * s;
    this.dy = BASE.dy * s;
    this.sx = BASE.sx * s;
    this.h = BASE.h * s;
    this.z = BASE.z * s;
    this.scale = s;
  }

  project(x, y, z = 0) {
    return [
      this.ox + x * this.dx + y * this.sx,
      this.oy + x * this.dy - y * this.h - z * this.z,
    ];
  }

  poly(points, fill, alpha = 1) {
    const ctx = this.ctx;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  quad(x0, y0, z0, x1, y1, z1, fill, alpha = 1) {
    this.poly(
      [
        this.project(x0, y0, z0),
        this.project(x1, y0, z1),
        this.project(x1, y1, z1),
        this.project(x0, y1, z0),
      ],
      fill,
      alpha,
    );
  }

  // Bloc 3D : faces droite, avant et dessus (les trois visibles).
  box(x0, y0, z0, x1, y1, z1, colorOrFaces, alpha = 1) {
    const c = typeof colorOrFaces === 'string' ? faces(colorOrFaces) : colorOrFaces;
    const p = (x, y, z) => this.project(x, y, z);
    this.poly([p(x1, y0, z1), p(x1, y1, z1), p(x1, y1, z0), p(x1, y0, z0)], c.right, alpha);
    this.poly([p(x0, y0, z1), p(x1, y0, z1), p(x1, y0, z0), p(x0, y0, z0)], c.front, alpha);
    this.poly([p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1)], c.top, alpha);
  }

  shadow(x0, y0, x1, y1, alpha = 0.28, z = 0.015) {
    this.quad(x0, y0, z, x1, y1, z, '#0d2028', alpha);
  }

  render(game, alpha = 0, extra = {}) {
    const ctx = this.ctx;
    const a = Math.max(0, Math.min(1, alpha));
    const t = game.ticks + a;

    ctx.clearRect(0, 0, this.viewW, this.viewH);

    // Fond dégradé (ciel / eau lointaine)
    const bg = ctx.createLinearGradient(0, 0, 0, this.viewH);
    bg.addColorStop(0, '#2b6a82');
    bg.addColorStop(0.4, '#23576b');
    bg.addColorStop(1, '#173842');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    const px = game.prevPlayer.x + (game.player.x - game.prevPlayer.x) * a + 0.5;
    const py = game.prevPlayer.y + (game.player.y - game.prevPlayer.y) * a + 0.5;
    this.ox = this.viewW * 0.46 - px * this.dx - py * this.sx;
    this.oy = this.viewH * 0.60 - px * this.dy + py * this.h;

    const { bottom, top } = game.visibleRows();

    // Dessin de la ligne la plus lointaine à la plus proche (peintre)
    for (let y = top; y >= bottom; y--) {
      const lane = game.laneAt(y);
      if (!lane) continue;
      const xMin = Math.max(-14, Math.floor((-100 - this.ox - y * this.sx) / this.dx));
      const xMax = Math.min(game.cols + 12, Math.ceil((this.viewW + 100 - this.ox - y * this.sx) / this.dx));

      if (lane.type === 'grass') this.drawGrass(game, lane, y, t, xMin, xMax);
      else if (lane.type === 'road') this.drawRoad(game, lane, y, t, xMin, xMax);
      else if (lane.type === 'water') this.drawWater(game, lane, y, t, xMin, xMax);
      else if (lane.type === 'rail') this.drawRail(game, lane, y, t, xMin, xMax);
    }

    if (game.backPressure) this.drawChase(game, bottom, top, t);
    this.drawPlayer(game, a);
    this.drawVignette();

    if (extra.deathFlash > 0) {
      ctx.fillStyle = `rgba(232, 66, 58, ${Math.min(0.42, extra.deathFlash)})`;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }
  }

  drawStripEdge(xMin, xMax, y, depth, color) {
    const p = (x, z) => this.project(x, y, z);
    this.poly(
      [p(xMin, 0), p(xMax, 0), p(xMax, -depth), p(xMin, -depth)],
      color,
    );
  }

  drawGrass(game, lane, y, t, xMin, xMax) {
    this.drawStripEdge(xMin, xMax, y, 0.32, shade(PALETTE.grassEdge, -14));
    for (let x = xMin; x <= xMax; x++) {
      const even = (x + y) % 2 === 0;
      this.quad(x, y, 0, x + 1, y + 1, 0, even ? PALETTE.grassLight : PALETTE.grassDark);
      if (hash2(x * 3, y * 7) > 0.72) {
        const tx = x + 0.25 + hash2(x, y) * 0.5;
        const ty = y + 0.3 + hash2(y, x) * 0.4;
        this.box(tx, ty, 0, tx + 0.09, ty + 0.09, 0.14, PALETTE.grassTuft);
      }
    }

    for (const o of lane.obstacles) {
      this.drawObstacle(o.x, y, o.kind, o.variant);
    }
    // Décorations hors plateau pour prolonger le décor à l'infini
    for (let x = xMin; x <= xMax; x++) {
      if (x >= 0 && x < game.cols) continue;
      const h = hash2(x * 13 + 5, y * 29 + 3);
      if (h < 0.09) this.drawObstacle(x, y, h < 0.06 ? 'tree' : 'rock', Math.floor(hash2(x, y) * 3));
    }
  }

  drawObstacle(x, y, kind, variant) {
    if (kind === 'tree') {
      this.shadow(x + 0.1, y + 0.05, x + 0.92, y + 0.9, 0.24);
      this.box(x + 0.39, y + 0.39, 0, x + 0.61, y + 0.61, 0.44, PALETTE.treeTrunk);
      this.box(x + 0.14, y + 0.14, 0.40, x + 0.86, y + 0.86, 0.82, PALETTE.treeLeafDark);
      this.box(
        x + 0.2,
        y + 0.2,
        0.80,
        x + 0.8,
        y + 0.8,
        1.18 + variant * 0.06,
        variant === 1 ? PALETTE.treeLeafLight : PALETTE.treeLeafMid,
      );
    } else {
      this.shadow(x + 0.12, y + 0.1, x + 0.88, y + 0.9, 0.22);
      this.box(x + 0.18, y + 0.18, 0, x + 0.82, y + 0.82, 0.34 + variant * 0.05, PALETTE.rockDark);
      this.box(x + 0.24, y + 0.24, 0.32 + variant * 0.05, x + 0.72, y + 0.72, 0.48 + variant * 0.06, PALETTE.rockLight);
    }
  }

  drawRoad(game, lane, y, t, xMin, xMax) {
    this.drawStripEdge(xMin, xMax, y, 0.32, '#2b3030');
    for (let x = xMin; x <= xMax; x++) {
      this.quad(x, y, 0, x + 1, y + 1, 0, (x + y) % 2 === 0 ? PALETTE.roadBase : PALETTE.roadAlt);
    }

    // Lignes pointillées défilantes
    const period = lane.period;
    const phase = game.flowPhase(lane, t);
    for (let k = Math.floor((xMin - phase) / period) - 1; k <= Math.ceil((xMax - phase) / period) + 1; k++) {
      const x = k * period + phase;
      this.quad(x, y + 0.47, 0.012, x + 0.52, y + 0.53, 0.012, PALETTE.roadStripe);
    }

    // Trottoir / bordure en relief sur le bord haut de la voie
    this.box(xMin, y + 0.94, 0, xMax + 1, y + 1, 0.09, PALETTE.roadCurb);

    for (let k = Math.floor((xMin - phase) / period) - 1; k <= Math.ceil((xMax - phase) / period) + 1; k++) {
      this.drawCar(lane, k * period + phase, y);
    }
  }

  drawCar(lane, cx, y) {
    const len = lane.length * 0.92;
    const half = len / 2;
    const dir = lane.dir;
    const color = lane.style.color;
    const y0 = y + 0.18;
    const y1 = y + 0.82;

    this.shadow(cx - half + 0.05, y0 + 0.05, cx + half + 0.05, y1 + 0.05, 0.30);

    // Roues
    for (const wx of [cx - half * 0.62, cx + half * 0.62]) {
      for (const wy of [y0 - 0.02, y1 - 0.1]) {
        this.box(wx, wy, 0.02, wx + 0.16, wy + 0.12, 0.16, PALETTE.wheel);
      }
    }

    // Carrosserie
    this.box(cx - half, y0, 0.12, cx + half, y1, 0.46, color);

    if (lane.length > 1.2) {
      // Camion : cabine + benne
      const cabStart = dir > 0 ? cx + half - 0.48 : cx - half;
      const cabEnd = dir > 0 ? cx + half : cx - half + 0.48;
      const boxStart = dir > 0 ? cx - half : cx - half + 0.48;
      const boxEnd = dir > 0 ? cx + half - 0.48 : cx + half;
      this.box(boxStart + 0.02, y0 + 0.03, 0.46, boxEnd - 0.02, y1 - 0.03, 0.88, shade(color, -12));
      this.box(cabStart, y0 + 0.05, 0.46, cabEnd, y1 - 0.05, 0.78, faces(shade(color, 14)));
      this.box(
        dir > 0 ? cabEnd - 0.12 : cabStart + 0.02,
        y0 + 0.09,
        0.53,
        dir > 0 ? cabEnd - 0.02 : cabStart + 0.12,
        y1 - 0.09,
        0.70,
        PALETTE.windowGlass,
      );
    } else {
      // Voiture : habitacle + vitres
      const rx0 = cx - half * 0.62;
      const rx1 = cx + half * 0.62;
      this.box(rx0, y0 + 0.08, 0.46, rx1, y1 - 0.08, 0.76, faces(shade(color, 14)));
      this.box(rx0 + 0.05, y0 + 0.07, 0.53, rx1 - 0.05, y0 + 0.11, 0.68, PALETTE.windowGlass);
      this.box(rx1 - 0.02, y0 + 0.14, 0.53, rx1 + 0.01, y1 - 0.14, 0.68, PALETTE.windowGlass);
    }

    // Phares et feux arrière
    const frontX = dir > 0 ? cx + half - 0.06 : cx - half;
    const backX = dir > 0 ? cx - half : cx + half - 0.06;
    this.box(frontX, y0 + 0.06, 0.22, frontX + 0.07, y0 + 0.2, 0.33, PALETTE.headlight);
    this.box(frontX, y1 - 0.2, 0.22, frontX + 0.07, y1 - 0.06, 0.33, PALETTE.headlight);
    this.box(backX, y0 + 0.06, 0.22, backX + 0.07, y0 + 0.2, 0.33, PALETTE.taillight);
    this.box(backX, y1 - 0.2, 0.22, backX + 0.07, y1 - 0.06, 0.33, PALETTE.taillight);

    if (lane.style.name === 'taxi') {
      this.box(cx - 0.12, y + 0.38, 0.76, cx + 0.12, y + 0.62, 0.86, '#2d3135');
    } else if (lane.style.name === 'police') {
      this.box(cx - 0.14, y + 0.38, 0.76, cx - 0.01, y + 0.62, 0.86, '#3484f0');
      this.box(cx + 0.01, y + 0.38, 0.76, cx + 0.14, y + 0.62, 0.86, '#ef4444');
    }
  }

  drawWater(game, lane, y, t, xMin, xMax) {
    this.drawStripEdge(xMin, xMax, y, 0.32, '#2c86a4');
    for (let x = xMin; x <= xMax; x++) {
      this.quad(x, y, 0, x + 1, y + 1, 0, (x + y) % 2 === 0 ? PALETTE.waterBase : shade(PALETTE.waterBase, 6));
    }

    // Reflets qui glissent dans le sens du courant
    const period = 1.4;
    const drift = (((lane.dir * lane.speed * t) % period) + period) % period;
    for (let k = Math.floor((xMin - drift) / period) - 1; k <= Math.ceil((xMax - drift) / period) + 1; k++) {
      const wx = k * period + drift;
      for (let r = 0; r < 2; r++) {
        const wy = y + 0.18 + r * 0.42 + (k % 2) * 0.06;
        this.quad(wx, wy, 0.012, wx + 0.48, wy + 0.08, 0.012, PALETTE.waterLight, 0.55);
        this.quad(wx + 0.55, wy + 0.04, 0.012, wx + 0.78, wy + 0.1, 0.012, PALETTE.waterFoam, 0.4);
      }
    }

    const len = lane.length;
    const periodFlow = lane.period;
    const phase = game.flowPhase(lane, t);
    for (let k = Math.floor((xMin - phase) / periodFlow) - 1; k <= Math.ceil((xMax - phase) / periodFlow) + 1; k++) {
      this.drawLog(k * periodFlow + phase, y, len, lane.dir);
    }
  }

  drawLog(cx, y, len, dir = 1) {
    const half = len / 2;
    const y0 = y + 0.2;
    const y1 = y + 0.8;
    // Extrémité coupée (visible) à l'arrière du sens de défilement
    const capX = dir > 0 ? cx - half - 0.01 : cx + half - 0.08;
    this.shadow(cx - half + 0.06, y0 + 0.08, cx + half + 0.06, y1 + 0.08, 0.2);
    this.box(cx - half, y0, 0.02, cx + half, y1, 0.30, PALETTE.logBody);
    this.box(cx - half + 0.04, y0 + 0.06, 0.30, cx + half - 0.04, y1 - 0.06, 0.34, PALETTE.logTop);
    this.box(capX, y0 + 0.14, 0.08, capX + 0.09, y1 - 0.14, 0.28, PALETTE.logEnd);
    this.box(cx - half * 0.2, y0 + 0.12, 0.34, cx - half * 0.2 + 0.05, y1 - 0.12, 0.35, PALETTE.logLine);
    this.box(cx + half * 0.35, y0 + 0.12, 0.34, cx + half * 0.35 + 0.05, y1 - 0.12, 0.35, PALETTE.logLine);
  }

  drawRail(game, lane, y, t, xMin, xMax) {
    this.drawStripEdge(xMin, xMax, y, 0.32, '#4c4542');
    for (let x = xMin; x <= xMax; x++) {
      this.quad(x, y, 0, x + 1, y + 1, 0, (x + y) % 2 === 0 ? PALETTE.railBallast : shade(PALETTE.railBallast, 5));
    }

    // Traverses en bois
    for (let x = Math.floor(xMin / 0.55) * 0.55; x < xMax; x += 0.55) {
      this.box(x, y + 0.1, 0, x + 0.2, y + 0.9, 0.06, PALETTE.railTie);
    }
    // Deux rails d'acier
    this.box(xMin, y + 0.27, 0.06, xMax + 1, y + 0.33, 0.12, PALETTE.railMetal);
    this.box(xMin, y + 0.67, 0.06, xMax + 1, y + 0.73, 0.12, PALETTE.railMetal);

    // Feux de passage à niveau
    const warning = game.isWarning(lane, t);
    const blink = warning && Math.floor(t * 3) % 2 === 0;
    for (const sx of [-0.35, game.cols - 0.5]) {
      if (sx < xMin - 1 || sx > xMax + 1) continue;
      this.box(sx, y + 0.08, 0, sx + 0.1, y + 0.18, 1.0, PALETTE.railSignal);
      this.box(sx - 0.04, y + 0.02, 0.72, sx + 0.14, y + 0.24, 0.92, PALETTE.railSignal);
      const lamp = blink ? PALETTE.railWarning : '#6b3a35';
      this.box(sx - 0.02, y + 0.04, 0.75, sx + 0.12, y + 0.22, 0.89, lamp);
    }

    const head = game.trainHead(lane, t);
    if (head === null) return;
    const dir = lane.dir;
    const start = Math.min(head, head - dir * lane.trainLength);
    const end = Math.max(head, head - dir * lane.trainLength);
    const count = Math.ceil(end - start);
    for (let i = 0; i < count; i++) {
      const sx = start + i;
      if (sx + 1 < xMin || sx > xMax) continue;
      const isHead = dir > 0 ? i === count - 1 : i === 0;
      this.drawTrainCar(sx, y, isHead, dir);
    }
  }

  drawTrainCar(sx, y, isHead, dir) {
    const x0 = sx + 0.02;
    const x1 = sx + 0.98;
    const y0 = y + 0.12;
    const y1 = y + 0.88;
    this.shadow(x0, y0 + 0.04, x1, y1 + 0.04, 0.34);
    this.box(x0, y0, 0.14, x1, y1, 0.86, PALETTE.trainBody);
    this.box(x0 + 0.04, y0 + 0.05, 0.86, x1 - 0.04, y1 - 0.05, 0.94, PALETTE.trainRoof);
    this.box(x0 + 0.14, y0 - 0.01, 0.5, x0 + 0.42, y0 + 0.02, 0.7, PALETTE.trainWindow);
    this.box(x0 + 0.56, y0 - 0.01, 0.5, x0 + 0.84, y0 + 0.02, 0.7, PALETTE.trainWindow);
    this.box(x0, y0 + 0.2, 0.5, x1, y0 + 0.22, 0.7, PALETTE.trainWindow);
    if (isHead) {
      const lx = dir > 0 ? x1 - 0.08 : x0;
      this.box(lx, y0 + 0.2, 0.24, lx + 0.08, y0 + 0.36, 0.4, PALETTE.headlight);
      this.box(lx, y1 - 0.36, 0.24, lx + 0.08, y1 - 0.2, 0.4, PALETTE.headlight);
    }
  }

  drawChase(game, bottom, top, t) {
    const level = game.chaseY + game.chaseProgress;
    if (level < bottom - 2) return;
    const start = Math.max(bottom - 2, level - 4);
    for (let y = Math.floor(start); y <= Math.floor(level); y++) {
      if (y > level) continue;
      const strength = Math.max(0, 1 - (level - y) / 4.5);
      this.quad(-12, y, 0.02, game.cols + 10, y + 1, 0.02, PALETTE.danger, strength * 0.35);
    }
    const p0 = this.project(-12, level, 0.04);
    const p1 = this.project(game.cols + 10, level, 0.04);
    this.ctx.strokeStyle = PALETTE.danger;
    this.ctx.lineWidth = 3 * this.scale;
    this.ctx.beginPath();
    this.ctx.moveTo(p0[0], p0[1]);
    this.ctx.lineTo(p1[0], p1[1]);
    this.ctx.stroke();

    // Ombre de l'aigle qui fond sur le joueur
    const cx = game.player.x + 0.5 + Math.sin(t * 0.06) * 0.5;
    const cy = level + 0.6;
    this.shadow(cx - 1.4, cy - 0.3, cx + 1.4, cy + 0.5, 0.45);
    this.shadow(cx - 0.35, cy - 0.1, cx + 0.35, cy + 0.35, 0.55);
  }

  drawPlayer(game, a) {
    const px = game.prevPlayer.x + (game.player.x - game.prevPlayer.x) * a + 0.5;
    const py = game.prevPlayer.y + (game.player.y - game.prevPlayer.y) * a + 0.5;
    const hop = Math.sin(Math.min(1, a) * Math.PI);
    const lift = hop * 0.36;
    // Le poulet est visibly posé sur la bûche (hauteur du tronc = 0.34)
    const onLog = game.laneSupport(game.laneAt(game.player.y), game.player.x, game.ticks);
    const g = onLog ? 0.34 : 0;

    this.shadow(px - 0.28, py - 0.26, px + 0.28, py + 0.26, 0.32 - hop * 0.1, g + 0.015);

    // Pieds
    this.box(px - 0.18, py - 0.12, g, px - 0.05, py + 0.02, g + 0.08 + lift * 0.3, PALETTE.chickenBeak);
    this.box(px + 0.05, py - 0.12, g, px + 0.18, py + 0.02, g + 0.08 + lift * 0.3, PALETTE.chickenBeak);

    // Corps
    this.box(px - 0.26, py - 0.24, g + 0.08 + lift, px + 0.26, py + 0.24, g + 0.48 + lift, PALETTE.chickenBody);
    // Queue relevée à l'arrière
    this.box(px - 0.1, py - 0.34, g + 0.32 + lift, px + 0.1, py - 0.2, g + 0.52 + lift, PALETTE.chickenBody);
    // Tête (légèrement décalée vers l'avant-droite pour montrer le profil)
    this.box(px - 0.16, py + 0.06, g + 0.46 + lift, px + 0.18, py + 0.36, g + 0.76 + lift, PALETTE.chickenBody);
    // Crête rouge
    this.box(px - 0.08, py + 0.12, g + 0.76 + lift, px + 0.02, py + 0.3, g + 0.9 + lift, PALETTE.chickenComb);
    this.box(px + 0.03, py + 0.14, g + 0.76 + lift, px + 0.11, py + 0.3, g + 0.86 + lift, PALETTE.chickenComb);
    // Bec pointant vers l'avant-droite
    this.box(px + 0.16, py + 0.18, g + 0.54 + lift, px + 0.34, py + 0.3, g + 0.64 + lift, PALETTE.chickenBeak);
    // Œil sur la face droite
    this.box(px + 0.17, py + 0.2, g + 0.64 + lift, px + 0.19, py + 0.27, g + 0.71 + lift, PALETTE.chickenEye);
  }

  drawVignette() {
    const ctx = this.ctx;
    const grad = ctx.createRadialGradient(
      this.viewW * 0.5,
      this.viewH * 0.45,
      this.viewH * 0.25,
      this.viewW * 0.5,
      this.viewH * 0.5,
      Math.max(this.viewW, this.viewH) * 0.75,
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(6,16,22,0.35)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.viewW, this.viewH);
  }
}
