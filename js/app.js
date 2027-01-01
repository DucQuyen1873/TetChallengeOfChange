import {
  APP_CONFIG,
  PHASES,
  WARMUP_ROUTINE,
  SESSION_MEDIA_CATEGORIES,
  CARDIO_EXERCISE_TEMPLATE,
  WEEKLY_SCHEDULE,
  WEEKDAY_ORDER,
  getAllUniqueExercises,
} from '../data/exercises.js';

import {
  getTodayVN,
  formatDateVN,
  formatShortVN,
  getDayNameVN,
  getDayCodeVN,
  getDayOfWeek,
  getDaysUntilTet,
  isTetOrAfter,
  getPhaseForDate,
  getTrainingWeekInfo,
  getMondayOfWeek,
  getWeekDates,
  addDays,
  diffDays,
  isWeeklyAssessmentDay,
  getRecommendedAssessmentDate,
  getScheduledAssessmentMilestones,
  getWorkoutPlanForDate,
  formatRepsTarget,
  formatSeconds,
} from './date-phase.js';

import {
  openDB,
  getAllWorkouts,
  saveWorkout,
  deleteWorkout,
  getAllWeights,
  saveWeight,
  deleteWeight,
  getAllAssessments,
  saveAssessment,
  deleteAssessment,
  getAllMedia,
  saveMedia,
  deleteMedia,
  getAllSettings,
  setSetting,
  clearAllData,
  requestPersistentStorage,
  getStorageStats,
  formatBytes,
} from './db.js';

import {
  compressImageFile,
  processVideoFile,
  generateMediaId,
  getExtensionForMime,
  ObjectUrlPool,
} from './media.js';

import { createZipBlob, readZipFile } from './zip.js';
import { downloadWorkoutIcs } from './ics.js';
import { renderLineChartSVG } from './charts.js';
import { WorkoutTimer } from './timer.js';
import { renderExerciseIllustration } from './illustrations.js';
import { analyzeDailyWorkout, analyzeWeeklyProgress, requestGeminiCoach, formatPace } from './ai-coach.js';

// ============================================================================
// App State
// ============================================================================
const state = {
  today: getTodayVN(),
  selectedDate: getTodayVN(),
  activeTab: 'today',
  workoutsByDate: new Map(),
  weightsByDate: new Map(),
  assessments: [],
  mediaList: [],
  mediaById: new Map(),
  settings: {
    theme: 'auto',
    reminderTime: '17:30',
    lastBackupAt: null,
    firstUsedAt: null,
    geminiApiKey: '',
    aiFeedbackCache: {},
  },
  weeklyAiRefDate: getTodayVN(),
  aiLoadingKey: null,
  storageStats: null,
  persistResult: { supported: false, persisted: false },
  swRegistered: false,
  deferredInstallPrompt: null,

  // Gallery state
  mediaFilters: {
    date: 'all',
    exerciseId: 'all',
    type: 'all',
  },
  compareMode: false,
  compareSelectedIds: [],

  // Progress photo compare state
  progressCompareAngle: 'front', // 'front' | 'side'
  progressCompareView: 'side',   // 'side' | 'slider'

  // Pending upload context
  pendingMediaContext: null,     // { dateStr, exerciseId, exerciseName, metaSummary }
  pendingAssessmentPhoto: null,  // { slot: 'front' | 'side', callback }
  assessmentDraft: null,
};

const viewUrlPool = new ObjectUrlPool();
const modalUrlPool = new ObjectUrlPool();
const saveTimers = new Map();

// ============================================================================
// Helpers
// ============================================================================
function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message, type = 'info', durationMs = 3400) {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, durationMs);
}

function parseNumericVal(v) {
  if (v === null || v === undefined || v === '') return NaN;
  const n = Number(String(v).replace(',', '.').trim());
  return Number.isFinite(n) ? n : NaN;
}

const ICONS = {
  sun: '<svg class="ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  moon: '<svg class="ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  autoTheme: '<svg class="ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor" opacity="0.25"/></svg>',
  camera: '<svg class="ico" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>',
  video: '<svg class="ico" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>',
  image: '<svg class="ico" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>',
  timer: '<svg class="ico" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 1.5M9 2h6"/></svg>',
  calis: '<svg class="ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 6.5h11M6.5 17.5h11M4 10v4M20 10v4M7 8v8M17 8v8M7 12h10"/></svg>',
  run: '<svg class="ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="15" cy="4" r="2"/><path d="M9 11l3-3 3 2 3-1M12 8l-2 6 4 3-1 5M10 14l-4 3"/></svg>',
  jump: '<svg class="ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 17V7M19 17V7M5 9c0 8 14 8 14 0"/><circle cx="12" cy="6" r="2"/></svg>',
  trash: '<svg class="ico" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>',
  download: '<svg class="ico" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>',
  upload: '<svg class="ico" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/></svg>',
  compare: '<svg class="ico" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="7" height="16" rx="1"/><rect x="14" y="4" width="7" height="16" rx="1"/></svg>',
  calendar: '<svg class="ico" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
  alert: '<svg class="ico" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>',
  heroMotif: '<svg class="hero-motif" viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 12h96v96H12zM28 28h64v64H28zM44 44h32v32H44zM60 12v16M60 92v16M12 60h16M92 60h16"/></svg>',
};

function getCatIconSvg(iconKey) {
  return ICONS[iconKey] || ICONS.calis;
}

// ============================================================================
// Timer Instance
// ============================================================================
const timer = new WorkoutTimer(
  (tState) => renderTimerBar(tState),
  ({ mode, label }) => {
    renderTimerBar({ active: false });
    if (mode === 'warmup') {
      showToast('Hết 5 phút khởi động. Bắt đầu buổi tập.', 'success', 4000);
    } else {
      showToast(`Hết giờ nghỉ (${label}) — vào set tiếp theo.`, 'success', 3800);
    }
  }
);

function renderTimerBar(tState) {
  const bar = document.getElementById('timerBar');
  if (!bar) return;
  if (!tState.active) {
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');
  document.getElementById('timerModeBadge').textContent =
    tState.mode === 'warmup' ? 'KHỞI ĐỘNG' : 'NGHỈ GIỮA SET';
  document.getElementById('timerLabel').textContent = tState.label || '';
  document.getElementById('timerClock').textContent = formatSeconds(tState.remainingSec);
  const pct = tState.totalSec > 0 ? Math.max(0, Math.min(100, (tState.remainingSec / tState.totalSec) * 100)) : 0;
  document.getElementById('timerProgressFill').style.width = `${pct}%`;
  document.getElementById('btnTimerPause').textContent = tState.paused ? 'TIẾP' : 'II';
}

// ============================================================================
// Theme Management
// ============================================================================
function resolveEffectiveTheme(mode) {
  if (mode === 'light' || mode === 'dark') return mode;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function applyTheme(mode) {
  const effective = resolveEffectiveTheme(mode);
  document.documentElement.setAttribute('data-theme', effective);
  const meta = document.getElementById('metaThemeColor');
  if (meta) {
    meta.setAttribute('content', effective === 'dark' ? '#0a0a0c' : '#141312');
  }
  const icon = document.getElementById('themeIcon');
  if (icon) {
    icon.innerHTML = mode === 'auto' ? ICONS.autoTheme : effective === 'dark' ? ICONS.moon : ICONS.sun;
  }
}

async function cycleTheme() {
  const order = ['auto', 'light', 'dark'];
  const idx = order.indexOf(state.settings.theme);
  const next = order[(idx + 1) % order.length];
  state.settings.theme = next;
  applyTheme(next);
  await setSetting('theme', next);
  const labels = { auto: 'Theo hệ thống', light: 'Giao diện Sáng', dark: 'Giao diện Tối' };
  showToast(`Đã chuyển: ${labels[next]}`, 'info', 2000);
  if (state.activeTab === 'settings') renderSettingsView();
}

// ============================================================================
// Data Loading & Workout Calculations
// ============================================================================
async function loadAllData() {
  const [workouts, weights, assessments, mediaList, settings, storageStats] = await Promise.all([
    getAllWorkouts(),
    getAllWeights(),
    getAllAssessments(),
    getAllMedia(),
    getAllSettings(),
    getStorageStats(),
  ]);

  state.workoutsByDate = new Map(workouts.map((w) => [w.date, w]));
  state.weightsByDate = new Map(weights.map((w) => [w.date, w]));
  state.assessments = assessments;
  state.mediaList = mediaList;
  state.mediaById = new Map(mediaList.map((m) => [m.id, m]));
  state.settings = {
    theme: settings.theme || 'auto',
    reminderTime: settings.reminderTime || '17:30',
    lastBackupAt: settings.lastBackupAt || null,
    firstUsedAt: settings.firstUsedAt || Date.now(),
    geminiApiKey: settings.geminiApiKey || '',
    aiFeedbackCache: settings.aiFeedbackCache && typeof settings.aiFeedbackCache === 'object' ? settings.aiFeedbackCache : {},
  };
  if (!settings.firstUsedAt) {
    await setSetting('firstUsedAt', state.settings.firstUsedAt);
  }
  state.storageStats = storageStats;
  applyTheme(state.settings.theme);
}

async function refreshStorageStats() {
  state.storageStats = await getStorageStats();
}

function getOrInitWorkoutRecord(dateStr, plan) {
  let rec = state.workoutsByDate.get(dateStr);
  if (!rec) {
    rec = {
      date: dateStr,
      dayTitle: plan.title,
      phaseId: plan.phase.id,
      warmupDone: false,
      exercises: {},
      updatedAt: Date.now(),
    };
    state.workoutsByDate.set(dateStr, rec);
  }
  if (!rec.exercises) rec.exercises = {};
  return rec;
}

/**
 * Trả về cấu hình số set hiệu lực, mức tối thiểu theo giai đoạn và khả năng thêm/bớt set
 */
function getExerciseRuntimeMeta(exercise, exState) {
  if (exercise.inputType === 'cardio_choice' && exercise.choices) {
    const choiceId = (exState && exState.cardioChoice) || exercise.choices[0].id;
    const choice = exercise.choices.find((c) => c.id === choiceId) || exercise.choices[0];
    const minSets = choice.defaultSets || 1;
    const customCount =
      exState && Number.isInteger(exState.customSetCount) && exState.customSetCount >= minSets
        ? exState.customSetCount
        : minSets;
    const targetSets = Math.max(minSets, customCount);

    if (choice.mode === 'single_duration') {
      return {
        choice,
        isSingleDuration: true,
        isDurationSum: true,
        isRepsSum: false,
        canEditSets: true,
        minSets,
        targetSets,
        restSec: 0,
        defaultLoad: choice.defaultLoad || 'Chạy bộ',
        technique: choice.technique,
      };
    }

    return {
      choice,
      isSingleDuration: false,
      isDurationSum: false,
      isRepsSum: true,
      canEditSets: true,
      minSets,
      targetSets,
      restSec: choice.restSec || exercise.restSec || 75,
      defaultLoad: choice.defaultLoad || 'Nhảy dây',
      technique: choice.technique,
    };
  }

  if (exercise.inputType === 'duration') {
    return {
      choice: null,
      isSingleDuration: true,
      isDurationSum: false,
      isRepsSum: false,
      canEditSets: false,
      minSets: 1,
      targetSets: 1,
      restSec: 0,
      defaultLoad: exercise.defaultLoad || '',
      technique: exercise.technique,
    };
  }

  // Các bài theo lịch giai đoạn: KHÔNG được hạ thấp hơn số set tối thiểu của giai đoạn (minSets = exercise.effectiveSets), chỉ được tăng thêm
  const minSets = exercise.effectiveSets;
  const customCount =
    exState && Number.isInteger(exState.customSetCount) && exState.customSetCount >= minSets
      ? exState.customSetCount
      : minSets;

  return {
    choice: null,
    isSingleDuration: false,
    isDurationSum: false,
    isRepsSum: false,
    canEditSets: true,
    minSets,
    targetSets: Math.max(minSets, customCount),
    restSec: exercise.restSec,
    defaultLoad: exercise.defaultLoad || '',
    technique: exercise.technique,
  };
}

function calcTotalField(sets, count, field = 'reps') {
  let sum = 0;
  for (let i = 0; i < Math.min(sets.length, count); i++) {
    const val = parseNumericVal(sets[i][field]);
    if (Number.isFinite(val) && val > 0) sum += val;
  }
  return Number.isInteger(sum) ? sum : Number(sum.toFixed(2));
}

function calcTotalReps(sets, count) {
  return calcTotalField(sets, count, 'reps');
}

function formatRunSummaryText(mins, km) {
  const parts = [];
  if (mins > 0) parts.push(`${mins} phút`);
  if (km > 0) parts.push(`${km} km`);
  const pace = formatPace(mins, km);
  if (pace) parts.push(`Pace ${pace}`);
  return parts.length ? parts.join(' · ') : 'Nhập phút & km';
}

function getOrInitExerciseState(workoutRec, exercise, prevResult) {
  let exState = workoutRec.exercises[exercise.id];
  if (!exState) {
    const initialChoice = exercise.choices ? exercise.choices[0].id : null;
    exState = {
      sets: [],
      cardioChoice: initialChoice,
      customSetCount: null,
      choiceCache: {},
      painSkipped: false,
      painNote: '',
      mediaSkipped: false,
      completed: false,
      completedAt: null,
    };
    workoutRec.exercises[exercise.id] = exState;
  }

  if (exercise.choices && !exState.cardioChoice) {
    exState.cardioChoice = exercise.choices[0].id;
  }
  if (!exState.choiceCache) exState.choiceCache = {};

  const meta = getExerciseRuntimeMeta(exercise, exState);
  const defaultLoad = (prevResult && prevResult.lastLoad) || meta.defaultLoad || '';

  if (!Array.isArray(exState.sets)) exState.sets = [];
  while (exState.sets.length < meta.targetSets) {
    exState.sets.push({ done: false, reps: '', load: defaultLoad });
  }
  if (exState.sets.length > meta.targetSets) {
    exState.sets = exState.sets.slice(0, meta.targetSets);
  }
  return exState;
}

function scheduleSaveWorkout(dateStr) {
  const rec = state.workoutsByDate.get(dateStr);
  if (!rec) return;
  if (saveTimers.has(dateStr)) {
    clearTimeout(saveTimers.get(dateStr));
  }
  saveTimers.set(
    dateStr,
    setTimeout(async () => {
      saveTimers.delete(dateStr);
      await saveWorkout(rec);
    }, 250)
  );
}

async function saveWorkoutNow(dateStr) {
  const rec = state.workoutsByDate.get(dateStr);
  if (!rec) return;
  if (saveTimers.has(dateStr)) {
    clearTimeout(saveTimers.get(dateStr));
    saveTimers.delete(dateStr);
  }
  await saveWorkout(rec);
}

/**
 * Tìm kết quả gần nhất trước ngày beforeDateStr cho một bài tập
 */
function findPreviousExerciseResult(exerciseId, beforeDateStr) {
  const dates = Array.from(state.workoutsByDate.keys())
    .filter((d) => d < beforeDateStr)
    .sort()
    .reverse();

  for (const d of dates) {
    const w = state.workoutsByDate.get(d);
    const exState = w && w.exercises && w.exercises[exerciseId];
    if (!exState || exState.painSkipped) continue;
    const activeSets = (exState.sets || []).filter((s) => s.done || (s.reps !== '' && s.reps !== undefined));
    if (activeSets.length === 0) continue;

    const repsArr = activeSets.map((s) => (s.reps !== '' ? s.reps : '✓'));
    const loads = activeSets.map((s) => (s.load || '').trim()).filter(Boolean);
    const uniqueLoads = Array.from(new Set(loads));

    let summary = `${repsArr.join(', ')}${uniqueLoads.length ? ` · ${uniqueLoads.join(' / ')}` : ''}`;
    if (exerciseId === 'cardio-interval') {
      if (exState.cardioChoice === 'run-walk') {
        const totalMins = calcTotalField(activeSets, activeSets.length, 'reps');
        const totalKm = calcTotalField(activeSets, activeSets.length, 'km');
        const runText = formatRunSummaryText(totalMins, totalKm);
        summary = `Chạy bộ: ${totalMins > 0 || totalKm > 0 ? runText : 'Hoàn thành'}`;
      } else {
        const total = calcTotalReps(activeSets, activeSets.length);
        summary = `Nhảy dây: ${repsArr.join(', ')}${total > 0 ? ` (Tổng ${total} reps)` : ''}`;
      }
    }

    return {
      date: d,
      repsArr,
      lastLoad: loads[loads.length - 1] || '',
      summary,
    };
  }
  return null;
}

/**
 * Kiểm tra xem tất cả các set đã hoàn thành và đạt mức reps tối đa chưa
 */
function hasReachedMaxRepsAllSets(exercise, exState) {
  if (!exState || exState.painSkipped) return false;
  if (exercise.inputType === 'duration' || exercise.inputType === 'cardio_choice') return false;
  if (!exercise.maxReps || exercise.maxReps <= 1) return false;
  const meta = getExerciseRuntimeMeta(exercise, exState);
  if (!exState.sets || exState.sets.length < meta.targetSets) return false;

  return exState.sets.slice(0, meta.targetSets).every((s) => {
    if (!s.done) return false;
    const val = parseNumericVal(s.reps);
    return Number.isFinite(val) && val >= exercise.maxReps;
  });
}

function getSessionMediaForDate(dateStr, categoryId = null) {
  return state.mediaList.filter((m) => {
    if (m.kind !== 'workout' || m.date !== dateStr) return false;
    if (categoryId) return m.exerciseId === categoryId;
    return true;
  });
}

function getDefaultMediaCategoryForDay(plan, workoutRec) {
  const cardioState = workoutRec && workoutRec.exercises && workoutRec.exercises['cardio-interval'];
  if (cardioState && cardioState.cardioChoice === 'run-walk') return 'session-run';
  if (cardioState && cardioState.cardioChoice === 'jump-rope') return 'session-jump-rope';
  if (plan.dayCode === 'T4' || plan.dayCode === 'CN') return 'session-run';
  return 'session-calis';
}

/**
 * Lấy danh sách bài tập thực tế của 1 ngày (bao gồm Cardio cố định T3/T5, hoặc Cardio bổ sung nếu người dùng bật thêm)
 */
function getActiveExercisesForDay(plan, workoutRec) {
  if (plan.hasFixedCardio) {
    return plan.exercises;
  }
  if (workoutRec && workoutRec.extraCardioAdded) {
    return [
      ...plan.exercises,
      {
        ...CARDIO_EXERCISE_TEMPLATE,
        effectiveSets: CARDIO_EXERCISE_TEMPLATE.baseSets,
        setsAdjusted: false,
        isOptionalCardio: true,
      },
    ];
  }
  return plan.exercises;
}

/**
 * Thống kê mức độ hoàn thành của một ngày cụ thể
 */
function getDayCompletionStats(dateStr) {
  const plan = getWorkoutPlanForDate(dateStr);
  const rec = state.workoutsByDate.get(dateStr);
  const activeExercises = getActiveExercisesForDay(plan, rec);
  const total = activeExercises.length;
  let completed = 0;
  let painSkipped = 0;
  let touchedSets = 0;

  if (rec && rec.exercises) {
    for (const ex of activeExercises) {
      const es = rec.exercises[ex.id];
      if (!es) continue;
      if (es.painSkipped) {
        painSkipped += 1;
        continue;
      }
      const meta = getExerciseRuntimeMeta(ex, es);
      const sets = (es.sets || []).slice(0, meta.targetSets);
      const doneSets = sets.filter((s) => s.done).length;
      touchedSets += doneSets;
      if (doneSets >= meta.targetSets && meta.targetSets > 0) {
        completed += 1;
      }
    }
  }

  const handled = completed + painSkipped;
  const percent = total > 0 ? Math.round((handled / total) * 100) : 0;
  let status = 'none';
  if (handled === total && total > 0) status = 'done';
  else if (handled > 0 || touchedSets > 0 || (rec && rec.warmupDone)) status = 'partial';

  return { total, completed, painSkipped, handled, percent, status };
}

/**
 * Thống kê tổng hành trình từ ngày bắt đầu đến 05/02/2027 (đồng bộ theo số buổi thực tế đã hoàn thành)
 */
function getJourneyStats() {
  const totalProgramDays = diffDays(APP_CONFIG.programStartDate, APP_CONFIG.programEndDate) + 1;
  let completedSessions = 0;
  let completedInProgram = 0;
  let partialSessions = 0;
  let totalDoneSets = 0;
  let totalExercisesDone = 0;
  let painSkippedCount = 0;

  for (const [dateStr, w] of state.workoutsByDate.entries()) {
    const st = getDayCompletionStats(dateStr);
    if (st.status === 'done') {
      completedSessions += 1;
      if (dateStr >= APP_CONFIG.programStartDate && dateStr <= APP_CONFIG.programEndDate) {
        completedInProgram += 1;
      }
    } else if (st.status === 'partial') {
      partialSessions += 1;
    }

    if (w.exercises) {
      for (const es of Object.values(w.exercises)) {
        if (es.painSkipped) {
          painSkippedCount += 1;
          continue;
        }
        const doneInEx = (es.sets || []).filter((s) => s.done).length;
        totalDoneSets += doneInEx;
        if (es.completed) totalExercisesDone += 1;
      }
    }
  }

  const completionPct =
    totalProgramDays > 0
      ? Math.min(100, Math.round((completedInProgram / totalProgramDays) * 100))
      : 0;

  // So sánh chỉ số đánh giá đầu tiên & mới nhất
  const sortedAssess = [...state.assessments].sort((a, b) => a.date.localeCompare(b.date));
  const firstAssess = sortedAssess[0] || null;
  const lastAssess = sortedAssess.length > 0 ? sortedAssess[sortedAssess.length - 1] : null;

  return {
    totalProgramDays,
    completedSessions,
    completedInProgram,
    partialSessions,
    totalDoneSets,
    totalExercisesDone,
    painSkippedCount,
    completionPct,
    firstAssess,
    lastAssess,
    mediaCount: state.mediaList.length,
  };
}

function shouldShowBackupReminder() {
  const hasAnyData =
    state.workoutsByDate.size > 0 ||
    state.weightsByDate.size > 0 ||
    state.assessments.length > 0 ||
    state.mediaList.length > 0;
  if (!hasAnyData) return false;

  const last = state.settings.lastBackupAt;
  const msThreshold = APP_CONFIG.backupReminderDays * 86400000;
  if (!last) {
    // Nhắc sau 7 ngày kể từ lần đầu sử dụng (hoặc khi đã có >= 5 media)
    return Date.now() - (state.settings.firstUsedAt || Date.now()) >= msThreshold || state.mediaList.length >= 5;
  }
  return Date.now() - last >= msThreshold;
}

// ============================================================================
// Render Header & Active View
// ============================================================================
function renderHeader() {
  const label = document.getElementById('headerDateLabel');
  if (!label) return;
  const daysLeft = getDaysUntilTet(state.today);
  const tetHint = daysLeft > 0 ? `Còn ${daysLeft} ngày` : 'Mùng 1 Tết Đinh Mùi';
  label.textContent = `${getDayNameVN(state.today)}, ${formatDateVN(state.today)} · ${tetHint}`;
}

function renderActiveView() {
  viewUrlPool.revokeAll();
  renderHeader();

  document.querySelectorAll('.view-panel').forEach((sec) => sec.classList.add('hidden'));
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === state.activeTab);
  });

  const activeEl = document.getElementById(`view-${state.activeTab}`);
  if (activeEl) activeEl.classList.remove('hidden');

  switch (state.activeTab) {
    case 'today':
      renderTodayView();
      break;
    case 'media':
      renderMediaView();
      break;
    case 'progress':
      renderProgressView();
      break;
    case 'schedule':
      renderScheduleView();
      break;
    case 'settings':
      renderSettingsView();
      break;
  }
}

