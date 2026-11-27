/**
 * 背景渲染：多层视差 + 动态光照
 * ------------------------------------------------------------------
 * 结构（远 → 近）：
 *   1. 天空      0.02   —— 云会缓慢漂移
 *   2. 远山薄雾  0.08
 *   3. 中景森林  0.26   —— 顶部有空气雾化，避免硬切
 *   4. 近景道具  0.62   —— 树 / 灌木 / 石头，随机分布
 *   5. 地面      1.00   —— 由 world.js 负责
 *   6. 前景枝叶  1.28   —— 压暗虚化，制造景深
 *
 * 所有元素都是插画素材，没有几何图形拼接。
 */
import { GAME_CONFIG } from '../../config/game.config.js';

const W = GAME_CONFIG.meta.width;
const H = GAME_CONFIG.meta.height;
const P = GAME_CONFIG.parallax;

/** 把图片染成某个颜色（保留 alpha），用于雾化/云层 */
function tinted(img, color, alpha = 1) {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.globalAlpha = alpha;
  g.fillStyle = color;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

/** 预渲染：压暗/降饱和，让中景退到角色后面 */
function depthPass(img, darken = 0.16, desat = 0.2) {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  g.globalCompositeOperation = 'saturation';
  g.globalAlpha = desat;
  g.fillStyle = '#8a8a8a';
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'multiply';
  g.globalAlpha = darken;
  g.fillStyle = '#c9d6c0';
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
  return c;
}

/** 预渲染一张柔光贴图：萤火/光斑当作「光」来叠加，不是画圆点 */
function makeGlow(size = 96, color = '255,246,207') {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const r = size / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, `rgba(${color}, 1)`);
  grad.addColorStop(0.28, `rgba(${color}, 0.72)`);
  grad.addColorStop(0.6, `rgba(${color}, 0.2)`);
  grad.addColorStop(1, `rgba(${color}, 0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

export class Background {
  constructor(assets, quality) {
    this.assets = assets;
    this.q = quality;
    this.time = 0;
    this.clouds = [];
    this.fireflies = [];
    this.leaves = [];
    this.props = [];
    this._propSeed = 1234;
    this._prep();
    this._buildClouds();
    this._buildProps();
  }

  _prep() {
    const A = this.assets;
    this.sky = A.get('bg_sky');
    this.far = A.get('bg_far');
    this.midRaw = A.get('bg_forest');
    this.midDusk = A.get('bg_dusk');
    this.mid = this.midRaw ? depthPass(this.midRaw, 0.14, 0.16) : null;
    this.midDuskTinted = this.midDusk ? depthPass(this.midDusk, 0.12, 0.1) : null;
    this.tree = A.get('prop_tree');
    this.bush = A.get('prop_bush');
    this.rock = A.get('prop_rock');
    this.dust = A.get('fx_dust');
    this.cloud = this.dust ? tinted(this.dust, '#fff6e2', 0.92) : null;
    this.glow = makeGlow(96, '255,246,207');
    this.glowWarm = makeGlow(128, '255,214,138');
    this.foreground = this.bush ? tinted(this.bush, '#14301c', 0.85) : null;
  }

  _rand() {
    // 确定性随机：每次刷新布景一致，不闪
    this._propSeed = (this._propSeed * 1664525 + 1013904223) % 4294967296;
    return this._propSeed / 4294967296;
  }

  _buildClouds() {
    const n = 9;
    for (let i = 0; i < n; i++) {
      this.clouds.push({
        x: this._rand() * 2400,
        y: 60 + this._rand() * 420,
        s: 0.55 + this._rand() * 1.5,
        a: 0.22 + this._rand() * 0.3,
        v: 4 + this._rand() * 10,
      });
    }
  }

  _buildProps() {
    const total = Math.max(8, this.q.parallaxProps);
    for (let i = 0; i < total; i++) {
      const kind = this._rand();
      const type = kind < 0.34 ? 'tree' : kind < 0.72 ? 'bush' : 'rock';
      this.props.push({
        type,
        x: (i / total) * W * 1.6 + this._rand() * 90,
        s: type === 'tree' ? 0.75 + this._rand() * 0.5 : 0.55 + this._rand() * 0.5,
        y: type === 'tree' ? -20 - this._rand() * 40 : 0,
        flip: this._rand() > 0.5,
        layer: this._rand() > 0.55 ? 0.78 : 0.62,   // 两种速度，层次更细
      });
    }
    // 前景压暗灌木：只放在屏幕两端，避免遮挡战斗
    this.fgProps = [
      { x: 0.02, s: 1.5, y: 40 },
      { x: 0.72, s: 1.1, y: 30 },
    ];
    for (let i = 0; i < 3; i++) {
      this.leaves.push({
        x: this._rand() * W,
        y: this._rand() * H * 0.7,
        s: 0.05 + this._rand() * 0.07,
        a: 0.25 + this._rand() * 0.4,
        ph: this._rand() * 6.28,
        v: 10 + this._rand() * 26,
      });
    }
    for (let i = 0; i < 16; i++) {
      this.fireflies.push({
        x: this._rand() * W,
        y: 420 + this._rand() * 420,
        ph: this._rand() * 6.28,
        r: 1.6 + this._rand() * 2.6,
        v: 6 + this._rand() * 18,
      });
    }
  }

  update(dt, camera) {
    this.time += dt;
    for (const c of this.clouds) {
      c.x -= c.v * dt;
      if (c.x < -400) c.x += 2800;
    }
    for (const l of this.leaves) {
      l.x -= l.v * dt * 0.4;
      l.y += Math.sin(this.time * 0.8 + l.ph) * 8 * dt;
      if (l.x < -40) l.x = W + 40;
    }
  }

  /**
   * 平铺绘制一层；h 为绘制高度，y 为顶部位置。
   * 关键：相邻两片镜像绘制。原图左右边缘内容不同，直接首尾相接会出现一条
   * 竖直硬缝；镜像后接缝两侧是同一组像素，视觉上完全连续。
   */
  _tile(ctx, img, factor, camera, y, h, alpha = 1, over = 1.15) {
    if (!img) return;
    const w = h * (img.width / img.height) * over;
    const off = -(((camera.x * factor) % w) + w) % w;
    ctx.globalAlpha = alpha;
    let i = 0;
    for (let x = off - w; x < W + w; x += w, i++) {
      if (i % 2 === 1) {
        ctx.save();
        ctx.translate(x + w, y);
        ctx.scale(-1, 1);
        ctx.drawImage(img, 0, 0, w, h);
        ctx.restore();
      } else {
        ctx.drawImage(img, x, y, w, h);
      }
    }
    ctx.globalAlpha = 1;
  }

  draw(ctx, camera, zone) {
    const t = this.time;

    // 1. 天空
    this._tile(ctx, this.sky, P.sky, camera, -60, H + 160, 1, 1.05);

    // 2. 远景薄雾山丘：压在画面下 1/3
    this._tile(ctx, this.far, P.far, camera, 300, H * 0.62, 0.72, 1.1);
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = '#ffeecb';
    ctx.fillRect(0, 380, W, 260);
    ctx.globalAlpha = 1;

    // 3. 中景森林
    const midImg = zone.bg === 'bg_dusk' ? this.midDuskTinted : this.mid;
    const midY = 40;
    const midH = H - 40;
    this._tile(ctx, midImg, P.mid, camera, midY, midH, 1, 1.05);

    // 顶部空气雾：让树冠和天空自然衔接，而不是硬边
    const g = ctx.createLinearGradient(0, 0, 0, 320);
    g.addColorStop(0, 'rgba(255, 246, 222, 0.92)');
    g.addColorStop(0.45, 'rgba(255, 246, 222, 0.35)');
    g.addColorStop(1, 'rgba(255, 246, 222, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, 320);

    // 区域色调
    if (zone.tint) {
      ctx.fillStyle = zone.tint;
      ctx.fillRect(0, 0, W, H);
    }

    // 4. 云影与光柱
    this._drawClouds(ctx, camera);
    this._drawGodRays(ctx, zone);

    // 5. 近景道具（两种速度）
    this._drawProps(ctx, camera);
  }

  _drawClouds(ctx, camera) {
    if (!this.cloud) return;
    for (const c of this.clouds) {
      const x = ((c.x - camera.x * 0.05) % 2600 + 2600) % 2600 - 340;
      const w = 360 * c.s;
      const h = w * (this.cloud.height / this.cloud.width);
      ctx.globalAlpha = c.a;
      ctx.drawImage(this.cloud, x, c.y, w, h);
    }
    ctx.globalAlpha = 1;
  }

  _drawGodRays(ctx, zone) {
    if (!this.q.glow) return;
    const dusk = zone.bg === 'bg_dusk';
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const baseX = 1450;
    const baseY = -140;
    for (let i = 0; i < 4; i++) {
      const sway = Math.sin(this.time * 0.25 + i) * 26;
      const grad = ctx.createLinearGradient(baseX + sway, baseY, baseX - 700 + sway, 900);
      grad.addColorStop(0, dusk ? 'rgba(255, 176, 96, 0.12)' : 'rgba(255, 240, 190, 0.13)');
      grad.addColorStop(1, 'rgba(255, 240, 190, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(baseX + sway - 80 - i * 60, baseY);
      ctx.lineTo(baseX + sway + 80 - i * 60, baseY);
      ctx.lineTo(baseX + sway - 320 - i * 120, 980);
      ctx.lineTo(baseX + sway - 620 - i * 120, 980);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  _drawProps(ctx, camera) {
    const groundY = GAME_CONFIG.meta.groundY;
    for (const p of this.props) {
      const img = p.type === 'tree' ? this.tree : p.type === 'bush' ? this.bush : this.rock;
      if (!img) continue;
      const baseW = p.type === 'tree' ? 440 : p.type === 'bush' ? 260 : 200;
      const w = baseW * p.s;
      const h = w * (img.height / img.width);
      const span = W * 1.6;
      const x = ((p.x - camera.x * p.layer) % span + span) % span - 260;
      if (x < -w - 100 || x > W + w) continue;
      ctx.globalAlpha = p.type === 'tree' ? 0.94 : 0.9;
      const y = p.type === 'tree' ? groundY - h + 30 + p.y : groundY - h + 26;
      if (p.flip) {
        ctx.save();
        ctx.translate(x + w, y);
        ctx.scale(-1, 1);
        ctx.drawImage(img, 0, 0, w, h);
        ctx.restore();
      } else {
        ctx.drawImage(img, x, y, w, h);
      }
    }
    ctx.globalAlpha = 1;

    // 屏幕两端的前景暗部，强化景深
    if (this.foreground) {
      const fw = 520;
      const fh = fw * (this.foreground.height / this.foreground.width);
      ctx.globalAlpha = 0.55;
      ctx.drawImage(this.foreground, -180, 1080 - fh + 80, fw, fh);
      ctx.globalAlpha = 0.4;
      ctx.save();
      ctx.translate(W + 120, 1080 - fh + 80);
      ctx.scale(-1, 1);
      ctx.drawImage(this.foreground, 0, 0, fw, fh);
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }

  /** 空气粒子（萤火/花粉），在角色之后、地面之前绘制 */
  drawAtmosphere(ctx, camera, zone) {
    const dusk = zone.bg === 'bg_dusk';
    // 萤火用抠好的柔光素材缩放，而不是画圆点：保持全插画质感
    const glow = this.glow;
    for (const f of this.fireflies) {
      const x = ((f.x - camera.x * 0.4) % (W + 200) + W + 200) % (W + 200) - 100;
      const y = f.y + Math.sin(this.time * 1.4 + f.ph) * 22;
      const a = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(this.time * 2.2 + f.ph));
      if (glow) {
        const s = f.r * 9;
        ctx.globalAlpha = a * (dusk ? 1 : 0.5);
        ctx.drawImage(glow, x - s / 2, y - s / 2, s, s);
        if (dusk) {
          ctx.globalAlpha = a * 0.22;
          const s2 = f.r * 22;
          ctx.drawImage(glow, x - s2 / 2, y - s2 / 2, s2, s2);
        }
      }
    }
    ctx.globalAlpha = 1;

    // 飘落的叶片（用灌木素材缩小、旋转，不是几何图形）
    if (this.bush) {
      for (const l of this.leaves) {
        const x = (l.x + Math.sin(this.time * 0.9 + l.ph) * 30) % W;
        ctx.save();
        ctx.globalAlpha = l.a;
        ctx.translate(x, l.y + (this.time * l.v) % 260);
        ctx.rotate(Math.sin(this.time + l.ph) * 0.8);
        const s = 160 * l.s;
        ctx.drawImage(this.bush, 0, 0, s, s * (this.bush.height / this.bush.width));
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }
  }
}

export default Background;
