/**
 * 角色 / 单位渲染
 * ------------------------------------------------------------------
 * 所有单位都来自整张插画素材，绘制时只做「整体变换」（位移、倾斜、挤压、
 * 高光叠加），不拼几何图形。血条用木框素材 + 渐变填充，保证和 UI 同一套语言。
 */
import { GAME_CONFIG } from '../../config/game.config.js';

const W = GAME_CONFIG.meta.width;
const H = GAME_CONFIG.meta.height;

function tintCanvas(img, color, alpha = 1) {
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

export class CharacterArt {
  constructor(assets) {
    this.a = assets;
    this.frames = [0, 1, 2, 3].map((i) => assets.get('hero_' + i)).filter(Boolean);
    // 受击闪白：只是把角色整体提亮，不能盖住造型（之前 75% 红会变成红色剪影）
    this.heroFlash = this.frames.map((f) => tintCanvas(f, '#fff6ea', 0.45));
    this.heroDead = this.frames.map((f) => tintCanvas(f, '#4a3a3a', 0.55));
    this.barFrame = assets.get('ui_barframe');
    this.img = {
      goblin: assets.get('enemy_goblin'),
      archer: assets.get('enemy_archer'),
      bomber: assets.get('enemy_bomber'),
      plant: assets.get('enemy_plant'),
      boss: assets.get('boss_cyclops'),
      coin: assets.get('pick_coin'),
      gem: assets.get('pick_gem'),
      heart: assets.get('pick_heart'),
      shield: assets.get('pick_shield'),
      axe: assets.get('proj_axe'),
      fire: assets.get('proj_fire'),
      arrow: assets.get('proj_arrow'),
      dust: assets.get('fx_dust'),
    };
    this.enemyFlash = {};
    for (const k of ['goblin', 'archer', 'bomber', 'plant', 'boss']) {
      if (this.img[k]) this.enemyFlash[k] = tintCanvas(this.img[k], '#fff2d0', 0.7);
    }
  }

  /** 底部对齐绘制，返回实际绘制宽高 */
  sprite(ctx, img, x, y, h, { flip = false, alpha = 1, rot = 0, sx = 1, sy = 1 } = {}) {
    if (!img) return { w: 0, h: 0 };
    const w = h * (img.width / img.height);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    ctx.scale(flip ? -sx : sx, sy);
    ctx.drawImage(img, -w / 2, -h, w, h);
    ctx.restore();
    return { w, h };
  }

  /** 柔和落地投影 */
  shadow(ctx, x, y, w, alpha = 0.28) {
    const g = ctx.createRadialGradient(x, y, w * 0.05, x, y, w * 0.5);
    g.addColorStop(0, `rgba(26, 18, 10, ${alpha})`);
    g.addColorStop(0.55, `rgba(26, 18, 10, ${alpha * 0.55})`);
    g.addColorStop(1, 'rgba(26, 18, 10, 0)');
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.26);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** 圆角矩形路径（血条内槽用；不依赖 ctx.roundRect，老一点的浏览器也能跑） */
  _roundRect(ctx, x, y, w, h, r) {
    const rr = Math.max(0, Math.min(Math.min(w, h) / 2, r));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.arcTo(x + w, y, x + w, y + rr, rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
    ctx.lineTo(x + rr, y + h);
    ctx.arcTo(x, y + h, x, y + h - rr, rr);
    ctx.lineTo(x, y + rr);
    ctx.arcTo(x, y, x + rr, y, rr);
    ctx.closePath();
  }

  /** 血条：木框 + 渐变填充 + 受伤残影 */
  /**
   * 血条：木框素材 + 内槽填充
   * 之前把木框画在填充**上面**，框是不透明木板，直接把血条盖住了
   * （场上看只有一块木头）。正确顺序是「木框 → 内槽里再填血」。
   */
  bar(ctx, x, y, w, h, ratio, { color = '#7ed957', dark = '#2f6b2a', hue = 0 } = {}) {
    const r = Math.max(0, Math.min(1, ratio));
    const frame = this.barFrame;
    // 木框内槽在素材里的相对位置（逐行扫暗棕连通段量出来的，再各留 1% 余量
    // 免得血条的圆角糊到内圈米色亮边上）
    const SLOT_L = 0.128, SLOT_R = 0.872, SLOT_T = 0.340, SLOT_B = 0.638;
    let fw, fh, fx, fy;
    if (frame) {
      fw = w / (SLOT_R - SLOT_L);
      fh = fw * (frame.height / frame.width);
      fx = x - fw * SLOT_L;
      fy = y + h / 2 - fh * ((SLOT_T + SLOT_B) / 2);
      ctx.drawImage(frame, fx, fy, fw, fh);
    } else {
      fw = w; fh = h; fx = x; fy = y;
    }
    const ix = fx + fw * SLOT_L;
    const iy = fy + fh * SLOT_T;
    const iw = fw * (SLOT_R - SLOT_L);
    const ih = fh * (SLOT_B - SLOT_T);
    if (r <= 0.004) return;

    const grad = ctx.createLinearGradient(0, iy, 0, iy + ih);
    if (hue === 1) {
      grad.addColorStop(0, '#ffd98a');
      grad.addColorStop(0.45, '#ff7b3a');
      grad.addColorStop(1, '#b8341a');
    } else {
      grad.addColorStop(0, '#c9fa8c');
      grad.addColorStop(0.5, color);
      grad.addColorStop(1, dark);
    }
    ctx.save();
    ctx.fillStyle = grad;
    const fwPx = Math.max(ih * 0.55, iw * r);
    this._roundRect(ctx, ix, iy, fwPx, ih, ih / 2);
    ctx.fill();
    // 顶部高光，让血条有圆柱感
    ctx.globalAlpha = 0.32;
    ctx.fillStyle = '#ffffff';
    this._roundRect(ctx, ix + ih * 0.3, iy + ih * 0.16, Math.max(0, fwPx - ih * 0.6), ih * 0.24, ih * 0.12);
    ctx.fill();
    ctx.restore();
  }

  /** 主角 */
  drawHero(ctx, p, time) {
    const cfg = GAME_CONFIG.player;
    const h = cfg.scaleH * (p.duck ? 0.9 : 1);
    const grounded = p.onGround;
    // 起伏只保留单频、小振幅：多一个二倍频的挤压会让角色看起来在高频颤抖
    const bob = grounded ? Math.sin(p.runPhase * Math.PI * 2) * 4 : 0;
    // 玩家实体的纵向基准是脚底 feetY（世界/屏幕坐标由调用方决定）
    const py = (p.feetY !== undefined ? p.feetY : p.y);
    const frameIdx = Math.floor(p.runPhase * this.frames.length) % Math.max(1, this.frames.length);
    const img = this.frames[frameIdx];
    if (!img) return;

    this.shadow(ctx, p.x, py + 6, h * 0.9, grounded ? 0.3 : 0.16);
    const tilt = p.duck ? 0.03 : (p.sprinting ? -0.055 : p.braking ? 0.07 : 0);
    const jumpTilt = grounded ? 0 : Math.max(-0.16, Math.min(0.12, -p.vy / 8000));
    const flash = p.hurtTimer > 0 && Math.floor(p.hurtTimer * 20) % 2 === 0;

    // 护盾光环
    if (p.shield > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.35 + 0.15 * Math.sin(time * 6);
      const g = ctx.createRadialGradient(p.x, py - h * 0.45, h * 0.1, p.x, py - h * 0.45, h * 0.85);
      g.addColorStop(0, 'rgba(120, 220, 255, 0)');
      g.addColorStop(0.7, 'rgba(120, 220, 255, 0.25)');
      g.addColorStop(1, 'rgba(120, 220, 255, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, py - h * 0.45, h * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    this.sprite(ctx, flash ? this.heroFlash[frameIdx] : (p.dead ? this.heroDead[frameIdx] : img),
      p.x, py + bob, h, {
        alpha: p.invuln > 0 && !p.dead && Math.floor(p.invuln * 14) % 2 === 0 ? 0.55 : 1,
        rot: tilt + jumpTilt,
        sy: p.duck ? 0.94 : 1 + (grounded ? Math.sin(p.runPhase * Math.PI * 2 + 1.1) * 0.008 : 0),
      });

    // 残血警示：屏幕边缘红色脉动由 UI 负责，这里只给脚下加一点很淡的红光
    if (p.hp / p.maxHp < 0.3 && !p.dead) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.07 + 0.05 * Math.sin(time * 7);
      ctx.fillStyle = '#ff4d2e';
      ctx.beginPath();
      ctx.ellipse(p.x, py - 10, h * 0.4, h * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  /** 敌人 */
  drawEnemy(ctx, e, time) {
    const img = this.img[e.type];
    if (!img) return;
    const h = e.drawH;
    const grounded = e.type === 'goblin' || e.type === 'plant' || e.type === 'archer';
    if (grounded) this.shadow(ctx, e.x, e.groundY + 4, h * 0.7, 0.24);

    let bob = 0;
    let rot = 0;
    let sy = 1;
    if (e.type === 'bomber') {
      bob = Math.sin(time * 3 + e.seed) * 16;
      rot = Math.sin(time * 2.2 + e.seed) * 0.1;
    } else if (e.type === 'plant') {
      rot = Math.sin(time * 1.8 + e.seed) * 0.07;
      sy = 1 + Math.sin(time * 2.6 + e.seed) * 0.03;
    } else {
      const t = e.walkPhase * Math.PI * 2;
      bob = grounded && e.type === 'goblin' ? Math.abs(Math.sin(t)) * -10 : 0;
      rot = e.type === 'goblin' ? Math.sin(t) * 0.05 : Math.sin(time * 1.4 + e.seed) * 0.03;
    }
    // 精英怪：脚下一圈缓慢转动的金色气场（纯光效，不改变造型）
    if (e.elite && !e.dying) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.2 + 0.08 * Math.sin(time * 5 + e.seed);
      const r = h * 0.42;
      const g = ctx.createRadialGradient(e.x, e.groundY - h * 0.42, r * 0.2, e.x, e.groundY - h * 0.42, r);
      g.addColorStop(0, 'rgba(255, 214, 120, 0.55)');
      g.addColorStop(1, 'rgba(255, 180, 60, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(e.x, e.groundY - h * 0.42, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (e.hurtFlash > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.5;
      this.sprite(ctx, this.enemyFlash[e.type] || img, e.x, e.groundY + bob, h, {
        flip: e.facingRight, rot, sy,
      });
      ctx.restore();
    }
    this.sprite(ctx, img, e.x, e.groundY + bob, h, {
      flip: e.facingRight,
      rot,
      sy,
      alpha: e.dying ? Math.max(0, e.deathTimer / 0.4) : 1,
    });

    // 敌人小血条（BOSS 由顶部 UI 承担）
    if (e.type !== 'boss' && e.hp < e.maxHp && !e.dying) {
      const bw = Math.max(80, h * 0.62);
      this.bar(ctx, e.x - bw / 2, e.groundY - h - 34, bw, 18, e.hp / e.maxHp, {
        color: '#ff6b4a', dark: '#8c2317', hue: 1,
      });
    }
  }

  /** BOSS：额外绘制眼睛红光与呼吸缩放 */
  drawBoss(ctx, b, time) {
    const img = this.img.boss;
    if (!img) return;
    const breathe = 1 + Math.sin(time * 1.6) * 0.014;
    this.shadow(ctx, b.x, b.groundY + 8, b.drawH * 0.9, 0.34);
    const flash = b.hurtFlash > 0;
    this.sprite(ctx, flash ? this.enemyFlash.boss : img, b.x, b.groundY, b.drawH, {
      flip: b.facingRight,
      rot: Math.sin(time * 1.2) * 0.012 + (b.slamTimer > 0 ? -0.08 : 0),
      sy: breathe,
    });
    if (b.rage) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.16 + 0.08 * Math.sin(time * 8);
      ctx.fillStyle = '#ff5a2a';
      ctx.beginPath();
      ctx.ellipse(b.x, b.groundY - b.drawH * 0.55, b.drawH * 0.3, b.drawH * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  /** 拾取物 */
  drawPickup(ctx, it, time) {
    const img = this.img[it.kind];
    if (!img) return;
    const s = it.drawH;
    const bob = Math.sin(time * 3.4 + it.seed) * 8;
    if (it.kind === 'coin' || it.kind === 'gem') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.16 + 0.1 * Math.sin(time * 4 + it.seed);
      ctx.fillStyle = it.kind === 'gem' ? '#ff8ab0' : '#ffd76a';
      ctx.beginPath();
      ctx.arc(it.x, it.y + bob, s * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    this.sprite(ctx, img, it.x, it.y + bob + s / 2, s, {
      rot: Math.sin(time * 2 + it.seed) * 0.06,
      sy: it.kind === 'heart' ? 1 + Math.sin(time * 5 + it.seed) * 0.05 : 1,
    });
  }

  /** 弹道 */
  drawProjectile(ctx, b, time) {
    if (b.kind === 'axe') {
      this.sprite(ctx, this.img.axe, b.x, b.y, b.drawH, { rot: b.rot, flip: true });
      return;
    }
    if (b.kind === 'fire') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.35;
      const g = ctx.createRadialGradient(b.x, b.y, 4, b.x, b.y, b.drawH * 0.9);
      g.addColorStop(0, 'rgba(255, 220, 140, 0.9)');
      g.addColorStop(1, 'rgba(255, 120, 40, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.drawH * 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      const s = b.drawH * (1 + Math.sin(time * 26 + b.seed) * 0.06);
      this.sprite(ctx, this.img.fire, b.x, b.y + s / 2, s, { rot: b.rot });
      return;
    }
    if (b.kind === 'arrow') {
      const ang = Math.atan2(b.vy, b.vx);
      this.sprite(ctx, this.img.arrow, b.x, b.y, b.drawH, { rot: ang + Math.PI, flip: true });
      return;
    }
    if (b.kind === 'rock') {
      // BOSS 投掷的巨石：用场景石头素材旋转飞行
      const rock = this.a.get('prop_rock');
      if (rock) this.sprite(ctx, rock, b.x, b.y + b.drawH / 2, b.drawH, { rot: b.rot, flip: true });
      return;
    }
    if (b.kind === 'firepot') {
      // 炸弹兵的火罐：复用火焰瓶素材，引信越短抖得越厉害
      const jitter = b.fuse < 0.5 ? Math.sin(b.fuse * 60) * 0.12 : 0;
      this.sprite(ctx, this.img.fire, b.x, b.y + b.drawH / 2, b.drawH, { rot: b.rot + jitter });
    }
  }

  /** 场景里用到的通用贴图（世界装饰） */
  drawTree(ctx, x, y, h, flip = false, alpha = 1) {
    this.sprite(ctx, this.a.get('prop_tree'), x, y, h, { flip, alpha });
  }
}

export default CharacterArt;
