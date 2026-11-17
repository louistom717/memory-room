import { createContext, useContext } from 'react';
import type { Bootstrap } from './api.ts';
import type { Photo } from '../shared/types.ts';

export interface DrawerOptions {
  mode?: 'browse' | 'select';
  title?: string;
  selected?: string[];
  multiple?: boolean;
  initialTab?: 'photos' | 'notes';
  sourceModule?: 'album' | 'exhibition' | 'wall' | 'footprint' | 'home' | 'drawer';
  onConfirm?: (photos: Photo[]) => void;
}

export interface AppContextValue {
  bootstrap: Bootstrap | undefined;
  toast: (message: string, kind?: 'info' | 'error') => void;
  openDrawer: (options?: DrawerOptions) => void;
  openViewer: (photoId: string) => void;
  openNote: (noteId: string) => void;
  refresh: () => void;
}

export const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp 必须在 AppContext 内使用');
  return value;
}
