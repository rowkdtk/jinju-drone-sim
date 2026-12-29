import * as THREE from 'three';

/**
 * 2종 카메라 컨트롤러 (V1: 3인칭 추격 / 1인칭 FPV)
 */
export class CameraController {
  constructor(camera, droneModel) {
    this.camera = camera;
    this.droneModel = droneModel;
    this.mode = 'chase'; // 'chase' | 'fpv'

    this._desiredPos = new THREE.Vector3();
    this._desiredLook = new THREE.Vector3();
    this._currentLook = new THREE.Vector3();
    this._euler = new THREE.Euler(0, 0, 0, 'YXZ');
    this._initialized = false;
  }

  setMode(mode) {
    this.mode = mode === 'fpv' ? 'fpv' : 'chase';
    this.droneModel.setVisible(this.mode !== 'fpv');
    this._initialized = false;
    return this.mode;
  }

  toggleMode() {
    return this.setMode(this.mode === 'chase' ? 'fpv' : 'chase');
  }

  isFpv() {
    return this.mode === 'fpv';
  }

  snap(state) {
    this._initialized = false;
    this.update(state, 1);
  }

  update(state, dt) {
    const fwdX = -Math.sin(state.yaw);
    const fwdZ = -Math.cos(state.yaw);

    if (this.mode === 'fpv') {
      // 1인칭 FPV: 드론 기수 전면 짐벌 위치
      this.camera.position.set(
        state.position.x + fwdX * 0.55,
        state.position.y + 0.08,
        state.position.z + fwdZ * 0.55
      );
      this._euler.set(
        state.visualPitch * 0.35 - 0.04,
        state.yaw,
        state.visualRoll * 0.28,
        'YXZ'
      );
      this.camera.quaternion.setFromEuler(this._euler);
      return;
    }

    // 3인칭 추격 카메라
    const followDist = 7.4;
    const followHeight = 2.9;
    this._desiredPos.set(
      state.position.x - fwdX * followDist,
      state.position.y + followHeight,
      state.position.z - fwdZ * followDist
    );

    this._desiredLook.set(
      state.position.x + fwdX * 7.5,
      state.position.y + 0.35,
      state.position.z + fwdZ * 7.5
    );

    if (!this._initialized) {
      this.camera.position.copy(this._desiredPos);
      this._currentLook.copy(this._desiredLook);
      this._initialized = true;
    } else {
      const posAlpha = 1 - Math.exp(-7.5 * dt);
      const lookAlpha = 1 - Math.exp(-10.5 * dt);
      this.camera.position.lerp(this._desiredPos, posAlpha);
      this._currentLook.lerp(this._desiredLook, lookAlpha);
    }

    this.camera.lookAt(this._currentLook);
  }
}
