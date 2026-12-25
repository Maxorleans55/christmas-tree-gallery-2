/*
 * The elves' workshop, Santa's cabin and the North Pole letter box, adapted from
 * "Santa Is Coming" by Luca Del Puppo (https://github.com/Puppo/santa-is-coming, MIT License).
 * Credits: public/santa/CREDITS.md
 */
import React, { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, ThreeEvent } from '@react-three/fiber';
import { useGLTF, useTexture } from '@react-three/drei';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TREE_CONFIG } from '../constants';
import { playMagicChime, playTrainWhistle } from '../utils/sounds';
import { put } from './Characters';
import JackFrost from './JackFrost';
import VillageElves, { giftBox } from './VillageElves';
import { Building, BUILDINGS, doorway, facing, GROUND_Y, VILLAGE_SCALE as SCALE } from './villagePlan';
import { useCue } from '../hooks/useCue';

type V3 = [number, number, number];

const FILES = '/santa/village/';

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const tube = (top: number, bottom: number, h: number, seg = 10) => new THREE.CylinderGeometry(top, bottom, h, seg);
const join = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts, false)!;
const SIDEWAYS: V3 = [0, 0, Math.PI / 2];

interface ChaletProps {
  width: number;
  wall: number;       // wall height
  roof: number;       // roof height
  timber: string;
  door: string;
  chimneySide: 1 | -1;
  extraWood?: THREE.BufferGeometry[];
}

