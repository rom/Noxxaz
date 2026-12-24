// Drawing the game: sky and stars, the floating fortress floor, every
// object in depth order, force fields, particles and the overlays that
// help to judge altitude (shadow, altitude post, aim line, lock brackets).

import { t } from './i18n.js';
import { View, depthSort } from './iso.js';
import { drawMesh, rgb, shade, mix, LIGHT, AMBIENT, DIFFUSE } from './mesh.js';
import * as M from './models.js';
import { W, ZMAX, floorAt } from './world.js';
import { hash2, rng } from './rng.js';

const TAU = Math.PI * 2;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.view = new View();
    this.fx = new FX();
    this.quality = 'auto';
    this.dprCap = 2;
    this.frameMs = 16;
    this.shake = 0;
    this.flash = 0;
    this.flashColor = '#fff';
    this.opts = { aimLine: true, altPost: true, spaceGrid: true, shake: true };
    this.pool = [];
    this.stamp = 0;
    this.glowCache = new Map();
    this.time = 0;
    this.hudTop = 0;
    this.bottomPad = 0;
  }

  setQuality(q) {
    this.quality = q;
    this.dprCap = q === 'low' ? 1 : q === 'medium' ? 1.5 : 2;
    this.resize();
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    const w = Math.max(1, r.width);
    const h = Math.max(1, r.height);
    const dpr = Math.min(window.devicePixelRatio || 1, this.dprCap);
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.view.resize(w, h, this.hudTop, this.bottomPad);
    this.bg = null;
    this.stars = null;
  }

  // setPalette sets the colours for a world (pal) and the ship colour.
  setPalette(pal, ship) {
    this.pal = pal;
    this.shipCol = ship;
    const c = (x) => rgb(x);
    this.colors = {
      hull: c(ship.hull), hull2: c(ship.hull2), glass: mix(c(ship.laser), [20, 30, 60], 0.55), engine: c(ship.laser),
      metal: c(pal.metal), dark: c(pal.dark), enemy: c(pal.enemy), enemy2: c(pal.enemy2), accent: c(pal.accent),
      glow: c(pal.glow), field: c(pal.field), tank: [232, 234, 240], tank2: mix(c(pal.accent), [230, 230, 235], 0.6), hole: [8, 9, 12],
      dish: [214, 222, 232], rock: mix(c(pal.dark), [120, 108, 96], 0.6), rock2: mix(c(pal.metal), [150, 130, 110], 0.5),
      bmain: mix(c(pal.wall), c(pal.enemy), 0.35), bmetal: c(pal.metal), wall: c(pal.wall), wallTop: c(pal.wallTop),
      trim: c(pal.trim), slab: c(pal.slab), floor: c(pal.floor), floor2: c(pal.floor2), seam: c(pal.seam), light: c(pal.light),
    };
    this.colorFn = (role) => this.colors[role] || [255, 0, 255];
    this.bg = null;
    this.stars = null;
  }

  glow(color, r = 32) {
    const key = color + r;
    let g = this.glowCache.get(key);
    if (g) return g;
    g = document.createElement('canvas');
    g.width = g.height = r * 2;
    const x = g.getContext('2d');
    const c = rgb(color);
    const grd = x.createRadialGradient(r, r, 0, r, r, r);
    grd.addColorStop(0, `rgba(255,255,255,1)`);
    grd.addColorStop(0.18, `rgba(${c[0]},${c[1]},${c[2]},0.9)`);
    grd.addColorStop(0.45, `rgba(${c[0]},${c[1]},${c[2]},0.28)`);
    grd.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
    x.fillStyle = grd;
    x.fillRect(0, 0, r * 2, r * 2);
    this.glowCache.set(key, g);
    return g;
  }

  // sprite draws a glow centred at screen (x, y) with radius r.
  sprite(color, x, y, r, a = 1) {
    if (r < 0.5) return;
    const g = this.glow(color);
    const ctx = this.ctx;
    ctx.globalAlpha = a;
    ctx.drawImage(g, x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  }

  // --- background ---------------------------------------------------------------

  buildBackground() {
    const v = this.view;
    const w = Math.ceil(v.w);
    const h = Math.ceil(v.h);
    const bg = document.createElement('canvas');
    bg.width = w;
    bg.height = h;
    const x = bg.getContext('2d');
    const p = this.pal;
    const g = x.createLinearGradient(0, 0, w * 0.3, h);
    g.addColorStop(0, p.sky0);
    g.addColorStop(1, p.sky1);
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
    const r = rng(7 + (p.neb[0] << 2) + p.neb[2]);
    const [nr, ng, nb] = p.neb;
    for (let i = 0; i < 7; i++) {
      const cx = r() * w;
      const cy = r() * h * 0.7;
      const rad = (0.2 + r() * 0.45) * Math.max(w, h);
      const gr = x.createRadialGradient(cx, cy, 0, cx, cy, rad);
      const a = 0.05 + r() * 0.09;
      gr.addColorStop(0, `rgba(${nr},${ng},${nb},${a})`);
      gr.addColorStop(0.5, `rgba(${nr >> 1},${ng >> 1},${nb},${a * 0.4})`);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = gr;
      x.fillRect(0, 0, w, h);
    }
    // a distant planet in the upper part
    const pr = Math.min(w, h) * (0.12 + r() * 0.08);
    const px = w * (0.62 + r() * 0.3);
    const py = h * (0.1 + r() * 0.15);
    const pg = x.createRadialGradient(px - pr * 0.4, py - pr * 0.4, pr * 0.1, px, py, pr);
    pg.addColorStop(0, `rgba(${Math.min(255, nr + 80)},${Math.min(255, ng + 80)},${Math.min(255, nb + 80)},0.55)`);
    pg.addColorStop(0.7, `rgba(${nr >> 1},${ng >> 1},${nb >> 1},0.35)`);
    pg.addColorStop(1, 'rgba(0,0,0,0.2)');
    x.fillStyle = pg;
    x.beginPath();
    x.arc(px, py, pr, 0, TAU);
    x.fill();
    x.strokeStyle = `rgba(${nr},${ng},${nb},0.25)`;
    x.lineWidth = pr * 0.05;
    x.beginPath();
    x.ellipse(px, py, pr * 1.7, pr * 0.35, -0.35, 0, TAU);
    x.stroke();
    this.bg = bg;

    // star tile
    const st = document.createElement('canvas');
    const T = 512;
    st.width = st.height = T;
    const sx = st.getContext('2d');
    for (let i = 0; i < 260; i++) {
      const b = r();
      sx.fillStyle = b > 0.93 ? p.star : `rgba(255,255,255,${0.25 + b * 0.5})`;
      const s = b > 0.97 ? 2 : b > 0.8 ? 1.4 : 1;
      sx.fillRect(r() * T, r() * T, s, s);
    }
    this.stars = st;
    this.twinkles = Array.from({ length: 40 }, () => ({ x: r(), y: r(), p: r() * 10, s: 1 + r() * 2 }));
  }

  drawBackground(game) {
    const ctx = this.ctx;
    const v = this.view;
    if (!this.bg) this.buildBackground();
    ctx.drawImage(this.bg, 0, 0, v.w, v.h);
    // two star layers with parallax along the flight direction
    const T = 512;
    for (const [k, a] of [[0.05, 0.6], [0.12, 1]]) {
      const ox = -((game ? v.camY : this.time * 3) * v.Fx * v.S * k) % T;
      const oy = -((game ? v.camY : this.time * 3) * v.Fy * v.S * k) % T;
      ctx.globalAlpha = a;
      for (let x = ox - T; x < v.w; x += T) for (let y = oy - T; y < v.h; y += T) if (x > -T && y > -T) ctx.drawImage(this.stars, x, y);
    }
    ctx.globalAlpha = 1;
    for (const t of this.twinkles) {
      const a = 0.5 + 0.5 * Math.sin(this.time * 2 + t.p);
      this.sprite(this.pal.glow, t.x * v.w, t.y * v.h, t.s * 3 * a, 0.5 * a);
    }
  }

  // --- frame ------------------------------------------------------------------------

  // frame draws one frame. game may be null (menus without a demo).
  frame(game, dt) {
    const t0 = performance.now();
    this.time += dt;
    const ctx = this.ctx;
    const v = this.view;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (game) v.camY = game.camY - 0.5;
    this.drawBackground(game);
    if (!game) return;
    this.fx.update(dt, game);
    // screen shake
    if (this.shake > 0 && this.opts.shake) {
      const s = this.shake * v.S * 0.25;
      ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
    }
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const [ya, yb] = v.yRange();
    this.drawFloors(game, ya, yb);
    if (this.opts.spaceGrid) this.drawSpaceGrid(game, ya, yb);
    this.drawGroundShadows(game, ya, yb);
    this.drawSorted(game, ya, yb);
    this.fx.draw(this);
    this.drawOverlays(game);
    if (this.flash > 0) {
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.globalAlpha = Math.min(1, this.flash);
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, v.w, v.h);
      ctx.globalAlpha = 1;
      this.flash = Math.max(0, this.flash - dt * 2.2);
    }
    // adaptive resolution
    const ms = performance.now() - t0;
    this.frameMs = this.frameMs * 0.95 + ms * 0.05;
    if (this.quality === 'auto') {
      if (this.frameMs > 14 && this.dprCap > 1) { this.dprCap = Math.max(1, this.dprCap - 0.25); this.frameMs = 10; this.resize(); }
      else if (this.frameMs < 5 && this.dprCap < 2 && (window.devicePixelRatio || 1) > this.dprCap) { this.dprCap += 0.25; this.frameMs = 10; this.resize(); }
    }
  }

  // --- floor ---------------------------------------------------------------------------

  poly(pts, fill) {
    const ctx = this.ctx;
    const v = this.view;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const [x, y, z] = pts[i];
      const sx = v.sx(x, y);
      const sy = v.sy(x, y, z);
      if (i) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy);
    }
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  }

  drawFloors(game, ya, yb) {
    const ctx = this.ctx;
    const v = this.view;
    const C = this.colors;
    const X0 = -0.9;
    const X1 = W + 0.9;
    for (const f of game.world.floors) {
      const y0 = Math.max(f.y0, ya);
      const y1 = Math.min(f.y1, yb);
      if (y1 <= y0) continue;
      // slab: near side and front
      const depth = 2.6;
      this.poly([[X1, y0, 0], [X1, y1, 0], [X1, y1, -depth], [X1, y0, -depth]], shade(C.slab, 1.1));
      if (f.y0 >= ya) {
        this.poly([[X0, f.y0, 0], [X1, f.y0, 0], [X1, f.y0, -depth], [X0, f.y0, -depth]], shade(C.slab, 1.5));
        this.poly([[X0, f.y0, -depth], [X1, f.y0, -depth], [X1 - 1.5, f.y0 + 1.5, -depth - 2], [X0 + 1.5, f.y0 + 1.5, -depth - 2]], shade(C.slab, 0.9));
      }
      this.poly([[X1, y0, -depth], [X1, y1, -depth], [X1 - 1.5, y1, -depth - 2], [X1 - 1.5, y0, -depth - 2]], shade(C.slab, 0.6));
      // lights along the slab side
      for (let y = Math.ceil(y0 / 3) * 3; y < y1; y += 3) {
        const on = (Math.floor(y / 3) + Math.floor(this.time * 2)) % 4 === 0;
        this.sprite(this.pal.light, v.sx(X1, y), v.sy(X1, y, -1.2), v.S * (on ? 0.45 : 0.22), on ? 0.9 : 0.5);
      }
      // top
      this.poly([[X0, y0, 0], [X1, y0, 0], [X1, y1, 0], [X0, y1, 0]], shade(C.floor, 1.0));
      // darker tiles
      ctx.beginPath();
      const ty0 = Math.floor(y0 / 2) * 2;
      for (let y = ty0; y < y1; y += 2) {
        for (let x = 0; x < W; x += 2) {
          const hsh = hash2(x, y);
          if (hsh > 0.45) continue;
          const a = Math.max(y, y0);
          const b = Math.min(y + 2, y1);
          if (b <= a) continue;
          ctx.moveTo(v.sx(x, a), v.sy(x, a, 0));
          ctx.lineTo(v.sx(x + 2, a), v.sy(x + 2, a, 0));
          ctx.lineTo(v.sx(x + 2, b), v.sy(x + 2, b, 0));
          ctx.lineTo(v.sx(x, b), v.sy(x, b, 0));
          ctx.closePath();
        }
      }
      ctx.fillStyle = shade(C.floor2, 1.0);
      ctx.fill();
      // vents on a few tiles
      ctx.beginPath();
      for (let y = ty0; y < y1; y += 2) {
        for (let x = 0; x < W; x += 2) {
          const hsh = hash2(x + 31, y + 7);
          if (hsh > 0.12) continue;
          for (let k = 0.4; k < 1.7; k += 0.3) {
            const yy = y + k;
            if (yy < y0 || yy > y1) continue;
            ctx.moveTo(v.sx(x + 0.4, yy), v.sy(x + 0.4, yy, 0));
            ctx.lineTo(v.sx(x + 1.6, yy), v.sy(x + 1.6, yy, 0));
          }
        }
      }
      ctx.strokeStyle = shade(C.seam, 1.2);
      ctx.lineWidth = Math.max(1, v.S * 0.06);
      ctx.stroke();
      // seams
      ctx.beginPath();
      for (let x = 0; x <= W; x += 2) {
        ctx.moveTo(v.sx(x, y0), v.sy(x, y0, 0));
        ctx.lineTo(v.sx(x, y1), v.sy(x, y1, 0));
      }
      for (let y = Math.ceil(y0 / 2) * 2; y < y1; y += 2) {
        ctx.moveTo(v.sx(X0, y), v.sy(X0, y, 0));
        ctx.lineTo(v.sx(X1, y), v.sy(X1, y, 0));
      }
      ctx.strokeStyle = shade(C.seam, 1.0);
      ctx.lineWidth = Math.max(1, v.S * 0.045);
      ctx.stroke();
      // edge lines
      ctx.beginPath();
      ctx.moveTo(v.sx(X1, y0), v.sy(X1, y0, 0));
      ctx.lineTo(v.sx(X1, y1), v.sy(X1, y1, 0));
      if (f.y0 >= ya) { ctx.moveTo(v.sx(X0, f.y0), v.sy(X0, f.y0, 0)); ctx.lineTo(v.sx(X1, f.y0), v.sy(X1, f.y0, 0)); }
      ctx.strokeStyle = shade(C.light, 0.9);
      ctx.lineWidth = Math.max(1, v.S * 0.05);
      ctx.stroke();
      // runway lights at tile corners
      for (let y = Math.ceil(y0 / 4) * 4; y < y1; y += 4) {
        for (let x = 2; x < W; x += 4) {
          const ph = (y * 0.25 - this.time * 3) % 6;
          const on = ph > -1 && ph < 0;
          if (hash2(x, y) < 0.5) this.sprite(this.pal.light, v.sx(x, y), v.sy(x, y, 0), v.S * (on ? 0.5 : 0.18), on ? 0.85 : 0.35);
        }
      }
    }
    for (const d of game.world.decals) {
      if (d.y1 < ya || d.y0 > yb) continue;
      this.drawDecal(d);
    }
    // scorch marks of destroyed ground targets
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    for (const e of game.world.ents) {
      if (e.alive || !e.ground || e.y < ya || e.y > yb) continue;
      this.groundEllipse(e.x, e.y, 0.9, 0.9);
      ctx.fill();
    }
  }

  groundEllipse(x, y, rx, ry, z = 0) {
    const ctx = this.ctx;
    const v = this.view;
    ctx.beginPath();
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * TAU;
      const px = x + Math.cos(a) * rx;
      const py = y + Math.sin(a) * ry;
      if (i) ctx.lineTo(v.sx(px, py), v.sy(px, py, z)); else ctx.moveTo(v.sx(px, py), v.sy(px, py, z));
    }
    ctx.closePath();
  }

  drawDecal(d) {
    const ctx = this.ctx;
    const v = this.view;
    const C = this.colors;
    if (d.kind === 'runway') {
      this.poly([[d.x0, d.y0, 0], [d.x1, d.y0, 0], [d.x1, d.y1, 0], [d.x0, d.y1, 0]], 'rgba(0,0,0,0.3)');
      ctx.beginPath();
      const cx = (d.x0 + d.x1) / 2;
      for (let y = d.y0 + 0.5; y < d.y1 - 1; y += 2) {
        ctx.moveTo(v.sx(cx, y), v.sy(cx, y, 0));
        ctx.lineTo(v.sx(cx, y + 1), v.sy(cx, y + 1, 0));
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = Math.max(1.5, v.S * 0.12);
      ctx.stroke();
      for (let y = d.y0; y < d.y1; y += 1.5) {
        for (const x of [d.x0, d.x1]) this.sprite(this.pal.accent, v.sx(x, y), v.sy(x, y, 0), v.S * 0.2, 0.7);
      }
    } else if (d.kind === 'hazard') {
      ctx.save();
      this.poly([[d.x0, d.y0, 0], [d.x1, d.y0, 0], [d.x1, d.y1, 0], [d.x0, d.y1, 0]]);
      ctx.clip();
      ctx.beginPath();
      for (let k = d.x0 - (d.y1 - d.y0); k < d.x1; k += 1.2) {
        const a = [k, d.y0];
        const b = [k + (d.y1 - d.y0), d.y1];
        ctx.moveTo(v.sx(a[0], a[1]), v.sy(a[0], a[1], 0));
        ctx.lineTo(v.sx(b[0], b[1]), v.sy(b[0], b[1], 0));
      }
      ctx.strokeStyle = 'rgba(255,200,40,0.16)';
      ctx.lineWidth = v.S * 0.35;
      ctx.stroke();
      ctx.restore();
    } else if (d.kind === 'pad' || d.kind === 'arena') {
      const cx = (d.x0 + d.x1) / 2;
      const cy = (d.y0 + d.y1) / 2;
      const r = Math.min(d.x1 - d.x0, d.y1 - d.y0) / 2;
      this.groundEllipse(cx, cy, r, r);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fill();
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 4);
      ctx.strokeStyle = shade(d.kind === 'pad' ? C.light : C.trim, 0.8 + pulse * 0.4);
      ctx.lineWidth = Math.max(1.5, v.S * 0.1);
      ctx.stroke();
      this.groundEllipse(cx, cy, r * 0.65, r * 0.65);
      ctx.lineWidth = Math.max(1, v.S * 0.05);
      ctx.stroke();
      if (d.kind === 'arena') {
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU + this.time * 0.2;
          ctx.moveTo(v.sx(cx + Math.cos(a) * r * 0.7, cy + Math.sin(a) * r * 0.7), v.sy(cx + Math.cos(a) * r * 0.7, cy + Math.sin(a) * r * 0.7, 0));
          ctx.lineTo(v.sx(cx + Math.cos(a) * r, cy + Math.sin(a) * r), v.sy(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 0));
        }
        ctx.stroke();
      } else {
        // chevrons pointing ahead
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const yy = cy - 1 + i * 0.9;
          ctx.moveTo(v.sx(cx - 1, yy), v.sy(cx - 1, yy, 0));
          ctx.lineTo(v.sx(cx, yy + 0.8), v.sy(cx, yy + 0.8, 0));
          ctx.lineTo(v.sx(cx + 1, yy), v.sy(cx + 1, yy, 0));
        }
        ctx.lineWidth = Math.max(1.5, v.S * 0.14);
        ctx.stroke();
      }
    }
  }

  drawSpaceGrid(game, ya, yb) {
    const ctx = this.ctx;
    const v = this.view;
    const segs = game.world.segs.filter((s) => s.kind === 'S' && s.y1 > ya && s.y0 < yb);
    if (!segs.length) return;
    const z = -0.6;
    ctx.lineWidth = 1;
    const col = rgb(this.pal.glow);
    for (const s of segs) {
      const y0 = Math.max(ya, s.y0 + 4);
      const y1 = Math.min(yb, s.y1 - 4);
      if (y1 <= y0) continue;
      for (let y = Math.ceil(y0 / 2) * 2; y < y1; y += 2) {
        const fade = Math.min(1, (y - s.y0 - 4) / 6, (s.y1 - 4 - y) / 6);
        const a = 0.16 * fade * Math.max(0.15, 1 - Math.abs(y - game.ship.y) / 40);
        ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${a})`;
        ctx.beginPath();
        ctx.moveTo(v.sx(0, y), v.sy(0, y, z));
        ctx.lineTo(v.sx(W, y), v.sy(W, y, z));
        ctx.stroke();
      }
      ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},0.1)`;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 2) {
        ctx.moveTo(v.sx(x, y0), v.sy(x, y0, z));
        ctx.lineTo(v.sx(x, y1), v.sy(x, y1, z));
      }
      ctx.stroke();
    }
  }

  groundUnder(game, x, y) {
    // height of the floor or of the top of a solid under (x, y)
    let h = floorAt(game.world, y) ? 0 : (this.opts.spaceGrid ? -0.6 : null);
    const list = game.buckets.get(Math.floor(y));
    if (list) for (const o of list) if (x > o.x0 && x < o.x1 && y > o.y0 && y < o.y1 && o.z1 > (h ?? -1) && o.z1 < game.ship.z) h = o.z1;
    return h;
  }

  drawGroundShadows(game, ya, yb) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    for (const e of game.world.ents) {
      if (!e.alive || e.ground || e.y < ya || e.y > yb) continue;
      if (e.type === 'missile') continue;
      const g = floorAt(game.world, e.y) ? 0 : this.opts.spaceGrid ? -0.6 : null;
      if (g === null) continue;
      const k = Math.max(0.3, 1 - (e.z - g) / 14);
      this.groundEllipse(e.x, e.y, e.w * 0.45 * k, e.d * 0.45 * k, g);
      ctx.globalAlpha = g < 0 ? 0.5 : 1;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  // --- sorted objects ------------------------------------------------------------------

  item(kind, ref, x0, x1, y0, y1, z0, z1) {
    let it = this.pool[this.pn];
    if (!it) this.pool[this.pn] = it = {};
    this.pn++;
    it.kind = kind; it.ref = ref;
    it.x0 = x0; it.x1 = x1; it.y0 = y0; it.y1 = y1; it.z0 = z0; it.z1 = z1;
    this.view.rect(it);
    this.items.push(it);
    return it;
  }

  drawSorted(game, ya, yb) {
    this.pn = 0;
    this.items = [];
    const stamp = ++this.stamp;
    for (let y = Math.floor(ya); y <= Math.ceil(yb); y++) {
      const l = game.buckets.get(y);
      if (!l) continue;
      for (const o of l) {
        if (o.stamp === stamp) continue;
        o.stamp = stamp;
        this.item('solid', o, o.x0, o.x1, o.y0, o.y1, o.z0, o.z1);
      }
    }
    for (const f of game.world.fields) {
      if (f.y1 < ya || f.y0 > yb || (!f.on && !(f.offT > 0))) continue;
      this.item('field', f, f.x0, f.x1, f.y0, f.y1, f.z0, f.z1);
    }
    for (const e of game.world.ents) {
      if (!e.alive || e.y < ya - 2 || e.y > yb + 2) continue;
      const z = e.z + (e.dz || 0);
      const hw = e.w / 2;
      const hd = e.d / 2;
      if (e.type === 'boss') {
        this.item('ent', e, e.x - 2.6, e.x + 2.6, e.y - 2.0, e.y + 1.0, z, z + 6.4);
      } else {
        this.item('ent', e, e.x - hw, e.x + hw, e.y - hd, e.y + hd, z, z + e.h);
      }
    }
    const s = game.ship;
    if (s.alive || game.state === 'clear') {
      this.item('ship', s, s.x - 0.8, s.x + 0.8, s.y - 0.9, s.y + 0.95, s.z - 0.2, s.z + 0.3);
      const g = this.groundUnder(game, s.x, s.y);
      if (g !== null) this.item('shadow', { x: s.x, y: s.y, z: g, ship: s }, s.x - 0.8, s.x + 0.8, s.y - 0.9, s.y + 0.95, g, g + 0.001);
    }
    for (const p of game.shots) this.item('shot', p, p.x - 0.06, p.x + 0.06, p.y - 0.8, p.y + 0.4, p.z - 0.05, p.z + 0.05);
    for (const b of game.bullets) this.item('bullet', b, b.x - 0.15, b.x + 0.15, b.y - 0.15, b.y + 0.15, b.z - 0.15, b.z + 0.15);
    const order = depthSort(this.items);
    for (const it of order) this.drawItem(game, it);
  }

  drawItem(game, it) {
    switch (it.kind) {
      case 'solid': return this.drawSolid(it.ref);
      case 'field': return this.drawField(it.ref);
      case 'ent': return this.drawEnt(game, it.ref);
      case 'ship': return this.drawShip(game, it.ref);
      case 'shadow': return this.drawShipShadow(it.ref);
      case 'shot': return this.drawShot(it.ref);
      case 'bullet': return this.drawBullet(it.ref);
    }
  }

  faceShade(nx, ny, nz) {
    return AMBIENT + DIFFUSE * Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) + 0.12 * Math.max(0, nz);
  }

  drawSolid(o) {
    const ctx = this.ctx;
    const v = this.view;
    const C = this.colors;
    const { x0, x1, y0, y1, z0, z1 } = o;
    const base = o.kind === 'rampart' ? C.slab : o.kind === 'pylon' ? C.dark : o.kind === 'pillar' ? mix(C.wall, C.metal, 0.4) : C.wall;
    const top = o.kind === 'rampart' ? mix(C.slab, C.wallTop, 0.35) : o.kind === 'pylon' ? C.metal : C.wallTop;
    const P = (x, y, z) => [v.sx(x, y), v.sy(x, y, z)];
    const quad = (a, b, c, d, col) => {
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(d[0], d[1]);
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 0.75;
      ctx.stroke();
    };
    const a0 = P(x0, y0, z0), a1 = P(x1, y0, z0), a2 = P(x1, y0, z1), a3 = P(x0, y0, z1);
    const b1 = P(x1, y1, z0), b2 = P(x1, y1, z1), b3 = P(x0, y1, z1);
    // back face (facing -y, towards the ship), near side (+x), top
    quad(a0, a1, a2, a3, shade(base, this.faceShade(0, -1, 0)));
    quad(a1, b1, b2, a2, shade(base, this.faceShade(1, 0, 0)));
    quad(a3, a2, b2, b3, shade(top, this.faceShade(0, 0, 1)));
    const h = z1 - z0;
    // panel lines on the visible faces
    if (o.kind === 'wall' || o.kind === 'lintel' || o.kind === 'pillar' || o.kind === 'low') {
      ctx.beginPath();
      for (let z = Math.ceil((z0 + 0.01) / 1.2) * 1.2; z < z1 - 0.05; z += 1.2) {
        ctx.moveTo(v.sx(x0, y0), v.sy(x0, y0, z)); ctx.lineTo(v.sx(x1, y0), v.sy(x1, y0, z));
        ctx.lineTo(v.sx(x1, y1), v.sy(x1, y1, z));
      }
      for (let x = Math.ceil((x0 + 0.01) / 2) * 2; x < x1 - 0.05; x += 2) {
        ctx.moveTo(v.sx(x, y0), v.sy(x, y0, z0)); ctx.lineTo(v.sx(x, y0), v.sy(x, y0, z1));
      }
      ctx.strokeStyle = shade(base, 0.45);
      ctx.lineWidth = Math.max(1, v.S * 0.035);
      ctx.stroke();
      // trim band under the top edge
      if (h > 1.2) {
        const tb = Math.min(0.3, h * 0.08);
        ctx.beginPath();
        const c0 = P(x0, y0, z1 - tb), c1 = P(x1, y0, z1 - tb), c2 = P(x1, y1, z1 - tb);
        ctx.moveTo(a3[0], a3[1]); ctx.lineTo(a2[0], a2[1]); ctx.lineTo(b2[0], b2[1]); ctx.lineTo(c2[0], c2[1]); ctx.lineTo(c1[0], c1[1]); ctx.lineTo(c0[0], c0[1]);
        ctx.closePath();
        ctx.fillStyle = shade(C.trim, 0.9);
        ctx.fill();
      }
      // hazard stripes on the bottom of a lintel (the top of an opening)
      if (o.kind === 'lintel' || (o.kind === 'wall' && z0 === 0 && x1 - x0 < 9 && h < 7)) {
        const zz = o.kind === 'lintel' ? z0 : z1;
        const dir = o.kind === 'lintel' ? 1 : -1;
        ctx.save();
        ctx.beginPath();
        const q0 = P(x0, y0, zz), q1 = P(x1, y0, zz), q2 = P(x1, y0, zz + dir * 0.35), q3 = P(x0, y0, zz + dir * 0.35);
        ctx.moveTo(q0[0], q0[1]); ctx.lineTo(q1[0], q1[1]); ctx.lineTo(q2[0], q2[1]); ctx.lineTo(q3[0], q3[1]);
        ctx.closePath();
        ctx.fillStyle = '#f2c230';
        ctx.fill();
        ctx.clip();
        ctx.beginPath();
        for (let x = x0; x < x1 + 0.5; x += 0.5) {
          ctx.moveTo(v.sx(x, y0), v.sy(x, y0, zz));
          ctx.lineTo(v.sx(x + 0.3, y0), v.sy(x + 0.3, y0, zz + dir * 0.35));
        }
        ctx.strokeStyle = '#1a1a1a';
        ctx.lineWidth = v.S * 0.12;
        ctx.stroke();
        ctx.restore();
      }
      // a few lights on tall walls
      if (h > 3 && x1 - x0 > 1.5) {
        for (let x = Math.ceil(x0) + 0.5; x < x1 - 0.4; x += 2) {
          const on = (Math.floor(x) + Math.floor(this.time * 1.5)) % 3 === 0;
          this.sprite(this.pal.light, v.sx(x, y0), v.sy(x, y0, z1 - 0.6), v.S * (on ? 0.32 : 0.14), on ? 0.9 : 0.5);
        }
      }
    } else if (o.kind === 'pylon') {
      // emitter rings up the pylon
      for (let z = 0.6; z < z1; z += 0.9) {
        const ph = (z * 2 - this.time * 6) % 4;
        const a = ph > -0.7 && ph < 0 ? 1 : 0.35;
        this.sprite(this.pal.field, v.sx(x1, (y0 + y1) / 2), v.sy(x1, (y0 + y1) / 2, z), v.S * 0.3 * (a + 0.4), a);
      }
    } else if (o.kind === 'rampart') {
      const y = (y0 + y1) / 2;
      const on = (Math.floor(y / 4) + Math.floor(this.time * 2)) % 3 === 0;
      this.sprite(this.pal.light, v.sx(x1, y), v.sy(x1, y, z1), v.S * (on ? 0.35 : 0.15), on ? 0.8 : 0.4);
    }
  }

  drawField(f) {
    const ctx = this.ctx;
    const v = this.view;
    const t = this.time;
    const col = this.pal.field;
    const c = rgb(col);
    const on = f.on;
    const k = on ? 1 : Math.max(0, f.offT || 0);
    if (!on) f.offT = (f.offT ?? 1) - 1 / 60;
    const y = (f.y0 + f.y1) / 2;
    // translucent sheet
    ctx.globalCompositeOperation = 'lighter';
    const flick = 0.7 + 0.3 * Math.sin(t * 23 + f.id);
    this.poly([[f.x0, y, f.z0], [f.x1, y, f.z0], [f.x1, y, f.z1], [f.x0, y, f.z1]], `rgba(${c[0]},${c[1]},${c[2]},${0.13 * flick * k})`);
    // lightning strands
    const r = rng((f.id + 1) * 977 + Math.floor(t * 18));
    const n = Math.max(2, Math.round((f.z1 - f.z0) / 0.45));
    for (let i = 0; i <= n; i++) {
      const z = f.z0 + ((f.z1 - f.z0) * i) / n;
      ctx.beginPath();
      const steps = Math.max(4, Math.round((f.x1 - f.x0) * 1.5));
      for (let j = 0; j <= steps; j++) {
        const x = f.x0 + ((f.x1 - f.x0) * j) / steps;
        const jz = j === 0 || j === steps ? 0 : (r() - 0.5) * 0.35;
        const sx = v.sx(x, y);
        const sy = v.sy(x, y, Math.min(f.z1, Math.max(f.z0, z + jz)));
        if (j) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy);
      }
      const edge = i === 0 || i === n;
      ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${(edge ? 0.5 : 0.28) * k})`;
      ctx.lineWidth = Math.max(2, v.S * (edge ? 0.22 : 0.16));
      ctx.stroke();
      ctx.strokeStyle = `rgba(255,255,255,${(edge ? 0.9 : 0.6) * k})`;
      ctx.lineWidth = Math.max(1, v.S * 0.04);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  drawEnt(game, e) {
    const ctx = this.ctx;
    const v = this.view;
    const o = { color: this.colorFn, flash: e.flash > 0 ? 1 : 0 };
    const z = e.z + (e.dz || 0);
    switch (e.type) {
      case 'turret':
        drawMesh(ctx, v, M.turretBase(), e.x, e.y, z, o);
        o.yaw = e.yaw;
        drawMesh(ctx, v, M.turretHead(), e.x, e.y, z, o);
        break;
      case 'tank':
        drawMesh(ctx, v, M.tankMesh(), e.x, e.y, z, o);
        break;
      case 'radar':
        drawMesh(ctx, v, M.radarBase(), e.x, e.y, z, o);
        o.yaw = e.yaw;
        o.pitch = 0.45;
        drawMesh(ctx, v, M.radarDish(), e.x, e.y, z + 1.55, o);
        break;
      case 'silo':
        drawMesh(ctx, v, M.siloMesh(), e.x, e.y, z, o);
        if (e.armed !== false) {
          const a = 0.5 + 0.5 * Math.sin(this.time * 6 + e.x);
          this.sprite(this.pal.enemy, v.sx(e.x, e.y), v.sy(e.x, e.y, 0.32), v.S * 0.5 * (0.6 + a * 0.4), 0.4 + a * 0.4);
        }
        break;
      case 'missile':
        drawMesh(ctx, v, M.missileMesh(), e.x, e.y, z, o);
        ctx.globalCompositeOperation = 'lighter';
        this.sprite('#ffb040', v.sx(e.x, e.y), v.sy(e.x, e.y, z - 0.1), v.S * (0.6 + Math.random() * 0.25));
        ctx.globalCompositeOperation = 'source-over';
        break;
      case 'plane':
        o.yaw = e.yaw;
        drawMesh(ctx, v, M.planeMesh(), e.x, e.y, z, o);
        break;
      case 'gen': {
        drawMesh(ctx, v, M.genMesh(), e.x, e.y, z, o);
        const a = 0.6 + 0.4 * Math.sin(this.time * 5 + e.x);
        ctx.globalCompositeOperation = 'lighter';
        this.sprite(this.pal.field, v.sx(e.x, e.y), v.sy(e.x, e.y, z + 2.0), v.S * 1.1 * a, 0.8);
        ctx.globalCompositeOperation = 'source-over';
        break;
      }
      case 'fighter':
        o.yaw = Math.PI;
        o.roll = -(e.bank || 0);
        drawMesh(ctx, v, M.fighterMesh(), e.x, e.y, z + e.h / 2, o);
        ctx.globalCompositeOperation = 'lighter';
        this.sprite(this.pal.enemy2, v.sx(e.x, e.y + 0.8), v.sy(e.x, e.y + 0.8, z + e.h / 2), v.S * 0.45, 0.8);
        ctx.globalCompositeOperation = 'source-over';
        break;
      case 'drone':
        o.yaw = e.t * 2;
        o.roll = Math.sin(e.t * 3) * 0.3;
        drawMesh(ctx, v, M.droneMesh(), e.x, e.y, z + e.h / 2, o);
        break;
      case 'mine': {
        o.yaw = e.t * 0.8;
        o.pitch = e.t * 0.5;
        drawMesh(ctx, v, M.mineMesh(), e.x, e.y, z + e.h / 2, o);
        const a = 0.5 + 0.5 * Math.sin(e.t * 5);
        ctx.globalCompositeOperation = 'lighter';
        this.sprite(this.pal.enemy, v.sx(e.x, e.y), v.sy(e.x, e.y, z + e.h / 2), v.S * 0.7 * a, 0.5 * a);
        ctx.globalCompositeOperation = 'source-over';
        break;
      }
      case 'rock':
        o.yaw = e.spinA || 0;
        o.pitch = (e.spinA || 0) * 0.7;
        o.scale = e.w;
        drawMesh(ctx, v, M.rockMesh(e.seed || 1), e.x, e.y, z + e.h / 2, o);
        break;
      case 'hmissile':
        o.yaw = e.yaw;
        o.pitch = Math.atan2(e.vz || 0, Math.hypot(e.vx || 0, e.vy || 0));
        drawMesh(ctx, v, M.hmissileMesh(), e.x, e.y, z, o);
        ctx.globalCompositeOperation = 'lighter';
        this.sprite('#ffb040', v.sx(e.x - Math.sin(e.yaw) * 0.5, e.y - Math.cos(e.yaw) * 0.5), v.sy(e.x - Math.sin(e.yaw) * 0.5, e.y - Math.cos(e.yaw) * 0.5, z), v.S * 0.5);
        ctx.globalCompositeOperation = 'source-over';
        break;
      case 'boss':
        this.drawBoss(game, e, o);
        break;
    }
  }

  drawBoss(game, b, o) {
    const ctx = this.ctx;
    const v = this.view;
    o.yaw = Math.PI + (b.yaw || 0);
    o.flash = b.flash > 0 ? 0.6 : 0;
    // walking bob
    const bob = Math.abs(Math.sin(b.t * 2)) * 0.08;
    drawMesh(ctx, v, M.bossMesh(), b.x, b.y, b.z + bob, o);
    const cz = b.z + bob + b.h * 0.58;
    const cyy = b.y - Math.cos(b.yaw || 0) * 1.8;
    const cxx = b.x - Math.sin(b.yaw || 0) * 1.8;
    const hp = b.hp / b.maxHp;
    const pulse = 0.65 + 0.35 * Math.sin(this.time * (6 + (1 - hp) * 10));
    ctx.globalCompositeOperation = 'lighter';
    this.sprite(this.pal.enemy2, v.sx(cxx, cyy), v.sy(cxx, cyy, cz), v.S * (1.3 + 0.5 * pulse), 0.95);
    this.sprite('#ffffff', v.sx(cxx, cyy), v.sy(cxx, cyy, cz), v.S * 0.5 * pulse, 0.9);
    // eye
    this.sprite(this.pal.glow, v.sx(b.x, b.y - 0.9), v.sy(b.x, b.y - 0.9, b.z + bob + 5.35), v.S * 0.7, 0.8);
    ctx.globalCompositeOperation = 'source-over';
    if (hp < 0.6 && Math.random() < 0.3) this.fx.smoke(b.x + (Math.random() - 0.5) * 3, b.y, b.z + 3 + Math.random() * 2, 0.8);
    if (hp < 0.3 && Math.random() < 0.2) this.fx.sparks(b.x + (Math.random() - 0.5) * 3, b.y - 1, b.z + 2 + Math.random() * 3, 4, this.pal.enemy2);
  }

  drawShip(game, s) {
    const ctx = this.ctx;
    const v = this.view;
    if (s.inv > 0 && game.state === 'play' && Math.floor(this.time * 14) % 2 === 0) return;
    // altitude post: a thin line from the ship to the ground under it
    const g = this.groundUnder(game, s.x, s.y);
    if (this.opts.altPost && g !== null) {
      ctx.beginPath();
      ctx.moveTo(v.sx(s.x, s.y), v.sy(s.x, s.y, s.z - 0.15));
      ctx.lineTo(v.sx(s.x, s.y), v.sy(s.x, s.y, g));
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // engine flames
    ctx.globalCompositeOperation = 'lighter';
    const fl = 0.75 + Math.random() * 0.35;
    for (const sx of [-0.2, 0.2]) {
      const ex = s.x + sx * Math.cos(s.bank);
      const ez = s.z - 0.05 - sx * Math.sin(s.bank);
      this.sprite(this.shipCol.laser, v.sx(ex, s.y - 1.0), v.sy(ex, s.y - 1.0, ez), v.S * 0.42 * fl, 0.9);
    }
    ctx.globalCompositeOperation = 'source-over';
    drawMesh(ctx, v, M.shipMesh(), s.x, s.y, s.z, { color: this.colorFn, roll: s.bank, pitch: s.pitch, scale: 1.05 });
  }

  drawShipShadow(sh) {
    const ctx = this.ctx;
    const v = this.view;
    const s = sh.ship;
    const z = sh.z + 0.01;
    const k = Math.max(0.45, 1 - (s.z - sh.z) / 16);
    const wx = 0.85 * k * Math.cos(s.bank);
    const pts = [[s.x, s.y + 0.95 * k], [s.x + wx, s.y - 0.6 * k], [s.x + 0.2 * k, s.y - 0.85 * k], [s.x - 0.2 * k, s.y - 0.85 * k], [s.x - wx, s.y - 0.6 * k]];
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(v.sx(x, y), v.sy(x, y, z)) : ctx.moveTo(v.sx(x, y), v.sy(x, y, z))));
    ctx.closePath();
    ctx.fillStyle = sh.z < 0 ? 'rgba(0,0,0,0.25)' : 'rgba(0,0,0,0.5)';
    ctx.fill();
  }

  drawShot(p) {
    const ctx = this.ctx;
    const v = this.view;
    const ax = v.sx(p.x, p.y - 0.9), ay = v.sy(p.x, p.y - 0.9, p.z);
    const bx = v.sx(p.x, p.y + 0.5), by = v.sy(p.x, p.y + 0.5, p.z);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.strokeStyle = this.shipCol.laser;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = Math.max(3, v.S * 0.3);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1.5, v.S * 0.09);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.globalCompositeOperation = 'source-over';
  }

  drawBullet(b) {
    const ctx = this.ctx;
    const v = this.view;
    const x = v.sx(b.x, b.y);
    const y = v.sy(b.x, b.y, b.z);
    ctx.globalCompositeOperation = 'lighter';
    if (b.kind === 'laser') {
      const l = 0.08;
      ctx.strokeStyle = this.pal.enemy;
      ctx.lineWidth = Math.max(2, v.S * 0.14);
      ctx.beginPath();
      ctx.moveTo(v.sx(b.x - b.vx * l, b.y - b.vy * l), v.sy(b.x - b.vx * l, b.y - b.vy * l, b.z - b.vz * l));
      ctx.lineTo(x, y);
      ctx.stroke();
      this.sprite(this.pal.enemy, x, y, v.S * 0.35);
    } else {
      const p = 0.8 + 0.2 * Math.sin(b.life * 30);
      this.sprite(b.kind === 'orb' ? this.pal.enemy2 : '#ff7040', x, y, v.S * 0.55 * p);
    }
    ctx.globalCompositeOperation = 'source-over';
    // a shadow dot helps to see the bullet's altitude
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(v.sx(b.x, b.y), v.sy(b.x, b.y, 0), v.S * 0.12, v.S * 0.06, 0, 0, TAU);
    ctx.fill();
  }

  // --- overlays ----------------------------------------------------------------------------

  drawOverlays(game) {
    const ctx = this.ctx;
    const v = this.view;
    const s = game.ship;
    if (!s.alive || game.state !== 'play') return;
    // aim line and impact marker
    if (this.opts.aimLine) {
      const d = game.aimDist;
      const ex = v.sx(s.x, s.y + d), ey = v.sy(s.x, s.y + d, s.z + 0.12);
      ctx.beginPath();
      ctx.moveTo(v.sx(s.x, s.y + 1.2), v.sy(s.x, s.y + 1.2, s.z + 0.12));
      ctx.lineTo(ex, ey);
      ctx.setLineDash([2, 6]);
      ctx.strokeStyle = game.aimBlocked ? 'rgba(255,90,80,0.55)' : 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]);
      if (game.aimBlocked) {
        const r = v.S * 0.35;
        ctx.strokeStyle = 'rgba(255,90,80,0.9)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(ex - r, ey - r); ctx.lineTo(ex + r, ey + r);
        ctx.moveTo(ex + r, ey - r); ctx.lineTo(ex - r, ey + r);
        ctx.stroke();
      }
    }
    // lock brackets on targets in the line of fire
    const t = this.time;
    for (const e of game.locks) {
      let x0, x1, y0, y1, z0, z1;
      if (e.type === 'boss') {
        const cz = e.z + e.h * 0.58;
        x0 = e.x - 0.9; x1 = e.x + 0.9; y0 = e.y - 2; y1 = e.y - 1.6; z0 = cz - 0.8; z1 = cz + 0.8;
      } else {
        const z = e.z + (e.dz || 0);
        x0 = e.x - e.w / 2; x1 = e.x + e.w / 2; y0 = e.y - e.d / 2; y1 = e.y + e.d / 2; z0 = z; z1 = z + e.h;
      }
      const r = v.rect({ x0, x1, y0, y1, z0, z1 });
      const pad = 4 + Math.sin(t * 10) * 2;
      const L = Math.max(6, (r.rx1 - r.rx0) * 0.25);
      ctx.strokeStyle = this.pal.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      const X0 = r.rx0 - pad, X1 = r.rx1 + pad, Y0 = r.ry0 - pad, Y1 = r.ry1 + pad;
      ctx.moveTo(X0, Y0 + L); ctx.lineTo(X0, Y0); ctx.lineTo(X0 + L, Y0);
      ctx.moveTo(X1 - L, Y0); ctx.lineTo(X1, Y0); ctx.lineTo(X1, Y0 + L);
      ctx.moveTo(X1, Y1 - L); ctx.lineTo(X1, Y1); ctx.lineTo(X1 - L, Y1);
      ctx.moveTo(X0 + L, Y1); ctx.lineTo(X0, Y1); ctx.lineTo(X0, Y1 - L);
      ctx.stroke();
    }
  }

  // event turns a game event into effects.
  event(ev, game) {
    const fx = this.fx;
    const p = this.pal;
    switch (ev.t) {
      case 'explode': {
        const big = ev.size > 1.5;
        fx.explosion(ev.x, ev.y, ev.z, big ? 1.4 : 1, [p.enemy2, p.accent, '#ffffff'], [this.colors.metal, this.colors.enemy, this.colors.dark]);
        if (ev.pts) fx.text(ev.x, ev.y, ev.z + 1, String(ev.pts), p.accent);
        this.shake = Math.max(this.shake, big ? 0.7 : 0.35);
        if (ev.type === 'tank') fx.ring(ev.x, ev.y, 0.05, '#7dff8a', 3);
        break;
      }
      case 'hit':
        fx.sparks(ev.x, ev.y, ev.z, 8, p.enemy2);
        break;
      case 'spark':
        fx.sparks(ev.x, ev.y, ev.z, ev.field ? 10 : 6, ev.field ? p.field : ev.enemy ? p.enemy : ev.armor ? '#ffffff' : this.shipCol.laser);
        break;
      case 'bosshit':
        fx.sparks(ev.x, ev.y, ev.z, 14, p.enemy2);
        fx.glowPuff(ev.x, ev.y, ev.z, 1.2, p.enemy2);
        this.shake = Math.max(this.shake, 0.3);
        break;
      case 'bossdown':
        for (let i = 0; i < 9; i++) {
          setTimeout(() => {
            fx.explosion(ev.x + (Math.random() - 0.5) * 4, ev.y + (Math.random() - 0.5) * 2, ev.z + (Math.random() - 0.5) * 5, 1.8, [p.enemy2, p.accent, '#ffffff'], [this.colors.bmain, this.colors.metal, this.colors.dark]);
            this.shake = 1.2;
          }, i * 160);
        }
        fx.text(ev.x, ev.y, ev.z + 3, String(ev.pts), p.accent, 2);
        this.flash = 0.9;
        this.flashColor = '#ffffff';
        break;
      case 'die':
        fx.explosion(ev.x, ev.y, ev.z, 1.6, [this.shipCol.laser, '#ffffff', p.accent], [this.colors.hull, this.colors.hull2, this.colors.dark]);
        this.shake = 1.4;
        this.flash = 0.5;
        this.flashColor = '#ff5040';
        break;
      case 'fuel':
        fx.text(ev.x, ev.y, ev.z + 2, t('FUEL'), '#7dff8a', 1.2);
        break;
      case 'fieldoff':
        fx.ring(ev.x, ev.y, 0.1, p.field, 6);
        break;
      case 'launch':
        if (!ev.boss) for (let i = 0; i < 6; i++) fx.smoke(ev.x, ev.y, 0.3, 1);
        break;
      case 'efire':
        fx.glowPuff(ev.x, ev.y, ev.z, 0.6, ev.kind === 'laser' ? p.enemy : '#ff8040');
        break;
      case 'shot':
        fx.glowPuff(ev.x, ev.y + 0.3, ev.z + 0.1, 0.5, this.shipCol.laser);
        break;
      case 'extra':
        fx.text(game.ship.x, game.ship.y + 2, game.ship.z + 1.5, t('1UP'), '#7dff8a', 1.4);
        break;
    }
  }
}

// --- particles --------------------------------------------------------------------

class FX {
  constructor() {
    this.p = [];
  }

  add(o) {
    if (this.p.length > 900) this.p.shift();
    this.p.push(o);
    return o;
  }

  sparks(x, y, z, n, color) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const b = (Math.random() - 0.3) * Math.PI;
      const sp = 3 + Math.random() * 7;
      this.add({ k: 'spark', x, y, z, vx: Math.cos(a) * Math.cos(b) * sp, vy: Math.sin(a) * Math.cos(b) * sp, vz: Math.sin(b) * sp, life: 0.25 + Math.random() * 0.35, t: 0, color });
    }
  }

  glowPuff(x, y, z, size, color) {
    this.add({ k: 'glow', x, y, z, size, life: 0.18, t: 0, color });
  }

  smoke(x, y, z, size) {
    this.add({ k: 'smoke', x, y, z, vx: (Math.random() - 0.5) * 0.6, vy: (Math.random() - 0.5) * 0.6, vz: 1 + Math.random(), size: size * (0.6 + Math.random() * 0.6), life: 1.2 + Math.random() * 0.8, t: 0 });
  }

  ring(x, y, z, color, r) {
    this.add({ k: 'ring', x, y, z, r, life: 0.6, t: 0, color });
  }

  text(x, y, z, s, color, scale = 1) {
    this.add({ k: 'text', x, y, z, s, color, scale, life: 1.1, t: 0 });
  }

  explosion(x, y, z, k, glows, debris) {
    for (let i = 0; i < 4; i++) this.add({ k: 'glow', x: x + (Math.random() - 0.5) * k, y: y + (Math.random() - 0.5) * k, z: z + (Math.random() - 0.5) * k, size: k * (1.4 + Math.random()), life: 0.35 + Math.random() * 0.3, t: 0, color: glows[i % glows.length], grow: 1 });
    this.sparks(x, y, z, Math.round(18 * k), glows[0]);
    for (let i = 0; i < Math.round(10 * k); i++) {
      const a = Math.random() * TAU;
      const sp = 2 + Math.random() * 5 * k;
      this.add({ k: 'debris', x, y, z, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: 2 + Math.random() * 6, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 14, size: 0.12 + Math.random() * 0.22 * k, life: 1.2 + Math.random(), t: 0, color: debris[i % debris.length] });
    }
    for (let i = 0; i < 4 * k; i++) this.smoke(x, y, z, k);
    this.ring(x, y, Math.max(0.05, z - 0.5), glows[1] || glows[0], 2.2 * k);
  }

  update(dt, game) {
    const ps = this.p;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.t += dt;
      if (p.t >= p.life) { ps.splice(i, 1); continue; }
      if (p.k === 'spark' || p.k === 'debris' || p.k === 'smoke') {
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.k === 'debris') {
          p.vz -= 14 * dt;
          p.rot += p.vr * dt;
          if (p.z < 0 && floorAt(game.world, p.y)) { p.z = 0; p.vz = -p.vz * 0.4; p.vx *= 0.6; p.vy *= 0.6; }
        } else if (p.k === 'spark') {
          p.vz -= 6 * dt;
        } else {
          p.vx *= 0.98; p.vy *= 0.98;
        }
      } else if (p.k === 'text') {
        p.z += dt * 1.5;
      }
    }
  }

  draw(r) {
    const ctx = r.ctx;
    const v = r.view;
    // smoke and debris first (normal blending)
    for (const p of this.p) {
      const sx = v.sx(p.x, p.y);
      const sy = v.sy(p.x, p.y, p.z);
      const f = p.t / p.life;
      if (p.k === 'smoke') {
        const rad = v.S * p.size * (0.5 + f * 1.4);
        ctx.globalAlpha = 0.35 * (1 - f);
        ctx.fillStyle = '#1a1a22';
        ctx.beginPath();
        ctx.arc(sx, sy, rad, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else if (p.k === 'debris') {
        const s = v.S * p.size;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(p.rot);
        ctx.fillStyle = shade(p.color, 0.6 + 0.5 * Math.abs(Math.sin(p.rot)));
        ctx.globalAlpha = Math.min(1, (1 - f) * 3);
        ctx.fillRect(-s, -s * 0.6, s * 2, s * 1.2);
        ctx.restore();
      }
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.p) {
      const f = p.t / p.life;
      if (p.k === 'spark') {
        const l = 0.04;
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = 1 - f;
        ctx.lineWidth = Math.max(1, v.S * 0.06);
        ctx.beginPath();
        ctx.moveTo(v.sx(p.x, p.y), v.sy(p.x, p.y, p.z));
        ctx.lineTo(v.sx(p.x - p.vx * l, p.y - p.vy * l), v.sy(p.x - p.vx * l, p.y - p.vy * l, p.z - p.vz * l));
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (p.k === 'glow') {
        const s = p.grow ? 0.6 + f * 0.8 : 1;
        r.sprite(p.color, v.sx(p.x, p.y), v.sy(p.x, p.y, p.z), v.S * p.size * s, 1 - f * f);
      } else if (p.k === 'ring') {
        const rad = p.r * (0.2 + f);
        r.groundEllipse(p.x, p.y, rad, rad, p.z);
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = 1 - f;
        ctx.lineWidth = Math.max(1.5, v.S * 0.12 * (1 - f));
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const p of this.p) {
      if (p.k !== 'text') continue;
      const f = p.t / p.life;
      ctx.globalAlpha = 1 - f * f;
      ctx.font = `900 ${Math.round(Math.max(12, v.S * 0.5 * p.scale))}px Orbitron, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      const sx = v.sx(p.x, p.y);
      const sy = v.sy(p.x, p.y, p.z);
      ctx.strokeText(p.s, sx, sy);
      ctx.fillStyle = p.color;
      ctx.fillText(p.s, sx, sy);
      ctx.globalAlpha = 1;
    }
  }
}

export { ZMAX };
