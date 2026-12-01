# MMIX

MMIX 是一个桌面优先的个人音乐中枢：统一管理网易云、本地音乐等音源，并把播放队列投放到本机或小爱音箱。

当前状态：**M1 网易云播放链路、M2 本地音乐扫描与播放、M3 小爱音箱接入、M4 本机/音箱实时切换均已完成**。

## 核心理念

```text
音源（网易云 / 本地音乐 / QQ / 第三方）
        ↓
统一播放队列与播放状态
        ↓
媒体网关（签名 URL + Range）
        ↓
播放目标（本机 / 小爱音箱 / 未来其他设备）
```

- 音源只负责提供歌曲、歌单和播放地址。
- 播放队列不绑定任何音源，也不绑定任何设备。
- 小爱音箱是独立设备控制能力，不依赖网易云登录。
- 本机与小爱音箱共享同一首歌、同一队列、同一进度。

## 已实现功能

### 播放器

- 无登录本地播放器模式
- 网易云二维码登录与 Cookie 登录兜底
- 网易云个人歌单、网易云喜欢、歌曲搜索
- 歌单“播放全部”、完整播放队列、上一首、下一首、自动下一首
- 顺序播放、列表循环、随机播放、单曲循环
- 播放模式本地持久化
- 进度、音量、倍速、静音控制
- 全局快捷键：
  - `Space` 播放/暂停
  - `←` / `→` 后退/前进 5 秒
  - `Ctrl + ←` / `Ctrl + →` 上一首/下一首
  - `↑` / `↓` 音量 ±5
  - `M` 静音
  - `L` 播放详情
  - `Esc` 关闭浮层
- 播放列表面板、定位到正在播放歌曲
- 全屏播放详情、LRC 与翻译歌词、歌词高亮和点击跳转
- 自适应全宽布局、自绘窗口控制、浮动滚动条

### 本地音乐

- 默认读取系统音乐目录
- 添加 / 移除本地音乐文件夹
- 递归扫描 MP3、FLAC、WAV、M4A、AAC、OGG、Opus
- 解析标题、歌手、专辑、时长、码率、采样率、声道与封面
- 增量扫描：按文件大小和 mtime 判断变化
- 文件删除后标记缺失
- 稳定 `trackId`：`sha1(rootId + 相对路径)`
- 本地歌曲通过签名媒体网关播放，支持 Range
- 未登录网易云也能播放本地歌曲

### 小爱音箱

- 小米账号二维码登录
- `serviceToken` / `ssecurity` 加密保存
- Mina 设备发现、设备状态与能力识别
- 设备型号识别，自动选择直链播放或音乐 API 播放
- 设备页支持音量控制、播放、暂停、识别设备
- 10 秒 MP3 测试音与真实播放状态确认
- 局域网媒体网关地址选择
- 当前 MMIX 队列投放到小爱音箱
- 本机 / 小爱音箱实时切换，保留歌曲、队列、进度、音量、倍速
- 投放状态下进度平滑推进、暂停冻结、拖动跳转
- 本机音量与设备音量分离，切换时按规则同步

## 技术栈

- Electron + Vue 3 + Pinia + Vue Router
- Core Service：Node.js + Fastify
- 数据库：SQLite + Drizzle ORM
- 包管理：pnpm workspace
- 测试：Vitest
- 音频元数据：`music-metadata`
- MP3 测试音编码：`@breezystack/lamejs`

## 环境要求

- Node.js >= 22.14
- pnpm 12.x
- Windows 10/11（桌面端主要在 Windows 验证）

## 快速开始

```bash
pnpm install
pnpm dev
```

常用命令：

```bash
pnpm dev          # 构建共享包并启动 Electron
pnpm dev:remote   # 启动手机遥控 PWA 开发服务
pnpm typecheck
pnpm lint
pnpm test
pnpm smoke:core   # 启动 Core Service 并请求 /api/v1/health
pnpm smoke:m1     # 验证匿名登录态、二维码创建和接口鉴权
pnpm build:packages
pnpm --filter @mmix/desktop build
pnpm --filter @mmix/remote build
```

`pnpm dev` 会先编译 `packages/*`，然后由 Electron 主进程启动 Core Service。Core Service 默认绑定 `127.0.0.1` 随机端口，并通过一次性 token 与桌面端通信。选择局域网媒体地址后，Core Service 会监听 `0.0.0.0` 以使小爱音箱可以访问媒体 URL。

