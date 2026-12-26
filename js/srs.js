/**
 * js/srs.js - Leitner 5-Kutu Aralıklı Tekrar (SRS) ve Günlük Hedef Motoru
 * UMD format: window.SRS / module.exports
 */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SRS = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DAY_MS = 24 * 60 * 60 * 1000;
  const BOX_INTERVALS_DAYS = [0, 1, 3, 7, 21];

  function createEmptyProgress(wordId) {
    return {
      wordId,
      box: 0,
      status: 'new', // 'new' | 'learning' | 'mastered'
      correctCount: 0,
      wrongCount: 0,
      streak: 0,
      lastReviewedAt: null,
      nextReviewAt: null
    };
  }

  /**
   * quality: 'again' | 'hard' | 'good' | 'easy'
   */
  function recordReview(existing, quality, nowMs) {
    const now = typeof nowMs === 'number' ? nowMs : Date.now();
    const rec = Object.assign(
      createEmptyProgress(existing ? existing.wordId : ''),
      existing || {}
    );

    if (quality === 'again') {
      rec.box = 1;
      rec.status = 'learning';
      rec.wrongCount = (rec.wrongCount || 0) + 1;
      rec.streak = 0;
      rec.nextReviewAt = now + BOX_INTERVALS_DAYS[1] * DAY_MS;
    } else if (quality === 'hard') {
      rec.box = Math.max(1, rec.box || 1);
      rec.status = 'learning';
      rec.correctCount = (rec.correctCount || 0) + 1;
      rec.streak = (rec.streak || 0) + 1;
      rec.nextReviewAt = now + BOX_INTERVALS_DAYS[1] * DAY_MS;
    } else if (quality === 'good') {
      rec.box = Math.min(4, (rec.box || 0) + 1);
      rec.status = rec.box >= 3 ? 'mastered' : 'learning';
      rec.correctCount = (rec.correctCount || 0) + 1;
      rec.streak = (rec.streak || 0) + 1;
      rec.nextReviewAt = now + BOX_INTERVALS_DAYS[rec.box] * DAY_MS;
    } else if (quality === 'easy') {
      rec.box = Math.min(4, Math.max(3, (rec.box || 0) + 2));
      rec.status = 'mastered';
      rec.correctCount = (rec.correctCount || 0) + 1;
      rec.streak = (rec.streak || 0) + 1;
      rec.nextReviewAt = now + BOX_INTERVALS_DAYS[rec.box] * DAY_MS;
    }

    rec.lastReviewedAt = now;
    return rec;
  }

  function isDue(record, nowMs) {
    if (!record) return false;
    const now = typeof nowMs === 'number' ? nowMs : Date.now();
    if (record.nextReviewAt != null && record.nextReviewAt <= now) {
      return true;
    }
    if (record.status === 'learning' && record.nextReviewAt == null) {
      return true;
    }
    return false;
  }

  function getTodayDateStr(dateObj) {
    const d = dateObj || new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function getYesterdayDateStr(todayStr) {
    const [y, m, d] = todayStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() - 1);
    return getTodayDateStr(dt);
  }

  function createEmptyDailyActivity(todayStr) {
    return {
      todayDate: todayStr || getTodayDateStr(),
      todayCount: 0,
      dailyGoal: 20,
      streakDays: 0,
      lastActiveDate: null
    };
  }

  function normalizeDailyActivity(activity, nowDateStr) {
    const today = nowDateStr || getTodayDateStr();
    const act = Object.assign(createEmptyDailyActivity(today), activity || {});
    if (act.todayDate !== today) {
      const yesterday = getYesterdayDateStr(today);
      if (act.lastActiveDate !== yesterday && act.lastActiveDate !== today) {
        act.streakDays = 0;
      }
      act.todayDate = today;
      act.todayCount = 0;
    }
    return act;
  }

  function updateDailyActivity(activity, nowDateStr) {
    const today = nowDateStr || getTodayDateStr();
    const yesterday = getYesterdayDateStr(today);
    const act = normalizeDailyActivity(activity, today);

    if (act.lastActiveDate !== today) {
      if (act.lastActiveDate === yesterday) {
        act.streakDays = (act.streakDays || 0) + 1;
      } else {
        act.streakDays = 1;
      }
      act.lastActiveDate = today;
    }
    act.todayCount = (act.todayCount || 0) + 1;
    return act;
  }

  return {
    DAY_MS,
    BOX_INTERVALS_DAYS,
    createEmptyProgress,
    recordReview,
    isDue,
    getTodayDateStr,
    createEmptyDailyActivity,
    normalizeDailyActivity,
    updateDailyActivity
  };
}));
