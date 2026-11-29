plugins { alias(libs.plugins.kotlin.multiplatform) }
kotlin {
    jvm()
    androidTarget()
    iosArm64()
    iosSimulatorArm64()
    sourceSets { commonTest { dependencies { implementation(kotlin("test")) } } }
}