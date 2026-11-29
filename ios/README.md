# iOS 工程（占位）

需 macOS + Xcode 才能创建并编译：
1. 新建 SwiftUI App，Bundle ID `com.gongzhang.app`，最低 iOS 16。
2. 通过 Gradle 任务生成 `shared` 的 XCFramework（需联网拉 KMP 依赖）。
3. SwiftUI 只依赖 `shared:domain` / `shared:data-api`，平台能力用 `expect/actual` 或协议注入。

当前仓库只有 `shared/database/src/iosMain` 的 actual 占位，**未编译、未验证**。