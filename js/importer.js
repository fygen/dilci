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

  function extractRawTableRows(html) {
    const rawRows = [];
    if (typeof DOMParser !== 'undefined') {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      doc.querySelectorAll('tr').forEach(tr => {
        const cells = Array.from(tr.querySelectorAll('th, td')).map(el => (el.textContent || '').replace(/\s+/g, ' ').trim());
        if (cells.length >= 1 && cells.some(c => c)) rawRows.push(cells);
      });
    } else {
      const trRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
      let trMatch;
      while ((trMatch = trRe.exec(html)) !== null) {
        const cells = [];
        const cellRe = /<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>/gi;
        let cMatch;
        while ((cMatch = cellRe.exec(trMatch[1])) !== null) {
          cells.push(stripHtmlTags(cMatch[1]));
        }
        if (cells.length >= 1 && cells.some(c => c)) rawRows.push(cells);
      }
    }
    return rawRows;
  }

  function suggestColumnSchema(headers, rawRows, hasHeader) {
    const dataRows = hasHeader ? rawRows.slice(1) : rawRows;
    const colCount = headers.length;
    const wordRe = /\b(word|term|kelime|english|ingilizce|front|soru|infinitiv|kanji|headword|vocabulary|phrase|expression|ifade)\b/i;
    const meaningRe = /\b(meaning|anlam|turkish|türkçe|turkce|çeviri|ceviri|translation|back|cevap|definition|tanım|tanim)\b/i;
    const exampleRe = /\b(example|örnek|ornek|sentence|cümle|cumle|usage|kullanım|kullanim)\b/i;
    const catRe = /\b(category|kategori|tag|topic|konu|group|grup|tür|tur|pos|type)\b/i;
    const unitRe = /\b(unit|ünite|unite|chapter|lesson|bölüm|bolum|ders)\b/i;
    const noteRe = /\b(note|not|hint|ipucu|mnemonic|açıklama|aciklama|remark)\b/i;
    const indexRe = /^(#|no|num|number|id|sıra|sira|index)\.?$/i;

    const configs = [];
    let hasVisible = false;
    let hasVerify = false;

    for (let i = 0; i < colCount; i++) {
      const label = String(headers[i] || `Sütun ${i + 1}`).trim();
      const colVals = dataRows.map(r => String(r[i] || '').trim()).filter(Boolean);
      const numericRatio = colVals.length > 0
        ? colVals.filter(v => /^\d+[.)]?$/.test(v)).length / colVals.length
        : 0;

      if (indexRe.test(label) || (colCount >= 3 && numericRatio >= 0.8 && !unitRe.test(label))) {
        configs.push({ index: i, label, role: 'ignore', speak: false, lang: 'target' });
      } else if (wordRe.test(label)) {
        configs.push({ index: i, label, role: 'visible', speak: true, lang: 'target' });
        hasVisible = true;
      } else if (meaningRe.test(label)) {
        configs.push({ index: i, label, role: 'verify', speak: false, lang: 'native' });
        hasVerify = true;
      } else if (exampleRe.test(label)) {
        configs.push({ index: i, label, role: 'hidden', speak: false, lang: 'target' });
      } else if (catRe.test(label)) {
        configs.push({ index: i, label, role: 'meta:category', speak: false, lang: 'native' });
      } else if (unitRe.test(label)) {
        configs.push({ index: i, label, role: 'meta:unit', speak: false, lang: 'native' });
      } else if (noteRe.test(label)) {
        configs.push({ index: i, label, role: 'meta:note', speak: false, lang: 'native' });
      } else {
        configs.push({ index: i, label, role: 'hidden', speak: false, lang: 'target' });
      }
    }

    // Ensure at least one visible and one verify column when possible
    if (!hasVisible) {
      const firstActive = configs.find(c => c.role !== 'ignore' && !c.role.startsWith('meta:'));
      if (firstActive) {
        firstActive.role = 'visible';
        firstActive.speak = true;
        firstActive.lang = 'target';
        hasVisible = true;
      }
    }
    if (!hasVerify) {
      const secondActive = configs.find(c => c.role === 'hidden');
      if (secondActive) {
        secondActive.role = 'verify';
        secondActive.lang = 'native';
      }
    }
    return configs;
  }

  function parseRawGrid(rawText, htmlText) {
    let format = 'Liste';
    let rawRows = [];

    if (htmlText && /<table/i.test(htmlText)) {
      rawRows = extractRawTableRows(htmlText);
      format = 'HTML Tablo';
    } else if (rawText && /<table/i.test(rawText)) {
      rawRows = extractRawTableRows(rawText);
      format = 'HTML Tablo';
    }

    if (rawRows.length === 0) {
      const text = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
      if (!text) return { format: 'empty', hasHeader: false, headers: [], rawRows: [], suggestedColumns: [] };

      // 1. JSON
      if ((text.startsWith('[') && text.endsWith(']')) || (text.startsWith('{') && text.endsWith('}'))) {
        try {
          const parsed = JSON.parse(text);
          const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.words) ? parsed.words : null);
          if (list && list.length > 0) {
            const keys = [];
            list.forEach(item => {
              if (item && typeof item === 'object') {
                Object.keys(item).forEach(k => {
                  if (!['id', 'deckId', 'extra'].includes(k) && !keys.includes(k)) keys.push(k);
                });
              }
            });
            if (keys.length > 0) {
              rawRows.push(keys);
              list.forEach(item => {
                if (item && typeof item === 'object') {
                  rawRows.push(keys.map(k => item[k] != null ? String(item[k]).trim() : ''));
                }
              });
              format = 'JSON';
            }
          }
        } catch (e) {}
      }

      if (rawRows.length === 0) {
        const lines = text.split('\n').filter(l => {
          const t = l.trim();
          if (!t) return false;
          if (/^#(separator|html|notetype|deck|columns|tags)/i.test(t)) return false;
          return true;
        });

        const isMarkdownTable = lines.some(l => /^\s*\|?[\s:-]+\|[\s|:-]+\|?\s*$/.test(l));
        if (isMarkdownTable) {
          format = 'Markdown Tablo';
          lines.forEach(line => {
            const t = line.trim();
            if (/^\|?[\s:-]+\|[\s|:-]+\|?\s*$/.test(t) || !t.includes('|')) return;
            const cells = t.replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.replace(/\*\*/g, '').trim());
            if (cells.some(Boolean)) rawRows.push(cells);
          });
        } else {
          const sample = lines.slice(0, 15);
          const tabCount = sample.filter(l => l.includes('\t')).length;
          const pipeCount = sample.filter(l => l.includes('|')).length;
          const semiCount = sample.filter(l => l.includes(';')).length;
          const commaCount = sample.filter(l => l.includes(',')).length;

          let delimiter = null;
          if (tabCount >= Math.max(1, sample.length * 0.5)) {
            format = 'TSV / Excel / Anki'; delimiter = '\t';
          } else if (pipeCount >= Math.max(1, sample.length * 0.5)) {
            format = 'Düz Çizgi (|)'; delimiter = '|';
          } else if (semiCount >= Math.max(1, sample.length * 0.5)) {
            format = 'Noktalı Virgül (;)'; delimiter = ';';
          } else if (commaCount >= Math.max(1, sample.length * 0.5) && sample.some(l => l.includes('"') || l.split(',').length >= 2)) {
            format = 'CSV (,)'; delimiter = ',';
          }

          if (delimiter) {
            lines.forEach(line => {
              const cells = delimiter === ',' ? parseCsvLine(line, ',') : line.split(delimiter).map(c => c.trim());
              if (cells.some(Boolean)) rawRows.push(cells);
            });
          } else {
            format = 'Akıllı Liste';
            lines.forEach(line => {
              const clean = stripMarkdownListPrefix(line).replace(/\*\*/g, '');
              let m = clean.match(/^(.+?)\s+[–—-]\s+(.+)$/);
              if (m) { rawRows.push([m[1].trim(), m[2].trim()]); return; }
              m = clean.match(/^([^:]{1,60}):\s+(.+)$/);
              if (m) { rawRows.push([m[1].trim(), m[2].trim()]); return; }
              m = clean.match(/^(.+?)\s+\(([^()]{1,120})\)$/);
              if (m) { rawRows.push([m[1].trim(), m[2].trim()]); return; }
              if (clean.length > 0 && clean.length < 80) rawRows.push([clean, '']);
            });
          }
        }
      }
    }

    if (rawRows.length === 0) {
      return { format: 'empty', hasHeader: false, headers: [], rawRows: [], suggestedColumns: [] };
    }

    const colCount = Math.min(12, Math.max(...rawRows.map(r => r.length)));
    rawRows = rawRows.map(r => {
      const padded = r.slice(0, colCount);
      while (padded.length < colCount) padded.push('');
      return padded;
    });

    const hasHeader = format === 'JSON' || (rawRows.length >= 2 && isHeaderRow(rawRows[0]));
    const headers = hasHeader
      ? rawRows[0].map((h, i) => h || `Sütun ${i + 1}`)
      : Array.from({ length: colCount }, (_, i) => `Sütun ${i + 1}`);
    const suggestedColumns = suggestColumnSchema(headers, rawRows, hasHeader);

    return { format, hasHeader, headers, rawRows, suggestedColumns };
  }

  function buildMappedImport(rawRows, columnConfigs, options) {
    const opts = options || {};
    const skipFirstRow = Boolean(opts.skipFirstRow);
    const deduplicate = opts.deduplicate !== false;
    const existingSet = opts.existingWordsSet || new Set();
    const excluded = opts.excludedRowIndices || new Set();
    const activeConfigs = (columnConfigs || []).filter(c => c && c.role !== 'ignore');

    const visibleCols = activeConfigs.filter(c => c.role === 'visible');
    const verifyCols = activeConfigs.filter(c => c.role === 'verify');
    const hiddenCols = activeConfigs.filter(c => c.role === 'hidden');
    const catCols = activeConfigs.filter(c => c.role === 'meta:category');
    const unitCols = activeConfigs.filter(c => c.role === 'meta:unit');
    const noteCols = activeConfigs.filter(c => c.role === 'meta:note');

    // Assign stable keys; merge columns with identical labels (case-insensitive)
    const deckColumns = [];
    const labelToKey = new Map();
    const colKeyBindings = []; // { index, key, isExtra }

    let primaryWordAssigned = false;
    let primaryMeaningAssigned = false;
    let primaryExampleAssigned = false;

    const orderedDisplayCols = [...visibleCols, ...verifyCols, ...hiddenCols].sort((a, b) => a.index - b.index);
    const preferredMeaningCfg = verifyCols.find(c => /meaning|anlam|turkish|türkçe|turkce|çeviri|ceviri|translation/i.test(c.label))
      || verifyCols.find(c => c.lang === 'native')
      || verifyCols[0]
      || null;
    const preferredWordCfg = visibleCols.find(c => /word|term|kelime|infinitiv|kanji|english|front/i.test(c.label))
      || visibleCols[0]
      || null;

    orderedDisplayCols.forEach(cfg => {
      const normLabel = String(cfg.label || '').trim().toLowerCase();
      if (normLabel && labelToKey.has(normLabel)) {
        const existingKey = labelToKey.get(normLabel);
        colKeyBindings.push({ index: cfg.index, key: existingKey, isExtra: existingKey.startsWith('col_') });
        return;
      }

      let key;
      if (cfg === preferredWordCfg && !primaryWordAssigned) {
        key = 'word';
        primaryWordAssigned = true;
      } else if (cfg === preferredMeaningCfg && !primaryMeaningAssigned) {
        key = 'meaning';
        primaryMeaningAssigned = true;
      } else if (cfg.role === 'hidden' && !primaryExampleAssigned && (/example|örnek|ornek|sentence|cümle|cumle/i.test(cfg.label) || orderedDisplayCols.length <= 3)) {
        key = 'example';
        primaryExampleAssigned = true;
      } else {
        key = `col_${cfg.index}`;
      }

      if (normLabel) labelToKey.set(normLabel, key);
      deckColumns.push({
        key,
        label: String(cfg.label || key).trim(),
        mode: cfg.role, // 'visible' | 'verify' | 'hidden'
        speak: Boolean(cfg.speak),
        lang: cfg.lang === 'native' ? 'native' : 'target'
      });
      colKeyBindings.push({ index: cfg.index, key, isExtra: key.startsWith('col_') });
    });

    const seenInBatch = new Set();
    const rows = [];
    let skippedDuplicates = 0;

    for (let rIdx = 0; rIdx < (rawRows || []).length; rIdx++) {
      if (skipFirstRow && rIdx === 0) continue;
      if (excluded.has(rIdx)) continue;
      const rawRow = rawRows[rIdx];
      if (!rawRow || rawRow.every(c => !String(c || '').trim())) continue;

      const row = { word: '', meaning: '', example: '', category: '', unit: 0, note: '', extra: {} };
      const mergeAppend = (cur, val, sep) => {
        if (!val) return cur;
        return cur ? `${cur}${sep}${val}` : val;
      };

      colKeyBindings.forEach(b => {
        const val = String(rawRow[b.index] || '').trim();
        if (!val) return;
        if (b.isExtra) {
          row.extra[b.key] = mergeAppend(row.extra[b.key] || '', val, ', ');
        } else {
          row[b.key] = mergeAppend(row[b.key] || '', val, ', ');
        }
      });

      catCols.forEach(c => {
        row.category = mergeAppend(row.category, String(rawRow[c.index] || '').trim(), ' / ');
      });
      noteCols.forEach(c => {
        row.note = mergeAppend(row.note, String(rawRow[c.index] || '').trim(), ' • ');
      });
      if (unitCols.length > 0) {
        const num = parseInt(String(rawRow[unitCols[0].index] || '').replace(/\D/g, ''), 10);
        if (!isNaN(num)) row.unit = num;
      }

      // Ensure fallback word/meaning for Flashcard & Quiz compatibility
      if (!row.word && deckColumns.length > 0) {
        const k = deckColumns[0].key;
        row.word = k.startsWith('col_') ? (row.extra[k] || '') : (row[k] || '');
      }
      if (!row.meaning && deckColumns.length > 1) {
        const k = deckColumns[1].key;
        row.meaning = k.startsWith('col_') ? (row.extra[k] || '') : (row[k] || '');
      }
      if (!row.word) continue;

      const normKey = row.word.toLowerCase();
      if (deduplicate && (existingSet.has(normKey) || seenInBatch.has(normKey))) {
        skippedDuplicates++;
        continue;
      }
      seenInBatch.add(normKey);
      rows.push(row);
    }

    return { deckColumns, rows, skippedDuplicates };
  }

  return {
    parseHtmlTable,
    parseText,
    parseRawGrid,
    suggestColumnSchema,
    buildMappedImport,
    swapWordMeaning,
    isHeaderRow,
    normalizeRemoteUrl,
    fetchFromUrl
  };
}));
