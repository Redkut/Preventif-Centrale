package com.example.data

import android.content.Context
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import java.util.UUID

class NocibeRepository(private val dao: NocibeDao) {

    constructor(context: Context) : this(NocibeDatabase.getInstance(context).nocibeDao())

    companion object {
        const val LOCAL_USER_ID = "local"
        private const val PROFILE_ID = "main"
    }

    fun observePlantProfile(): Flow<PlantProfile?> = dao.observePlantProfile()

    fun observeEquipments(): Flow<List<Equipment>> = dao.observeEquipments()

    fun observeHourReadings(): Flow<List<HourReading>> = dao.observeHourReadings()

    fun observeMaintenanceOverrides(): Flow<List<MaintenanceOverride>> = dao.observeMaintenanceOverrides()

    fun observePurchaseOrders(): Flow<List<PurchaseOrder>> = dao.observePurchaseOrders()

    fun observeDefects(): Flow<List<DefectRecord>> = dao.observeDefects()

    suspend fun ensureSeeded(): Result<Unit> {
        return try {
            val existing = dao.getPlantProfileOnce()
            if (existing != null && existing.seeded) {
                return Result.success(Unit)
            }
            val now = System.currentTimeMillis()
            val profile = NocibeSeedData.defaultProfile(LOCAL_USER_ID).copy(
                id = PROFILE_ID,
                userId = LOCAL_USER_ID,
                seeded = true,
                createdAtMillis = now,
                updatedAtMillis = now
            )
            val equipments = NocibeSeedData.defaultEquipments(LOCAL_USER_ID).map {
                it.copy(userId = LOCAL_USER_ID, createdAtMillis = now, updatedAtMillis = now)
            }
            val initialReading = NocibeSeedData.defaultInitialReading(LOCAL_USER_ID).copy(
                userId = LOCAL_USER_ID,
                createdAtMillis = now,
                updatedAtMillis = now
            )
            val overrides = NocibeSeedData.defaultOverrides(LOCAL_USER_ID).map {
                it.copy(userId = LOCAL_USER_ID, createdAtMillis = now, updatedAtMillis = now)
            }
            val orders = NocibeSeedData.defaultPurchaseOrders(LOCAL_USER_ID).map {
                it.copy(userId = LOCAL_USER_ID, createdAtMillis = now, updatedAtMillis = now)
            }
            val defects = NocibeSeedData.defaultDefects(LOCAL_USER_ID).map {
                it.copy(userId = LOCAL_USER_ID, createdAtMillis = now, updatedAtMillis = now)
            }

            dao.seedDatabase(
                profile = profile,
                equipments = equipments,
                initialReading = initialReading,
                overrides = overrides,
                orders = orders,
                defects = defects
            )
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun submitWeeklyHoursUpdate(
        readingDate: String,
        note: String,
        updatedEquipments: List<Equipment>,
        allEquipmentsAfterUpdate: List<Equipment>
    ): Result<Unit> {
        return try {
            val cleanDate = readingDate.trim().take(30)
            require(cleanDate.isNotEmpty()) { "La date du relevé est requise." }
            val now = System.currentTimeMillis()

            val sanitizedEquipments = updatedEquipments.map { eq ->
                require(eq.id.isNotBlank()) { "ID équipement manquant." }
                eq.copy(
                    userId = LOCAL_USER_ID,
                    currentHours = eq.currentHours.coerceIn(0.0, 10_000_000.0),
                    previousHours = eq.previousHours.coerceIn(0.0, 10_000_000.0),
                    status = eq.statusEnum.name,
                    observationText = eq.observationText.take(400),
                    updatedAtMillis = now
                )
            }

            val totalGtg = allEquipmentsAfterUpdate
                .filter { it.categoryEnum == EquipmentCategory.GTG }
                .sumOf { it.currentHours }
            val totalSdmo = allEquipmentsAfterUpdate
                .filter { it.categoryEnum == EquipmentCategory.SDMO }
                .sumOf { it.currentHours }

            val reading = HourReading(
                id = "reading_$now",
                userId = LOCAL_USER_ID,
                readingDate = cleanDate,
                note = note.trim().take(300),
                updatedCount = sanitizedEquipments.size.coerceIn(0, 200),
                totalGtgHours = totalGtg.coerceIn(0.0, 100_000_000.0),
                totalSdmoHours = totalSdmo.coerceIn(0.0, 100_000_000.0),
                createdAtMillis = now,
                updatedAtMillis = now
            )

            dao.applyWeeklyReading(
                updatedEquipments = sanitizedEquipments,
                reading = reading,
                readingDate = cleanDate,
                updatedAtMillis = now
            )
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun saveEquipment(equipment: Equipment, isNew: Boolean): Result<Unit> {
        return try {
            require(equipment.code.trim().isNotEmpty()) { "Le code équipement est obligatoire." }
            require(equipment.name.trim().isNotEmpty()) { "Le nom de l'équipement est obligatoire." }
            val now = System.currentTimeMillis()
            val docId = if (isNew || equipment.id.isBlank()) {
                "eq_${UUID.randomUUID().toString().replace("-", "").take(12)}"
            } else {
                equipment.id
            }
            val minor = equipment.minorIntervalHours.coerceIn(100.0, 50_000.0)
            val inter = equipment.intermediateIntervalHours.coerceIn(minor, 100_000.0)
            val major = equipment.majorIntervalHours.coerceIn(inter, 200_000.0)
            val sanitized = equipment.copy(
                id = docId,
                userId = LOCAL_USER_ID,
                orderNumber = equipment.orderNumber.coerceIn(1, 500),
                code = equipment.code.trim().take(40),
                name = equipment.name.trim().take(120),
                category = equipment.categoryEnum.name,
                status = equipment.statusEnum.name,
                currentHours = equipment.currentHours.coerceIn(0.0, 10_000_000.0),
                previousHours = equipment.previousHours.coerceIn(0.0, 10_000_000.0),
                monthlyAvgHours = equipment.monthlyAvgHours.coerceIn(0.0, 1000.0),
                lastMajorHours = equipment.lastMajorHours.coerceIn(0.0, 10_000_000.0),
                defectText = equipment.defectText.trim().take(400),
                solutionText = equipment.solutionText.trim().take(400),
                observationText = equipment.observationText.trim().take(400),
                revisionEndMonth = equipment.revisionEndMonth.trim().take(20),
                linkedOrderRef = equipment.linkedOrderRef.trim().take(80),
                includeInPlanning = equipment.includeInPlanning,
                minorIntervalHours = minor,
                intermediateIntervalHours = inter,
                majorIntervalHours = major,
                createdAtMillis = if (isNew) now else equipment.createdAtMillis,
                updatedAtMillis = now
            )
            dao.upsertEquipment(sanitized)
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun saveEquipmentsBatch(equipments: List<Equipment>): Result<Unit> {
        return try {
            val now = System.currentTimeMillis()
            val sanitized = equipments.map { eq ->
                val minor = eq.minorIntervalHours.coerceIn(100.0, 50_000.0)
                val inter = eq.intermediateIntervalHours.coerceIn(minor, 100_000.0)
                val major = eq.majorIntervalHours.coerceIn(inter, 200_000.0)
                eq.copy(
                    userId = LOCAL_USER_ID,
                    monthlyAvgHours = eq.monthlyAvgHours.coerceIn(0.0, 1000.0),
                    includeInPlanning = eq.includeInPlanning,
                    minorIntervalHours = minor,
                    intermediateIntervalHours = inter,
                    majorIntervalHours = major,
                    updatedAtMillis = now
                )
            }
            if (sanitized.isNotEmpty()) {
                dao.upsertEquipments(sanitized)
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun saveMaintenanceOverride(
        equipmentKey: String,
        year: Int,
        month: Int,
        label: String,
        cellType: GanttCellType,
        note: String,
        @Suppress("UNUSED_PARAMETER") existsAlready: Boolean
    ): Result<Unit> {
        return try {
            val now = System.currentTimeMillis()
            val docId = "${equipmentKey.replace(Regex("[^a-zA-Z0-9_]"), "_")}_${year}_${month}"
            val safeLabel = label.trim().ifEmpty { cellType.labelFr }.take(60)
            val safeNote = note.trim().take(300)
            val override = MaintenanceOverride(
                id = docId,
                userId = LOCAL_USER_ID,
                equipmentKey = equipmentKey.trim().take(60),
                year = year.coerceIn(2024, 2045),
                month = month.coerceIn(1, 12),
                label = safeLabel,
                cellType = cellType.name,
                note = safeNote,
                createdAtMillis = now,
                updatedAtMillis = now
            )
            dao.upsertOverride(override)
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun deleteMaintenanceOverride(overrideId: String): Result<Unit> {
        return try {
            dao.deleteOverrideById(overrideId)
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun savePurchaseOrder(order: PurchaseOrder, isNew: Boolean): Result<Unit> {
        return try {
            require(order.designation.trim().isNotEmpty()) { "La désignation est obligatoire." }
            val now = System.currentTimeMillis()
            val docId = if (isNew || order.id.isBlank()) {
                "po_${UUID.randomUUID().toString().replace("-", "").take(12)}"
            } else {
                order.id
            }
            val sanitized = order.copy(
                id = docId,
                userId = LOCAL_USER_ID,
                orderNumber = order.orderNumber.coerceIn(1, 999),
                daNumber = order.daNumber.trim().take(60),
                lcNumber = order.lcNumber.trim().take(60),
                designation = order.designation.trim().take(250),
                status = order.statusEnum.name,
                observation = order.observation.trim().take(250),
                linkedEquipment = order.linkedEquipment.trim().take(80),
                createdAtMillis = if (isNew) now else order.createdAtMillis,
                updatedAtMillis = now
            )
            dao.upsertPurchaseOrder(sanitized)
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun deletePurchaseOrder(orderId: String): Result<Unit> {
        return try {
            dao.deletePurchaseOrderById(orderId)
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun saveDefect(defect: DefectRecord, isNew: Boolean): Result<Unit> {
        return try {
            require(defect.equipmentName.trim().isNotEmpty()) { "L'équipement concerné est obligatoire." }
            require(defect.description.trim().isNotEmpty()) { "La description du défaut est obligatoire." }
            val now = System.currentTimeMillis()
            val docId = if (isNew || defect.id.isBlank()) {
                "def_${UUID.randomUUID().toString().replace("-", "").take(12)}"
            } else {
                defect.id
            }
            val sanitized = defect.copy(
                id = docId,
                userId = LOCAL_USER_ID,
                orderNumber = defect.orderNumber.coerceIn(1, 999),
                equipmentName = defect.equipmentName.trim().take(100),
                description = defect.description.trim().take(500),
                service = defect.service.trim().ifEmpty { "Service Mécanique" }.take(100),
                observation = defect.observation.trim().take(300),
                status = defect.statusEnum.name,
                observedDate = defect.observedDate.trim().ifEmpty { NocibeSeedData.DEFAULT_READING_DATE }.take(30),
                createdAtMillis = if (isNew) now else defect.createdAtMillis,
                updatedAtMillis = now
            )
            dao.upsertDefect(sanitized)
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun deleteDefect(defectId: String): Result<Unit> {
        return try {
            dao.deleteDefectById(defectId)
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun updatePlantProfile(
        plantName: String,
        lastReadingDate: String,
        planningStartYear: Int,
        planningEndYear: Int,
        signatories: List<String>,
        diffusionList: List<String>
    ): Result<Unit> {
        return try {
            val now = System.currentTimeMillis()
            val safeStart = planningStartYear.coerceIn(2024, 2040)
            val safeEnd = planningEndYear.coerceIn(safeStart, 2045)
            val existing = dao.getPlantProfileOnce() ?: NocibeSeedData.defaultProfile(LOCAL_USER_ID)
            val updated = existing.copy(
                id = PROFILE_ID,
                userId = LOCAL_USER_ID,
                plantName = plantName.trim().ifEmpty { "CENTRALE ELECTRIQUE NOCIBE" }.take(120),
                lastReadingDate = lastReadingDate.trim().ifEmpty { NocibeSeedData.DEFAULT_READING_DATE }.take(30),
                planningStartYear = safeStart,
                planningEndYear = safeEnd,
                signatories = signatories.take(10),
                diffusionList = diffusionList.take(10),
                seeded = true,
                updatedAtMillis = now
            )
            dao.upsertPlantProfile(updated)
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Result.failure(e)
        }
    }
}
