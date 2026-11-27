/**
 * 界面总控
 * ------------------------------------------------------------------
 * 负责所有 DOM 界面：菜单、HUD、暂停、设置、结算、分享、提示气泡、横幅。
 * 游戏逻辑通过 Game 回调调用这里，UI 不反向操作游戏内部状态。
 */
import { t, i18n } from '../core/i18n.js';
import { Hud } from './hud.js';
import { Tutorial } from './tutorial.js';
import { SharePanel } from './share-panel.js';

export class UI {
  constructor(root) {
    this.root = root;
    this.game = null;
    this.screenName = 'menu';
    this.el = {};
    this._bannerTimer = 0;
    this._build();
  }

  bindGame(game) {
    this.game = game;
  }

  // ------------------------------------------------------------ 构建
  _build() {
    const r = this.root;
    r.innerHTML = `
      <div id="screen-menu" class="screen show"></div>

      <div id="hud" class="hud hidden"></div>

      <div id="modal-pause" class="modal-wrap"></div>
      <div id="modal-settings" class="modal-wrap"></div>
      <div id="modal-result" class="modal-wrap"></div>
      <div id="share-root" class="modal-wrap"></div>
      <div id="tut-root" class="tut-root"></div>

      <div id="hint-layer" class="hint-layer"></div>
      <div id="banner" class="banner"></div>
      <div id="toast" class="toast"></div>
      <div id="ad-overlay" class="ad-overlay"><div class="ad-spinner"></div><div class="ad-text">AD</div></div>
      <div id="domain-lock" class="domain-lock"></div>
      <div class="rotate-tip" id="rotate-tip"><img src="assets/images/ico_ui_2.png" alt=""><span></span></div>
    `;
    this.el.menu = r.querySelector('#screen-menu');
    this.el.hud = r.querySelector('#hud');
    this.el.pause = r.querySelector('#modal-pause');
    this.el.settings = r.querySelector('#modal-settings');
    this.el.result = r.querySelector('#modal-result');
    this.el.hint = r.querySelector('#hint-layer');
    this.el.banner = r.querySelector('#banner');
    this.el.toast = r.querySelector('#toast');
    this.el.ad = r.querySelector('#ad-overlay');
    this.el.domain = r.querySelector('#domain-lock');
    this.el.tut = r.querySelector('#tut-root');
    this.el.rotate = r.querySelector('#rotate-tip');
    this.el.rotate.querySelector('span').textContent = t('ui.rotate');
    this.el.rotate.addEventListener('click', () => this.el.rotate.classList.remove('show'));
    // 竖屏小屏才提示（宽屏/横屏没有意义）
    if (window.matchMedia && window.matchMedia('(orientation: portrait) and (max-width: 560px)').matches) {
      setTimeout(() => this.el.rotate.classList.add('show'), 2600);
    }

    this.hud = new Hud(this.el.hud, {
      onPause: () => { if (this.game) { this.game.pause(); this.showPause(); } },
      onAttack: () => this.game && this.game.fire(),
      onSwitch: () => this.game && this.game.switchWeapon(),
      onMove: (k, v) => this.game && this.game.setInput(k, v),
    });

    this.tutorial = new Tutorial(this.el.tut);
    this.sharePanel = new SharePanel(r.querySelector('#share-root'), {
      toast: (m) => this.toast(m),
    });

    this._buildMenu();
    this._buildPause();
    this._buildSettings();
    this._buildResult();
  }

