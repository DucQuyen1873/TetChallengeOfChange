/**
 * Dữ liệu lịch tập, giai đoạn và hướng dẫn kỹ thuật
 * File tách riêng để bạn dễ dàng chỉnh sửa số set, reps, thời gian nghỉ hoặc kỹ thuật.
 */

export const APP_CONFIG = {
  timezone: 'Asia/Ho_Chi_Minh',
  tetDate: '2027-02-06',         // Mùng 1 Tết Đinh Mùi (06/02/2027)
  programStartDate: '2026-12-25', // Bắt đầu ngay giai đoạn Làm quen (3 set -> 2 set) đến 03/01/2027
  programEndDate: '2027-02-05',   // Ngày tập cuối trước Giao thừa
  tetName: 'Mùng 1 Tết Đinh Mùi',
  noDiamondEndDate: '2027-01-10', // Hết 2 tuần đầu (đến 10/01/2027)
  videoMaxRecommendedSec: 15,
  backupReminderDays: 7,
};

/**
 * Các giai đoạn tập luyện theo mốc ngày (giờ Việt Nam)
 */
export const PHASES = [
  {
    id: 'phase-1',
    name: 'Giai đoạn 1: Làm quen',
    shortName: 'Làm quen',
    startDate: null,
    endDate: '2027-01-03',
    dateLabel: 'Đến 03/01/2027',
    summary: 'Các bài 3 set giảm còn 2 set. Tập trung kỹ thuật chuẩn.',
    detail: 'Áp dụng từ nay đến hết 03/01/2027: mọi bài tập mặc định 3 set sẽ tự động giảm còn 2 set. Không thêm diamond push-up trong 2 tuần đầu. Dừng mỗi set cách thất bại khoảng 2 reps.',
    setRule: 'reduce_3_to_2',
    badgeColor: 'blue',
  },
  {
    id: 'phase-2',
    name: 'Giai đoạn 2: Tích lũy Reps',
    shortName: 'Tăng reps',
    startDate: '2027-01-04',
    endDate: '2027-01-17',
    dateLabel: '04/01 – 17/01',
    summary: 'Tập đủ số set tiêu chuẩn, tăng dần số reps qua từng buổi.',
    detail: 'Thực hiện đủ số set theo lịch. Giữ nguyên mức dây/balo ổn định và ưu tiên tăng dần số reps chạm ngưỡng tối đa (vẫn giữ RIR ~2). Tuần 2 (đến 10/01) vẫn chưa thêm diamond push-up.',
    setRule: 'full',
    badgeColor: 'green',
  },
  {
    id: 'phase-3',
    name: 'Giai đoạn 3: Tăng tải & Lực dây',
    shortName: 'Tăng tải',
    startDate: '2027-01-18',
    endDate: '2027-01-31',
    dateLabel: '18/01 – 31/01',
    summary: 'Tăng lực dây kháng lực hoặc tải balo khi đã đạt reps tối đa.',
    detail: 'Khi tất cả các set của một bài đã đạt mức reps tối đa, tăng độ dày dây kháng lực, cầm ngắn dây hơn hoặc thêm sách/chai nước vào balo.',
    setRule: 'full_overload',
    badgeColor: 'orange',
  },
  {
    id: 'phase-4',
    name: 'Giai đoạn 4: Giảm tải đón Tết',
    shortName: 'Giảm tải',
    startDate: '2027-02-01',
    endDate: '2027-02-05',
    dateLabel: '01/02 – 05/02',
    summary: 'Mỗi bài giảm 1 set (tối thiểu 1 set) để phục hồi và sung sức đón Tết.',
    detail: 'Giữ nguyên mức tải tốt nhưng giảm 1 set ở mỗi bài (tối thiểu 1 set) nhằm xả mệt mỏi, giữ độ căng cơ và năng lượng cao nhất cho ngày Mùng 1 Tết.',
    setRule: 'minus_1_min_1',
    badgeColor: 'gold',
  },
  {
    id: 'tet',
    name: 'Mùng 1 Tết Đinh Mùi 2027',
    shortName: 'Đón Tết',
    startDate: '2027-02-06',
    endDate: null,
    dateLabel: 'Từ 06/02/2027',
    summary: 'Chúc Mừng Năm Mới! Tổng kết hành trình tập luyện đến Tết.',
    detail: 'Bạn đã hoàn thành hành trình tập luyện đón Tết Đinh Mùi. Hãy xem lại tổng kết tiến bộ và tận hưởng kỳ nghỉ Tết thật khỏe mạnh!',
    setRule: 'full',
    badgeColor: 'red',
  },
];

