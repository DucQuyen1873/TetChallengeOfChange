/**
 * Module đếm số lần nhảy dây bằng Camera (MediaPipe Pose Landmarker Lite).
 * - Tải lười (lazy-load): chỉ tải @mediapipe/tasks-vision & model Lite khi người dùng mở chức năng này.
 * - Xử lý 100% trên thiết bị, không gửi hình ảnh/video lên máy chủ.
 * - Thuật toán: chuẩn hóa chuyển động hông theo chiều dài thân, làm mượt EMA,
 *   2 ngưỡng (hysteresis), khoảng nghỉ tối thiểu 200ms, kiểm tra cả 2 cổ chân cùng nhấc lên.
 */

import { getSetting, setSetting } from './db.js';
import { formatSeconds, formatShortVN, getCurrentTimeVN, getTodayVN } from './date-phase.js';

const MEDIAPIPE_BUNDLE_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs';
const MEDIAPIPE_WASM_ROOT =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
const POSE_LITE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

const HISTORY_SETTING_KEY = 'jumpCameraHistory';
const PREFS_SETTING_KEY = 'jumpCameraPrefs';

// Các khớp MediaPipe Pose cần thiết
const LM = {
  L_SHOULDER: 11,
  R_SHOULDER: 12,
  L_ELBOW: 13,
  R_ELBOW: 14,
  L_WRIST: 15,
  R_WRIST: 16,
  L_HIP: 23,
  R_HIP: 24,
  L_KNEE: 25,
  R_KNEE: 26,
  L_ANKLE: 27,
  R_ANKLE: 28,
};

const SKELETON_EDGES = [
  [LM.L_SHOULDER, LM.R_SHOULDER],
  [LM.L_SHOULDER, LM.L_ELBOW],
  [LM.L_ELBOW, LM.L_WRIST],
  [LM.R_SHOULDER, LM.R_ELBOW],
  [LM.R_ELBOW, LM.R_WRIST],
  [LM.L_SHOULDER, LM.L_HIP],
  [LM.R_SHOULDER, LM.R_HIP],
  [LM.L_HIP, LM.R_HIP],
  [LM.L_HIP, LM.L_KNEE],
  [LM.L_KNEE, LM.L_ANKLE],
  [LM.R_HIP, LM.R_KNEE],
  [LM.R_KNEE, LM.R_ANKLE],
];

// Cache model giữa các lần mở trong cùng phiên
let cachedLandmarker = null;
let loadingLandmarkerPromise = null;

/**
 * Bộ phân tích chuyển động nhảy dây thuần toán học (tách riêng để dễ kiểm thử)
 */
export class JumpDetector {
  constructor(sensitivity = 5) {
    this.sensitivity = sensitivity;
    this.minIntervalMs = 200;
    this.emaAlpha = 0.42;
    this.reset();
    this.setSensitivity(sensitivity);
  }

  /**
   * Độ nhạy từ 1 (chặt/khó đếm) đến 10 (nhạy)
   */
  setSensitivity(level) {
    const s = Math.max(1, Math.min(10, Number(level) || 5));
    this.sensitivity = s;
    // Mức 1: 0.145 | Mức 5: 0.095 | Mức 10: 0.045 (tỷ lệ so với chiều dài thân)
    this.upThreshold = Number((0.156 - s * 0.0112).toFixed(4));
    this.downThreshold = Number((this.upThreshold * 0.42).toFixed(4));
    // Cả hai cổ chân phải cùng nhấc ít nhất 42% ngưỡng hông để loại trừ squat & bước đi
    this.ankleThreshold = Number((this.upThreshold * 0.42).toFixed(4));
  }

  reset() {
    this.count = 0;
    this.phase = 'ground'; // 'ground' | 'air'
    this.baselineHipY = null;
    this.baselineAnkleLY = null;
    this.baselineAnkleRY = null;
    this.smoothHip = 0;
    this.smoothAnkleBoth = 0;
    this.airPeakHip = 0;
    this.airPeakAnkleBoth = 0;
    this.airStartMs = 0;
    this.lastJumpMs = 0;
    this.jumpTimestamps = [];
    this.lastValidMs = 0;
    this.bodyVisible = false;
    this.history = []; // cho đồ thị debug
  }

  /**
   * Kiểm tra đủ khớp từ vai đến cổ chân trong khung hình
   */
  static checkBodyVisibility(landmarks) {
    if (!landmarks || landmarks.length < 29) {
      return { ok: false, reason: 'Chưa phát hiện người trong khung hình.' };
    }
    const required = [
      LM.L_SHOULDER,
      LM.R_SHOULDER,
      LM.L_HIP,
      LM.R_HIP,
      LM.L_ANKLE,
      LM.R_ANKLE,
    ];
    for (const idx of required) {
      const p = landmarks[idx];
      if (!p) return { ok: false, reason: 'Thiếu khớp vai, hông hoặc cổ chân.' };
      const vis = typeof p.visibility === 'number' ? p.visibility : 1;
      const inFrame = p.x >= 0.01 && p.x <= 0.99 && p.y >= 0.01 && p.y <= 0.99;
      if (vis < 0.42 || !inFrame) {
        return {
          ok: false,
          reason: 'Chưa thấy đủ từ vai đến cổ chân — lùi lại 2–3m và đặt máy thấy toàn thân.',
        };
      }
    }

    const shoulderY = (landmarks[LM.L_SHOULDER].y + landmarks[LM.R_SHOULDER].y) / 2;
    const hipY = (landmarks[LM.L_HIP].y + landmarks[LM.R_HIP].y) / 2;
    const ankleY = (landmarks[LM.L_ANKLE].y + landmarks[LM.R_ANKLE].y) / 2;
    const torsoLen = Math.abs(hipY - shoulderY);

    if (torsoLen < 0.075) {
      return { ok: false, reason: 'Bạn đang đứng quá xa — tiến lại gần camera hơn một chút.' };
    }
    if (ankleY <= hipY + torsoLen * 0.35) {
      return { ok: false, reason: 'Đứng thẳng hướng về camera để thấy rõ từ vai đến cổ chân.' };
    }
    return { ok: true, shoulderY, hipY, torsoLen };
  }

