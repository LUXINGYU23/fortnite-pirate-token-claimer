<div align="center">

<a href="#top">
  <img src="docs/banner.svg" alt="Fortnite Pirate Claimer — Rust + WebAssembly" width="100%" />
</a>

<br />

<h3>
  <strong>基于 Rust 与 WebAssembly 的堡垒之夜海盗代币免费商城一键领取工具</strong>
</h3>
<p>
  <sub>使用纯 Rust 与 WebAssembly 构建的轻量级 Chrome / Edge Manifest V3 侧边栏扩展，帮你一键领取 <code>fortnite.com</code> 海盗代币免费商城商品。</sub>
</p>

<p>
  <a href="README.md"><img src="https://img.shields.io/badge/Lang-English-1e293b?style=for-the-badge" alt="English" /></a>
  <a href="README.zh-CN.md"><img src="https://img.shields.io/badge/语言-简体中文-f59e0b?style=for-the-badge" alt="简体中文" /></a>
</p>

<p>
  <a href="https://github.com/LUXINGYU23/fortnite-pirate-token-claimer/actions/workflows/ci.yml"><img src="https://github.com/LUXINGYU23/fortnite-pirate-token-claimer/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <img src="https://img.shields.io/badge/Rust-2024_Edition-ea580c?style=flat-square&logo=rust&logoColor=white" alt="Rust" />
  <img src="https://img.shields.io/badge/WebAssembly-wasm--bindgen-654ff0?style=flat-square&logo=webassembly&logoColor=white" alt="WebAssembly" />
  <img src="https://img.shields.io/badge/Manifest-V3_侧边栏扩展-38bdf8?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome MV3" />
  <img src="https://img.shields.io/badge/防误扣守卫-expectedTotalPrice%3D0-22c55e?style=flat-square" alt="0 V 币守卫" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/开源协议-MIT-fbbf24?style=flat-square" alt="MIT License" /></a>
</p>

<p>
  <a href="#-核心亮点">核心亮点</a> ·
  <a href="#-架构与双重安全守卫">架构与安全审计</a> ·
  <a href="#-快速上手">快速上手</a> ·
  <a href="#-从源码编译">从源码编译</a> ·
  <a href="#-常见问题">常见问题</a>
</p>

</div>

---

## ✨ 核心亮点

当你在《堡垒之夜》中幸运开出极稀有的 **海盗代币（Pirate Shop Access Token）** 后，道具商城中符合条件的 V 币商品会在 14 天内全部变为 `0 V-Bucks` —— 但面对上百件皮肤、捆绑包、表情和音轨，逐一点击确认极其耗时。**Fortnite Pirate Claimer** 用纯 Rust 核心与透明可审计的浏览器侧边栏扩展，帮你安全高效地完成全部免费商品领取。

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🦀 纯 Rust 核心 → WebAssembly</h3>
      <p>Turbo-Stream（<code>.data</code>）流解码、商品树遍历、海盗代币状态检测、捆绑包优先调度、CSRF 自动刷新与限流指数退避均用零依赖纯 Rust（<code>crates/core</code>）实现，并附带完整单元测试。</p>
    </td>
    <td width="50%" valign="top">
      <h3>🛡️ 双重硬编码 <code>0 V-Bucks</code> 防误扣守卫</h3>
      <p>Rust 协议层与约 60 行的页面桥接层<strong>各自独立硬编码</strong> <code>expectedTotalPrice=0</code>；同时 Epic 服务端也会拒绝非 0 价格请求，中途更设有 V 币余额检测，一旦余额减少立即安全熔断中止。</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>📦 全商城 + 完整唱片 &amp; 捆绑包优先</h3>
      <p>并行扫描主商城、独立 <code>/item-shop/jam-tracks</code> 完整唱片目录及页面发现的分类子页，去重合并后优先按原价从高到低领取捆绑包，再自动跳过已随包入库的单品。</p>
    </td>
    <td width="50%" valign="top">
      <h3>🧭 三阶段互动剧院弹窗 + 侧边栏双模式</h3>
      <p>直接在 <code>fortnite.com/item-shop</code> 点击悬浮 <strong>Claim All Free · 一键领取</strong> 弹出居中宽屏剧院（也可点工具栏图标开侧边栏）：支持 12 大品类勾选与总 V 币价值估算、8 列稀有度暗格实时点亮+星光播报、完成金币礼花与一键 <strong>保存清单</strong>。</p>
    </td>
  </tr>
</table>

> [!NOTE]
> 仅在本地复用浏览器已登录的 `www.fortnite.com` 会话，扩展权限最小化（`sidePanel`、本地多日账本 `storage` 与 `https://www.fortnite.com/*`），硬编码 `expectedTotalPrice=0`，不向第三方服务器发起任何请求。

---

## 🏛️ 架构与双重安全守卫

<div align="center">
  <img src="docs/architecture.svg" alt="安全架构与双重 0 V 币防扣守卫" width="100%" />
</div>

### 完整执行时序

