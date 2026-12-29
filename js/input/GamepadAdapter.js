import { InputAdapter, clampAxis, createNeutralInput } from './InputAdapter.js';

/**
 * 표준 Gamepad API 어댑터 (Mode 2)
 * - 왼스틱: axes[0] = yaw, -axes[1] = throttle
 * - 오른스틱: axes[2] = roll, -axes[3] = pitch
 */
export class GamepadAdapter extends InputAdapter {
  constructor() {
    super('gamepad', 'PAD');
    this.activeIndex = null;
    this.deviceName = '';

    this._onConnect = (event) => {
      if (event.gamepad) {
        this.activeIndex = event.gamepad.index;
        this.deviceName = event.gamepad.id || 'Gamepad';
      }
    };

    this._onDisconnect = (event) => {
      if (event.gamepad && event.gamepad.index === this.activeIndex) {
        this.activeIndex = null;
        this.deviceName = '';
      }
    };

    window.addEventListener('gamepadconnected', this._onConnect);
    window.addEventListener('gamepaddisconnected', this._onDisconnect);
  }

  _findActiveGamepad() {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return null;
    }

    const pads = navigator.getGamepads();
    if (!pads) return null;

    if (this.activeIndex !== null && pads[this.activeIndex] && pads[this.activeIndex].connected) {
      return pads[this.activeIndex];
    }

    for (let i = 0; i < pads.length; i += 1) {
      if (pads[i] && pads[i].connected) {
        this.activeIndex = pads[i].index;
        this.deviceName = pads[i].id || `Gamepad #${i + 1}`;
        return pads[i];
      }
    }

    this.activeIndex = null;
    this.deviceName = '';
    return null;
  }

  read() {
    const pad = this._findActiveGamepad();
    if (!pad) {
      return createNeutralInput(false);
    }

    const axes = pad.axes || [];
    const yaw = clampAxis(axes[0] ?? 0);
    const throttle = clampAxis(-(axes[1] ?? 0));
    const roll = clampAxis(axes[2] ?? 0);
    const pitch = clampAxis(-(axes[3] ?? 0));

    return {
      throttle,
      yaw,
      pitch,
      roll,
      timestamp: pad.timestamp || performance.now(),
      connected: true,
    };
  }

  getDeviceName() {
    return this.deviceName;
  }

  reset() {
    // 게임패드는 하드웨어 폴링 장치이므로 별도 내부 래치 없음
  }

  dispose() {
    window.removeEventListener('gamepadconnected', this._onConnect);
    window.removeEventListener('gamepaddisconnected', this._onDisconnect);
  }
}
