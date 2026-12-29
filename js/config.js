export const STORAGE_KEYS = Object.freeze({
  BEST_TIME: 'jinju_drone_v1_best',
  SETTINGS: 'jinju_drone_v1_settings',
});

export const SIMULATION_CONFIG = Object.freeze({
  MAX_DT: 0.05, // 120Hz/60Hz 일관성 및 탭 전환 튐 방지 상한 (초)
  WATER_LEVEL: 0,
  DRONE_RADIUS: 0.85,
  MIN_CLEARANCE_GROUND: 0.9,
  MIN_CLEARANCE_WATER: 1.0,
  WORLD_BOUNDS: 260,
  MAX_ALTITUDE: 95,
});

export const PHYSICS_DEFAULTS = Object.freeze({
  flightMode: 'cinematic_alt_hold', // V1 기본: 고도 유지형 시네마틱 (V1.5 확장: 'acro_free_throttle')
  speedScale: 1.0,
  windSpeed: 1.0,
  windDirectionRad: 0.65, // 남서풍 느낌
  maxHorizontalSpeed: 24, // m/s (speedScale = 1.0 기준)
  maxVerticalSpeed: 12,   // m/s
  maxYawRate: 1.95,       // rad/s
  horizontalResponse: 6.5,
  verticalResponse: 7.5,
  maxTiltRad: 0.28,
});

export const INPUT_DEFAULTS = Object.freeze({
  deadzone: 0.08,
  expo: 0.35,
  invert: {
    throttle: false,
    yaw: false,
    pitch: false,
    roll: false,
  },
  calibration: {
    throttle: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
  },
  showTouchOnDesktop: false,
});

export const SPAWN_POSE = Object.freeze({
  position: { x: 0, y: 12, z: 132 },
  yaw: 0, // 0 rad = -Z 방향(북쪽/1번 링 정면)
});

/**
 * 진주 남강 10개 체크포인트 링 코스
 * - center: 링 중심 월드 좌표
 * - normal: 정방향 통과 벡터 (정규화되어 사용)
 * - radius: 유효 통과 반경 (m)
 */
export const CHECKPOINT_COURSE = Object.freeze([
  { id: 1,  center: [0, 12.0, 95],     normal: [0, 0, -1],          radius: 6.8, label: '남강 출발 게이트' },
  { id: 2,  center: [6, 13.5, 60],     normal: [0.12, 0, -0.99],    radius: 6.8, label: '진주교 접근' },
  { id: 3,  center: [10, 6.2, 25],     normal: [0, 0, -1],          radius: 6.6, label: '진주교 하부 통과' },
  { id: 4,  center: [-14, 15.5, -12],  normal: [-0.52, 0.14, -0.84], radius: 6.8, label: '촉석루 절벽 상승' },
  { id: 5,  center: [-40, 22.0, -40],  normal: [-0.15, 0, -0.99],   radius: 6.8, label: '촉석루 상공' },
  { id: 6,  center: [-22, 18.0, -78],  normal: [0.42, -0.05, -0.9], radius: 6.8, label: '서쪽 강변 선회' },
  { id: 7,  center: [-4, 17.5, -105],  normal: [0.22, 0, -0.97],    radius: 6.8, label: '천수교 상부 통과' },
  { id: 8,  center: [42, 23.0, -78],   normal: [0.7, 0, 0.71],      radius: 7.0, label: '동쪽 둔치 선회' },
  { id: 9,  center: [48, 18.5, -10],   normal: [0.05, -0.05, 0.99], radius: 7.0, label: '남강대로 직선 구간' },
  { id: 10, center: [28, 14.0, 62],    normal: [-0.36, 0, 0.93],    radius: 7.2, label: '남강 피니시 게이트' },
]);
