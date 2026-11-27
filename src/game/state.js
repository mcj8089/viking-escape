/**
 * 单局状态
 * ------------------------------------------------------------------
 * 只放数据与纯计算，不碰渲染；引擎每帧更新它，UI 只读。
 */

export class RunState {
  constructor(cfg) {
    this.cfg = cfg;
    this.reset();
  }

  reset() {
    this.score = 0;
    this.coins = 0;
    this.gems = 0;
    this.kills = 0;
    this.distance = 0;
    this.timeLeft = this.cfg.world.runDuration;
    this.elapsed = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.zoneId = 'dawn';
    this.bossSpawned = false;
    this.bossDefeated = false;
    this.win = false;
    this.revives = 0;
  }

  get remaining() {
    return Math.max(0, this.timeLeft);
  }

  get multiplier() {
    if (this.combo >= 18) return 4;
    if (this.combo >= 10) return 3;
    if (this.combo >= 5) return 2;
    return 1;
  }

  tick(dt, scrollSpeed) {
    this.elapsed += dt;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    this.distance += (scrollSpeed * dt) / 12;
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
      }
    }
  }

  addScore(base) {
    const gained = Math.round(base * this.multiplier);
    this.score += gained;
    return gained;
  }

  addKill(score) {
    this.combo += 1;
    this.comboTimer = 3.2;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.kills += 1;
    return this.addScore(score);
  }

  addCoin(value = 1) {
    this.coins += value;
    return this.addScore(10 * value);
  }

  addGem(score = 80) {
    this.gems += 1;
    return this.addScore(score);
  }

  /** 受伤/受击会打断连击 */
  breakCombo() {
    this.combo = 0;
    this.comboTimer = 0;
  }
}

export default RunState;
