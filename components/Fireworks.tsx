import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { playBoom, playRocket } from '../utils/fireworkSounds';

/*
 * Fireworks over the village. A rocket now and then on its own, or a full show with sound from the
 * Fireworks button. Each firework is one draw call, animated on the graphics card.
 */
const PHONE = typeof window !== 'undefined' && window.innerWidth < 768;
const CALM = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const RISE = 1.0;         // seconds from the ground to the burst
const SHOW_SECONDS = 13;  // then the finale
const FINALE_SECONDS = 5;
const SHOW_GAP = CALM ? 1.6 : 0.75;
const FINALE_GAP = CALM ? 1.4 : 0.4; // never more than three bursts a second: faster flashing can trigger seizures
const POOL = PHONE ? 7 : 12;
const SPARKS = PHONE ? 80 : 130;
const TRAIL = PHONE ? 4 : 6;  // copies of each spark, each a little behind the last
const GROUND = -9;

const PALETTES = [
  ['#ff3b4e', '#ffd36b'], ['#35e08a', '#f4fff0'], ['#ffc83d', '#ff7a2a'], ['#4fb4ff', '#e6f6ff'],
  ['#c86bff', '#ff9ad5'], ['#ffffff', '#ff3b4e'], ['#35e0d0', '#ffd36b'],
];

