/*
 * Jack Frost, the frost painter of the old folk tales: he skates on his own frozen pond with a pail of
 * frost and a giant brush, and paints the air around the tree. An original design for this project.
 */
import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, ThreeEvent } from '@react-three/fiber';
import { TREE_CONFIG } from '../constants';
import { playFrostyChime } from '../utils/sounds';
import { merge, put } from './Characters';
import { GROUND_Y } from './villagePlan';
import { useCue } from '../hooks/useCue';

type V3 = [number, number, number];

const COAT = '#6b2f7d', LAPEL = '#8d4aa0', FUR = '#f4faff', SKIN = '#dfe9f5', NOSE = '#c77fb0', ICE = '#a8e4f7', PALE_ICE = '#dff6ff';
const GOLD = '#e3b341', CRIMSON = '#b3202f', LEAF = '#2e7d4a', DARK = '#2b2140', WOOD = '#8a5a38';

// ---------- the model ----------
// Steady pseudo-random numbers, so everything looks the same on every visit
const hash = (x: number, y: number, z: number, seed: number) => {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + seed * 4.1414) * 43758.5453;
  return s - Math.floor(s);
};
const ball = (r: number, w = 16, h = 12) => new THREE.SphereGeometry(r, w, h);
const tube = (top: number, bottom: number, h: number, seg = 16) => new THREE.CylinderGeometry(top, bottom, h, seg);
const hoop = (r: number, t: number, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, 8, 24, arc);

/** Icicle hanging down from (x, y, z). */
const icicle = (r: number, len: number, color: string, x: number, y: number, z: number, tilt = 0) =>
  put(new THREE.ConeGeometry(r, len, 7), color, [x, y - len / 2, z], [Math.PI + tilt, 0, 0]);
/** Crystal growing up from (x, y, z), leaning by rx and rz. */
const shard = (r: number, len: number, color: string, x: number, y: number, z: number, rx = 0, rz = 0) => {
  const p = new THREE.Vector3(0, len / 2, 0).applyEuler(new THREE.Euler(rx, 0, rz)).add(new THREE.Vector3(x, y, z));
  return put(new THREE.ConeGeometry(r, len, 5), color, [p.x, p.y, p.z], [rx, 0, rz]);
};

const SHOULDER: V3 = [0.33, 1.3, 0];
const NECK = 1.46;

