import * as THREE from 'three';

/**
 * 로우폴리 쿼드콥터 3D 모델
 * - 전면(-Z) 주황/빨강 LED + 카메라 짐벌 포드로 기수 방향을 즉시 식별 가능
 * - 후면(+Z) 시안 LED
 */
export class DroneModel {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.rotation.order = 'YXZ';
    this.rotors = [];

    this._buildMesh();
    this.scene.add(this.root);
  }

  _buildMesh() {
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x26313d,
      flatShading: true,
      roughness: 0.55,
      metalness: 0.3,
    });
    const shellMat = new THREE.MeshStandardMaterial({
      color: 0xf0f4f8,
      flatShading: true,
      roughness: 0.45,
      metalness: 0.15,
    });
    const armMat = new THREE.MeshStandardMaterial({
      color: 0x3b4958,
      flatShading: true,
      roughness: 0.6,
    });
    const rotorMat = new THREE.MeshStandardMaterial({
      color: 0xd9f4ff,
      transparent: true,
      opacity: 0.55,
      roughness: 0.2,
      side: THREE.DoubleSide,
    });
    const frontLedMat = new THREE.MeshBasicMaterial({ color: 0xff5a36 });
    const rearLedMat = new THREE.MeshBasicMaterial({ color: 0x38e2ff });

    // 중앙 프레임
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.22, 0.92), bodyMat);
    core.castShadow = true;
    this.root.add(core);

    // 상단 커버
    const shell = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 0.72), shellMat);
    shell.position.set(0, 0.14, 0.03);
    shell.castShadow = true;
    this.root.add(shell);

    // 전면 카메라 짐벌 (-Z가 기수)
    const camPod = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), bodyMat);
    camPod.position.set(0, -0.02, -0.48);
    this.root.add(camPod);

    const lens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.065, 0.08, 8),
      new THREE.MeshBasicMaterial({ color: 0x0c1622 })
    );
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, -0.02, -0.58);
    this.root.add(lens);

    // X자 4개 암 & 로터
    const armPositions = [
      { x: -0.62, z: -0.56, front: true, dir: 1 },
      { x: 0.62, z: -0.56, front: true, dir: -1 },
      { x: -0.62, z: 0.56, front: false, dir: -1 },
      { x: 0.62, z: 0.56, front: false, dir: 1 },
    ];

    const motorGeom = new THREE.CylinderGeometry(0.11, 0.12, 0.16, 7);
    const bladeGeom = new THREE.BoxGeometry(0.68, 0.02, 0.08);
    const discGeom = new THREE.RingGeometry(0.12, 0.36, 12);
    discGeom.rotateX(-Math.PI / 2);
    const ledGeom = new THREE.SphereGeometry(0.055, 6, 6);

    for (const a of armPositions) {
      const length = Math.hypot(a.x, a.z);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, length), armMat);
      arm.position.set(a.x * 0.5, 0.02, a.z * 0.5);
      arm.rotation.y = Math.atan2(a.x, a.z);
      arm.castShadow = true;
      this.root.add(arm);

      const motor = new THREE.Mesh(motorGeom, bodyMat);
      motor.position.set(a.x, 0.08, a.z);
      this.root.add(motor);

      const led = new THREE.Mesh(ledGeom, a.front ? frontLedMat : rearLedMat);
      led.position.set(a.x * 0.96, -0.02, a.z * 0.96);
      this.root.add(led);

      const rotorGroup = new THREE.Group();
      rotorGroup.position.set(a.x, 0.17, a.z);

      const bladeA = new THREE.Mesh(bladeGeom, shellMat);
      const bladeB = new THREE.Mesh(bladeGeom, shellMat);
      bladeB.rotation.y = Math.PI / 2;
      const disc = new THREE.Mesh(discGeom, rotorMat);

      rotorGroup.add(bladeA, bladeB, disc);
      this.root.add(rotorGroup);
      this.rotors.push({ group: rotorGroup, dir: a.dir });
    }
  }

  setVisible(visible) {
    this.root.visible = visible;
  }

  update(state, dt) {
    this.root.position.copy(state.position);
    this.root.rotation.set(state.visualPitch, state.yaw, state.visualRoll, 'YXZ');

    const spinRate = 24 + state.speed * 0.6;
    for (const r of this.rotors) {
      r.group.rotation.y += r.dir * spinRate * dt;
    }
  }
}
