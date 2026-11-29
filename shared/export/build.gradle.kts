// shared:export —— 账表/CSV/备份清单，纯 Kotlin，无平台 API

plugins { alias(libs.plugins.kotlin.multiplatform) }

kotlin {
    jvm()
    androidTarget()
    iosArm64()
    iosSimulatorArm64()
    sourceSets {
        commonMain.dependencies { implementation(project(":shared:model")) }
    }
}
