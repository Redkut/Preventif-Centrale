package com.example.ui.viewmodel

import android.content.Context
import android.graphics.Bitmap
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.DefectRecord
import com.example.data.Equipment
import com.example.data.GanttCellType
import com.example.data.HourReading
import com.example.data.MaintenanceOverride
import com.example.data.NocibeRepository
import com.example.data.NocibeSeedData
import com.example.data.PdfExportOptions
import com.example.data.PlantProfile
import com.example.data.PurchaseOrder
import com.example.data.UiState
import com.example.domain.EquipmentMilestone
import com.example.domain.GeneratedPdfResult
import com.example.domain.MaintenanceScheduleEngine
import com.example.domain.NocibePdfGenerator
import com.example.domain.PlanningMatrix
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class NocibeDashboardData(
    val profile: PlantProfile,
    val equipments: List<Equipment>,
    val readings: List<HourReading>,
    val overrides: List<MaintenanceOverride>,
    val purchaseOrders: List<PurchaseOrder>,
    val defects: List<DefectRecord>,
    val milestones: List<EquipmentMilestone>,
    val planningMatrix: PlanningMatrix
)

data class PdfGenerationState(
    val isGenerating: Boolean = false,
    val result: GeneratedPdfResult? = null,
    val previewPages: List<Bitmap> = emptyList(),
    val error: String? = null
)

