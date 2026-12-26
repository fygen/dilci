/**
 * js/data/languages.js - Desteklenen Çok Dilli Önayar Kataloğu (22 Dil)
 * UMD format: tarayıcıda window.LANGUAGES / window.getLanguage, Node'da module.exports
 */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    const api = factory();
    root.LANGUAGES = api.LANGUAGES;
    root.getLanguage = api.getLanguage;
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LANGUAGES = [
    { code: 'en-US', short: 'EN', flag: '🇺🇸', labelTr: 'İngilizce (ABD)', labelEn: 'English (US)', dir: 'ltr', dictApi: true },
    { code: 'en-GB', short: 'EN-GB', flag: '🇬🇧', labelTr: 'İngilizce (BK)', labelEn: 'English (UK)', dir: 'ltr', dictApi: true },
    { code: 'tr-TR', short: 'TR', flag: '🇹🇷', labelTr: 'Türkçe', labelEn: 'Turkish', dir: 'ltr', dictApi: false },
    { code: 'de-DE', short: 'DE', flag: '🇩🇪', labelTr: 'Almanca', labelEn: 'German', dir: 'ltr', dictApi: false },
    { code: 'fr-FR', short: 'FR', flag: '🇫🇷', labelTr: 'Fransızca', labelEn: 'French', dir: 'ltr', dictApi: false },
    { code: 'es-ES', short: 'ES', flag: '🇪🇸', labelTr: 'İspanyolca', labelEn: 'Spanish', dir: 'ltr', dictApi: false },
    { code: 'it-IT', short: 'IT', flag: '🇮🇹', labelTr: 'İtalyanca', labelEn: 'Italian', dir: 'ltr', dictApi: false },
    { code: 'ru-RU', short: 'RU', flag: '🇷🇺', labelTr: 'Rusça', labelEn: 'Russian', dir: 'ltr', dictApi: false },
    { code: 'ar-SA', short: 'AR', flag: '🇸🇦', labelTr: 'Arapça', labelEn: 'Arabic', dir: 'rtl', dictApi: false },
    { code: 'ja-JP', short: 'JA', flag: '🇯🇵', labelTr: 'Japonca', labelEn: 'Japanese', dir: 'ltr', dictApi: false },
    { code: 'ko-KR', short: 'KO', flag: '🇰🇷', labelTr: 'Korece', labelEn: 'Korean', dir: 'ltr', dictApi: false },
    { code: 'zh-CN', short: 'ZH', flag: '🇨🇳', labelTr: 'Çince', labelEn: 'Chinese', dir: 'ltr', dictApi: false },
    { code: 'pt-BR', short: 'PT', flag: '🇧🇷', labelTr: 'Portekizce', labelEn: 'Portuguese', dir: 'ltr', dictApi: false },
    { code: 'nl-NL', short: 'NL', flag: '🇳🇱', labelTr: 'Felemenkçe', labelEn: 'Dutch', dir: 'ltr', dictApi: false },
    { code: 'sv-SE', short: 'SV', flag: '🇸🇪', labelTr: 'İsveççe', labelEn: 'Swedish', dir: 'ltr', dictApi: false },
    { code: 'el-GR', short: 'EL', flag: '🇬🇷', labelTr: 'Yunanca', labelEn: 'Greek', dir: 'ltr', dictApi: false },
    { code: 'pl-PL', short: 'PL', flag: '🇵🇱', labelTr: 'Lehçe', labelEn: 'Polish', dir: 'ltr', dictApi: false },
    { code: 'hi-IN', short: 'HI', flag: '🇮🇳', labelTr: 'Hintçe', labelEn: 'Hindi', dir: 'ltr', dictApi: false },
    { code: 'fa-IR', short: 'FA', flag: '🇮🇷', labelTr: 'Farsça', labelEn: 'Persian', dir: 'rtl', dictApi: false },
    { code: 'uk-UA', short: 'UK', flag: '🇺🇦', labelTr: 'Ukraynaca', labelEn: 'Ukrainian', dir: 'ltr', dictApi: false },
    { code: 'he-IL', short: 'HE', flag: '🇮🇱', labelTr: 'İbranice', labelEn: 'Hebrew', dir: 'rtl', dictApi: false },
    { code: 'id-ID', short: 'ID', flag: '🇮🇩', labelTr: 'Endonezce', labelEn: 'Indonesian', dir: 'ltr', dictApi: false }
  ];

  function getLanguage(code) {
    if (!code) return LANGUAGES[0];
    const norm = String(code).trim().toLowerCase();
    const exact = LANGUAGES.find(l => l.code.toLowerCase() === norm);
    if (exact) return exact;
    const prefix = norm.split(/[-_]/)[0];
    const byPrefix = LANGUAGES.find(l => l.code.toLowerCase().startsWith(prefix + '-'));
    if (byPrefix) return byPrefix;
    return {
      code: String(code).trim(),
      short: prefix.toUpperCase().slice(0, 5) || 'LANG',
      flag: '🌐',
      labelTr: String(code).trim(),
      labelEn: String(code).trim(),
      dir: 'ltr',
      dictApi: prefix === 'en'
    };
  }

  return { LANGUAGES, getLanguage };
}));
