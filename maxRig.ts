/*
 * Max's movements, the way Ada works in the os-quiz app: motion-captured clips (idle, talking, walking,
 * dancing) play underneath, and poses such as a wave or a shrug take over just the bones they need.
 * Clips: Universal Animation Library by Quaternius (CC0). They and the poses are written for a skeleton
 * standing in a T-pose with unrotated bones; `convert` turns them into rotations for Max's Mixamo bones.
 */
import * as THREE from 'three';
import type { Gesture } from './maxBus';

export interface Motions {
  bones: string[];
  clips: Record<string, { frames: number; duration: number; speed?: number; hips: number[]; rot: Record<string, number[]> }>;
}

const NAMES: Record<string, string> = {
  hips: 'Hips', spine: 'Spine', chest: 'Spine1', upperChest: 'Spine2', neck: 'Neck', head: 'Head',
  ...Object.fromEntries(['left', 'right'].flatMap((side) => {
    const S = side === 'left' ? 'Left' : 'Right';
    return [
      ['Shoulder', 'Shoulder'], ['UpperArm', 'Arm'], ['LowerArm', 'ForeArm'], ['Hand', 'Hand'],
      ['UpperLeg', 'UpLeg'], ['LowerLeg', 'Leg'], ['Foot', 'Foot'], ['Toes', 'ToeBase'],
      ['IndexProximal', 'HandIndex1'], ['IndexIntermediate', 'HandIndex2'], ['IndexDistal', 'HandIndex3'],
    ].map(([from, to]) => [side + from, S + to]);
  })),
};

type Turn = [number, number, number];
const POSES: Record<string, Record<string, Turn>> = {
  wave: { rightUpperArm: [0, 0.3, 0.12], rightLowerArm: [0, 0.1, -1.55], rightHand: [0, 0, -0.1], head: [0, -0.06, 0.08] },
  explain: {
    leftUpperArm: [0, -0.75, -1.05], rightUpperArm: [0, 0.75, 1.05],
    leftLowerArm: [0, -1.05, 0.15], rightLowerArm: [0, 1.05, -0.15], leftHand: [0, 0, 0.25], rightHand: [0, 0, -0.25],
  },
  think: {
    rightUpperArm: [0, 1.1, 0.9], rightLowerArm: [0, 0.35, -2.35], rightHand: [0, 0, 0.25],
    leftUpperArm: [0, -0.7, -1.18], leftLowerArm: [0, -1.25, 0], head: [0.08, -0.12, 0.14],
  },
  shrug: {
    leftUpperArm: [0, -0.3, -1.38], rightUpperArm: [0, 0.3, 1.38], leftLowerArm: [0, -0.6, 1.25], rightLowerArm: [0, 0.6, -1.25],
    leftShoulder: [0, 0, 0.2], rightShoulder: [0, 0, -0.2], head: [0, 0, 0.16],
  },
  thumbsUp: { rightUpperArm: [0, 0.45, 1.2], rightLowerArm: [0, 0.5, -2.1], rightHand: [0, 0, 0.2], head: [0, -0.1, 0.06] },
  bow: { spine: [0.28, 0, 0], chest: [0.1, 0, 0], head: [0.12, 0, 0] },
};
const POSE_SECONDS: Record<string, number> = { wave: 2.4, explain: 2.8, think: 2.6, shrug: 1.8, thumbsUp: 2.2, bow: 1.4 };
const POSED = [...new Set(Object.values(POSES).flatMap((pose) => Object.keys(pose)))];

export type Clip = 'idle' | 'talk' | 'walk' | 'dance' | 'interact';

