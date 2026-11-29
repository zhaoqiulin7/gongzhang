plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.compose.compiler)
    alias(libs.plugins.ksp)
    alias(libs.plugins.hilt)
}
android {
    namespace = "com.gongzhang.app"
    compileSdk = 36
    defaultConfig { applicationId = "com.gongzhang.app"; minSdk = 26; targetSdk = 36; versionCode = 1; versionName = "1.0.0" }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    // jvmTarget 见文件末尾 kotlin.compilerOptions
    buildFeatures { compose = true }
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