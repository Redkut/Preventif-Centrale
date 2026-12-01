package com.example.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

private val LightColorScheme = lightColorScheme(
    primary = TurbineBlue,
    onPrimary = Color.White,
    primaryContainer = TurbineBlueContainer,
    onPrimaryContainer = OnTurbineBlueContainer,
    secondary = SteelSlate,
    onSecondary = Color.White,
    secondaryContainer = SteelSlateContainer,
    onSecondaryContainer = OnSteelSlateContainer,
    tertiary = IndustrialAmber,
    onTertiary = Color.White,
    tertiaryContainer = IndustrialAmberContainer,
    onTertiaryContainer = OnIndustrialAmberContainer,
    background = ControlSurfaceLight,
    onBackground = ControlTextPrimaryLight,
    surface = ControlCardLight,
    onSurface = ControlTextPrimaryLight,
    surfaceVariant = ControlSurfaceVariantLight,
    onSurfaceVariant = ControlTextSecondaryLight,
    outline = ControlOutlineLight,
    outlineVariant = Color(0xFFE2E8F0),
    error = NocibeRed,
    onError = Color.White,
    errorContainer = NocibeRedSoft,
    onErrorContainer = Color(0xFF7F1D1D)
)

private val DarkColorScheme = darkColorScheme(
    primary = TurbineBlueLightAccent,
    onPrimary = TurbineBlueDark,
    primaryContainer = TurbineBlueDarkContainer,
    onPrimaryContainer = Color(0xFFDBEAFE),
    secondary = Color(0xFF94A3B8),
    onSecondary = Color(0xFF0F172A),
    secondaryContainer = Color(0xFF1E293B),
    onSecondaryContainer = Color(0xFFE2E8F0),
    tertiary = Color(0xFFFBBF24),
    onTertiary = Color(0xFF451A03),
    tertiaryContainer = Color(0xFF78350F),
    onTertiaryContainer = Color(0xFFFEF3C7),
    background = ControlSurfaceDark,
    onBackground = ControlTextPrimaryDark,
    surface = ControlCardDark,
    onSurface = ControlTextPrimaryDark,
    surfaceVariant = ControlSurfaceVariantDark,
    onSurfaceVariant = ControlTextSecondaryDark,
    outline = ControlOutlineDark,
    outlineVariant = Color(0xFF253548),
    error = Color(0xFFF87171),
    onError = Color(0xFF450A0A),
    errorContainer = Color(0xFF7F1D1D),
    onErrorContainer = Color(0xFFFEE2E2)
)

private val NocibeShapes = Shapes(
    extraSmall = RoundedCornerShape(6.dp),
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(14.dp),
    large = RoundedCornerShape(18.dp),
    extraLarge = RoundedCornerShape(24.dp)
)

@Composable
fun NocibeTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit
) {
    val colorScheme = if (darkTheme) DarkColorScheme else LightColorScheme
    MaterialTheme(
        colorScheme = colorScheme,
        typography = NocibeTypography,
        shapes = NocibeShapes,
        content = content
    )
}
