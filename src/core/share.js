/**
 * 社媒分享
 * ------------------------------------------------------------------
 * ① 移动端优先 navigator.share（系统面板覆盖所有已安装 App）；
 * ② 桌面端按平台打开官方分享 URL；
 * ③ TikTok / Instagram / YouTube 没有网页分享接口 → 生成分享卡片 + 复制链接。
 *
 * 分享卡片：实时截取游戏画面 + 昵称 + Logo + 站点二维码，导出 PNG。
 * 每次分享都通过 SDK 打点（平台 + 结果），供后续裂变分析。
 */
import { t } from './i18n.js';
import { assets } from './assets.js';
import { drawQR } from './qr.js';

export const SITE_HOST = 'pipygames.com';
export const SITE_URL = 'https://pipygames.com/';

export const PLATFORMS = [
  { id: 'facebook', nameKey: 'share.platform.facebook', monogram: 'f', color: '#1877f2' },
  { id: 'x', nameKey: 'share.platform.x', monogram: 'X', color: '#111111' },
  { id: 'reddit', nameKey: 'share.platform.reddit', monogram: 'r', color: '#ff4500' },
  { id: 'whatsapp', nameKey: 'share.platform.whatsapp', monogram: 'W', color: '#25d366' },
  { id: 'telegram', nameKey: 'share.platform.telegram', monogram: 'T', color: '#229ed9' },
  { id: 'linkedin', nameKey: 'share.platform.linkedin', monogram: 'in', color: '#0a66c2' },
  { id: 'tiktok', nameKey: 'share.platform.tiktok', monogram: '♪', color: '#010101' },
  { id: 'instagram', nameKey: 'share.platform.instagram', monogram: 'IG', color: '#e1306c' },
  { id: 'youtube', nameKey: 'share.platform.youtube', monogram: '▶', color: '#ff0000' },
];

const CARD_ONLY = new Set(['tiktok', 'instagram', 'youtube']);

function track(payload) {
  const sdk = window.GameSDK;
  if (sdk && sdk.trackCustom) sdk.trackCustom('share', payload);
}

export function shareUrlFor(id, url, text) {
  const u = encodeURIComponent(url);
  const x = encodeURIComponent(text);
  switch (id) {
    case 'facebook': return `https://www.facebook.com/sharer/sharer.php?u=${u}`;
    case 'x': return `https://twitter.com/intent/tweet?url=${u}&text=${x}`;
    case 'reddit': return `https://www.reddit.com/submit?url=${u}&title=${x}`;
    case 'whatsapp': return `https://api.whatsapp.com/send?text=${x}%20${u}`;
    case 'telegram': return `https://t.me/share/url?url=${u}&text=${x}`;
    case 'linkedin': return `https://www.linkedin.com/sharing/share-offsite/?url=${u}`;
    default: return null;
  }
}

function buildText(nickname, score) {
  const name = (nickname || '').trim() || t('share.anon');
  const base = t('share.text', { name: `@${name}` });
  return score ? `${base} ${score}` : base;
}

function sharePageUrl() {
  // 不带 query/hash，避免把调试参数分享出去
  return window.location.origin + window.location.pathname;
}

