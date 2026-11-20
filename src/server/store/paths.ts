import path from 'node:path';
import { mkdir } from 'node:fs/promises';

export function resolveDataDir(): string {
  return path.resolve(process.env.MEMORY_DATA_DIR || path.join(process.cwd(), 'data'));
}

export interface DataPaths {
  root: string;
  app: string;
  library: string;
  photos: string;
  notes: string;
  locations: string;
  albums: string;
  exhibitions: string;
  wall: string;
  stickers: string;
  calendar: string;
  originals: string;
  thumbs: string;
  stickerFiles: string;
  trash: string;
  logs: string;
  exports: string;
  tmp: string;
}

export function dataPaths(root: string): DataPaths {
  return {
    root,
    app: path.join(root, 'app.json'),
    library: path.join(root, 'library'),
    photos: path.join(root, 'library', 'photos.json'),
    notes: path.join(root, 'library', 'notes.json'),
    locations: path.join(root, 'library', 'locations.json'),
    albums: path.join(root, 'library', 'albums.json'),
    exhibitions: path.join(root, 'library', 'exhibitions.json'),
    wall: path.join(root, 'library', 'wall.json'),
    stickers: path.join(root, 'library', 'stickers.json'),
    calendar: path.join(root, 'library', 'calendar.json'),
    originals: path.join(root, 'originals'),
    thumbs: path.join(root, 'thumbs'),
    stickerFiles: path.join(root, 'stickers'),
    trash: path.join(root, '.trash'),
    logs: path.join(root, 'logs'),
    exports: path.join(root, 'exports'),
    tmp: path.join(root, 'tmp'),
  };
}

export async function ensureDirs(paths: DataPaths): Promise<void> {
  await Promise.all(
    [
      paths.root,
      paths.library,
      paths.originals,
      paths.thumbs,
      paths.stickerFiles,
      paths.trash,
      paths.logs,
      paths.exports,
      paths.tmp,
    ].map((dir) => mkdir(dir, { recursive: true })),
  );
}

export function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

export function fromPosix(root: string, relative: string): string {
  return path.join(root, ...relative.split('/'));
}