// Everything that shares a material becomes one mesh: a cabin is four draw calls plus its smoke
const buildChalet = ({ width, depth, wall, roof, timber, chimneySide, extraWood = [] }: ChaletProps & { depth: number }) => {
  const front = depth / 2;
  const side = width / 2;
  const overX = side + 0.52;
  const overZ = depth + 0.85;
  const chimney: V3 = [chimneySide * width * 0.31, 0.44 + wall + roof * 0.52, -depth * 0.16];
  const eaves = 0.44 + wall - 0.06;

  const gable = new THREE.Shape();
  gable.moveTo(-overX, 0);
  gable.lineTo(0, roof);
  gable.lineTo(overX, 0);
  gable.closePath();
  const snowCap = new THREE.Shape();
  snowCap.moveTo(-overX - 0.08, -0.02);
  snowCap.lineTo(0, roof + 0.02);
  snowCap.lineTo(overX + 0.08, -0.02);
  snowCap.lineTo(overX + 0.08, 0.19);
  snowCap.lineTo(0, roof + 0.27);
  snowCap.lineTo(-overX - 0.08, 0.19);
  snowCap.closePath();

  const wood = [
    put(box(width - 0.04, wall, depth - 0.04), timber, [0, 0.44 + wall / 2, 0]),
    put(new THREE.ExtrudeGeometry(gable, { depth: overZ, bevelEnabled: false }), '#5b3421', [0, eaves, -overZ / 2]),
    put(tube(0.075, 0.085, 1.9), '#583621', [-1.18, 1.25, front + 0.92]),
    put(tube(0.075, 0.085, 1.9), '#583621', [1.18, 1.25, front + 0.92]),
    put(box(2.9, 0.16, 1.05), '#54331f', [0, 2.25, front + 0.56]),
    ...extraWood,
  ];
  for (let i = 0; i < 8; i++) {
    const y = 0.46 + (i * wall) / 8;
    wood.push(
      put(tube(0.135, 0.135, width + 0.44), timber, [0, y, front], SIDEWAYS),
      put(tube(0.135, 0.135, width + 0.44), timber, [0, y, -front], SIDEWAYS),
      put(tube(0.135, 0.135, depth + 0.44), timber, [side, y + 0.06, 0], [Math.PI / 2, 0, 0]),
      put(tube(0.135, 0.135, depth + 0.44), timber, [-side, y + 0.06, 0], [Math.PI / 2, 0, 0])
    );
  }

  const stone = [
    put(box(width + 0.36, 0.44, depth + 0.36), '#ffffff', [0, 0.22, 0]),
    put(box(2.8, 0.3, 1.1), '#ffffff', [0, 0.15, front + 0.55]),
    put(box(0.72, roof + 0.95, 0.72), '#ffffff', chimney),
    put(box(0.88, 0.14, 0.88), '#9aa4b4', [chimney[0], 0.44 + wall + roof + 0.38, chimney[2]]),
  ];

  const plain = [
    put(new THREE.ExtrudeGeometry(snowCap, { depth: overZ + 0.1, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 }), '#f2f7ff', [0, eaves, -(overZ + 0.1) / 2]),
    put(box(3, 0.12, 1.12), '#f2f7ff', [0, 2.38, front + 0.56]),
  ];
  for (let i = 0; i < 14; i++) {
    const length = 0.16 + ((i * 7) % 4) * 0.06;
    const z = THREE.MathUtils.lerp(-overZ * 0.44, overZ * 0.44, i / 13);
    [-overX, overX].forEach((x) => plain.push(put(new THREE.ConeGeometry(0.028, length, 6), '#cfeaff', [x, wall + 0.36 - length / 2, z], [Math.PI, 0, 0])));
  }

  // The lit room behind the door; elves disappear into it
  const glow: THREE.BufferGeometry[] = [put(new THREE.PlaneGeometry(0.88, 1.42), '#ffffff', [0, 1.14, front + 0.15])];
  const addWindow = (position: V3, turn: number, w: number, h: number) => {
    const place = new THREE.Matrix4().makeRotationY(turn).setPosition(...position);
    const add = (list: THREE.BufferGeometry[], geometry: THREE.BufferGeometry, color: string, at: V3) =>
      list.push(put(geometry, color, at).applyMatrix4(place));
    const frame = '#3f2618';
    add(glow, new THREE.PlaneGeometry(w - 0.06, h - 0.06), '#ffffff', [0, 0, 0.01]);
    add(plain, box(w + 0.08, 0.08, 0.12), frame, [0, h / 2, 0.04]);
    add(plain, box(w + 0.14, 0.1, 0.12), frame, [0, -h / 2, 0.04]);
    add(plain, box(0.08, h + 0.08, 0.12), frame, [-w / 2, 0, 0.04]);
    add(plain, box(0.08, h + 0.08, 0.12), frame, [w / 2, 0, 0.04]);
    add(plain, box(w - 0.04, 0.045, 0.05), frame, [0, 0, 0.03]);
    add(plain, box(0.045, h - 0.04, 0.05), frame, [0, 0, 0.03]);
    add(plain, box(w + 0.12, 0.05, 0.08), '#eef5ff', [0, -h / 2 + 0.06, 0.08]);
  };
  addWindow([-width * 0.3, 1.48, front + 0.14], 0, 0.88, 0.92);
  addWindow([width * 0.3, 1.48, front + 0.14], 0, 0.88, 0.92);
  addWindow([side + 0.14, 1.48, 0], Math.PI / 2, 1.08, 0.92);
  addWindow([-side - 0.14, 1.48, 0], -Math.PI / 2, 1.08, 0.92);
  addWindow([0, 0.44 + wall + roof * 0.42, front + 0.44], 0, 0.58, 0.58);

  return {
    wood: join(wood), stone: join(stone), plain: join(plain), glow: join(glow),
    smokeFrom: [chimney[0], 0.44 + wall + roof + 0.55, chimney[2]] as V3,
  };
};

const SMOKE = 14;
const Smoke: React.FC<{ position: V3 }> = ({ position }) => {
  const puffs = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }) => {
    if (!puffs.current) return;
    for (let i = 0; i < SMOKE; i++) {
      const life = (clock.elapsedTime * 0.27 + i / SMOKE) % 1;
      dummy.position.set(Math.sin(life * 5 + i) * 0.45 * life, life * 2.8, Math.cos(life * 4 + i * 1.3) * 0.32 * life);
      dummy.scale.setScalar(Math.max(0.001, Math.sin(life * Math.PI) * (0.14 + life * 0.24)));
      dummy.updateMatrix();
      puffs.current.setMatrixAt(i, dummy.matrix);
    }
    puffs.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={puffs} args={[undefined, undefined, SMOKE]} position={position} frustumCulled={false}>
      <icosahedronGeometry args={[1, 1]} />
      <meshStandardMaterial color="#edf4ff" transparent opacity={0.4} roughness={1} depthWrite={false} />
    </instancedMesh>
  );
};

const Prop: React.FC<{ file: string; position: V3; scale: number; turn?: number }> = ({ file, position, scale, turn = 0 }) => {
  const { scene } = useGLTF(`${FILES}${file}.glb`);
  const model = useMemo(() => scene.clone(true), [scene]);
  return <primitive object={model} position={position} scale={scale} rotation={[0, turn, 0]} />;
};

