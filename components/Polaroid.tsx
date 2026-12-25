import React, { useRef, useState, useMemo, useEffect } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { Html, useTexture, Text } from '@react-three/drei';
import { Trash2, Pencil } from 'lucide-react';
import { COLORS, PLACEHOLDER_TYPES, IS_MOBILE } from '../constants';
import { PhotoData, ControlMode, InteractionMode } from '../types';
import { generatePlaceholderTexture } from '../utils/math';
import { MEDIA_ACCEPT } from '../utils/convert';

interface PolaroidProps {
  data: PhotoData;
  onUpload: (id: string, file: File) => void;
  onPhotoClick: (data: PhotoData) => void;
  onDelete: (id: string) => void;
  isZoomedIn: boolean;
  controlMode: ControlMode;
  interactionMode: InteractionMode;
  isExploded?: boolean;
}

const tempScale = new THREE.Vector3();

// Only a few videos decode at once; the rest sit on a still frame.
const MAX_PLAYING = IS_MOBILE ? 2 : 4;
const playingVideos = new Set<HTMLVideoElement>();
const _wp = new THREE.Vector3();
const _ndc = new THREE.Vector3();

const Polaroid: React.FC<PolaroidProps> = ({ 
  data, 
  onUpload, 
  onPhotoClick,
  onDelete,
  isZoomedIn, 
  controlMode, 
  interactionMode,
  isExploded = false
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const explodeProgress = useRef(0);
  const [hovered, setHovered] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const explodeDir = useMemo(() => {
    return new THREE.Vector3(data.position[0], data.position[1], data.position[2]).normalize().multiplyScalar(15 + Math.random() * 10);
  }, [data.position]);

  const isVideo = data.mediaType === 'video' && !!data.url;
  const [videoTexture, setVideoTexture] = useState<THREE.VideoTexture | null>(null);

  // Always have a placeholder ready so a missing/expired photo never blanks the scene
  const placeholderUrl = useMemo(() => {
    const type = data.placeholderType || PLACEHOLDER_TYPES.SNOWFLAKE;
    return generatePlaceholderTexture(type, '#2c3e50', '#ffffff');
  }, [data.placeholderType]);

  const placeholderTexture = useTexture(placeholderUrl);
  placeholderTexture.center.set(0.5, 0.5);

  // Load the real image ourselves so a failed URL falls back to the placeholder
  const [photoTexture, setPhotoTexture] = useState<THREE.Texture | null>(null);
  const photoTextureRef = useRef<THREE.Texture | null>(null);

  useEffect(() => {
    if (!data.url || isVideo) {
      photoTextureRef.current?.dispose();
      photoTextureRef.current = null;
      setPhotoTexture(null);
      return;
    }

    let cancelled = false;
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(
      data.url,
      (loaded) => {
        if (cancelled) {
          loaded.dispose();
          return;
        }
        loaded.colorSpace = THREE.SRGBColorSpace;
        loaded.center.set(0.5, 0.5);
        photoTextureRef.current?.dispose();
        photoTextureRef.current = loaded;
        setPhotoTexture(loaded);
      },
      undefined,
      () => {
        if (cancelled) return;
        photoTextureRef.current?.dispose();
        photoTextureRef.current = null;
        setPhotoTexture(null);
      }
    );

    return () => {
      cancelled = true;
    };
  }, [data.url, isVideo]);

  // Release the GPU texture when this polaroid goes away
  useEffect(
    () => () => {
      photoTextureRef.current?.dispose();
      photoTextureRef.current = null;
    },
    []
  );

  useEffect(() => {
    if (!isVideo) {
      setVideoTexture(null);
      return;
    }
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.style.cssText = 'position:fixed;width:32px;height:32px;right:0;bottom:0;z-index:-1;pointer-events:none;';
    document.body.appendChild(video);
    video.crossOrigin = 'anonymous';
    video.loop = true;
    video.muted = true;
    video.playsInline = true;
    const tex = new THREE.VideoTexture(video);
    tex.colorSpace = THREE.SRGBColorSpace;
    // A computer decodes only a few videos at a time, so a good video can fail at first: try again a little later
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let resting = false;
    const load = () => {
      video.src = data.url;
      video.load();
    };
    const retry = () => {
      if (resting || tries >= 6) return;
      tries += 1;
      clearTimeout(timer);
      timer = setTimeout(load, 1000 * tries);
    };
    video.addEventListener('error', retry);
    // While a video is open in the player, the ones on the tree let go of the decoder. Their last picture stays up.
    const rest = () => {
      resting = true;
      clearTimeout(timer);
      playingVideos.delete(video);
      video.removeAttribute('src');
      video.load();
    };
    const wake = () => {
      if (!resting) return;
      resting = false;
      tries = 0;
      timer = setTimeout(load, Math.random() * 800);
    };
    window.addEventListener('video-preview', rest);
    window.addEventListener('video-preview-close', wake);
    video.addEventListener('loadedmetadata', () => {
      if (!video.videoWidth) { // sound without a picture
        retry();
        return;
      }
      const aspect = video.videoWidth / video.videoHeight;
      if (aspect > 1) {
        tex.repeat.x = 1 / aspect;
        tex.offset.x = (1 - tex.repeat.x) / 2;
      } else {
        tex.repeat.y = aspect;
        tex.offset.y = (1 - tex.repeat.y) / 2;
      }
    });
    // Stagger loading so 7+ videos don't all hit the network at once,
    // then park on a still frame until the polaroid is on screen.
    timer = setTimeout(load, Math.random() * (IS_MOBILE ? 2500 : 1200));
    video.addEventListener('loadeddata', () => {
      if (video.currentTime === 0) video.currentTime = 0.05;
    });
    setVideoTexture(tex);
    return () => {
      resting = true;
      clearTimeout(timer);
      window.removeEventListener('video-preview', rest);
      window.removeEventListener('video-preview-close', wake);
      playingVideos.delete(video);
      video.pause();
      video.remove();
      video.removeAttribute('src');
      video.load();
      tex.dispose();
    };
  }, [data.url, isVideo]);

  useFrame((state) => {
    if (videoTexture) {
      const v = videoTexture.image as HTMLVideoElement;
      // Every ~10 frames decide whether this video should be playing.
      const tick = ((videoTexture as any).__tick = ((videoTexture as any).__tick || 0) + 1);
      if (tick % 10 === 0 && v.readyState >= 2 && groupRef.current) {
        groupRef.current.getWorldPosition(_wp);
        const cam = state.camera;
        _ndc.copy(_wp).project(cam);
        const onScreen = _ndc.z < 1 && Math.abs(_ndc.x) < 1.05 && Math.abs(_ndc.y) < 1.05;
        const facingCam = _wp.dot(cam.position) > 0;
        const want = onScreen && facingCam && !document.hidden;
        if (want && v.paused && playingVideos.size < MAX_PLAYING) {
          playingVideos.add(v);
          v.play().catch(() => playingVideos.delete(v));
        } else if (!want) {
          if (!v.paused) v.pause();
          playingVideos.delete(v); // also when the browser paused it, so another video can take its place
        }
      }
      if (v.readyState >= 2 && v.currentTime !== (videoTexture as any).__lastTime) {
        (videoTexture as any).__lastTime = v.currentTime;
        videoTexture.needsUpdate = true;
      }
    }
    const targetProgress = isExploded ? 1 : 0;
    const lerpFactor = isExploded ? 0.05 : 0.12; // Faster return
    explodeProgress.current = THREE.MathUtils.lerp(explodeProgress.current, targetProgress, lerpFactor);

    if (groupRef.current) {
      const time = state.clock.elapsedTime;
      const swayAmount = 0.05;
      
      // Base position (on the tree or exploding away)
      const basePos = new THREE.Vector3(
        data.position[0] + explodeDir.x * explodeProgress.current,
        data.position[1] + explodeDir.y * explodeProgress.current,
        data.position[2] + explodeDir.z * explodeProgress.current
      );

      if (explodeProgress.current > 0.01) {
        // Calculate a position in front of the camera for "floating" effect
        const cam = state.camera;
        const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
        
        // Use a deterministic scatter based on the photo's original position
        const seed = Math.sin(data.position[0] * 12.9898 + data.position[1] * 78.233) * 43758.5453;
        const offsetX = ((seed * 100) % 10) - 5;
        const offsetY = ((seed * 1000) % 6) - 1; // Moved upward (was -3)
        const offsetZ = 8 + ((seed * 10) % 4); // 8-12 units in front
        
        // Add some "outer space" floating motion
        const floatTime = time * 0.3;
        const driftX = Math.sin(floatTime + seed) * 0.5;
        const driftY = Math.cos(floatTime * 0.7 + seed) * 0.5;
        const driftZ = Math.sin(floatTime * 0.5 + seed) * 0.3;

        const floatingPos = cam.position.clone()
          .add(forward.multiplyScalar(offsetZ + driftZ))
          .add(right.multiplyScalar(offsetX + driftX))
          .add(up.multiplyScalar(offsetY + driftY));

        // Lerp between base (exploding) position and floating position
        const floatFactor = Math.pow(explodeProgress.current, 2); 
        groupRef.current.position.lerpVectors(basePos, floatingPos, floatFactor);
        
        // Rotation: Blend between original rotation and facing camera with slight wobble
        const targetQuat = cam.quaternion.clone();
        const wobble = new THREE.Quaternion().setFromEuler(new THREE.Euler(
            Math.sin(time * 0.2 + seed) * 0.1,
            Math.cos(time * 0.3 + seed) * 0.1,
            Math.sin(time * 0.5 + seed) * 0.1
        ));
        targetQuat.multiply(wobble);

        const baseQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(
            0, 
            data.rotation[1] + Math.sin(time * 0.5 + data.position[0]) * 0.02 + explodeProgress.current * 5,
            Math.sin(time + data.position[1]) * swayAmount + explodeProgress.current * 5
        ));
        groupRef.current.quaternion.slerpQuaternions(baseQuat, targetQuat, floatFactor);
      } else {
        groupRef.current.position.copy(basePos);
        groupRef.current.rotation.set(
            0,
            data.rotation[1] + Math.sin(time * 0.5 + data.position[0]) * 0.02,
            Math.sin(time + data.position[1]) * swayAmount
        );
      }

      // Adjusted Base scale
      const baseScale = 0.85; 
      const targetScale = hovered ? baseScale * 1.15 : baseScale;
      tempScale.set(targetScale, targetScale, targetScale);
      groupRef.current.scale.lerp(tempScale, 0.1);
    }
  });

  const handleClick = (e: any) => {
    e.stopPropagation();
    
    if (interactionMode === InteractionMode.EDIT) {
        // Edit Mode: Trigger Upload
        if (fileInputRef.current) {
            fileInputRef.current.click();
        }
    } else {
        // View Mode: Zoom to this photo (videos also open the preview player)
        onPhotoClick(data); if (!isVideo && data.url) window.dispatchEvent(new CustomEvent('image-preview', { detail: { url: data.url, caption: data.caption, id: data.id } }));
        if (isVideo) {
          window.dispatchEvent(new CustomEvent('video-preview', { detail: { url: data.url, caption: data.caption, id: data.id } }));
        }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      onUpload(data.id, e.target.files[0]);
    }
    e.target.value = ''; // so the same file can be chosen again
  };

  // Changes cursor based on mode
  const cursorStyle = interactionMode === InteractionMode.EDIT ? 'pointer' : 'zoom-in';

  return (
    <group 
      ref={groupRef} 
      position={data.position} 
      rotation={[0, data.rotation[1], 0]} 
      scale={[0.85, 0.85, 0.85]}
      onPointerOver={() => { 
          setHovered(true); 
          document.body.style.cursor = cursorStyle; 
      }}
      onPointerOut={() => { 
          setHovered(false); 
          document.body.style.cursor = 'auto'; 
      }}
      onClick={handleClick}
    >
      {/* The String */}
      <mesh position={[0, -0.25, 0]} visible={!isExploded && explodeProgress.current < 0.1}>
        <cylinderGeometry args={[0.015, 0.015, 0.5]} />
        <meshStandardMaterial color="#e0e0e0" roughness={0.5} />
      </mesh>

      {/* The Polaroid Body */}
      <group position={[0, -0.5, 0]}>
        
        {/* GOLD OUTLINE */}
        <mesh position={[0, -0.75, -0.02]}>
          <boxGeometry args={[1.28, 1.58, 0.02]} />
          <meshStandardMaterial 
            color="#FFD700" 
            metalness={1.0} 
            roughness={0.1} 
            emissive="#b8860b"
            emissiveIntensity={0.2}
          />
        </mesh>

        {/* Paper Frame */}
        <mesh position={[0, -0.75, 0]}>
          <boxGeometry args={[1.2, 1.5, 0.04]} />
          <meshStandardMaterial 
            color={COLORS.POLAROID_FRAME} 
            roughness={0.7}
            metalness={0.1}
          />
        </mesh>

        {/* The Photo Area */}
        <mesh position={[0, -0.65, 0.025]}>
          <planeGeometry args={[1.0, 1.0]} />
          <meshStandardMaterial 
            map={videoTexture ?? photoTexture ?? placeholderTexture}
            color={COLORS.POLAROID_FRAME}
            roughness={0.7}
            metalness={0.1}
          />
        </mesh>

        {/* Caption */}
        {data.caption && (
          <Text
            position={[0, -1.34, 0.03]}
            fontSize={0.09}
            maxWidth={1.0}
            color="#222222"
            anchorX="center"
            anchorY="middle"
            textAlign="center"
          >
            {data.caption}
          </Text>
        )}

        {/* Backing */}
        <mesh position={[0, -0.75, -0.01]}>
           <planeGeometry args={[1.2, 1.5]} />
           <meshBasicMaterial color={COLORS.POLAROID_BACK} />
        </mesh>
      </group>
      
      {/* Interaction UI (Hidden Input, Edit caption & Delete) - Only render when needed for performance */}
      {(hovered || (interactionMode === InteractionMode.EDIT && isZoomedIn)) && (
        <Html position={[0.5, -1.4, 0.1]} transform style={{ opacity: hovered ? 1 : 0, transition: 'opacity 0.2s', pointerEvents: hovered ? 'auto' : 'none' }}>
          <div className="flex gap-2" onPointerDown={(e) => e.stopPropagation()}>
            <input
              type="file"
              ref={fileInputRef}
              style={{ display: 'none' }}
              accept={MEDIA_ACCEPT}
              onChange={handleFileChange}
            />

            {interactionMode === InteractionMode.EDIT && (
              <>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    const caption = window.prompt('Caption for this photo:', data.caption ?? '');
                    if (caption !== null) {
                      window.dispatchEvent(new CustomEvent('photo-caption', { detail: { id: data.id, caption } }));
                    }
                  }}
                  className="flex items-center justify-center w-8 h-8 rounded-full bg-blue-600 text-white shadow-lg hover:bg-blue-700 transition-colors"
                  title="Edit caption"
                  style={{ pointerEvents: 'auto' }}
                >
                  <Pencil size={14} />
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    onDelete(data.id);
                  }}
                  className="flex items-center justify-center w-8 h-8 rounded-full bg-red-600 text-white shadow-lg hover:bg-red-700 transition-colors"
                  title="Delete Photo"
                  style={{ pointerEvents: 'auto' }}
                >
                  <Trash2 size={14} />
                </button>
              </>
            )}
          </div>
        </Html>
      )}
    </group>
  );
};

export default Polaroid;