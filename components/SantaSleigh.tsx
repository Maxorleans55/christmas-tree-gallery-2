/*
 * Santa's sleigh, reindeer and flight, adapted from "Santa Is Coming" by Luca Del Puppo
 * (https://github.com/Puppo/santa-is-coming, MIT License). Credits: public/santa/CREDITS.md
 */
import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, ThreeEvent } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { TREE_CONFIG } from '../constants';
import type { SantaFlight } from '../hooks/useSantaFlight';
import { giftBox } from './VillageElves';

type V3 = [number, number, number];

const FLIGHT_SECONDS = 36;
const LOOPS = 3;
const SCALE = 1.6;
const GROUND_Y = -TREE_CONFIG.HEIGHT / 2 + 0.03;
const PAIR_LEADS = [2.05, 3.65, 5.25].map((d) => d * SCALE); // reindeer pairs ahead of the sleigh
const MAX_LEAD = PAIR_LEADS[2];
const SIDES = [-0.62, 0.62];
const TRACE_X = [-0.45, 0.45];
const TRAIL = 36;
const REINDEER_URL = '/santa/reindeer.glb';
const LANTERN_URL = '/santa/lantern/wooden_lantern_01.gltf';

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------- flight path: from the parking spot, spiral up around the tree and back again ----------
const START_ANGLE = 1.9; // right of the tree; 0 = toward the camera
const PARKED_RADIUS = TREE_CONFIG.RADIUS_BOTTOM + 10.3; // just outside the elves' path
const END = LOOPS * Math.PI * 2;
// [angle travelled, height above the ground]; stays high in front, above the characters and presents
const HEIGHTS: [number, number][] = [
  [0, 0], [0.65, 0], [1.45, 4.2], [END * 0.53, 12.5], [END * 0.63, 12.5], [END - 2.5, 5], [END - 0.1, 0], [END + 1, 0],
];
const heightAt = (a: number) => {
  for (let i = 1; i < HEIGHTS.length; i++) {
    const [a0, h0] = HEIGHTS[i - 1];
    const [a1, h1] = HEIGHTS[i];
    if (a <= a1) return h0 + (h1 - h0) * smoothstep(a0, a1, a);
  }
  return 0;
};

const createTrack = () => {
  const points: THREE.Vector3[] = [];
  // The path runs on by the length of the team, so the sleigh itself stops exactly where it started
  const last = END + MAX_LEAD / PARKED_RADIUS;
  for (let a = 0; a < last + 0.15; a += 0.15) {
    a = Math.min(a, last);
    const h = heightAt(a);
    const radius = THREE.MathUtils.lerp(PARKED_RADIUS, TREE_CONFIG.RADIUS_BOTTOM + 3.2, h / 12.5);
    const angle = START_ANGLE - a;
    points.push(new THREE.Vector3(Math.sin(angle) * radius, GROUND_Y + h, Math.cos(angle) * radius));
  }
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  curve.arcLengthDivisions = 1200;
  const length = curve.getLength();
  const travel = length - MAX_LEAD;
  const tangent = new THREE.Vector3();
  const look = new THREE.Vector3();
  const dummy = new THREE.Object3D();

  // Slow start and landing, steady in between
  const ease = (t: number) => {
    const up = 0.08, down = 0.9, rate = 2 / (1 + down - up);
    if (t < up) return (0.5 * rate / up) * t * t;
    if (t <= down) return 0.5 * rate * up + rate * (t - up);
    return 1 - (0.5 * rate / (1 - down)) * (1 - t) * (1 - t);
  };

  return {
    pointAt: (distance: number, out: THREE.Vector3) => curve.getPointAt(THREE.MathUtils.clamp(distance / length, 0, 1), out),
    distanceAt: (progress: number) => ease(progress) * travel,
    // Position and direction at a distance along the path; returns the height above the ground
    pose(distance: number, pos: THREE.Vector3, quat: THREE.Quaternion) {
      const u = THREE.MathUtils.clamp(distance / length, 0, 1);
      curve.getPointAt(u, pos);
      curve.getTangentAt(u, tangent);
      const height = pos.y - GROUND_Y;
      dummy.position.copy(pos);
      dummy.lookAt(look.copy(pos).add(tangent));
      dummy.rotateZ(Math.sin(u * Math.PI * 10) * 0.1 * smoothstep(0.1, 1.5, height)); // gentle sway
      quat.copy(dummy.quaternion);
      return height;
    },
  };
};

