# 法学引注助手

按《法学引注手册》（第二版）的规则，把各种格式的引注（GB/T 7714、Zotero/Chicago、APA、MLA、Bluebook、RIS/EndNote/BibTeX 题录等）或零散的文献信息转换为手册格式。

- **网页版**：单个 HTML 文件，双击即可在浏览器中使用，无需安装。
- **桌面版**（macOS / Windows）：在网页版基础上增加本地文献库与附件管理、API 密钥存入系统钥匙串、PDF 离线解析、WebDAV同步。

## 主要功能

- 50 种文献类型，覆盖中文、英、德、法、日等语种；内置 CSSCI 法学、综合性社会科学与高校学报期刊名录，用于规范期刊名称。
- 一句话识别：粘贴一条引注或一句描述，自动拆分为作者、标题、期刊、年期等字段；输入 DOI 或 ISBN 可直接查询书目信息。
- 批量转换与校对，自动处理重复引用的简称。
- 检查书稿：导入 Word 书稿（.docx），逐条检查脚注（或尾注），缺少出处、书名号不完整、无法识别的脚注标红，未标页码的标橙，可联网查找缺失信息；勾选采用的修改后导出校对过的书稿，正文与其他格式不变；也可由脚注直接生成参考文献。
- 参考文献：按语种、按类别，或类别与语种交叉分为两级，按作者或时间排序；多种编号样式（[1]、1.、（1）等），可连续编号或每组重新编号；导出 Word（.docx）、纯文本、Markdown，以及供 Zotero / EndNote / NoteExpress 导入的 RIS、BibTeX。
- 文献库：标签、按标签筛选、查找并合并重复条目、对选中条目联网补全缺失信息；每条文献可写 Markdown 笔记（桌面版保存为库目录中的 .md 文件，可在程序内编辑或用默认应用打开）。
- 同步（桌面版）：WebDAV 同步（坚果云、群晖 / 威联通 NAS、Nextcloud 等），可分别选择同步条目、笔记、附件、设置；也可把文献库数据保存在库目录中，用坚果云、iCloud 等同步盘同步整个库目录。
- 文件识别：PDF、Word（.docx）、网页、题录文件。PDF 依次读取：文件元数据（XMP、文档属性，须与正文核对一致）→ 文中自带的引用格式 → 标注字段（文章编号、DOI、作者简介）→ CIP 数据 / 学位论文封面 → 首页版面。
- 联网核查：信息不全时，用 DOI 或标题查询 Crossref / OpenAlex 公开书目数据补全（只发送 DOI、标题和第一作者）。
- 检查更新：可在设置中开启，有新版本时在页面顶部提示（默认关闭）。
- 可选的 AI 识别：自行填写任一兼容服务（DeepSeek、通义千问、Kimi、智谱、OpenAI、Anthropic 或自定义地址）的 API 密钥。

## 下载

在 [Releases](../../releases) 页面下载最新的安装包和网页版；

- macOS 版仅支持 Apple 芯片，未经公证：首次打开请在设置-隐私和安全性中选择“仍要打开”。
- Windows 版需要 WebView2（Windows 10/11 一般已自带，缺少时安装程序会自动下载）。

## 从源码构建

```bash
python3 src/build.py          # 生成 法学引注助手.html，并更新 desktop-tauri/app
cd desktop-tauri && npm ci
npm run build:mac             # macOS：生成 dist/*.dmg
npx tauri build --bundles nsis   # Windows：生成 NSIS 安装程序
```

桌面版需要 Rust 工具链。推送 `v*` 标签时，GitHub Actions 会自动打包两个平台并发布到 Releases。

## 目录

| 路径 | 内容 |
| --- | --- |
| `src/` | 页面源码：规则引擎（`core*.js`）、文件读取、联网核查、AI、界面；`build.py` 打包为单个 HTML |
| `desktop-tauri/` | 桌面版外壳（Tauri 2，使用系统自带浏览器内核） |
| `.github/workflows/` | 自动打包配置 |

本仓库不包含《法学引注手册》原文。

## 许可

MIT