const Chalet: React.FC<ChaletProps & { id: Building; children?: React.ReactNode }> = ({ id, children, ...shape }) => {
  const { angle, distance, depth } = BUILDINGS[id];
  const parts = useMemo(() => buildChalet({ ...shape, depth }), []);
  const door = useRef<THREE.Group>(null);
  const maps = useTexture({ wood: `${FILES}wood_diff.jpg`, woodNormal: `${FILES}wood_nor.jpg`, stone: `${FILES}stone_diff.jpg`, stoneNormal: `${FILES}stone_nor.jpg` });
  useMemo(() => {
    Object.entries(maps).forEach(([name, map]) => {
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(2.5, 1.5);
      map.colorSpace = name.endsWith('Normal') ? THREE.NoColorSpace : THREE.SRGBColorSpace;
      map.needsUpdate = true;
    });
  }, [maps]);

  // Step aside when the visitor walks round the back, so a cabin never hides the tree
  const root = useRef<THREE.Group>(null);
  const size = useRef(1);
  useFrame(({ camera, clock }, delta) => {
    if (door.current) {
      const open = clock.elapsedTime - doorway[id] < 0.3;
      door.current.rotation.y = THREE.MathUtils.damp(door.current.rotation.y, open ? -1.9 : 0, 7, Math.min(delta, 0.1));
    }
    if (!root.current) return;
    const { x, z } = camera.position;
    const far = Math.hypot(x, z) > distance - 2;
    const towards = Math.cos(Math.atan2(x, z) - angle);
    size.current = THREE.MathUtils.damp(size.current, far && towards > 0.6 ? 0 : 1, 5, Math.min(delta, 0.1));
    root.current.visible = size.current > 0.01;
    root.current.scale.setScalar(Math.max(size.current, 0.001) * SCALE);
  });

  return (
    <group ref={root} position={[Math.sin(angle) * distance, GROUND_Y, Math.cos(angle) * distance]} rotation={[0, facing(id), 0]} scale={SCALE}>
      <mesh geometry={parts.wood}><meshStandardMaterial vertexColors map={maps.wood} normalMap={maps.woodNormal} roughness={0.78} /></mesh>
      <mesh geometry={parts.stone}><meshStandardMaterial vertexColors map={maps.stone} normalMap={maps.stoneNormal} roughness={0.9} /></mesh>
      <mesh geometry={parts.plain}><meshStandardMaterial vertexColors roughness={0.8} /></mesh>
      <mesh geometry={parts.glow}><meshBasicMaterial color={[2.0, 1.25, 0.5] as any} toneMapped={false} /></mesh>
      <Smoke position={parts.smokeFrom} />
      {/* the door hangs on its left side and swings out for the elves */}
      <group ref={door} position={[-0.46, 0, depth / 2 + 0.22]}>
        <mesh position={[0.46, 1.14, 0]}><boxGeometry args={[0.92, 1.46, 0.1]} /><meshStandardMaterial color={shape.door} map={maps.wood} roughness={0.68} /></mesh>
        <mesh position={[0.78, 1.08, 0.07]}><sphereGeometry args={[0.045, 10, 8]} /><meshStandardMaterial color="#eab343" metalness={0.8} roughness={0.25} /></mesh>
        <Prop file="wreath-decorated" position={[0.46, 1.44, 0.08]} scale={1.08} />
      </group>
      {children}
    </group>
  );
};

const Gifts: React.FC<{ items: [string, V3, number][] }> = ({ items }) => {
  const geometry = useMemo(() => join(items.map(([color, p, s]) => giftBox(color).applyMatrix4(new THREE.Matrix4().makeScale(s, s, s).setPosition(...p)))), []);
  return <mesh geometry={geometry}><meshStandardMaterial vertexColors roughness={0.6} /></mesh>;
};

