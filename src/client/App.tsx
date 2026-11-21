import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from './api.ts';
import { applyAppFont } from './lib/appFont.ts';
import { applyAppTextScale } from './lib/appText.ts';
import { applyAppTextColor } from './lib/appTextColor.ts';
import { DEFAULT_APP_NAME } from '../shared/appDefaults.ts';
import { AppContext, type DrawerOptions } from './state.ts';
import { PhotoDrawer } from './components/PhotoDrawer.tsx';
import { PhotoViewer } from './components/PhotoViewer.tsx';
import { NoteSheet } from './components/NoteSheet.tsx';
import { PostcardOverlay } from './components/PostcardOverlay.tsx';
import AppBackdrop from './components/AppBackdrop.tsx';
import HomePage from './pages/HomePage.tsx';
import AlbumsPage from './pages/AlbumsPage.tsx';
import AlbumReader from './pages/AlbumReader.tsx';
import AlbumEditor from './pages/AlbumEditor.tsx';
import WallPage from './pages/WallPage.tsx';
import CalendarPage from './pages/CalendarPage.tsx';
import FootprintPage from './pages/FootprintPage.tsx';
import SettingsPage from './pages/SettingsPage.tsx';

interface ToastItem {
  id: number;
  message: string;
  kind: 'info' | 'error';
}

/**
 * 共用首页背景的模块路由。首页与设置页各自绘制背景，
 * 足迹页由地图自身铺满视口，因此都不在这里重复叠一层。
 */
const MODULE_BACKGROUND_PATHS = ['/albums', '/wall', '/calendar'];

export default function App() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const bootstrapQuery = useQuery({ queryKey: ['bootstrap'], queryFn: api.bootstrap });
  const [drawer, setDrawer] = useState<DrawerOptions | null>(null);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [noteId, setNoteId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [scrolled, setScrolled] = useState(false);
  const toastSeq = useRef(0);

  const toast = useCallback((message: string, kind: 'info' | 'error' = 'info') => {
    const id = ++toastSeq.current;
    setToasts((prev) => [...prev, { id, message, kind }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  const refresh = useCallback(() => {
    void queryClient.invalidateQueries();
  }, [queryClient]);

  const openDrawer = useCallback((options?: DrawerOptions) => {
    setDrawer(options ?? {});
  }, []);

  useEffect(() => {
    // 个人作品展已下线，清掉浏览器里遗留的作品收藏
    try {
      window.localStorage.removeItem('memory.artwork-favorites');
    } catch {
      // 隐私模式或存储被禁用时忽略
    }
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  const appFont = bootstrapQuery.data?.app.ui.appFont ?? null;
  useEffect(() => {
    applyAppFont(appFont);
  }, [appFont]);

  const appTextScale = bootstrapQuery.data?.app.ui.appTextScale ?? null;
  useEffect(() => {
    applyAppTextScale(appTextScale);
  }, [appTextScale]);

  const appTextColor = bootstrapQuery.data?.app.ui.appTextColor ?? null;
  useEffect(() => {
    applyAppTextColor(appTextColor);
  }, [appTextColor]);

  const [showNameHint, setShowNameHint] = useState(false);
  const nameHintRequested = useRef(false);
  useEffect(() => {
    if (bootstrapQuery.data?.app.ui.toolbarHintSeen !== false || nameHintRequested.current) return;
    nameHintRequested.current = true;
    setShowNameHint(true);
    void api
      .markToolbarHintSeen()
      .then(() => queryClient.invalidateQueries({ queryKey: ['bootstrap'] }))
      .catch(() => undefined);
  }, [bootstrapQuery.data, queryClient]);

  const contextValue = useMemo(
    () => ({
      bootstrap: bootstrapQuery.data,
      toast,
      openDrawer,
      openViewer: (id: string) => setViewerId(id),
      openNote: (id: string) => setNoteId(id),
      refresh,
    }),
    [bootstrapQuery.data, toast, openDrawer, refresh],
  );

  const appName = bootstrapQuery.data?.app.appName ?? DEFAULT_APP_NAME;
  const showAppBackdrop = MODULE_BACKGROUND_PATHS.some(
    (path) => location.pathname === path || location.pathname.startsWith(`${path}/`),
  );

  const submitRename = async () => {
    const name = nameDraft.trim();
    if (!name) return;
    try {
      await api.rename(name);
      await queryClient.invalidateQueries();
      setRenaming(false);
      toast('应用名已更新');
    } catch (err) {
      toast((err as ApiError).message, 'error');
    }
  };

  return (
    <AppContext.Provider value={contextValue}>
      <div className="app-shell">
        <header className={`topbar ${scrolled ? 'is-scrolled' : ''}`}>
          <div className="topbar-left">
            <Link to="/" className="topbar-name" title="回到首页">
              <span className="dot" />
              {appName}
            </Link>
            <button
              className="rename-btn"
              title="重命名"
              aria-label="重命名应用"
              onClick={() => {
                setNameDraft(appName);
                setRenaming(true);
              }}
            >
              ✎
            </button>
            {showNameHint && (
              <span className="topbar-hint" aria-hidden="true">
                ←把光标放到这里来试试
              </span>
            )}
          </div>
          <div className="topbar-actions">
            <Link to="/settings" className="topbar-link">
              设置
            </Link>
            <button className="icon-btn" aria-label="打开照片库" onClick={() => openDrawer({})}>
              ＋
            </button>
          </div>
        </header>

        <main>
          {showAppBackdrop && <AppBackdrop />}
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/albums" element={<AlbumsPage />} />
            <Route path="/albums/new" element={<AlbumEditor />} />
            <Route path="/albums/:id/edit" element={<AlbumEditor />} />
            <Route path="/albums/:id" element={<AlbumReader />} />
            <Route path="/wall" element={<WallPage />} />
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/footprint" element={<FootprintPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<HomePage />} />
          </Routes>
        </main>

        {drawer && (
          <PhotoDrawer
            options={drawer}
            onClose={() => setDrawer(null)}
            onOpenViewer={(id) => {
              setDrawer(null);
              setViewerId(id);
            }}
          />
        )}
        {viewerId && <PhotoViewer photoId={viewerId} onClose={() => setViewerId(null)} />}
        {noteId && <NoteSheet noteId={noteId} onClose={() => setNoteId(null)} />}
        <PostcardOverlay onOpenCalendar={(date) => navigate(`/calendar?date=${date}`)} />

        {renaming && (
          <>
            <div className="scrim" onClick={() => setRenaming(false)} />
            <div className="modal" role="dialog" aria-label="重命名">
              <h3>给这间影像室起个名字</h3>
              <div className="field" style={{ marginTop: 16 }}>
                <input
                  className="input"
                  value={nameDraft}
                  maxLength={40}
                  autoFocus
                  onChange={(e) => setNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void submitRename();
                    if (e.key === 'Escape') setRenaming(false);
                  }}
                />
              </div>
              <div className="modal-actions">
                <button className="btn ghost small" onClick={() => setRenaming(false)}>
                  取消
                </button>
                <button className="btn small" onClick={() => void submitRename()} disabled={!nameDraft.trim()}>
                  保存
                </button>
              </div>
            </div>
          </>
        )}

        <div className="toast-stack">
          {toasts.map((item) => (
            <div key={item.id} className={`toast ${item.kind === 'error' ? 'error' : ''}`}>
              {item.message}
            </div>
          ))}
        </div>
      </div>
    </AppContext.Provider>
  );
}
