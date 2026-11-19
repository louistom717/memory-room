import type { DataState, PhotoRef } from '../../shared/types.ts';

export function collectPhotoRefs(state: DataState, photoId: string): PhotoRef[] {
  const refs: PhotoRef[] = [];

  for (const album of state.albums) {
    if (album.photoIds.includes(photoId) || album.coverPhotoId === photoId) {
      refs.push({ module: 'album', entityId: album.id, label: `影集 · ${album.title}` });
    }
  }
  for (const exhibition of state.exhibitions) {
    if (exhibition.walls.some((wall) => wall.items.some((item) => item.photoId === photoId))) {
      refs.push({ module: 'exhibition', entityId: exhibition.id, label: `展厅 · ${exhibition.name}` });
    }
  }
  for (const wall of state.wall.walls) {
    const wallUsesPhoto =
      wall.backgroundImage === photoId ||
      (wall.customPapers ?? []).includes(photoId) ||
      (wall.customWallpapers ?? []).includes(photoId) ||
      wall.items.some(
        (item) =>
          (item.type === 'polaroid' && item.photoId === photoId) ||
          (item.type === 'note' && item.paperImage === photoId),
      );
    if (wallUsesPhoto) {
      refs.push({ module: 'wall', entityId: wall.wallId, label: '随心贴' });
    }
  }
  for (const location of state.locations) {
    if (location.photoIds.includes(photoId)) {
      refs.push({ module: 'location', entityId: location.id, label: `足迹 · ${location.cityName}` });
    }
  }
  for (const note of state.notes) {
    if (note.photoIds.includes(photoId)) {
      refs.push({ module: 'note', entityId: note.id, label: '随笔' });
    }
  }
  return refs;
}

/** 级联移除对某张照片的所有引用，返回受影响的模块名称集合。 */
export function removePhotoReferences(state: DataState, photoId: string): string[] {
  const modules = new Set<string>();

  for (const album of state.albums) {
    if (album.photoIds.includes(photoId) || album.coverPhotoId === photoId) {
      album.photoIds = album.photoIds.filter((id) => id !== photoId);
      if (album.coverPhotoId === photoId) {
        album.coverPhotoId = album.photoIds[0] ?? null;
      }
      album.updatedAt = new Date().toISOString();
      modules.add('影集');
    }
  }
  for (const exhibition of state.exhibitions) {
    let changed = false;
    for (const wall of exhibition.walls) {
      const before = wall.items.length;
      wall.items = wall.items.filter((item) => item.photoId !== photoId);
      if (wall.items.length !== before) changed = true;
    }
    if (changed) {
      exhibition.updatedAt = new Date().toISOString();
      modules.add('展厅');
    }
  }
  let wallChanged = false;
  for (const wall of state.wall.walls) {
    const before = wall.items.length;
    wall.items = wall.items.filter(
      (item) => !(item.type === 'polaroid' && item.photoId === photoId),
    );
    if (wall.items.length !== before) wallChanged = true;
    for (const item of wall.items) {
      if (item.type === 'note' && item.paperImage === photoId) {
        item.paperImage = null;
        wallChanged = true;
      }
    }
    if (wall.backgroundImage === photoId) {
      wall.backgroundImage = null;
      wallChanged = true;
    }
    if (wall.customPapers?.includes(photoId)) {
      wall.customPapers = wall.customPapers.filter((id) => id !== photoId);
      wallChanged = true;
    }
    if (wall.customWallpapers?.includes(photoId)) {
      wall.customWallpapers = wall.customWallpapers.filter((id) => id !== photoId);
      wallChanged = true;
    }
  }
  if (wallChanged) modules.add('随心贴');

  for (const location of state.locations) {
    if (location.photoIds.includes(photoId)) {
      location.photoIds = location.photoIds.filter((id) => id !== photoId);
      modules.add('足迹');
    }
  }
  for (const note of state.notes) {
    if (note.photoIds.includes(photoId)) {
      note.photoIds = note.photoIds.filter((id) => id !== photoId);
      note.updatedAt = new Date().toISOString();
      modules.add('随笔');
    }
  }
  return [...modules];
}
