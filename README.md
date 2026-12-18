<div align="center">

# 正午田径场 · Noon Track

**第三人称 3D 追逃小游戏 —— 刷脸进入操场，别被保安大叔撞到**
[![在线试玩](https://img.shields.io/badge/在线-run.weidenglu.com-c34b35)](https://run.weidenglu.com)
[![License: MIT](https://img.shields.io/badge/license-MIT-2e8f7a)](LICENSE)
[![Three.js](https://img.shields.io/badge/three.js-r160-3a5fa8)](https://threejs.org)
[![Zero Build](https://img.shields.io/badge/构建-无-c08a2a)](https://github.com/PCWJ08/run)

*A third-person 3D chase game. One HTML file, no build step, models loaded from GLB.*

[在线试玩](https://run.weidenglu.com) · [报告问题](https://github.com/PCWJ08/run/issues)

![游戏大厅](public/screenshots/lobby.jpg)

</div>

---

## 简介

你在学校河道私自路亚，被保安大叔发现了。刷脸进入操场之后，想办法别被他撞到。

整个体育场——400 米标准跑道、足球场、看台、主席台、四角灯柱、围栏与刷脸终端——全部由代码在启动时程序化生成，没有一张建模的场地贴图。人物与动作来自 15 个 GLB，按文件名模糊匹配绑定到游戏动作表。

没有构建步骤，没有框架，没有服务端。打开即玩。

| 漫游 | 刷脸 | 追捕 |
| --- | --- | --- |
| ![漫游](public/screenshots/roam.jpg) | ![刷脸](public/screenshots/scan.jpg) | ![追捕](public/screenshots/chase.jpg) |

## 玩法流程

| 阶段 | 做什么 |
| --- | --- |
| **大厅** | 角色展示与操作说明，点「开始游戏」进入 |
| **漫游** | 自由走动，找到操场左侧的刷脸机 |
| **刷脸** | 站进机器正前方 2 米内的 120° 扇形，保持静止 2 秒 |
| **剧情** | 交代前情，按空格开始 |
| **追捕** | 保安大叔入场，撑得越久越好 |

## 规则

**体力**决定你能跑多快：

- 正常状态下按住 Shift 是忍者跑（14 m/s），体力消耗 10/秒
- 体力低于 20 进入虚弱，忍者跑降为 6 m/s 且无法跳跃
- 体力归零后仍按住 Shift 奔跑，生命会以 10/秒持续流失
- 站着不动每秒回 12，走动每秒回 8

**保安大叔**的行为是一套五段状态机：

| 状态 | 行为 |
| --- | --- |
| 待机 | 入场后停 0.8 秒 |
| 追踪 | 锁死你的位置追过来，10.5 m/s；超过 40 米时以 18 m/s 疾跑入场 |
| 前摇 | 进入 10 米立刻原地停住、全身爆红光，持续 0.18~0.5 秒随机 |
| 冲刺 | 锁定方向直线猛冲 18 m/s，最长 1 秒，途中只能小幅修正方向 |
| 力竭 | 原地站立 1.8~3.2 秒随机，这是你唯一的喘息窗口 |

被撞到会扣 20~30 点生命（随机），并被撞飞加 0.55 秒硬直。**跳起来可以躲开**——离地超过 0.6 米时大叔会从你脚下穿过去。

## 操作

| 操作 | 方式 |
| --- | --- |
| 移动 | `W` `A` `S` `D` 或方向键 |
| 忍者跑 | 按住 `Shift` |
| 跳跃 | `空格` |
| 出拳 | 鼠标左键（勾拳 / 组合拳 / 回旋踢随机抽一个，不重复） |
| 视角 | `V` 切换第三人称 / 第一人称 |
| 重开 | `R` |
| 隐藏界面 | `H` |
| 释放鼠标 | `Esc` |

鼠标点击画面即可锁定指针；指针锁定不可用时（内嵌浏览器、iframe）自动降级为滑动视角。

## 技术实现

- **渲染**：Three.js r160，ACES 色调映射，sRGB 输出。4096 级阴影贴图跟随玩家，按贴图像素对齐，移动时阴影边缘不抖
- **场景**：跑道用 `ShapeGeometry` 加洞生成，草坪条纹、看台座椅（`InstancedMesh`）、围栏立柱全部程序化；贴图用 Canvas 现场烘焙
- **角色**：Mixamo 骨骼，模型与动作分离存放。动作按文件名模糊匹配（`ACTION_SPECS`），缺失动作回退到独立克隆的 idle
- **手感**：跳跃顶点约 2.24 米，高于大叔冲刺时的头顶高度；贴地吸附避免跨场地台阶时误判腾空；出拳分蓄力/出击/收招三段倍速，镜头前推与 FOV 收紧共用一条冲击包络
- **音效**：Web Audio 实时合成（振荡器 + 滤波噪声 + 压缩器），无音频文件；大叔的方位按世界坐标换算成左右声像
- **自适应**：开场 120 帧预热后按帧率调节像素比，像素比降到底仍掉帧则逐级降低阴影贴图分辨率，最后关闭实时阴影
- **加载**：17 个 GLB 并行加载，按字节权重驱动进度条；必需模型缺失时按 `file://` 与线上环境给出不同排查方向

## 本地运行

模型走相对路径外部加载，浏览器在 `file://` 下会拦截读取，所以需要任意静态服务器：

```bash
# 任选其一
npx serve public
python -m http.server 8080 --directory public
```

然后打开 `http://localhost:8080`。

## 部署

纯静态站点，由 Cloudflare Workers Static Assets 分发，不声明 Worker 入口，请求不触发 Worker 调用：

```bash
npm install
npx wrangler deploy
```

缓存策略写在 `public/_headers`：`index.html` 始终回源，`glb/` 长期缓存。

## 目录结构

```
public/
├── index.html          游戏本体（three.js、加载器、控制器、逻辑全部内联）
├── glb/
│   ├── boss/           保安大叔模型 + 3 个动作
│   └── player/         玩家模型 + 12 个动作
├── icons/              PWA 图标
├── screenshots/        商店页与 README 截图
├── manifest.json
├── _headers            缓存策略
└── share.jpg           分享卡片图
```

## 已知限制

- 目前只适配桌面端：依赖键盘与指针锁定，手机浏览器打开无法操作
- 大叔没有血量，出拳只是动作表现，不构成伤害
- 没有存档与排行榜，一局结束即重开

## 许可

[MIT](LICENSE) © 2026

模型与动作来自 [Mixamo](https://www.mixamo.com)，遵循 Adobe 的使用条款。

<div align="center">
<sub><b>未登录 · 亲署</b></sub>
</div>
