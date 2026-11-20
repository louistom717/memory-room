import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupDir, startServer, tempDir, type TestServer } from './helpers.ts';

describe('随心贴便签字体', () => {
  let dataDir: string;
  let server: TestServer;

  beforeAll(async () => {
    dataDir = await tempDir('memory-wall-font-');
    server = await startServer(dataDir);
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dataDir);
  });

  async function createNote(text: string): Promise<string> {
    const created = await server.app.inject({
      method: 'POST',
      url: '/api/notes',
      payload: { text, sourceModule: 'wall' },
    });
    expect(created.statusCode).toBe(201);
    return created.json().id as string;
  }

  async function patchNote(id: string, body: Record<string, unknown>) {
    return server.app.inject({ method: 'PATCH', url: `/api/notes/${id}`, payload: body });
  }

  it('选择的字体与加粗写入随笔，重启服务后仍然保持一致', async () => {
    const id = await createNote('用新字体写的便签');
    const patched = await patchNote(id, { fontFamily: 'inter', bold: true });
    expect(patched.statusCode).toBe(200);
    expect(patched.json()).toMatchObject({ id, fontFamily: 'inter', bold: true });

    await server.close();
    server = await startServer(dataDir);

    const reloaded = await server.app.inject({ method: 'GET', url: `/api/notes/${id}` });
    expect(reloaded.json()).toMatchObject({ fontFamily: 'inter', bold: true });
  });

  it('旧便签没有字体字段时按默认渲染，非法字体 id 不会写进数据', async () => {
    const id = await createNote('旧便签');
    const before = await server.app.inject({ method: 'GET', url: `/api/notes/${id}` });
    expect(before.json().fontFamily).toBeUndefined();
    expect(before.json().bold).toBeUndefined();

    const patched = await patchNote(id, { fontFamily: 'not-a-real-font', bold: true });
    expect(patched.statusCode).toBe(200);
    expect(patched.json().fontFamily).toBeUndefined();
    expect(patched.json().bold).toBe(true);
  });

  it('清除字体与取消加粗后回到默认外观', async () => {
    const id = await createNote('改回默认');
    await patchNote(id, { fontFamily: 'serif', bold: true });
    const cleared = await patchNote(id, { fontFamily: null, bold: false });
    expect(cleared.json().fontFamily).toBeUndefined();
    expect(cleared.json().bold).toBeUndefined();
  });
});
