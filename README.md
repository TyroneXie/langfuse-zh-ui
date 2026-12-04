# Langfuse 中文界面

给官方 Langfuse 加一层离线简体中文界面。无需重建 Docker 镜像，也无需迁移数据库。

**当前翻译基于 Langfuse 4.86.0 的网页界面。** 这是独立社区浏览器扩展，与 Langfuse 官方无隶属关系，具体覆盖范围见下文。

![早期登录页汉化示例（Langfuse 4.70.0）](docs/login-zh.png)

## 安装

适用于 Chrome、Edge 等支持 Manifest V3 扩展的桌面浏览器。

1. 将对应版本的 ZIP 安装包解压到一个长期保留的目录。也可以按下方「开发」一节构建安装包。
2. 打开 `chrome://extensions`（Edge 为 `edge://extensions`），启用「开发者模式」。
3. 点击「加载已解压的扩展程序」，选择含 `manifest.json` 的目录。
4. 打开或刷新 Langfuse 网页，扩展会自动翻译界面。

工具栏扩展弹窗里的 **「自动中文」默认开启**。关闭后，已打开的 Langfuse 页面会恢复英文，刷新和新开页面也会保持英文。开关状态保存在本机的浏览器配置中，重启浏览器后继续生效。

从旧版升级后，打开工具栏弹窗，扩展会在需要时重新加载。已有的 Langfuse 页面刷新一次即可加载新版脚本。若弹窗显示「重新加载扩展」，可点击该按钮重试。

Codex 等应用内嵌浏览器未验证扩展安装能力，请用 Chrome 或 Edge。Firefox 与 Safari 未测试。

## 覆盖范围

- 登录页：邮箱、密码、登录、找回密码。
- 组织与项目入口、侧栏导航、可观测性、提示词管理、评估、设置。
- 常用按钮、标签、表头、搜索框占位文字、分页控制与时间筛选。
- 识别动态插入的界面元素；支持恢复原文。
- Langfuse 4.86.0 评分页适配覆盖评分列表、搜索提示、筛选面板、显示列、行高、保存视图、评分分析入口及空状态。Agent 和 Skill 等常见术语保留英文。Trace、Observation、Session 沿用「调用链、观测记录、会话」。
- Langfuse 4.86.0 多级导航覆盖项目、组织及账号设置，调用追踪、会话、主题、告警、Skill、提示词、试验场、评分、评估器、人工标注、数据集、实验、仪表盘及 AI Gateway 的固定子菜单和标签页。
- 仪表盘内置卡片、指标说明、图表复制提示、日期范围和日历、共享筛选器及调用追踪的质量、慢调用、费用快捷预设。
- Langfuse 4.86.0 的仪表盘切换和克隆、自动刷新、文本筛选、用户统计、告警配置和预览、试验场结构化输出、实验空状态、模型设置与项目 MCP & CLI 说明。Skills、提示词、评估器、人工标注及数据集引导页的固定文案支持中文。
- 项目设置中的评分配置、成员角色、集成配置、导出记录、批量操作、审计日志和通知。覆盖表头、空状态、说明和可用的表单选项。

保持原文：输入框的值、代码区、编辑器、Markdown 展示区、数据表格内容、详情页的用户命名标题和实体链接。翻译采用精确词典匹配，没有模型调用或自动翻译服务。

长说明、校验错误、图表文案、部分复杂筛选器和新版本新增的文案可能仍显示英文。人工标注和数据集引导页的官方演示视频保留画面内的英文。控件里的自定义名称如果与词典中的界面词完全相同，仍存在歧义。遇到这种情况可恢复英文核对。服务端日志、API、SDK、用户提交的数据不会被修改。

## 权限与数据

为支持 Langfuse Cloud 和任意域名或 IP 的自建实例，扩展会在符合 Langfuse 路径的 HTTP(S) 页面中检查标题和品牌标识。浏览器可能将该权限显示为「允许在所有站点上使用」。确认是 Langfuse 页面且开关开启后，才会用本地词典翻译界面。`storage` 权限用于保存开关状态。扩展不读取密码值、不发送网络请求、不保存页面正文、不上传遥测、不调用外部翻译接口。

此识别用于避免误用，不是身份认证机制。请在自己的 Langfuse 页面上使用。

## 开发

需要 Node.js 22+ 和 `zip`。

```sh
npm ci
npx playwright install chromium
npm test
npm run build
```

也可以用已有 Chrome 运行测试：`CHROME_PATH=/path/to/chrome npm test`。

日常改动使用 `npm run build`：只更新 `dist/langfuse-zh-ui/`，不生成 ZIP、不改版本号。本机 Edge 直接加载这个目录，改完点「重新加载」即可。

只有明确发布时才运行 `npm run release`：版本号递增一位，构建并生成 `dist/langfuse-zh-ui-<版本>.zip`。包中只有扩展文件、README 和许可证。不要为日常改动反复打包或一次跳过多个版本。

补译请编辑 `extension/dictionary.js`。只添加真实界面文案，避免添加用户提示词或回复样例。修改元素选择范围时，应补充「同样的英文出现在用户数据中仍保持原文」的测试。

## 社区方案调研

核查日期：2026-12-04。

结论：Langfuse 官方目前仍只提供英文 UI，没有可直接安装的语言包。维护者在 2024–2026 年的多条 issue、PR 和 discussion 中明确暂不支持应用内 i18n，建议用户使用浏览器翻译。因此，要获得“全量中文”只能选择社区自建分支，或接受浏览器扩展的局部汉化。

| 方案 | 核查结果 |
| --- | --- |
| [Langfuse 官方 i18n 能力](https://github.com/langfuse/langfuse/blob/main/web/next.config.mjs) | `locales: ["en"]`，没有语言包或 i18n 依赖。多个官方 i18n PR（例如 [#9676](https://github.com/langfuse/langfuse/pull/9676)、[#14236](https://github.com/langfuse/langfuse/pull/14236)）已被关闭。 |
| [yaxzh/langfuse-zh](https://github.com/yaxzh/langfuse-zh) | 原生简体中文社区分支，基于 Langfuse 4.30.0。en/zh-CN 各 5538 条本地化 key，无缺失或空值；有登录/个人资料语言切换和社区 Docker 镜像（`4.30.0-zh.1`）。这是目前最接近完整汉化、可直接部署的方案，但版本比当前 Langfuse 落后较多，升级需要自行 rebase 并重新构建镜像。 |
| [leon30083/langfuse-zh](https://github.com/leon30083/langfuse-zh) | 浏览器汉化插件。最后代码推送为 2025-11-28；manifest 有乱码，默认地址规则未覆盖通用登录页，无发布包。 |
| [icarushuang02/langfuseCN](https://github.com/icarushuang02/langfuseCN) | 扩展词典较大（约 6194 条精确匹配 + 237 条正则），但词典头部标注基于 3.227.0，README 主要覆盖提示词与试验场。 |
| [Micdiane 的导航汉化分支](https://github.com/Micdiane/langfuse/tree/feat/i18n-navigation-zh-cn) | 2026-10-26 增加导航层中文和语言选择；作者明确说明不覆盖导航之外的界面。 |

取舍建议：如果可以接受旧版本，优先使用 `yaxzh/langfuse-zh`，它的中文覆盖最完整且有现成镜像；如果必须跟随当前 Langfuse 版本，只能使用浏览器扩展方案，本项目的目标是在不改动服务器的前提下尽量补齐固定界面文案。本项目从零实现，只参考上述方案的公开说明来比较交付形式，不复制其代码或词典。Langfuse 名称与商标属于原权利人。

## License

MIT，见 [LICENSE](LICENSE)。
