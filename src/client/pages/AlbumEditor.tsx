import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, thumbUrl } from '../api.ts';
import { useApp } from '../state.ts';
import { STYLE_PRESETS } from '../../shared/albumLayout.ts';
import { moveItem, parsePosition } from '../../shared/order.ts';
import type { AlbumStyle, AlbumTypography, BodyPosition, BodySize, Photo, TitleFont } from '../../shared/types.ts';
import '../styles/albums.css';

const STEPS = ['选照片', '排顺序', '选风格', '文字样式', '配封面', '生成'];

const DEFAULT_TYPO: AlbumTypography = { titleFont: 'serif', bodyPosition: 'bottom', bodySize: 'md' };

export default function AlbumEditor() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast, openDrawer } = useApp();
  const albumQuery = useQuery({ queryKey: ['album', id], queryFn: () => api.album(id!), enabled: isEdit });

  const [step, setStep] = useState(1);
  const [hydrated, setHydrated] = useState(!isEdit);
  const [title, setTitle] = useState('');
  const [ids, setIds] = useState<string[]>([]);
  const [style, setStyle] = useState<AlbumStyle>('editorial');
  const [typo, setTypo] = useState<AlbumTypography>(DEFAULT_TYPO);
  const [coverId, setCoverId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [knownPhotos, setKnownPhotos] = useState<Record<string, Photo>>({});
  const [posEdit, setPosEdit] = useState<{ id: string; value: string } | null>(null);
  const dragIndex = useRef<number | null>(null);

  useEffect(() => {
    if (!isEdit || !albumQuery.data || hydrated) return;
    const album = albumQuery.data.album;
    setTitle(album.title);
    setIds(album.photoIds);
    setStyle(album.stylePreset);
    setTypo(album.typography);
    setCoverId(album.coverPhotoId);
    setHydrated(true);
  }, [isEdit, albumQuery.data, hydrated]);

  const photosQuery = useQuery({
    queryKey: ['photos-by-ids', ids.join(',')],
    queryFn: () => api.photosByIds(ids),
    enabled: ids.length > 0,
  });

  useEffect(() => {
    if (!photosQuery.data) return;
    setKnownPhotos((prev) => {
      const next = { ...prev };
      for (const photo of photosQuery.data.items) next[photo.id] = photo;
      return next;
    });
  }, [photosQuery.data]);

  const orderedPhotos = useMemo(
    () => ids.map((photoId) => knownPhotos[photoId]).filter((p): p is Photo => Boolean(p)),
    [ids, knownPhotos],
  );
  const coverPhoto = coverId ? knownPhotos[coverId] : undefined;

  const pickPhotos = () => {
    openDrawer({
      mode: 'select',
      selected: ids,
      title: '选择影集照片',
      sourceModule: 'album',
      onConfirm: (photos) => {
        setKnownPhotos((prev) => {
          const next = { ...prev };
          for (const photo of photos) next[photo.id] = photo;
          return next;
        });
        const nextIds = photos.map((photo) => photo.id);
        setIds(nextIds);
        if (!coverId || !nextIds.includes(coverId)) setCoverId(nextIds[0] ?? null);
      },
    });
  };

  const move = (from: number, to: number) => {
    setIds((prev) => moveItem(prev, from, to));
  };

  const applyPosition = (photoId: string, raw: string) => {
    const from = ids.indexOf(photoId);
    const target = parsePosition(raw, ids.length);
    if (from !== -1 && target !== null) move(from, target - 1);
    setPosEdit(null);
  };

  const sortByTakenAt = () => {
    setIds((prev) =>
      [...prev].sort((a, b) => (knownPhotos[a]?.takenAt ?? '').localeCompare(knownPhotos[b]?.takenAt ?? '')),
    );
  };

  const save = async () => {
    if (ids.length === 0) {
      setStep(1);
      toast('先选一张照片', 'error');
      return;
    }
    if (!title.trim()) {
      setStep(6);
      toast('给影集起个标题', 'error');
      return;
    }
    setSaving(true);
    try {
      if (isEdit && id) {
        await api.updateAlbum(id, {
          title: title.trim(),
          photoIds: ids,
          coverPhotoId: coverId,
          stylePreset: style,
          typography: typo,
        });
        await queryClient.invalidateQueries();
        toast('影集已更新');
        navigate(`/albums/${id}`);
      } else {
        const album = await api.createAlbum({
          title: title.trim(),
          photoIds: ids,
          coverPhotoId: coverId ?? undefined,
          stylePreset: style,
          typography: typo,
        });
        await queryClient.invalidateQueries();
        toast('影集已生成');
        navigate(`/albums/${album.id}`);
      }
    } catch (err) {
      toast((err as ApiError).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  if (isEdit && albumQuery.isLoading) {
    return (
      <div className="page">
        <div className="center-note">
          <span className="spinner" />
        </div>
      </div>
    );
  }

  const canNext = step < 6;

  return (
    <div className="page editor-page">
      <div className="page-inner editor-inner">
        <header className="editor-head">
          <div>
            <p className="eyebrow">影集 · {isEdit ? '编辑' : '新建'}</p>
            <h1>{isEdit ? '修改这本册子' : '做一本册子'}</h1>
          </div>
          <div className="editor-head-actions">
            <Link to={isEdit && id ? `/albums/${id}` : '/albums'} className="btn text small">
              取消
            </Link>
          </div>
        </header>

        <nav className="steps" aria-label="编辑步骤">
          {STEPS.map((label, index) => {
            const number = index + 1;
            return (
              <button
                key={label}
                className={`step ${step === number ? 'active' : ''} ${step > number ? 'done' : ''}`}
                onClick={() => setStep(number)}
              >
                <i>{step > number ? '✓' : number}</i>
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="editor-body">
          {step === 1 && (
            <section className="editor-panel">
              <div className="panel-head">
                <h2>选照片</h2>
                <button className="btn ghost small" onClick={pickPhotos}>
                  {ids.length > 0 ? '重新选择' : '打开照片库'}
                </button>
              </div>
              {ids.length === 0 ? (
                <button className="pick-empty" onClick={pickPhotos}>
                  <span>＋</span>
                  从照片库挑选照片
                </button>
              ) : (
                <div className="pick-grid">
                  {orderedPhotos.map((photo) => (
                    <div className="pick-cell" key={photo.id}>
                      <img src={thumbUrl(photo, '240')} alt={photo.originalName} />
                    </div>
                  ))}
                </div>
              )}
              <p className="muted small">已选 {ids.length} 张。同一张照片只会存一份，影集只是引用它。</p>
            </section>
          )}

          {step === 2 && (
            <section className="editor-panel">
              <div className="panel-head">
                <h2>排顺序</h2>
                <button className="btn ghost small" onClick={sortByTakenAt}>
                  按拍摄时间排序
                </button>
              </div>
              <p className="muted small">拖动照片调整阅读顺序；单击照片可直接输入它要排在第几位。</p>
              <div className="order-grid">
                {orderedPhotos.map((photo, index) => (
                  <div
                    key={photo.id}
                    className={`order-thumb ${posEdit?.id === photo.id ? 'editing' : ''}`}
                    draggable={posEdit?.id !== photo.id}
                    onDragStart={() => {
                      dragIndex.current = index;
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIndex.current !== null) move(dragIndex.current, index);
                      dragIndex.current = null;
                    }}
                    onClick={() => {
                      if (posEdit) return;
                      setPosEdit({ id: photo.id, value: String(index + 1) });
                    }}
                    title="拖动排序，或单击输入位置"
                  >
                    <img src={thumbUrl(photo, '240')} alt={photo.originalName} />
                    {posEdit?.id === photo.id ? (
                      <input
                        className="order-pos-input"
                        type="number"
                        min={1}
                        max={orderedPhotos.length}
                        value={posEdit.value}
                        autoFocus
                        aria-label="输入新的位置"
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setPosEdit({ id: photo.id, value: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.currentTarget.blur();
                          if (e.key === 'Escape') setPosEdit(null);
                        }}
                        onBlur={() => applyPosition(photo.id, posEdit.value)}
                      />
                    ) : (
                      <span className="order-badge">{index + 1}</span>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {step === 3 && (
            <section className="editor-panel">
              <div className="panel-head">
                <h2>选风格</h2>
              </div>
              <p className="muted small">四套预设，用已选照片实时套用预览。</p>
              <div className="style-grid">
                {(Object.keys(STYLE_PRESETS) as AlbumStyle[]).map((key) => {
                  const preset = STYLE_PRESETS[key];
                  return (
                    <button
                      key={key}
                      className={`style-card ${style === key ? 'selected' : ''}`}
                      onClick={() => setStyle(key)}
                    >
                      <div className="style-preview" style={{ background: preset.background, color: preset.ink }}>
                        {orderedPhotos[0] ? (
                          <img src={thumbUrl(orderedPhotos[0], '640')} alt="" />
                        ) : (
                          <span className="preview-blank" />
                        )}
                        <div className="preview-caption" style={{ color: preset.ink }}>
                          {preset.label} · {title || '未命名'}
                        </div>
                      </div>
                      <div className="style-meta">
                        <h3>{preset.label}</h3>
                        <p className="muted small">{preset.description}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {step === 4 && (
            <section className="editor-panel">
              <div className="panel-head">
                <h2>文字样式</h2>
              </div>
              <div className="typo-grid">
                <div className="typo-controls">
                  <div className="field">
                    <span>标题字体</span>
                    <div className="chips">
                      {(
                        [
                          ['serif', '衬线'],
                          ['sans', '无衬线'],
                        ] as [TitleFont, string][]
                      ).map(([value, label]) => (
                        <button
                          key={value}
                          className={`chip ${typo.titleFont === value ? 'active' : ''}`}
                          onClick={() => setTypo({ ...typo, titleFont: value })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="field">
                    <span>正文位置</span>
                    <div className="chips">
                      {(
                        [
                          ['bottom', '页脚'],
                          ['side', '侧边'],
                          ['top', '页眉'],
                        ] as [BodyPosition, string][]
                      ).map(([value, label]) => (
                        <button
                          key={value}
                          className={`chip ${typo.bodyPosition === value ? 'active' : ''}`}
                          onClick={() => setTypo({ ...typo, bodyPosition: value })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="field">
                    <span>正文字号</span>
                    <div className="chips">
                      {(
                        [
                          ['sm', '小'],
                          ['md', '中'],
                          ['lg', '大'],
                        ] as [BodySize, string][]
                      ).map(([value, label]) => (
                        <button
                          key={value}
                          className={`chip ${typo.bodySize === value ? 'active' : ''}`}
                          onClick={() => setTypo({ ...typo, bodySize: value })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div
                  className="typo-preview"
                  style={{
                    background: STYLE_PRESETS[style].background,
                    color: STYLE_PRESETS[style].ink,
                  }}
                >
                  <h3 style={{ fontFamily: typo.titleFont === 'serif' ? 'var(--serif)' : 'var(--sans)' }}>
                    {title || '影集标题'}
                  </h3>
                  {orderedPhotos[0] && <img src={thumbUrl(orderedPhotos[0], '640')} alt="" />}
                  <p
                    className={`typo-caption size-${typo.bodySize} pos-${typo.bodyPosition}`}
                    style={{ fontFamily: typo.titleFont === 'serif' ? 'var(--serif)' : 'var(--sans)' }}
                  >
                    照片下的随笔会以这样的字号与位置出现。
                  </p>
                </div>
              </div>
            </section>
          )}

          {step === 5 && (
            <section className="editor-panel">
              <div className="panel-head">
                <h2>配封面</h2>
              </div>
              <p className="muted small">封面是影集在书架上的样子。</p>
              <div className="cover-layout">
                <div className={`cover-preview style-${style}`}>
                  {coverPhoto ? (
                    <img src={thumbUrl(coverPhoto, '640')} alt="封面" />
                  ) : (
                    <span className="cover-empty">尚未选择封面</span>
                  )}
                  <span className="cover-title">{title || '未命名影集'}</span>
                </div>
                <div className="cover-choices">
                  {orderedPhotos.map((photo) => (
                    <button
                      key={photo.id}
                      className={`cover-choice ${coverId === photo.id ? 'selected' : ''}`}
                      onClick={() => setCoverId(photo.id)}
                    >
                      <img src={thumbUrl(photo, '240')} alt="" />
                    </button>
                  ))}
                </div>
              </div>
            </section>
          )}

          {step === 6 && (
            <section className="editor-panel">
              <div className="panel-head">
                <h2>生成</h2>
              </div>
              <div className="final-grid">
                <div className="final-form">
                  <div className="field">
                    <span>影集标题</span>
                    <input
                      className="input"
                      value={title}
                      maxLength={40}
                      placeholder="例如：八月在海边"
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </div>
                  <dl className="final-summary">
                    <div>
                      <dt>照片</dt>
                      <dd>{ids.length} 张</dd>
                    </div>
                    <div>
                      <dt>风格</dt>
                      <dd>{STYLE_PRESETS[style].label}</dd>
                    </div>
                    <div>
                      <dt>标题字体</dt>
                      <dd>{typo.titleFont === 'serif' ? '衬线' : '无衬线'}</dd>
                    </div>
                    <div>
                      <dt>正文</dt>
                      <dd>
                        {typo.bodyPosition === 'bottom' ? '页脚' : typo.bodyPosition === 'side' ? '侧边' : '页眉'} ·{' '}
                        {typo.bodySize === 'sm' ? '小' : typo.bodySize === 'md' ? '中' : '大'}
                      </dd>
                    </div>
                  </dl>
                  <button className="btn" disabled={saving} onClick={() => void save()}>
                    {saving ? '正在写入…' : isEdit ? '保存修改' : '生成影集'}
                  </button>
                </div>
                <div className={`cover-preview small style-${style}`}>
                  {coverPhoto ? (
                    <img src={thumbUrl(coverPhoto, '640')} alt="封面" />
                  ) : (
                    <span className="cover-empty">尚未选择封面</span>
                  )}
                  <span className="cover-title">{title || '未命名影集'}</span>
                </div>
              </div>
            </section>
          )}
        </div>

        <footer className="editor-foot">
          <button className="btn ghost small" disabled={step === 1} onClick={() => setStep((s) => Math.max(1, s - 1))}>
            上一步
          </button>
          <span className="muted small">
            {step} / 6 · {ids.length} 张照片
          </span>
          <button
            className="btn small"
            disabled={!canNext}
            onClick={() => setStep((s) => Math.min(6, s + 1))}
          >
            下一步
          </button>
        </footer>
      </div>
    </div>
  );
}
