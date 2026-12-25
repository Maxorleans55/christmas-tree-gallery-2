/*
 * The elves of Santa's Village, adapted from "Santa Is Coming" by Luca Del Puppo
 * (https://github.com/Puppo/santa-is-coming, MIT License). Credits: public/santa/CREDITS.md
 */
import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, ThreeEvent } from '@react-three/fiber';
import { playMagicChime } from '../utils/sounds';
import { merge, put } from './Characters';
import { Building, doorway, fromBuilding, facing, VILLAGE_SCALE, wayOut } from './villagePlan';
import { useCue } from '../hooks/useCue';

type Activity = 'carry' | 'walk' | 'tinker';

const WALK_SPEED = 2.4; // units per second
const SKIN = '#f4c5a4';
const FUR = '#f5f7fc';
const GOLD = '#f5c451';

const ball = (r: number, seg = 12) => new THREE.SphereGeometry(r, seg, Math.max(6, seg - 2));
const pill = (r: number, length: number) => new THREE.CapsuleGeometry(r, length, 4, 10);
const ring = (r: number, tube: number) => new THREE.TorusGeometry(r, tube, 8, 18);
const FLAT: [number, number, number] = [Math.PI / 2, 0, 0];

// Each moving part is one merged mesh, so an elf costs only a handful of draw calls
const elfParts = (tunic: string, hat: string) => ({
  body: merge([
    put(new THREE.LatheGeometry([[0.22, 0], [0.19, 0.14], [0.155, 0.28], [0.13, 0.44], [0.06, 0.48]].map(([x, y]) => new THREE.Vector2(x, y)), 18), tunic, [0, 0.25, 0]),
    put(new THREE.CylinderGeometry(0.165, 0.175, 0.06, 16), '#2a1911', [0, 0.39, 0]),
    put(new THREE.BoxGeometry(0.08, 0.075, 0.025), GOLD, [0, 0.39, 0.175]),
    put(ring(0.12, 0.045), FUR, [0, 0.68, 0], FLAT),
  ]),
  leg: merge([
    put(pill(0.048, 0.12), '#b92735', [0, -0.12, 0]),
    put(pill(0.056, 0.08), '#3c2214', [0, -0.24, 0.04]),
  ]),
  arm: merge([
    put(pill(0.042, 0.14), tunic, [0, -0.12, 0]),
    put(ball(0.045, 10), SKIN, [0, -0.22, 0]),
  ]),
  head: merge([
    put(ball(0.155, 16), SKIN),
    ...[-1, 1].flatMap((s) => [
      put(new THREE.ConeGeometry(0.042, 0.11, 8), SKIN, [s * 0.16, 0.01, -0.01], [0, 0, s * -0.95]), // pointy ears
      put(ball(0.022, 8), '#1d222e', [s * 0.055, 0.03, 0.135]),
      put(ball(0.026, 8), '#e67e85', [s * 0.08, -0.025, 0.122]), // rosy cheeks
    ]),
    put(ball(0.026, 8), '#ebaa8c', [0, 0.005, 0.158]),
    put(ring(0.14, 0.042), FUR, [0, 0.1, 0], FLAT),
    put(new THREE.ConeGeometry(0.135, 0.34, 14), hat, [0, 0.25, -0.03], [-0.2, 0, 0]),
    put(ball(0.038, 10), GOLD, [0, 0.41, -0.07]), // bell
  ]),
});

export const giftBox = (color: string) => {
  const w = 0.29, h = 0.22, ribbon = '#f2c45a';
  return merge([
    put(new THREE.BoxGeometry(w, h, w), color, [0, h / 2, 0]),
    put(new THREE.BoxGeometry(w * 1.06, h * 1.03, w * 0.16), ribbon, [0, h / 2, 0]),
    put(new THREE.BoxGeometry(w * 0.16, h * 1.03, w * 1.06), ribbon, [0, h / 2, 0]),
    ...[0, 1, 2, 3].map((i) => {
      const a = (i * Math.PI) / 2;
      return put(new THREE.TorusGeometry(w * 0.13, w * 0.032, 6, 12), ribbon, [Math.cos(a) * w * 0.14, h + 0.03, Math.sin(a) * w * 0.14], [0.35, a, 0]);
    }),
  ]);
};

const Paint = () => <meshStandardMaterial vertexColors roughness={0.8} />;

interface ElfProps { tunic: string; hat: string; doing: React.MutableRefObject<Activity>; phase: number; gift?: string; }

