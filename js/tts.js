/**
 * js/tts.js - Hibrit Çok Dilli Seslendirme Motoru
 * 1) Online iken İngilizce tek/çift kelimeler için Free Dictionary API'den gerçek telaffuz indirip
 *    IndexedDB'de önbelleğe alır (daha sonra %100 offline çalar).
 * 2) Hata / offline / diğer tüm dillerde anında Web Speech API (yerel ses) kullanır.
 */
(function (root) {
  'use strict';

  let currentAudio = null;
  let currentObjectUrl = null;
  let voiceListeners = [];

  const settings = {
    rate: 0.9,
    onlineAudio: true,
    voicesByLang: {} // { 'en-US': 'Google US English', ... }
  };

  function configure(partial) {
    Object.assign(settings, partial || {});
  }

  function getSettings() {
    return Object.assign({}, settings);
  }

  function stop() {
    if (currentAudio) {
      try {
        currentAudio.pause();
        currentAudio.src = '';
      } catch (e) {}
      currentAudio = null;
    }
    if (currentObjectUrl) {
      try {
        URL.revokeObjectURL(currentObjectUrl);
      } catch (e) {}
      currentObjectUrl = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }
  }

  function cleanForSpeech(text) {
    if (!text) return '';
    return String(text)
      .replace(/\(.*?\)/g, ' ')
      .replace(/↔/g, ', ')
      .replace(/\s+\/\s+/g, ', ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function getAllVoices() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    return window.speechSynthesis.getVoices() || [];
  }

  function getVoicesForLang(langCode) {
    const all = getAllVoices();
    const norm = String(langCode || 'en-US').toLowerCase();
    const prefix = norm.split(/[-_]/)[0];
    const matching = all.filter(v => {
      const vl = (v.lang || '').toLowerCase();
      return vl === norm || vl.startsWith(prefix + '-') || vl === prefix;
    });
    return matching.sort((a, b) => {
      const aExact = (a.lang || '').toLowerCase() === norm ? 1 : 0;
      const bExact = (b.lang || '').toLowerCase() === norm ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
      if (a.localService !== b.localService) return a.localService ? -1 : 1;
      return (a.name || '').localeCompare(b.name || '');
    });
  }

  function onVoicesChanged(cb) {
    if (typeof cb === 'function') voiceListeners.push(cb);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = () => {
        voiceListeners.forEach(fn => {
          try { fn(getAllVoices()); } catch (e) {}
        });
      };
    }
  }

  function playBlob(blob, rateOverride) {
    return new Promise((resolve, reject) => {
      try {
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        const r = typeof rateOverride === 'number' ? rateOverride : (settings.rate || 1);
        audio.playbackRate = Math.min(1.5, Math.max(0.6, r));
        currentAudio = audio;
        currentObjectUrl = url;
        audio.onended = () => {
          URL.revokeObjectURL(url);
          if (currentObjectUrl === url) currentObjectUrl = null;
          if (currentAudio === audio) currentAudio = null;
          resolve(true);
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          if (currentObjectUrl === url) currentObjectUrl = null;
          if (currentAudio === audio) currentAudio = null;
          reject(new Error('AUDIO_PLAY_FAILED'));
        };
        const p = audio.play();
        if (p && typeof p.catch === 'function') {
          p.catch(err => reject(err));
        }
      } catch (e) {
        reject(e);
      }
    });
  }

  async function fetchWithTimeout(url, timeoutMs) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, controller ? { signal: controller.signal } : {});
      return res;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function tryDictionaryAudio(cleanText, langCode) {
    const lower = cleanText.toLowerCase();
    // Only single words (up to 20 chars, letters/hyphen) for clean Dictionary API hits
    if (!/^[a-z][a-z'-]{0,24}$/.test(lower)) return false;

    const cacheKey = `en:${lower}`;
    if (root.DilciDB) {
      const cached = await root.DilciDB.getAudio(cacheKey);
      if (cached && cached.blob) {
        try {
          await playBlob(cached.blob);
          return true;
        } catch (e) {
          // fallback below
        }
      }
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    if (!settings.onlineAudio) return false;

    try {
      const res = await fetchWithTimeout(
        `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(lower)}`,
        2500
      );
      if (!res.ok) return false;
      const json = await res.json();
      if (!Array.isArray(json)) return false;

      const preferUk = String(langCode || '').toLowerCase().includes('gb');
      const candidates = [];
      json.forEach(entry => {
        if (Array.isArray(entry.phonetics)) {
          entry.phonetics.forEach(ph => {
            if (ph && ph.audio && typeof ph.audio === 'string' && ph.audio.startsWith('http')) {
              candidates.push(ph.audio);
            }
          });
        }
      });
      if (candidates.length === 0) return false;

      const chosenUrl =
        candidates.find(u => (preferUk ? /-uk/i.test(u) : /-us/i.test(u))) ||
        candidates[0];

      const audioRes = await fetchWithTimeout(chosenUrl, 2500);
      if (!audioRes.ok) return false;
      const blob = await audioRes.blob();
      if (!blob || blob.size < 200) return false;

      if (root.DilciDB) {
        await root.DilciDB.putAudio(cacheKey, blob, blob.type || 'audio/mpeg');
      }
      await playBlob(blob);
      return true;
    } catch (e) {
      return false;
    }
  }

  function speakWebSpeech(cleanText, langCode, rateOverride) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return false;
    }
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = langCode || 'en-US';
    utterance.rate = typeof rateOverride === 'number' ? rateOverride : (settings.rate || 0.9);

    const voices = getVoicesForLang(langCode);
    const savedName = settings.voicesByLang[langCode] || settings.voicesByLang[(langCode || '').split('-')[0]];
    if (savedName) {
      const saved = getAllVoices().find(v => v.name === savedName);
      if (saved) utterance.voice = saved;
    } else if (voices.length > 0) {
      utterance.voice = voices[0];
    }

    window.speechSynthesis.speak(utterance);
    return true;
  }

  async function speak(text, langCode = 'en-US', opts = {}) {
    stop();
    const clean = cleanForSpeech(text);
    if (!clean) return false;

    const isEnglish = String(langCode || '').toLowerCase().startsWith('en');
    if (isEnglish && !opts.forceWebSpeech && settings.onlineAudio) {
      const played = await tryDictionaryAudio(clean, langCode);
      if (played) return true;
    }

    const ok = speakWebSpeech(clean, langCode, opts.rate);
    if (!ok && typeof opts.onUnsupported === 'function') {
      opts.onUnsupported();
    }
    return ok;
  }

  root.TTS = {
    configure,
    getSettings,
    stop,
    speak,
    getAllVoices,
    getVoicesForLang,
    onVoicesChanged,
    cleanForSpeech
  };
}(typeof self !== 'undefined' ? self : this));
