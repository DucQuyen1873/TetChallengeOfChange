/**
 * AI Coach phân tích buổi tập hằng ngày & tổng kết cả tuần vào Chủ nhật.
 * - Hoạt động 100% offline bằng bộ phân tích dữ liệu thực tế (reps, tải, độ tụt sức, cardio, cân nặng, đau/khó chịu).
 * - Tùy chọn nâng cao: nếu người dùng nhập Gemini API Key trong Cài đặt, có thể bấm phân tích sâu bằng Gemini AI.
 */

import {
  addDays,
  formatShortVN,
  getDayCodeVN,
  getMondayOfWeek,
  getPhaseForDate,
  getTrainingWeekInfo,
  getWeekDates,
} from './date-phase.js';

function parseNum(v) {
  if (v === null || v === undefined || v === '') return NaN;
  const n = Number(String(v).replace(',', '.').trim());
  return Number.isFinite(n) ? n : NaN;
}

function sumValidNums(sets, field = 'reps') {
  let total = 0;
  for (const s of sets) {
    const n = parseNum(s[field]);
    if (Number.isFinite(n) && n > 0) total += n;
  }
  return Number.isInteger(total) ? total : Number(total.toFixed(2));
}

export function formatPace(mins, km) {
  if (!Number.isFinite(mins) || !Number.isFinite(km) || mins <= 0 || km <= 0) return '';
  const totalSec = Math.round((mins / km) * 60);
  const pMin = Math.floor(totalSec / 60);
  const pSec = totalSec % 60;
  return `${pMin}:${String(pSec).padStart(2, '0')}/km`;
}

function findPrevLoggedExercise(allWorkoutsMap, exerciseId, beforeDateStr, cardioChoice = null) {
  const dates = Array.from(allWorkoutsMap.keys())
    .filter((d) => d < beforeDateStr)
    .sort()
    .reverse();

  for (const d of dates) {
    const w = allWorkoutsMap.get(d);
    const es = w && w.exercises && w.exercises[exerciseId];
    if (!es || es.painSkipped) continue;
    if (exerciseId === 'cardio-interval' && cardioChoice && es.cardioChoice !== cardioChoice) {
      continue;
    }
    const doneSets = (es.sets || []).filter((s) => s.done || (s.reps !== '' && s.reps !== undefined));
    if (doneSets.length > 0) {
      return { date: d, exState: es, sets: doneSets };
    }
  }
  return null;
}

function extractPrimaryLoad(sets) {
  const loads = sets.map((s) => (s.load || '').trim()).filter(Boolean);
  return loads.length ? loads[loads.length - 1] : '';
}

/**
 * Đánh giá AI cho một buổi tập trong ngày
 */
