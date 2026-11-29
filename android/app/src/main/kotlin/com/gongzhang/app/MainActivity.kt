package com.gongzhang.app

import android.app.Application
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.gongzhang.core.designsystem.GongzhangTheme
import com.gongzhang.android.core.data.BackupImportService
import com.gongzhang.android.core.data.DemoSeeder
import com.gongzhang.feature.entry.EntryScreen
import com.gongzhang.feature.home.HomeScreen
import com.gongzhang.feature.ledger.LedgerScreen
import com.gongzhang.feature.data.DataScreen
import com.gongzhang.feature.master.MasterScreen
import com.gongzhang.feature.master.SettingsScreen
import com.gongzhang.feature.reconciliation.ReconciliationScreen
import com.gongzhang.feature.project.ProjectDetailScreen
import com.gongzhang.feature.project.ProjectFormScreen
import com.gongzhang.feature.project.ProjectListScreen
import com.gongzhang.feature.settlement.SettlementDetailScreen
import com.gongzhang.feature.settlement.PriceBookScreen
import com.gongzhang.feature.settlement.PriceItemsScreen
import com.gongzhang.feature.settlement.SettlementListScreen
import dagger.hilt.android.AndroidEntryPoint
import dagger.hilt.android.HiltAndroidApp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltAndroidApp
class GongzhangApp : Application() {
    @Inject lateinit var demoSeeder: DemoSeeder
    @Inject lateinit var backupImportService: BackupImportService

    override fun onCreate() {
        super.onCreate()
        backupImportService.applyPendingIfAny()
        CoroutineScope(SupervisorJob() + Dispatchers.IO).launch { demoSeeder.seedIfEmpty() }
    }
}

@AndroidEntryPoint
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { GongzhangTheme { AppNav() } }
    }
}

@Composable
private fun AppNav() {
    val nav = rememberNavController()
    val backStack by nav.currentBackStackEntryAsState()
    val route = backStack?.destination?.route
    Scaffold(
        bottomBar = {
            NavigationBar {
                NavigationBarItem(selected = route == "home", onClick = { nav.navigate("home") { launchSingleTop = true } }, label = { Text("首页") }, icon = {})
                NavigationBarItem(selected = route == "ledger", onClick = { nav.navigate("ledger") { launchSingleTop = true } }, label = { Text("流水") }, icon = {})
                NavigationBarItem(selected = route == "entry", onClick = { nav.navigate("entry") { launchSingleTop = true } }, label = { Text("记一笔") }, icon = {})
                NavigationBarItem(selected = route?.startsWith("projects") == true, onClick = { nav.navigate("projects") { launchSingleTop = true } }, label = { Text("项目") }, icon = {})
                NavigationBarItem(selected = route == "reconciliation", onClick = { nav.navigate("reconciliation") { launchSingleTop = true } }, label = { Text("对账") }, icon = {})
                NavigationBarItem(selected = route == "master", onClick = { nav.navigate("master") { launchSingleTop = true } }, label = { Text("我的") }, icon = {})
            }
        },
    ) { padding ->
        NavHost(nav, startDestination = "home", modifier = Modifier.padding(padding)) {
            composable("home") { HomeScreen(onAdd = { nav.navigate("entry") { launchSingleTop = true } }) }
            composable("ledger") { LedgerScreen() }
            composable("entry") { EntryScreen(onBack = { nav.popBackStack() }) }
            composable("projects") {
                ProjectListScreen(
                    onOpen = { id -> nav.navigate("projects/$id") },
                    onCreate = { nav.navigate("projects/new") },
                )
            }
            composable("projects/new") { ProjectFormScreen(onBack = { nav.popBackStack() }) }
            composable("projects/{id}") { ProjectDetailScreen(onBack = { nav.popBackStack() }, onSettlements = { nav.navigate("settlements") }) }
            composable("settlements") { SettlementListScreen(onOpen = { id -> nav.navigate("settlements/$id") }, onPriceBooks = { nav.navigate("pricebooks") }) }
            composable("pricebooks") { PriceBookScreen(onOpen = { id -> nav.navigate("pricebooks/$id") }, onBack = { nav.popBackStack() }) }
            composable("pricebooks/{bookId}") { PriceItemsScreen(onBack = { nav.popBackStack() }) }
            composable("settlements/{id}") { SettlementDetailScreen(onBack = { nav.popBackStack() }) }
            composable("reconciliation") { ReconciliationScreen() }
            composable("master") { MasterScreen(onData = { nav.navigate("data") }, onSettings = { nav.navigate("settings") }) }
            composable("settings") { SettingsScreen(onBack = { nav.popBackStack() }) }
            composable("data") { DataScreen(onBack = { nav.popBackStack() }) }
        }
    }
}
