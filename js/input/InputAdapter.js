/**
 * 모든 입력 장치 어댑터가 반환해야 하는 표준 스냅샷 규격:
 * {
 *   throttle: number,  // -1 (하강) ~ +1 (상승), 중립 0
 *   yaw: number,       // -1 (좌회전/반시계) ~ +1 (우회전/시계), 중립 0
 *   pitch: number,     // -1 (후진) ~ +1 (전진), 중립 0
 *   roll: number,      // -1 (좌이동) ~ +1 (우이동), 중립 0
 *   timestamp: number, // performance.now() ms
 *   connected: boolean
 * }
 */

export const AXES = Object.freeze(['throttle', 'yaw', 'pitch', 'roll']);

export function clampAxis(value) {
  if (!Number.isFinite(value)) return 0;
  if (value > 1) return 1;
  if (value < -1) return -1;
  return value;
}

export function createNeutralInput(connected = false, timestamp = performance.now()) {
  return {
    throttle: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    timestamp,
    connected,
  };
}

export class InputAdapter {
  constructor(id, label) {
    this.id = id;
    this.label = label;
  }

  /**
   * @returns {{ throttle: number, yaw: number, pitch: number, roll: number, timestamp: number, connected: boolean }}
   */
  read() {
    return createNeutralInput(false);
  }

  reset() {
    // 하위 어댑터에서 활성 입력 상태 초기화
  }

  dispose() {
    // 이벤트 리스너 해제
  }
}
