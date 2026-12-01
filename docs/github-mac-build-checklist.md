# 用 GitHub Actions 打 Mac 包：逐步操作清单

照这份清单从头做一遍即可。所有命令都可以直接复制，只需把
`<你的账号>/<仓库名>` 换成你自己的 GitHub 私有仓库地址。

本文只讲操作，不涉及源码改动。仓库里的工作流是
`.github/workflows/mac-release.yml`，打包脚本是 `scripts/package-macos.mjs`。

---

## 第 0 步：先在本地确认可以推（1 分钟）

在项目根目录执行：

```bash
git status --short
```

应当没有任何输出（干净）。然后确认没有把个人数据或交付物带进仓库：

```bash
git ls-files | grep -E '^(data/|data-|node_modules/|release/|Version2)|\.zip$|\.log$'
test -f package-lock.json && echo "lockfile OK"
git branch --show-current
```

第一条 `grep` 应当没有输出。`.gitignore` 已覆盖：

- `data/`、`data-*/`（照片、影集、随笔、墙面等全部本地数据）
- `node_modules/`、`dist/`、`dist-server/`、`release/`
- `Version2*/`、`Version2.0*/`（旧 Windows 交付目录）
- 根目录 `*.zip`、`*.log`

> `.gitattributes` 不负责“忽略文件”，它负责换行：`*.command` / `*.sh` / `*.yml`
> 固定 LF，`*.bat` 固定 CRLF。两者配合，Mac 脚本的 shebang 不会被 CRLF 破坏。

如果 `git branch --show-current` 输出的是 `master`，而你想统一用 `main`，
先执行第 2 步里的“改用 main”。

---

## 第 1 步：在 GitHub 建私有仓库

1. 打开 <https://github.com/new>。
2. **Repository name** 填 `<仓库名>`。
3. 可见性选 **Private**。
4. **不要**勾选 “Add a README file”、“Add .gitignore”、“Choose a license”
   （空仓库最省事，避免第一次 push 冲突）。
5. 点 **Create repository**。

---

## 第 2 步：本地加 remote 并首次 push

### 情况 A：本地当前是 master（本仓库当前状态）

推荐改名为 `main` 再推，GitHub 新仓库的惯例也是 `main`：

```bash
git branch -M main
git remote add origin git@github.com:<你的账号>/<仓库名>.git
git push -u origin main
```

如果提示 `remote origin already exists`，改成：

```bash
git remote set-url origin git@github.com:<你的账号>/<仓库名>.git
git push -u origin main
```

### 情况 B：想保留 master

```bash
git remote add origin git@github.com:<你的账号>/<仓库名>.git
git push -u origin master
```

推完后到仓库 **Settings → General → Default branch**，确认默认分支就是
你刚推的 `main` 或 `master`。**工作流必须存在于默认分支，Actions 页才会出现
“Run workflow” 按钮**。

### 如果仓库里误建了 README

```bash
git pull --rebase origin main
git push -u origin main
```

（默认分支是 master 时把 `main` 换成 `master`。）

> 不要在这里执行 `git push --force`。

---

## 第 3 步：在 Actions 页面触发构建

1. 打开仓库页面 → **Actions** 标签。
2. 如果提示 Actions 未启用，去 **Settings → Actions → General**，
   选 “Allow all actions and reusable workflows” 保存。
3. 左侧选 **构建 macOS 交付包**。
4. 右侧 **Run workflow**：
   - **Branch**：选默认分支（`main` 或 `master`）；
   - **include_intel**：只有对方确实是 Intel Mac 才勾 `true`，否则保持 `false`；
   - 点绿色 **Run workflow**。
5. 刷新页面，点进新出现的运行记录，能看到步骤实时日志。

如果左侧看不到这个工作流：确认 `.github/workflows/mac-release.yml`
已经在默认分支上（`git ls-files .github/workflows/mac-release.yml` 有输出，
且已 push），再刷新 Actions 页面。

### 构建耗时与免费额度

- Apple 芯片任务（arm64）通常 **8–15 分钟**：安装依赖、类型检查、单元测试、
  构建、打包、解压启动冒烟测试。
