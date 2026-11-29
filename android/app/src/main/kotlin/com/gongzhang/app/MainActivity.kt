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
import com.gongzhang.feature.entry.EntryScreen
import com.gongzhang.feature.home.HomeScreen
import com.gongzhang.feature.ledger.LedgerScreen
import dagger.hilt.android.AndroidEntryPoint
import dagger.hilt.android.HiltAndroidApp

@HiltAndroidApp
class GongzhangApp : Application()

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
            }
        },
    ) { padding ->
        NavHost(nav, startDestination = "home", modifier = Modifier.padding(padding)) {
            composable("home") { HomeScreen(onAdd = { nav.navigate("entry") { launchSingleTop = true } }) }
            composable("ledger") { LedgerScreen() }
            composable("entry") { EntryScreen(onBack = { nav.popBackStack() }) }
        }
    }
}
