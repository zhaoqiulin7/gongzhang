pluginManagement {
    repositories { google(); mavenCentral(); gradlePluginPortal() }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories { google(); mavenCentral() }
}
rootProject.name = "gongzhang"

include(":android:app")
include(":android:core:data", ":android:core:designsystem")
include(":android:feature:home", ":android:feature:entry", ":android:feature:ledger", ":android:feature:project", ":android:feature:settlement", ":android:feature:reconciliation", ":android:feature:master", ":android:feature:data")

include(":shared:model", ":shared:domain", ":shared:data-api", ":shared:data", ":shared:database", ":shared:export")
project(":shared:model").projectDir = file("../shared/model")
project(":shared:domain").projectDir = file("../shared/domain")
project(":shared:data-api").projectDir = file("../shared/data-api")
project(":shared:data").projectDir = file("../shared/data")
project(":shared:database").projectDir = file("../shared/database")
project(":shared:export").projectDir = file("../shared/export")

project(":android:app").projectDir = file("app")
project(":android:core:data").projectDir = file("core/data")
project(":android:core:designsystem").projectDir = file("core/designsystem")
project(":android:feature:home").projectDir = file("feature/home")
project(":android:feature:entry").projectDir = file("feature/entry")
project(":android:feature:ledger").projectDir = file("feature/ledger")
project(":android:feature:project").projectDir = file("feature/project")
project(":android:feature:settlement").projectDir = file("feature/settlement")
project(":android:feature:reconciliation").projectDir = file("feature/reconciliation")
project(":android:feature:master").projectDir = file("feature/master")
project(":android:feature:data").projectDir = file("feature/data")
