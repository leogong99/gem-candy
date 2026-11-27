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
- `scripts/` 平衡性模拟(`npx vite-node scripts/sim.ts`)和关卡一览(`npx vite-node scripts/levels.ts`)
- `docs/DEVICE_TEST.md` 真机性能测试方法
- `demo/chain-animations.html` 连消动画演示(浏览器直接打开)

## 进度
- [x] 步骤 1:工程骨架
- [x] 步骤 2:规则层(匹配、下落、补充)+ 测试
- [x] 步骤 3:3D 棋盘和宝石
- [x] 步骤 4:交换操作和连消动画
- [x] 步骤 5:帧率面板,真机测试(M0 门槛)

## 玩法规则(当前)
- 交换相邻两个宝石,换完能横或竖连成 3 个以上才算有效,否则弹回。
- 一组连线超过 3 个球(4 连、L 形、T 形都算),产出**条纹球**:横线为主清一整行,竖线为主清一整列;L/T 形两条线一样长时清整行。
- 直线连 **5 个**以上,产出**彩色球**:和某个颜色的宝石交换,清掉全盘该颜色;两个彩色球交换,清掉全盘。
- 条纹球和普通球一样,必须连成 3 个以上才能消掉(不能靠交换直接发动);消掉时发动,被别的特殊球波及时也会发动,可以连锁。
- 彩色球可以和任意相邻格交换。

## 关卡系统
- 每一局的**棋盘形状不同**(小方块、方形、爱心、钻石、八角、十字、长条、金字塔),形状在 `src/core/shapes.ts`,加新形状只需画一张字符图。
- 每 4 关有一关**限时**,其余**限步**。
- **目标**:得分、消除某种颜色、合成特殊球,有的关两个目标同时要。
- **难度递增**:颜色数变多(4→5→6),步数/时间变少,目标按"机器人基准 × 难度系数"逐关提高(`src/core/levels.ts`,基准用 `scripts/sim.ts` 测得)。
- 进度保存在浏览器本地存储。

## 调试参数
`?level=N` 直接跳到第 N 关;`?special` 开局放上特殊球;`?autoplay` 自动玩;`?bench` 快速自动玩并显示帧率;`?fps` 显示帧率面板。

## 技术栈
TypeScript、Three.js、Vite、Vitest;后续接入 Capacitor 打包 iOS 和 Android。
