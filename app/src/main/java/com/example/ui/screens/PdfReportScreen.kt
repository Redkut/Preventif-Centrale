package com.example.ui.screens

import android.content.Intent
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.PictureAsPdf
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import com.example.R
import com.example.data.PdfExportOptions
import com.example.data.SignatoryEntry
import com.example.ui.theme.MonoFontFamily
import com.example.ui.viewmodel.NocibeDashboardData
import com.example.ui.viewmodel.PdfGenerationState

@Composable
fun PdfReportScreen(
    data: NocibeDashboardData,
    options: PdfExportOptions,
    pdfState: PdfGenerationState,
    onUpdateOptions: ((PdfExportOptions) -> PdfExportOptions) -> Unit,
    onGeneratePdf: () -> Unit,
    onUpdateSignatories: (
        plantName: String,
        readingDate: String,
        startYear: Int,
        endYear: Int,
        signatories: List<String>,
        diffusion: List<String>
    ) -> Unit
) {
    val context = LocalContext.current
    var showSignatoriesDialog by remember { mutableStateOf(false) }

    val saveDocumentLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("application/pdf")
    ) { uri ->
        val file = pdfState.result?.file
        if (uri != null && file != null && file.exists()) {
            try {
                context.contentResolver.openOutputStream(uri)?.use { out ->
                    file.inputStream().use { input -> input.copyTo(out) }
                }
                Toast.makeText(context, "Rapport PDF enregistré avec succès.", Toast.LENGTH_SHORT).show()
            } catch (e: Exception) {
                Toast.makeText(context, "Erreur sauvegarde : ${e.localizedMessage}", Toast.LENGTH_LONG).show()
            }
        }
    }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .testTag("pdf_report_screen"),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        // Configuration Card
        item {
            Card(
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Studio d'export PDF intégral",
                                style = MaterialTheme.typography.titleLarge
                            )
                            Text(
                                text = "Modèle officiel ${data.profile.plantName}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        TextButton(
                            onClick = { showSignatoriesDialog = true },
                            modifier = Modifier.testTag("edit_signatories_button")
                        ) {
                            Icon(Icons.Default.Edit, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("Signataires")
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        OutlinedTextField(
                            value = options.reportDate,
                            onValueChange = { newDate -> onUpdateOptions { it.copy(reportDate = newDate) } },
                            label = { Text("Date d'arrêté") },
                            singleLine = true,
                            textStyle = MaterialTheme.typography.bodyMedium.copy(fontFamily = MonoFontFamily),
                            modifier = Modifier.weight(0.5f)
                        )
                        OutlinedTextField(
                            value = options.startYear.toString(),
                            onValueChange = { raw ->
                                raw.toIntOrNull()?.let { yr ->
                                    onUpdateOptions { it.copy(startYear = yr, endYear = maxOf(yr + 1, it.endYear)) }
                                }
                            },
                            label = { Text("Début") },
                            singleLine = true,
                            modifier = Modifier.weight(0.25f)
                        )
                        OutlinedTextField(
                            value = options.endYear.toString(),
                            onValueChange = { raw ->
                                raw.toIntOrNull()?.let { yr ->
                                    onUpdateOptions { it.copy(endYear = yr) }
                                }
                            },
                            label = { Text("Fin") },
                            singleLine = true,
                            modifier = Modifier.weight(0.25f)
                        )
                    }

                    HorizontalDivider(modifier = Modifier.padding(vertical = 2.dp))
                    Text("Volets inclus dans le rapport :", style = MaterialTheme.typography.titleSmall)

                    SectionCheckbox(
                        checked = options.includeHoursSynthesis,
                        label = "1. Synthèse complète des heures de marche (A4 Portrait)",
                        onToggle = { v -> onUpdateOptions { it.copy(includeHoursSynthesis = v) } }
                    )
                    SectionCheckbox(
                        checked = options.includeEquipmentStatus,
                        label = "2. État des ${data.equipments.size} équipements centrale (A4 Paysage)",
                        onToggle = { v -> onUpdateOptions { it.copy(includeEquipmentStatus = v) } }
                    )
                    SectionCheckbox(
                        checked = options.includePredictivePlanning,
                        label = "3. Planning prévisionnel Gantt ${options.startYear}–${options.endYear} + signataires (A4 Paysage)",
                        onToggle = { v -> onUpdateOptions { it.copy(includePredictivePlanning = v) } }
                    )
                    SectionCheckbox(
                        checked = options.includePurchaseOrders,
                        label = "4. Commandes en cours DA / LC (${data.purchaseOrders.size} lignes, A4 Portrait)",
                        onToggle = { v -> onUpdateOptions { it.copy(includePurchaseOrders = v) } }
                    )
                    SectionCheckbox(
                        checked = options.includeDefectsList,
                        label = "5. Situations et défauts observés (${data.defects.size} lignes, A4 Portrait)",
                        onToggle = { v -> onUpdateOptions { it.copy(includeDefectsList = v) } }
                    )

                    val anySelected = options.includeHoursSynthesis ||
                        options.includeEquipmentStatus ||
                        options.includePredictivePlanning ||
                        options.includePurchaseOrders ||
                        options.includeDefectsList

                    Spacer(modifier = Modifier.height(4.dp))

                    Button(
                        onClick = onGeneratePdf,
                        enabled = anySelected && !pdfState.isGenerating,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp)
                            .testTag("generate_pdf_button"),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        if (pdfState.isGenerating) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(20.dp),
                                color = MaterialTheme.colorScheme.onPrimary,
                                strokeWidth = 2.dp
                            )
                            Spacer(modifier = Modifier.width(10.dp))
                            Text("Génération du PDF en cours…")
                        } else {
                            Icon(Icons.Default.PictureAsPdf, contentDescription = null, modifier = Modifier.size(20.dp))
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(stringResource(R.string.action_generate_pdf), fontWeight = FontWeight.Bold)
                        }
                    }

                    if (pdfState.error != null) {
                        Surface(
                            color = MaterialTheme.colorScheme.errorContainer,
                            shape = RoundedCornerShape(8.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = pdfState.error,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onErrorContainer,
                                modifier = Modifier.padding(10.dp)
                            )
                        }
                    }
                }
            }
        }

        // Export Actions Bar once generated
        val generated = pdfState.result
        if (generated != null) {
            item {
                Card(
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f))
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = generated.fileName,
                                    style = MaterialTheme.typography.titleSmall,
                                    fontFamily = MonoFontFamily,
                                    fontWeight = FontWeight.Bold
                                )
                                Text(
                                    text = "${generated.pageCount} page(s) générées — aperçu ci-dessous",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            FilledTonalButton(
                                onClick = {
                                    try {
                                        val uri = FileProvider.getUriForFile(
                                            context,
                                            "${context.packageName}.fileprovider",
                                            generated.file
                                        )
                                        val shareIntent = Intent(Intent.ACTION_SEND).apply {
                                            type = "application/pdf"
                                            putExtra(Intent.EXTRA_STREAM, uri)
                                            putExtra(Intent.EXTRA_SUBJECT, "Rapport NOCIBE — ${options.reportDate}")
                                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                                        }
                                        context.startActivity(Intent.createChooser(shareIntent, "Partager le rapport PDF"))
                                    } catch (e: Exception) {
                                        Toast.makeText(context, "Impossible de partager : ${e.localizedMessage}", Toast.LENGTH_LONG).show()
                                    }
                                },
                                modifier = Modifier
                                    .weight(1f)
                                    .height(48.dp)
                                    .testTag("share_pdf_button"),
                                shape = RoundedCornerShape(10.dp)
                            ) {
                                Icon(Icons.Default.Share, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text(stringResource(R.string.action_share_pdf))
                            }

                            OutlinedButton(
                                onClick = { saveDocumentLauncher.launch(generated.fileName) },
                                modifier = Modifier
                                    .weight(1f)
                                    .height(48.dp)
                                    .testTag("save_pdf_button"),
                                shape = RoundedCornerShape(10.dp)
                            ) {
                                Icon(Icons.Default.Download, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text(stringResource(R.string.action_save_pdf))
                            }
                        }
                    }
                }
            }

            // Live Page-by-Page PDF Preview
            itemsIndexed(pdfState.previewPages) { index, bitmap ->
                val aspectRatio = (bitmap.width.toFloat() / bitmap.height.toFloat()).coerceIn(0.5f, 2f)
                Card(
                    shape = RoundedCornerShape(14.dp),
                    elevation = CardDefaults.cardElevation(defaultElevation = 3.dp),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
                ) {
                    Column {
                        Surface(
                            color = MaterialTheme.colorScheme.surfaceVariant,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = "Aperçu — Page ${index + 1} / ${pdfState.previewPages.size}",
                                style = MaterialTheme.typography.labelMedium,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)
                            )
                        }
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .aspectRatio(aspectRatio)
                        ) {
                            Image(
                                bitmap = bitmap.asImageBitmap(),
                                contentDescription = "${stringResource(R.string.cd_pdf_preview_page)} ${index + 1}",
                                contentScale = ContentScale.Fit,
                                modifier = Modifier.fillMaxSize()
                            )
                        }
                    }
                }
            }
        }
    }

    if (showSignatoriesDialog) {
        SignatoriesDialog(
            plantName = data.profile.plantName,
            signatories = data.profile.signatories,
            diffusion = data.profile.diffusionList,
            onDismiss = { showSignatoriesDialog = false },
            onSave = { newPlantName, newSigs, newDiff ->
                onUpdateSignatories(
                    newPlantName,
                    options.reportDate,
                    options.startYear,
                    options.endYear,
                    newSigs,
                    newDiff
                )
                showSignatoriesDialog = false
            }
        )
    }
}

