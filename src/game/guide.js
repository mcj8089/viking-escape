/**
 * 玩法引导
 * ------------------------------------------------------------------
 * 两层引导：
 *   1) 首次进入的分步教学（覆盖层，带手势/按键动画，可跳过可重看）；
 *   2) 局内实时提示（断崖、敌人、可拾取物），用呼吸光环 + 指向箭头，
 *      只在该阶段出现一次，完成后自动消失。
 *
 * 进度写入存档（tutorialDone），二次进入不再自动弹教学，
 * 但可以从「设置 → 玩法教学」重看。
 */
import { t } from '../core/i18n.js';

export const TUTORIAL_STEPS = [
  { id: 'move', titleKey: 'tutorial.step1.title', descKey: 'tutorial.step1.desc', art: 'move' },
  { id: 'jump', titleKey: 'tutorial.step2.title', descKey: 'tutorial.step2.desc', art: 'jump' },
  { id: 'attack', titleKey: 'tutorial.step3.title', descKey: 'tutorial.step3.desc', art: 'attack' },
];

export class Guide {
  constructor({ ui, save }) {
    this.ui = ui;
    this.save = save;
    this.hints = [];
    this.seen = { jump: false, attack: false, collect: false, enemySeen: false };
  }

  get tutorialDone() {
    return !!this.save.get('tutorialDone');
  }

  /** 开始教学（自动或手动重看） */
  openTutorial(manual = false) {
    this.ui.showTutorial(TUTORIAL_STEPS, {
      manual,
      onDone: () => {
        this.save.patch({ tutorialDone: true });
        if (this.onTutorialDone) this.onTutorialDone(manual);
      },
    });
  }

  /** 局内行为上报：用于"进度式披露"，完成动作就不再提示 */
  notify(action) {
    if (action in this.seen) this.seen[action] = true;
  }

  /** 创建一个世界坐标锚定的提示 */
  hint(key, wx, wy, ttl = 3.0) {
    this.hints.push({ key, wx, wy, ttl, age: 0, seed: Math.random() * 6.28 });
    if (this.hints.length > 3) this.hints.shift();
  }

  clearHints() {
    this.hints.length = 0;
    this.ui.hintAt(null);
  }

  /** 每帧同步到屏幕坐标（跟随镜头） */
  update(dt, camera) {
    if (!this.hints.length) return;
    for (let i = this.hints.length - 1; i >= 0; i--) {
      const h = this.hints[i];
      h.age += dt;
      if (h.age >= h.ttl) this.hints.splice(i, 1);
    }
    const h = this.hints[0];
    if (!h) {
      this.ui.hintAt(null);
      return;
    }
    this.ui.hintAt({
      key: h.key,
      text: t(h.key),
      x: h.wx - camera.x,
      y: h.wy,
      alpha: Math.min(1, h.age * 5) * Math.min(1, (h.ttl - h.age) * 2.2),
      seed: h.seed,
    });
  }
}

export default Guide;