  // ------------------------------------------------------------ 菜单
  _buildMenu() {
    this.el.menu.innerHTML = `
      <div class="menu-vignette"></div>
      <div class="menu-inner">
        <img class="menu-logo" src="assets/images/ui_logo.png" alt="Viking Escape">
        <p class="menu-tagline"></p>
        <div class="menu-best">
          <span class="menu-best-label"></span>
          <span class="menu-best-value">0</span>
        </div>
        <button class="play-btn" id="btn-play">
          <img class="play-disc" src="assets/images/ui_button.png" alt="">
          <img class="play-ico" src="assets/images/ico_ui_0.png" alt="">
          <span class="play-ring"></span>
        </button>
        <div class="menu-actions">
          <button class="menu-action" id="btn-howto">
            <img src="assets/images/ico_ui_5.png" alt=""><span></span>
          </button>
          <button class="menu-action" id="btn-share-menu">
            <img src="assets/images/ico_ui_3.png" alt=""><span></span>
          </button>
          <button class="menu-action" id="btn-settings-menu">
            <img src="assets/images/ico_ui_7.png" alt=""><span></span>
          </button>
        </div>
        <p class="menu-tip"></p>
      </div>
      <div class="menu-foot">pipygames.com</div>
    `;
    const $ = (s) => this.el.menu.querySelector(s);
    $('.menu-tagline').textContent = t('meta.tagline');
    $('.menu-best-label').textContent = t('menu.best');
    $('.menu-tip').textContent = t('menu.tips');
    $('#btn-howto span').textContent = t('common.tutorial');
    $('#btn-share-menu span').textContent = t('common.share');
    $('#btn-settings-menu span').textContent = t('common.settings');

    $('#btn-play').addEventListener('click', () => this.startFromMenu());
    $('#btn-howto').addEventListener('click', () => this.tutorial.open(this._steps(), {
      manual: true,
      onDone: () => {},
    }));
    $('#btn-share-menu').addEventListener('click', () => this.openShare());
    $('#btn-settings-menu').addEventListener('click', () => this.openSettings());
  }

  _steps() {
    return [
      { id: 'move', titleKey: 'tutorial.step1.title', descKey: 'tutorial.step1.desc', art: 'move' },
      { id: 'jump', titleKey: 'tutorial.step2.title', descKey: 'tutorial.step2.desc', art: 'jump' },
      { id: 'attack', titleKey: 'tutorial.step3.title', descKey: 'tutorial.step3.desc', art: 'attack' },
    ];
  }

  refreshMenu() {
    const best = this.game ? this.game.save.get('best') : 0;
    const v = this.el.menu.querySelector('.menu-best-value');
    if (v) v.textContent = i18n.num(best);
  }

  startFromMenu() {
    if (!this.game) return;
    this.screen('run');
    if (!this.game.save.get('tutorialDone')) {
      this.tutorial.open(this._steps(), {
        manual: false,
        onDone: () => {
          // 教学走完就记档，第二次进入不再自动弹（设置里仍可重看）
          this.game.save.patch({ tutorialDone: true });
          this.game.startRun();
        },
      });
      // 教学期间先摆一个静态场景，避免出现空背景
      this.game.drawMenuScene(0);
    } else {
      this.game.startRun();
    }
  }

  screen(name, data) {
    this.screenName = name;
    this.el.menu.classList.toggle('show', name === 'menu');
    this.el.hud.classList.toggle('hidden', name !== 'run');
    this.el.pause.classList.toggle('show', name === 'pause');
    this.el.result.classList.toggle('show', name === 'result');
    if (name === 'menu') {
      this.refreshMenu();
      this.setHudVisible(false);
    }
    if (name === 'result') this._renderResult(data || {});
    if (name === 'pause') this.showPause();
  }

