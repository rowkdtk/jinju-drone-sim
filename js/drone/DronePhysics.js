import * as THREE from 'three';
import { PHYSICS_DEFAULTS, SIMULATION_CONFIG, SPAWN_POSE } from '../config.js';

/**
 * 드론 물리 엔진 (V1: 고도 유지형 시네마틱 Mode 2)
 * - 좌표축: 드론 현재 기수(yaw) 기준 로컬 좌표계
 *   - yaw = 0 → forward = (0, 0, -1), right = (1, 0, 0)
 *   - A(yaw = -1) → yaw 증가 (위에서 볼 때 반시계 좌회전)
 *   - D(yaw = +1) → yaw 감소 (위에서 볼 때 시계 우회전)
 *   - ↑(pitch = +1) → forward 방향 전진
 *   - →(roll = +1) → right 방향 이동
 *   - W/S(throttle = +1/-1) → 상승/하강 (중립 시 고도 유지)
 * - V1.5 확장: flightMode 필드로 추후 스로틀 자유형 모드 분기 가능
 */
export class DronePhysics {
  constructor(world) {
    this.world = world;

    this.config = { ...PHYSICS_DEFAULTS };
    this.position = new THREE.Vector3();
    this.prevPosition = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.yaw = SPAWN_POSE.yaw;
    this.visualPitch = 0;
    this.visualRoll = 0;
    this.speed = 0;
    this.altitude = 0;
    this.lastCollisionTag = null;
    this.elapsed = 0;

    this.reset();
  }

  configure(partial) {
    if (typeof partial.speedScale === 'number') {
      this.config.speedScale = Math.max(0.4, Math.min(2.2, partial.speedScale));
    }
    if (typeof partial.windSpeed === 'number') {
      this.config.windSpeed = Math.max(0, Math.min(10, partial.windSpeed));
    }
    if (typeof partial.flightMode === 'string') {
      this.config.flightMode = partial.flightMode;
    }
  }

  reset() {
    this.position.set(SPAWN_POSE.position.x, SPAWN_POSE.position.y, SPAWN_POSE.position.z);
    this.prevPosition.copy(this.position);
    this.velocity.set(0, 0, 0);
    this.yaw = SPAWN_POSE.yaw;
    this.visualPitch = 0;
    this.visualRoll = 0;
    this.speed = 0;
    this.altitude = this.position.y;
    this.lastCollisionTag = null;
  }

