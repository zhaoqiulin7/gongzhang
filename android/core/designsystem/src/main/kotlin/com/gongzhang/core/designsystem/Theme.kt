package com.gongzhang.core.designsystem

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** 与 design/tokens.css 一一对应；改这里等于改设计变量。 */
object GzColors {
    val World950 = Color(0xFF0E251A)
    val World900 = Color(0xFF163828)
    val World800 = Color(0xFF1E4A38)
    val World700 = Color(0xFF2A5A45)
    val World400 = Color(0xFF79A08C)
    val World100 = Color(0xFFE4EDE6)
    val World50 = Color(0xFFEFF4EF)

    val Canvas = Color(0xFFF3EEE3)
    val Surface = Color(0xFFFDFAF3)
    val Surface2 = Color(0xFFF8F3E7)
    val Grid = Color(0xFFE3DCCB)

    val Accent = Color(0xFFC0392B)
    val Accent50 = Color(0xFFFAEAE6)
    val Ok = Color(0xFF1F6B4C)
    val Ok50 = Color(0xFFEAF3ED)
    val Warn = Color(0xFF8A6116)
    val Warn50 = Color(0xFFF8EFD9)

    val Ink = Color(0xFF23302A)
    val Ink2 = Color(0xFF46544B)
    val Muted = Color(0xFF64685F)
    val OnGreen = Color(0xFFFDFAF3)
}

private val LightColors = lightColorScheme(
    primary = GzColors.World800,
    onPrimary = GzColors.OnGreen,
    secondary = GzColors.Ok,
    background = GzColors.Canvas,
    onBackground = GzColors.Ink,
    surface = GzColors.Surface,
    onSurface = GzColors.Ink,
    surfaceVariant = GzColors.Surface2,
    error = GzColors.Accent,
)

object GzType {
    val AmountHero = TextStyle(fontSize = 30.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-0.5).sp)
    val Title = TextStyle(fontSize = 19.sp, fontWeight = FontWeight.ExtraBold)
    val CardTitle = TextStyle(fontSize = 17.sp, fontWeight = FontWeight.Bold)
    val Body = TextStyle(fontSize = 14.5.sp, fontWeight = FontWeight.Normal)
    val Label = TextStyle(fontSize = 12.sp, fontWeight = FontWeight.Medium)
    val Caption = TextStyle(fontSize = 12.sp, fontWeight = FontWeight.Normal)
}

val GzTypography = Typography(
    titleLarge = GzType.Title,
    titleMedium = GzType.CardTitle,
    bodyLarge = GzType.Body,
    labelLarge = GzType.Label,
    bodySmall = GzType.Caption,
)

val GzShapes = Shapes(
    extraSmall = RoundedCornerShape(6.dp),
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(12.dp),
    large = RoundedCornerShape(16.dp),
    extraLarge = RoundedCornerShape(24.dp),
)

@Composable
fun GongzhangTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = LightColors, typography = GzTypography, shapes = GzShapes, content = content)
}
