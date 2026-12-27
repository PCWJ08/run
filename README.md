<div align="center">

# 正午田径场 · Noon Track

**第三人称 3D 追逃小游戏 —— 刷脸进入操场，别被保安大叔撞到**

[![在线试玩](https://img.shields.io/badge/在线-run.weidenglu.com-c34b35)](https://run.weidenglu.com)
[![License: MIT](https://img.shields.io/badge/license-MIT-2e8f7a)](LICENSE)
[![Three.js](https://img.shields.io/badge/three.js-r160-3a5fa8)](https://threejs.org)
[![Zero Build](https://img.shields.io/badge/构建-无-c08a2a)](https://github.com/PCWJ08/run)

[在线试玩](https://run.weidenglu.com) · [报告问题](https://github.com/PCWJ08/run/issues)

![游戏大厅](public/screenshots/lobby.jpg)

</div>

---

## 简介

你在学校河道私自路亚，被保安大叔发现了。刷脸进入操场之后，想办法别被他撞到。

单个 HTML 文件，无构建步骤、无框架。整个体育场由代码在启动时程序化生成，人物与动作来自 17 个 GLB。

| 漫游 | 刷脸 | 追捕 |
| --- | --- | --- |
| ![漫游](public/screenshots/roam.jpg) | ![刷脸](public/screenshots/scan.jpg) | ![追捕](public/screenshots/chase.jpg) |

## 玩法流程

| 阶段 | 做什么 |
| --- | --- |
| **大厅** | 点「开始游戏」进入 |
| **漫游** | 找到操场左侧的刷脸机 |
| **刷脸** | 站进机器正前方 2 米内，保持静止 2 秒 |
| **剧情** | 按空格开始 |
| **追捕** | 撑得越久，分数越高 |

## 规则

- **体力**决定速度：满体力时 Shift 是忍者跑（14 m/s）；体力低于 20 降为 6 m/s 且无法跳跃；体力归零后继续奔跑，生命持续流失。
- **保安大叔**按「待机 → 追踪 → 红光前摇 → 直线冲刺 → 力竭」循环。被撞到扣 20~30 点生命并被撞飞；**跳起来可以躲开**。前摇与力竭的时长每次随机，无法预判。
- **掉头发**：被撞时头发落地，3 秒后可走过去捡回，捡回时返还本次扣除的生命。
- **计分**：每撑满 10 秒 +5，成功躲过一次冲刺 +10。
- **隐身** `Y` / **换肤** `P` 随时可用，大厅里也能预览。

## 操作

| 操作 | 键鼠 | 触屏 |
| --- | --- | --- |
| 移动 | `W` `A` `S` `D` / 方向键 | 左下摇杆 |
| 转向 | 移动鼠标 | 右半屏拖动 |
| 忍者跑 | 按住 `Shift` | 按住「加速」 |
| 跳跃 | `空格` | 「跳」 |
| 出拳 | 鼠标左键 | 「出拳」 |
| 切换视角 | `V` | 「视角」 |
| 隐身 / 换肤 | `Y` / `P` | 「隐身」/「换肤」 |
| 重开 | `R` | 顶栏「重开」 |
| 排行榜 | `L` | 顶栏「排行榜」 |
| 全屏 | `F` | 右上角图标 |

鼠标点击画面锁定指针；指针锁定不可用时自动降级为滑动视角。触屏设备切换为摇杆布局，竖持时提示横屏。

## 全球排行榜

- 顶栏「排行榜」或 `L` 键随时查看；每局结束自动提交成绩并显示名次。
- 玩家地区根据网络出口解析为「国家 · 地区」，**不保存 IP 地址**。

## 本地运行

```bash
# 仅前端（排行榜接口不可用，界面自动降级）
npx serve public

# 含排行榜后端
npm install
npm run dev
```

## 目录结构

```
public/
├── index.html          游戏本体（three.js、加载器、控制器、逻辑全部内联）
├── glb/                模型与动作（boss / player）
├── icons/              应用图标
├── screenshots/        截图
├── manifest.json       PWA 清单（支持安装到桌面）
├── sw.js               Service Worker（静态资源缓存）
└── share.jpg           分享卡片图
worker/
└── index.js            排行榜接口
```

## 技术要点

- 场地几何、贴图、碰撞体由同一份尺寸配置驱动，启动时程序化生成。
- 动作按文件名模糊匹配绑定；缺失动作回退到独立克隆的待机动作。
- 玩家外观靠分块显隐实现（掉发 / 隐身），动作与原模型完全一致。
- 按帧率自适应画质：先调像素比，再降阴影贴图，最后关闭实时阴影。
- 音效全部由 Web Audio 实时合成，无音频文件。

## 许可

[MIT](LICENSE) © 2026

模型与动作来自 [Mixamo](https://www.mixamo.com)，遵循 Adobe 的使用条款。

<div align="center">
<sub><a href="https://weidenglu.com">未登录 · 亲署</a></sub>
</div>
