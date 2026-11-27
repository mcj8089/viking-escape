/**
 * 社媒分享面板
 * ------------------------------------------------------------------
 * 九个海外平台 + 系统分享（移动端）。
 * 面板本身是木质弹窗，平台按钮做成木牌 + 品牌色徽记，展开/收起有缓动。
 */
import { t } from '../core/i18n.js';
import { PLATFORMS, share } from '../core/share.js';

export class SharePanel {
  constructor(root, { toast }) {
    this.root = root;
    this.toast = toast;
    this.snapshot = null;
    this.score = 0;
    this._build();
  }

  _build() {
    this.root.innerHTML = `
      <div class="modal-dim"></div>
      <div class="modal share-modal">
        <button class="modal-close" id="share-close"><img src="assets/images/ico_ui_4.png" alt=""></button>
        <h2 class="modal-title"></h2>
        <p class="modal-sub"></p>
        <label class="nick-row">
          <span class="nick-label"></span>
          <input id="share-nick" class="nick-input" maxlength="18" autocomplete="off" spellcheck="false">
        </label>
        <div class="plat-grid" id="plat-grid"></div>
        <div class="share-foot">
          <button class="btn btn-ghost" id="share-copy"></button>
          <button class="btn btn-primary" id="share-card"></button>
        </div>
        <p class="share-hint"></p>
      </div>
    `;
    this.root.querySelector('.modal-title').textContent = t('share.title');
    this.root.querySelector('.modal-sub').textContent = t('share.sub');
    this.root.querySelector('.nick-label').textContent = t('share.nickname');
    this.root.querySelector('.share-hint').textContent = t('share.cardHint');
    this.el = {
      grid: this.root.querySelector('#plat-grid'),
      nick: this.root.querySelector('#share-nick'),
      copy: this.root.querySelector('#share-copy'),
      card: this.root.querySelector('#share-card'),
    };
    this.el.copy.textContent = t('share.copy');
    this.el.card.textContent = t('share.card');

    this._renderPlatforms();

    this.root.querySelector('#share-close').addEventListener('click', () => this.close());
    this.root.querySelector('.modal-dim').addEventListener('click', () => this.close());
    this.el.copy.addEventListener('click', async () => {
      const ok = await share.copyLink();
      this.toast(ok ? t('share.copied') : 'Copy failed');
    });
    this.el.card.addEventListener('click', async () => {
      const card = await share.makeShareCard(this.snapshot, this.score, this.el.nick.value);
      const ok = await share.downloadCard(card, 'card');
      this.toast(ok ? t('share.cardSaved') : 'Save failed');
    });
  }

  _renderPlatforms() {
    const grid = this.el.grid;
    grid.innerHTML = PLATFORMS.map((p) => `
      <button class="plat" data-id="${p.id}" style="--brand:${p.color}">
        <span class="plat-mono">${p.monogram}</span>
        <span class="plat-name">${t(p.nameKey)}</span>
      </button>
    `).join('') + `
      <button class="plat plat-native" data-id="native">
        <span class="plat-mono">↗</span>
        <span class="plat-name">${t('share.native')}</span>
      </button>
    `;

    grid.querySelectorAll('.plat').forEach((btn) => {
      btn.addEventListener('click', () => this._doShare(btn.dataset.id));
    });
    // 移动端才显示系统分享
    const native = grid.querySelector('.plat-native');
    if (native) native.style.display = share.isMobile() ? '' : 'none';
  }

  async _doShare(platform) {
    const nickname = this.el.nick.value.trim();
    const res = await share.share({
      platform,
      snapshot: this.snapshot,
      score: this.score,
      nickname,
    });
    if (res.cancel) return;
    if (!res.ok) {
      this.toast(t('share.cardHint'));
      return;
    }
    if (res.mode === 'card') {
      this.toast(res.copied ? t('share.cardSaved') + ' · ' + t('share.copied') : t('share.cardSaved'));
    }
  }

  open({ snapshot, score }) {
    this.snapshot = snapshot || null;
    this.score = Math.round(score || 0);
    this.root.classList.add('show');
    this.root.querySelector('.modal').classList.remove('closing');
    setTimeout(() => this.el.nick.focus(), 260);
  }

  close() {
    const modal = this.root.querySelector('.modal');
    modal.classList.add('closing');
    setTimeout(() => {
      this.root.classList.remove('show');
      modal.classList.remove('closing');
    }, 200);
  }
}

export default SharePanel;
