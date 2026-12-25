import React, { useRef, useEffect, useMemo, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Stars, Environment, Sparkles, AdaptiveDpr, PerformanceMonitor } from '@react-three/drei';
import * as THREE from 'three';
import { EffectComposer, Bloom, Noise, Vignette, BrightnessContrast, ChromaticAberration, SMAA, DepthOfField } from '@react-three/postprocessing';
import { BlendFunction } from 'postprocessing';
import TreeMesh from './TreeMesh';
import SpiralDecor from './SpiralDecor';
import Polaroid from './Polaroid';
import Star from './Star';
import Presents from './Presents';
import Ornaments from './Ornaments';
import Characters from './Characters';
import Fireworks from './Fireworks';
import { TourStop, tourView } from '../tour';
import { maxBus } from '../maxBus';
import Snow from './Snow';
import type { SantaFlight } from '../hooks/useSantaFlight';
import { CAMERA_CONFIG, COLORS, GESTURE_THRESHOLDS, IS_MOBILE } from '../constants';
import { PhotoData, ControlMode, ZoomLevel, InteractionMode, GiftContent } from '../types';

// The sleigh, cabins and letter box appear once they have loaded, without holding up the tree
const SantaSleigh = React.lazy(() => import('./SantaSleigh'));
const Max = React.lazy(() => import('./Max'));
const SantaVillage = React.lazy(() => import('./SantaVillage'));

