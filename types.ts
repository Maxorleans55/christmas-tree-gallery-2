export enum ControlMode {
  MOUSE = 'MOUSE',
  HAND = 'HAND',
}

export enum ZoomLevel {
  FULL_TREE = 'FULL_TREE',
  ZOOMED_IN = 'ZOOMED_IN',
}

export enum InteractionMode {
  VIEW = 'VIEW',
  EDIT = 'EDIT',
}

export interface MusicTrack {
  src: string;
  title: string;
  artist?: string;
}

export type GiftItem = 'heart' | 'teddy' | 'ring' | 'rose' | 'letter';

// What someone put inside one of the presents under the tree
export interface GiftContent {
  box: number;
  item: GiftItem;
  message?: string;
  url?: string;
  mediaType?: 'image' | 'video';
}

export interface TreeManifest {
  id: string;
  version: 1;
  title: string;
  photos: PhotoData[];
  tracks: MusicTrack[];
  gifts?: GiftContent[]; // missing on trees shared before boxes could be filled
  createdAt: number;
  updatedAt: number;
}

export interface LocalTreeDraft {
  photos: PhotoData[];
  tracks: MusicTrack[];
  gifts?: GiftContent[];
  title: string;
  treeId?: string;
  editToken?: string;
}

export interface PhotoData {
  id: string;
  url: string; // Data URL, blob URL or file path
  mediaType?: 'image' | 'video';
  caption?: string;
  placeholderType?: 'snowflake' | 'bell' | 'tree';
  position: [number, number, number]; // x, y, z
  rotation: [number, number, number]; // x, y, z
}

export interface HandLandmark {
  x: number;
  y: number;
  z: number;
}

export interface HandTrackingResult {
  landmarks: HandLandmark[][];
}

// Custom Event Types for 3D interactions
export type PhotoUploadHandler = (id: string, file: File) => void;
export type BulkUploadHandler = (files: FileList) => void;