/**
 * Hình ảnh minh họa kỹ thuật dạng SVG 2 pha (Bắt đầu → Thực hiện) cho toàn bộ bài tập.
 * Chạy 100% offline, sắc nét trên mọi màn hình Retina và đồng bộ giao diện Sáng / Tối.
 */

function wrapIllustration(leftSvg, rightSvg, leftLabel, rightLabel, cueText) {
  return `
    <div class="ex-illus-wrap">
      <svg viewBox="0 0 360 132" class="ex-illus-svg" role="img" aria-label="Minh họa kỹ thuật bài tập">
        <defs>
          <marker id="arrRed" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--accent)" />
          </marker>
        </defs>
        <!-- Khung 2 pha -->
        <rect x="4" y="4" width="166" height="106" rx="6" class="illus-box" />
        <rect x="190" y="4" width="166" height="106" rx="6" class="illus-box" />
        <!-- Mũi tên chuyển pha -->
        <path d="M 174 57 L 186 57" stroke="var(--gold)" stroke-width="2" stroke-linecap="round" />
        <path d="M 182 53 L 186 57 L 182 61" fill="none" stroke="var(--gold)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        <!-- Đường sàn -->
        <line x1="16" y1="98" x2="158" y2="98" class="illus-floor" />
        <line x1="202" y1="98" x2="344" y2="98" class="illus-floor" />

        <!-- Pha 1 -->
        <g transform="translate(0,0)">${leftSvg}</g>
        <!-- Pha 2 -->
        <g transform="translate(186,0)">${rightSvg}</g>

        <!-- Nhãn pha -->
        <text x="87" y="124" text-anchor="middle" class="illus-label">${leftLabel}</text>
        <text x="273" y="124" text-anchor="middle" class="illus-label">${rightLabel}</text>
      </svg>
      <div class="ex-illus-cue">${cueText}</div>
    </div>
  `;
}

// Đường nét người chuẩn
const BODY = 'stroke="var(--text-primary)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" fill="none"';
const LIMB_BACK = 'stroke="var(--text-muted)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none"';
const BAND = 'stroke="var(--gold-bright)" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="4 2" fill="none"';
const GEAR = 'fill="var(--gold-soft)" stroke="var(--gold-bright)" stroke-width="2"';
const ARROW = 'stroke="var(--accent)" stroke-width="2" stroke-linecap="round" fill="none" marker-end="url(#arrRed)"';
const HEAD = (cx, cy) => `<circle cx="${cx}" cy="${cy}" r="7.5" fill="var(--bg-card)" stroke="var(--text-primary)" stroke-width="2.8" />`;

