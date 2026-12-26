/**
 * similarity.js - Çok Dilli Anlamsal ve Kök Benzerlik Motoru
 * Hem Türkçe anlam değerlendirmesini (evaluate) hem de tüm dillerde
 * aksan/yazım toleranslı hedef kelime kontrolünü (evaluateTarget) sağlar.
 */

(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SemanticSimilarity = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Türkçe karakter duyarlı küçük harfe dönüştürme
  function toLowerTr(text) {
    if (!text) return '';
    return String(text)
      .replace(/İ/g, 'i')
      .replace(/I/g, 'ı')
      .toLowerCase()
      .trim();
  }

  // Çok dilli Unicode/aksan normalizasyonu (TR hariç aksanları toleranslı sadeleştirir)
  function normalizeMultiLang(text, langCode) {
    if (!text) return '';
    const lang = String(langCode || 'en').toLowerCase();
    let s = String(text)
      .replace(/[’‘`´]/g, "'")
      .replace(/[“”]/g, '"')
      .trim();

    if (lang.startsWith('tr')) {
      return toLowerTr(s);
    }

    s = s.toLowerCase()
      .replace(/ß/g, 'ss')
      .replace(/æ/g, 'ae')
      .replace(/œ/g, 'oe')
      .replace(/ø/g, 'o')
      .replace(/ł/g, 'l')
      .replace(/đ/g, 'd');

    if (typeof s.normalize === 'function') {
      s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    }
    return s;
  }

  // Noktalama ve fazla boşlukları temizleme
  function cleanPunctuation(text) {
    return String(text || '')
      .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?"'’!¡¿]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Türkçe mastar ve yaygın ekleri temizleme (-mak, -mek, vb.)
  function normalizeVerbStem(word) {
    word = word.trim();
    if (word.length > 4) {
      if (word.endsWith('mak') || word.endsWith('mek')) {
        return word.slice(0, -3);
      }
    }
    return word;
  }

  // Levenshtein Mesafesi (Yazım hatası toleransı)
  function levenshteinDistance(a, b) {
    const matrix = [];
    for (let i = 0; i <= b.length; i++) matrix[i] = [i];
    for (let j = 0; j <= a.length; j++) matrix[0][j] = j;

    for (let i = 1; i <= b.length; i++) {
      for (let j = 1; j <= a.length; j++) {
        if (b.charAt(i - 1) === a.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1,
            Math.min(matrix[i][j - 1] + 1, matrix[i - 1][j] + 1)
          );
        }
      }
    }
    return matrix[b.length][a.length];
  }

  function wordSimilarity(w1, w2) {
    if (w1 === w2) return 1.0;
    const stem1 = normalizeVerbStem(w1);
    const stem2 = normalizeVerbStem(w2);
    if (stem1 === stem2 && stem1.length >= 2) return 0.95;

    if (w1.includes(w2) || w2.includes(w1)) {
      const minLen = Math.min(w1.length, w2.length);
      const maxLen = Math.max(w1.length, w2.length);
      if (minLen >= 2) {
        return Math.max(0.75, minLen / maxLen);
      }
    }

    const maxLen = Math.max(w1.length, w2.length);
    if (maxLen === 0) return 1.0;
    const distance = levenshteinDistance(w1, w2);

    if (distance === 1 && maxLen >= 4) return 0.85;
    if (distance === 2 && maxLen >= 6) return 0.70;

    return Math.max(0, 1.0 - (distance / maxLen));
  }

  function scoreToResult(maxScore, bestCandidate) {
    const percentage = Math.round(maxScore * 100);
    let level = 'low';
    let colorClass = 'sim-low';

    if (percentage >= 85) {
      level = 'perfect';
      colorClass = 'sim-perfect';
    } else if (percentage >= 60) {
      level = 'good';
      colorClass = 'sim-good';
    } else if (percentage >= 35) {
      level = 'partial';
      colorClass = 'sim-partial';
    } else if (percentage > 0) {
      level = 'low';
      colorClass = 'sim-low';
    } else {
      level = 'none';
      colorClass = '';
    }

    return {
      score: percentage,
      level,
      matchedCandidate: bestCandidate || '',
      colorClass
    };
  }

  function extractMeaningCandidates(rawText) {
    if (!rawText) return [];
    let text = toLowerTr(rawText);

    const parenAlternatives = [];
    const parenRegex = /([a-zçğıöşü]+)\(([a-zçğıöşü]+)\)/g;
    let match;
    while ((match = parenRegex.exec(text)) !== null) {
      parenAlternatives.push(match[1]);
      parenAlternatives.push(match[1] + match[2]);
    }

    text = text.replace(/\(.*?\)/g, ' ').replace(/\[.*?\]/g, ' ');

    const stopPhrases = [
      'ayrıca başka bir çok anlamı bulunuyor',
      'ayrıca başka birçok anlamı bulunuyor',
      'başka bir çok anlamı bulunuyor',
      'başka birçok anlamı bulunuyor',
      'cümle içinde kullanımına göre',
      'kullanımına göre başka anlamları bulunuyor',
      'anlamları bulunuyor',
      'olarak kullanılıyor',
      'şeklinde kısaltması olarak kullanılıyor',
      'mesafe belirtiyor',
      'uzaktaki kavramlar için kullanılıyor',
      'belirli bir tür veya nitelikteki',
      'tanım belirtiyor',
      'zıttı:'
    ];
    stopPhrases.forEach(phrase => {
      text = text.replace(new RegExp(phrase, 'g'), ' ');
    });

    const parts = text.split(/[,;\/\n]|\bveya\b/);
    const candidates = new Set(parenAlternatives);

    parts.forEach(part => {
      const clean = cleanPunctuation(part).trim();
      if (clean && clean.length > 1) {
        candidates.add(clean);
        const tokens = clean.split(' ').filter(t => t.length > 2 && !['bir', 'için', 'gibi', 'olan', 'olarak'].includes(t));
        if (tokens.length > 1) {
          tokens.forEach(t => candidates.add(t));
        }
      }
    });

    return Array.from(candidates);
  }

  function evaluateSimilarity(userInput, targetMeaning) {
    if (!userInput || !userInput.trim()) {
      return { score: 0, level: 'none', matchedCandidate: '', colorClass: '' };
    }

    const cleanInput = cleanPunctuation(toLowerTr(userInput));
    if (!cleanInput) {
      return { score: 0, level: 'none', matchedCandidate: '', colorClass: '' };
    }

    const candidates = extractMeaningCandidates(targetMeaning);
    if (candidates.length === 0) {
      return { score: 0, level: 'none', matchedCandidate: '', colorClass: '' };
    }

    let maxScore = 0;
    let bestCandidate = '';

    for (const candidate of candidates) {
      const cleanCandidate = cleanPunctuation(candidate);
      if (cleanInput === cleanCandidate) {
        maxScore = 1.0;
        bestCandidate = candidate;
        break;
      }

      const inputStem = normalizeVerbStem(cleanInput);
      const candStem = normalizeVerbStem(cleanCandidate);
      if (inputStem === candStem && inputStem.length >= 2) {
        if (0.95 > maxScore) {
          maxScore = 0.95;
          bestCandidate = candidate;
        }
      }

      if (cleanCandidate.split(' ').includes(cleanInput) && cleanInput.length >= 3) {
        if (0.85 > maxScore) {
          maxScore = 0.85;
          bestCandidate = candidate;
        }
      }
      if (cleanInput.split(' ').includes(cleanCandidate) && cleanCandidate.length >= 3) {
        if (0.85 > maxScore) {
          maxScore = 0.85;
          bestCandidate = candidate;
        }
      }

      const score = wordSimilarity(cleanInput, cleanCandidate);
      if (score > maxScore) {
        maxScore = score;
        bestCandidate = candidate;
      }
    }

    return scoreToResult(maxScore, bestCandidate);
  }

  const LEADING_ARTICLES_RE = /^(to|a|an|the|der|die|das|ein|eine|le|la|les|un|une|el|los|las|il|lo|gli|o|os|as)\s+/i;

  function stripArticle(str) {
    return str.replace(LEADING_ARTICLES_RE, '').trim();
  }

  /**
   * Anadil -> Hedef dil aktif hatırlama değerlendirmesi
   */
  function evaluateTarget(userInput, targetWord, langCode) {
    if (!userInput || !userInput.trim()) {
      return { score: 0, level: 'none', matchedCandidate: '', colorClass: '' };
    }
    const lang = langCode || 'en';
    const rawTarget = String(targetWord || '').replace(/\(.*?\)/g, ' ');
    const normInput = cleanPunctuation(normalizeMultiLang(userInput, lang));
    if (!normInput) {
      return { score: 0, level: 'none', matchedCandidate: '', colorClass: '' };
    }
    const normInputNoArt = stripArticle(normInput);

    const alts = rawTarget
      .split(/[\/,;]/)
      .map(p => cleanPunctuation(normalizeMultiLang(p, lang)))
      .filter(Boolean);

    if (alts.length === 0) {
      return { score: 0, level: 'none', matchedCandidate: '', colorClass: '' };
    }

    let maxScore = 0;
    let best = '';

    for (const alt of alts) {
      const altNoArt = stripArticle(alt);
      if (normInput === alt || normInputNoArt === altNoArt || normInput === altNoArt) {
        maxScore = 1.0;
        best = alt;
        break;
      }

      // Direct comparison and article-stripped comparison
      const pairs = [
        [normInput, alt],
        [normInputNoArt, altNoArt]
      ];
      for (const [a, b] of pairs) {
        if (!a || !b) continue;
        const maxLen = Math.max(a.length, b.length);
        const dist = levenshteinDistance(a, b);
        let sc = 0;
        if (dist === 0) sc = 1.0;
        else if (dist === 1 && maxLen >= 4) sc = 0.88;
        else if (dist === 2 && maxLen >= 7) sc = 0.72;
        else sc = Math.max(0, 1.0 - (dist / maxLen));

        if (sc > maxScore) {
          maxScore = sc;
          best = alt;
        }
      }
    }

    return scoreToResult(maxScore, best);
  }

  function escapeRegex(s) {
    return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /**
   * Boşluk doldurma (Cloze) sorusu üretici:
   * Örnek cümledeki hedef kelimeyi/ifadeyi maskeler ve varsa parantez içi çeviri ipucunu korur.
   */
  function buildCloze(word, example) {
    if (!word || !example) return null;
    const rawEx = String(example).trim();
    const parenIdx = rawEx.indexOf('(');
    const sentencePart = (parenIdx !== -1 ? rawEx.slice(0, parenIdx) : rawEx).trim();
    let translationHint = '';
    if (parenIdx !== -1) {
      const closeIdx = rawEx.lastIndexOf(')');
      if (closeIdx > parenIdx) {
        translationHint = rawEx.slice(parenIdx + 1, closeIdx).trim();
      }
    }
    if (!sentencePart) return null;

    const cleanWord = String(word)
      .replace(/\(.*?\)/g, ' ')
      .replace(/[’‘]/g, "'")
      .replace(/[!?.]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleanWord.length < 2) return null;

    const base = stripArticle(cleanWord);
    const candidates = base && base !== cleanWord ? [cleanWord, base] : [cleanWord];

    for (const cand of candidates) {
      const escaped = escapeRegex(cand).replace(/'/g, "['’]");
      const re = new RegExp(`(^|[^\\p{L}\\p{N}])(${escaped}(?:s|es|ed|ing|er|est|en)?)(?=$|[^\\p{L}\\p{N}])`, 'iu');
      const m = sentencePart.match(re);
      if (m) {
        const matchedWord = m[2];
        const maskedSentence = sentencePart.replace(re, `$1_____`);
        return {
          fullSentence: sentencePart,
          maskedSentence,
          matchedWord,
          baseWord: cand,
          translationHint
        };
      }
    }
    return null;
  }

  return {
    evaluate: evaluateSimilarity,
    evaluateTarget,
    normalizeMultiLang,
    extractCandidates: extractMeaningCandidates,
    toLowerTr,
    buildCloze
  };
}));
