import { InputAdapter, clampAxis } from './InputAdapter.js';

/**
 * 모바일/터치 가상 듀얼 스틱 어댑터 (Mode 2)
 * - pointerId별 독립 추적으로 멀티터치 양손 동시 조작 지원
 * - 왼스틱: X=yaw, Y=throttle
 * - 오른스틱: X=roll, Y=pitch
 */
export class TouchStickAdapter extends InputAdapter {
  constructor({ leftZone, leftKnob, rightZone, rightKnob }) {
    super('touch', 'TOUCH');
    this.left = {
      zone: leftZone,
      knob: leftKnob,
      pointerId: null,
      centerX: 0,
      centerY: 0,
      maxRadius: 42,
      x: 0,
      y: 0,
    };

    this.right = {
      zone: rightZone,
      knob: rightKnob,
      pointerId: null,
      centerX: 0,
      centerY: 0,
      maxRadius: 42,
      x: 0,
      y: 0,
    };

    this._listeners = [];
    this._bindStick(this.left);
    this._bindStick(this.right);
  }

  _bindStick(stick) {
    if (!stick.zone || !stick.knob) return;

    const onPointerDown = (event) => {
      if (stick.pointerId !== null) return;
      event.preventDefault();

      stick.pointerId = event.pointerId;
      const base = stick.zone.querySelector('.stick-base') || stick.zone;
      const rect = base.getBoundingClientRect();
      stick.centerX = rect.left + rect.width / 2;
      stick.centerY = rect.top + rect.height / 2;
      stick.maxRadius = Math.max(28, rect.width * 0.36);

      if (typeof stick.zone.setPointerCapture === 'function') {
        try {
          stick.zone.setPointerCapture(event.pointerId);
        } catch {
          // 일부 브라우저/합성 이벤트 예외 무시
        }
      }

      this._updateStickPosition(stick, event.clientX, event.clientY);
    };

    const onPointerMove = (event) => {
      if (event.pointerId !== stick.pointerId) return;
      event.preventDefault();
      this._updateStickPosition(stick, event.clientX, event.clientY);
    };

    const onPointerEnd = (event) => {
      if (event.pointerId !== stick.pointerId) return;
      event.preventDefault();
      this._releaseStick(stick);
    };

    stick.zone.addEventListener('pointerdown', onPointerDown, { passive: false });
    stick.zone.addEventListener('pointermove', onPointerMove, { passive: false });
    stick.zone.addEventListener('pointerup', onPointerEnd, { passive: false });
    stick.zone.addEventListener('pointercancel', onPointerEnd, { passive: false });
    stick.zone.addEventListener('lostpointercapture', onPointerEnd);

    this._listeners.push({
      zone: stick.zone,
      onPointerDown,
      onPointerMove,
      onPointerEnd,
    });
  }

  _updateStickPosition(stick, clientX, clientY) {
    const dx = clientX - stick.centerX;
    const dy = clientY - stick.centerY;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, stick.maxRadius);
    const angle = dist > 0 ? Math.atan2(dy, dx) : 0;

    const offsetX = Math.cos(angle) * clampedDist;
    const offsetY = Math.sin(angle) * clampedDist;

    stick.x = clampAxis(offsetX / stick.maxRadius);
    // 화면 위쪽이 음수 dy이므로 위로 밀 때 +1이 되도록 부호 반전
    stick.y = clampAxis(-offsetY / stick.maxRadius);

    stick.knob.style.transform = `translate(calc(-50% + ${offsetX.toFixed(1)}px), calc(-50% + ${offsetY.toFixed(1)}px))`;
  }

  _releaseStick(stick) {
    stick.pointerId = null;
    stick.x = 0;
    stick.y = 0;
    if (stick.knob) {
      stick.knob.style.transform = 'translate(-50%, -50%)';
    }
  }

  isActive() {
    return this.left.pointerId !== null || this.right.pointerId !== null;
  }

  read() {
    return {
      throttle: this.left.y,
      yaw: this.left.x,
      pitch: this.right.y,
      roll: this.right.x,
      timestamp: performance.now(),
      connected: true,
    };
  }

  reset() {
    this._releaseStick(this.left);
    this._releaseStick(this.right);
  }

  dispose() {
    for (const item of this._listeners) {
      item.zone.removeEventListener('pointerdown', item.onPointerDown);
      item.zone.removeEventListener('pointermove', item.onPointerMove);
      item.zone.removeEventListener('pointerup', item.onPointerEnd);
      item.zone.removeEventListener('pointercancel', item.onPointerEnd);
      item.zone.removeEventListener('lostpointercapture', item.onPointerEnd);
    }
    this._listeners.length = 0;
    this.reset();
  }
}
