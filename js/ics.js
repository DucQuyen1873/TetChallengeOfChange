/**
 * Tạo file lịch chuẩn RFC 5545 (.ics) nhắc tập luyện hằng ngày đến Tết Đinh Mùi 06/02/2027.
 * Tương thích tốt với Apple Calendar (iOS/macOS), Google Calendar và Outlook.
 */

import { APP_CONFIG, WEEKLY_SCHEDULE, WEEKDAY_ORDER } from '../data/exercises.js';
import { addDays, getDayOfWeek, getTodayVN } from './date-phase.js';

const ICS_BYDAY = {
  1: 'MO',
  2: 'TU',
  3: 'WE',
  4: 'TH',
  5: 'FR',
  6: 'SA',
  0: 'SU',
};

function escapeIcsText(str) {
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

function formatDateCompact(dateStr) {
  return dateStr.replace(/-/g, '');
}

function formatUtcStamp(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${d}T${hh}${mm}${ss}Z`;
}

/**
 * Tìm ngày đầu tiên >= startDate có đúng thứ targetDow (0..6)
 */
function findFirstOccurrence(startDateStr, targetDow) {
  const curDow = getDayOfWeek(startDateStr);
  const delta = (targetDow - curDow + 7) % 7;
  return addDays(startDateStr, delta);
}

/**
 * Tạo nội dung file .ics dựa trên giờ nhắc do người dùng chọn (HH:MM)
 */
export function buildWorkoutIcs(timeStr = '17:30') {
  const [hhStr = '17', mmStr = '30'] = (timeStr || '17:30').split(':');
  const hh = String(Math.min(23, Math.max(0, Number(hhStr) || 17))).padStart(2, '0');
  const mm = String(Math.min(59, Math.max(0, Number(mmStr) || 30))).padStart(2, '0');

  // Thời lượng buổi tập hiển thị trên lịch: 45 phút
  const totalMin = Number(hh) * 60 + Number(mm) + 45;
  const endH = String(Math.floor(totalMin / 60) % 24).padStart(2, '0');
  const endM = String(totalMin % 60).padStart(2, '0');

  const today = getTodayVN();
  const effectiveStart = today <= APP_CONFIG.programEndDate ? today : APP_CONFIG.programStartDate;
  const dtStamp = formatUtcStamp(new Date());
  // UNTIL theo UTC tương ứng 23:59:59 ngày 05/02/2027 giờ VN (16:59:59 UTC)
  const untilUtc = '20270205T165959Z';

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Tap Den Tet Dinh Mui 2027//PWA//VI',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Tập Đến Tết Đinh Mùi 2027',
    'X-WR-TIMEZONE:Asia/Ho_Chi_Minh',
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Ho_Chi_Minh',
    'BEGIN:STANDARD',
    'DTSTART:19700101T000000',
    'TZOFFSETFROM:+0700',
    'TZOFFSETTO:+0700',
    'TZNAME:+07',
    'END:STANDARD',
    'END:VTIMEZONE',
  ];

  // Tạo 7 sự kiện lặp hàng tuần (T2 -> CN) với đúng tên bài tập từng ngày
  for (const dow of WEEKDAY_ORDER) {
    const day = WEEKLY_SCHEDULE[dow];
    const firstDate = findFirstOccurrence(effectiveStart, dow);
    if (firstDate > APP_CONFIG.programEndDate) continue;

    const exList = day.exercises.map((e) => `• ${e.name}`).join('\n');
    const extraNote = day.isStrength
      ? 'Khởi động 5 phút. Dừng cách thất bại ~2 reps (RIR 2). Xong buổi nhớ chụp ảnh/quay video check-in!'
      : dow === 0
        ? 'Buổi phục hồi + Đánh giá cuối tuần & sao lưu file ZIP!'
        : 'Buổi phục hồi / cardio nhẹ nhàng. Không dồn bù nếu lỡ buổi trước.';

    const description = `${day.dayName} – ${day.title}\n${extraNote}\n\nDanh sách bài:\n${exList}`;

    lines.push(
      'BEGIN:VEVENT',
      `UID:tet2027-workout-${day.dayCode.toLowerCase()}@local.pwa`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART;TZID=Asia/Ho_Chi_Minh:${formatDateCompact(firstDate)}T${hh}${mm}00`,
      `DTEND;TZID=Asia/Ho_Chi_Minh:${formatDateCompact(firstDate)}T${endH}${endM}00`,
      `RRULE:FREQ=WEEKLY;BYDAY=${ICS_BYDAY[dow]};UNTIL=${untilUtc}`,
      `SUMMARY:${escapeIcsText(`💪 Tập ${day.dayCode}: ${day.title} (Đếm ngược Tết)`)}`,
      `DESCRIPTION:${escapeIcsText(description)}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'TRIGGER:-PT15M',
      `DESCRIPTION:${escapeIcsText(`Sắp đến giờ tập ${day.title} — mở app Tập Tết 2027 ngay!`)}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }

  // Sự kiện Mùng 1 Tết Đinh Mùi 06/02/2027
  lines.push(
    'BEGIN:VEVENT',
    'UID:tet2027-mung1@local.pwa',
    `DTSTAMP:${dtStamp}`,
    'DTSTART;VALUE=DATE:20270206',
    'DTEND;VALUE=DATE:20270207',
    `SUMMARY:${escapeIcsText('🧧 Mùng 1 Tết Đinh Mùi — Tổng kết hành trình tập luyện!')}`,
    `DESCRIPTION:${escapeIcsText('Chúc Mừng Năm Mới! Mở app Tập Tết 2027 để xem tổng kết tiến bộ và so sánh ảnh Tuần 1 với hiện tại.')}`,
    'END:VEVENT'
  );

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

/**
 * Kích hoạt tải file .ics về điện thoại/máy tính
 */
export function downloadWorkoutIcs(timeStr = '17:30') {
  const icsContent = buildWorkoutIcs(timeStr);
  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `lich-tap-tet-2027-${timeStr.replace(':', '')}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