// ============================================================================
// TAB 1: HÔM NAY (Countdown + Today's Checklist)
// ============================================================================
function renderTodayView() {
  const container = document.getElementById('view-today');
  const todayStr = state.today;
  const selDate = state.selectedDate;
  const daysLeft = getDaysUntilTet(todayStr);
  const tetReached = isTetOrAfter(todayStr);
  const todayPhase = getPhaseForDate(todayStr);
  const todayWeek = getTrainingWeekInfo(todayStr);
  const todayPlan = getWorkoutPlanForDate(todayStr);
  const todayStats = getDayCompletionStats(todayStr);
  const journey = getJourneyStats();

  const selPlan = getWorkoutPlanForDate(selDate);
  const selStats = getDayCompletionStats(selDate);
  const selWorkoutRec = getOrInitWorkoutRecord(selDate, selPlan);

  // 1. Hero Card (Countdown hoặc Chúc Tết + Tổng kết)
  let heroHtml = '';
  if (tetReached) {
    const firstA = journey.firstAssess;
    const lastA = journey.lastAssess;
    const pushDiff =
      firstA && lastA && firstA !== lastA && Number.isFinite(firstA.pushupBestReps) && Number.isFinite(lastA.pushupBestReps)
        ? lastA.pushupBestReps - firstA.pushupBestReps
        : null;
    const waistDiff =
      firstA && lastA && firstA !== lastA && Number.isFinite(firstA.waistCm) && Number.isFinite(lastA.waistCm)
        ? Number((lastA.waistCm - firstA.waistCm).toFixed(1))
        : null;
    const chestDiff =
      firstA && lastA && firstA !== lastA && Number.isFinite(firstA.chestCm) && Number.isFinite(lastA.chestCm)
        ? Number((lastA.chestCm - firstA.chestCm).toFixed(1))
        : null;
    const weightDiff =
      firstA && lastA && firstA !== lastA && Number.isFinite(firstA.weightKg) && Number.isFinite(lastA.weightKg)
        ? Number((lastA.weightKg - firstA.weightKg).toFixed(1))
        : null;

    heroHtml = `
      <div class="hero-card tet-mode">
        ${ICONS.heroMotif}
        <div class="hero-top-row">
          <span class="hero-pill hero-pill-red">${esc(APP_CONFIG.tetName)} · 06/02/2027</span>
          <span class="hero-pill">Tổng kết hành trình</span>
        </div>
        <h2 style="margin:14px 0 4px;font-size:21px;font-weight:900;letter-spacing:-0.01em;color:var(--gold-bright);">Chúc Mừng Năm Mới Đinh Mùi 2027</h2>
        <p style="margin:0;font-size:13px;color:#c9c1b7;">
          Khép lại chặng đường tập luyện trước Tết. Giữ vững kỷ luật và phong độ sang năm mới.
        </p>

        <div class="tet-summary-grid">
          <div class="tet-metric">
            <div class="tet-metric-val">${journey.completedSessions} buổi</div>
            <div class="tet-metric-label">Hoàn thành (${journey.totalDoneSets} set)</div>
          </div>
          <div class="tet-metric">
            <div class="tet-metric-val">${journey.mediaCount}</div>
            <div class="tet-metric-label">Ảnh & video đã lưu</div>
          </div>
          <div class="tet-metric">
            <div class="tet-metric-val">${
              lastA && Number.isFinite(lastA.pushupBestReps)
                ? `${lastA.pushupBestReps} reps${pushDiff !== null ? ` (${pushDiff >= 0 ? '+' : ''}${pushDiff})` : ''}`
                : '—'
            }</div>
            <div class="tet-metric-label">Push-up tốt nhất</div>
          </div>
          <div class="tet-metric">
            <div class="tet-metric-val">${
              waistDiff !== null
                ? `${waistDiff > 0 ? '+' : ''}${waistDiff} cm eo`
                : weightDiff !== null
                  ? `${weightDiff > 0 ? '+' : ''}${weightDiff} kg`
                  : `${state.assessments.length} lần`
            }</div>
            <div class="tet-metric-label">${
              chestDiff !== null
                ? `Ngực ${chestDiff >= 0 ? '+' : ''}${chestDiff} cm`
                : 'Đánh giá tuần'
            }</div>
          </div>
        </div>

        <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;position:relative;z-index:1;">
          <button type="button" class="btn btn-sm btn-primary" data-action="go-tab" data-tab="progress">
            Biểu đồ & So sánh Tuần 1
          </button>
          <button type="button" class="btn btn-sm" style="background:rgba(255,255,255,0.1);color:#f4efe6;border-color:rgba(255,255,255,0.18);" data-action="go-tab" data-tab="media">
            Xem Thư viện
          </button>
        </div>
      </div>
    `;
  } else {
    heroHtml = `
      <div class="hero-card">
        ${ICONS.heroMotif}
        <div class="hero-top-row">
          <span class="hero-pill">${esc(todayWeek.label)}</span>
          <span class="hero-pill hero-pill-red">${esc(todayPhase.shortName)}</span>
        </div>

        <div class="hero-countdown">
          <div class="hero-days-num">${daysLeft}</div>
          <div class="hero-days-text">
            <span class="hero-days-unit">Ngày đến Mùng 1 Tết</span>
            <span class="hero-target">06/02/2027 · Tết Đinh Mùi</span>
          </div>
        </div>

        <div class="hero-phase-box">
          <div class="hero-phase-title">${esc(todayPhase.name)} · ${esc(todayPhase.dateLabel)}</div>
          <div class="hero-phase-desc">${esc(todayPhase.summary)}</div>
        </div>

        <div class="hero-stats-grid">
          <div class="hero-stat">
            <div class="hero-stat-label">Hôm nay · ${esc(todayPlan.title)}</div>
            <div class="hero-stat-val">${todayStats.percent}% <span class="hero-stat-sub">(${todayStats.handled}/${todayStats.total} bài)</span></div>
            <div class="progress-track"><div class="progress-fill" style="width:${todayStats.percent}%"></div></div>
          </div>
          <div class="hero-stat">
            <div class="hero-stat-label">Lộ trình đến Tết</div>
            <div class="hero-stat-val">${journey.completionPct}% <span class="hero-stat-sub">(${journey.completedInProgram}/${journey.totalProgramDays} buổi)</span></div>
            <div class="progress-track"><div class="progress-fill" style="width:${journey.completionPct}%"></div></div>
          </div>
        </div>
      </div>
    `;
  }

  // 2. Smart Banners (Sao lưu tuần, Đánh giá tuần, Bỏ lỡ không dồn bù)
  const banners = [];

  if (shouldShowBackupReminder()) {
    banners.push(`
      <div class="banner banner-warn">
        <div class="banner-body">
          <div class="banner-title">Nhắc sao lưu hằng tuần</div>
          <div>Đã hơn ${APP_CONFIG.backupReminderDays} ngày chưa xuất file ZIP dự phòng.</div>
        </div>
        <button type="button" class="btn btn-sm btn-primary" data-action="export-zip">Sao lưu</button>
      </div>
    `);
  }

  if (isWeeklyAssessmentDay(todayStr) && !state.assessments.some((a) => a.date === todayStr)) {
    const title = todayStr === APP_CONFIG.tetDate
      ? 'Đánh giá tổng kết Mùng 1 Tết'
      : 'Đánh giá Chủ nhật';
    banners.push(`
      <div class="banner banner-accent">
        <div class="banner-body">
          <div class="banner-title">${esc(title)}</div>
          <div>Ghi reps, vòng ngực/eo, cân nặng và ảnh chính diện + góc nghiêng.</div>
        </div>
        <button type="button" class="btn btn-sm btn-primary" data-action="open-assessment" data-date="${todayStr}">Ghi ngay</button>
      </div>
    `);
  }

  // Kiểm tra bỏ lỡ hôm qua -> nhắc không dồn bù
  const yesterdayStr = addDays(todayStr, -1);
  if (
    selDate === todayStr &&
    yesterdayStr >= APP_CONFIG.programStartDate &&
    yesterdayStr <= APP_CONFIG.programEndDate
  ) {
    const yStats = getDayCompletionStats(yesterdayStr);
    if (yStats.status === 'none') {
      banners.push(`
        <div class="banner banner-info">
          <div class="banner-body">
            <div class="banner-title">Không dồn bù buổi đã lỡ</div>
            <div>Hôm qua (${formatShortVN(yesterdayStr)}) trống lịch — giữ nguyên kỷ luật, không tập bù, tập đúng bài hôm nay.</div>
          </div>
        </div>
      `);
    }
  }

  // 3. Nhập cân nặng nhanh hôm nay
  const todayWeight = state.weightsByDate.get(todayStr);
  const quickWeightHtml = `
    <div class="card" style="padding:11px 13px;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
        <div>
          <div style="font-weight:800;font-size:13px;letter-spacing:0.02em;text-transform:uppercase;">Cân nặng · ${formatShortVN(todayStr)}</div>
          <div class="small-muted">${todayWeight ? `Đã ghi: <strong>${todayWeight.weightKg} kg</strong>` : 'Ghi hằng ngày để tính trung bình tuần'}</div>
        </div>
        <div class="quick-weight-row">
          <input type="number" step="0.1" min="20" max="250" inputmode="decimal"
            class="field-input" id="inputQuickWeight" placeholder="kg"
            value="${todayWeight ? todayWeight.weightKg : ''}" aria-label="Cân nặng hôm nay (kg)" />
          <button type="button" class="btn btn-secondary btn-sm" id="btnSaveQuickWeight">Lưu</button>
        </div>
      </div>
    </div>
  `;

  // 4. Thanh chọn ngày trong tuần (T2 -> CN)
  const weekDates = getWeekDates(selDate);
  const weekRangeLabel = `${formatShortVN(weekDates[0])} – ${formatShortVN(weekDates[6])}`;
  const weekStripHtml = `
    <div class="card week-strip-card">
      <div class="week-strip-header">
        <span style="font-size:13px;font-weight:750;">Tuần ${weekRangeLabel}</span>
        <div class="week-nav-group">
          ${selDate !== todayStr ? `<button type="button" class="mini-btn" data-action="select-date" data-date="${todayStr}">Về hôm nay</button>` : ''}
          <button type="button" class="mini-btn" data-action="shift-week" data-delta="-7" aria-label="Tuần trước">‹</button>
          <button type="button" class="mini-btn" data-action="shift-week" data-delta="7" aria-label="Tuần sau">›</button>
        </div>
      </div>
      <div class="week-days-grid">
        ${weekDates
          .map((d) => {
            const st = getDayCompletionStats(d);
            const isToday = d === todayStr;
            const isSel = d === selDate;
            const dayNum = d.slice(8);
            return `
              <button type="button"
                class="day-pill status-${st.status} ${isToday ? 'is-today' : ''} ${isSel ? 'is-selected' : ''}"
                data-action="select-date" data-date="${d}">
                <span class="day-pill-code">${getDayCodeVN(d)}</span>
                <span class="day-pill-num">${dayNum}</span>
                <span class="day-pill-dot"></span>
              </button>
            `;
          })
          .join('')}
      </div>
    </div>
  `;

  // 5. Header buổi tập của ngày đang xem
  const workoutHeaderHtml = `
    <div class="section-heading">
      <div>
        <h2>${esc(selPlan.dayCode)} – ${esc(selPlan.title)}</h2>
        <div class="small-muted">${esc(selPlan.dayName)}, ${formatDateVN(selDate)} · ${esc(selPlan.subtitle)}</div>
      </div>
      <span class="badge ${selStats.status === 'done' ? 'badge-green' : 'badge-accent'}">
        ${selStats.handled}/${selStats.total} bài (${selStats.percent}%)
      </span>
    </div>
  `;

  // 6. Các lưu ý đặc thù của buổi tập (RIR ~2, Không diamond push-up, Khởi động 5 phút)
  const sessionNotices = [];

  if (selPlan.showNoDiamondNote) {
    sessionNotices.push(`
      <div class="banner banner-warn">
        <div class="banner-body">
          <div class="banner-title">2 tuần đầu (đến 10/01)</div>
          <div>Chưa thêm <strong>diamond push-up</strong> để bảo vệ cổ tay và khuỷu tay.</div>
        </div>
      </div>
    `);
  }

  if (selPlan.isStrength) {
    sessionNotices.push(`
      <div class="banner banner-success">
        <div class="banner-body">
          <div class="banner-title">RIR ~2</div>
          <div>Dừng mỗi set cách ngưỡng thất bại khoảng <strong>2 reps</strong>, ưu tiên form chắc.</div>
        </div>
      </div>
    `);
  }

  let warmupHtml = '';
  if (selPlan.showWarmup) {
    warmupHtml = `
      <div class="card warmup-card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
          <div>
            <div style="font-weight:850;font-size:14px;text-transform:uppercase;letter-spacing:0.02em;">${esc(WARMUP_ROUTINE.title)}</div>
            <div class="small-muted">Trước buổi sức mạnh</div>
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <button type="button" class="btn btn-sm btn-secondary" data-action="start-warmup">${ICONS.timer} 5:00</button>
            <button type="button" class="btn btn-sm ${selWorkoutRec.warmupDone ? 'btn-outline-green' : 'btn-dark'}" data-action="toggle-warmup">
              ${selWorkoutRec.warmupDone ? 'Đã xong' : 'Tick xong'}
            </button>
          </div>
        </div>
        <details class="technique-details" style="margin-top:8px;">
          <summary>5 bước khởi động</summary>
          <ul class="warmup-list">
            ${WARMUP_ROUTINE.items.map((item) => `<li>${esc(item)}</li>`).join('')}
          </ul>
        </details>
      </div>
    `;
  }

  // 7. Danh sách thẻ bài tập Checklist (gồm cả Cardio bổ sung nếu người dùng bật thêm)
  const activeExercises = getActiveExercisesForDay(selPlan, selWorkoutRec);
  const exercisesHtml = activeExercises
    .map((ex) => renderExerciseCard(selDate, selPlan, selWorkoutRec, ex))
    .join('');

  // 7b. Mục thêm Cardio tùy chọn cho các ngày khác (ngoài T3 & T5 cố định)
  const optionalCardioHtml =
    !selPlan.hasFixedCardio && !selWorkoutRec.extraCardioAdded
      ? `
        <div class="card optional-cardio-card">
          <div>
            <div style="font-weight:800;font-size:13.5px;">Cardio bổ sung (Tùy chọn)</div>
            <div class="small-muted">Nhảy dây / Chạy bộ cố định ở T3 & T5. Muốn tập thêm hôm nay thì bấm bật.</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" data-action="add-extra-cardio" style="flex-shrink:0;">+ Thêm Cardio</button>
        </div>
      `
      : '';

  // 8. Thẻ Check-in Ảnh / Video cuối buổi (tách riêng 3 mục: Tập Calis, Chạy bộ, Nhảy dây)
  const sessionMediaHtml = renderSessionMediaCard(selDate, selPlan, selWorkoutRec, selStats);

  // 9. AI Đánh giá buổi tập trong ngày
  const dailyAiHtml = renderDailyAiCoachCard(selDate, selPlan, activeExercises, selWorkoutRec);

  // 10. Vào Chủ nhật: tự động hiện AI Nhận xét tổng kết cả tuần dựa trên dữ liệu 7 ngày qua
  const sundayWeeklyAiHtml =
    getDayOfWeek(selDate) === 0
      ? renderWeeklyAiCoachCard(selDate, false)
      : '';

  container.innerHTML = `
    ${heroHtml}
    ${banners.join('')}
    ${quickWeightHtml}
    ${weekStripHtml}
    ${workoutHeaderHtml}
    ${sessionNotices.join('')}
    ${warmupHtml}
    ${exercisesHtml}
    ${optionalCardioHtml}
    ${sessionMediaHtml}
    ${dailyAiHtml}
    ${sundayWeeklyAiHtml}
  `;

  bindTodayEvents(container, selDate, selPlan, activeExercises);
}