```mermaid
sequenceDiagram
    autonumber
    participant UI as 侧边栏界面 (JS)
    participant WASM as Rust 核心 (WASM)
    participant Bridge as content.js (白名单桥接)
    participant Epic as www.fortnite.com

    UI->>WASM: inspect_shop() / run_claim(config)
    WASM->>Bridge: GET item-shop.data + csrf-token.data + get-profile.data
    Bridge->>Epic: 同源 fetch (credentials: include)
    Epic-->>WASM: 返回 Turbo-Stream 响应（商城、CSRF、初始 V 币余额）
    WASM->>WASM: 校验登录状态 & 海盗代币是否生效（>50% V币商品为 0）
    WASM->>WASM: 排期：第一阶段（捆绑包降序）+ 第二阶段（单品）
    loop 第一阶段 —— 优先领取捆绑包
        WASM->>Bridge: POST purchase.data (expectedTotalPrice=0)
        Bridge->>Bridge: 二次独立校验表单键集合与 expectedTotalPrice === "0"
        Bridge->>Epic: 同源 POST 请求
        Epic-->>WASM: 已领取 / 已拥有 / 退避重试 / 刷新 CSRF
    end
    WASM->>Epic: 中期安全核验：重拉商城与 V 币余额
    alt 余额发生减少
        WASM-->>UI: 触发安全熔断 —— 立即中止后续全部领取
    else 余额零变动
        WASM->>WASM: 自动剔除已被捆绑包赠送的单品
        loop 第二阶段 —— 领取剩余免费单品
            WASM->>Epic: POST purchase.data (expectedTotalPrice=0)
        end
        WASM->>Epic: 最终 V 币余额核验
        WASM-->>UI: 展示汇总报告与金币礼花
    end
```

### 30 秒源码安全审计清单

| 审计项 | 对应文件 | 核查要点 |
| :--- | :--- | :--- |
| **路径白名单与二次校验** | [`extension/content.js`](extension/content.js) | 仅放行只读商城/唱片/分类/CSRF/余额 `GET` 路径与 1 个 `POST` 路径（`/item-shop/purchase.data`）；拦截一切多余字段及 `expectedTotalPrice !== "0"`。 |
| **下单表单构造** | [`crates/core/src/protocol.rs`](crates/core/src/protocol.rs) | `build_free_purchase_form()` 硬编码 `expectedTotalPrice=0`，仅发送必要参数。 |
| **V 币余额安全熔断** | [`crates/core/src/engine.rs`](crates/core/src/engine.rs) | 启动前记录余额，捆绑包领完后复查，若 `mid_bal < start_bal` 立即熔断报错中止。 |
| **扩展最小权限** | [`extension/manifest.json`](extension/manifest.json) | 仅声明 `sidePanel`、本地账本 `storage` 与 `https://www.fortnite.com/*`。 |

<details>
<summary><b>查看 <code>www.fortnite.com</code> 白名单接口</b></summary>

1. `GET /item-shop.data?_routes=routes%2Fitem-shop._index` —— 拉取主商城货架、价格与拥有状态
2. `GET /item-shop/jam-tracks.data?_routes=routes%2Fitem-shop.jam-tracks._index` —— 拉取完整 Jam Tracks 唱片目录（上百首歌曲）
3. `GET /item-shop/<category>.data` —— 自动拉取商城页面中发现的单段分类子页（只读）
4. `GET /item-shop/resources/csrf-token.data?_routes=routes%2Fitem-shop.resources.csrf-token` —— 获取当前会话 CSRF Token
5. `GET /item-shop/resources/get-profile.data?_routes=routes%2Fitem-shop.resources.get-profile` —— 读取 V 币钱包余额用于防扣校验
6. `POST /item-shop/purchase.data` —— 仅携带 `csrfToken`、`offerId` 及固定 `expectedTotalPrice=0` 执行免费领取

</details>

---

## 🚀 快速上手

