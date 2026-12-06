buildscript {
    repositories { mavenCentral() }
    dependencies { classpath("org.jetbrains.kotlin:kotlin-gradle-plugin:2.2.20") }
}
plugins { java }
apply(plugin = "org.jetbrains.kotlin.jvm")

repositories { mavenCentral() }

sourceSets {
    main {
        java.setSrcDirs(emptyList<String>())
        kotlin.srcDirs(
            "../../../shared/model/src/commonMain/kotlin",
            "../../../shared/domain/src/commonMain/kotlin",
        )
    }
    test {
        java.setSrcDirs(emptyList<String>())
        kotlin.srcDirs("../../../shared/domain/src/commonTest/kotlin")
    }
}

dependencies {
    "testImplementation"("junit:junit:4.13.2")
}

tasks.withType<Test> {
    useJUnit()
    testLogging { events("passed", "failed"); showStandardStreams = false }
}