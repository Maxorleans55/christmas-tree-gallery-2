import { useEffect, useRef } from 'react';

/** Something in the village that Max can set off as he talks about it. */
export type Scenery = 'frost' | 'letters' | 'train' | 'elves';

export const playCue = (name: Scenery) => window.dispatchEvent(new CustomEvent('max-cue', { detail: name }));

/** Runs `act` when Max says the word for it. */
export const useCue = (name: Scenery, act: () => void) => {
  const latest = useRef(act);
  latest.current = act;
  useEffect(() => {
    const onCue = (e: Event) => { if ((e as CustomEvent<Scenery>).detail === name) latest.current(); };
    window.addEventListener('max-cue', onCue);
    return () => window.removeEventListener('max-cue', onCue);
  }, [name]);
};
