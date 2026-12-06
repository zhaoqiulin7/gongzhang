plugins { alias(libs.plugins.kotlin.multiplatform)
    alias(libs.plugins.android.library) }
kotlin {
    jvm()
    androidTarget()
    iosArm64()
    iosSimulatorArm64()
    sourceSets {
        commonMain { dependencies { implementation(project(":shared:model")) } }
        commonTest { dependencies { implementation(kotlin("test")) } }
    }
}
android {
    namespace = "com.gongzhang.core.domain"
    compileSdk = 36
    defaultConfig { minSdk = 26 }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

tasks.withType<Test>().configureEach {
    systemProperty(
        "fixture.path",
        rootProject.projectDir.parentFile.resolve("docs/architecture/schema/fixtures/settlement-mudong.json").absolutePath,
    )
}