  /**
   * Xử lý 1 khung hình landmarks.
   * @param {Array} landmarks 33 điểm MediaPipe Pose
   * @param {number} nowMs timestamp (ms)
   * @param {boolean} countingEnabled có đang đếm hay chỉ xem trước / tạm dừng
   */
  process(landmarks, nowMs, countingEnabled = true) {
    const check = JumpDetector.checkBodyVisibility(landmarks);
    if (!check.ok) {
      this.bodyVisible = false;
      this._pushDebug(0, 0, false);
      return {
        bodyVisible: false,
        reason: check.reason,
        jumped: false,
        count: this.count,
        smoothHip: this.smoothHip,
        smoothAnkleBoth: this.smoothAnkleBoth,
        phase: this.phase,
      };
    }

    this.bodyVisible = true;
    this.lastValidMs = nowMs;

    const { hipY, torsoLen } = check;
    const ankleLY = landmarks[LM.L_ANKLE].y;
    const ankleRY = landmarks[LM.R_ANKLE].y;

    // Khởi tạo baseline đứng chuẩn
    if (this.baselineHipY === null) {
      this.baselineHipY = hipY;
      this.baselineAnkleLY = ankleLY;
      this.baselineAnkleRY = ankleRY;
    }

    // Nếu không bật đếm (chờ / đếm ngược / tạm dừng), liên tục hiệu chuẩn baseline đứng
    if (!countingEnabled) {
      this.baselineHipY = this.baselineHipY * 0.85 + hipY * 0.15;
      this.baselineAnkleLY = this.baselineAnkleLY * 0.85 + ankleLY * 0.15;
      this.baselineAnkleRY = this.baselineAnkleRY * 0.85 + ankleRY * 0.15;
      this.smoothHip = 0;
      this.smoothAnkleBoth = 0;
      this.phase = 'ground';
      this._pushDebug(0, 0, false);
      return {
        bodyVisible: true,
        reason: '',
        jumped: false,
        count: this.count,
        smoothHip: 0,
        smoothAnkleBoth: 0,
        phase: this.phase,
      };
    }

    // Độ nâng lên (dương khi nhảy lên vì trục Y ảnh hướng xuống), chuẩn hóa theo chiều dài thân
    const rawHipLift = (this.baselineHipY - hipY) / torsoLen;
    const rawAnkleLLift = (this.baselineAnkleLY - ankleLY) / torsoLen;
    const rawAnkleRLift = (this.baselineAnkleRY - ankleRY) / torsoLen;
    // Lấy giá trị nhỏ hơn giữa 2 cổ chân → cả 2 chân phải cùng rời mặt đất!
    const rawAnkleBoth = Math.min(rawAnkleLLift, rawAnkleRLift);

    // Làm mượt tín hiệu (EMA)
    this.smoothHip = this.smoothHip * (1 - this.emaAlpha) + rawHipLift * this.emaAlpha;
    this.smoothAnkleBoth =
      this.smoothAnkleBoth * (1 - this.emaAlpha) + rawAnkleBoth * this.emaAlpha;

    // Cập nhật baseline chậm có kiểm soát khi đang chạm đất (tránh trôi khi di chuyển nhẹ)
    if (this.phase === 'ground') {
      if (rawHipLift <= this.downThreshold) {
        const adaptRate = rawHipLift < -0.05 ? 0.015 : 0.05; // không hạ mạnh baseline nếu người dùng cúi/squat
        this.baselineHipY = this.baselineHipY * (1 - adaptRate) + hipY * adaptRate;
      }
      if (rawAnkleLLift <= this.downThreshold) {
        this.baselineAnkleLY = this.baselineAnkleLY * 0.94 + ankleLY * 0.06;
      }
      if (rawAnkleRLift <= this.downThreshold) {
        this.baselineAnkleRY = this.baselineAnkleRY * 0.94 + ankleRY * 0.06;
      }
    }

    let jumped = false;

    if (this.phase === 'ground') {
      if (this.smoothHip >= this.upThreshold) {
        this.phase = 'air';
        this.airStartMs = nowMs;
        this.airPeakHip = this.smoothHip;
        this.airPeakAnkleBoth = this.smoothAnkleBoth;
      }
    } else {
      // Đang ở pha trên không
      if (this.smoothHip > this.airPeakHip) this.airPeakHip = this.smoothHip;
      if (this.smoothAnkleBoth > this.airPeakAnkleBoth) {
        this.airPeakAnkleBoth = this.smoothAnkleBoth;
      }

      // Bảo vệ: nếu kẹt ở pha 'air' quá 1.4s (bước tiến gần camera), đặt lại baseline
      if (nowMs - this.airStartMs > 1400) {
        this.baselineHipY = hipY;
        this.baselineAnkleLY = ankleLY;
        this.baselineAnkleRY = ankleRY;
        this.phase = 'ground';
      } else if (this.smoothHip <= this.downThreshold) {
        // Vừa tiếp đất — kiểm tra cả 2 cổ chân đã cùng nhấc lên + giãn cách >= 200ms
        const anklesVerified = this.airPeakAnkleBoth >= this.ankleThreshold;
        const intervalOk = nowMs - this.lastJumpMs >= this.minIntervalMs;

        if (anklesVerified && intervalOk) {
          this.count += 1;
          this.lastJumpMs = nowMs;
          this.jumpTimestamps.push(nowMs);
          if (this.jumpTimestamps.length > 30) this.jumpTimestamps.shift();
          jumped = true;
        }
        this.phase = 'ground';
      }
    }

    this._pushDebug(this.smoothHip, this.smoothAnkleBoth, jumped);

    return {
      bodyVisible: true,
      reason: '',
      jumped,
      count: this.count,
      smoothHip: this.smoothHip,
      smoothAnkleBoth: this.smoothAnkleBoth,
      phase: this.phase,
    };
  }