1. 前往 **[Releases 最新版本](https://github.com/LUXINGYU23/fortnite-pirate-token-claimer/releases/latest)** 下载已编译好的压缩包并解压 —— 或自行克隆源码运行 `./build.sh` 生成 [`extension/`](extension/) 目录。
2. 在 Chrome 地址栏打开 **`chrome://extensions`**（Edge 为 **`edge://extensions`**）。
3. 打开右上角的 **开发者模式（Developer mode）**。
4. 点击 **加载已解压的扩展程序（Load unpacked）**，选择本项目的 [`extension/`](extension/) 文件夹。
5. 浏览器访问并登录 **[fortnite.com/item-shop](https://www.fortnite.com/item-shop)**（使用已激活海盗代币的账号）。
6. 在 `fortnite.com/item-shop` 页面右下角点击悬浮 **Claim All Free · 一键领取** 弹出宽屏互动剧院（或点浏览器工具栏图标打开侧边栏）：
   - 自由勾选想要领取的分类（捆绑包、皮肤、表情、唱片、球鞋、载具配件等），实时查看估算总 V 币价值；
   - 可在右上角 `⚙` 调整并发数、请求间隔或先运行 **Dry Run 预览**；
   - 点击 **领取 N 件商品** 观看 8 列稀有度网格逐格点亮（随时按 `Esc` 或点「停止」安全中止）。
7. 完成后可随时点击 **战利品报告 / PDF**（或顶部 `📊` 图标）打开 **14 天累计战利品账本 & 视觉封面 PDF 报告页**（支持按日期/分类统计省下的总 V 币与折合价值、一键「补录今日已领」、暗黑/浅色高清 PDF 导出、JSON 备份恢复及 CSV 导出），最后点 **完成** 刷新商城页！

---

## 🛠️ 从源码编译

### 环境要求

- **Rust**（`stable` 工具链）及 `wasm32-unknown-unknown` 编译目标
- 与 `crates/wasm/Cargo.toml` 版本匹配的 **`wasm-bindgen-cli`**（`0.2.130`）

```bash
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.130
```

### 一键测试与构建

```bash
./build.sh
```

脚本将依次执行：
1. `cargo test --workspace`：运行纯 Rust 核心库的全部单元测试（覆盖 Turbo-Stream 解码与防环、捆绑包优先去重、硬编码 `0 V-Bucks`、Dry Run 零下单、V 币下降安全熔断）；
2. 以体积优化的 `--release` 模式为 `wasm32-unknown-unknown` 编译 `fortnite-pirate-wasm`；
3. 生成浏览器 ES Module 绑定文件至 `extension/pkg/`。

### 项目结构

```text
fortnite-pirate-claimer/
├── Cargo.toml                 # Cargo Workspace 配置（针对 WASM 体积优化）
├── build.sh                   # 一键单元测试 + Release WASM 构建脚本
├── LICENSE                    # MIT 开源协议
├── README.md                  # 英文说明文档
├── README.zh-CN.md            # 简体中文说明文档
├── docs/
│   ├── banner.svg             # 原创项目横幅视觉图
│   ├── architecture.svg       # 双重守卫架构示意图
│   └── logo.svg               # 原创海盗罗盘 × Rust 齿轮徽标
├── crates/
│   ├── core/                  # 纯 Rust 核心库（零浏览器依赖，可直接 cargo test）
│   │   └── src/
│   │       ├── turbo_stream.rs  # Remix / React Router v7 .data 解码器
│   │       ├── shop.rs          # 商品树采集、海盗代币检测、捆绑包优先排期
│   │       ├── protocol.rs      # 白名单接口定义、固定 0 价表单、响应状态解析
│   │       └── engine.rs        # 异步调度器、限流退避、CSRF 刷新与 V 币熔断
│   └── wasm/                  # wasm-bindgen 浏览器侧边栏绑定层
└── extension/                 # 可直接加载的 Chrome / Edge MV3 扩展包
    ├── manifest.json          # 最小权限声明（仅 sidePanel + fortnite.com）
    ├── background.js          # 点击扩展图标打开侧边栏
    ├── content.js             # ~60 行极简白名单同源 fetch 桥接
    ├── panel.html / .css / .js# 中英双语 Corsair Forge 侧边栏界面
    ├── icons/                 # 4× 抗锯齿超采样图标（16/32/48/128）
    └── pkg/                   # 编译生成的 WASM 二进制与 JS 胶水代码
```

---

## ❓ 常见问题

<details>
<summary><b>为什么采用 Rust/WASM 浏览器扩展，而不是独立的命令行程序？</b></summary>

`https://www.fortnite.com/item-shop.data` 前端部署了 Cloudflare 防护，非浏览器直连 HTTP 请求会被直接拦截（返回 `HTTP 403`）。将纯 Rust 核心编译为 WebAssembly 运行在浏览器侧边栏中，可以直接复用你正常打开并登录的同源浏览器会话，无需手动拷贝 Cookie 或导出敏感 Token，体验更安全顺畅。

</details>

<details>
<summary><b>有没有可能误扣我的 V 币？</b></summary>

项目内置三重独立防线：
1. Rust 核心层在构造表单时硬编码 `expectedTotalPrice=0`；
2. 页面桥接层 `content.js` 在发出 `fetch` 前再次解析表单，只要 `expectedTotalPrice !== "0"` 或出现多余字段就立刻拦截；
3. Epic 服务端本身也会校验期望价格，若商品非免费会直接拒绝；且引擎会在执行前、捆绑包领完后和结束时三次核验 V 币钱包余额，发现余额下降即刻熔断中止。

</details>

<details>
<summary><b>会触碰游戏本体或 Easy Anti-Cheat（EAC）反作弊吗？</b></summary>

不会。本扩展仅运行在桌面浏览器中的 `www.fortnite.com` 网页端，完全不接触本地《堡垒之夜》客户端文件或游戏进程。不过任何非官方自动化操作均不受 Epic 官方背书，建议保持温和的并发（1–2）与请求间隔（250ms 以上），并按自身风险偏好谨慎使用。

</details>

---

## 📄 免责声明与开源协议

- 本项目基于 **[MIT License](LICENSE)** 开源。
- 本项目与 Epic Games, Inc. 没有任何隶属、背书或赞助关系。Fortnite 与 V-Bucks 为 Epic Games, Inc. 的注册商标。
- 在任何账号上加载浏览器扩展前，强烈建议先自行查阅完整源码。