function renderDailyAiCoachCard(dateStr, plan, activeExercises, workoutRec) {
  const analysis = analyzeDailyWorkout({
    dateStr,
    plan,
    activeExercises,
    workoutRec,
    allWorkoutsMap: state.workoutsByDate,
    getRuntimeMeta: getExerciseRuntimeMeta,
  });

  const cacheKey = `daily_${dateStr}`;
  const geminiText = state.settings.aiFeedbackCache[cacheKey] || '';
  const isLoading = state.aiLoadingKey === cacheKey;

  const cardioStr = [];
  if (analysis.metrics.totalJumpReps > 0) cardioStr.push(`${analysis.metrics.totalJumpReps} nhảy`);
  if (analysis.metrics.totalRunKm > 0) {
    cardioStr.push(`${analysis.metrics.totalRunMins}p · ${analysis.metrics.totalRunKm} km`);
  } else if (analysis.metrics.totalRunMins > 0) {
    cardioStr.push(`${analysis.metrics.totalRunMins}p chạy`);
  }

  return `
    <section class="card ai-card" id="dailyAiCoachCard">
      <div class="ai-header-row">
        <div>
          <h3 class="card-title">AI Đánh giá buổi tập · ${formatShortVN(dateStr)}</h3>
          <div class="small-muted">${esc(analysis.verdict)} · Phân tích reps, mức tải & hồi phục</div>
        </div>
        ${
          analysis.hasData
            ? `<div class="ai-score-box">
                 <div class="ai-score-num">${analysis.score}</div>
                 <div class="ai-score-max">/100</div>
               </div>`
            : `<span class="badge">Chờ dữ liệu</span>`
        }
      </div>

      ${
        analysis.hasData
          ? `
            <div class="ai-metrics-grid">
              <div class="ai-metric">
                <div class="ai-metric-val">${analysis.metrics.totalDoneSets}/${analysis.metrics.totalTargetSets}</div>
                <div class="ai-metric-lbl">Set hoàn thành</div>
              </div>
              <div class="ai-metric">
                <div class="ai-metric-val">${analysis.metrics.totalStrengthReps}</div>
                <div class="ai-metric-lbl">Tổng reps sức mạnh</div>
              </div>
              <div class="ai-metric">
                <div class="ai-metric-val">${cardioStr.length ? esc(cardioStr.join(' · ')) : '—'}</div>
                <div class="ai-metric-lbl">Cardio ngày</div>
              </div>
            </div>

            ${
              analysis.highlights.length > 0
                ? `<div>
                     <div class="ai-section-title">Điểm tốt</div>
                     <ul class="ai-list ai-list-good">${analysis.highlights.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
                   </div>`
                : ''
            }

            ${
              analysis.improvements.length > 0
                ? `<div>
                     <div class="ai-section-title">Cần lưu ý / cải thiện</div>
                     <ul class="ai-list ai-list-warn">${analysis.improvements.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
                   </div>`
                : ''
            }

            ${
              analysis.nextAdvice.length > 0
                ? `<div>
                     <div class="ai-section-title">Lời khuyên cho buổi tới</div>
                     <ul class="ai-list">${analysis.nextAdvice.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
                   </div>`
                : ''
            }

            ${
              geminiText
                ? `<div>
                     <div class="ai-section-title">Nhận xét mở rộng từ Gemini AI</div>
                     <div class="ai-gemini-box">${esc(geminiText)}</div>
                   </div>`
                : ''
            }

            ${
              state.settings.geminiApiKey
                ? `<div>
                     <button type="button" class="btn btn-sm btn-secondary" data-action="run-gemini-daily" data-date="${esc(dateStr)}" ${isLoading ? 'disabled' : ''}>
                       ${isLoading ? 'Đang phân tích bằng Gemini...' : geminiText ? 'Phân tích lại bằng Gemini AI' : 'Phân tích sâu bằng Gemini AI'}
                     </button>
                   </div>`
                : ''
            }
          `
          : `<div class="small-muted">${esc(analysis.nextAdvice[0])}</div>`
      }
    </section>
  `;
}

function renderWeeklyAiCoachCard(refDateStr, showWeekNav = false) {
  const report = analyzeWeeklyProgress({
    referenceDateStr: refDateStr,
    allWorkoutsMap: state.workoutsByDate,
    weightsByDate: state.weightsByDate,
    assessments: state.assessments,
    getWorkoutPlanForDate,
    getActiveExercises: getActiveExercisesForDay,
    getRuntimeMeta: getExerciseRuntimeMeta,
  });

  const mondayKey = getMondayOfWeek(refDateStr);
  const cacheKey = `weekly_${mondayKey}`;
  const geminiText = state.settings.aiFeedbackCache[cacheKey] || '';
  const isLoading = state.aiLoadingKey === cacheKey;

  const st = report.summaryStats;
  const cardioSummary = [
    st.totalJumpReps > 0 ? `${st.totalJumpReps} nhảy` : '',
    st.totalRunKm > 0 ? `${st.totalRunKm}km/${st.totalRunMins}p` : st.totalRunMins > 0 ? `${st.totalRunMins}p chạy` : '',
  ].filter(Boolean).join(' · ') || '0';

  return `
    <section class="card ai-card ai-weekly" id="weeklyAiCoachCard">
      <div class="ai-header-row">
        <div>
          <h3 class="card-title">AI Nhận xét cả tuần · ${esc(report.weekRange)}</h3>
          <div class="small-muted">${esc(report.weekLabel)} · ${esc(report.verdict)}</div>
        </div>
        <div style="display:flex;align-items:center;gap:6px;">
          ${
            showWeekNav
              ? `<button type="button" class="mini-btn" data-action="shift-ai-week" data-delta="-7" aria-label="Tuần trước">‹</button>
                 <button type="button" class="mini-btn" data-action="shift-ai-week" data-delta="7" aria-label="Tuần sau">›</button>`
              : ''
          }
          ${
            report.hasData
              ? `<div class="ai-score-box">
                   <div class="ai-score-num">${report.score}</div>
                   <div class="ai-score-max">/100</div>
                 </div>`
              : `<span class="badge">Chờ dữ liệu</span>`
          }
        </div>
      </div>

      ${
        report.hasData
          ? `
            <div class="ai-metrics-grid cols-4">
              <div class="ai-metric">
                <div class="ai-metric-val">${st.completedDays}/7</div>
                <div class="ai-metric-lbl">Buổi hoàn thành</div>
              </div>
              <div class="ai-metric">
                <div class="ai-metric-val">${st.strengthDaysDone}/4 · ${st.fixedCardioDone}/2</div>
                <div class="ai-metric-lbl">Sức mạnh · Cardio T3/T5</div>
              </div>
              <div class="ai-metric">
                <div class="ai-metric-val">${st.totalStrengthReps}</div>
                <div class="ai-metric-lbl">Tổng reps (${st.totalSets} set)</div>
              </div>
              <div class="ai-metric">
                <div class="ai-metric-val">${st.avgWeight !== null ? `${st.avgWeight} kg` : esc(cardioSummary)}</div>
                <div class="ai-metric-lbl">${st.avgWeight !== null ? `TB cân · ${esc(cardioSummary)}` : 'Cardio cả tuần'}</div>
              </div>
            </div>

            ${
              report.highlights.length > 0
                ? `<div>
                     <div class="ai-section-title">Tổng kết nổi bật tuần qua</div>
                     <ul class="ai-list ai-list-good">${report.highlights.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
                   </div>`
                : ''
            }

            ${
              report.improvements.length > 0
                ? `<div>
                     <div class="ai-section-title">Điểm cần khắc phục</div>
                     <ul class="ai-list ai-list-warn">${report.improvements.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
                   </div>`
                : ''
            }

            ${
              report.nextWeekPlan.length > 0
                ? `<div>
                     <div class="ai-section-title">Định hướng tuần tới</div>
                     <ul class="ai-list">${report.nextWeekPlan.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
                   </div>`
                : ''
            }

            ${
              geminiText
                ? `<div>
                     <div class="ai-section-title">Tổng kết mở rộng từ Gemini AI</div>
                     <div class="ai-gemini-box">${esc(geminiText)}</div>
                   </div>`
                : ''
            }

            ${
              state.settings.geminiApiKey
                ? `<div>
                     <button type="button" class="btn btn-sm btn-secondary" data-action="run-gemini-weekly" data-date="${esc(refDateStr)}" ${isLoading ? 'disabled' : ''}>
                       ${isLoading ? 'Đang tổng hợp bằng Gemini...' : geminiText ? 'Phân tích lại tuần bằng Gemini AI' : 'Tổng kết tuần sâu bằng Gemini AI'}
                     </button>
                   </div>`
                : ''
            }
          `
          : `<div class="small-muted">Chưa có dữ liệu tập luyện nào trong tuần ${esc(report.weekRange)}. Hoàn thành các buổi trong tuần để AI tổng kết vào Chủ nhật.</div>`
      }
    </section>
  `;
}

function renderSessionMediaCard(dateStr, plan, workoutRec, dayStats) {
  const isDayDone = dayStats.status === 'done';
  const allDayMedia = getSessionMediaForDate(dateStr);
  const mediaSkipped = Boolean(workoutRec.mediaSkipped);

  let statusBadge = '';
  if (allDayMedia.length > 0) {
    statusBadge = `<span class="badge badge-green">Đã lưu ${allDayMedia.length}</span>`;
  } else if (mediaSkipped) {
    statusBadge = `<span class="badge badge-amber">Thiếu media</span>`;
  } else if (isDayDone) {
    statusBadge = `<span class="badge badge-accent">Chờ check-in</span>`;
  } else {
    statusBadge = `<span class="badge">${dayStats.handled}/${dayStats.total} bài</span>`;
  }

  const rowsHtml = SESSION_MEDIA_CATEGORIES.map((cat) => {
    const items = getSessionMediaForDate(dateStr, cat.id);
    return `
      <div class="list-row" style="padding:10px 0;">
        <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">
          <span class="cat-icon-box ${items.length > 0 ? 'has-media' : ''}">${getCatIconSvg(cat.icon)}</span>
          <div style="min-width:0;flex:1;">
            <div style="font-weight:800;font-size:13.5px;">${esc(cat.name)}</div>
            <div class="small-muted">${items.length > 0 ? `Đã lưu <strong>${items.length}</strong> mục hôm nay` : esc(cat.desc)}</div>
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-shrink:0;">
          ${
            items.length > 0
              ? `<button type="button" class="btn btn-sm btn-secondary" data-action="view-cat-media" data-cat="${esc(cat.id)}">Xem</button>`
              : ''
          }
          <button type="button" class="btn btn-sm ${isDayDone && items.length === 0 ? 'btn-primary' : 'btn-secondary'}" data-action="add-cat-media" data-cat="${esc(cat.id)}">
            ${ICONS.camera} ${items.length > 0 ? 'Thêm' : 'Up'}
          </button>
        </div>
      </div>
    `;
  }).join('');

  return `
    <section class="card" id="sessionMediaCard" style="border-left:3px solid ${isDayDone ? 'var(--green)' : 'var(--gold)'};">
      <div class="card-header" style="margin-bottom:6px;">
        <div>
          <h3 class="card-title">${ICONS.camera} Check-in cuối buổi</h3>
          <div class="small-muted">
            ${
              isDayDone
                ? 'Đã xong hết bài hôm nay — chọn mục tương ứng để chụp hoặc tải ảnh/video.'
                : 'Chỉ cần chụp 1 lần sau khi xong hết bài trong ngày (Tập Calis, Chạy bộ, Nhảy dây).'
            }
          </div>
        </div>
        ${statusBadge}
      </div>

      <div>${rowsHtml}</div>

      ${
        isDayDone && allDayMedia.length === 0 && !mediaSkipped
          ? `<div style="margin-top:8px;">
               <button type="button" class="btn btn-outline-amber btn-sm btn-full" data-action="skip-day-media">
                 Bỏ qua hôm nay (đánh dấu thiếu media)
               </button>
             </div>`
          : ''
      }
    </section>
  `;
}

function renderExerciseCard(dateStr, plan, workoutRec, ex) {
  const prevResult = findPreviousExerciseResult(ex.id, dateStr);
  const exState = getOrInitExerciseState(workoutRec, ex, prevResult);
  const meta = getExerciseRuntimeMeta(ex, exState);
  const activeChoice = meta.choice;
  const targetSets = meta.targetSets;
  const effectiveRestSec = meta.restSec;
  const techniqueText = meta.technique;

  const activeSets = exState.sets.slice(0, targetSets);
  const doneCount = activeSets.filter((s) => s.done).length;
  const isCompleted = !exState.painSkipped && doneCount >= targetSets && targetSets > 0;
  exState.completed = isCompleted;

  const totalJumpReps = meta.isRepsSum ? calcTotalReps(activeSets, targetSets) : 0;
  const totalRunMins = meta.isDurationSum ? calcTotalField(activeSets, targetSets, 'reps') : 0;
  const totalRunKm = meta.isDurationSum ? calcTotalField(activeSets, targetSets, 'km') : 0;

  const reachedMax = hasReachedMaxRepsAllSets(ex, exState);
  const overloadText =
    plan.phase.setRule === 'full_overload'
      ? 'Đạt reps tối đa mọi set — buổi tới tăng lực dây kháng lực hoặc thêm tải balo.'
      : 'Đạt reps tối đa mọi set — buổi tới tăng độ khó (lực dây / tải balo / hạ chậm).';

  // Badges trạng thái
  const statusBadges = [];
  if (ex.inputType === 'cardio_choice') {
    if (ex.isFixedCardio) {
      statusBadges.push(`<span class="badge badge-gold">Cố định T3 & T5</span>`);
    } else if (ex.isOptionalCardio) {
      statusBadges.push(`<span class="badge badge-blue">Cardio thêm</span>`);
    }
    if (meta.isSingleDuration) {
      statusBadges.push(`<span class="badge badge-accent">${targetSets > 1 ? `${targetSets} set · ` : ''}Phút &amp; Km</span>`);
    } else {
      statusBadges.push(`<span class="badge badge-accent">${targetSets} set · Đếm reps</span>`);
    }
  } else {
    const targetBadgeText =
      meta.canEditSets && targetSets !== ex.effectiveSets
        ? formatRepsTarget({ ...ex, effectiveSets: targetSets })
        : formatRepsTarget(ex);
    statusBadges.push(`<span class="badge badge-accent">${esc(targetBadgeText)}</span>`);
    if (ex.setsAdjusted) {
      statusBadges.push(`<span class="badge badge-gold">Giai đoạn: ${ex.baseSets}→${ex.effectiveSets} set</span>`);
    }
    if (targetSets > meta.minSets) {
      statusBadges.push(`<span class="badge badge-blue">+${targetSets - meta.minSets} set thêm</span>`);
    }
  }
  if (!meta.isSingleDuration && effectiveRestSec > 0) {
    statusBadges.push(`<span class="badge">${ICONS.timer} ${effectiveRestSec}s</span>`);
  }
  if (exState.painSkipped) {
    statusBadges.push(`<span class="badge badge-amber">Bỏ qua (Đau)</span>`);
  } else if (isCompleted) {
    statusBadges.push(`<span class="badge badge-green">Hoàn thành</span>`);
  }

  // Choice toggle cho Cardio Thứ 6
  const choiceHtml = ex.choices
    ? `
      <div class="segmented">
        ${ex.choices
          .map(
            (c) => `
            <button type="button" class="seg-btn ${activeChoice && activeChoice.id === c.id ? 'active' : ''}"
              data-action="choose-cardio" data-ex="${esc(ex.id)}" data-choice="${esc(c.id)}">
              ${esc(c.label)}<div style="font-size:10.5px;font-weight:500;opacity:0.8;">${esc(c.spec)}</div>
            </button>
          `
          )
          .join('')}
      </div>
    `
    : '';

  // Kết quả lần trước
  const prevHtml = prevResult
    ? `<div class="prev-result-box"><strong>Lần trước (${formatShortVN(prevResult.date)}):</strong> ${esc(prevResult.summary)}</div>`
    : `<div class="prev-result-box"><strong>Lần trước:</strong> Chưa có dữ liệu trước ngày này</div>`;

  // Phần thân checklist hoặc trạng thái Đau/khó chịu
  let bodyHtml = '';
  if (exState.painSkipped) {
    bodyHtml = `
      <div class="banner banner-warn">
        <div class="banner-body">
          <div class="banner-title">Đã bỏ qua an toàn (không tính là thất bại)</div>
          <div>${exState.painNote ? `Ghi chú: ${esc(exState.painNote)}` : 'Không có ghi chú thêm.'}</div>
        </div>
      </div>
    `;
  } else {
    const col1Label = meta.isSingleDuration && targetSets === 1 ? 'Xong' : 'Set';
    const col2Label = meta.isDurationSum
      ? 'Thời gian (phút)'
      : meta.isSingleDuration
        ? 'Thời gian (phút)'
        : meta.isRepsSum
          ? 'Số reps nhảy'
          : ex.perSide
            ? 'Reps/bên'
            : 'Reps';
    const col3Label = meta.isDurationSum
      ? 'Quãng đường (km)'
      : meta.isSingleDuration
        ? 'Ghi chú / Nhịp độ'
        : meta.isRepsSum
          ? 'Ghi chú / Loại dây'
          : 'Mức dây / Tải';

    const repPlaceholder = meta.isDurationSum
      ? 'VD: 44'
      : meta.isSingleDuration
        ? `${ex.minReps}–${ex.maxReps}`
        : meta.isRepsSum
          ? 'VD: 100'
          : ex.minReps === ex.maxReps
            ? String(ex.minReps)
            : `${ex.minReps}–${ex.maxReps}`;

    const loadPlaceholder = meta.isDurationSum
      ? 'VD: 6'
      : meta.isSingleDuration
        ? (ex.defaultLoad || 'Nhịp độ')
        : meta.isRepsSum
          ? 'VD: Dây thường / nhanh'
          : (ex.defaultLoad || 'Mức dây / balo');

    const jumpSummaryHtml = meta.isRepsSum
      ? `<div class="banner ${isCompleted ? 'banner-success' : 'banner-info'}" id="jumpTotalBox-${esc(ex.id)}" style="padding:8px 11px;">
           <div class="banner-body" style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
             <span style="font-weight:750;font-size:12.5px;">${isCompleted ? `Full ${targetSets}/${targetSets} set — Tổng reps nhảy dây` : `Tổng reps tạm tính (${doneCount}/${targetSets} set)`}</span>
             <strong id="jumpTotalVal-${esc(ex.id)}" style="font-size:16px;font-variant-numeric:tabular-nums;color:${isCompleted ? 'var(--green)' : 'var(--text-primary)'};">${totalJumpReps} reps</strong>
           </div>
         </div>
         <button type="button" class="btn btn-dark btn-sm btn-full" data-action="open-jump-camera" data-ex="${esc(ex.id)}">
           ${ICONS.camera} Đếm số lần nhảy dây bằng camera
         </button>`
      : meta.isDurationSum
        ? `<div class="banner ${isCompleted ? 'banner-success' : 'banner-info'}" id="runTotalBox-${esc(ex.id)}" style="padding:8px 11px;">
             <div class="banner-body" style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
               <span style="font-weight:750;font-size:12.5px;">${isCompleted ? 'Tổng kết chạy bộ' : 'Chỉ số chạy bộ'}</span>
               <strong id="runTotalVal-${esc(ex.id)}" style="font-size:14px;font-variant-numeric:tabular-nums;color:${isCompleted ? 'var(--green)' : 'var(--text-primary)'};">${esc(formatRunSummaryText(totalRunMins, totalRunKm))}</strong>
             </div>
           </div>`
        : '';

    const gridClass = meta.isDurationSum ? ' run-grid' : '';

    bodyHtml = `
      ${reachedMax ? `<div class="overload-hint">${overloadText}</div>` : ''}
      ${jumpSummaryHtml}
      <div class="sets-list">
        <div class="sets-header${gridClass}">
          <span>${col1Label}</span>
          <span>${col2Label}</span>
          <span>${col3Label}</span>
        </div>
        ${activeSets
          .map(
            (s, idx) => `
            <div class="set-row${gridClass} ${s.done ? 'done-row' : ''}">
              <button type="button" class="set-check-btn ${s.done ? 'checked' : ''}"
                data-action="toggle-set" data-ex="${esc(ex.id)}" data-set="${idx}"
                aria-label="Hoàn thành set ${idx + 1}">
                ${s.done ? '✓' : meta.isSingleDuration && targetSets === 1 ? '•' : idx + 1}
              </button>
              <input type="text" inputmode="decimal" class="field-input"
                data-field="reps" data-ex="${esc(ex.id)}" data-set="${idx}"
                placeholder="${esc(repPlaceholder)}"
                value="${esc(s.reps)}" aria-label="${esc(col2Label)} set ${idx + 1}" />
              ${
                meta.isDurationSum
                  ? `<input type="text" inputmode="decimal" class="field-input"
                      data-field="km" data-ex="${esc(ex.id)}" data-set="${idx}"
                      placeholder="${esc(loadPlaceholder)}"
                      value="${esc(s.km ?? '')}" aria-label="Quãng đường km set ${idx + 1}" />`
                  : `<input type="text" class="field-input"
                      data-field="load" data-ex="${esc(ex.id)}" data-set="${idx}"
                      placeholder="${esc(loadPlaceholder)}"
                      value="${esc(s.load)}" aria-label="${esc(col3Label)} set ${idx + 1}" />`
              }
            </div>
          `
          )
          .join('')}
      </div>
    `;
  }

  const illustrationHtml = renderExerciseIllustration(ex.id, activeChoice ? activeChoice.id : null);

  return `
    <article class="card exercise-card ${isCompleted ? 'is-completed' : ''} ${exState.painSkipped ? 'is-pain-skipped' : ''}" data-exercise-id="${esc(ex.id)}">
      <div class="ex-top">
        <div>
          <h3 class="ex-name">${esc(ex.name)}</h3>
          <div class="ex-badges">${statusBadges.join('')}</div>
        </div>
        ${
          ex.isOptionalCardio
            ? `<button type="button" class="mini-btn" data-action="remove-extra-cardio" title="Bỏ phần cardio bổ sung hôm nay">Bỏ cardio</button>`
            : ''
        }
      </div>

      ${choiceHtml}

      <details class="technique-details">
        <summary>Hướng dẫn kỹ thuật & hình minh họa</summary>
        ${illustrationHtml}
        <p class="technique-text">${esc(techniqueText)}</p>
      </details>

      ${prevHtml}
      ${bodyHtml}

      <div class="ex-footer">
        <div class="ex-footer-group">
          ${
            !exState.painSkipped && meta.canEditSets
              ? `<button type="button" class="btn btn-sm btn-secondary" data-action="remove-set" data-ex="${esc(ex.id)}" ${targetSets <= meta.minSets ? `disabled style="opacity:0.42;" title="Tối thiểu ${meta.minSets} set theo giai đoạn"` : ''}>− Bớt set</button>
                 <button type="button" class="btn btn-sm btn-secondary" data-action="add-set" data-ex="${esc(ex.id)}">+ Thêm set</button>`
              : `<div class="small-muted">${exState.painSkipped ? 'Không tính thất bại' : isCompleted ? 'Đã xong' : 'Chưa tích'}</div>`
          }
        </div>
        <div class="ex-footer-group">
          ${
            exState.painSkipped
              ? `<button type="button" class="btn btn-sm btn-secondary" data-action="undo-pain" data-ex="${esc(ex.id)}">Tập lại</button>`
              : `<button type="button" class="btn btn-sm btn-outline-amber" data-action="mark-pain" data-ex="${esc(ex.id)}">Đau / khó chịu</button>`
          }
        </div>
      </div>
    </article>
  `;
}

