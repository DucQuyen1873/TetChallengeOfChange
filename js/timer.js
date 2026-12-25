/**
 * Bộ đếm giờ nghỉ giữa các set và đếm giờ khởi động 5 phút.
 * Tính theo mốc thời gian thực (Date.now()) để chính xác ngay cả khi màn hình tắt/chuyển app.
 */

export class WorkoutTimer {
  constructor(onTick, onComplete) {
    this.onTick = onTick;
    this.onComplete = onComplete;
    this.intervalId = null;
    this.audioCtx = null;
    this.state = {
      active: false,
      paused: false,
      mode: 'rest', // 'rest' | 'warmup'
      label: '',
      totalSec: 0,
      remainingSec: 0,
      endTimeMs: 0,
    };
  }

  _playTone(freq = 880, duration = 0.16, delay = 0) {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.audioCtx) {
        this.audioCtx = new AudioCtx();
      }
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume();
      }
      const now = this.audioCtx.currentTime + delay;
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.18, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // Bỏ qua nếu trình duyệt chặn âm thanh
    }
  }

  _notifyDone() {
    this._playTone(880, 0.15, 0);
    this._playTone(1046, 0.15, 0.2);
    this._playTone(1318, 0.26, 0.4);
    if (navigator.vibrate) {
      try {
        navigator.vibrate([180, 100, 180, 100, 260]);
      } catch {
        // ignore
      }
    }
  }

  start(seconds, label = 'Nghỉ giữa set', mode = 'rest') {
    this.stop(false);
    const total = Math.max(5, Math.round(seconds));
    this.state = {
      active: true,
      paused: false,
      mode,
      label,
      totalSec: total,
      remainingSec: total,
      endTimeMs: Date.now() + total * 1000,
    };

    // Khởi tạo AudioContext từ tương tác người dùng để cuối giờ phát chuông được trên iOS
    this._playTone(520, 0.06, 0);

    this._emit();
    this.intervalId = setInterval(() => this._tick(), 250);
  }

  _tick() {
    if (!this.state.active || this.state.paused) return;
    const remMs = this.state.endTimeMs - Date.now();
    const remSec = Math.ceil(remMs / 1000);

    if (remSec <= 0) {
      const finishedMode = this.state.mode;
      const finishedLabel = this.state.label;
      this.stop(false);
      this._notifyDone();
      if (this.onComplete) {
        this.onComplete({ mode: finishedMode, label: finishedLabel });
      }
      return;
    }

    if (remSec !== this.state.remainingSec) {
      this.state.remainingSec = remSec;
      if (remSec <= 3 && remSec > 0) {
        this._playTone(660, 0.07, 0);
      }
      this._emit();
    }
  }

  adjust(deltaSec) {
    if (!this.state.active) return;
    if (this.state.paused) {
      this.state.remainingSec = Math.max(1, this.state.remainingSec + deltaSec);
      this.state.totalSec = Math.max(this.state.totalSec, this.state.remainingSec);
    } else {
      this.state.endTimeMs = Math.max(Date.now() + 1000, this.state.endTimeMs + deltaSec * 1000);
      const rem = Math.ceil((this.state.endTimeMs - Date.now()) / 1000);
      this.state.remainingSec = rem;
      this.state.totalSec = Math.max(this.state.totalSec, rem);
    }
    this._emit();
  }

  togglePause() {
    if (!this.state.active) return;
    if (this.state.paused) {
      this.state.paused = false;
      this.state.endTimeMs = Date.now() + this.state.remainingSec * 1000;
    } else {
      this.state.paused = true;
      this.state.remainingSec = Math.max(1, Math.ceil((this.state.endTimeMs - Date.now()) / 1000));
    }
    this._emit();
  }

  stop(emitUpdate = true) {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.state.active = false;
    this.state.paused = false;
    this.state.remainingSec = 0;
    if (emitUpdate) this._emit();
  }

  _emit() {
    if (this.onTick) this.onTick({ ...this.state });
  }
}
