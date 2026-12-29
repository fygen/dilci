/**
 * js/modules/yds-exam-ui.js - YDS & KPDS Sınav ve Dilbilgisi/Strateji Arayüz Modülü
 * Özellikler:
 *   - Kaynak seçimi: YDS (2013–2026), KPDS (2006–2012), YDS + KPDS (Birleşik)
 *   - Pratik (Anlık) ve Süreli Gerçek Sınav (Mock + Soru Paleti + İnceleme) modları
 *   - 4 Çalışma Modu: (1) Sınav/Yıl Tam Deneme, (2) 10 ÖSYM Soru Tipi (Cloze/Reading blokları korunur),
 *                     (3) Karışık Mini Deneme (20 soru / 45 dk), (4) Yanlışlarımı Tekrar Çöz
 *   - Ortak Metin (Cloze / Reading) split/card görünümü ve aktif boşluk vurgulama
 *   - AUZEF geçmişinden tamamen izole examSessions (workspace: 'yds', source)
 */
(function (root) {
  'use strict';

  function core() { return root.DilciCore; }

  const SECTION_ORDER = [
    'vocab', 'grammar', 'cloze', 'sentence', 'translation',
    'reading', 'dialogue', 'restatement', 'paragraph', 'irrelevant'
  ];

  function sectionLabel(sec) {
    const key = 'ydsSec_' + sec;
    const t = window.I18N ? window.I18N.t(key) : sec;
    return t !== key ? t : sec;
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.floor(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
    return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  function stopExamTimer() {
    const c = core();
    if (c && c.state.ydsExam && c.state.ydsExam.timerId) {
      clearInterval(c.state.ydsExam.timerId);
      c.state.ydsExam.timerId = null;
    }
  }

  function getActiveExamBank() {
    const c = core();
    const src = (c && c.state.ydsSource) || 'yds';
    const yd = window.YDS_EXAM_DATA || { exams: [], passages: {}, questions: [] };
    const kd = window.KPDS_EXAM_DATA || { exams: [], passages: {}, questions: [] };
    if (src === 'yds') return yd;
    if (src === 'kpds') return kd;
    const exams = [...yd.exams, ...kd.exams].sort((a, b) => (b.year - a.year) || a.id.localeCompare(b.id));
    return {
      exams,
      passages: Object.assign({}, yd.passages, kd.passages),
      questions: [...yd.questions, ...kd.questions]
    };
  }

  function ensureYdsExamState() {
    const c = core();
    if (!c.state.ydsExam) {
      c.state.ydsExam = {
        mode: 'mini', style: 'practice', section: 'vocab', examId: '',
        questions: [], passages: {}, index: 0, score: 0, answered: false,
        userAnswers: {}, results: [], startedAt: null,
        durationLimitSec: 0, remainingSec: 0, timerId: null, passageOpen: true
      };
    }
    return c.state.ydsExam;
  }

  function populateExamSelectors() {
    const c = core();
    const bank = getActiveExamBank();
    const exSel = document.getElementById('ydsExamSelect');
    if (exSel) {
      const prev = exSel.value;
      exSel.innerHTML = bank.exams.map(e => {
        const badge = e.isSample10Pct ? ' %10' : '';
        return `<option value="${c.escapeAttr(e.id)}">${c.escapeHtml(e.title)} (${e.questionCount} Q${badge})</option>`;
      }).join('');
      if (prev && bank.exams.some(e => e.id === prev)) exSel.value = prev;
    }

    const secSel = document.getElementById('ydsSectionSelect');
    if (secSel) {
      const prev = secSel.value || 'vocab';
      const counts = {};
      bank.questions.forEach(q => { counts[q.section] = (counts[q.section] || 0) + 1; });
      secSel.innerHTML = SECTION_ORDER
        .filter(sec => counts[sec] > 0)
        .map(sec => `<option value="${sec}">${c.escapeHtml(sectionLabel(sec))} (${counts[sec]})</option>`)
        .join('');
      if (counts[prev] > 0) secSel.value = prev;
    }
  }

  function updateOverallBadge() {
    const c = core();
    const bank = getActiveExamBank();
    const mastered = bank.questions.filter(q => {
      const st = c.state.examStatsMap[q.id];
      return st && st.correct > 0 && !st.lastWrong;
    }).length;
    const el = document.getElementById('ydsExamOverallBadge');
    if (el) el.textContent = `${mastered} / ${bank.questions.length}`;
  }

  function initExamTab() {
    const c = core();
    const st = ensureYdsExamState();
    populateExamSelectors();
    updateOverallBadge();
    renderExamHistory();

    const style = st.style || 'practice';
    document.getElementById('btnYdsExamPractice')?.classList.toggle('active-pill', style === 'practice');
    document.getElementById('btnYdsExamMock')?.classList.toggle('active-pill', style === 'mock');

    if (!st.questions.length || st._source !== c.state.ydsSource) {
      startExam('mini');
    } else {
      renderQuestion();
    }
  }

  function setExamStyle(style) {
    const st = ensureYdsExamState();
    st.style = style === 'mock' ? 'mock' : 'practice';
    document.getElementById('btnYdsExamPractice')?.classList.toggle('active-pill', st.style === 'practice');
    document.getElementById('btnYdsExamMock')?.classList.toggle('active-pill', st.style === 'mock');
    if (st.questions.length) {
      startExam(st.mode, st.mode === 'exam' ? st.examId : st.section);
    }
  }

  function pickSectionQuestionsGrouped(allQuestions, section, targetCount) {
    const c = core();
    const pool = allQuestions.filter(q => q.section === section);
    if (!pool.length) return [];

    // Keep shared-passage blocks intact for Cloze Test and Reading Comprehension!
    if (section === 'cloze' || section === 'reading') {
      const groups = new Map();
      const solos = [];
      pool.forEach(q => {
        if (q.passageId) {
          if (!groups.has(q.passageId)) groups.set(q.passageId, []);
          groups.get(q.passageId).push(q);
        } else {
          solos.push(q);
        }
      });
      const blocks = Array.from(groups.values()).map(arr => arr.sort((a, b) => a.number - b.number));
      const shuffledBlocks = c.fisherYates(blocks);
      const picked = [];
      for (const blk of shuffledBlocks) {
        if (picked.length > 0 && picked.length + blk.length > targetCount + 2) break;
        picked.push(...blk);
        if (picked.length >= targetCount) break;
      }
      if (picked.length < targetCount && solos.length) {
        picked.push(...c.fisherYates(solos).slice(0, targetCount - picked.length));
      }
      return picked;
    }

    return c.fisherYates(pool).slice(0, targetCount);
  }

  function startExam(mode = 'mini', param = null) {
    const c = core();
    stopExamTimer();
    const bank = getActiveExamBank();
    if (!bank.questions.length) {
      c.showToast(window.I18N.t('ydsLoading'));
      return;
    }

    const st = ensureYdsExamState();
    let pool = [];
    let chosenExamId = '';
    let chosenSection = '';

    if (mode === 'exam') {
      chosenExamId = param || (document.getElementById('ydsExamSelect')?.value || (bank.exams[0] && bank.exams[0].id));
      pool = bank.questions.filter(q => q.examId === chosenExamId).sort((a, b) => a.number - b.number);
    } else if (mode === 'section') {
      chosenSection = param || (document.getElementById('ydsSectionSelect')?.value || 'vocab');
      pool = pickSectionQuestionsGrouped(bank.questions, chosenSection, 20);
    } else if (mode === 'mini') {
      // Balanced 20-question mini mock across key ÖSYM sections (keeps reading/cloze grouped? pick 18 + mini diversity)
      const plan = [
        ['vocab', 3], ['grammar', 4], ['sentence', 3], ['translation', 2],
        ['dialogue', 2], ['restatement', 1], ['paragraph', 1], ['irrelevant', 1]
      ];
      plan.forEach(([sec, cnt]) => {
        const sub = bank.questions.filter(q => q.section === sec);
        pool.push(...c.fisherYates(sub).slice(0, cnt));
      });
      // Add 1 cloze block (or reading block) capped cleanly to ~20-22 total
      const clozePick = pickSectionQuestionsGrouped(bank.questions, 'cloze', 5).slice(0, 5);
      if (clozePick.length) pool.push(...clozePick);
      if (pool.length > 20) pool = pool.slice(0, 20);
      if (pool.length < 20) {
        const have = new Set(pool.map(q => q.id));
        const extra = c.fisherYates(bank.questions.filter(q => !have.has(q.id))).slice(0, 20 - pool.length);
        pool.push(...extra);
      }
      // Keep passage questions adjacent when present
      pool.sort((a, b) => {
        if (a.passageId && a.passageId === b.passageId) return a.number - b.number;
        return 0;
      });
    } else if (mode === 'wrong') {
      pool = bank.questions.filter(q => c.state.examStatsMap[q.id] && c.state.examStatsMap[q.id].lastWrong);
      if (!pool.length) {
        c.showToast(window.I18N.t('examNoWrong'));
        return;
      }
    }

    if (!pool.length) return;

    const exObj = chosenExamId ? bank.exams.find(e => e.id === chosenExamId) : null;
    let limitSec = 45 * 60;
    if (mode === 'exam') {
      if (exObj && exObj.isSample10Pct) limitSec = Math.max(10, Math.round(pool.length * 2.25)) * 60;
      else limitSec = 180 * 60;
    } else if (mode === 'wrong') {
      limitSec = Math.max(5, Math.ceil(pool.length * 2)) * 60;
    }

    const style = st.style || 'practice';
    c.state.ydsExam = {
      _source: c.state.ydsSource,
      mode, style, section: chosenSection, examId: chosenExamId,
      questions: pool, passages: bank.passages,
      index: 0, score: 0, answered: false,
      userAnswers: {}, results: [], startedAt: Date.now(),
      durationLimitSec: limitSec, remainingSec: limitSec, timerId: null,
      passageOpen: true
    };

    const badge = document.getElementById('examTimerBadge');
    if (style === 'mock') {
      if (badge) {
        badge.classList.remove('hidden', 'urgent');
        badge.textContent = `⏱️ ${formatDuration(limitSec)}`;
      }
      c.state.ydsExam.timerId = setInterval(() => {
        c.state.ydsExam.remainingSec--;
        if (badge) {
          badge.textContent = `⏱️ ${formatDuration(c.state.ydsExam.remainingSec)}`;
          badge.classList.toggle('urgent', c.state.ydsExam.remainingSec <= 120);
        }
        if (c.state.ydsExam.remainingSec <= 0) submitMockExam(true);
      }, 1000);
    } else if (badge) {
      badge.classList.add('hidden');
    }

    document.getElementById('examPlayingView')?.classList.remove('hidden');
    document.getElementById('examResultView')?.classList.add('hidden');
    renderQuestion();
  }

  function formatPassageHtml(rawText, q) {
    const c = core();
    let html = c.escapeHtml(rawText || '');
    // Highlight numbered blanks for Cloze Test: (17) ---- or (17)----
    html = html.replace(/\((\d{1,3})\)\s*----/g, (_, numStr) => {
      const isCurrent = Number(numStr) === q.number;
      const cls = isCurrent ? 'cloze-highlight active' : 'cloze-highlight';
      return `<mark class="${cls}">(${numStr}) ____</mark>`;
    });
    return html;
  }

  function renderPalette() {
    const st = ensureYdsExamState();
    const pal = document.getElementById('examPalette');
    if (!pal) return;
    if (st.style !== 'mock') { pal.classList.add('hidden'); return; }
    pal.classList.remove('hidden');
    pal.innerHTML = st.questions.map((_, i) => {
      const cls = ['palette-btn', i === st.index ? 'current' : '', st.userAnswers[i] !== undefined ? 'answered' : ''].filter(Boolean).join(' ');
      return `<button type="button" class="${cls}" onclick="window.app.jumpToYdsExamQuestion(${i})">${i + 1}</button>`;
    }).join('');
  }

  function renderQuestion() {
    const c = core();
    const st = ensureYdsExamState();
    const q = st.questions[st.index];
    if (!q) return;
    const isMock = st.style === 'mock';
    st.answered = false;

    const srcBadge = q.source === 'kpds' ? 'KPDS' : 'YDS';
    const keyBadge = q.keySource === 'verified' ? ` • ${window.I18N.t('ydsKeyVerified')}` : '';
    document.getElementById('examCounter').textContent = `${st.index + 1} / ${st.questions.length}`;
    document.getElementById('examUnitTag').textContent = `${srcBadge} • ${q.examTitle} #${q.number} • ${sectionLabel(q.section)}${keyBadge}`;
    document.getElementById('examScore').classList.toggle('hidden', isMock);
    document.getElementById('examScore').textContent = `Skor: ${st.score}`;
    document.getElementById('examQuestionText').textContent = q.question;
    document.getElementById('examPromptTr').textContent = '';
    document.getElementById('examFeedback').innerHTML = '';
    document.getElementById('examNextBtn').classList.add('hidden');
    document.getElementById('examMockNav').classList.toggle('hidden', !isMock);
    document.getElementById('examHintWrap').classList.toggle('hidden', isMock);

    // Passage Split / Card Box
    const layoutEl = document.getElementById('examSplitLayout');
    const passageBox = document.getElementById('examPassageBox');
    const passageText = q.passageId && st.passages ? st.passages[q.passageId] : null;
    if (passageBox && layoutEl) {
      if (passageText) {
        layoutEl.classList.add('has-passage');
        passageBox.classList.remove('hidden');
        const label = q.section === 'cloze' ? window.I18N.t('ydsPassageCloze') : window.I18N.t('ydsPassageReading');
        passageBox.innerHTML = `<div class="exam-passage-head">
          <span>📄 ${c.escapeHtml(label)}</span>
          <button type="button" class="btn btn-xs exam-passage-toggle" onclick="window.app.toggleYdsPassage()">${st.passageOpen === false ? '▼' : '▲'}</button>
        </div>
        <div class="exam-passage-body ${st.passageOpen === false ? 'collapsed' : ''}">${formatPassageHtml(passageText, q)}</div>`;
      } else {
        layoutEl.classList.remove('has-passage');
        passageBox.classList.add('hidden');
        passageBox.innerHTML = '';
      }
    }

    // Grammar / Strategy hint matching q.section
    const hintBox = document.getElementById('examGrammarHintBox');
    if (hintBox) {
      hintBox.classList.add('hidden');
      const grams = window.YDS_GRAMMAR || [];
      const match = grams.find(g => g.section === q.section) || grams[0];
      if (match && match.topics && match.topics.length) {
        const t = match.topics[0];
        hintBox.innerHTML = `<strong>${c.escapeHtml(match.unitTitle)} — ${c.escapeHtml(t.title)}</strong><p style="margin-top:4px;">${c.escapeHtml(t.summary)}</p>` +
          (t.tip ? `<p style="margin-top:4px;font-style:italic;">💡 ${c.escapeHtml(t.tip)}</p>` : '');
      } else {
        hintBox.innerHTML = '';
      }
    }

    const optsEl = document.getElementById('examOptions');
    optsEl.innerHTML = '';
    q.options.forEach((optText, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quiz-opt-btn';
      btn.dataset.correct = (i === q.correctIndex) ? 'true' : 'false';
      if (isMock && st.userAnswers[st.index] === i) btn.classList.add('selected');
      btn.innerHTML = `<strong>${String.fromCharCode(65 + i)})</strong> ${c.escapeHtml(optText)}`;
      btn.onclick = () => onSelectOption(btn, i);
      optsEl.appendChild(btn);
    });
    renderPalette();
  }

  function togglePassage() {
    const st = ensureYdsExamState();
    st.passageOpen = st.passageOpen === false ? true : false;
    const body = document.querySelector('#examPassageBox .exam-passage-body');
    const btn = document.querySelector('#examPassageBox .exam-passage-toggle');
    if (body) body.classList.toggle('collapsed', !st.passageOpen);
    if (btn) btn.textContent = st.passageOpen ? '▲' : '▼';
  }

  function toggleHint() {
    document.getElementById('examGrammarHintBox')?.classList.toggle('hidden');
  }

  async function onSelectOption(btnEl, optIndex) {
    const c = core();
    const st = ensureYdsExamState();
    const q = st.questions[st.index];
    const btns = document.querySelectorAll('#examOptions .quiz-opt-btn');

    if (st.style === 'mock') {
      st.userAnswers[st.index] = optIndex;
      btns.forEach((b, i) => b.classList.toggle('selected', i === optIndex));
      renderPalette();
      return;
    }

    if (st.answered) return;
    st.answered = true;
    const isCorrect = optIndex === q.correctIndex;
    btns.forEach(b => { b.disabled = true; });

    const fb = document.getElementById('examFeedback');
    const letter = String.fromCharCode(65 + q.correctIndex);
    if (isCorrect) {
      btnEl.classList.add('correct');
      st.score++;
      fb.innerHTML = `<span style="color:var(--success);">✅ ${letter}) ${c.escapeHtml(q.answer)}</span>`;
    } else {
      btnEl.classList.add('wrong');
      btns.forEach(b => { if (b.dataset.correct === 'true') b.classList.add('correct'); });
      fb.innerHTML = `<span style="color:var(--danger);">❌ ${letter}) ${c.escapeHtml(q.answer)}</span>`;
    }

    const prev = c.state.examStatsMap[q.id] || { questionId: q.id, unit: 0, section: q.section, source: q.source, attempts: 0, correct: 0, lastWrong: false, lastAt: null };
    prev.attempts++;
    if (isCorrect) prev.correct++;
    prev.lastWrong = !isCorrect;
    prev.lastAt = Date.now();
    prev.section = q.section;
    prev.source = q.source;
    c.state.examStatsMap[q.id] = prev;
    await window.DilciDB.put('examStats', prev);

    st.results.push({ question: q, userIdx: optIndex, correct: isCorrect });
    document.getElementById('examScore').textContent = `Skor: ${st.score}`;
    document.getElementById('examNextBtn').classList.remove('hidden');
    updateOverallBadge();
  }

  function jumpToQuestion(idx) {
    const st = ensureYdsExamState();
    if (idx >= 0 && idx < st.questions.length) {
      st.index = idx;
      renderQuestion();
    }
  }

  function prevQuestion() {
    const st = ensureYdsExamState();
    if (st.index > 0) {
      st.index--;
      renderQuestion();
    }
  }

  function nextQuestion() {
    const st = ensureYdsExamState();
    if (st.index + 1 < st.questions.length) {
      st.index++;
      renderQuestion();
    } else if (st.style === 'mock') {
      submitMockExam(false);
    } else {
      finishExam();
    }
  }

  async function submitMockExam(autoSubmitted) {
    const c = core();
    const st = ensureYdsExamState();
    stopExamTimer();
    if (autoSubmitted) c.showToast(window.I18N.t('examTimeUp'));

    st.score = 0;
    st.results = [];
    const updates = [];
    for (let i = 0; i < st.questions.length; i++) {
      const q = st.questions[i];
      const uIdx = st.userAnswers[i];
      const isCorrect = uIdx === q.correctIndex;
      if (isCorrect) st.score++;
      st.results.push({ question: q, userIdx: uIdx, correct: isCorrect });

      const prev = c.state.examStatsMap[q.id] || { questionId: q.id, unit: 0, section: q.section, source: q.source, attempts: 0, correct: 0, lastWrong: false, lastAt: null };
      prev.attempts++;
      if (isCorrect) prev.correct++;
      prev.lastWrong = !isCorrect;
      prev.lastAt = Date.now();
      prev.section = q.section;
      prev.source = q.source;
      c.state.examStatsMap[q.id] = prev;
      updates.push(prev);
    }
    await window.DilciDB.putMany('examStats', updates);
    updateOverallBadge();
    await finishExam();
  }

  async function finishExam() {
    const c = core();
    const st = ensureYdsExamState();
    stopExamTimer();
    document.getElementById('examPlayingView')?.classList.add('hidden');
    document.getElementById('examResultView')?.classList.remove('hidden');

    const total = st.questions.length;
    const pct = total ? Math.round((st.score / total) * 100) : 0;
    document.getElementById('examFinalScore').textContent = `%${pct}`;
    document.getElementById('examFinalDetail').textContent = `${st.score} / ${total}`;

    const elapsedSec = Math.max(1, Math.round((Date.now() - (st.startedAt || Date.now())) / 1000));
    const modeLabel = st.mode === 'exam' ? st.examId : (st.mode === 'section' ? st.section : st.mode);
    const session = {
      id: `ysess-${Date.now()}`, workspace: 'yds', source: c.state.ydsSource,
      mode: modeLabel, style: st.style, score: st.score, total,
      percent: pct, durationSec: elapsedSec, finishedAt: Date.now()
    };
    c.state.examSessions.unshift(session);
    c.state.examSessions = c.state.examSessions.slice(0, 50);
    await window.DilciDB.put('examSessions', session);
    renderExamHistory();

    const bySec = {};
    st.results.forEach(r => {
      const s = r.question.section || 'grammar';
      if (!bySec[s]) bySec[s] = { ok: 0, tot: 0 };
      bySec[s].tot++;
      if (r.correct) bySec[s].ok++;
    });

    document.getElementById('examBreakdown').innerHTML = Object.keys(bySec)
      .map(s => `<div class="breakdown-item"><span>${c.escapeHtml(sectionLabel(s))}</span><strong>${bySec[s].ok} / ${bySec[s].tot}</strong></div>`)
      .join('');

    const missed = st.results.filter(r => !r.correct);
    const reviewWrap = document.getElementById('examReviewWrap');
    const reviewList = document.getElementById('examReviewList');
    if (missed.length > 0 && reviewWrap && reviewList) {
      reviewWrap.classList.remove('hidden');
      reviewList.innerHTML = missed.map(r => {
        const yours = r.userIdx !== undefined ? `${String.fromCharCode(65 + r.userIdx)}) ${r.question.options[r.userIdx]}` : window.I18N.t('examBlankAnswer');
        const ansLetter = String.fromCharCode(65 + r.question.correctIndex);
        return `<div class="exam-review-item">
          <div><strong>${c.escapeHtml(r.question.examTitle)} #${r.question.number} (${c.escapeHtml(sectionLabel(r.question.section))}):</strong> ${c.escapeHtml(r.question.question)}</div>
          <div style="margin-top:4px;font-size:0.8rem;">
            <span style="color:var(--danger);">${c.escapeHtml(window.I18N.t('examYourAnswer'))}: ${c.escapeHtml(yours)}</span> •
            <span style="color:var(--success);font-weight:700;">${c.escapeHtml(window.I18N.t('examCorrectAnswer'))}: ${ansLetter}) ${c.escapeHtml(r.question.answer)}</span>
          </div>
        </div>`;
      }).join('');
    } else if (reviewWrap) {
      reviewWrap.classList.add('hidden');
    }

    const retryBtn = document.getElementById('examRetryWrongBtn');
    if (retryBtn) {
      retryBtn.classList.toggle('hidden', missed.length === 0);
      retryBtn.setAttribute('onclick', "window.app.startYdsExam('wrong')");
    }
  }

  function renderExamHistory() {
    const c = core();
    const el = document.getElementById('examHistoryList');
    if (!el) return;
    const list = (c.state.examSessions || []).filter(s => s.workspace === 'yds');
    if (!list.length) {
      el.innerHTML = `<p class="muted">${c.escapeHtml(window.I18N.t('examNoHistory'))}</p>`;
      return;
    }
    el.innerHTML = list.slice(0, 12).map(s => {
      const d = new Date(s.finishedAt || Date.now());
      const dateStr = `${d.toLocaleDateString()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      return `<div class="exam-history-row">
        <span><strong>${c.escapeHtml((s.source || 'yds').toUpperCase())} • ${c.escapeHtml(String(s.mode || '').toUpperCase())}</strong> • <span class="badge-pill ${s.style === 'mock' ? 'badge-learning' : 'badge-due'}">${s.style === 'mock' ? '⏱️ MOCK' : '📖 PRATİK'}</span></span>
        <span>${dateStr} • ${formatDuration(s.durationSec || 0)}</span>
        <strong style="color:${s.percent >= 70 ? 'var(--success)' : 'var(--danger)'};">%${s.percent} (${s.score}/${s.total})</strong>
      </div>`;
    }).join('');
  }

  function renderGrammarTab() {
    const c = core();
    const list = document.getElementById('grammarList');
    if (!list) return;
    const units = window.YDS_GRAMMAR || [];
    const lbl = document.getElementById('grammarScopeLabel');
    if (lbl) lbl.textContent = `${units.length} ${window.I18N.t('ydsGrammarUnitCount')}`;
    list.innerHTML = units.map(g => `
      <article class="grammar-card">
        <div class="grammar-card-head">
          <h3>${g.unit}. ${c.escapeHtml(g.unitTitle)}</h3>
          <span class="badge-pill badge-due">${c.escapeHtml(sectionLabel(g.section))}</span>
        </div>
        ${g.topics.map(t => `
          <div class="grammar-topic">
            <h4>${c.escapeHtml(t.title)}</h4>
            <p>${c.escapeHtml(t.summary)}</p>
            ${t.formula ? `<div class="grammar-formula">${c.escapeHtml(t.formula)}</div>` : ''}
            ${t.examples && t.examples.length ? `<ul class="grammar-examples">${t.examples.map(ex => `<li><strong>${c.escapeHtml(ex.en)}</strong> — <span>${c.escapeHtml(ex.tr)}</span></li>`).join('')}</ul>` : ''}
            ${t.tip ? `<div class="grammar-tip">💡 <strong>${c.escapeHtml(window.I18N.t('grammarTipLabel'))}:</strong> ${c.escapeHtml(t.tip)}</div>` : ''}
          </div>
        `).join('')}
        <div class="grammar-actions">
          <button type="button" class="btn btn-xs" onclick="window.app.focusYdsPackAndTab(1, 'table')">📋 ${c.escapeHtml(window.I18N.t('grammarActionWords'))}</button>
          <button type="button" class="btn btn-xs btn-primary" onclick="window.app.focusYdsSectionExam('${c.escapeAttr(g.section)}')">🎯 ${c.escapeHtml(window.I18N.t('ydsPracticeSectionBtn'))}</button>
        </div>
      </article>
    `).join('');
  }

  function focusPackAndTab(packNum, tab) {
    const c = core();
    c.state.workspace = 'yds';
    c.state.scope = packNum ? `unit:${packNum}` : 'all';
    c.updateWorkspaceUI();
    c.renderSelectors();
    c.switchTab(tab);
  }

  function focusSectionExam(section) {
    const c = core();
    c.state.workspace = 'yds';
    c.updateWorkspaceUI();
    c.renderSelectors();
    c.switchTab('exam');
    const secSel = document.getElementById('ydsSectionSelect');
    if (secSel) secSel.value = section;
    startExam('section', section);
  }

  root.DilciYdsExam = {
    SECTION_ORDER,
    sectionLabel,
    getActiveExamBank,
    initExamTab,
    setExamStyle,
    stopExamTimer,
    startExam,
    togglePassage,
    toggleHint,
    jumpToQuestion,
    prevQuestion,
    nextQuestion,
    submitMockExam,
    renderGrammarTab,
    focusPackAndTab,
    focusSectionExam,
    populateExamSelectors
  };
}(typeof self !== 'undefined' ? self : this));
