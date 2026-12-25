/*
 * Max, the tour guide: Maxwell's own avatar from his 3D portfolio (github.com/Maxorleans55/max-3d-port),
 * working like Ada in his os-quiz app. He walks from place to place around the tree, points things out,
 * talks, reacts to a tap and can be spun round. What he says is in MaxGuide.tsx.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useLoader, useThree, ThreeEvent } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { maxBus } from '../maxBus';
import { createRig, Motions } from '../maxRig';
import { MAX_HOME, placeToWorld, TourStop } from '../tour';
import { merge, put } from './Characters';
import { GROUND_Y } from './villagePlan';
import type { MaxPlace } from './MaxVfx';

const SCALE = 0.85;
const MODEL = 2.5 * SCALE;   // the model is made at a real person's height and scaled up
const PACE = 1.7;            // a brisk walk
const FAR = 16;              // further than this he takes a shortcut, through a flurry of snow
const MOVE_SECONDS = 0.6;   // to vanish, and again to appear
const WORLD_GROUND = GROUND_Y - 2;
const CALM = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const santaHat = () => merge([
  put(new THREE.TorusGeometry(0.108, 0.03, 10, 24), '#fffaf2', [0, 0, 0], [Math.PI / 2, 0, 0], [1, 1.1, 1]),
  put(new THREE.CylinderGeometry(0.062, 0.112, 0.12, 20), '#d3202f', [0, 0.06, 0]),
  put(new THREE.CylinderGeometry(0.034, 0.063, 0.1, 16), '#d3202f', [0.018, 0.155, -0.01], [-0.1, 0, -0.35]),
  put(new THREE.ConeGeometry(0.036, 0.14, 14), '#c01c2a', [0.082, 0.205, -0.02], [-0.1, 0, -1.35]),
  put(new THREE.SphereGeometry(0.036, 12, 10), '#fffaf2', [0.158, 0.212, -0.025]),
]);

interface MaxProps {
  stop: TourStop | null;     // what he is showing, or null while he waits at home
  hidden: boolean;
  onTap: () => void;
  onArrive: (stop: TourStop | null) => void;
}

const Max: React.FC<MaxProps> = ({ stop, hidden, onTap, onArrive }) => {
  const { scene } = useGLTF('/max/max.glb');
  const motions = useLoader(THREE.FileLoader, '/max/motions.json') as string;
  const controls = useThree((s) => s.controls) as unknown as { enabled: boolean } | null;
  const root = useRef<THREE.Group>(null);

  const fading = useMemo<THREE.Material[]>(() => [], []);
  const rig = useMemo(() => {
    fading.length = 0;
    scene.traverse((o) => {
      o.frustumCulled = false;
      // his portrait texture is already shaded, so let it glow a little: the night scene is too dark for his clothes
      const material = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (!material) return;
      material.alphaHash = true; // so that he can thin out into the snow
      fading.push(material);
      if (!material.map) return;
      material.emissive.set('#ffffff');
      material.emissiveMap = material.map;
      material.emissiveIntensity = 1;
      // and a warm rim of light, so he stands out against the night
      material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          'outgoingLight += vec3(0.85, 0.62, 0.38) * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.6);\n#include <opaque_fragment>'
        );
      };
      material.needsUpdate = true;
    });
    const made = createRig(scene, JSON.parse(motions) as Motions);
    made.setPace(PACE);
    const head = made.bones.head;
    if (!head.getObjectByName('hat')) {
      const hat = new THREE.Mesh(santaHat(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, alphaHash: true }));
      fading.push(hat.material as THREE.Material);
      hat.name = 'hat';
      hat.frustumCulled = false;
      hat.position.set(0, 0.222, 0.022);
      hat.scale.set(1.3, 1.2, 1.3);
      hat.rotation.set(-0.16, 0, 0.06);
      head.add(hat);
    }
    return made;
  }, [scene, motions]);
  useEffect(() => {
    maxBus.gesture = rig.gesture;
    return () => { maxBus.gesture = () => {}; maxBus.screen.visible = false; rig.stop(); };
  }, [rig]);

  const state = useRef({
    goal: null as TourStop | null, told: true,
    angle: MAX_HOME[0], distance: MAX_HOME[1], fromAngle: MAX_HOME[0], fromDistance: MAX_HOME[1],
    walked: 1, length: 0, shortcut: false, shown: 1, size: 0,
    since: 0, pointing: 0, waveIn: 3, spin: 0, look: { x: 0, y: 0 },
  });
  // his breath, snowballs and so on come later, and he does without them if they can't be loaded
  const place = useRef<MaxPlace>({
    feet: new THREE.Vector3(), hand: new THREE.Vector3(), head: new THREE.Vector3(), mouth: new THREE.Vector3(), facing: new THREE.Vector3(0, 0, 1),
    soles: [new THREE.Vector3(), new THREE.Vector3()], target: null, walking: false, whirling: false, shown: false, throwing: -1,
  });
  const [Vfx, setVfx] = useState<React.FC<{ place: typeof place }> | null>(null);
  useEffect(() => {
    let gone = false;
    const timer = setTimeout(() => {
      import('./MaxVfx').then((loaded) => { if (!gone) setVfx(() => loaded.default); }).catch(() => {});
    }, 2500);
    return () => { gone = true; clearTimeout(timer); };
  }, []);
  const drag = useRef<{ x: number; spin: number; moved: boolean } | null>(null);
  const tmp = useMemo(() => ({
    goal: new THREE.Vector3(), local: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3(),
    q: new THREE.Quaternion(), turn: new THREE.Quaternion(),
  }), []);

  // Turn an arm bone so that it points along `direction`
  const aim = (bone: THREE.Object3D, direction: THREE.Vector3, amount: number) => {
    bone.updateWorldMatrix(true, false);
    bone.getWorldQuaternion(tmp.q);
    tmp.a.set(0, 1, 0).applyQuaternion(tmp.q);
    tmp.turn.setFromUnitVectors(tmp.a, direction).multiply(tmp.q); // where it should be, in the world
    bone.parent!.getWorldQuaternion(tmp.q).invert();
    bone.quaternion.slerp(tmp.q.multiply(tmp.turn), amount);
  };

  useFrame(({ camera, clock, pointer, size }, frame) => {
    const max = root.current;
    if (!max) return;
    const delta = Math.min(frame, 0.1);
    const s = state.current;

    // ---- somewhere new to go ----
    if (s.goal !== stop) {
      s.goal = stop;
      s.told = false;
      const [angle, distance] = stop ? stop.max : MAX_HOME;
      s.fromAngle = s.angle;
      s.fromDistance = s.distance;
      s.length = Math.hypot((angle - s.angle) * (distance + s.distance) * 0.5, distance - s.distance);
      s.shortcut = CALM || s.length > FAR;
      s.walked = s.length < 0.3 ? 1 : 0;
    }
    const [goalAngle, goalDistance] = s.goal ? s.goal.max : MAX_HOME;
    let walking = false;
    if (s.walked < 1 && s.shortcut) {
      s.shown = Math.max(0, s.shown - delta / MOVE_SECONDS);
      if (s.shown === 0) s.walked = 1;
    } else if (s.walked < 1) {
      walking = true;
      s.walked = Math.min(1, s.walked + (rig.walkSpeed * MODEL * PACE * delta) / s.length); // his stride, so his feet don't slide
    } else {
      s.shown = Math.min(1, s.shown + delta / MOVE_SECONDS);
    }
    if (!(s.shortcut && s.walked < 1)) {
      s.angle = THREE.MathUtils.lerp(s.fromAngle, goalAngle, s.walked);
      s.distance = THREE.MathUtils.lerp(s.fromDistance, goalDistance, s.walked);
    }
    const x = Math.sin(s.angle) * s.distance, z = Math.cos(s.angle) * s.distance;

    // ---- which way he faces ----
    let yaw = Math.atan2(camera.position.x - x, camera.position.z - z) + s.spin;
    if (walking) yaw = Math.atan2(Math.sin(goalAngle) * goalDistance - x, Math.cos(goalAngle) * goalDistance - z);
    const turn = Math.atan2(Math.sin(yaw - max.rotation.y), Math.cos(yaw - max.rotation.y));
    max.rotation.y += drag.current?.moved ? turn : turn * (1 - Math.exp(-7 * delta));
    if (!drag.current) s.spin = THREE.MathUtils.damp(s.spin, 0, 1.6, delta);

    // ---- there ----
    const there = !walking && s.walked === 1 && s.shown === 1;
    s.since = there ? s.since + delta : 0;
    if (there && !s.told && Math.abs(turn) < 0.5 && (maxBus.steady || s.since > 2.5)) { // he waits for the picture to settle
      s.told = true;
      onArrive(s.goal);
    }
    s.waveIn -= delta;
    if (s.waveIn <= 0) {
      if (!s.goal && there) rig.gesture('wave'); // now and then, while he waits
      s.waveIn = 13;
    }

    // ---- moving ----
    s.size = THREE.MathUtils.damp(s.size, hidden ? 0 : 1, 8, delta);
    max.scale.setScalar(Math.max(SCALE * s.size, 0.0001));
    max.visible = s.size > 0.01 && s.shown > 0.02;
    fading.forEach((material) => { material.opacity = s.shown; });
    const head = maxBus.screen;
    const lookX = there ? THREE.MathUtils.clamp((((pointer.x + 1) / 2) * size.width - head.x) / (size.width * 0.4), -1, 1) : 0;
    const lookY = there ? THREE.MathUtils.clamp((((1 - pointer.y) / 2) * size.height - head.y) / (size.height * 0.6), -1, 1) : 0;
    s.look.x = THREE.MathUtils.damp(s.look.x, lookX, 5, delta);
    s.look.y = THREE.MathUtils.damp(s.look.y, lookY, 5, delta);
    const dancing = there && !CALM && performance.now() < maxBus.danceUntil;
    const hop = rig.update(delta, { walking, talking: maxBus.talking, voice: maxBus.voice, dancing, look: s.look });
    max.position.set(x, WORLD_GROUND + hop * MODEL, z);
    max.updateMatrixWorld(true);

    // ---- pointing, with the arm on that side ----
    const point = s.goal?.point;
    s.pointing = THREE.MathUtils.damp(s.pointing, point && there && maxBus.pointing && !rig.busy() && !dancing ? 1 : 0, 6, delta);
    if (point && s.pointing > 0.01) {
      placeToWorld(point, tmp.goal);
      max.worldToLocal(tmp.local.copy(tmp.goal));
      const side = tmp.local.x < 0 ? 'right' : 'left';
      rig.bones[`${side}UpperArm`].getWorldPosition(tmp.b);
      const direction = tmp.goal.sub(tmp.b).normalize();
      direction.y = THREE.MathUtils.clamp(direction.y + Math.sin(clock.elapsedTime * 2.2) * 0.03, -0.35, 0.55);
      const thrown = place.current.throwing;
      if (thrown >= 0) { // his arm goes up and back, then forward
        const up = Math.sin(Math.min(1, thrown / 0.24) * Math.PI);
        direction.multiplyScalar(1 - up * 1.1).setY(direction.y + up * 1.3);
      }
      direction.normalize();
      aim(rig.bones[`${side}UpperArm`], direction, s.pointing);
      aim(rig.bones[`${side}LowerArm`], direction, s.pointing);
      aim(rig.bones[`${side}Hand`], direction, s.pointing);
    }

    // ---- what his breath and snow need to know ----
    const spot = place.current;
    spot.feet.set(x, WORLD_GROUND, z);
    spot.facing.set(Math.sin(max.rotation.y), 0, Math.cos(max.rotation.y));
    rig.bones.head.getWorldPosition(spot.head);
    spot.mouth.copy(spot.head).addScaledVector(spot.facing, 0.42).setY(spot.head.y + 0.1);
    rig.bones.leftFoot.getWorldPosition(spot.soles[0]);
    rig.bones.rightFoot.getWorldPosition(spot.soles[1]);
    spot.target = point ? placeToWorld(point, spot.target ?? new THREE.Vector3()) : null;
    spot.walking = walking;
    spot.whirling = s.shown < 1 && !hidden;
    spot.shown = max.visible && s.shown > 0.5;
    if (point) rig.bones[`${max.worldToLocal(tmp.local.copy(spot.target!)).x < 0 ? 'right' : 'left'}Hand`].getWorldPosition(spot.hand);

    // ---- where his head is on the screen, for the speech balloon ----
    rig.bones.head.getWorldPosition(tmp.a);
    tmp.a.y += 0.25;
    const depth = tmp.a.distanceTo(camera.position);
    tmp.a.project(camera);
    head.x = ((tmp.a.x + 1) / 2) * size.width;
    head.y = ((1 - tmp.a.y) / 2) * size.height;
    head.half = (0.95 * size.height) / (2 * Math.tan((((camera as THREE.PerspectiveCamera).fov ?? 50) * Math.PI) / 360) * depth);
    head.visible = max.visible && tmp.a.z < 1 && Math.abs(tmp.a.x) < 1.05 && Math.abs(tmp.a.y) < 1.05;
  });

  // Drag him sideways to spin him round, without turning the tree
  const onDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (state.current.walked < 1) return;
    const wasOn = controls?.enabled ?? false;
    if (controls) controls.enabled = false;
    drag.current = { x: e.nativeEvent.clientX, spin: state.current.spin, moved: false };
    const move = (event: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const dx = event.clientX - d.x;
      if (Math.abs(dx) > 6) d.moved = true;
      if (d.moved) state.current.spin = d.spin + dx * 0.014;
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (controls) controls.enabled = wasOn;
      drag.current = null;
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 5) return;
    onTap();
  };

  return (
    <>
      <group ref={root}>
        <group rotation={[0, Math.PI, 0]}><primitive object={scene} /></group>
        {/* an invisible box is easier to tap, and much cheaper to test, than the animated model */}
        <mesh
          position={[0, 2.2, 0]}
          onClick={onClick}
          onPointerDown={onDown}
          onPointerOver={() => { document.body.style.cursor = 'grab'; }}
          onPointerOut={() => { document.body.style.cursor = 'auto'; }}
        >
          <boxGeometry args={[1.8, 4.6, 1.4]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </group>
      {Vfx && <Vfx place={place} />}
    </>
  );
};

export default Max;
