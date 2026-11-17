import { Link } from 'react-router-dom';

export default function SettingsPage() {
  return (
    <div className="page">
      <div className="page-inner page-pad">
        <p className="eyebrow">数据</p>
        <h1 style={{ fontSize: 34, marginTop: 10 }}>备份与恢复</h1>
        <p className="muted" style={{ marginTop: 12 }}>
          备份与恢复界面正在搭建中。
        </p>
        <Link to="/" className="btn ghost small" style={{ marginTop: 24 }}>
          回首页
        </Link>
      </div>
    </div>
  );
}
