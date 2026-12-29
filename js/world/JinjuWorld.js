import * as THREE from 'three';
import { CHECKPOINT_COURSE, SIMULATION_CONFIG, SPAWN_POSE } from '../config.js';

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * 진주 남강 감성 로우폴리 야외 월드
 * - 강(남강), 언덕 지형, 교량 2개(진주교·천수교 감성), 촉석루 느낌 누각/성벽
 * - 나무·빌딩·남강 유등은 모바일 최적화를 위해 InstancedMesh로 구성
 */
export class JinjuWorld {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.colliders = []; // AABB 충돌체 목록: { minX, maxX, minY, maxY, minZ, maxZ, tag }
    this.waterMesh = null;
    this.lanternMesh = null;
    this.lanternData = [];

    this._setupEnvironment();
    this._buildTerrain();
    this._buildRiver();
    this._buildChokseoknuLandmark();
    this._buildBridgeOne();
    this._buildBridgeTwo();
    this._buildInstancedBuildings();
    this._buildInstancedTrees();
    this._buildInstancedLanterns();

    this.scene.add(this.group);
  }

  riverCenterX(z) {
    return Math.sin(z * 0.009) * 26;
  }

  riverHalfWidth(z) {
    return 33 + Math.sin(z * 0.015 + 0.6) * 4;
  }

  /**
   * 임의의 (x, z) 위치의 지면 높이 반환 (물리 충돌 및 오브젝트 배치 공용)
   */
  getTerrainHeight(x, z) {
    const cx = this.riverCenterX(z);
    const halfW = this.riverHalfWidth(z);
    const distRiver = Math.abs(x - cx);

    // 1. 강바닥 → 둔치(공원) 높이
    let h = -3.4;
    if (distRiver >= halfW) {
      const bankBlend = smoothstep(halfW, halfW + 10, distRiver);
      h = -3.4 + bankBlend * 5.6; // 둔치 평지 ~2.2m
    } else if (distRiver > halfW - 5) {
      const shore = smoothstep(halfW - 5, halfW, distRiver);
      h = -3.4 + shore * 2.2;
    }

    // 2. 서쪽 촉석루 절벽 언덕 (x=-58, z=-38 부근)
    const bluffDist = Math.hypot((x + 58) * 0.9, (z + 38) * 0.72);
    const bluff = (1 - smoothstep(10, 34, bluffDist)) * 9.5;
    h += bluff;

    // 3. 외곽 구릉/산지 (비봉산·망진산 느낌)
    if (distRiver > halfW + 48) {
      const hillFactor = smoothstep(halfW + 48, halfW + 145, distRiver);
      const ridge =
        (Math.sin(x * 0.022 + 0.7) * Math.cos(z * 0.019 - 0.3) * 0.5 + 0.5) * 26 +
        (Math.sin(x * 0.048 - z * 0.036) * 0.5 + 0.5) * 10 +
        6;
      h += hillFactor * ridge;
    }

    // 미세한 로우폴리 지형 기복 (둔치 바깥)
    if (distRiver > halfW + 12) {
      h += Math.sin(x * 0.07) * Math.cos(z * 0.07) * 0.45;
    }

    return h;
  }

  _addCollider(minX, maxX, minY, maxY, minZ, maxZ, tag) {
    this.colliders.push({ minX, maxX, minY, maxY, minZ, maxZ, tag });
  }

  _isNearCourseOrSpawn(x, z, margin = 16) {
    if (Math.hypot(x - SPAWN_POSE.position.x, z - SPAWN_POSE.position.z) < 24) {
      return true;
    }
    for (const cp of CHECKPOINT_COURSE) {
      if (Math.hypot(x - cp.center[0], z - cp.center[2]) < margin) {
        return true;
      }
    }
    return false;
  }

  _setupEnvironment() {
    this.scene.background = new THREE.Color(0x8bc6ec);
    this.scene.fog = new THREE.FogExp2(0x9fd0ee, 0.0022);

    const hemiLight = new THREE.HemisphereLight(0xdff4ff, 0x51784e, 0.95);
    hemiLight.position.set(0, 120, 0);
    this.scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff4dc, 1.35);
    sunLight.position.set(95, 130, 75);
    sunLight.castShadow = true;
    // 모바일 성능 최적화: 저해상도 그림자 맵 (1024x1024)
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 20;
    sunLight.shadow.camera.far = 380;
    const d = 155;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0008;
    this.scene.add(sunLight);
  }

  _buildTerrain() {
    const size = 560;
    const segments = 96;
    const geom = new THREE.PlaneGeometry(size, size, segments, segments);
    geom.rotateX(-Math.PI / 2);

    const pos = geom.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const tmpColor = new THREE.Color();

    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = this.getTerrainHeight(x, z);
      pos.setY(i, y);

      const bluffDist = Math.hypot(x + 58, z + 38);
      if (y < 0.2) {
        tmpColor.setHex(0xbba882); // 강변 모래/자갈
      } else if (bluffDist < 28 && y > 4.2) {
        tmpColor.setHex(0x888378); // 촉석루 바위 절벽
      } else if (y < 3.6) {
        tmpColor.setHex(0x6ba85f); // 남강 둔치 잔디
      } else if (y < 14) {
        tmpColor.setHex(0x558d4d); // 구릉 숲
      } else {
        tmpColor.setHex(0x437444); // 높은 산 능선
      }

      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }

    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.92,
      metalness: 0.02,
    });

    const terrain = new THREE.Mesh(geom, mat);
    terrain.receiveShadow = true;
    this.group.add(terrain);
  }

  _buildRiver() {
    const waterGeom = new THREE.PlaneGeometry(540, 540, 24, 24);
    waterGeom.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x2a8fb3,
      roughness: 0.24,
      metalness: 0.16,
      transparent: true,
      opacity: 0.88,
      flatShading: true,
    });

    this.waterMesh = new THREE.Mesh(waterGeom, waterMat);
    this.waterMesh.position.y = SIMULATION_CONFIG.WATER_LEVEL;
    this.waterMesh.receiveShadow = true;
    this.group.add(this.waterMesh);
  }

  _buildChokseoknuLandmark() {
    const baseX = -58;
    const baseZ = -38;
    const baseY = this.getTerrainHeight(baseX, baseZ);

    const landmark = new THREE.Group();
    landmark.position.set(baseX, baseY, baseZ);

    // 성벽 기단
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x9c968b,
      flatShading: true,
      roughness: 0.9,
    });
    const baseWall = new THREE.Mesh(new THREE.BoxGeometry(20, 4.5, 14), wallMat);
    baseWall.position.y = 1.6;
    baseWall.castShadow = true;
    baseWall.receiveShadow = true;
    landmark.add(baseWall);

    // 기둥 (목조)
    const woodMat = new THREE.MeshStandardMaterial({
      color: 0x7c452b,
      flatShading: true,
      roughness: 0.85,
    });
    const pillarGeom = new THREE.CylinderGeometry(0.35, 0.4, 4.2, 6);
    const offsets = [
      [-6.5, -3.5], [0, -3.5], [6.5, -3.5],
      [-6.5, 3.5], [0, 3.5], [6.5, 3.5],
    ];
    for (const [ox, oz] of offsets) {
      const pillar = new THREE.Mesh(pillarGeom, woodMat);
      pillar.position.set(ox, 5.8, oz);
      pillar.castShadow = true;
      landmark.add(pillar);
    }

    // 누각 마루
    const floor = new THREE.Mesh(new THREE.BoxGeometry(15.5, 0.7, 9.5), woodMat);
    floor.position.y = 4.1;
    landmark.add(floor);

    // 한국식 기와지붕 (로우폴리 팔작지붕 느낌)
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x35404a,
      flatShading: true,
      roughness: 0.75,
    });
    const lowerRoof = new THREE.Mesh(new THREE.ConeGeometry(12.2, 3.2, 4), roofMat);
    lowerRoof.rotation.y = Math.PI / 4;
    lowerRoof.scale.set(1.25, 1, 0.85);
    lowerRoof.position.y = 9.2;
    lowerRoof.castShadow = true;
    landmark.add(lowerRoof);

    const ridge = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.7, 1.1), roofMat);
    ridge.position.y = 10.7;
    landmark.add(ridge);

    this.group.add(landmark);

    // 촉석루 전체 충돌체
    this._addCollider(
      baseX - 10.5,
      baseX + 10.5,
      baseY - 1,
      baseY + 11.2,
      baseZ - 7.5,
      baseZ + 7.5,
      'landmark'
    );
  }

  _buildBridgeOne() {
    // 진주교 감성 아치교 (z = 25, 상판 y = 12.2 → Ring 3이 y=6.2로 하부 통과)
    const z = 25;
    const deckY = 12.2;
    const deckLength = 136;
    const deckWidth = 10.5;
    const deckThickness = 1.3;
    const centerX = 10;

    const bridge = new THREE.Group();
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0xd8dde3,
      flatShading: true,
      roughness: 0.8,
    });
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x454d59,
      flatShading: true,
      roughness: 0.9,
    });
    const archMat = new THREE.MeshStandardMaterial({
      color: 0xd94b3d,
      flatShading: true,
      roughness: 0.5,
      metalness: 0.25,
    });

    // 상판
    const deck = new THREE.Mesh(new THREE.BoxGeometry(deckLength, deckThickness, deckWidth), concreteMat);
    deck.position.set(centerX, deckY, z);
    deck.castShadow = true;
    deck.receiveShadow = true;
    bridge.add(deck);

    const road = new THREE.Mesh(new THREE.BoxGeometry(deckLength, 0.25, deckWidth - 1.6), roadMat);
    road.position.set(centerX, deckY + deckThickness * 0.5 + 0.1, z);
    bridge.add(road);

    this._addCollider(
      centerX - deckLength / 2,
      centerX + deckLength / 2,
      deckY - deckThickness / 2,
      deckY + deckThickness / 2 + 1.0,
      z - deckWidth / 2,
      z + deckWidth / 2,
      'bridge'
    );

    // 교각 (중앙 경간 x = -12 ~ +32는 44m로 넓게 비워 둠)
    const pierXs = [-34, -12, 32, 54];
    for (const px of pierXs) {
      const pierH = deckY + 4;
      const pier = new THREE.Mesh(new THREE.BoxGeometry(3.2, pierH, deckWidth - 1.4), concreteMat);
      pier.position.set(px, deckY - pierH / 2 - 0.3, z);
      pier.castShadow = true;
      pier.receiveShadow = true;
      bridge.add(pier);

      this._addCollider(
        px - 1.7,
        px + 1.7,
        -4,
        deckY,
        z - (deckWidth - 1.2) / 2,
        z + (deckWidth - 1.2) / 2,
        'bridge_pier'
      );
    }

    // 중앙 강철 아치 (시각 포인트)
    const archCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-12, deckY + 0.5, 0),
      new THREE.Vector3(-1, deckY + 10.2, 0),
      new THREE.Vector3(10, deckY + 13.0, 0),
      new THREE.Vector3(21, deckY + 10.2, 0),
      new THREE.Vector3(32, deckY + 0.5, 0),
    ]);
    const archGeom = new THREE.TubeGeometry(archCurve, 20, 0.55, 6, false);
    for (const sideZ of [z - deckWidth / 2 + 0.6, z + deckWidth / 2 - 0.6]) {
      const arch = new THREE.Mesh(archGeom, archMat);
      arch.position.z = sideZ;
      arch.castShadow = true;
      bridge.add(arch);
    }

    this.group.add(bridge);
  }

  _buildBridgeTwo() {
    // 천수교 감성 콘크리트 교량 (z = -105, 상판 y = 10.2 → Ring 7이 y=17.5로 상부 통과)
    const z = -105;
    const deckY = 10.2;
    const deckLength = 132;
    const deckWidth = 9.2;
    const deckThickness = 1.2;
    const centerX = -16;

    const bridge = new THREE.Group();
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0xcfd6de,
      flatShading: true,
      roughness: 0.85,
    });
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x4b5360,
      flatShading: true,
      roughness: 0.9,
    });

    const deck = new THREE.Mesh(new THREE.BoxGeometry(deckLength, deckThickness, deckWidth), concreteMat);
    deck.position.set(centerX, deckY, z);
    deck.castShadow = true;
    deck.receiveShadow = true;
    bridge.add(deck);

    const road = new THREE.Mesh(new THREE.BoxGeometry(deckLength, 0.22, deckWidth - 1.5), roadMat);
    road.position.set(centerX, deckY + deckThickness * 0.5 + 0.1, z);
    bridge.add(road);

    this._addCollider(
      centerX - deckLength / 2,
      centerX + deckLength / 2,
      deckY - deckThickness / 2,
      deckY + deckThickness / 2 + 0.9,
      z - deckWidth / 2,
      z + deckWidth / 2,
      'bridge'
    );

    const pierXs = [-56, -32, -4, 22];
    for (const px of pierXs) {
      const pierH = deckY + 4;
      const pier = new THREE.Mesh(new THREE.BoxGeometry(2.8, pierH, deckWidth - 1.6), concreteMat);
      pier.position.set(px, deckY - pierH / 2 - 0.3, z);
      pier.castShadow = true;
      bridge.add(pier);

      this._addCollider(
        px - 1.5,
        px + 1.5,
        -4,
        deckY,
        z - (deckWidth - 1.4) / 2,
        z + (deckWidth - 1.4) / 2,
        'bridge_pier'
      );
    }

    this.group.add(bridge);
  }

  _buildInstancedBuildings() {
    const rng = createRng(202601);
    const placements = [];

    for (let attempt = 0; attempt < 420 && placements.length < 72; attempt += 1) {
      const side = rng() < 0.5 ? -1 : 1;
      const z = (rng() - 0.5) * 320;
      // 교량 접근 도로 구역 제외
      if (Math.abs(z - 25) < 16 || Math.abs(z + 105) < 16) continue;

      const cx = this.riverCenterX(z);
      const halfW = this.riverHalfWidth(z);
      const offset = halfW + 26 + rng() * 54;
      const x = cx + side * offset;

      // 촉석루 절벽 주변 비워두기
      if (Math.hypot(x + 58, z + 38) < 34) continue;
      if (this._isNearCourseOrSpawn(x, z, 22)) continue;

      const w = 7 + rng() * 9;
      const d = 7 + rng() * 9;
      const h = 8 + rng() * 24;

      // 다른 빌딩과 겹침 방지
      let overlaps = false;
      for (const p of placements) {
        if (Math.abs(p.x - x) < (p.w + w) * 0.62 && Math.abs(p.z - z) < (p.d + d) * 0.62) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;

      const groundY = this.getTerrainHeight(x, z);
      if (groundY < 1.2 || groundY > 18) continue;

      placements.push({ x, y: groundY, z, w, h, d });
    }

    const geom = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      flatShading: true,
      roughness: 0.78,
      metalness: 0.08,
    });

    const mesh = new THREE.InstancedMesh(geom, mat, placements.length);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const palette = [0xe8ecf1, 0xd4dce6, 0xc7d2df, 0xe7dfd5, 0xb8c8d8, 0xd8c3b3];
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    placements.forEach((b, index) => {
      dummy.position.set(b.x, b.y + b.h / 2 - 0.6, b.z);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);

      color.setHex(palette[index % palette.length]);
      mesh.setColorAt(index, color);

      this._addCollider(
        b.x - b.w / 2,
        b.x + b.w / 2,
        b.y - 1,
        b.y + b.h - 0.6,
        b.z - b.d / 2,
        b.z + b.d / 2,
        'building'
      );
    });

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.group.add(mesh);
  }

  _buildInstancedTrees() {
    const rng = createRng(987654);
    const placements = [];

    for (let attempt = 0; attempt < 900 && placements.length < 220; attempt += 1) {
      const x = (rng() - 0.5) * 440;
      const z = (rng() - 0.5) * 420;
      const cx = this.riverCenterX(z);
      const halfW = this.riverHalfWidth(z);
      const distRiver = Math.abs(x - cx);

      if (distRiver < halfW + 6) continue;
      if (Math.abs(z - 25) < 11 || Math.abs(z + 105) < 11) continue;
      if (Math.hypot(x + 58, z + 38) < 17) continue;
      if (this._isNearCourseOrSpawn(x, z, 13)) continue;

      // 빌딩 내부에 나무가 생기지 않도록 검사
      let inBuilding = false;
      for (const c of this.colliders) {
        if (x > c.minX - 2 && x < c.maxX + 2 && z > c.minZ - 2 && z < c.maxZ + 2) {
          inBuilding = true;
          break;
        }
      }
      if (inBuilding) continue;

      const y = this.getTerrainHeight(x, z);
      if (y < 1.2) continue;

      placements.push({
        x,
        y,
        z,
        scale: 0.75 + rng() * 0.85,
        rotY: rng() * Math.PI * 2,
      });
    }

    const trunkGeom = new THREE.CylinderGeometry(0.32, 0.48, 2.4, 5);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x6f4e37,
      flatShading: true,
      roughness: 0.95,
    });

    const crownGeom = new THREE.ConeGeometry(2.2, 5.4, 6);
    const crownMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      flatShading: true,
      roughness: 0.85,
    });

    const trunks = new THREE.InstancedMesh(trunkGeom, trunkMat, placements.length);
    const crowns = new THREE.InstancedMesh(crownGeom, crownMat, placements.length);
    crowns.castShadow = true;

    const greens = [0x3d8b4a, 0x4ca154, 0x2f7543, 0x5da84f, 0x739c42];
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    placements.forEach((t, i) => {
      dummy.position.set(t.x, t.y + 1.1 * t.scale, t.z);
      dummy.rotation.set(0, t.rotY, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(t.x, t.y + 4.2 * t.scale, t.z);
      dummy.rotation.set(0, t.rotY, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);

      color.setHex(greens[i % greens.length]);
      crowns.setColorAt(i, color);
    });

    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;

    this.group.add(trunks);
    this.group.add(crowns);
  }

  _buildInstancedLanterns() {
    // 진주 남강 유등(浮燈) 감성 포인트 (강 수면 위 장식, 1 draw call)
    const rng = createRng(551029);
    const count = 26;
    const geom = new THREE.OctahedronGeometry(0.95, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xff9a2e,
      emissiveIntensity: 0.55,
      flatShading: true,
      roughness: 0.4,
    });

    const mesh = new THREE.InstancedMesh(geom, mat, count);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const palette = [0xffcf56, 0xff8c42, 0xff5e5b, 0xffe49e];

    for (let i = 0; i < count; i += 1) {
      const z = -125 + (i / (count - 1)) * 255;
      const cx = this.riverCenterX(z);
      const x = cx + (rng() - 0.5) * 38;
      const phase = rng() * Math.PI * 2;
      this.lanternData.push({ x, z, phase });

      dummy.position.set(x, SIMULATION_CONFIG.WATER_LEVEL + 0.55, z);
      dummy.scale.set(1.0, 1.35, 1.0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      color.setHex(palette[i % palette.length]);
      mesh.setColorAt(i, color);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.lanternMesh = mesh;
    this.group.add(mesh);
  }

  update(elapsedSec) {
    if (!this.lanternMesh) return;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < this.lanternData.length; i += 1) {
      const l = this.lanternData[i];
      dummy.position.set(
        l.x,
        SIMULATION_CONFIG.WATER_LEVEL + 0.55 + Math.sin(elapsedSec * 1.8 + l.phase) * 0.14,
        l.z
      );
      dummy.rotation.y = elapsedSec * 0.35 + l.phase;
      dummy.scale.set(1.0, 1.35, 1.0);
      dummy.updateMatrix();
      this.lanternMesh.setMatrixAt(i, dummy.matrix);
    }
    this.lanternMesh.instanceMatrix.needsUpdate = true;
  }
}
