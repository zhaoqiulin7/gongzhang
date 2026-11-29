# shared:data —— 仓储实现，只依赖模型、领域、契约与数据库

plugins { alias(libs.plugins.kotlin.multiplatform) }

kotlin {
    jvm()
    androidTarget()
    iosArm64()
    iosSimulatorArm64()
    sourceSets {
        commonMain.dependencies {
            implementation(project(":shared:model"))
            implementation(project(":shared:domain"))
            implementation(project(":shared:data-api"))
            implementation(project(":shared:database"))
        }
    }
}
