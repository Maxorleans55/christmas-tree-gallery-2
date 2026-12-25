import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import Scene from './components/Scene';
import Overlay from './components/Overlay';
import HandController from './components/HandController';
import InstagramModal from './components/InstagramModal';
import VideoPreview from './components/VideoPreview';
import ImagePreview from './components/ImagePreview';
import InstallPrompt from './components/InstallPrompt';
import ShareModal from './components/ShareModal';
import GlobePanel from './components/GlobePanel';
import { EmptyBoxPrompt, GiftCard, GiftEditor } from './components/GiftDialogs';
import { GIFT_COUNT, GIFT_ITEMS } from './components/Gifts';
import { generatePhotoPositions } from './utils/math';
import { ControlMode, PhotoData, InteractionMode, MusicTrack, LocalTreeDraft, ZoomLevel, GiftContent } from './types';
import { DEFAULT_PHOTOS_COUNT, PLACEHOLDER_TYPES, DEFAULT_USER_NAME, DEFAULT_TRACKS } from './constants';
import { useAudio } from './hooks/useAudio';
import { closeFireworkSounds, openFireworkSounds } from './utils/fireworkSounds';
import MaxGuide, { Guide, guideStop } from './components/MaxGuide';
import { maxBus } from './maxBus';
import { hush } from './utils/voice';
import { isVideoFile } from './utils/video';
import { makeShowable, shrinkVideo } from './utils/convert';
import { CHAT, Spot, TourStop } from './tour';
import { useSantaFlight } from './hooks/useSantaFlight';
import { useRecording } from './hooks/useRecording';
import { useInstagram } from './hooks/useInstagram';
import { useTreeInteraction } from './hooks/useTreeInteraction';
import { useVisitCounter } from './hooks/useVisitCounter';
import { processImageWithPadding } from './utils/image';
import {
  createTree,
  fetchApiConfig,
  fetchTree,
  fileFromUrl,
  isRemoteUrl,
  saveTree,
  uploadFile,
} from './utils/api';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { Analytics } from '@vercel/analytics/react';
import { get, set } from 'idb-keyval';

const STORE_KEY = 'lumiere-tree-v4'; // bump the number to reset local drafts
// On the visitor's own device, big files cost nothing. Only shared files are limited (see api/upload.js).
const MAX_VIDEO_MB = 1000;
const MAX_AUDIO_MB = 50;
const MAX_SHARED_MB = 50;

// The app's own files (like the default song in /music/) are already online when a tree is shared
const isHostedUrl = (url: string) => isRemoteUrl(url) || url.startsWith('/music/');
const defaultTracks = () => DEFAULT_TRACKS.map((track) => ({ ...track }));

// Photos and gifts: files that only live in this tab are saved as blobs
const serializeMedia = <T extends { url?: string }>(items: T[]) =>
  Promise.all(
    items.map(async (p) => {
      if (p.url?.startsWith('blob:')) {
        const blob = await (await fetch(p.url)).blob();
        return { ...p, url: '', blob };
      }
      return p;
    })
  );

const serializeTracks = (tracks: MusicTrack[]) =>
  Promise.all(
    tracks.map(async (track) => {
      if (track.src.startsWith('blob:')) {
        const blob = await (await fetch(track.src)).blob();
        return { ...track, src: '', blob };
      }
      return track;
    })
  );

const deserializeMedia = <T,>(saved: any[]): T[] =>
  saved.map(({ blob, ...p }) => (blob ? { ...p, url: URL.createObjectURL(blob) } : p));

const deserializeTracks = (saved: any[]): MusicTrack[] =>
  saved.map(({ blob, ...track }) => (blob ? { ...track, src: URL.createObjectURL(blob) } : track));

const buildMedia = async (file: File) => {
  if (isVideoFile(file)) {
    return { url: URL.createObjectURL(file), mediaType: 'video' as const };
  }
  const rawUrl = URL.createObjectURL(file);
  const url = await processImageWithPadding(rawUrl);
  if (url !== rawUrl) URL.revokeObjectURL(rawUrl);
  return { url, mediaType: 'image' as const };
};

const makeEmptyTree = (): PhotoData[] => {
  const positions = generatePhotoPositions(DEFAULT_PHOTOS_COUNT);
  const types = Object.values(PLACEHOLDER_TYPES);
  return positions.map((pos, index) => ({
    id: `photo-${index}`,
    url: '',
    placeholderType: types[index % types.length],
    position: pos.position,
    rotation: pos.rotation,
  }));
};

