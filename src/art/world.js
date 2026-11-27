/**
 * 场景地形渲染
 * ------------------------------------------------------------------
 * 地面是一张横向可铺的草皮条带（左右没有端头），按「相邻镜像」铺开，
 * 接缝处互为镜像所以不会出现硬竖线；浮空草台是一整张浮空岛插画，
 * 整张缩放绘制，**不做横向切片**——之前切立体土块会切出半个石头/半块地。
 *
 * 草皮顶线高度用离屏 canvas 采样 alpha 自动测出来，绘制时把这条线
 * 精确对齐到碰撞面（GROUND / platform.y），保证脚不会陷进草里。
 */
import { GAME_CONFIG } from '../../config/game.config.js';

const W = GAME_CONFIG.meta.width;
const H = GAME_CONFIG.meta.height;
const GROUND = GAME_CONFIG.meta.groundY;

/**
 * prop_ground.png 现在只到「泥土带结束、大石块行开始」为止（tools/prep_terrain.py
 * 裁掉大石块那一排：它的顶边几乎是一条直线，落进屏幕底部时会被读成一条
 * 又亮又直的色带）。再往下没有素材了，土层由画布上的渐变接下去。
 */
/** 土层渐变的延伸长度（世界坐标），远大于屏幕，保证任何镜头高度都填满 */
const GROUND_SKIRT_DST = 620;

/**
 * 浮空岛：草面前沿（玩家站立的那条线）在整张图高度的比例。
 * 岛是「侧视 + 微俯视」，草面有一个前沿厚度，实测前沿下沿在 0.42 附近；
 * 取小会让岛整体下沉、玩家浮在半空，取大会让玩家陷进草里。
 */
const ISLAND_SURFACE = 0.42;

/**
 * 岛素材在「站立线」那一行上，不透明像素横向占整图宽度的比例（实测 0.945）。
 * 岛的上表面是个椭圆，左右两端会向上翘，所以站立线处的宽度略小于图宽。
 * 画岛时用它反推缩放：让**站立面的可见宽度**正好等于碰撞宽度 p.w + 2*lip，
 * 这就是「看到多宽就能站多宽」，不会再有踩在草上却掉下去的假草边。
 */
const ISLAND_SPAN = 0.945;
/** 岛视觉在碰撞盒左右各多出的像素（与 config.world.islandLip 必须一致） */
const ISLAND_LIP = GAME_CONFIG.world.islandLip;

export class WorldArt {
  constructor(assets) {
    this.a = assets;
    this.ground = assets.get('prop_ground');
    this.island = assets.get('prop_island');
    this.rock = assets.get('prop_rock');
    this.bush = assets.get('prop_bush');
    this.ladder = assets.get('prop_ladder');
    // 草皮顶线（相对高度）。采样失败时退回经验值
    this.surface = this.ground ? this._surfaceRatio(this.ground) : 0.24;
    // 主体截面颜色（土色）：镜头抬高、条带下缘露出来时，用它往下延伸土层
    this.soil = this.ground ? this._soilColors(this.ground) : null;
  }

