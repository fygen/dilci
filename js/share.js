/**
 * js/share.js - Sunucusuz Deste Paylaşımı (#share=...), Bookmarklet ve #import= Motoru
 * Tarayıcıda CompressionStream('deflate-raw'), Node'da zlib kullanır; desteklenmezse
 * otomatik olarak sıkıştırmasız UTF-8 base64url ('u.') biçimine düşer.
 * UMD format: window.Share / module.exports
 */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.Share = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEFAULT_APP_URL = 'https://fygen.github.io/dilci/';
  const MAX_SHARE_TOKEN_LEN = 7500;

  function toUtf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str);
    }
    if (typeof Buffer !== 'undefined') {
      return new Uint8Array(Buffer.from(str, 'utf8'));
    }
    const bin = unescape(encodeURIComponent(str));
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  function fromUtf8Bytes(bytes) {
    if (typeof TextDecoder !== 'undefined') {
      return new TextDecoder().decode(bytes);
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(bytes).toString('utf8');
    }
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return decodeURIComponent(escape(bin));
  }

  function toBase64Url(bytes) {
    let b64 = '';
    if (typeof Buffer !== 'undefined' && typeof btoa === 'undefined') {
      b64 = Buffer.from(bytes).toString('base64');
    } else {
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      b64 = btoa(bin);
    }
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromBase64Url(str) {
    let b64 = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    if (typeof Buffer !== 'undefined' && typeof atob === 'undefined') {
      const buf = Buffer.from(b64, 'base64');
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    }
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  function getNodeZlib() {
    if (typeof process !== 'undefined' && process.versions && process.versions.node && typeof require === 'function') {
      try { return require('zlib'); } catch (e) { return null; }
    }
    return null;
  }

  async function deflateRaw(bytes) {
    const zlib = getNodeZlib();
    if (zlib) {
      const out = zlib.deflateRawSync(Buffer.from(bytes));
      return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
    }
    if (typeof CompressionStream !== 'undefined') {
      const cs = new CompressionStream('deflate-raw');
      const writer = cs.writable.getWriter();
      writer.write(bytes);
      writer.close();
      const buf = await new Response(cs.readable).arrayBuffer();
      return new Uint8Array(buf);
    }
    return null;
  }

  async function inflateRaw(bytes) {
    const zlib = getNodeZlib();
    if (zlib) {
      const out = zlib.inflateRawSync(Buffer.from(bytes));
      return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
    }
    if (typeof DecompressionStream !== 'undefined') {
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      writer.write(bytes);
      writer.close();
      const buf = await new Response(ds.readable).arrayBuffer();
      return new Uint8Array(buf);
    }
    throw new Error('DECOMPRESSION_UNSUPPORTED');
  }

  function serializeDeck(deckMeta, words) {
    return {
      v: 1,
      n: String((deckMeta && deckMeta.name) || 'Shared Deck').slice(0, 120),
      tl: String((deckMeta && deckMeta.targetLang) || 'en-US'),
      nl: String((deckMeta && deckMeta.nativeLang) || 'tr-TR'),
      w: (words || []).map(x => [
        String(x.word || ''),
        String(x.meaning || ''),
        String(x.example || ''),
        String(x.category || ''),
        Number(x.unit) || 0
      ])
    };
  }

  function deserializeDeck(obj) {
    if (!obj || obj.v !== 1 || !Array.isArray(obj.w)) {
      throw new Error('INVALID_SHARE_PAYLOAD');
    }
    const rows = obj.w
      .filter(arr => Array.isArray(arr) && arr[0])
      .map(arr => ({
        word: String(arr[0] || '').trim(),
        meaning: String(arr[1] || '').trim(),
        example: String(arr[2] || '').trim(),
        category: String(arr[3] || '').trim(),
        unit: Number(arr[4]) || 0
      }));
    if (rows.length === 0) throw new Error('INVALID_SHARE_PAYLOAD');
    return {
      name: String(obj.n || 'Shared Deck'),
      targetLang: String(obj.tl || 'en-US'),
      nativeLang: String(obj.nl || 'tr-TR'),
      rows
    };
  }

  async function encodeDeckToToken(deckMeta, words, opts) {
    const payload = JSON.stringify(serializeDeck(deckMeta, words));
    const utf8 = toUtf8Bytes(payload);
    if (!opts || opts.compress !== false) {
      try {
        const compressed = await deflateRaw(utf8);
        if (compressed && compressed.length < utf8.length) {
          return 'z.' + toBase64Url(compressed);
        }
      } catch (e) {
        // fall back to uncompressed
      }
    }
    return 'u.' + toBase64Url(utf8);
  }

  async function decodeTokenToDeck(token) {
    const clean = String(token || '').trim();
    if (!clean) throw new Error('INVALID_SHARE_TOKEN');
    let jsonStr = '';
    if (clean.startsWith('z.')) {
      const inflated = await inflateRaw(fromBase64Url(clean.slice(2)));
      jsonStr = fromUtf8Bytes(inflated);
    } else if (clean.startsWith('u.')) {
      jsonStr = fromUtf8Bytes(fromBase64Url(clean.slice(2)));
    } else {
      throw new Error('INVALID_SHARE_TOKEN');
    }
    return deserializeDeck(JSON.parse(jsonStr));
  }

  function resolveAppBaseUrl(customBase) {
    if (customBase && /^https?:\/\//i.test(customBase)) {
      return customBase.split('#')[0].split('?')[0];
    }
    if (typeof location !== 'undefined' && (location.protocol === 'http:' || location.protocol === 'https:')) {
      return location.origin + location.pathname;
    }
    return DEFAULT_APP_URL;
  }

  function buildShareUrl(baseUrl, token) {
    const cleanBase = resolveAppBaseUrl(baseUrl);
    return `${cleanBase}#share=${token}`;
  }

  function encodeImportPayload(sourceHost, text) {
    const payload = JSON.stringify({
      s: String(sourceHost || '').slice(0, 120),
      t: String(text || '').slice(0, 12000)
    });
    return 'u.' + toBase64Url(toUtf8Bytes(payload));
  }

  function decodeImportPayload(token) {
    const clean = String(token || '').trim();
    if (!clean) throw new Error('INVALID_IMPORT_TOKEN');
    if (clean.startsWith('u.')) {
      const jsonStr = fromUtf8Bytes(fromBase64Url(clean.slice(2)));
      const obj = JSON.parse(jsonStr);
      return {
        source: String(obj.s || ''),
        text: String(obj.t || '')
      };
    }
    // Plain URI-encoded fallback
    return {
      source: '',
      text: decodeURIComponent(clean)
    };
  }

  function buildBookmarkletCode(targetAppUrl) {
    const dest = resolveAppBaseUrl(targetAppUrl);
    const fn = `(function(){var t='';var s=window.getSelection&&window.getSelection();` +
      `if(s&&!s.isCollapsed){var r=s.getRangeAt(0);var p=r.commonAncestorContainer;` +
      `var tb=p&&(p.nodeType===1?p.closest('table'):p.parentElement&&p.parentElement.closest('table'));` +
      `if(tb){var out=[];tb.querySelectorAll('tr').forEach(function(tr){if(s.containsNode(tr,true)){` +
      `var c=Array.from(tr.querySelectorAll('th,td')).map(function(x){return x.textContent.replace(/\\s+/g,' ').trim();});` +
      `if(c.length>=2)out.push(c.join('\\t'));}});if(out.length)t=out.join('\\n');}` +
      `if(!t)t=s.toString().trim();}` +
      `if(!t){var best=null,max=0;document.querySelectorAll('table').forEach(function(tb){` +
      `var rows=tb.querySelectorAll('tr').length;if(rows>max){max=rows;best=tb;}});` +
      `if(best){var lines=[];Array.from(best.querySelectorAll('tr')).slice(0,120).forEach(function(tr){` +
      `var c=Array.from(tr.querySelectorAll('th,td')).map(function(x){return x.textContent.replace(/\\s+/g,' ').trim();});` +
      `if(c.length>=2)lines.push(c.join('\\t'));});t=lines.join('\\n');}}` +
      `if(!t){alert('Dilci: Lutfen once bir kelime listesi veya tablo secin.');return;}` +
      `var p=JSON.stringify({s:location.hostname,t:t.slice(0,12000)});` +
      `var b=btoa(unescape(encodeURIComponent(p))).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');` +
      `window.open('${dest}#import=u.'+b,'_blank');})();`;
    return 'javascript:' + fn;
  }

  return {
    DEFAULT_APP_URL,
    MAX_SHARE_TOKEN_LEN,
    serializeDeck,
    deserializeDeck,
    encodeDeckToToken,
    decodeTokenToDeck,
    buildShareUrl,
    resolveAppBaseUrl,
    encodeImportPayload,
    decodeImportPayload,
    buildBookmarkletCode
  };
}));