type Shape = 'ball' | 'ring' | 'star';
const buildShape = (shape: Shape) => {
  const position: number[] = [];
  const seed: number[] = [];
  const lag: number[] = [];
  for (let i = 0; i < SPARKS; i++) {
    let x: number, y: number, z: number;
    if (shape === 'star') {
      // walk along the outline of a five-pointed star
      const at = (i / SPARKS) * 10;
      const corner = Math.floor(at), k = at - corner;
      const point = (n: number) => {
        const a = (n / 10) * Math.PI * 2, r = n % 2 ? 0.42 : 1;
        return [Math.sin(a) * r, Math.cos(a) * r];
      };
      const [ax, ay] = point(corner), [bx, by] = point(corner + 1);
      x = ax + (bx - ax) * k; y = ay + (by - ay) * k; z = (Math.random() - 0.5) * 0.06;
    } else if (shape === 'ring' && i % 5 < 3) {
      const a = (i / SPARKS) * Math.PI * 2;
      x = Math.cos(a) * 1.15; y = (Math.random() - 0.5) * 0.05; z = Math.sin(a) * 1.15;
    } else {
      const h = 1 - (2 * (i + 0.5)) / SPARKS, a = i * 2.39996, r = Math.sqrt(1 - h * h);
      const speed = shape === 'ring' ? 0.5 : 0.82 + Math.random() * 0.18;
      x = Math.cos(a) * r * speed; y = h * speed; z = Math.sin(a) * r * speed;
    }
    const s = Math.random();
    for (let j = 0; j < TRAIL; j++) {
      position.push(x, y, z);
      seed.push(s);
      lag.push(j / TRAIL);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  geometry.setAttribute('aLag', new THREE.Float32BufferAttribute(lag, 1));
  return geometry;
};

const vertexShader = /* glsl */ `
  attribute float aSeed;
  attribute float aLag;
  uniform float uAge, uLife, uRadius, uDroop, uCrackle, uPixels;
  uniform vec3 uFrom, uAt;
  varying float vAlpha;
  varying float vTime;
  void main() {
    vec3 p;
    float size;
    if (uAge < 0.0) {
      // on the way up: a quarter of the sparks form the rocket's tail
      float tail = min(aSeed * 4.0, 1.0);
      float k = clamp(1.0 + uAge / ${RISE.toFixed(1)} - tail * 0.2, 0.0, 1.0);
      p = mix(uFrom, uAt, 1.0 - (1.0 - k) * (1.0 - k));
      p.x += sin(aSeed * 900.0 + uAge * 20.0) * tail * 0.16;
      vAlpha = aLag > 0.0 || aSeed > 0.25 || k <= 0.0 ? 0.0 : 1.0 - tail;
      size = 0.42 - tail * 0.22;
      vTime = 0.6;
    } else {
      float t = uAge - aLag * 0.3;
      vec3 way = (modelMatrix * vec4(position, 0.0)).xyz;
      p = uAt + way * uRadius * (1.0 - exp(-2.3 * max(t, 0.0)));
      p.y -= uDroop * t * t;
      float fade = 1.0 - smoothstep(uLife * (0.4 + aSeed * 0.25), uLife * (0.8 + aSeed * 0.2), uAge);
      float twinkle = mix(1.0, step(0.45, fract(sin(floor(uAge * 14.0) + aSeed * 917.0) * 43.7)), uCrackle * smoothstep(0.7, 1.1, uAge));
      vAlpha = t < 0.0 ? 0.0 : fade * twinkle * (1.0 - aLag) * (1.0 - aLag * 0.4);
      size = 0.42 * (1.0 - aLag * 0.55);
      vTime = t;
    }
    vec4 view = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * view;
    gl_PointSize = vAlpha > 0.003 ? max(size * uPixels / -view.z, 1.5) : 0.0;
  }
`;
const fragmentShader = /* glsl */ `
  uniform vec3 uColor, uColor2;
  varying float vAlpha;
  varying float vTime;
  void main() {
    if (vAlpha < 0.003) discard;
    float glow = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
    vec3 color = mix(uColor, uColor2, smoothstep(0.7, 1.7, vTime));
    color = mix(vec3(1.0, 0.95, 0.85), color, smoothstep(0.0, 0.3, vTime));
    gl_FragColor = vec4(color * 2.2, glow * vAlpha);
    #include <colorspace_fragment>
  }
`;

interface Shell {
  points: THREE.Points;
  uniforms: Record<string, THREE.IUniform>;
  live: boolean;
  loud: boolean;
  size: number;
}

interface FireworksProps {
  show: boolean;      // the full show is on
  quiet: boolean;     // no rockets of their own accord just now
  onEnd: () => void;
}

const Fireworks: React.FC<FireworksProps> = ({ show, quiet, onEnd }) => {
  const { camera, gl, size } = useThree();
  const shapes = useMemo(() => ({ ball: buildShape('ball'), ring: buildShape('ring'), star: buildShape('star') }), []);
  const shells = useMemo<Shell[]>(() => Array.from({ length: POOL }, () => {
    const uniforms: Record<string, THREE.IUniform> = {
      uAge: { value: 0 }, uLife: { value: 2.6 }, uRadius: { value: 5 }, uDroop: { value: 0.5 }, uCrackle: { value: 0 }, uPixels: { value: 500 },
      uFrom: { value: new THREE.Vector3() }, uAt: { value: new THREE.Vector3() },
      uColor: { value: new THREE.Color() }, uColor2: { value: new THREE.Color() },
    };
    const material = new THREE.ShaderMaterial({
      uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    const points = new THREE.Points(shapes.ball, material);
    points.frustumCulled = false;
    points.visible = false;
    return { points, uniforms, live: false, loud: false, size: 1 };
  }), [shapes]);
  useEffect(() => () => {
    shells.forEach((s) => (s.points.material as THREE.Material).dispose());
    Object.values(shapes).forEach((g) => g.dispose());
  }, [shells, shapes]);

  const clock = useRef({ show: 0, next: 4 });
  useLayoutEffect(() => { clock.current = { show: 0, next: show ? 0 : 7 }; }, [show]);
  const ray = useMemo(() => new THREE.Vector3(), []);

  const launch = (big: boolean) => {
    const shell = shells.find((s) => !s.live);
    if (!shell) return;
    const u = shell.uniforms;
    // Somewhere on the visitor's screen, beyond the tree and mostly to either side of it
    const side = Math.random() < 0.5 ? -1 : 1;
    ray.set(side * (0.22 + Math.random() * 0.62), 0.12 + Math.random() * 0.58, 0.5).unproject(camera).sub(camera.position).normalize();
    const at = u.uAt.value as THREE.Vector3;
    at.copy(camera.position).addScaledVector(ray, camera.position.length() + 16 + Math.random() * 12);
    at.y = Math.max(at.y, 3);
    (u.uFrom.value as THREE.Vector3).set(at.x + (Math.random() - 0.5) * 4, GROUND, at.z);

    const kind = Math.random();
    const shape: Shape = kind < 0.14 ? 'star' : kind < 0.36 ? 'ring' : 'ball';
    const willow = shape === 'ball' && Math.random() < 0.3; // long golden rain
    const [a, b] = willow ? ['#ffb53d', '#ffe2a0'] : PALETTES[Math.floor(Math.random() * PALETTES.length)];
    (u.uColor.value as THREE.Color).set(a);
    (u.uColor2.value as THREE.Color).set(b);
    shell.size = (big ? 1.25 : 0.9) + Math.random() * 0.4;
    u.uRadius.value = 7.4 * shell.size * (size.width < size.height ? 0.7 : 1);
    u.uDroop.value = willow ? 0.95 : 0.38;
    u.uLife.value = willow ? 3.6 : 2.5;
    u.uCrackle.value = !willow && Math.random() < 0.45 ? 1 : 0;
    u.uAge.value = -RISE;
    shell.points.geometry = shapes[shape];
    if (shape === 'star') shell.points.quaternion.copy(camera.quaternion);
    else shell.points.rotation.set(Math.random() * 1.2 - 0.6, Math.random() * 6, Math.random() * 1.2 - 0.6);
    shell.loud = show;
    shell.live = true;
    if (show) playRocket();
  };

  useFrame((_, frame) => {
    const delta = Math.min(frame, 0.1);
    const time = clock.current;
    const total = SHOW_SECONDS + FINALE_SECONDS;
    time.next -= delta;
    if (show) {
      time.show += delta;
      const finale = time.show > SHOW_SECONDS;
      if (time.next <= 0 && time.show < total) {
        launch(finale);
        time.next = finale ? FINALE_GAP : SHOW_GAP * (0.8 + Math.random() * 0.5);
      }
      if (time.show >= total && !shells.some((s) => s.live)) onEnd();
    } else if (time.next <= 0) {
      if (!quiet && !CALM) launch(false);
      time.next = 6 + Math.random() * 6;
    }

    const fov = (camera as THREE.PerspectiveCamera).fov ?? 50;
    const pixels = (size.height * gl.getPixelRatio()) / (2 * Math.tan((fov * Math.PI) / 360));
    for (const shell of shells) {
      if (shell.live) {
        const u = shell.uniforms;
        const before = u.uAge.value;
        u.uAge.value += delta;
        u.uPixels.value = pixels;
        if (before < 0 && u.uAge.value >= 0 && shell.loud) playBoom(shell.size, u.uCrackle.value > 0);
        if (u.uAge.value > u.uLife.value) shell.live = false;
      }
      shell.points.visible = shell.live;
    }
  });

  return <>{shells.map((s, i) => <primitive key={i} object={s.points} />)}</>;
};

export default Fireworks;
