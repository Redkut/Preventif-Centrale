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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.data.DefectRecord
import com.example.data.DefectStatus
import com.example.data.Equipment
import com.example.data.EquipmentCategory
import com.example.data.EquipmentStatus
import com.example.data.OrderStatus
import com.example.data.PurchaseOrder
import com.example.domain.MaintenanceScheduleEngine
import com.example.ui.theme.MonoFontFamily
import com.example.ui.theme.NocibeAmber
import com.example.ui.theme.NocibeAmberSoft
import com.example.ui.theme.NocibeGreen
import com.example.ui.theme.NocibeGreenSoft
import com.example.ui.theme.NocibeRed
import com.example.ui.theme.NocibeRedSoft
import com.example.ui.viewmodel.NocibeDashboardData

import kotlin.math.roundToInt

@Composable
fun EquipmentOrdersScreen(
    data: NocibeDashboardData,
    externalEquipmentToEdit: Equipment?,
    onClearExternalEdit: () -> Unit,
    onSaveEquipment: (Equipment, Boolean) -> Unit,
    onOpenAddOrderPage: () -> Unit,
    onOpenEditOrderPage: (PurchaseOrder) -> Unit,
    onDeleteOrder: (String) -> Unit,
    onSaveDefect: (DefectRecord, Boolean) -> Unit,
    onDeleteDefect: (String) -> Unit
) {
    var selectedTab by remember { mutableIntStateOf(0) }
    var searchQuery by remember { mutableStateOf("") }
    var statusFilter by remember { mutableStateOf<EquipmentStatus?>(null) }
    var orderFilter by remember { mutableStateOf<OrderStatus?>(null) }
    var defectFilter by remember { mutableStateOf<DefectStatus?>(null) }

    var editingEquipment by remember(externalEquipmentToEdit) { mutableStateOf(externalEquipmentToEdit) }
    var isNewEquipment by remember { mutableStateOf(false) }

    var editingDefect by remember { mutableStateOf<DefectRecord?>(null) }
    var isNewDefect by remember { mutableStateOf(false) }

    Scaffold(
        floatingActionButton = {
            FloatingActionButton(
                onClick = {
                    when (selectedTab) {
                        0 -> {
                            isNewEquipment = true
                            editingEquipment = Equipment(
                                orderNumber = (data.equipments.maxOfOrNull { it.orderNumber } ?: 0) + 1,
                                category = EquipmentCategory.OTHER.name,
                                status = EquipmentStatus.M.name,
                                defectText = "RAS"
                            )
                        }
                        1 -> onOpenAddOrderPage()
                        2 -> {
                            isNewDefect = true
                            editingDefect = DefectRecord(
                                orderNumber = (data.defects.maxOfOrNull { it.orderNumber } ?: 0) + 1,
                                observedDate = data.profile.lastReadingDate,
                                status = DefectStatus.OUVERT.name
                            )
                        }
                    }
                },
                modifier = Modifier.testTag("registry_add_fab")
            ) {
                Icon(Icons.Default.Add, contentDescription = stringResource(R.string.action_add))
            }
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
        ) {
            TabRow(selectedTabIndex = selectedTab) {
                Tab(
                    selected = selectedTab == 0,
                    onClick = { selectedTab = 0 },
                    text = { Text("État (${data.equipments.size})", maxLines = 1) },
                    modifier = Modifier.testTag("tab_equipments")
                )
                Tab(
                    selected = selectedTab == 1,
                    onClick = { selectedTab = 1 },
                    text = { Text("DA / LC (${data.purchaseOrders.size})", maxLines = 1) },
                    modifier = Modifier.testTag("tab_orders")
                )
                Tab(
                    selected = selectedTab == 2,
                    onClick = { selectedTab = 2 },
                    text = { Text("Défauts (${data.defects.size})", maxLines = 1) },
                    modifier = Modifier.testTag("tab_defects")
                )
            }

            OutlinedTextField(
                value = searchQuery,
                onValueChange = { searchQuery = it },
                placeholder = { Text("Rechercher équipement, DA, LC ou défaut…") },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                singleLine = true,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 10.dp)
                    .testTag("registry_search_input")
            )

            when (selectedTab) {
                0 -> EquipmentTabContent(
                    equipments = data.equipments,
                    query = searchQuery,
                    selectedStatus = statusFilter,
                    onSelectStatus = { statusFilter = it },
                    onEdit = { eq ->
                        isNewEquipment = false
                        editingEquipment = eq
                    }
                )
                1 -> OrdersTabContent(
                    orders = data.purchaseOrders,
                    query = searchQuery,
                    selectedStatus = orderFilter,
                    onSelectStatus = { orderFilter = it },
                    onAddNew = onOpenAddOrderPage,
                    onEdit = onOpenEditOrderPage,
                    onDelete = onDeleteOrder
                )
                2 -> DefectsTabContent(
                    defects = data.defects,
                    query = searchQuery,
                    selectedStatus = defectFilter,
                    onSelectStatus = { defectFilter = it },
                    onEdit = { def ->
                        isNewDefect = false
                        editingDefect = def
                    },
                    onDelete = onDeleteDefect
                )
            }
        }
    }

    val eqToEdit = editingEquipment
    if (eqToEdit != null) {
        EquipmentEditDialog(
            equipment = eqToEdit,
            isNew = isNewEquipment,
            onDismiss = {
                editingEquipment = null
                onClearExternalEdit()
            },
            onSave = { updated ->
                onSaveEquipment(updated, isNewEquipment)
                editingEquipment = null
                onClearExternalEdit()
            }
        )
    }

    val defectToEdit = editingDefect
    if (defectToEdit != null) {
        DefectEditDialog(
            defect = defectToEdit,
            isNew = isNewDefect,
            onDismiss = { editingDefect = null },
            onSave = { updated ->
                onSaveDefect(updated, isNewDefect)
                editingDefect = null
            }
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun EquipmentTabContent(
    equipments: List<Equipment>,
    query: String,
    selectedStatus: EquipmentStatus?,
    onSelectStatus: (EquipmentStatus?) -> Unit,
    onEdit: (Equipment) -> Unit
) {
    val filtered = remember(equipments, query, selectedStatus) {
        equipments.filter { eq ->
            val matchStatus = selectedStatus == null || eq.statusEnum == selectedStatus
            val q = query.trim().lowercase()
            val matchQuery = q.isEmpty() ||
                eq.code.lowercase().contains(q) ||
                eq.name.lowercase().contains(q) ||
                eq.defectText.lowercase().contains(q) ||
                eq.solutionText.lowercase().contains(q) ||
                eq.observationText.lowercase().contains(q)
            matchStatus && matchQuery
        }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        FlowRow(
            modifier = Modifier.padding(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            FilterChip(
                selected = selectedStatus == null,
                onClick = { onSelectStatus(null) },
                label = { Text("Tous (${equipments.size})") }
            )
            EquipmentStatus.entries.forEach { st ->
                FilterChip(
                    selected = selectedStatus == st,
                    onClick = { onSelectStatus(if (selectedStatus == st) null else st) },
                    label = { Text("${st.code} • ${st.labelFr}") }
                )
            }
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp, 8.dp, 16.dp, 88.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            items(filtered, key = { it.id }) { eq ->
                val (badgeBg, badgeTxt) = when (eq.statusEnum) {
                    EquipmentStatus.M -> NocibeGreenSoft to NocibeGreen
                    EquipmentStatus.A -> NocibeRedSoft to NocibeRed
                    EquipmentStatus.S -> NocibeAmberSoft to NocibeAmber
                }
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onEdit(eq) }
                        .testTag("equipment_card_${eq.id}"),
                    shape = RoundedCornerShape(14.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
                ) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        verticalAlignment = Alignment.Top,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .size(38.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(badgeBg),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                text = eq.statusEnum.code,
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold,
                                color = badgeTxt
                            )
                        }

                        Column(modifier = Modifier.weight(1f)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = "#${eq.orderNumber} ${eq.name}",
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.weight(1f),
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                if (eq.hasHourCounter) {
                                    Text(
                                        text = MaintenanceScheduleEngine.formatHours(eq.currentHours),
                                        style = MaterialTheme.typography.labelMedium,
                                        fontFamily = MonoFontFamily,
                                        color = MaterialTheme.colorScheme.primary
                                    )
                                }
                            }

                            if (eq.defectText.isNotBlank() && !eq.defectText.equals("RAS", ignoreCase = true)) {
                                Text(
                                    text = "Défaut : ${eq.defectText}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = NocibeRed
                                )
                            }
                            if (eq.solutionText.isNotBlank()) {
                                Text(
                                    text = "Solution : ${eq.solutionText}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.primary
                                )
                            }
                            if (eq.observationText.isNotBlank()) {
                                Text(
                                    text = eq.observationText,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }

                        Icon(
                            imageVector = Icons.Default.Edit,
                            contentDescription = stringResource(R.string.cd_edit_item),
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(18.dp)
                        )
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun OrdersTabContent(
    orders: List<PurchaseOrder>,
    query: String,
    selectedStatus: OrderStatus?,
    onSelectStatus: (OrderStatus?) -> Unit,
    onAddNew: () -> Unit,
    onEdit: (PurchaseOrder) -> Unit,
    onDelete: (String) -> Unit
) {
    val filtered = remember(orders, query, selectedStatus) {
        orders.filter { po ->
            val matchStatus = selectedStatus == null || po.statusEnum == selectedStatus
            val q = query.trim().lowercase()
            val matchQuery = q.isEmpty() ||
                po.daNumber.lowercase().contains(q) ||
                po.lcNumber.lowercase().contains(q) ||
                po.designation.lowercase().contains(q) ||
                po.linkedEquipment.lowercase().contains(q)
            matchStatus && matchQuery
        }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        Button(
            onClick = onAddNew,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 4.dp)
                .height(44.dp)
                .testTag("orders_tab_new_da_button"),
            shape = RoundedCornerShape(12.dp)
        ) {
            Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(modifier = Modifier.width(6.dp))
            Text("Ajouter une nouvelle DA", fontWeight = FontWeight.SemiBold)
        }

        FlowRow(
            modifier = Modifier.padding(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            FilterChip(
                selected = selectedStatus == null,
                onClick = { onSelectStatus(null) },
                label = { Text("Toutes") }
            )
            OrderStatus.entries.forEach { st ->
                FilterChip(
                    selected = selectedStatus == st,
                    onClick = { onSelectStatus(if (selectedStatus == st) null else st) },
                    label = { Text(st.labelFr) }
                )
            }
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp, 8.dp, 16.dp, 88.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            items(filtered, key = { it.id }) { po ->
                val (bg, fg) = when (po.statusEnum) {
                    OrderStatus.LIVRE -> NocibeGreenSoft to NocibeGreen
                    OrderStatus.PARTIEL -> NocibeAmberSoft to NocibeAmber
                    OrderStatus.CONFIRME -> MaterialTheme.colorScheme.primaryContainer to MaterialTheme.colorScheme.primary
                    OrderStatus.ANNULE -> NocibeRedSoft to NocibeRed
                    OrderStatus.EN_ATTENTE -> MaterialTheme.colorScheme.surfaceVariant to MaterialTheme.colorScheme.onSurfaceVariant
                }
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onEdit(po) },
                    shape = RoundedCornerShape(14.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = "DA ${po.daNumber.ifBlank { "n/d" }}  •  ${po.lcNumber.ifBlank { "LC n/d" }}",
                                style = MaterialTheme.typography.labelMedium,
                                fontFamily = MonoFontFamily,
                                color = MaterialTheme.colorScheme.primary
                            )
                            Surface(color = bg, shape = RoundedCornerShape(8.dp)) {
                                Text(
                                    text = po.statusEnum.labelFr,
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = fg,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                                )
                            }
                        }
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(
                            text = "${po.orderNumber}. ${po.designation}",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.SemiBold
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = buildString {
                                    if (po.linkedEquipment.isNotBlank()) append("Cible : ${po.linkedEquipment}")
                                    if (po.observation.isNotBlank() && !po.observation.equals("n/d", true)) {
                                        if (isNotEmpty()) append(" • ")
                                        append(po.observation)
                                    }
                                }.ifBlank { "Aucune observation" },
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.weight(1f)
                            )
                            IconButton(onClick = { onDelete(po.id) }) {
                                Icon(
                                    Icons.Default.Delete,
                                    contentDescription = stringResource(R.string.cd_delete_item),
                                    tint = MaterialTheme.colorScheme.error,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DefectsTabContent(
    defects: List<DefectRecord>,
    query: String,
    selectedStatus: DefectStatus?,
    onSelectStatus: (DefectStatus?) -> Unit,
    onEdit: (DefectRecord) -> Unit,
    onDelete: (String) -> Unit
) {
    val filtered = remember(defects, query, selectedStatus) {
        defects.filter { def ->
            val matchStatus = selectedStatus == null || def.statusEnum == selectedStatus
            val q = query.trim().lowercase()
            val matchQuery = q.isEmpty() ||
                def.equipmentName.lowercase().contains(q) ||
                def.description.lowercase().contains(q) ||
                def.service.lowercase().contains(q)
            matchStatus && matchQuery
        }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        FlowRow(
            modifier = Modifier.padding(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            FilterChip(
                selected = selectedStatus == null,
                onClick = { onSelectStatus(null) },
                label = { Text("Tous") }
            )
            DefectStatus.entries.forEach { st ->
                FilterChip(
                    selected = selectedStatus == st,
                    onClick = { onSelectStatus(if (selectedStatus == st) null else st) },
                    label = { Text(st.labelFr) }
                )
            }
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp, 8.dp, 16.dp, 88.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            items(filtered, key = { it.id }) { def ->
                val (bg, fg) = when (def.statusEnum) {
                    DefectStatus.OUVERT -> NocibeRedSoft to NocibeRed
                    DefectStatus.EN_COURS -> NocibeAmberSoft to NocibeAmber
                    DefectStatus.RESOLU -> NocibeGreenSoft to NocibeGreen
                }
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onEdit(def) },
                    shape = RoundedCornerShape(14.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = "#${def.orderNumber} ${def.equipmentName}",
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.primary
                            )
                            Surface(color = bg, shape = RoundedCornerShape(8.dp)) {
                                Text(
                                    text = def.statusEnum.labelFr,
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = fg,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                                )
                            }
                        }
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(
                            text = def.description,
                            style = MaterialTheme.typography.bodyMedium
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = buildString {
                                    append(def.service)
                                    if (def.observation.isNotBlank()) append(" • ${def.observation}")
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.weight(1f)
                            )
                            IconButton(onClick = { onDelete(def.id) }) {
                                Icon(
                                    Icons.Default.Delete,
                                    contentDescription = stringResource(R.string.cd_delete_item),
                                    tint = MaterialTheme.colorScheme.error,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun EquipmentEditDialog(
    equipment: Equipment,
    isNew: Boolean,
    onDismiss: () -> Unit,
    onSave: (Equipment) -> Unit
) {
    var code by remember(equipment) { mutableStateOf(equipment.code) }
    var name by remember(equipment) { mutableStateOf(equipment.name) }
    var category by remember(equipment) { mutableStateOf(equipment.categoryEnum) }
    var status by remember(equipment) { mutableStateOf(equipment.statusEnum) }
    var hoursText by remember(equipment) { mutableStateOf(equipment.currentHours.toString()) }
    var hasCounter by remember(equipment) { mutableStateOf(equipment.hasHourCounter) }
    var fixedCounter by remember(equipment) { mutableStateOf(equipment.fixedCounter) }
    var includeInPlanning by remember(equipment) { mutableStateOf(equipment.includeInPlanning) }
    var minorText by remember(equipment) { mutableStateOf(equipment.minorIntervalHours.roundToInt().toString()) }
    var interText by remember(equipment) { mutableStateOf(equipment.intermediateIntervalHours.roundToInt().toString()) }
    var majorText by remember(equipment) { mutableStateOf(equipment.majorIntervalHours.roundToInt().toString()) }
    var monthlyAvgText by remember(equipment) { mutableStateOf(equipment.monthlyAvgHours.roundToInt().toString()) }
    var defect by remember(equipment) { mutableStateOf(equipment.defectText) }
    var solution by remember(equipment) { mutableStateOf(equipment.solutionText) }
    var observation by remember(equipment) { mutableStateOf(equipment.observationText) }
    var revisionEnd by remember(equipment) { mutableStateOf(equipment.revisionEndMonth) }
    var linkedRef by remember(equipment) { mutableStateOf(equipment.linkedOrderRef) }

    val isAuxCandidate = hasCounter && (category == EquipmentCategory.AUXILIARY || category == EquipmentCategory.COMPRESSOR)

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (isNew) "Nouvel équipement" else "Fiche ${equipment.code}") },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedTextField(
                    value = code,
                    onValueChange = { code = it },
                    label = { Text("Code (ex. GTG 1)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Désignation") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )

                Text("État :", style = MaterialTheme.typography.labelLarge)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    EquipmentStatus.entries.forEach { st ->
                        FilterChip(
                            selected = status == st,
                            onClick = { status = st },
                            label = { Text("${st.code} (${st.labelFr})") }
                        )
                    }
                }

                if (isNew) {
                    Text("Famille :", style = MaterialTheme.typography.labelLarge)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        EquipmentCategory.entries.forEach { cat ->
                            FilterChip(
                                selected = category == cat,
                                onClick = { category = cat },
                                label = { Text(cat.labelFr) }
                            )
                        }
                    }
                }

                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(checked = hasCounter, onCheckedChange = { hasCounter = it })
                    Text("Compteur horaire suivi", style = MaterialTheme.typography.bodySmall)
                }

                if (hasCounter) {
                    OutlinedTextField(
                        value = hoursText,
                        onValueChange = { hoursText = it },
                        label = { Text("Heures de marche") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(checked = fixedCounter, onCheckedChange = { fixedCounter = it })
                        Text("Compteur fixe (bloqué)", style = MaterialTheme.typography.bodySmall)
                    }
                }

                if (isAuxCandidate) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(checked = includeInPlanning, onCheckedChange = { includeInPlanning = it })
                        Text("Inclure dans le planning prévisionnel", style = MaterialTheme.typography.bodySmall)
                    }
                    if (includeInPlanning) {
                        Text("Paliers d'entretien (heures) :", style = MaterialTheme.typography.labelMedium)
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            OutlinedTextField(
                                value = minorText,
                                onValueChange = { minorText = it.filter(Char::isDigit) },
                                label = { Text("Min.") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                modifier = Modifier.weight(1f)
                            )
                            OutlinedTextField(
                                value = interText,
                                onValueChange = { interText = it.filter(Char::isDigit) },
                                label = { Text("Int.") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                modifier = Modifier.weight(1f)
                            )
                            OutlinedTextField(
                                value = majorText,
                                onValueChange = { majorText = it.filter(Char::isDigit) },
                                label = { Text("Maj.") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                modifier = Modifier.weight(1f)
                            )
                        }
                        OutlinedTextField(
                            value = monthlyAvgText,
                            onValueChange = { monthlyAvgText = it.filter(Char::isDigit) },
                            label = { Text("Cadence moyenne (h / mois)") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }

                OutlinedTextField(
                    value = defect,
                    onValueChange = { defect = it },
                    label = { Text("Défaut (ou RAS)") },
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = solution,
                    onValueChange = { solution = it },
                    label = { Text("Solution / Action") },
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = observation,
                    onValueChange = { observation = it },
                    label = { Text("Observation") },
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = revisionEnd,
                    onValueChange = { revisionEnd = it },
                    label = { Text("Fin révision prévue (AAAA-MM, optionnel)") },
                    placeholder = { Text("ex. 2027-01") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = linkedRef,
                    onValueChange = { linkedRef = it },
                    label = { Text("Réf. DA / LC associée") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val parsedHours = hoursText.replace(" ", "").replace(",", ".").toDoubleOrNull() ?: equipment.currentHours
                    val parsedMinor = (minorText.toDoubleOrNull() ?: equipment.minorIntervalHours).coerceIn(100.0, 50_000.0)
                    val parsedInter = (interText.toDoubleOrNull() ?: equipment.intermediateIntervalHours).coerceIn(parsedMinor, 100_000.0)
                    val parsedMajor = (majorText.toDoubleOrNull() ?: equipment.majorIntervalHours).coerceIn(parsedInter, 200_000.0)
                    val parsedMonthly = (monthlyAvgText.toDoubleOrNull() ?: equipment.monthlyAvgHours).coerceIn(0.0, 1000.0)
                    onSave(
                        equipment.copy(
                            code = code.trim(),
                            name = name.trim(),
                            category = category.name,
                            status = status.name,
                            previousHours = if (parsedHours != equipment.currentHours) equipment.currentHours else equipment.previousHours,
                            currentHours = parsedHours,
                            hasHourCounter = hasCounter,
                            fixedCounter = fixedCounter,
                            monthlyAvgHours = parsedMonthly,
                            includeInPlanning = if (isAuxCandidate) includeInPlanning else equipment.includeInPlanning,
                            minorIntervalHours = parsedMinor,
                            intermediateIntervalHours = parsedInter,
                            majorIntervalHours = parsedMajor,
                            defectText = defect.trim().ifEmpty { "RAS" },
                            solutionText = solution.trim(),
                            observationText = observation.trim(),
                            revisionEndMonth = revisionEnd.trim(),
                            linkedOrderRef = linkedRef.trim()
                        )
                    )
                },
                enabled = code.isNotBlank() && name.isNotBlank()
            ) {
                Text(stringResource(R.string.action_save))
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_cancel)) }
        }
    )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DefectEditDialog(
    defect: DefectRecord,
    isNew: Boolean,
    onDismiss: () -> Unit,
    onSave: (DefectRecord) -> Unit
) {
    var equipmentName by remember(defect) { mutableStateOf(defect.equipmentName) }
    var description by remember(defect) { mutableStateOf(defect.description) }
    var service by remember(defect) { mutableStateOf(defect.service) }
    var observation by remember(defect) { mutableStateOf(defect.observation) }
    var status by remember(defect) { mutableStateOf(defect.statusEnum) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (isNew) "Signaler un défaut" else "Défaut #${defect.orderNumber}") },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedTextField(
                    value = equipmentName,
                    onValueChange = { equipmentName = it },
                    label = { Text("Équipement (ex. GTG 3, GE 1 Base vie)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = description,
                    onValueChange = { description = it },
                    label = { Text("Description du défaut") },
                    minLines = 2,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = service,
                    onValueChange = { service = it },
                    label = { Text("Service concerné") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Text("Statut :", style = MaterialTheme.typography.labelLarge)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    DefectStatus.entries.forEach { st ->
                        FilterChip(
                            selected = status == st,
                            onClick = { status = st },
                            label = { Text(st.labelFr) }
                        )
                    }
                }
                OutlinedTextField(
                    value = observation,
                    onValueChange = { observation = it },
                    label = { Text("Observation") },
                    modifier = Modifier.fillMaxWidth()
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    onSave(
                        defect.copy(
                            equipmentName = equipmentName.trim(),
                            description = description.trim(),
                            service = service.trim().ifEmpty { "Service Mécanique" },
                            observation = observation.trim(),
                            status = status.name
                        )
                    )
                },
                enabled = equipmentName.isNotBlank() && description.isNotBlank()
            ) {
                Text(stringResource(R.string.action_save))
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_cancel)) }
        }
    )
}
