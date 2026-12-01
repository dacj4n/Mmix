# MMIX

MMIX 是一个桌面优先的个人音乐中枢：接入第三方音乐账号、本地音乐和小米音箱，并把播放队列投放到本机或音箱。

当前状态：**M1 网易云登录与个人播放链路已完成；M3 小米账号、设备发现与媒体网关基础能力已接入**。

已实现：

- 无登录本地模式：播放器不依赖任何第三方账号
- 小米账号二维码登录、加密保存 serviceToken/ssecurity
- 小爱音箱设备发现、设备状态与能力矩阵
- Mina ubus 播放 URL、暂停、继续、停止、音量、续播控制
- 局域网媒体网关配置与连通性自检入口
- 网易云二维码登录 + Cookie 登录兜底
- 网易云个人歌单、网易云喜欢、歌曲搜索
- 音源与设备控制分离：后续 QQ、本地、第三方音源只提供播放队列，小爱音箱作为独立设备控制
- 歌单“播放全部”、播放队列、上一首/下一首/自动下一首
- 本机播放、进度/音量/模式/倍速控制
- 全屏播放详情、LRC 歌词与翻译、当前行高亮、点击歌词跳转
- 媒体网关签名 URL 与上游音频 Range 代理
- Cookie 使用 AES-256-GCM 加密，主密钥由 Electron `safeStorage` 保护
- 无原生菜单栏，自绘窗口标题栏与主题融合
- 桌面端登录页、首页、搜索页、歌单页、收藏页、播放详情和浮动播放条

## 技术栈

- Electron + Vue 3 + Pinia + Vue Router + naive-ui
- Core Service：Node.js + Fastify + WebSocket
- 数据库：SQLite + Drizzle ORM
- 包管理：pnpm workspace
- 测试：Vitest

## 环境要求

- Node.js >= 22.14
- pnpm 12.x

## 常用命令

```bash
pnpm install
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

`pnpm dev` 会先编译 `packages/*`，然后由 Electron 主进程启动 Core Service。Core Service 绑定 `127.0.0.1` 随机端口，并通过一次性 token 与桌面端通信。

## 目录结构

```text
apps/
  desktop/       Electron 主进程、preload、Vue 渲染层
  remote/        手机遥控 PWA
packages/
  core/          领域模型、错误、WebSocket 事件
  database/      Drizzle schema、SQLite、迁移
  media-gateway/ 媒体签名 token
  provider-sdk/  音源 Provider 接口
  provider-netease/ 网易云登录、歌单、搜索与播放地址
  device-sdk/    设备适配器接口
  server/        Fastify Core Service、播放队列与媒体网关
scripts/         开发与烟雾测试脚本
docs/            规划文档（默认不提交）
```

## 安全基线

- Core Service 管理接口只监听 `127.0.0.1`。
- Electron 渲染进程启用 `contextIsolation` 和 `sandbox`，关闭 `nodeIntegration`。
- preload 只暴露白名单 API。
- 账号凭据加密存储；不保存第三方密码。
- 媒体网关只允许代理已登记媒体源，并拒绝本机/内网目标。
- 不保存网易云密码，不实现付费/版权限制绕过。
