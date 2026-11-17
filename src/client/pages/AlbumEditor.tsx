import { Link } from 'react-router-dom';

export default function AlbumEditor() {
  return (
    <div className="page">
      <div className="page-inner page-pad">
        <p className="eyebrow">影集</p>
        <h1 style={{ fontSize: 34, marginTop: 10 }}>编辑影集</h1>
        <p className="muted" style={{ marginTop: 12 }}>
          影集编辑流程正在搭建中。
        </p>
        <Link to="/albums" className="btn ghost small" style={{ marginTop: 24 }}>
          回书架
        </Link>
      </div>
    </div>
  );
}
