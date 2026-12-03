# 我的影像室（memory-room）

一个**完全本地、离线运行**的私人影像记忆应用：照片、文字、地图与影集都存在你自己的电脑上，通过浏览器使用，不需要账号，不上传云端。

## 1. 这个项目解决什么问题

手机相册和电脑文件夹能存照片，但很难把「某段时间、某个地方、某些人」整理成有情绪的记忆。这个项目把照片变成可以摆放、书写和翻阅的东西：

- 一面可以贴拍立得、便签、便签文字和贴纸的墙；
- 一本可排版、可导出 PDF 的影集；
- 一张会随着照片 GPS 逐步点亮的足迹地图；
- 展厅与日历等浏览方式；
- 所有数据只写在本机数据目录，服务只监听 `127.0.0.1`，没有登录、云数据库或外部接口。

适合想要「像布置书桌一样整理照片」、同时在意隐私、不希望把照片交给第三方服务的用户。

## 2. 主要功能

### 照片库
- 导入 JPEG / PNG / WebP / HEIC / AVIF / TIFF 等 sharp 能解码的位图；视频、GIF、RAW 会被拒绝。
- 按文件内容 SHA-256 去重，重复导入不会产生副本。
- 读取 EXIF 拍摄时间；有 GPS 时用于足迹地图。
- 原图优先硬链接进数据目录（失败时复制），并生成 `240 / 640 / 1600` 三档 WebP 缩略图。
- 删除的照片移到数据目录的 `.trash/`，不会立刻物理删除。

### 墙面
- 三种墙纸：软木墙、亚麻布、暮色墙。
- 可贴拍立得照片、便签、自由文本、矩形/圆形/箭头/画笔轨迹、抠图贴纸。
- 支持拖拽、缩放、平移与多面墙；墙面数据保存在 `library/wall.json`。

### 影集
- 页面比例与模板排版、封面、照片框、文字框。
- 文字支持字体、字号、加粗、块内分段字体/字重，以及**纯色或 10 个方向的渐变**。
- 独立的阅读器页面。
- 导出 PDF：A4 / 方形两种版式，可选择是否包含便签；渐变文字在 PDF 中按逐字取色近似。

### 抠图贴纸
- 内置 `u2netp.onnx` 模型，由 `onnxruntime-node` 在本机推理，抠出主体生成透明背景 PNG。
- 抠图结果作为贴纸保存，可贴到墙上。

### 足迹地图
- 中国省级、地级、县级市边界与世界 110m 地图，全部离线随应用分发。
- 根据照片 GPS 自动匹配城市并点亮，也可以手动添加去过的城市。
- 数据保存在 `library/locations.json`。

### 日历、展览与设置
- 日历按拍摄日期浏览照片，支持提醒与「明信片」。
- 展览支持多展厅、多面墙的排布与排序。
- 设置页支持应用字体、文字颜色、导出备份与从备份恢复；应用名称可在首页修改。
- 数据文件损坏时进入只读模式，避免继续写入。

### 备份与离线
- 一键导出 zip 备份并下载；恢复前校验文件完整性与 JSON 可解析，并把当前数据保留为回滚副本。
- 字体、地图、城市数据、抠图模型均随应用离线分发；`npm run audit:offline` 会检查构建产物中的远程资源引用。

## 3. 安装方法

### 环境要求
- Node.js **22 或更高**（CI 使用 Node 22；Windows 交付包内置 Node 26）。
- npm。
- 支持 Windows 10/11、macOS（Apple 芯片交付包）；源码也可在 Linux 上直接运行。

### 从源码安装

```bash
npm ci
```

### 开发模式

```bash
npm run dev
```

同时启动：
- Vite 前端：http://127.0.0.1:5173
- 后端：http://127.0.0.1:5178（Vite 已把 `/api`、`/media` 代理过去）

### 构建后运行

```bash
npm run build
npm run build:server
node dist-server/server/index.js
```

然后访问 http://127.0.0.1:5178 。

`npm start` 会先构建前端，再用 `tsx` 直接运行 TypeScript 服务端，适合本机快速启动。

### Windows 源码目录

双击根目录的 `启动.bat`：首次会执行 `npm install`，随后构建前端并启动服务（需要本机已安装 Node.js；交付包里的 `启动.bat` 使用随包 Node，不需要另装）。

### macOS 交付包

仓库提供 GitHub Actions 工作流 `.github/workflows/mac-release.yml`，在 macOS runner 上构建含 `runtime/node`、darwin 版 sharp/onnxruntime 的 arm64 包，解压后双击 `启动.command` 即可。构建与交付步骤见：

- `docs/mac-release.md`
- `docs/github-mac-build-checklist.md`

### 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `5178` | 起始端口；被占用时自动尝试 5179、5180…… |
| `MEMORY_DATA_DIR` | `./data` | 数据目录（照片、JSON、导出、日志都在这里） |
| `NO_OPEN` | 未设置 | 设为 `1` 时不自动打开浏览器 |

