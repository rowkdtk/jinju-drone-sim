import { AXES, clampAxis, createNeutralInput } from './InputAdapter.js';
import { INPUT_DEFAULTS } from '../config.js';

function applyDeadzoneAndExpo(rawValue, deadzone, expo) {
  const clamped = clampAxis(rawValue);
  const abs = Math.abs(clamped);
  if (abs <= deadzone) return 0;

  const normalized = (abs - deadzone) / Math.max(0.001, 1 - deadzone);
  const shaped = (1 - expo) * normalized + expo * normalized * normalized * normalized;
  return clampAxis(Math.sign(clamped) * shaped);
}

/**
 * 공통 입력 관리자 (InputManager)
 * - 모든 어댑터의 표준 스냅샷을 수신
 * - 데드존, 감도 곡선(Expo), 축 반전, 중립 캘리브레이션, 연결 끊김/포커스 이탈 Failsafe를 단일 지점에서 처리
 */
export class InputManager {
  constructor({ adapters, onFailsafe = null } = {}) {
    this.adapters = adapters; // { keyboard, gamepad, touch, rc2 }
    this.onFailsafe = onFailsafe;

    this.settings = {
      deadzone: INPUT_DEFAULTS.deadzone,
      expo: INPUT_DEFAULTS.expo,
      invert: { ...INPUT_DEFAULTS.invert },
      calibration: { ...INPUT_DEFAULTS.calibration },
    };

    this.prevExternalConnected = {
      gamepad: false,
      rc2: false,
    };

    this.activeSource = 'KEY';
    this.gamepadConnected = false;
    this.gamepadName = '';
    this.lastRawExternal = createNeutralInput(false);
    this.currentOutput = createNeutralInput(true);
    this.failsafeHoldFrames = 0;

    this._onBlur = () => this.triggerFailsafe('창 포커스 이탈로 입력 중립 복귀');
    this._onVisibilityChange = () => {
      if (document.hidden) {
        this.triggerFailsafe('백그라운드 전환으로 입력 중립 복귀');
      }
    };

    window.addEventListener('blur', this._onBlur);
    document.addEventListener('visibilitychange', this._onVisibilityChange);
  }

  configure(partial) {
    if (typeof partial.deadzone === 'number') {
      this.settings.deadzone = Math.max(0, Math.min(0.4, partial.deadzone));
    }
    if (typeof partial.expo === 'number') {
      this.settings.expo = Math.max(0, Math.min(0.9, partial.expo));
    }
    if (partial.invert) {
      for (const axis of AXES) {
        if (typeof partial.invert[axis] === 'boolean') {
          this.settings.invert[axis] = partial.invert[axis];
        }
      }
    }
    if (partial.calibration) {
      for (const axis of AXES) {
        if (typeof partial.calibration[axis] === 'number') {
          this.settings.calibration[axis] = clampAxis(partial.calibration[axis]);
        }
      }
    }
  }

  /**
   * 현재 연결된 아날로그 장치(게임패드/RC2)의 스틱 위치를 중립(0) 오프셋으로 저장
   */
  calibrateNeutral() {
    const raw = this.lastRawExternal.connected ? this.lastRawExternal : createNeutralInput(true);
    for (const axis of AXES) {
      this.settings.calibration[axis] = clampAxis(raw[axis]);
    }
    return { ...this.settings.calibration };
  }

  resetCalibration() {
    for (const axis of AXES) {
      this.settings.calibration[axis] = 0;
    }
    return { ...this.settings.calibration };
  }

  resetInputs() {
    for (const adapter of Object.values(this.adapters)) {
      if (adapter && typeof adapter.reset === 'function') {
        adapter.reset();
      }
    }
    this.failsafeHoldFrames = 2;
    this.currentOutput = createNeutralInput(true);
  }

  triggerFailsafe(reason = '입력 Failsafe 작동') {
    this.resetInputs();
    if (typeof this.onFailsafe === 'function') {
      this.onFailsafe(reason);
    }
  }

