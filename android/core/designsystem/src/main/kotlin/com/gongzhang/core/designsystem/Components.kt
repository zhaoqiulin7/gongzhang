package com.gongzhang.core.designsystem

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.gongzhang.core.model.Money

enum class GzTone { Neutral, Ok, Warn, Accent }

@Composable
fun GzAmountText(
    amount: Money,
    modifier: Modifier = Modifier,
    type: androidx.compose.ui.text.TextStyle = GzType.AmountHero,
    signed: Boolean = false,
    color: Color = when {
        amount.cents > 0 && signed -> GzColors.Ok
        amount.cents < 0 -> GzColors.Accent
        else -> GzColors.Ink
    },
) {
    val text = if (signed && amount.cents > 0) "+" + amount.yuan() else amount.yuan()
    Text(text = text, style = type, color = color, modifier = modifier)
}

@Composable
fun GzBadge(text: String, tone: GzTone = GzTone.Neutral, modifier: Modifier = Modifier) {
    val (bg, fg, border) = when (tone) {
        GzTone.Ok -> Triple(GzColors.Ok50, GzColors.Ok, GzColors.Ok.copy(alpha = .3f))
        GzTone.Warn -> Triple(GzColors.Warn50, GzColors.Warn, GzColors.Warn.copy(alpha = .3f))
        GzTone.Accent -> Triple(GzColors.Accent50, GzColors.Accent, GzColors.Accent.copy(alpha = .3f))
        GzTone.Neutral -> Triple(GzColors.World50, GzColors.Ink2, GzColors.Grid)
    }
    Text(
        text = text,
        style = GzType.Label.copy(fontWeight = FontWeight.SemiBold),
        color = fg,
        modifier = modifier
            .background(bg, RoundedCornerShape(5.dp))
            .border(1.dp, border, RoundedCornerShape(5.dp))
            .padding(horizontal = 7.dp, vertical = 3.dp),
    )
}

@Composable
fun GzCard(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .background(GzColors.Surface, RoundedCornerShape(16.dp))
            .border(1.dp, GzColors.Grid.copy(alpha = .6f), RoundedCornerShape(16.dp))
            .padding(16.dp),
        content = content,
    )
}

@Composable
fun GzRow(
    title: String,
    subtitle: String? = null,
    trailing: String? = null,
    onClick: (() -> Unit)? = null,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(enabled = onClick != null) { onClick?.invoke() }
            .padding(vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, style = GzType.Body.copy(fontWeight = FontWeight.SemiBold))
            subtitle?.let { Text(it, style = GzType.Caption, color = GzColors.Muted) }
        }
        trailing?.let { Text(it, style = GzType.Label, color = GzColors.Muted) }
    }
}

@Composable
fun GzSectionHeader(title: String, meta: String? = null) {
    Row(Modifier.fillMaxWidth().padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.width(3.dp).height(14.dp).background(GzColors.World800, RoundedCornerShape(2.dp)))
        Spacer(Modifier.width(8.dp))
        Text(title, style = GzType.Body.copy(fontWeight = FontWeight.Bold))
        Spacer(Modifier.weight(1f))
        meta?.let { Text(it, style = GzType.Caption, color = GzColors.Muted) }
    }
}

@Composable
fun GzChip(text: String, selected: Boolean, onClick: () -> Unit) {
    val bg = if (selected) GzColors.World800 else GzColors.Surface
    val fg = if (selected) GzColors.OnGreen else GzColors.Ink2
    Text(
        text = text,
        style = GzType.Label,
        color = fg,
        modifier = Modifier
            .clickable(onClick = onClick)
            .background(bg, RoundedCornerShape(999.dp))
            .border(1.dp, if (selected) GzColors.World800 else GzColors.Grid, RoundedCornerShape(999.dp))
            .padding(horizontal = 14.dp, vertical = 10.dp),
    )
}

@Composable
fun GzEmptyState(title: String, description: String, actionLabel: String? = null, onAction: (() -> Unit)? = null) {
    Column(
        Modifier.fillMaxWidth().padding(32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(Modifier.size(64.dp).background(GzColors.World50, RoundedCornerShape(20.dp)))
        Spacer(Modifier.height(16.dp))
        Text(title, style = GzType.CardTitle)
        Spacer(Modifier.height(6.dp))
        Text(description, style = GzType.Caption, color = GzColors.Muted)
        if (actionLabel != null && onAction != null) {
            Spacer(Modifier.height(16.dp))
            Text(
                actionLabel,
                style = GzType.Label,
                color = GzColors.OnGreen,
                modifier = Modifier
                    .clickable(onClick = onAction)
                    .background(GzColors.World800, RoundedCornerShape(10.dp))
                    .padding(horizontal = 20.dp, vertical = 14.dp),
            )
        }
    }
}

@Composable
fun GzNumberPad(onKey: (String) -> Unit, onBackspace: () -> Unit) {
    val keys = listOf("1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫")
    Column(Modifier.fillMaxWidth()) {
        keys.chunked(3).forEach { row ->
            Row(Modifier.fillMaxWidth()) {
                row.forEach { key ->
                    Text(
                        text = key,
                        style = GzType.Title.copy(fontSize = 22.sp),
                        textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                        modifier = Modifier
                            .weight(1f)
                            .height(56.dp)
                            .clickable { if (key == "⌫") onBackspace() else onKey(key) },
                    )
                }
            }
        }
    }
}
