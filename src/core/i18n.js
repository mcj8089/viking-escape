/**
 * 国际化
 * ------------------------------------------------------------------
 * 语言由配置决定（config/locales.js 的 ACTIVE_LANG），游戏内不提供切换入口。
 * 用法：t('hud.score') / t('share.text', { name: 'Ragnar' })
 */
import { LOCALES, ACTIVE_LANG } from '../../config/locales.js';

class I18n {
  constructor() {
    // 优先级：URL ?lang= > 运行时注入 window.__LANG__ > 配置文件 ACTIVE_LANG
    // 说明：这是部署/调试用的入口，游戏界面里没有任何切换语言的按钮。
    let lang = ACTIVE_LANG;
    if (typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search).get('lang');
      if (q) lang = q;
      else if (window.__LANG__) lang = window.__LANG__;
    }
    this.lang = lang === 'zh' ? 'zh' : 'en';
    this.dict = LOCALES[this.lang] || LOCALES.en;
  }

  /** 取文案，缺失时回退英文，再回退 key 本身，避免界面出现空白 */
  t(key, vars) {
    let s = this.dict[key];
    if (s === undefined) s = LOCALES.en[key];
    if (s === undefined) s = key;
    if (vars) {
      s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? String(vars[k]) : m));
    }
    return s;
  }

  /** 语言标识，用于 <html lang> */
  get code() {
    return this.lang === 'zh' ? 'zh-CN' : 'en';
  }

  /** 数字按语言习惯加千分位 */
  num(n) {
    return Math.round(n).toLocaleString(this.code);
  }
}

export const i18n = new I18n();
export const t = (k, v) => i18n.t(k, v);
export default i18n;