// If Santa's files can't be loaded, end the flight and keep the tree running
class SantaGuard extends React.Component<{ flying: boolean; onFail: () => void; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    console.warn('Santa could not take off:', err);
    this.props.onFail();
  }
  componentDidUpdate(previous: { flying: boolean }) {
    // Pressing Launch tries once more, and ends the flight again if it still fails
    if (this.state.failed && this.props.flying && !previous.flying) this.setState({ failed: false });
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

// If the lighting image or the cabins ever fail to load, keep the scene running without them
class EnvGuard extends React.Component<{ label?: string; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    console.warn(`${this.props.label ?? 'Environment lighting'} failed to load, continuing without it:`, err);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

interface SceneProps {
  photos: PhotoData[];
  onUpload: (id: string, file: File) => void;
  onPhotoClick: (data: PhotoData) => void;
  onDelete: (id: string) => void;
  controlMode: ControlMode;
  interactionMode: InteractionMode;
  zoomLevel: ZoomLevel;
  panOffset: React.MutableRefObject<{ x: number, y: number }>;
  focusedPhoto: PhotoData | null;
  isExploded?: boolean;
  isRecording?: boolean;
  recordingType?: 'FULL' | 'ALBUM' | null;
  userName?: string;
  santaFlight?: SantaFlight;
  fireworks: boolean;
  onFireworksEnd: () => void;
  tourStop: TourStop | null;       // what Max is showing
  onTapMax: () => void;
  onMaxArrives: (stop: TourStop | null) => void;
  onLaunchSanta: () => void;
  onSantaLanded: () => void;
  onSantaGone: () => void;
  gifts: GiftContent[];
  isSharedView: boolean;
  onOpenBox: (box: number | null) => void;
  onFillBox: (box: number) => void;
}

const TREE_OFFSET_Y = -2;

const SceneEffects: React.FC<{
  zoomLevel: ZoomLevel;
  focusedPhoto: PhotoData | null;
  isRecording: boolean;
  recordingType: 'FULL' | 'ALBUM' | null;
  photos: PhotoData[];
}> = () => {
  return (
    <EffectComposer disableNormalPass multisampling={IS_MOBILE ? 0 : 2}>
      <Bloom 
        intensity={0.5} 
        luminanceThreshold={0.9} 
        luminanceSmoothing={0.9} 
      />
    
      <Vignette eskil={false} offset={0.1} darkness={1.1} />
    </EffectComposer>
  );
};

const CameraController: React.FC<{
  zoomLevel: ZoomLevel;
  controlMode: ControlMode;
  panOffset: React.MutableRefObject<{ x: number, y: number }>;
  focusedPhoto: PhotoData | null;
  isRecording: boolean;
  recordingType: 'FULL' | 'ALBUM' | null;
  photos: PhotoData[];
  santaFlying: boolean;
  tourStop: TourStop | null;
}> = ({ zoomLevel, controlMode, panOffset, focusedPhoto, isRecording, recordingType, photos, santaFlying, tourStop }) => {
  const { camera, controls, size } = useThree();
  // Step back on narrow screens, where the sleigh would mostly fly outside the picture
  const fullTreeRadius = CAMERA_CONFIG.DEFAULT_POS.z * (santaFlying && size.width < size.height ? 1.45 : 1);
  const targetPos = useRef(CAMERA_CONFIG.DEFAULT_POS.clone());
  const lookAtTarget = useRef(CAMERA_CONFIG.LOOK_AT_OFFSET.clone());
  const isAnimating = useRef(false);
  const recordingStartTime = useRef(0);
  
  // Track current camera state for smoother transitions
  const currentCamState = useRef({
    angle: Math.atan2(CAMERA_CONFIG.DEFAULT_POS.x, CAMERA_CONFIG.DEFAULT_POS.z),
    height: CAMERA_CONFIG.DEFAULT_POS.y,
    radius: CAMERA_CONFIG.DEFAULT_POS.z
  });

  // Ensure camera starts centered on the tree
  useEffect(() => {
    camera.position.copy(CAMERA_CONFIG.DEFAULT_POS);
    camera.lookAt(CAMERA_CONFIG.LOOK_AT_OFFSET);
    if (controls) {
      const orbitControls = controls as any;
      orbitControls.target.copy(CAMERA_CONFIG.LOOK_AT_OFFSET);
      orbitControls.update();
    }
  }, [camera, controls]);

  useEffect(() => {
    // Reset panning when switching modes or zoom levels
    if (controlMode === ControlMode.HAND) {
      if (zoomLevel === ZoomLevel.FULL_TREE) {
        targetPos.current.copy(CAMERA_CONFIG.DEFAULT_POS);
        panOffset.current = { x: 0, y: 0 };
      }
      
      // Sync state for smooth hand control start
      const relX = camera.position.x;
      const relZ = camera.position.z;
      currentCamState.current.angle = Math.atan2(relX, relZ);
      currentCamState.current.radius = Math.sqrt(relX * relX + relZ * relZ);
      currentCamState.current.height = camera.position.y;
    }

    // Start animation for Mouse Mode transitions (Zoom In or Out)
    if (controlMode === ControlMode.MOUSE) {
      isAnimating.current = true;
      
      // Sync internal state to current camera position to avoid jumps
      const orbitControls = controls as any;
      const target = orbitControls?.target || CAMERA_CONFIG.LOOK_AT_OFFSET;
      const relX = camera.position.x - target.x;
      const relZ = camera.position.z - target.z;
      
      currentCamState.current.angle = Math.atan2(relX, relZ);
      currentCamState.current.radius = Math.sqrt(relX * relX + relZ * relZ);
      currentCamState.current.height = camera.position.y;
    }

    if (isRecording) {
      recordingStartTime.current = performance.now();

      // Sync internal state to current camera position to avoid jumps
      const orbitControls = controls as any;
      const target = orbitControls?.target || CAMERA_CONFIG.LOOK_AT_OFFSET;
      const relX = camera.position.x - target.x;
      const relZ = camera.position.z - target.z;

      currentCamState.current.angle = Math.atan2(relX, relZ);
      currentCamState.current.radius = Math.sqrt(relX * relX + relZ * relZ);
      currentCamState.current.height = camera.position.y;
    }
  }, [zoomLevel, controlMode, focusedPhoto, isRecording, fullTreeRadius, tourStop]);

  useFrame((state, delta) => {
    // 0. RECORDING LOGIC
    if (isRecording) {
      const time = (performance.now() - recordingStartTime.current) / 1000;

      if (recordingType === 'FULL') {
        // Full Tree Rotation - Faster (360 degrees in 8s)
        const angle = time * (Math.PI * 2 / 8); 
        const radius = 32; 
        camera.position.set(Math.sin(angle) * radius, 0, Math.cos(angle) * radius);
        camera.lookAt(0, -1, 0);
        if (controls) (controls as any).update();
        return;
      } else if (recordingType === 'ALBUM' && photos.length > 0) {
        // Album Mode - Cycle through photos
        const photoInterval = 1;
        const index = Math.min(Math.floor(time / photoInterval), photos.length - 1);
        const photo = photos[index];

        const orbitControls = controls as any;
        if (orbitControls) {
          const photoPos = new THREE.Vector3(...photo.position);
          photoPos.y += TREE_OFFSET_Y;
          
          // Smoothly move target - faster for 1s interval
          orbitControls.target.lerp(photoPos, 8 * delta);

          // Calculate target camera state
          const targetAngle = photo.rotation[1];
          const targetHeight = photoPos.y;
          const targetRadius = 6;

          // Smoothly interpolate the state components (prevents cutting through tree)
          let angleDiff = targetAngle - currentCamState.current.angle;
          while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
          while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
          
          const lerpSpeed = 6 * delta; 
          currentCamState.current.angle += angleDiff * lerpSpeed;
          currentCamState.current.height += (targetHeight - currentCamState.current.height) * lerpSpeed;
          currentCamState.current.radius += (targetRadius - currentCamState.current.radius) * lerpSpeed;

          // Apply state to camera position relative to the CURRENT target for smoother tracking
          const camX = orbitControls.target.x + Math.sin(currentCamState.current.angle) * currentCamState.current.radius;
          const camZ = orbitControls.target.z + Math.cos(currentCamState.current.angle) * currentCamState.current.radius;
          const camY = currentCamState.current.height;

          camera.position.set(camX, camY, camZ);
          orbitControls.update();
        }
        return;
      }
    }

    // 0b. MAX'S TOUR: glide around the tree to the next stop, then let the visitor look around
    if (tourStop !== null) {
      const orbitControls = controls as any;
      maxBus.steady = !isAnimating.current;
      if (!orbitControls || !isAnimating.current) return;
      const { camera: goal, look } = tourView(tourStop, size.width < size.height);
      maxBus.steady = camera.position.distanceTo(goal) < 0.7;
      const ease = 1 - Math.exp(-2.6 * Math.min(delta, 0.1));
      const angle = Math.atan2(camera.position.x, camera.position.z);
      const radius = Math.hypot(camera.position.x, camera.position.z);
      const goalAngle = Math.atan2(goal.x, goal.z);
      const turn = Math.atan2(Math.sin(goalAngle - angle), Math.cos(goalAngle - angle));
      const nextAngle = angle + turn * ease;
      const nextRadius = radius + (Math.hypot(goal.x, goal.z) - radius) * ease;
      camera.position.set(Math.sin(nextAngle) * nextRadius, camera.position.y + (goal.y - camera.position.y) * ease, Math.cos(nextAngle) * nextRadius);
      orbitControls.target.lerp(look, ease);
      orbitControls.update();
      if (camera.position.distanceTo(goal) < 0.08) isAnimating.current = false;
      return;
    }

    // 1. HAND CONTROL LOGIC (Gestures)
    if (controlMode === ControlMode.HAND) {
      let targetAngle, targetHeight, targetRadius;

      if (zoomLevel === ZoomLevel.ZOOMED_IN) {
        // Calculate Cylindrical coordinates for zooming into the tree
        targetAngle = panOffset.current.x; // Azimuth
        let h = CAMERA_CONFIG.ZOOM_IN_POS.y + panOffset.current.y;

        // Clamp Height to stay on tree
        h = Math.max(CAMERA_CONFIG.MIN_HEIGHT, Math.min(CAMERA_CONFIG.MAX_HEIGHT, h));
        panOffset.current.y = h - CAMERA_CONFIG.ZOOM_IN_POS.y;

        targetHeight = h;
        targetRadius = CAMERA_CONFIG.ZOOM_IN_POS.z;
        lookAtTarget.current.set(0, h - 1, 0);
      } else {
        // Full Tree View - Allow Rotation (Orbit)
        targetAngle = panOffset.current.x; 
        targetRadius = CAMERA_CONFIG.DEFAULT_POS.z;
        targetHeight = CAMERA_CONFIG.DEFAULT_POS.y;
        lookAtTarget.current.copy(CAMERA_CONFIG.LOOK_AT_OFFSET);
      }

      // Smoothly interpolate the state components
      const smoothing = GESTURE_THRESHOLDS.SMOOTHING_FACTOR;
      
      let angleDiff = targetAngle - currentCamState.current.angle;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      
      currentCamState.current.angle += angleDiff * smoothing;
      currentCamState.current.height += (targetHeight - currentCamState.current.height) * smoothing;
      currentCamState.current.radius += (targetRadius - currentCamState.current.radius) * smoothing;

      // Apply state to camera position
      const camX = Math.sin(currentCamState.current.angle) * currentCamState.current.radius;
      const camZ = Math.cos(currentCamState.current.angle) * currentCamState.current.radius;
      const camY = currentCamState.current.height;

      camera.position.set(camX, camY, camZ);
      camera.lookAt(lookAtTarget.current);
    }

    // 2. MOUSE CONTROL LOGIC (Animation)
    else if (controlMode === ControlMode.MOUSE && isAnimating.current) {
      if (controls) {
        const orbitControls = controls as any;
        const lerpSpeed = 4 * delta; // Slower for smoother, less dizzying movement

        if (zoomLevel === ZoomLevel.ZOOMED_IN && focusedPhoto) {
          // ZOOM IN TO PHOTO
          const photoPos = new THREE.Vector3(...focusedPhoto.position);
          photoPos.y += TREE_OFFSET_Y; // Adjust for group offset

          // Move target to the photo
          orbitControls.target.lerp(photoPos, lerpSpeed);

          // Calculate target camera state
          const targetAngle = focusedPhoto.rotation[1];
          const targetHeight = photoPos.y;
          const targetRadius = 6;

          // Smoothly interpolate the state components
          // This prevents the camera from cutting through the tree
          
          // Handle angle wrap-around for shortest path
          let angleDiff = targetAngle - currentCamState.current.angle;
          while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
          while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
          
          currentCamState.current.angle += angleDiff * lerpSpeed;
          currentCamState.current.height += (targetHeight - currentCamState.current.height) * lerpSpeed;
          currentCamState.current.radius += (targetRadius - currentCamState.current.radius) * lerpSpeed;

          // Apply state to camera position
          const camX = photoPos.x + Math.sin(currentCamState.current.angle) * currentCamState.current.radius;
          const camZ = photoPos.z + Math.cos(currentCamState.current.angle) * currentCamState.current.radius;
          const camY = currentCamState.current.height;

          camera.position.set(camX, camY, camZ);
          orbitControls.update();

          // Check if we have arrived
          const idealPos = new THREE.Vector3(
            photoPos.x + Math.sin(targetAngle) * targetRadius,
            targetHeight,
            photoPos.z + Math.cos(targetAngle) * targetRadius
          );
          
          if (camera.position.distanceTo(idealPos) < 0.01 && orbitControls.target.distanceTo(photoPos) < 0.01) {
            isAnimating.current = false;
          }
        } else if (zoomLevel === ZoomLevel.FULL_TREE) {
          // ZOOM OUT TO FULL TREE
          orbitControls.target.lerp(CAMERA_CONFIG.LOOK_AT_OFFSET, lerpSpeed);
          
          // Also interpolate state back to default
          const targetAngle = Math.atan2(CAMERA_CONFIG.DEFAULT_POS.x, CAMERA_CONFIG.DEFAULT_POS.z);
          const targetHeight = CAMERA_CONFIG.DEFAULT_POS.y;
          const targetRadius = fullTreeRadius;

          let angleDiff = targetAngle - currentCamState.current.angle;
          while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
          while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

          currentCamState.current.angle += angleDiff * lerpSpeed;
          currentCamState.current.height += (targetHeight - currentCamState.current.height) * lerpSpeed;
          currentCamState.current.radius += (targetRadius - currentCamState.current.radius) * lerpSpeed;

          const camX = Math.sin(currentCamState.current.angle) * currentCamState.current.radius;
          const camZ = Math.cos(currentCamState.current.angle) * currentCamState.current.radius;
          const camY = currentCamState.current.height;

          camera.position.set(camX, camY, camZ);
          orbitControls.update();

          if (Math.abs(currentCamState.current.radius - targetRadius) < 0.1 && Math.abs(angleDiff) < 0.01 && Math.abs(camY - targetHeight) < 0.1) {
            isAnimating.current = false;
          }
        }
      }
    }
  });

  return (
    <OrbitControls
      enabled={controlMode === ControlMode.MOUSE}
      enableZoom={true}
      enablePan={controlMode === ControlMode.MOUSE}
      minDistance={2}
      maxDistance={100}
      makeDefault
    />
  );
};

// Component to handle dynamic effects
const PostProcessingEffects: React.FC<{
  zoomLevel: ZoomLevel;
  focusedPhoto: PhotoData | null;
}> = ({ zoomLevel, focusedPhoto }) => {
  const dofRef = useRef<any>(null);

  useFrame((state, delta) => {
    if (dofRef.current) {
      // Dynamic Focus Logic
      // If zoomed in, focus on the photo. If full tree, focus on center of tree.
      const targetVec = new THREE.Vector3();
      
      if (zoomLevel === ZoomLevel.ZOOMED_IN && focusedPhoto) {
        targetVec.set(...focusedPhoto.position);
      } else {
        targetVec.copy(CAMERA_CONFIG.LOOK_AT_OFFSET);
      }
      
      // Smoothly interpolate the focus target
      dofRef.current.target = targetVec;
    }
  });

  return (
    <EffectComposer disableNormalPass multisampling={IS_MOBILE ? 0 : 2}>
      {/* 
         Selective Bloom:
         Only pixels with luminance > 1.0 will bloom.
         We achieve "selective" bloom by setting emissiveIntensity > 1 on lights/stars.
      */}
      <Bloom 
        luminanceThreshold={1.2} // High threshold to only catch bright lights
        mipmapBlur 
        intensity={1.5} 
        radius={0.6}
        levels={9}
      />
      
      {/* 
        Cinematic Depth of Field (Bokeh)
        Only apply strong bokeh when zoomed in to specific photos.
        When viewing the full tree, reduce bokeh significantly or keep it minimal for a sharp view.
      */}
      <DepthOfField
        ref={dofRef}
        target={[0, 0, 0]} // Updated in useFrame
        focalLength={0.02}
        bokehScale={zoomLevel === ZoomLevel.ZOOMED_IN ? 6 : 0} // 0 means sharp in full view
      />
      
      {/* Vignette for cinematic focus */}
      <Vignette eskil={false} offset={0.1} darkness={1.1} />
    </EffectComposer>
  );
};

const Scene: React.FC<SceneProps> = ({
  photos,
  onUpload,
  onPhotoClick,
  onDelete,
  controlMode,
  interactionMode,
  zoomLevel,
  panOffset,
  focusedPhoto,
  isExploded = false,
  isRecording = false,
  recordingType = null,
  userName = '',
  santaFlight = 'idle',
  fireworks,
  onFireworksEnd,
  tourStop,
  onTapMax,
  onMaxArrives,
  onLaunchSanta,
  onSantaLanded,
  onSantaGone,
  gifts,
  isSharedView,
  onOpenBox,
  onFillBox
}) => {
  // Freeze the 3D scene while the video preview or the snow globe is open (keeps them smooth)
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const open = () => setPaused(true);
    const close = () => setPaused(false);
    window.addEventListener('video-preview', open);
    window.addEventListener('video-preview-close', close);
    window.addEventListener('globe-open', open);
    window.addEventListener('globe-close', close);
    return () => {
      window.removeEventListener('video-preview', open);
      window.removeEventListener('video-preview-close', close);
      window.removeEventListener('globe-open', open);
      window.removeEventListener('globe-close', close);
    };
  }, []);

  return (
    <Canvas
      frameloop={paused ? 'demand' : 'always'}
      dpr={IS_MOBILE ? 1 : [1, 1.5]}
      onCreated={() => window.dispatchEvent(new Event('tree-ready'))}
      camera={{ position: CAMERA_CONFIG.DEFAULT_POS, fov: CAMERA_CONFIG.FOV }}
      gl={{
        antialias: true,
        alpha: false,
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.0,
        preserveDrawingBuffer: true, 
        powerPreference: 'high-performance',
      }}
      style={{ background: COLORS.BACKGROUND, position: 'relative', zIndex: 0 }}
    >
      <color attach="background" args={[COLORS.BACKGROUND]} />
      <CameraController
        zoomLevel={zoomLevel}
        controlMode={controlMode}
        panOffset={panOffset}
        focusedPhoto={focusedPhoto}
        isRecording={isRecording}
        recordingType={recordingType}
        photos={photos}
        santaFlying={santaFlight === 'flying'}
        tourStop={tourStop}
      />

      {/* City preset gives nice reflections for shiny objects */}
      <EnvGuard>
        <Environment files="./potsdamer_platz_1k.hdr" background={false} environmentIntensity={1.0} />
      </EnvGuard>

      {/* Lighting Setup */}
      <ambientLight intensity={0.1} />
      {/* Warm Main Light */}
      <pointLight position={[20, 10, 20]} intensity={1} color="#ffaa00" distance={50} decay={2} />
      {/* Cool Fill Light */}
      <pointLight position={[-20, 5, -20]} intensity={0.5} color="#0055ff" distance={50} decay={2} />
      {/* Rim Light for shape definition */}
      <spotLight position={[0, 30, 0]} intensity={1} angle={0.5} penumbra={1} color="#ffffff" />

      <Stars radius={100} depth={50} count={IS_MOBILE ? 800 : 1500} factor={4} saturation={0} fade speed={1} />

      {/* Global Snow Effect */}
      <Snow isExploded={isExploded} />

      {/* Hidden in album videos, which are about the photos */}
      {!(isRecording && recordingType === 'ALBUM') && (
        <Fireworks show={fireworks} quiet={zoomLevel === ZoomLevel.ZOOMED_IN} onEnd={onFireworksEnd} />
      )}

      {!(isRecording && recordingType === 'ALBUM') && (
        <EnvGuard label="Max">
          <React.Suspense fallback={null}>
            <Max stop={tourStop} hidden={isExploded} onTap={onTapMax} onArrive={onMaxArrives} />
          </React.Suspense>
        </EnvGuard>
      )}

      {/* 3D Scene Elements */}
      <group position={[0, TREE_OFFSET_Y, 0]}>
        <TreeMesh isExploded={isExploded} photos={photos} />
        <SpiralDecor isExploded={isExploded} photos={photos} />
        <Star isExploded={isExploded} />
        {!(isRecording && recordingType === 'ALBUM') && (
          <Presents
            isExploded={isExploded}
            gifts={gifts}
            sharedView={isSharedView}
            editing={!isSharedView && interactionMode === InteractionMode.EDIT}
            onOpenBox={onOpenBox}
            onFillBox={onFillBox}
          />
        )}
        <Ornaments isExploded={isExploded} photos={photos} />
        {!(isRecording && recordingType === 'ALBUM') && <Characters isExploded={isExploded} santaAway={santaFlight !== 'idle'} />}
        {!(isRecording && recordingType === 'ALBUM') && (
          <EnvGuard label="Santa's village">
            <React.Suspense fallback={null}>
              <SantaVillage isExploded={isExploded} />
            </React.Suspense>
          </EnvGuard>
        )}
        {!(isRecording && recordingType === 'ALBUM' && santaFlight === 'idle') && (
          <SantaGuard flying={santaFlight === 'flying'} onFail={() => { onSantaLanded(); onSantaGone(); }}>
            <React.Suspense fallback={null}>
              <SantaSleigh flight={santaFlight} hidden={isExploded} onLaunch={onLaunchSanta} onLanded={onSantaLanded} onGone={onSantaGone} />
            </React.Suspense>
          </SantaGuard>
        )}

        {/* Magic Flies / Sparkles around the tree */}
        <Sparkles
          position={[0, -3, 0]}
          count={160}
          scale={[12, 10, 12]}
          size={2}
          speed={0.2}
          opacity={0.8}
          color="#fff1a1"
          material-toneMapped={false}
        />

        {photos.map((photo) => (
          <Polaroid
            key={photo.id}
            data={photo}
            onUpload={onUpload}
            onPhotoClick={onPhotoClick}
            onDelete={onDelete}
            isZoomedIn={zoomLevel === ZoomLevel.ZOOMED_IN}
            controlMode={controlMode}
            interactionMode={interactionMode}
            isExploded={isExploded}
          />
        ))}
      </group>

      <SceneEffects 
        zoomLevel={zoomLevel} 
        focusedPhoto={focusedPhoto} 
        isRecording={isRecording}
        recordingType={recordingType}
        photos={photos}
      />
    </Canvas>
  );
};

export default Scene;