const App: React.FC = () => {
  const sharedTreeId = useMemo(
    () => new URLSearchParams(window.location.search).get('tree'),
    []
  );

  const [controlMode, setControlMode] = useState<ControlMode>(ControlMode.MOUSE);
  const [interactionMode, setInteractionMode] = useState<InteractionMode>(InteractionMode.VIEW);
  const [photos, setPhotos] = useState<PhotoData[]>([]);
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [gifts, setGifts] = useState<GiftContent[]>([]);
  const [openBox, setOpenBox] = useState<number | null>(null);
  const [editingBox, setEditingBox] = useState<number | null>(null);
  const [userName, setUserName] = useState(DEFAULT_USER_NAME);
  const [isNameSet, setIsNameSet] = useState(true);
  const [isHandReady, setIsHandReady] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'error' | 'success' } | null>(null);
  const [isSharedView, setIsSharedView] = useState(Boolean(sharedTreeId));

  // Server-side copy of the tree (only the creator has the edit token)
  const [treeId, setTreeId] = useState<string | undefined>(undefined);
  const [editToken, setEditToken] = useState<string | undefined>(undefined);
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishStatus, setPublishStatus] = useState('');
  const [converting, setConverting] = useState(''); // what is being converted, and how far it is
  const [shareOpen, setShareOpen] = useState(false);
  const [shareUrl, setShareUrl] = useState('');

  // Always the newest tree, so a long upload can tell whether it was edited meanwhile
  const latestTree = useRef({ photos, tracks, gifts, userName });
  latestTree.current = { photos, tracks, gifts, userName };
  // Local URL -> uploaded URL, so retrying a failed share does not upload the same file twice
  const uploadedUrls = useRef(new Map<string, string>());

  const visitCount = useVisitCounter();

  const showToast = useCallback((message: string, type: 'error' | 'success' = 'error') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 5000);
  }, []);

  const videoRef = useRef<HTMLVideoElement>(null);

  // Load a shared tree, or restore the visitor's own draft
  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (sharedTreeId) {
        try {
          const manifest = await fetchTree(sharedTreeId);
          if (cancelled) return;
          setPhotos(manifest.photos);
          setTracks(manifest.tracks?.length ? manifest.tracks : defaultTracks());
          setGifts(manifest.gifts || []);
          setUserName(manifest.title || '');
          setIsNameSet(true);
          setIsSharedView(true);
          setLoaded(true);
          document.title = manifest.title
            ? `Merry Christmas ${manifest.title}!`
            : 'Merry Christmas!';
          return;
        } catch (error) {
          console.error('Could not load shared tree:', error);
          if (cancelled) return;
          showToast('That shared tree could not be found. You can create your own below.', 'error');
          setIsSharedView(false);
          window.history.replaceState({}, '', window.location.pathname);
        }
      }

      try {
        const saved = await get(STORE_KEY);
        if (saved && !Array.isArray(saved) && Array.isArray(saved.photos)) {
          if (cancelled) return;
          const draft = saved as LocalTreeDraft & { photos: any[]; tracks?: any[] };
          const hung = deserializeMedia<PhotoData>(draft.photos);
          // Deleting used to take the whole frame away: hang empty ones back up
          setPhotos([...hung, ...makeEmptyTree().filter(empty => !hung.some(p => p.id === empty.id))]);
          setGifts(deserializeMedia<GiftContent>(draft.gifts || []));
          setTracks(draft.tracks?.length ? deserializeTracks(draft.tracks) : defaultTracks());
          setUserName(draft.title || '');
          setTreeId(draft.treeId);
          setEditToken(draft.editToken);
          setIsNameSet(Boolean(draft.title));
          setLoaded(true);
          return;
        }
      } catch (error) {
        console.warn('Could not load saved tree', error);
      }

      if (cancelled) return;
      setPhotos(makeEmptyTree());
      setTracks(defaultTracks());
      setUserName('');
      setIsNameSet(false);
      setLoaded(true);
    })();

    return () => { cancelled = true; };
  }, [sharedTreeId, showToast]);

  // Save every change locally (shared trees are read-only for visitors)
  const saveNumber = useRef(0);
  const savedMedia = useRef<unknown[] | null>(null); // the photos, gifts and songs that are safely stored
  const [unsaved, setUnsaved] = useState(false);
  const [saveNote, setSaveNote] = useState('');
  useEffect(() => {
    if (!loaded || isSharedView) return;
    const media = [photos, gifts, tracks];
    const firstLook = !savedMedia.current;
    if (!savedMedia.current) savedMedia.current = media;
    const mediaChanged = media.some((list, i) => list !== savedMedia.current![i]);
    if (!firstLook) setUnsaved(true);
    const mine = ++saveNumber.current;
    const timer = setTimeout(async () => {
      try {
        const draft: LocalTreeDraft = {
          photos: await serializeMedia(photos) as PhotoData[],
          gifts: await serializeMedia(gifts) as GiftContent[],
          tracks: await serializeTracks(tracks),
          title: userName,
          treeId,
          editToken,
        };
        if (mine !== saveNumber.current) return; // a newer change is being saved
        await set(STORE_KEY, draft);
        if (mine !== saveNumber.current) return;
        savedMedia.current = media;
        setUnsaved(false);
        if (mediaChanged) {
          navigator.storage?.persist?.().catch(() => {}); // asks the browser not to clear it when space runs low
          setSaveNote('Tree saved on this device');
          setTimeout(() => setSaveNote(''), 2500);
        }
      } catch (error) {
        console.warn('Could not save tree', error);
        if (mine !== saveNumber.current) return;
        const full = (error as Error)?.name === 'QuotaExceededError';
        showToast(full
          ? 'This device is out of space, so your last change is not saved. Delete a video or free some space.'
          : 'Your last change could not be saved. In a private window, trees are lost when you close it.', 'error');
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [photos, tracks, gifts, userName, treeId, editToken, loaded, isSharedView]);

  // Leaving while something is still being saved or converted would lose it: let the browser ask first
  useEffect(() => {
    if (!unsaved && !converting) return;
    const ask = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [unsaved, converting]);

  // Caption edits sent from the 3D polaroids
  useEffect(() => {
    const handler = (e: Event) => {
      if (isSharedView) return;
      const { id, caption } = (e as CustomEvent<{ id: string; caption: string }>).detail;
      setPhotos(prev => prev.map(p => (p.id === id ? { ...p, caption } : p)));
    };
    window.addEventListener('photo-caption', handler);
    return () => window.removeEventListener('photo-caption', handler);
  }, [isSharedView]);

  // Video preview opened from a polaroid
  const [globeOpen, setGlobeOpen] = useState(false);
  const closeGlobe = useCallback(() => setGlobeOpen(false), []);
  const [previewVideo, setPreviewVideo] = useState<{ url: string; caption?: string; id?: string } | null>(null);
  useEffect(() => {
    const handler = (e: Event) => setPreviewVideo((e as CustomEvent<{ url: string; caption?: string; id?: string }>).detail);
    window.addEventListener('video-preview', handler);
    return () => window.removeEventListener('video-preview', handler);
  }, []);

  // Custom Hooks
  const { isMusicPlaying, toggleMusic, holdMusic, audioRef, trackIndex, tracks: musicTracks, availability, playTrack, nextTrack, prevTrack } = useAudio(tracks);
  const santa = useSantaFlight(holdMusic);
  // Choosing a song from the playlist takes over from Santa's
  const overSanta = <A extends unknown[]>(action: (...args: A) => void) => (...args: A) => {
    santa.stopSong();
    holdMusic(false, false);
    action(...args);
  };
  const { isRecording, recordingType, handleRecordVideo, stopRecording } = useRecording(photos, (msg) => showToast(msg, 'error'));
  const {
    isInstaModalOpen,
    setIsInstaModalOpen,
    instaLoading,
    instaStatus,
    handleInstagramSubmit
  } = useInstagram({
    photos,
    setPhotos,
    onComplete: (lastPhoto) => {
      setInteractionMode(InteractionMode.VIEW);
      handlePhotoClick(lastPhoto);
    },
    onError: (message) => showToast(message, 'error')
  });

  const {
    zoomLevel,
    setZoomLevel,
    focusedPhoto,
    setFocusedPhoto,
    isExploded,
    panOffset,
    handleGesture,
    handlePhotoClick,
    handleNextPhoto,
    handlePrevPhoto,
    scrollToTop
  } = useTreeInteraction({
    photos,
    interactionMode,
    isInstaModalOpen,
    isRecording
  });

  // Request Camera permissions when switching to hand mode
  useEffect(() => {
    let currentStream: MediaStream | null = null;

    if (controlMode === ControlMode.HAND) {
      navigator.mediaDevices.getUserMedia({ video: true })
        .then((stream) => {
          currentStream = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            setIsHandReady(true);
          }
        })
        .catch((err) => {
          console.error('Camera denied:', err);
          showToast('Please enable camera access for hand gestures.', 'error');
          setControlMode(ControlMode.MOUSE);
        });
    } else {
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach(t => t.stop());
        videoRef.current.srcObject = null;
      }
      setIsHandReady(false);
    }

    return () => {
      if (currentStream) {
        currentStream.getTracks().forEach(t => t.stop());
      }
    };
  }, [controlMode, showToast]);

  const handleDoubleClick = (e: React.MouseEvent) => {
    if (isInstaModalOpen) return;

    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('input')) {
      return;
    }

    scrollToTop();
  };

  // Formats the browser can't show are converted first. Gives back null (and says why) if that fails too.
  const waitingFiles = useRef(new Set<File>()); // being converted, or waiting for their turn
  const prepareFile = async (file: File): Promise<File | null> => {
    try {
      return await makeShowable(file, (text) => {
        waitingFiles.current.add(file);
        setConverting(text);
      });
    } catch (error) {
      console.warn('Could not convert', file.name, error);
      showToast(
        navigator.onLine
          ? `${file.name} couldn't be opened as a photo or video.`
          : `${file.name} needs converting, which needs the internet the first time. Connect and try again.`,
        'error'
      );
      return null;
    } finally {
      if (waitingFiles.current.delete(file) && !waitingFiles.current.size) setConverting('');
    }
  };

  const handleSingleUpload = async (id: string, file: File) => {
    if (isSharedView) return;
    if (isVideoFile(file) && file.size > MAX_VIDEO_MB * 1024 * 1024) {
      showToast(`Videos must be under ${MAX_VIDEO_MB} MB.`, 'error');
      return;
    }
    const ready = await prepareFile(file);
    if (!ready) return;
    const media = await buildMedia(ready);
    const photoToUpdate = latestTree.current.photos.find(p => p.id === id);
    if (photoToUpdate) {
      const updatedPhoto = { ...photoToUpdate, ...media };
      setPhotos(prev => prev.map(p => (p.id === id ? updatedPhoto : p)));
      setInteractionMode(InteractionMode.VIEW);
      handlePhotoClick(updatedPhoto);
    }
  };

  const handleBulkUpload = async (files: FileList) => {
    if (isSharedView) return;
    const all = Array.from(files);
    const small = all.filter(f => !(isVideoFile(f) && f.size > MAX_VIDEO_MB * 1024 * 1024));
    if (small.length < all.length) showToast(`Skipped videos over ${MAX_VIDEO_MB} MB.`, 'error');
    // Each one hangs as soon as it is ready, so nothing waits for a file that needs converting
    let moved = false;
    await Promise.all(small.map(async (file) => {
      const ready = await prepareFile(file);
      if (!ready) return;
      const hung = hangMedia(await buildMedia(ready));
      if (moved || !hung) return;
      moved = true;
      setInteractionMode(InteractionMode.VIEW);
      handlePhotoClick(hung);
    }));
  };

  // Hangs it in the highest empty frame. A full tree never loses anything: the visitor is asked to delete one first.
  const hangMedia = (media: Partial<PhotoData>): PhotoData | null => {
    const now = latestTree.current.photos;
    const frame = now.filter(p => !p.url).sort((a, b) => b.position[1] - a.position[1])[0];
    if (!frame) {
      showToast(`Your tree is full (${now.length} photos and videos). Open one and press Delete to make room.`, 'error');
      return null;
    }
    const hung = { ...frame, ...media };
    const next = now.map(p => (p.id === frame.id ? hung : p));
    latestTree.current = { ...latestTree.current, photos: next };
    setPhotos(next);
    return hung;
  };

  const handleDeletePhoto = (id: string) => {
    if (isSharedView) return;
    // The frame stays on the tree, empty, so something new can hang there
    setPhotos(prev => prev.map(p => (p.id === id ? { ...p, url: '', caption: undefined, mediaType: undefined } : p)));
    if (focusedPhoto?.id === id) {
      setFocusedPhoto(null);
    }
  };

  const handleAddTrack = (file: File) => {
    if (isSharedView) return;
    if (!file.type.startsWith('audio/')) {
      showToast('Please choose an audio file (MP3, M4A, WAV, OGG).', 'error');
      return;
    }
    if (file.size > MAX_AUDIO_MB * 1024 * 1024) {
      showToast(`Songs must be under ${MAX_AUDIO_MB} MB.`, 'error');
      return;
    }

    const title = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim() || 'Untitled song';
    setTracks(prev => [...prev, { src: URL.createObjectURL(file), title }]);
    showToast(`Added "${title}" to your playlist.`, 'success');
  };

  const handleRemoveTrack = (index: number) => {
    if (isSharedView) return;
    setTracks(prev => prev.filter((_, i) => i !== index));
  };

  // Replace and Delete, from an opened photo or video
  const mediaActions = useRef({ replace: handleSingleUpload, remove: handleDeletePhoto });
  mediaActions.current = { replace: handleSingleUpload, remove: handleDeletePhoto };
  useEffect(() => {
    const replace = (e: Event) => { const { id, file } = (e as CustomEvent).detail; mediaActions.current.replace(id, file); };
    const remove = (e: Event) => mediaActions.current.remove((e as CustomEvent).detail.id);
    window.addEventListener('media-replace', replace);
    window.addEventListener('media-delete', remove);
    return () => {
      window.removeEventListener('media-replace', replace);
      window.removeEventListener('media-delete', remove);
    };
  }, []);

  // Shared files are limited, so a big video gets a smaller copy first
  const fitForSharing = async (file: File) => {
    const limit = MAX_SHARED_MB * 1024 * 1024;
    if (file.size <= limit) return file;
    const smaller = isVideoFile(file) ? await shrinkVideo(file, (text) => setPublishStatus(text.replace(file.name, 'a big video'))) : file;
    if (smaller.size > limit) throw new Error('One of your files is too big to share, even after shrinking it. Try a shorter video.');
    return smaller;
  };

  const handleShare = async () => {
    if (isPublishing || isSharedView) return;

    setIsPublishing(true);
    setPublishStatus('Preparing your tree...');
    const uploaded = uploadedUrls.current;
    try {
      const config = await fetchApiConfig();
      if (!config.share) {
        showToast('Sharing is not enabled on this deployment yet. See the README for the storage setup.', 'error');
        return;
      }

      let id: string;
      let token: string;
      if (treeId && editToken) {
        id = treeId;
        token = editToken;
      } else {
        const created = await createTree(userName);
        id = created.id;
        token = created.editToken;
        setTreeId(id);
        setEditToken(token);
      }

      const totalUploads =
        photos.filter(p => p.url && !isRemoteUrl(p.url) && !uploaded.has(p.url)).length +
        tracks.filter(t => t.src && !isHostedUrl(t.src) && !uploaded.has(t.src)).length +
        gifts.filter(g => g.url && !isRemoteUrl(g.url) && !uploaded.has(g.url)).length;
      let done = 0;

      const nextPhotos: PhotoData[] = [];
      for (const photo of photos) {
        if (!photo.url || isRemoteUrl(photo.url)) {
          nextPhotos.push(photo);
          continue;
        }
        const existingUrl = uploaded.get(photo.url);
        if (existingUrl) {
          nextPhotos.push({ ...photo, url: existingUrl });
          continue;
        }
        done++;
        setPublishStatus(`Uploading ${done}/${totalUploads}...`);
        const extension = photo.mediaType === 'video' ? 'mp4' : 'png';
        const file = await fileFromUrl(photo.url, `${photo.id}.${extension}`, photo.mediaType === 'video' ? 'video/mp4' : 'image/png');
        const url = await uploadFile(await fitForSharing(file), id, token);
        uploaded.set(photo.url, url);
        nextPhotos.push({ ...photo, url });
      }

      const nextTracks: MusicTrack[] = [];
      for (const track of tracks) {
        if (!track.src || isHostedUrl(track.src)) {
          nextTracks.push(track);
          continue;
        }
        const existingUrl = uploaded.get(track.src);
        if (existingUrl) {
          nextTracks.push({ ...track, src: existingUrl });
          continue;
        }
        done++;
        setPublishStatus(`Uploading ${done}/${totalUploads}...`);
        const file = await fileFromUrl(track.src, `${track.title || 'song'}.mp3`, 'audio/mpeg');
        const url = await uploadFile(file, id, token);
        uploaded.set(track.src, url);
        nextTracks.push({ ...track, src: url });
      }

      const nextGifts: GiftContent[] = [];
      for (const gift of gifts) {
        if (!gift.url || isRemoteUrl(gift.url)) {
          nextGifts.push(gift);
          continue;
        }
        let url = uploaded.get(gift.url);
        if (!url) {
          done++;
          setPublishStatus(`Uploading ${done}/${totalUploads}...`);
          const isVideo = gift.mediaType === 'video';
          const file = await fileFromUrl(gift.url, `gift-${gift.box}.${isVideo ? 'mp4' : 'jpg'}`, isVideo ? 'video/mp4' : 'image/jpeg');
          url = await uploadFile(await fitForSharing(file), id, token);
          uploaded.set(gift.url, url);
        }
        nextGifts.push({ ...gift, url });
      }

      setPublishStatus('Saving your tree...');
      await saveTree(id, token, { title: userName, photos: nextPhotos, tracks: nextTracks, gifts: nextGifts });

      const latest = latestTree.current;
      const editedMeanwhile =
        latest.photos !== photos || latest.tracks !== tracks || latest.gifts !== gifts || latest.userName !== userName;

      // Only swap in the uploaded addresses, so anything edited during the upload is kept
      setPhotos(prev => prev.map(p => (uploaded.has(p.url) ? { ...p, url: uploaded.get(p.url)! } : p)));
      setGifts(prev => prev.map(g => (g.url && uploaded.has(g.url) ? { ...g, url: uploaded.get(g.url)! } : g)));
      setTracks(prev => prev.map(t => (uploaded.has(t.src) ? { ...t, src: uploaded.get(t.src)! } : t)));
      setShareUrl(`${window.location.origin}${window.location.pathname}?tree=${id}`);
      setShareOpen(true);
      showToast(
        editedMeanwhile
          ? 'Your tree is shared, but you changed it during the upload. Press Share again to include those changes.'
          : 'Your tree is saved and ready to share!',
        'success'
      );
    } catch (error) {
      console.error('Share failed:', error);
      showToast(error instanceof Error ? error.message : 'Could not share your tree. Please try again.', 'error');
    } finally {
      setIsPublishing(false);
      setPublishStatus('');
    }
  };

  const [fireworks, setFireworks] = useState(false);
  const endFireworks = useCallback(() => {
    closeFireworkSounds();
    setFireworks(false);
  }, []);
  const toggleFireworks = () => {
    if (fireworks) return endFireworks();
    openFireworkSounds();
    setZoomLevel(ZoomLevel.FULL_TREE);
    setFireworks(true);
  };

  const launchSanta = () => {
    setZoomLevel(ZoomLevel.FULL_TREE);
    santa.launch();
  };

  // Max, the guide
  const [guide, setGuideState] = useState<Guide>({ mode: 'closed' });
  const [maxAt, setMaxAt] = useState<TourStop | null>(null);
  const [maxTaps, setMaxTaps] = useState(0);
  const [maxSpot, setMaxSpot] = useState<Spot | null>(null);
  const [maxNote, setMaxNote] = useState<string | null>(null);
  const [greetReady, setGreetReady] = useState(false);
  const setGuide = useCallback((next: Guide) => {
    if (next.mode !== 'closed') {
      setControlMode(ControlMode.MOUSE);
      setZoomLevel(ZoomLevel.FULL_TREE);
      setMaxNote(null);
    }
    setGuideState(next);
  }, []);
  // Opening a photo, recording or exploding the tree sends him home
  useEffect(() => {
    if (isRecording || isExploded || zoomLevel === ZoomLevel.ZOOMED_IN || controlMode === ControlMode.HAND) setGuideState({ mode: 'closed' });
  }, [isRecording, isExploded, zoomLevel, controlMode]);
  // He greets new visitors once the opening has cleared
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.getElementById('splash')) return;
      clearInterval(timer);
      setTimeout(() => setGreetReady(true), 1400);
    }, 500);
    return () => clearInterval(timer);
  }, []);
  // and has a word to say when something nice happens
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const maxSays = useCallback((text: string) => {
    if (window.innerWidth < 768) return; // he is outside the picture on a phone
    maxBus.gesture('thumbsUp');
    setMaxNote(text);
    if (noteTimer.current) clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setMaxNote(null), 6000);
  }, []);
  useEffect(() => { maxBus.danceUntil = fireworks ? Infinity : 0; }, [fireworks]);

  // Boxes under the tree
  const openGift = gifts.find(g => g.box === openBox);
  const cardTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleOpenBox = useCallback((box: number | null) => {
    if (cardTimer.current) clearTimeout(cardTimer.current);
    if (box === null) setOpenBox(null);
    else cardTimer.current = setTimeout(() => setOpenBox(box), 900); // let the lid come off first
  }, []);
  const closeBox = useCallback(() => {
    if (cardTimer.current) clearTimeout(cardTimer.current);
    setOpenBox(null);
    window.dispatchEvent(new CustomEvent('present-opened', { detail: null })); // put the lid back
  }, []);
  const handleFillBox = useCallback((box: number) => {
    closeBox();
    setEditingBox(box);
  }, [closeBox]);
  const closeEditor = useCallback(() => setEditingBox(null), []);

  // A file that fits in a gift box, converted if needed. Throws with a message to show.
  const prepareGiftFile = async (file: File, onProgress: (text: string) => void) => {
    if (file.size > MAX_VIDEO_MB * 1024 * 1024) throw new Error(`Files must be under ${MAX_VIDEO_MB} MB.`);
    return makeShowable(file, onProgress).catch(() => { throw new Error("That file couldn't be opened as a photo or video."); });
  };

  const handleCreateOwn = () => {
    window.location.href = window.location.pathname;
  };

  return (
    <div
      className="relative w-full h-full bg-[#050505]"
      onDoubleClick={handleDoubleClick}
    >
      <audio ref={audioRef} loop preload="auto" />

      <Scene
        photos={photos}
        onUpload={handleSingleUpload}
        onPhotoClick={handlePhotoClick}
        onDelete={handleDeletePhoto}
        controlMode={controlMode}
        interactionMode={interactionMode}
        zoomLevel={zoomLevel}
        panOffset={panOffset}
        focusedPhoto={focusedPhoto}
        isExploded={isExploded}
        isRecording={isRecording}
        recordingType={recordingType}
        userName={userName}
        santaFlight={santa.flight}
        onLaunchSanta={launchSanta}
        onSantaLanded={santa.land}
        onSantaGone={santa.finish}
        fireworks={fireworks}
        onFireworksEnd={endFireworks}
        tourStop={guideStop(guide)}
        onTapMax={() => (guide.mode === 'closed' ? setGuide({ mode: 'chat', stop: CHAT }) : setMaxTaps((n) => n + 1))}
        onMaxArrives={setMaxAt}
        gifts={gifts}
        isSharedView={isSharedView}
        onOpenBox={handleOpenBox}
        onFillBox={handleFillBox}
      />

      <Overlay
        controlMode={controlMode}
        setControlMode={setControlMode}
        interactionMode={interactionMode}
        setInteractionMode={setInteractionMode}
        onBulkUpload={handleBulkUpload}
        onOpenInstagram={() => setIsInstaModalOpen(true)}
        onOpenGlobe={() => { hush(); setGlobeOpen(true); }}
        onNext={handleNextPhoto}
        onPrev={handlePrevPhoto}
        zoomLevel={zoomLevel}
        setZoomLevel={setZoomLevel}
        isHandReady={isHandReady}
        isMusicPlaying={isMusicPlaying}
        toggleMusic={overSanta(toggleMusic)}
        musicTracks={musicTracks}
        musicTrackIndex={trackIndex}
        musicAvailability={availability}
        onSelectTrack={overSanta(playTrack)}
        onNextTrack={overSanta(nextTrack)}
        onPrevTrack={overSanta(prevTrack)}
        santaFlight={santa.flight}
        onLaunchSanta={launchSanta}
        onLandSanta={santa.land}
        fireworks={fireworks}
        onToggleFireworks={toggleFireworks}
        isGuiding={guide.mode !== 'closed'}
        guideSpot={maxSpot}
        onAskMax={() => setGuide({ mode: 'chat', stop: CHAT })}
        onAddTrack={handleAddTrack}
        onRemoveTrack={handleRemoveTrack}
        onShare={handleShare}
        isPublishing={isPublishing}
        publishStatus={publishStatus}
        isSharedView={isSharedView}
        onCreateOwn={handleCreateOwn}
        userName={userName}
        setUserName={setUserName}
        isNameSet={isNameSet}
        setIsNameSet={setIsNameSet}
        onRecordVideo={handleRecordVideo}
        onStopRecording={stopRecording}
        isRecording={isRecording}
        isExploded={isExploded}
        visitCount={visitCount}
      />

      <MaxGuide
        guide={guide}
        setGuide={setGuide}
        arrived={maxAt}
        taps={maxTaps}
        covered={openBox !== null || editingBox !== null || isRecording || isExploded || zoomLevel === ZoomLevel.ZOOMED_IN || shareOpen || isInstaModalOpen}
        isSharedView={isSharedView}
        spot={maxSpot}
        onSpot={setMaxSpot}
        note={maxNote}
        greet={greetReady}
        actions={{
          santa: { label: santa.flight === 'idle' ? 'Launch Santa' : 'Flying', busy: santa.flight !== 'idle', run: launchSanta },
          fireworks: { label: fireworks ? 'Enjoy!' : 'Fireworks', busy: fireworks, run: toggleFireworks },
        }}
      />
      {openGift && (
        <GiftCard gift={openGift} onClose={closeBox} onEdit={isSharedView ? undefined : () => handleFillBox(openGift.box)} />
      )}
      {openBox !== null && !openGift && !isSharedView && <EmptyBoxPrompt onFill={() => handleFillBox(openBox)} />}
      {editingBox !== null && !isSharedView && (
        <GiftEditor
          key={editingBox}
          box={editingBox}
          gift={gifts.find(g => g.box === editingBox)}
          defaultItem={GIFT_ITEMS[editingBox % GIFT_COUNT]}
          prepareFile={prepareGiftFile}
          onSave={(gift) => {
            setGifts(prev => [...prev.filter(g => g.box !== gift.box), gift]);
            closeEditor();
            showToast('Your gift is in the box.', 'success');
            maxSays('Chale, e dey bee! Your person go feel am waa.');
          }}
          onEmpty={() => {
            setGifts(prev => prev.filter(g => g.box !== editingBox));
            closeEditor();
          }}
          onClose={closeEditor}
        />
      )}

      <InstagramModal
        isOpen={isInstaModalOpen}
        onClose={() => setIsInstaModalOpen(false)}
        onSubmit={handleInstagramSubmit}
        isLoading={instaLoading}
        statusMessage={instaStatus}
      />

      <HandController
        mode={controlMode}
        zoomLevel={zoomLevel}
        isExploded={isExploded}
        onGesture={handleGesture}
        videoRef={videoRef}
      />

      <ShareModal
        isOpen={shareOpen}
        onClose={() => setShareOpen(false)}
        shareUrl={shareUrl}
        name={userName}
        photoCount={photos.filter(p => p.url).length}
        trackCount={tracks.length}
      />

      {(converting || saveNote) && (
        <div role="status" className="fixed inset-x-3 z-[95] flex justify-center pointer-events-none" style={{ top: 'max(1rem, env(safe-area-inset-top))' }}>
          <p className="max-w-md truncate px-5 py-3 rounded-full bg-[#1a0409] border border-[#f5cf6b]/50 text-[#fff1a1] text-sm">{converting || saveNote}</p>
        </div>
      )}
      {toast && (
        <div className="fixed bottom-4 inset-x-3 md:left-auto md:bottom-6 md:right-6 z-[100] animate-in slide-in-from-right-8 fade-in duration-300">
          <div className={`md:min-w-[300px] max-w-md mx-auto p-4 rounded-2xl shadow-2xl backdrop-blur-xl border ${
            toast.type === 'error'
              ? 'bg-red-950/40 border-red-500/30 text-red-100'
              : 'bg-green-950/40 border-green-500/30 text-green-100'
          } flex items-start gap-4 relative overflow-hidden group`}>
            <div className="absolute bottom-0 left-0 h-1 bg-white/10 w-full" />
            <div className={`absolute bottom-0 left-0 h-1 ${toast.type === 'error' ? 'bg-red-500' : 'bg-green-500'} animate-[shrink_5s_linear_forwards]`} />

            <div className={`p-2 rounded-xl ${toast.type === 'error' ? 'bg-red-500/20' : 'bg-green-500/20'}`}>
              {toast.type === 'error' ? (
                <AlertCircle className="w-5 h-5 text-red-400" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-green-400" />
              )}
            </div>

            <div className="flex-1 pt-0.5">
              <h4 className="text-sm font-bold tracking-tight mb-1">
                {toast.type === 'error' ? 'Something went wrong' : 'Success!'}
              </h4>
              <p className="text-xs text-white/70 leading-relaxed font-medium">
                {toast.message}
              </p>
            </div>

            <button
              onClick={() => setToast(null)}
              className="p-1.5 rounded-lg hover:bg-white/10 transition-colors text-white/40 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
      {previewVideo && (
        <VideoPreview
          url={previewVideo.url}
          caption={previewVideo.caption}
          editId={isSharedView ? undefined : previewVideo.id}
          onClose={() => {
            setPreviewVideo(null);
            window.dispatchEvent(new Event('video-preview-close'));
          }}
        />
      )}
      {globeOpen && <GlobePanel onClose={closeGlobe} />}
      <ImagePreview canEdit={!isSharedView} />
      <InstallPrompt />
      {process.env.ON_VERCEL && <Analytics />}
    </div>
  );
};

export default App;