// ---------- the train: tap it and it whistles and speeds up ----------
const TRACK = TREE_CONFIG.RADIUS_BOTTOM + 8;
const TRAIN_SCALE = 5;
const CARS: [string, number][] = [ // file and distance behind the locomotive
  ['train-locomotive', 0], ['train-tender', 2.8], ['train-wagon', 5.7], ['train-wagon-logs', 9.5],
];
const SLEEPERS = 72;
const Train: React.FC = () => {
  const cars = useRef<(THREE.Group | null)[]>([]);
  const angle = useRef(0);
  const speed = useRef(0.16);
  const boostUntil = useRef(-1);
  const now = useRef(0);
  const sleepers = useMemo(() => join(Array.from({ length: SLEEPERS }, (_, i) => {
    const a = (i / SLEEPERS) * Math.PI * 2;
    return put(box(1.75, 0.08, 0.32), '#6b4529', [Math.cos(a) * TRACK, 0, Math.sin(a) * TRACK], [0, -a, 0]);
  })), []);

  useFrame(({ clock }, delta) => {
    now.current = clock.elapsedTime;
    const step = Math.min(delta, 0.1);
    speed.current = THREE.MathUtils.damp(speed.current, now.current < boostUntil.current ? 0.5 : 0.16, 2, step); // radians a second
    angle.current += speed.current * step;
    CARS.forEach(([, behind], i) => {
      const a = angle.current - behind / TRACK;
      cars.current[i]?.position.set(Math.cos(a) * TRACK, 0.1, Math.sin(a) * TRACK);
      cars.current[i]?.rotation.set(0, -a, 0);
    });
  });

  const whistle = () => {
    if (now.current < boostUntil.current) return;
    boostUntil.current = now.current + 5;
    playTrainWhistle();
  };
  useCue('train', whistle);
  const onTap = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 5) return; // the visitor was turning the tree
    e.stopPropagation();
    whistle();
  };

  return (
    <group position={[0, GROUND_Y, 0]}>
      {[-0.52, 0.52].map((side) => (
        <mesh key={side} position={[0, 0.07, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[TRACK + side, 0.05, 6, 120]} />
          <meshStandardMaterial color="#b99252" metalness={0.8} roughness={0.3} />
        </mesh>
      ))}
      <mesh geometry={sleepers}><meshStandardMaterial vertexColors roughness={0.85} /></mesh>
      <group
        onClick={onTap}
        onPointerOver={() => { document.body.style.cursor = 'pointer'; }}
        onPointerOut={() => { document.body.style.cursor = 'auto'; }}
      >
        {CARS.map(([file], i) => (
          <group key={file} ref={(el) => { cars.current[i] = el; }}>
            <group rotation={[0, -Math.PI / 2, 0]}><Prop file={file} position={[0, 0, 0]} scale={TRAIN_SCALE} /></group>
            {i === 0 && <Smoke position={[0, 2.1, 1.1]} />}
          </group>
        ))}
      </group>
    </group>
  );
};

