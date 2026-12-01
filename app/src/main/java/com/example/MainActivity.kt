package com.example

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Build
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Dashboard
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.PictureAsPdf
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import com.example.data.Equipment
import com.example.data.NocibeRepository
import com.example.data.OrderStatus
import com.example.data.PurchaseOrder
import com.example.data.UiState
import com.example.ui.screens.AddPurchaseOrderScreen
import com.example.ui.screens.DashboardScreen
import com.example.ui.screens.EquipmentOrdersScreen
import com.example.ui.screens.PdfReportScreen
import com.example.ui.screens.PlanningScreen
import com.example.ui.screens.WeeklyReadingDialog
import com.example.ui.theme.NocibeTheme
import com.example.ui.viewmodel.NocibeViewModel

enum class AppDestination(
    val route: String,
    val labelRes: Int,
    val icon: ImageVector
) {
    DASHBOARD("dashboard", R.string.nav_dashboard, Icons.Default.Dashboard),
    PLANNING("planning", R.string.nav_planning, Icons.Default.CalendarMonth),
    EQUIPMENT("equipment", R.string.nav_equipment, Icons.Default.Build),
    PDF("pdf", R.string.nav_pdf, Icons.Default.PictureAsPdf)
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            NocibeTheme {
                NocibeMainShell()
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun NocibeMainShell() {
    val context = LocalContext.current

    val viewModel: NocibeViewModel = viewModel(
        factory = viewModelFactory {
            initializer {
                NocibeViewModel(
                    repository = NocibeRepository(context.applicationContext)
                )
            }
        }
    )

    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val bannerMessage by viewModel.bannerMessage.collectAsStateWithLifecycle()
    val isSaving by viewModel.isSaving.collectAsStateWithLifecycle()
    val pdfState by viewModel.pdfState.collectAsStateWithLifecycle()
    val pdfOptions by viewModel.pdfOptions.collectAsStateWithLifecycle()

    var currentDestination by remember { mutableStateOf(AppDestination.DASHBOARD) }
    var showWeeklyDialog by remember { mutableStateOf(false) }
    var equipmentToEditFromDashboard by remember { mutableStateOf<Equipment?>(null) }
    var daEditorTarget by remember { mutableStateOf<Pair<PurchaseOrder, Boolean>?>(null) }

    val snackbarHostState = remember { SnackbarHostState() }

    LaunchedEffect(bannerMessage) {
        val msg = bannerMessage
        if (msg != null) {
            snackbarHostState.showSnackbar(msg)
            viewModel.clearBanner()
        }
    }

    val activeDaEditor = daEditorTarget
    val currentSuccessData = (uiState as? UiState.Success)?.data
    if (activeDaEditor != null && currentSuccessData != null) {
        val (order, isNew) = activeDaEditor
        val nextNum = (currentSuccessData.purchaseOrders.maxOfOrNull { it.orderNumber } ?: 0) + 1
        AddPurchaseOrderScreen(
            initialOrder = order,
            isNew = isNew,
            isSaving = isSaving,
            nextOrderNumber = nextNum,
            snackbarHostState = snackbarHostState,
            onBack = { daEditorTarget = null },
            onSave = { savedOrder, newFlag, addAnother ->
                viewModel.savePurchaseOrder(savedOrder, newFlag) {
                    if (!addAnother) {
                        daEditorTarget = null
                    }
                }
            },
            onDelete = if (!isNew) {
                { orderId ->
                    viewModel.deletePurchaseOrder(orderId)
                    daEditorTarget = null
                }
            } else {
                null
            }
        )
        return
    }

    BackHandler(enabled = currentDestination != AppDestination.DASHBOARD) {
        currentDestination = AppDestination.DASHBOARD
    }

    BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
        val useRail = maxWidth >= 680.dp

        Scaffold(
            snackbarHost = { SnackbarHost(hostState = snackbarHostState) },
            topBar = {
                TopAppBar(
                    title = {
                        Column {
                            Text(
                                text = stringResource(R.string.app_name),
                                style = MaterialTheme.typography.titleLarge,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = stringResource(R.string.subtitle_local_mode),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    },
                    colors = TopAppBarDefaults.topAppBarColors(
                        containerColor = MaterialTheme.colorScheme.surface
                    )
                )
            },
            bottomBar = {
                if (!useRail) {
                    NavigationBar {
                        AppDestination.entries.forEach { dest ->
                            NavigationBarItem(
                                selected = currentDestination == dest,
                                onClick = { currentDestination = dest },
                                icon = { Icon(dest.icon, contentDescription = stringResource(dest.labelRes)) },
                                label = { Text(stringResource(dest.labelRes), maxLines = 1) },
                                modifier = Modifier.testTag("nav_${dest.route}")
                            )
                        }
                    }
                }
            }
        ) { innerPadding ->
            Row(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
            ) {
                if (useRail) {
                    NavigationRail {
                        Spacer(modifier = Modifier.height(8.dp))
                        AppDestination.entries.forEach { dest ->
                            NavigationRailItem(
                                selected = currentDestination == dest,
                                onClick = { currentDestination = dest },
                                icon = { Icon(dest.icon, contentDescription = stringResource(dest.labelRes)) },
                                label = { Text(stringResource(dest.labelRes), maxLines = 1) },
                                modifier = Modifier.testTag("nav_${dest.route}")
                            )
                        }
                    }
                }

                Box(modifier = Modifier.weight(1f).fillMaxSize()) {
                    when (val state = uiState) {
                        is UiState.Loading -> {
                            Column(
                                modifier = Modifier.fillMaxSize(),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.Center
                            ) {
                                CircularProgressIndicator()
                                Spacer(modifier = Modifier.height(12.dp))
                                Text(
                                    text = "Chargement des données NOCIBE…",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }

                        is UiState.Error -> {
                            Column(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .padding(24.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.Center
                            ) {
                                Icon(
                                    imageVector = Icons.Default.ErrorOutline,
                                    contentDescription = null,
                                    tint = MaterialTheme.colorScheme.error,
                                    modifier = Modifier.size(48.dp)
                                )
                                Spacer(modifier = Modifier.height(12.dp))
                                Text(
                                    text = state.message,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurface
                                )
                                Spacer(modifier = Modifier.height(16.dp))
                                Button(
                                    onClick = { viewModel.retrySeed() },
                                    modifier = Modifier.testTag("retry_seed_button")
                                ) {
                                    Text(stringResource(R.string.action_retry))
                                }
                            }
                        }

                        is UiState.Success -> {
                            val data = state.data
                            val openNewDa: () -> Unit = {
                                val nextNum = (data.purchaseOrders.maxOfOrNull { it.orderNumber } ?: 0) + 1
                                daEditorTarget = PurchaseOrder(
                                    orderNumber = nextNum,
                                    status = OrderStatus.EN_ATTENTE.name
                                ) to true
                            }
                            when (currentDestination) {
                                AppDestination.DASHBOARD -> DashboardScreen(
                                    data = data,
                                    onOpenWeeklyReading = { showWeeklyDialog = true },
                                    onOpenAddDaPage = openNewDa,
                                    onNavigateToPdf = { currentDestination = AppDestination.PDF },
                                    onNavigateToPlanning = { currentDestination = AppDestination.PLANNING },
                                    onEditEquipment = { eq ->
                                        equipmentToEditFromDashboard = eq
                                        currentDestination = AppDestination.EQUIPMENT
                                    }
                                )

                                AppDestination.PLANNING -> PlanningScreen(
                                    data = data,
                                    onChangeHorizon = { startY, endY ->
                                        viewModel.updatePlantProfile(
                                            plantName = data.profile.plantName,
                                            lastReadingDate = data.profile.lastReadingDate,
                                            planningStartYear = startY,
                                            planningEndYear = endY,
                                            signatories = data.profile.signatories,
                                            diffusionList = data.profile.diffusionList
                                        )
                                    },
                                    onSaveAuxiliaryConfig = { updatedAux ->
                                        viewModel.saveAuxiliaryPlanningConfig(updatedAux)
                                    },
                                    onSaveCellOverride = { eqKey, yr, mo, lbl, cellType, note, exists ->
                                        viewModel.saveGanttOverride(eqKey, yr, mo, lbl, cellType, note, exists)
                                    },
                                    onResetCellOverride = { id -> viewModel.resetGanttOverride(id) }
                                )

                                AppDestination.EQUIPMENT -> EquipmentOrdersScreen(
                                    data = data,
                                    externalEquipmentToEdit = equipmentToEditFromDashboard,
                                    onClearExternalEdit = { equipmentToEditFromDashboard = null },
                                    onSaveEquipment = { eq, isNew -> viewModel.saveEquipment(eq, isNew) },
                                    onOpenAddOrderPage = openNewDa,
                                    onOpenEditOrderPage = { po -> daEditorTarget = po to false },
                                    onDeleteOrder = { id -> viewModel.deletePurchaseOrder(id) },
                                    onSaveDefect = { def, isNew -> viewModel.saveDefect(def, isNew) },
                                    onDeleteDefect = { id -> viewModel.deleteDefect(id) }
                                )

                                AppDestination.PDF -> PdfReportScreen(
                                    data = data,
                                    options = pdfOptions,
                                    pdfState = pdfState,
                                    onUpdateOptions = { viewModel.updatePdfOptions(it) },
                                    onGeneratePdf = { viewModel.generatePdfReport(context, data) },
                                    onUpdateSignatories = { plant, date, startY, endY, sigs, diff ->
                                        viewModel.updatePlantProfile(plant, date, startY, endY, sigs, diff)
                                    }
                                )
                            }

                            if (showWeeklyDialog) {
                                WeeklyReadingDialog(
                                    currentReadingDate = data.profile.lastReadingDate,
                                    equipments = data.equipments,
                                    isSaving = isSaving,
                                    onDismiss = { showWeeklyDialog = false },
                                    onSubmit = { newDate, note, updates ->
                                        viewModel.submitWeeklyReading(
                                            readingDate = newDate,
                                            note = note,
                                            updatedMap = updates,
                                            allEquipments = data.equipments,
                                            onSuccess = { showWeeklyDialog = false }
                                        )
                                    }
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
