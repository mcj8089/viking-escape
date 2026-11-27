/**
 * 关卡 / 难度曲线
 * ------------------------------------------------------------------
 * 单局是一条 3 分钟的逃亡路线，按时间切成三个区域（Zone）：
 *   1. 晨光林道  —— 教学与热身，只有近战哥布林和少量食人花
 *   2. 密林深处  —— 加入弓箭手与飞行炸弹兵，平台更密
 *   3. 巨魔空地  —— BOSS 战，独眼巨人 + 杂兵骚扰
 * 每个区域有自己的刷怪权重、平台密度、色调与音乐。
 */

export const ZONES = [
  {
    id: 'dawn',
    name: 'run.zone.dawn',
    from: 0,
    to: 56,
    bg: 'bg_forest',
    tint: 'rgba(255, 226, 158, 0.16)',   // 叠加在背景上的色调
    fog: 'rgba(255, 240, 205, 0.10)',
    platformRate: 0.26,
    pickupRate: 1.0,
    enemyRate: 0.85,        // 刷怪速度系数（越大越密）
    maxAlive: 3,            // 同屏敌人上限
    hpScale: 1.0,
    spawn: [
      { type: 'goblin', weight: 5 },
      { type: 'archer', weight: 2 },
      { type: 'plant', weight: 3 },
    ],
    music: 'run',
  },
  {
    id: 'deep',
    name: 'run.zone.deep',
    from: 56,
    to: 118,
    bg: 'bg_forest',
    tint: 'rgba(120, 200, 150, 0.14)',
    fog: 'rgba(190, 240, 220, 0.10)',
    platformRate: 0.34,
    pickupRate: 1.15,
    enemyRate: 1.45,
    maxAlive: 5,
    hpScale: 1.18,
    spawn: [
      { type: 'goblin', weight: 4 },
      { type: 'archer', weight: 3 },
      { type: 'bomber', weight: 3 },
      { type: 'plant', weight: 2 },
    ],
    music: 'run',
  },
  {
    id: 'glade',
    name: 'run.zone.glade',
    from: 118,
    to: 180,
    bg: 'bg_dusk',
    tint: 'rgba(255, 150, 90, 0.18)',
    fog: 'rgba(255, 200, 150, 0.10)',
    platformRate: 0.24,
    pickupRate: 1.4,
    enemyRate: 1.1,
    maxAlive: 4,
    hpScale: 1.32,
    spawn: [
      { type: 'goblin', weight: 3 },
      { type: 'archer', weight: 2 },
      { type: 'bomber', weight: 2 },
    ],
    music: 'boss',
  },
];

/** 时间 → 区域 */
export function zoneAt(elapsed) {
  for (let i = ZONES.length - 1; i >= 0; i--) {
    if (elapsed >= ZONES[i].from) return ZONES[i];
  }
  return ZONES[0];
}

/** 难度系数：随时间平滑上升，避免后段数值陡跳 */
export function difficultyAt(elapsed) {
  const t = Math.min(1, elapsed / 180);
  return 1 + t * 0.55;
}

/** 通关结算奖励：剩余血量越多，逃脱奖励越高 */
export function clearBonus(hp, maxHp, coins) {
  return Math.round(600 + (hp / maxHp) * 900 + coins * 2);
}

export default { ZONES, zoneAt, difficultyAt, clearBonus };
