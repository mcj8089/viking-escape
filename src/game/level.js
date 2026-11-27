/**
 * 关卡地形
 * ------------------------------------------------------------------
 * 无限向右延伸：随着镜头推进按需生成地面段、浮空草台和装饰。
 * 生成是确定性的（固定种子），同一局重开手感一致。
 *
 * 地形节奏（这是「全程一个高度」的解法）：
 *   - 普通地面段：平坦跑道，偶尔一块孤岛；
 *   - **上升岛链**：3~5 座岛按抛物线抬到 180~370px 高再落回，金币串沿脊线排布，
 *     顶端岛给宝石 —— 走上面更赚、更安全，但失手会掉回地面；
 *   - **峡谷**：地面断开 430~680px，坑内串 2~3 块踏脚岛，必须连跳通过；
 *   - 两种特征按「距离」安排而不是纯概率，保证不会连着两屏都是平路。
 */
import { GAME_CONFIG } from '../../config/game.config.js';

const GROUND = GAME_CONFIG.meta.groundY;
const W_CFG = GAME_CONFIG.world;

/** 区间随机 */
function between(r, [a, b]) {
  return a + r() * (b - a);
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Level {
  constructor(seed = 20261023) {
    this.seed = seed;
    this.reset();
  }

  reset() {
    this.rand = mulberry32(this.seed);
    this.segments = [];
    this.platforms = [];
    this.decor = [];
    /** 岛上的战利品点位，由 engine 消费后生成拾取物 */
    this.lootSpots = [];
    this.cursor = 0;
    this.nextCanyon = W_CFG.canyonFirstAt;
    this.nextChain = W_CFG.chainFirstAt;
    this._addSegment(0, 1600, GROUND);
    this._addDecorFor(this.segments[0]);
  }

  _addSegment(x, w, y) {
    this.segments.push({ x, w, y });
  }

  _addDecorFor(seg) {
    const step = 430;
    for (let x = seg.x + 90; x < seg.x + seg.w - 60; x += step + this.rand() * 180) {
      const r = this.rand();
      this.decor.push({
        x,
        y: seg.y + 6,
        h: 70 + this.rand() * 70,
        type: r > 0.72 ? 'rock' : 'bush',
        flip: this.rand() > 0.5,
      });
    }
  }

  /** 一块孤岛（保底纵向变化） */
  _addLonePlatform(seg) {
    const pw = 250 + this.rand() * 210;
    const px = seg.x + 70 + this.rand() * Math.max(40, seg.w - pw - 70);
    // 抬升不超过单跳高度（约 282px）的 8 成：否则从地面怎么跳都上不去，
    // 玩家只会反复撞在岛的下沿再掉回来
    const lift = 150 + this.rand() * 80;
    this.platforms.push({ x: px, y: GROUND - lift, w: pw, ladder: this.rand() > 0.6 });
    this._lootOn(px, pw, GROUND - lift, 2, this.rand() > 0.82);
  }

  /**
   * 上升岛链：3~5 座岛沿抛物线抬升再落下
   * 每座岛都排金币，最高处补一颗宝石
   */
  _addChain(seg) {
    const n = 4 + Math.floor(this.rand() * 2);        // 4~5 座
    const pw = between(this.rand, W_CFG.chainIslandW);
    const step = pw + between(this.rand, W_CFG.chainGap);   // 空隙一次跳跃可过
    const span = step * n;
    const startX = seg.x + Math.max(110, (seg.w - span) * 0.5);
    const peak = between(this.rand, W_CFG.chainPeak);
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0 : i / (n - 1);
      const arc = Math.sin(t * Math.PI);
      const lift = 120 + arc * peak + (this.rand() - 0.5) * 22;
      const px = startX + i * step;
      this.platforms.push({
        x: px,
        y: GROUND - lift,
        w: pw,
        ladder: i === 0 && this.rand() > 0.55,
        chain: true,
      });
      const isTop = arc > 0.78;
      this._lootOn(px, pw, GROUND - lift, isTop ? 3 : 2, isTop && this.rand() < 0.8);
    }
  }

  _lootOn(px, pw, topY, coins, gem) {
    for (let c = 0; c < coins; c++) {
      const f = coins === 1 ? 0.5 : 0.26 + 0.48 * (c / (coins - 1));
      this.lootSpots.push({ x: px + pw * f, y: topY - 64, kind: 'coin' });
    }
    if (gem) this.lootSpots.push({ x: px + pw * 0.5, y: topY - 128, kind: 'gem' });
  }

  /** 峡谷：地面断开，坑内串 2~3 块踏脚岛（间距都在一次跳跃范围内） */
  _addCanyon(x) {
    const gap = between(this.rand, [W_CFG.canyonWidthMin, W_CFG.canyonWidthMax]);
    const n = gap > 530 ? 3 : 2;
    const slot = gap / n;
    for (let i = 0; i < n; i++) {
      const pw = Math.min(slot - 60, 150 + this.rand() * 70);
      const px = x + slot * i + (slot - pw) * 0.5;
      // 坑内踏脚岛：中间那块略高，形成一上一下的节奏
      const lift = 100 + Math.sin(((i + 0.5) / n) * Math.PI) * 70;
      this.platforms.push({
        x: px,
        y: GROUND - lift,
        w: pw,
        ladder: false,
        canyon: true,
      });
      this._lootOn(px, pw, GROUND - lift, 1, this.rand() < 0.35);
    }
    this.cursor += gap;
  }

  /** 按镜头位置补地形 */
  extend(cameraX, elapsed, zone) {
    const limit = cameraX + GAME_CONFIG.meta.width + 1600;
    let guard = 0;
    while (this.cursor < limit && guard++ < 40) {
      const canFeature = elapsed > 8 && this.cursor > 2200;

      // 1) 峡谷：按距离排，不靠纯概率，避免长时间没有纵向变化
      if (canFeature && this.cursor >= this.nextCanyon) {
        this._addCanyon(this.cursor);
        this.nextCanyon = this.cursor + between(this.rand, [W_CFG.canyonEveryMin, W_CFG.canyonEveryMax]);
        continue;
      }

      // 2) 普通地面段（轮到岛链时把这一段加宽，保证 4~5 座岛排得下）
      const chainDue = canFeature && this.cursor >= this.nextChain;
      const w = chainDue ? 1780 + this.rand() * 420 : 640 + this.rand() * 420;
      const seg = { x: this.cursor, w, y: GROUND };
      this._addSegment(seg.x, seg.w, seg.y);
      this._addDecorFor(seg);

      // 3) 岛链 / 孤岛
      if (chainDue) {
        this._addChain(seg);
        this.nextChain = this.cursor + between(this.rand, [W_CFG.chainEveryMin, W_CFG.chainEveryMax]);
      } else if (this.rand() < zone.platformRate * 0.8) {
        this._addLonePlatform(seg);
      }

      this.cursor += w;
    }

    // 清理远离镜头的对象，控制内存
    const cut = cameraX - 900;
    if (this.segments.length > 14) this.segments = this.segments.filter((s) => s.x + s.w > cut);
    if (this.platforms.length > 30) this.platforms = this.platforms.filter((p) => p.x + p.w > cut);
    if (this.decor.length > 90) this.decor = this.decor.filter((d) => d.x > cut);
    if (this.lootSpots.length > 60) this.lootSpots = this.lootSpots.filter((l) => l.x > cut);
  }

  /** 某世界坐标处的地面高度；落在断崖返回 null */
  groundAt(x) {
    for (const s of this.segments) {
      if (x >= s.x && x <= s.x + s.w) return s.y;
    }
    return null;
  }

  /**
   * 找到脚下最近的平台（用于落地判定）
   * 可站宽度 = p.w + 左右各 islandLip。这个值必须和渲染层画的站立面一致：
   * 以前这里内缩 6px，而岛图比碰撞盒每边宽 46px，于是岛边缘有一圈
   * 「看着是草、踩上去是空气」的假草边，玩家会觉得跳上岛又掉下去。
   */
  platformBelow(x, prevFeet, feet) {
    let best = null;
    const lip = W_CFG.islandLip;
    for (const p of this.platforms) {
      if (x < p.x - lip || x > p.x + p.w + lip) continue;
      if (prevFeet <= p.y + 6 && feet >= p.y && (!best || p.y < best.y)) {
        best = p;
      }
    }
    return best;
  }

  /** 保证 [x, x+w] 是实地：BOSS 竞技场不能开在峡谷上 */
  ensureGround(x, w) {
    const covered = this.segments.some((s) => s.x <= x + 20 && s.x + s.w >= x + w - 20);
    if (covered) return;
    this.segments = this.segments.filter((s) => s.x + s.w <= x || s.x >= x + w);
    this.platforms = this.platforms.filter((p) => p.x + p.w <= x || p.x >= x + w);
    this.segments.push({ x, w, y: GROUND });
    this.segments.sort((a, b) => a.x - b.x);
  }

  /** 生成点时取一个可站立高度：优先地面，其次平台；悬空返回 null */
  spawnY(x) {
    const g = this.groundAt(x);
    const p = this.platforms.find((pl) => x > pl.x + 24 && x < pl.x + pl.w - 24);
    if (g !== null) {
      // 有岛的段落里，三分之一的敌人站在岛上，逼玩家处理高处威胁
      if (p && Math.random() < 0.34) return p.y;
      return g;
    }
    return p ? p.y : null;
  }
}

export default Level;
