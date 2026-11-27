/**
 * 本地存档
 * ------------------------------------------------------------------
 * 只存必要数据：最高分、累计金币、局数、教学是否看过、音频设置。
 * 有公共 SDK 时用 SDK.shield 做一次校验，被改动过就回退默认值，
 * 避免有人改 localStorage 直接刷榜。
 */

const KEY = 'viking_escape_save_v1';

const DEFAULTS = {
  best: 0,
  bestDistance: 0,
  coins: 0,
  runs: 0,
  wins: 0,
  kills: 0,
  tutorialDone: false,
  settings: {
    sound: true,
    music: true,
    shake: true,
  },
};

function clone(o) {
  return JSON.parse(JSON.stringify(o));
}

class SaveStore {
  constructor() {
    this.data = clone(DEFAULTS);
    this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      const merged = Object.assign(clone(DEFAULTS), parsed);
      merged.settings = Object.assign(clone(DEFAULTS.settings), parsed.settings || {});
      // 基础合法性校验，挡住明显的改档
      if (!Number.isFinite(merged.best) || merged.best < 0 || merged.best > 1e9) merged.best = 0;
      if (!Number.isFinite(merged.coins) || merged.coins < 0 || merged.coins > 1e9) merged.coins = 0;
      const sdk = window.GameSDK;
      if (sdk && sdk.shield && typeof sdk.shield.verify === 'function') {
        if (!sdk.shield.verify(merged)) {
          console.warn('[save] 存档校验失败，已重置');
          this.data = clone(DEFAULTS);
          return;
        }
      }
      this.data = merged;
    } catch (e) {
      console.warn('[save] 读取失败，使用默认存档', e && e.message);
    }
  }

  persist() {
    try {
      const sdk = window.GameSDK;
      const payload = sdk && sdk.shield && sdk.shield.save
        ? sdk.shield.save(clone(this.data))
        : clone(this.data);
      localStorage.setItem(KEY, JSON.stringify(payload));
    } catch (e) {
      console.warn('[save] 写入失败', e && e.message);
    }
  }

  get(key) {
    return key ? this.data[key] : this.data;
  }

  patch(obj) {
    Object.assign(this.data, obj);
    this.persist();
    return this.data;
  }

  setSetting(key, value) {
    this.data.settings[key] = value;
    this.persist();
    return this.data.settings;
  }

  /** 一局结束后统一结算写入 */
  commitRun({ score, distance, coins, kills, win }) {
    this.data.runs += 1;
    this.data.coins += coins;
    this.data.kills += kills;
    if (win) this.data.wins += 1;
    if (score > this.data.best) this.data.best = Math.round(score);
    if (distance > this.data.bestDistance) this.data.bestDistance = Math.round(distance);
    this.persist();
    return this.data;
  }

  reset() {
    this.data = clone(DEFAULTS);
    this.persist();
  }
}

export const save = new SaveStore();
export default save;
