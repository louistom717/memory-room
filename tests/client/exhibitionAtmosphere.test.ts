import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const page = readFileSync(new URL('../../src/client/pages/ExhibitionPage.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/client/styles/exhibition.css', import.meta.url), 'utf8');

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  return match?.[1] ?? '';
}

describe('展馆全局：动效时长与缓动', () => {
  it('所有动画与过渡时长都不超过 300ms', () => {
    const durations: number[] = [];
    for (const match of css.matchAll(/(?:animation|transition):[^;]*?(\d+)ms/g)) {
      durations.push(Number(match[1]));
    }
    expect(durations.length).toBeGreaterThan(10);
    expect(Math.max(...durations)).toBeLessThanOrEqual(300);
  });

  it('放大与转场用缓动曲线，没有线性硬切', () => {
    expect(rule('.ex-room-scene')).toMatch(/transition:\s*transform\s*300ms\s+cubic-bezier/);
    expect(rule('.ex-spotlight')).toMatch(/animation:\s*ex-fade\s+280ms/);
    expect(rule('.ex-spotlight-inner')).toMatch(/animation:\s*ex-zoom\s+280ms/);
    expect(rule('.ex-art-info')).toMatch(/animation:\s*ex-info-in\s+180ms/);
    expect(css).toContain('@keyframes ex-fade');
    expect(css).toContain('@keyframes ex-zoom');
    expect(css).not.toMatch(/\d{4,}ms/);
  });

  it('进馆镜头动画与漫游转向都在 300ms 内完成，不会突兀', () => {
    expect(rule('.ex-stage-wall.is-entering')).toMatch(/ex-camera-in\s+300ms/);
    expect(rule('.ex-room.is-entering')).toMatch(/ex-camera-in\s+300ms/);
    expect(page).toContain('window.setTimeout(() => setEntering(false), 320)');
  });
});

describe('展馆全局：半透明白色极简 UI', () => {
  it('底部导航、漫游提示与音乐条都用半透明白底和背景模糊', () => {
    expect(rule('.ex-fp-nav')).toMatch(/background:\s*rgba\(255,\s*255,\s*255,\s*0\.42\)/);
    expect(rule('.ex-fp-nav')).toMatch(/backdrop-filter/);
    expect(rule('.ex-room-hint')).toMatch(/background:\s*rgba\(255,\s*255,\s*255,\s*0\.4\)/);
    expect(rule('.ex-room-hint')).toMatch(/backdrop-filter/);
    expect(rule('.ex-audio')).toMatch(/background:\s*rgba\(255,\s*255,\s*255,\s*0\.42\)/);
    expect(rule('.ex-audio')).toMatch(/backdrop-filter/);
    expect(rule('.ex-tour-toggle.is-on')).toMatch(/background:\s*rgba\(255,\s*255,\s*255,\s*0\.82\)/);
  });
});

describe('展馆全局：自动漫游', () => {
  it('自动漫游按墙面顺序推进，镜头走原有 300ms 缓动', () => {
    expect(page).toContain("if (!autoTour || mode !== 'visit' || !hall || hall.walls.length < 2) return;");
    expect(page).toContain('setWallIndex((prev) => (prev + 1) % hall.walls.length)');
    expect(page).toContain('window.setInterval');
    const effect = page.slice(page.indexOf('// 自动漫游'), page.indexOf('// 背景音乐'));
    expect(effect).toContain('}, 4200);');
    expect(effect).toContain('window.clearInterval(timer)');
  });

  it('用户一动就停：拖拽、点地面、导航、方向键都会关闭自动漫游', () => {
    expect(page).toContain('{autoTour ? \'停止漫游\' : \'自动漫游\'}');
    expect(page).toContain('aria-pressed={autoTour}');
    const stops = page.match(/setAutoTour\(false\)/g) ?? [];
    expect(stops.length).toBeGreaterThanOrEqual(5);
    expect(rule('.ex-tour-toggle:disabled')).toMatch(/cursor:\s*not-allowed/);
  });

  it('离开参观模式会停下漫游和音乐', () => {
    const effect = page.slice(page.indexOf('if (mode !== \'visit\') {'), page.indexOf('const pickAudio'));
    expect(effect).toContain('setAutoTour(false)');
    expect(effect).toContain('audioRef.current?.pause()');
    expect(effect).toContain('setAudioPlaying(false)');
  });
});

describe('展馆全局：背景音乐只留导入位', () => {
  it('音乐来自用户本地导入的文件，不内置任何音源', () => {
    expect(page).toContain('accept="audio/*"');
    expect(page).toContain('type="file"');
    expect(page).toContain('URL.createObjectURL(file)');
    expect(page).toContain('new Audio(audioUrl)');
    expect(page).toContain('audio.loop = true');
    expect(page).toContain('不内置音源');
    expect(page).not.toMatch(/\.(mp3|wav|m4a|ogg)['"]/);
    expect(rule('.ex-audio-input')).toMatch(/display:\s*none/);
    expect(page).toContain('URL.revokeObjectURL(audioUrl)');
  });

  it('换文件或卸载时释放旧音频地址，避免内存泄漏', () => {
    const cleanup = page.slice(
      page.indexOf('() => () => {'),
      page.indexOf('const pickAudio'),
    );
    expect(cleanup).toContain('URL.revokeObjectURL(audioUrl)');
  });
});
