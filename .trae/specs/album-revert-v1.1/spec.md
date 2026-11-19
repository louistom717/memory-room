# 影集模块回退到 v1.1（方案 A）

## 目标

把「书架拟物陈列」与「仿真翻页交互」退回 v1.1（tag `v1.1`，提交 `048aa84`）的朴素形态，
其余模块与影集内容能力全部保留现状。master 直接提交，不建分支/标签。

## 删除（确实只为这两处服务的东西）

### 共享模块
- `src/shared/shelf.ts`：六套书架外观、纹理槽位、localStorage 外观。
- `src/shared/albumSpine.ts`：书脊五套风格、书脊尺寸、悬浮/开书时长、CSS 变量。
- `src/shared/readerGesture.ts`：点击区/拖动区、阈值、缓动、条带卷曲角度。
- `src/shared/albumSpread.ts`：双页摊平与翻页期间的摊面锁定。
- `src/shared/albumLayout.ts` 中的 `spreadRatioCss()`：只服务双页摊平的宽高比。

### 组件与客户端模块
- `src/client/components/BookOpening.tsx`：600ms 开书转场。
- `src/client/lib/paperSound.ts`：翻页纸张摩擦声。

### 样式
- 书架：`.shelf-look*`、`.shelf-texture*`、`.shelf` 拟物墙体、`.book-spine*`、
  `.book-shelf-shadow`、`.shelf-bookend`、`.shelf.style-*`、`.book-actions`、`.shelf-board`。
- 阅读器：`.reader-book`（perspective）、`.reader-spread`、`.reader-half`、`.reader-spine`、
  `.reader-turn*`、`--turn-lift` 翻页阴影、`prefers-reduced-motion` 条带覆盖、
  `.book-opening*` 与三个 `/@keyframes book-open-/`、`.reader-shell` 的 `reader-enter`。
- 仅当上述两处被移除时删除对应测试。

## 重写 / 调整（保留能力，换回朴素形态）

### `src/client/pages/AlbumsPage.tsx`
回到 v1.1 卡片列表：
- 每本一张 `.album-cover` 封面缩略（`coverPhotoId` 的 640 缩略图，无照片时显示书名首字）、
  `.album-caption` 显示书名、`N 张 · 风格 · 更新时间`。
- 点击封面进入 `/albums/:id`；保留「编辑」「删除」「新建影集」。
- 不出现：书架外观切换、书脊、悬浮抽出、BookOpening、任何拟物书架 DOM/样式。
- 数据仍按 `updatedAt` 倒序；删除逻辑不变。

### `src/client/pages/AlbumReader.tsx`
回到 v1.1 单页阅读：
- 状态 `index` + `direction`，`page = pages[index]`；左右按钮与方向键翻页，
  边界禁用/直接返回；`Escape` 先关导出弹窗再回书架。
- 单页渲染组件 `PageSheet`（保留现状内容能力）：
  - 封面页：`<AlbumCover preset={normalizeCoverPreset(album.coverPreset)} …>`，
    外框用 `presetStyle.background`；
  - 内页：白纸，照片块按百分比落位、`object-fit: contain` 完整显示；
    图注、可编辑文本框（内容/字号/字体/颜色/位置）照常渲染；点击照片 `openViewer`。
  - 非封面页显示页码。
- 页面形状：`style={{ aspectRatio: pageRatioCss(album.pageRatio) }}`，页面比例三选仍生效。
- 保留顶部栏（回书架、书名、导出 PDF、编辑）与导出弹窗、`lastExportAt`。
- 翻页动效：`.reader-page.next/.prev` 的 420ms 简单淡入 + 水平位移（`var(--ease)`），
  不使用 perspective / rotateY / 条带 / 指针拖动 / 滚轮。
- 不引用 `readerGesture.ts`、`albumSpread.ts`、`paperSound.ts`。

