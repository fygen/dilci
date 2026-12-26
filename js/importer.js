/**
 * js/importer.js - Akıllı Yapıştır ve Dosya Ayrıştırıcı
 * Desteklenenler: Web HTML tablosu, Excel/Sheets (TSV), Anki metin çıktısı,
 * Markdown tablosu, CSV (tırnaklı), JSON dizisi, |, ;, :, -, — ve parantez biçimleri.
 */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.Importer = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const HEADER_WORDS = new Set([
    'word', 'term', 'kelime', 'english', 'ingilizce', 'front', 'soru',
    'meaning', 'anlam', 'translation', 'turkish', 'turkce', 'türkçe', 'çeviri', 'ceviri', 'back', 'cevap',
    'example', 'ornek', 'örnek', 'sentence', 'cumle', 'cümle',
    'no', '#', 'id', 'sıra', 'sira', 'number'
  ]);

  function isHeaderRow(cells) {
    if (!cells || cells.length === 0) return false;
    let hits = 0;
    cells.forEach(c => {
      const k = String(c || '').trim().toLowerCase().replace(/[:.\s]+/g, ' ').trim();
      if (HEADER_WORDS.has(k)) hits++;
    });
    return hits >= 2 || (cells.length >= 2 && HEADER_WORDS.has(String(cells[0] || '').trim().toLowerCase()));
  }

  function mapCellsToRow(cells) {
    const clean = cells.map(c => String(c || '').replace(/\s+/g, ' ').trim());
    if (clean.length === 0 || clean.every(c => !c)) return null;

    let idx = 0;
    // If first column is just a numeric index (e.g. "1", "2.", "12)"), skip it
    if (clean.length >= 3 && /^\d+[\.)]?$/.test(clean[0])) {
      idx = 1;
    }
    const word = clean[idx] || '';
    const meaning = clean[idx + 1] || '';
    const example = clean[idx + 2] || '';
    if (!word) return null;

    return { word, meaning, example, category: '', unit: 0 };
  }

  function stripHtmlTags(s) {
    return String(s || '')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#0?39;/gi, "'")
      .replace(/\s+/g, ' ')
      .trim();
  }

  function parseHtmlTable(html) {
    if (!html || !/<table/i.test(html)) {
      return { format: 'html', rows: [], skipped: 0 };
    }

    const rawRows = [];
    if (typeof DOMParser !== 'undefined') {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      doc.querySelectorAll('tr').forEach(tr => {
        const cells = Array.from(tr.querySelectorAll('th, td')).map(el => (el.textContent || '').trim());
        if (cells.length >= 2) rawRows.push(cells);
      });
    } else {
      // Node.js fallback parser
      const trRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
      let trMatch;
      while ((trMatch = trRe.exec(html)) !== null) {
        const cells = [];
        const cellRe = /<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>/gi;
        let cMatch;
        while ((cMatch = cellRe.exec(trMatch[1])) !== null) {
          cells.push(stripHtmlTags(cMatch[1]));
        }
        if (cells.length >= 2) rawRows.push(cells);
      }
    }

    let skipped = 0;
    const rows = [];
    rawRows.forEach((cells, i) => {
      if (i === 0 && isHeaderRow(cells)) {
        skipped++;
        return;
      }
      const mapped = mapCellsToRow(cells);
      if (mapped) rows.push(mapped);
      else skipped++;
    });

    return { format: 'HTML Tablo', rows, skipped };
  }

  function parseCsvLine(line, delimiter) {
    const result = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cur += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delimiter) {
          result.push(cur.trim());
          cur = '';
        } else {
          cur += ch;
        }
      }
    }
    result.push(cur.trim());
    return result;
  }

  function stripMarkdownListPrefix(line) {
    return line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim();
  }

  function parseText(rawText) {
    if (!rawText || !String(rawText).trim()) {
      return { format: 'empty', rows: [], skipped: 0 };
    }
    const text = String(rawText).replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();

    // 1. JSON array
    if ((text.startsWith('[') && text.endsWith(']')) || (text.startsWith('{') && text.endsWith('}'))) {
      try {
        const parsed = JSON.parse(text);
        const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.words) ? parsed.words : null);
        if (list) {
          let skipped = 0;
          const rows = [];
          list.forEach(item => {
            if (!item || typeof item !== 'object') { skipped++; return; }
            const word = String(item.word || item.term || item.kelime || item.front || '').trim();
            const meaning = String(item.meaning || item.anlam || item.translation || item.cevirisi || item.back || '').trim();
            const example = String(item.example || item.ornek || item.sentence || '').trim();
            const category = String(item.category || '').trim();
            const unit = Number(item.unit) || 0;
            if (word) rows.push({ word, meaning, example, category, unit });
            else skipped++;
          });
          return { format: 'JSON', rows, skipped };
        }
      } catch (e) {
        // fall through to line parsers
      }
    }

    // Remove Anki export comment headers (#separator:, #html:, etc.)
    const rawLines = text.split('\n').filter(l => {
      const t = l.trim();
      if (!t) return false;
      if (/^#(separator|html|notetype|deck|columns|tags)/i.test(t)) return false;
      return true;
    });

    if (rawLines.length === 0) {
      return { format: 'empty', rows: [], skipped: 0 };
    }

    // 2. Markdown table (at least 2 lines containing pipes and a separator line |---|)
    const isMarkdownTable = rawLines.some(l => /^\s*\|?[\s:-]+\|[\s|:-]+\|?\s*$/.test(l));
    if (isMarkdownTable) {
      const rows = [];
      let skipped = 0;
      let headerChecked = false;
      rawLines.forEach(line => {
        const t = line.trim();
        if (/^\|?[\s:-]+\|[\s|:-]+\|?\s*$/.test(t)) {
          skipped++;
          return;
        }
        if (!t.includes('|')) {
          skipped++;
          return;
        }
        const cells = t.replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.replace(/\*\*/g, '').trim());
        if (!headerChecked) {
          headerChecked = true;
          if (isHeaderRow(cells)) {
            skipped++;
            return;
          }
        }
        const mapped = mapCellsToRow(cells);
        if (mapped) rows.push(mapped);
        else skipped++;
      });
      return { format: 'Markdown Tablo', rows, skipped };
    }

    // Detect dominant delimiter across sample lines
    const sample = rawLines.slice(0, 15);
    const tabCount = sample.filter(l => l.includes('\t')).length;
    const pipeCount = sample.filter(l => l.includes('|')).length;
    const semiCount = sample.filter(l => l.includes(';')).length;
    const commaCount = sample.filter(l => l.includes(',')).length;

    let format = 'Liste';
    let delimiter = null;

    if (tabCount >= Math.max(1, sample.length * 0.5)) {
      format = 'TSV / Excel / Anki';
      delimiter = '\t';
    } else if (pipeCount >= Math.max(1, sample.length * 0.5)) {
      format = 'Düz Çizgi (|)';
      delimiter = '|';
    } else if (semiCount >= Math.max(1, sample.length * 0.5)) {
      format = 'Noktalı Virgül (;)';
      delimiter = ';';
    } else if (commaCount >= Math.max(1, sample.length * 0.5) && sample.some(l => l.includes('"') || l.split(',').length >= 2)) {
      format = 'CSV (,)';
      delimiter = ',';
    }

    const rows = [];
    let skipped = 0;

    if (delimiter) {
      rawLines.forEach((line, i) => {
        const cells = delimiter === ',' ? parseCsvLine(line, ',') : line.split(delimiter).map(c => c.trim());
        if (i === 0 && isHeaderRow(cells)) {
          skipped++;
          return;
        }
        const mapped = mapCellsToRow(cells);
        if (mapped) rows.push(mapped);
        else skipped++;
      });
      return { format, rows, skipped };
    }

    // Fallback smart pattern matching for ChatGPT / Quizlet / plain text notes
    rawLines.forEach(line => {
      const clean = stripMarkdownListPrefix(line).replace(/\*\*/g, '');
      // Pattern 1: "word — meaning" or "word - meaning" or "word – meaning"
      let m = clean.match(/^(.+?)\s+[–—-]\s+(.+)$/);
      if (m) {
        rows.push({ word: m[1].trim(), meaning: m[2].trim(), example: '', category: '', unit: 0 });
        return;
      }
      // Pattern 2: "word: meaning"
      m = clean.match(/^([^:]{1,60}):\s+(.+)$/);
      if (m) {
        rows.push({ word: m[1].trim(), meaning: m[2].trim(), example: '', category: '', unit: 0 });
        return;
      }
      // Pattern 3: "word (meaning)"
      m = clean.match(/^(.+?)\s+\(([^()]{1,120})\)$/);
      if (m) {
        rows.push({ word: m[1].trim(), meaning: m[2].trim(), example: '', category: '', unit: 0 });
        return;
      }
      // Pattern 4: single word fallback
      if (clean.length > 0 && clean.length < 80) {
        rows.push({ word: clean, meaning: '', example: '', category: '', unit: 0 });
      } else {
        skipped++;
      }
    });

    return { format: 'Akıllı Liste', rows, skipped };
  }

  function swapWordMeaning(rows) {
    return (rows || []).map(r => Object.assign({}, r, {
      word: r.meaning,
      meaning: r.word
    }));
  }

  function normalizeRemoteUrl(rawUrl) {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) throw new Error('INVALID_URL');
    let u;
    try {
      u = new URL(trimmed);
    } catch (e) {
      throw new Error('INVALID_URL');
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      throw new Error('INVALID_URL');
    }

    // GitHub blob -> raw.githubusercontent.com
    const ghMatch = u.hostname === 'github.com' && u.pathname.match(/^\/([^/]+)\/([^/]+)\/blob\/(.+)$/);
    if (ghMatch) {
      return `https://raw.githubusercontent.com/${ghMatch[1]}/${ghMatch[2]}/${ghMatch[3]}`;
    }

    // Google Sheets /edit -> /export?format=csv (preserve gid if present)
    const gsMatch = u.hostname === 'docs.google.com' && u.pathname.match(/^\/spreadsheets\/d\/([^/]+)\/edit/);
    if (gsMatch) {
      let gid = u.searchParams.get('gid');
      if (!gid && u.hash) {
        const hm = u.hash.match(/gid=(\d+)/);
        if (hm) gid = hm[1];
      }
      return `https://docs.google.com/spreadsheets/d/${gsMatch[1]}/export?format=csv${gid ? '&gid=' + gid : ''}`;
    }

    return u.toString();
  }

  async function fetchFromUrl(rawUrl, timeoutMs = 8000) {
    const normalized = normalizeRemoteUrl(rawUrl);
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    let res;
    try {
      res = await fetch(normalized, controller ? { signal: controller.signal } : {});
    } catch (e) {
      if (timer) clearTimeout(timer);
      throw new Error('CORS_OR_NETWORK');
    }
    if (timer) clearTimeout(timer);
    if (!res.ok) {
      const err = new Error('HTTP_ERROR');
      err.status = res.status;
      throw err;
    }
    const text = await res.text();
    const parsed = /<table/i.test(text) ? parseHtmlTable(text) : parseText(text);
    if (!parsed.rows || parsed.rows.length === 0) {
      throw new Error('EMPTY_RESULT');
    }
    return {
      url: normalized,
      rawText: text,
      format: parsed.format,
      rows: parsed.rows,
      skipped: parsed.skipped
    };
  }

  return {
    parseHtmlTable,
    parseText,
    swapWordMeaning,
    isHeaderRow,
    normalizeRemoteUrl,
    fetchFromUrl
  };
}));