// ---------- small materials ----------
const Std = (props: any) => <meshStandardMaterial roughness={0.85} {...props} />;
const Brass = () => <meshStandardMaterial color="#dfb049" metalness={0.86} roughness={0.22} />;
const Lacquer = ({ color = '#851420' }: { color?: string }) => (
  <meshPhysicalMaterial color={color} roughness={0.28} metalness={0.1} clearcoat={0.75} clearcoatRoughness={0.18} />
);

const Gift: React.FC<{ position: V3; rotation?: V3; scale: number; color: string }> = ({ position, rotation, scale, color }) => {
  const geometry = useMemo(() => giftBox(color), [color]);
  return <mesh geometry={geometry} position={position} rotation={rotation} scale={scale * 1.45}><meshStandardMaterial vertexColors roughness={0.5} /></mesh>;
};

// ---------- Santa at the reins ----------
const Santa: React.FC = () => {
  const leftArm = useRef<THREE.Group>(null);
  const rightArm = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const coat = useMemo(
    () => new THREE.LatheGeometry([[0.36, 0], [0.34, 0.2], [0.31, 0.4], [0.24, 0.56], [0.11, 0.64]].map(([x, y]) => new THREE.Vector2(x, y)), 22),
    []
  );
  const reins = useMemo(
    () => [-1, 1].map((side) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.28, 0.94, 0.62), new THREE.Vector3(side * 0.26, 0.86, 1.06), new THREE.Vector3(side * 0.45, 0.56, 1.18),
    ]), 14, 0.014, 6, false)),
    []
  );

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    leftArm.current?.rotation.set(-0.98 + Math.sin(t * 7) * 0.08, 0, 0.16); // shakes the reins
    rightArm.current?.rotation.set(-0.32, 0, 2.28 + Math.sin(t * 9.5) * 0.34); // waves
    head.current?.rotation.set(-0.06, Math.sin(t * 2.4) * 0.24, 0);
  });

  const arm = (
    <>
      <mesh position={[0, -0.16, 0]}><capsuleGeometry args={[0.068, 0.18, 6, 10]} /><Std color="#b91c2c" /></mesh>
      <mesh position={[0, -0.3, 0]}><sphereGeometry args={[0.072, 10, 10]} /><Std color="#f5f8fd" /></mesh>
    </>
  );

  return (
    <>
      <group position={[0, 0.29, 0.36]} scale={1.06}>
        {[-0.13, 0.13].map((x) => (
          <group key={x} position={[x, 0.36, 0]} rotation={[-1.08, 0, 0]}>
            <mesh position={[0, -0.14, 0]}><capsuleGeometry args={[0.078, 0.16, 6, 10]} /><Std color="#b41c2c" /></mesh>
            <mesh position={[0, -0.28, 0.05]}><capsuleGeometry args={[0.082, 0.1, 6, 10]} /><Std color="#1f1713" roughness={0.48} /></mesh>
          </group>
        ))}
        <mesh geometry={coat} position={[0, 0.38, 0]}><Std color="#9e1726" /></mesh>
        <mesh position={[0, 0.4, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.34, 0.062, 12, 24]} /><Std color="#f5f8fd" /></mesh>
        <mesh position={[0, 0.68, 0.28]}><boxGeometry args={[0.09, 0.42, 0.06]} /><Std color="#f5f8fd" /></mesh>
        <mesh position={[0, 0.62, 0]}><cylinderGeometry args={[0.335, 0.335, 0.09, 20]} /><Std color="#1f1713" roughness={0.45} /></mesh>
        <mesh position={[0, 0.62, 0.33]}><boxGeometry args={[0.13, 0.12, 0.04]} /><Brass /></mesh>
        <group ref={leftArm} position={[-0.31, 0.84, 0]}>{arm}</group>
        <group ref={rightArm} position={[0.31, 0.84, 0]}>{arm}</group>

        <group ref={head} position={[0, 1.09, 0]}>
          <mesh><sphereGeometry args={[0.19, 16, 16]} /><Std color="#f4c5a4" roughness={0.72} /></mesh>
          <mesh position={[0, -0.11, 0.13]}><sphereGeometry args={[0.155, 14, 14]} /><Std color="#f7f9fe" /></mesh>
          <mesh position={[0, -0.22, 0.1]} scale={[0.8, 1.15, 0.65]}><sphereGeometry args={[0.12, 12, 12]} /><Std color="#f7f9fe" /></mesh>
          <mesh position={[0, 0.01, 0.2]}><sphereGeometry args={[0.036, 10, 10]} /><Std color="#e67e7e" /></mesh>
          {[-1, 1].map((s) => (
            <React.Fragment key={s}>
              <mesh position={[s * 0.055, -0.03, 0.19]} rotation={[0, 0, s * -0.25]} scale={[1.3, 0.7, 0.7]}><sphereGeometry args={[0.046, 10, 10]} /><Std color="#ffffff" /></mesh>
              <mesh position={[s * 0.062, 0.055, 0.165]}><sphereGeometry args={[0.022, 8, 8]} /><Std color="#1d222e" roughness={0.25} /></mesh>
              <mesh position={[s * 0.062, 0.055, 0.18]}><torusGeometry args={[0.035, 0.006, 6, 14]} /><Brass /></mesh>
            </React.Fragment>
          ))}
          <mesh position={[0, 0.11, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.175, 0.052, 8, 18]} /><Std color="#f7f9fe" /></mesh>
          <mesh position={[0, 0.27, -0.05]} rotation={[-0.28, 0, 0]}><coneGeometry args={[0.165, 0.36, 16]} /><Std color="#b91c2c" /></mesh>
          <mesh position={[0, 0.42, -0.14]}><sphereGeometry args={[0.052, 10, 10]} /><Std color="#f7f9fe" /></mesh>
        </group>
      </group>
      {reins.map((geometry, i) => <mesh key={i} geometry={geometry}><Std color="#4a2612" /></mesh>)}
    </>
  );
};

