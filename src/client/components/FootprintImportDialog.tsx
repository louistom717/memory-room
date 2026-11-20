import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../api.ts';
import { useApp } from '../state.ts';
import type { ImportJobView } from '../../shared/types.ts';
import { buildImportFootprintPrompt } from '../../shared/importFootprint.ts';

export interface FootprintImportDialogProps {
  job: ImportJobView;
  onClose: () => void;
}

/**
 * 一批照片导入完成后只弹一次：列出识别到的城市，勾选确认才写入足迹；
 * 没有识别到任何城市时同样弹窗说明原因，不静默跳过。
 */
export function FootprintImportDialog({ job, onClose }: FootprintImportDialogProps) {
  const prompt = useMemo(() => buildImportFootprintPrompt(job), [job]);
  const [checked, setChecked] = useState<string[]>(() =>
    (prompt?.cities ?? []).map((city) => city.cityCode),
  );
  const [busy, setBusy] = useState(false);
  const { toast } = useApp();
  const queryClient = useQueryClient();

  if (!prompt) return null;

  const toggle = (cityCode: string) => {
    setChecked((current) =>
      current.includes(cityCode)
        ? current.filter((code) => code !== cityCode)
        : [...current, cityCode],
    );
  };

  const confirm = async () => {
    const selected = prompt.cities.filter((city) => checked.includes(city.cityCode));
    if (selected.length === 0 || busy) return;
    setBusy(true);
    try {
      await api.applyImportLocations(
        selected.map((city) => ({ cityCode: city.cityCode, photoIds: city.photoIds })),
      );
      await queryClient.invalidateQueries({ queryKey: ['locations'] });
      void queryClient.invalidateQueries({ queryKey: ['home'] });
      toast(`已点亮 ${selected.length} 座城市`);
      onClose();
    } catch (err) {
      toast(`写入足迹失败：${(err as Error).message}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="scrim above-drawer" onClick={onClose} />
      <div className="modal footprint-import-modal" role="dialog" aria-modal="true" aria-label="点亮足迹城市">
        <h3>{prompt.title}</h3>
        <p className="footprint-import-intro">{prompt.intro}</p>

        {prompt.cities.length > 0 && (
          <ul className="footprint-import-list">
            {prompt.cities.map((city) => (
              <li key={city.cityCode}>
                <label>
                  <input
                    type="checkbox"
                    checked={checked.includes(city.cityCode)}
                    onChange={() => toggle(city.cityCode)}
                  />
                  <span className="footprint-import-city">
                    <strong>{city.cityName}</strong>
                    <span className="muted">
                      {city.province ? `${city.province} · ` : ''}
                      {city.match === 'boundary' ? '按拍摄点落在行政边界内' : '按拍摄点距城市中心 50 公里内'}
                      {city.visits.length > 0 ? ` · ${city.visits.join('、')}` : ''}
                    </span>
                  </span>
                  <span className="footprint-import-count">{city.photoCount} 张</span>
                </label>
              </li>
            ))}
          </ul>
        )}

        <ul className="footprint-import-notes">
          {prompt.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>

        <div className="modal-actions">
          <button className="btn ghost small" onClick={onClose}>
            {prompt.cities.length > 0 ? '暂不点亮' : '知道了'}
          </button>
          {prompt.cities.length > 0 && (
            <button className="btn small" disabled={busy || checked.length === 0} onClick={() => void confirm()}>
              {busy ? '正在写入…' : `点亮选中的 ${checked.length} 座城市`}
            </button>
          )}
        </div>
      </div>
    </>
  );
}
