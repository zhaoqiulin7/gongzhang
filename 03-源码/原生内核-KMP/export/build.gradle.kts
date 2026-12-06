// shared:export —— 账表/CSV/备份清单，纯 Kotlin，无平台 API

plugins { alias(libs.plugins.kotlin.multiplatform)
    alias(libs.plugins.android.library) }

kotlin {
    jvm()
    androidTarget()
    iosArm64()
    iosSimulatorArm64()
    sourceSets {
        commonMain.dependencies { implementation(project(":shared:model")) }
    }
}

android {
    namespace = "com.gongzhang.core.export"
    compileSdk = 36
    defaultConfig { minSdk = 26 }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
