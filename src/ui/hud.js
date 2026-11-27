/**
 * HUD（局内界面）
 * ------------------------------------------------------------------
 * 顶部条：武器/弹药、金币、分数、倒计时、暂停
 * BOSS 血条：居中显示，狂暴时变红闪烁
 * 连击：屏幕左侧弹出，带倍率
 * 移动端操作区：左/右/跳/蹲/攻击/换武器
 */
import { t, i18n } from '../core/i18n.js';

export class Hud {
  constructor(root, { onPause, onAttack, onSwitch, onMove }) {
    this.root = root;
    this.onPause = onPause;
    this.onAttack = onAttack;
    this.onSwitch = onSwitch;
    this.onMove = onMove;
    this.el = {};
    this._build();
    this._lastState = {};
    this._comboAnim = 0;
  }

  _build() {
    const root = this.root;
    root.innerHTML = `
      <div class="hud-top">
        <div class="hud-group">
          <div class="vitals" id="hud-vitals">
            <img class="vitals-ico" src="assets/images/ico_hud_2.png" alt="">
            <div class="vitals-bar">
              <i class="vitals-fill" id="hud-hpfill"></i>
              <i class="vitals-shine"></i>
              <span class="vitals-num" id="hud-hpnum">100</span>
            </div>
          </div>
          <div class="chip chip-weapon">
            <img class="chip-ico" src="assets/images/ico_hud_4.png" alt="">
            <div class="chip-body">
              <span class="chip-value" id="hud-ammo">0</span>
              <span class="chip-label" id="hud-wlabel"></span>
            </div>
          </div>
        </div>
        <div class="hud-group hud-center">
          <div class="chip chip-small">
            <img class="chip-ico" src="assets/images/ico_hud_0.png" alt="">
            <span class="chip-value" id="hud-coins">0</span>
          </div>
          <div class="chip chip-score">
            <span class="chip-label" id="hud-scorelabel">SCORE</span>
            <span class="chip-value" id="hud-score">0</span>
          </div>
          <div class="chip chip-small">
            <img class="chip-ico" src="assets/images/ico_hud_5.png" alt="">
            <span class="chip-value" id="hud-time">3:00</span>
          </div>
        </div>
        <div class="hud-group hud-right">
          <button class="icon-btn" id="hud-pause" aria-label="pause">
            <img src="assets/images/ico_hud_6.png" alt="">
          </button>
        </div>
      </div>

      <div class="boss-wrap" id="boss-wrap">
        <div class="boss-name" id="boss-name"></div>
        <div class="boss-bar">
          <div class="boss-fill" id="boss-fill"></div>
          <div class="boss-shine"></div>
        </div>
      </div>

      <div class="combo-pop" id="combo-pop"></div>
      <div class="shield-tag" id="shield-tag"></div>

      <div class="touch" id="touch">
        <div class="touch-left">
          <button class="tbtn tbtn-dir" data-move="left"><img class="tbtn-glyph left" src="assets/images/ui_arrow.png" alt=""></button>
          <button class="tbtn tbtn-dir" data-move="right"><img class="tbtn-glyph right" src="assets/images/ui_arrow.png" alt=""></button>
        </div>
        <div class="touch-right">
          <button class="tbtn tbtn-jump" data-move="jump"><img class="tbtn-glyph up" src="assets/images/ui_arrow.png" alt=""></button>
          <button class="tbtn tbtn-duck" data-move="duck"><img class="tbtn-glyph down" src="assets/images/ui_arrow.png" alt=""></button>
          <button class="tbtn tbtn-attack" id="btn-attack">
            <img src="assets/images/ico_hud_4.png" alt="">
          </button>
          <button class="tbtn tbtn-switch" id="btn-switch">
            <img src="assets/images/ico_ui_2.png" alt="">
          </button>
        </div>
      </div>
    `;

    const $ = (s) => root.querySelector(s);
    this.el.vitals = $('#hud-vitals');
    this.el.hpFill = $('#hud-hpfill');
    this.el.hpNum = $('#hud-hpnum');
    this.el.ammo = $('#hud-ammo');
    this.el.wlabel = $('#hud-wlabel');
    this.el.coins = $('#hud-coins');
    this.el.score = $('#hud-score');
    this.el.scoreLabel = $('#hud-scorelabel');
    this.el.time = $('#hud-time');
    this.el.bossWrap = $('#boss-wrap');
    this.el.bossName = $('#boss-name');
    this.el.bossFill = $('#boss-fill');
    this.el.combo = $('#combo-pop');
    this.el.shield = $('#shield-tag');
    this.el.touch = $('#touch');
    this.el.pause = $('#hud-pause');

    this.el.scoreLabel.textContent = t('common.score');
    this.el.wlabel.textContent = t('hud.weapon.axe');
    this.el.bossName.textContent = t('hud.boss');

    this.el.pause.addEventListener('click', () => this.onPause && this.onPause());
    $('#btn-attack').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.onAttack) this.onAttack();
    });
    $('#btn-switch').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.onSwitch) this.onSwitch();
    });

    // 触控方向键：按住持续生效
    root.querySelectorAll('[data-move]').forEach((btn) => {
      const key = btn.dataset.move;
      const down = (e) => {
        e.preventDefault();
        btn.classList.add('pressed');
        if (this.onMove) this.onMove(key, true);
      };
      const up = (e) => {
        e.preventDefault();
        btn.classList.remove('pressed');
        if (this.onMove) this.onMove(key, false);
      };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('pointerleave', up);
    });
  }

  setTouchVisible(v) {
    if (this.el.touch) this.el.touch.classList.toggle('show', !!v);
  }

  update(s) {
    const L = this._lastState;
    // 生命条：宽度 + 颜色随血量变化 + 数值
    if (s.hp !== undefined) {
      const ratio = Math.max(0, Math.min(1, s.hp / (s.maxHp || 100)));
      if (ratio !== L.hpRatio) {
        this.el.hpFill.style.width = `${ratio * 100}%`;
        this.el.vitals.classList.toggle('low', ratio <= 0.3);
        this.el.vitals.classList.toggle('mid', ratio > 0.3 && ratio <= 0.6);
        L.hpRatio = ratio;
      }
      const hpTxt = String(Math.max(0, Math.round(s.hp)));
      if (hpTxt !== L.hp) {
        this.el.hpNum.textContent = hpTxt;
        L.hp = hpTxt;
      }
    }
    if (s.ammo !== L.ammo) {
      this.el.ammo.textContent = i18n.num(s.ammo);
      this.el.ammo.classList.toggle('low', s.ammo <= 5);
      L.ammo = s.ammo;
    }
    if (s.weapon !== L.weapon) {
      this.el.wlabel.textContent = t('hud.weapon.' + s.weapon);
      L.weapon = s.weapon;
    }
    if (s.coins !== L.coins) {
      this.el.coins.textContent = i18n.num(s.coins);
      L.coins = s.coins;
    }
    if (s.score !== L.score) {
      this.el.score.textContent = i18n.num(s.score);
      L.score = s.score;
    }
    const tm = Math.max(0, s.time);
    const mm = Math.floor(tm / 60);
    const ss = Math.floor(tm % 60);
    const txt = `${mm}:${String(ss).padStart(2, '0')}`;
    if (txt !== L.time) {
      this.el.time.textContent = txt;
      this.el.time.classList.toggle('urgent', tm <= 20);
      L.time = txt;
    }
    if (s.combo !== L.combo) {
      if (s.combo >= 3) {
        this.el.combo.textContent = t('run.combo', { mult: s.mult });
        this.el.combo.classList.add('show');
        this.el.combo.classList.toggle('hot', s.mult >= 3);
        clearTimeout(this._comboTimer);
        this._comboTimer = setTimeout(() => this.el.combo.classList.remove('show'), 900);
      } else {
        this.el.combo.classList.remove('show');
      }
      L.combo = s.combo;
    }
    if (s.shield !== L.shield) {
      if (s.shield > 0) {
        this.el.shield.textContent = `${t('hud.shield')} ${s.shield.toFixed(1)}s`;
        this.el.shield.classList.add('show');
      } else {
        this.el.shield.classList.remove('show');
      }
      L.shield = s.shield;
    }
  }

  setWeapon(id, ammo) {
    this.el.wlabel.textContent = t('hud.weapon.' + id);
    this.el.ammo.textContent = i18n.num(ammo);
    this.el.ammo.classList.add('swap');
    setTimeout(() => this.el.ammo.classList.remove('swap'), 320);
  }

  pulseWeapon() {
    const chip = this.root.querySelector('.chip-weapon');
    if (!chip) return;
    chip.classList.add('kick');
    setTimeout(() => chip.classList.remove('kick'), 160);
  }

  boss(show, ratio, rage) {
    this.el.bossWrap.classList.toggle('show', !!show);
    if (show) {
      this.el.bossFill.style.width = `${Math.max(0, Math.min(1, ratio)) * 100}%`;
      this.el.bossWrap.classList.toggle('rage', !!rage);
    }
  }
}

export default Hud;
