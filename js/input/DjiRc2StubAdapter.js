import { InputAdapter, createNeutralInput } from './InputAdapter.js';

/**
 * 2단계 확장용 DJI RC 2 WebUSB 입력 어댑터 인터페이스 스텁.
 * - V1에서는 WebUSB API 호출 코드를 일절 포함하지 않습니다.
 * - 향후 PC Chrome/Edge 환경에서 동일 InputAdapter 규격({ throttle, yaw, pitch, roll, timestamp, connected })으로
 *   구현해 InputManager에 바로 연결할 수 있도록 자리만 분리해 둡니다.
 */
export class DjiRc2StubAdapter extends InputAdapter {
  constructor() {
    super('dji-rc2', 'RC2');
    this.supportedNote = 'PC Chrome/Edge 전용 · 추후 지원';
  }

  read() {
    return createNeutralInput(false);
  }
}