function bindTodayEvents(container, dateStr, plan, activeExercises) {
  const workoutRec = getOrInitWorkoutRecord(dateStr, plan);
  const findEx = (exId) => activeExercises.find((e) => e.id === exId);

  // Quick daily weight save
  const btnWeight = container.querySelector('#btnSaveQuickWeight');
  const inputWeight = container.querySelector('#inputQuickWeight');
  if (btnWeight && inputWeight) {
    btnWeight.addEventListener('click', async () => {
      const val = parseNumericVal(inputWeight.value);
      if (!Number.isFinite(val) || val < 20 || val > 250) {
        showToast('Vui lòng nhập cân nặng hợp lệ (20–250 kg).', 'warn');
        return;
      }
      await saveWeight(state.today, val);
      state.weightsByDate.set(state.today, { date: state.today, weightKg: val, updatedAt: Date.now() });
      showToast(`Đã lưu cân nặng hôm nay: ${val} kg`, 'success');
      renderTodayView();
    });
  }

  // Text/number inputs inside set rows (không re-render để giữ bàn phím di động mượt mà)
  container.querySelectorAll('input[data-field]').forEach((inp) => {
    inp.addEventListener('input', () => {
      const exId = inp.dataset.ex;
      const setIdx = Number(inp.dataset.set);
      const field = inp.dataset.field;
      const ex = findEx(exId);
      const exState = workoutRec.exercises[exId];
      if (!ex || !exState || !exState.sets[setIdx]) return;
      exState.sets[setIdx][field] = inp.value;

      // Cập nhật trực tiếp tổng reps nhảy dây / tổng phút & km & pace chạy ngay khi đang gõ
      if (field === 'reps' || field === 'km') {
        const meta = getExerciseRuntimeMeta(ex, exState);
        if (meta.isRepsSum && field === 'reps') {
          const totalEl = container.querySelector(`#jumpTotalVal-${exId}`);
          if (totalEl) {
            totalEl.textContent = `${calcTotalReps(exState.sets, meta.targetSets)} reps`;
          }
        } else if (meta.isDurationSum) {
          const runEl = container.querySelector(`#runTotalVal-${exId}`);
          if (runEl) {
            const mins = calcTotalField(exState.sets, meta.targetSets, 'reps');
            const km = calcTotalField(exState.sets, meta.targetSets, 'km');
            runEl.textContent = formatRunSummaryText(mins, km);
          }
        }
      }
      scheduleSaveWorkout(dateStr);
    });

    inp.addEventListener('change', () => {
      const exId = inp.dataset.ex;
      const ex = findEx(exId);
      const exState = workoutRec.exercises[exId];
      if (!ex || !exState) return;
      const meta = getExerciseRuntimeMeta(ex, exState);
      // Cập nhật lại AI Coach nếu set đã tick và vừa sửa xong phút/km/reps
      if (hasReachedMaxRepsAllSets(ex, exState) || (meta.isDurationSum && exState.sets.some((s) => s.done))) {
        renderTodayView();
      }
    });
  });

  // Delegated clicks inside Today view (gán .onclick để không bị chồng listener khi re-render)
  container.onclick = async (ev) => {
    const btn = ev.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'go-tab') {
      state.activeTab = btn.dataset.tab;
      renderActiveView();
      return;
    }

    if (action === 'export-zip') {
      await handleExportZip();
      return;
    }

    if (action === 'open-assessment') {
      openAssessmentModal(btn.dataset.date || state.today);
      return;
    }

    if (action === 'select-date') {
      state.selectedDate = btn.dataset.date;
      renderTodayView();
      return;
    }

    if (action === 'shift-week') {
      const delta = Number(btn.dataset.delta);
      state.selectedDate = addDays(state.selectedDate, delta);
      renderTodayView();
      return;
    }

    if (action === 'start-warmup') {
      timer.start(WARMUP_ROUTINE.durationSec, 'Khởi động 5 phút', 'warmup');
      return;
    }

    if (action === 'toggle-warmup') {
      workoutRec.warmupDone = !workoutRec.warmupDone;
      await saveWorkoutNow(dateStr);
      if (workoutRec.warmupDone) showToast('Đã xong khởi động 5 phút!', 'success', 2000);
      renderTodayView();
      return;
    }

    if (action === 'open-jump-camera') {
      const exId = btn.dataset.ex;
      const ex = findEx(exId);
      const exState = workoutRec.exercises[exId];
      if (!ex || !exState) return;
      try {
        const { openJumpCameraCounter } = await import('./jump-camera.js');
        openJumpCameraCounter({
          onToast: showToast,
          onApplyReps: async (countedReps, info) => {
            const wasDayDone = getDayCompletionStats(dateStr).status === 'done';
            const meta = getExerciseRuntimeMeta(ex, exState);
            let targetIdx = exState.sets.slice(0, meta.targetSets).findIndex((s) => !s.done);
            if (targetIdx === -1) {
              // Nếu tất cả set đã tick, tự thêm 1 set mới để ghi lượt vừa đếm
              exState.customSetCount = meta.targetSets + 1;
              exState.sets.push({ done: false, reps: '', load: 'Nhảy dây (Camera)' });
              targetIdx = exState.sets.length - 1;
            }
            exState.sets[targetIdx].reps = String(countedReps);
            exState.sets[targetIdx].done = true;
            exState.sets[targetIdx].completedAt = Date.now();
            if (!exState.sets[targetIdx].load || exState.sets[targetIdx].load === 'Nhảy dây') {
              exState.sets[targetIdx].load = `Camera · ${info.rpm || 0} l/p`;
            }

            const nextMeta = getExerciseRuntimeMeta(ex, exState);
            const doneCount = exState.sets.slice(0, nextMeta.targetSets).filter((s) => s.done).length;
            exState.completed = doneCount >= nextMeta.targetSets && nextMeta.targetSets > 0;
            exState.completedAt = exState.completed ? Date.now() : null;

            await saveWorkoutNow(dateStr);
            showToast(`Đã điền ${countedReps} reps vào Set ${targetIdx + 1} Nhảy dây.`, 'success');
            renderTodayView();

            const isNowDayDone = getDayCompletionStats(dateStr).status === 'done';
            if (!wasDayDone && isNowDayDone) {
              const existingDayMedia = getSessionMediaForDate(dateStr);
              if (existingDayMedia.length === 0 && !workoutRec.mediaSkipped) {
                openEndOfSessionMediaModal(dateStr, plan, 'session-jump-rope');
              }
            }
          },
        });
      } catch (err) {
        console.error(err);
        showToast('Không thể mở trình đếm camera. Hãy tải lại trang và thử lại.', 'error');
      }
      return;
    }

    if (action === 'add-extra-cardio') {
      if (plan.hasFixedCardio) return;
      workoutRec.extraCardioAdded = true;
      await saveWorkoutNow(dateStr);
      showToast('Đã thêm Cardio (Nhảy dây / Chạy bộ) cho hôm nay.', 'success', 2400);
      renderTodayView();
      return;
    }

    if (action === 'remove-extra-cardio') {
      if (plan.hasFixedCardio) return;
      const es = workoutRec.exercises && workoutRec.exercises['cardio-interval'];
      const hasAnyProgress = es && (es.sets || []).some((s) => s.done || s.reps);
      if (hasAnyProgress && !confirm('Bỏ bài Cardio bổ sung của hôm nay?')) return;
      workoutRec.extraCardioAdded = false;
      if (workoutRec.exercises) delete workoutRec.exercises['cardio-interval'];
      await saveWorkoutNow(dateStr);
      showToast('Đã bỏ Cardio bổ sung hôm nay.', 'info', 2200);
      renderTodayView();
      return;
    }

    if (action === 'run-gemini-daily') {
      await handleRunGeminiDaily(btn.dataset.date || dateStr);
      return;
    }

    if (action === 'run-gemini-weekly') {
      await handleRunGeminiWeekly(btn.dataset.date || dateStr);
      return;
    }

    if (action === 'choose-cardio') {
      const exId = btn.dataset.ex;
      const choiceId = btn.dataset.choice;
      const ex = findEx(exId);
      const exState = workoutRec.exercises[exId];
      if (!ex || !exState || exState.cardioChoice === choiceId) return;

      if (!exState.choiceCache) exState.choiceCache = {};
      // Lưu tạm dữ liệu của lựa chọn cũ để đổi qua lại không bị mất số đã nhập
      if (exState.cardioChoice) {
        exState.choiceCache[exState.cardioChoice] = {
          sets: exState.sets.map((s) => ({ ...s })),
          customSetCount: exState.customSetCount,
        };
      }

      exState.cardioChoice = choiceId;
      const choiceObj = ex.choices.find((c) => c.id === choiceId);
      const cached = exState.choiceCache[choiceId];

      if (cached && Array.isArray(cached.sets) && cached.sets.length > 0) {
        exState.sets = cached.sets.map((s) => ({ ...s }));
        exState.customSetCount = cached.customSetCount ?? null;
      } else {
        const defaultCount = choiceObj?.defaultSets || 2;
        const defaultLoad = choiceObj?.defaultLoad || '';
        exState.customSetCount = choiceObj?.mode === 'single_duration' ? null : defaultCount;
        exState.sets = Array.from({ length: defaultCount }, () => ({
          done: false,
          reps: '',
          load: defaultLoad,
        }));
      }

      const meta = getExerciseRuntimeMeta(ex, exState);
      const doneCount = exState.sets.slice(0, meta.targetSets).filter((s) => s.done).length;
      exState.completed = doneCount >= meta.targetSets && meta.targetSets > 0;

      await saveWorkoutNow(dateStr);
      renderTodayView();
      return;
    }

    if (action === 'add-set') {
      const exId = btn.dataset.ex;
      const ex = findEx(exId);
      const exState = workoutRec.exercises[exId];
      if (!ex || !exState) return;
      const meta = getExerciseRuntimeMeta(ex, exState);
      if (!meta.canEditSets) return;

      const nextCount = meta.targetSets + 1;
      const lastLoad =
        (exState.sets[exState.sets.length - 1] && exState.sets[exState.sets.length - 1].load) ||
        meta.defaultLoad ||
        '';
      exState.customSetCount = nextCount;
      exState.sets.push({ done: false, reps: '', load: lastLoad });
      exState.completed = false;
      exState.completedAt = null;
      await saveWorkoutNow(dateStr);
      renderTodayView();
      return;
    }

    if (action === 'remove-set') {
      const exId = btn.dataset.ex;
      const ex = findEx(exId);
      const exState = workoutRec.exercises[exId];
      if (!ex || !exState) return;
      const meta = getExerciseRuntimeMeta(ex, exState);
      if (!meta.canEditSets || meta.targetSets <= meta.minSets) return;

      const nextCount = Math.max(meta.minSets, meta.targetSets - 1);
      exState.customSetCount = nextCount === meta.minSets ? null : nextCount;
      exState.sets = exState.sets.slice(0, nextCount);
      const doneCount = exState.sets.filter((s) => s.done).length;
      exState.completed = doneCount >= nextCount && nextCount > 0;
      await saveWorkoutNow(dateStr);
      renderTodayView();
      return;
    }

    if (action === 'toggle-set') {
      const exId = btn.dataset.ex;
      const setIdx = Number(btn.dataset.set);
      const ex = findEx(exId);
      const exState = workoutRec.exercises[exId];
      if (!ex || !exState || !exState.sets[setIdx]) return;

      const meta = getExerciseRuntimeMeta(ex, exState);
      const wasDayDone = getDayCompletionStats(dateStr).status === 'done';
      const nowDone = !exState.sets[setIdx].done;
      exState.sets[setIdx].done = nowDone;
      exState.sets[setIdx].completedAt = nowDone ? Date.now() : null;

      // Tự điền mức tải mặc định nếu đang trống để lịch sử rõ ràng
      if (nowDone && !exState.sets[setIdx].load && meta.defaultLoad) {
        exState.sets[setIdx].load = meta.defaultLoad;
      }

      const doneCount = exState.sets.slice(0, meta.targetSets).filter((s) => s.done).length;
      const isNowCompleted = doneCount >= meta.targetSets && meta.targetSets > 0;
      exState.completed = isNowCompleted;
      exState.completedAt = isNowCompleted ? Date.now() : null;

      await saveWorkoutNow(dateStr);

      const isNowDayDone = getDayCompletionStats(dateStr).status === 'done';

      // Tự đếm giờ nghỉ sau mỗi set vừa tick xong (trừ bài thời gian đơn / Chạy bộ / khi xong cả buổi)
      if (nowDone && !meta.isSingleDuration && meta.restSec > 0 && !isNowDayDone) {
        timer.start(meta.restSec, `${ex.name} (Set ${setIdx + 1}/${meta.targetSets})`, 'rest');
      } else if (isNowDayDone) {
        timer.stop(true);
      }

      renderTodayView();

      // Chỉ bật cửa sổ chụp ảnh / quay video KHI ĐÃ HOÀN THÀNH HẾT TẤT CẢ BÀI & SET CỦA NGÀY
      if (nowDone && !wasDayDone && isNowDayDone) {
        const existingDayMedia = getSessionMediaForDate(dateStr);
        if (existingDayMedia.length === 0 && !workoutRec.mediaSkipped) {
          const defaultCat = getDefaultMediaCategoryForDay(plan, workoutRec);
          openEndOfSessionMediaModal(dateStr, plan, defaultCat);
        } else {
          showToast('Đã hoàn thành toàn bộ buổi tập hôm nay.', 'success', 3800);
        }
      }
      return;
    }

    if (action === 'add-cat-media') {
      openEndOfSessionMediaModal(dateStr, plan, btn.dataset.cat);
      return;
    }

    if (action === 'view-cat-media') {
      const items = getSessionMediaForDate(dateStr, btn.dataset.cat);
      if (items.length > 0) {
        openMediaLightbox(items[0].id);
      }
      return;
    }

    if (action === 'skip-day-media') {
      workoutRec.mediaSkipped = true;
      await saveWorkoutNow(dateStr);
      showToast('Đã đánh dấu thiếu media buổi tập hôm nay. Bạn có thể bổ sung sau.', 'warn');
      renderTodayView();
      return;
    }

    if (action === 'mark-pain') {
      const exId = btn.dataset.ex;
      const ex = findEx(exId);
      if (ex) openPainSkipModal(dateStr, ex);
      return;
    }

    if (action === 'undo-pain') {
      const exId = btn.dataset.ex;
      const exState = workoutRec.exercises[exId];
      if (exState) {
        exState.painSkipped = false;
        exState.painNote = '';
        await saveWorkoutNow(dateStr);
        showToast('Đã khôi phục bài tập vào checklist.', 'info');
        renderTodayView();
      }
      return;
    }
  };
}

// ============================================================================
// Modals: Pain Skip & Post-Exercise Media Capture
// ============================================================================
function openModal(html) {
  modalUrlPool.revokeAll();
  const backdrop = document.getElementById('modalBackdrop');
  const sheet = document.getElementById('modalSheet');
  sheet.innerHTML = html;
  backdrop.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeModal() {
  modalUrlPool.revokeAll();
  const backdrop = document.getElementById('modalBackdrop');
  const sheet = document.getElementById('modalSheet');
  backdrop.classList.add('hidden');
  sheet.innerHTML = '';
  document.body.style.overflow = '';
}

function openPainSkipModal(dateStr, exercise) {
  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">Báo đau / khó chịu</h3>
      <button type="button" class="modal-close-btn" id="btnCloseModal">✕</button>
    </div>
    <p class="muted" style="margin:0;">
      Bỏ qua bài <strong>${esc(exercise.name)}</strong> hôm nay. Không tính là thất bại — dừng sớm để giữ khớp an toàn.
    </p>
    <div class="form-field">
      <label class="form-label" for="inputPainNote">Ghi chú vị trí đau / cảm giác (tùy chọn)</label>
      <textarea id="inputPainNote" class="field-textarea" placeholder="Ví dụ: Hơi cấn khớp vai phải ở nhịp hạ, mỏi cổ tay..."></textarea>
    </div>
    <div style="display:flex;gap:8px;justify-content:flex-end;">
      <button type="button" class="btn btn-secondary" id="btnCancelPain">Hủy</button>
      <button type="button" class="btn btn-primary" id="btnConfirmPain">Bỏ qua bài này</button>
    </div>
  `);

  document.getElementById('btnCloseModal').onclick = closeModal;
  document.getElementById('btnCancelPain').onclick = closeModal;
  document.getElementById('btnConfirmPain').onclick = async () => {
    const note = document.getElementById('inputPainNote').value.trim();
    const plan = getWorkoutPlanForDate(dateStr);
    const rec = getOrInitWorkoutRecord(dateStr, plan);
    const wasDayDone = getDayCompletionStats(dateStr).status === 'done';
    const exState = getOrInitExerciseState(rec, exercise, null);
    exState.painSkipped = true;
    exState.painNote = note;
    exState.completed = false;
    await saveWorkoutNow(dateStr);
    const isNowDayDone = getDayCompletionStats(dateStr).status === 'done';
    closeModal();
    showToast(`Đã bỏ qua an toàn: ${exercise.name}`, 'warn');
    renderTodayView();

    if (!wasDayDone && isNowDayDone) {
      const existingDayMedia = getSessionMediaForDate(dateStr);
      if (existingDayMedia.length === 0 && !rec.mediaSkipped) {
        openEndOfSessionMediaModal(dateStr, plan, getDefaultMediaCategoryForDay(plan, rec));
      }
    }
  };
}

function openEndOfSessionMediaModal(dateStr, plan, initialCategoryId = 'session-calis') {
  let selectedCatId = SESSION_MEDIA_CATEGORIES.some((c) => c.id === initialCategoryId)
    ? initialCategoryId
    : SESSION_MEDIA_CATEGORIES[0].id;

  const dayStats = getDayCompletionStats(dateStr);
  const metaSummary = `${plan.dayCode} – ${plan.title} · ${dayStats.handled}/${dayStats.total} bài`;

  const syncPendingContext = () => {
    const cat = SESSION_MEDIA_CATEGORIES.find((c) => c.id === selectedCatId) || SESSION_MEDIA_CATEGORIES[0];
    state.pendingMediaContext = {
      dateStr,
      exerciseId: cat.id,
      exerciseName: cat.name,
      metaSummary,
    };
  };

  syncPendingContext();

  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">Check-in cuối buổi · ${formatShortVN(dateStr)}</h3>
      <button type="button" class="modal-close-btn" id="btnCloseModal">✕</button>
    </div>
    <p class="muted" style="margin:0;">
      Chọn mục cần lưu ảnh hoặc video kiểm tra (ảnh tự nén, <strong>khuyên video dưới ${APP_CONFIG.videoMaxRecommendedSec} giây</strong>):
    </p>
    <div class="segmented" id="mediaCatSelector">
      ${SESSION_MEDIA_CATEGORIES.map(
        (cat) => `
          <button type="button" class="seg-btn seg-btn-inline ${cat.id === selectedCatId ? 'active' : ''}" data-pick-cat="${esc(cat.id)}">
            ${getCatIconSvg(cat.icon)} <span>${esc(cat.name)}</span>
          </button>
        `
      ).join('')}
    </div>
    <div style="display:flex;flex-direction:column;gap:8px;">
      <button type="button" class="btn btn-primary btn-full" id="btnCapturePhoto">${ICONS.camera} Chụp ảnh ngay</button>
      <button type="button" class="btn btn-dark btn-full" id="btnCaptureVideo">${ICONS.video} Quay video (&lt; 15 giây)</button>
      <button type="button" class="btn btn-secondary btn-full" id="btnPickGallery">${ICONS.image} Chọn ảnh / video từ máy</button>
      <button type="button" class="btn btn-outline-amber btn-full" id="btnSkipMedia">Bỏ qua hôm nay (đánh dấu thiếu media)</button>
    </div>
    <div class="small-muted" style="text-align:center;">
      Dung lượng đang dùng: <strong>${formatBytes(state.storageStats ? state.storageStats.mediaBytes : 0)}</strong>
    </div>
  `);

  document.getElementById('btnCloseModal').onclick = closeModal;
  document.querySelectorAll('#mediaCatSelector [data-pick-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedCatId = btn.dataset.pickCat;
      document.querySelectorAll('#mediaCatSelector [data-pick-cat]').forEach((b) => {
        b.classList.toggle('active', b.dataset.pickCat === selectedCatId);
      });
      syncPendingContext();
    });
  });

  document.getElementById('btnCapturePhoto').onclick = () => document.getElementById('inputCameraPhoto').click();
  document.getElementById('btnCaptureVideo').onclick = () => document.getElementById('inputCameraVideo').click();
  document.getElementById('btnPickGallery').onclick = () => document.getElementById('inputPickMedia').click();

  document.getElementById('btnSkipMedia').onclick = async () => {
    const rec = getOrInitWorkoutRecord(dateStr, plan);
    rec.mediaSkipped = true;
    await saveWorkoutNow(dateStr);
    closeModal();
    showToast('Đã đánh dấu thiếu media buổi tập hôm nay. Bạn có thể bổ sung ở cuối trang.', 'warn');
    renderTodayView();
  };
}

