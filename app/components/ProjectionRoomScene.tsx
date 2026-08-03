"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import styles from "./ProjectionRoomScene.module.css";

export type ProjectionRoomPhase =
  | "intake"
  | "loading"
  | "verdict"
  | "arena"
  | "report";

export type CourtroomJudge = "vc" | "customer" | "pm";

export interface ProjectionRoomSceneProps {
  phase?: ProjectionRoomPhase;
  score?: number;
  analysisStage?: number;
  activeJudge?: CourtroomJudge | null;
  signal?: number;
  signalDirection?: -1 | 0 | 1;
  active?: boolean;
  onFocusJudge?: (judge: CourtroomJudge | null) => void;
  className?: string;
}

interface SceneTarget {
  accent: number;
  intensity: number;
  activity: number;
  focus: number;
  cameraY: number;
  cameraZ: number;
  lookY: number;
}

interface SceneSignalEvent {
  revision: number;
  strength: number;
  direction: -1 | 0 | 1;
}

const DESKTOP_DPR_CAP = 1.5;
const MOBILE_DPR_CAP = 1.2;
const INK = 0x070706;
const PAPER = 0xeee5d4;
const COBALT = 0x315be8;
const OCHRE = 0xc89527;
const BRICK = 0xd94a3a;
const FOREST = 0x3f9a5f;
const JUDGES: CourtroomJudge[] = ["vc", "customer", "pm"];

function clampScore(score?: number): number {
  if (!Number.isFinite(score)) return 56;
  return Math.min(100, Math.max(0, score as number));
}

function scoreAccent(score: number): number {
  if (score >= 80) return FOREST;
  if (score >= 45) return OCHRE;
  return BRICK;
}

function resolveSceneTarget(
  phase: ProjectionRoomPhase,
  score?: number,
): SceneTarget {
  const safeScore = clampScore(score);
  switch (phase) {
    case "loading":
      return { accent: COBALT, intensity: 2.6, activity: 1, focus: 1.08, cameraY: 2.32, cameraZ: 7.35, lookY: 1.0 };
    case "verdict":
      return {
        accent: scoreAccent(safeScore),
        intensity: 2.25,
        activity: 0.72,
        focus: 1.12,
        cameraY: 1.96,
        cameraZ: 6.85,
        lookY: 0.92,
      };
    case "arena":
      return {
        accent: scoreAccent(safeScore),
        intensity: 1.8 + (100 - safeScore) / 180,
        activity: 0.92,
        focus: 1.08,
        cameraY: 1.86,
        cameraZ: 6.42,
        lookY: 0.98,
      };
    case "report":
      return {
        accent: scoreAccent(safeScore),
        intensity: 1.9,
        activity: 0.28,
        focus: 0.98,
        cameraY: 2.48,
        cameraZ: 7.52,
        lookY: 1.16,
      };
    default:
      return { accent: OCHRE, intensity: 1.25, activity: 0.46, focus: 0.94, cameraY: 2.18, cameraZ: 8.65, lookY: 1.05 };
  }
}

function scoreBand(score?: number): "neutral" | "low" | "mid" | "high" {
  if (!Number.isFinite(score)) return "neutral";
  if ((score as number) >= 80) return "high";
  if ((score as number) >= 45) return "mid";
  return "low";
}

function damp(current: number, target: number, lambda: number, delta: number) {
  return current + (target - current) * (1 - Math.exp(-lambda * delta));
}

function focusIndex(judge: CourtroomJudge | null | undefined): number {
  return judge ? JUDGES.indexOf(judge) : -1;
}