// ---------- letter box: tap it and golden letters swirl out ----------
const LETTERS = 14;
const SWIRL_SECONDS = 5.5;
const LetterBox: React.FC<{ angle: number; radius: number }> = ({ angle, radius }) => {
  const letters = useRef<THREE.InstancedMesh>(null);
  const until = useRef(-1);
  const now = useRef(0);
  const [open, setOpen] = useState(false);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const parts = useMemo(() => join([
    put(tube(0.075, 0.095, 0.96, 12), '#5a3823', [0, 0.48, 0]),
    put(box(0.42, 0.34, 0.56), '#b81d2d', [0, 0.98, 0]),
    put(new THREE.CylinderGeometry(0.21, 0.21, 0.56, 16, 1, false, Math.PI / 2, Math.PI), '#eef5ff', [0, 1.15, 0], [Math.PI / 2, 0, 0]), // snowy round top
    put(box(0.26, 0.03, 0.02), '#2a0a0e', [0, 1.04, 0.285]), // slot
    put(box(0.2, 0.13, 0.015), '#fff6df', [0, 0.92, 0.285]), // letter on the front
    put(new THREE.SphereGeometry(0.022, 8, 6), '#c8102e', [0, 0.92, 0.295]),
  ]), []);

  useFrame(({ clock }) => {
    now.current = clock.elapsedTime;
    const left = until.current - now.current;
    if (open && left <= 0) setOpen(false);
    if (!letters.current) return;
    letters.current.visible = left > 0;
    if (left <= 0) return;
    const fade = Math.min(1, left, (SWIRL_SECONDS - left) * 2); // grow in and out softly
    for (let i = 0; i < LETTERS; i++) {
      const life = (now.current * 0.65 + i / LETTERS) % 1;
      const a = life * Math.PI * 4 + i * 0.8;
      const r = 0.35 + life * 1.1;
      dummy.position.set(Math.cos(a) * r, 0.95 + life * 2.8, Math.sin(a) * r);
      dummy.rotation.set(life * 4, a, life * 2);
      dummy.scale.setScalar(Math.max(0.0001, Math.sin(life * Math.PI) * 0.22 * fade));
      dummy.updateMatrix();
      letters.current.setMatrixAt(i, dummy.matrix);
    }
    letters.current.instanceMatrix.needsUpdate = true;
  });

  const send = () => {
    if (until.current - now.current > SWIRL_SECONDS - 0.5) return; // same tap, reported twice
    until.current = now.current + SWIRL_SECONDS;
    setOpen(true);
    playMagicChime();
  };
  useCue('letters', send);
  const onTap = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 5) return; // the visitor was turning the tree
    e.stopPropagation();
    send();
  };

  return (
    <group position={[Math.sin(angle) * radius, GROUND_Y, Math.cos(angle) * radius]} rotation={[0, angle * 0.6, 0]} scale={1.9}>
      <group
        onClick={onTap}
        onPointerOver={() => { document.body.style.cursor = 'pointer'; }}
        onPointerOut={() => { document.body.style.cursor = 'auto'; }}
      >
        <mesh position={[0, 0.72, 0]} visible={false}><boxGeometry args={[0.8, 1.45, 0.8]} /></mesh>{/* easier to tap */}
        <mesh geometry={parts}><meshStandardMaterial vertexColors roughness={0.5} /></mesh>
        <mesh position={[0.24, 1.1, -0.1]} rotation={[0, 0, open ? 0 : -1.2]}>
          <boxGeometry args={[0.04, 0.28, 0.04]} />
          <meshStandardMaterial color="#f5c451" metalness={0.7} roughness={0.3} />
        </mesh>
      </group>
      <instancedMesh ref={letters} args={[undefined, undefined, LETTERS]} visible={false} frustumCulled={false}>
        <boxGeometry args={[1, 0.68, 0.12]} />
        <meshBasicMaterial color={[2.4, 1.85, 0.65] as any} toneMapped={false} />
      </instancedMesh>
    </group>
  );
};

const workbench = (() => {
  const turn = new THREE.Matrix4().makeRotationY(-0.35).setPosition(3.35, 0, 1.25);
  return () => [
    put(box(1.65, 0.1, 0.92), '#bd8f6a', [0, 0.48, 0]),
    ...[[-0.68, -0.34], [0.68, -0.34], [-0.68, 0.34], [0.68, 0.34]].map(([x, z]) => put(box(0.1, 0.48, 0.1), '#583621', [x, 0.24, z])),
  ].map((g) => g.applyMatrix4(turn));
})();
const firewood = () => [0, 0.16, 0.32].flatMap((y) => [-0.28, 0, 0.28].map((z) => put(tube(0.08, 0.08, 0.45, 8), '#8a5a38', [2.42, 0.34 + y, 0.2 + z], SIDEWAYS)));

// ---------- props for the bakery and the stable ----------
const bakerySign = () => [
  put(tube(0.05, 0.05, 1.5, 8), '#583621', [2.55, 0.75, 2.45]),
  put(box(1.0, 0.62, 0.08), '#8a4b2a', [2.55, 1.55, 2.45]),
  put(new THREE.SphereGeometry(0.24, 12, 8), '#e0a052', [2.55, 1.53, 2.52], [0, 0, 0], [1.4, 0.75, 0.4]), // a loaf on the sign
  ...[-0.17, 0, 0.17].map((x) => put(box(0.03, 0.2, 0.03), '#8f5a24', [2.55 + x, 1.56, 2.62], [0, 0, -0.5])),
];
const stableYard = () => [
  // hay bales
  put(tube(0.36, 0.36, 0.62, 16), '#ffd36b', [-2.3, 0.36, 2.5], SIDEWAYS),
  put(tube(0.36, 0.36, 0.62, 16), '#f3c354', [-1.62, 0.36, 2.55], SIDEWAYS),
  put(tube(0.36, 0.36, 0.62, 16), '#ffdb82', [-1.95, 0.95, 2.52], SIDEWAYS),
  // fence
  ...[1.75, 2.75, 3.75].map((x) => put(tube(0.055, 0.065, 0.85, 8), '#8a5a38', [x, 0.42, 2.6])),
  ...[0.32, 0.64].map((y) => put(tube(0.036, 0.036, 2.2, 8), '#a06b43', [2.75, y, 2.6], SIDEWAYS)),
  // feeding trough
  put(box(1.0, 0.1, 0.4), '#8a5a38', [2.75, 0.3, 2.1]),
  put(box(1.0, 0.24, 0.06), '#8a5a38', [2.75, 0.4, 2.3]),
  put(box(1.0, 0.24, 0.06), '#8a5a38', [2.75, 0.4, 1.9]),
  put(box(0.9, 0.08, 0.32), '#ffd36b', [2.75, 0.42, 2.1]),
];