服务固定监听 `127.0.0.1`，不对局域网开放。

## 4. 使用方法

首次启动会自动创建数据目录：

```
data/
├── app.json            # 应用设置（名称、schemaVersion 等）
├── library/
│   ├── photos.json     # 照片元数据
│   ├── notes.json      # 便签
│   ├── locations.json  # 足迹城市
│   ├── albums.json     # 影集
│   ├── exhibitions.json
│   ├── wall.json
│   ├── stickers.json
│   └── calendar.json
├── originals/          # 原图（硬链接或复制）
├── thumbs/             # 240/640/1600 WebP 缩略图
├── stickers/           # 抠图贴纸 PNG
├── exports/            # 导出的 PDF
├── logs/server.log     # 服务端错误日志
├── tmp/                # 导入临时文件
└── .trash/             # 删除内容的回收目录
```

典型使用顺序：

1. 打开首页 → 照片库导入照片；
2. 在墙面摆放拍立得、便签和文字，或给照片做抠图贴纸；
3. 在足迹页查看自动点亮/手动添加的城市；
4. 新建影集，选模板、排照片、写文字（可加粗、换字体、切渐变），预览后一步导出 PDF；
5. 在展览/日历里浏览；
6. 在设置页导出 zip 备份；换电脑时用「从备份恢复」。

常用校验命令：

```bash
npm run typecheck      # TypeScript 类型检查
npm test               # 全量单元/接口测试
npm run audit:offline  # 检查构建产物是否引用远程资源
```

## 5. 输入输出示例

### 示例一：健康检查

```bash
curl http://127.0.0.1:5178/api/health
```

输出（`dataDir` 为实际数据目录）：

```json
{
  "ok": true,
  "dataDir": "/你的路径/data",
  "readOnly": false,
  "schemaVersion": 1
}
```

### 示例二：导入照片

在照片库页面选择文件导入。接口为 `POST /api/photos/import`（multipart），返回 `202` 和任务 id：

```json
{ "jobId": "0b0f3c1e-..." }
```

可通过 `GET /api/jobs/:id` 查询进度。导入成功后，数据目录新增：

```
data/originals/<哈希2位>/<哈希2位>/<照片id>.heic
data/thumbs/<哈希2位>/<哈希2位>/<照片id>_240.webp
data/thumbs/<哈希2位>/<哈希2位>/<照片id>_640.webp
data/thumbs/<哈希2位>/<哈希2位>/<照片id>_1600.webp
```

文件名会改成照片 id，原始文件名保存在 `originalName` 字段中。

`data/library/photos.json` 中对应记录（节选）：

```json
{
  "id": "3f2c...",
  "originalName": "IMG_0001.HEIC",
  "originalPath": "originals/ab/cd/3f2c....heic",
  "thumbPath": "thumbs/ab/cd/3f2c..._640.webp",
  "thumbs": {
    "240": "thumbs/ab/cd/3f2c..._240.webp",
    "640": "thumbs/ab/cd/3f2c..._640.webp",
    "1600": "thumbs/ab/cd/3f2c..._1600.webp"
  },
  "takenAt": "2026-05-01T10:20:30",
  "width": 4032,
  "height": 3024,
  "hash": "sha256:...",
  "storage": "link",
  "deletedAt": null
}
```

### 示例三：导出影集 PDF

```bash
curl -X POST http://127.0.0.1:5178/api/albums/<影集 id>/export \
  -H "Content-Type: application/json" \
  -d "{\"preset\":\"a4\",\"includeNotes\":true}"
```

输出：

```json
{
  "fileId": "08c1f3a2-a4-1760000000000.pdf",
  "fileName": "我的影集-A4.pdf",
  "downloadUrl": "/api/exports/08c1f3a2-a4-1760000000000.pdf",
  "bytes": 1843200,
  "preset": "A4"
}
```

PDF 同时写入 `data/exports/`，也可通过返回的 `downloadUrl` 下载。

### 示例四：导出备份

```bash
curl -X POST http://127.0.0.1:5178/api/backup/export
```

输出：

```json
{
  "fileId": "1760000000000-a1b2c3d4.zip",
  "fileName": "影像记忆备份-2026-12-01T00-00-00-000Z.zip",
  "bytes": 1048576,
  "downloadUrl": "/api/backup/download/1760000000000-a1b2c3d4.zip"
}
```

## 数据与隐私

- 应用不联网、无遥测，照片与文字只写入 `MEMORY_DATA_DIR`。
- `data/`、`data-*/`、`dist/`、`node_modules/`、`Version2*/`、根目录 zip 都已在 `.gitignore` 中排除，**不要提交个人数据或交付包**。
- 字体来自 SIL Open Font License，地图/城市/模型数据来源见 `public/geo/SOURCES.json`、`public/models/SOURCES.json` 等文件；这些第三方资源遵循各自许可证，不适用本仓库的 MIT 许可证。

## 许可证

代码以 MIT License 发布，见根目录 `LICENSE`。第三方字体、地图、模型数据遵循其各自许可证。
