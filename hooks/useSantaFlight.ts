import { useCallback, useEffect, useRef, useState } from 'react';
import { playSleighBells } from '../utils/sounds';

export type SantaFlight = 'idle' | 'flying' | 'leaving';

const SONG_URL = '/santa/jingle-bells.mp3';
const SONG_VOLUME = 0.8;

/** Santa's flight around the tree, with "Jingle Bells" in place of the tree's own playlist. */
export const useSantaFlight = (holdPlaylist: (held: boolean) => void) => {
    const [flight, setFlight] = useState<SantaFlight>('idle');
    const flightRef = useRef<SantaFlight>('idle');
    const song = useRef<HTMLAudioElement | null>(null);
    const fade = useRef<ReturnType<typeof setInterval> | null>(null);

    const change = useCallback((next: SantaFlight) => {
        flightRef.current = next;
        setFlight(next);
    }, []);

    const stopFade = () => {
        if (fade.current) clearInterval(fade.current);
        fade.current = null;
    };

    // The visitor chose their own music: Santa keeps flying, without his song
    const stopSong = useCallback(() => {
        stopFade();
        song.current?.pause();
        song.current = null;
    }, []);

    const launch = useCallback(() => {
        if (flightRef.current !== 'idle') return;
        change('flying');
        holdPlaylist(true);
        playSleighBells();
        const audio = new Audio(SONG_URL);
        audio.loop = true;
        audio.volume = SONG_VOLUME;
        song.current = audio;
        audio.play().catch(() => {});
    }, [change, holdPlaylist]);

    const land = useCallback(() => {
        if (flightRef.current !== 'flying') return;
        change('leaving');
        const audio = song.current;
        if (!audio) {
            holdPlaylist(false);
            return;
        }
        stopFade();
        let step = 0; // counted, because iPhones ignore volume changes
        fade.current = setInterval(() => {
            step += 1;
            audio.volume = Math.max(0, SONG_VOLUME * (1 - step / 16));
            if (step < 16) return;
            stopSong();
            holdPlaylist(false);
        }, 80);
    }, [change, holdPlaylist, stopSong]);

    const finish = useCallback(() => change('idle'), [change]);

    // Quiet while a video is open or the snow globe takes over, back again afterwards
    useEffect(() => {
        const pause = () => song.current?.pause();
        const resume = () => {
            if (document.visibilityState === 'visible') song.current?.play().catch(() => {});
        };
        window.addEventListener('video-preview', pause);
        window.addEventListener('video-preview-close', resume);
        window.addEventListener('stop-music', pause);
        window.addEventListener('globe-close', resume);
        document.addEventListener('visibilitychange', resume);
        return () => {
            window.removeEventListener('video-preview', pause);
            window.removeEventListener('video-preview-close', resume);
            window.removeEventListener('stop-music', pause);
            window.removeEventListener('globe-close', resume);
            document.removeEventListener('visibilitychange', resume);
            stopSong();
        };
    }, [stopSong]);

    return { flight, launch, land, finish, stopSong };
};
