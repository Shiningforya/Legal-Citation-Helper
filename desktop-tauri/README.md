# 法学引注助手 · 桌面版（Tauri）

使用系统自带的浏览器内核（macOS：WebKit；Windows：WebView2），安装包约 2 MB。页面代码在 `../src`。

## 重新打包（macOS）

```bash
cd src && python3 build.py            # 生成网页版，并更新 desktop-tauri/app
cd ../desktop-tauri
npm install                            # 首次需要
npm run build:mac                      # 生成 dist/法学引注助手-版本-mac-apple-silicon.dmg
```

需要 Rust（`~/.cargo/bin`，用 rustup 安装）和 Xcode 命令行工具。

## 功能与数据位置

- 设置与文献库：`~/Library/Application Support/cn.legal-citation.helper/data.json`（Windows：`%APPDATA%\cn.legal-citation.helper\`）。首次运行会自动迁移旧版（Electron）的设置与文献库。
- API 密钥：macOS 为同一目录下的 `secrets.json`（仅本账户可读写），Windows 为凭据管理器（服务名“法学引注助手”）。
- AI 请求与联网核查由程序本身发出，不受网页跨域限制。
- 附件保存在本地库目录（默认 `~/Documents/法学引注助手文献库`）。

## 应用内更新

程序同时询问 Gitee 发行版、GitHub Pages、GitHub 发布页上的 `latest.json`，从较快的线路下载，更新包的签名用 `tauri.conf.json` 中的公钥校验。签名只在 GitHub Actions 中进行（`tauri.release.conf.json`，私钥与密码存放在仓库的 Secrets 中），本机打包不需要私钥。每次更新都要提高版本号。

## 开发自检

```bash
LCI_SMOKE=/某个临时目录 ./src-tauri/target/release/legal-citation-helper
```

在该目录放一个 `download (1).pdf`，程序会自动测试引注转换、附件操作、PDF 组件与联网核查，打印结果后退出。
