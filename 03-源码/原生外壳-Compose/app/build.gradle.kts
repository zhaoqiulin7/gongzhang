import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.compose.compiler)
    alias(libs.plugins.ksp)
    alias(libs.plugins.hilt)
}

// 签名材料不进仓库：keystore.properties 与 .jks 均由 .gitignore 排除
val keystorePropsFile = rootProject.file("keystore/keystore.properties")
val keystoreProps = Properties().apply {
    if (keystorePropsFile.exists()) keystorePropsFile.inputStream().use { load(it) }
}
val hasReleaseSigning = keystorePropsFile.exists() &&
    keystoreProps.getProperty("storeFile")?.isNotBlank() == true

android {
    namespace = "com.gongzhang.app"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.gongzhang.app"
        minSdk = 26
        targetSdk = 36
        // 08 §11.4：versionCode = major*1_000_000 + minor*1_000 + patch，只增
        versionCode = 1_000_000
        versionName = "1.0.0"
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    // jvmTarget 见文件末尾 kotlin.compilerOptions
    buildFeatures { compose = true }

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                storeFile = rootProject.file(keystoreProps.getProperty("storeFile"))
                storePassword = keystoreProps.getProperty("storePassword")
                keyAlias = keystoreProps.getProperty("keyAlias")
                keyPassword = keystoreProps.getProperty("keyPassword")
                // 08 §11.1：只要 v2 + v3；v1（JAR）在 minSdk 26 上无用，v4 需要额外 idsig
                enableV1Signing = false
                enableV2Signing = true
                enableV3Signing = true
                enableV4Signing = false
            }
        }
    }

    buildTypes {
        getByName("debug") {
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
        }
        getByName("release") {
            // 本轮按交付决策：不开启 R8（首次 release 上 R8 需单独一轮冒烟验证）
            isMinifyEnabled = false
            isShrinkResources = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            if (hasReleaseSigning) signingConfig = signingConfigs.getByName("release")
        }
    }
}

dependencies {
    implementation(project(":android:feature:home"))
    implementation(project(":android:feature:entry"))
    implementation(project(":android:feature:ledger"))
    implementation(project(":android:feature:project"))
    implementation(project(":android:feature:settlement"))
    implementation(project(":android:feature:reconciliation"))
    implementation(project(":android:feature:master"))
    implementation(project(":android:feature:data"))
    implementation(project(":android:core:data"))
    implementation(project(":android:core:designsystem"))
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.material3)
    implementation(libs.activity.compose)
    implementation("androidx.core:core-ktx:1.17.0")
    implementation(libs.navigation.compose)
    implementation(libs.hilt.android)
    ksp(libs.hilt.compiler)
}
