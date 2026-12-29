import * as THREE from 'three';
import { CHECKPOINT_COURSE } from '../config.js';

const UP_AXIS = new THREE.Vector3(0, 1, 0);
const DEFAULT_Z = new THREE.Vector3(0, 0, 1);

/**
 * 체크포인트 링 10개 코스 및 선분-평면 정방향 교차 판정
 * - 단순 중심 거리 판정 금지:
 *   이전 프레임 위치(prevPos) → 현재 프레임 위치(currPos) 이동 선분이
 *   링 평면을 정방향(dPrev <= 0 && dCurr > 0)으로 통과하고,
 *   교차점이 링 반경 이내일 때만 현재 목표 번호(1→10 순서) 통과 인정
 */
export class CheckpointCourse {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.rings = [];
    this.currentIndex = 0;
    this.completed = false;

    this._tmpDiff = new THREE.Vector3();
    this._tmpHit = new THREE.Vector3();
    this._tmpToNext = new THREE.Vector3();

    this._buildRings();
    this._buildGuideBeacon();
    this._refreshRingVisuals();

    this.scene.add(this.group);
  }

  _buildRings() {
    CHECKPOINT_COURSE.forEach((spec, index) => {
      const center = new THREE.Vector3(...spec.center);
      const normal = new THREE.Vector3(...spec.normal).normalize();

      const ringGroup = new THREE.Group();
      ringGroup.position.copy(center);
      ringGroup.quaternion.setFromUnitVectors(DEFAULT_Z, normal);

      // 메인 토러스 링
      const torusGeom = new THREE.TorusGeometry(spec.radius, 0.42, 10, 28);
      const torusMat = new THREE.MeshStandardMaterial({
        color: 0x38e2ff,
        emissive: 0x104a60,
        emissiveIntensity: 0.45,
        roughness: 0.35,
        metalness: 0.25,
        transparent: true,
        opacity: 0.55,
        flatShading: true,
      });
      const torus = new THREE.Mesh(torusGeom, torusMat);
      ringGroup.add(torus);

      // 정방향 진입 방향을 알려주는 입구 쪽 쉐브론 마커 (앞면 방향)
      const arrowGeom = new THREE.ConeGeometry(0.95, 2.2, 4);
      arrowGeom.rotateX(Math.PI / 2); // +Z(=normal 방향)을 가리키도록
      const arrowMat = new THREE.MeshStandardMaterial({
        color: 0xffbe3b,
        emissive: 0xff9f1c,
        emissiveIntensity: 0.65,
        flatShading: true,
      });
      const dirArrow = new THREE.Mesh(arrowGeom, arrowMat);
      dirArrow.position.set(0, spec.radius + 1.85, 0.35);
      ringGroup.add(dirArrow);

      // 링 하단 스탠드 라이트 느낌의 포인트 마커
      const markerGeom = new THREE.OctahedronGeometry(0.55, 0);
      const markerMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x38e2ff,
        emissiveIntensity: 0.6,
        flatShading: true,
      });
      const bottomMarker = new THREE.Mesh(markerGeom, markerMat);
      bottomMarker.position.set(0, -spec.radius - 0.9, 0);
      ringGroup.add(bottomMarker);

      this.group.add(ringGroup);

      this.rings.push({
        index,
        id: spec.id,
        label: spec.label,
        center,
        normal,
        radius: spec.radius,
        group: ringGroup,
        torus,
        torusMat,
        dirArrow,
        markerMat,
      });
    });
  }

  _buildGuideBeacon() {
    // 다음 목표 링 위로 둥둥 떠서 강조하는 3D 대형 화살표
    const beacon = new THREE.Group();
    const coneGeom = new THREE.ConeGeometry(1.7, 3.6, 4);
    coneGeom.rotateX(Math.PI); // 아래(목표 링)를 가리킴
    const coneMat = new THREE.MeshStandardMaterial({
      color: 0xffbe3b,
      emissive: 0xff9500,
      emissiveIntensity: 0.85,
      flatShading: true,
    });
    const cone = new THREE.Mesh(coneGeom, coneMat);
    beacon.add(cone);

    this.targetBeacon = beacon;
    this.group.add(beacon);

    // 드론 상단에 표시되어 다음 링 방향을 가리키는 3D 포인터 (3인칭용)
    const pointerGroup = new THREE.Group();
    const ptrGeom = new THREE.ConeGeometry(0.32, 0.95, 4);
    ptrGeom.rotateX(Math.PI / 2); // +Z로 향함 → lookAt(target)으로 즉시 정렬
    const ptrMat = new THREE.MeshStandardMaterial({
      color: 0xffbe3b,
      emissive: 0xff8c00,
      emissiveIntensity: 0.9,
      flatShading: true,
    });
    const ptrMesh = new THREE.Mesh(ptrGeom, ptrMat);
    pointerGroup.add(ptrMesh);
    this.dronePointer = pointerGroup;
    this.scene.add(pointerGroup);
  }

  _refreshRingVisuals() {
    this.rings.forEach((ring, i) => {
      if (i < this.currentIndex) {
        // 통과 완료
        ring.torusMat.color.setHex(0x42e695);
        ring.torusMat.emissive.setHex(0x16653c);
        ring.torusMat.emissiveIntensity = 0.35;
        ring.torusMat.opacity = 0.32;
        ring.dirArrow.visible = false;
        ring.markerMat.emissive.setHex(0x42e695);
      } else if (i === this.currentIndex && !this.completed) {
        // 현재 목표 링 강조
        ring.torusMat.color.setHex(0xffbe3b);
        ring.torusMat.emissive.setHex(0xff8c00);
        ring.torusMat.emissiveIntensity = 0.95;
        ring.torusMat.opacity = 0.96;
        ring.dirArrow.visible = true;
        ring.markerMat.emissive.setHex(0xffbe3b);
      } else {
        // 예정 링
        ring.torusMat.color.setHex(0x38e2ff);
        ring.torusMat.emissive.setHex(0x0f4d66);
        ring.torusMat.emissiveIntensity = 0.4;
        ring.torusMat.opacity = 0.46;
        ring.dirArrow.visible = false;
        ring.markerMat.emissive.setHex(0x38e2ff);
      }
      ring.group.scale.setScalar(1);
    });

    this.targetBeacon.visible = !this.completed;
    this.dronePointer.visible = !this.completed;
  }

  /**
   * 단일 링에 대해 이동 선분(prevPos → currPos)의 평면 교차 판정 수행
   * @returns {'forward' | 'reverse' | null}
   */
  _checkRingSegmentCrossing(ring, prevPos, currPos) {
    this._tmpDiff.subVectors(prevPos, ring.center);
    const dPrev = this._tmpDiff.dot(ring.normal);

    this._tmpDiff.subVectors(currPos, ring.center);
    const dCurr = this._tmpDiff.dot(ring.normal);

    const isForward = dPrev <= 0 && dCurr > 0;
    const isReverse = dPrev >= 0 && dCurr < 0;
    if (!isForward && !isReverse) return null;

    const denom = dCurr - dPrev;
    if (Math.abs(denom) < 1e-6) return null;

    const t = -dPrev / denom;
    if (t < 0 || t > 1) return null;

    this._tmpHit.lerpVectors(prevPos, currPos, t);
    const radialDist = this._tmpHit.distanceTo(ring.center);
    if (radialDist > ring.radius) return null;

    return isForward ? 'forward' : 'reverse';
  }

  /**
   * 프레임별 통과 판정 및 애니메이션 갱신
   */
  evaluateMovement(prevPos, currPos) {
    if (this.completed) {
      return { passedRing: null, finished: false, feedback: null };
    }

    const activeRing = this.rings[this.currentIndex];
    const activeCross = this._checkRingSegmentCrossing(activeRing, prevPos, currPos);

    if (activeCross === 'forward') {
      const passedRing = activeRing;
      this.currentIndex += 1;
      const finished = this.currentIndex >= this.rings.length;
      if (finished) {
        this.completed = true;
      }
      this._refreshRingVisuals();
      return {
        passedRing,
        finished,
        feedback: finished
          ? { type: 'finish', message: '10개 링 완주!' }
          : { type: 'ok', message: `${passedRing.id}번 링 통과! (${this.currentIndex}/${this.rings.length})` },
      };
    }

    if (activeCross === 'reverse') {
      return {
        passedRing: null,
        finished: false,
        feedback: { type: 'warn', message: `${activeRing.id}번 링 역방향 진입! 화살표 방향으로 통과하세요` },
      };
    }

    // 순서 강제 안내: 미래 링을 먼저 통과하려 한 경우 카운트하지 않고 안내만 표시
    for (let i = this.currentIndex + 1; i < this.rings.length; i += 1) {
      const wrongCross = this._checkRingSegmentCrossing(this.rings[i], prevPos, currPos);
      if (wrongCross === 'forward') {
        return {
          passedRing: null,
          finished: false,
          feedback: {
            type: 'warn',
            message: `순서 위반: ${activeRing.id}번 링을 먼저 통과하세요`,
          },
        };
      }
    }

    return { passedRing: null, finished: false, feedback: null };
  }

  updateVisuals(elapsedSec, dronePosition, isFpvMode) {
    if (this.completed) {
      this.targetBeacon.visible = false;
      this.dronePointer.visible = false;
      return;
    }

    const target = this.rings[this.currentIndex];
    const pulse = 1 + Math.sin(elapsedSec * 4.5) * 0.045;
    target.group.scale.setScalar(pulse);

    this.targetBeacon.visible = true;
    this.targetBeacon.position.set(
      target.center.x,
      target.center.y + target.radius + 4.8 + Math.sin(elapsedSec * 3.8) * 0.85,
      target.center.z
    );
    this.targetBeacon.rotation.y = elapsedSec * 1.9;

    // 3인칭 모드에서만 드론 상단 3D 화살표 표시 (FPV에서는 시야 방해 방지)
    this.dronePointer.visible = !isFpvMode;
    if (!isFpvMode) {
      this.dronePointer.position.set(dronePosition.x, dronePosition.y + 1.55, dronePosition.z);
      this.dronePointer.lookAt(target.center);
    }
  }

  getActiveRing() {
    if (this.completed) return null;
    return this.rings[this.currentIndex];
  }

  getProgress() {
    return {
      passed: this.currentIndex,
      total: this.rings.length,
      completed: this.completed,
      activeRing: this.getActiveRing(),
    };
  }

  /**
   * HUD 나침반용 다음 링 상대 방위각(라디안, 0 = 드론 정면)과 거리(m) 계산
   */
  getGuidance(dronePos, droneYaw) {
    const active = this.getActiveRing();
    if (!active) {
      return { activeId: null, distance: 0, relativeAngleRad: 0, label: '완주!' };
    }

    this._tmpToNext.subVectors(active.center, dronePos);
    const distance = this._tmpToNext.length();

    // 드론 전방/우측 수평 기저벡터 (yaw=0 -> forward=(0,0,-1), right=(1,0,0))
    const fwdX = -Math.sin(droneYaw);
    const fwdZ = -Math.cos(droneYaw);
    const rightX = Math.cos(droneYaw);
    const rightZ = -Math.sin(droneYaw);

    const localFwd = this._tmpToNext.x * fwdX + this._tmpToNext.z * fwdZ;
    const localRight = this._tmpToNext.x * rightX + this._tmpToNext.z * rightZ;
    const relativeAngleRad = Math.atan2(localRight, localFwd);

    return {
      activeId: active.id,
      label: active.label,
      distance,
      relativeAngleRad,
    };
  }

  reset() {
    this.currentIndex = 0;
    this.completed = false;
    this._refreshRingVisuals();
  }
}

export { UP_AXIS };
