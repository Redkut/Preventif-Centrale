package com.example.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.PrecisionManufacturing
import androidx.compose.material.icons.filled.ReceiptLong
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.data.OrderStatus
import com.example.data.PurchaseOrder
import com.example.ui.theme.MonoFontFamily
import com.example.ui.theme.NocibeAmber
import com.example.ui.theme.NocibeAmberSoft
import com.example.ui.theme.NocibeGreen
import com.example.ui.theme.NocibeGreenSoft
import com.example.ui.theme.NocibeRed
import com.example.ui.theme.NocibeRedSoft

private val quickEquipmentTargets = listOf(
    "Centrale",
    "GTG 1",
    "GTG 2",
    "GTG 3",
    "GTG 4",
    "GTG 1-4",
    "Turbo GTG",
    "SDMO 1-8",
    "SDMO 4",
    "Auxiliaires",
    "HFO / LO",
    "Compresseurs"
)

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun AddPurchaseOrderScreen(
    initialOrder: PurchaseOrder,
    isNew: Boolean,
    isSaving: Boolean,
    nextOrderNumber: Int,
    snackbarHostState: SnackbarHostState,
    onBack: () -> Unit,
    onSave: (order: PurchaseOrder, isNew: Boolean, addAnother: Boolean) -> Unit,
    onDelete: ((orderId: String) -> Unit)? = null
) {
    var orderNumberText by remember(initialOrder.id, nextOrderNumber) {
        mutableStateOf((if (isNew) nextOrderNumber else initialOrder.orderNumber).toString())
    }
    var daNumber by remember(initialOrder.id) { mutableStateOf(initialOrder.daNumber) }
    var lcNumber by remember(initialOrder.id) { mutableStateOf(initialOrder.lcNumber) }
    var designation by remember(initialOrder.id) { mutableStateOf(initialOrder.designation) }
    var status by remember(initialOrder.id) { mutableStateOf(initialOrder.statusEnum) }
    var linkedEquipment by remember(initialOrder.id) { mutableStateOf(initialOrder.linkedEquipment) }
    var observation by remember(initialOrder.id) { mutableStateOf(initialOrder.observation) }
    var showValidationErrors by remember { mutableStateOf(false) }
    var showDeleteConfirm by remember { mutableStateOf(false) }

    BackHandler(enabled = !isSaving) {
        onBack()
    }

    val isDaMissing = isNew && daNumber.trim().isEmpty()
    val isDesignationMissing = designation.trim().isEmpty()
    val canSubmit = !isSaving && !isDesignationMissing && !isDaMissing

    fun buildSanitizedOrder(): PurchaseOrder {
        val parsedOrderNum = orderNumberText.trim().toIntOrNull()?.coerceIn(1, 999)
            ?: if (isNew) nextOrderNumber else initialOrder.orderNumber
        return initialOrder.copy(
            orderNumber = parsedOrderNum,
            daNumber = daNumber.trim(),
            lcNumber = lcNumber.trim().ifEmpty { "n/d" },
            designation = designation.trim(),
            status = status.name,
            linkedEquipment = linkedEquipment.trim().ifEmpty { "Centrale" },
            observation = observation.trim()
        )
    }

    fun resetForNextDa() {
        val nextNum = (orderNumberText.trim().toIntOrNull() ?: nextOrderNumber) + 1
        orderNumberText = nextNum.toString()
        daNumber = ""
        lcNumber = ""
        designation = ""
        status = OrderStatus.EN_ATTENTE
        observation = ""
        showValidationErrors = false
    }

    Scaffold(
        modifier = Modifier
            .fillMaxSize()
            .testTag("add_purchase_order_screen"),
        snackbarHost = { SnackbarHost(hostState = snackbarHostState) },
        topBar = {
            TopAppBar(
                navigationIcon = {
                    IconButton(
                        onClick = onBack,
                        enabled = !isSaving,
                        modifier = Modifier.testTag("da_back_button")
                    ) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                            contentDescription = "Retour"
                        )
                    }
                },
                title = {
                    Column {
                        Text(
                            text = if (isNew) "Nouvelle Demande d'Achat (DA)" else "Modifier DA #${initialOrder.orderNumber}",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "Registre commandes NOCIBE • Intégré au rapport PDF",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                },
                actions = {
                    if (!isNew && onDelete != null) {
                        IconButton(
                            onClick = { showDeleteConfirm = true },
                            enabled = !isSaving,
                            modifier = Modifier.testTag("da_delete_button")
                        ) {
                            Icon(
                                imageVector = Icons.Default.Delete,
                                contentDescription = stringResource(R.string.cd_delete_item),
                                tint = MaterialTheme.colorScheme.error
                            )
                        }
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.surface
                )
            )
        },
        bottomBar = {
            Surface(
                tonalElevation = 3.dp,
                shadowElevation = 6.dp,
                color = MaterialTheme.colorScheme.surface
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .navigationBarsPadding()
                        .imePadding()
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        if (isNew) {
                            FilledTonalButton(
                                onClick = {
                                    if (!canSubmit) {
                                        showValidationErrors = true
                                    } else {
                                        val order = buildSanitizedOrder()
                                        onSave(order, true, true)
                                        resetForNextDa()
                                    }
                                },
                                enabled = !isSaving,
                                modifier = Modifier
                                    .weight(1f)
                                    .height(48.dp)
                                    .testTag("da_save_and_another_button"),
                                shape = RoundedCornerShape(12.dp)
                            ) {
                                Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Enreg. + autre", maxLines = 1)
                            }
                        } else {
                            OutlinedButton(
                                onClick = onBack,
                                enabled = !isSaving,
                                modifier = Modifier
                                    .weight(1f)
                                    .height(48.dp),
                                shape = RoundedCornerShape(12.dp)
                            ) {
                                Text(stringResource(R.string.action_cancel))
                            }
                        }

                        Button(
                            onClick = {
                                if (!canSubmit) {
                                    showValidationErrors = true
                                } else {
                                    onSave(buildSanitizedOrder(), isNew, false)
                                }
                            },
                            enabled = !isSaving,
                            modifier = Modifier
                                .weight(1.2f)
                                .height(48.dp)
                                .testTag("da_save_button"),
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            if (isSaving) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(18.dp),
                                    strokeWidth = 2.dp,
                                    color = MaterialTheme.colorScheme.onPrimary
                                )
                            } else {
                                Icon(Icons.Default.Check, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text(if (isNew) "Enregistrer la DA" else "Mettre à jour", maxLines = 1)
                            }
                        }
                    }
                }
            }
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            // Card 1: References DA & LC
            Card(
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Default.ReceiptLong,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary
                        )
                        Text(
                            text = "1. Références DA & Commande",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.SemiBold
                        )
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        OutlinedTextField(
                            value = orderNumberText,
                            onValueChange = { orderNumberText = it.filter { ch -> ch.isDigit() } },
                            label = { Text("N° Ordre") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            singleLine = true,
                            textStyle = MaterialTheme.typography.bodyLarge.copy(fontFamily = MonoFontFamily),
                            modifier = Modifier
                                .width(102.dp)
                                .testTag("da_order_number_input")
                        )
                        OutlinedTextField(
                            value = daNumber,
                            onValueChange = { daNumber = it },
                            label = { Text("N° DA *") },
                            placeholder = { Text("ex. 6780 ou 1556/2026") },
                            isError = showValidationErrors && isDaMissing,
                            supportingText = if (showValidationErrors && isDaMissing) {
                                { Text("Le numéro de DA est requis") }
                            } else null,
                            singleLine = true,
                            textStyle = MaterialTheme.typography.bodyLarge.copy(fontFamily = MonoFontFamily),
                            modifier = Modifier
                                .weight(1f)
                                .testTag("da_number_input")
                        )
                    }

                    OutlinedTextField(
                        value = lcNumber,
                        onValueChange = { lcNumber = it },
                        label = { Text("N° LC / Lettre de commande (optionnel)") },
                        placeholder = { Text("ex. LC335 NCB 26 (laisser vide si n/d)") },
                        singleLine = true,
                        textStyle = MaterialTheme.typography.bodyLarge.copy(fontFamily = MonoFontFamily),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("da_lc_input")
                    )
                }
            }

            // Card 2: Designation & details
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
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Default.Description,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary
                        )
                        Text(
                            text = "2. Désignation des pièces ou prestations",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.SemiBold
                        )
                    }

                    OutlinedTextField(
                        value = designation,
                        onValueChange = { designation = it },
                        label = { Text("Désignation *") },
                        placeholder = { Text("ex. Kit joints séparateur HFO 2, cartouche turbo GTG 3…") },
                        isError = showValidationErrors && isDesignationMissing,
                        supportingText = if (showValidationErrors && isDesignationMissing) {
                            { Text("Veuillez saisir la désignation de la DA") }
                        } else null,
                        minLines = 3,
                        maxLines = 5,
                        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("da_designation_input")
                    )
                }
            }

            // Card 3: Target Equipment Selector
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
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Default.PrecisionManufacturing,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary
                        )
                        Text(
                            text = "3. Équipement concerné",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.SemiBold
                        )
                    }

                    OutlinedTextField(
                        value = linkedEquipment,
                        onValueChange = { linkedEquipment = it },
                        label = { Text("Équipement ou groupe cible") },
                        placeholder = { Text("ex. GTG 2, SDMO 4, HFO 2, Compresseur 30 Bar…") },
                        singleLine = true,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("da_equipment_input")
                    )

                    Text(
                        text = "Sélection rapide :",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        quickEquipmentTargets.forEach { target ->
                            FilterChip(
                                selected = linkedEquipment.equals(target, ignoreCase = true),
                                onClick = { linkedEquipment = target },
                                label = { Text(target, style = MaterialTheme.typography.labelMedium) }
                            )
                        }
                    }
                }
            }

            // Card 4: Status & Observation
            Card(
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Text(
                        text = "4. Statut d'avancement & Observation",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.SemiBold
                    )

                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        OrderStatus.entries.forEach { st ->
                            val (selBg, selFg) = when (st) {
                                OrderStatus.LIVRE -> NocibeGreenSoft to NocibeGreen
                                OrderStatus.PARTIEL -> NocibeAmberSoft to NocibeAmber
                                OrderStatus.CONFIRME -> MaterialTheme.colorScheme.primaryContainer to MaterialTheme.colorScheme.primary
                                OrderStatus.ANNULE -> NocibeRedSoft to NocibeRed
                                OrderStatus.EN_ATTENTE -> MaterialTheme.colorScheme.secondaryContainer to MaterialTheme.colorScheme.onSecondaryContainer
                            }
                            FilterChip(
                                selected = status == st,
                                onClick = { status = st },
                                label = { Text(st.labelFr, fontWeight = if (status == st) FontWeight.Bold else FontWeight.Normal) },
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = selBg,
                                    selectedLabelColor = selFg
                                )
                            )
                        }
                    }

                    OutlinedTextField(
                        value = observation,
                        onValueChange = { observation = it },
                        label = { Text("Observation / Suivi livraison") },
                        placeholder = { Text("ex. En attente lettre de commande, délai fournisseur 4 sem.") },
                        minLines = 2,
                        maxLines = 4,
                        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("da_observation_input")
                    )
                }
            }

            Spacer(modifier = Modifier.height(12.dp))
        }
    }

    if (showDeleteConfirm && onDelete != null) {
        AlertDialog(
            onDismissRequest = { showDeleteConfirm = false },
            title = { Text("Supprimer cette DA ?") },
            text = {
                Text("La commande DA ${initialOrder.daNumber.ifBlank { "#${initialOrder.orderNumber}" }} (${initialOrder.designation}) sera retirée définitivement du registre et du rapport PDF.")
            },
            confirmButton = {
                Button(
                    onClick = {
                        showDeleteConfirm = false
                        onDelete(initialOrder.id)
                    }
                ) {
                    Text("Supprimer")
                }
            },
            dismissButton = {
                TextButton(onClick = { showDeleteConfirm = false }) {
                    Text(stringResource(R.string.action_cancel))
                }
            }
        )
    }
}