- Intel 任务（x64，可选）再加 8–15 分钟，且使用单独的 Intel runner。
- GitHub Free 私有仓库每月约 2,000 分钟（Linux 口径）；**macOS runner 按 10 倍
  计费**，也就是大约 200 个 macOS 分钟。一次 arm64 构建大约消耗 80–150 分钟额度，
  开着 Intel 任务会翻倍。额度以 GitHub 官方计费页为准。
- 额度用完不会影响已经生成的产物下载，但新的构建会排队/被拒绝，等下月或升级套餐。

---

## 第 4 步：下载产物并得到要发的 zip

1. 构建成功后，点进这次运行记录，页面底部 **Artifacts** 区域。
2. 下载 `memory-room-mac-arm64`（Intel 构建则是 `memory-room-mac-x64`）。
   浏览器会得到一个 zip。
3. 解开这一层，里面是 **`我的影像室-mac-arm64.zip`**——这才是要发给对方的文件。
4. Artifact 默认保留 14 天（工作流里设了 `retention-days: 14`）。
   过期后重新 Run workflow 即可。
5. 通过网盘 / 微信 / AirDrop 把 `我的影像室-mac-arm64.zip` 发给 Mac 用户。

> 注意是两层压缩：GitHub 的 Artifact 外层 zip 只是下载容器，真正交付的是里面那层。

---

## 第 5 步：Mac 用户解压与首次启动

1. 解压到「文稿」或桌面等普通目录，不要在压缩包里直接双击运行。
2. 双击 **`启动.command`**：
   - 会弹出终端窗口并自动打开浏览器；
   - 地址是 `http://127.0.0.1:5178`；若端口被占用，按窗口里显示的“监听地址”访问；
   - 使用期间不要关闭终端窗口，关闭即停止服务。
3. 如果提示“无法验证开发者”或“来自身份不明的开发者”：
   - 先试：右键点击 `启动.command` → **打开** → 弹窗里再点 **打开**；
   - 仍不行，打开“终端”，执行（路径换成实际解压位置）：

     ```bash
     xattr -dr com.apple.quarantine "/Users/<用户名>/Downloads/我的影像室-mac-arm64"
     chmod +x "/Users/<用户名>/Downloads/我的影像室-mac-arm64/启动.command" \
              "/Users/<用户名>/Downloads/我的影像室-mac-arm64/runtime/node"
     ```

     然后再双击 `启动.command`。
4. 数据在包内 `data/` 目录；备份就是备份这个目录。

---

## 第 6 步：以后更新

1. 代码有改动后，提交并 push 到默认分支。
2. 回到 **Actions → 构建 macOS 交付包 → Run workflow** 再跑一次。
3. 下载新的 `我的影像室-mac-arm64.zip`，解压到新文件夹。
4. 把旧文件夹里的 `data/` 整个拷到新文件夹，再启动新版本。
5. 确认数据都在后，删除旧文件夹。

不需要改任何配置；工作流也支持推 `mac-v*` 标签自动触发（例如 `mac-v2.8.0`）。

---

## 常见问题

| 现象 | 处理 |
| --- | --- |
| Actions 页没有 “Run workflow” | 工作流不在默认分支；确认默认分支与 push 的分支一致 |
| `npm ci` 失败 | 确认 `package-lock.json` 已提交，且本地 `npm ci` 能通过 |
| 冒烟测试失败 | 展开日志看 `server.log`；多为原生模块或端口问题 |
| 提示缺少离线资源 | `public/fonts`、`public/models`、`public/geo`、`public/cities` 没提交全 |
| Intel 包没有产物 | Intel runner 不可用或额度不足；arc 用户不需要它，重跑 arm64 即可 |
| Artifact 下载不到 | 超过 14 天保留期，重新 Run workflow |
| Mac 上双击没反应 | 先 `bash 启动.command` 看报错；再检查是否完整解压、是否执行过上面的 `chmod +x` |

更完整的原理、包内结构与 CI 验证范围见 `docs/mac-release.md`。