const Elf: React.FC<ElfProps> = ({ tunic, hat, doing, phase, gift }) => {
  const parts = useMemo(() => elfParts(tunic, hat), [tunic, hat]);
  const box = useMemo(() => (gift ? giftBox(gift) : null), [gift]);
  const body = useRef<THREE.Group>(null);
  const head = useRef<THREE.Mesh>(null);
  const leftArm = useRef<THREE.Mesh>(null);
  const rightArm = useRef<THREE.Mesh>(null);
  const leftLeg = useRef<THREE.Mesh>(null);
  const rightLeg = useRef<THREE.Mesh>(null);
  const box3d = useRef<THREE.Mesh>(null);
  const joy = useRef(0); // counts down while the elf jumps and spins after a tap

  useFrame(({ clock }, delta) => {
    if (!body.current || !head.current || !leftArm.current || !rightArm.current || !leftLeg.current || !rightLeg.current) return;
    const t = clock.elapsedTime + phase;
    joy.current = Math.max(0, joy.current - Math.min(delta, 0.1) * 2.2);
    const jump = Math.sin(joy.current * Math.PI) * 0.45;
    const spin = joy.current * Math.PI * 2;

    const activity = doing.current;
    if (box3d.current) box3d.current.visible = activity === 'carry';
    if (activity === 'tinker') {
      const tap = Math.sin(t * 9);
      body.current.position.y = jump;
      body.current.rotation.set(0, spin, 0);
      leftLeg.current.rotation.x = rightLeg.current.rotation.x = 0;
      rightArm.current.rotation.x = -0.75 + tap * 0.55;
      leftArm.current.rotation.x = -0.55;
      head.current.rotation.set(0.14 + Math.abs(tap) * 0.08, 0, 0);
      return;
    }
    const stride = Math.sin(t * 7.5);
    body.current.position.y = Math.abs(stride) * 0.05 + jump;
    body.current.rotation.set(0, spin, Math.cos(t * 7.5) * 0.04);
    leftLeg.current.rotation.x = stride * 0.58;
    rightLeg.current.rotation.x = -stride * 0.58;
    leftArm.current.rotation.x = activity === 'carry' ? -0.95 : -stride * 0.52;
    rightArm.current.rotation.x = activity === 'carry' ? -0.95 : stride * 0.52;
    head.current.rotation.set(0, Math.sin(t * 1.8) * 0.14, 0);
  });

  const onTap = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 5) return; // the visitor was turning the tree
    e.stopPropagation();
    joy.current = 1;
    playMagicChime();
  };
  useCue('elves', () => {
    if (!gift) joy.current = 1; // the two at their benches, beside Max
    if (!gift && phase === 0) playMagicChime();
  });

  return (
    <group
      ref={body}
      onClick={onTap}
      onPointerOver={() => { document.body.style.cursor = 'pointer'; }}
      onPointerOut={() => { document.body.style.cursor = 'auto'; }}
    >
      <mesh geometry={parts.body}><Paint /></mesh>
      <mesh ref={head} geometry={parts.head} position={[0, 0.82, 0]}><Paint /></mesh>
      <mesh ref={leftArm} geometry={parts.arm} position={[-0.17, 0.62, 0]}><Paint /></mesh>
      <mesh ref={rightArm} geometry={parts.arm} position={[0.17, 0.62, 0]}><Paint /></mesh>
      <mesh ref={leftLeg} geometry={parts.leg} position={[-0.085, 0.28, 0]}><Paint /></mesh>
      <mesh ref={rightLeg} geometry={parts.leg} position={[0.085, 0.28, 0]}><Paint /></mesh>
      {box && <mesh ref={box3d} geometry={box} position={[0, 0.42, 0.25]}><Paint /></mesh>}
    </group>
  );
};

// ---------- the working day: out of one door with a gift, in at the next, and back for more ----------
interface Job {
  tunic: string; hat: string; gift: string;
  from: Building;
  to: Building | 'sleigh';
  lane: number;               // keeps elves who share a path from bumping into each other
  via?: [number, number][];   // x, z on the way
  offset: number;             // where in its round the elf starts, 0 to 1
}

const JOBS: Job[] = [
  { tunic: '#1f7a4c', hat: '#c92c3c', gift: '#9e1c2b', from: 'workshop', to: 'cabin', lane: 0.35, via: [[-8, -14.4], [0, -16.4], [8, -14.4]], offset: 0.05 },
  { tunic: '#b92735', hat: '#1f7a4c', gift: '#1d6e46', from: 'cabin', to: 'workshop', lane: -0.35, via: [[8.6, -15.6], [0, -17.8], [-8.6, -15.6]], offset: 0.3 },
  { tunic: '#1b6d6d', hat: '#d49a2a', gift: '#235789', from: 'bakery', to: 'workshop', lane: 0.3, offset: 0.1 },
  { tunic: '#7a2548', hat: '#1f7a4c', gift: '#8f2431', from: 'workshop', to: 'bakery', lane: -0.5, offset: 0.45 },
  { tunic: '#1f7a4c', hat: '#d49a2a', gift: '#7a2548', from: 'stable', to: 'sleigh', lane: 0, offset: 0.2 },
  { tunic: '#b92735', hat: '#d49a2a', gift: '#235789', from: 'cabin', to: 'sleigh', lane: 0.5, offset: 0.7 },
];

