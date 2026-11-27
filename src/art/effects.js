/**
 * 特效系统
 * ------------------------------------------------------------------
 * 全部特效都由「插画素材 + 运动曲线」构成，没有几何图形占位：
 *   dust   落地/急停扬尘     smoke  爆炸余烟
 *   burst  命中爆点           spark  火星（用余烟素材加色混合）
 *   leaf   飘叶               ember  余烬
 * 另外提供飘字（伤害/得分）与屏幕闪白。
 */
import { GAME_CONFIG } from '../../config/game.config.js';

const W = GAME_CONFIG.meta.width;

function easeOut(t) {
  return 1 - Math.pow(1 - t, 3);
}

export class Effects {
  constructor(assets, quality) {
    this.assets = assets;
    this.q = quality;
    this.items = [];
    this.texts = [];
    this.flash = 0;
    this.dustImg = assets.get('fx_dust');
    this.boomImg = assets.get('fx_boom');
  }

  _cap() {
    return Math.round(120 * this.q.particles) + 20;
  }

  spawn(type, x, y, opt = {}) {
    if (this.items.length > this._cap()) this.items.shift();
    const p = {
      type,
      x, y,
      vx: opt.vx || 0,
      vy: opt.vy || 0,
      life: opt.life || 0.6,
      age: 0,
      s0: opt.s0 || 90,
      s1: opt.s1 || (opt.s0 || 90) * 2.1,
      rot: opt.rot || 0,
      vr: opt.vr || 0,
      alpha: opt.alpha === undefined ? 0.85 : opt.alpha,
      tint: opt.tint || null,
      add: !!opt.add,
      gravity: opt.gravity || 0,
      flip: Math.random() > 0.5,
    };
    this.items.push(p);
    return p;
  }

  /** 落地/奔跑扬尘 */
  dust(x, y, { scale = 1, count = 1, dir = -1 } = {}) {
    for (let i = 0; i < count; i++) {
      this.spawn('dust', x + (Math.random() - 0.5) * 60 * scale, y - 10, {
        vx: dir * (60 + Math.random() * 90),
        vy: -20 - Math.random() * 50,
        life: 0.5 + Math.random() * 0.35,
        s0: 90 * scale,
        s1: 230 * scale,
        alpha: 0.5,
        gravity: -20,
      });
    }
  }

  /** 武器命中爆点 */
  hitBurst(x, y, { scale = 1, fire = false } = {}) {
    this.spawn('burst', x, y, {
      s0: 70 * scale,
      s1: 190 * scale,
      life: 0.24,
      add: true,
      rot: Math.random() * 3,
    });
    for (let i = 0; i < 4; i++) {
      this.spawn('spark', x, y, {
        vx: (Math.random() - 0.5) * 320 * scale,
        vy: -80 - Math.random() * 240,
        life: 0.35 + Math.random() * 0.25,
        s0: 26 * scale,
        s1: 10 * scale,
        alpha: 0.9,
        add: true,
        gravity: 900,
      });
    }
    if (fire) this.spawn('smoke', x, y, { s0: 90, s1: 220, life: 0.7, alpha: 0.5, vy: -30 });
  }

  explosion(x, y, { scale = 1 } = {}) {
    this.spawn('burst', x, y, { s0: 120 * scale, s1: 420 * scale, life: 0.5, add: false, rot: Math.random() * 6 });
    this.spawn('smoke', x, y - 20, { s0: 140 * scale, s1: 380 * scale, life: 0.9, alpha: 0.55, vy: -50 });
    for (let i = 0; i < 6; i++) {
      this.spawn('spark', x, y, {
        vx: (Math.random() - 0.5) * 620,
        vy: -160 - Math.random() * 380,
        life: 0.5 + Math.random() * 0.4,
        s0: 34 * scale,
        s1: 8,
        add: true,
        gravity: 1100,
      });
    }
    this.flash = Math.max(this.flash, 0.16);
  }

  /** 拾取：向上飘的小光点 */
  pickup(x, y, tint = '#ffe9a0') {
    for (let i = 0; i < 3; i++) {
      this.spawn('spark', x + (Math.random() - 0.5) * 40, y, {
        vx: (Math.random() - 0.5) * 90,
        vy: -120 - Math.random() * 90,
        life: 0.55,
        s0: 22,
        s1: 6,
        add: true,
      });
    }
  }

  /** 飘字：伤害 / 连击 / 得分 */
  text(x, y, str, { color = '#fff6d8', size = 46, life = 0.9, vy = -110 } = {}) {
    this.texts.push({ x, y, str, color, size, life, age: 0, vy });
    if (this.texts.length > 24) this.texts.shift();
  }

  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.items.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      p.rot += p.vr * dt;
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.age += dt;
      t.y += t.vy * dt;
      t.vy *= 0.92;
      if (t.age >= t.life) this.texts.splice(i, 1);
    }
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 1.6);
  }

  draw(ctx) {
    for (const p of this.items) {
      const k = p.age / p.life;
      const s = p.s0 + (p.s1 - p.s0) * easeOut(k);
      const a = p.alpha * (1 - k);
      const img = p.type === 'burst' ? this.boomImg : this.dustImg;
      if (!img) continue;
      const w = s;
      const h = s * (img.height / img.width);
      ctx.save();
      ctx.globalAlpha = a;
      if (p.add) ctx.globalCompositeOperation = 'lighter';
      ctx.translate(p.x, p.y);
      if (p.rot) ctx.rotate(p.rot);
      if (p.flip) ctx.scale(-1, 1);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      ctx.restore();
    }

    // 飘字
    ctx.textAlign = 'center';
    for (const t of this.texts) {
      const k = t.age / t.life;
      const a = k < 0.15 ? k / 0.15 : 1 - Math.max(0, (k - 0.65) / 0.35);
      const scale = k < 0.18 ? 0.7 + (k / 0.18) * 0.45 : 1.1 - Math.min(0.1, (k - 0.18) * 0.3);
      ctx.save();
      ctx.globalAlpha = Math.max(0, a);
      ctx.translate(t.x, t.y);
      ctx.scale(scale, scale);
      ctx.font = `900 ${t.size}px "Arial Rounded MT Bold", "Trebuchet MS", sans-serif`;
      ctx.lineWidth = Math.max(4, t.size * 0.16);
      ctx.strokeStyle = 'rgba(58, 32, 16, 0.9)';
      ctx.lineJoin = 'round';
      ctx.strokeText(t.str, 0, 0);
      ctx.fillStyle = t.color;
      ctx.fillText(t.str, 0, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /** 屏幕闪白（爆炸/受击） */
  drawFlash(ctx) {
    if (this.flash <= 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = this.flash;
    ctx.fillStyle = '#ffe9c4';
    ctx.fillRect(0, 0, W, GAME_CONFIG.meta.height);
    ctx.restore();
  }
}

export default Effects;
