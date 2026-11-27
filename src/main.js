/**
 * 启动流程
 * ------------------------------------------------------------------
 * 1. 域名授权检查（未授权 → 倒计时 3 秒跳转）
 * 2. 开屏：站点域名 + 健康游戏忠告 + 品牌 Logo + 进度条
 * 3. 加载图片资源 → 构建 UI → 初始化引擎
 * 4. 首次交互解锁音频，进入菜单
 * 5. 接入公共 SDK：埋点 / 广告 / 存档保护 / 分享打点
 */
import { GAME_CONFIG } from '../config/game.config.js';
import { ADS_CONFIG } from '../config/ads.config.js';
import { assets } from './core/assets.js';
import { audio } from './core/audio.js';
import { save } from './core/save.js';
import { ads } from './core/ads.js';
import { domainLock } from './core/domain-lock.js';
import { t, i18n } from './core/i18n.js';
import { UI } from './ui/ui.js';
import { Game } from './game/engine.js';
import { Guide } from './game/guide.js';

const canvas = document.getElementById('game');
const uiRoot = document.getElementById('ui');
const splash = document.getElementById('bootSplash');

document.documentElement.lang = i18n.code;
document.title = t('meta.title');

function setSplashProgress(p, label) {
  const fill = splash.querySelector('.loadfill');
  const pct = splash.querySelector('.loadpct');
  const lab = splash.querySelector('.loadlabel-text');
  if (fill) fill.style.width = `${Math.round(p * 100)}%`;
  if (pct) pct.textContent = `${Math.round(p * 100)}%`;
  if (lab && label) lab.textContent = label;
}

function fadeSplash() {
  splash.classList.add('done');
  setTimeout(() => splash.remove(), 820);
}

async function boot() {
  // 开屏文案
  splash.querySelector('.splash-url').textContent = 'pipygames.com';
  splash.querySelector('.splash-health').textContent = t('meta.health');
  splash.querySelector('.loadlabel-text').textContent = t('meta.loading');
  splash.querySelector('.logo').setAttribute('src', 'assets/images/ui_logo.png');

  // SDK 初始化（存在才用，缺失也不影响游戏）
  const SDK = window.GameSDK;
  if (SDK && SDK.init) {
    try { SDK.init(); } catch (e) { console.warn('[sdk] init 失败', e); }
  }

  // UI 先构建（域名锁需要界面容器）
  const ui = new UI(uiRoot);

  // 域名锁：未授权时仍然完成加载，再跳转（符合"资源加载完成后 3 秒"）
  const allowed = domainLock.guard({
    onLock: (delay) => ui.showDomainLock(delay),
    onTick: (left) => ui.updateDomainCountdown(left),
  });

  // 资源加载（带进度）
  await assets.loadAll((p) => setSplashProgress(0.04 + p * 0.9));

  // 引擎
  const guide = new Guide({ ui, save });
  const game = new Game({ canvas, assets, audio, ads, save, ui, guide });
  ui.bindGame(game);
  guide.onTutorialDone = () => { /* 教学结束后由 UI 触发开局 */ };
  game.init();
  ui.screen('menu');
  ui.refreshMenu();

  // 广告遮罩（配置关闭时永远不会触发）
  ads.bindOverlay({
    show: (text) => ui.showAd(text),
    hide: () => ui.hideAd(),
  });
  ads.onAdStart = () => { audio.stopMusic(0.3); game.pause(); };
  ads.onAdEnd = () => { game.resume(); };
  if (ADS_CONFIG.enabled) {
    document.body.classList.add('ads-on');
  }

  setSplashProgress(1);
  await new Promise((r) => setTimeout(r, 420));
  fadeSplash();

  // 首屏音频解锁
  const unlock = async () => {
    await audio.unlock();
    audio.setMusicVolume(save.get('settings').music ? 0.42 : 0);
    audio.setSfxVolume(save.get('settings').sound ? 0.65 : 0);
    if (save.get('settings').music) audio.playMusic('menu', { force: true });
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
    window.removeEventListener('touchstart', unlock);
  };
  window.addEventListener('pointerdown', unlock, { once: false });
  window.addEventListener('keydown', unlock, { once: false });
  window.addEventListener('touchstart', unlock, { once: false });

  bindInput(game, ui);
  bindVisibility(game);

  if (SDK && SDK.trackLoad) SDK.trackLoad({ level: 1, lang: i18n.lang });
  window.__viking = { game, ui, assets, audio, save };
}

function bindInput(game, ui) {
  const keyMap = {
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    ArrowDown: 'duck', KeyS: 'duck',
    ArrowUp: 'jump', KeyW: 'jump', Space: 'jump',
  };

  window.addEventListener('keydown', (e) => {
    if (e.repeat) {
      if (keyMap[e.code]) e.preventDefault();
      return;
    }
    const mapped = keyMap[e.code];
    if (mapped) {
      e.preventDefault();
      if (mapped === 'jump') {
        game.setInput('jump', true);
        game.pressJump();
      } else {
        game.setInput(mapped, true);
      }
      return;
    }
    if (e.code === 'KeyJ' || e.code === 'KeyK' || e.code === 'Enter') {
      e.preventDefault();
      if (game.mode === 'playing') game.fire();
      return;
    }
    if (e.code === 'KeyQ' || e.code === 'KeyE') {
      e.preventDefault();
      if (game.mode === 'playing') game.switchWeapon();
      return;
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault();
      if (game.mode === 'playing') {
        game.pause();
        ui.showPause();
      } else if (game.mode === 'paused') {
        ui.resumeGame();
      }
      return;
    }
    if (e.code === 'KeyM') {
      const on = save.get('settings').music;
      ui.setToggle('music', !on);
    }
  });

  window.addEventListener('keyup', (e) => {
    const mapped = keyMap[e.code];
    if (mapped) {
      e.preventDefault();
      game.setInput(mapped, false);
    }
  });

  // 桌面端：点击画布也能投掷（不拦截 UI 按钮）
  canvas.addEventListener('pointerdown', (e) => {
    if (game.mode !== 'playing') return;
    if (e.pointerType === 'touch') return;
    game.fire();
  });

  // 失焦时松开所有按键，避免"卡住一直跑"
  window.addEventListener('blur', () => {
    ['left', 'right', 'duck', 'jump'].forEach((k) => game.setInput(k, false));
  });
}

function bindVisibility(game) {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (game.mode === 'playing') {
        game.pause();
        game.ui.showPause();
      }
      audio.suspend();
    } else {
      audio.resume();
    }
  });
}

boot().catch((e) => {
  console.error('[boot] 启动失败', e);
  const lab = splash && splash.querySelector('.loadlabel-text');
  if (lab) lab.textContent = 'ERROR: ' + (e && e.message ? e.message : e);
});
