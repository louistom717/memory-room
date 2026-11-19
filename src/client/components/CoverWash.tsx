/**
 * 封面渐变叠加层：编辑画布、阅读页与封面预设共用同一个图层组件，
 * 具体渐变值由 albums.css 里 `.cover-<preset> .cover-wash` 定义，避免两处各写一份。
 */
export default function CoverWash() {
  return <span className="cover-wash" aria-hidden="true" />;
}