### `src/client/pages/AlbumEditor.tsx`
- 仅移除「书脊文字」编辑 UI（`SPINE_SLOT_LABELS`、`SPINE_PLACEHOLDERS`、增删改处理器）。
- 保留封面五套版式、封面文字自由编辑、内页模板与自由排版、页面比例、照片原比例。
- `spineTexts` 仍从影集读取并随保存原样回写，确保已有字段不丢；新建影集仍写默认空书脊文字。

### `src/client/styles/albums.css`
- 书架段替换为 v1.1 卡片样式（`.album-slot/.album-cover/.album-caption/.album-actions/.shelf-board`）。
- 阅读器段替换为 v1.1 单页样式 + 现有 `.reader-page .album-cover-art` 适配；
  保留 `.reader-photo` 的 `contain` 与文字/图注/页码样式；删除所有 3D/翻页/书脊/开书样式。
- 其余编辑器、封面版式样式不动。

## 数据兼容（必须验证）

- `Album` 的 `spineTexts`、`coverPreset`、`pageRatio`、`layout`、`title`、`stylePreset` 字段保留。
- `normalizeAlbumRecord` 行为不变：旧影集补齐 `pageRatio/coverPreset/spineTexts`，
  书名同步到封面标题；已有影集不得丢失。
- 服务端 `routes.ts` 的创建/更新/迁移逻辑不改；`tests/server/albumMigration.test.ts` 原样保留并通过。
- 书架风格与书脊字段即使留在数据里也不再参与渲染。

## 测试策略

### 删除（功能已移除）
- `tests/client/albumShelf.test.ts`
- `tests/client/bookOpening.test.ts`
- `tests/client/albumFlip.test.ts`
- `tests/client/albumHardcover.test.ts`
- `tests/client/albumConstraints.test.ts`
- `tests/client/readerCoverState.test.ts`
- `tests/client/readerBackFace.test.ts`
- `tests/client/readerTurnTiming.test.ts`
- `tests/client/readerTriggers.test.ts`
- `tests/client/readerMotionParams.test.ts`
- `tests/client/readerRendering.test.ts`
- `tests/shared/readerGesture.test.ts`
- `tests/shared/clickTurn.test.ts`
- `tests/shared/albumSpine.test.ts`
- `tests/shared/albumSpread.test.ts`

### 更新（保留功能，按新形态改断言，不放宽）
- `tests/client/albumPageRatio.test.ts`：去掉 `spreadRatioCss`/`.reader-half` 断言，
  改断言阅读器单页 `aspectRatio: pageRatioCss(album.pageRatio)`，三种比例仍不同。
- `tests/client/albumPhotoAspect.test.ts`：双页摊平断言改为单页阅读器断言，
  保留「照片块比例等于原图」「contain 不裁切」「编辑器按原比例收框」「PDF contain」。

### 新增
- `tests/client/albumPlainShelf.test.ts`：朴素书架必须展示封面缩略/书名/张数/风格/更新时间，
  可新建、删除、进入阅读；不得出现书脊、书架外观、悬浮抽出、开书转场、拟物书架样式。
- `tests/client/albumPlainReader.test.ts`：单页阅读器按 `PageSheet` 渲染封面五套版式与内页
  模板/自由排版；左右按钮 + 方向键翻页且有页码；使用 `pageRatioCss`；不含
  `reader-turn/reader-spread/reader-half/reader-spine/perspective/onPointerDown/wheel`；
  翻页为简单淡入位移动画；照片 `contain`、纸面纯白。

### 不改
- 封面版式、封面文字编辑、内页模板、自由排版、PDF、数据迁移等既有测试。

## 验收

1. `npm run verify`（typecheck + 全量 vitest + vite build）通过。
2. `rg` 确认生产代码不再引用已删除模块/类名。
3. 逐条提交，最后汇报：删了哪些文件/模块、保留了哪些、测试结果与提交号。

## 需要你确认的决策

1. 编辑器「书脊文字」UI 一并移除（字段仍保留并回写）——确认？
2. 阅读器采用 v1.1 单页（封面也是单页），而不是现有左右双页——确认？
3. `spreadRatioCss` 随双页摊平一起删除——确认？
