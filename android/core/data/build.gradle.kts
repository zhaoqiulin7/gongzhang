plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.android)
}
android {
    namespace = "com.gongzhang.core.data"
    compileSdk = 36
    defaultConfig { minSdk = 26 }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
}apply(plugin = "com.google.devtools.ksp")
apply(plugin = "dagger.hilt.android.plugin")
dependencies {
    implementation(project(":shared:model"))
    implementation(project(":shared:domain"))
    implementation(project(":shared:database"))
    implementation(libs.hilt.android)
    ksp(libs.hilt.compiler)
    implementation(libs.coroutines.android)
    implementation(libs.room.ktx)
}