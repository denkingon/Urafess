#!/bin/sh
# Cloudflare Pages が公開するファイルだけを dist/ に集める。
# 写真や動画を足したら、下の一覧にも足す（ここに無いものは公開されない）
set -e
cd "$(dirname "$0")"
rm -rf dist
mkdir -p dist/photos dist/bg
cp index.html dist/
cp photos/5502.jpg photos/5503.jpg photos/5510.jpg dist/photos/
cp bg/night_cuts.mp4 bg/night_cuts.jpg dist/bg/
