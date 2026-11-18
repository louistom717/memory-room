import type { CSSProperties } from 'react';
import type { AlbumSpineLook } from '../../shared/albumSpine.ts';
import { OPEN_BOOK_DURATION } from '../../shared/albumSpine.ts';

export interface OpeningRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface OpeningBookState {
  look: AlbumSpineLook;
  rect: OpeningRect;
  /** 用来强制重新挂载动画 */
  key: string;
}

interface Props {
  state: OpeningBookState;
}

/**
 * 开书转场：600ms 内把书架上的书完全抽出、放大到主体尺寸、
 * 视角转为俯视并翻开成左右双页。结束后由调用方直接进入阅读页。
 */
export function BookOpening({ state }: Props) {
  const { look, rect } = state;
  const targetWidth = Math.min(Math.round(window.innerWidth * 0.9), 980);
  const targetHeight = Math.min(Math.round(window.innerHeight * 0.72), 620);
  const targetTop = Math.max(20, Math.round((window.innerHeight - targetHeight) / 2));
  const targetLeft = Math.max(20, Math.round((window.innerWidth - targetWidth) / 2));

  const style = {
    '--open-top': `${rect.top}px`,
    '--open-left': `${rect.left}px`,
    '--open-width': `${rect.width}px`,
    '--open-height': `${rect.height}px`,
    '--open-target-top': `${targetTop}px`,
    '--open-target-left': `${targetLeft}px`,
    '--open-target-width': `${targetWidth}px`,
    '--open-target-height': `${targetHeight}px`,
    '--open-tone': look.tone,
    '--open-ink': look.ink,
    '--open-accent': look.accent,
    '--open-duration': `${OPEN_BOOK_DURATION}ms`,
  } as CSSProperties;

  return (
    <div className="book-opening" style={style} aria-hidden="true">
      <div className="book-opening-book">
        <div className="book-opening-page left" />
        <div className="book-opening-page right" />
        <div className="book-opening-cover">
          <span className="book-opening-title">{look.title}</span>
          <span className="book-opening-rule" />
        </div>
      </div>
    </div>
  );
}