// ---------- sleigh ----------
const Sleigh: React.FC<{ manned: boolean }> = ({ manned }) => {
  const lantern = useGLTF(LANTERN_URL);
  const lanternModel = useMemo(() => lantern.scene.clone(true), [lantern]);
  const { panel, runner } = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-1.12, 0.28);
    s.bezierCurveTo(-1.26, 0.65, -1.22, 1.05, -0.96, 1.18);
    s.bezierCurveTo(-0.72, 1.24, -0.58, 0.85, -0.35, 0.72);
    s.lineTo(0.45, 0.68);
    s.bezierCurveTo(0.85, 0.66, 1.08, 0.96, 1.22, 0.92);
    s.bezierCurveTo(1.32, 0.88, 1.24, 0.42, 0.96, 0.28);
    s.closePath();
    const panel = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 2 });
    panel.rotateY(-Math.PI / 2); // the front of the sleigh faces +Z
    const runner = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(
      [[0.26, -1.25], [0.1, -0.95], [0.08, 0.85], [0.22, 1.28], [0.48, 1.48], [0.56, 1.24]].map(([y, z]) => new THREE.Vector3(0, y, z))
    ), 28, 0.036, 8, false);
    return { panel, runner };
  }, []);

  return (
    <>
      {[-0.6, 0.6].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <mesh geometry={runner}><Brass /></mesh>
          {[-0.68, 0.05, 0.72].map((z) => (
            <mesh key={z} position={[0, 0.22, z]}><cylinderGeometry args={[0.025, 0.025, 0.28, 8]} /><Brass /></mesh>
          ))}
        </group>
      ))}
      {[-0.68, 0.6].map((x) => <mesh key={x} geometry={panel} position={[x, 0.02, 0]}><Lacquer color="#961624" /></mesh>)}
      <mesh position={[0, 0.34, 0.02]}><boxGeometry args={[1.28, 0.1, 2.05]} /><Std color="#4e2919" /></mesh>
      <mesh position={[0, 0.74, -1.04]} rotation={[-0.24, 0, 0]}><boxGeometry args={[1.32, 0.84, 0.14]} /><Lacquer /></mesh>
      <mesh position={[0, 0.64, 1.08]} rotation={[0.38, 0, 0]}><boxGeometry args={[1.32, 0.56, 0.12]} /><Lacquer /></mesh>
      <mesh position={[0, 0.52, 0.28]}><boxGeometry args={[1.18, 0.22, 0.68]} /><Std color="#4f111a" /></mesh>

      {manned && <Santa />}

      {/* toy sack and gifts */}
      <mesh position={[0, 0.84, -0.52]} scale={[1.18, 0.96, 0.88]}><dodecahedronGeometry args={[0.48, 2]} /><Std color="#781b25" /></mesh>
      <Gift position={[-0.28, 0.54, -0.14]} rotation={[0.1, 0.4, 0]} scale={0.78} color="#1d6e46" />
      <Gift position={[0.26, 0.54, -0.22]} scale={0.8} color="#235789" />
      <Gift position={[0.02, 0.82, -0.24]} rotation={[0, -0.5, 0.12]} scale={0.72} color="#b52232" />

      {/* lantern on the bow */}
      <group position={[0.66, 0.88, 1.02]}>
        <primitive object={lanternModel} scale={0.85} position={[0, 0.132, 0]} />
        <mesh position={[0, 0.21, 0]}><sphereGeometry args={[0.04, 8, 8]} /><meshBasicMaterial color={[3.1, 2.0, 0.78] as any} toneMapped={false} /></mesh>
        <mesh position={[0, 0.21, 0]}><sphereGeometry args={[0.14, 8, 8]} /><meshBasicMaterial color="#ffb155" transparent opacity={0.16} depthWrite={false} /></mesh>
      </group>
    </>
  );
};

