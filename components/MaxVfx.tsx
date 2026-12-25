/*
 * What the cold night does around Max: his breath shows when he speaks, he kicks up powder as he walks,
 * throws snowballs at what he sets off, disappears into a flurry, and pulls a party popper when he cheers.
 * The particles are run by three.quarks (github.com/Alchemist0823/three.quarks, MIT). Loaded after Max,
 * so they never delay the tree.
 */
import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import {
  ApplyForce, BatchedRenderer, Behavior, Bezier, ColorGenerator, ColorOverLife, ConeEmitter, ConstantColor, ConstantValue, EulerGenerator,
  EmitterShape, IntervalValue, LimitSpeedOverLife, Noise, ParticleSystem, PiecewiseBezier, RandomQuatGenerator, RenderMode,
  Rotation3DOverLife, RotationOverLife, SizeOverLife, SphereEmitter,
} from 'three.quarks';
import { maxBus } from '../maxBus';
import { playParty, playSnow } from '../utils/sounds';

/** What Max tells his surroundings about himself, each frame. */
export interface MaxPlace {
  feet: THREE.Vector3;
  hand: THREE.Vector3;
  head: THREE.Vector3;
  mouth: THREE.Vector3;
  facing: THREE.Vector3;
  soles: [THREE.Vector3, THREE.Vector3];
  target: THREE.Vector3 | null; // what he is showing
  walking: boolean;
  whirling: boolean;            // he is vanishing or appearing
  shown: boolean;
  throwing: number;             // seconds since he began to throw, or -1
}

const PHONE = typeof window !== 'undefined' && window.innerWidth < 768;
const CALM = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const MANY = PHONE ? 0.5 : 1;
const GRAVITY = 21;           // Max is about 3.9 units tall, so a metre is 2.2 units
export const RELEASE = 0.24;  // seconds from the start of a throw until the ball leaves his hand

const between = (a: number, b: number) => new IntervalValue(a, b);
const curve = (a: number, b: number, c: number, d: number) => new PiecewiseBezier([[new Bezier(a, b, c, d), 0]]);
const SNOW = new THREE.Vector4(1.02, 1.09, 1.18, 1); // white, by moonlight

/** Shows for most of its life, then thins out. `soft` also lets it build up, as mist does. */
const fade = (color: THREE.Vector4, alpha: number, soft: boolean): Behavior => new ColorOverLife({
  type: 'function',
  genColor: (out: THREE.Vector4, age: number) => {
    const t = Math.min(1, Math.max(0, age));
    const shape = soft ? Math.min(1, t / 0.18) * Math.pow(1 - t, 1.4) : Math.min(1, (1 - t) / 0.35);
    return out.set(color.x, color.y, color.z, alpha * shape);
  },
  toJSON: () => ({ type: 'ConstantColor', color: { r: 1, g: 1, b: 1, a: 1 } }), clone() { return this; },
} as never);

/** Carries the snow round him, wherever he was when it began. */
const swirl = (place: React.MutableRefObject<MaxPlace>, slow: number, fast: number): Behavior => ({
  type: 'swirl',
  initialize: (particle: any) => {
    particle.middle = { x: place.current.feet.x, z: place.current.feet.z };
    particle.spin = slow + Math.random() * (fast - slow);
  },
  update: (particle: any, delta: number) => {
    const { position, middle } = particle, turn = particle.spin * delta, c = Math.cos(turn), s = Math.sin(turn);
    const x = position.x - middle.x, z = position.z - middle.z;
    position.x = middle.x + x * c + z * s;
    position.z = middle.z + z * c - x * s;
  },
  frameUpdate: () => {}, reset: () => {}, toJSON: () => ({ type: 'swirl' }), clone() { return this; },
}) as Behavior;

