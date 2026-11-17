import { Link } from 'react-router-dom';

export default function AlbumsPage() {
  return (
    <div className="page">
      <div className="page-inner page-pad">
        <p className="eyebrow">影集</p>
        <h1 style={{ fontSize: 34, marginTop: 10 }}>书架</h1>
        <p className="muted" style={{ marginTop: 12 }}>
          影集功能正在搭建中。
        </p>
        <Link to="/" className="btn ghost small" style={{ marginTop: 24 }}>
          回首页
        </Link>
      </div>
    </div>
  );
}
