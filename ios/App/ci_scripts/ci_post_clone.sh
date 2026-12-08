#!/bin/bash
# Xcode Cloud:拉完代码后、编译前运行。
# ios/App/App/public 和 config.xml 是 cap sync 生成的(已 gitignore),仓库里没有,
# 所以这里先装 Node、构建网页、再 cap sync,Xcode 才能找到它们。
set -euxo pipefail

cd "$CI_PRIMARY_REPOSITORY_PATH"

# Xcode Cloud 镜像自带 Homebrew,但没有 Node
brew install node
node --version

npm ci
npm run build
npx cap sync ios
