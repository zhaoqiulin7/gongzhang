plugins { alias(libs.plugins.kotlin.multiplatform)
    alias(libs.plugins.android.library) }
kotlin {
    jvm()
    androidTarget()
    iosArm64()
    iosSimulatorArm64()
    sourceSets { commonTest { dependencies { implementation(kotlin("test")) } } }
}
android {
    namespace = "com.gongzhang.core.dataapi"
    compileSdk = 36
    defaultConfig { minSdk = 26 }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin {
    sourceSets {
        commonMain.dependencies { implementation(project(":shared:model")) }
    }
}
