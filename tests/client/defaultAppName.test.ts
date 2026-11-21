import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const app = readFileSync(new URL('../../src/client/App.tsx', import.meta.url), 'utf8');
const home = readFileSync(new URL('../../src/client/pages/HomePage.tsx', import.meta.url), 'utf8');
const store = readFileSync(new URL('../../src/server/store/store.ts', import.meta.url), 'utf8');
const defaults = readFileSync(new URL('../../src/shared/appDefaults.ts', import.meta.url), 'utf8');

describe('应用默认名：单一来源，界面与后端一致', () => {
  it('默认名来自共享常量，而不是散落的个人名字', () => {
    expect(defaults).toContain("export const DEFAULT_APP_NAME = '我的影像室';");
    expect(store).toContain('appName: DEFAULT_APP_NAME');
    expect(app).toContain('?? DEFAULT_APP_NAME');
    expect(home).toContain('?? DEFAULT_APP_NAME');
  });
});