export function analyzeDailyWorkout({
  dateStr,
  plan,
  activeExercises,
  workoutRec,
  allWorkoutsMap,
  getRuntimeMeta,
}) {
  const totalExercises = activeExercises.length;
  let completedExercises = 0;
  let painSkippedExercises = 0;
  let totalDoneSets = 0;
  let totalTargetSets = 0;
  let totalStrengthReps = 0;
  let totalJumpReps = 0;
  let totalRunMins = 0;
  let totalRunKm = 0;
  let extraSetsAdded = 0;

  const highlights = [];
  const improvements = [];
  const nextAdvice = [];
  const exerciseSummaries = [];

  for (const ex of activeExercises) {
    const es = workoutRec && workoutRec.exercises ? workoutRec.exercises[ex.id] : null;
    const meta = getRuntimeMeta(ex, es);
    totalTargetSets += meta.targetSets;

    if (!es) continue;

    if (es.painSkipped) {
      painSkippedExercises += 1;
      const noteStr = es.painNote ? ` ("${es.painNote}")` : '';
      highlights.push(`Xử lý an toàn: dừng sớm bài ${ex.name}${noteStr} để bảo vệ khớp.`);
      nextAdvice.push(`Buổi tới kiểm tra kỹ khớp trước khi vào ${ex.name}; giảm tải hoặc khởi động kỹ hơn nếu còn cấn.`);
      exerciseSummaries.push({ name: ex.name, status: 'pain_skipped', note: es.painNote || '' });
      continue;
    }

    const activeSets = (es.sets || []).slice(0, meta.targetSets);
    const doneSets = activeSets.filter((s) => s.done);
    totalDoneSets += doneSets.length;

    const isExDone = doneSets.length >= meta.targetSets && meta.targetSets > 0;
    if (isExDone) completedExercises += 1;
    if (meta.targetSets > meta.minSets) {
      extraSetsAdded += meta.targetSets - meta.minSets;
    }

    if (doneSets.length === 0) continue;

    const numericReps = doneSets.map((s) => parseNum(s.reps)).filter((n) => Number.isFinite(n) && n > 0);
    const loadText = extractPrimaryLoad(doneSets);

    // 1. Phân tích Cardio (Nhảy dây / Chạy bộ)
    if (ex.inputType === 'cardio_choice') {
      const prev = findPrevLoggedExercise(allWorkoutsMap, ex.id, dateStr, es.cardioChoice);
      if (meta.isDurationSum) {
        const mins = sumValidNums(doneSets, 'reps');
        const km = sumValidNums(doneSets, 'km');
        totalRunMins += mins;
        totalRunKm = Number((totalRunKm + km).toFixed(2));
        const paceStr = formatPace(mins, km);
        const paceMinPerKm = mins > 0 && km > 0 ? mins / km : null;

        const prevMins = prev ? sumValidNums(prev.sets, 'reps') : 0;
        const prevKm = prev ? sumValidNums(prev.sets, 'km') : 0;
        const prevPace = prevMins > 0 && prevKm > 0 ? prevMins / prevKm : null;

        if (mins > 0 || km > 0) {
          const statDesc = [
            mins > 0 ? `${mins} phút` : '',
            km > 0 ? `${km} km` : '',
            paceStr ? `pace ${paceStr}` : '',
          ].filter(Boolean).join(' · ');

          if (prevKm > 0 && km > prevKm) {
            const diffKm = Number((km - prevKm).toFixed(2));
            highlights.push(`Chạy bộ: ${statDesc} (+${diffKm} km so với ${formatShortVN(prev.date)}).`);
          } else if (prevMins > 0 && km === 0 && mins > prevMins) {
            highlights.push(`Chạy bộ: ${statDesc} (+${mins - prevMins} phút so với ${formatShortVN(prev.date)}).`);
          } else {
            highlights.push(`Hoàn thành Chạy bộ: ${statDesc}${doneSets.length > 1 ? ` (${doneSets.length} lượt)` : ''}.`);
          }

          if (paceMinPerKm && prevPace) {
            const diffSec = Math.round((prevPace - paceMinPerKm) * 60);
            if (diffSec >= 10) {
              highlights.push(`Tốc độ chạy cải thiện: nhanh hơn ${diffSec}s/km so với lần trước (${formatShortVN(prev.date)}).`);
            } else if (diffSec <= -25) {
              improvements.push(`Pace hôm nay chậm hơn ${Math.abs(diffSec)}s/km so với lần trước — kiểm tra mệt mỏi chân hoặc giấc ngủ.`);
            }
          }

          if (paceMinPerKm) {
            if (paceMinPerKm < 5.5) {
              nextAdvice.push(`Pace ${paceStr} khá nhanh (cường độ cao) — nhớ đi bộ thả lỏng 5 phút và giãn kỹ bắp chân, đùi sau để không ảnh hưởng buổi chân.`);
            } else if (paceMinPerKm >= 5.5 && paceMinPerKm <= 8.5 && (mins >= 25 || km >= 4)) {
              highlights.push(`Nhịp chạy aerobic (${paceStr}) rất hợp lý để đốt mỡ và xây nền sức bền mà vẫn hồi phục tốt cho buổi Calis.`);
            } else if (paceMinPerKm > 8.5 && km > 0) {
              nextAdvice.push(`Nhịp chạy nhẹ nhàng (${paceStr}) rất an toàn cho khớp; khi thở êm hơn có thể tăng nhẹ guồng chân thêm 10–15s/km.`);
            }
          }

          if (km >= 5 || mins >= 40) {
            nextAdvice.push(`Quãng đường chạy khá dài (${km > 0 ? `${km} km` : `${mins} phút`}) — nhớ bù đủ nước, điện giải và ưu tiên ngủ đủ giấc tối nay.`);
          } else if (mins > 0 && mins < 15 && km < 2) {
            nextAdvice.push('Thời lượng chạy hơi ngắn (< 15 phút); buổi tới thử kéo dài thêm 3–5 phút ở nhịp thở đều.');
          } else if (mins > 0 && km === 0) {
            improvements.push('Chưa nhập quãng đường (km) cho bài Chạy bộ — thêm số km để AI tính pace và đánh giá tốc độ chính xác hơn.');
          }
        }
        exerciseSummaries.push({
          name: 'Chạy bộ',
          sets: doneSets.length,
          totalMins: mins,
          totalKm: km,
          pacePerKm: paceStr || null,
        });
      } else {
        const reps = sumValidNums(doneSets);
        totalJumpReps += reps;
        const prevReps = prev ? sumValidNums(prev.sets) : 0;
        if (reps > 0) {
          if (prevReps > 0 && reps > prevReps) {
            highlights.push(`Nhảy dây đạt tổng ${reps} reps (+${reps - prevReps} reps so với ${formatShortVN(prev.date)}).`);
          } else if (prevReps > 0 && reps < prevReps) {
            improvements.push(`Nhảy dây tổng ${reps} reps (thấp hơn lần trước ${prevReps - reps} reps) — kiểm tra độ mỏi cổ chân hoặc thêm 15s nghỉ.`);
          } else {
            highlights.push(`Hoàn thành Nhảy dây tổng ${reps} reps qua ${doneSets.length} set.`);
          }
        }
        exerciseSummaries.push({ name: 'Nhảy dây', sets: doneSets.length, totalReps: reps, load: loadText });
      }
      continue;
    }

    // 2. Phân tích bài thời gian đơn (đi bộ, mobility, giãn cơ)
    if (meta.isSingleDuration) {
      const mins = sumValidNums(doneSets);
      if (ex.id.includes('walk')) totalRunMins += mins;
      exerciseSummaries.push({ name: ex.name, status: 'done', mins });
      continue;
    }

    // 3. Phân tích bài Sức mạnh / Core (reps & mức tải)
    const exTotalReps = numericReps.reduce((a, b) => a + b, 0);
    totalStrengthReps += exTotalReps;

    const prev = findPrevLoggedExercise(allWorkoutsMap, ex.id, dateStr);
    const prevReps = prev ? sumValidNums(prev.sets) : 0;
    const prevLoad = prev ? extractPrimaryLoad(prev.sets) : '';

    exerciseSummaries.push({
      name: ex.name,
      doneSets: doneSets.length,
      targetSets: meta.targetSets,
      repsList: numericReps,
      totalReps: exTotalReps,
      load: loadText,
      targetRange: `${ex.minReps}-${ex.maxReps}`,
    });

    if (numericReps.length === 0) {
      improvements.push(`${ex.name} đã tick nhưng chưa nhập số reps — nhớ điền số reps để AI theo dõi tiến bộ chính xác.`);
      continue;
    }

    const allHitMax = isExDone && ex.maxReps > 1 && numericReps.length >= meta.targetSets && numericReps.every((r) => r >= ex.maxReps);
    const anyBelowMin = ex.minReps > 1 && numericReps.some((r) => r < ex.minReps);
    const firstRep = numericReps[0];
    const lastRep = numericReps[numericReps.length - 1];
    const dropRatio = numericReps.length >= 2 && firstRep > 0 ? (firstRep - lastRep) / firstRep : 0;

    if (allHitMax) {
      highlights.push(`${ex.name}: chạm trần ${ex.maxReps} reps ở cả ${meta.targetSets} set (${loadText || 'tải hiện tại'}).`);
      nextAdvice.push(
        plan.phase.setRule === 'full_overload'
          ? `${ex.name} đã đạt trần — buổi tới tăng lực dây kháng lực hoặc thêm tải balo ngay.`
          : `${ex.name} đã chạm mức tối đa — buổi tới nâng độ khó (dây nặng hơn / thêm tải balo / hạ chậm 3s).`
      );
    } else if (prev && prevLoad && loadText && loadText.toLowerCase() !== prevLoad.toLowerCase()) {
      highlights.push(`${ex.name}: đổi mức tải từ "${prevLoad}" → "${loadText}" (${numericReps.join(', ')} reps).`);
    } else if (prev && prevReps > 0 && exTotalReps > prevReps) {
      highlights.push(`${ex.name}: tăng +${exTotalReps - prevReps} tổng reps so với ${formatShortVN(prev.date)} (${numericReps.join(', ')}).`);
    }

    if (anyBelowMin) {
      improvements.push(`${ex.name}: có set dưới mốc tối thiểu (${ex.minReps} reps) với mức "${loadText || 'hiện tại'}".`);
      nextAdvice.push(`Với ${ex.name}, thử giảm nhẹ lực dây/tải hoặc nghỉ đủ ${meta.restSec}s để giữ RIR ~2 và đạt từ ${ex.minReps} reps trở lên.`);
    }

    if (dropRatio >= 0.35 && numericReps.length >= 2) {
      improvements.push(`${ex.name}: tụt reps khá mạnh từ set đầu (${firstRep}) xuống set cuối (${lastRep}).`);
      nextAdvice.push(`Set 1 của ${ex.name} đừng đẩy sát thất bại; giữ dư 2 reps (RIR 2) và nghỉ trọn ${meta.restSec}s để các set sau đều hơn.`);
    }
  }

  // Khởi động
  if (plan.showWarmup && totalDoneSets > 0 && !workoutRec?.warmupDone) {
    improvements.push('Chưa đánh dấu Khởi động 5 phút trước buổi sức mạnh.');
  }

  // Thêm set vượt lịch
  if (extraSetsAdded > 0) {
    highlights.push(`Chủ động tập thêm +${extraSetsAdded} set vượt mức cơ bản của giai đoạn.`);
  }

  const hasData = totalDoneSets > 0 || painSkippedExercises > 0;
  if (!hasData) {
    return {
      hasData: false,
      score: 0,
      verdict: 'Chưa có dữ liệu buổi tập',
      metrics: {
        completedExercises: 0,
        totalExercises,
        totalDoneSets: 0,
        totalStrengthReps: 0,
        totalJumpReps: 0,
        totalRunMins: 0,
        totalRunKm: 0,
      },
      highlights: [],
      improvements: [],
      nextAdvice: ['Hoàn thành các set kèm nhập số reps và mức tải — AI sẽ tự động phân tích ngay sau buổi tập.'],
      promptContext: null,
    };
  }

  // Tính điểm đánh giá buổi tập (0-100)
  const completionRatio = totalExercises > 0 ? (completedExercises + painSkippedExercises) / totalExercises : 0;
  let score = Math.round(completionRatio * 75);
  if (plan.showWarmup ? workoutRec?.warmupDone : true) score += 10;
  if (highlights.length > 0) score += 10;
  if (improvements.length === 0) score += 5;
  score = Math.max(25, Math.min(100, score));

  let verdict = 'Đang thực hiện';
  if (completionRatio >= 1) {
    if (painSkippedExercises > 0) verdict = 'Hoàn thành an toàn';
    else if (score >= 92) verdict = 'Buổi tập xuất sắc';
    else if (score >= 82) verdict = 'Tăng tiến ổn định';
    else verdict = 'Hoàn thành đủ bài';
  }

  if (highlights.length === 0 && completionRatio >= 1) {
    highlights.push(`Hoàn thành trọn vẹn ${completedExercises}/${totalExercises} bài với tổng ${totalDoneSets} set.`);
  }
  if (nextAdvice.length === 0) {
    nextAdvice.push('Giữ nguyên mức tải ổn định, ưu tiên kỹ thuật chuẩn và tăng thêm 1–2 reps ở buổi lặp lại tiếp theo.');
  }

  return {
    hasData: true,
    score,
    verdict,
    metrics: {
      completedExercises,
      totalExercises,
      painSkippedExercises,
      totalDoneSets,
      totalTargetSets,
      totalStrengthReps,
      totalJumpReps,
      totalRunMins,
      totalRunKm,
    },
    highlights: highlights.slice(0, 5),
    improvements: improvements.slice(0, 4),
    nextAdvice: nextAdvice.slice(0, 4),
    promptContext: {
      date: dateStr,
      dayTitle: `${plan.dayCode} – ${plan.title}`,
      phase: `${plan.phase.name} (${plan.phase.dateLabel})`,
      warmupDone: Boolean(workoutRec?.warmupDone),
      completion: `${completedExercises + painSkippedExercises}/${totalExercises}`,
      totalDoneSets,
      totalStrengthReps,
      totalJumpReps,
      totalRunMins,
      totalRunKm,
      exercises: exerciseSummaries,
    },
  };
}