const SLEIGH = new THREE.Vector3(15.42, 0, -5.27);
const LOADING_SPOT: Partial<Record<Building, [number, number]>> = { stable: [18.0, -5.0], cabin: [16.3, -9.2] };
const INSIDE_SECONDS = 2.5;
const LOADING_SECONDS = 3;

const Worker: React.FC<Job & { phase: number }> = ({ tunic, hat, gift, from, to, lane, via = [], offset, phase }) => {
  const root = useRef<THREE.Group>(null);
  const doing = useRef<Activity>('carry');
  const route = useMemo(() => {
    const start = wayOut(from, lane);
    const ground = start[start.length - 1].y;
    const middle = via.map(([x, z]) => new THREE.Vector3(x, ground, z));
    const spot = LOADING_SPOT[from] ?? [0, 0];
    const end = to === 'sleigh' ? [new THREE.Vector3(spot[0], ground, spot[1])] : wayOut(to, lane).reverse();
    const curve = new THREE.CatmullRomCurve3([...start, ...middle, ...end], false, 'centripetal');
    const length = curve.getLength();
    const walk = length / WALK_SPEED;
    const stay = to === 'sleigh' ? LOADING_SECONDS : INSIDE_SECONDS;
    return { curve, length, walk, stay, round: walk * 2 + stay + INSIDE_SECONDS };
  }, []);
  const tmp = useMemo(() => ({ dir: new THREE.Vector3(), turn: new THREE.Quaternion(), up: new THREE.Vector3(0, 1, 0) }), []);

  useFrame(({ clock }, delta) => {
    const elf = root.current;
    if (!elf) return;
    const now = clock.elapsedTime;
    const t = (now + offset * route.round) % route.round;
    const { walk, stay } = route;

    // out with a gift, a stop at the far end, back with empty hands, a moment inside
    let along: number;
    let backwards = false;
    let inside = false;
    if (t < walk) {
      along = t / walk;
      doing.current = 'carry';
    } else if (t < walk + stay) {
      along = 1;
      inside = to !== 'sleigh';
      doing.current = 'tinker';
    } else if (t < walk * 2 + stay) {
      along = 1 - (t - walk - stay) / walk;
      backwards = true;
      doing.current = 'walk';
    } else {
      along = 0;
      inside = true;
    }
    elf.visible = !inside;
    route.curve.getPointAt(along, elf.position);

    // hold the door open just before going through and until clear of it
    const walked = along * route.length;
    if (!inside && walked < 3) doorway[from] = now;
    if (!inside && to !== 'sleigh' && route.length - walked < 3) doorway[to] = now;
    if (inside && along === 0 && route.round - t < 0.5) doorway[from] = now;
    if (inside && along === 1 && to !== 'sleigh' && walk + stay - t < 0.5) doorway[to] = now;

    if (along === 1 && to === 'sleigh') tmp.dir.subVectors(SLEIGH, elf.position);
    else {
      route.curve.getTangentAt(along, tmp.dir);
      if (backwards) tmp.dir.negate();
    }
    tmp.turn.setFromAxisAngle(tmp.up, Math.atan2(tmp.dir.x, tmp.dir.z));
    if (inside) elf.quaternion.copy(tmp.turn);
    else elf.quaternion.slerp(tmp.turn, 1 - Math.exp(-8 * Math.min(delta, 0.1)));
  });

  return (
    <group ref={root} scale={VILLAGE_SCALE}>
      <Elf tunic={tunic} hat={hat} gift={gift} doing={doing} phase={phase} />
    </group>
  );
};

// Two more stay at their posts: wrapping at the workbench and filling the feeding trough
const POSTS: { at: Building; x: number; z: number; turn: number; tunic: string; hat: string }[] = [
  { at: 'workshop', x: 3.1, z: 2.1, turn: Math.PI - 0.35, tunic: '#1b6d6d', hat: '#c92c3c' },
  { at: 'stable', x: 2.75, z: 1.45, turn: 0, tunic: '#7a2548', hat: '#d49a2a' },
];

const Tinkerer: React.FC<(typeof POSTS)[number] & { phase: number }> = ({ at, x, z, turn, tunic, hat, phase }) => {
  const doing = useRef<Activity>('tinker');
  const position = useMemo(() => fromBuilding(at, x, 0, z), []);
  return (
    <group position={position} rotation={[0, facing(at) + turn, 0]} scale={VILLAGE_SCALE}>
      <Elf tunic={tunic} hat={hat} doing={doing} phase={phase} />
    </group>
  );
};

const VillageElves: React.FC = () => (
  <>
    {JOBS.map((job, i) => <Worker key={i} {...job} phase={i * 1.4} />)}
    {POSTS.map((post, i) => <Tinkerer key={post.at} {...post} phase={i * 1.1} />)}
  </>
);

export default VillageElves;
