plugins { alias(libs.plugins.kotlin.multiplatform) }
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