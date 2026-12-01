package com.example.data

import androidx.room.Entity
import androidx.room.PrimaryKey

sealed interface UiState<out T> {
    data object Loading : UiState<Nothing>
    data class Success<T>(val data: T) : UiState<T>
    data class Error(val message: String) : UiState<Nothing>
}

enum class EquipmentCategory(val labelFr: String) {
    GTG("Groupes GTG (Hyundai)"),
    SDMO("Groupes SDMO"),
    AUXILIARY("Auxiliaires"),
    COMPRESSOR("Compresseurs"),
    BOILER("Chaudières"),
    OTHER("Autres équipements");

    companion object {
        fun fromRaw(raw: String): EquipmentCategory =
            entries.firstOrNull { it.name == raw } ?: OTHER
    }
}

enum class EquipmentStatus(val code: String, val labelFr: String) {
    M("M", "En marche"),
    A("A", "Arrêté / Hors service"),
    S("S", "Surveillance");

    companion object {
        fun fromRaw(raw: String): EquipmentStatus =
            entries.firstOrNull { it.name == raw } ?: M
    }
}

enum class OrderStatus(val labelFr: String) {
    LIVRE("Livré"),
    PARTIEL("Partiel"),
    CONFIRME("Confirmé"),
    EN_ATTENTE("En attente"),
    ANNULE("Annulé");

    companion object {
        fun fromRaw(raw: String): OrderStatus =
            entries.firstOrNull { it.name == raw } ?: EN_ATTENTE
    }
}

enum class DefectStatus(val labelFr: String) {
    OUVERT("Ouvert"),
    EN_COURS("En cours"),
    RESOLU("Résolu");

    companion object {
        fun fromRaw(raw: String): DefectStatus =
            entries.firstOrNull { it.name == raw } ?: OUVERT
    }
}

enum class GanttCellType(val labelFr: String) {
    OVERDUE("Imminent ou en retard"),
    MAJOR("Entretien majeur"),
    DONE("Déjà effectué"),
    INTERMEDIATE("Maintenance intermédiaire"),
    MINOR("Maintenance mineure"),
    CLEAR("Effacé");

    companion object {
        fun fromRaw(raw: String): GanttCellType =
            entries.firstOrNull { it.name == raw } ?: MINOR
    }
}

@Entity(tableName = "plant_profile")
data class PlantProfile(
    @PrimaryKey val id: String = "main",
    val userId: String = "local",
    val plantName: String = "CENTRALE ELECTRIQUE NOCIBE",
    val lastReadingDate: String = "26/11/2026",
    val planningStartYear: Int = 2026,
    val planningEndYear: Int = 2027,
    val signatories: List<String> = emptyList(),
    val diffusionList: List<String> = emptyList(),
    val seeded: Boolean = false,
    val createdAtMillis: Long = System.currentTimeMillis(),
    val updatedAtMillis: Long = System.currentTimeMillis()
)

@Entity(tableName = "equipments")
data class Equipment(
    @PrimaryKey val id: String = "",
    val userId: String = "local",
    val orderNumber: Int = 1,
    val code: String = "",
    val name: String = "",
    val category: String = EquipmentCategory.OTHER.name,
    val status: String = EquipmentStatus.M.name,
    val currentHours: Double = 0.0,
    val previousHours: Double = 0.0,
    val hasHourCounter: Boolean = false,
    val fixedCounter: Boolean = false,
    val monthlyAvgHours: Double = 0.0,
    val lastMajorHours: Double = 0.0,
    val defectText: String = "RAS",
    val solutionText: String = "",
    val observationText: String = "",
    val revisionEndMonth: String = "",
    val linkedOrderRef: String = "",
    val includeInPlanning: Boolean = false,
    val minorIntervalHours: Double = 2000.0,
    val intermediateIntervalHours: Double = 4000.0,
    val majorIntervalHours: Double = 8000.0,
    val createdAtMillis: Long = System.currentTimeMillis(),
    val updatedAtMillis: Long = System.currentTimeMillis()
) {
    val categoryEnum: EquipmentCategory get() = EquipmentCategory.fromRaw(category)
    val statusEnum: EquipmentStatus get() = EquipmentStatus.fromRaw(status)
    val isMeteredAuxiliary: Boolean
        get() = (categoryEnum == EquipmentCategory.AUXILIARY || categoryEnum == EquipmentCategory.COMPRESSOR) &&
            hasHourCounter
}

@Entity(tableName = "hour_readings")
data class HourReading(
    @PrimaryKey val id: String = "",
    val userId: String = "local",
    val readingDate: String = "",
    val note: String = "",
    val updatedCount: Int = 0,
    val totalGtgHours: Double = 0.0,
    val totalSdmoHours: Double = 0.0,
    val createdAtMillis: Long = System.currentTimeMillis(),
    val updatedAtMillis: Long = System.currentTimeMillis()
)

@Entity(tableName = "maintenance_overrides")
data class MaintenanceOverride(
    @PrimaryKey val id: String = "",
    val userId: String = "local",
    val equipmentKey: String = "",
    val year: Int = 2026,
    val month: Int = 1,
    val label: String = "",
    val cellType: String = GanttCellType.DONE.name,
    val note: String = "",
    val createdAtMillis: Long = System.currentTimeMillis(),
    val updatedAtMillis: Long = System.currentTimeMillis()
) {
    val cellTypeEnum: GanttCellType get() = GanttCellType.fromRaw(cellType)
}

@Entity(tableName = "purchase_orders")
data class PurchaseOrder(
    @PrimaryKey val id: String = "",
    val userId: String = "local",
    val orderNumber: Int = 1,
    val daNumber: String = "",
    val lcNumber: String = "",
    val designation: String = "",
    val status: String = OrderStatus.EN_ATTENTE.name,
    val observation: String = "",
    val linkedEquipment: String = "",
    val createdAtMillis: Long = System.currentTimeMillis(),
    val updatedAtMillis: Long = System.currentTimeMillis()
) {
    val statusEnum: OrderStatus get() = OrderStatus.fromRaw(status)
}

@Entity(tableName = "defects")
data class DefectRecord(
    @PrimaryKey val id: String = "",
    val userId: String = "local",
    val orderNumber: Int = 1,
    val equipmentName: String = "",
    val description: String = "",
    val service: String = "Service Mécanique",
    val observation: String = "",
    val status: String = DefectStatus.OUVERT.name,
    val observedDate: String = "26/11/2026",
    val createdAtMillis: Long = System.currentTimeMillis(),
    val updatedAtMillis: Long = System.currentTimeMillis()
) {
    val statusEnum: DefectStatus get() = DefectStatus.fromRaw(status)
}

data class SignatoryEntry(
    val role: String,
    val name: String
) {
    fun encode(): String = "${role.trim()}|${name.trim()}"

    companion object {
        fun decode(raw: String): SignatoryEntry {
            val parts = raw.split("|", limit = 2)
            return SignatoryEntry(
                role = parts.getOrElse(0) { "" }.trim(),
                name = parts.getOrElse(1) { "" }.trim()
            )
        }
    }
}

data class PdfExportOptions(
    val includeHoursSynthesis: Boolean = true,
    val includeEquipmentStatus: Boolean = true,
    val includePredictivePlanning: Boolean = true,
    val includePurchaseOrders: Boolean = true,
    val includeDefectsList: Boolean = true,
    val reportDate: String = "26/11/2026",
    val startYear: Int = 2026,
    val endYear: Int = 2027
)