  // ------------------------------------------------------------ 暂停
  _buildPause() {
    this.el.pause.innerHTML = `
      <div class="modal-dim"></div>
      <div class="modal pause-modal">
        <h2 class="modal-title"></h2>
        <p class="modal-sub"></p>
        <div class="modal-body">
          <div class="toggle-row">
            <span></span>
            <button class="switch" data-key="sound"><i></i></button>
          </div>
          <div class="toggle-row">
            <span></span>
            <button class="switch" data-key="music"><i></i></button>
          </div>
          <button class="btn btn-ghost wide" id="pause-howto"></button>
        </div>
        <div class="modal-foot">
          <button class="btn btn-ghost" id="pause-quit"></button>
          <button class="btn btn-primary" id="pause-resume"></button>
        </div>
      </div>
    `;
    const $ = (s) => this.el.pause.querySelector(s);
    $('.modal-title').textContent = t('pause.title');
    $('.modal-sub').textContent = t('pause.sub');
    const rows = this.el.pause.querySelectorAll('.toggle-row span');
    rows[0].textContent = t('pause.sound');
    rows[1].textContent = t('pause.music');
    $('#pause-howto').textContent = t('pause.tutorial');
    $('#pause-quit').textContent = t('pause.quit');
    $('#pause-resume').textContent = t('common.resume');

    $('#pause-resume').addEventListener('click', () => this.resumeGame());
    $('#pause-quit').addEventListener('click', () => {
      this.el.pause.classList.remove('show');
      this.game.quitToMenu();
    });
    $('#pause-howto').addEventListener('click', () => {
      this.tutorial.open(this._steps(), { manual: true, onDone: () => {} });
    });
    this.el.pause.querySelectorAll('.switch').forEach((sw) => {
      sw.addEventListener('click', () => {
        const key = sw.dataset.key;
        const cur = this.game.save.get('settings')[key];
        this.setToggle(key, !cur);
      });
    });
  }

  showPause() {
    this.el.pause.classList.add('show');
    const s = this.game.save.get('settings');
    this._paintSwitch('sound', s.sound);
    this._paintSwitch('music', s.music);
    this.game.pause();
  }

  resumeGame() {
    this.el.pause.classList.remove('show');
    this.game.resume();
  }

  _paintSwitch(key, on) {
    const sw = this.el.pause.querySelector(`.switch[data-key="${key}"]`);
    if (sw) sw.classList.toggle('on', !!on);
  }

  setToggle(key, value) {
    if (!this.game) return;
    this.game.save.setSetting(key, value);
    if (key === 'sound') {
      this.game.audio.setSfxVolume(value ? 0.65 : 0);
      if (value) this.game.audio.play('ui', { volume: 0.4 });
    }
    if (key === 'music') {
      this.game.audio.setMusicVolume(value ? 0.42 : 0);
    }
    if (key === 'shake') {
      this.game.shakeEnabled = value;
    }
    this._paintSwitch(key, value);
    const st = this.el.settings.querySelector(`.switch[data-key="${key}"]`);
    if (st) st.classList.toggle('on', !!value);
  }

  // ------------------------------------------------------------ 设置
  _buildSettings() {
    this.el.settings.innerHTML = `
      <div class="modal-dim"></div>
      <div class="modal settings-modal">
        <button class="modal-close" id="set-close"><img src="assets/images/ico_ui_4.png" alt=""></button>
        <h2 class="modal-title"></h2>
        <div class="modal-body">
          <div class="toggle-row"><span></span><button class="switch" data-key="sound"><i></i></button></div>
          <div class="toggle-row"><span></span><button class="switch" data-key="music"><i></i></button></div>
          <div class="toggle-row"><span></span><button class="switch" data-key="shake"><i></i></button></div>
          <button class="btn btn-ghost wide" id="set-howto"></button>
          <p class="lang-note"></p>
        </div>
      </div>
    `;
    const $ = (s) => this.el.settings.querySelector(s);
    $('.modal-title').textContent = t('settings.title');
    const rows = this.el.settings.querySelectorAll('.toggle-row span');
    rows[0].textContent = t('settings.sound');
    rows[1].textContent = t('settings.music');
    rows[2].textContent = t('settings.shake');
    $('#set-howto').textContent = t('settings.tutorial');
    $('.lang-note').textContent = t('settings.lang');
    $('#set-close').addEventListener('click', () => this.closeSettings());
    $('.modal-dim').addEventListener('click', () => this.closeSettings());
    $('#set-howto').addEventListener('click', () => {
      this.closeSettings();
      this.tutorial.open(this._steps(), { manual: true, onDone: () => {} });
    });
    // 构建期 game 还没绑定，先用存档默认值（全开）渲染开关，bindGame 后再同步真实值
    const initSettings = this.game ? this.game.save.get('settings') : {};
    this.el.settings.querySelectorAll('.switch').forEach((sw) => {
      sw.classList.toggle('on', initSettings[sw.dataset.key] !== false);
      sw.addEventListener('click', () => {
        const key = sw.dataset.key;
        const cur = this.game.save.get('settings')[key];
        this.setToggle(key, !cur);
      });
    });
  }