const buildJack = () => {
  const body = [
    // striped stockings, buckled shoes and skates
    ...[-0.14, 0.14].flatMap((x) => [
      ...[0, 1, 2, 3, 4].map((i) => put(tube(0.075, 0.075, 0.1), i % 2 ? CRIMSON : FUR, [x, 0.2 + i * 0.1, 0])),
      put(ball(0.12), DARK, [x, 0.1, 0.06], [0, 0, 0], [0.9, 0.75, 1.7]),
      put(ball(0.05, 8, 6), GOLD, [x, 0.17, 0.18]),
      put(new THREE.BoxGeometry(0.035, 0.07, 0.5), ICE, [x, -0.03, 0.06]),
    ]),
    // round belly in a long flared coat with fur along the edges
    put(tube(0.36, 0.55, 0.62, 20), COAT, [0, 0.78, 0]),
    put(hoop(0.54, 0.07), FUR, [0, 0.48, 0], [Math.PI / 2, 0, 0]),
    put(ball(0.4), COAT, [0, 1.12, 0], [0, 0, 0], [1, 0.95, 0.95]),
    ...[0.62, 0.82, 1.02, 1.22].map((y, i) => put(ball(0.075, 10, 8), FUR, [0, y, 0.46 - i * 0.035])),
    ...[0.72, 0.94, 1.14].map((y, i) => put(ball(0.04, 8, 6), GOLD, [0.13, y, 0.44 - i * 0.03])),
    ...[-1, 1].map((s) => put(ball(0.13), LAPEL, [s * 0.33, 1.32, 0], [0, 0, 0], [1.2, 0.8, 1.1])),
    // coat tails behind
    ...[-0.17, 0.17].map((x) => put(new THREE.ConeGeometry(0.17, 0.62, 10), COAT, [x, 0.36, -0.44], [Math.PI + 0.35, 0, 0], [1, 1, 0.45])),
    // scarf
    put(hoop(0.24, 0.085), CRIMSON, [0, 1.42, 0.01], [Math.PI / 2, 0, 0]),
    put(new THREE.BoxGeometry(0.15, 0.5, 0.05), CRIMSON, [-0.2, 1.28, -0.38], [0.9, 0.2, 0.1]),
    put(new THREE.BoxGeometry(0.15, 0.07, 0.055), FUR, [-0.2, 1.12, -0.56], [0.9, 0.2, 0.1]),
  ];

  const head = [
    put(ball(0.33, 20, 16), SKIN, [0, 0.28, 0]),
    ...[-1, 1].flatMap((s) => [
      put(ball(0.045, 10, 8), DARK, [s * 0.12, 0.34, 0.3]),
      put(ball(0.016, 6, 5), '#ffffff', [s * 0.12 + 0.015, 0.36, 0.342]),
      put(ball(0.07, 10, 8), '#e6a9cf', [s * 0.2, 0.23, 0.245], [0, 0, 0], [1, 0.8, 0.5]),
      put(ball(0.08, 10, 8), FUR, [s * 0.13, 0.43, 0.28], [0, 0, -s * 0.25], [1.2, 0.4, 0.6]),   // bushy brows
      put(ball(0.09, 10, 8), SKIN, [s * 0.33, 0.28, 0]),                                          // ears
      put(ball(0.1, 10, 8), FUR, [s * 0.09, 0.15, 0.33], [0, 0, -s * 0.2], [1.25, 0.5, 0.6]),     // moustache
      put(hoop(0.075, 0.028, Math.PI * 1.35), FUR, [s * 0.24, 0.2, 0.31], [0, s > 0 ? 0 : Math.PI, -Math.PI * 0.75]), // and its curls
      put(ball(0.11, 10, 8), FUR, [s * 0.27, 0.4, -0.12]),
    ]),
    put(ball(0.2, 12, 10), FUR, [0, 0.3, -0.2], [0, 0, 0], [1.5, 1.2, 0.9]),
    put(new THREE.ConeGeometry(0.055, 0.3, 10), SKIN, [0, 0.26, 0.43], [Math.PI / 2 - 0.12, 0, 0]),
    put(ball(0.034, 8, 6), NOSE, [0, 0.278, 0.57]),
    // icicle beard, longest in the middle
    ...[-4, -3, -2, -1, 0, 1, 2, 3, 4].map((i) => {
      const a = i * 0.3;
      return icicle(0.062, 0.52 - Math.abs(i) * 0.075, i % 2 ? PALE_ICE : ICE, Math.sin(a) * 0.29, 0.15 + Math.abs(i) * 0.016, Math.cos(a) * 0.29, -0.12);
    }),
    // tall hat with a crimson band and holly
    put(tube(0.47, 0.47, 0.05, 24), DARK, [0, 0.5, -0.02], [-0.08, 0, 0]),
    put(tube(0.33, 0.29, 0.66, 20), DARK, [0, 0.84, -0.05], [-0.08, 0, 0]),
    put(tube(0.305, 0.3, 0.13, 20), CRIMSON, [0, 0.6, -0.03], [-0.08, 0, 0]),
    put(tube(0.345, 0.335, 0.07, 20), FUR, [0, 1.17, -0.076], [-0.08, 0, 0]),
    ...[-1, 1].map((s) => put(ball(0.09, 8, 6), LEAF, [0.17 + s * 0.08, 0.64, 0.26], [0, 0.5, s * 0.6], [1.2, 0.55, 0.3])),
    ...[-0.03, 0.03].map((x) => put(ball(0.034, 8, 6), CRIMSON, [0.17 + x, 0.62 + x * 0.4, 0.31])),
    // frost icicles round the brim
    ...Array.from({ length: 14 }, (_, i) => {
      const a = (i / 14) * Math.PI * 2;
      if (Math.cos(a) > 0.55) return null; // not over his face
      return icicle(0.026, 0.1 + hash(i, 0, 0, 5) * 0.12, PALE_ICE, Math.sin(a) * 0.44, 0.48, Math.cos(a) * 0.44 - 0.02);
    }).filter((g): g is THREE.BufferGeometry => !!g),
  ];

  const sleeve = () => [
    put(tube(0.1, 0.14, 0.48, 12), COAT, [0, -0.24, 0]),
    put(hoop(0.12, 0.055), FUR, [0, -0.48, 0], [Math.PI / 2, 0, 0]),
    put(ball(0.11, 12, 10), CRIMSON, [0, -0.6, 0]),
  ];
  // The brush lies across his mitten, so it points ahead when he raises his arm
  const brushArm = [
    ...sleeve(),
    put(tube(0.035, 0.03, 1.35, 10), WOOD, [0, -0.6, 0.3], [Math.PI / 2, 0, 0]),
    put(ball(0.05, 8, 6), GOLD, [0, -0.6, -0.38]),
    put(tube(0.1, 0.05, 0.2, 12), GOLD, [0, -0.6, 1.05], [Math.PI / 2, 0, 0]),
  ];
  const bristles = [
    put(ball(0.14, 12, 10), '#ffffff', [0, -0.6, 1.24], [0, 0, 0], [0.95, 0.95, 1.1]),
    put(new THREE.ConeGeometry(0.125, 0.3, 12), '#ffffff', [0, -0.6, 1.46], [Math.PI / 2, 0, 0]),
  ];
  const pailArm = [
    ...sleeve(),
    put(hoop(0.15, 0.014, Math.PI), GOLD, [0, -0.86, 0]),
    put(tube(0.17, 0.13, 0.26, 16), '#9fb0c4', [0, -0.98, 0]),
    put(hoop(0.17, 0.018), GOLD, [0, -0.85, 0], [Math.PI / 2, 0, 0]),
  ];
  const frost = [put(ball(0.155, 12, 8), '#ffffff', [0, -0.86, 0], [0, 0, 0], [1, 0.4, 1])];
  return {
    body: merge(body), head: merge(head), brushArm: merge(brushArm), bristles: merge(bristles), pailArm: merge(pailArm), frost: merge(frost),
  };
};