// ---------- reindeer ----------
const Reindeer: React.FC<{ x: number; airborne: React.MutableRefObject<boolean>; parked: boolean; phase: number; rudolph?: boolean }> = ({ x, airborne, parked, phase, rudolph }) => {
  const { scene, animations } = useGLTF(REINDEER_URL);
  const bob = useRef<THREE.Group>(null);
  const { model, mixer, idle, walk, gallop } = useMemo(() => {
    const model = cloneSkinned(scene);
    model.traverse((o) => { o.frustumCulled = false; }); // skinned bounds do not follow the animation
    const mixer = new THREE.AnimationMixer(model);
    const action = (name: string) => mixer.clipAction(THREE.AnimationClip.findByName(animations, `AnimalArmature|${name}`) ?? animations[0]);
    return { model, mixer, idle: action(phase % 1.4 < 0.7 ? 'Idle' : 'Idle_2'), walk: action('Walk'), gallop: action('Gallop') };
  }, [scene, animations, phase]);

  useEffect(() => {
    idle.play();
    walk.play();
    gallop.play();
    idle.time = phase * 0.6; // so they don't all move together
    walk.time = phase * 0.4;
    gallop.time = phase * 0.35;
    return () => { mixer.stopAllAction(); };
  }, [mixer, idle, walk, gallop, phase]);

  const blend = useRef(0);
  const rest = useRef(1);
  useFrame(({ clock }, delta) => {
    blend.current = THREE.MathUtils.damp(blend.current, airborne.current ? 1 : 0, 5, delta);
    rest.current = THREE.MathUtils.damp(rest.current, parked ? 1 : 0, 5, delta);
    idle.setEffectiveWeight(rest.current * (1 - blend.current));
    walk.setEffectiveWeight((1 - rest.current) * (1 - blend.current));
    gallop.setEffectiveWeight(blend.current);
    mixer.update(Math.min(delta, 0.1));
    if (bob.current) bob.current.position.y = Math.sin(clock.elapsedTime * 7 + phase) * 0.12 * blend.current;
  });

  return (
    <group position={[x, 0, 0]}>
      <group ref={bob}>
        <primitive object={model} scale={0.34} />
        <mesh position={[0, 0.74, 0.36]} rotation={[0.52, 0, 0]}><torusGeometry args={[0.16, 0.032, 10, 22]} /><Std color="#8f1824" roughness={0.5} /></mesh>
        <mesh position={[0, 0.62, 0.48]}><sphereGeometry args={[0.048, 12, 12]} /><Brass /></mesh>
        {rudolph && (
          <group position={[0, 1.13, 0.96]}>
            <mesh><sphereGeometry args={[0.072, 14, 14]} /><meshBasicMaterial color={[3.6, 0.35, 0.35] as any} toneMapped={false} /></mesh>
            <mesh><sphereGeometry args={[0.16, 10, 10]} /><meshBasicMaterial color="#ff3b3b" transparent opacity={0.22} depthWrite={false} /></mesh>
          </group>
        )}
      </group>
    </group>
  );
};