  openSettings() {
    this.el.settings.classList.add('show');
    const s = this.game ? this.game.save.get('settings') : {};
    this.el.settings.querySelectorAll('.switch').forEach((sw) => {
      sw.classList.toggle('on', s[sw.dataset.key] !== false);
    });
  }

  closeSettings() {
    this.el.settings.classList.remove('show');
  }

  // ------------------------------------------------------------ 结算
  _buildResult() {
    this.el.result.innerHTML = `
      <div class="modal-dim"></div>
      <div class="modal result-modal">
        <div class="result-burst"></div>
        <h2 class="result-title" id="res-title"></h2>
        <p class="result-sub" id="res-sub"></p>
        <div class="result-stats" id="res-stats"></div>
        <div class="result-best" id="res-best"></div>
        <div class="result-actions">
          <div class="modal-foot">
            <button class="btn btn-ghost" id="res-home"></button>
            <button class="btn btn-primary" id="res-again"></button>
          </div>
          <button class="btn btn-reward" id="res-revive"></button>
          <button class="btn btn-ghost wide" id="res-share"></button>
        </div>
      </div>
    `;
    const $ = (s) => this.el.result.querySelector(s);
    $('#res-home').textContent = t('result.home');
    $('#res-again').textContent = t('result.again');
    $('#res-share').textContent = t('common.share');
    $('#res-home').addEventListener('click', () => {
      this.el.result.classList.remove('show');
      this.game.quitToMenu();
    });
    $('#res-again').addEventListener('click', () => {
      this.el.result.classList.remove('show');
      this.game.startRun();
    });
    $('#res-share').addEventListener('click', () => this.openShare(this._lastResult));
    $('#res-revive').addEventListener('click', async () => {
      const res = await this.game.ads.showRewarded('revive');
      if (res.ok) {
        this.el.result.classList.remove('show');
        this.game.revive();
      } else {
        this.toast(t('toast.adOff'));
      }
    });
  }

  _renderResult(data) {
    this._lastResult = data;
    const $ = (s) => this.el.result.querySelector(s);
    $('#res-title').textContent = t(data.win ? 'result.title.win' : 'result.title.lose');
    $('#res-sub').textContent = t(data.win ? 'result.sub.win' : 'result.sub.lose');
    this.el.result.classList.toggle('win', !!data.win);
    const rows = [
      [t('result.score'), i18n.num(data.score)],
      [t('result.coins'), i18n.num(data.coins)],
      [t('result.kills'), i18n.num(data.kills)],
      [t('result.distance'), i18n.num(data.distance) + ' m'],
    ];
    if (data.bonus) rows.push([t('result.bonus'), '+' + i18n.num(data.bonus)]);
    $('#res-stats').innerHTML = rows
      .map(([k, v]) => `<div class="stat-row"><span>${k}</span><b>${v}</b></div>`)
      .join('');
    $('#res-best').innerHTML = data.isBest
      ? `<span class="newbest">${t('run.newbest')}</span>`
      : `<span>${t('result.best')}</span><b>${i18n.num(data.best)}</b>`;
    const reviveBtn = $('#res-revive');
    reviveBtn.style.display = data.canRevive ? '' : 'none';
    reviveBtn.textContent = t('result.revive');
  }