/**
 * Bài khởi động 5 phút cho các buổi sức mạnh (T2, T3, T5, T7)
 */
export const WARMUP_ROUTINE = {
  durationSec: 300, // 5 phút
  title: 'Khởi động động 5 phút',
  items: [
    'Xoay kỹ khớp cổ tay, khuỷu tay, vai, hông và cổ chân (60 giây)',
    'Đánh tay tròn rộng (Arm Circles) trước/sau & mở ngực (60 giây)',
    'Cat-Cow & xoay cột sống ngực làm nóng lưng (60 giây)',
    'Squat không tải chậm 10 cái + hinge hông nhẹ 10 cái (60 giây)',
    '1 set khởi động nhẹ (5–6 reps) của bài chính đầu tiên (60 giây)',
  ],
};

/**
 * 3 mục chụp ảnh / quay video check-in sau khi hoàn thành buổi tập trong ngày
 */
export const SESSION_MEDIA_CATEGORIES = [
  {
    id: 'session-calis',
    name: 'Tập Calis',
    icon: 'calis',
    desc: 'Ảnh / video sau khi xong bài sức mạnh, calisthenics',
  },
  {
    id: 'session-run',
    name: 'Chạy bộ',
    icon: 'run',
    desc: 'Ảnh / video chạy bộ hoặc đi bộ',
  },
  {
    id: 'session-jump-rope',
    name: 'Nhảy dây',
    icon: 'jump',
    desc: 'Ảnh / video nhảy dây cardio',
  },
];

/**
 * Bài Cardio (Nhảy dây / Chạy bộ) dùng chung:
 * - Cố định mặc định ở Thứ 3 (T3) và Thứ 5 (T5), không thể xóa.
 * - Các ngày khác (T2, T4, T6, T7, CN) có thể bấm "+ Thêm Cardio" tùy chọn.
 */
export const CARDIO_EXERCISE_TEMPLATE = {
  id: 'cardio-interval',
  name: 'Cardio (Nhảy dây / Chạy bộ)',
  baseSets: 2,
  minReps: 1,
  maxReps: 1,
  unit: 'reps',
  inputType: 'cardio_choice',
  allowPhaseReduce: false,
  restSec: 75,
  isPush: false,
  defaultLoad: 'Nhảy dây',
  choices: [
    {
      id: 'jump-rope',
      label: 'Nhảy dây',
      mode: 'reps_sum',
      defaultSets: 2,
      spec: 'Đếm số reps mỗi set · Cộng tổng',
      restSec: 75,
      defaultLoad: 'Nhảy dây',
      technique: 'Bật nhẹ trên mũi chân (2–3cm), khuỷu tay khép sát thân, quay dây bằng cổ tay. Nhập số reps nhảy được ở từng set — mặc định 2 set, có thể bấm thêm/bớt set tùy sức.',
    },
    {
      id: 'run-walk',
      label: 'Chạy bộ',
      mode: 'single_duration',
      defaultSets: 1,
      spec: 'Nhập thời gian (phút) & quãng đường (km)',
      restSec: 0,
      defaultLoad: 'Chạy bộ',
      technique: 'Chạy liên tục hoặc chia nhiều lượt theo nhịp thở đều. Nhập thời gian (phút) và quãng đường (km) (ví dụ: 44 phút · 6 km) để tự tính Pace và AI đánh giá tốc độ.',
    },
  ],
  technique: 'Chọn Nhảy dây (đếm reps theo từng set, tự cộng tổng) hoặc Chạy bộ (nhập tổng số phút chạy, có thể thêm set).',
};

/**
 * Lịch tập 7 ngày trong tuần.
 * dayOfWeek theo chuẩn JS: 1 = T2, 2 = T3, 3 = T4, 4 = T5, 5 = T6, 6 = T7, 0 = CN.
 *
 * Quy tắc thời gian nghỉ:
 * - push-up, squat, RDL: 150s
 * - lateral raise, curl, pull-apart: 75s
 * - bài khác: 90s
 */