export function ProjectionRoomScene({
  phase = "intake",
  score,
  analysisStage = 0,
  activeJudge = null,
  signal = 0,
  signalDirection = 0,
  active = true,
  onFocusJudge,
  className,
}: ProjectionRoomSceneProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<SceneTarget>(resolveSceneTarget(phase, score));
  const phaseRef = useRef(phase);
  const stageRef = useRef(analysisStage);
  const activeJudgeRef = useRef<CourtroomJudge | null>(activeJudge);
  const activeRef = useRef(active);
  const onFocusJudgeRef = useRef(onFocusJudge);
  const requestRenderRef = useRef<(() => void) | null>(null);
  const syncLoopRef = useRef<(() => void) | null>(null);
  const signalEventRef = useRef<SceneSignalEvent>({
    revision: signal,
    strength: 0,
    direction: signalDirection,
  });
  const previousSceneStateRef = useRef({
    phase,
    score: clampScore(score),
    signal,
  });

  useEffect(() => {
    const root = rootRef.current;
    const canvasHost = canvasHostRef.current;
    if (!root || !canvasHost) return;
    const sceneRoot: HTMLDivElement = root;
    const mobileTier = window.innerWidth < 768;
    const canvas = document.createElement("canvas");
    canvas.className = styles.canvas;
    canvas.setAttribute("aria-hidden", "true");
    canvasHost.appendChild(canvas);

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: !mobileTier,
        canvas,
        powerPreference: "high-performance",
      });
    } catch (error) {
      sceneRoot.dataset.webgl = "fallback";
      sceneRoot.dataset.webglReason =
        error instanceof Error ? error.message.slice(0, 120) : "unavailable";
      canvas.remove();
      return;
    }

    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const trackGeometry = <T extends THREE.BufferGeometry>(geometry: T): T => {
      geometries.add(geometry);
      return geometry;
    };
    const trackMaterial = <T extends THREE.Material>(material: T): T => {
      materials.add(material);
      return material;
    };

    renderer.setClearColor(INK, 0);
    renderer.setPixelRatio(
      Math.min(
        window.devicePixelRatio || 1,
        mobileTier ? MOBILE_DPR_CAP : DESKTOP_DPR_CAP,
      ),
    );
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.shadowMap.enabled = !mobileTier;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(INK, 0.075);
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 70);
    camera.position.set(0, 2.15, 8.8);

    const hemi = new THREE.HemisphereLight(0xe8dfcf, 0x10100f, 0.72);
    scene.add(hemi);

    const key = new THREE.SpotLight(0xf7edda, 42, 22, 0.42, 0.72, 1.4);
    key.position.set(0, 8.5, 4.2);
    key.target.position.set(0, 0.8, -1);
    key.castShadow = !mobileTier;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.radius = 5;
    scene.add(key, key.target);

    const accentLight = new THREE.PointLight(OCHRE, 0, 12, 1.7);
    accentLight.position.set(0, 2.5, 2.6);
    scene.add(accentLight);

    const rimLights = JUDGES.map((_, index) => {
      const light = new THREE.PointLight([COBALT, OCHRE, BRICK][index], 2.2, 6, 2);
      light.position.set((index - 1) * 2.7, 2.7, -0.7);
      scene.add(light);
      return light;
    });

    const floorMaterial = trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x0b0b0a,
        metalness: 0.14,
        roughness: 0.78,
      }),
    );
    const floor = new THREE.Mesh(
      trackGeometry(new THREE.PlaneGeometry(42, 42)),
      floorMaterial,
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.04;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(34, 54, 0x4e4437, 0x24211d);
    grid.position.y = 0.005;
    grid.material.opacity = 0.34;
    grid.material.transparent = true;
    scene.add(grid);
    trackGeometry(grid.geometry);
    trackMaterial(grid.material);

    const architectureMaterial = trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x12110f,
        roughness: 0.62,
        metalness: 0.18,
      }),
    );
    const brassMaterial = trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x9f7540,
        roughness: 0.34,
        metalness: 0.7,
      }),
    );

    const rearWall = new THREE.Mesh(
      trackGeometry(new THREE.BoxGeometry(14, 5.5, 0.35)),
      architectureMaterial,
    );
    rearWall.position.set(0, 2.45, -3.35);
    rearWall.receiveShadow = true;
    scene.add(rearWall);

    const bench = new THREE.Mesh(
      trackGeometry(new THREE.BoxGeometry(9.5, 0.48, 1.05)),
      architectureMaterial,
    );
    bench.position.set(0, 0.58, -1.45);
    bench.castShadow = true;
    bench.receiveShadow = true;
    scene.add(bench);

    for (const x of [-5.1, 5.1]) {
      const column = new THREE.Mesh(
        trackGeometry(new THREE.BoxGeometry(0.42, 5.2, 0.42)),
        architectureMaterial,
      );
      column.position.set(x, 2.55, -2.6);
      column.castShadow = true;
      scene.add(column);
      const rail = new THREE.Mesh(
        trackGeometry(new THREE.BoxGeometry(0.06, 5.05, 0.06)),
        brassMaterial,
      );
      rail.position.set(x * 0.99, 2.55, -2.36);
      scene.add(rail);
    }

    const judgeGroups: THREE.Group[] = [];
    const judgeHitMeshes: THREE.Object3D[] = [];
    const judgeMaterials: THREE.MeshStandardMaterial[] = [];
    const judgeColors = [COBALT, OCHRE, BRICK];

    function judgeMaterial(color: number) {
      const material = trackMaterial(
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.1,
          metalness: 0.28,
          roughness: 0.32,
        }),
      );
      judgeMaterials.push(material);
      return material;
    }

    function addJudgeBase(group: THREE.Group, color: number) {
      const plinth = new THREE.Mesh(
        trackGeometry(new THREE.CylinderGeometry(0.72, 0.9, 0.18, 32)),
        architectureMaterial,
      );
      plinth.position.y = -0.68;
      plinth.castShadow = true;
      group.add(plinth);
      const halo = new THREE.Mesh(
        trackGeometry(new THREE.TorusGeometry(0.72, 0.022, 8, 56)),
        judgeMaterial(color),
      );
      halo.rotation.x = Math.PI / 2;
      halo.position.y = -0.56;
      halo.userData.decorative = true;
      group.add(halo);
    }

    JUDGES.forEach((judge, index) => {
      const group = new THREE.Group();
      group.position.set((index - 1) * 2.65, 1.68, -1.15);
      group.userData.judge = judge;
      scene.add(group);
      judgeGroups.push(group);
      addJudgeBase(group, judgeColors[index]);

      if (judge === "vc") {
        for (let layer = 0; layer < 3; layer += 1) {
          const plate = new THREE.Mesh(
            trackGeometry(new THREE.BoxGeometry(0.94 - layer * 0.13, 0.28, 0.72)),
            judgeMaterial(COBALT),
          );
          plate.position.y = layer * 0.33 - 0.15;
          plate.rotation.y = layer * 0.12 - 0.11;
          plate.castShadow = true;
          plate.userData.judge = judge;
          group.add(plate);
          judgeHitMeshes.push(plate);
        }
      } else if (judge === "customer") {
        const core = new THREE.Mesh(
          trackGeometry(new THREE.IcosahedronGeometry(0.49, mobileTier ? 1 : 2)),
          judgeMaterial(OCHRE),
        );
        core.castShadow = true;
        core.userData.judge = judge;
        group.add(core);
        judgeHitMeshes.push(core);
        for (const rotation of [0, Math.PI / 2]) {
          const orbit = new THREE.Mesh(
            trackGeometry(new THREE.TorusGeometry(0.72, 0.025, 8, 64)),
            brassMaterial,
          );
          orbit.rotation.x = rotation;
          orbit.rotation.y = Math.PI / 4;
          group.add(orbit);
        }
      } else {
        for (let layer = 0; layer < 3; layer += 1) {
          const prism = new THREE.Mesh(
            trackGeometry(
              new THREE.CylinderGeometry(
                0.48 - layer * 0.065,
                0.56 - layer * 0.065,
                0.24,
                3,
              ),
            ),
            judgeMaterial(BRICK),
          );
          prism.position.y = layer * 0.27 - 0.15;
          prism.rotation.y = layer * 0.38;
          prism.castShadow = true;
          prism.userData.judge = judge;
          group.add(prism);
          judgeHitMeshes.push(prism);
        }
      }
    });

    const dossier = new THREE.Group();
    dossier.position.set(0, 0.72, 1.42);
    dossier.rotation.x = -0.14;
    scene.add(dossier);
    const dossierHitMeshes: THREE.Object3D[] = [];
    const paperMaterial = trackMaterial(
      new THREE.MeshStandardMaterial({
        color: PAPER,
        roughness: 0.88,
        metalness: 0,
      }),
    );
    const coverMaterial = trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x8c6f49,
        roughness: 0.72,
        metalness: 0.04,
      }),
    );
    for (let page = 0; page < 5; page += 1) {
      const sheet = new THREE.Mesh(
        trackGeometry(new THREE.BoxGeometry(1.72, 0.025, 1.12)),
        page === 4 ? coverMaterial : paperMaterial,
      );
      sheet.position.y = page * 0.032;
      sheet.rotation.y = (page - 2) * 0.008;
      sheet.castShadow = true;
      sheet.receiveShadow = true;
      sheet.userData.dossier = true;
      dossier.add(sheet);
      dossierHitMeshes.push(sheet);
    }
    const sealMaterial = judgeMaterial(BRICK);
    const seal = new THREE.Mesh(
      trackGeometry(new THREE.CylinderGeometry(0.19, 0.19, 0.035, 36)),
      sealMaterial,
    );
    seal.position.set(0.5, 0.18, 0.25);
    seal.userData.dossier = true;
    dossier.add(seal);
    dossierHitMeshes.push(seal);

    const particleCount = mobileTier ? 52 : 128;
    const particleGeometry = trackGeometry(new THREE.TetrahedronGeometry(0.018));
    const particleMaterial = trackMaterial(
      new THREE.MeshBasicMaterial({
        color: OCHRE,
        transparent: true,
        opacity: 0.48,
      }),
    );
    const particles = new THREE.InstancedMesh(
      particleGeometry,
      particleMaterial,
      particleCount,
    );
    particles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(particles);
    const particleSeeds = Array.from({ length: particleCount }, (_, index) => ({
      angle: (index / particleCount) * Math.PI * 2 + (index % 7) * 0.17,
      radius: 1.4 + ((index * 29) % 100) / 44,
      height: 0.35 + ((index * 47) % 100) / 42,
      speed: 0.13 + ((index * 19) % 20) / 90,
    }));
    const particleMatrix = new THREE.Matrix4();
    const particlePosition = new THREE.Vector3();
    const particleScale = new THREE.Vector3();
    const particleQuaternion = new THREE.Quaternion();

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const desiredAccent = new THREE.Color(targetRef.current.accent);
    const currentAccent = new THREE.Color(targetRef.current.accent);
    const lookTarget = new THREE.Vector3(0, 1.05, -0.75);
    const desiredLookTarget = new THREE.Vector3();
    let elapsed = 1.2;
    let lastFrameTime = performance.now();
    let currentIntensity = 0;
    let currentActivity = targetRef.current.activity;
    let currentFocus = targetRef.current.focus;
    let currentCameraY = targetRef.current.cameraY;
    let currentCameraZ = targetRef.current.cameraZ;
    let currentLookY = targetRef.current.lookY;
    let handledSignalRevision = signalEventRef.current.revision;
    let signalPulseAge = 10;
    let signalPulseStrength = 0;
    let signalPulseDirection: -1 | 0 | 1 = 0;
    let pointerX = 0;
    let pointerY = 0;
    let pointerTargetX = 0;
    let pointerTargetY = 0;
    let hoveredJudgeIndex = -1;
    let scrollProgress = 0;
    let scrollTarget = 0;
    let pageVisible = document.visibilityState !== "hidden";
    let contextAvailable = true;
    let running = false;
    let destroyed = false;
    let dragging = false;
    let draggedPointer = -1;
    let pressX = 0;
    let pressY = 0;
    let lastDragX = 0;
    let lastDragY = 0;
    let dossierX = 0;
    let dossierY = 0;
    let dossierTargetX = 0;
    let dossierTargetY = 0;
    let dossierVelocityX = 0;
    let dossierVelocityY = 0;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const finePointerQuery = window.matchMedia(
      "(hover: hover) and (pointer: fine)",
    );
    let reducedMotion = motionQuery.matches;
    let finePointer = finePointerQuery.matches;

    function resolvedFocusIndex(): number {
      const explicit = focusIndex(activeJudgeRef.current);
      if (explicit >= 0) return explicit;
      if (phaseRef.current === "loading") return stageRef.current % JUDGES.length;
      return -1;
    }

    function applyFrame(delta: number, immediate = false) {
      if (!renderer) return;
      const target = targetRef.current;
      const event = signalEventRef.current;
      if (event.revision !== handledSignalRevision) {
        handledSignalRevision = event.revision;
        signalPulseAge = immediate && reducedMotion ? 10 : 0;
        signalPulseStrength = immediate && reducedMotion ? 0 : event.strength;
        signalPulseDirection = event.direction;
      }

      const response = immediate ? 1 : 1 - Math.exp(-4.8 * delta);
      desiredAccent.setHex(target.accent);
      currentAccent.lerp(desiredAccent, response);
      currentIntensity = immediate
        ? target.intensity
        : damp(currentIntensity, target.intensity, 4.2, delta);
      currentActivity = immediate
        ? target.activity
        : damp(currentActivity, target.activity, 3.8, delta);
      currentFocus = immediate
        ? target.focus
        : damp(currentFocus, target.focus, 4.1, delta);
      currentCameraY = immediate
        ? target.cameraY
        : damp(currentCameraY, target.cameraY, 3.6, delta);
      currentCameraZ = immediate
        ? target.cameraZ
        : damp(currentCameraZ, target.cameraZ, 3.6, delta);
      currentLookY = immediate
        ? target.lookY
        : damp(currentLookY, target.lookY, 3.8, delta);
      pointerX = immediate ? 0 : damp(pointerX, pointerTargetX, 5.4, delta);
      pointerY = immediate ? 0 : damp(pointerY, pointerTargetY, 5.4, delta);
      scrollProgress = immediate ? scrollTarget : damp(scrollProgress, scrollTarget, 4, delta);

      if (!immediate) signalPulseAge += delta;
      const impact = immediate
        ? 0
        : signalPulseStrength *
          Math.min(1, signalPulseAge / 0.1) *
          Math.exp(-Math.max(0, signalPulseAge - 0.1) * 3.1);

      accentLight.color.copy(currentAccent);
      accentLight.intensity = currentIntensity + impact * 5;
      accentLight.position.x = signalPulseDirection * 1.1;
      particleMaterial.color.copy(currentAccent);

      const focusedIndex = resolvedFocusIndex();
      judgeGroups.forEach((group, index) => {
        const selected = focusedIndex === index;
        const dimmed = focusedIndex >= 0 && !selected;
        const hovered = hoveredJudgeIndex === index && focusedIndex < 0;
        const baseY = 1.68 + Math.sin(elapsed * (0.42 + currentActivity * 0.22) + index * 2.1) * 0.075;
        group.position.y = baseY + (selected ? 0.12 : hovered ? 0.08 : 0);
        const targetScale = selected
          ? 1.13 + impact * 0.08
          : hovered
            ? 1.07
            : dimmed
              ? 0.91
              : 1;
        const nextScale = immediate
          ? targetScale
          : damp(group.scale.x, targetScale, 6.2, delta);
        group.scale.setScalar(nextScale);
        group.rotation.y =
          Math.sin(elapsed * 0.24 + index) * 0.08 +
          pointerX * (index - 1) * (hovered ? 0.11 : 0.06);
        group.rotation.x = hovered ? -pointerY * 0.07 : -pointerY * 0.025;
        rimLights[index].intensity = damp(
          rimLights[index].intensity,
          selected ? 6.6 : hovered ? 4.4 : dimmed ? 0.55 : 2.25,
          5,
          delta,
        );
      });
      judgeMaterials.forEach((material, index) => {
        const judgeIndex = Math.min(2, Math.floor(index / 3));
        material.emissiveIntensity = damp(
          material.emissiveIntensity,
          focusedIndex === judgeIndex
            ? 0.72
            : hoveredJudgeIndex === judgeIndex
              ? 0.42
              : 0.12,
          5,
          delta,
        );
      });

      if (dragging) {
        dossierX = damp(dossierX, dossierTargetX, 18, delta);
        dossierY = damp(dossierY, dossierTargetY, 18, delta);
        dossierVelocityX = 0;
        dossierVelocityY = 0;
      } else if (!immediate) {
        dossierVelocityX += (-dossierX * 28 - dossierVelocityX * 8.2) * delta;
        dossierVelocityY += (-dossierY * 28 - dossierVelocityY * 8.2) * delta;
        dossierX += dossierVelocityX * delta;
        dossierY += dossierVelocityY * delta;
      } else {
        dossierX = 0;
        dossierY = 0;
      }
      dossier.position.x = dossierX;
      dossier.position.y =
        0.72 +
        dossierY +
        (dragging ? 0.18 : immediate ? 0 : Math.sin(elapsed * 0.72) * 0.035);
      dossier.rotation.y = pointerX * 0.035;
      dossier.rotation.z = -dossierX * 0.12;
      dossier.rotation.x = -0.14 + dossierY * 0.08;

      for (let index = 0; index < particleCount; index += 1) {
        const seed = particleSeeds[index];
        const angle = seed.angle + elapsed * seed.speed * currentActivity;
        const pulse = 1 + impact * 0.42;
        particlePosition.set(
          Math.cos(angle) * seed.radius * pulse,
          seed.height + Math.sin(elapsed * 0.42 + index) * 0.12,
          -1.2 + Math.sin(angle) * seed.radius * 0.48,
        );
        const scale = 0.55 + currentActivity * 0.5 + impact * 0.6;
        particleScale.setScalar(scale);
        particleMatrix.compose(particlePosition, particleQuaternion, particleScale);
        particles.setMatrixAt(index, particleMatrix);
      }
      particles.instanceMatrix.needsUpdate = true;
      particles.rotation.y = pointerX * 0.04;

      const focusX = focusedIndex >= 0 ? (focusedIndex - 1) * 2.38 : 0;
      const cameraArc = Math.sin(scrollProgress * Math.PI);
      desiredLookTarget.set(
        focusX,
        currentLookY - scrollProgress * 0.16,
        -0.95 - scrollProgress * 0.5,
      );
      lookTarget.lerp(desiredLookTarget, response);
      camera.position.x =
        focusX * 0.18 + cameraArc * 0.42 + pointerX * (finePointer ? 0.46 : 0);
      camera.position.y =
        currentCameraY - pointerY * 0.24 + scrollProgress * 0.68 + cameraArc * 0.18;
      camera.position.z =
        currentCameraZ / currentFocus - scrollProgress * 1.28 - impact * 0.18;
      camera.lookAt(lookTarget);

      renderer.render(scene, camera);
    }

    function renderStatic() {
      if (destroyed || !contextAvailable || !pageVisible || !activeRef.current) return;
      applyFrame(0, true);
    }

    function frame() {
      const now = performance.now();
      const delta = Math.min((now - lastFrameTime) / 1_000, 0.05);
      lastFrameTime = now;
      elapsed += delta;
      applyFrame(delta);
    }

    function syncLoop() {
      if (destroyed || !renderer) return;
      const shouldRun =
        contextAvailable && pageVisible && activeRef.current && !reducedMotion;
      if (shouldRun && !running) {
        running = true;
        lastFrameTime = performance.now();
        renderer.setAnimationLoop(frame);
      } else if (!shouldRun && running) {
        running = false;
        renderer.setAnimationLoop(null);
      }
      if (reducedMotion && contextAvailable && pageVisible && activeRef.current) {
        renderStatic();
      }
    }

    function resize() {
      if (destroyed || !renderer) return;
      const bounds = sceneRoot.getBoundingClientRect();
      const width = Math.max(1, Math.round(bounds.width || window.innerWidth));
      const height = Math.max(1, Math.round(bounds.height || window.innerHeight));
      const cap = width < 768 ? MOBILE_DPR_CAP : DESKTOP_DPR_CAP;
      const pixelRatio = Math.min(window.devicePixelRatio || 1, cap);
      if (renderer.getPixelRatio() !== pixelRatio) renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      if (!running) renderStatic();
    }

    function setPointer(event: PointerEvent) {
      pointer.set(
        (event.clientX / window.innerWidth) * 2 - 1,
        -(event.clientY / window.innerHeight) * 2 + 1,
      );
      raycaster.setFromCamera(pointer, camera);
    }

    function isControlTarget(target: EventTarget | null): boolean {
      return (
        target instanceof Element &&
        Boolean(target.closest("button, a, input, textarea, select, summary, [role='button']"))
      );
    }

    function onPointerDown(event: PointerEvent) {
      if (!activeRef.current || reducedMotion || isControlTarget(event.target)) return;
      setPointer(event);
      const dossierHit = raycaster.intersectObjects(dossierHitMeshes, false)[0];
      pressX = event.clientX;
      pressY = event.clientY;
      if (!dossierHit) return;
      dragging = true;
      draggedPointer = event.pointerId;
      lastDragX = event.clientX;
      lastDragY = event.clientY;
      dossierTargetX = dossierX;
      dossierTargetY = dossierY;
      sceneRoot.dataset.dragging = "true";
      document.documentElement.dataset.courtroomDragging = "true";
      event.preventDefault();
    }

    function onPointerMove(event: PointerEvent) {
      if (dragging && event.pointerId === draggedPointer) {
        const deltaX = event.clientX - lastDragX;
        const deltaY = event.clientY - lastDragY;
        lastDragX = event.clientX;
        lastDragY = event.clientY;
        dossierTargetX = Math.max(-2.1, Math.min(2.1, dossierTargetX + deltaX / 180));
        dossierTargetY = Math.max(-0.38, Math.min(1.25, dossierTargetY - deltaY / 180));
        return;
      }
      if (!finePointer) return;
      pointerTargetX = Math.max(-1, Math.min(1, (event.clientX / window.innerWidth) * 2 - 1));
      pointerTargetY = Math.max(-1, Math.min(1, (event.clientY / window.innerHeight) * 2 - 1));
      if (isControlTarget(event.target)) {
        hoveredJudgeIndex = -1;
        delete sceneRoot.dataset.hoveredJudge;
        return;
      }
      setPointer(event);
      const hit = raycaster.intersectObjects(judgeHitMeshes, false)[0];
      const hoveredJudge = hit?.object.userData.judge as CourtroomJudge | undefined;
      hoveredJudgeIndex = focusIndex(hoveredJudge);
      if (hoveredJudge) {
        sceneRoot.dataset.hoveredJudge = hoveredJudge;
      } else {
        delete sceneRoot.dataset.hoveredJudge;
      }
    }

    function onPointerUp(event: PointerEvent) {
      const moved = Math.hypot(event.clientX - pressX, event.clientY - pressY);
      if (dragging && event.pointerId === draggedPointer) {
        dragging = false;
        draggedPointer = -1;
        sceneRoot.dataset.dragging = "false";
        delete document.documentElement.dataset.courtroomDragging;
        return;
      }
      if (!activeRef.current || moved > 8 || isControlTarget(event.target)) return;
      setPointer(event);
      const hit = raycaster.intersectObjects(judgeHitMeshes, false)[0];
      const judge = hit?.object.userData.judge as CourtroomJudge | undefined;
      if (judge) onFocusJudgeRef.current?.(judge);
    }

    function onScroll() {
      const scrollable = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      scrollTarget = Math.min(1, Math.max(0, window.scrollY / scrollable));
    }

    function resetPointer() {
      pointerTargetX = 0;
      pointerTargetY = 0;
      hoveredJudgeIndex = -1;
      delete sceneRoot.dataset.hoveredJudge;
    }

    function onVisibilityChange() {
      pageVisible = document.visibilityState !== "hidden";
      syncLoop();
    }

    function onMotionPreferenceChange(event: MediaQueryListEvent) {
      reducedMotion = event.matches;
      syncLoop();
    }

    function onPointerCapabilityChange(event: MediaQueryListEvent) {
      finePointer = event.matches;
      if (!finePointer) resetPointer();
    }

    function onContextLost(event: Event) {
      event.preventDefault();
      contextAvailable = false;
      sceneRoot.dataset.webgl = "fallback";
      syncLoop();
    }

    function onContextRestored() {
      if (!renderer) return;
      contextAvailable = true;
      sceneRoot.dataset.webgl = "ready";
      renderer.resetState();
      resize();
      syncLoop();
    }

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(sceneRoot);
    window.addEventListener("resize", resize, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    window.addEventListener("blur", resetPointer);
    document.documentElement.addEventListener("mouseleave", resetPointer);
    document.addEventListener("visibilitychange", onVisibilityChange);
    motionQuery.addEventListener("change", onMotionPreferenceChange);
    finePointerQuery.addEventListener("change", onPointerCapabilityChange);
    canvas.addEventListener("webglcontextlost", onContextLost);
    canvas.addEventListener("webglcontextrestored", onContextRestored);

    requestRenderRef.current = () => {
      if (reducedMotion || !running) renderStatic();
    };
    syncLoopRef.current = syncLoop;
    onScroll();
    resize();
    applyFrame(0, true);
    sceneRoot.dataset.webgl = "ready";
    syncLoop();

    return () => {
      destroyed = true;
      requestRenderRef.current = null;
      syncLoopRef.current = null;
      renderer?.setAnimationLoop(null);
      resizeObserver.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("blur", resetPointer);
      document.documentElement.removeEventListener("mouseleave", resetPointer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      motionQuery.removeEventListener("change", onMotionPreferenceChange);
      finePointerQuery.removeEventListener("change", onPointerCapabilityChange);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
      delete document.documentElement.dataset.courtroomDragging;
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      scene.clear();
      renderer?.renderLists.dispose();
      renderer?.dispose();
      renderer?.forceContextLoss();
      canvas.remove();
      sceneRoot.dataset.webgl = "fallback";
    };
  }, []);

  useEffect(() => {
    phaseRef.current = phase;
    stageRef.current = analysisStage;
    activeJudgeRef.current = activeJudge;
    onFocusJudgeRef.current = onFocusJudge;
    const nextScore = clampScore(score);
    const previous = previousSceneStateRef.current;
    const phaseChanged = previous.phase !== phase;
    const scoreDelta = nextScore - previous.score;
    const scoreChanged = Number.isFinite(score) && Math.abs(scoreDelta) >= 1;
    const explicitSignal = previous.signal !== signal;
    targetRef.current = resolveSceneTarget(phase, score);
    if (phaseChanged || scoreChanged || explicitSignal) {
      const phaseStrength: Record<ProjectionRoomPhase, number> = {
        intake: 0.35,
        loading: 0.72,
        verdict: 1.18,
        arena: 0.86,
        report: 1.05,
      };
      const direction: -1 | 0 | 1 = scoreChanged
        ? scoreDelta > 0
          ? 1
          : -1
        : signalDirection;
      signalEventRef.current = {
        revision: signalEventRef.current.revision + 1,
        strength:
          phaseStrength[phase] +
          (scoreChanged ? Math.min(0.5, Math.abs(scoreDelta) / 36) : 0),
        direction,
      };
    }
    previousSceneStateRef.current = { phase, score: nextScore, signal };
    requestRenderRef.current?.();
  }, [activeJudge, analysisStage, onFocusJudge, phase, score, signal, signalDirection]);

  useEffect(() => {
    activeRef.current = active;
    syncLoopRef.current?.();
  }, [active]);

  const classes = className ? `${styles.scene} ${className}` : styles.scene;

  return (
    <div
      ref={rootRef}
      className={classes}
      data-active={active || undefined}
      data-phase={phase}
      data-score-band={scoreBand(score)}
      data-webgl="fallback"
      data-dragging="false"
      aria-hidden="true"
    >
      <div className={styles.fallback}>
        <i data-judge="vc" />
        <i data-judge="customer" />
        <i data-judge="pm" />
      </div>
      <div ref={canvasHostRef} className={styles.canvasHost} />
      <div className={styles.veil} />
      <span className={styles.grain} />
    </div>
  );
}

export default ProjectionRoomScene;
