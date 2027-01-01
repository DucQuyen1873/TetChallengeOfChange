import {
  APP_CONFIG,
  PHASES,
  WEEKLY_SCHEDULE,
  getEffectiveSets,
} from '../data/exercises.js';

const VN_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: APP_CONFIG.timezone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const VN_TIME_FORMATTER = new Intl.DateTimeFormat('vi-VN', {
  timeZone: APP_CONFIG.timezone,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/**
 * Lấy chuỗi ngày YYYY-MM-DD hiện tại theo múi giờ Asia/Ho_Chi_Minh.
 * Hỗ trợ tham số URL ?date=YYYY-MM-DD khi cần xem trước một mốc ngày cụ thể.
 */
export function getTodayVN() {
  if (typeof window !== 'undefined' && window.location && window.location.search) {
    const params = new URLSearchParams(window.location.search);
    const override = params.get('date');
    if (override && /^\d{4}-\d{2}-\d{2}$/.test(override)) {
      return override;
    }
  }
  return VN_DATE_FORMATTER.format(new Date());
}

export function getCurrentTimeVN() {
  return VN_TIME_FORMATTER.format(new Date());
}

/**
 * Chuyển YYYY-MM-DD sang timestamp UTC 00:00:00 để tính toán lịch chuẩn xác, không bị lệch múi giờ.
 */
export function dateStrToUtcMs(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function utcMsToDateStr(ms) {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function diffDays(fromDateStr, toDateStr) {
  return Math.round((dateStrToUtcMs(toDateStr) - dateStrToUtcMs(fromDateStr)) / 86400000);
}

export function addDays(dateStr, deltaDays) {
  return utcMsToDateStr(dateStrToUtcMs(dateStr) + deltaDays * 86400000);
}

/**
 * Trả về thứ trong tuần: 0 = CN, 1 = T2, ..., 6 = T7
 */
export function getDayOfWeek(dateStr) {
  return new Date(dateStrToUtcMs(dateStr)).getUTCDay();
}

export function formatDateVN(dateStr) {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${y}`;
}

export function formatShortVN(dateStr) {
  if (!dateStr) return '';
  const [, m, d] = dateStr.split('-');
  return `${d}/${m}`;
}

export function getDayNameVN(dateStr) {
  const names = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
  return names[getDayOfWeek(dateStr)];
}

export function getDayCodeVN(dateStr) {
  const codes = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  return codes[getDayOfWeek(dateStr)];
}

/**
 * Số ngày còn lại đến Mùng 1 Tết Đinh Mùi 06/02/2027 (0 hoặc âm nếu đã đến/qua Tết)
 */
export function getDaysUntilTet(dateStr) {
  return diffDays(dateStr, APP_CONFIG.tetDate);
}

export function isTetOrAfter(dateStr) {
  return dateStr >= APP_CONFIG.tetDate;
}

/**
 * Xác định giai đoạn tập luyện theo mốc ngày
 */
export function getPhaseForDate(dateStr) {
  for (const phase of PHASES) {
    const afterStart = !phase.startDate || dateStr >= phase.startDate;
    const beforeEnd = !phase.endDate || dateStr <= phase.endDate;
    if (afterStart && beforeEnd) {
      return phase;
    }
  }
  return PHASES[PHASES.length - 1];
}

/**
 * Thông tin tuần tập (Tuần 1: từ nay đến hết 03/01/2027, Tuần 2 từ 04/01/2027 ...)
 */
export function getTrainingWeekInfo(dateStr) {
  if (dateStr >= APP_CONFIG.tetDate) {
    return {
      weekNumber: 7,
      totalWeeks: 6,
      label: 'Tết Đinh Mùi',
      subLabel: 'Đã hoàn thành hành trình 6 tuần',
    };
  }
  if (dateStr <= '2027-01-03') {
    return {
      weekNumber: 1,
      totalWeeks: 6,
      label: 'Tuần 1/6',
      subLabel: 'Giai đoạn làm quen (3 set → 2 set đến 03/01)',
    };
  }
  const daysSinceWeek2 = diffDays('2027-01-04', dateStr);
  const weekNumber = Math.floor(daysSinceWeek2 / 7) + 2;
  return {
    weekNumber,
    totalWeeks: 6,
    label: `Tuần ${weekNumber}/6`,
    subLabel: weekNumber === 6 ? 'Tuần giảm tải đón Tết' : `Lộ trình tuần ${weekNumber}/6`,
  };
}

/**
 * Lấy ngày Thứ 2 đầu tuần (chuẩn T2 -> CN) cho một ngày bất kỳ
 */
export function getMondayOfWeek(dateStr) {
  const dow = getDayOfWeek(dateStr); // 0=CN, 1=T2...
  const offset = dow === 0 ? -6 : 1 - dow;
  return addDays(dateStr, offset);
}

/**
 * Lấy mảng 7 ngày [T2, T3, T4, T5, T6, T7, CN] của tuần chứa dateStr
 */
export function getWeekDates(dateStr) {
  const monday = getMondayOfWeek(dateStr);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/**
 * Kiểm tra có đang trong 2 tuần đầu (không thêm diamond push-up)
 */
export function isNoDiamondWindow(dateStr) {
  return dateStr <= APP_CONFIG.noDiamondEndDate;
}

/**
 * Kiểm tra ngày đánh giá định kỳ:
 * Mỗi Chủ nhật (27/12, 03/01, 10/01, 17/01, 24/01, 31/01) và tổng kết 06/02.
 */
export function isWeeklyAssessmentDay(dateStr) {
  if (dateStr === APP_CONFIG.tetDate) return true;
  if (getDayOfWeek(dateStr) === 0) return true;
  return false;
}

/**
 * Gợi ý ngày đánh giá gần nhất (hôm nay nếu là ngày đánh giá, ngược lại trả về Chủ nhật gần nhất hoặc hôm nay)
 */
export function getRecommendedAssessmentDate(todayStr) {
  if (isWeeklyAssessmentDay(todayStr)) return todayStr;
  return todayStr;
}

/**
 * Tạo danh sách các mốc đánh giá chuẩn trong lộ trình
 */
export function getScheduledAssessmentMilestones() {
  return [
    { date: '2026-12-27', label: 'Đánh giá ban đầu (CN 27/12)' },
    { date: '2027-01-03', label: 'Cuối Tuần 1 (CN 03/01)' },
    { date: '2027-01-10', label: 'Cuối Tuần 2 (CN 10/01)' },
    { date: '2027-01-17', label: 'Cuối Tuần 3 (CN 17/01)' },
    { date: '2027-01-24', label: 'Cuối Tuần 4 (CN 24/01)' },
    { date: '2027-01-31', label: 'Cuối Tuần 5 (CN 31/01)' },
    { date: '2027-02-06', label: 'Tổng kết Tết (06/02)' },
  ];
}

/**
 * Tính kế hoạch bài tập cụ thể cho một ngày, đã áp dụng quy tắc giai đoạn
 */
export function getWorkoutPlanForDate(dateStr) {
  const phase = getPhaseForDate(dateStr);
  const dow = getDayOfWeek(dateStr);
  const baseDay = WEEKLY_SCHEDULE[dow];

  const exercises = baseDay.exercises.map((ex) => {
    const effectiveSets = getEffectiveSets(ex, phase);
    return {
      ...ex,
      effectiveSets,
      setsAdjusted: effectiveSets !== ex.baseSets,
    };
  });

  const hasFixedCardio = exercises.some((ex) => ex.isFixedCardio);

  return {
    dateStr,
    phase,
    dayCode: baseDay.dayCode,
    dayName: baseDay.dayName,
    title: baseDay.title,
    subtitle: baseDay.subtitle,
    baseDayTitle: baseDay.title,
    isStrength: baseDay.isStrength,
    showWarmup: baseDay.isStrength,
    showNoDiamondNote: Boolean(baseDay.hasUpperPush && isNoDiamondWindow(dateStr)),
    hasFixedCardio,
    exercises,
  };
}

/**
 * Định dạng mốc reps mục tiêu hiển thị gọn gàng
 */
export function formatRepsTarget(ex) {
  if (ex.inputType === 'cardio_choice') {
    return `${ex.effectiveSets} vòng`;
  }
  const range = ex.minReps === ex.maxReps ? `${ex.minReps}` : `${ex.minReps}–${ex.maxReps}`;
  if (ex.inputType === 'duration') {
    return `${range} ${ex.unit}`;
  }
  if (ex.perSide) {
    return `${ex.effectiveSets}×${range} ${ex.unit}`;
  }
  return `${ex.effectiveSets}×${range}`;
}

/**
 * Format số giây thành mm:ss hoặc Xs
 */
export function formatSeconds(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}
