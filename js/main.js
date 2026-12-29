import * as THREE from 'three';
import { SIMULATION_CONFIG } from './config.js';
import { KeyboardAdapter } from './input/KeyboardAdapter.js';
import { GamepadAdapter } from './input/GamepadAdapter.js';
import { TouchStickAdapter } from './input/TouchStickAdapter.js';
import { DjiRc2StubAdapter } from './input/DjiRc2StubAdapter.js';
import { InputManager } from './input/InputManager.js';
import { JinjuWorld } from './world/JinjuWorld.js';
import { CheckpointCourse } from './world/CheckpointCourse.js';
import { DroneModel } from './drone/DroneModel.js';
import { DronePhysics } from './drone/DronePhysics.js';
import { CameraController } from './drone/CameraController.js';
import { HudController } from './ui/HudController.js';

function initApp() {
  const canvas = document.getElementById('scene-canvas');

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    62,
    window.innerWidth / Math.max(1, window.innerHeight),
    0.2,
    720
  );

  // 월드 & 코스
  const world = new JinjuWorld(scene);
  const course = new CheckpointCourse(scene);

  // 드론 모델, 물리, 카메라
  const droneModel = new DroneModel(scene);
  const physics = new DronePhysics(world);
  const cameraController = new CameraController(camera, droneModel);

  // 타이머 상태 (첫 이동 입력 시 시작)
  let timerStarted = false;
  let timerFinished = false;
  let elapsedTimerMs = 0;

  let hud = null;

  // 입력 어댑터 분리 구성
  const keyboardAdapter = new KeyboardAdapter({
    isInputBlocked: () => Boolean(hud && hud.isSettingsOpen()),
  });
  const gamepadAdapter = new GamepadAdapter();
  const touchAdapter = new TouchStickAdapter({
    leftZone: document.getElementById('stick-left-zone'),
    leftKnob: document.getElementById('stick-left-knob'),
    rightZone: document.getElementById('stick-right-zone'),
    rightKnob: document.getElementById('stick-right-knob'),
  });
  const rc2StubAdapter = new DjiRc2StubAdapter();

  const inputManager = new InputManager({
    adapters: {
      keyboard: keyboardAdapter,
      gamepad: gamepadAdapter,
      touch: touchAdapter,
      rc2: rc2StubAdapter,
    },
    onFailsafe: (reason) => {
      if (hud) hud.showToast(reason, 'warn', 1800);
    },
  });

  const resetRun = () => {
    physics.reset();
    course.reset();
    inputManager.resetInputs();
    timerStarted = false;
    timerFinished = false;
    elapsedTimerMs = 0;
    const state = physics.getState();
    droneModel.update(state, 0);
    cameraController.snap(state);
    if (hud) {
      hud.hideFinish();
      hud.showToast('코스가 리셋되었습니다', 'info', 1300);
    }
  };

  const toggleCamera = () => {
    const mode = cameraController.toggleMode();
    if (hud) {
      hud.setCameraMode(mode);
      hud.showToast(mode === 'fpv' ? '1인칭 FPV 카메라' : '3인칭 추격 카메라', 'info', 1300);
    }
  };

  hud = new HudController({
    onToggleCamera: toggleCamera,
    onReset: resetRun,
    onPhysicsSettingChange: (partial) => physics.configure(partial),
    onInputSettingChange: (partial) => inputManager.configure(partial),
    onCalibrate: () => inputManager.calibrateNeutral(),
    onCalibrateReset: () => inputManager.resetCalibration(),
  });
  hud.setCameraMode(cameraController.mode);

  // 단축키 (R: 리셋, C: 카메라 전환, Esc: 설정 닫기)
  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (event.code === 'Escape' && hud.isSettingsOpen()) {
      hud.closeSettings();
      return;
    }
    if (hud.isSettingsOpen()) return;
    if (event.code === 'KeyR') {
      resetRun();
    } else if (event.code === 'KeyC') {
      toggleCamera();
    }
  });

  // 화면 리사이즈 (iOS Safari 주소창 높이 변화 포함)
  const handleResize = () => {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', handleResize);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', handleResize);
  }

  // 초기 스냅샷 정렬
  const initialState = physics.getState();
  droneModel.update(initialState, 0);
  cameraController.snap(initialState);

  let lastFrameTime = performance.now();
  let totalElapsedSec = 0;

  function animate(now) {
    requestAnimationFrame(animate);

    const rawDt = (now - lastFrameTime) / 1000;
    lastFrameTime = now;
    const dt = Math.min(Math.max(rawDt, 0), SIMULATION_CONFIG.MAX_DT);
    totalElapsedSec += dt;

    // 1. 공통 InputManager에서 표준 스냅샷 읽기
    const input = inputManager.update();

    // 2. 첫 이동 입력 시 타이머 시작
    if (!timerStarted && !timerFinished && inputManager.hasFlightInput()) {
      timerStarted = true;
    }
    if (timerStarted && !timerFinished) {
      elapsedTimerMs += dt * 1000;
    }

    // 3. 드론 물리 업데이트
    const state = physics.step(input, dt);

    // 4. 체크포인트 링 이동 선분 정방향 교차 판정
    const courseResult = course.evaluateMovement(state.prevPosition, state.position);
    if (courseResult.feedback) {
      const variant = courseResult.feedback.type === 'warn' ? 'warn' : 'ok';
      hud.showToast(courseResult.feedback.message, variant);
    }
    if (courseResult.finished) {
      timerFinished = true;
      const { isNewBest, bestMs } = hud.saveBestTimeIfBetter(elapsedTimerMs);
      hud.showFinish(elapsedTimerMs, isNewBest, bestMs);
    }

    // 5. 모델, 월드, 링 비주얼, 카메라, HUD 업데이트
    droneModel.update(state, dt);
    world.update(totalElapsedSec);
    course.updateVisuals(totalElapsedSec, state.position, cameraController.isFpv());
    cameraController.update(state, dt);

    hud.update({
      progress: course.getProgress(),
      timerMs: elapsedTimerMs,
      physicsState: state,
      guidance: course.getGuidance(state.position, state.yaw),
      inputState: inputManager.getState(),
    });

    renderer.render(scene, camera);
  }

  requestAnimationFrame(animate);

  // 테스트/디버깅용 읽기 참조 (프로덕션 동작에 영향 없음)
  window.__JINJU_DRONE_V1__ = {
    physics,
    course,
    world,
    inputManager,
    cameraController,
    hud,
    resetRun,
    toggleCamera,
  };
}

initApp();