## 使用本地音乐

1. 进入顶部 **本地音乐**
2. 点击 **添加文件夹**，选择存放音乐的目录
3. 点击 **重新扫描**
4. 扫描完成后，在歌曲列表中播放或搜索
5. 本地歌曲不需要网易云登录

本地文件绝对路径只保存在服务端，不通过歌曲 API 返回给渲染进程。播放时统一使用签名媒体 URL。

## 使用小爱音箱

1. 进入顶部 **设备**
2. 使用米家 App 扫码登录小米账号
3. 点击 **刷新设备**，确认看到小爱音箱
4. 在“局域网网卡”中选择电脑的局域网 IP，例如 `192.168.x.x`
5. 允许 Windows 防火墙访问对应端口
6. 点击设备行的 **识别** 查看型号和能力
7. 点击 **测试播放** 验证声音和状态
8. 在播放队列中使用底部播放条的 **音箱 / 本机** 按钮实时切换目标

不要使用 `127.0.0.1` 作为投放到音箱的媒体地址，音箱无法访问电脑本机回环地址。

## 目录结构

```text
apps/
  desktop/          Electron 主进程、preload、Vue 渲染层
  remote/           手机遥控 PWA
packages/
  core/             领域模型、错误、WebSocket 事件
  database/         Drizzle schema、SQLite、迁移
  media-gateway/    媒体签名 token
  provider-sdk/     音源 Provider 接口
  provider-netease/ 网易云登录、歌单、搜索与播放地址
  local-library/    本地音乐扫描、元数据、索引与查询
  device-sdk/       设备适配器接口
  device-miot/      小米账号、Mina 设备发现与小爱播放控制
  server/           Fastify Core Service、播放队列与媒体网关
scripts/            开发与烟雾测试脚本
docs/               规划文档（默认不提交）
```

## 主要 API

```text
/api/v1/player/*          播放队列、控制、进度与目标切换
/api/v1/local/*           本地文件夹、扫描状态、歌曲与虚拟列表
/api/v1/auth/xiaomi/*     小米二维码登录、状态与退出
/api/v1/devices/*         设备列表、识别、状态与控制
/api/v1/media/config      媒体网关地址配置
/api/v1/network/interfaces 本机局域网网卡
/media/:token             网易云/本地音乐签名媒体流
/media/test-tone/:token   小爱测试音
```

## 安全与隐私

- Core Service 管理接口默认只监听 `127.0.0.1`，选择局域网媒体地址时才会监听 `0.0.0.0`。
- Electron 渲染进程启用 `contextIsolation` 和 `sandbox`，关闭 `nodeIntegration`。
- preload 只暴露白名单 API。
- 网易云 Cookie 使用 AES-256-GCM 加密，主密钥由 Electron `safeStorage` 保护。
- 小米 `serviceToken`、`ssecurity`、`passToken` 加密保存，并加入日志 redact。
- 不保存网易云、小米密码。
- 媒体 URL 使用签名 token，支持过期时间。
- 本地绝对路径只用于服务端读取，不通过普通 API 返回。
- 本地文件媒体流会校验 `realpath`，拒绝逃逸扫描目录。
- 不实现付费内容或版权限制绕过。

## 当前限制

- QQ 音乐和其他第三方音源尚未接入。
- 软件级个人收藏尚未实现；当前“网易云喜欢”属于网易云音源。
- 本地音乐支持虚拟列表“全部 / 最近添加”，暂不支持用户自建本地歌单。
- 本地歌词和内嵌歌词展示尚未实现。
- 小米接口属于非公开协议，兼容性依赖设备型号和固件版本。
- 小爱音箱投放需要电脑与音箱处于同一局域网，并放行防火墙端口。

## 路线图

```text
M1  网易云播放链路与桌面播放器        已完成
M2  本地音乐扫描、索引与播放          已完成
M3  小米账号、设备发现、媒体网关      已完成
M4  播放队列投放与本机/音箱实时切换   已完成
后续 软件级收藏、本地歌单、更多音源、歌词增强
```

`docs/` 目录包含详细规划文档，按约定默认不提交。