async function handleWorkoutMediaFileSelected(file) {
  if (!file || !state.pendingMediaContext) return;
  const ctx = state.pendingMediaContext;
  const isVideo = file.type.startsWith('video/');

  showToast(isVideo ? 'Đang xử lý video...' : 'Đang nén và lưu ảnh...', 'info', 2500);

  try {
    let record;
    if (isVideo) {
      const processed = await processVideoFile(file);
      record = {
        id: generateMediaId(),
        date: ctx.dateStr,
        exerciseId: ctx.exerciseId,
        exerciseName: ctx.exerciseName,
        kind: 'workout',
        mediaType: 'video',
        mimeType: processed.mimeType,
        size: processed.size,
        durationSec: processed.durationSec,
        blob: processed.blob,
        thumbBlob: processed.thumbBlob,
        metaSummary: ctx.metaSummary,
        createdAt: Date.now(),
      };
      if (processed.overLimit) {
        showToast(
          `Video dài ${Math.round(processed.durationSec)}s (> ${APP_CONFIG.videoMaxRecommendedSec}s khuyên dùng). Đã lưu (${formatBytes(processed.size)}).`,
          'warn',
          5000
        );
      } else {
        showToast(`Đã lưu video (${formatBytes(processed.size)})!`, 'success');
      }
    } else {
      const compressed = await compressImageFile(file);
      record = {
        id: generateMediaId(),
        date: ctx.dateStr,
        exerciseId: ctx.exerciseId,
        exerciseName: ctx.exerciseName,
        kind: 'workout',
        mediaType: 'image',
        mimeType: compressed.mimeType,
        size: compressed.size,
        durationSec: null,
        blob: compressed.blob,
        thumbBlob: null,
        metaSummary: ctx.metaSummary,
        createdAt: Date.now(),
      };
      const savedPct =
        compressed.originalSize > compressed.size
          ? Math.round((1 - compressed.size / compressed.originalSize) * 100)
          : 0;
      showToast(
        `Đã lưu ảnh nén (${formatBytes(compressed.size)}${savedPct > 0 ? `, giảm ${savedPct}%` : ''})!`,
        'success'
      );
    }

    await saveMedia(record);
    state.mediaList.unshift(record);
    state.mediaById.set(record.id, record);

    // Gỡ cờ thiếu media trên buổi tập của ngày đó
    const wRec = state.workoutsByDate.get(ctx.dateStr);
    if (wRec) {
      wRec.mediaSkipped = false;
      if (wRec.exercises && wRec.exercises[ctx.exerciseId]) {
        wRec.exercises[ctx.exerciseId].mediaSkipped = false;
      }
      await saveWorkoutNow(ctx.dateStr);
    }

    await refreshStorageStats();
    closeModal();
    renderActiveView();
  } catch (err) {
    console.error(err);
    showToast('Không thể lưu ảnh/video. Vui lòng thử lại.', 'error');
  }
}

// ============================================================================
// TAB 2: THƯ VIỆN ẢNH & VIDEO
// ============================================================================
function renderMediaView() {
  const container = document.getElementById('view-media');
  const stats = state.storageStats || { mediaBytes: 0, imageCount: 0, videoCount: 0, persisted: false };

  const uniqueDates = Array.from(new Set(state.mediaList.map((m) => m.date))).sort().reverse();
  const sessionCatIds = new Set(SESSION_MEDIA_CATEGORIES.map((c) => c.id));
  const legacyExercises = getAllUniqueExercises().filter(
    (e) => !sessionCatIds.has(e.id) && state.mediaList.some((m) => m.exerciseId === e.id)
  );

  // Áp dụng bộ lọc
  const filtered = state.mediaList.filter((item) => {
    if (state.mediaFilters.date !== 'all' && item.date !== state.mediaFilters.date) return false;
    if (state.mediaFilters.exerciseId === 'assessment') {
      if (item.kind !== 'assessment_front' && item.kind !== 'assessment_side') return false;
    } else if (state.mediaFilters.exerciseId !== 'all' && item.exerciseId !== state.mediaFilters.exerciseId) {
      return false;
    }
    if (state.mediaFilters.type !== 'all' && item.mediaType !== state.mediaFilters.type) return false;
    return true;
  });

  const quotaText =
    stats.quota && stats.usage !== null
      ? `Trình duyệt: ${formatBytes(stats.usage)} / ${formatBytes(stats.quota)}`
      : 'Lưu cục bộ trong IndexedDB';

  const compareBarHtml = state.compareMode
    ? `
      <div class="banner banner-accent">
        <div class="banner-body">
          <div class="banner-title">Chế độ so sánh 2 mục</div>
          <div>Chọn 2 ảnh hoặc video bên dưới (${state.compareSelectedIds.length}/2).</div>
        </div>
        <div style="display:flex;gap:6px;">
          <button type="button" class="btn btn-sm btn-primary" id="btnLaunchCompare" ${state.compareSelectedIds.length !== 2 ? 'disabled style="opacity:0.5;"' : ''}>
            So sánh (${state.compareSelectedIds.length}/2)
          </button>
          <button type="button" class="btn btn-sm btn-secondary" id="btnExitCompare">Hủy</button>
        </div>
      </div>
    `
    : '';

  const tilesHtml =
    filtered.length === 0
      ? `<div class="card empty-state">
           Chưa có ảnh hoặc video nào khớp bộ lọc.
         </div>`
      : `<div class="media-grid">
          ${filtered
            .map((item) => {
              const selIdx = state.compareSelectedIds.indexOf(item.id);
              const isSelected = selIdx !== -1;
              let thumbHtml = '';
              if (item.mediaType === 'image') {
                const url = viewUrlPool.create(item.blob);
                thumbHtml = `<img src="${url}" alt="${esc(item.exerciseName)}" loading="lazy" />`;
              } else if (item.thumbBlob) {
                const url = viewUrlPool.create(item.thumbBlob);
                thumbHtml = `<img src="${url}" alt="${esc(item.exerciseName)}" loading="lazy" />`;
              } else {
                thumbHtml = `<div class="media-video-placeholder">${ICONS.video}</div>`;
              }

              const badgeText =
                item.mediaType === 'video'
                  ? `VIDEO${item.durationSec ? ` · ${Math.round(item.durationSec)}s` : ''}`
                  : 'ẢNH';

              return `
                <button type="button" class="media-tile ${isSelected ? 'selected-compare' : ''}" data-media-id="${esc(item.id)}">
                  ${thumbHtml}
                  ${isSelected ? `<span class="media-select-num">${selIdx + 1}</span>` : ''}
                  <span class="media-tile-badge">${badgeText}</span>
                  <div class="media-tile-caption">
                    <div class="media-tile-title">${esc(item.exerciseName)}</div>
                    <div class="media-tile-date">${formatDateVN(item.date)} · ${formatBytes(item.size)}</div>
                  </div>
                </button>
              `;
            })
            .join('')}
        </div>`;

  container.innerHTML = `
    <div class="card">
      <div class="card-header" style="margin-bottom:6px;">
        <h2 class="card-title">${ICONS.image} Thư viện</h2>
        <button type="button" class="btn btn-sm ${state.compareMode ? 'btn-primary' : 'btn-secondary'}" id="btnToggleCompareMode">
          ${ICONS.compare} ${state.compareMode ? 'Đang chọn' : 'So sánh 2 mục'}
        </button>
      </div>
      <div class="muted">
        Đã lưu <strong>${formatBytes(stats.mediaBytes)}</strong> (${stats.imageCount} ảnh · ${stats.videoCount} video)
      </div>
      <div class="small-muted" style="margin-top:3px;">
        ${esc(quotaText)} · Bộ nhớ bền vững: <strong>${stats.persisted ? 'Đã bật' : 'Mặc định'}</strong>
      </div>
    </div>

    ${compareBarHtml}

    <div class="card" style="display:flex;flex-direction:column;gap:8px;">
      <div class="filter-grid">
        <select class="field-select" id="filterMediaDate" aria-label="Lọc theo ngày">
          <option value="all">Tất cả các ngày</option>
          ${uniqueDates
            .map((d) => `<option value="${d}" ${state.mediaFilters.date === d ? 'selected' : ''}>${formatDateVN(d)}</option>`)
            .join('')}
        </select>
        <select class="field-select" id="filterMediaExercise" aria-label="Lọc theo phân loại">
          <option value="all">Tất cả phân loại</option>
          ${SESSION_MEDIA_CATEGORIES.map(
            (cat) => `<option value="${esc(cat.id)}" ${state.mediaFilters.exerciseId === cat.id ? 'selected' : ''}>${esc(cat.name)}</option>`
          ).join('')}
          <option value="assessment" ${state.mediaFilters.exerciseId === 'assessment' ? 'selected' : ''}>Ảnh đánh giá tuần</option>
          ${legacyExercises
            .map((e) => `<option value="${esc(e.id)}" ${state.mediaFilters.exerciseId === e.id ? 'selected' : ''}>${esc(e.name)}</option>`)
            .join('')}
        </select>
      </div>
      <div class="segmented">
        <button type="button" class="seg-btn ${state.mediaFilters.type === 'all' ? 'active' : ''}" data-mtype="all">Tất cả</button>
        <button type="button" class="seg-btn ${state.mediaFilters.type === 'image' ? 'active' : ''}" data-mtype="image">Ảnh</button>
        <button type="button" class="seg-btn ${state.mediaFilters.type === 'video' ? 'active' : ''}" data-mtype="video">Video</button>
      </div>
    </div>

    ${tilesHtml}
  `;

  // Bind events
  container.querySelector('#btnToggleCompareMode').addEventListener('click', () => {
    state.compareMode = !state.compareMode;
    state.compareSelectedIds = [];
    renderMediaView();
  });

  const btnExitCompare = container.querySelector('#btnExitCompare');
  if (btnExitCompare) {
    btnExitCompare.addEventListener('click', () => {
      state.compareMode = false;
      state.compareSelectedIds = [];
      renderMediaView();
    });
  }

  const btnLaunchCompare = container.querySelector('#btnLaunchCompare');
  if (btnLaunchCompare) {
    btnLaunchCompare.addEventListener('click', () => {
      if (state.compareSelectedIds.length === 2) {
        openMediaCompareModal(state.compareSelectedIds[0], state.compareSelectedIds[1]);
      }
    });
  }

  container.querySelector('#filterMediaDate').addEventListener('change', (e) => {
    state.mediaFilters.date = e.target.value;
    renderMediaView();
  });

  container.querySelector('#filterMediaExercise').addEventListener('change', (e) => {
    state.mediaFilters.exerciseId = e.target.value;
    renderMediaView();
  });

  container.querySelectorAll('[data-mtype]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mediaFilters.type = btn.dataset.mtype;
      renderMediaView();
    });
  });

  container.querySelectorAll('.media-tile').forEach((tile) => {
    tile.addEventListener('click', () => {
      const id = tile.dataset.mediaId;
      if (state.compareMode) {
        const idx = state.compareSelectedIds.indexOf(id);
        if (idx !== -1) {
          state.compareSelectedIds.splice(idx, 1);
        } else {
          if (state.compareSelectedIds.length >= 2) {
            state.compareSelectedIds.shift();
          }
          state.compareSelectedIds.push(id);
        }
        renderMediaView();
      } else {
        openMediaLightbox(id);
      }
    });
  });
}

function openMediaLightbox(mediaId) {
  const item = state.mediaById.get(mediaId);
  if (!item) return;

  const url = modalUrlPool.create(item.blob);
  const mediaEl =
    item.mediaType === 'video'
      ? `<video src="${url}" controls playsinline class="lightbox-media"></video>`
      : `<img src="${url}" alt="${esc(item.exerciseName)}" class="lightbox-media" />`;

  openModal(`
    <div class="modal-header">
      <div>
        <h3 class="modal-title">${esc(item.exerciseName)}</h3>
        <div class="small-muted">${formatDateVN(item.date)} · ${formatBytes(item.size)}${item.durationSec ? ` · ${Math.round(item.durationSec)}s` : ''}</div>
      </div>
      <button type="button" class="modal-close-btn" id="btnCloseModal">✕</button>
    </div>
    ${mediaEl}
    ${item.metaSummary ? `<div class="prev-result-box"><strong>Chi tiết:</strong> ${esc(item.metaSummary)}</div>` : ''}
    <div style="display:flex;gap:8px;justify-content:space-between;">
      <button type="button" class="btn btn-danger btn-sm" id="btnDeleteMedia">${ICONS.trash} Xóa</button>
      <button type="button" class="btn btn-secondary btn-sm" id="btnCloseModal2">Đóng</button>
    </div>
  `);

  document.getElementById('btnCloseModal').onclick = closeModal;
  document.getElementById('btnCloseModal2').onclick = closeModal;
  document.getElementById('btnDeleteMedia').onclick = async () => {
    if (!confirm(`Xóa ${item.mediaType === 'video' ? 'video' : 'ảnh'} này vĩnh viễn khỏi máy?`)) return;
    await deleteMedia(item.id);
    state.mediaList = state.mediaList.filter((m) => m.id !== item.id);
    state.mediaById.delete(item.id);
    // Gỡ liên kết nếu thuộc đánh giá tuần
    for (const a of state.assessments) {
      let changed = false;
      if (a.frontMediaId === item.id) { a.frontMediaId = null; changed = true; }
      if (a.sideMediaId === item.id) { a.sideMediaId = null; changed = true; }
      if (changed) await saveAssessment(a);
    }
    await refreshStorageStats();
    closeModal();
    showToast('Đã xóa media.', 'info');
    renderActiveView();
  };
}

