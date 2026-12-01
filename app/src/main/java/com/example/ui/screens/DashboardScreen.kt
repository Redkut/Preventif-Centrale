package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AddShoppingCart
import androidx.compose.material.icons.filled.Build
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.EditCalendar
import androidx.compose.material.icons.filled.Error
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.PictureAsPdf
import androidx.compose.material.icons.filled.Speed
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.data.Equipment
import com.example.data.EquipmentCategory
import com.example.data.EquipmentStatus
import com.example.domain.EquipmentMilestone
import com.example.domain.MaintenanceScheduleEngine
import com.example.domain.MilestoneUrgency
import com.example.ui.theme.MonoFontFamily
import com.example.ui.theme.NocibeAmber
import com.example.ui.theme.NocibeAmberSoft
import com.example.ui.theme.NocibeCyan
import com.example.ui.theme.NocibeGreen
import com.example.ui.theme.NocibeGreenSoft
import com.example.ui.theme.NocibeRed
import com.example.ui.theme.NocibeRedSoft
import com.example.ui.theme.TurbineBlue
import com.example.ui.theme.TurbineBlueDark
import com.example.ui.viewmodel.NocibeDashboardData

private enum class AlertFilter(val labelFr: String) {
    ALL("Toutes"),
    GTG("GTG"),
    SDMO("SDMO"),
    AUXILIARY("Auxiliaires")
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun DashboardScreen(
    data: NocibeDashboardData,
    onOpenWeeklyReading: () -> Unit,
    onOpenAddDaPage: () -> Unit,
    onNavigateToPdf: () -> Unit,
    onNavigateToPlanning: () -> Unit,
    onEditEquipment: (Equipment) -> Unit
) {
    val runningCount = data.equipments.count { it.statusEnum == EquipmentStatus.M }
    val stoppedCount = data.equipments.count { it.statusEnum == EquipmentStatus.A }
    val urgentMilestones = data.milestones.filter {
        it.urgency == MilestoneUrgency.OVERDUE ||
            it.urgency == MilestoneUrgency.IMMINENT ||
            it.urgency == MilestoneUrgency.REVISION ||
            it.urgency == MilestoneUrgency.APPROACHING
    }
    var selectedAlertFilter by remember { mutableStateOf(AlertFilter.ALL) }
    val filteredUrgentMilestones = remember(urgentMilestones, selectedAlertFilter) {
        when (selectedAlertFilter) {
            AlertFilter.ALL -> urgentMilestones
            AlertFilter.GTG -> urgentMilestones.filter { it.equipment.categoryEnum == EquipmentCategory.GTG }
            AlertFilter.SDMO -> urgentMilestones.filter { it.equipment.categoryEnum == EquipmentCategory.SDMO }
            AlertFilter.AUXILIARY -> urgentMilestones.filter { it.equipment.isMeteredAuxiliary }
        }
    }

    val gtgList = data.equipments.filter { it.categoryEnum == EquipmentCategory.GTG }.sortedBy { it.orderNumber }
    val sdmoList = data.equipments.filter { it.categoryEnum == EquipmentCategory.SDMO }.sortedBy { it.orderNumber }
    val auxCounters = data.equipments.filter {
        (it.categoryEnum == EquipmentCategory.AUXILIARY || it.categoryEnum == EquipmentCategory.COMPRESSOR) &&
            it.hasHourCounter
    }.sortedBy { it.orderNumber }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .testTag("dashboard_list"),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        // Executive Hero Header
        item {
            Card(
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(containerColor = Color.Transparent),
                elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(
                            Brush.linearGradient(
                                colors = listOf(TurbineBlueDark, TurbineBlue)
                            )
                        )
                        .padding(18.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = data.profile.plantName,
                                style = MaterialTheme.typography.labelLarge,
                                color = Color(0xFFFBBF24)
                            )
                            Spacer(modifier = Modifier.height(2.dp))
                            Text(
                                text = "Synthèse au ${data.profile.lastReadingDate}",
                                style = MaterialTheme.typography.headlineMedium,
                                color = Color.White
                            )
                            Text(
                                text = "Planning actif : ${data.profile.planningStartYear} – ${data.profile.planningEndYear}",
                                style = MaterialTheme.typography.bodySmall,
                                color = Color(0xFFBFDBFE)
                            )
                        }
                        Surface(
                            color = Color.White.copy(alpha = 0.14f),
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            Column(
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                                horizontalAlignment = Alignment.CenterHorizontally
                            ) {
                                Text(
                                    text = "$runningCount/${data.equipments.size}",
                                    style = MaterialTheme.typography.titleLarge,
                                    fontFamily = MonoFontFamily,
                                    color = Color.White
                                )
                                Text(
                                    text = "En marche",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = Color(0xFFDCFCE7)
                                )
                            }
                        }
                    }

                    Spacer(modifier = Modifier.height(14.dp))

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Button(
                            onClick = onOpenWeeklyReading,
                            modifier = Modifier
                                .weight(1f)
                                .height(48.dp)
                                .testTag("open_weekly_reading_button"),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = Color(0xFFF59E0B),
                                contentColor = Color(0xFF1F1300)
                            ),
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            Icon(Icons.Default.EditCalendar, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Relevé hebdo", fontWeight = FontWeight.Bold, maxLines = 1)
                        }

                        FilledTonalButton(
                            onClick = onNavigateToPdf,
                            modifier = Modifier
                                .weight(1f)
                                .height(48.dp)
                                .testTag("quick_export_pdf_button"),
                            colors = ButtonDefaults.filledTonalButtonColors(
                                containerColor = Color.White.copy(alpha = 0.16f),
                                contentColor = Color.White
                            ),
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            Icon(Icons.Default.PictureAsPdf, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Rapport PDF", fontWeight = FontWeight.SemiBold, maxLines = 1)
                        }
                    }

                    Spacer(modifier = Modifier.height(8.dp))

                    FilledTonalButton(
                        onClick = onOpenAddDaPage,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(44.dp)
                            .testTag("dashboard_add_da_button"),
                        colors = ButtonDefaults.filledTonalButtonColors(
                            containerColor = Color.White.copy(alpha = 0.14f),
                            contentColor = Color.White
                        ),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Icon(Icons.Default.AddShoppingCart, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Nouvelle Demande d'Achat (DA)", fontWeight = FontWeight.SemiBold, maxLines = 1)
                    }
                }
            }
        }

        // KPI Metric Strip
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                KpiCard(
                    modifier = Modifier.weight(1f),
                    label = "En marche",
                    value = "$runningCount",
                    accent = NocibeGreen,
                    bg = NocibeGreenSoft
                )
                KpiCard(
                    modifier = Modifier.weight(1f),
                    label = "Arrêt / HS",
                    value = "$stoppedCount",
                    accent = NocibeRed,
                    bg = NocibeRedSoft
                )
                KpiCard(
                    modifier = Modifier.weight(1f),
                    label = "Paliers proches",
                    value = "${urgentMilestones.size}",
                    accent = NocibeAmber,
                    bg = NocibeAmberSoft
                )
            }
        }

        // Urgent Maintenance Milestones (Auto-recalculated)
        if (urgentMilestones.isNotEmpty()) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Alertes paliers & révisions (Calcul auto)",
                            style = MaterialTheme.typography.titleMedium,
                            color = MaterialTheme.colorScheme.onBackground
                        )
                        Text(
                            text = "Voir Gantt →",
                            style = MaterialTheme.typography.labelLarge,
                            color = MaterialTheme.colorScheme.primary,
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .clickable(onClick = onNavigateToPlanning)
                                .padding(horizontal = 8.dp, vertical = 4.dp)
                                .testTag("dashboard_to_gantt_link")
                        )
                    }

                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        AlertFilter.entries.forEach { filter ->
                            val count = when (filter) {
                                AlertFilter.ALL -> urgentMilestones.size
                                AlertFilter.GTG -> urgentMilestones.count { it.equipment.categoryEnum == EquipmentCategory.GTG }
                                AlertFilter.SDMO -> urgentMilestones.count { it.equipment.categoryEnum == EquipmentCategory.SDMO }
                                AlertFilter.AUXILIARY -> urgentMilestones.count { it.equipment.isMeteredAuxiliary }
                            }
                            if (filter == AlertFilter.ALL || count > 0) {
                                FilterChip(
                                    selected = selectedAlertFilter == filter,
                                    onClick = { selectedAlertFilter = filter },
                                    label = { Text("${filter.labelFr} ($count)", style = MaterialTheme.typography.labelSmall) },
                                    modifier = Modifier.testTag("alert_filter_${filter.name.lowercase()}")
                                )
                            }
                        }
                    }
                }
            }

            items(filteredUrgentMilestones.take(8), key = { "ms_${it.equipment.id}" }) { ms ->
                MilestoneAlertCard(milestone = ms, onClick = { onEditEquipment(ms.equipment) })
            }
        }

        // Section 1: GTG Running Hours
        item {
            HoursSectionCard(
                title = "1. Groupes Centrale GTG (Hyundai H32/40)",
                readingDate = data.profile.lastReadingDate,
                equipments = gtgList,
                onSelect = onEditEquipment
            )
        }

        // Section 2: SDMO Running Hours
        item {
            HoursSectionCard(
                title = "2. Groupes Centrale SDMO (GE SDMO 1 à 8)",
                readingDate = data.profile.lastReadingDate,
                equipments = sdmoList,
                onSelect = onEditEquipment
            )
        }

        // Section 3: Auxiliaires & Compresseurs
        item {
            HoursSectionCard(
                title = "3. Auxiliaires & Compresseurs (Compteurs)",
                readingDate = data.profile.lastReadingDate,
                equipments = auxCounters,
                onSelect = onEditEquipment
            )
        }

        // Recent Weekly Readings History
        if (data.readings.isNotEmpty()) {
            item {
                Card(
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
                ) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                imageVector = Icons.Default.History,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(18.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = "Historique des relevés hebdomadaires",
                                style = MaterialTheme.typography.titleMedium
                            )
                        }
                        Spacer(modifier = Modifier.height(10.dp))
                        data.readings.take(4).forEachIndexed { idx, reading ->
                            if (idx > 0) HorizontalDivider(modifier = Modifier.padding(vertical = 8.dp))
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = "Relevé du ${reading.readingDate}",
                                        style = MaterialTheme.typography.titleSmall,
                                        fontFamily = MonoFontFamily
                                    )
                                    if (reading.note.isNotBlank()) {
                                        Text(
                                            text = reading.note,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            maxLines = 2,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                }
                                Surface(
                                    color = MaterialTheme.colorScheme.primaryContainer,
                                    shape = RoundedCornerShape(8.dp)
                                ) {
                                    Text(
                                        text = "${reading.updatedCount} cpt.",
                                        style = MaterialTheme.typography.labelMedium,
                                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        item { Spacer(modifier = Modifier.height(12.dp)) }
    }
}

@Composable
private fun KpiCard(
    modifier: Modifier = Modifier,
    label: String,
    value: String,
    accent: Color,
    bg: Color
) {
    Card(
        modifier = modifier,
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
    ) {
        Column(modifier = Modifier.padding(12.dp)) {
            Box(
                modifier = Modifier
                    .size(width = 24.dp, height = 4.dp)
                    .clip(CircleShape)
                    .background(accent)
            )
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = value,
                style = MaterialTheme.typography.headlineMedium,
                fontFamily = MonoFontFamily,
                color = accent
            )
            Text(
                text = label,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
private fun MilestoneAlertCard(
    milestone: EquipmentMilestone,
    onClick: () -> Unit
) {
    val (accent, badgeBg, icon) = when (milestone.urgency) {
        MilestoneUrgency.OVERDUE -> Triple(NocibeRed, NocibeRedSoft, Icons.Default.Error)
        MilestoneUrgency.IMMINENT -> Triple(NocibeRed, NocibeRedSoft, Icons.Default.Warning)
        MilestoneUrgency.REVISION -> Triple(NocibeAmber, NocibeAmberSoft, Icons.Default.Build)
        MilestoneUrgency.APPROACHING -> Triple(NocibeAmber, NocibeAmberSoft, Icons.Default.Speed)
        MilestoneUrgency.OUT_OF_SERVICE -> Triple(NocibeRed, NocibeRedSoft, Icons.Default.Error)
        MilestoneUrgency.NORMAL -> Triple(NocibeGreen, NocibeGreenSoft, Icons.Default.CheckCircle)
    }

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .testTag("milestone_card_${milestone.equipment.id}"),
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, accent.copy(alpha = 0.35f))
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(icon, contentDescription = null, tint = accent, modifier = Modifier.size(18.dp))
                    Text(
                        text = milestone.equipment.code,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = MaintenanceScheduleEngine.formatHours(milestone.equipment.currentHours),
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.primary
                    )
                }
                Surface(color = badgeBg, shape = RoundedCornerShape(8.dp)) {
                    Text(
                        text = milestone.estimatedMonthLabel,
                        style = MaterialTheme.typography.labelMedium,
                        color = accent,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                    )
                }
            }

            Spacer(modifier = Modifier.height(6.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = milestone.milestoneLabel,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                val remText = when {
                    milestone.urgency == MilestoneUrgency.REVISION -> "Révision active"
                    milestone.remainingHours <= 0.0 -> "+${MaintenanceScheduleEngine.formatHours(-milestone.remainingHours)} dépassé"
                    else -> "Reste ${MaintenanceScheduleEngine.formatHours(milestone.remainingHours)}"
                }
                Text(
                    text = remText,
                    style = MaterialTheme.typography.labelMedium,
                    color = accent
                )
            }

            Spacer(modifier = Modifier.height(8.dp))

            LinearProgressIndicator(
                progress = { milestone.progressFraction },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(6.dp)
                    .clip(CircleShape),
                color = accent,
                trackColor = MaterialTheme.colorScheme.surfaceVariant
            )
        }
    }
}

@Composable
private fun HoursSectionCard(
    title: String,
    readingDate: String,
    equipments: List<Equipment>,
    onSelect: (Equipment) -> Unit
) {
    Card(
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.weight(1f)
                )
                Text(
                    text = readingDate,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            Spacer(modifier = Modifier.height(10.dp))

            equipments.forEachIndexed { idx, eq ->
                if (idx > 0) HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f))
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onSelect(eq) }
                        .padding(vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    val statusColor = when (eq.statusEnum) {
                        EquipmentStatus.M -> NocibeGreen
                        EquipmentStatus.A -> NocibeRed
                        EquipmentStatus.S -> NocibeAmber
                    }
                    Box(
                        modifier = Modifier
                            .size(10.dp)
                            .clip(CircleShape)
                            .background(statusColor)
                    )

                    Column(modifier = Modifier.weight(1f)) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Text(
                                text = eq.code,
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.SemiBold
                            )
                            if (eq.fixedCounter) {
                                Surface(
                                    color = MaterialTheme.colorScheme.surfaceVariant,
                                    shape = RoundedCornerShape(4.dp)
                                ) {
                                    Text(
                                        text = "FIXE",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        modifier = Modifier.padding(horizontal = 4.dp, vertical = 1.dp)
                                    )
                                }
                            }
                            if (eq.isMeteredAuxiliary && eq.includeInPlanning) {
                                Surface(
                                    color = MaterialTheme.colorScheme.primaryContainer,
                                    shape = RoundedCornerShape(4.dp)
                                ) {
                                    Text(
                                        text = "PLANNING",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                                        modifier = Modifier.padding(horizontal = 4.dp, vertical = 1.dp)
                                    )
                                }
                            }
                        }
                        Text(
                            text = eq.observationText.ifBlank { eq.statusEnum.labelFr },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )
                    }

                    Column(horizontalAlignment = Alignment.End) {
                        Text(
                            text = MaintenanceScheduleEngine.formatHours(eq.currentHours),
                            style = MaterialTheme.typography.titleSmall,
                            fontFamily = MonoFontFamily,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.onSurface
                        )
                        val delta = eq.currentHours - eq.previousHours
                        if (delta > 0.01 && !eq.fixedCounter) {
                            Text(
                                text = "+${MaintenanceScheduleEngine.formatHours(delta)}",
                                style = MaterialTheme.typography.labelSmall,
                                color = NocibeCyan
                            )
                        }
                    }
                }
            }
        }
    }
}
