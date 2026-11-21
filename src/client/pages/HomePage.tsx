import { useState, type CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, thumbUrl } from '../api.ts';
import { useApp } from '../state.ts';
import { excerpt, formatDateCN, formatShortDate, greetingFor, weekdayCN } from '../lib/format.ts';
import { DEFAULT_APP_NAME } from '../../shared/appDefaults.ts';
import {
  HOME_BACKGROUND_KEY,
  HOME_BACKGROUND_OFFSET_X_KEY,
  HOME_BACKGROUND_OFFSET_Y_KEY,
  HOME_BACKGROUND_SCALE_KEY,
  HOME_BACKGROUND_TRANSPARENCY_KEY,
  homeBackgroundCss,
  homeBackgroundIsDark,
  parseHomeBackground,
  parseHomeBackgroundOffset,
  parseHomeBackgroundScale,
  parseHomeBackgroundTransparency,
} from '../../shared/homeBackground.ts';
import HomeBackdrop from '../components/HomeBackdrop.tsx';
import '../styles/home.css';

export default function HomePage() {
  const navigate = useNavigate();
  const { bootstrap, openDrawer, openViewer, openNote } = useApp();
  const homeQuery = useQuery({ queryKey: ['home'], queryFn: api.home });
  const home = homeQuery.data;

  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(
    today.getDate(),
  ).padStart(2, '0')}`;
  const isEmpty = Boolean(home && home.counts.photos === 0 && home.counts.notes === 0);
  const [background] = useState(() => {
    try {
      return parseHomeBackground(window.localStorage.getItem(HOME_BACKGROUND_KEY));
    } catch {
      return parseHomeBackground(null);
    }
  });
  const [backgroundTransparency] = useState(() => {
    try {
      return parseHomeBackgroundTransparency(
        window.localStorage.getItem(HOME_BACKGROUND_TRANSPARENCY_KEY),
      );
    } catch {
      return parseHomeBackgroundTransparency(null);
    }
  });
  const [backgroundScale] = useState(() => {
    try {
      return parseHomeBackgroundScale(window.localStorage.getItem(HOME_BACKGROUND_SCALE_KEY));
    } catch {
      return parseHomeBackgroundScale(null);
    }
  });
  const [backgroundOffsetX] = useState(() => {
    try {
      return parseHomeBackgroundOffset(window.localStorage.getItem(HOME_BACKGROUND_OFFSET_X_KEY));
    } catch {
      return parseHomeBackgroundOffset(null);
    }
  });
  const [backgroundOffsetY] = useState(() => {
    try {
      return parseHomeBackgroundOffset(window.localStorage.getItem(HOME_BACKGROUND_OFFSET_Y_KEY));
    } catch {
      return parseHomeBackgroundOffset(null);
    }
  });
  const dark = homeBackgroundIsDark(background);

  return (
    <div
      className={`page home home-bg-${background.kind}${dark ? ' home-dark' : ''}`}
      style={
        background.kind === 'preset'
          ? ({ background: homeBackgroundCss(background) } as CSSProperties)
          : undefined
      }
    >
      <HomeBackdrop
        background={background}
        transparency={backgroundTransparency}
        scale={backgroundScale}
        offsetX={backgroundOffsetX}
        offsetY={backgroundOffsetY}
      />
      <div className="page-inner home-inner">
        {bootstrap && (bootstrap.readOnly || bootstrap.alerts.length > 0) && (
          <div className="alert-bar">
            <span>
              {bootstrap.readOnly
                ? '数据文件损坏，应用已进入只读模式，数据未被清空。'
                : bootstrap.alerts[0]?.message}
            </span>
            <Link to="/settings" className="btn ghost small">
              去恢复备份
            </Link>
          </div>
        )}

        <header className="home-hero">
          <p className="eyebrow">
            {formatDateCN(todayKey)} · {weekdayCN(todayKey)}
          </p>
          <h1>
            {greetingFor()}，{bootstrap?.app.appName ?? DEFAULT_APP_NAME}
          </h1>
          <p className="hero-sub">这里放着你的照片，和照片没有说完的话。</p>
        </header>

        {isEmpty && (
          <div className="home-empty">
            <button className="empty-cta" onClick={() => openDrawer({})}>
              <span className="empty-plus">＋</span>
              <span>导入第一张照片</span>
            </button>
            <p className="muted small">照片只存一份；之后影集、随心贴和足迹都从这里引用它。</p>
          </div>
        )}

        <section className="home-entries" aria-label="模块入口">
          <Link to="/albums" className="entry entry-albums">
            <div className="entry-top">
              <span className="eyebrow">影集</span>
              <span className="entry-arrow">↗</span>
            </div>
            <div className="entry-paper">
              <span className="paper-sheet back" />
              <span className="paper-sheet mid" />
              <span className="paper-sheet front">
                <i>Album</i>
              </span>
            </div>
            <h2>影集</h2>
            <p className="entry-desc">
              {home && home.counts.albums > 0
                ? `书架上放着 ${home.counts.albums} 本册子`
                : '把一段时间的照片，装订成一本杂志'}
            </p>
          </Link>

          <Link to="/wall" className="entry entry-wall">
            <div className="entry-top">
              <span className="eyebrow">随心贴</span>
              <span className="entry-arrow">↗</span>
            </div>
            <div className="entry-cork">
              <span className="cork-note n1">今天</span>
              <span className="cork-note n2" />
              <span className="cork-polaroid" />
            </div>
            <h2>随心贴</h2>
            <p className="entry-desc">便签、拍立得，随手贴在一面墙上</p>
          </Link>

          <Link to="/calendar" className="entry entry-calendar">
            <div className="entry-top">
              <span className="eyebrow">日历</span>
              <span className="entry-arrow">↗</span>
            </div>
            <div className="entry-cal">
              <span className="cal-title">NOV</span>
              <div className="cal-grid">
                {Array.from({ length: 28 }).map((_, i) => (
                  <i key={i} className={i % 9 === 3 ? 'dot' : ''} />
                ))}
              </div>
            </div>
            <h2>日历</h2>
            <p className="entry-desc">
              {home && home.reminders.length > 0
                ? `${home.reminders.length} 个日子正在靠近`
                : '去年的今天，和每年这一天的提醒'}
            </p>
          </Link>

          <Link to="/footprint" className="entry entry-footprint">
            <div className="entry-top">
              <span className="eyebrow">足迹</span>
              <span className="entry-arrow">↗</span>
            </div>
            <div className="entry-dots">
              <span className="map-dot d1" />
              <span className="map-dot d2" />
              <span className="map-dot d3" />
              <span className="map-line l1" />
              <span className="map-line l2" />
            </div>
            <h2>足迹</h2>
            <p className="entry-desc">
              {home && home.footprint.litCount > 0
                ? `已点亮 ${home.footprint.litCount} 座城市${
                    home.footprint.lastCity ? ` · ${home.footprint.lastCity}` : ''
                  }`
                : '在地图上点亮去过的城市'}
            </p>
          </Link>

          <button className="entry entry-library" onClick={() => openDrawer({})}>
            <div>
              <span className="eyebrow">照片库</span>
              <h2>照片库</h2>
            </div>
            <span className="library-count">
              {home ? `${home.counts.photos} 张照片` : '打开抽屉'} <i>＋</i>
            </span>
          </button>
        </section>

        {home && home.recentPhotos.length > 0 && (
          <section className="home-section">
            <div className="section-head">
              <h3>最近导入</h3>
              <button className="btn text small" onClick={() => openDrawer({})}>
                打开照片库
              </button>
            </div>
            <div className="photo-strip">
              {home.recentPhotos.map((photo) => (
                <button key={photo.id} className="strip-photo" onClick={() => openViewer(photo.id)}>
                  <img src={thumbUrl(photo, '640')} alt={photo.originalName} loading="lazy" />
                  <span>{formatShortDate(photo.takenAt)}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {Boolean(home?.recentNotes.length || home?.reminders.length) && (
          <section className="home-lower">
            {home && home.recentNotes.length > 0 && (
              <div className="home-notes">
                <div className="section-head">
                  <h3>最近写的随笔</h3>
                </div>
                {home.recentNotes.map((note) => (
                  <button key={note.id} className="home-note" onClick={() => openNote(note.id)}>
                    <p>{excerpt(note.text, 64)}</p>
                    <span>{formatShortDate(note.updatedAt)}</span>
                  </button>
                ))}
              </div>
            )}
            {home && home.reminders.length > 0 && (
              <div className="home-reminders">
                <div className="section-head">
                  <h3>即将到来的日子</h3>
                  <Link to="/calendar" className="btn text small">
                    日历
                  </Link>
                </div>
                {home.reminders.map((item) => (
                  <button
                    key={item.noteId}
                    className="home-reminder"
                    onClick={() => navigate(`/calendar?date=${item.nextDate}`)}
                  >
                    <span className="reminder-date">
                      {item.month} 月 {item.day} 日
                      <i>{item.daysAhead === 0 ? '就是今天' : `${item.daysAhead} 天后`}</i>
                    </span>
                    <span className="reminder-text">{excerpt(item.noteText, 46)}</span>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        <footer className="home-foot">
          <Link to="/settings" className="btn text small">
            备份与恢复
          </Link>
          <span className="muted small">断网也能打开 · 数据都在本机</span>
        </footer>
      </div>
    </div>
  );
}