export const createRig = (scene: THREE.Object3D, motions: Motions) => {
  let mesh: THREE.SkinnedMesh | null = null;
  scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh; });
  const skeleton = mesh!.skeleton;
  const bones: Record<string, THREE.Bone> = {};
  const rest: Record<string, THREE.Matrix4> = {};
  skeleton.bones.forEach((bone, i) => {
    const name = Object.keys(NAMES).find((key) => bone.name === `mixamorig${NAMES[key]}`);
    if (!name) return;
    bones[name] = bone;
    rest[name] = skeleton.boneInverses[i].clone().invert();
  });

  // how each bone stands in the T-pose; his legs are slightly apart in the model, so they are straightened first
  const stand: Record<string, THREE.Quaternion> = {};
  const down = new THREE.Vector3(0, -1, 0);
  Object.keys(bones).forEach((name) => {
    const q = new THREE.Quaternion().setFromRotationMatrix(rest[name]);
    const next = name.endsWith('UpperLeg') ? name.replace('Upper', 'Lower') : name.endsWith('LowerLeg') ? name.replace('LowerLeg', 'Foot') : null;
    if (next) {
      const along = new THREE.Vector3().setFromMatrixPosition(rest[next]).sub(new THREE.Vector3().setFromMatrixPosition(rest[name])).normalize();
      q.premultiply(new THREE.Quaternion().setFromUnitVectors(along, down));
    }
    stand[name] = q;
  });
  const before: Record<string, THREE.Quaternion> = {};
  Object.entries(bones).forEach(([name, bone]) => {
    const parent = Object.keys(bones).find((key) => bones[key] === bone.parent);
    before[name] = parent ? stand[parent].clone().invert() : new THREE.Quaternion();
  });
  const convert = (name: string, turn: THREE.Quaternion) => turn.premultiply(before[name]).multiply(stand[name]);

  // ---- clips ----
  const mixer = new THREE.AnimationMixer(scene);
  const q = new THREE.Quaternion();
  const hips = bones.hips.position.clone();
  const actions = Object.fromEntries(Object.entries(motions.clips).map(([name, clip]) => {
    const times = Array.from({ length: clip.frames }, (_, i) => (clip.duration * i) / (clip.frames - 1));
    const tracks: THREE.KeyframeTrack[] = motions.bones.filter((bone) => bones[bone]).map((bone) => {
      const values = clip.rot[bone].slice();
      for (let i = 0; i < values.length; i += 4) convert(bone, q.fromArray(values, i).normalize()).toArray(values, i);
      return new THREE.QuaternionKeyframeTrack(`${bones[bone].name}.quaternion`, values.length === 4 ? [0] : times, values);
    });
    tracks.push(new THREE.VectorKeyframeTrack(`${bones.hips.name}.position`, times, times.flatMap((_, i) => [
      hips.x + clip.hips[i * 3], hips.y + clip.hips[i * 3 + 1], hips.z + clip.hips[i * 3 + 2],
    ])));
    return [name, mixer.clipAction(new THREE.AnimationClip(name, clip.duration, tracks))];
  })) as Record<Clip, THREE.AnimationAction>;

  let playing: Clip | null = null;
  const play = (name: Clip) => {
    if (name === playing) return;
    const next = actions[name].reset().play();
    if (playing) actions[playing].crossFadeTo(next, name === 'walk' || playing === 'walk' ? 0.25 : 0.45, false);
    playing = name;
  };

  // ---- poses on top ----
  const targets = Object.fromEntries(Object.entries(POSES).map(([name, pose]) => [name, Object.fromEntries(
    Object.entries(pose).filter(([bone]) => bones[bone]).map(([bone, turn]) => [bone, turn])
  )])) as Record<string, Record<string, Turn>>;
  const weight: Record<string, number> = {};
  const eased: Record<string, THREE.Quaternion> = {};
  let pose: string | null = null;
  let poseLeft = 0, nod = -1, hop = -1, interact = 0, clock = 0, loud = 0;
  const euler = new THREE.Euler();

  const gesture = (name: Gesture) => {
    if (name === 'nod') nod = 0;
    else if (name === 'hop') hop = 0;
    else if (name === 'interact') { pose = null; interact = motions.clips.interact.duration - 0.3; }
    else if (POSES[name]) { pose = name; poseLeft = POSE_SECONDS[name]; }
  };

  return {
    bones, gesture,
    walkSpeed: motions.clips.walk.speed ?? 1,           // metres a second at normal pace
    setPace: (pace: number) => { actions.walk.timeScale = pace; },
    busy: () => pose !== null || interact > 0,          // his hands are taken
    /** `look`: where his head turns, -1 to 1 each way. Returns how high he is hopping. */
    update: (delta: number, state: { walking: boolean; talking: boolean; voice: number; dancing: boolean; look: { x: number; y: number } }) => {
      clock += delta;
      interact -= delta;
      if (pose && (poseLeft -= delta) <= 0) pose = null;
      play(state.walking ? 'walk' : state.dancing ? 'dance' : interact > 0 ? 'interact' : state.talking ? 'talk' : 'idle');
      // his hands and head follow his voice: lively on the loud words, still in the pauses
      loud = THREE.MathUtils.damp(loud, Math.max(0, state.voice), state.voice > loud ? 22 : 9, delta);
      actions.talk.timeScale = state.voice < 0 ? 1 : 0.3 + loud * 1.15;
      mixer.update(delta);

      const ease = 1 - Math.pow(0.0008, delta);
      const current = pose && !state.walking ? targets[pose] : null;
      for (const name of POSED) {
        const bone = bones[name];
        if (!bone) continue;
        const turn = current?.[name];
        weight[name] = THREE.MathUtils.lerp(weight[name] ?? 0, turn ? 1 : 0, ease);
        if (weight[name] < 0.003) { delete eased[name]; continue; }
        eased[name] ??= bone.quaternion.clone();
        if (turn) {
          const waving = pose === 'wave' && name === 'rightLowerArm' ? Math.sin(clock * 9) * 0.28 : 0;
          eased[name].slerp(convert(name, q.setFromEuler(euler.set(turn[0], turn[1], turn[2] + waving))), ease);
        }
        bone.quaternion.slerp(eased[name], weight[name]);
      }

      let nodding = 0;
      if (nod >= 0) {
        nod += delta;
        nodding = Math.sin((nod * Math.PI * 2) / 0.55) * 0.13 * Math.max(0, 1 - nod / 1.1);
        if (nod > 1.1) nod = -1;
      }
      const chatter = !state.talking ? 0 : state.voice < 0 ? Math.sin(clock * 7.3) * 0.025 : loud * 0.085 - 0.03; // his face can't move, so his head keeps time
      if (!state.walking) {
        bones.head.quaternion.multiply(q.setFromEuler(euler.set(state.look.y * 0.22 + nodding + chatter, state.look.x * 0.42, -state.look.x * 0.05)));
        bones.neck.quaternion.multiply(q.setFromEuler(euler.set(0, state.look.x * 0.12, 0)));
      }
      let up = 0;
      if (hop >= 0) { hop += delta; up = Math.sin(Math.min(hop / 0.5, 1) * Math.PI) * 0.07; if (hop > 0.5) hop = -1; }
      return up;
    },
    stop: () => { mixer.stopAllAction(); playing = null; },
  };
};