/**
 * Đánh giá AI tổng kết cả tuần (hiển thị nổi bật vào Chủ nhật & trong tab Tiến bộ)
 */
export function analyzeWeeklyProgress({
  referenceDateStr,
  allWorkoutsMap,
  weightsByDate,
  assessments,
  getWorkoutPlanForDate,
  getActiveExercises,
  getRuntimeMeta,
}) {
  const weekDates = getWeekDates(referenceDateStr); // [T2 .. CN]
  const monday = weekDates[0];
  const sunday = weekDates[6];
  const prevWeekDates = getWeekDates(addDays(monday, -7));
  const nextMonday = addDays(monday, 7);

  const weekInfo = getTrainingWeekInfo(referenceDateStr);
  const currentPhase = getPhaseForDate(referenceDateStr);
  const nextWeekPhase = getPhaseForDate(nextMonday);

  const aggregateWeek = (dates) => {
    let completedDays = 0;
    let partialDays = 0;
    let strengthDaysDone = 0;
    let fixedCardioDone = 0;
    let extraCardioDays = 0;
    let totalSets = 0;
    let totalStrengthReps = 0;
    let totalJumpReps = 0;
    let totalRunMins = 0;
    let totalRunKm = 0;
    let pureRunMinsForPace = 0;
    const painLogs = [];
    const maxHitExercises = new Set();
    const liftTotals = new Map(); // exerciseName -> totalReps

    for (const d of dates) {
      const plan = getWorkoutPlanForDate(d);
      const rec = allWorkoutsMap.get(d);
      const activeExs = getActiveExercises(plan, rec);

      if (rec && rec.extraCardioAdded) extraCardioDays += 1;

      let exHandled = 0;
      let exTouched = 0;

      for (const ex of activeExs) {
        const es = rec && rec.exercises ? rec.exercises[ex.id] : null;
        if (!es) continue;

        if (es.painSkipped) {
          exHandled += 1;
          painLogs.push({ date: d, name: ex.name, note: es.painNote || '' });
          continue;
        }

        const meta = getRuntimeMeta(ex, es);
        const sets = (es.sets || []).slice(0, meta.targetSets);
        const doneSets = sets.filter((s) => s.done);
        totalSets += doneSets.length;
        if (doneSets.length > 0) exTouched += 1;

        const exDone = doneSets.length >= meta.targetSets && meta.targetSets > 0;
        if (exDone) exHandled += 1;

        if (ex.inputType === 'cardio_choice') {
          if (ex.isFixedCardio && exDone) fixedCardioDone += 1;
          if (meta.isDurationSum) {
            const m = sumValidNums(doneSets, 'reps');
            const k = sumValidNums(doneSets, 'km');
            totalRunMins += m;
            totalRunKm = Number((totalRunKm + k).toFixed(2));
            if (m > 0 && k > 0) pureRunMinsForPace += m;
          } else {
            totalJumpReps += sumValidNums(doneSets, 'reps');
          }
        } else if (meta.isSingleDuration) {
          if (ex.id.includes('walk')) totalRunMins += sumValidNums(doneSets);
        } else if (doneSets.length > 0) {
          const reps = sumValidNums(doneSets);
          totalStrengthReps += reps;
          liftTotals.set(ex.name, (liftTotals.get(ex.name) || 0) + reps);

          const nums = doneSets.map((s) => parseNum(s.reps)).filter((n) => Number.isFinite(n));
          if (exDone && ex.maxReps > 1 && nums.length >= meta.targetSets && nums.every((r) => r >= ex.maxReps)) {
            maxHitExercises.add(ex.name);
          }
        }
      }

      if (activeExs.length > 0 && exHandled === activeExs.length) {
        completedDays += 1;
        if (plan.isStrength) strengthDaysDone += 1;
      } else if (exHandled > 0 || exTouched > 0) {
        partialDays += 1;
      }
    }

    // Trung bình cân nặng tuần
    const wVals = dates
      .map((d) => weightsByDate.get(d)?.weightKg)
      .filter((n) => Number.isFinite(n));
    const avgWeight = wVals.length ? Number((wVals.reduce((a, b) => a + b, 0) / wVals.length).toFixed(1)) : null;

    return {
      completedDays,
      partialDays,
      strengthDaysDone,
      fixedCardioDone,
      extraCardioDays,
      totalSets,
      totalStrengthReps,
      totalJumpReps,
      totalRunMins,
      totalRunKm,
      avgRunPace: formatPace(pureRunMinsForPace, totalRunKm),
      painLogs,
      maxHitExercises: Array.from(maxHitExercises),
      liftTotals,
      avgWeight,
      weightCount: wVals.length,
    };
  };

  const cur = aggregateWeek(weekDates);
  const prev = aggregateWeek(prevWeekDates);

  const hasData = cur.totalSets > 0 || cur.painLogs.length > 0 || cur.avgWeight !== null;

  const highlights = [];
  const improvements = [];
  const nextWeekPlan = [];

  if (cur.completedDays >= 5) {
    highlights.push(`Kỷ luật rất tốt: hoàn thành ${cur.completedDays}/7 buổi (${cur.strengthDaysDone}/4 buổi sức mạnh).`);
  } else if (cur.completedDays >= 3) {
    highlights.push(`Duy trì đều nhịp với ${cur.completedDays}/7 buổi hoàn thành (${cur.totalSets} set).`);
  } else if (cur.totalSets > 0) {
    improvements.push(`Tuần này mới hoàn thành trọn vẹn ${cur.completedDays}/7 buổi — tuần tới ưu tiên giữ ít nhất 4 buổi sức mạnh (T2, T3, T5, T7).`);
  }

  if (cur.fixedCardioDone === 2) {
    highlights.push(`Hoàn thành đủ 2/2 buổi Cardio cố định T3 & T5${cur.extraCardioDays > 0 ? ` (+${cur.extraCardioDays} buổi cardio thêm)` : ''}.`);
  } else if (cur.totalSets > 0) {
    improvements.push(`Cardio cố định T3 & T5 mới đạt ${cur.fixedCardioDone}/2 buổi.`);
  }

  if (prev.totalStrengthReps > 0 && cur.totalStrengthReps > prev.totalStrengthReps) {
    const pct = Math.round(((cur.totalStrengthReps - prev.totalStrengthReps) / prev.totalStrengthReps) * 100);
    highlights.push(`Tổng khối lượng reps sức mạnh tăng +${pct}% so với tuần trước (${prev.totalStrengthReps} → ${cur.totalStrengthReps} reps).`);
  } else if (prev.totalStrengthReps > 0 && cur.totalStrengthReps < prev.totalStrengthReps * 0.8 && cur.totalStrengthReps > 0) {
    improvements.push(`Khối lượng reps tuần này giảm so với tuần trước (${prev.totalStrengthReps} → ${cur.totalStrengthReps}) — kiểm tra giấc ngủ và phục hồi.`);
  }

  if (cur.totalJumpReps > 0 || cur.totalRunMins > 0 || cur.totalRunKm > 0) {
    const cardioParts = [];
    if (cur.totalJumpReps > 0) cardioParts.push(`${cur.totalJumpReps} reps nhảy dây`);
    if (cur.totalRunKm > 0) {
      cardioParts.push(`${cur.totalRunKm} km (${cur.totalRunMins} phút${cur.avgRunPace ? `, pace TB ${cur.avgRunPace}` : ''})`);
    } else if (cur.totalRunMins > 0) {
      cardioParts.push(`${cur.totalRunMins} phút chạy/đi bộ`);
    }
    highlights.push(`Tổng Cardio cả tuần: ${cardioParts.join(' · ')}.`);
    if (prev.totalRunKm > 0 && cur.totalRunKm > prev.totalRunKm) {
      highlights.push(`Quãng đường chạy tăng +${Number((cur.totalRunKm - prev.totalRunKm).toFixed(2))} km so với tuần trước (${prev.totalRunKm} → ${cur.totalRunKm} km).`);
    }
  }

  if (cur.maxHitExercises.length > 0) {
    highlights.push(`Các bài đã chạm trần reps tối đa: ${cur.maxHitExercises.join(', ')}.`);
    nextWeekPlan.push(`Tuần tới nâng độ khó (tăng dây hoặc thêm tải balo) cho: ${cur.maxHitExercises.join(', ')}.`);
  }

  if (cur.painLogs.length > 0) {
    const names = Array.from(new Set(cur.painLogs.map((p) => p.name))).join(', ');
    improvements.push(`Có ${cur.painLogs.length} lần ghi nhận đau/khó chịu trong tuần (${names}).`);
    nextWeekPlan.push(`Tuần tới theo dõi kỹ cảm giác khớp ở ${names}; ưu tiên khởi động đủ 5 phút và không ép tải.`);
  }

  if (cur.avgWeight !== null) {
    if (prev.avgWeight !== null) {
      const diff = Number((cur.avgWeight - prev.avgWeight).toFixed(1));
      highlights.push(`Cân nặng TB tuần: ${cur.avgWeight} kg (${diff > 0 ? '+' : ''}${diff} kg so với tuần trước).`);
    } else {
      highlights.push(`Cân nặng TB tuần: ${cur.avgWeight} kg (từ ${cur.weightCount} ngày cân).`);
    }
  } else {
    improvements.push('Tuần này chưa ghi cân nặng hằng ngày — nhớ cân buổi sáng để theo dõi xu hướng tuần.');
  }

  // Định hướng chuyển giai đoạn tuần tới
  if (nextWeekPhase.id !== currentPhase.id) {
    nextWeekPlan.push(`Tuần tới bước sang ${nextWeekPhase.name} (${nextWeekPhase.dateLabel}): ${nextWeekPhase.summary}`);
  } else {
    nextWeekPlan.push(`Tiếp tục duy trì nguyên tắc ${currentPhase.name}: ${currentPhase.summary}`);
  }

  // Kiểm tra đánh giá Chủ nhật
  const hasSundayAssessment = assessments.some((a) => a.date >= monday && a.date <= sunday);
  if (!hasSundayAssessment) {
    nextWeekPlan.push('Đừng quên ghi Đánh giá Chủ nhật (reps tốt nhất, vòng ngực/eo & ảnh) và xuất file ZIP sao lưu.');
  }

  let score = 0;
  if (hasData) {
    score = Math.min(
      100,
      Math.round(
        (cur.completedDays / 7) * 55 +
        (cur.strengthDaysDone / 4) * 20 +
        (cur.fixedCardioDone / 2) * 15 +
        (cur.avgWeight !== null ? 5 : 0) +
        (hasSundayAssessment ? 5 : 0)
      )
    );
  }

  let verdict = 'Chưa có dữ liệu tuần';
  if (hasData) {
    if (score >= 85) verdict = 'Tuần tập xuất sắc';
    else if (score >= 65) verdict = 'Tiến độ rất ổn';
    else if (score >= 40) verdict = 'Cần đều lịch hơn';
    else verdict = 'Khởi động nhẹ';
  }

  return {
    hasData,
    weekRange: `${formatShortVN(monday)} – ${formatShortVN(sunday)}`,
    weekLabel: weekInfo.label,
    score,
    verdict,
    summaryStats: {
      completedDays: cur.completedDays,
      partialDays: cur.partialDays,
      strengthDaysDone: cur.strengthDaysDone,
      fixedCardioDone: cur.fixedCardioDone,
      totalSets: cur.totalSets,
      totalStrengthReps: cur.totalStrengthReps,
      totalJumpReps: cur.totalJumpReps,
      totalRunMins: cur.totalRunMins,
      totalRunKm: cur.totalRunKm,
      avgRunPace: cur.avgRunPace,
      avgWeight: cur.avgWeight,
    },
    highlights: highlights.slice(0, 6),
    improvements: improvements.slice(0, 4),
    nextWeekPlan: nextWeekPlan.slice(0, 4),
    promptContext: {
      weekRange: `${monday}..${sunday}`,
      phase: currentPhase.name,
      nextWeekPhase: nextWeekPhase.name,
      completedDays: `${cur.completedDays}/7`,
      strengthDaysDone: `${cur.strengthDaysDone}/4`,
      fixedCardioDone: `${cur.fixedCardioDone}/2`,
      totalSets: cur.totalSets,
      totalStrengthReps: cur.totalStrengthReps,
      prevWeekStrengthReps: prev.totalStrengthReps,
      totalJumpReps: cur.totalJumpReps,
      totalRunMins: cur.totalRunMins,
      totalRunKm: cur.totalRunKm,
      avgRunPace: cur.avgRunPace || null,
      avgWeightKg: cur.avgWeight,
      prevAvgWeightKg: prev.avgWeight,
      maxHitExercises: cur.maxHitExercises,
      painLogs: cur.painLogs,
      liftTotals: Object.fromEntries(cur.liftTotals),
    },
  };
}

