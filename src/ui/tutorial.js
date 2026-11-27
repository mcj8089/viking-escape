/**
 * 新手教学覆盖层
 * ------------------------------------------------------------------
 * 三步分镜（移动 / 跳跃 / 攻击），每步都有真实素材做的动画演示：
 *   - 移动端：手指按住方向按钮，按钮同时下沉
 *   - 桌面端：木键帽按下 + 手指点击轨迹
 * 支持「跳过」与逐步「下一步」，完成后写存档；设置里可重看。
 */
import { t } from '../core/i18n.js';

export class Tutorial {
  constructor(root) {
    this.root = root;
    this.steps = [];
    this.index = 0;
    this.onDone = null;
    this.manual = false;
    this._build();
  }

  _build() {
    this.root.innerHTML = `
      <div class="tut-dim"></div>
      <div class="tut-card">
        <div class="tut-head">
          <span class="tut-title"></span>
          <span class="tut-progress"></span>
        </div>
        <div class="tut-stage">
          <div class="tut-demo" id="tut-demo"></div>
          <div class="tut-bubble">
            <div class="tut-step-title"></div>
            <div class="tut-step-desc"></div>
          </div>
        </div>
        <div class="tut-foot">
          <button class="btn btn-ghost" id="tut-skip"></button>
          <div class="tut-dots" id="tut-dots"></div>
          <button class="btn btn-primary" id="tut-next"></button>
        </div>
      </div>
    `;
    this.el = {
      demo: this.root.querySelector('#tut-demo'),
      title: this.root.querySelector('.tut-title'),
      prog: this.root.querySelector('.tut-progress'),
      stepTitle: this.root.querySelector('.tut-step-title'),
      stepDesc: this.root.querySelector('.tut-step-desc'),
      dots: this.root.querySelector('#tut-dots'),
      skip: this.root.querySelector('#tut-skip'),
      next: this.root.querySelector('#tut-next'),
    };
    this.el.title.textContent = t('tutorial.title');
    this.el.skip.textContent = t('common.skip');
    this.el.skip.addEventListener('click', () => this.close(true));
    this.el.next.addEventListener('click', () => this.next());
  }

  get isMobile() {
    return (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
      || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  }

  open(steps, { manual = false, onDone } = {}) {
    this.steps = steps;
    this.index = 0;
    this.onDone = onDone;
    this.manual = manual;
    this.root.classList.add('show');
    this._render();
  }

  _render() {
    const step = this.steps[this.index];
    if (!step) return this.close(false);
    const total = this.steps.length;
    this.el.stepTitle.textContent = t(step.titleKey);
    this.el.stepDesc.textContent = t(step.descKey) + (this.index === 0 && this.isMobile ? ` ${t('tutorial.mobile')}` : '');
    this.el.prog.textContent = t('tutorial.progress', { n: this.index + 1, total });
    this.el.dots.innerHTML = this.steps.map((_, i) => `<i class="${i === this.index ? 'on' : ''}"></i>`).join('');
    this.el.next.textContent = this.index === total - 1 ? t('common.start') : t('common.next');
    this.el.demo.innerHTML = this._demoHtml(step.art);
    this.el.demo.className = 'tut-demo art-' + step.art + (this.isMobile ? ' mobile' : ' desktop');
  }

  _demoHtml(art) {
    if (art === 'move') {
      return `
        <div class="demo-move">
          <div class="demo-hands">
            <div class="demo-dir">
              <img class="demo-disc" src="assets/images/ui_button.png" alt="">
              <img class="demo-glyph" src="assets/images/ico_ui_6.png" alt="">
            </div>
            <div class="demo-dir">
              <img class="demo-disc" src="assets/images/ui_button.png" alt="">
              <img class="demo-glyph" src="assets/images/ico_ui_7.png" alt="">
            </div>
          </div>
          <img class="demo-hand" src="assets/images/ui_hand.png" alt="">
          <img class="demo-arrow" src="assets/images/ui_arrow.png" alt="">
        </div>`;
    }
    if (art === 'jump') {
      return `
        <div class="demo-jump">
          <img class="demo-key" src="assets/images/ui_key.png" alt="">
          <span class="demo-keylabel">SPACE</span>
          <img class="demo-hand" src="assets/images/ui_hand.png" alt="">
          <div class="demo-trail"></div>
        </div>`;
    }
    return `
      <div class="demo-attack">
        <div class="demo-btn"><img src="assets/images/ico_hud_4.png" alt=""></div>
        <img class="demo-hand" src="assets/images/ui_hand.png" alt="">
        <img class="demo-axe" src="assets/images/proj_axe.png" alt="">
      </div>`;
  }

  next() {
    if (this.index >= this.steps.length - 1) {
      this.close(false);
      return;
    }
    this.index += 1;
    this._render();
  }

  close(skipped) {
    this.root.classList.remove('show');
    const cb = this.onDone;
    this.onDone = null;
    if (cb) cb({ skipped, manual: this.manual });
  }
}

export default Tutorial;