function openMediaCompareModal(idA, idB) {
  const m1 = state.mediaById.get(idA);
  const m2 = state.mediaById.get(idB);
  if (!m1 || !m2) return;

  // Sắp xếp mục cũ hơn bên trái, mới hơn bên phải
  const [older, newer] = (m1.createdAt || 0) <= (m2.createdAt || 0) ? [m1, m2] : [m2, m1];
  const urlOlder = modalUrlPool.create(older.blob);
  const urlNewer = modalUrlPool.create(newer.blob);
  const bothImages = older.mediaType === 'image' && newer.mediaType === 'image';
  const hasVideo = older.mediaType === 'video' || newer.mediaType === 'video';

  let mode = 'side'; // 'side' | 'slider'

  function renderBody() {
    const content = document.getElementById('compareModalBody');
    if (!content) return;

    if (bothImages && mode === 'slider') {
      content.innerHTML = `
        <div class="compare-slider-wrap">
          <img src="${urlNewer}" alt="Sau" class="compare-slider-img" />
          <div class="compare-slider-overlay" id="compareOverlay" style="clip-path:inset(0 50% 0 0);">
            <img src="${urlOlder}" alt="Trước" class="compare-slider-img" />
          </div>
          <div class="compare-slider-divider" id="compareDivider" style="left:50%;"></div>
          <span class="compare-slider-tag left">Trước · ${formatShortVN(older.date)}</span>
          <span class="compare-slider-tag right">Sau · ${formatShortVN(newer.date)}</span>
        </div>
        <input type="range" min="0" max="100" value="50" class="compare-range" id="compareRangeInput" aria-label="Kéo để so sánh trước và sau" />
      `;
      const range = document.getElementById('compareRangeInput');
      const overlay = document.getElementById('compareOverlay');
      const divider = document.getElementById('compareDivider');
      range.addEventListener('input', () => {
        const val = Number(range.value);
        overlay.style.clipPath = `inset(0 ${100 - val}% 0 0)`;
        divider.style.left = `${val}%`;
      });
    } else {
      content.innerHTML = `
        <div class="compare-grid">
          <div class="compare-pane">
            <div class="small-muted"><strong>Trước:</strong> ${formatDateVN(older.date)}</div>
            <div class="compare-media-box">
              ${
                older.mediaType === 'video'
                  ? `<video src="${urlOlder}" controls playsinline class="cmp-video"></video>`
                  : `<img src="${urlOlder}" alt="Trước" />`
              }
            </div>
            <div class="small-muted">${esc(older.exerciseName)}${older.metaSummary ? ` · ${esc(older.metaSummary)}` : ''}</div>
          </div>
          <div class="compare-pane">
            <div class="small-muted"><strong>Sau:</strong> ${formatDateVN(newer.date)}</div>
            <div class="compare-media-box">
              ${
                newer.mediaType === 'video'
                  ? `<video src="${urlNewer}" controls playsinline class="cmp-video"></video>`
                  : `<img src="${urlNewer}" alt="Sau" />`
              }
            </div>
            <div class="small-muted">${esc(newer.exerciseName)}${newer.metaSummary ? ` · ${esc(newer.metaSummary)}` : ''}</div>
          </div>
        </div>
        ${
          hasVideo
            ? `<div style="display:flex;gap:8px;justify-content:center;margin-top:8px;">
                 <button type="button" class="btn btn-sm btn-primary" id="btnSyncPlay">▶ Phát đồng bộ</button>
                 <button type="button" class="btn btn-sm btn-secondary" id="btnSyncPause">⏸ Dừng</button>
               </div>`
            : ''
        }
      `;
      if (hasVideo) {
        const vids = () => Array.from(content.querySelectorAll('.cmp-video'));
        const btnPlay = document.getElementById('btnSyncPlay');
        const btnPause = document.getElementById('btnSyncPause');
        if (btnPlay) {
          btnPlay.onclick = () => vids().forEach((v) => { v.currentTime = 0; v.play().catch(() => {}); });
        }
        if (btnPause) {
          btnPause.onclick = () => vids().forEach((v) => v.pause());
        }
      }
    }
  }

  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">So sánh tiến bộ</h3>
      <button type="button" class="modal-close-btn" id="btnCloseModal">✕</button>
    </div>
    ${
      bothImages
        ? `<div class="segmented">
             <button type="button" class="seg-btn active" id="btnCmpSide">Song song</button>
             <button type="button" class="seg-btn" id="btnCmpSlider">Thanh kéo Trước/Sau</button>
           </div>`
        : ''
    }
    <div id="compareModalBody"></div>
  `);

  document.getElementById('btnCloseModal').onclick = closeModal;
  if (bothImages) {
    const bSide = document.getElementById('btnCmpSide');
    const bSlider = document.getElementById('btnCmpSlider');
    bSide.onclick = () => {
      mode = 'side';
      bSide.classList.add('active');
      bSlider.classList.remove('active');
      renderBody();
    };
    bSlider.onclick = () => {
      mode = 'slider';
      bSlider.classList.add('active');
      bSide.classList.remove('active');
      renderBody();
    };
  }
  renderBody();
}

// ============================================================================
// TAB 3: TIẾN BỘ & ĐÁNH GIÁ MỖI TUẦN
// ============================================================================
function computeWeeklyAverageWeights() {
  const buckets = new Map();

  for (const w of state.weightsByDate.values()) {
    if (!Number.isFinite(w.weightKg)) continue;
    const mon = getMondayOfWeek(w.date);
    if (!buckets.has(mon)) buckets.set(mon, []);
    buckets.get(mon).push(w.weightKg);
  }

  // Nếu tuần nào có đánh giá tuần mà chưa có cân nặng hằng ngày, bổ sung vào biểu đồ
  for (const a of state.assessments) {
    if (!Number.isFinite(a.weightKg)) continue;
    const mon = getMondayOfWeek(a.date);
    if (!buckets.has(mon)) {
      buckets.set(mon, [a.weightKg]);
    }
  }

  const weeks = Array.from(buckets.keys()).sort();
  return weeks.map((mon) => {
    const arr = buckets.get(mon);
    const avg = arr.reduce((sum, x) => sum + x, 0) / arr.length;
    return {
      monday: mon,
      label: formatShortVN(mon),
      avgKg: Number(avg.toFixed(1)),
      count: arr.length,
    };
  });
}

function renderProgressView() {
  const container = document.getElementById('view-progress');
  const todayStr = state.today;
  const todayWeight = state.weightsByDate.get(todayStr);

  // 1. Cân nặng hằng ngày & biểu đồ trung bình tuần
  const weeklyWeights = computeWeeklyAverageWeights();
  const weightChartSvg = renderLineChartSVG({
    labels: weeklyWeights.map((w) => w.label),
    series: [
      {
        name: 'TB Tuần (kg)',
        color: '#c92a2a',
        values: weeklyWeights.map((w) => w.avgKg),
      },
    ],
    unit: 'kg (trung bình từng tuần T2–CN)',
    emptyText: 'Nhập cân nặng hằng ngày để hiển thị biểu đồ trung bình tuần.',
  });

  const recentWeights = Array.from(state.weightsByDate.values())
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 14);

  // 2. Các mốc đánh giá tuần chuẩn
  const milestones = getScheduledAssessmentMilestones();
  const assessByDate = new Map(state.assessments.map((a) => [a.date, a]));
  const sortedAssess = [...state.assessments].sort((a, b) => a.date.localeCompare(b.date));

  // 3. Biểu đồ Sức mạnh (Push-up, Band chest press, Lateral raise)
  const strengthChartSvg = renderLineChartSVG({
    labels: sortedAssess.map((a) => formatShortVN(a.date)),
    series: [
      {
        name: 'Push-up',
        color: '#c92a2a',
        values: sortedAssess.map((a) => (Number.isFinite(a.pushupBestReps) ? a.pushupBestReps : null)),
      },
      {
        name: 'Chest press',
        color: '#1971c2',
        values: sortedAssess.map((a) => (Number.isFinite(a.bandChestPressReps) ? a.bandChestPressReps : null)),
      },
      {
        name: 'Lateral raise',
        color: '#1e8e4e',
        values: sortedAssess.map((a) => (Number.isFinite(a.lateralRaiseReps) ? a.lateralRaiseReps : null)),
      },
    ],
    unit: 'reps',
    emptyText: 'Ghi đánh giá tuần (mỗi Chủ nhật) để xem biểu đồ tăng tiến sức mạnh.',
  });

  // 4. Biểu đồ Số đo cơ thể (Vòng ngực & Vòng eo)
  const measureChartSvg = renderLineChartSVG({
    labels: sortedAssess.map((a) => formatShortVN(a.date)),
    series: [
      {
        name: 'Vòng ngực (cm)',
        color: '#d98200',
        values: sortedAssess.map((a) => (Number.isFinite(a.chestCm) ? a.chestCm : null)),
      },
      {
        name: 'Vòng eo (cm)',
        color: '#1971c2',
        values: sortedAssess.map((a) => (Number.isFinite(a.waistCm) ? a.waistCm : null)),
      },
    ],
    unit: 'cm',
    emptyText: 'Nhập vòng ngực và vòng eo trong đánh giá tuần để theo dõi hình thể.',
  });

  // 5. So sánh ảnh Tuần 1 vs Hiện tại
  const week1CompareHtml = buildWeek1VsCurrentPhotoHtml(sortedAssess);

  // 6. Lịch sử đánh giá
  const assessHistoryHtml =
    sortedAssess.length === 0
      ? `<div class="empty-state">Chưa có bản ghi đánh giá tuần nào. Hãy ghi đánh giá ban đầu và duy trì mỗi Chủ nhật!</div>`
      : [...sortedAssess]
          .reverse()
          .map((a) => {
            const frontMedia = a.frontMediaId ? state.mediaById.get(a.frontMediaId) : null;
            const sideMedia = a.sideMediaId ? state.mediaById.get(a.sideMediaId) : null;
            const frontUrl = frontMedia ? viewUrlPool.create(frontMedia.blob) : '';
            const sideUrl = sideMedia ? viewUrlPool.create(sideMedia.blob) : '';

            return `
              <div class="list-row" style="flex-direction:column;align-items:stretch;gap:8px;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                  <div>
                    <strong>${formatDateVN(a.date)}</strong>
                    <span class="badge" style="margin-left:6px;">${esc(getDayCodeVN(a.date))}</span>
                  </div>
                  <div style="display:flex;gap:6px;">
                    <button type="button" class="btn btn-sm btn-secondary" data-action="edit-assess" data-id="${esc(a.id)}">Sửa</button>
                    <button type="button" class="btn btn-sm btn-danger" data-action="del-assess" data-id="${esc(a.id)}">Xóa</button>
                  </div>
                </div>
                <div class="small-muted" style="line-height:1.6;">
                  Push-up tốt nhất: <strong>${a.pushupBestReps ?? '—'}</strong> ·
                  Chest press: <strong>${a.bandChestPressReps ?? '—'}</strong>${a.bandChestPressLoad ? ` (${esc(a.bandChestPressLoad)})` : ''} ·
                  Lateral raise: <strong>${a.lateralRaiseReps ?? '—'}</strong>${a.lateralRaiseLoad ? ` (${esc(a.lateralRaiseLoad)})` : ''}<br/>
                  Ngực: <strong>${a.chestCm ?? '—'} cm</strong> · Eo: <strong>${a.waistCm ?? '—'} cm</strong> · Cân nặng: <strong>${a.weightKg ?? '—'} kg</strong>
                </div>
                ${a.notes ? `<div class="small-muted">Ghi chú: ${esc(a.notes)}</div>` : ''}
                ${
                  frontUrl || sideUrl
                    ? `<div style="display:flex;gap:8px;">
                        ${frontUrl ? `<img src="${frontUrl}" alt="Chính diện" style="width:72px;height:96px;object-fit:cover;border-radius:6px;cursor:pointer;" data-action="view-media" data-mid="${esc(a.frontMediaId)}" />` : ''}
                        ${sideUrl ? `<img src="${sideUrl}" alt="Nghiêng" style="width:72px;height:96px;object-fit:cover;border-radius:6px;cursor:pointer;" data-action="view-media" data-mid="${esc(a.sideMediaId)}" />` : ''}
                      </div>`
                    : ''
                }
              </div>
            `;
          })
          .join('');

  const weeklyAiCardHtml = renderWeeklyAiCoachCard(state.weeklyAiRefDate || todayStr, true);

  container.innerHTML = `
    ${weeklyAiCardHtml}

    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Đánh giá mỗi tuần</h2>
          <div class="small-muted">Đánh giá ban đầu & mỗi Chủ nhật</div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btnNewAssessment">+ Ghi đánh giá</button>
      </div>
      <div class="milestone-chips">
        ${milestones
          .map((m) => {
            const done = assessByDate.has(m.date);
            return `<button type="button" class="milestone-chip ${done ? 'done' : ''}" data-action="open-assess-date" data-date="${m.date}">
              ${done ? '✓ ' : ''}${formatShortVN(m.date)}
            </button>`;
          })
          .join('')}
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Cân nặng · Trung bình tuần</h3>
      </div>
      <div style="display:flex;gap:8px;margin-bottom:10px;">
        <input type="date" id="inputWeightDate" class="field-input" value="${todayStr}" style="flex:1;" aria-label="Ngày cân" />
        <input type="number" step="0.1" min="20" max="250" inputmode="decimal" id="inputWeightVal" class="field-input" style="width:92px;" placeholder="kg" value="${todayWeight ? todayWeight.weightKg : ''}" aria-label="Số kg" />
        <button type="button" class="btn btn-primary btn-sm" id="btnAddWeight">Lưu</button>
      </div>
      ${weightChartSvg}
      ${
        recentWeights.length > 0
          ? `<details class="technique-details" style="margin-top:10px;">
              <summary>Cân nặng gần đây (${recentWeights.length} ngày)</summary>
              <div style="margin-top:6px;">
                ${recentWeights
                  .map(
                    (w) => `<div class="list-row" style="padding:6px 0;">
                      <span>${formatDateVN(w.date)} (${getDayCodeVN(w.date)})</span>
                      <div style="display:flex;align-items:center;gap:10px;">
                        <strong>${w.weightKg} kg</strong>
                        <button type="button" class="mini-btn" data-action="del-weight" data-date="${w.date}" aria-label="Xóa">✕</button>
                      </div>
                    </div>`
                  )
                  .join('')}
              </div>
            </details>`
          : ''
      }
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Tiến bộ Sức mạnh (Reps)</h3>
      </div>
      ${strengthChartSvg}
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Số đo Vòng ngực & Vòng eo (cm)</h3>
      </div>
      ${measureChartSvg}
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">${ICONS.compare} So sánh Tuần 1 vs Hiện tại</h3>
      </div>
      ${week1CompareHtml}
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Lịch sử Đánh giá</h3>
      </div>
      ${assessHistoryHtml}
    </div>
  `;

  bindProgressEvents(container);
}

function buildWeek1VsCurrentPhotoHtml(sortedAssess) {
  const angle = state.progressCompareAngle; // 'front' | 'side'
  const viewMode = state.progressCompareView; // 'side' | 'slider'
  const field = angle === 'front' ? 'frontMediaId' : 'sideMediaId';

  const withPhoto = sortedAssess.filter((a) => a[field] && state.mediaById.has(a[field]));

  const angleToggle = `
    <div style="display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
      <div class="segmented" style="flex:1;">
        <button type="button" class="seg-btn ${angle === 'front' ? 'active' : ''}" data-action="p-angle" data-val="front">Chính diện</button>
        <button type="button" class="seg-btn ${angle === 'side' ? 'active' : ''}" data-action="p-angle" data-val="side">Góc nghiêng</button>
      </div>
      ${
        withPhoto.length >= 2
          ? `<div class="segmented" style="flex:1;">
               <button type="button" class="seg-btn ${viewMode === 'side' ? 'active' : ''}" data-action="p-view" data-val="side">Song song</button>
               <button type="button" class="seg-btn ${viewMode === 'slider' ? 'active' : ''}" data-action="p-view" data-val="slider">Thanh kéo</button>
             </div>`
          : ''
      }
    </div>
  `;

  if (withPhoto.length === 0) {
    return `${angleToggle}<div class="chart-empty">Chưa có ảnh ${angle === 'front' ? 'chính diện' : 'góc nghiêng'} trong Đánh giá tuần. Hãy thêm ảnh ở đánh giá ban đầu và các Chủ nhật!</div>`;
  }

  const first = withPhoto[0];
  const latest = withPhoto[withPhoto.length - 1];
  const firstUrl = viewUrlPool.create(state.mediaById.get(first[field]).blob);
  const latestUrl = viewUrlPool.create(state.mediaById.get(latest[field]).blob);

  if (withPhoto.length === 1) {
    return `
      ${angleToggle}
      <div class="compare-grid">
        <div class="compare-pane">
          <div class="small-muted"><strong>Mốc đầu:</strong> ${formatDateVN(first.date)}</div>
          <div class="compare-media-box"><img src="${firstUrl}" alt="Mốc đầu" /></div>
        </div>
        <div class="compare-pane">
          <div class="small-muted"><strong>Hiện tại:</strong> Chờ mốc tiếp theo</div>
          <div class="compare-media-box" style="background:var(--bg-subtle);color:var(--text-muted);font-size:13px;padding:12px;text-align:center;">
            Chụp thêm ở Chủ nhật kế tiếp để so sánh trực tiếp!
          </div>
        </div>
      </div>
    `;
  }

  if (viewMode === 'slider') {
    return `
      ${angleToggle}
      <div class="compare-slider-wrap">
        <img src="${latestUrl}" alt="Hiện tại" class="compare-slider-img" />
        <div class="compare-slider-overlay" id="progCompareOverlay" style="clip-path:inset(0 50% 0 0);">
          <img src="${firstUrl}" alt="Tuần 1" class="compare-slider-img" />
        </div>
        <div class="compare-slider-divider" id="progCompareDivider" style="left:50%;"></div>
        <span class="compare-slider-tag left">Tuần 1 · ${formatShortVN(first.date)}</span>
        <span class="compare-slider-tag right">Hiện tại · ${formatShortVN(latest.date)}</span>
      </div>
      <input type="range" min="0" max="100" value="50" class="compare-range" id="progCompareRange" aria-label="Thanh kéo so sánh Tuần 1 và hiện tại" />
    `;
  }

  return `
    ${angleToggle}
    <div class="compare-grid">
      <div class="compare-pane">
        <div class="small-muted"><strong>Tuần 1:</strong> ${formatDateVN(first.date)}</div>
        <div class="compare-media-box"><img src="${firstUrl}" alt="Tuần 1" /></div>
      </div>
      <div class="compare-pane">
        <div class="small-muted"><strong>Hiện tại:</strong> ${formatDateVN(latest.date)}</div>
        <div class="compare-media-box"><img src="${latestUrl}" alt="Hiện tại" /></div>
      </div>
    </div>
  `;
}

function bindProgressEvents(container) {
  container.querySelector('#btnNewAssessment').addEventListener('click', () => {
    openAssessmentModal(getRecommendedAssessmentDate(state.today));
  });

  container.querySelector('#btnAddWeight').addEventListener('click', async () => {
    const d = container.querySelector('#inputWeightDate').value;
    const v = parseNumericVal(container.querySelector('#inputWeightVal').value);
    if (!d) {
      showToast('Vui lòng chọn ngày.', 'warn');
      return;
    }
    if (!Number.isFinite(v) || v < 20 || v > 250) {
      showToast('Vui lòng nhập cân nặng hợp lệ (20–250 kg).', 'warn');
      return;
    }
    await saveWeight(d, v);
    state.weightsByDate.set(d, { date: d, weightKg: v, updatedAt: Date.now() });
    showToast(`Đã lưu cân nặng ngày ${formatShortVN(d)}: ${v} kg`, 'success');
    renderProgressView();
  });

  const progRange = container.querySelector('#progCompareRange');
  if (progRange) {
    const overlay = container.querySelector('#progCompareOverlay');
    const divider = container.querySelector('#progCompareDivider');
    progRange.addEventListener('input', () => {
      const val = Number(progRange.value);
      overlay.style.clipPath = `inset(0 ${100 - val}% 0 0)`;
      divider.style.left = `${val}%`;
    });
  }

  container.onclick = async (ev) => {
    const el = ev.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;

    if (action === 'shift-ai-week') {
      state.weeklyAiRefDate = addDays(state.weeklyAiRefDate || state.today, Number(el.dataset.delta));
      renderProgressView();
    } else if (action === 'run-gemini-weekly') {
      await handleRunGeminiWeekly(el.dataset.date || state.weeklyAiRefDate || state.today);
    } else if (action === 'open-assess-date') {
      openAssessmentModal(el.dataset.date);
    } else if (action === 'edit-assess') {
      const a = state.assessments.find((x) => x.id === el.dataset.id);
      if (a) openAssessmentModal(a.date, a);
    } else if (action === 'del-assess') {
      if (!confirm('Xóa bản đánh giá tuần này?')) return;
      await deleteAssessment(el.dataset.id);
      state.assessments = state.assessments.filter((x) => x.id !== el.dataset.id);
      showToast('Đã xóa đánh giá tuần.', 'info');
      renderProgressView();
    } else if (action === 'del-weight') {
      const d = el.dataset.date;
      await deleteWeight(d);
      state.weightsByDate.delete(d);
      showToast(`Đã xóa cân nặng ngày ${formatShortVN(d)}.`, 'info');
      renderProgressView();
    } else if (action === 'p-angle') {
      state.progressCompareAngle = el.dataset.val;
      renderProgressView();
    } else if (action === 'p-view') {
      state.progressCompareView = el.dataset.val;
      renderProgressView();
    } else if (action === 'view-media') {
      openMediaLightbox(el.dataset.mid);
    }
  };
}

/**
 * Tự gợi ý số reps tốt nhất từ các buổi tập trong 7 ngày gần nhất cho biểu mẫu đánh giá tuần
 */
function suggestAssessmentMetrics(targetDateStr) {
  const fromDate = addDays(targetDateStr, -7);
  let bestPushup = null;
  let bestChest = null;
  let bestChestLoad = '';
  let bestLat = null;
  let bestLatLoad = '';

  for (const [d, w] of state.workoutsByDate.entries()) {
    if (d < fromDate || d > targetDateStr || !w.exercises) continue;

    const scan = (exId, cb) => {
      const es = w.exercises[exId];
      if (!es || es.painSkipped) return;
      for (const s of es.sets || []) {
        const val = parseNumericVal(s.reps);
        if (Number.isFinite(val)) cb(val, s.load || '');
      }
    };

    scan('push-up', (v) => { if (bestPushup === null || v > bestPushup) bestPushup = v; });
    scan('band-chest-press', (v, l) => {
      if (bestChest === null || v > bestChest) { bestChest = v; bestChestLoad = l; }
    });
    scan('band-lateral-raise', (v, l) => {
      if (bestLat === null || v > bestLat) { bestLat = v; bestLatLoad = l; }
    });
  }

  // Gợi ý cân nặng mới nhất
  const latestWeight = Array.from(state.weightsByDate.values())
    .filter((w) => w.date <= targetDateStr)
    .sort((a, b) => b.date.localeCompare(a.date))[0];

  return {
    pushupBestReps: bestPushup,
    bandChestPressReps: bestChest,
    bandChestPressLoad: bestChestLoad,
    lateralRaiseReps: bestLat,
    lateralRaiseLoad: bestLatLoad,
    weightKg: latestWeight ? latestWeight.weightKg : null,
  };
}

function openAssessmentModal(defaultDate, existing = null) {
  const foundExisting = existing || state.assessments.find((a) => a.date === defaultDate) || null;
  const suggested = foundExisting ? {} : suggestAssessmentMetrics(defaultDate);

  state.assessmentDraft = {
    id: foundExisting ? foundExisting.id : defaultDate,
    date: foundExisting ? foundExisting.date : defaultDate,
    pushupBestReps: foundExisting?.pushupBestReps ?? suggested.pushupBestReps ?? '',
    bandChestPressReps: foundExisting?.bandChestPressReps ?? suggested.bandChestPressReps ?? '',
    bandChestPressLoad: foundExisting?.bandChestPressLoad ?? suggested.bandChestPressLoad ?? '',
    lateralRaiseReps: foundExisting?.lateralRaiseReps ?? suggested.lateralRaiseReps ?? '',
    lateralRaiseLoad: foundExisting?.lateralRaiseLoad ?? suggested.lateralRaiseLoad ?? '',
    chestCm: foundExisting?.chestCm ?? '',
    waistCm: foundExisting?.waistCm ?? '',
    weightKg: foundExisting?.weightKg ?? suggested.weightKg ?? '',
    frontMediaId: foundExisting?.frontMediaId ?? null,
    sideMediaId: foundExisting?.sideMediaId ?? null,
    notes: foundExisting?.notes ?? '',
  };

  renderAssessmentModalContent();
}

function renderAssessmentModalContent() {
  const d = state.assessmentDraft;
  const frontItem = d.frontMediaId ? state.mediaById.get(d.frontMediaId) : null;
  const sideItem = d.sideMediaId ? state.mediaById.get(d.sideMediaId) : null;

  openModal(`
    <div class="modal-header">
      <h3 class="modal-title">Đánh giá tuần · ${formatDateVN(d.date)}</h3>
      <button type="button" class="modal-close-btn" id="btnCloseModal">✕</button>
    </div>

    <div class="form-grid">
      <div class="form-field full">
        <label class="form-label" for="afDate">Ngày đánh giá</label>
        <input type="date" id="afDate" class="field-input" value="${esc(d.date)}" />
      </div>

      <div class="form-field full">
        <label class="form-label" for="afPushup">Push-up — Reps tốt nhất trong 3 set</label>
        <input type="number" inputmode="numeric" id="afPushup" class="field-input" placeholder="Ví dụ: 12" value="${esc(d.pushupBestReps)}" />
      </div>

      <div class="form-field">
        <label class="form-label" for="afChestReps">Band chest press (reps)</label>
        <input type="number" inputmode="numeric" id="afChestReps" class="field-input" placeholder="15" value="${esc(d.bandChestPressReps)}" />
      </div>
      <div class="form-field">
        <label class="form-label" for="afChestLoad">Mức dây chest press</label>
        <input type="text" id="afChestLoad" class="field-input" placeholder="Ví dụ: Dây đỏ" value="${esc(d.bandChestPressLoad)}" />
      </div>

      <div class="form-field">
        <label class="form-label" for="afLatReps">Lateral raise (reps)</label>
        <input type="number" inputmode="numeric" id="afLatReps" class="field-input" placeholder="18" value="${esc(d.lateralRaiseReps)}" />
      </div>
      <div class="form-field">
        <label class="form-label" for="afLatLoad">Mức dây / balo</label>
        <input type="text" id="afLatLoad" class="field-input" placeholder="Ví dụ: Dây vàng / 5kg" value="${esc(d.lateralRaiseLoad)}" />
      </div>

      <div class="form-field">
        <label class="form-label" for="afChestCm">Vòng ngực (cm)</label>
        <input type="number" step="0.1" inputmode="decimal" id="afChestCm" class="field-input" placeholder="92.0" value="${esc(d.chestCm)}" />
      </div>
      <div class="form-field">
        <label class="form-label" for="afWaistCm">Vòng eo (cm)</label>
        <input type="number" step="0.1" inputmode="decimal" id="afWaistCm" class="field-input" placeholder="78.0" value="${esc(d.waistCm)}" />
      </div>

      <div class="form-field full">
        <label class="form-label" for="afWeightKg">Cân nặng (kg)</label>
        <input type="number" step="0.1" inputmode="decimal" id="afWeightKg" class="field-input" placeholder="68.5" value="${esc(d.weightKg)}" />
      </div>

      <div class="form-field">
        <span class="form-label">Ảnh chính diện</span>
        <div class="assessment-photo-slot">
          ${
            frontItem
              ? `<img src="${modalUrlPool.create(frontItem.blob)}" alt="Chính diện" class="assessment-photo-preview" />`
              : `<div class="small-muted">Chưa có ảnh</div>`
          }
          <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:center;">
            <button type="button" class="btn btn-sm btn-secondary" data-aphoto="front" data-mode="camera">${ICONS.camera} Chụp</button>
            <button type="button" class="btn btn-sm btn-secondary" data-aphoto="front" data-mode="pick">${ICONS.image} Chọn</button>
          </div>
        </div>
      </div>

      <div class="form-field">
        <span class="form-label">Ảnh góc nghiêng</span>
        <div class="assessment-photo-slot">
          ${
            sideItem
              ? `<img src="${modalUrlPool.create(sideItem.blob)}" alt="Nghiêng" class="assessment-photo-preview" />`
              : `<div class="small-muted">Chưa có ảnh</div>`
          }
          <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:center;">
            <button type="button" class="btn btn-sm btn-secondary" data-aphoto="side" data-mode="camera">${ICONS.camera} Chụp</button>
            <button type="button" class="btn btn-sm btn-secondary" data-aphoto="side" data-mode="pick">${ICONS.image} Chọn</button>
          </div>
        </div>
      </div>

      <div class="form-field full">
        <label class="form-label" for="afNotes">Ghi chú tuần</label>
        <textarea id="afNotes" class="field-textarea" placeholder="Cảm nhận thể lực, giấc ngủ, độ vừa áo...">${esc(d.notes)}</textarea>
      </div>
    </div>

    <div style="display:flex;gap:8px;justify-content:flex-end;">
      <button type="button" class="btn btn-secondary" id="btnCancelAssess">Hủy</button>
      <button type="button" class="btn btn-primary" id="btnSaveAssess">Lưu đánh giá</button>
    </div>
  `);

  const syncDraftFromInputs = () => {
    d.date = document.getElementById('afDate').value || d.date;
    d.pushupBestReps = document.getElementById('afPushup').value;
    d.bandChestPressReps = document.getElementById('afChestReps').value;
    d.bandChestPressLoad = document.getElementById('afChestLoad').value;
    d.lateralRaiseReps = document.getElementById('afLatReps').value;
    d.lateralRaiseLoad = document.getElementById('afLatLoad').value;
    d.chestCm = document.getElementById('afChestCm').value;
    d.waistCm = document.getElementById('afWaistCm').value;
    d.weightKg = document.getElementById('afWeightKg').value;
    d.notes = document.getElementById('afNotes').value;
  };

  document.getElementById('btnCloseModal').onclick = closeModal;
  document.getElementById('btnCancelAssess').onclick = closeModal;

  document.querySelectorAll('[data-aphoto]').forEach((btn) => {
    btn.addEventListener('click', () => {
      syncDraftFromInputs();
      state.pendingAssessmentPhoto = { slot: btn.dataset.aphoto };
      const inputId = btn.dataset.mode === 'camera' ? 'inputAssessmentCamera' : 'inputAssessmentPhoto';
      document.getElementById(inputId).click();
    });
  });

  document.getElementById('btnSaveAssess').onclick = async () => {
    syncDraftFromInputs();
    if (!d.date) {
      showToast('Vui lòng chọn ngày đánh giá.', 'warn');
      return;
    }

    const toOptNum = (val) => {
      const n = parseNumericVal(val);
      return Number.isFinite(n) ? n : null;
    };

    const record = {
      id: d.date,
      date: d.date,
      pushupBestReps: toOptNum(d.pushupBestReps),
      bandChestPressReps: toOptNum(d.bandChestPressReps),
      bandChestPressLoad: (d.bandChestPressLoad || '').trim(),
      lateralRaiseReps: toOptNum(d.lateralRaiseReps),
      lateralRaiseLoad: (d.lateralRaiseLoad || '').trim(),
      chestCm: toOptNum(d.chestCm),
      waistCm: toOptNum(d.waistCm),
      weightKg: toOptNum(d.weightKg),
      frontMediaId: d.frontMediaId || null,
      sideMediaId: d.sideMediaId || null,
      notes: (d.notes || '').trim(),
      updatedAt: Date.now(),
    };

    await saveAssessment(record);
    // Nếu người dùng đổi ngày của bản ghi cũ, xóa id cũ nếu khác
    if (d.id && d.id !== record.id) {
      await deleteAssessment(d.id);
      state.assessments = state.assessments.filter((x) => x.id !== d.id);
    }

    const idx = state.assessments.findIndex((x) => x.id === record.id);
    if (idx !== -1) state.assessments[idx] = record;
    else state.assessments.push(record);
    state.assessments.sort((a, b) => a.date.localeCompare(b.date));

    // Đồng bộ cân nặng ngày đánh giá nếu ngày đó chưa có cân nặng hằng ngày
    if (record.weightKg !== null && !state.weightsByDate.has(record.date)) {
      await saveWeight(record.date, record.weightKg, 'Từ đánh giá tuần');
      state.weightsByDate.set(record.date, { date: record.date, weightKg: record.weightKg, updatedAt: Date.now() });
    }

    closeModal();
    showToast(`Đã lưu đánh giá ngày ${formatDateVN(record.date)}!`, 'success');
    renderActiveView();
  };
}

async function handleAssessmentPhotoSelected(file) {
  if (!file || !state.pendingAssessmentPhoto || !state.assessmentDraft) return;
  const { slot } = state.pendingAssessmentPhoto;
  const d = state.assessmentDraft;

  showToast('Đang nén ảnh đánh giá...', 'info', 2000);
  try {
    const compressed = await compressImageFile(file, 1400, 0.8);
    const isFront = slot === 'front';
    const mediaRec = {
      id: generateMediaId(),
      date: d.date || state.today,
      exerciseId: isFront ? 'assessment-front' : 'assessment-side',
      exerciseName: isFront ? 'Đánh giá tuần · Chính diện' : 'Đánh giá tuần · Góc nghiêng',
      kind: isFront ? 'assessment_front' : 'assessment_side',
      mediaType: 'image',
      mimeType: compressed.mimeType,
      size: compressed.size,
      durationSec: null,
      blob: compressed.blob,
      thumbBlob: null,
      metaSummary: `Ảnh đánh giá ngày ${formatDateVN(d.date || state.today)}`,
      createdAt: Date.now(),
    };

    await saveMedia(mediaRec);
    state.mediaList.unshift(mediaRec);
    state.mediaById.set(mediaRec.id, mediaRec);
    await refreshStorageStats();

    if (isFront) d.frontMediaId = mediaRec.id;
    else d.sideMediaId = mediaRec.id;

    showToast(`Đã lưu ảnh ${isFront ? 'chính diện' : 'góc nghiêng'} (${formatBytes(mediaRec.size)})`, 'success');
    renderAssessmentModalContent();
  } catch (err) {
    console.error(err);
    showToast('Không thể xử lý ảnh. Vui lòng thử lại.', 'error');
  }
}

// ============================================================================
// TAB 4: LỊCH & GIAI ĐOẠN
// ============================================================================
function renderScheduleView() {
  const container = document.getElementById('view-schedule');
  const activePhase = getPhaseForDate(state.today);

  const phasesHtml = PHASES.map((p) => {
    const isActive = p.id === activePhase.id;
    return `
      <div class="phase-item ${isActive ? 'is-active' : ''}">
        <div class="phase-item-top">
          <span class="phase-item-title">${esc(p.name)}</span>
          <span class="badge ${isActive ? 'badge-accent' : ''}">${isActive ? 'Đang diễn ra · ' : ''}${esc(p.dateLabel)}</span>
        </div>
        <div class="small-muted" style="margin-top:4px;color:var(--text-secondary);">${esc(p.detail)}</div>
      </div>
    `;
  }).join('');

  const daysHtml = WEEKDAY_ORDER.map((dow) => {
    const day = WEEKLY_SCHEDULE[dow];
    return `
      <div class="card">
        <div class="card-header" style="margin-bottom:6px;">
          <div>
            <h3 class="card-title">${esc(day.dayCode)} – ${esc(day.title)}</h3>
            <div class="small-muted">${esc(day.dayName)} · ${esc(day.subtitle)}${day.isStrength ? ' · Khởi động 5 phút' : ''}</div>
          </div>
          <span class="badge ${day.isStrength ? 'badge-accent' : 'badge-green'}">
            ${day.isStrength ? 'Sức mạnh' : 'Phục hồi / Cardio'}
          </span>
        </div>
        <div>
          ${day.exercises
            .map((ex) => {
              const target = ex.inputType === 'cardio_choice'
                ? 'Nhảy dây (2+ set) / Chạy bộ (phút)'
                : ex.inputType === 'duration'
                  ? `${ex.minReps}–${ex.maxReps} ${ex.unit}`
                  : `${ex.baseSets}×${ex.minReps === ex.maxReps ? ex.minReps : `${ex.minReps}–${ex.maxReps}`}${ex.perSide ? ` ${ex.unit}` : ''}`;
              const illusPreview =
                ex.inputType === 'cardio_choice'
                  ? `${renderExerciseIllustration('cardio-interval', 'jump-rope')}${renderExerciseIllustration('cardio-interval', 'run-walk')}`
                  : renderExerciseIllustration(ex.id);
              return `
                <div class="list-row" style="flex-direction:column;align-items:stretch;gap:6px;">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                    <strong>${esc(ex.name)}${ex.isFixedCardio ? ' <span class="badge badge-gold" style="margin-left:4px;">Cố định T3 & T5</span>' : ''}</strong>
                    <span class="badge">${esc(target)}${ex.restSec > 0 ? ` · ${ex.restSec}s` : ''}</span>
                  </div>
                  <div class="small-muted">${esc(ex.technique)}</div>
                  <details class="technique-details">
                    <summary>Xem hình minh họa kỹ thuật</summary>
                    ${illusPreview}
                  </details>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    `;
  }).join('');

  container.innerHTML = `
    <div class="card" style="display:flex;flex-direction:column;gap:8px;">
      <div class="card-header" style="margin-bottom:2px;">
        <h2 class="card-title">${ICONS.calendar} Lộ trình các giai đoạn đến Tết</h2>
      </div>
      ${phasesHtml}
    </div>

    <div class="card">
      <h3 class="card-title" style="margin-bottom:8px;">Nguyên tắc cốt lõi</h3>
      <ul class="warmup-list" style="margin-top:0;">
        <li>Buổi sức mạnh (T2, T3, T5, T7) luôn <strong>khởi động 5 phút</strong> trước khi tập.</li>
        <li><strong>Không thêm diamond push-up</strong> trong 2 tuần đầu (đến 10/01).</li>
        <li>Dừng cách thất bại khoảng <strong>2 reps (RIR ~2)</strong>; đạt reps tối đa mọi set thì tăng độ khó.</li>
        <li>Thời gian nghỉ tự động: Push-up / Squat / RDL <strong>150s</strong>; Lateral raise / Curl / Pull-apart <strong>75s</strong>; bài khác <strong>90s</strong>.</li>
        <li>Có cảm giác <strong>đau/khó chịu</strong>: bấm bỏ qua bài đó và ghi chú (không tính là thất bại).</li>
        <li><strong>Cardio (Nhảy dây / Chạy bộ)</strong> cố định vào <strong>Thứ 3 & Thứ 5</strong> (không xóa được); các ngày khác có thể bấm <em>+ Thêm Cardio</em> nếu muốn.</li>
        <li><strong>Bỏ lỡ buổi thì không dồn bù</strong> — ngày mai tiếp tục đúng lịch.</li>
      </ul>
    </div>

    <div class="section-heading">
      <h2>Lịch tập 7 ngày</h2>
      <button type="button" class="btn btn-sm btn-secondary" id="btnGoSettingsIcs">${ICONS.calendar} Xuất lịch .ics</button>
    </div>

    ${daysHtml}
  `;

  container.querySelector('#btnGoSettingsIcs').addEventListener('click', () => {
    state.activeTab = 'settings';
    renderActiveView();
  });
}

// ============================================================================
// TAB 5: CÀI ĐẶT (Theme, .ics Reminder, ZIP Backup/Restore, Storage)
// ============================================================================
function renderSettingsView() {
  const container = document.getElementById('view-settings');
  const stats = state.storageStats || { mediaBytes: 0, imageCount: 0, videoCount: 0, persisted: false };
  const lastBackupText = state.settings.lastBackupAt
    ? new Intl.DateTimeFormat('vi-VN', {
        timeZone: APP_CONFIG.timezone,
        dateStyle: 'short',
        timeStyle: 'short',
      }).format(new Date(state.settings.lastBackupAt))
    : 'Chưa từng sao lưu';

  const backupDue = shouldShowBackupReminder();

  container.innerHTML = `
    <div class="card">
      <h2 class="card-title" style="margin-bottom:10px;">Giao diện</h2>
      <div class="segmented">
        <button type="button" class="seg-btn seg-btn-inline ${state.settings.theme === 'auto' ? 'active' : ''}" data-theme-set="auto">${ICONS.autoTheme} Theo máy</button>
        <button type="button" class="seg-btn seg-btn-inline ${state.settings.theme === 'light' ? 'active' : ''}" data-theme-set="light">${ICONS.sun} Sáng</button>
        <button type="button" class="seg-btn seg-btn-inline ${state.settings.theme === 'dark' ? 'active' : ''}" data-theme-set="dark">${ICONS.moon} Tối</button>
      </div>
    </div>

    <div class="card">
      <h2 class="card-title" style="margin-bottom:6px;">${ICONS.calendar} Nhắc tập hằng ngày (.ics)</h2>
      <p class="muted" style="margin:0 0 10px;">
        Xuất file lịch chuẩn <code>.ics</code> kèm tên buổi tập từng ngày đến 05/02/2027 và thông báo trước 15 phút cho Lịch iPhone / Android.
      </p>
      <div style="display:flex;gap:8px;align-items:center;">
        <div class="form-field" style="flex:1;">
          <label class="form-label" for="inputReminderTime">Giờ nhắc (UTC+7)</label>
          <input type="time" id="inputReminderTime" class="field-input" value="${esc(state.settings.reminderTime)}" />
        </div>
        <button type="button" class="btn btn-primary" style="margin-top:18px;" id="btnDownloadIcs">${ICONS.download} Xuất .ics</button>
      </div>
    </div>

    <div class="card">
      <div class="card-header" style="margin-bottom:6px;">
        <h2 class="card-title">AI Coach (Đánh giá ngày & Chủ nhật)</h2>
        <span class="badge ${state.settings.geminiApiKey ? 'badge-green' : ''}">${state.settings.geminiApiKey ? 'Offline + Gemini' : 'Offline sẵn có'}</span>
      </div>
      <p class="muted" style="margin:0 0 10px;">
        App có sẵn bộ <strong>AI Coach chạy offline</strong> tự đánh giá reps, mức tải, cardio mỗi ngày và tổng kết cả tuần vào Chủ nhật. Nếu muốn phân tích sâu hơn bằng Google Gemini, bạn có thể nhập API Key bên dưới (tùy chọn, chỉ lưu trên máy bạn).
      </p>
      <div style="display:flex;gap:8px;align-items:center;">
        <input type="password" id="inputGeminiKey" class="field-input" placeholder="Dán Gemini API Key (không bắt buộc)..." value="${esc(state.settings.geminiApiKey)}" style="flex:1;" autocomplete="off" />
        <button type="button" class="btn btn-secondary btn-sm" id="btnSaveGeminiKey">Lưu</button>
      </div>
    </div>

    <div class="card">
      <div class="card-header" style="margin-bottom:6px;">
        <h2 class="card-title">Sao lưu & Khôi phục (ZIP)</h2>
        ${backupDue ? `<span class="badge badge-amber">Nên sao lưu</span>` : `<span class="badge badge-green">Ổn định</span>`}
      </div>
      <p class="muted" style="margin:0 0 8px;">
        Đóng gói toàn bộ lịch sử tập, cân nặng, đánh giá tuần và ảnh/video thành 1 file <code>.zip</code>. Nhắc sao lưu mỗi tuần.
      </p>
      <div class="small-muted" style="margin-bottom:10px;">
        Sao lưu gần nhất: <strong>${esc(lastBackupText)}</strong>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;">
        <button type="button" class="btn btn-primary btn-full" id="btnExportZip">${ICONS.download} Xuất file sao lưu (.zip)</button>
        <button type="button" class="btn btn-secondary btn-full" id="btnImportZip">${ICONS.upload} Nhập & Khôi phục (.zip)</button>
      </div>
    </div>

    <div class="card">
      <h2 class="card-title" style="margin-bottom:8px;">Lưu trữ Offline & PWA</h2>
      <div class="list-row">
        <span class="muted">Múi giờ</span>
        <strong>Asia/Ho_Chi_Minh (UTC+7)</strong>
      </div>
      <div class="list-row">
        <span class="muted">Dữ liệu đã lưu</span>
        <strong>${state.workoutsByDate.size} buổi · ${state.assessments.length} đánh giá · ${state.weightsByDate.size} cân nặng</strong>
      </div>
      <div class="list-row">
        <span class="muted">Dung lượng media</span>
        <strong>${formatBytes(stats.mediaBytes)} (${stats.imageCount} ảnh, ${stats.videoCount} video)</strong>
      </div>
      <div class="list-row">
        <span class="muted">Bộ nhớ bền vững</span>
        <strong>${stats.persisted ? 'Đã bật' : 'Mặc định'}</strong>
      </div>
      <div class="list-row">
        <span class="muted">Chế độ Offline</span>
        <strong>${state.swRegistered ? 'Sẵn sàng' : 'Đang khởi tạo'}</strong>
      </div>
      ${
        !stats.persisted
          ? `<button type="button" class="btn btn-secondary btn-sm btn-full" style="margin-top:8px;" id="btnRequestPersist">Yêu cầu giữ bộ nhớ bền vững</button>`
          : ''
      }
      ${
        state.deferredInstallPrompt
          ? `<button type="button" class="btn btn-primary btn-full" style="margin-top:10px;" id="btnInstallPwa">Cài lên Màn hình chính</button>`
          : `<div class="small-muted" style="margin-top:10px;">
               iPhone (Safari): <em>Chia sẻ → Thêm vào MH chính</em>. Android (Chrome): <em>⋮ → Cài đặt ứng dụng</em>.
             </div>`
      }
    </div>

    <div class="card" style="border-left:3px solid var(--accent);display:flex;flex-direction:column;gap:12px;">
      <div>
        <h3 class="card-title" style="color:var(--accent);margin-bottom:4px;">${ICONS.trash} Xóa tiến độ</h3>
        <p class="small-muted" style="margin:0;">
          Xóa riêng tiến độ của một ngày bất kỳ hoặc xóa toàn bộ dữ liệu từ trước đến giờ.
        </p>
      </div>

      <div style="background:var(--bg-input);border:1px solid var(--border);border-radius:var(--radius-sm);padding:12px;display:flex;flex-direction:column;gap:9px;">
        <div style="font-weight:800;font-size:12.5px;text-transform:uppercase;letter-spacing:0.04em;">1. Xóa theo ngày</div>
        <div style="display:flex;gap:8px;align-items:center;">
          <input type="date" id="inputResetDate" class="field-input" value="${esc(state.selectedDate || state.today)}" style="flex:1;" aria-label="Chọn ngày muốn xóa tiến độ" />
          <button type="button" class="btn btn-secondary btn-sm" id="btnResetDateToday">Hôm nay</button>
        </div>
        <div class="small-muted" id="resetDateSummary"></div>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
          <input type="checkbox" id="chkResetDayMedia" />
          <span>Xóa kèm ảnh/video tập luyện ngày này</span>
        </label>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
          <input type="checkbox" id="chkResetDayWeight" />
          <span>Xóa kèm cân nặng ngày này</span>
        </label>
        <button type="button" class="btn btn-outline-amber btn-sm btn-full" id="btnResetDay">
          Xóa tiến độ ngày đã chọn
        </button>
      </div>

      <div class="divider"></div>

      <div style="display:flex;flex-direction:column;gap:8px;">
        <div style="font-weight:800;font-size:12.5px;text-transform:uppercase;letter-spacing:0.04em;color:var(--accent);">2. Xóa toàn bộ từ trước đến giờ</div>
        <div class="small-muted">
          Xóa sạch tất cả buổi tập, cân nặng, đánh giá tuần và toàn bộ ảnh/video trên máy.
        </div>
        <button type="button" class="btn btn-danger btn-sm btn-full" id="btnResetAll">
          ${ICONS.trash} Xóa toàn bộ tiến độ & dữ liệu
        </button>
      </div>
    </div>
  `;

  // Bind settings events
  container.querySelectorAll('[data-theme-set]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      state.settings.theme = btn.dataset.themeSet;
      applyTheme(state.settings.theme);
      await setSetting('theme', state.settings.theme);
      renderSettingsView();
    });
  });

  const timeInput = container.querySelector('#inputReminderTime');
  timeInput.addEventListener('change', async () => {
    state.settings.reminderTime = timeInput.value || '17:30';
    await setSetting('reminderTime', state.settings.reminderTime);
  });

  container.querySelector('#btnDownloadIcs').addEventListener('click', async () => {
    const t = timeInput.value || '17:30';
    state.settings.reminderTime = t;
    await setSetting('reminderTime', t);
    downloadWorkoutIcs(t);
    showToast(`Đã tạo file lịch nhắc lúc ${t} (.ics)!`, 'success');
  });

  container.querySelector('#btnSaveGeminiKey').addEventListener('click', async () => {
    const key = (container.querySelector('#inputGeminiKey').value || '').trim();
    state.settings.geminiApiKey = key;
    await setSetting('geminiApiKey', key);
    showToast(key ? 'Đã lưu Gemini API Key cục bộ trên máy.' : 'Đã xóa Gemini API Key (dùng AI Offline mặc định).', 'success');
    renderSettingsView();
  });

  container.querySelector('#btnExportZip').addEventListener('click', handleExportZip);
  container.querySelector('#btnImportZip').addEventListener('click', () => {
    document.getElementById('inputZipImport').click();
  });

  const btnPersist = container.querySelector('#btnRequestPersist');
  if (btnPersist) {
    btnPersist.addEventListener('click', async () => {
      state.persistResult = await requestPersistentStorage();
      await refreshStorageStats();
      showToast(
        state.persistResult.persisted
          ? 'Đã bật bộ nhớ bền vững thành công!'
          : 'Trình duyệt sẽ tự cấp bộ nhớ bền vững khi bạn cài ứng dụng ra Màn hình chính.',
        state.persistResult.persisted ? 'success' : 'info',
        4500
      );
      renderSettingsView();
    });
  }

  const btnInstall = container.querySelector('#btnInstallPwa');
  if (btnInstall && state.deferredInstallPrompt) {
    btnInstall.addEventListener('click', async () => {
      state.deferredInstallPrompt.prompt();
      await state.deferredInstallPrompt.userChoice;
      state.deferredInstallPrompt = null;
      renderSettingsView();
    });
  }

  // Xóa tiến độ theo ngày
  const resetDateInput = container.querySelector('#inputResetDate');
  const resetDateSummary = container.querySelector('#resetDateSummary');
  const btnResetDay = container.querySelector('#btnResetDay');

  const updateResetDateSummary = () => {
    const d = resetDateInput.value;
    if (!d) {
      resetDateSummary.textContent = 'Vui lòng chọn ngày.';
      return;
    }
    const st = getDayCompletionStats(d);
    const hasWorkout = state.workoutsByDate.has(d) && st.status !== 'none';
    const dayMediaCount = state.mediaList.filter((m) => m.kind === 'workout' && m.date === d).length;
    const dayWeight = state.weightsByDate.get(d);
    const isTodayTag = d === state.today ? ' (Hôm nay)' : '';

    const parts = [];
    if (hasWorkout) parts.push(`Buổi tập: ${st.handled}/${st.total} bài (${st.percent}%)`);
    if (dayMediaCount > 0) parts.push(`${dayMediaCount} ảnh/video`);
    if (dayWeight) parts.push(`Cân nặng ${dayWeight.weightKg} kg`);

    resetDateSummary.innerHTML = parts.length > 0
      ? `Dữ liệu ngày <strong>${formatDateVN(d)}${isTodayTag}</strong>: ${esc(parts.join(' · '))}`
      : `Ngày <strong>${formatDateVN(d)}${isTodayTag}</strong>: Chưa có dữ liệu tiến độ nào.`;
    btnResetDay.textContent = d === state.today
      ? 'Xóa tiến độ hôm nay'
      : `Xóa tiến độ ngày ${formatShortVN(d)}`;
  };

  updateResetDateSummary();
  resetDateInput.addEventListener('change', updateResetDateSummary);
  container.querySelector('#btnResetDateToday').addEventListener('click', () => {
    resetDateInput.value = state.today;
    updateResetDateSummary();
  });

  btnResetDay.addEventListener('click', async () => {
    const d = resetDateInput.value;
    if (!d) {
      showToast('Vui lòng chọn ngày muốn xóa.', 'warn');
      return;
    }
    const delMedia = container.querySelector('#chkResetDayMedia').checked;
    const delWeight = container.querySelector('#chkResetDayWeight').checked;

    const hasWorkout = state.workoutsByDate.has(d);
    const dayMedia = state.mediaList.filter((m) => m.kind === 'workout' && m.date === d);
    const hasWeight = state.weightsByDate.has(d);

    if (!hasWorkout && (!delMedia || dayMedia.length === 0) && (!delWeight || !hasWeight)) {
      showToast(`Ngày ${formatDateVN(d)} không có dữ liệu nào để xóa.`, 'info');
      return;
    }

    const extraDesc = [
      delMedia && dayMedia.length ? `${dayMedia.length} ảnh/video` : '',
      delWeight && hasWeight ? 'cân nặng' : '',
    ].filter(Boolean);
    const label = d === state.today ? `hôm nay (${formatDateVN(d)})` : `ngày ${formatDateVN(d)}`;
    const confirmMsg = `Xóa tiến độ tập luyện của ${label}${extraDesc.length ? ` kèm ${extraDesc.join(' và ')}` : ''}?`;
    if (!confirm(confirmMsg)) return;

    if (saveTimers.has(d)) {
      clearTimeout(saveTimers.get(d));
      saveTimers.delete(d);
    }
    await deleteWorkout(d);
    state.workoutsByDate.delete(d);

    if (delMedia && dayMedia.length > 0) {
      for (const m of dayMedia) {
        await deleteMedia(m.id);
        state.mediaById.delete(m.id);
      }
      const deletedIds = new Set(dayMedia.map((m) => m.id));
      state.mediaList = state.mediaList.filter((m) => !deletedIds.has(m.id));
      await refreshStorageStats();
    }

    if (delWeight && hasWeight) {
      await deleteWeight(d);
      state.weightsByDate.delete(d);
    }

    if (d === state.today) {
      timer.stop(true);
    }

    showToast(`Đã xóa tiến độ ${label}!`, 'warn');
    renderSettingsView();
  });

  // Xóa toàn bộ từ trước đến giờ
  container.querySelector('#btnResetAll').addEventListener('click', async () => {
    if (!confirm('Bạn chắc chắn muốn XÓA TOÀN BỘ lịch sử tập luyện, cân nặng, đánh giá tuần và ảnh/video từ trước đến giờ?')) return;
    if (!confirm('Xác nhận lần cuối: dữ liệu chưa sao lưu ZIP sẽ không thể khôi phục!')) return;
    for (const t of saveTimers.values()) clearTimeout(t);
    saveTimers.clear();
    timer.stop(true);
    await clearAllData();
    await loadAllData();
    showToast('Đã xóa toàn bộ tiến độ và dữ liệu trên máy.', 'warn');
    renderActiveView();
  });
}