  /**
   * 采样主体最后一排的颜色，作为「土层继续向下」的渐变起点。
   * 素材底部还有一段预生成的裙边，但它的顶色和截面永远对不齐 ——
   * 镜头一抬高就能看到一条笔直的浅色横带。所以裙边不再画素材，
   * 改成用这里的土色在画布上现拉一条渐变，接缝由代码负责，天然对齐。
   */
  _soilColors(img) {
    const fallback = { top: 'rgb(104,74,44)', mid: 'rgb(86,60,34)', bot: 'rgb(58,40,22)' };
    try {
      const bodyH = img.height;
      const rows = 6;
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = rows;
      const g = c.getContext('2d');
      g.drawImage(img, 0, bodyH - rows, img.width, rows, 0, 0, img.width, rows);
      const data = g.getImageData(0, 0, img.width, rows).data;
      let r = 0, gg = 0, b = 0, n = 0;
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < img.width; x++) {
          const i = (y * img.width + x) * 4;
          if (data[i + 3] < 200) continue;
          r += data[i];
          gg += data[i + 1];
          b += data[i + 2];
          n++;
        }
      }
      if (!n) return fallback;
      r = Math.round(r / n);
      gg = Math.round(gg / n);
      b = Math.round(b / n);
      const mix = (k) => `rgb(${Math.round(r * k)},${Math.round(gg * k)},${Math.round(b * k)})`;
      return { top: mix(1.0), mid: mix(0.84), bot: mix(0.56) };
    } catch (e) {
      return fallback;
    }
  }

  /** 采样若干列的第一条不透明像素，取中位数 = 平整草面所在的相对高度 */
  _surfaceRatio(img) {
    try {
      // 只扫上面一小段（草面一定在 60% 高度以内），原始分辨率采样：
      // 缩图会把草叶的边缘糊下去，测出来的顶线偏低，草面就会高过碰撞面
      const sw = img.width;
      const sh = img.height;
      const scan = Math.floor(sh * 0.6);
      const c = document.createElement('canvas');
      c.width = sw;
      c.height = scan;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, sw, sh, 0, 0, sw, scan);
      const data = g.getImageData(0, 0, sw, scan).data;
      // 与 tools/prep_terrain.py 用同一套取法：几个固定列的第一条不透明像素取最小值
      const cols = [0.3, 0.4, 0.5, 0.6, 0.7].map((f) => Math.floor(sw * f));
      let best = scan;
      for (const x of cols) {
        for (let y = 0; y < scan; y++) {
          if (data[(y * sw + x) * 4 + 3] > 140) {
            if (y < best) best = y;
            break;
          }
        }
      }
      // best 是在压缩后的扫描空间里量到的，按扫描行数归一才是图片比例
      return best >= scan ? 0.24 : best / scan;
    } catch (e) {
      return 0.24;
    }
  }

  /**
   * 铺草皮带
   * ------------------------------------------------------------------
   * 以**世界坐标**为锚点排块：第 n 块固定覆盖世界 x ∈ [n*tileW, (n+1)*tileW)。
   * 之前是「屏幕左端减一个随机偏移再往后累加」，一旦偏移量把起点推到段外，
   * 循环就可能只跑一两次、只铺出小半截，屏幕右半边直接没有地面，背景的浅色
   * 雾就从缺口里透出来 —— 看起来就是一条突兀的浅米色横带。用世界锚点格网
   * 之后，块序号随镜头连续变化，覆盖范围由区间算出来，不会缺块也不会多画。
   *
   * @param sx      段左端（屏幕坐标）
   * @param w       段宽
   * @param top     草面所在的 y（碰撞面）
   * @param depth   草面往下露出的厚度
   * @param worldX  段左端（世界坐标），用于对齐格网
   */
  _tileGround(ctx, sx, w, top, depth, worldX) {
    const img = this.ground;
    if (!img || w <= 0) return;
    // 主体 = 图里去掉底部裙边的那部分；裙边单独往下拉伸去填满屏幕底部
    const bodyH = img.height;
    const scale = depth / Math.max(0.2, bodyH * (1 - this.surface));
    const tileH = bodyH * scale;
    const tileW = img.width * scale;
    const y = top - this.surface * tileH;

    // 覆盖 [worldX, worldX + w] 需要哪几块：两头各多留一块盖住亚像素缝
    const n0 = Math.floor(worldX / tileW) - 1;
    const n1 = Math.floor((worldX + w) / tileW) + 1;
    for (let n = n0; n <= n1; n++) {
      const tx = n * tileW - worldX + sx;          // 块左端（屏幕坐标）
      if (tx > sx + w || tx + tileW < sx) continue; // 完全在段外，跳过
      const flip = ((n % 2) + 2) % 2 === 1;         // 相邻镜像，接缝处互为镜像
      ctx.save();
      if (flip) {
        ctx.translate(tx + tileW, 0);
        ctx.scale(-1, 1);
      } else {
        ctx.translate(tx, 0);
      }
      // 多画 0.6px 与相邻块重叠：避免亚像素取整在前一块右缘留出头发丝般的缝
      ctx.drawImage(img, 0, 0, img.width, bodyH, 0, y, tileW + 0.6, tileH);

      // —— 土层往下延伸（不画素材裙边，理由见 _soilColors）：
      //    先把主体底边的硬切口揉进土色，再拉一条同色渐变往下铺满屏幕底部。
      //    这一段在正常镜头下完全在屏幕外，只有相机抬高时才露出来。
      const cut = y + tileH;
      const soil = this.soil;
      if (soil) {
        const fadeH = 34;
        const fade = ctx.createLinearGradient(0, cut - fadeH, 0, cut + 2);
        fade.addColorStop(0, soil.top.replace('rgb', 'rgba').replace(')', ',0)'));
        fade.addColorStop(1, soil.top);
        ctx.fillStyle = fade;
        ctx.fillRect(0, cut - fadeH, tileW + 0.6, fadeH + 2);

        const deep = ctx.createLinearGradient(0, cut, 0, cut + GROUND_SKIRT_DST);
        deep.addColorStop(0, soil.top);
        deep.addColorStop(0.35, soil.mid);
        deep.addColorStop(1, soil.bot);
        ctx.fillStyle = deep;
        ctx.fillRect(0, cut, tileW + 0.6, GROUND_SKIRT_DST);
      }
      ctx.restore();
    }
  }

  /** 地面段 */
  drawGround(ctx, level, camera) {
    const viewL = camera.x - 200;
    const viewR = camera.x + W + 200;
    for (const seg of level.segments) {
      if (seg.x > viewR || seg.x + seg.w < viewL) continue;
      const x = seg.x - camera.x;
      // 只在段内绘制：断崖处必须留空，否则会把坑补上
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, seg.y - 260, seg.w, H - seg.y + 460);
      ctx.clip();
      this._tileGround(ctx, x, seg.w, seg.y, 176, seg.x);
      ctx.restore();

      // 草线高光，让草坪边缘透一点暖光
      ctx.save();
      ctx.globalAlpha = 0.18;
      const g = ctx.createLinearGradient(0, seg.y - 26, 0, seg.y + 18);
      g.addColorStop(0, 'rgba(255, 248, 180, 0)');
      g.addColorStop(0.55, 'rgba(255, 248, 180, 0.9)');
      g.addColorStop(1, 'rgba(255, 248, 180, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, seg.y - 26, seg.w, 44);
      ctx.restore();
    }

    // —— 峡谷：先把「两段之间真正空出来的区间」找出来。
    //    坑底必须是**不透明**的土色：之前用半透明压暗，背景的树会从坑里透出来，
    //    看着就是「地面被挖掉一块、露出后面的森林」。坑底再补两道岩层，
    //   才有往下很深的层次感。
    const gaps = [];
    for (let i = 0; i < level.segments.length - 1; i++) {
      const a = level.segments[i];
      const b = level.segments[i + 1];
      const x0 = a.x + a.w - camera.x;      // 屏幕坐标
      const x1 = b.x - camera.x;            // 屏幕坐标
      if (x1 <= x0 + 2) continue;
      // 视口剔除必须用屏幕坐标比：viewL/viewR 是世界坐标，
      // 拿它跟 x0/x1（屏幕坐标）比会永远成立，结果每一处峡谷都被跳过，
      // 坑里直接透出背景森林，看起来就是地面被挖掉一块。
      if (x1 < -W - 80 || x0 > W + 80) continue;
      gaps.push({ x0, x1, y: a.y });
    }

    for (const gp of gaps) {
      const gw = gp.x1 - gp.x0;
      const top = gp.y - 4;
      const bot = gp.y + 560;
      // 坑体做成上宽下窄的梯形：矩形缺口永远像"贴了一张黑纸"，
      // 斜进去的两壁才读得出"往下很深"。
      const inset = Math.min(52, gw * 0.17);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(gp.x0, top);
      ctx.lineTo(gp.x1, top);
      ctx.lineTo(gp.x1 - inset, bot);
      ctx.lineTo(gp.x0 + inset, bot);
      ctx.closePath();
      ctx.clip();
      const pg = ctx.createLinearGradient(0, top, 0, bot);
      pg.addColorStop(0, '#6a4d2f');
      pg.addColorStop(0.08, '#463222');
      pg.addColorStop(0.26, '#281c12');
      pg.addColorStop(0.58, '#100c08');
      pg.addColorStop(1, '#060505');
      ctx.fillStyle = pg;
      ctx.fillRect(gp.x0 - 2, top, gw + 4, bot - top);
      // 岩层：三道横带，越深越暗，破掉大面积纯渐变
      for (let k = 0; k < 3; k++) {
        const ly = gp.y + 34 + k * 78;
        const a = 0.34 - k * 0.1;
        const lg = ctx.createLinearGradient(0, ly, 0, ly + 32);
        lg.addColorStop(0, 'rgba(158, 118, 70, 0)');
        lg.addColorStop(0.42, `rgba(158, 118, 70, ${a})`);
        lg.addColorStop(1, 'rgba(158, 118, 70, 0)');
        ctx.fillStyle = lg;
        ctx.fillRect(gp.x0 - 2, ly, gw + 4, 32);
      }
      // 两壁的斜向暗带：沿梯形边缘内侧压暗，壁面才有转折
      for (let i = 0; i < 2; i++) {
        const ex = i ? gp.x1 : gp.x0;
        const dir = i ? -1 : 1;
        const wg = ctx.createLinearGradient(ex, 0, ex + dir * Math.max(30, gw * 0.3), 0);
        wg.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
        wg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = wg;
        ctx.fillRect(Math.min(ex, ex + dir * Math.max(30, gw * 0.3)), top, Math.max(30, gw * 0.3), bot - top);
      }
      // 坑口接触阴影：草面下方压一道暗，草皮才有厚度
      const sg = ctx.createLinearGradient(0, top, 0, top + 56);
      sg.addColorStop(0, 'rgba(8, 6, 4, 0.85)');
      sg.addColorStop(1, 'rgba(8, 6, 4, 0)');
      ctx.fillStyle = sg;
      ctx.fillRect(gp.x0 - 2, top, gw + 4, 56);
      ctx.restore();
    }

    // —— 崖壁加固：只在真正的坑口两侧做。
    //  坑踩过：以前是「把条带切一小块纵向拉伸 20 倍当断面」，
    //  但那一小块里含草皮，拉出来就是一根根贼亮的绿色竖条 + 土色竖条，
    //  地面上看着就是一块块明暗竖块。断面必须用纯色分层来画。
    for (const gp of gaps) {
      for (let i = 0; i < 2; i++) {
        const ex = i ? gp.x1 : gp.x0;
        const dir = i ? 1 : -1;                  // 由坑口朝地面内侧
        const w = 42;
        const sx = i ? ex : ex - w;
        // 断面主体：竖直渐变（上暖下冷），只在靠近坑口的一侧实心
        const gx = ctx.createLinearGradient(i ? ex : ex - w, 0, i ? ex + w : ex, 0);
        gx.addColorStop(0, 'rgba(76, 53, 31, 0.92)');
        gx.addColorStop(0.35, 'rgba(58, 40, 24, 0.55)');
        gx.addColorStop(1, 'rgba(52, 36, 22, 0)');
        ctx.fillStyle = gx;
        ctx.fillRect(sx, gp.y - 12, w, 460);
        // 断面上的水平土层线，暗示一层层堆积
        for (let k = 1; k <= 4; k++) {
          const ly = gp.y + 26 + k * 46;
          const la = 0.22 - k * 0.04;
          ctx.fillStyle = `rgba(24, 16, 10, ${la})`;
          ctx.fillRect(i ? ex : ex - w * 0.7, ly, w * 0.7, 3);
        }
        // 崖口压一块石头，把断面的直角盖掉
        if (this.rock) {
          const rh = 196 + (i ? 36 : 0);
          const rw = rh * (this.rock.width / this.rock.height);
          ctx.globalAlpha = 0.97;
          ctx.drawImage(this.rock, ex - rw / 2, gp.y + 30 - rh * 0.2, rw, rh);
          ctx.globalAlpha = 1;
        }
      }
    }

    // 屏幕底部的暗部，让地面有厚度。
    // 终点必须跟着相机走：以前写死在 H（世界坐标 1080），相机一抬高
    // 这条渐变的底边就落进屏幕，55% 的黑在 1 像素内突然消失，
    // 看上去就是「上半截偏暗、下半截发亮、中间一条笔直的界线」。
    const bottom = H + (camera.y || 0) + 12;
    const dark = ctx.createLinearGradient(0, GROUND + 130, 0, bottom);
    dark.addColorStop(0, 'rgba(24, 16, 10, 0)');
    dark.addColorStop(1, 'rgba(24, 16, 10, 0.46)');
    ctx.fillStyle = dark;
    ctx.fillRect(0, GROUND + 130, W, bottom - GROUND - 130);
  }

  /**
   * 一座悬浮岛的绘制矩形 + 它的可站立横向范围（世界坐标）。
   * 抽成方法是为了让回归脚本能直接比对「画的」和「能站的」，
   * 而不是在测试里再抄一遍公式。
   */
  islandRect(p) {
    const iw = (p.w + ISLAND_LIP * 2) / ISLAND_SPAN;
    const ih = iw * (this.island.height / this.island.width) * 1.32;
    const cx = p.x + p.w / 2;
    return {
      iw,
      ih,
      ix: cx - iw / 2,
      iy: p.y - ih * ISLAND_SURFACE,
      // 站立面 = 岛图在站立线那一行的可见宽度，左右各 islandLip
      standL: p.x - ISLAND_LIP,
      standR: p.x + p.w + ISLAND_LIP,
    };
  }

  /** 浮空草台：整张浮空岛缩放，草面（前沿）对齐 p.y */
  drawPlatforms(ctx, level, camera, time) {
    if (!this.island) return;
    for (const p of level.platforms) {
      const x = p.x - camera.x;
      if (x > W + 320 || x + p.w < -320) continue;

      // 缩放按「站立面可见宽度 = 碰撞宽度」反推，超出的部分只有 islandLip，
      // 保证「看到多宽就能站多宽」（早先这里写成 p.w*1.18+30，每边多出 46px 假草边）
      const r = this.islandRect(p);
      const { iw, ih, iy } = r;
      const ix = r.ix - camera.x;

      // 岛在下方的投影，强化悬浮感
      ctx.save();
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = 'rgba(30, 22, 12, 1)';
      ctx.beginPath();
      ctx.ellipse(x + p.w / 2, p.y + 260, p.w * 0.34, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.drawImage(this.island, ix, iy, iw, ih);

      if (p.ladder) {
        const lh = GROUND - p.y + 26;
        const lw = lh * 0.28;
        if (this.ladder) {
          ctx.globalAlpha = 0.95;
          ctx.drawImage(this.ladder, x + p.w - lw * 0.78, p.y - 4, lw, lh);
          ctx.globalAlpha = 1;
        }
      }

      // 台上的小草/小花，让每个岛不完全一样
      if (this.bush && p.x % 3 < 2) {
        const s = 62 + (p.x % 34);
        ctx.globalAlpha = 0.9;
        ctx.drawImage(this.bush, x + 20, p.y - s * 0.7, s, s * (this.bush.height / this.bush.width));
        ctx.globalAlpha = 1;
      }
      // 细微的呼吸浮动，避免一排岛看起来是贴死的
      void time;
    }
  }

  /** 地面装饰：草丛与石头（比背景道具更靠前，速度 1.0） */
  drawDecor(ctx, level, camera) {
    if (!this.bush) return;
    for (const d of level.decor) {
      const x = d.x - camera.x;
      if (x < -260 || x > W + 260) continue;
      const img = d.type === 'rock' ? this.rock : this.bush;
      if (!img) continue;
      const h = d.h;
      const w = h * (img.width / img.height);
      ctx.globalAlpha = 0.9;
      if (d.flip) {
        ctx.save();
        ctx.translate(x + w / 2, d.y);
        ctx.scale(-1, 1);
        ctx.drawImage(img, -w / 2, -h, w, h);
        ctx.restore();
      } else {
        ctx.drawImage(img, x - w / 2, d.y - h, w, h);
      }
    }
    ctx.globalAlpha = 1;
  }
}

export default WorldArt;
