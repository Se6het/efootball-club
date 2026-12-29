# 复古报刊主题（Football Gazette）

`newspaper` 是项目中的可选界面主题，完全独立于像素主题，基于 `styles.css` 的常规布局构建。

## 入口与切换

- `index.html`：加载 `styles/newspaper.css`；首屏脚本恢复 `localStorage['efootball-ui:theme']`。
- `src/theme.js`：注册 `pixel / pixel-light / classic / newspaper` 四套主题，右上角 `createThemePicker` 选择器可即时切换，并同步 `theme-color`。
- 像素样式表（`link[data-pixel-theme]`）只在 `pixel` / `pixel-light` 主题启用；`newspaper` 与 `classic` 共用原始 `styles.css`。
- 默认主题保持 `classic`。

## 视觉系统

- 纸张 `#F4EBD8`、卡片 `#FBF6EA`、次级纸色 `#EFE3C8`、墨色 `#1E1A16`、次级墨色 `#5E5548`、分隔线 `#8B7E6A`、强调深红 `#8B1E1E`；
  胜 `#2F5D3A`、平 `#8A6D3B`、负 `#7A2E2E`。
- 标题使用本地衬线回退栈（Songti SC / STSong / Noto Serif CJK SC / SimSun）；英文报头使用 Georgia；
  正文使用清晰的中文无衬线；比分、排名、统计使用等宽数字字体。不依赖外部字体 CDN。
- 纸张颗粒为轻量 CSS 重复纹理，没有大面积渐变或模糊阴影；卡片 1px 细线、直角。

## 页面映射

| 页面 | 报刊化呈现 |
| --- | --- |
| 联赛总览 | 足球周刊头版：报头、头条、头条放大、赛程/榜单简表 |
| 赛程 | 赛程公告：轮次章节、NEXT UP 标记、印刷状态标签 |
| 下一场 / 录入 / 战报 | 比赛前瞻单、纸质记分表、赛事战报 |
| 积分榜 / 球员榜 | 统计公报 / 数据专栏，浅棕表头、细横线 |
| 新闻 / 赔率 | 体育报纸（报头、头条、分栏）+ 复古预测表 |
| 颁奖 | 冠军特别刊：双线边框、领奖台、古铜/银/铜色 |
| 档案 | 装订式足球年鉴：赛季卡、名人堂教练卡、纪录册 |
| 初始化 | 纸质登记表 |

## 资源与主题判断

- 队徽：`classic` / `newspaper` 使用 `assets/crests-original/` 的本地彩色队徽；`pixel` / `pixel-light` 使用 `assets/crests/` 的像素队徽。
- 图表：`src/chart.js` 的环形图调色板按主题选择（`classic` / `pixel`（含浅色像素） / `newspaper`）。
- 顶部与文案：`src/main.js` 在 `newspaper` 下渲染报头与栏目索引；总览、新闻、初始化与档案的少量标题文案按主题切换；其余主题保持原有结构与样式。

> 说明：本主题同时适配了上游后来新增的赛前情报、新闻全文弹窗、新闻分组折叠、排名概率矩阵、宽版球队详情与球员榜三榜等组件。

## 验证

- `npm test`：17 个测试文件 / 331 tests passed。
- 1440 / 1280 / 1024 / 768 / 390 宽度下页面无整页横向溢出；表格仅在自身 `.table-wrap` 内横向滚动。
- 主题切换、刷新后保留、队徽源切换、图表配色与弹窗均经过验证。
