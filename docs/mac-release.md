# Mac 版交付包：GitHub Actions 构建与使用

这份文档面向要发 Mac 包的人：把仓库推到 GitHub，用 macOS runner 自动构建出
「我的影像室-mac-arm64.zip」，再下载、解压、双击启动。整个过程不需要在 Mac 上装 Node。

> 想照着一步步做，用逐步清单：[github-mac-build-checklist.md](./github-mac-build-checklist.md)。
> 本文保留原理、包内结构与排错细节。

- 工作流文件：`.github/workflows/mac-release.yml`
- 打包脚本：`scripts/package-macos.mjs`
- 启动文件：`scripts/macos/启动.command`（会随包复制到压缩包根目录）

---

## 一、推代码前的准备（只做一次）

### 1. 确认不会把个人数据推上去

仓库根目录的 `.gitignore` 已经忽略：

- `data/`、`data-*/`（照片、影集、随笔、墙面等全部本地数据）
- `node_modules/`、`dist/`、`dist-server/`、`release/`
- `Version2*/`（旧 Windows 交付目录）与根目录 `*.zip`

推送前可以在仓库根目录执行：

```bash
git status --short
git ls-files | grep -E '^(data/|node_modules/|Version2|release/)|\.zip$'
```

第二条命令应当没有任何输出。如果输出了个人数据，先 `git rm --cached` 把它们移出索引，
再检查一遍 `.gitignore`。

### 2. 建私有仓库并推送

1. 在 GitHub 新建一个 **Private** 仓库（不要勾选自动生成 README / .gitignore）。
2. 在本地仓库目录执行（把地址换成你的仓库）：

   ```bash
   git remote add origin git@github.com:<你的账号>/<你的仓库>.git
   git branch -M main
   git push -u origin main
   ```

   HTTPS 方式也可以：`https://github.com/<你的账号>/<你的仓库>.git`。

3. 推完后打开仓库的 **Settings → Actions → General**，确认 Actions 允许运行
   （默认允许）。

> 仓库必须是私有仓库：源码里虽然没有个人照片，但这是私人项目，公开仓库没有必要。

---

## 二、触发构建

1. 打开仓库页面的 **Actions** 标签。
2. 左侧选 **构建 macOS 交付包**。
3. 右侧点 **Run workflow**：
   - Branch 选 `main`；
   - `include_intel` 保持 `false`（见下方说明）；
   - 点绿色 **Run workflow**。
4. 刷新页面，会看到一条运行记录。展开可以看到这些步骤：
   - 安装依赖 → 类型检查 → 单元测试 → 构建前后端；
   - 去掉开发依赖 → 生成 `我的影像室-mac-arm64.zip`；
   - 解压后做一次真实启动冒烟测试（起服务、请求首页与接口）；
   - 上传产物。

首次构建大约十几分钟，主要花在 `npm ci` 和解压启动测试上。

### Intel（x64）包要不要出

- Apple 芯片（M1/M2/M3/M4）一律用 **arm64** 包，这是默认产物。
- 只有对方确实是 Intel Mac，才在 Run workflow 时把 `include_intel` 勾成 `true`。
  这会额外启动一台 Intel runner（`macos-15-intel`），构建更慢、更费额度；
  该任务被标记为「允许失败」，即使 Intel runner 不可用，也不影响 arm64 产物。
- 如果 Intel runner 长期不可用，可以只发 arm64，Intel 用户改用源码或 Windows 包。

---

## 三、下载产物

1. 点进刚完成的运行记录，页面底部 **Artifacts** 区域。
2. 下载 `memory-room-mac-arm64`（浏览器会得到一个 zip）。
3. 这个 zip 里还包着一层交付 zip，解开后得到：
   - `我的影像室-mac-arm64.zip` ← 真正发给对方的文件
4. 把 `我的影像室-mac-arm64.zip` 通过网盘 / 微信 / AirDrop 传给对方。

压缩包内部结构：

```
我的影像室-mac-arm64/
├── dist/              前端页面（含 fonts / models / geo / cities 离线资源）
├── dist-server/       本地服务
├── node_modules/      运行时依赖（darwin sharp、onnxruntime 等）
├── runtime/node       随包 Node，无需另装
├── package.json
├── 启动.command       双击启动
└── 使用说明.txt
```

---

## 四、在 Mac 上解压与首次启动

1. 把 zip 解压到「文稿」或桌面等普通目录（不要直接在压缩包里双击运行）。
2. 双击 `启动.command`：
   - 会打开一个终端窗口，显示「正在启动本地服务」；
   - 启动成功后浏览器自动打开 `http://127.0.0.1:5178`；
   - 如果 5178 被占用，窗口会显示实际端口，按显示的「监听地址」访问。

