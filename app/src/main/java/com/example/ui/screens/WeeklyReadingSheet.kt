package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Save
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.example.R
import com.example.data.Equipment
import com.example.data.EquipmentCategory
import com.example.domain.MaintenanceScheduleEngine
import com.example.ui.theme.MonoFontFamily
import com.example.ui.theme.NocibeAmber
import com.example.ui.theme.NocibeAmberSoft
import com.example.ui.theme.NocibeCyan
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WeeklyReadingDialog(
    currentReadingDate: String,
    equipments: List<Equipment>,
    isSaving: Boolean,
    onDismiss: () -> Unit,
    onSubmit: (readingDate: String, note: String, updates: Map<String, Pair<Double, String>>) -> Unit
) {
    val trackedEquipments = remember(equipments) {
        equipments.filter { it.hasHourCounter }.sortedBy { it.orderNumber }
    }
    val todayDefault = remember {
        SimpleDateFormat("dd/MM/yyyy", Locale.FRANCE).format(Date())
    }
    var readingDate by remember { mutableStateOf(todayDefault.ifBlank { currentReadingDate }) }
    var note by remember { mutableStateOf("Mise à jour hebdomadaire des compteurs NOCIBE") }

    val hourInputs = remember(trackedEquipments) {
        mutableStateMapOf<String, String>().apply {
            trackedEquipments.forEach { eq ->
                val raw = if (eq.currentHours % 1.0 == 0.0) {
                    eq.currentHours.toLong().toString()
                } else {
                    eq.currentHours.toString()
                }
                this[eq.id] = raw
            }
        }
    }
    val obsInputs = remember(trackedEquipments) {
        mutableStateMapOf<String, String>().apply {
            trackedEquipments.forEach { eq -> this[eq.id] = eq.observationText }
        }
    }

    val grouped = remember(trackedEquipments) {
        listOf(
            "Groupes Centrale GTG (Hyundai H32/40)" to trackedEquipments.filter { it.categoryEnum == EquipmentCategory.GTG },
            "Groupes Centrale SDMO (1 à 8)" to trackedEquipments.filter { it.categoryEnum == EquipmentCategory.SDMO },
            "Auxiliaires & Compresseurs" to trackedEquipments.filter {
                it.categoryEnum == EquipmentCategory.AUXILIARY || it.categoryEnum == EquipmentCategory.COMPRESSOR
            }
        ).filter { it.second.isNotEmpty() }
    }

    Dialog(
        onDismissRequest = { if (!isSaving) onDismiss() },
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Scaffold(
            topBar = {
                TopAppBar(
                    title = {
                        Column {
                            Text("Relevé hebdomadaire", style = MaterialTheme.typography.titleLarge)
                            Text(
                                "Recalcul automatique du planning et du PDF",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    },
                    navigationIcon = {
                        IconButton(onClick = onDismiss, enabled = !isSaving) {
                            Icon(Icons.Default.Close, contentDescription = stringResource(R.string.cd_close_dialog))
                        }
                    }
                )
            },
            bottomBar = {
                Surface(
                    tonalElevation = 4.dp,
                    shadowElevation = 6.dp
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(16.dp),
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Button(
                            onClick = {
                                val parsed = mutableMapOf<String, Pair<Double, String>>()
                                trackedEquipments.forEach { eq ->
                                    val normalized = (hourInputs[eq.id] ?: "").replace(" ", "").replace(",", ".")
                                    val newVal = normalized.toDoubleOrNull() ?: eq.currentHours
                                    val newObs = obsInputs[eq.id] ?: eq.observationText
                                    parsed[eq.id] = newVal to newObs
                                }
                                onSubmit(readingDate.trim().ifEmpty { currentReadingDate }, note, parsed)
                            },
                            enabled = !isSaving && readingDate.isNotBlank(),
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(52.dp)
                                .testTag("submit_weekly_reading_button"),
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            if (isSaving) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(20.dp),
                                    color = MaterialTheme.colorScheme.onPrimary,
                                    strokeWidth = 2.dp
                                )
                            } else {
                                Icon(Icons.Default.Save, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(modifier = Modifier.width(8.dp))
                                Text("Enregistrer et recalculer le planning", fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }
            }
        ) { innerPadding ->
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                item {
                    Card(
                        shape = RoundedCornerShape(14.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f))
                    ) {
                        Row(
                            modifier = Modifier.padding(12.dp),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(Icons.Default.AutoAwesome, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                            Text(
                                text = "Modifiez les compteurs ci-dessous : les paliers (3 000 h GTG, 2 000 h SDMO, 12 000 h Turbo) et les tableaux PDF se mettent à jour automatiquement.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurface
                            )
                        }
                    }
                }

                item {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        OutlinedTextField(
                            value = readingDate,
                            onValueChange = { readingDate = it },
                            label = { Text("Date du relevé") },
                            placeholder = { Text("JJ/MM/AAAA") },
                            singleLine = true,
                            modifier = Modifier
                                .weight(0.45f)
                                .testTag("weekly_date_input")
                        )
                        OutlinedTextField(
                            value = note,
                            onValueChange = { note = it },
                            label = { Text("Note de relevé") },
                            singleLine = true,
                            modifier = Modifier.weight(0.55f)
                        )
                    }
                }

                grouped.forEach { (sectionTitle, list) ->
                    item {
                        Text(
                            text = sectionTitle,
                            style = MaterialTheme.typography.titleMedium,
                            color = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.padding(top = 6.dp)
                        )
                    }

                    items(list, key = { "wr_${it.id}" }) { eq ->
                        val rawText = hourInputs[eq.id] ?: ""
                        val parsedVal = rawText.replace(" ", "").replace(",", ".").toDoubleOrNull()
                        val delta = if (parsedVal != null) parsedVal - eq.currentHours else 0.0
                        val isLowerAnomaly = parsedVal != null && parsedVal < eq.currentHours

                        Card(
                            shape = RoundedCornerShape(12.dp),
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                            border = BorderStroke(
                                1.dp,
                                if (isLowerAnomaly) NocibeAmber else MaterialTheme.colorScheme.outlineVariant
                            )
                        ) {
                            Column(modifier = Modifier.padding(12.dp)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = "${eq.code} — ${eq.name}",
                                            style = MaterialTheme.typography.titleSmall,
                                            fontWeight = FontWeight.SemiBold
                                        )
                                        Text(
                                            text = "Actuel : ${MaintenanceScheduleEngine.formatHours(eq.currentHours)}" +
                                                if (eq.fixedCounter) " (Compteur fixe)" else "",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }

                                    if (delta > 0.01) {
                                        Surface(
                                            color = NocibeCyan.copy(alpha = 0.14f),
                                            shape = RoundedCornerShape(8.dp)
                                        ) {
                                            Text(
                                                text = "+${MaintenanceScheduleEngine.formatHours(delta)}",
                                                style = MaterialTheme.typography.labelMedium,
                                                color = NocibeCyan,
                                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                                            )
                                        }
                                    }
                                }

                                Spacer(modifier = Modifier.height(8.dp))

                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    OutlinedTextField(
                                        value = rawText,
                                        onValueChange = { hourInputs[eq.id] = it },
                                        label = { Text("Heures") },
                                        singleLine = true,
                                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                        textStyle = MaterialTheme.typography.bodyMedium.copy(fontFamily = MonoFontFamily),
                                        modifier = Modifier
                                            .weight(0.42f)
                                            .testTag("weekly_hours_${eq.id}")
                                    )
                                    OutlinedTextField(
                                        value = obsInputs[eq.id] ?: "",
                                        onValueChange = { obsInputs[eq.id] = it },
                                        label = { Text("Observation") },
                                        singleLine = true,
                                        modifier = Modifier.weight(0.58f)
                                    )
                                }

                                if (isLowerAnomaly) {
                                    Spacer(modifier = Modifier.height(6.dp))
                                    Surface(
                                        color = NocibeAmberSoft,
                                        shape = RoundedCornerShape(6.dp),
                                        modifier = Modifier.fillMaxWidth()
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                                        ) {
                                            Icon(Icons.Default.Warning, contentDescription = null, tint = NocibeAmber, modifier = Modifier.size(14.dp))
                                            Text(
                                                text = "Valeur inférieure au compteur précédent (remplacement compteur ?)",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = NocibeAmber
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