  getForwardVector(out = new THREE.Vector3()) {
    return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  getRightVector(out = new THREE.Vector3()) {
    return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
  }

  step(input, rawDt) {
    const dt = Math.min(Math.max(rawDt, 0), SIMULATION_CONFIG.MAX_DT);
    if (dt <= 0) return this.getState();

    this.elapsed += dt;
    this.prevPosition.copy(this.position);
    this.lastCollisionTag = null;

    if (this.config.flightMode === 'cinematic_alt_hold') {
      this._stepCinematicAltHold(input, dt);
    } else {
      // V1.5 확장 슬롯 (스로틀 자유형 모드 추가 시 이 분기 구현)
      this._stepCinematicAltHold(input, dt);
    }

    // 위치 적분
    this.position.addScaledVector(this.velocity, dt);

    // 충돌 검사 및 응답
    this._resolveEnvironmentCollisions();

    this.speed = this.velocity.length();
    this.altitude = Math.max(0, this.position.y - SIMULATION_CONFIG.WATER_LEVEL);

    return this.getState();
  }

  _stepCinematicAltHold(input, dt) {
    // 1. Yaw 회전 (A: input.yaw = -1 → yaw 증가 = 위에서 볼 때 반시계 좌회전)
    this.yaw -= input.yaw * this.config.maxYawRate * dt;

    // 2. 현재 기수(Yaw) 기준 로컬 전방/우측 벡터 계산
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    const maxHoriz = this.config.maxHorizontalSpeed * this.config.speedScale;
    const maxVert = this.config.maxVerticalSpeed * (0.75 + 0.25 * this.config.speedScale);

    // 3. 바람 외란 (풍속 슬라이더 연동)
    const gust = 1 + Math.sin(this.elapsed * 0.9) * 0.22;
    const windDrift = this.config.windSpeed * 0.65 * gust;
    const windX = Math.cos(this.config.windDirectionRad) * windDrift;
    const windZ = Math.sin(this.config.windDirectionRad) * windDrift;

    // 4. 목표 속도 (고도 유지형: 중립 입력 시 수평/수직 자동 정지, 바람만 부드럽게 반영)
    const targetVx = (fwdX * input.pitch + rightX * input.roll) * maxHoriz + windX;
    const targetVz = (fwdZ * input.pitch + rightZ * input.roll) * maxHoriz + windZ;
    const targetVy = input.throttle * maxVert;

    // 프레임레이트 독립 지수 감쇠 보간
    const hAlpha = 1 - Math.exp(-this.config.horizontalResponse * dt);
    const vAlpha = 1 - Math.exp(-this.config.verticalResponse * dt);

    this.velocity.x += (targetVx - this.velocity.x) * hAlpha;
    this.velocity.z += (targetVz - this.velocity.z) * hAlpha;
    this.velocity.y += (targetVy - this.velocity.y) * vAlpha;

    // 5. 기체 기울기 시각 연출 (전진 시 기수 하향, 우이동 시 우측 하향)
    const targetPitch = -input.pitch * this.config.maxTiltRad;
    const targetRoll = -input.roll * this.config.maxTiltRad;
    const tiltAlpha = 1 - Math.exp(-10 * dt);
    this.visualPitch += (targetPitch - this.visualPitch) * tiltAlpha;
    this.visualRoll += (targetRoll - this.visualRoll) * tiltAlpha;
  }

  _resolveEnvironmentCollisions() {
    const r = SIMULATION_CONFIG.DRONE_RADIUS;

    // 1. 월드 경계 & 최대 고도 제한
    const bound = SIMULATION_CONFIG.WORLD_BOUNDS;
    if (this.position.x < -bound) {
      this.position.x = -bound;
      if (this.velocity.x < 0) this.velocity.x *= -0.2;
    } else if (this.position.x > bound) {
      this.position.x = bound;
      if (this.velocity.x > 0) this.velocity.x *= -0.2;
    }

    if (this.position.z < -bound) {
      this.position.z = -bound;
      if (this.velocity.z < 0) this.velocity.z *= -0.2;
    } else if (this.position.z > bound) {
      this.position.z = bound;
      if (this.velocity.z > 0) this.velocity.z *= -0.2;
    }

    if (this.position.y > SIMULATION_CONFIG.MAX_ALTITUDE) {
      this.position.y = SIMULATION_CONFIG.MAX_ALTITUDE;
      if (this.velocity.y > 0) this.velocity.y = 0;
    }

    // 2. 다리·빌딩·랜드마크 AABB 충돌 (감속 + 최소 침투 축 밀어내기)
    const colliders = this.world.colliders;
    for (let i = 0; i < colliders.length; i += 1) {
      const box = colliders[i];
      const closestX = Math.max(box.minX, Math.min(this.position.x, box.maxX));
      const closestY = Math.max(box.minY, Math.min(this.position.y, box.maxY));
      const closestZ = Math.max(box.minZ, Math.min(this.position.z, box.maxZ));

      const dx = this.position.x - closestX;
      const dy = this.position.y - closestY;
      const dz = this.position.z - closestZ;
      const distSq = dx * dx + dy * dy + dz * dz;

      if (distSq >= r * r) continue;

      this.lastCollisionTag = box.tag;

      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const ny = dy / dist;
        const nz = dz / dist;
        const push = r - dist + 0.02;

        this.position.x += nx * push;
        this.position.y += ny * push;
        this.position.z += nz * push;

        const vn = this.velocity.x * nx + this.velocity.y * ny + this.velocity.z * nz;
        if (vn < 0) {
          this.velocity.x -= nx * vn * 1.2;
          this.velocity.y -= ny * vn * 1.2;
          this.velocity.z -= nz * vn * 1.2;
        }
        this.velocity.multiplyScalar(0.55);
      } else {
        // 중심이 박스 내부 깊숙이 들어간 극단 상황 처리: 최소 탈출 축 선택
        const penLeft = Math.abs(this.position.x - box.minX);
        const penRight = Math.abs(box.maxX - this.position.x);
        const penDown = Math.abs(this.position.y - box.minY);
        const penUp = Math.abs(box.maxY - this.position.y);
        const penBack = Math.abs(this.position.z - box.minZ);
        const penFront = Math.abs(box.maxZ - this.position.z);
        const minPen = Math.min(penLeft, penRight, penDown, penUp, penBack, penFront);

        if (minPen === penUp) this.position.y = box.maxY + r;
        else if (minPen === penDown) this.position.y = box.minY - r;
        else if (minPen === penLeft) this.position.x = box.minX - r;
        else if (minPen === penRight) this.position.x = box.maxX + r;
        else if (minPen === penBack) this.position.z = box.minZ - r;
        else this.position.z = box.maxZ + r;

        this.velocity.multiplyScalar(0.3);
      }
    }

    // 3. 지면 및 수면 아래 진입 차단
    const terrainY = this.world.getTerrainHeight(this.position.x, this.position.z);
    const minSurfaceY = Math.max(
      terrainY + SIMULATION_CONFIG.MIN_CLEARANCE_GROUND,
      SIMULATION_CONFIG.WATER_LEVEL + SIMULATION_CONFIG.MIN_CLEARANCE_WATER
    );

    if (this.position.y < minSurfaceY) {
      this.position.y = minSurfaceY;
      if (this.velocity.y < 0) this.velocity.y = 0;
      this.velocity.x *= 0.85;
      this.velocity.z *= 0.85;
      this.lastCollisionTag = terrainY >= SIMULATION_CONFIG.WATER_LEVEL ? 'ground' : 'water';
    }
  }

  getState() {
    return {
      position: this.position,
      prevPosition: this.prevPosition,
      velocity: this.velocity,
      yaw: this.yaw,
      visualPitch: this.visualPitch,
      visualRoll: this.visualRoll,
      speed: this.speed,
      altitude: this.altitude,
      lastCollisionTag: this.lastCollisionTag,
      flightMode: this.config.flightMode,
    };
  }
}
