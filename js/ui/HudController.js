import { INPUT_DEFAULTS, PHYSICS_DEFAULTS, STORAGE_KEYS } from '../config.js';

export function formatTimeMs(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '--:--.--';
  const totalCs = Math.floor(ms / 10);
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const sec = totalSec % 60;
  const min = Math.floor(totalSec / 60);
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export class HudController {
  constructor({ onToggleCamera, onReset, onPhysicsSettingChange, onInputSettingChange, onCalibrate, onCalibrateReset }) {
    this.callbacks = {
      onToggleCamera,
      onReset,
      onPhysicsSettingChange,
      onInputSettingChange,
      onCalibrate,
      onCalibrateReset,
    };

    this.els = {
      ring: document.getElementById('hud-ring'),
      timer: document.getElementById('hud-timer'),
      best: document.getElementById('hud-best'),
      alt: document.getElementById('hud-alt'),
      spd: document.getElementById('hud-spd'),
      wind: document.getElementById('hud-wind'),
      btnCamera: document.getElementById('btn-camera'),
      btnCameraLabel: document.getElementById('btn-camera-label'),
      btnReset: document.getElementById('btn-reset'),
      btnSettings: document.getElementById('btn-settings'),
      fpvOverlay: document.getElementById('fpv-overlay'),
      compassArrow: document.getElementById('compass-arrow'),
      nextRingText: document.getElementById('next-ring-text'),
      toast: document.getElementById('hud-toast'),
      finishBanner: document.getElementById('finish-banner'),
      finishTime: document.getElementById('finish-time'),
      finishBestNote: document.getElementById('finish-best-note'),
      btnFinishReset: document.getElementById('btn-finish-reset'),
      gaugeLeftDot: document.getElementById('gauge-left-dot'),
      gaugeRightDot: document.getElementById('gauge-right-dot'),
      inputSource: document.getElementById('hud-input-source'),
      gamepadDot: document.getElementById('hud-gamepad-dot'),
      touchControls: document.getElementById('touch-controls'),
      // 설정 모달
      settingsModal: document.getElementById('settings-modal'),
      btnCloseSettings: document.getElementById('btn-close-settings'),
      rangeSpeed: document.getElementById('range-speed'),
      valSpeed: document.getElementById('val-speed'),
      rangeWind: document.getElementById('range-wind'),
      valWind: document.getElementById('val-wind'),
      rangeDeadzone: document.getElementById('range-deadzone'),
      valDeadzone: document.getElementById('val-deadzone'),
      rangeExpo: document.getElementById('range-expo'),
      valExpo: document.getElementById('val-expo'),
      chkInvThrottle: document.getElementById('chk-inv-throttle'),
      chkInvYaw: document.getElementById('chk-inv-yaw'),
      chkInvPitch: document.getElementById('chk-inv-pitch'),
      chkInvRoll: document.getElementById('chk-inv-roll'),
      btnCalibrate: document.getElementById('btn-calibrate'),
      btnCalibReset: document.getElementById('btn-calib-reset'),
      calibStatus: document.getElementById('calib-status'),
      chkShowTouch: document.getElementById('chk-show-touch'),
      gamepadStatus: document.getElementById('gamepad-status'),
    };

    this.toastTimerId = null;
    this.showTouchOnDesktop = INPUT_DEFAULTS.showTouchOnDesktop;
    this.bestTimeMs = this._loadBestTime();

    this._bindEvents();
    this._applySavedSettings();
    this.updateBestTimeDisplay();
    this.updateTouchVisibility();
  }

  _loadBestTime() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEYS.BEST_TIME);
      if (!raw) return null;
      const val = Number(raw);
      return Number.isFinite(val) && val > 0 ? val : null;
    } catch {
      return null;
    }
  }

  saveBestTimeIfBetter(elapsedMs) {
    if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) {
      return { isNewBest: false, bestMs: this.bestTimeMs };
    }
    const isNewBest = this.bestTimeMs === null || elapsedMs < this.bestTimeMs;
    if (isNewBest) {
      this.bestTimeMs = elapsedMs;
      try {
        window.localStorage.setItem(STORAGE_KEYS.BEST_TIME, String(Math.round(elapsedMs)));
      } catch {
        // Safari 개인정보 보호 모드 등 저장 불가 환경 무시
      }
      this.updateBestTimeDisplay();
    }
    return { isNewBest, bestMs: this.bestTimeMs };
  }

  updateBestTimeDisplay() {
    this.els.best.textContent = this.bestTimeMs !== null ? formatTimeMs(this.bestTimeMs) : '--:--.--';
  }

  _loadSettings() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEYS.SETTINGS);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  _persistSettings() {
    const payload = {
      speedScale: Number(this.els.rangeSpeed.value),
      windSpeed: Number(this.els.rangeWind.value),
      deadzone: Number(this.els.rangeDeadzone.value),
      expo: Number(this.els.rangeExpo.value),
      invert: {
        throttle: this.els.chkInvThrottle.checked,
        yaw: this.els.chkInvYaw.checked,
        pitch: this.els.chkInvPitch.checked,
        roll: this.els.chkInvRoll.checked,
      },
      showTouchOnDesktop: this.els.chkShowTouch.checked,
    };
    try {
      window.localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(payload));
    } catch {
      // 저장 불가 환경 무시
    }
  }

  _applySavedSettings() {
    const saved = this._loadSettings();
    const speedScale = saved?.speedScale ?? PHYSICS_DEFAULTS.speedScale;
    const windSpeed = saved?.windSpeed ?? PHYSICS_DEFAULTS.windSpeed;
    const deadzone = saved?.deadzone ?? INPUT_DEFAULTS.deadzone;
    const expo = saved?.expo ?? INPUT_DEFAULTS.expo;
    const invert = { ...INPUT_DEFAULTS.invert, ...(saved?.invert || {}) };
    this.showTouchOnDesktop = Boolean(saved?.showTouchOnDesktop ?? INPUT_DEFAULTS.showTouchOnDesktop);

    this.els.rangeSpeed.value = String(speedScale);
    this.els.rangeWind.value = String(windSpeed);
    this.els.rangeDeadzone.value = String(deadzone);
    this.els.rangeExpo.value = String(expo);
    this.els.chkInvThrottle.checked = invert.throttle;
    this.els.chkInvYaw.checked = invert.yaw;
    this.els.chkInvPitch.checked = invert.pitch;
    this.els.chkInvRoll.checked = invert.roll;
    this.els.chkShowTouch.checked = this.showTouchOnDesktop;

    this._syncRangeLabels();
    this.callbacks.onPhysicsSettingChange({ speedScale, windSpeed });
    this.callbacks.onInputSettingChange({ deadzone, expo, invert });
  }

  _syncRangeLabels() {
    const spd = Number(this.els.rangeSpeed.value);
    const wind = Number(this.els.rangeWind.value);
    const dz = Number(this.els.rangeDeadzone.value);
    const expo = Number(this.els.rangeExpo.value);

    this.els.valSpeed.textContent = `${spd.toFixed(1)}x`;
    this.els.valWind.textContent = `${wind.toFixed(1)} m/s`;
    this.els.valDeadzone.textContent = dz.toFixed(2);
    this.els.valExpo.textContent = expo.toFixed(2);
    this.els.wind.textContent = `풍속 ${wind.toFixed(1)}`;
  }

  _bindEvents() {
    this.els.btnCamera.addEventListener('click', () => {
      this.els.btnCamera.blur();
      this.callbacks.onToggleCamera();
    });

    this.els.btnReset.addEventListener('click', () => {
      this.els.btnReset.blur();
      this.callbacks.onReset();
    });

    this.els.btnFinishReset.addEventListener('click', () => {
      this.callbacks.onReset();
    });

    this.els.btnSettings.addEventListener('click', () => this.openSettings());
    this.els.btnCloseSettings.addEventListener('click', () => this.closeSettings());
    this.els.settingsModal.addEventListener('click', (event) => {
      if (event.target === this.els.settingsModal) {
        this.closeSettings();
      }
    });

    const onPhysicsInput = () => {
      this._syncRangeLabels();
      this.callbacks.onPhysicsSettingChange({
        speedScale: Number(this.els.rangeSpeed.value),
        windSpeed: Number(this.els.rangeWind.value),
      });
      this._persistSettings();
    };
    this.els.rangeSpeed.addEventListener('input', onPhysicsInput);
    this.els.rangeWind.addEventListener('input', onPhysicsInput);

    const onInputConfigChange = () => {
      this._syncRangeLabels();
      this.callbacks.onInputSettingChange({
        deadzone: Number(this.els.rangeDeadzone.value),
        expo: Number(this.els.rangeExpo.value),
        invert: {
          throttle: this.els.chkInvThrottle.checked,
          yaw: this.els.chkInvYaw.checked,
          pitch: this.els.chkInvPitch.checked,
          roll: this.els.chkInvRoll.checked,
        },
      });
      this._persistSettings();
    };

    this.els.rangeDeadzone.addEventListener('input', onInputConfigChange);
    this.els.rangeExpo.addEventListener('input', onInputConfigChange);
    this.els.chkInvThrottle.addEventListener('change', onInputConfigChange);
    this.els.chkInvYaw.addEventListener('change', onInputConfigChange);
    this.els.chkInvPitch.addEventListener('change', onInputConfigChange);
    this.els.chkInvRoll.addEventListener('change', onInputConfigChange);

    this.els.btnCalibrate.addEventListener('click', () => {
      const calib = this.callbacks.onCalibrate();
      this.updateCalibrationStatus(calib);
      this.showToast('중립 캘리브레이션 완료', 'ok');
    });

    this.els.btnCalibReset.addEventListener('click', () => {
      const calib = this.callbacks.onCalibrateReset();
      this.updateCalibrationStatus(calib);
      this.showToast('중립 오프셋 초기화', 'info');
    });

    this.els.chkShowTouch.addEventListener('change', () => {
      this.showTouchOnDesktop = this.els.chkShowTouch.checked;
      this.updateTouchVisibility();
      this._persistSettings();
    });

    window.addEventListener('resize', () => this.updateTouchVisibility());
  }

  updateCalibrationStatus(calib) {
    this.els.calibStatus.textContent =
      `현재 오프셋: THR ${calib.throttle.toFixed(2)} / YAW ${calib.yaw.toFixed(2)} / PIT ${calib.pitch.toFixed(2)} / ROL ${calib.roll.toFixed(2)}`;
  }

  updateTouchVisibility() {
    const isCoarsePointer = window.matchMedia('(pointer: coarse)').matches;
    const isMobileViewport = window.innerWidth <= 768;
    const hasTouchPoints = (navigator.maxTouchPoints || 0) > 0;
    const visible = this.showTouchOnDesktop || isCoarsePointer || isMobileViewport || hasTouchPoints;
    this.els.touchControls.classList.toggle('visible', visible);
  }

  openSettings() {
    this.els.settingsModal.classList.remove('hidden');
  }

  closeSettings() {
    this.els.settingsModal.classList.add('hidden');
  }

  isSettingsOpen() {
    return !this.els.settingsModal.classList.contains('hidden');
  }

  setCameraMode(mode) {
    const isFpv = mode === 'fpv';
    this.els.btnCameraLabel.textContent = isFpv ? '1인칭 FPV' : '3인칭';
    this.els.fpvOverlay.classList.toggle('hidden', !isFpv);
  }

  showToast(message, variant = 'info', durationMs = 2100) {
    if (this.toastTimerId !== null) {
      window.clearTimeout(this.toastTimerId);
    }
    this.els.toast.textContent = message;
    this.els.toast.className = 'hud-toast';
    if (variant === 'warn') this.els.toast.classList.add('warn');
    if (variant === 'ok') this.els.toast.classList.add('ok');

    this.toastTimerId = window.setTimeout(() => {
      this.els.toast.classList.add('hidden');
      this.toastTimerId = null;
    }, durationMs);
  }

  showFinish(elapsedMs, isNewBest, bestMs) {
    this.els.finishTime.textContent = formatTimeMs(elapsedMs);
    this.els.finishBestNote.textContent = isNewBest
      ? '새 최고기록을 달성했습니다!'
      : `최고기록: ${formatTimeMs(bestMs)}`;
    this.els.finishBanner.classList.remove('hidden');
  }

  hideFinish() {
    this.els.finishBanner.classList.add('hidden');
  }

  update({ progress, timerMs, physicsState, guidance, inputState }) {
    this.els.ring.textContent = `${progress.passed} / ${progress.total}`;
    this.els.timer.textContent = formatTimeMs(timerMs);
    this.els.alt.textContent = `ALT ${physicsState.altitude.toFixed(1)}m`;
    this.els.spd.textContent = `${physicsState.speed.toFixed(1)}m/s`;

    // 다음 목표 링 안내
    if (guidance.activeId !== null) {
      const deg = (guidance.relativeAngleRad * 180) / Math.PI;
      this.els.compassArrow.style.transform = `rotate(${deg.toFixed(1)}deg)`;
      this.els.nextRingText.textContent = `목표: ${guidance.activeId}번 링 · ${Math.round(guidance.distance)}m`;
    } else {
      this.els.compassArrow.style.transform = 'rotate(0deg)';
      this.els.nextRingText.textContent = '모든 체크포인트 완주!';
    }

    // 스틱 입력 게이지
    const out = inputState.output;
    const rangePx = 13;
    this.els.gaugeLeftDot.style.transform =
      `translate(calc(-50% + ${(out.yaw * rangePx).toFixed(1)}px), calc(-50% + ${(-out.throttle * rangePx).toFixed(1)}px))`;
    this.els.gaugeRightDot.style.transform =
      `translate(calc(-50% + ${(out.roll * rangePx).toFixed(1)}px), calc(-50% + ${(-out.pitch * rangePx).toFixed(1)}px))`;

    this.els.inputSource.textContent = inputState.activeSource;
    this.els.gamepadDot.classList.toggle('connected', inputState.gamepadConnected);
    this.els.gamepadStatus.textContent = inputState.gamepadConnected
      ? `게임패드 연결됨: ${inputState.gamepadName}`
      : '게임패드: 연결되지 않음 (연결 후 아무 버튼이나 누르세요)';
  }
}
