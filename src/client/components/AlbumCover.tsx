import { COVER_PRESETS, coverTexts } from '../../shared/coverPresets.ts';
import type { CoverPreset } from '../../shared/types.ts';

export default function AlbumCover({
  preset,
  title,
  photoId,
  photoCount = 0,
  className = '',
}: {
  preset: CoverPreset;
  title: string;
  photoId?: string | null;
  photoCount?: number;
  className?: string;
}) {
  const meta = COVER_PRESETS[preset];
  const text = coverTexts(preset, title, photoCount);

  return (
    <div className={`album-cover-art cover-${preset} ${className}`.trim()} data-cover-preset={preset}>
      {photoId ? (
        <img className="cover-subject" src={`/media/thumb/${photoId}/1600`} alt="" />
      ) : (
        <div className="cover-placeholder" aria-label={meta.placeholder}>
          <span>{meta.placeholder}</span>
        </div>
      )}
      <span className="cover-wash" aria-hidden="true" />
      <span className="cover-monogram" aria-hidden="true">
        {text.monogram}
      </span>
      <span className="cover-masthead">{text.masthead}</span>
      {text.kicker ? <span className="cover-kicker">{text.kicker}</span> : null}
      <span className="cover-main-title">{text.title}</span>
      <span className="cover-columns">
        {text.columns.map((line) => (
          <span key={line}>{line}</span>
        ))}
      </span>
      {text.credit ? <span className="cover-credit">{text.credit}</span> : null}
    </div>
  );
}
