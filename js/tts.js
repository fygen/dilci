/**
 * js/tts.js - Hibrit Çok Dilli Seslendirme Motoru + Toplu Offline Önbellekleme
 * 1) İngilizce: Free Dictionary API → yedek olarak Wikimedia Commons telaffuz sesi.
 * 2) Diğer diller (DE, FR, ES, IT, RU, JA, KO, ZH, AR, TR vb.): Wikimedia Commons CORS API.
 * 3) İndirilen sesler IndexedDB audioCache deposuna kaydedilir (daha sonra %100 offline çalar).
 * 4) Safari/iOS .ogg uyumsuzluğunda veya ağ hatasında anında yerel Web Speech API'ye düşer.
 * UMD format: tarayıcıda window.TTS, Node'da module.exports
 */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory(root);
  } else {
    root.TTS = factory(root);
  }
}(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  const WIKIMEDIA_PREFIX = {
    en: 'En',
    de: 'De',
    fr: 'Fr',
    es: 'Es',
    it: 'It',
    ru: 'Ru',
    ja: 'Ja',
    ko: 'Ko',
    zh: 'Zh',
    ar: 'Ar',
    pt: 'Pt',
    nl: 'Nl',
    sv: 'Sv',
    el: 'El',
    pl: 'Pl',
    tr: 'Tr',
    uk: 'Uk',
    he: 'He',
    hi: 'Hi',
    fa: 'Fa',
    id: 'Id'
  };

  let currentAudio = null;
  let currentObjectUrl = null;
  let voiceListeners = [];

  const settings = {
    rate: 0.9,
    onlineAudio: true,
    voicesByLang: {}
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
      try { URL.revokeObjectURL(currentObjectUrl); } catch (e) {}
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

  function isSingleWordCandidate(cleanText) {
    if (!cleanText || cleanText.length > 28) return false;
    return !/\s/.test(cleanText) && !/[,;:.!?]/.test(cleanText);
  }

  function canPlayMime(mime) {
    if (!mime) return true;
    if (typeof document === 'undefined' || typeof Audio === 'undefined') return true;
    try {
      const probe = new Audio();
      const res = probe.canPlayType(mime);
      return res === 'probably' || res === 'maybe';
    } catch (e) {
      return true;
    }
  }

  function buildWikimediaSearchUrl(word, langCode) {
    const clean = cleanForSpeech(word);
    const normLang = String(langCode || 'en-US').toLowerCase();
    const prefix = normLang.split(/[-_]/)[0];
    let wmPrefix = WIKIMEDIA_PREFIX[prefix] || (prefix.charAt(0).toUpperCase() + prefix.slice(1));
    if (prefix === 'en') {
      wmPrefix = normLang.includes('gb') ? 'En-uk' : 'En-us';
    }
    const query = `intitle:"${wmPrefix}-${clean}" filetype:audio`;
    return `https://commons.wikimedia.org/w/api.php?action=query&list=search&srnamespace=6&srlimit=5&srsearch=${encodeURIComponent(query)}&format=json&origin=*`;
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

  async function fetchWithTimeout(url, timeoutMs, externalSignal) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    let onAbort = null;
    if (controller && externalSignal) {
      if (externalSignal.aborted) {
        if (timer) clearTimeout(timer);
        throw new Error('ABORTED');
      }
      onAbort = () => controller.abort();
      externalSignal.addEventListener('abort', onAbort, { once: true });
    }
    try {
      const res = await fetch(url, controller ? { signal: controller.signal } : {});
      return res;
    } finally {
      if (timer) clearTimeout(timer);
      if (externalSignal && onAbort) externalSignal.removeEventListener('abort', onAbort);
    }
  }

  async function fetchDictionaryAudioBlob(cleanText, langCode, externalSignal) {
    const lower = cleanText.toLowerCase();
    if (!/^[a-z][a-z'-]{0,24}$/.test(lower)) return null;
    try {
      const res = await fetchWithTimeout(
        `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(lower)}`,
        2500,
        externalSignal
      );
      if (!res.ok) return null;
      const json = await res.json();
      if (!Array.isArray(json)) return null;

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
      if (candidates.length === 0) return null;

      const chosenUrl = candidates.find(u => (preferUk ? /-uk/i.test(u) : /-us/i.test(u))) || candidates[0];
      const audioRes = await fetchWithTimeout(chosenUrl, 2500, externalSignal);
      if (!audioRes.ok) return null;
      const blob = await audioRes.blob();
      if (!blob || blob.size < 200) return null;
      return { blob, mimeType: blob.type || 'audio/mpeg' };
    } catch (e) {
      return null;
    }
  }

  async function fetchWikimediaAudioBlob(cleanText, langCode, externalSignal) {
    try {
      const searchUrl = buildWikimediaSearchUrl(cleanText, langCode);
      const res = await fetchWithTimeout(searchUrl, 2500, externalSignal);
      if (!res.ok) return null;
      const data = await res.json();
      const hits = data && data.query && Array.isArray(data.query.search) ? data.query.search : [];
      if (hits.length === 0) return null;

      // Prefer .mp3/.wav; allow .ogg/.oga only if browser supports it
      const mp3Hit = hits.find(h => /\.(mp3|wav)$/i.test(h.title || ''));
      const oggHit = hits.find(h => /\.(ogg|oga)$/i.test(h.title || ''));
      const chosen = mp3Hit || (oggHit && canPlayMime('audio/ogg') ? oggHit : null);
      if (!chosen || !chosen.title) return null;

      const infoUrl = `https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent(chosen.title)}&prop=imageinfo&iiprop=url|mime&format=json&origin=*`;
      const infoRes = await fetchWithTimeout(infoUrl, 2500, externalSignal);
      if (!infoRes.ok) return null;
      const infoJson = await infoRes.json();
      const pages = infoJson && infoJson.query && infoJson.query.pages ? Object.values(infoJson.query.pages) : [];
      const ii = pages[0] && Array.isArray(pages[0].imageinfo) ? pages[0].imageinfo[0] : null;
      if (!ii || !ii.url) return null;
      if (ii.mime && !canPlayMime(ii.mime)) return null;

      const audioRes = await fetchWithTimeout(ii.url, 3000, externalSignal);
      if (!audioRes.ok) return null;
      const blob = await audioRes.blob();
      if (!blob || blob.size < 200) return null;
      return { blob, mimeType: ii.mime || blob.type || 'audio/ogg' };
    } catch (e) {
      return null;
    }
  }

  async function fetchRemoteAudioForWord(cleanText, langCode, externalSignal) {
    const isEnglish = String(langCode || '').toLowerCase().startsWith('en');
    if (isEnglish) {
      const dict = await fetchDictionaryAudioBlob(cleanText, langCode, externalSignal);
      if (dict) return dict;
    }
    return fetchWikimediaAudioBlob(cleanText, langCode, externalSignal);
  }

  function makeCacheKey(cleanText, langCode) {
    const prefix = String(langCode || 'en').toLowerCase().split(/[-_]/)[0];
    return `${prefix}:${cleanText.toLowerCase()}`;
  }

  async function tryRemoteAudio(cleanText, langCode, rateOverride) {
    if (!isSingleWordCandidate(cleanText)) return false;

    const cacheKey = makeCacheKey(cleanText, langCode);
    if (root && root.DilciDB) {
      const cached = await root.DilciDB.getAudio(cacheKey);
      if (cached && cached.blob && canPlayMime(cached.mimeType || cached.blob.type)) {
        try {
          await playBlob(cached.blob, rateOverride);
          return true;
        } catch (e) {}
      }
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    if (!settings.onlineAudio) return false;

    const fetched = await fetchRemoteAudioForWord(cleanText, langCode);
    if (!fetched) return false;

    if (root && root.DilciDB) {
      await root.DilciDB.putAudio(cacheKey, fetched.blob, fetched.mimeType);
    }
    try {
      await playBlob(fetched.blob, rateOverride);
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

    if (!opts.forceWebSpeech && settings.onlineAudio) {
      const played = await tryRemoteAudio(clean, langCode, opts.rate);
      if (played) return true;
    }

    const ok = speakWebSpeech(clean, langCode, opts.rate);
    if (!ok && typeof opts.onUnsupported === 'function') {
      opts.onUnsupported();
    }
    return ok;
  }

  /**
   * Aktif kapsamdaki kelimelerin gerçek telaffuz seslerini toplu indirip IndexedDB'de önbellekler.
   */
  async function prefetchWords(words, langCode = 'en-US', opts = {}) {
    const signal = opts.signal || null;
    const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;
    const seen = new Set();
    const queue = [];

    (words || []).forEach(w => {
      const text = typeof w === 'string' ? w : (w && w.word);
      const clean = cleanForSpeech(text);
      if (!isSingleWordCandidate(clean)) return;
      const key = makeCacheKey(clean, langCode);
      if (!seen.has(key)) {
        seen.add(key);
        queue.push({ clean, key });
      }
    });

    const stats = { total: queue.length, done: 0, cached: 0, fetched: 0, failed: 0, aborted: false };
    if (onProgress) onProgress(Object.assign({}, stats));
    if (queue.length === 0) return stats;

    let cursor = 0;
    const concurrency = 2;

    async function worker() {
      while (cursor < queue.length) {
        if (signal && signal.aborted) {
          stats.aborted = true;
          return;
        }
        const item = queue[cursor++];
        try {
          if (root && root.DilciDB) {
            const existing = await root.DilciDB.getAudio(item.key);
            if (existing && existing.blob) {
              stats.cached++;
              stats.done++;
              if (onProgress) onProgress(Object.assign({}, stats));
              continue;
            }
          }
          const result = await fetchRemoteAudioForWord(item.clean, langCode, signal);
          if (signal && signal.aborted) {
            stats.aborted = true;
            return;
          }
          if (result && root && root.DilciDB) {
            await root.DilciDB.putAudio(item.key, result.blob, result.mimeType);
            stats.fetched++;
          } else {
            stats.failed++;
          }
        } catch (e) {
          if (signal && signal.aborted) {
            stats.aborted = true;
            return;
          }
          stats.failed++;
        }
        stats.done++;
        if (onProgress) onProgress(Object.assign({}, stats));
      }
    }

    await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, () => worker()));
    return stats;
  }

  return {
    configure,
    getSettings,
    stop,
    speak,
    getAllVoices,
    getVoicesForLang,
    onVoicesChanged,
    cleanForSpeech,
    canPlayMime,
    buildWikimediaSearchUrl,
    prefetchWords
  };
}));
