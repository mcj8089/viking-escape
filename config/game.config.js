/**
 * 全局玩法与画面配置
 * ------------------------------------------------------------------
 * 所有手感相关的数值集中在这里，改这里即可调平衡，游戏逻辑不写死数字。
 * 逻辑分辨率固定 1920x1080，渲染时按屏幕等比缩放。
 */

export const GAME_CONFIG = {
  meta: {
    name: 'Viking Escape',
    version: '1.0.0',
    // 逻辑画布尺寸（所有坐标都基于它）
    width: 1920,
    height: 1080,
    // 地面顶部所在的 y
    groundY: 900,
  },

  // 伪 3D 视差：数值越小越远，滚得越慢
  parallax: {
    sky: 0.02,
    far: 0.08,
    mid: 0.26,
    props: 0.62,
    ground: 1.0,
    foreground: 1.28,
  },

  world: {
    gravity: 2900,          // 重力加速度 px/s^2
    baseSpeed: 520,         // 起跑速度 px/s
    maxSpeed: 880,          // 速度上限
    speedRampPerSec: 2.1,   // 每秒自然加速
    sprintMul: 1.22,        // 按住前进的加速倍率
    brakeMul: 0.72,         // 按住后退的减速倍率
    runDuration: 180,       // 单局时长（秒）——原作 3:00 倒计时
    bossAt: 118,            // 剩余多少秒时进入 BOSS 战
    spawnLead: 1500,        // 敌人在屏幕右侧多远处生成
    groundChunkW: 760,      // 地面拼块宽度
    // ---- 地形节奏（高度变化的两个来源）----
    // 峡谷：地面断开，坑内串 2~3 块踏脚岛，必须连跳通过
    canyonFirstAt: 3000,    // 第一次出现峡谷的世界坐标
    canyonEveryMin: 2400,   // 之后每隔多远再来一次
    canyonEveryMax: 4600,
    // 峡谷宽度：太宽会变成屏幕上一大片黑坑（看着像地面缺了一块），
    // 330~470 刚好是「看得见对岸、一跳能过」的宽度
    canyonWidthMin: 330,
    canyonWidthMax: 470,
    // 岛链：4~5 座岛排成抛物线，顶端给宝石
    chainFirstAt: 1700,
    chainEveryMin: 1400,
    chainEveryMax: 2900,
    chainIslandW: [215, 300],   // 单座岛宽度区间
    chainGap: [104, 146],       // 岛间空隙（一次跳跃可过）
    // 抛物线最高抬升。单跳高度上限 = jumpVel^2 / (2*gravity) ≈ 282px，
    // 相邻岛的高度差 ≈ 0.866*peak（4 座时），所以 peak 上限压到 230，
    // 台阶差最多 200 —— 留出余量，否则冲刺时会在最高点前擦着岛边掉下来。
    chainPeak: [140, 230],
    // 悬浮岛可踩软边：碰撞盒左右各宽出这么多像素，必须和渲染层画的
    // 「站立面」等宽。以前渲染比碰撞每边宽 46px，岛边缘有一圈
    // 「看着是草、踩上去是空气」的假草边，表现就是「跳上岛又掉下去」。
    islandLip: 12,
  },

  player: {
    maxHp: 100,
    startAmmo: 120,
    maxAmmo: 999,
    scaleH: 330,            // 主角绘制高度
    hitW: 168,              // 碰撞盒宽
    hitH: 236,              // 碰撞盒高
    jumpVel: -1280,
    coyote: 0.11,           // 离开平台后仍可起跳的宽容时间
    jumpBuffer: 0.14,       // 提前按跳的缓存时间
    slideMul: 0.55,         // 下蹲时的受击面积/速度
    invulnOnHit: 1.15,
    hpRegenPerZone: 0,      // 保留字段
  },

  weapons: {
    axe: {
      id: 'axe',
      damage: 26,
      speed: 1180,
      cooldown: 0.34,
      ammoCost: 1,
      gravity: 120,
      life: 1.6,
      pierce: 0,
      splash: 0,
      sprite: 'proj_axe',
      sfx: 'throw',
    },
    fire: {
      id: 'fire',
      damage: 46,
      speed: 880,
      cooldown: 0.72,
      ammoCost: 3,
      gravity: -40,
      life: 2.2,
      pierce: 0,
      splash: 150,
      sprite: 'proj_fire',
      sfx: 'throw',
    },
  },

  // 敌人基础数值；实际值再乘关卡难度系数
  enemies: {
    goblin: { hp: 70, speed: 118, damage: 12, score: 25, w: 120, h: 190, drop: 0.75 },
    archer: { hp: 55, speed: 74, damage: 10, score: 35, w: 116, h: 190, drop: 0.8 },
    bomber: { hp: 48, speed: 150, damage: 14, score: 40, w: 150, h: 150, drop: 0.8 },
    plant: { hp: 95, speed: 0, damage: 16, score: 30, w: 150, h: 200, drop: 0.6 },
    boss: {
      hp: 780, speed: 120, damage: 20, score: 800, w: 420, h: 500,
      slamCooldown: 4.2, rockCooldown: 6.4, phase2At: 0.55,
    },
  },

  pickups: {
    coin: { value: 10, score: 10 },
    gem: { value: 1, score: 80 },
    heart: { heal: 22 },
    shield: { duration: 6 },
    ammo: { amount: 45 },
  },

  camera: {
    followY: 0.18,      // 垂直跟随系数
    lookAhead: 260,     // 视线前瞻
    shakeDecay: 6.5,
    maxShake: 26,
  },

  // 移动端 / 低端机降配策略
  quality: {
    desktop: { dpr: 2, particles: 1.0, parallaxProps: 26, shadows: true, glow: true },
    mobile: { dpr: 1.5, particles: 0.55, parallaxProps: 14, shadows: true, glow: false },
    low: { dpr: 1.0, particles: 0.3, parallaxProps: 8, shadows: false, glow: false },
  },
};

export default GAME_CONFIG;
