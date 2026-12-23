# Mmix

**一个桌面优先的个人音乐中枢**：把网易云、本地音乐等音源收进同一个播放队列，再投放到本机或小爱音箱。

[English](./README_en.md)

```text
当前状态：M1 网易云播放链路 · M2 本地音乐扫描与播放 · M3 小爱音箱接入 · M4 本机/音箱实时切换 —— 均已完成
```

<p align="center">
  <a href="https://github.com/dacj4n/Mmix">
    <img src="apps/desktop/assets/icon.png" alt="Mmix" width="420" />
  </a>
</p>

## 目录

- [核心理念](#核心理念)
- [已实现功能](#已实现功能)
- [技术栈](#技术栈)
- [运行架构](#运行架构)
- [环境要求](#环境要求)
- [快速开始](#快速开始)
- [打包发布](#打包发布)
- [配置](#配置)
- [使用指南](#使用指南)
- [目录结构](#目录结构)
- [主要 API](#主要-api)
- [媒体网关与拖动进度](#媒体网关与拖动进度)
- [安全与隐私](#安全与隐私)
- [当前限制](#当前限制)
- [路线图](#路线图)
- [故障排查](#故障排查)

## 核心理念

```text
音源（网易云 / 本地音乐 / 未来第三方）
        ↓
统一播放队列与播放状态
        ↓
媒体网关（签名 URL + Range + seek）
        ↓
播放目标（本机 / 小爱音箱 / 未来其他设备）
```

- 音源只负责提供歌曲、歌单和播放地址。
- 播放队列不绑定音源，也不绑定设备。
- 小爱音箱是独立设备能力，不依赖网易云登录。
- 本机与小爱音箱共享同一首歌、同一队列、同一进度。

## 已实现功能

### 播放器

- 无登录本地播放器模式
- 网易云二维码登录，Cookie 登录兜底
- 网易云个人歌单、网易云喜欢、歌曲搜索
- 歌单「播放全部」、完整播放队列、上一首 / 下一首、自动下一首
- 顺序播放、列表循环、随机播放、单曲循环，模式本地持久化
- 进度、音量、倍速、静音控制
- 播放列表面板，可定位到正在播放歌曲
- 全屏播放详情、LRC 与翻译歌词、歌词高亮与点击跳转
- 自适应全宽布局、自绘窗口控制、浮动滚动条

全局快捷键：

| 按键                    | 行为             |
| ----------------------- | ---------------- |
| `Space`                 | 播放 / 暂停      |
| `←` / `→`               | 后退 / 前进 5 秒 |
| `Ctrl + ←` / `Ctrl + →` | 上一首 / 下一首  |
| `↑` / `↓`               | 音量 ±5          |
| `M`                     | 静音             |
| `L`                     | 打开播放详情     |
| `Esc`                   | 关闭浮层         |

### 本地音乐

- 默认读取系统音乐目录
- 添加 / 移除本地音乐文件夹
- 递归扫描 MP3、FLAC、WAV、M4A、AAC、OGG、Opus
- 解析标题、歌手、专辑、时长、码率、采样率、声道与内嵌封面
- 增量扫描：按文件大小与 mtime 判断变化，删除后标记缺失
- 稳定 `trackId`：`sha1(rootId + 相对路径)`
- 支持「全部 / 最近添加」虚拟列表与关键字搜索
- 通过签名媒体网关播放，支持 HTTP Range 与拖动进度
- 不需要网易云登录

### 小爱音箱

- 小米账号二维码登录，`serviceToken` / `ssecurity` 加密保存
- Mina 设备发现、设备状态与能力识别
- 按设备型号自动选择直链播放或音乐 API 播放
- 设备页支持音量控制、播放、暂停、识别设备
- 10 秒 MP3 测试音，并回读真实播放状态
- 局域网媒体网关地址选择与持久化
- 当前 Mmix 队列整体投放到小爱音箱
- 本机 / 小爱音箱实时切换，保留歌曲、队列、进度、音量、倍速
- 投放状态下进度平滑推进、暂停冻结、拖动跳转
- 本机音量与设备音量分离，切换时按规则同步

### 设置与更新

- 顶部进入 **设置**，查看当前版本
- 点击 **检查更新** 读取 GitHub `dacj4n/Mmix` 的最新 Release（没有 Release 时回退到最新 Tag）
- 发现新版本可直接打开 GitHub 下载页；检查更新只读取公开版本信息，不上传本地数据

## 技术栈

| 层             | 选型                                             |
| -------------- | ------------------------------------------------ |
| 桌面端         | Electron + Vue 3 + Pinia + Vue Router + naive-ui |
| Core Service   | Node.js + Fastify                                |
| 数据库         | SQLite + Drizzle ORM                             |
| 包管理         | pnpm workspace                                   |
| 构建           | electron-vite / tsc / esbuild                    |
| 分发           | electron-builder（NSIS + portable）              |
| 测试           | Vitest                                           |
| 音频元数据     | `music-metadata`                                 |
| MP3 测试音编码 | `@breezystack/lamejs`                            |

## 运行架构

```text
┌─────────────────────────────┐        HTTP + WS（一次性 token）
│ Electron 渲染进程（Vue）     │ ───────────────────────────────┐
└─────────────────────────────┘                                │
│ preload 白名单 IPC                                           ▼
┌─────────────────────────────┐        spawn      ┌────────────────────────────┐
│ Electron 主进程              │ ────────────────▶ │ Core Service（Fastify）     │
│ 生成 token / 主密钥          │                   │ 播放队列 · 设备 · 媒体网关  │
└─────────────────────────────┘                   └────────────────────────────┘
                                                           │ SQLite
                                                           ▼
                                             小爱音箱 ── GET /media/:token
```

- 桌面端不直接访问数据库，一切通过 Core Service 的 `/api/v1/*` 接口。
- Core Service 默认只监听 `127.0.0.1` 随机端口；选择局域网媒体地址后会监听 `0.0.0.0`，让小爱音箱能访问媒体 URL。
- 共享包（`packages/*`）先编译成 `dist`，Core Service 与桌面端都引用编译产物。

## 环境要求

- Node.js >= 22.14
- pnpm 12.x（`corepack enable` 可自动获得）
- Windows 10/11（桌面端主要在 Windows 上验证）

## 快速开始

```bash
pnpm install
pnpm dev
```

首次启动会编译 `packages/*`，随后由 Electron 主进程拉起 Core Service 并打开窗口。

### 常用命令

```bash
pnpm dev              # 构建共享包并启动 Electron
pnpm dev:remote       # 启动手机遥控 PWA 开发服务（脚手架阶段）
pnpm typecheck        # 全仓库类型检查
pnpm lint             # ESLint（--max-warnings=0）
pnpm test             # 全仓库 Vitest
pnpm format           # Prettier 写入
pnpm smoke:core       # 启动 Core Service 并请求 /api/v1/health
pnpm smoke:m1         # 验证匿名登录态、二维码创建与接口鉴权
pnpm build:packages   # 只编译 packages/*
pnpm build            # 全仓库构建
pnpm package:win      # 一键产出 Windows 安装包与便携版单文件
```

## 打包发布

```bash
pnpm package:win
```

产物在 `apps/desktop/release/`：

| 文件                           | 说明                             | 体积（x64 / v0.2） |
| ------------------------------ | -------------------------------- | ------------------ |
| `Mmix-v<version>-setup.exe`    | NSIS 安装包，向导式安装          | 约 101 MB          |
| `Mmix-v<version>-portable.exe` | 单文件便携版，双击即用，无需安装 | 约 92 MB           |
| `win-unpacked/`                | 未压缩目录，便于排查启动问题     | 约 310 MB          |

版本号只有一个来源：`apps/desktop/package.json` 的 `version`（必须是合法 semver，如 `0.2.0`）。打包脚本会换算成展示用的 tag（`0.2.0` → `v0.2`）注入 `MMIX_VERSION_TAG`，因此：

- 安装包与便携版文件名带版本号（`Mmix-v0.2-setup.exe`）；
- 应用内窗口标题为 `Mmix v0.2`，头部品牌旁的胶囊标签同样显示 `v0.2`；
- exe 文件属性里的 FileVersion 为 `0.2.0`，ProductVersion 为 `0.2.0.0`。

发新版本只需改 `version` 一处。

体积基本由 Electron 运行时决定，其余部分合计不足 25 MB。

### 安装向导

`oneClick: false` 的辅助安装向导，页面顺序：

1. **安装模式**：为当前用户安装（默认，装到 `%LOCALAPPDATA%\Programs\Mmix`，免管理员权限）/ 为所有用户安装（需要 UAC 提权）；
2. **选择安装位置**：可自定义路径，并自动补一级 `Mmix` 子目录；
3. **选择附加任务**：勾选「创建桌面快捷方式」（自定义页，见 `assets/installer.nsh`）；
4. **安装进度**；
5. **完成**：可勾选「运行 Mmix」直接启动。

开始菜单快捷方式总会创建，卸载时连同桌面快捷方式与安装目录一并清理（`deleteAppDataOnUninstall: false`，保留 `%APPDATA%\Mmix` 里的播放数据）。

静默安装（部署/脚本场景）同样可用，且默认创建桌面快捷方式：

```powershell
.\Mmix-0.2.0-setup.exe /S /D=D:\Apps\Mmix
& "D:\Apps\Mmix\Uninstall Mmix.exe" /S
```

打包链路的关键设计：

- **不额外附带 node.exe**：安装包内的 Core Service 用 Electron 自带的 Node 运行时启动（`ELECTRON_RUN_AS_NODE=1`），因此不会和用户机器上的 Node 版本冲突。
- **服务端只打一个文件**：`pnpm build:server` 用 esbuild 把 `packages/server` 及其全部依赖打成 `resources/server/index.cjs`，只有 `better-sqlite3`（原生）与 `netease-cloud-music-api-alger`（大量动态 require）以真实目录随包分发，合计约 13 MB。
- **不需要为 Electron 重编译原生模块**：`better-sqlite3` 自 13.x 起改用 N-API 并自带 `prebuilds/`，Node 与 Electron 通用；这也让 `pnpm dev` 与 vitest 共用同一份二进制。
- **依赖不进 asar**：桌面端把 `vue` / `pinia` / `naive-ui` 放在 devDependencies，渲染层由 Vite 全量打包，`app.asar` 只有约 0.8 MB。
- 服务端运行时目录由 `apps/desktop/scripts/after-pack.cjs` 在打包后整目录拷入 `resources/server`（electron-builder 会强制忽略 `**/node_modules/**`）。
- 数据库迁移文件随包放在 `resources/server/migrations`，由 `MMIX_MIGRATIONS_DIR` 指向。

图标以 `apps/desktop/assets/icon-source.png` 为母版，由 `pnpm build:icons` 生成（`pnpm package:win` 会自动执行）：

| 文件                               | 用途                                               |
| ---------------------------------- | -------------------------------------------------- |
| `assets/icon.ico`                  | 16/24/32/48/64/128/256 多尺寸，内嵌到 exe 与安装包 |
| `assets/icon.png`                  | 1024×1024 主图标，圆角、外部透明                   |
| `assets/icon-<n>.png`              | 16/24/32/48/64/128/256/512，窗口图标与文档用       |
| `src/renderer/src/assets/logo.png` | 128×128，界面头部与启动屏的品牌标识                |

脚本会先按字形包围盒裁成正方形（留 8% 呼吸空间）再套 22% 圆角遮罩，因此在 16px 下也不会糊成一块黑方块。母版是纯黑底设计，圆角以外的区域会被抠成透明。

首次打包需要联网下载 Electron 与 NSIS 工具链；国内网络建议设置镜像：

```bash
$env:ELECTRON_BUILDER_BINARIES_MIRROR = "https://npmmirror.com/mirrors/electron-builder/"
pnpm package:win
```

> 当前未配置代码签名，`setup.exe` 与 `portable.exe` 都会是「未知发布者」，Windows SmartScreen 会拦截一次。图标已内嵌到 exe、安装包与卸载程序；如果资源管理器仍显示旧图标，通常是图标缓存，执行 `ie4uinit.exe -show` 或重启资源管理器即可。

## 配置

桌面端会自动注入下列环境变量，手动运行 Core Service 时才需要自己设置：

| 变量                   | 必填 | 默认值                                        | 说明                                         |
| ---------------------- | ---- | --------------------------------------------- | -------------------------------------------- |
| `MMIX_CORE_TOKEN`      | 是   | —                                             | 管理接口 Bearer token，至少 16 字符          |
| `MMIX_MASTER_KEY`      | 是   | —                                             | 加密 Cookie / 设备凭证的主密钥，至少 16 字符 |
| `MMIX_CORE_HOST`       | 否   | 媒体地址为回环时 `127.0.0.1`，否则 `0.0.0.0`  | 管理接口绑定地址                             |
| `MMIX_CORE_PORT`       | 否   | `0`（随机）                                   | 管理接口端口，`0` 表示随机                   |
| `MMIX_MEDIA_HOST`      | 否   | `127.0.0.1`                                   | 媒体网关对外地址，投放音箱时必须是局域网 IP  |
| `MMIX_MEDIA_PORT`      | 否   | 与 Core 同端口                                | 媒体网关端口                                 |
| `MMIX_MEDIA_SECRET`    | 否   | 同 `MMIX_CORE_TOKEN`                          | 媒体签名密钥，至少 16 字符                   |
| `MMIX_DATA_DIR`        | 否   | `<cwd>/data`                                  | 数据目录（桌面端为 Electron `userData`）     |
| `MMIX_DB_PATH`         | 否   | `<MMIX_DATA_DIR>/mmix.db`                     | SQLite 文件路径                              |
| `MMIX_MUSIC_DIR`       | 否   | 用户 `Music` 目录                             | 默认本地音乐根目录                           |
| `MMIX_ALLOWED_ORIGINS` | 否   | `http://localhost:5173,http://127.0.0.1:5173` | CORS 白名单，逗号分隔                        |
| `MMIX_LOG_LEVEL`       | 否   | `info`                                        | pino 日志级别                                |
| `MMIX_MIGRATIONS_DIR`  | 否   | `packages/database/migrations`                | 数据库迁移目录，打包后由主进程注入           |
| `MMIX_VERSION`         | 否   | `0.1.0`                                       | 健康检查返回的版本号                         |

数据文件（桌面端位于 Electron `userData` 目录）：

```text
mmix.db             SQLite 数据库（播放队列、音源凭证、本地索引）
master.key          经 safeStorage 加密的主密钥
media-config.json   已选择的局域网媒体地址
```

> 换机器或删除 `master.key` 后，已保存的网易云 / 小米登录态将无法解密，需要重新登录。

## 使用指南

### 网易云

1. 顶部进入 **网易云**（或登录页）
2. 扫码登录，失败时可用 Cookie 登录兜底
3. 从个人歌单、喜欢列表或搜索页开始播放

### 本地音乐

1. 顶部进入 **本地音乐**
2. 点击 **添加文件夹**，选择音乐目录
3. 点击 **重新扫描**
4. 扫描完成后在列表中播放或搜索

本地文件绝对路径只保存在服务端，不通过歌曲 API 返回给渲染进程；播放统一走签名媒体 URL。

### 小爱音箱

1. 顶部进入 **设备**
2. 用米家 App 扫码登录小米账号
3. 点击 **刷新设备**，确认列表里出现小爱音箱
4. 在「局域网网卡」中选择电脑的局域网 IP，例如 `192.168.x.x`
5. 放行 Windows 防火墙对应端口
6. 点击设备行的 **识别** 查看型号与能力
7. 点击 **测试播放** 验证声音与状态回读
8. 在播放条上用 **音箱 / 本机** 按钮实时切换目标

不要使用 `127.0.0.1` 作为投放地址，音箱无法访问电脑的回环地址。

### 设置与检查更新

1. 顶部进入 **设置**，确认当前版本
2. 点击 **检查更新** 查看 GitHub 最新版本
3. 如有新版本，点击 **前往 GitHub 下载** 打开 Release 页面

## 目录结构

```text
apps/
  desktop/          Electron 主进程、preload、Vue 渲染层
  remote/           手机遥控 PWA（脚手架）
packages/
  core/             领域模型、错误、WebSocket 事件
  database/         Drizzle schema、SQLite、迁移
  media-gateway/    媒体签名 token
  provider-sdk/     音源 Provider 接口
  provider-netease/ 网易云登录、歌单、搜索与播放地址
  local-library/    本地音乐扫描、元数据、索引与查询
  device-sdk/       设备适配器接口
  device-miot/      小米账号、Mina 设备发现与小爱播放控制
  server/           Fastify Core Service、播放队列、媒体网关
scripts/            开发与烟雾测试脚本
docs/               规划文档（默认不提交）
```

## 主要 API

管理接口统一挂在 `/api/v1` 下，除 `/health` 外都需要 `Authorization: Bearer <MMIX_CORE_TOKEN>`。

| 模块       | 路径                                                                                                                                                                                                                                                                |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 健康检查   | `GET /health`                                                                                                                                                                                                                                                       |
| 播放       | `POST /player/play`、`POST /player/queue/play`、`POST /player/next`、`POST /player/previous`、`POST /player/ended`                                                                                                                                                  |
| 控制       | `POST /player/pause`、`POST /player/resume`、`POST /player/stop`、`POST /player/seek`、`POST /player/volume`、`POST /player/mode`、`POST /player/speed`、`POST /player/progress`                                                                                    |
| 状态       | `GET /player/status`、`GET /player/queue`、`POST /player/target`                                                                                                                                                                                                    |
| 音源       | `GET /search`、`GET /playlists`、`GET /playlists/:id`、`GET /playlists/:id/tracks`、`GET /tracks/:id`、`GET /tracks/:id/lyrics`                                                                                                                                     |
| 收藏       | `GET /favorites`、`POST /favorites`、`DELETE /favorites/:trackId`                                                                                                                                                                                                   |
| 网易云登录 | `POST /auth/netease/qr`、`GET /auth/netease/qr/:key`、`GET /auth/netease/me`、`POST /auth/netease/cookie`、`POST /auth/netease/logout`                                                                                                                              |
| 本地音乐   | `GET /local/folders`、`POST /local/folders`、`DELETE /local/folders/:id`、`POST /local/scan`、`GET /local/scan/status`、`GET /local/tracks`、`GET /local/playlists`                                                                                                 |
| 小米账号   | `POST /auth/xiaomi/qr`、`GET /auth/xiaomi/qr/:sessionId`、`GET /auth/xiaomi/status`、`POST /auth/xiaomi/logout`                                                                                                                                                     |
| 设备       | `GET /devices`、`POST /devices/refresh`、`GET /devices/:id/info`、`GET /devices/:id/status`、`POST /devices/:id/play`、`POST /devices/:id/pause`、`POST /devices/:id/stop`、`POST /devices/:id/volume`、`POST /devices/:id/test-play`、`GET /devices/last-response` |
| 网络与媒体 | `GET /network/interfaces`、`GET /media/config`、`POST /media/config`                                                                                                                                                                                                |
| 实时事件   | `GET /ws`（WebSocket，`sec-websocket-protocol: mmix, <token>`）                                                                                                                                                                                                     |

媒体流接口不在 `/api/v1` 下，也不使用 Bearer 鉴权，而是自带签名：

```text
GET /media/:token          网易云与本地音乐的媒体流
GET /media/test-tone/:token 小爱音箱测试音
```

## 媒体网关与拖动进度

媒体 token 是 `base64url(payload).hmac-sha256`，payload 里带 `sessionId`、`trackId`、`sourceType`、签发时间与过期时间，默认有效期 10 分钟。token 只换一次播放地址，设备拿到的是带查询参数的普通 HTTP URL。

拖动进度之所以能生效，是因为网关把「时间」翻译成了「字节区间」：

```text
用户拖动
  → POST /api/v1/player/seek
  → 重新对设备下发播放命令：<baseUrl>/media/<token>?seek=<秒>
  → 音箱重新请求该 URL
  → 网关用seek 秒数 + 歌曲时长 + 文件大小/上游 contentLength 换算字节偏移
  → 返回 206 Partial Content，从该偏移开始推流
```

支持情况：

| 场景               | 支持   | 说明                                                               |
| ------------------ | ------ | ------------------------------------------------------------------ |
| 本机播放本地音乐   | 是     | 浏览器 `<audio>` 原生发 `Range`，网关返回 206                      |
| 本机播放网易云     | 是     | 同上                                                               |
| 投放后播放本地音乐 | 是     | 网关处理 `?seek=` 换算字节偏移                                     |
| 投放后播放网易云   | 有条件 | 上游支持 Range 时透传 206；上游忽略 Range 时网关本地跳字节并回 206 |

已知精度边界：

- 按字节比例定位只在接近恒定码率时准确，CBR MP3 基本可用，VBR MP3 可能有几秒误差。
- FLAC / AAC / OGG / Opus 按字节比例跳转不精确，本地文件没有帧索引时无法做得更好。
- 上游不返回 `content-length`（且 HEAD 探测失败）时无法计算偏移，会从头播放。
- `?speed=` 参数会带到媒体 URL 上，但网关不消费它，音箱也不会因此变速。

## 安全与隐私

- 管理接口默认只监听 `127.0.0.1`，仅在选择局域网媒体地址后监听 `0.0.0.0`。
- Electron 渲染进程启用 `contextIsolation` 与 `sandbox`，关闭 `nodeIntegration`。
- preload 只暴露白名单 API。
- 网易云 Cookie 使用 AES-256-GCM 加密，主密钥由 Electron `safeStorage` 保护。
- 小米 `serviceToken`、`ssecurity`、`passToken` 加密保存，并加入日志 redact。
- 不保存网易云、小米密码。
- 媒体 URL 使用签名 token 并带过期时间。
- 本地绝对路径只在服务端使用，不通过普通 API 返回。
- 本地媒体流会校验 `realpath`，拒绝逃逸扫描目录。
- 不实现付费内容或版权限制绕过。

## 当前限制

- QQ 音乐与其他第三方音源尚未接入。
- 软件级个人收藏尚未实现；当前「喜欢」属于网易云音源。
- 本地音乐只有「全部 / 最近添加」虚拟列表，不支持自建本地歌单。
- 本地歌词与内嵌歌词展示尚未实现（当前歌词来自网易云）。
- 手机遥控 PWA 仍是脚手架，未提供完整遥控界面。
- 设备端倍速不可控，倍速仅在本机播放时真实生效。
- 小米接口属于非公开协议，兼容性依赖设备型号与固件版本。
- 投放需要电脑与音箱处于同一局域网，并放行防火墙端口。

## 路线图

```text
M1  网易云播放链路与桌面播放器        已完成
M2  本地音乐扫描、索引与播放          已完成
M3  小米账号、设备发现、媒体网关      已完成
M4  播放队列投放与本机/音箱实时切换   已完成
后续 软件级收藏、本地歌单、更多音源、歌词增强、手机遥控
```

`docs/` 目录包含详细规划文档，按约定默认不提交。

## 故障排查

| 现象                                   | 排查方向                                                      |
| -------------------------------------- | ------------------------------------------------------------- |
| 启动即报 `MMIX_CORE_TOKEN is required` | 手动运行时缺少必填环境变量；用 `pnpm dev` 由桌面端注入        |
| 接口 401 / 403                         | Bearer token 不匹配，或媒体 token 过期，重新投放即可          |
| 网易云 / 小米登录态丢失                | `master.key` 被重建，重新登录                                 |
| 音箱无声音                             | 媒体地址是否为局域网 IP、防火墙是否放行、电脑与音箱是否同网段 |
| 投放后拖动无效                         | 音源是否为 VBR / 无损格式；上游是否返回 `content-length`      |
| 本地歌曲列表为空                       | 文件夹未添加或未扫描，检查 `/local/scan/status`               |
| 端口被占用                             | Core 端口设为 `0`（随机）由桌面端自动协商                     |

## 许可证

仓库暂未声明开源许可证，默认保留所有权利。请勿将本项目用于绕过任何平台的付费或版权限制。
