/**
 * 域名锁配置
 * ------------------------------------------------------------------
 * 只允许本地调试域名与 pipygames.com 运行；其它域名在资源加载完成后，
 * 倒计时 3 秒自动跳转到官网。逻辑实现见 src/core/domain-lock.js
 * （优先使用公共 SDK 的 protect.guardDomain）。
 */

export const DOMAINS_CONFIG = {
  enabled: true,
  allowedHosts: [
    'localhost',
    '127.0.0.1',
    '::1',
    'pipygames.com',
    'www.pipygames.com',
  ],
  redirectUrl: 'https://pipygames.com',
  redirectDelay: 3,           // 秒
  allowFileProtocol: true,    // 本地双击 index.html 时放行（上线前置 false）
  messageKey: 'domain.lock',
  redirectKey: 'domain.redirect',
};

export default DOMAINS_CONFIG;