  /**
   * Tính nhịp nhảy hiện tại (lần / phút)
   */
  getRpm(elapsedSec) {
    if (this.count <= 0 || elapsedSec <= 1) return 0;
    // Ưu tiên cửa sổ 8 nhịp gần nhất nếu đang nhảy liên tục để phản hồi nhạy
    const ts = this.jumpTimestamps;
    if (ts.length >= 4) {
      const spanSec = (ts[ts.length - 1] - ts[Math.max(0, ts.length - 8)]) / 1000;
      const jumps = Math.min(ts.length - 1, 7);
      if (spanSec >= 1.2) {
        return Math.round((jumps / spanSec) * 60);
      }
    }
    return Math.round((this.count / elapsedSec) * 60);
  }

  _pushDebug(hipVal, ankleVal, jumped) {
    this.history.push({ h: hipVal, a: ankleVal, j: jumped });
    if (this.history.length > 140) this.history.shift();
  }
}

// ============================================================================
// Audio Beep helper (Web Audio API)
// ============================================================================
class BeepPlayer {
  constructor() {
    this.ctx = null;
  }

  _ensure() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) this.ctx = new AudioCtx();
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  tone(freq = 880, dur = 0.06, delay = 0, vol = 0.14) {
    try {
      const ctx = this._ensure();
      if (!ctx) return;
      const t = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    } catch {
      // Bỏ qua nếu bị chặn âm thanh
    }
  }

  jump() {
    this.tone(940, 0.055, 0, 0.12);
  }

  countdown(isGo = false) {
    if (isGo) this.tone(1180, 0.18, 0, 0.2);
    else this.tone(660, 0.09, 0, 0.15);
  }

  goalReached() {
    this.tone(880, 0.12, 0, 0.2);
    this.tone(1174, 0.12, 0.14, 0.2);
    this.tone(1568, 0.22, 0.28, 0.22);
  }
}

// ============================================================================
// Lazy-load MediaPipe Pose Landmarker (Lite)
// ============================================================================
async function loadPoseLandmarker(onStatus) {
  if (cachedLandmarker) return cachedLandmarker;
  if (loadingLandmarkerPromise) return loadingLandmarkerPromise;

  loadingLandmarkerPromise = (async () => {
    try {
      if (onStatus) onStatus('Đang tải thư viện MediaPipe Pose...');
      const vision = await import(/* @vite-ignore */ MEDIAPIPE_BUNDLE_URL);
      const { FilesetResolver, PoseLandmarker } = vision;
      if (!FilesetResolver || !PoseLandmarker) {
        throw new Error('Không khởi tạo được PoseLandmarker từ MediaPipe.');
      }

      if (onStatus) onStatus('Đang tải mô hình nhận diện bản Lite...');
      const fileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_ROOT);

      try {
        cachedLandmarker = await PoseLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: POSE_LITE_MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minPosePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      } catch {
        // Fallback sang CPU nếu thiết bị không hỗ trợ GPU delegate
        cachedLandmarker = await PoseLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: POSE_LITE_MODEL_URL,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minPosePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      }

      return cachedLandmarker;
    } catch (err) {
      loadingLandmarkerPromise = null;
      throw err;
    }
  })();

  return loadingLandmarkerPromise;
}

// ============================================================================
// Lưu lịch sử phiên tập camera vào IndexedDB (store settings sẵn có)
// ============================================================================
async function loadCameraHistory() {
  const list = await getSetting(HISTORY_SETTING_KEY, []);
  return Array.isArray(list) ? list : [];
}

async function appendCameraHistory(entry) {
  const list = await loadCameraHistory();
  list.unshift(entry);
  const trimmed = list.slice(0, 50);
  await setSetting(HISTORY_SETTING_KEY, trimmed);
  return trimmed;
}

async function loadPrefs() {
  const saved = await getSetting(PREFS_SETTING_KEY, null);
  return {
    facingMode: saved?.facingMode || 'user',
    sensitivity: saved?.sensitivity ?? 5,
    target: saved?.target ?? 100,
    soundOn: saved?.soundOn ?? true,
    debugOn: saved?.debugOn ?? false,
  };
}

async function savePrefs(prefs) {
  await setSetting(PREFS_SETTING_KEY, prefs);
}