  _processSnapshot(snapshot, applyCalibration) {
    const processed = createNeutralInput(snapshot.connected, snapshot.timestamp);
    if (!snapshot.connected) return processed;

    for (const axis of AXES) {
      const offset = applyCalibration ? this.settings.calibration[axis] : 0;
      const calibrated = clampAxis(snapshot[axis] - offset);
      const shaped = applyDeadzoneAndExpo(calibrated, this.settings.deadzone, this.settings.expo);
      const sign = this.settings.invert[axis] ? -1 : 1;
      processed[axis] = clampAxis(shaped * sign);
    }

    return processed;
  }

  _magnitude(snap) {
    return Math.abs(snap.throttle) + Math.abs(snap.yaw) + Math.abs(snap.pitch) + Math.abs(snap.roll);
  }

  update() {
    const now = performance.now();

    if (this.failsafeHoldFrames > 0) {
      this.failsafeHoldFrames -= 1;
      this.currentOutput = createNeutralInput(true, now);
      return this.currentOutput;
    }

    const kbRaw = this.adapters.keyboard ? this.adapters.keyboard.read() : createNeutralInput(false, now);
    const touchRaw = this.adapters.touch ? this.adapters.touch.read() : createNeutralInput(false, now);
    const padRaw = this.adapters.gamepad ? this.adapters.gamepad.read() : createNeutralInput(false, now);
    const rc2Raw = this.adapters.rc2 ? this.adapters.rc2.read() : createNeutralInput(false, now);

    // 외부 컨트롤러 연결 끊김 Failsafe 감지
    if (this.prevExternalConnected.gamepad && !padRaw.connected) {
      this.prevExternalConnected.gamepad = false;
      this.gamepadConnected = false;
      this.gamepadName = '';
      this.triggerFailsafe('게임패드 연결 끊김 — 즉시 중립(0) 복귀');
      return this.currentOutput;
    }
    if (this.prevExternalConnected.rc2 && !rc2Raw.connected) {
      this.prevExternalConnected.rc2 = false;
      this.triggerFailsafe('RC 2 연결 끊김 — 즉시 중립(0) 복귀');
      return this.currentOutput;
    }

    this.prevExternalConnected.gamepad = padRaw.connected;
    this.prevExternalConnected.rc2 = rc2Raw.connected;
    this.gamepadConnected = padRaw.connected;
    this.gamepadName = padRaw.connected && this.adapters.gamepad ? this.adapters.gamepad.getDeviceName() : '';
    this.lastRawExternal = rc2Raw.connected ? rc2Raw : padRaw;

    const touchProcessed = this._processSnapshot(touchRaw, false);
    const rc2Processed = this._processSnapshot(rc2Raw, true);
    const padProcessed = this._processSnapshot(padRaw, true);
    const kbProcessed = this._processSnapshot(kbRaw, false);

    // 우선순위: 터치 스틱(활성) > RC 2(입력 시) > 게임패드(입력 시) > 키보드
    if (this.adapters.touch?.isActive() || this._magnitude(touchProcessed) > 0.001) {
      this.activeSource = 'TOUCH';
      this.currentOutput = touchProcessed;
    } else if (rc2Processed.connected && this._magnitude(rc2Processed) > 0.001) {
      this.activeSource = 'RC2';
      this.currentOutput = rc2Processed;
    } else if (padProcessed.connected && this._magnitude(padProcessed) > 0.001) {
      this.activeSource = 'PAD';
      this.currentOutput = padProcessed;
    } else if (this._magnitude(kbProcessed) > 0.001) {
      this.activeSource = 'KEY';
      this.currentOutput = kbProcessed;
    } else {
      if (padProcessed.connected) {
        this.activeSource = 'PAD';
      } else if (this.activeSource !== 'TOUCH') {
        this.activeSource = 'KEY';
      }
      this.currentOutput = createNeutralInput(true, now);
    }

    return this.currentOutput;
  }

  hasFlightInput(threshold = 0.02) {
    return this._magnitude(this.currentOutput) > threshold;
  }

  getState() {
    return {
      output: this.currentOutput,
      activeSource: this.activeSource,
      gamepadConnected: this.gamepadConnected,
      gamepadName: this.gamepadName,
      settings: this.settings,
    };
  }

  dispose() {
    window.removeEventListener('blur', this._onBlur);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    for (const adapter of Object.values(this.adapters)) {
      if (adapter && typeof adapter.dispose === 'function') {
        adapter.dispose();
      }
    }
  }
}