class NocibeViewModel(
    private val repository: NocibeRepository
) : ViewModel() {

    private val _bannerMessage = MutableStateFlow<String?>(null)
    val bannerMessage: StateFlow<String?> = _bannerMessage.asStateFlow()

    private val _isSaving = MutableStateFlow(false)
    val isSaving: StateFlow<Boolean> = _isSaving.asStateFlow()

    private val _pdfState = MutableStateFlow(PdfGenerationState())
    val pdfState: StateFlow<PdfGenerationState> = _pdfState.asStateFlow()

    private val _pdfOptions = MutableStateFlow(PdfExportOptions())
    val pdfOptions: StateFlow<PdfExportOptions> = _pdfOptions.asStateFlow()

    init {
        retrySeed()
    }

    fun retrySeed() {
        viewModelScope.launch {
            val seedResult = repository.ensureSeeded()
            seedResult.onFailure { err ->
                _bannerMessage.value = "Initialisation des données : ${err.localizedMessage ?: "erreur locale"}"
            }
        }
    }

    val uiState: StateFlow<UiState<NocibeDashboardData>> = combine(
        repository.observePlantProfile(),
        repository.observeEquipments(),
        repository.observeHourReadings(),
        repository.observeMaintenanceOverrides(),
        repository.observePurchaseOrders(),
        repository.observeDefects()
    ) { values ->
        @Suppress("UNCHECKED_CAST")
        val rawProfile = values[0] as PlantProfile?
        @Suppress("UNCHECKED_CAST")
        val equipments = values[1] as List<Equipment>
        @Suppress("UNCHECKED_CAST")
        val readings = values[2] as List<HourReading>
        @Suppress("UNCHECKED_CAST")
        val overrides = values[3] as List<MaintenanceOverride>
        @Suppress("UNCHECKED_CAST")
        val orders = values[4] as List<PurchaseOrder>
        @Suppress("UNCHECKED_CAST")
        val defects = values[5] as List<DefectRecord>

        if (rawProfile == null && equipments.isEmpty()) {
            return@combine UiState.Loading
        }

        val profile = rawProfile ?: NocibeSeedData.defaultProfile(NocibeRepository.LOCAL_USER_ID)

        val milestones = MaintenanceScheduleEngine.computeMilestones(
            equipments = equipments,
            readingDate = profile.lastReadingDate
        )
        val matrix = MaintenanceScheduleEngine.buildPlanningMatrix(
            equipments = equipments,
            overrides = overrides,
            readingDate = profile.lastReadingDate,
            startYear = profile.planningStartYear,
            endYear = profile.planningEndYear
        )

        val curOpts = _pdfOptions.value
        if (curOpts.reportDate == NocibeSeedData.DEFAULT_READING_DATE &&
            profile.lastReadingDate != NocibeSeedData.DEFAULT_READING_DATE
        ) {
            _pdfOptions.value = curOpts.copy(
                reportDate = profile.lastReadingDate,
                startYear = profile.planningStartYear,
                endYear = profile.planningEndYear
            )
        }

        UiState.Success(
            NocibeDashboardData(
                profile = profile,
                equipments = equipments,
                readings = readings,
                overrides = overrides,
                purchaseOrders = orders,
                defects = defects,
                milestones = milestones,
                planningMatrix = matrix
            )
        ) as UiState<NocibeDashboardData>
    }
        .catch { error ->
            if (error is CancellationException) throw error
            emit(UiState.Error(error.localizedMessage ?: "Erreur lors du chargement des données NOCIBE."))
        }
        .stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(5000L),
            initialValue = UiState.Loading
        )

    fun clearBanner() {
        _bannerMessage.value = null
    }

    fun updatePdfOptions(transform: (PdfExportOptions) -> PdfExportOptions) {
        _pdfOptions.value = transform(_pdfOptions.value)
    }

    fun submitWeeklyReading(
        readingDate: String,
        note: String,
        updatedMap: Map<String, Pair<Double, String>>,
        allEquipments: List<Equipment>,
        onSuccess: () -> Unit = {}
    ) {
        viewModelScope.launch {
            _isSaving.value = true
            val changed = mutableListOf<Equipment>()
            val afterAll = allEquipments.map { eq ->
                val entry = updatedMap[eq.id]
                if (entry != null) {
                    val (newHours, newObs) = entry
                    val updatedEq = eq.copy(
                        previousHours = eq.currentHours,
                        currentHours = newHours,
                        observationText = newObs
                    )
                    if (newHours != eq.currentHours || newObs != eq.observationText) {
                        changed += updatedEq
                    }
                    updatedEq
                } else {
                    eq
                }
            }

            val result = repository.submitWeeklyHoursUpdate(
                readingDate = readingDate,
                note = note,
                updatedEquipments = changed,
                allEquipmentsAfterUpdate = afterAll
            )
            _isSaving.value = false
            result.onSuccess {
                _pdfOptions.value = _pdfOptions.value.copy(reportDate = readingDate.trim())
                _bannerMessage.value = "Relevé du $readingDate enregistré — planning et paliers recalculés automatiquement."
                onSuccess()
            }.onFailure { err ->
                _bannerMessage.value = "Erreur enregistrement : ${err.localizedMessage ?: "opération refusée"}"
            }
        }
    }

    fun saveEquipment(equipment: Equipment, isNew: Boolean, onDone: () -> Unit = {}) {
        viewModelScope.launch {
            _isSaving.value = true
            val result = repository.saveEquipment(equipment, isNew)
            _isSaving.value = false
            result.onSuccess {
                _bannerMessage.value = "${equipment.code} mis à jour avec succès."
                onDone()
            }.onFailure { err ->
                _bannerMessage.value = "Erreur : ${err.localizedMessage ?: "impossible d'enregistrer"}"
            }
        }
    }

    fun saveAuxiliaryPlanningConfig(updatedAuxiliaries: List<Equipment>, onDone: () -> Unit = {}) {
        viewModelScope.launch {
            _isSaving.value = true
            val result = repository.saveEquipmentsBatch(updatedAuxiliaries)
            _isSaving.value = false
            result.onSuccess {
                val activeCount = updatedAuxiliaries.count { it.includeInPlanning }
                _bannerMessage.value = "Planning auxiliaires mis à jour ($activeCount/${updatedAuxiliaries.size} actifs)."
                onDone()
            }.onFailure { err ->
                _bannerMessage.value = "Erreur auxiliaires : ${err.localizedMessage ?: "échec"}"
            }
        }
    }

    fun saveGanttOverride(
        equipmentKey: String,
        year: Int,
        month: Int,
        label: String,
        cellType: GanttCellType,
        note: String,
        existsAlready: Boolean,
        onDone: () -> Unit = {}
    ) {
        viewModelScope.launch {
            _isSaving.value = true
            val result = repository.saveMaintenanceOverride(
                equipmentKey = equipmentKey,
                year = year,
                month = month,
                label = label,
                cellType = cellType,
                note = note,
                existsAlready = existsAlready
            )
            _isSaving.value = false
            result.onSuccess {
                _bannerMessage.value = "Case planning mise à jour."
                onDone()
            }.onFailure { err ->
                _bannerMessage.value = "Erreur planning : ${err.localizedMessage ?: "échec"}"
            }
        }
    }

    fun resetGanttOverride(overrideId: String, onDone: () -> Unit = {}) {
        viewModelScope.launch {
            _isSaving.value = true
            val result = repository.deleteMaintenanceOverride(overrideId)
            _isSaving.value = false
            result.onSuccess {
                _bannerMessage.value = "Calcul automatique rétabli pour cette case."
                onDone()
            }.onFailure { err ->
                _bannerMessage.value = "Erreur : ${err.localizedMessage ?: "échec"}"
            }
        }
    }

    fun savePurchaseOrder(order: PurchaseOrder, isNew: Boolean, onDone: () -> Unit = {}) {
        viewModelScope.launch {
            _isSaving.value = true
            val result = repository.savePurchaseOrder(order, isNew)
            _isSaving.value = false
            result.onSuccess {
                _bannerMessage.value = if (isNew) "Commande ajoutée." else "Commande mise à jour."
                onDone()
            }.onFailure { err ->
                _bannerMessage.value = "Erreur commande : ${err.localizedMessage ?: "échec"}"
            }
        }
    }

    fun deletePurchaseOrder(orderId: String) {
        viewModelScope.launch {
            val result = repository.deletePurchaseOrder(orderId)
            result.onSuccess {
                _bannerMessage.value = "Commande supprimée."
            }.onFailure { err ->
                _bannerMessage.value = "Erreur suppression : ${err.localizedMessage ?: "échec"}"
            }
        }
    }

    fun saveDefect(defect: DefectRecord, isNew: Boolean, onDone: () -> Unit = {}) {
        viewModelScope.launch {
            _isSaving.value = true
            val result = repository.saveDefect(defect, isNew)
            _isSaving.value = false
            result.onSuccess {
                _bannerMessage.value = if (isNew) "Défaut enregistré." else "Défaut mis à jour."
                onDone()
            }.onFailure { err ->
                _bannerMessage.value = "Erreur défaut : ${err.localizedMessage ?: "échec"}"
            }
        }
    }

    fun deleteDefect(defectId: String) {
        viewModelScope.launch {
            val result = repository.deleteDefect(defectId)
            result.onSuccess {
                _bannerMessage.value = "Défaut supprimé."
            }.onFailure { err ->
                _bannerMessage.value = "Erreur suppression : ${err.localizedMessage ?: "échec"}"
            }
        }
    }

    fun updatePlantProfile(
        plantName: String,
        lastReadingDate: String,
        planningStartYear: Int,
        planningEndYear: Int,
        signatories: List<String>,
        diffusionList: List<String>,
        onDone: () -> Unit = {}
    ) {
        viewModelScope.launch {
            _isSaving.value = true
            val result = repository.updatePlantProfile(
                plantName = plantName,
                lastReadingDate = lastReadingDate,
                planningStartYear = planningStartYear,
                planningEndYear = planningEndYear,
                signatories = signatories,
                diffusionList = diffusionList
            )
            _isSaving.value = false
            result.onSuccess {
                _pdfOptions.value = _pdfOptions.value.copy(
                    reportDate = lastReadingDate,
                    startYear = planningStartYear,
                    endYear = planningEndYear
                )
                _bannerMessage.value = "Paramètres du rapport et horizon mis à jour."
                onDone()
            }.onFailure { err ->
                _bannerMessage.value = "Erreur paramètres : ${err.localizedMessage ?: "échec"}"
            }
        }
    }

    fun generatePdfReport(context: Context, data: NocibeDashboardData) {
        viewModelScope.launch {
            _pdfState.value = PdfGenerationState(isGenerating = true)
            val opts = _pdfOptions.value
            try {
                val customMatrix = MaintenanceScheduleEngine.buildPlanningMatrix(
                    equipments = data.equipments,
                    overrides = data.overrides,
                    readingDate = opts.reportDate,
                    startYear = opts.startYear,
                    endYear = opts.endYear
                )
                val generated = withContext(Dispatchers.IO) {
                    NocibePdfGenerator.generateFullReport(
                        context = context.applicationContext,
                        profile = data.profile,
                        equipments = data.equipments,
                        milestones = data.milestones,
                        planningMatrix = customMatrix,
                        purchaseOrders = data.purchaseOrders,
                        defects = data.defects,
                        options = opts
                    )
                }
                val bitmaps = withContext(Dispatchers.IO) {
                    NocibePdfGenerator.renderPreviewBitmaps(generated.file)
                }
                _pdfState.value = PdfGenerationState(
                    isGenerating = false,
                    result = generated,
                    previewPages = bitmaps,
                    error = null
                )
                _bannerMessage.value = "PDF généré (${generated.pageCount} pages) — prêt à partager ou enregistrer."
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _pdfState.value = PdfGenerationState(
                    isGenerating = false,
                    error = e.localizedMessage ?: "Erreur lors de la génération du PDF."
                )
            }
        }
    }
}