// ---------- his pond ----------
const ANGLE = -1.25; // left of the tree, across from the sleigh; 0 = toward the camera
const DISTANCE = TREE_CONFIG.RADIUS_BOTTOM + 12.6; // outside the train track
const POND = 3;
const SCALE = 1.6;
const TO_TREE = ANGLE + Math.PI;

const buildBank = () => merge([
  ...Array.from({ length: 22 }, (_, i) => {
    const a = (i / 22) * Math.PI * 2;
    const size = 0.34 + hash(i, 1, 2, 3) * 0.22;
    return put(new THREE.IcosahedronGeometry(size, 1), '#eef6ff', [Math.sin(a) * POND, 0.02, Math.cos(a) * POND], [0, a, 0], [1.5, 0.55, 1]);
  }),
  // crystals on the side away from the tree
  ...[-0.75, -0.45, 0.4, 0.7].flatMap((da, i) => {
    const x = Math.sin(ANGLE + da) * (POND + 0.1), z = Math.cos(ANGLE + da) * (POND + 0.1);
    return [
      shard(0.24, 1.5 - (i % 2) * 0.5, ICE, x, 0, z, 0.12, -0.15),
      shard(0.16, 0.8, '#d8f4ff', x + 0.24, 0, z + 0.14, 0.35, -0.4),
      shard(0.15, 0.65, '#8fcdf0', x - 0.22, 0, z - 0.1, -0.3, 0.42),
    ];
  }),
]);

// ---------- skating and painting ----------
const FLAKES = 70;
const GUST_SECONDS = 3;
const REST_SECONDS = 14; // paints by himself this often
const SKATE_RADIUS = 1.45;

