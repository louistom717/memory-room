import { Link } from 'react-router-dom';

export default function AlbumReader() {
  return (
    <div className="page">
      <div className="page-inner page-pad">
        <p className="eyebrow">影集</p>
        <h1 style={{ fontSize: 34, marginTop: 10 }}>阅读器</h1>
        <p className="muted" style={{ marginTop: 12 }}>
          阅读器正在搭建中。
        </p>
        <Link to="/albums" className="btn ghost small" style={{ marginTop: 24 }}>
          回书架
        </Link>
      </div>
    </div>
  );
}