// ============================================================================
// Optional Gemini AI Deep Analysis Handlers
// ============================================================================
async function handleRunGeminiDaily(dateStr) {
  const plan = getWorkoutPlanForDate(dateStr);
  const rec = getOrInitWorkoutRecord(dateStr, plan);
  const activeExercises = getActiveExercisesForDay(plan, rec);
  const analysis = analyzeDailyWorkout({
    dateStr,
    plan,
    activeExercises,
    workoutRec: rec,
    allWorkoutsMap: state.workoutsByDate,
    getRuntimeMeta: getExerciseRuntimeMeta,
  });

  if (!analysis.hasData || !analysis.promptContext) {
    showToast('Cần tick ít nhất 1 set để AI phân tích buổi tập.', 'warn');
    return;
  }

  const cacheKey = `daily_${dateStr}`;
  state.aiLoadingKey = cacheKey;
  renderActiveView();
  try {
    const text = await requestGeminiCoach({
      apiKey: state.settings.geminiApiKey,
      mode: 'daily',
      promptContext: analysis.promptContext,
    });
    state.settings.aiFeedbackCache[cacheKey] = text;
    await setSetting('aiFeedbackCache', state.settings.aiFeedbackCache);
    showToast('Đã nhận phân tích từ Gemini AI.', 'success');
  } catch (err) {
    showToast(err.message || 'Không gọi được Gemini AI.', 'error', 4500);
  } finally {
    state.aiLoadingKey = null;
    renderActiveView();
  }
}