const JackFrost: React.FC = () => {
  const jack = useMemo(buildJack, []);
  const bank = useMemo(buildBank, []);
  const root = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const pail = useRef<THREE.Group>(null);
  const brush = useRef<THREE.Group>(null);
  const flakes = useRef<THREE.InstancedMesh>(null);
  const skated = useRef(0);
  const speed = useRef(1);
  const yaw = useRef(TO_TREE);
  const now = useRef(0);
  const gustAt = useRef<number | null>(null);
  const lastGust = useRef<number | null>(null);
  const tmp = useMemo(() => new THREE.Object3D(), []);

  useFrame(({ clock }, frame) => {
    const t = (now.current = clock.elapsedTime);
    const delta = Math.min(frame, 0.1);
    if (!root.current || !head.current || !pail.current || !brush.current || !flakes.current) return;
    if (lastGust.current === null) lastGust.current = t - REST_SECONDS + 5;
    if (gustAt.current === null && t - lastGust.current > REST_SECONDS) gustAt.current = t;
    if (gustAt.current !== null && t - gustAt.current > GUST_SECONDS) { lastGust.current = t; gustAt.current = null; }
    const painting = gustAt.current !== null;
    const age = painting ? t - gustAt.current! : 0;

    // glide round the pond, stop, turn to the tree
    speed.current = THREE.MathUtils.damp(speed.current, painting ? 0 : 1, 5, delta);
    skated.current += speed.current * delta * 0.95;
    const a = skated.current;
    root.current.position.set(Math.sin(a) * SKATE_RADIUS, 0.16, Math.cos(a) * SKATE_RADIUS);
    const target = painting ? TO_TREE : a + Math.PI / 2;
    const turn = Math.atan2(Math.sin(target - yaw.current), Math.cos(target - yaw.current));
    yaw.current += turn * (1 - Math.exp(-7 * delta));
    const stride = Math.sin(t * 3.4) * speed.current;
    root.current.rotation.set(0.08 * speed.current, yaw.current, 0.1 * speed.current + stride * 0.08, 'YXZ');
    head.current.rotation.set(painting ? -0.12 : 0, 0, stride * -0.07 + (painting ? Math.sin(age * 4) * 0.06 : 0));

    // the brush rests forward while he skates, then sweeps great loops in the air
    const ease = 1 - Math.exp(-9 * delta);
    const reach = painting ? -1.15 + Math.sin(age * 5) * 0.35 : -0.45 + stride * 0.12;
    const sweep = painting ? Math.cos(age * 5) * 0.55 : -0.3;
    brush.current.rotation.x += (reach - brush.current.rotation.x) * ease;
    brush.current.rotation.z += (sweep - brush.current.rotation.z) * ease;
    pail.current.rotation.x += ((painting ? 0 : stride * 0.25) - pail.current.rotation.x) * ease;

    // frost flakes swirl from the brush to the tree
    flakes.current.visible = painting;
    if (painting) {
      const forward = { x: Math.sin(TO_TREE), z: Math.cos(TO_TREE) };
      const tip = { x: root.current.position.x + forward.x * 2.2, y: 2.6, z: root.current.position.z + forward.z * 2.2 };
      for (let i = 0; i < FLAKES; i++) {
        const k = (age - 0.6 - hash(i, 0, 0, 1) * 0.9) / 1.5;
        const live = k > 0 && k < 1;
        const far = k * 13;
        const spin = hash(i, 1, 0, 1) * Math.PI * 2 + k * 5;
        const wide = 0.1 + k * (0.6 + hash(i, 2, 0, 1) * 2);
        tmp.position.set(
          tip.x + forward.x * far + forward.z * Math.cos(spin) * wide,
          tip.y + k * 3 + Math.sin(spin) * wide,
          tip.z + forward.z * far - forward.x * Math.cos(spin) * wide
        );
        tmp.rotation.set(spin, spin * 1.3, 0);
        tmp.scale.setScalar(live ? Math.sin(k * Math.PI) * (0.09 + hash(i, 3, 0, 1) * 0.12) : 0.0001);
        tmp.updateMatrix();
        flakes.current.setMatrixAt(i, tmp.matrix);
      }
      flakes.current.instanceMatrix.needsUpdate = true;
    }
  });

  const paint = () => {
    if (gustAt.current !== null) return;
    gustAt.current = now.current;
    playFrostyChime();
  };
  useCue('frost', paint);
  const onTap = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 5) return; // the visitor was turning the tree
    e.stopPropagation();
    paint();
  };

  return (
    <group position={[Math.sin(ANGLE) * DISTANCE, GROUND_Y, Math.cos(ANGLE) * DISTANCE]}>
      <mesh position={[0, 0.04, 0]}>
        <cylinderGeometry args={[POND, POND, 0.08, 40]} />
        <meshStandardMaterial color="#8fcbea" emissive="#2a6f9c" emissiveIntensity={0.25} roughness={0.12} metalness={0.25} />
      </mesh>
      <mesh geometry={bank}><meshStandardMaterial vertexColors flatShading roughness={0.7} /></mesh>

      <group
        ref={root}
        scale={SCALE}
        onClick={onTap}
        onPointerOver={() => { document.body.style.cursor = 'pointer'; }}
        onPointerOut={() => { document.body.style.cursor = 'auto'; }}
      >
        <mesh geometry={jack.body}><meshStandardMaterial vertexColors roughness={0.6} /></mesh>
        <group ref={brush} position={[-SHOULDER[0], SHOULDER[1], SHOULDER[2]]} rotation={[-0.45, 0, -0.3]}>
          <mesh geometry={jack.brushArm}><meshStandardMaterial vertexColors roughness={0.6} /></mesh>
          <mesh geometry={jack.bristles}><meshBasicMaterial color={[0.75, 1.25, 1.6] as any} toneMapped={false} /></mesh>
        </group>
        <group ref={pail} position={SHOULDER} rotation={[0, 0, 0.42]}>
          <mesh geometry={jack.pailArm}><meshStandardMaterial vertexColors roughness={0.6} /></mesh>
          <mesh geometry={jack.frost}><meshBasicMaterial color={[0.75, 1.25, 1.6] as any} toneMapped={false} /></mesh>
        </group>
        <group ref={head} position={[0, NECK, 0.02]}>
          <mesh geometry={jack.head}><meshStandardMaterial vertexColors roughness={0.6} /></mesh>
        </group>
      </group>

      <instancedMesh ref={flakes} args={[undefined, undefined, FLAKES]} visible={false} frustumCulled={false}>
        <octahedronGeometry args={[1, 0]} />
        <meshBasicMaterial color={[1.1, 1.5, 1.8] as any} toneMapped={false} />
      </instancedMesh>
    </group>
  );
};

export default JackFrost;
