import { useCallback, useEffect, useRef, useState } from 'react';
import { MusicTrack } from '../types';

/**
 * Plays a per-tree playlist. Tracks are supplied by the caller, so each
 * visitor's tree can have its own songs. Missing/broken files are skipped
 * and greyed out in the picker.
 */
export const useAudio = (tracks: MusicTrack[]) => {
    const audioRef = useRef<HTMLAudioElement>(null);
    const [isMusicPlaying, setIsMusicPlaying] = useState(false);
    const [trackIndex, setTrackIndex] = useState(0);
    const [availability, setAvailability] = useState<boolean[]>([]);
    const trackRef = useRef(0);
    const availabilityRef = useRef<boolean[]>([]);
    const failuresRef = useRef(0);
    const wantPlay = useRef(true);
    const held = useRef(false); // true while Santa's song plays instead of the playlist
    const quiet = useRef(false); // true while Max is speaking or giving his tour
    const tracksRef = useRef(tracks);
    tracksRef.current = tracks;

    // Reload the audio element whenever the actual list of files changes
    const playlistKey = tracks.map((track) => track.src).join('\n');

    const loadTrack = useCallback((audio: HTMLAudioElement, index: number, play: boolean) => {
        const list = tracksRef.current;
        if (!list.length) {
            audio.pause();
            audio.removeAttribute('src');
            audio.load();
            trackRef.current = 0;
            setTrackIndex(0);
            setIsMusicPlaying(false);
            return;
        }

        const safeIndex = ((index % list.length) + list.length) % list.length;
        trackRef.current = safeIndex;
        setTrackIndex(safeIndex);
        audio.src = list[safeIndex].src;
        audio.load();
        if (play) {
            audio.play().then(() => setIsMusicPlaying(true)).catch(() => {});
        }
    }, []);

    // Find the next track that actually exists, so prev/next never land on a 404
    const stepTrack = useCallback((direction: 1 | -1) => {
        const count = tracksRef.current.length;
        const current = trackRef.current;
        for (let step = 1; step <= count; step++) {
            const candidate = (current + direction * step + count) % count;
            if (availabilityRef.current[candidate] !== false) return candidate;
        }
        return (current + direction + count) % count;
    }, []);

    const nextTrack = useCallback(() => {
        const audio = audioRef.current;
        if (!audio || !tracksRef.current.length) return;
        loadTrack(audio, stepTrack(1), wantPlay.current);
    }, [loadTrack, stepTrack]);

    const prevTrack = useCallback(() => {
        const audio = audioRef.current;
        if (!audio || !tracksRef.current.length) return;
        loadTrack(audio, stepTrack(-1), wantPlay.current);
    }, [loadTrack, stepTrack]);

    const playTrack = useCallback((index: number) => {
        const audio = audioRef.current;
        if (!audio || !tracksRef.current.length) return;
        wantPlay.current = true;
        loadTrack(audio, index, true);
    }, [loadTrack]);

    // Check which files can actually be played, so the picker can grey out the rest
    useEffect(() => {
        let cancelled = false;
        const list = tracksRef.current;
        const initial = list.map(() => true);
        setAvailability(initial);
        availabilityRef.current = initial;

        if (!list.length) return;

        const probe = (src: string) =>
            new Promise<boolean>((resolve) => {
                const audio = new Audio();
                let settled = false;
                const finish = (ok: boolean) => {
                    if (settled) return;
                    settled = true;
                    clearTimeout(timer);
                    audio.removeAttribute('src');
                    audio.load();
                    resolve(ok);
                };
                const timer = setTimeout(() => finish(true), 10000);
                audio.preload = 'metadata';
                audio.addEventListener('loadedmetadata', () => finish(true), { once: true });
                audio.addEventListener('error', () => finish(false), { once: true });
                audio.src = src;
            });

        Promise.all(list.map((track) => probe(track.src))).then((results) => {
            if (cancelled) return;
            setAvailability(results);
            availabilityRef.current = results;
        });

        return () => { cancelled = true; };
    }, [playlistKey]);

    // Playlist: play in order, skip missing files
    useEffect(() => {
        const audio = audioRef.current;
        if (!audio) return;

        failuresRef.current = 0;

        if (!tracksRef.current.length) {
            loadTrack(audio, 0, false);
            return;
        }

        audio.loop = false;
        loadTrack(audio, 0, false);

        const onEnded = () => {
            failuresRef.current = 0;
            loadTrack(audio, stepTrack(1), true);
        };
        const onError = () => {
            failuresRef.current += 1;
            if (failuresRef.current >= tracksRef.current.length) {
                setIsMusicPlaying(false); // nothing could be loaded
                return;
            }
            loadTrack(audio, stepTrack(1), wantPlay.current);
        };
        const onPlaying = () => {
            failuresRef.current = 0;
        };

        audio.addEventListener('ended', onEnded);
        audio.addEventListener('error', onError);
        audio.addEventListener('playing', onPlaying);
        return () => {
            audio.removeEventListener('ended', onEnded);
            audio.removeEventListener('error', onError);
            audio.removeEventListener('playing', onPlaying);
        };
    }, [playlistKey, loadTrack, stepTrack]);

    // The music steps back while Max is speaking, and stays down for his whole tour
    useEffect(() => {
        let fade = 0, speaking = false, touring = false;
        const duck = () => {
            window.clearInterval(fade);
            fade = window.setInterval(() => { // quickly down, gently back up
                const audio = audioRef.current;
                if (!audio) { window.clearInterval(fade); return; }
                const down = speaking || touring;
                const goal = down ? 0.2 : 0.8;
                const step = goal - audio.volume;
                if (Math.abs(step) < 0.02) {
                    window.clearInterval(fade);
                    audio.volume = goal;
                    return;
                }
                audio.volume += step * (down ? 0.3 : 0.08);
            }, 30);
        };
        const onSpeaking = (e: Event) => { speaking = Boolean((e as CustomEvent<boolean>).detail); quiet.current = speaking || touring; duck(); };
        const onTour = (e: Event) => { touring = Boolean((e as CustomEvent<boolean>).detail); quiet.current = speaking || touring; duck(); };
        window.addEventListener('max-speaking', onSpeaking);
        window.addEventListener('max-tour', onTour);
        return () => { window.clearInterval(fade); window.removeEventListener('max-speaking', onSpeaking); window.removeEventListener('max-tour', onTour); };
    }, []);

    // Browsers block autoplay until the visitor interacts with the page
    useEffect(() => {
        const audio = audioRef.current;
        if (!audio || !tracksRef.current.length) return;

        audio.volume = quiet.current ? 0.2 : 0.8;
        let cancelled = false;

        const removeListeners = () => {
            window.removeEventListener('pointerdown', attemptPlay);
            window.removeEventListener('keydown', attemptPlay);
        };

        const attemptPlay = async () => {
            if (cancelled || held.current || !wantPlay.current) return;
            try {
                await audio.play();
                if (cancelled) return;
                if (held.current) { // the click that launched Santa also unblocked autoplay
                    audio.pause();
                    return;
                }
                setIsMusicPlaying(true);
                removeListeners();
            } catch {
                // Playback blocked, wait for the next interaction
            }
        };

        window.addEventListener('pointerdown', attemptPlay);
        window.addEventListener('keydown', attemptPlay);
        attemptPlay();

        return () => {
            cancelled = true;
            removeListeners();
        };
    }, [playlistKey]);

    // Pause the music when another app (the snow globe) takes over, resume when we come back
    const resumeOnReturn = useRef(false);
    useEffect(() => {
        const audio = audioRef.current;
        if (!audio) return;

        const stop = () => {
            if (!audio.paused) {
                resumeOnReturn.current = true;
                audio.pause();
                setIsMusicPlaying(false);
            }
        };
        const onVisible = () => {
            if (document.visibilityState === 'visible' && resumeOnReturn.current) {
                resumeOnReturn.current = false;
                audio.play().then(() => setIsMusicPlaying(true)).catch(() => {});
            }
        };

        window.addEventListener('stop-music', stop);
        document.addEventListener('visibilitychange', onVisible);
        window.addEventListener('globe-close', onVisible);
        return () => {
            window.removeEventListener('stop-music', stop);
            document.removeEventListener('visibilitychange', onVisible);
            window.removeEventListener('globe-close', onVisible);
        };
    }, []);

    // Step aside for another song, then carry on where the playlist stopped
    const holdMusic = useCallback((hold: boolean, resume = true) => {
        if (held.current === hold) return;
        held.current = hold;
        const audio = audioRef.current;
        if (!audio || !tracksRef.current.length) return;
        if (hold) {
            audio.pause();
            setIsMusicPlaying(false);
        } else if (resume && wantPlay.current && audio.paused) {
            audio.play().then(() => setIsMusicPlaying(true)).catch(() => {});
        }
    }, []);

    const toggleMusic = () => {
        const audio = audioRef.current;
        if (!audio || !tracksRef.current.length) return;

        if (!audio.paused) {
            wantPlay.current = false;
            audio.pause();
            setIsMusicPlaying(false);
        } else {
            wantPlay.current = true;
            audio.play()
                .then(() => setIsMusicPlaying(true))
                .catch((err) => console.error('Toggle play failed:', err));
        }
    };

    return {
        audioRef,
        isMusicPlaying,
        toggleMusic,
        holdMusic,
        nextTrack,
        prevTrack,
        playTrack,
        trackIndex,
        tracks,
        availability,
    };
};
