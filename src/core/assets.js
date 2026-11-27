/**
 * 资源加载
 * ------------------------------------------------------------------
 * 统一登记所有图片，按张数汇报进度（用于开屏进度条）。
 * 音频不在这里加载：交给 audio.js 用 fetch + decodeAudioData 按需解码，
 * 避免拖慢首屏。
 */

const ROOT = 'assets/images/';

/** 单文件构建（tools/build_web.py）时图片以 base64 内联，命中则用 data URI */
function resolveSrc(rel) {
  const map = typeof window !== 'undefined' ? window.__ASSETS__ : null;
  return (map && map[rel]) || rel;
}

/** key -> 文件名 */
export const IMAGE_MANIFEST = {
  // 背景
  bg_sky: 'bg_sky.jpg',
  bg_far: 'bg_far.jpg',
  bg_forest: 'bg_forest.jpg',
  bg_dusk: 'bg_dusk.jpg',
  bg_menu: 'bg_menu.jpg',
  cover: 'cover.png',

  // 主角四帧
  hero_0: 'hero_0.png',
  hero_1: 'hero_1.png',
  hero_2: 'hero_2.png',
  hero_3: 'hero_3.png',

  // 敌人
  enemy_goblin: 'enemy_goblin.png',
  enemy_archer: 'enemy_archer.png',
  enemy_bomber: 'enemy_bomber.png',
  enemy_plant: 'enemy_plant.png',
  boss_cyclops: 'boss_cyclops.png',

  // 拾取物
  pick_coin: 'pick_coin.png',
  pick_gem: 'pick_gem.png',
  pick_heart: 'pick_heart.png',
  pick_shield: 'pick_shield.png',

  // 弹道 / 特效
  proj_axe: 'proj_axe.png',
  proj_fire: 'proj_fire.png',
  proj_arrow: 'proj_arrow.png',
  fx_boom: 'fx_boom.png',
  fx_dust: 'fx_dust.png',

  // 场景道具
  prop_ground: 'prop_ground.png',
  prop_island: 'prop_island.png',
  prop_tree: 'prop_tree.png',
  prop_bush: 'prop_bush.png',
  prop_rock: 'prop_rock.png',
  prop_ladder: 'prop_ladder.png',

  // UI
  ui_logo: 'ui_logo.png',
  ui_panel: 'ui_panel.png',
  ui_button: 'ui_button.png',
  ui_barframe: 'ui_barframe.png',
  ui_hand: 'ui_hand.png',
  ui_arrow: 'ui_arrow.png',
  ui_key: 'ui_key.png',

  // HUD 图标（金币/宝石/生命/护盾/战斧/计时/暂停/声音）
  ico_hud_0: 'ico_hud_0.png',
  ico_hud_1: 'ico_hud_1.png',
  ico_hud_2: 'ico_hud_2.png',
  ico_hud_3: 'ico_hud_3.png',
  ico_hud_4: 'ico_hud_4.png',
  ico_hud_5: 'ico_hud_5.png',
  ico_hud_6: 'ico_hud_6.png',
  ico_hud_7: 'ico_hud_7.png',

  // 功能图标（播放/主页/重开/分享/关闭/信息/左/右）
  ico_ui_0: 'ico_ui_0.png',
  ico_ui_1: 'ico_ui_1.png',
  ico_ui_2: 'ico_ui_2.png',
  ico_ui_3: 'ico_ui_3.png',
  ico_ui_4: 'ico_ui_4.png',
  ico_ui_5: 'ico_ui_5.png',
  ico_ui_6: 'ico_ui_6.png',
  ico_ui_7: 'ico_ui_7.png',
};

class AssetStore {
  constructor() {
    this.images = new Map();
    this.ready = false;
    this.progress = 0;
  }

  /**
   * 加载全部图片。
   * @param {(p:number, loaded:number, total:number)=>void} onProgress 0..1
   */
  async loadAll(onProgress) {
    const entries = Object.entries(IMAGE_MANIFEST);
    const total = entries.length;
    let loaded = 0;

    const loadOne = ([key, file]) =>
      new Promise((resolve) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
          this.images.set(key, img);
          loaded++;
          this.progress = loaded / total;
          if (onProgress) onProgress(this.progress, loaded, total);
          resolve();
        };
        img.onerror = () => {
          // 单张失败不阻塞整局，画面上用占位色块兜底
          console.warn('[assets] 加载失败:', file);
          loaded++;
          this.progress = loaded / total;
          if (onProgress) onProgress(this.progress, loaded, total);
          resolve();
        };
        img.src = resolveSrc(ROOT + file);
      });

    // 并发加载（浏览器对同源并发数有限制，分批推入更平滑）
    const queue = entries.slice();
    const workers = new Array(6).fill(0).map(async () => {
      while (queue.length) {
        const item = queue.shift();
        await loadOne(item);
      }
    });
    await Promise.all(workers);
    this.ready = true;
    return this;
  }

  get(key) {
    return this.images.get(key) || null;
  }

  /** 宽高比，缺图时返回 1，避免除零 */
  ratio(key) {
    const im = this.get(key);
    return im ? im.width / im.height : 1;
  }
}

export const assets = new AssetStore();
export default assets;