  // ------------------------------------------------------------ 分享
  openShare(result) {
    const r = result || this._lastResult || { score: 0 };
    this.sharePanel.open({
      snapshot: this.game ? this.game.canvas : null,
      score: r.score || 0,
    });
  }

  // ------------------------------------------------------------ HUD
  setHudVisible(v) {
    this.el.hud.classList.toggle('hidden', !v);
    this.hud.setTouchVisible(v && this._isTouch());
  }

  _isTouch() {
    return (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
      || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  }

  updateHud(s) {
    this.hud.update(s);
  }

  bossBar(show, ratio, key, rage) {
    this.hud.boss(show, ratio, rage);
    if (show && key) {
      const nameEl = this.el.hud.querySelector('#boss-name');
      if (nameEl && nameEl.dataset.key !== key) {
        nameEl.textContent = t(key);
        nameEl.dataset.key = key;
      }
    }
  }

  setWeapon(id, ammo) {
    this.hud.setWeapon(id, ammo);
  }

  pulseWeapon() {
    this.hud.pulseWeapon();
  }

  // ------------------------------------------------------------ 提示
  banner(key, dur = 1.8) {
    this.el.banner.textContent = t(key);
    this.el.banner.classList.add('show');
    clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => this.el.banner.classList.remove('show'), dur * 1000);
  }

  toast(msg, dur = 1600) {
    this.el.toast.textContent = msg;
    this.el.toast.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => this.el.toast.classList.remove('show'), dur);
  }

  hintAt(h) {
    if (!h) {
      this.el.hint.classList.remove('show');
      return;
    }
    if (!this.el.hint.dataset.ready) {
      this.el.hint.innerHTML = `
        <div class="hint-anchor">
          <img class="hint-arrow" src="assets/images/ui_arrow.png" alt="">
          <div class="hint-glow"></div>
          <div class="hint-bubble"></div>
        </div>`;
      this.el.hint.dataset.ready = '1';
    }
    this.el.hint.classList.add('show');
    const anchor = this.el.hint.querySelector('.hint-anchor');
    const bubble = this.el.hint.querySelector('.hint-bubble');
    // 世界坐标 → 屏幕坐标（按画布缩放）
    const rect = this.game.canvas.getBoundingClientRect();
    const uiRect = this.root.getBoundingClientRect();
    const s = this.game.scale || 1;
    const px = rect.left - uiRect.left + this.game.offsetX + h.x * s;
    const py = rect.top - uiRect.top + this.game.offsetY + h.y * s;
    anchor.style.transform = `translate(${Math.round(px)}px, ${Math.round(py)}px)`;
    anchor.style.opacity = h.alpha === undefined ? 1 : h.alpha;
    if (bubble.textContent !== h.text) bubble.textContent = h.text;
  }

  setZoneName(key) {
    this.banner(key, 2.0);
  }

  // ------------------------------------------------------------ 广告 / 域名
  showAd(text) {
    this.el.ad.querySelector('.ad-text').textContent = text || 'AD';
    this.el.ad.classList.add('show');
  }

  hideAd() {
    this.el.ad.classList.remove('show');
  }

  showDomainLock(delay) {
    // SDK 有时传毫秒（如 4000），本地实现传秒；统一换算成秒再显示
    const secs = delay > 60 ? Math.ceil(delay / 1000) : Math.ceil(delay);
    this.el.domain.classList.add('show');
    this.el.domain.innerHTML = `
      <div class="domain-card">
        <h2>${t('domain.lock')}</h2>
        <p id="domain-count">${t('domain.redirect', { s: secs })}</p>
      </div>`;
    this.el.domain.dataset.delay = secs;
  }

  updateDomainCountdown(left) {
    const p = this.el.domain.querySelector('#domain-count');
    const secs = left > 60 ? Math.ceil(left / 1000) : Math.ceil(left);
    if (p) p.textContent = t('domain.redirect', { s: Math.max(0, secs) });
  }

  setTouchVisible(v) {
    this.hud.setTouchVisible(v);
  }
}

export default UI;
