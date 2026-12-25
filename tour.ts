import * as THREE from 'three';
import type { Gesture } from './maxBus';
import type { Scenery } from './hooks/useCue';

/*
 * Max's tour, in Ghanaian Pidgin. Places are [angle around the tree, distance from it, height]: angle 0 is toward the
 * visitor's starting view, and the ground is at height -9. The stops follow each other around the
 * tree, so that he only has a short walk between them.
 */
type Place = [number, number, number];

export type GuideAction = 'santa' | 'fireworks' | 'tour';
/** Buttons Max can light up: elements with a matching data-guide attribute in Overlay.tsx. */
export type Spot = 'controls' | 'music' | 'hand' | 'edit' | 'add' | 'share' | 'own' | 'video' | 'image';

/**
 * What happens on which word: ['whistle', 'play:train'] sounds the whistle as he says it.
 * `play` and `spot` (light up a button) land on the word; gestures and `point` start just before it,
 * so that his arm is up in time. A cue is skipped when its words aren't in the line.
 * `throw` sends a snowball at what he shows. It takes about 0.7 seconds, so put it on a word about
 * that long before the `play` it sets off.
 * The method is from OrchestKit's narration-scripting skill (hard and lead sync points, and a pause
 * after each instruction).
 */
export type Cue = [words: string, what: Gesture | 'point' | 'throw' | `play:${Scenery}` | `spot:${Spot}`];

export interface TourStop {
  id: string;
  text: string;
  sharedText?: string;     // for people opening someone else's tree
  cues?: Cue[];
  max: [number, number];   // where he stands: angle, distance
  from: number;            // the direction the camera watches him from (0 = the front of the village)
  side: 1 | -1;            // 1: he stands on the left of the picture, -1: on the right
  gap?: number;            // how far away the camera is
  height?: number;         // height at the middle of the picture
  point?: Place;           // what he points at
  spot?: Spot;
  sharedSpot?: Spot;
  action?: GuideAction;
}

export const MAX_HOME: [number, number] = [-0.9, 17.2];

/** Where he stands to talk with a visitor. */
export const CHAT: TourStop = { id: 'chat', text: '', max: MAX_HOME, from: -0.62, side: 1, gap: 9.5 };

export const TOUR: TourStop[] = [
  {
    id: 'hello',
    text: "Chale, how far! I be Max. Make we go, I go show you the village. E no go keep.",
    cues: [['far', 'wave'], ['show', 'explain']],
    max: MAX_HOME, from: -0.62, side: 1,
  },
  {
    id: 'frost',
    text: "Spy Jack Frost for there. He dey skate, den he dey paint frost for everything top. Tap am make you see.",
    cues: [['Jack', 'point'], ['den he', 'throw'], ['paint', 'play:frost'], ['Tap', 'nod']],
    max: [-0.85, 19.5], from: -0.1, side: -1, point: [-1.25, 18.6, -6.6],
  },
  {
    id: 'letters',
    text: "This letter box dey go North Pole direct. Tap am, the letters go fly.",
    cues: [['letter box', 'point'], ['am,', 'throw'], ['letters', 'play:letters']],
    max: [-0.44, 16.9], from: -0.3, side: -1, point: [-0.56, 12.4, -7.4],
  },
  {
    id: 'tree',
    text: "The tree be this! Press Add Photos, then your photos plus videos go hang for top. Tap one so say you go see am well.",
    sharedText: "The tree be this! Chaw memories dey hang for top. Tap one so say you go see am well.",
    cues: [['tree', 'point'], ['Add Photos', 'spot:add'], ['videos go', 'throw'], ['memories', 'throw']],
    max: [-0.16, 17.2], from: 0.12, side: 1, gap: 16, height: -4.4, point: [0, 3, 2], spot: 'add',
  },
  {
    id: 'boxes',
    text: "Tap any box, e go open. You fit put photo, video anaa small message inside give your person.",
    sharedText: "Tap any box, e go open. Somebro fit lef photo, video anaa message inside give you.",
    cues: [['box', 'point'], ['open', 'nod'], ['inside', 'explain']],
    max: [0.36, 16.6], from: 0.5, side: 1, gap: 11, point: [0.5, 9, -7.6],
  },
  {
    id: 'train',
    text: "This train no dey shun. Tap am, e go whistle den run waa.",
    cues: [['train', 'point'], ['am,', 'throw'], ['whistle', 'play:train']],
    max: [0.86, 17.2], from: 0.72, side: -1, gap: 11.5, point: [0.74, 14, -8],
  },
  {
    id: 'santa',
    text: "Santa ein sleigh be this, plus six reindeer. Launch am, he go fly round the tree three times.",
    cues: [['sleigh', 'point'], ['Launch', 'nod']],
    max: [1.2, 19.6], from: 0.33, side: -1, gap: 11, point: [1.75, 16.3, -7.4], action: 'santa',
  },
  {
    id: 'village',
    text: "Santa ein elves dey stay here. Dem dey job waa: dem dey carry gifts go inside den comot. Tap one, he go jump.",
    cues: [['elves', 'point'], ['Tap', 'nod'], ['he go', 'throw'], ['jump', 'play:elves']],
    max: [1.53, 20.5], from: 0.15, side: -1, gap: 10, height: -6.6, point: [2.4, 21, -6.8],
  },
  {
    id: 'controls',
    text: "Your controls dey down there: music, hand, edit. You fit sanso save video anaa picture.",
    sharedText: "The controls dey down there: music den hand. You fit sanso save video anaa picture.",
    cues: [['controls', 'explain'], ['controls', 'spot:controls'], ['music', 'spot:music'], ['hand', 'spot:hand'], ['edit', 'spot:edit'], ['video', 'spot:video'], ['picture', 'spot:image']],
    max: [1.0, 18.5], from: 0.85, side: 1, gap: 14, height: -5.4, spot: 'controls',
  },
  {
    id: 'share',
    text: "Chale, we finish! If your tree ready, press Share, send am give your people. Make we blow some fireworks anaa?",
    sharedText: "Chale, we finish! Press this one make you create your own tree. Make we blow some fireworks anaa?",
    cues: [['finish', 'cheer'], ['Share', 'spot:share'], ['Press this', 'spot:own'], ['fireworks', 'thumbsUp']],
    max: [1.0, 18.5], from: 0.85, side: 1, gap: 14, height: -5.4, spot: 'share', sharedSpot: 'own', action: 'fireworks',
  },
];

/** Tour place to a point in the world. */
export const placeToWorld = ([angle, distance, height]: Place, out = new THREE.Vector3()) =>
  out.set(Math.sin(angle) * distance, height, Math.cos(angle) * distance);

const GROUND = -9;

/** Where the camera goes for a stop, and what it looks at: Max in front, the thing he shows behind him. */
export const tourView = ({ max: [angle, distance], from, side, gap = 10.5, height = -7.1 }: TourStop, portrait: boolean) => {
  const reach = portrait ? gap * 1.35 : gap;
  const shift = side * (portrait ? 0.7 : reach * 0.2);
  const middle = portrait ? height - 0.8 : height + 0.8;
  const x = Math.sin(angle) * distance + Math.cos(from) * shift;
  const z = Math.cos(angle) * distance - Math.sin(from) * shift;
  return {
    camera: new THREE.Vector3(x + Math.sin(from) * reach, GROUND + 4.4, z + Math.cos(from) * reach),
    look: new THREE.Vector3(x, middle, z),
  };
};
