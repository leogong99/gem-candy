# 装到手机上

## A. 最快:同一个 Wi-Fi 直接打开(安卓、iPhone 都行,不用装任何东西)
1. 电脑:`npm install && npm run dev`,终端会打印 `Network: http://192.168.x.x:5173/`。
2. 手机连同一个 Wi-Fi,浏览器打开这个地址。
3. 测帧率:地址后面加 `?bench`。Safari/Chrome 菜单里“添加到主屏幕”可以全屏玩。

## B. 安卓:装成真正的 App(USB 连电脑)
准备:Android Studio(自带 Java 和 SDK)。
1. 手机:设置 → 关于手机,连点“版本号”7 次开启开发者选项 → 开发者选项里打开“USB 调试”。
2. USB 连电脑,手机弹窗点“允许调试”。
3. 项目目录:
   ```
   npm install
   npx cap add android      # 只需第一次
   npm run cap:android      # 构建 + 同步 + 打开 Android Studio
   ```
4. Android Studio 顶部选你的手机,点绿色三角 Run。

## C. iPhone:装成 App(USB 连电脑)
准备:Xcode(App Store 免费下载)和一个免费 Apple ID。
1. 项目目录:`npm install && npx cap add ios && npm run cap:ios`。
2. Xcode 里点左侧项目 → Signing & Capabilities → Team 选你的 Apple ID,Bundle Identifier 改成唯一的(例如 com.你的名字.gemcandy)。
3. iPhone:设置 → 隐私与安全 → 开发者模式(打开后重启)。
4. 顶部选你的 iPhone,点 Run;首次要在 设置 → 通用 → VPN 与设备管理 里信任这个开发者。免费账号装的 App 7 天后需要重新装。
