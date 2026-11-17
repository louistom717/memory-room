import { Link } from 'react-router-dom';

export default function WallPage() {
  return (
    <div className="page">
      <div className="page-inner page-pad">
        <p className="eyebrow">随心贴</p>
        <h1 style={{ fontSize: 34, marginTop: 10 }}>墙</h1>
        <p className="muted" style={{ marginTop: 12 }}>
          随心贴正在搭建中。
        </p>
        <Link to="/" className="btn ghost small" style={{ marginTop: 24 }}>
          回首页
        </Link>
      </div>
    </div>
  );
}
