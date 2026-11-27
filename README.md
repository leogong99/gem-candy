# 宝石糖果 Gem Candy

一款 3D 消球(三消)游戏,目标上架 App Store 和 Google Play。

## 开发

```
npm install
npm run dev        # 本地开发,同一 Wi-Fi 下手机也能用地址访问
npm run test       # 规则层单元测试
npm run build      # 类型检查 + 打包
```

## 目录
- `src/core/` 规则层(纯 TypeScript,不依赖画面)
- `src/render/` Three.js 表现层
- `design/` 界面设计图和美术风格板源文件
- `src/audio/` 合成音效;`src/feedback.ts` 事件到声音/触感的反馈表
- `docs/DEVICE_TEST.md` 真机性能测试方法
- `demo/chain-animations.html` 连消动画演示(浏览器直接打开)

## 进度
- [x] 步骤 1:工程骨架
- [x] 步骤 2:规则层(匹配、下落、补充)+ 测试
- [x] 步骤 3:3D 棋盘和宝石
- [x] 步骤 4:交换操作和连消动画
- [x] 步骤 5:帧率面板,真机测试(M0 门槛)

## 技术栈
TypeScript、Three.js、Vite、Vitest;后续接入 Capacitor 打包 iOS 和 Android。
