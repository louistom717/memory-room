import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.ts';
import { formatBytes } from '../lib/format.ts';
import '../styles/settings.css';

export default function SettingsPage() {
  const { bootstrap, toast, refresh } = useApp();
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState<{ fileName: string; bytes: number } | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreResult, setRestoreResult] = useState<{ warnings: string[]; rollbackDir: string | null } | null>(
    null,
  );
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const runExport = async () => {
    setExporting(true);
    setExported(null);
    try {
      const result = await api.exportBackup();
      const link = document.createElement('a');
      link.href = result.downloadUrl;
      link.download = result.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setExported({ fileName: result.fileName, bytes: result.bytes });
      toast('备份包已开始下载');
    } catch (err) {
      toast((err as ApiError).message, 'error');
    } finally {
      setExporting(false);
    }
  };

  const runRestore = async (file: File) => {
    if (!window.confirm('恢复会用备份包替换当前全部数据。当前数据会保留一份回滚副本，确定继续吗？')) {
      if (fileRef.current) fileRef.current.value = '';
      return;
    }
    setRestoring(true);
    setRestoreError(null);
    setRestoreResult(null);
    try {
      const result = await api.restoreBackup(file);
      setRestoreResult({ warnings: result.warnings, rollbackDir: result.rollbackDir });
      refresh();
      toast('备份已恢复，刷新页面后生效');
    } catch (err) {
      setRestoreError((err as ApiError).message);
    } finally {
      setRestoring(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="page settings-page">
      <div className="page-inner settings-inner">
        <p className="eyebrow">数据</p>
        <h1>备份与恢复</h1>
        <p className="settings-lead">
          所有照片与文字都在这台电脑的数据目录里。备份包是一个 zip，直接下载到浏览器默认的下载目录；它不会写回数据目录，所以数据目录永远是干净、不膨胀的。
        </p>

        {bootstrap?.readOnly && (
          <div className="alert-bar">
            <span>数据文件损坏，应用处于只读模式。恢复备份前不会写入任何数据。</span>
          </div>
        )}
        {bootstrap && bootstrap.alerts.length > 0 && (
          <div className="settings-alerts">
            {bootstrap.alerts.map((alert, index) => (
              <p key={index}>{alert.message}</p>
            ))}
          </div>
        )}

        <section className="settings-block">
          <div className="settings-block-head">
            <h2>导出备份</h2>
            <span className="muted small">{bootstrap ? `${bootstrap.counts.photos} 张照片` : ''}</span>
          </div>
          <p className="muted">
            打包 app.json、library 下的全部 JSON、原图与缩略图。导出期间请保持页面打开。
          </p>
          <div className="settings-actions">
            <button className="btn" disabled={exporting} onClick={() => void runExport()}>
              {exporting ? '正在打包…' : '导出备份并下载'}
            </button>
            {exported && (
              <span className="settings-hint">
                {exported.fileName} · {formatBytes(exported.bytes)}
              </span>
            )}
          </div>
        </section>

        <section className="settings-block">
          <div className="settings-block-head">
            <h2>从备份恢复</h2>
          </div>
          <p className="muted">
            选择一个备份 zip。会先校验文件齐全、JSON 可解析、抽样照片可读；通过后才替换数据，并把当前数据保留为回滚副本。
          </p>
          <div className="settings-actions">
            <button className="btn ghost" disabled={restoring} onClick={() => fileRef.current?.click()}>
              {restoring ? '正在恢复…' : '选择备份文件'}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".zip,application/zip"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void runRestore(file);
              }}
            />
          </div>
          {restoreError && <p className="settings-error">恢复失败：{restoreError}（当前数据未改动）</p>}
          {restoreResult && (
            <div className="settings-success">
              <p>恢复完成。刷新页面后生效。</p>
              {restoreResult.rollbackDir && <p className="muted small">回滚副本：{restoreResult.rollbackDir}</p>}
              {restoreResult.warnings.length > 0 && (
                <ul>
                  {restoreResult.warnings.map((warning, index) => (
                    <li key={index}>{warning}</li>
                  ))}
                </ul>
              )}
              <button className="btn small" onClick={() => window.location.reload()}>
                刷新页面
              </button>
            </div>
          )}
        </section>

        <section className="settings-block">
          <div className="settings-block-head">
            <h2>数据目录</h2>
          </div>
          <p className="settings-path">{bootstrap?.dataDir ?? './data'}</p>
          <p className="muted">
            也可以直接整包拷贝这个目录完成备份；把整个目录放回新位置后，用 <code>MEMORY_DATA_DIR</code>{' '}
            指向它启动即可继续使用。
          </p>
        </section>

        <footer className="settings-foot">
          <Link to="/" className="btn text small">
            回首页
          </Link>
          <span className="muted small">运行期不联网 · 照片与文字只在本机</span>
        </footer>
      </div>
    </div>
  );
}
