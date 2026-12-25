/** What Max's 3D body and his speech balloon need to know about each other, outside React's render loop. */
export type Gesture = 'wave' | 'explain' | 'think' | 'shrug' | 'thumbsUp' | 'bow' | 'nod' | 'hop' | 'cheer' | 'interact';

export const maxBus = {
  talking: false,
  voice: -1,                                            // how loud he is right now, 0 to 1, or -1 without a recording
  pointing: false,                                      // he has named the thing he is showing
  steady: true,                                         // the camera has settled
  danceUntil: 0,                                        // performance.now() time
  screen: { x: 0, y: 0, half: 60, visible: false },     // his head on the screen, in px, and half his width
  magic: (_spell: 'throw' | 'party' | 'shake') => {},               // likewise, once his effects have loaded
  gesture: (_name: Gesture) => {},                      // filled in once he has loaded
};