const SantaVillage: React.FC<{ isExploded?: boolean }> = ({ isExploded = false }) => {
  const root = useRef<THREE.Group>(null);
  const scale = useRef(0); // grows in once loaded
  useFrame(() => {
    scale.current = THREE.MathUtils.lerp(scale.current, isExploded ? 0 : 1, 0.1);
    if (root.current) {
      root.current.scale.setScalar(Math.max(scale.current, 0.0001));
      root.current.visible = scale.current > 0.01;
    }
  });

  return (
    <group ref={root}>
      <Chalet id="workshop" width={4.6} wall={2.15} roof={1.75} timber="#d6a87f" door="#2b7a52" chimneySide={-1} extraWood={workbench()}>
        <Prop file="candy-cane-red" position={[-0.78, 0.3, 2.08]} scale={1.15} />
        <Prop file="candy-cane-green" position={[0.78, 0.3, 2.08]} scale={1.15} />
        <Prop file="nutcracker" position={[-1.95, 0.02, 2.35]} scale={1.1} turn={0.15} />
        <Prop file="nutcracker" position={[1.95, 0.02, 2.35]} scale={1.1} turn={-0.15} />
        <Gifts items={[
          ['#9e1c2b', [3.0, 0.53, 1.18], 1.2], ['#1d6e46', [3.62, 0.53, 1.35], 1.3],
          ['#8f2431', [-2.95, 0, 1.6], 1.5], ['#236647', [-3.3, 0, 1.0], 1.35], ['#2e5984', [-2.92, 0.36, 1.55], 1.15],
        ]} />
      </Chalet>
      <Chalet id="cabin" width={4.1} wall={2.02} roof={1.6} timber="#c08a62" door="#a3202f" chimneySide={1} extraWood={firewood()}>
        <Prop file="gingerbread-man" position={[2.25, 0.02, 2.05]} scale={1.12} turn={-0.4} />
        <Gifts items={[['#9e1c2b', [1.38, 0.3, 2.0], 1.3], ['#235789', [-1.6, 0, 2.3], 1.4]]} />
      </Chalet>
      {/* Two more buildings in the same style, designed for this tree */}
      <Chalet id="bakery" width={4.3} wall={2.05} roof={2.1} timber="#f0b48c" door="#d14f78" chimneySide={1} extraWood={bakerySign()}>
        <Prop file="candy-cane-red" position={[-1.18, 0.02, 2.75]} scale={1.7} />
        <Prop file="candy-cane-red" position={[1.18, 0.02, 2.75]} scale={1.7} turn={Math.PI} />
        <Prop file="gingerbread-man" position={[-1.95, 0.02, 2.4]} scale={1.5} turn={0.3} />
        <Prop file="gingerbread-man" position={[-2.7, 0.02, 2.0]} scale={1.15} turn={0.5} />
      </Chalet>
      <Chalet id="stable" width={5.2} wall={1.95} roof={1.45} timber="#9c6b48" door="#356b46" chimneySide={-1} extraWood={stableYard()}>
        <Prop file="candy-cane-green" position={[-1.0, 0.3, 2.0]} scale={1.1} />
        <Prop file="candy-cane-green" position={[1.0, 0.3, 2.0]} scale={1.1} />
      </Chalet>
      <VillageElves />
      <Train />
      <JackFrost />
      <LetterBox angle={-0.56} radius={TREE_CONFIG.RADIUS_BOTTOM + 6.4} />
    </group>
  );
};

export default SantaVillage;
