#!/bin/sh
# 用系统自带的 hdiutil 生成 dmg（不依赖 Finder 脚本），LZMA 压缩
set -e
cd "$(dirname "$0")"
APP="src-tauri/target/release/bundle/macos/法学引注助手.app"
VER=$(node -p "require('./src-tauri/tauri.conf.json').version")
OUT="dist/法学引注助手-${VER}-mac-apple-silicon.dmg"
STAGE=$(mktemp -d)
mkdir -p dist
cp -R "$APP" "$STAGE/"
ln -s /Applications "$STAGE/应用程序"
codesign --verify --deep --strict "$STAGE/法学引注助手.app"
rm -f "$OUT"
hdiutil create -volname "法学引注助手" -srcfolder "$STAGE" -fs HFS+ -format ULMO -ov "$OUT" >/dev/null
rm -rf "$STAGE"
echo "$OUT"