/**
 * Tùy chọn gọi Gemini API trực tiếp từ trình duyệt (nếu người dùng tự nhập API key trong Cài đặt)
 */
export async function requestGeminiCoach({ apiKey, mode, promptContext }) {
  if (!apiKey || !apiKey.trim()) {
    throw new Error('Chưa nhập Gemini API Key trong Cài đặt.');
  }
  const systemRole =
    mode === 'weekly'
      ? 'Bạn là HLV Calisthenics & Sức mạnh người Việt, nói chuyện ngắn gọn, thực tế, thẳng thắn, không sáo rỗng. Hãy đọc dữ liệu cả tuần và trả lời đúng 3 mục ngắn: 1) Nhận xét tổng quan tuần qua, 2) Điểm tốt & điểm cần sửa về reps/tải/cardio, 3) Chiến lược cụ thể cho tuần tới. Tối đa 160 từ, tiếng Việt.'
      : 'Bạn là HLV Calisthenics & Sức mạnh người Việt, nói chuyện ngắn gọn, thực tế, thẳng thắn, không sáo rỗng. Hãy đánh giá buổi tập hôm nay dựa trên số set, reps, mức tải và cardio, chỉ rõ bài nào làm tốt và bài nào cần tăng tải hoặc chỉnh nhịp nghỉ. Tối đa 130 từ, tiếng Việt.';

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey.trim())}`;
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `${systemRole}\n\nDữ liệu tập luyện (JSON):\n${JSON.stringify(promptContext)}`,
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.45,
        maxOutputTokens: 450,
      },
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Gemini API lỗi (${resp.status})${errText ? ': kiểm tra lại API key hoặc kết nối mạng.' : ''}`);
  }

  const data = await resp.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error('Không nhận được phản hồi từ Gemini AI.');
  }
  return text.trim();
}