// ============================================================================
// Giao diện & Bộ điều khiển Đếm Nhảy Dây bằng Camera
// ============================================================================
function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function openJumpCameraCounter({ onApplyReps, onToast } = {}) {
  // Chống mở trùng
  const existing = document.getElementById('jcBackdrop');
  if (existing) existing.remove();

  const prefs = await loadPrefs();
  let historyList = await loadCameraHistory();

  const detector = new JumpDetector(prefs.sensitivity);
  const beeper = new BeepPlayer();

  let status = 'idle'; // 'idle' | 'loading' | 'ready' | 'countdown' | 'running' | 'paused' | 'finished'
  let stream = null;
  let landmarker = null;
  let rafId = null;
  let wakeLock = null;
  let countdownTimerId = null;
  let countdownVal = 3;
  let goalAlerted = false;

  let activeStartMs = 0;
  let accumulatedMs = 0;
  let lastVideoTime = -1;
  let fpsCounter = 0;
  let fpsLastCheck = performance.now();
  let currentFps = 0;
  let lastWarningText = '';
  let lastSavedSession = null;

  // Tạo overlay độc lập (không đụng modalSheet của app chính)
  const backdrop = document.createElement('div');
  backdrop.id = 'jcBackdrop';
  backdrop.className = 'jc-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', 'Đếm nhảy dây bằng camera');

  backdrop.innerHTML = `
    <div class="jc-shell">
      <header class="jc-topbar">
        <div class="jc-topbar-title">
          <span class="jc-dot"></span>
          <span>ĐẾM NHẢY DÂY · CAMERA</span>
        </div>
        <div class="jc-topbar-actions">
          <button type="button" class="jc-chip-btn" id="jcBtnFlip" title="Đổi camera trước/sau">
            ${prefs.facingMode === 'user' ? 'Cam trước' : 'Cam sau'}
          </button>
          <button type="button" class="jc-chip-btn ${prefs.debugOn ? 'is-on' : ''}" id="jcBtnDebug">
            Debug
          </button>
          <button type="button" class="jc-close-btn" id="jcBtnClose" aria-label="Đóng">✕</button>
        </div>
      </header>

      <div class="jc-body">
        <!-- Khu vực Camera -->
        <div class="jc-stage ${prefs.facingMode === 'user' ? 'is-mirror' : ''}" id="jcStage">
          <video id="jcVideo" class="jc-video" autoplay playsinline muted></video>
          <canvas id="jcOverlay" class="jc-overlay"></canvas>

          <!-- Khung hướng dẫn đứng toàn thân -->
          <div class="jc-guide" id="jcGuide">
            <div class="jc-guide-frame">
              <div class="jc-guide-tag">Đứng cách máy 2–3m · Thấy rõ từ vai đến cổ chân</div>
            </div>
          </div>

          <!-- Đếm ngược 3 giây -->
          <div class="jc-countdown hidden" id="jcCountdown">3</div>

          <!-- Trạng thái tải / lỗi ngay trên khung camera -->
          <div class="jc-stage-status" id="jcStageStatus">
            Bấm "Bật camera" để bắt đầu nhận diện trực tiếp trên máy (không gửi video lên mạng).
          </div>
        </div>

        <!-- Cảnh báo lỗi / khung hình -->
        <div class="jc-alert hidden" id="jcAlert"></div>

        <!-- Bảng chỉ số cỡ lớn -->
        <div class="jc-stats-card">
          <div class="jc-count-row">
            <div>
              <div class="jc-micro-lbl">SỐ LẦN NHẢY</div>
              <div class="jc-big-count" id="jcCountNum">0</div>
            </div>
            <div class="jc-sub-metrics">
              <div class="jc-sub-box">
                <div class="jc-micro-lbl">THỜI GIAN</div>
                <div class="jc-sub-val" id="jcTimeVal">0:00</div>
              </div>
              <div class="jc-sub-box">
                <div class="jc-micro-lbl">NHỊP (LẦN/PHÚT)</div>
                <div class="jc-sub-val" id="jcRpmVal">0</div>
              </div>
            </div>
          </div>
          <div class="jc-goal-bar-wrap" id="jcGoalBarWrap">
            <div class="jc-goal-bar-head">
              <span id="jcGoalLabel">Mục tiêu: ${prefs.target > 0 ? `${prefs.target} lần` : 'Không giới hạn'}</span>
              <span id="jcGoalPct">0%</span>
            </div>
            <div class="progress-track neutral" style="margin-top:4px;">
              <div class="progress-fill" id="jcGoalFill" style="width:0%;"></div>
            </div>
          </div>
        </div>

        <!-- Khu vực nút điều khiển chính -->
        <div class="jc-controls" id="jcControls">
          <button type="button" class="btn btn-primary btn-full" id="jcBtnPrimary">Bật camera</button>
          <div class="jc-controls-row hidden" id="jcActiveControls">
            <button type="button" class="btn btn-secondary" id="jcBtnPause">Tạm dừng</button>
            <button type="button" class="btn btn-secondary" id="jcBtnReset">Đặt lại</button>
            <button type="button" class="btn btn-primary" id="jcBtnFinish">Kết thúc</button>
          </div>
        </div>

        <!-- Hộp kết quả sau khi bấm Kết thúc -->
        <div class="jc-finish-card hidden" id="jcFinishCard"></div>

        <!-- Đồ thị chuyển động Debug -->
        <div class="jc-debug-panel ${prefs.debugOn ? '' : 'hidden'}" id="jcDebugPanel">
          <div class="jc-debug-head">
            <span>DEBUG · ĐỒ THỊ CHUYỂN ĐỘNG &amp; NGƯỠNG</span>
            <span id="jcDebugReadout">FPS: 0 · GROUND</span>
          </div>
          <canvas id="jcChart" class="jc-chart" width="340" height="108"></canvas>
          <div class="jc-debug-legend">
            <span><i style="background:#f2eee6;"></i>Hông (chuẩn hóa)</span>
            <span><i style="background:#d4a13e;"></i>2 cổ chân cùng nhấc</span>
            <span><i style="background:#d9362b;"></i>Ngưỡng lên</span>
            <span><i style="background:#2fb364;"></i>Ngưỡng xuống</span>
          </div>
        </div>

        <!-- Cài đặt nhanh: Mục tiêu, Tiếng bíp, Độ nhạy -->
        <div class="jc-prefs-card">
          <div class="jc-prefs-row">
            <label class="jc-pref-item" style="flex:1;">
              <span class="jc-micro-lbl">MỤC TIÊU (LẦN)</span>
              <input type="number" id="jcInputTarget" class="field-input" min="0" max="5000" step="10" inputmode="numeric" value="${prefs.target}" placeholder="0 = tự do" />
            </label>
            <div class="jc-pref-item" style="width:116px;">
              <span class="jc-micro-lbl">TIẾNG BÍP</span>
              <button type="button" class="btn btn-sm ${prefs.soundOn ? 'btn-dark' : 'btn-secondary'} btn-full" id="jcBtnSound" style="height:38px;">
                ${prefs.soundOn ? 'Đang bật' : 'Đã tắt'}
              </button>
            </div>
          </div>

          <div class="jc-pref-item" style="margin-top:8px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span class="jc-micro-lbl">ĐỘ NHẠY PHÁT HIỆN NHẢY</span>
              <strong id="jcSensLabel" style="font-size:12px;font-variant-numeric:tabular-nums;">Mức ${prefs.sensitivity}/10</strong>
            </div>
            <input type="range" id="jcInputSens" min="1" max="10" step="1" value="${prefs.sensitivity}" class="compare-range" style="margin-top:4px;" />
            <div style="display:flex;justify-content:space-between;font-size:10.5px;color:var(--text-muted);">
              <span>Chặt (nhảy cao)</span>
              <span>Cân bằng</span>
              <span>Nhạy (nhảy thấp)</span>
            </div>
          </div>
        </div>

        <!-- Lịch sử các phiên đếm bằng camera -->
        <details class="technique-details" id="jcHistoryDetails">
          <summary id="jcHistorySummary">Lịch sử đếm camera (${historyList.length})</summary>
          <div id="jcHistoryBody" style="margin-top:6px;"></div>
        </details>
      </div>
    </div>
  `;

  document.body.appendChild(backdrop);
  document.body.style.overflow = 'hidden';

  // DOM refs
  const elVideo = backdrop.querySelector('#jcVideo');
  const elOverlay = backdrop.querySelector('#jcOverlay');
  const elStage = backdrop.querySelector('#jcStage');
  const elGuide = backdrop.querySelector('#jcGuide');
  const elCountdown = backdrop.querySelector('#jcCountdown');
  const elStageStatus = backdrop.querySelector('#jcStageStatus');
  const elAlert = backdrop.querySelector('#jcAlert');
  const elCountNum = backdrop.querySelector('#jcCountNum');
  const elTimeVal = backdrop.querySelector('#jcTimeVal');
  const elRpmVal = backdrop.querySelector('#jcRpmVal');
  const elGoalLabel = backdrop.querySelector('#jcGoalLabel');
  const elGoalPct = backdrop.querySelector('#jcGoalPct');
  const elGoalFill = backdrop.querySelector('#jcGoalFill');
  const elBtnPrimary = backdrop.querySelector('#jcBtnPrimary');
  const elActiveControls = backdrop.querySelector('#jcActiveControls');
  const elBtnPause = backdrop.querySelector('#jcBtnPause');
  const elBtnReset = backdrop.querySelector('#jcBtnReset');
  const elBtnFinish = backdrop.querySelector('#jcBtnFinish');
  const elFinishCard = backdrop.querySelector('#jcFinishCard');
  const elBtnFlip = backdrop.querySelector('#jcBtnFlip');
  const elBtnDebug = backdrop.querySelector('#jcBtnDebug');
  const elDebugPanel = backdrop.querySelector('#jcDebugPanel');
  const elDebugReadout = backdrop.querySelector('#jcDebugReadout');
  const elChart = backdrop.querySelector('#jcChart');
  const elInputTarget = backdrop.querySelector('#jcInputTarget');
  const elBtnSound = backdrop.querySelector('#jcBtnSound');
  const elInputSens = backdrop.querySelector('#jcInputSens');
  const elSensLabel = backdrop.querySelector('#jcSensLabel');
  const elHistorySummary = backdrop.querySelector('#jcHistorySummary');
  const elHistoryBody = backdrop.querySelector('#jcHistoryBody');

  function showAlert(msg, kind = 'warn') {
    if (!msg) {
      elAlert.classList.add('hidden');
      elAlert.textContent = '';
      return;
    }
    elAlert.className = `jc-alert jc-alert-${kind}`;
    elAlert.textContent = msg;
  }

  function renderHistory() {
    elHistorySummary.textContent = `Lịch sử đếm camera (${historyList.length})`;
    if (historyList.length === 0) {
      elHistoryBody.innerHTML = `<div class="small-muted">Chưa có phiên đếm bằng camera nào.</div>`;
      return;
    }
    elHistoryBody.innerHTML = historyList
      .slice(0, 10)
      .map(
        (h) => `
          <div class="list-row" style="padding:6px 0;">
            <div>
              <strong>${h.count} reps</strong>
              <span class="small-muted"> · ${formatSeconds(h.durationSec)} · ${h.rpm} lần/phút</span>
            </div>
            <span class="small-muted">${formatShortVN(h.date)} ${esc(h.time || '')}</span>
          </div>
        `
      )
      .join('');
  }

  function getElapsedSec() {
    const runningMs = status === 'running' && activeStartMs > 0 ? performance.now() - activeStartMs : 0;
    return (accumulatedMs + runningMs) / 1000;
  }

  function updateMetricsUI() {
    const cnt = detector.count;
    const elapsedSec = getElapsedSec();
    const rpm = detector.getRpm(elapsedSec);

    elCountNum.textContent = String(cnt);
    elTimeVal.textContent = formatSeconds(elapsedSec);
    elRpmVal.textContent = String(rpm);

    const tgt = Number(prefs.target) || 0;
    if (tgt > 0) {
      const pct = Math.min(100, Math.round((cnt / tgt) * 100));
      elGoalLabel.textContent = `Mục tiêu: ${cnt}/${tgt} lần`;
      elGoalPct.textContent = `${pct}%`;
      elGoalFill.style.width = `${pct}%`;
    } else {
      elGoalLabel.textContent = 'Mục tiêu: Tự do';
      elGoalPct.textContent = `${cnt} lần`;
      elGoalFill.style.width = cnt > 0 ? '100%' : '0%';
    }
  }

  function updateControlsUI() {
    if (status === 'idle' || status === 'loading') {
      elBtnPrimary.classList.remove('hidden');
      elActiveControls.classList.add('hidden');
      elBtnPrimary.disabled = status === 'loading';
      elBtnPrimary.textContent = status === 'loading' ? 'Đang khởi tạo...' : 'Bật camera';
    } else if (status === 'ready' || status === 'finished') {
      elBtnPrimary.classList.remove('hidden');
      elActiveControls.classList.add('hidden');
      elBtnPrimary.disabled = false;
      elBtnPrimary.textContent = status === 'finished' ? 'Tập lượt mới (đếm ngược 3s)' : 'Bắt đầu (đếm ngược 3s)';
    } else if (status === 'countdown') {
      elBtnPrimary.classList.add('hidden');
      elActiveControls.classList.remove('hidden');
      elBtnPause.disabled = true;
      elBtnFinish.disabled = true;
    } else if (status === 'running' || status === 'paused') {
      elBtnPrimary.classList.add('hidden');
      elActiveControls.classList.remove('hidden');
      elBtnPause.disabled = false;
      elBtnFinish.disabled = false;
      elBtnPause.textContent = status === 'paused' ? 'Tiếp tục' : 'Tạm dừng';
    }
  }

  // Wake Lock giữ sáng màn hình khi đang tập
  async function acquireWakeLock() {
    if (!('wakeLock' in navigator) || wakeLock) return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => {
        wakeLock = null;
      });
    } catch {
      // Trình duyệt không hỗ trợ hoặc tiết kiệm pin
    }
  }

  async function releaseWakeLock() {
    if (!wakeLock) return;
    try {
      await wakeLock.release();
    } catch {
      // ignore
    }
    wakeLock = null;
  }

  function stopCameraStream() {
    if (countdownTimerId) {
      clearInterval(countdownTimerId);
      countdownTimerId = null;
    }
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      stream = null;
    }
    elVideo.srcObject = null;
    releaseWakeLock();
  }

  async function startCameraAndModel() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showAlert(
        'Trình duyệt không hỗ trợ truy cập camera. Hãy mở web bằng HTTPS (GitHub Pages) trên Safari / Chrome.',
        'error'
      );
      return false;
    }

    status = 'loading';
    updateControlsUI();
    showAlert('');
    elFinishCard.classList.add('hidden');
    elStageStatus.classList.remove('hidden');
    elStageStatus.textContent = 'Đang xin quyền mở camera...';

    try {
      stopCameraStream();
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: prefs.facingMode },
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });

      elVideo.srcObject = stream;
      await new Promise((resolve, reject) => {
        elVideo.onloadedmetadata = () => {
          elVideo.play().then(resolve).catch(reject);
        };
        elVideo.onerror = () => reject(new Error('Không phát được hình ảnh từ camera.'));
      });

      elStage.classList.toggle('is-mirror', prefs.facingMode === 'user');
    } catch (err) {
      status = 'idle';
      updateControlsUI();
      const name = err && err.name ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        showAlert('Bạn đã từ chối quyền Camera. Vào Cài đặt trình duyệt cho phép quyền Camera rồi thử lại.', 'error');
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        showAlert('Không tìm thấy camera trên thiết bị này.', 'error');
      } else {
        showAlert(`Không mở được camera: ${err.message || 'Kiểm tra kết nối HTTPS hoặc ứng dụng khác đang dùng camera.'}`, 'error');
      }
      elStageStatus.textContent = 'Chưa bật được camera.';
      return false;
    }

    // Tải lười MediaPipe Pose Landmarker (Lite)
    try {
      landmarker = await loadPoseLandmarker((msg) => {
        elStageStatus.textContent = msg;
      });
    } catch (err) {
      stopCameraStream();
      status = 'idle';
      updateControlsUI();
      showAlert(
        'Không tải được mô hình nhận diện MediaPipe Lite (cần kết nối mạng lần đầu). Bạn vẫn có thể nhập số reps thủ công.',
        'error'
      );
      elStageStatus.textContent = 'Tải mô hình thất bại.';
      return false;
    }

    status = 'ready';
    elStageStatus.classList.add('hidden');
    updateControlsUI();
    startRenderLoop();
    return true;
  }

  function startCountdownAndRun() {
    if (!stream || !landmarker) return;
    if (countdownTimerId) clearInterval(countdownTimerId);

    detector.reset();
    accumulatedMs = 0;
    activeStartMs = 0;
    goalAlerted = false;
    lastSavedSession = null;
    elFinishCard.classList.add('hidden');
    updateMetricsUI();

    status = 'countdown';
    countdownVal = 3;
    elCountdown.textContent = String(countdownVal);
    elCountdown.classList.remove('hidden');
    updateControlsUI();
    acquireWakeLock();
    if (prefs.soundOn) beeper.countdown(false);

    countdownTimerId = setInterval(() => {
      countdownVal -= 1;
      if (countdownVal > 0) {
        elCountdown.textContent = String(countdownVal);
        if (prefs.soundOn) beeper.countdown(false);
      } else {
        clearInterval(countdownTimerId);
        countdownTimerId = null;
        elCountdown.classList.add('hidden');
        status = 'running';
        activeStartMs = performance.now();
        updateControlsUI();
        if (prefs.soundOn) beeper.countdown(true);
      }
    }, 1000);
  }

  function drawOverlay(landmarks, res) {
    const w = elVideo.videoWidth || 640;
    const h = elVideo.videoHeight || 480;
    if (elOverlay.width !== w || elOverlay.height !== h) {
      elOverlay.width = w;
      elOverlay.height = h;
    }
    const ctx = elOverlay.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    if (!landmarks || !prefs.debugOn) return;

    // Vẽ khung xương khi bật Debug
    ctx.lineWidth = 3;
    ctx.strokeStyle = res.bodyVisible ? '#2fb364' : '#e09124';
    for (const [a, b] of SKELETON_EDGES) {
      const pa = landmarks[a];
      const pb = landmarks[b];
      if (!pa || !pb) continue;
      ctx.beginPath();
      ctx.moveTo(pa.x * w, pa.y * h);
      ctx.lineTo(pb.x * w, pb.y * h);
      ctx.stroke();
    }

    // Điểm khớp chính
    for (const idx of [LM.L_SHOULDER, LM.R_SHOULDER, LM.L_HIP, LM.R_HIP, LM.L_ANKLE, LM.R_ANKLE]) {
      const p = landmarks[idx];
      if (!p) continue;
      ctx.beginPath();
      ctx.arc(p.x * w, p.y * h, 5, 0, Math.PI * 2);
      ctx.fillStyle = idx === LM.L_ANKLE || idx === LM.R_ANKLE ? '#d4a13e' : '#f2eee6';
      ctx.fill();
    }

    // Trung điểm hông (tín hiệu đếm chính)
    const lh = landmarks[LM.L_HIP];
    const rh = landmarks[LM.R_HIP];
    if (lh && rh) {
      const hx = ((lh.x + rh.x) / 2) * w;
      const hy = ((lh.y + rh.y) / 2) * h;
      ctx.beginPath();
      ctx.arc(hx, hy, 8, 0, Math.PI * 2);
      ctx.fillStyle = res.phase === 'air' ? '#d9362b' : '#2fb364';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function drawDebugChart() {
    if (!prefs.debugOn) return;
    const ctx = elChart.getContext('2d');
    const w = elChart.width;
    const h = elChart.height;
    ctx.clearRect(0, 0, w, h);

    // Nền
    ctx.fillStyle = '#0e0e11';
    ctx.fillRect(0, 0, w, h);

    // Trục 0 và dải hiển thị [-0.08 .. +0.26]
    const minY = -0.08;
    const maxY = 0.26;
    const yOf = (v) => h - ((Math.max(minY, Math.min(maxY, v)) - minY) / (maxY - minY)) * h;

    // Đường 0
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, yOf(0));
    ctx.lineTo(w, yOf(0));
    ctx.stroke();

    // Đường ngưỡng lên (đỏ) & ngưỡng xuống (xanh)
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = '#d9362b';
    ctx.beginPath();
    ctx.moveTo(0, yOf(detector.upThreshold));
    ctx.lineTo(w, yOf(detector.upThreshold));
    ctx.stroke();

    ctx.strokeStyle = '#2fb364';
    ctx.beginPath();
    ctx.moveTo(0, yOf(detector.downThreshold));
    ctx.lineTo(w, yOf(detector.downThreshold));
    ctx.stroke();
    ctx.setLineDash([]);

    const hist = detector.history;
    if (hist.length < 2) return;
    const stepX = w / 140;

    // Đường 2 cổ chân cùng nhấc (vàng đồng)
    ctx.strokeStyle = '#d4a13e';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    hist.forEach((pt, i) => {
      const x = i * stepX;
      const y = yOf(pt.a);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Đường hông làm mượt (trắng sáng)
    ctx.strokeStyle = '#f2eee6';
    ctx.lineWidth = 2;
    ctx.beginPath();
    hist.forEach((pt, i) => {
      const x = i * stepX;
      const y = yOf(pt.h);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Dấu chấm đỏ tại mỗi nhịp đã đếm
    hist.forEach((pt, i) => {
      if (!pt.j) return;
      ctx.beginPath();
      ctx.arc(i * stepX, yOf(pt.h), 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#d9362b';
      ctx.fill();
    });

    elDebugReadout.textContent =
      `FPS ${currentFps} · Hip ${detector.smoothHip.toFixed(2)} · Cổ chân ${detector.smoothAnkleBoth.toFixed(2)} · Lên ${detector.upThreshold.toFixed(2)} · ${detector.phase.toUpperCase()}`;
  }

  function startRenderLoop() {
    if (rafId) cancelAnimationFrame(rafId);

    const loop = () => {
      rafId = requestAnimationFrame(loop);
      if (!stream || !landmarker || elVideo.readyState < 2) return;

      const now = performance.now();
      if (elVideo.currentTime === lastVideoTime) {
        if (status === 'running') updateMetricsUI();
        return;
      }
      lastVideoTime = elVideo.currentTime;

      fpsCounter += 1;
      if (now - fpsLastCheck >= 1000) {
        currentFps = fpsCounter;
        fpsCounter = 0;
        fpsLastCheck = now;
      }

      try {
        const result = landmarker.detectForVideo(elVideo, now);
        const landmarks = result && result.landmarks && result.landmarks[0] ? result.landmarks[0] : null;
        const isCounting = status === 'running';
        const res = detector.process(landmarks, now, isCounting);

        // Ẩn khung hướng dẫn khi đã thấy đủ toàn thân và đang chạy
        elGuide.classList.toggle('hidden', res.bodyVisible && status === 'running');

        if (!res.bodyVisible) {
          if (res.reason !== lastWarningText) {
            lastWarningText = res.reason;
            showAlert(res.reason, 'warn');
          }
        } else if (lastWarningText) {
          lastWarningText = '';
          showAlert('');
        }

        if (res.jumped) {
          if (prefs.soundOn) beeper.jump();
          elCountNum.classList.remove('jc-pop');
          void elCountNum.offsetWidth;
          elCountNum.classList.add('jc-pop');

          const tgt = Number(prefs.target) || 0;
          if (tgt > 0 && res.count >= tgt && !goalAlerted) {
            goalAlerted = true;
            if (prefs.soundOn) beeper.goalReached();
            if (navigator.vibrate) {
              try { navigator.vibrate([120, 80, 180]); } catch { /* ignore */ }
            }
            if (onToast) onToast(`Đạt mục tiêu ${tgt} lần nhảy dây!`, 'success');
          }
        }

        drawOverlay(landmarks, res);
        drawDebugChart();
        updateMetricsUI();
      } catch (err) {
        console.warn('Pose detect frame error:', err);
      }
    };

    rafId = requestAnimationFrame(loop);
  }

  async function finishSession() {
    if (status === 'running' && activeStartMs > 0) {
      accumulatedMs += performance.now() - activeStartMs;
      activeStartMs = 0;
    }
    status = 'finished';
    releaseWakeLock();
    updateControlsUI();

    const finalCount = detector.count;
    const durationSec = Math.round(accumulatedMs / 1000);
    const rpm = detector.getRpm(Math.max(1, durationSec));

    if (finalCount > 0) {
      lastSavedSession = {
        id: `jc_${Date.now()}`,
        date: getTodayVN(),
        time: getCurrentTimeVN(),
        count: finalCount,
        durationSec,
        rpm,
        target: Number(prefs.target) || 0,
      };
      historyList = await appendCameraHistory(lastSavedSession);
      renderHistory();
    }

    elFinishCard.classList.remove('hidden');
    elFinishCard.innerHTML = `
      <div style="font-weight:850;font-size:14px;margin-bottom:4px;">Kết quả phiên nhảy dây</div>
      <div class="small-muted" style="margin-bottom:10px;">
        Tổng <strong>${finalCount} reps</strong> · Thời gian <strong>${formatSeconds(durationSec)}</strong> · Tốc độ <strong>${rpm} lần/phút</strong>
      </div>
      ${
        finalCount > 0 && typeof onApplyReps === 'function'
          ? `<button type="button" class="btn btn-primary btn-sm btn-full" id="jcBtnApplyReps">
               Điền ${finalCount} reps vào bài Nhảy dây hôm nay
             </button>`
          : `<div class="small-muted">Chưa đếm được nhịp nhảy nào — thử đứng lùi ra 2–3m hoặc tăng độ nhạy.</div>`
      }
    `;

    const btnApply = elFinishCard.querySelector('#jcBtnApplyReps');
    if (btnApply) {
      btnApply.addEventListener('click', async () => {
        await onApplyReps(finalCount, { durationSec, rpm });
        cleanupAndClose();
      });
    }
  }

  // Dọn dẹp camera & listener khi đóng hoặc rời trang
  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      if (status === 'running') {
        accumulatedMs += performance.now() - activeStartMs;
        activeStartMs = 0;
        status = 'paused';
      }
      stopCameraStream();
      status = 'idle';
      updateControlsUI();
      elStageStatus.classList.remove('hidden');
      elStageStatus.textContent = 'Camera đã tự tắt khi bạn rời trang. Bấm "Bật camera" để tiếp tục.';
    }
  };

  const onPageHide = () => {
    stopCameraStream();
  };

  const onKeyDown = (ev) => {
    if (ev.key === 'Escape') cleanupAndClose();
  };

  function cleanupAndClose() {
    stopCameraStream();
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('beforeunload', onPageHide);
    window.removeEventListener('keydown', onKeyDown);
    backdrop.remove();
    document.body.style.overflow = '';
  }

  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('beforeunload', onPageHide);
  window.addEventListener('keydown', onKeyDown);

  // Gắn sự kiện nút bấm
  backdrop.querySelector('#jcBtnClose').addEventListener('click', cleanupAndClose);

  elBtnFlip.addEventListener('click', async () => {
    prefs.facingMode = prefs.facingMode === 'user' ? 'environment' : 'user';
    elBtnFlip.textContent = prefs.facingMode === 'user' ? 'Cam trước' : 'Cam sau';
    elStage.classList.toggle('is-mirror', prefs.facingMode === 'user');
    await savePrefs(prefs);
    if (stream) {
      await startCameraAndModel();
    }
  });

  elBtnDebug.addEventListener('click', async () => {
    prefs.debugOn = !prefs.debugOn;
    elBtnDebug.classList.toggle('is-on', prefs.debugOn);
    elDebugPanel.classList.toggle('hidden', !prefs.debugOn);
    if (!prefs.debugOn) {
      const ctx = elOverlay.getContext('2d');
      ctx.clearRect(0, 0, elOverlay.width, elOverlay.height);
    }
    await savePrefs(prefs);
  });

  elBtnPrimary.addEventListener('click', async () => {
    if (status === 'idle') {
      const ok = await startCameraAndModel();
      if (ok) {
        // Sẵn sàng, người dùng có thể căn khung rồi bấm Bắt đầu (3s)
        elStageStatus.classList.add('hidden');
      }
    } else if (status === 'ready' || status === 'finished') {
      startCountdownAndRun();
    }
  });

  elBtnPause.addEventListener('click', () => {
    if (status === 'running') {
      accumulatedMs += performance.now() - activeStartMs;
      activeStartMs = 0;
      status = 'paused';
      releaseWakeLock();
      updateControlsUI();
    } else if (status === 'paused') {
      activeStartMs = performance.now();
      status = 'running';
      acquireWakeLock();
      updateControlsUI();
    }
  });

  elBtnReset.addEventListener('click', () => {
    detector.reset();
    accumulatedMs = 0;
    activeStartMs = status === 'running' ? performance.now() : 0;
    goalAlerted = false;
    elFinishCard.classList.add('hidden');
    updateMetricsUI();
  });

  elBtnFinish.addEventListener('click', finishSession);

  elInputTarget.addEventListener('change', async () => {
    const v = Math.max(0, Math.min(5000, parseInt(elInputTarget.value, 10) || 0));
    prefs.target = v;
    elInputTarget.value = String(v);
    goalAlerted = false;
    await savePrefs(prefs);
    updateMetricsUI();
  });

  elBtnSound.addEventListener('click', async () => {
    prefs.soundOn = !prefs.soundOn;
    elBtnSound.textContent = prefs.soundOn ? 'Đang bật' : 'Đã tắt';
    elBtnSound.classList.toggle('btn-dark', prefs.soundOn);
    elBtnSound.classList.toggle('btn-secondary', !prefs.soundOn);
    if (prefs.soundOn) beeper.jump();
    await savePrefs(prefs);
  });

  elInputSens.addEventListener('input', () => {
    const val = Number(elInputSens.value);
    prefs.sensitivity = val;
    elSensLabel.textContent = `Mức ${val}/10`;
    detector.setSensitivity(val);
    drawDebugChart();
  });

  elInputSens.addEventListener('change', () => savePrefs(prefs));

  renderHistory();
  updateMetricsUI();
  updateControlsUI();
}