interface SantaSleighProps {
  flight: SantaFlight;   // idle: parked beside the tree; leaving: stopped early, slip back to the parking spot
  hidden: boolean;       // while the tree is exploded
  onLaunch: () => void;  // the visitor tapped the sleigh
  onLanded: () => void;  // the flight is complete
  onGone: () => void;    // back at the parking spot
}

const SantaSleigh: React.FC<SantaSleighProps> = ({ flight, hidden, onLaunch, onLanded, onGone }) => {
  const track = useMemo(createTrack, []);
  const sleigh = useRef<THREE.Group>(null);
  const pairs = useRef<(THREE.Group | null)[]>([]);
  const traces = useRef<(THREE.Mesh | null)[]>([]);
  const trail = useRef<THREE.InstancedMesh>(null);
  const airborne = [useRef(false), useRef(false), useRef(false)];
  const progress = useRef(0);
  const size = useRef(0.001);
  const tmp = useMemo(() => ({
    a: new THREE.Vector3(), b: new THREE.Vector3(), dir: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), dummy: new THREE.Object3D(),
  }), []);

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1);
    if (flight === 'flying') progress.current = Math.min(1, progress.current + delta / FLIGHT_SECONDS);
    else if (flight === 'idle') progress.current = 0;
    const shrinking = flight === 'leaving' || (flight === 'idle' && hidden);
    size.current = THREE.MathUtils.clamp(size.current + (shrinking ? -delta : delta) * 1.6, 0.001, 1);
    const scale = SCALE * smoothstep(0, 1, size.current);
    const distance = track.distanceAt(progress.current);

    if (sleigh.current) {
      track.pose(distance, sleigh.current.position, sleigh.current.quaternion);
      sleigh.current.scale.setScalar(Math.max(scale, 0.001));
      sleigh.current.updateMatrix();
    }
    PAIR_LEADS.forEach((lead, i) => {
      const pair = pairs.current[i];
      if (!pair) return;
      airborne[i].current = track.pose(distance + lead, pair.position, pair.quaternion) > 0.3;
      pair.scale.setScalar(Math.max(scale, 0.001));
      pair.updateMatrix();
    });

    // Leather traces from the sleigh through each pair
    TRACE_X.forEach((x, side) => {
      for (let i = 0; i < 3; i++) {
        const mesh = traces.current[side * 3 + i];
        const from = i === 0 ? sleigh.current : pairs.current[i - 1];
        const to = pairs.current[i];
        if (!mesh || !from || !to) continue;
        tmp.a.set(x, i === 0 ? 0.56 : 0.7, i === 0 ? 1.18 : 0.3).applyMatrix4(from.matrix);
        tmp.b.set(x, 0.7, 0.3).applyMatrix4(to.matrix);
        tmp.dir.subVectors(tmp.b, tmp.a);
        const length = tmp.dir.length();
        mesh.position.copy(tmp.a).addScaledVector(tmp.dir, 0.5);
        mesh.quaternion.setFromUnitVectors(tmp.up, tmp.dir.normalize());
        mesh.scale.set(scale, length, scale);
      }
    });

    // Golden stardust behind the sleigh
    if (trail.current && sleigh.current) {
      const t = clock.elapsedTime;
      const fade = smoothstep(0.1, 1, sleigh.current.position.y - GROUND_Y) * smoothstep(0, 1, size.current);
      for (let i = 0; i < TRAIL; i++) {
        const lag = (t * 0.7 + i / TRAIL) % 1;
        track.pointAt(distance - SCALE - lag * 13, tmp.a);
        const spread = 0.35 + lag * 0.7;
        tmp.dummy.position.set(
          tmp.a.x + Math.sin(i * 3.1 + t * 4) * spread,
          tmp.a.y + 0.6 + Math.cos(i * 2.4) * spread,
          tmp.a.z + Math.cos(i * 1.9 + t * 4) * spread
        );
        tmp.dummy.scale.setScalar(Math.max(0.0001, (1 - lag) * 0.16 * fade));
        tmp.dummy.updateMatrix();
        trail.current.setMatrixAt(i, tmp.dummy.matrix);
      }
      trail.current.instanceMatrix.needsUpdate = true;
    }

    if (flight === 'flying' && progress.current >= 1) {
      // The end of the path is the parking spot, so nothing visibly changes here
      progress.current = 0;
      onLanded();
      onGone();
    } else if (flight === 'leaving' && size.current <= 0.001) {
      progress.current = 0;
      onGone();
    }
  });

  const parked = flight === 'idle';
  const onTap = (e: ThreeEvent<MouseEvent>) => {
    if (!parked || hidden || e.delta > 5) return;
    e.stopPropagation();
    document.body.style.cursor = 'auto';
    onLaunch();
  };

  return (
    <group
      onClick={onTap}
      onPointerOver={() => { if (parked && !hidden) document.body.style.cursor = 'pointer'; }}
      onPointerOut={() => { document.body.style.cursor = 'auto'; }}
    >
      <group ref={sleigh} scale={0.001}><Sleigh manned={!parked} /></group>
      {PAIR_LEADS.map((lead, i) => (
        <group key={lead} ref={(el) => { pairs.current[i] = el; }} scale={0.001}>
          {SIDES.map((x, side) => (
            <Reindeer key={x} x={x} airborne={airborne[i]} parked={parked} phase={(i * 2 + side) * 0.7} rudolph={i === 2 && side === 1} />
          ))}
        </group>
      ))}
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <mesh key={i} ref={(el) => { traces.current[i] = el; }} scale={0.001}>
          <cylinderGeometry args={[0.016, 0.016, 1, 6]} />
          <Std color="#4a2612" />
        </mesh>
      ))}
      <instancedMesh ref={trail} args={[undefined, undefined, TRAIL]} frustumCulled={false} raycast={() => null}>
        <octahedronGeometry args={[1, 0]} />
        <meshBasicMaterial color={[2.8, 2.2, 0.8] as any} toneMapped={false} />
      </instancedMesh>
    </group>
  );
};

export default SantaSleigh;