@Composable
private fun SectionCheckbox(
    checked: Boolean,
    label: String,
    onToggle: (Boolean) -> Unit
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Checkbox(checked = checked, onCheckedChange = onToggle)
        Text(
            text = label,
            style = MaterialTheme.typography.bodyMedium,
            modifier = Modifier.weight(1f)
        )
    }
}

@Composable
private fun SignatoriesDialog(
    plantName: String,
    signatories: List<String>,
    diffusion: List<String>,
    onDismiss: () -> Unit,
    onSave: (String, List<String>, List<String>) -> Unit
) {
    var editedPlant by remember { mutableStateOf(plantName) }
    val editedSigs = remember {
        mutableStateListOf<SignatoryEntry>().apply {
            addAll(signatories.map { SignatoryEntry.decode(it) })
        }
    }
    var diffusionText by remember { mutableStateOf(diffusion.joinToString(", ")) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Cartouche signataires & diffusion") },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedTextField(
                    value = editedPlant,
                    onValueChange = { editedPlant = it },
                    label = { Text("Nom de la centrale") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )

                editedSigs.forEachIndexed { idx, entry ->
                    OutlinedTextField(
                        value = entry.role,
                        onValueChange = { editedSigs[idx] = entry.copy(role = it) },
                        label = { Text("Fonction ${idx + 1}") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = entry.name,
                        onValueChange = { editedSigs[idx] = entry.copy(name = it) },
                        label = { Text("Nom signataire ${idx + 1}") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                }

                OutlinedTextField(
                    value = diffusionText,
                    onValueChange = { diffusionText = it },
                    label = { Text("Diffusion (séparée par des virgules)") },
                    modifier = Modifier.fillMaxWidth()
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val encodedSigs = editedSigs.map { it.encode() }.filter { it.length > 1 }
                    val diffList = diffusionText.split(",").map { it.trim() }.filter { it.isNotEmpty() }
                    onSave(editedPlant, encodedSigs, diffList)
                }
            ) {
                Text(stringResource(R.string.action_save))
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_cancel)) }
        }
    )
}
