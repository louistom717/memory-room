# 任务清单：影集回退到 v1.1

> 每个任务完成实现 + 对应测试后运行相关测试，通过即提交；最后统一跑 typecheck + 全量 test + build。

## 任务 1：书架回到朴素卡片列表，删除拟物书架（已完成，提交 250cbff）

- [x] 用 v1.1 实现重写 `src/client/pages/AlbumsPage.tsx`：
      卡片封面、书名、张数/风格/更新时间、新建/编辑/删除/进入阅读；
      移除 `albumSpineLook`、`shelfCssVars`、`BookOpening`、悬浮/抽出手势与 600ms 转场。
- [x] 删除 `src/shared/shelf.ts`、`src/shared/albumSpine.ts`、`src/client/components/BookOpening.tsx`。
- [x] `src/client/styles/albums.css` 书架段替换为 v1.1 卡片样式；
      删除 `.shelf-look*`、`.book-spine*`、`.book-shelf-shadow`、`.shelf-bookend`、
      `.shelf.style-*`、`.book-actions`、拟物 `.shelf`/`.shelf-board` 与开书转场样式。
- [x] 删除 `tests/client/albumShelf.test.ts`、`tests/client/bookOpening.test.ts`、
      `tests/shared/albumSpine.test.ts`。
- [x] 新增 `tests/client/albumPlainShelf.test.ts`：卡片信息齐全、可新建/删除/进入阅读，
      不含书脊/书架外观/悬浮/开书转场/拟物样式。
- [x] 运行 `npx vitest run tests/client/albumPlainShelf.test.ts` 及受影响测试，通过后提交。

## 任务 2：阅读器回到 v1.1 单页平滑翻页，删除 3D 翻页（已完成，提交 55ddacd）

- [x] 重写 `src/client/pages/AlbumReader.tsx`：
      单页 `index` 导航；`PageSheet` 渲染封面五套版式、内页模板/自由排版、照片、图注、文本框；
      左右按钮 + 方向键；页码；`pageRatioCss`；保留导出 PDF 与照片查看。
      移除指针拖动、单击/滚轮翻页、条带卷曲、背面透墨、翻页阴影跟随。
- [x] 删除 `src/shared/readerGesture.ts`、`src/shared/albumSpread.ts`、`src/client/lib/paperSound.ts`。
- [x] 删除 `src/shared/albumLayout.ts` 的 `spreadRatioCss()`。
- [x] `src/client/styles/albums.css` 阅读器段替换为 v1.1 单页样式
      （`.reader-page.next/.prev` 420ms 淡入 + 水平位移）；
      删除 `.reader-book/.reader-spread/.reader-half/.reader-spine/.reader-turn*`、
      `--turn-lift`、条带 reduced-motion 覆盖与 `reader-enter`。
- [x] 删除 `tests/client/albumFlip.test.ts`、`albumHardcover.test.ts`、`albumConstraints.test.ts`、
      `readerCoverState.test.ts`、`readerBackFace.test.ts`、`readerTurnTiming.test.ts`、
      `readerTriggers.test.ts`、`readerMotionParams.test.ts`、`readerRendering.test.ts`、
      `tests/shared/readerGesture.test.ts`、`tests/shared/clickTurn.test.ts`、
      `tests/shared/albumSpread.test.ts`。
- [x] 更新 `tests/client/albumPageRatio.test.ts`、`tests/client/albumPhotoAspect.test.ts`：
      改为单页阅读器与 `pageRatioCss` 断言，保留照片原比例 / contain / 编辑器 / PDF 断言。
- [x] 新增 `tests/client/albumPlainReader.test.ts`：单页结构、封面与内页内容、
      按钮/方向键/页码、页面比例、简单动效、无 3D/拖拽/滚轮、照片不裁切。
- [x] 运行相关测试，通过后提交。

## 任务 3：移除编辑器书脊文字入口，确认数据兼容（已完成，提交 0cf1f75）

- [x] `src/client/pages/AlbumEditor.tsx` 删除「书脊文字」UI、槽位文案与增删改处理器；
      保留 `spineTexts` 读取与保存回写（字段不丢），其余编辑能力不变。
- [x] 新增/调整测试断言：编辑器不再渲染 `spine-text-list`，但保存 payload 仍包含 `spineTexts`；
      `tests/server/albumMigration.test.ts` 保持原样并通过（书名同步、spineTexts 落盘）。
- [x] 运行 `tests/client/albumStudio.test.ts`、`tests/server/albumMigration.test.ts`，通过后提交。

## 任务 4：全量验证与汇报（已完成，提交 2aaa22e；49 files / 321 tests 通过 + build 成功）

- [x] `npm run verify`（typecheck + 全量 vitest + vite build）。
- [x] `rg` 检查生产代码无 `readerGesture|albumSpread|reader-turn|reader-spread|book-spine|BookOpening|shelfCssVars|spreadRatioCss` 残留。
- [x] 汇总删除/保留清单、测试结果、提交号。