const DIAGRAMS = {
  'push-up': () =>
    wrapIllustration(
      // High plank
      `${HEAD(134, 48)}
       <path d="M 32 96 L 78 72 L 124 54" ${BODY} />
       <path d="M 118 57 L 122 97" ${BODY} />
       <path d="M 78 65 L 78 83" ${ARROW} />`,
      // Bottom position
      `${HEAD(136, 75)}
       <path d="M 32 96 L 78 85 L 124 77" ${BODY} />
       <path d="M 116 78 L 106 86 L 122 97" ${BODY} />
       <path d="M 78 79 L 78 62" ${ARROW} />
       <circle cx="116" cy="79" r="3" fill="var(--accent)" />`,
      '1. Plank thẳng trục',
      '2. Hạ ngực · Khuỷu 45°',
      'Giữ đầu – lưng – gót thẳng hàng, siết bụng & mông, hạ 2s rồi đẩy dứt khoát.'
    ),

  'pike-push-up': () =>
    wrapIllustration(
      // Inverted V
      `${HEAD(118, 65)}
       <path d="M 46 97 L 82 32 L 112 60" ${BODY} />
       <path d="M 106 54 L 122 97" ${BODY} />
       <path d="M 122 76 L 132 91" ${ARROW} />`,
      // Head down forward of hands
      `${HEAD(134, 86)}
       <path d="M 46 97 L 84 42 L 124 80" ${BODY} />
       <path d="M 110 66 L 106 84 L 120 97" ${BODY} />
       <path d="M 134 73 L 122 57" ${ARROW} />`,
      '1. Chữ V ngược (mông cao)',
      '2. Hạ đỉnh đầu trước tay',
      'Đặt đầu chếch trước 2 bàn tay tạo hình tam giác, đẩy mạnh bằng cơ vai trước.'
    ),

  'band-chest-press': () =>
    wrapIllustration(
      // Standing band behind back, elbows bent
      `${HEAD(70, 26)}
       <path d="M 70 34 L 68 66 L 54 97 M 68 66 L 84 97" ${BODY} />
       <path d="M 60 44 L 84 48" ${BAND} />
       <path d="M 69 44 L 62 56 L 84 52" ${BODY} />
       <path d="M 92 50 L 124 50" ${ARROW} />`,
      // Arms extended forward
      `${HEAD(70, 26)}
       <path d="M 70 34 L 68 66 L 54 97 M 68 66 L 84 97" ${BODY} />
       <path d="M 60 44 L 124 48" ${BAND} />
       <path d="M 69 44 L 124 48" ${BODY} />
       <circle cx="80" cy="46" r="3.5" fill="var(--accent)" />`,
      '1. Vòng dây sau bả vai',
      '2. Đẩy thẳng · Siết ngực 1s',
      'Bước 1 chân trước giữ thăng bằng, vai hạ thấp, không rụt cổ khi đẩy.'
    ),

  'seated-band-row': () =>
    wrapIllustration(
      // Seated arms extended to feet
      `${HEAD(46, 36)}
       <path d="M 46 44 L 46 82 L 132 94" ${BODY} />
       <path d="M 48 54 L 106 76" ${BODY} />
       <path d="M 106 76 L 134 88" ${BAND} />
       <path d="M 98 66 L 68 62" ${ARROW} />`,
      // Pulling elbows back
      `${HEAD(46, 36)}
       <path d="M 46 44 L 46 82 L 132 94" ${BODY} />
       <path d="M 48 54 L 34 68 L 58 72" ${BODY} />
       <path d="M 58 72 L 134 88" ${BAND} />
       <circle cx="44" cy="56" r="3.5" fill="var(--accent)" />`,
      '1. Lưng thẳng · Tay duỗi',
      '2. Kéo về rốn · Ép bả vai',
      'Giữ thân thẳng không ngả sâu, ép chặt 2 xương bả vai 1s ở cuối nhịp kéo.'
    ),

  'band-lateral-raise': () =>
    wrapIllustration(
      // Standing stepping on band, arms down
      `${HEAD(87, 24)}
       <path d="M 87 32 L 87 64 M 87 64 L 74 97 M 87 64 L 100 97" ${BODY} />
       <path d="M 74 97 L 64 62 M 100 97 L 110 62" ${BAND} />
       <path d="M 87 40 L 64 62 M 87 40 L 110 62" ${BODY} />
       <path d="M 56 56 L 44 40" ${ARROW} />
       <path d="M 118 56 L 130 40" ${ARROW} />`,
      // Arms raised to shoulder height
      `${HEAD(87, 24)}
       <path d="M 87 32 L 87 64 M 87 64 L 74 97 M 87 64 L 100 97" ${BODY} />
       <path d="M 74 97 L 42 40 M 100 97 L 132 40" ${BAND} />
       <path d="M 87 40 L 42 40 M 87 40 L 132 40" ${BODY} />
       <circle cx="77" cy="40" r="3" fill="var(--accent)" />
       <circle cx="97" cy="40" r="3" fill="var(--accent)" />`,
      '1. Giẫm dây · Khuỷu hơi cong',
      '2. Nâng ngang vai · Hạ chậm 2s',
      'Nâng chếch trước 15–20°, thả lỏng cổ và cầu vai, không lắc thân lấy đà.'
    ),

  'band-pull-apart': () =>
    wrapIllustration(
      // Holding band in front
      `${HEAD(87, 24)}
       <path d="M 87 32 L 87 66 L 76 97 M 87 66 L 98 97" ${BODY} />
       <path d="M 72 44 L 102 44" ${BAND} />
       <path d="M 87 40 L 72 44 M 87 40 L 102 44" ${BODY} />
       <path d="M 66 44 L 44 44" ${ARROW} />
       <path d="M 108 44 L 130 44" ${ARROW} />`,
      // Band pulled wide across chest
      `${HEAD(87, 24)}
       <path d="M 87 32 L 87 66 L 76 97 M 87 66 L 98 97" ${BODY} />
       <path d="M 42 44 L 132 44" ${BAND} />
       <path d="M 87 40 L 42 44 M 87 40 L 132 44" ${BODY} />
       <circle cx="87" cy="44" r="3.5" fill="var(--accent)" />`,
      '1. Tay thẳng trước ngực',
      '2. Kéo tách rộng chạm ngực',
      'Giữ thẳng khuỷu tay, siết chặt vai sau và giữa lưng, thả về có kiểm soát.'
    ),

  'backpack-curl': () =>
    wrapIllustration(
      // Standing holding backpack low
      `${HEAD(82, 24)}
       <path d="M 82 32 L 82 65 L 74 97 M 82 65 L 92 97" ${BODY} />
       <path d="M 82 42 L 84 68 L 96 70" ${BODY} />
       <rect x="92" y="64" width="22" height="24" rx="4" ${GEAR} />
       <path d="M 118 72 L 114 48" ${ARROW} />`,
      // Curling backpack up
      `${HEAD(82, 24)}
       <path d="M 82 32 L 82 65 L 74 97 M 82 65 L 92 97" ${BODY} />
       <path d="M 82 42 L 84 62 L 100 46" ${BODY} />
       <rect x="96" y="42" width="22" height="24" rx="4" ${GEAR} />
       <circle cx="91" cy="52" r="3" fill="var(--accent)" />`,
      '1. Khuỷu ép sát mạng sườn',
      '2. Cuốn lên · Siết tay trước',
      'Không đung đưa lưng dưới, hạ balo xuống chậm 2 giây gần duỗi thẳng.'
    ),

  'band-squat': () =>
    wrapIllustration(
      // Standing with band under feet & over shoulders
      `${HEAD(82, 22)}
       <path d="M 82 30 L 82 62 L 74 97 M 82 62 L 92 97" ${BODY} />
       <path d="M 74 97 L 78 38 M 92 97 L 86 38" ${BAND} />
       <path d="M 54 46 L 54 74" ${ARROW} />`,
      // Deep squat
      `${HEAD(96, 42)}
       <path d="M 92 49 L 68 72 L 98 76 L 90 97" ${BODY} />
       <path d="M 68 72 L 92 78 L 80 97" ${LIMB_BACK} />
       <path d="M 90 97 L 90 48" ${BAND} />
       <path d="M 54 74 L 54 46" ${ARROW} />`,
      '1. Giẫm dây · Vắt qua vai',
      '2. Đẩy hông sau · Gối mở',
      'Giữ gót chân bám sàn, lưng thẳng tự nhiên, hạ sâu nhất có thể rồi đạp gót đứng lên.'
    ),

  'backpack-squat': () =>
    wrapIllustration(
      `${HEAD(84, 22)}
       <rect x="64" y="34" width="16" height="26" rx="4" ${GEAR} />
       <path d="M 84 30 L 84 62 L 76 97 M 84 62 L 94 97" ${BODY} />
       <path d="M 116 46 L 116 74" ${ARROW} />`,
      `${HEAD(100, 42)}
       <rect x="64" y="44" width="16" height="24" rx="4" transform="rotate(26 72 56)" ${GEAR} />
       <path d="M 96 49 L 70 72 L 100 76 L 92 97" ${BODY} />
       <path d="M 116 74 L 116 46" ${ARROW} />`,
      '1. Đeo balo ôm sát lưng',
      '2. Hạ chậm 2s · Đạp gót lên',
      'Siết chặt bụng giữ ngực mở, hạ đùi song song mặt sàn.'
    ),

  'bodyweight-squat': () =>
    wrapIllustration(
      `${HEAD(84, 22)}
       <path d="M 84 30 L 84 62 L 76 97 M 84 62 L 94 97" ${BODY} />
       <path d="M 84 40 L 108 42" ${BODY} />
       <path d="M 54 48 L 54 74" ${ARROW} />`,
      `${HEAD(98, 44)}
       <path d="M 94 51 L 68 74 L 98 76 L 90 97" ${BODY} />
       <path d="M 90 56 L 122 54" ${BODY} />
       <path d="M 54 74 L 54 48" ${ARROW} />`,
      '1. Đứng rộng bằng vai',
      '2. Hạ chậm mở hông',
      'Ưu tiên biên độ mượt, gót chân luôn chạm sàn, không tập tới mỏi.'
    ),

  'band-rdl': () =>
    wrapIllustration(
      // Standing holding band low
      `${HEAD(84, 22)}
       <path d="M 84 30 L 84 62 L 80 97 M 84 62 L 90 97" ${BODY} />
       <path d="M 84 40 L 90 66" ${BODY} />
       <path d="M 82 97 L 90 66" ${BAND} />
       <path d="M 68 62 L 46 62" ${ARROW} />`,
      // Hip hinge flat back
      `${HEAD(120, 44)}
       <path d="M 112 48 L 66 58 L 80 76 L 78 97" ${BODY} />
       <path d="M 102 52 L 92 80" ${BODY} />
       <path d="M 78 97 L 92 80" ${BAND} />
       <circle cx="72" cy="70" r="3.5" fill="var(--accent)" />`,
      '1. Gối hơi chùng cố định',
      '2. Đẩy hông sau · Lưng thẳng',
      'Gập tại khớp hông tới khi đùi sau căng rõ rồi siết mông đứng thẳng, không gù lưng.'
    ),

  'reverse-lunge': () =>
    wrapIllustration(
      `${HEAD(86, 22)}
       <path d="M 86 30 L 86 62 L 80 97 M 86 62 L 94 97" ${BODY} />
       <path d="M 70 86 L 44 86" ${ARROW} />`,
      `${HEAD(96, 34)}
       <path d="M 94 42 L 88 70 L 114 74 L 112 97" ${BODY} />
       <path d="M 88 70 L 66 93 L 44 95" ${LIMB_BACK} />
       <path d="M 112 88 L 112 64" ${ARROW} />`,
      '1. Đứng thẳng · Siết core',
      '2. Bước lùi · Gối gần chạm sàn',
      'Cẳng chân trước gần vuông góc mặt đất, đạp mạnh gót chân trước đứng lên.'
    ),

  'split-squat': () =>
    wrapIllustration(
      `${HEAD(90, 22)}
       <path d="M 90 30 L 88 60 L 112 97 M 88 60 L 58 97" ${BODY} />
       <path d="M 88 44 L 88 66" ${ARROW} />`,
      `${HEAD(92, 36)}
       <path d="M 92 44 L 88 72 L 114 74 L 112 97" ${BODY} />
       <path d="M 88 72 L 68 94 L 48 96" ${LIMB_BACK} />
       <path d="M 114 86 L 114 62" ${ARROW} />`,
      '1. Chân trước – sau cố định',
      '2. Hạ thẳng trục · Dồn chân trước',
      'Giữ thân ổn định, hoàn thành hết reps 1 chân rồi mới đổi sang chân kia.'
    ),

  'backpack-hip-thrust': () =>
    wrapIllustration(
      // Bench + hips lowered with backpack
      `<rect x="18" y="64" width="34" height="34" rx="3" fill="var(--bg-subtle)" stroke="var(--border-strong)" stroke-width="2" />
       ${HEAD(46, 56)}
       <path d="M 52 62 L 84 86 L 116 74 L 122 97" ${BODY} />
       <rect x="76" y="72" width="18" height="12" rx="3" ${GEAR} />
       <path d="M 86 70 L 86 52" ${ARROW} />`,
      // Hips thrusted flat
      `<rect x="18" y="64" width="34" height="34" rx="3" fill="var(--bg-subtle)" stroke="var(--border-strong)" stroke-width="2" />
       ${HEAD(44, 56)}
       <path d="M 52 62 L 94 62 L 118 62 L 122 97" ${BODY} />
       <rect x="82" y="50" width="20" height="12" rx="3" ${GEAR} />
       <circle cx="92" cy="64" r="3.5" fill="var(--accent)" />`,
      '1. Tựa lưng trên · Balo ngang hông',
      '2. Đạp gót · Siết mông 1–2s',
      'Cằm hơi gập, đẩy hông ngang thân song song sàn, tránh ưỡn quá mức thắt lưng.'
    ),

  'glute-bridge': () =>
    wrapIllustration(
      `${HEAD(32, 88)}
       <path d="M 40 94 L 84 95 L 110 74 L 124 96" ${BODY} />
       <path d="M 84 88 L 84 68" ${ARROW} />`,
      `${HEAD(32, 88)}
       <path d="M 40 94 L 88 68 L 116 66 L 124 96" ${BODY} />
       <circle cx="88" cy="70" r="3.5" fill="var(--accent)" />`,
      '1. Nằm ngửa · Co gối',
      '2. Nâng hông thẳng vai–gối',
      'Đạp gót nâng hông, siết mông 1–2s ở đỉnh, giữ xương sườn không vểnh.'
    ),

  'glute-bridge-rec': () => DIAGRAMS['glute-bridge'](),

  'reverse-crunch': () =>
    wrapIllustration(
      `${HEAD(32, 88)}
       <path d="M 40 94 L 86 94 L 94 66 L 122 66" ${BODY} />
       <path d="M 102 60 L 78 52" ${ARROW} />`,
      `${HEAD(32, 88)}
       <path d="M 40 94 L 78 90 L 72 60 L 96 50" ${BODY} />
       <circle cx="78" cy="84" r="3.5" fill="var(--accent)" />`,
      '1. Lưng dưới ép sát sàn',
      '2. Cuộn hông về ngực',
      'Dùng lực bụng dưới cuộn xương chậu nhấc nhẹ khỏi sàn, hạ xuống thật chậm.'
    ),

  'dead-bug': () =>
    wrapIllustration(
      `${HEAD(34, 88)}
       <path d="M 42 94 L 88 94" ${BODY} />
       <path d="M 52 92 L 54 54" ${BODY} />
       <path d="M 88 94 L 92 64 L 118 64" ${BODY} />`,
      `${HEAD(34, 88)}
       <path d="M 42 94 L 88 94" ${BODY} />
       <path d="M 52 92 L 22 76" ${BODY} />
       <path d="M 52 92 L 54 56" ${LIMB_BACK} />
       <path d="M 88 94 L 136 86" ${BODY} />
       <path d="M 88 94 L 92 64 L 112 64" ${LIMB_BACK} />
       <circle cx="68" cy="94" r="3.5" fill="var(--accent)" />`,
      '1. Tay lên trần · Gối 90°',
      '2. Duỗi tay–chân chéo nhau',
      'Thở ra khi duỗi, dán chặt thắt lưng xuống sàn không để tạo khe hở.'
    ),

  'dead-bug-rec': () => DIAGRAMS['dead-bug'](),

  'crunch': () =>
    wrapIllustration(
      `${HEAD(34, 88)}
       <path d="M 42 94 L 86 94 L 110 70 L 128 96" ${BODY} />
       <path d="M 46 82 L 64 68" ${ARROW} />`,
      `${HEAD(50, 72)}
       <path d="M 56 78 L 86 94 L 110 70 L 128 96" ${BODY} />
       <circle cx="72" cy="84" r="3.5" fill="var(--accent)" />`,
      '1. Tay đặt nhẹ sau tai',
      '2. Cuộn bả vai khỏi sàn',
      'Thở ra siết bụng cuộn phần ngực về phía hông, tuyệt đối không kéo cổ.'
    ),

  'bicycle-crunch': () =>
    wrapIllustration(
      `${HEAD(42, 76)}
       <path d="M 48 82 L 86 94 L 96 68 L 120 72" ${BODY} />
       <path d="M 86 94 L 134 86" ${LIMB_BACK} />
       <path d="M 60 72 L 84 68" ${ARROW} />`,
      `${HEAD(48, 74)}
       <path d="M 54 80 L 86 94 L 74 68 L 96 64" ${BODY} />
       <path d="M 58 76 L 74 68" ${BODY} />
       <path d="M 86 94 L 138 88" ${LIMB_BACK} />
       <circle cx="74" cy="84" r="3.5" fill="var(--accent)" />`,
      '1. Luân phiên duỗi 1 chân',
      '2. Xoay vai chạm gối chéo',
      'Xoay cả thân trên chậm rãi để ăn vào bụng chéo, không chỉ vung khuỷu tay.'
    ),

  'cardio-jump': () =>
    wrapIllustration(
      `${HEAD(87, 26)}
       <path d="M 87 34 L 87 64 L 80 96 M 87 64 L 94 96" ${BODY} />
       <path d="M 87 42 L 72 56 L 62 58 M 87 42 L 102 56 L 112 58" ${BODY} />
       <path d="M 62 58 Q 87 104 112 58" ${BAND} />
       <path d="M 122 86 L 122 70" ${ARROW} />`,
      `${HEAD(87, 20)}
       <path d="M 87 28 L 87 58 L 81 88 M 87 58 L 93 88" ${BODY} />
       <path d="M 87 36 L 72 50 L 62 52 M 87 36 L 102 50 L 112 52" ${BODY} />
       <path d="M 62 52 Q 87 98 112 52" ${BAND} />
       <circle cx="87" cy="94" r="2.5" fill="var(--accent)" />`,
      '1. Khuỷu sát thân · Quay cổ tay',
      '2. Bật nhẹ mũi chân 2–3cm',
      'Tiếp đất êm trên mũi bàn chân, đếm đều số reps mỗi set.'
    ),

  'cardio-run': () =>
    wrapIllustration(
      `${HEAD(84, 24)}
       <path d="M 82 32 L 76 62 L 96 76 L 90 96 M 76 62 L 58 84 L 46 92" ${BODY} />
       <path d="M 80 40 L 98 50 M 80 40 L 62 52" ${BODY} />
       <path d="M 106 38 L 130 38" ${ARROW} />`,
      `${HEAD(94, 24)}
       <path d="M 92 32 L 86 62 L 110 74 L 118 94 M 86 62 L 66 78 L 54 96" ${BODY} />
       <path d="M 90 40 L 108 48 M 90 40 L 72 54" ${BODY} />
       <circle cx="116" cy="95" r="3" fill="var(--accent)" />`,
      '1. Thân hơi đổ · Đánh tay gọn',
      '2. Đáp giữa bàn chân · Nhịp đều',
      'Thở nhịp đều (2 bước hít – 2 bước thở), nhập tổng số phút chạy.'
    ),

  walk: () =>
    wrapIllustration(
      `${HEAD(84, 24)}
       <path d="M 84 32 L 82 64 L 96 97 M 82 64 L 66 97" ${BODY} />
       <path d="M 83 40 L 98 56 M 83 40 L 68 56" ${BODY} />
       <path d="M 106 40 L 130 40" ${ARROW} />`,
      `${HEAD(88, 24)}
       <path d="M 88 32 L 86 64 L 102 97 M 86 64 L 72 97" ${BODY} />
       <path d="M 87 40 L 70 58 M 87 40 L 104 54" ${BODY} />`,
      '1. Mở ngực · Thả lỏng vai',
      '2. Sải bước đều · Thở êm',
      'Duy trì bước đi chủ động, giúp hồi phục cơ và tuần hoàn máu.'
    ),

  mobility: () =>
    wrapIllustration(
      // Hip flexor lunge stretch
      `${HEAD(96, 36)}
       <path d="M 92 44 L 84 72 L 116 74 L 116 97 M 84 72 L 56 96 L 34 96" ${BODY} />
       <path d="M 90 48 L 116 96" ${LIMB_BACK} />
       <path d="M 90 48 L 104 20" ${ARROW} />`,
      // Thoracic open book
      `${HEAD(88, 42)}
       <path d="M 86 50 L 80 76 L 114 76 L 114 97 M 80 76 L 52 96 L 34 96" ${BODY} />
       <path d="M 84 54 L 88 22" ${BODY} />
       <circle cx="84" cy="54" r="3.5" fill="var(--accent)" />`,
      '1. Mở khớp hông & đùi trước',
      '2. Xoay ngực mở vai',
      'Giữ mỗi tư thế 20–30 giây kết hợp thở chậm sâu, không giật mạnh.'
    ),

  breathe: () =>
    wrapIllustration(
      `${HEAD(34, 86)}
       <path d="M 42 92 L 90 92 L 114 72 L 130 96" ${BODY} />
       <path d="M 68 86 Q 76 74 84 86" stroke="var(--gold-bright)" stroke-width="2.4" fill="none" />
       <path d="M 76 72 L 76 54" ${ARROW} />`,
      `${HEAD(34, 86)}
       <path d="M 42 92 L 90 92 L 114 72 L 130 96" ${BODY} />
       <path d="M 68 88 Q 76 85 84 88" stroke="var(--gold-bright)" stroke-width="2.4" fill="none" />
       <path d="M 76 58 L 76 76" ${ARROW} />`,
      '1. Hít mũi 4s · Bụng phình',
      '2. Thở miệng 6s · Xẹp chậm',
      'Thả lỏng vai và hàm, lặp lại 8–10 nhịp để hạ nhịp tim và phục hồi sâu.'
    ),
};

/**
 * Lấy SVG minh họa kỹ thuật cho một bài tập cụ thể
 */
export function renderExerciseIllustration(exerciseId, cardioChoice = null) {
  if (exerciseId === 'cardio-interval') {
    return cardioChoice === 'run-walk' ? DIAGRAMS['cardio-run']() : DIAGRAMS['cardio-jump']();
  }
  if (DIAGRAMS[exerciseId]) {
    return DIAGRAMS[exerciseId]();
  }
  if (exerciseId.includes('walk')) return DIAGRAMS.walk();
  if (exerciseId.includes('mobility')) return DIAGRAMS.mobility();
  if (exerciseId.includes('breath') || exerciseId.includes('stretch')) return DIAGRAMS.breathe();
  return DIAGRAMS['push-up']();
}