### 首次运行被 Gatekeeper 拦截怎么办

从浏览器下载的文件带隔离属性，macOS 可能提示「无法验证开发者」或「来自身份不明的开发者」。

按顺序尝试：

1. **右键**点击 `启动.command` → **打开** → 在弹窗里再点 **打开**。
2. 如果仍被拦截，打开「终端」，执行（路径换成实际解压位置，注意引号）：

   ```bash
   xattr -dr com.apple.quarantine "/Users/你的用户名/Downloads/我的影像室-mac-arm64"
   chmod +x "/Users/你的用户名/Downloads/我的影像室-mac-arm64/启动.command" \
            "/Users/你的用户名/Downloads/我的影像室-mac-arm64/runtime/node"
   ```

   然后再双击 `启动.command`。
3. 也可以在「系统设置 → 隐私与安全性」页面底部，对被拦截的项点「仍要打开」。

> 如果对方只是双击后窗口一闪而过，通常是解压不完整或没有执行权限：
> 先在终端里 `cd` 到该目录，执行 `bash 启动.command` 看完整报错。

---

## 五、日常启动与更新

- **日常启动**：双击同一个 `启动.command`。使用期间不要关闭终端窗口，关掉即停止服务。
- **数据位置**：照片、影集、随笔等都在该文件夹的 `data/` 里；备份就是备份这个目录。
- **更新版本**：
  1. 重新跑一次工作流，下载新的 `我的影像室-mac-arm64.zip`；
  2. 解压到一个新文件夹；
  3. 把旧文件夹里的 `data/` 整个拷到新文件夹（覆盖新包里的空 `data/`）；
  4. 启动新文件夹里的 `启动.command`，确认数据都在后，再删除旧文件夹。
- **卸载**：直接删整个文件夹（先自行备份 `data/`）。

---

## 六、构建失败 / 启动失败该看哪里

### GitHub Actions 构建失败

按失败的步骤分别看：

| 现象 | 处理 |
| --- | --- |
| `npm ci` 失败 | 检查 `package-lock.json` 是否随代码提交；本地执行 `npm ci` 复现 |
| 类型检查 / 单元测试失败 | 本地先跑 `npm run typecheck && npm test`，修好再推 |
| 「缺少 dist 离线资源」 | `public/fonts`、`public/models`、`public/geo`、`public/cities` 没提交全，补进仓库 |
| 「macOS 运行时依赖缺失」 | 不要跨平台搬运 `node_modules`；必须由 macOS runner 自己 `npm ci` |
| 「当前 Node 是 x64，与目标 arm64 不一致」 | runner 选错（arm64 用 `macos-14`）或参数写错 |
| 冒烟测试失败 | 展开该步骤日志：会打印 `server.log`；大多是原生模块或端口问题 |

### Mac 上启动失败

1. 看终端窗口最后一屏，尤其是 `[错误]` / `启动失败` / `Error` 开头的行。
2. 看 `data/logs/server.log`。
3. 常见原因：
   - 提示「无法验证开发者」→ 按上一节的 Gatekeeper 步骤处理；
   - `runtime/node: cannot execute binary file` → 芯片不对，改下 arm64 / x64 对应包；
   - `EADDRINUSE` 相关 → 端口被占用，服务会自动顺延，按窗口显示的端口访问；
   - 解压后只有部分文件 → 重新完整解压一次。

---

## 七、这份 CI 验证了什么、没验证什么

**CI 每次会真实执行：**

- `npm run typecheck` 与全量单元测试；
- 在 macOS arm64 上安装依赖并构建前后端；
- 生成交付 zip 后解压，检查 `启动.command` / `runtime/node` 可执行、离线资源齐全；
- 用包内 Node 加载 `sharp` 与 `onnxruntime-node`（验证 darwin 原生二进制可加载）；
- **用包里的 `启动.command` 本身启动服务**（与用户双击同一条路径），再请求首页与 `/api/photos`，确认返回 200。

**只能在真机确认的：**

- Gatekeeper 首次打开弹窗的具体文案与「仍要打开」按钮位置（不同 macOS 版本略有差异）；
- 双击 `.command` 打开终端的体验、中文路径、AirDrop / 微信传文件后的隔离属性；
- Intel Mac 上的实际启动（CI 的 Intel 任务默认关闭且允许失败）；
- 长时间使用、照片导入与 PDF 导出的性能。