export const WEEKLY_SCHEDULE = {
  1: {
    dayOfWeek: 1,
    dayCode: 'T2',
    dayName: 'Thứ 2',
    title: 'Upper A',
    subtitle: 'Thân trên & Core',
    isStrength: true,
    hasUpperPush: true,
    exercises: [
      {
        id: 'push-up',
        name: 'Push-up',
        baseSets: 3,
        minReps: 6,
        maxReps: 12,
        unit: 'reps',
        restSec: 150,
        isPush: true,
        defaultLoad: 'Trọng lượng cơ thể',
        technique: 'Tay rộng hơn vai một chút, siết bụng và mông giữ thân thẳng từ đầu đến gót. Hạ ngực có kiểm soát, khuỷu tay tạo góc khoảng 45° so với thân, đẩy lên dứt khoát.',
      },
      {
        id: 'band-chest-press',
        name: 'Band chest press',
        baseSets: 2,
        minReps: 10,
        maxReps: 15,
        unit: 'reps',
        restSec: 90,
        isPush: true,
        defaultLoad: 'Dây kháng lực',
        technique: 'Vòng dây sau lưng ngang dưới bả vai (hoặc móc cố định phía sau). Đẩy thẳng tay ra trước và hơi khép nhẹ, siết cơ ngực 1 giây ở cuối biên độ rồi thu về chậm.',
      },
      {
        id: 'seated-band-row',
        name: 'Seated band row',
        baseSets: 3,
        minReps: 10,
        maxReps: 15,
        unit: 'reps',
        restSec: 90,
        isPush: false,
        defaultLoad: 'Dây kháng lực',
        technique: 'Ngồi duỗi chân, vòng dây qua lòng bàn chân, giữ lưng thẳng và ngực mở. Kéo tay về ngang rốn, ép chặt hai xương bả vai lại, không nhún vai lên cổ.',
      },
      {
        id: 'band-lateral-raise',
        name: 'Band lateral raise',
        baseSets: 3,
        minReps: 12,
        maxReps: 20,
        unit: 'reps',
        restSec: 75,
        isPush: false,
        defaultLoad: 'Dây kháng lực',
        technique: 'Đứng giẫm lên dây, khuỷu tay hơi cong nhẹ. Nâng hai tay sang ngang (hơi chếch trước 15–20°) đến ngang vai, dừng ngắn rồi hạ chậm 2 giây. Không lắc thân lấy đà.',
      },
      {
        id: 'band-pull-apart',
        name: 'Band pull-apart',
        baseSets: 2,
        minReps: 12,
        maxReps: 20,
        unit: 'reps',
        restSec: 75,
        isPush: false,
        defaultLoad: 'Dây kháng lực',
        technique: 'Cầm dây thẳng tay trước ngực, hạ vai xuống xa tai. Kéo dây tách rộng sang hai bên đến khi chạm ngực, tập trung siết vai sau và giữa lưng, thả về có kiểm soát.',
      },
      {
        id: 'reverse-crunch',
        name: 'Reverse crunch',
        baseSets: 3,
        minReps: 10,
        maxReps: 15,
        unit: 'reps',
        restSec: 90,
        isPush: false,
        defaultLoad: 'Trọng lượng cơ thể',
        technique: 'Nằm ngửa, ép sát thắt lưng xuống sàn, gập gối 90°. Siết bụng dưới cuộn xương chậu và hông nhấc nhẹ khỏi sàn hướng về ngực, hạ xuống chậm không để võng lưng.',
      },
      {
        id: 'dead-bug',
        name: 'Dead bug',
        baseSets: 2,
        minReps: 8,
        maxReps: 10,
        unit: 'mỗi bên',
        perSide: true,
        restSec: 90,
        isPush: false,
        defaultLoad: 'Trọng lượng cơ thể',
        technique: 'Nằm ngửa, tay giơ thẳng lên trần, gối gập 90°. Ép chặt thắt lưng xuống sàn, thở ra đồng thời duỗi tay phải và chân trái sát sàn rồi đổi bên. Chậm và chắc core.',
      },
    ],
  },

  2: {
    dayOfWeek: 2,
    dayCode: 'T3',
    dayName: 'Thứ 3',
    title: 'Lower A',
    subtitle: 'Thân dưới & Đi bộ thả lỏng',
    isStrength: true,
    hasUpperPush: false,
    exercises: [
      {
        id: 'band-squat',
        name: 'Band squat',
        baseSets: 3,
        minReps: 10,
        maxReps: 15,
        unit: 'reps',
        restSec: 150,
        isPush: false,
        defaultLoad: 'Dây kháng lực',
        technique: 'Giẫm hai chân rộng bằng vai lên dây, vắt dây qua vai. Siết bụng, đẩy hông ra sau và hạ người sâu nhất có thể mà lưng vẫn thẳng, gối mở theo hướng mũi chân.',
      },
      {
        id: 'band-rdl',
        name: 'Band RDL',
        baseSets: 3,
        minReps: 10,
        maxReps: 15,
        unit: 'reps',
        restSec: 150,
        isPush: false,
        defaultLoad: 'Dây kháng lực',
        technique: 'Giẫm chân lên dây, cầm thấp để tạo lực căng. Gối hơi chùng cố định, đẩy hông thẳng ra sau đến khi căng rõ đùi sau (lưng luôn trung tính), sau đó siết mông đứng thẳng.',
      },
      {
        id: 'reverse-lunge',
        name: 'Reverse lunge',
        baseSets: 2,
        minReps: 8,
        maxReps: 12,
        unit: 'mỗi chân',
        perSide: true,
        restSec: 90,
        isPush: false,
        defaultLoad: 'Trọng lượng cơ thể',
        technique: 'Bước dài một chân ra sau, hạ gối sau gần chạm sàn sao cho cẳng chân trước gần vuông góc mặt đất. Đạp mạnh gót chân trước đứng lên, giữ thân hơi đổ nhẹ về trước.',
      },
      {
        id: 'backpack-hip-thrust',
        name: 'Backpack hip thrust',
        baseSets: 3,
        minReps: 10,
        maxReps: 15,
        unit: 'reps',
        restSec: 90,
        isPush: false,
        defaultLoad: 'Balo tải',
        technique: 'Tựa phần lưng trên lên ghế chắc chắn, đặt balo ngang nếp gấp hông. Cằm hơi gập, đạp gót đẩy hông lên đến khi thân song song sàn, siết mạnh mông 1–2 giây ở đỉnh.',
      },
      {
        id: 'walk-lower-a',
        name: 'Đi bộ thả lỏng',
        baseSets: 1,
        minReps: 5,
        maxReps: 10,
        unit: 'phút',
        inputType: 'duration',
        allowPhaseReduce: false,
        restSec: 90,
        isPush: false,
        defaultLoad: 'Nhịp nhẹ',
        technique: 'Đi bộ nhẹ 5–10 phút ngay sau buổi chân để lưu thông máu, giúp giảm mỏi cơ đùi và hạ nhịp tim từ từ.',
      },
      {
        ...CARDIO_EXERCISE_TEMPLATE,
        isFixedCardio: true,
      },
    ],
  },

  3: {
    dayOfWeek: 3,
    dayCode: 'T4',
    dayName: 'Thứ 4',
    title: 'Phục hồi',
    subtitle: 'Đi bộ, kích hoạt nhẹ & giãn cơ',
    isStrength: false,
    hasUpperPush: false,
    exercises: [
      {
        id: 'walk-recovery-wed',
        name: 'Đi bộ nhẹ',
        baseSets: 1,
        minReps: 15,
        maxReps: 20,
        unit: 'phút',
        inputType: 'duration',
        allowPhaseReduce: false,
        restSec: 90,
        isPush: false,
        defaultLoad: 'Nhịp vừa',
        technique: 'Đi bộ đều bước 15–20 phút, thả lỏng vai, đánh tay tự nhiên và duy trì hơi thở êm ái.',
      },
      {
        id: 'bodyweight-squat',
        name: 'Squat không tải',
        baseSets: 2,
        minReps: 10,
        maxReps: 10,
        unit: 'reps',
        restSec: 150,
        isPush: false,
        defaultLoad: 'Không tải',
        technique: 'Thực hiện chậm rãi, ưu tiên độ sâu và mở khớp hông – cổ chân. Giữ gót chân chạm sàn hoàn toàn, không tập đến mỏi.',
      },
      {
        id: 'glute-bridge-rec',
        name: 'Glute bridge',
        baseSets: 2,
        minReps: 12,
        maxReps: 12,
        unit: 'reps',
        restSec: 90,
        isPush: false,
        defaultLoad: 'Không tải',
        technique: 'Nằm ngửa co gối, bàn chân đặt cách mông khoảng 1 gang tay. Siết bụng nhẹ, đạp gót nâng hông lên thẳng hàng vai–hông–gối, siết mông 1 giây rồi hạ êm.',
      },
      {
        id: 'dead-bug-rec',
        name: 'Dead bug',
        baseSets: 2,
        minReps: 8,
        maxReps: 8,
        unit: 'mỗi bên',
        perSide: true,
        restSec: 90,
        isPush: false,
        defaultLoad: 'Không tải',
        technique: 'Thở ra hết hơi khi duỗi tay chân đối xứng, giữ lưng dưới dán chặt xuống sàn, cảm nhận cơ bụng sâu ổn định thân người.',
      },
      {
        id: 'stretch-breathe',
        name: 'Giãn cơ, thở bụng',
        baseSets: 1,
        minReps: 5,
        maxReps: 10,
        unit: 'phút',
        inputType: 'duration',
        allowPhaseReduce: false,
        restSec: 90,
        isPush: false,
        defaultLoad: 'Thư giãn',
        technique: 'Giãn nhẹ ngực, cơ gập hông, đùi sau và vai (mỗi tư thế giữ 30 giây). Kết thúc bằng 10 nhịp thở bụng chậm (hít 4s, thở 6s).',
      },
    ],
  },

  4: {
    dayOfWeek: 4,
    dayCode: 'T5',
    dayName: 'Thứ 5',
    title: 'Upper B',
    subtitle: 'Thân trên, Vai & Tay trước',
    isStrength: true,
    hasUpperPush: true,
    exercises: [
      {
        id: 'push-up',
        name: 'Push-up',
        baseSets: 3,
        minReps: 6,
        maxReps: 12,
        unit: 'reps',
        restSec: 150,
        isPush: true,
        defaultLoad: 'Trọng lượng cơ thể',
        technique: 'Siết chặt core và mông như tư thế plank. Hạ ngực gần chạm sàn trong 2 giây, khuỷu tay khép 45°, đẩy lên mạnh mẽ không để võng thắt lưng.',
      },
      {
        id: 'band-chest-press',
        name: 'Band chest press',
        baseSets: 2,
        minReps: 10,
        maxReps: 15,
        unit: 'reps',
        restSec: 90,
        isPush: true,
        defaultLoad: 'Dây kháng lực',
        technique: 'Giữ thân cố định (bước một chân lên trước để giữ thăng bằng). Đẩy thẳng tay ra trước ngang ngực, tập trung cảm nhận cơ ngực co chặt.',
      },
      {
        id: 'seated-band-row',
        name: 'Seated band row',
        baseSets: 3,
        minReps: 10,
        maxReps: 15,
        unit: 'reps',
        restSec: 90,
        isPush: false,
        defaultLoad: 'Dây kháng lực',
        technique: 'Lưng thẳng, kéo khuỷu tay sát thân ra sau, giữ 1 giây khi hai bả vai ép vào nhau rồi nhả dây từ từ không để thân đổ gập theo dây.',
      },
      {
        id: 'pike-push-up',
        name: 'Pike push-up',
        baseSets: 2,
        minReps: 5,
        maxReps: 10,
        unit: 'reps',
        restSec: 150,
        isPush: true,
        defaultLoad: 'Trọng lượng cơ thể',
        technique: 'Tạo thân hình chữ V ngược (mông đẩy cao). Hạ đỉnh đầu chếch về phía trước hai bàn tay (tạo hình tam giác), khuỷu tay hướng nhẹ ra sau, đẩy mạnh bằng vai.',
      },
      {
        id: 'band-lateral-raise',
        name: 'Band lateral raise',
        baseSets: 3,
        minReps: 12,
        maxReps: 20,
        unit: 'reps',
        restSec: 75,
        isPush: false,
        defaultLoad: 'Dây kháng lực',
        technique: 'Giữ cổ và cầu vai thả lỏng, dẫn chuyển động bằng khuỷu tay nâng lên ngang vai. Kiểm soát pha hạ xuống để kích thích vai giữa tối đa.',
      },
      {
        id: 'backpack-curl',
        name: 'Backpack curl',
        baseSets: 2,
        minReps: 10,
        maxReps: 15,
        unit: 'reps',
        restSec: 75,
        isPush: false,
        defaultLoad: 'Balo tải',
        technique: 'Cầm chắc quai trên hoặc hai bên balo, ép sát khuỷu tay vào mạng sườn. Cuốn tay lên siết cơ nhị đầu, hạ xuống gần duỗi thẳng trong 2 giây, không đung đưa lưng.',
      },
      {
        ...CARDIO_EXERCISE_TEMPLATE,
        isFixedCardio: true,
      },
    ],
  },

  5: {
    dayOfWeek: 5,
    dayCode: 'T6',
    dayName: 'Thứ 6',
    title: 'Core + Abs',
    subtitle: 'Siết cơ bụng (có thể thêm Cardio tùy chọn)',
    isStrength: false,
    hasUpperPush: false,
    exercises: [
      {
        id: 'crunch',
        name: 'Crunch',
        baseSets: 3,
        minReps: 10,
        maxReps: 15,
        unit: 'reps',
        restSec: 90,
        isPush: false,
        defaultLoad: 'Trọng lượng cơ thể',
        technique: 'Nằm ngửa co gối, tay đặt nhẹ sau tai (không kéo cổ). Thở ra cuộn phần ngực hướng về xương chậu, nhấc bả vai khỏi sàn, giữ 1 giây rồi hạ chậm.',
      },
      {
        id: 'bicycle-crunch',
        name: 'Bicycle crunch',
        baseSets: 2,
        minReps: 12,
        maxReps: 15,
        unit: 'mỗi bên',
        perSide: true,
        restSec: 90,
        isPush: false,
        defaultLoad: 'Trọng lượng cơ thể',
        technique: 'Xoay thân trên (không chỉ vung khuỷu tay) đưa vai đối diện hướng về gối co, chân còn lại duỗi thẳng cách sàn. Làm chậm có kiểm soát để siết bụng chéo.',
      },
      {
        id: 'reverse-crunch',
        name: 'Reverse crunch',
        baseSets: 2,
        minReps: 10,
        maxReps: 15,
        unit: 'reps',
        restSec: 90,
        isPush: false,
        defaultLoad: 'Trọng lượng cơ thể',
        technique: 'Ép lưng dưới sát sàn, cuộn hông nhẹ lên khỏi sàn bằng lực bụng dưới (không vung chân lấy đà), hạ xuống thật chậm.',
      },
    ],
  },

  6: {
    dayOfWeek: 6,
    dayCode: 'T7',
    dayName: 'Thứ 7',
    title: 'Lower B',
    subtitle: 'Thân dưới (Balo) & Đi bộ nhanh',
    isStrength: true,
    hasUpperPush: false,
    exercises: [
      {
        id: 'backpack-squat',
        name: 'Backpack squat',
        baseSets: 3,
        minReps: 10,
        maxReps: 15,
        unit: 'reps',
        restSec: 150,
        isPush: false,
        defaultLoad: 'Balo tải',
        technique: 'Đeo balo ôm sát lưng (hoặc ôm trước ngực kiểu goblet nếu muốn tập trung đùi trước). Gồng bụng, hạ hông chậm 2 giây đến song song sàn rồi đạp mạnh gót đứng lên.',
      },
      {
        id: 'band-rdl',
        name: 'Band RDL',
        baseSets: 2,
        minReps: 10,
        maxReps: 15,
        unit: 'reps',
        restSec: 150,
        isPush: false,
        defaultLoad: 'Dây kháng lực',
        technique: 'Gập hông đẩy mông ra sau, giữ cột sống thẳng tự nhiên và đầu cổ trung tính. Khi cảm nhận đùi sau căng rõ, siết mông đẩy hông về trước.',
      },
      {
        id: 'split-squat',
        name: 'Split squat',
        baseSets: 2,
        minReps: 8,
        maxReps: 12,
        unit: 'mỗi chân',
        perSide: true,
        restSec: 150,
        isPush: false,
        defaultLoad: 'Trọng lượng cơ thể',
        technique: 'Đứng chân trước chân sau cố định, hạ thẳng người xuống đến khi gối sau gần chạm sàn. Dồn phần lớn trọng lượng lên chân trước, đẩy gót đứng lên hết một bên rồi đổi chân.',
      },
      {
        id: 'glute-bridge',
        name: 'Glute bridge',
        baseSets: 2,
        minReps: 12,
        maxReps: 15,
        unit: 'reps',
        restSec: 90,
        isPush: false,
        defaultLoad: 'Trọng lượng cơ thể',
        technique: 'Nằm ngửa, bàn chân đặt rộng bằng hông. Đẩy hông lên cao vừa đủ thẳng hàng vai–gối (tránh ưỡn quá mức thắt lưng), giữ đỉnh 1–2 giây siết chặt mông.',
      },
      {
        id: 'brisk-walk-lower-b',
        name: 'Đi bộ nhanh',
        baseSets: 1,
        minReps: 10,
        maxReps: 15,
        unit: 'phút',
        inputType: 'duration',
        allowPhaseReduce: false,
        restSec: 90,
        isPush: false,
        defaultLoad: 'Nhịp nhanh',
        technique: 'Đi bộ với sải chân chủ động, đánh tay đều, nhịp tim tăng vừa phải (hơi thở nhanh hơn bình thường nhưng vẫn nói được câu ngắn).',
      },
    ],
  },

  0: {
    dayOfWeek: 0,
    dayCode: 'CN',
    dayName: 'Chủ nhật',
    title: 'Phục hồi',
    subtitle: 'Đi bộ, Mobility & Đánh giá tuần',
    isStrength: false,
    hasUpperPush: false,
    exercises: [
      {
        id: 'walk-recovery-sun',
        name: 'Đi bộ phục hồi',
        baseSets: 1,
        minReps: 20,
        maxReps: 30,
        unit: 'phút',
        inputType: 'duration',
        allowPhaseReduce: false,
        restSec: 90,
        isPush: false,
        defaultLoad: 'Nhịp thoải mái',
        technique: 'Đi bộ thư thái 20–30 phút giúp phục hồi hệ thần kinh, giảm đau nhức cơ và duy trì mức vận động nền.',
      },
      {
        id: 'mobility-hip-shoulder-back',
        name: 'Mobility hông, vai, lưng',
        baseSets: 1,
        minReps: 10,
        maxReps: 15,
        unit: 'phút',
        inputType: 'duration',
        allowPhaseReduce: false,
        restSec: 90,
        isPush: false,
        defaultLoad: 'Toàn thân',
        technique: 'Thực hiện chuỗi World\'s Greatest Stretch, xoay khớp hông 90/90, mở vai trên tường (wall slides) và xoay lưng ngực (open book) chậm rãi 6–8 lần mỗi bên.',
      },
      {
        id: 'breathing-sun',
        name: 'Hít thở sâu & thư giãn',
        baseSets: 1,
        minReps: 5,
        maxReps: 10,
        unit: 'phút',
        inputType: 'duration',
        allowPhaseReduce: false,
        restSec: 90,
        isPush: false,
        defaultLoad: 'Thở bụng',
        technique: 'Nằm hoặc ngồi thoải mái, đặt một tay lên bụng. Hít vào 4 giây, giữ 2 giây, thở ra chậm 6 giây để kích hoạt phục hồi sâu.',
      },
    ],
  },
};

/**
 * Thứ tự hiển thị các ngày trong tuần (T2 -> CN)
 */
export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

/**
 * Tính số set hiệu lực của một bài tập theo giai đoạn hiện tại
 */
export function getEffectiveSets(exercise, phase) {
  if (!phase) return exercise.baseSets;
  if (exercise.allowPhaseReduce === false) return exercise.baseSets;

  switch (phase.setRule) {
    case 'reduce_3_to_2':
      return exercise.baseSets === 3 ? 2 : exercise.baseSets;
    case 'minus_1_min_1':
      return Math.max(1, exercise.baseSets - 1);
    default:
      return exercise.baseSets;
  }
}

/**
 * Lấy danh sách tất cả bài tập duy nhất (phục vụ bộ lọc Thư viện media)
 */
export function getAllUniqueExercises() {
  const map = new Map();
  for (const dow of WEEKDAY_ORDER) {
    for (const ex of WEEKLY_SCHEDULE[dow].exercises) {
      if (!map.has(ex.id)) {
        map.set(ex.id, { id: ex.id, name: ex.name });
      }
    }
  }
  return Array.from(map.values());
}