const MaxVfx: React.FC<{ place: React.MutableRefObject<MaxPlace> }> = ({ place }) => {
  const world = useMemo(() => {
    const load = new THREE.TextureLoader();
    const texture = (url: string) => { const t = load.load(url); t.colorSpace = THREE.SRGBColorSpace; return t; };
    const puffs = new THREE.MeshBasicMaterial({ map: texture('/max/snow-puff.webp'), transparent: true, depthWrite: false });
    const flecks = new THREE.MeshBasicMaterial({ map: texture('/max/snow-fleck.webp'), transparent: true, depthWrite: false });
    const foil = (color: string) => new THREE.MeshStandardMaterial({ emissive: color, emissiveIntensity: 1, roughness: 0.3, metalness: 0.2, side: THREE.DoubleSide });
    const foils = { gold: foil('#b06a10'), red: foil('#a00a14') };
    const batches = new BatchedRenderer();
    const emitters = new THREE.Group();

    const make = (options: {
      shape: EmitterShape; life: [number, number]; speed: [number, number]; size: [number, number]; behaviors: Behavior[];
      look: 'puff' | 'fleck' | 'gold' | 'red'; color?: ColorGenerator;
    }) => {
      const isFoil = options.look === 'gold' || options.look === 'red';
      const system = new ParticleSystem({
        duration: 1000, looping: true, worldSpace: true,
        shape: options.shape, startLife: between(...options.life), startSpeed: between(...options.speed), startSize: between(...options.size),
        startRotation: isFoil ? new RandomQuatGenerator() : between(0, Math.PI * 2),
        startColor: options.color ?? new ConstantColor(SNOW),
        emissionOverTime: new ConstantValue(0), behaviors: options.behaviors,
        material: options.look === 'puff' ? puffs : options.look === 'fleck' ? flecks : foils[options.look],
        renderMode: isFoil ? RenderMode.Mesh : RenderMode.BillBoard,
        ...(isFoil ? { instancingGeometry: new THREE.PlaneGeometry(1, 0.6) } : { startTileIndex: between(0, 3.99), uTileCount: 2, vTileCount: 2 }),
        renderOrder: 3,
      });
      emitters.add(system.emitter);
      batches.addSystem(system);
      return system;
    };
    const fall = (share: number) => new ApplyForce(new THREE.Vector3(0, -1, 0), new ConstantValue(GRAVITY * share));
    const drag = (limit: number, amount: number) => new LimitSpeedOverLife(curve(limit, limit * 0.6, limit * 0.4, limit * 0.3), amount);
    const grow = (from: number, to: number) => new SizeOverLife(curve(from, from + (to - from) * 0.6, to * 0.95, to));
    const cone = (angle: number, radius: number) => new ConeEmitter({ angle, radius, thickness: 1, arc: Math.PI * 2 });
    const ball = (radius: number) => new SphereEmitter({ radius, thickness: 1, arc: Math.PI * 2 });

    const confetti = (look: 'gold' | 'red', color: THREE.Vector4) => make({
      look, shape: cone(0.42, 0.08), life: [2.8, 4.4], speed: [9, 17], size: [0.13, 0.22], color: new ConstantColor(color),
      behaviors: [
        fall(0.26), drag(1.9, 0.085), new Noise(new ConstantValue(0.5), new ConstantValue(0.6)), new SizeOverLife(curve(1, 1, 1, 0)),
        new Rotation3DOverLife(new EulerGenerator(between(-7, 7), between(-7, 7), between(-4, 4))),
      ],
    });

    return {
      batches, emitters,
      materials: [puffs, flecks, foils.gold, foils.red],
      breath: make({
        look: 'puff', shape: cone(0.22, 0.02), life: [0.9, 1.5], speed: [0.7, 1.2], size: [0.26, 0.4],
        behaviors: [fade(SNOW, 0.4, true), grow(0.6, 3.4), drag(0.35, 0.09), new ApplyForce(new THREE.Vector3(0.25, 1, 0), new ConstantValue(0.35)), new RotationOverLife(between(-0.4, 0.4))],
      }),
      dust: make({ // powder that hangs in the air
        look: 'puff', shape: cone(1.1, 0.12), life: [0.6, 1.1], speed: [0.5, 1.5], size: [0.5, 0.95],
        behaviors: [fade(SNOW, 0.95, true), grow(0.7, 2.5), drag(0.5, 0.1), new RotationOverLife(between(-0.7, 0.7))],
      }),
      grains: make({ // and the heavier bits, which fall
        look: 'fleck', shape: cone(0.95, 0.1), life: [0.5, 1.0], speed: [1.6, 4.6], size: [0.07, 0.2],
        behaviors: [fade(SNOW, 0.95, false), fall(0.8), new RotationOverLife(between(-5, 5))],
      }),
      flurry: make({
        look: 'puff', shape: ball(0.95), life: [0.7, 1.3], speed: [0.1, 0.7], size: [0.9, 1.7],
        behaviors: [fade(SNOW, 0.95, true), grow(0.7, 1.7), swirl(place, 1.6, 3.4), new RotationOverLife(between(-1.2, 1.2))],
      }),
      flakes: make({
        look: 'fleck', shape: ball(1.2), life: [0.9, 1.9], speed: [0.3, 1.6], size: [0.07, 0.18],
        behaviors: [fade(SNOW, 0.95, false), swirl(place, 2, 4.6), fall(0.05), new Noise(new ConstantValue(0.6), new ConstantValue(0.5))],
      }),
      gold: confetti('gold', new THREE.Vector4(1, 0.66, 0.16, 1)),
      red: confetti('red', new THREE.Vector4(0.95, 0.06, 0.1, 1)),
    };
  }, []);

  const ball = useMemo(() => {
    const geometry = new THREE.IcosahedronGeometry(0.21, 3);
    const p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) { // packed by hand, so not quite round
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 1 + 0.07 * Math.sin(x * 38 + y * 21) * Math.cos(z * 33 - y * 17);
      p.setXYZ(i, x * k, y * k, z * k);
    }
    geometry.computeVertexNormals();
    return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: '#eef4ff', emissive: '#7f93b8', emissiveIntensity: 0.8, roughness: 1 }));
  }, []);

  const state = useMemo(() => ({
    flight: -1, length: 0.5, from: new THREE.Vector3(), to: new THREE.Vector3(), speed: new THREE.Vector3(),
    breath: 0, shedding: 0, sole: [1, 1], falling: [false, false], tmp: new THREE.Vector3(), way: new THREE.Quaternion(),
  }), []);

  /** Lets `count` particles go from `at`, along `way`. */
  const puff = (system: ParticleSystem, count: number, at: THREE.Vector3, way?: THREE.Vector3) => {
    const emitter = system.emitter as unknown as THREE.Object3D;
    emitter.position.copy(at);
    if (way) emitter.quaternion.setFromUnitVectors(FORWARD, state.tmp.copy(way).normalize());
    emitter.updateMatrixWorld(true);
    const inner = system as unknown as { spawn: (n: number, s: unknown, m: THREE.Matrix4) => void; emissionState: unknown; normalMatrix: THREE.Matrix3 };
    inner.normalMatrix.getNormalMatrix(emitter.matrixWorld); // which way is forward now
    inner.spawn(Math.max(1, Math.round(count * MANY)), inner.emissionState, emitter.matrixWorld);
  };

  useEffect(() => {
    maxBus.magic = (what) => {
      const spot = place.current;
      if (CALM || !spot.shown) return;
      if (what === 'throw' && spot.target) spot.throwing = 0;
      if (what === 'party') {
        for (const side of [-1, 1]) {
          const at = spot.feet.clone().add(new THREE.Vector3(spot.facing.z * side * 0.9, 2.4, -spot.facing.x * side * 0.9));
          const way = new THREE.Vector3(spot.facing.z * side * 0.35, 1, -spot.facing.x * side * 0.35);
          puff(world.gold, 26, at, way);
          puff(world.red, 22, at, way);
        }
        playParty();
      }
      if (what === 'shake') { // the snow on his hat comes down
        const top = spot.head.clone().add(new THREE.Vector3(0, 0.5, 0));
        puff(world.grains, 40, top, UP);
        puff(world.dust, 8, top, UP);
        playSnow();
      }
    };
    return () => {
      maxBus.magic = () => {};
      place.current.throwing = -1;
      world.materials.forEach((m) => { (m as THREE.MeshBasicMaterial).map?.dispose(); m.dispose(); });
      ball.geometry.dispose();
      (ball.material as THREE.Material).dispose();
    };
  }, [world, ball]); // eslint-disable-line react-hooks/exhaustive-deps

  useFrame((_, frame) => {
    const delta = Math.min(frame, 0.05), spot = place.current;

    // ---- breath, with the loud parts of his words ----
    state.breath -= delta;
    if (!CALM && spot.shown && !spot.walking && maxBus.talking && state.breath <= 0 && (maxBus.voice < 0 || maxBus.voice > 0.3)) {
      state.breath = maxBus.voice < 0 ? 0.35 : 0.11;
      puff(world.breath, 1 / MANY, spot.mouth, state.speed.copy(spot.facing).setY(-0.12));
    }

    // ---- powder at each step ----
    spot.soles.forEach((sole, i) => {
      const dropping = sole.y < state.sole[i] - 0.002;
      if (!CALM && spot.walking && state.falling[i] && !dropping) {
        puff(world.dust, 3, state.speed.set(sole.x, spot.feet.y + 0.05, sole.z), UP);
        puff(world.grains, 5, state.speed.set(sole.x, spot.feet.y + 0.05, sole.z), UP);
      }
      state.falling[i] = dropping;
      state.sole[i] = sole.y;
    });

    // ---- the flurry he goes into and comes out of ----
    if (spot.whirling && !CALM) {
      state.shedding += delta;
      while (state.shedding > 0) {
        state.shedding -= 0.03;
        const at = state.speed.set(spot.feet.x, spot.feet.y + 0.4 + Math.random() * 3.4, spot.feet.z);
        puff(world.flurry, 2, at);
        puff(world.flakes, 5, at);
      }
    }

    // ---- a snowball ----
    if (spot.throwing >= 0) {
      spot.throwing += delta;
      ball.visible = true;
      ball.position.copy(spot.hand);
      if (spot.throwing >= RELEASE && spot.target) {
        state.from.copy(spot.hand);
        state.to.copy(spot.target);
        state.length = THREE.MathUtils.clamp(state.from.distanceTo(state.to) / 19, 0.32, 0.75);
        state.flight = 0;
        spot.throwing = -1;
        puff(world.grains, 5, spot.hand, UP);
      }
    } else if (state.flight >= 0) {
      state.flight += delta;
      const t = Math.min(state.flight, state.length), T = state.length;
      ball.position.lerpVectors(state.from, state.to, t / T);
      ball.position.y += 0.5 * GRAVITY * t * (T - t); // thrown just hard enough to get there
      ball.rotation.set(t * 11, t * 7, 0);
      if (Math.random() < 0.5) puff(world.grains, 1 / MANY, ball.position, DOWN);
      if (state.flight >= state.length) {
        state.flight = -1;
        const back = state.speed.subVectors(state.from, state.to).setY(0).normalize().multiplyScalar(0.7).setY(0.8);
        puff(world.dust, 20, state.to, back);
        puff(world.grains, 55, state.to, back);
        playSnow();
      }
    } else ball.visible = false;

    world.batches.update(delta);
  });

  return (
    <>
      <primitive object={world.emitters} />
      <primitive object={world.batches} />
      <primitive object={ball} />
    </>
  );
};

const FORWARD = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);

export default MaxVfx;