async function handleRunGeminiWeekly(refDateStr) {
  const report = analyzeWeeklyProgress({
    referenceDateStr: refDateStr,
    allWorkoutsMap: state.workoutsByDate,
    weightsByDate: state.weightsByDate,
    assessments: state.assessments,
    getWorkoutPlanForDate,
    getActiveExercises: getActiveExercisesForDay,
    getRuntimeMeta: getExerciseRuntimeMeta,
  });

  if (!report.hasData) {
    showToast('Tuần này chưa có dữ liệu để AI tổng kết.', 'warn');
    return;
  }

  const mondayKey = getMondayOfWeek(refDateStr);
  const cacheKey = `weekly_${mondayKey}`;
  state.aiLoadingKey = cacheKey;
  renderActiveView();
  try {
    const text = await requestGeminiCoach({
      apiKey: state.settings.geminiApiKey,
      mode: 'weekly',
      promptContext: report.promptContext,
    });
    state.settings.aiFeedbackCache[cacheKey] = text;
    await setSetting('aiFeedbackCache', state.settings.aiFeedbackCache);
    showToast('Đã nhận tổng kết tuần từ Gemini AI.', 'success');
  } catch (err) {
    showToast(err.message || 'Không gọi được Gemini AI.', 'error', 4500);
  } finally {
    state.aiLoadingKey = null;
    renderActiveView();
  }
}

// ============================================================================
// ZIP Export & Import
// ============================================================================
async function handleExportZip() {
  showToast('Đang đóng gói dữ liệu và ảnh/video thành file ZIP...', 'info', 3500);
  try {
    const [workouts, weights, assessments, mediaList, settings] = await Promise.all([
      getAllWorkouts(),
      getAllWeights(),
      getAllAssessments(),
      getAllMedia(),
      getAllSettings(),
    ]);

    const entries = [];
    const mediaManifest = [];

    for (const m of mediaList) {
      const ext = getExtensionForMime(m.mimeType);
      const filePath = `media/${m.id}.${ext}`;
      entries.push({ name: filePath, data: m.blob });

      let thumbPath = null;
      if (m.thumbBlob) {
        thumbPath = `thumbs/${m.id}.jpg`;
        entries.push({ name: thumbPath, data: m.thumbBlob });
      }

      mediaManifest.push({
        id: m.id,
        date: m.date,
        exerciseId: m.exerciseId,
        exerciseName: m.exerciseName,
        kind: m.kind,
        mediaType: m.mediaType,
        mimeType: m.mimeType,
        size: m.size,
        durationSec: m.durationSec,
        metaSummary: m.metaSummary,
        createdAt: m.createdAt,
        filePath,
        thumbPath,
      });
    }

    const payload = {
      app: 'TapDenTetDinhMui2027',
      version: 1,
      exportedAt: new Date().toISOString(),
      timezone: APP_CONFIG.timezone,
      workouts,
      weights,
      assessments,
      settings,
      mediaManifest,
    };

    entries.unshift({
      name: 'backup.json',
      data: JSON.stringify(payload, null, 2),
    });

    const zipBlob = await createZipBlob(entries);
    const url = URL.createObjectURL(zipBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tap-tet-2027-backup-${state.today}.zip`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2500);

    state.settings.lastBackupAt = Date.now();
    await setSetting('lastBackupAt', state.settings.lastBackupAt);
    showToast(`Xuất sao lưu thành công (${formatBytes(zipBlob.size)})!`, 'success', 4000);
    renderActiveView();
  } catch (err) {
    console.error(err);
    showToast(`Lỗi khi xuất ZIP: ${err.message}`, 'error', 5000);
  }
}

async function handleImportZip(file) {
  if (!file) return;
  showToast('Đang đọc file sao lưu ZIP...', 'info', 2500);

  try {
    const filesMap = await readZipFile(file);
    const jsonBytes = filesMap.get('backup.json');
    if (!jsonBytes) {
      throw new Error('Không tìm thấy backup.json trong file ZIP.');
    }

    const payload = JSON.parse(new TextDecoder('utf-8').decode(jsonBytes));
    if (!payload || payload.app !== 'TapDenTetDinhMui2027') {
      throw new Error('File ZIP không đúng định dạng sao lưu của ứng dụng Tập Tết 2027.');
    }

    const summary = `${(payload.workouts || []).length} buổi tập, ${(payload.assessments || []).length} đánh giá tuần, ${(payload.weights || []).length} cân nặng và ${(payload.mediaManifest || []).length} ảnh/video`;
    if (!confirm(`Khôi phục bản sao lưu gồm ${summary}?\nLưu ý: Dữ liệu hiện tại trên máy sẽ được thay thế hoàn toàn.`)) {
      return;
    }

    await clearAllData();

    for (const w of payload.workouts || []) {
      await saveWorkout(w);
    }
    for (const wt of payload.weights || []) {
      await saveWeight(wt.date, wt.weightKg, wt.note || '');
    }
    for (const a of payload.assessments || []) {
      await saveAssessment(a);
    }
    if (payload.settings && typeof payload.settings === 'object') {
      for (const [k, v] of Object.entries(payload.settings)) {
        await setSetting(k, v);
      }
    }

    for (const meta of payload.mediaManifest || []) {
      const bin = filesMap.get(meta.filePath);
      if (!bin) continue;
      const blob = new Blob([bin], { type: meta.mimeType || 'application/octet-stream' });
      let thumbBlob = null;
      if (meta.thumbPath && filesMap.has(meta.thumbPath)) {
        thumbBlob = new Blob([filesMap.get(meta.thumbPath)], { type: 'image/jpeg' });
      }
      await saveMedia({
        id: meta.id,
        date: meta.date,
        exerciseId: meta.exerciseId,
        exerciseName: meta.exerciseName,
        kind: meta.kind,
        mediaType: meta.mediaType,
        mimeType: meta.mimeType,
        size: blob.size,
        durationSec: meta.durationSec ?? null,
        blob,
        thumbBlob,
        metaSummary: meta.metaSummary || '',
        createdAt: meta.createdAt || Date.now(),
      });
    }

    await setSetting('lastBackupAt', Date.now());
    await loadAllData();
    showToast(`Khôi phục thành công (${summary})!`, 'success', 4500);
    renderActiveView();
  } catch (err) {
    console.error(err);
    showToast(`Không thể nhập ZIP: ${err.message}`, 'error', 5500);
  }
}

// ============================================================================
// Global Event Wiring & Initialization
// ============================================================================
function wireGlobalEvents() {
  // Bottom tab navigation
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTab = btn.dataset.tab;
      renderActiveView();
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
  });

  // Quick theme button
  document.getElementById('btnQuickTheme').addEventListener('click', cycleTheme);

  // System theme live listener
  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (state.settings.theme === 'auto') applyTheme('auto');
    });
  }

  // Modal backdrop click to close
  document.getElementById('modalBackdrop').addEventListener('click', (ev) => {
    if (ev.target.id === 'modalBackdrop') closeModal();
  });

  // Escape key closes modal
  window.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && !document.getElementById('modalBackdrop').classList.contains('hidden')) {
      closeModal();
    }
  });

  // Rest / Warm-up timer controls
  document.getElementById('btnTimerMinus').addEventListener('click', () => timer.adjust(-15));
  document.getElementById('btnTimerPlus').addEventListener('click', () => timer.adjust(15));
  document.getElementById('btnTimerPause').addEventListener('click', () => timer.togglePause());
  document.getElementById('btnTimerStop').addEventListener('click', () => timer.stop(true));

  // Hidden file inputs for workout media
  ['inputCameraPhoto', 'inputCameraVideo', 'inputPickMedia'].forEach((id) => {
    const inp = document.getElementById(id);
    inp.addEventListener('change', async () => {
      const file = inp.files && inp.files[0];
      inp.value = '';
      if (file) await handleWorkoutMediaFileSelected(file);
    });
  });

  // Hidden file inputs for assessment photos
  ['inputAssessmentPhoto', 'inputAssessmentCamera'].forEach((id) => {
    const inp = document.getElementById(id);
    inp.addEventListener('change', async () => {
      const file = inp.files && inp.files[0];
      inp.value = '';
      if (file) await handleAssessmentPhotoSelected(file);
    });
  });

  // Hidden file input for ZIP import
  const zipInput = document.getElementById('inputZipImport');
  zipInput.addEventListener('change', async () => {
    const file = zipInput.files && zipInput.files[0];
    zipInput.value = '';
    if (file) await handleImportZip(file);
  });

  // PWA install prompt capture
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    if (state.activeTab === 'settings') renderSettingsView();
  });

  // Tự cập nhật ngày nếu sang ngày mới theo giờ Việt Nam khi mở lại tab
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      const freshToday = getTodayVN();
      if (freshToday !== state.today) {
        const wasOnOldToday = state.selectedDate === state.today;
        state.today = freshToday;
        if (wasOnOldToday) state.selectedDate = freshToday;
        renderActiveView();
      }
    }
  });
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });

    const reg = await navigator.serviceWorker.register('./sw.js', {
      scope: './',
      updateViaCache: 'none',
    });
    reg.update().catch(() => {});
    state.swRegistered = true;
    if (state.activeTab === 'settings') renderSettingsView();
  } catch (err) {
    console.warn('Service Worker registration skipped/failed:', err);
  }
}

async function init() {
  try {
    await openDB();
    state.persistResult = await requestPersistentStorage();
    await loadAllData();
    wireGlobalEvents();
    renderActiveView();
    registerServiceWorker();
  } catch (err) {
    console.error('App initialization failed:', err);
    document.getElementById('view-today').innerHTML = `
      <div class="card">
        <h2 class="card-title">Không thể khởi động cơ sở dữ liệu</h2>
        <p class="muted">Trình duyệt có thể đang chặn IndexedDB (ví dụ chế độ Ẩn danh). Hãy mở bằng trình duyệt thường để lưu dữ liệu offline.</p>
      </div>
    `;
  }
}

init();
