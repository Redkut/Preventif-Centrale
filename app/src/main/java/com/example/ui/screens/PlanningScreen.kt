package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.ChevronLeft
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.RestartAlt
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.Equipment
import com.example.data.EquipmentStatus
import com.example.data.GanttCellType
import com.example.domain.GanttCell
import com.example.domain.GanttRow
import com.example.domain.GanttSection
import com.example.domain.MaintenanceScheduleEngine
import com.example.ui.theme.MonoFontFamily
import com.example.ui.theme.NocibeGanttDone
import com.example.ui.theme.NocibeGanttIntermediate
import com.example.ui.theme.NocibeGanttMajor
import com.example.ui.theme.NocibeGanttMinor
import com.example.ui.theme.NocibeGanttOverdue
import com.example.ui.viewmodel.NocibeDashboardData
import kotlin.math.roundToInt

private data class SelectedCellTarget(
    val row: GanttRow,
    val year: Int,
    val month: Int,
    val existingCell: GanttCell?
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PlanningScreen(
    data: NocibeDashboardData,
    onChangeHorizon: (startYear: Int, endYear: Int) -> Unit,
    onSaveAuxiliaryConfig: (List<Equipment>) -> Unit,
    onSaveCellOverride: (
        equipmentKey: String,
        year: Int,
        month: Int,
        label: String,
        cellType: GanttCellType,
        note: String,
        existsAlready: Boolean
    ) -> Unit,
    onResetCellOverride: (overrideId: String) -> Unit
) {
    val matrix = data.planningMatrix
    val horizontalScroll = rememberScrollState()
    var selectedCell by remember { mutableStateOf<SelectedCellTarget?>(null) }
    var showAuxConfigDialog by remember { mutableStateOf(false) }

    val meteredAuxiliaries = remember(data.equipments) {
        data.equipments.filter { it.isMeteredAuxiliary }.sortedBy { it.orderNumber }
    }
    val selectedAuxCount = remember(meteredAuxiliaries) {
        meteredAuxiliaries.count { it.includeInPlanning }
    }

    val leftColWidth = 112.dp
    val cellWidth = 54.dp
    val rowHeight = 44.dp

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .testTag("planning_screen"),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Horizon selector header
        item {
            Card(
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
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
                            Icon(Icons.Default.CalendarMonth, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                            Column {
                                Text(
                                    text = "Planning prévisionnel 24 mois",
                                    style = MaterialTheme.typography.titleMedium
                                )
                                Text(
                                    text = "Base relevé : ${matrix.readingDate} • Appuyez sur une case pour éditer",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }

                        Row(verticalAlignment = Alignment.CenterVertically) {
                            IconButton(
                                onClick = {
                                    if (matrix.startYear > 2025) {
                                        onChangeHorizon(matrix.startYear - 1, matrix.endYear - 1)
                                    }
                                },
                                modifier = Modifier.testTag("planning_prev_year")
                            ) {
                                Icon(Icons.Default.ChevronLeft, contentDescription = "Année précédente")
                            }
                            Text(
                                text = "${matrix.startYear}–${matrix.endYear}",
                                style = MaterialTheme.typography.titleSmall,
                                fontFamily = MonoFontFamily,
                                fontWeight = FontWeight.Bold
                            )
                            IconButton(
                                onClick = {
                                    if (matrix.endYear < 2032) {
                                        onChangeHorizon(matrix.startYear + 1, matrix.endYear + 1)
                                    }
                                },
                                modifier = Modifier.testTag("planning_next_year")
                            ) {
                                Icon(Icons.Default.ChevronRight, contentDescription = "Année suivante")
                            }
                        }
                    }

                    Spacer(modifier = Modifier.height(10.dp))

                    // Configurable Auxiliaries Selector Action Bar
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Auxiliaires inclus : $selectedAuxCount / ${meteredAuxiliaries.size}",
                            style = MaterialTheme.typography.labelLarge,
                            color = MaterialTheme.colorScheme.primary
                        )
                        FilledTonalButton(
                            onClick = { showAuxConfigDialog = true },
                            modifier = Modifier.testTag("configure_auxiliaries_button"),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                            shape = RoundedCornerShape(10.dp)
                        ) {
                            Icon(Icons.Default.Tune, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Sélection & paliers", style = MaterialTheme.typography.labelLarge)
                        }
                    }

                    Spacer(modifier = Modifier.height(10.dp))

                    // Official NOCIBE color legend
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        LegendChip("Imminent / Retard", NocibeGanttOverdue)
                        LegendChip("Entretien majeur", NocibeGanttMajor)
                        LegendChip("Déjà effectué", NocibeGanttDone)
                        LegendChip("Intermédiaire", NocibeGanttIntermediate)
                        LegendChip("Mineur", NocibeGanttMinor)
                    }
                }
            }
        }

        // Interactive 24-month Gantt Matrix
        item {
            Card(
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
            ) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    // Header row (sticky left label + scrollable 24 months)
                    Row(modifier = Modifier.fillMaxWidth()) {
                        Box(
                            modifier = Modifier
                                .width(leftColWidth)
                                .height(46.dp)
                                .background(MaterialTheme.colorScheme.primaryContainer)
                                .border(0.5.dp, MaterialTheme.colorScheme.outline)
                                .padding(horizontal = 8.dp),
                            contentAlignment = Alignment.CenterStart
                        ) {
                            Text(
                                text = "Équipement\nCompteur",
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.onPrimaryContainer
                            )
                        }

                        Row(modifier = Modifier.horizontalScroll(horizontalScroll)) {
                            matrix.years.forEach { yr ->
                                Column {
                                    Box(
                                        modifier = Modifier
                                            .width(cellWidth * 12)
                                            .height(22.dp)
                                            .background(MaterialTheme.colorScheme.primary)
                                            .border(0.5.dp, Color.White.copy(alpha = 0.4f)),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text(
                                            text = yr.toString(),
                                            style = MaterialTheme.typography.labelMedium,
                                            color = Color.White,
                                            fontWeight = FontWeight.Bold
                                        )
                                    }
                                    Row {
                                        for (m in 1..12) {
                                            Box(
                                                modifier = Modifier
                                                    .width(cellWidth)
                                                    .height(24.dp)
                                                    .background(MaterialTheme.colorScheme.surfaceVariant)
                                                    .border(0.5.dp, MaterialTheme.colorScheme.outlineVariant),
                                                contentAlignment = Alignment.Center
                                            ) {
                                                Text(
                                                    text = MaintenanceScheduleEngine.monthNameShort(m),
                                                    style = MaterialTheme.typography.labelSmall,
                                                    fontWeight = FontWeight.SemiBold,
                                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // Sections & Rows
                    GanttSection.entries.forEach { section ->
                        val sectionRows = matrix.rows.filter { it.section == section }
                        if (sectionRows.isNotEmpty()) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .background(MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.7f))
                                    .padding(horizontal = 10.dp, vertical = 6.dp)
                            ) {
                                Text(
                                    text = section.titleFr,
                                    style = MaterialTheme.typography.labelLarge,
                                    color = MaterialTheme.colorScheme.onSecondaryContainer,
                                    fontSize = 11.sp
                                )
                            }

                            sectionRows.forEach { row ->
                                Row(modifier = Modifier.fillMaxWidth()) {
                                    // Frozen Left Column
                                    Column(
                                        modifier = Modifier
                                            .width(leftColWidth)
                                            .height(rowHeight)
                                            .background(MaterialTheme.colorScheme.surface)
                                            .border(0.5.dp, MaterialTheme.colorScheme.outlineVariant)
                                            .padding(horizontal = 8.dp, vertical = 4.dp),
                                        verticalArrangement = Arrangement.Center
                                    ) {
                                        Text(
                                            text = row.displayName,
                                            style = MaterialTheme.typography.labelLarge,
                                            fontSize = 12.sp,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                        Text(
                                            text = "${row.currentHoursText} h",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.primary,
                                            maxLines = 1
                                        )
                                    }

                                    // Scrollable 24-month Cells
                                    Row(modifier = Modifier.horizontalScroll(horizontalScroll)) {
                                        matrix.years.forEach { yr ->
                                            for (m in 1..12) {
                                                val cell = row.cells[yr to m]
                                                val bg = when (cell?.cellType) {
                                                    GanttCellType.OVERDUE -> NocibeGanttOverdue
                                                    GanttCellType.MAJOR -> NocibeGanttMajor
                                                    GanttCellType.DONE -> NocibeGanttDone
                                                    GanttCellType.INTERMEDIATE -> NocibeGanttIntermediate
                                                    GanttCellType.MINOR -> Color.White
                                                    else -> MaterialTheme.colorScheme.surface
                                                }
                                                val textCol = when (cell?.cellType) {
                                                    GanttCellType.OVERDUE, GanttCellType.INTERMEDIATE -> Color.White
                                                    else -> Color(0xFF0F172A)
                                                }
                                                Box(
                                                    modifier = Modifier
                                                        .width(cellWidth)
                                                        .height(rowHeight)
                                                        .background(bg)
                                                        .border(0.5.dp, MaterialTheme.colorScheme.outlineVariant)
                                                        .clickable {
                                                            selectedCell = SelectedCellTarget(row, yr, m, cell)
                                                        },
                                                    contentAlignment = Alignment.Center
                                                ) {
                                                    if (cell != null) {
                                                        Text(
                                                            text = cell.label,
                                                            style = MaterialTheme.typography.labelSmall,
                                                            fontWeight = FontWeight.Bold,
                                                            color = textCol,
                                                            textAlign = TextAlign.Center,
                                                            maxLines = 2,
                                                            overflow = TextOverflow.Ellipsis,
                                                            modifier = Modifier.padding(horizontal = 2.dp)
                                                        )
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Reference Cadence Note (exact NOCIBE intervals)
        item {
            Card(
                shape = RoundedCornerShape(14.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f))
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Text(
                        text = "Référentiel des intervalles NOCIBE",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = "• GTG / HYUNDAI (moy. 3 000 h / 4 mois) : 3000h mineur • 6000h intermédiaire • 9000h • 12 000h / 24 000h / 60 000h+ majeur.",
                        style = MaterialTheme.typography.bodySmall
                    )
                    Text(
                        text = "• SDMO / MITSUBISHI (moy. 2 000 h / trimestre) : M2 (2000h) • M4 (4000h) • M6 (6000h) • M8 (8000h majeur) • 2M8 (16 000h) • 3M8 (24 000h).",
                        style = MaterialTheme.typography.bodySmall
                    )
                    Text(
                        text = "• TURBOCOMPRESSEURS GTG : entretien / cartouche tous les 12 000 h.",
                        style = MaterialTheme.typography.bodySmall
                    )
                    Text(
                        text = "• AUXILIAIRES & COMPRESSEURS : paliers modifiables par machine (défaut 2 000 h mineur • 4 000 h intermédiaire • 8 000 h majeur).",
                        style = MaterialTheme.typography.bodySmall
                    )
                }
            }
        }
    }

    if (showAuxConfigDialog) {
        AuxiliaryPlanningConfigDialog(
            auxiliaries = meteredAuxiliaries,
            onDismiss = { showAuxConfigDialog = false },
            onConfirm = { updated ->
                onSaveAuxiliaryConfig(updated)
                showAuxConfigDialog = false
            }
        )
    }

    // Cell Inspection & Override Modal
    val target = selectedCell
    if (target != null) {
        GanttCellOverrideDialog(
            target = target,
            onDismiss = { selectedCell = null },
            onSave = { label, type, note ->
                onSaveCellOverride(
                    target.row.rowKey,
                    target.year,
                    target.month,
                    label,
                    type,
                    note,
                    target.existingCell?.isManualOverride == true
                )
                selectedCell = null
            },
            onReset = { overrideId ->
                onResetCellOverride(overrideId)
                selectedCell = null
            }
        )
    }
}

private data class AuxConfigDraft(
    val include: Boolean,
    val minorText: String,
    val interText: String,
    val majorText: String,
    val monthlyAvgText: String
)

@Composable
private fun AuxiliaryPlanningConfigDialog(
    auxiliaries: List<Equipment>,
    onDismiss: () -> Unit,
    onConfirm: (List<Equipment>) -> Unit
) {
    val drafts = remember(auxiliaries) {
        mutableStateMapOf<String, AuxConfigDraft>().apply {
            auxiliaries.forEach { eq ->
                put(
                    eq.id,
                    AuxConfigDraft(
                        include = eq.includeInPlanning,
                        minorText = eq.minorIntervalHours.roundToInt().toString(),
                        interText = eq.intermediateIntervalHours.roundToInt().toString(),
                        majorText = eq.majorIntervalHours.roundToInt().toString(),
                        monthlyAvgText = eq.monthlyAvgHours.roundToInt().toString()
                    )
                )
            }
        }
    }

    var globalMinor by remember { mutableStateOf("2000") }
    var globalInter by remember { mutableStateOf("4000") }
    var globalMajor by remember { mutableStateOf("8000") }
    var expandedId by remember { mutableStateOf<String?>(null) }

    val selectedCount = drafts.values.count { it.include }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Column {
                Text("Auxiliaires du planning ($selectedCount/${auxiliaries.size})")
                Text(
                    text = "Sélectionnez les machines et ajustez les paliers horaires",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                // Global quick interval editor
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
                ) {
                    Column(
                        modifier = Modifier.padding(10.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(
                            text = "Paliers globaux (modifiables)",
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.primary
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            OutlinedTextField(
                                value = globalMinor,
                                onValueChange = { globalMinor = it.filter(Char::isDigit) },
                                label = { Text("Min. h", maxLines = 1) },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                modifier = Modifier.weight(1f)
                            )
                            OutlinedTextField(
                                value = globalInter,
                                onValueChange = { globalInter = it.filter(Char::isDigit) },
                                label = { Text("Int. h", maxLines = 1) },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                modifier = Modifier.weight(1f)
                            )
                            OutlinedTextField(
                                value = globalMajor,
                                onValueChange = { globalMajor = it.filter(Char::isDigit) },
                                label = { Text("Maj. h", maxLines = 1) },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                modifier = Modifier.weight(1f)
                            )
                        }
                        OutlinedButton(
                            onClick = {
                                val minV = (globalMinor.toIntOrNull() ?: 2000).coerceIn(100, 50_000)
                                val intV = (globalInter.toIntOrNull() ?: 4000).coerceIn(minV, 100_000)
                                val majV = (globalMajor.toIntOrNull() ?: 8000).coerceIn(intV, 200_000)
                                globalMinor = minV.toString()
                                globalInter = intV.toString()
                                globalMajor = majV.toString()
                                auxiliaries.forEach { eq ->
                                    val cur = drafts[eq.id] ?: return@forEach
                                    drafts[eq.id] = cur.copy(
                                        minorText = minV.toString(),
                                        interText = intV.toString(),
                                        majorText = majV.toString()
                                    )
                                }
                            },
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("apply_global_aux_intervals_button")
                        ) {
                            Text("Appliquer ces paliers aux ${auxiliaries.size} auxiliaires")
                        }
                    }
                }

                // Select all / deselect all row
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    TextButton(
                        onClick = {
                            auxiliaries.forEach { eq ->
                                drafts[eq.id]?.let { drafts[eq.id] = it.copy(include = true) }
                            }
                        },
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Tout cocher")
                    }
                    TextButton(
                        onClick = {
                            auxiliaries.forEach { eq ->
                                drafts[eq.id]?.let { drafts[eq.id] = it.copy(include = false) }
                            }
                        },
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Tout décocher")
                    }
                }

                HorizontalDivider()

                // Per-equipment selectable rows with expandable custom intervals
                auxiliaries.forEach { eq ->
                    val draft = drafts[eq.id] ?: return@forEach
                    val isExpanded = expandedId == eq.id
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = if (draft.include) {
                            MaterialTheme.colorScheme.surface
                        } else {
                            MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.4f)
                        },
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
                    ) {
                        Column(modifier = Modifier.padding(8.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Checkbox(
                                    checked = draft.include,
                                    onCheckedChange = { checked ->
                                        drafts[eq.id] = draft.copy(include = checked)
                                    },
                                    modifier = Modifier.testTag("aux_select_${eq.id}")
                                )
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = eq.name,
                                        style = MaterialTheme.typography.titleSmall,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    val statusHint = when {
                                        eq.fixedCounter -> "Compteur fixe"
                                        eq.statusEnum == EquipmentStatus.A -> "À l'arrêt"
                                        else -> "${draft.minorText}/${draft.interText}/${draft.majorText} h"
                                    }
                                    Text(
                                        text = "${MaintenanceScheduleEngine.formatHours(eq.currentHours)} • $statusHint",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                                IconButton(
                                    onClick = { expandedId = if (isExpanded) null else eq.id }
                                ) {
                                    Icon(
                                        imageVector = if (isExpanded) Icons.Default.ExpandLess else Icons.Default.ExpandMore,
                                        contentDescription = "Personnaliser paliers"
                                    )
                                }
                            }

                            if (isExpanded) {
                                Spacer(modifier = Modifier.height(6.dp))
                                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    OutlinedTextField(
                                        value = draft.minorText,
                                        onValueChange = { v ->
                                            drafts[eq.id] = draft.copy(minorText = v.filter(Char::isDigit))
                                        },
                                        label = { Text("Min.", maxLines = 1) },
                                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                        singleLine = true,
                                        modifier = Modifier.weight(1f)
                                    )
                                    OutlinedTextField(
                                        value = draft.interText,
                                        onValueChange = { v ->
                                            drafts[eq.id] = draft.copy(interText = v.filter(Char::isDigit))
                                        },
                                        label = { Text("Int.", maxLines = 1) },
                                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                        singleLine = true,
                                        modifier = Modifier.weight(1f)
                                    )
                                    OutlinedTextField(
                                        value = draft.majorText,
                                        onValueChange = { v ->
                                            drafts[eq.id] = draft.copy(majorText = v.filter(Char::isDigit))
                                        },
                                        label = { Text("Maj.", maxLines = 1) },
                                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                        singleLine = true,
                                        modifier = Modifier.weight(1f)
                                    )
                                }
                                Spacer(modifier = Modifier.height(6.dp))
                                OutlinedTextField(
                                    value = draft.monthlyAvgText,
                                    onValueChange = { v ->
                                        drafts[eq.id] = draft.copy(monthlyAvgText = v.filter(Char::isDigit))
                                    },
                                    label = { Text("Cadence moyenne (h / mois)") },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth()
                                )
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val updatedList = auxiliaries.map { eq ->
                        val d = drafts[eq.id] ?: return@map eq
                        val minor = (d.minorText.toDoubleOrNull() ?: eq.minorIntervalHours).coerceIn(100.0, 50_000.0)
                        val inter = (d.interText.toDoubleOrNull() ?: eq.intermediateIntervalHours).coerceIn(minor, 100_000.0)
                        val major = (d.majorText.toDoubleOrNull() ?: eq.majorIntervalHours).coerceIn(inter, 200_000.0)
                        val monthly = (d.monthlyAvgText.toDoubleOrNull() ?: eq.monthlyAvgHours).coerceIn(0.0, 1000.0)
                        eq.copy(
                            includeInPlanning = d.include,
                            minorIntervalHours = minor,
                            intermediateIntervalHours = inter,
                            majorIntervalHours = major,
                            monthlyAvgHours = monthly
                        )
                    }
                    onConfirm(updatedList)
                },
                modifier = Modifier.testTag("save_aux_config_button")
            ) {
                Text("Enregistrer")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Annuler")
            }
        }
    )
}

@Composable
private fun LegendChip(label: String, color: Color) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        Box(
            modifier = Modifier
                .size(14.dp)
                .clip(RoundedCornerShape(3.dp))
                .background(color)
                .border(0.8.dp, Color(0xFF64748B), RoundedCornerShape(3.dp))
        )
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurface
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun GanttCellOverrideDialog(
    target: SelectedCellTarget,
    onDismiss: () -> Unit,
    onSave: (label: String, cellType: GanttCellType, note: String) -> Unit,
    onReset: (overrideId: String) -> Unit
) {
    var label by remember(target) { mutableStateOf(target.existingCell?.label ?: "Entretien") }
    var selectedType by remember(target) { mutableStateOf(target.existingCell?.cellType ?: GanttCellType.DONE) }
    var note by remember(target) { mutableStateOf(target.existingCell?.note ?: "") }

    val monthStr = "${MaintenanceScheduleEngine.monthNameShort(target.month)} ${target.year}"

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Column {
                Text("${target.row.displayName} — $monthStr")
                Text(
                    text = if (target.existingCell?.isManualOverride == true) {
                        "Modification manuelle active"
                    } else if (target.existingCell != null) {
                        "Palier calculé automatiquement"
                    } else {
                        "Ajouter une intervention sur ce mois"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = label,
                    onValueChange = { label = it },
                    label = { Text("Libellé court (ex. 81 000h, M8, Rév. OK)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )

                Text("Code couleur / Statut :", style = MaterialTheme.typography.labelLarge)
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    GanttCellType.entries.forEach { type ->
                        FilterChip(
                            selected = selectedType == type,
                            onClick = { selectedType = type },
                            label = { Text(type.labelFr, style = MaterialTheme.typography.labelSmall) }
                        )
                    }
                }

                OutlinedTextField(
                    value = note,
                    onValueChange = { note = it },
                    label = { Text("Note / Observation") },
                    maxLines = 3,
                    modifier = Modifier.fillMaxWidth()
                )

                if (target.existingCell?.isManualOverride == true && target.existingCell.overrideId != null) {
                    OutlinedButton(
                        onClick = { onReset(target.existingCell.overrideId) },
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Icon(Icons.Default.RestartAlt, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Rétablir le calcul automatique")
                    }
                }
            }
        },
        confirmButton = {
            Button(
                onClick = { onSave(label, selectedType, note) },
                modifier = Modifier.testTag("save_gantt_override_button")
            ) {
                Text("Appliquer")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Annuler")
            }
        }
    )
}
