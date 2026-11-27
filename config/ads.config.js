/**
 * 广告位预设
 * ------------------------------------------------------------------
 * 当前没有广告账号，所以 enabled=false：不显示任何广告按钮，流程自动降级
 * （复活入口直接隐藏、结算不插屏）。拿到账号后把 enabled 改 true、
 * 填上对应渠道的广告位 ID 即可，无需改游戏逻辑。
 *
 * 渠道：none | mock | poki | crazygames | custom
 * 展示频率：maxPerRun（每局上限）、cooldownMs（冷却）、everyNPlays（每 N 局）
 */

export const ADS_CONFIG = {
  enabled: false,
  provider: 'none',
  testMode: true,

  // 全局播放策略
  global: {
    pauseGameDuringAd: true,
    muteAudioDuringAd: true,
    fillTimeoutMs: 9000,
  },

  // 广告位
  placements: {
    // 复活：看过一次广告原地满血继续
    revive: {
      format: 'rewarded',
      id: '',
      enabled: true,
      maxPerRun: 1,
      cooldownMs: 0,
    },
    // 结算金币翻倍
    doubleCoins: {
      format: 'rewarded',
      id: '',
      enabled: true,
      maxPerRun: 1,
      cooldownMs: 0,
    },
    // 结算插屏
    resultInterstitial: {
      format: 'interstitial',
      id: '',
      enabled: false,
      everyNPlays: 3,
      cooldownMs: 60000,
    },
    // 开局插屏（默认关闭，避免打断首局体验）
    startInterstitial: {
      format: 'interstitial',
      id: '',
      enabled: false,
      everyNPlays: 4,
      cooldownMs: 90000,
    },
  },

  // 各渠道接入参数（占位，接入时填）
  channels: {
    poki: { sdkUrl: 'https://game-cdn.poki.com/scripts/v2/poki-sdk.js', gameId: '' },
    crazygames: { sdkUrl: 'https://sdk.crazygames.com/crazygames-sdk-v3.js' },
    custom: { scriptUrl: '', adapterGlobal: 'GameAdAdapter' },
  },

  // 曝光埋点（沿用公共 SDK 的 trackAd）
  tracking: {
    enabled: true,
  },
};

export default ADS_CONFIG;
