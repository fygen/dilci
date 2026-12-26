/**
 * js/db.js - IndexedDB Kalıcılık Katmanı + Eski localStorage (v2) Göçü + Tam Yedekleme
 * Tarayıcıda IndexedDB kullanılamazsa otomatik bellek/localStorage yedeğine düşer.
 */
(function (root) {
  'use strict';

  const DB_NAME = 'dilci_platform_v1';
  const DB_VERSION = 2;
  const STORES = ['decks', 'words', 'progress', 'answers', 'examStats', 'audioCache', 'meta', 'wordOverrides', 'deckOverrides', 'examSessions'];

  const FALLBACK_PREFIX = 'dilci_fb_';
  let dbInstance = null;
  let useFallback = false;

  function openDB() {
    if (dbInstance) return Promise.resolve(dbInstance);
    if (useFallback) return Promise.resolve(null);
    if (typeof indexedDB === 'undefined') {
      useFallback = true;
      return Promise.resolve(null);
    }

    return new Promise((resolve) => {
      let settled = false;
      const done = (val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(val);
      };

      const timer = setTimeout(() => {
        useFallback = true;
        done(null);
      }, 2000);

      let req;
      try {
        req = indexedDB.open(DB_NAME, DB_VERSION);
      } catch (e) {
        useFallback = true;
        done(null);
        return;
      }

      req.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains('decks')) {
          db.createObjectStore('decks', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('words')) {
          const ws = db.createObjectStore('words', { keyPath: 'id' });
          ws.createIndex('deckId', 'deckId', { unique: false });
        }
        if (!db.objectStoreNames.contains('progress')) {
          db.createObjectStore('progress', { keyPath: 'wordId' });
        }
        if (!db.objectStoreNames.contains('answers')) {
          db.createObjectStore('answers', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('examStats')) {
          db.createObjectStore('examStats', { keyPath: 'questionId' });
        }
        if (!db.objectStoreNames.contains('audioCache')) {
          db.createObjectStore('audioCache', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('wordOverrides')) {
          db.createObjectStore('wordOverrides', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('deckOverrides')) {
          db.createObjectStore('deckOverrides', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('examSessions')) {
          db.createObjectStore('examSessions', { keyPath: 'id' });
        }
      };

      req.onblocked = () => {
        useFallback = true;
        done(null);
      };

      req.onsuccess = (event) => {
        const db = event.target.result;
        db.onversionchange = () => {
          try { db.close(); } catch (e) {}
          dbInstance = null;
        };
        if (settled) {
          try { db.close(); } catch (e) {}
          return;
        }
        dbInstance = db;
        done(dbInstance);
      };

      req.onerror = () => {
        useFallback = true;
        done(null);
      };
    });
  }

  function fbReadStore(storeName) {
    try {
      const raw = localStorage.getItem(FALLBACK_PREFIX + storeName);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }

  function fbWriteStore(storeName, map) {
    try {
      localStorage.setItem(FALLBACK_PREFIX + storeName, JSON.stringify(map));
    } catch (e) {
      // quota full or restricted storage
    }
  }

  function keyPathFor(storeName) {
    if (storeName === 'progress') return 'wordId';
    if (storeName === 'answers' || storeName === 'audioCache' || storeName === 'meta') return 'key';
    if (storeName === 'examStats') return 'questionId';
    return 'id';
  }

  async function getAll(storeName) {
    const db = await openDB();
    if (!db) {
      if (storeName === 'audioCache') return [];
      return Object.values(fbReadStore(storeName));
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const req = store.getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => resolve([]);
      } catch (e) {
        resolve([]);
      }
    });
  }

  async function get(storeName, key) {
    const db = await openDB();
    if (!db) {
      if (storeName === 'audioCache') return null;
      const map = fbReadStore(storeName);
      return map[key] || null;
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const req = store.get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch (e) {
        resolve(null);
      }
    });
  }

  async function put(storeName, value) {
    const db = await openDB();
    if (!db) {
      if (storeName === 'audioCache') return;
      const map = fbReadStore(storeName);
      map[value[keyPathFor(storeName)]] = value;
      fbWriteStore(storeName, map);
      return;
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(value);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (e) {
        resolve(false);
      }
    });
  }

  async function putMany(storeName, items) {
    if (!items || !items.length) return true;
    const db = await openDB();
    if (!db) {
      if (storeName === 'audioCache') return false;
      const map = fbReadStore(storeName);
      const kp = keyPathFor(storeName);
      items.forEach(item => { map[item[kp]] = item; });
      fbWriteStore(storeName, map);
      return true;
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        items.forEach(item => store.put(item));
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (e) {
        resolve(false);
      }
    });
  }

  async function remove(storeName, key) {
    const db = await openDB();
    if (!db) {
      if (storeName === 'audioCache') return true;
      const map = fbReadStore(storeName);
      delete map[key];
      fbWriteStore(storeName, map);
      return true;
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).delete(key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (e) {
        resolve(false);
      }
    });
  }

  async function clearStore(storeName) {
    const db = await openDB();
    if (!db) {
      fbWriteStore(storeName, {});
      return true;
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).clear();
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (e) {
        resolve(false);
      }
    });
  }

  async function getMeta(key, defaultValue) {
    const row = await get('meta', key);
    return row ? row.value : defaultValue;
  }

  async function setMeta(key, value) {
    return put('meta', { key, value });
  }

  async function getAudio(key) {
    return get('audioCache', key);
  }

  async function putAudio(key, blob, mimeType) {
    return put('audioCache', {
      key,
      blob,
      mimeType: mimeType || (blob && blob.type) || 'audio/mpeg',
      savedAt: Date.now()
    });
  }

  async function countAudioCache() {
    const list = await getAll('audioCache');
    return list.length;
  }

  async function clearAudioCache() {
    return clearStore('audioCache');
  }

  // Legacy v2 localStorage -> IndexedDB migration
  async function migrateLegacyV2() {
    const already = await getMeta('migratedV2', false);
    if (already) return false;
    if (typeof localStorage === 'undefined') {
      await setMeta('migratedV2', true);
      return false;
    }

    try {
      const rawCustom = localStorage.getItem('vocab_custom_words_v2');
      const rawAnswers = localStorage.getItem('vocab_user_answers_v2');
      const rawStats = localStorage.getItem('vocab_word_stats_v2');

      const noToId = {};
      for (let i = 1; i <= 100; i++) {
        noToId[i] = 'core-' + String(i).padStart(3, '0');
      }

      if (rawCustom) {
        const parsed = JSON.parse(rawCustom);
        if (Array.isArray(parsed) && parsed.length > 0) {
          await put('decks', {
            id: 'custom-legacy',
            name: 'Eski Özel Kelimelerim',
            targetLang: 'en-US',
            nativeLang: 'tr-TR',
            description: 'Önceki sürümden aktarılan özel kelimeler',
            isBuiltIn: false,
            createdAt: Date.now()
          });
          const migratedWords = parsed.map((w, idx) => {
            const id = `legacy-${String(idx + 1).padStart(4, '0')}`;
            if (w.no) noToId[w.no] = id;
            return {
              id,
              deckId: 'custom-legacy',
              unit: 0,
              category: 'Özel',
              word: w.word || '',
              meaning: w.meaning || '',
              example: w.example || ''
            };
          }).filter(w => w.word);
          await putMany('words', migratedWords);
        }
      }

      if (rawAnswers) {
        const ansObj = JSON.parse(rawAnswers);
        const ansItems = [];
        Object.keys(ansObj).forEach(no => {
          const id = noToId[Number(no)];
          if (id && ansObj[no]) {
            ansItems.push({ key: `${id}:t2n`, value: String(ansObj[no]) });
          }
        });
        if (ansItems.length) await putMany('answers', ansItems);
      }

      if (rawStats) {
        const statsObj = JSON.parse(rawStats);
        const progItems = [];
        Object.keys(statsObj).forEach(no => {
          const id = noToId[Number(no)];
          const st = statsObj[no];
          if (id && st) {
            const status = st.status || 'new';
            progItems.push({
              wordId: id,
              box: status === 'mastered' ? 3 : (status === 'learning' ? 1 : 0),
              status,
              correctCount: st.correctCount || (status === 'mastered' ? 1 : 0),
              wrongCount: st.wrongCount || 0,
              streak: status === 'mastered' ? 1 : 0,
              lastReviewedAt: null,
              nextReviewAt: null
            });
          }
        });
        if (progItems.length) await putMany('progress', progItems);
      }
    } catch (e) {
      // ignore malformed legacy localStorage
    }

    await setMeta('migratedV2', true);
    return true;
  }

  async function deleteDeckWithWords(deckId) {
    const allWords = await getAll('words');
    const toRemove = allWords.filter(w => w.deckId === deckId);
    for (const w of toRemove) {
      await remove('words', w.id);
    }
    await remove('decks', deckId);
  }

  async function exportBackup() {
    const [decks, words, progress, answers, examStats, meta, wordOverrides, deckOverrides, examSessions] = await Promise.all([
      getAll('decks'),
      getAll('words'),
      getAll('progress'),
      getAll('answers'),
      getAll('examStats'),
      getAll('meta'),
      getAll('wordOverrides'),
      getAll('deckOverrides'),
      getAll('examSessions')
    ]);
    return {
      schema: 'dilci-backup-v1',
      exportedAt: new Date().toISOString(),
      decks,
      words,
      progress,
      answers,
      examStats,
      meta,
      wordOverrides,
      deckOverrides,
      examSessions
    };
  }

  async function importBackup(data) {
    if (!data || data.schema !== 'dilci-backup-v1') {
      throw new Error('INVALID_BACKUP_SCHEMA');
    }
    if (Array.isArray(data.decks)) await putMany('decks', data.decks);
    if (Array.isArray(data.words)) await putMany('words', data.words);
    if (Array.isArray(data.progress)) await putMany('progress', data.progress);
    if (Array.isArray(data.answers)) await putMany('answers', data.answers);
    if (Array.isArray(data.examStats)) await putMany('examStats', data.examStats);
    if (Array.isArray(data.meta)) await putMany('meta', data.meta);
    if (Array.isArray(data.wordOverrides)) await putMany('wordOverrides', data.wordOverrides);
    if (Array.isArray(data.deckOverrides)) await putMany('deckOverrides', data.deckOverrides);
    if (Array.isArray(data.examSessions)) await putMany('examSessions', data.examSessions);
    return true;
  }

  root.DilciDB = {
    openDB,
    getAll,
    get,
    put,
    putMany,
    remove,
    clearStore,
    getMeta,
    setMeta,
    getAudio,
    putAudio,
    countAudioCache,
    clearAudioCache,
    migrateLegacyV2,
    deleteDeckWithWords,
    exportBackup,
    importBackup
  };
}(typeof self !== 'undefined' ? self : this));
