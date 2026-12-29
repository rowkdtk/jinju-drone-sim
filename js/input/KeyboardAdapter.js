import { InputAdapter, clampAxis, createNeutralInput } from './InputAdapter.js';

const FLIGHT_CODES = new Set([
  'KeyW',
  'KeyS',
  'KeyA',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

/**
 * PC 키보드 Mode 2 입력 어댑터
 * - W/S: throttle (+1 / -1)
 * - A/D: yaw (-1 좌회전 반시계 / +1 우회전 시계)
 * - ArrowUp/Down: pitch (+1 기수 전진 / -1 후진)
 * - ArrowLeft/Right: roll (-1 좌이동 / +1 우이동)
 */
export class KeyboardAdapter extends InputAdapter {
  constructor({ isInputBlocked = () => false } = {}) {
    super('keyboard', 'KEY');
    this.isInputBlocked = isInputBlocked;
    this.pressed = new Set();
    this.lastTimestamp = performance.now();

    this._onKeyDown = (event) => {
      if (!FLIGHT_CODES.has(event.code)) return;
      if (this.isInputBlocked()) return;

      const tag = event.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (event.code.startsWith('Arrow')) {
        event.preventDefault();
      }
      this.pressed.add(event.code);
      this.lastTimestamp = performance.now();
    };

    this._onKeyUp = (event) => {
      if (!FLIGHT_CODES.has(event.code)) return;
      this.pressed.delete(event.code);
      this.lastTimestamp = performance.now();
    };

    window.addEventListener('keydown', this._onKeyDown, { passive: false });
    window.addEventListener('keyup', this._onKeyUp);
  }

  read() {
    if (this.isInputBlocked()) {
      this.pressed.clear();
      return createNeutralInput(true);
    }

    const throttle = (this.pressed.has('KeyW') ? 1 : 0) - (this.pressed.has('KeyS') ? 1 : 0);
    const yaw = (this.pressed.has('KeyD') ? 1 : 0) - (this.pressed.has('KeyA') ? 1 : 0);
    const pitch = (this.pressed.has('ArrowUp') ? 1 : 0) - (this.pressed.has('ArrowDown') ? 1 : 0);
    const roll = (this.pressed.has('ArrowRight') ? 1 : 0) - (this.pressed.has('ArrowLeft') ? 1 : 0);

    return {
      throttle: clampAxis(throttle),
      yaw: clampAxis(yaw),
      pitch: clampAxis(pitch),
      roll: clampAxis(roll),
      timestamp: performance.now(),
      connected: true,
    };
  }

  reset() {
    this.pressed.clear();
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    this.pressed.clear();
  }
}