class Share {
  isMobile() {
    return (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
      || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  }

  /**
   * 分享入口
   * @param {{platform?:string, snapshot?:HTMLCanvasElement, score?:number, nickname?:string}} opt
   */
  async share({ platform = 'native', snapshot = null, score = 0, nickname = '' } = {}) {
    const text = buildText(nickname, score);
    const url = sharePageUrl();
    track({ platform, score, result: 'start' });

    // ① 移动端系统分享
    if (this.isMobile() && navigator.share && platform === 'native') {
      try {
        const payload = { title: t('meta.title'), text, url };
        if (snapshot && navigator.canShare) {
          const blob = await this.canvasToBlob(snapshot);
          if (blob) {
            const file = new File([blob], 'viking-escape.png', { type: 'image/png' });
            if (navigator.canShare({ files: [file] })) payload.files = [file];
          }
        }
        await navigator.share(payload);
        track({ platform: 'native', score, result: 'ok' });
        return { ok: true, mode: 'native' };
      } catch (e) {
        if (e && e.name === 'AbortError') {
          track({ platform: 'native', result: 'cancel' });
          return { ok: false, cancel: true, mode: 'native' };
        }
        // 失败则退回到平台网页分享
      }
    }

    // ② 只能发图的平台：生成卡片 + 复制链接
    if (CARD_ONLY.has(platform)) {
      const card = await this.makeShareCard(snapshot, score, nickname);
      const saved = await this.downloadCard(card, platform);
      const copied = await this.copyLink();
      track({ platform, score, result: saved ? 'card' : 'card-fail' });
      return { ok: saved, mode: 'card', copied };
    }

    // ③ 桌面端官方分享 URL
    const href = shareUrlFor(platform, url, text);
    if (href) {
      window.open(href, '_blank', 'noopener,width=720,height=620');
      track({ platform, score, result: 'intent' });
      return { ok: true, mode: 'intent' };
    }
    track({ platform, score, result: 'none' });
    return { ok: false, mode: 'none' };
  }

  canvasToBlob(canvas) {
    if (!canvas) return Promise.resolve(null);
    return new Promise((res) => canvas.toBlob((b) => res(b), 'image/png'));
  }

  /** 分享卡片：竖版 720x1080，木框 + 游戏截图 + 昵称 + Logo + 二维码 */
  async makeShareCard(snapshot, score, nickname) {
    const W = 720, H = 1080;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');

    // 底色：森林绿到深褐的柔和渐变
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#2f5d3a');
    bg.addColorStop(0.55, '#24402c');
    bg.addColorStop(1, '#1b2a1d');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    // 星点/光斑，避免纯色底
    for (let i = 0; i < 90; i++) {
      const x = Math.random() * W;
      const y = Math.random() * H;
      const r = 1 + Math.random() * 3;
      g.fillStyle = `rgba(255, 238, 180, ${0.05 + Math.random() * 0.16})`;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }

    // 木框面板（用游戏内 UI 素材，保持同一套风格）
    const panel = assets.get('ui_panel');
    if (panel) {
      g.drawImage(panel, 22, 120, W - 44, H - 300);
    } else {
      g.fillStyle = '#3a2617';
      g.fillRect(30, 130, W - 60, H - 320);
    }

    // 游戏截图
    const sx = 66, sy = 200, sw = W - 132, sh = sw * 9 / 16;
    g.save();
    g.beginPath();
    g.rect(sx, sy, sw, sh);
    g.clip();
    if (snapshot) {
      const sc = Math.max(sw / snapshot.width, sh / snapshot.height);
      const dw = snapshot.width * sc, dh = snapshot.height * sc;
      g.drawImage(snapshot, sx + (sw - dw) / 2, sy + (sh - dh) / 2, dw, dh);
    } else {
      g.fillStyle = '#1c2b1e';
      g.fillRect(sx, sy, sw, sh);
    }
    g.restore();
    g.strokeStyle = '#f0d9a0';
    g.lineWidth = 8;
    g.strokeRect(sx - 4, sy - 4, sw + 8, sh + 8);

    // Logo
    const logo = assets.get('ui_logo');
    if (logo) {
      const lw = 380;
      const lh = lw * logo.height / logo.width;
      g.drawImage(logo, (W - lw) / 2, 26, lw, lh);
    }

    // 分数
    g.textAlign = 'center';
    g.fillStyle = '#ffe9a8';
    g.font = '900 64px "Arial Rounded MT Bold", "Microsoft YaHei", sans-serif';
    g.shadowColor = 'rgba(0,0,0,0.5)';
    g.shadowBlur = 10;
    g.shadowOffsetY = 4;
    g.fillText(String(Math.round(score || 0)), W / 2, sy + sh + 96);
    g.shadowBlur = 0;
    g.shadowOffsetY = 0;

    g.fillStyle = '#ffffff';
    g.font = '600 26px "Arial Rounded MT Bold", "Microsoft YaHei", sans-serif';
    const invite = t('share.text', { name: (nickname || '').trim() || t('share.anon') }).slice(0, 46);
    g.fillText(invite, W / 2, sy + sh + 142);

    // 二维码 + 站点
    drawQR(g, sharePageUrl(), W / 2 - 66, H - 244, 5, { fg: '#1b2a1d', bg: '#fff8ea', quiet: 2 });
    g.fillStyle = 'rgba(255,255,255,0.94)';
    g.font = '700 28px "Arial Rounded MT Bold", "Microsoft YaHei", sans-serif';
    g.fillText(SITE_HOST, W / 2, H - 42);

    return c;
  }

  async downloadCard(canvas, platform) {
    try {
      const a = document.createElement('a');
      a.download = `viking-escape-${platform || 'share'}.png`;
      a.href = canvas.toDataURL('image/png');
      document.body.appendChild(a);
      a.click();
      a.remove();
      return true;
    } catch (e) {
      console.warn('[share] 卡片导出失败', e && e.message);
      return false;
    }
  }

  async copyLink() {
    const url = sharePageUrl();
    try {
      await navigator.clipboard.writeText(url);
      track({ result: 'copy', url });
      return true;
    } catch (e) {
      try {
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        track({ result: 'copy-fallback', url });
        return true;
      } catch (e2) {
        return false;
      }
    }
  }
}

export const share = new Share();
export default share;
