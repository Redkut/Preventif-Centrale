package com.example.domain

import com.example.data.Equipment
import com.example.data.EquipmentCategory
import com.example.data.EquipmentStatus
import com.example.data.GanttCellType
import com.example.data.MaintenanceOverride
import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.util.Locale
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.roundToInt

enum class MilestoneUrgency(val labelFr: String) {
    OVERDUE("Dépassé / Urgent"),
    IMMINENT("Imminent (< 500 h)"),
    APPROACHING("Proche (< 1 000 h)"),
    REVISION("Révision en cours"),
    OUT_OF_SERVICE("Hors service"),
    NORMAL("Nominal")
}

data class EquipmentMilestone(
    val equipment: Equipment,
    val nextTargetHours: Double,
    val intervalHours: Double,
    val remainingHours: Double,
    val progressFraction: Float,
    val milestoneLabel: String,
    val urgency: MilestoneUrgency,
    val estimatedMonthLabel: String
)

data class GanttCell(
    val year: Int,
    val month: Int,
    val label: String,
    val cellType: GanttCellType,
    val isManualOverride: Boolean = false,
    val overrideId: String? = null,
    val note: String = ""
)

data class GanttRow(
    val rowKey: String,
    val section: GanttSection,
    val displayName: String,
    val currentHoursText: String,
    val referenceHoursText: String,
    val obsText: String,
    val cells: Map<Pair<Int, Int>, GanttCell>
)

enum class GanttSection(val titleFr: String) {
    GTG("GROUPE CENTRALE GTG (HYUNDAI H32/40)"),
    SDMO("GROUPE CENTRALE SDMO (MITSUBISHI)"),
    TURBO("TURBOCOMPRESSEURS CENTRALE GTG"),
    AUXILIARY("AUXILIAIRES & COMPRESSEURS")
}

data class PlanningMatrix(
    val startYear: Int,
    val endYear: Int,
    val readingDate: String,
    val rows: List<GanttRow>
) {
    val years: List<Int> get() = (startYear..endYear).toList()
}

object MaintenanceScheduleEngine {

    private val frenchMonthsShort = listOf(
        "Janv", "Fév", "Mars", "Avril", "Mai", "Juin",
        "Juil", "Août", "Sept", "Oct", "Nov", "Déc"
    )

    private val integerFormat = DecimalFormat("#,##0", DecimalFormatSymbols(Locale.FRANCE).apply {
        groupingSeparator = ' '
    })

    private val decimalFormat = DecimalFormat("#,##0.##", DecimalFormatSymbols(Locale.FRANCE).apply {
        groupingSeparator = ' '
        decimalSeparator = ','
    })

    fun monthNameShort(month: Int): String =
        frenchMonthsShort.getOrElse((month - 1).coerceIn(0, 11)) { "Janv" }

    fun formatHours(value: Double, includeUnit: Boolean = true): String {
        val isWhole = kotlin.math.abs(value - value.roundToInt()) < 0.005
        val formatted = if (isWhole) integerFormat.format(value.roundToInt()) else decimalFormat.format(value)
        return if (includeUnit) "$formatted h" else formatted
    }

    fun parseReadingYearMonth(readingDate: String): Pair<Int, Int> {
        val parts = readingDate.trim().split("/", "-", ".")
        if (parts.size == 3) {
            val month = parts[1].toIntOrNull()?.coerceIn(1, 12) ?: 11
            val year = parts[2].toIntOrNull()?.coerceIn(2024, 2045) ?: 2026
            return year to month
        }
        return 2026 to 11
    }

    private fun parseYearMonth(ym: String): Pair<Int, Int>? {
        val parts = ym.trim().split("-")
        if (parts.size == 2) {
            val y = parts[0].toIntOrNull() ?: return null
            val m = parts[1].toIntOrNull()?.coerceIn(1, 12) ?: return null
            return y to m
        }
        return null
    }

    private fun toMonthIndex(year: Int, month: Int): Int = year * 12 + (month - 1)
    private fun fromMonthIndex(index: Int): Pair<Int, Int> = (index / 12) to ((index % 12) + 1)

    fun computeMilestones(
        equipments: List<Equipment>,
        readingDate: String
    ): List<EquipmentMilestone> {
        val (baseYear, baseMonth) = parseReadingYearMonth(readingDate)
        val baseIdx = toMonthIndex(baseYear, baseMonth)

        return equipments
            .filter {
                it.categoryEnum == EquipmentCategory.GTG ||
                    it.categoryEnum == EquipmentCategory.SDMO ||
                    (it.isMeteredAuxiliary && it.includeInPlanning)
            }
            .map { eq ->
                val isAux = eq.isMeteredAuxiliary
                val minor = eq.minorIntervalHours.coerceAtLeast(100.0)
                val inter = eq.intermediateIntervalHours.coerceAtLeast(minor)
                val major = eq.majorIntervalHours.coerceAtLeast(inter)
                val interval = when {
                    eq.categoryEnum == EquipmentCategory.GTG -> 3000.0
                    eq.categoryEnum == EquipmentCategory.SDMO -> 2000.0
                    else -> minor
                }
                val hours = eq.currentHours

                if (eq.revisionEndMonth.isNotBlank()) {
                    val endYm = parseYearMonth(eq.revisionEndMonth)
                    val endLabel = endYm?.let { "Fin ${monthNameShort(it.second)} ${it.first}" } ?: eq.revisionEndMonth
                    val nextTarget = (floor(hours / interval) + 1.0) * interval
                    return@map EquipmentMilestone(
                        equipment = eq,
                        nextTargetHours = nextTarget,
                        intervalHours = interval,
                        remainingHours = max(0.0, nextTarget - hours),
                        progressFraction = ((hours % interval) / interval).toFloat().coerceIn(0f, 1f),
                        milestoneLabel = "Révision en cours",
                        urgency = MilestoneUrgency.REVISION,
                        estimatedMonthLabel = endLabel
                    )
                }

                if (eq.statusEnum == EquipmentStatus.A) {
                    val nextTarget = (floor(hours / interval) + 1.0) * interval
                    return@map EquipmentMilestone(
                        equipment = eq,
                        nextTargetHours = nextTarget,
                        intervalHours = interval,
                        remainingHours = max(0.0, nextTarget - hours),
                        progressFraction = ((hours % interval) / interval).toFloat().coerceIn(0f, 1f),
                        milestoneLabel = if (isAux) "À l'arrêt" else "Hors service",
                        urgency = MilestoneUrgency.OUT_OF_SERVICE,
                        estimatedMonthLabel = "Arrêté"
                    )
                }

                if (isAux && eq.fixedCounter) {
                    val nextTarget = (floor(hours / interval) + 1.0) * interval
                    return@map EquipmentMilestone(
                        equipment = eq,
                        nextTargetHours = nextTarget,
                        intervalHours = interval,
                        remainingHours = max(0.0, nextTarget - hours),
                        progressFraction = ((hours % interval) / interval).toFloat().coerceIn(0f, 1f),
                        milestoneLabel = "Compteur fixe",
                        urgency = MilestoneUrgency.NORMAL,
                        estimatedMonthLabel = "Fixe"
                    )
                }

                val mod = hours % interval
                val crossedWindow = if (isAux) minOf(200.0, interval * 0.08) else 200.0
                val lastMajorGuard = if (isAux) interval * 0.25 else 500.0
                val recentlyCrossed = mod > 0.0 && mod <= crossedWindow && (hours - eq.lastMajorHours) > lastMajorGuard
                val targetHours = if (recentlyCrossed) {
                    floor(hours / interval) * interval
                } else {
                    (floor(hours / interval) + 1.0) * interval
                }
                val remaining = targetHours - hours

                val label = when {
                    eq.categoryEnum == EquipmentCategory.GTG -> gtgMilestoneLabel(targetHours.roundToInt())
                    eq.categoryEnum == EquipmentCategory.SDMO -> sdmoMilestoneLabel(targetHours.roundToInt())
                    else -> auxiliaryMilestoneLabel(
                        targetHours.roundToInt(),
                        minor.roundToInt(),
                        inter.roundToInt(),
                        major.roundToInt()
                    )
                }

                val imminentThreshold = if (isAux) minOf(350.0, interval * 0.25) else 500.0
                val approachingThreshold = if (isAux) minOf(700.0, interval * 0.45) else 1000.0
                val urgency = when {
                    remaining <= 0.0 -> MilestoneUrgency.OVERDUE
                    remaining <= imminentThreshold -> MilestoneUrgency.IMMINENT
                    remaining <= approachingThreshold -> MilestoneUrgency.APPROACHING
                    else -> MilestoneUrgency.NORMAL
                }

                val avg = when {
                    eq.monthlyAvgHours > 0.0 -> eq.monthlyAvgHours
                    eq.categoryEnum == EquipmentCategory.GTG -> 750.0
                    eq.categoryEnum == EquipmentCategory.SDMO -> 667.0
                    else -> 400.0
                }
                val monthsAhead = if (remaining <= 0.0) 1 else max(1, ceil(remaining / avg).toInt())
                val (estYear, estMonth) = fromMonthIndex(baseIdx + monthsAhead)

                val progress = if (remaining <= 0.0) 1f else ((interval - remaining) / interval).toFloat().coerceIn(0f, 1f)

                EquipmentMilestone(
                    equipment = eq,
                    nextTargetHours = targetHours,
                    intervalHours = interval,
                    remainingHours = remaining,
                    progressFraction = progress,
                    milestoneLabel = "$label (${formatHours(targetHours)})",
                    urgency = urgency,
                    estimatedMonthLabel = "${monthNameShort(estMonth)} $estYear"
                )
            }
            .sortedWith(
                compareBy<EquipmentMilestone> {
                    when (it.urgency) {
                        MilestoneUrgency.OVERDUE -> 0
                        MilestoneUrgency.IMMINENT -> 1
                        MilestoneUrgency.REVISION -> 2
                        MilestoneUrgency.APPROACHING -> 3
                        MilestoneUrgency.OUT_OF_SERVICE -> 4
                        MilestoneUrgency.NORMAL -> 5
                    }
                }.thenBy { it.remainingHours }
            )
    }

    fun buildPlanningMatrix(
        equipments: List<Equipment>,
        overrides: List<MaintenanceOverride>,
        readingDate: String,
        startYear: Int,
        endYear: Int
    ): PlanningMatrix {
        val safeStart = startYear.coerceIn(2024, 2040)
        val safeEnd = endYear.coerceIn(safeStart, 2045)
        val (baseYear, baseMonth) = parseReadingYearMonth(readingDate)
        val baseIdx = toMonthIndex(baseYear, baseMonth)
        val windowStartIdx = toMonthIndex(safeStart, 1)
        val windowEndIdx = toMonthIndex(safeEnd, 12)

        val overrideMap = overrides.associateBy { Triple(it.equipmentKey, it.year, it.month) }
        val rows = mutableListOf<GanttRow>()

        // 1. GTG Rows
        val gtgs = equipments.filter { it.categoryEnum == EquipmentCategory.GTG }.sortedBy { it.orderNumber }
        gtgs.forEach { eq ->
            val cells = mutableMapOf<Pair<Int, Int>, GanttCell>()
            val avg = if (eq.monthlyAvgHours > 0.0) eq.monthlyAvgHours else 750.0

            // Handle active overhaul / revision window (e.g. GTG 2 until Jan 2027)
            val revEndYm = if (eq.revisionEndMonth.isNotBlank()) parseYearMonth(eq.revisionEndMonth) else null
            val effectiveBaseIdx = if (revEndYm != null) {
                val revEndIdx = toMonthIndex(revEndYm.first, revEndYm.second)
                for (mIdx in max(baseIdx, windowStartIdx)..minOf(revEndIdx, windowEndIdx)) {
                    val (y, m) = fromMonthIndex(mIdx)
                    cells[y to m] = GanttCell(
                        year = y,
                        month = m,
                        label = "Révision",
                        cellType = GanttCellType.MAJOR,
                        note = eq.observationText
                    )
                }
                revEndIdx
            } else {
                baseIdx
            }

            if (eq.statusEnum != EquipmentStatus.A || revEndYm != null) {
                projectGtgMilestones(
                    eq = eq,
                    baseIdx = effectiveBaseIdx,
                    referenceIdx = baseIdx,
                    windowStartIdx = windowStartIdx,
                    windowEndIdx = windowEndIdx,
                    monthlyAvg = avg,
                    isPostRevision = revEndYm != null,
                    targetMap = cells
                )
            }

            applyOverrides(eq.id, safeStart, safeEnd, overrideMap, cells)

            rows += GanttRow(
                rowKey = eq.id,
                section = GanttSection.GTG,
                displayName = eq.code,
                currentHoursText = formatHours(eq.currentHours, includeUnit = false),
                referenceHoursText = if (eq.lastMajorHours > 0.0) formatHours(eq.lastMajorHours, includeUnit = false) else "—",
                obsText = eq.observationText.ifBlank { eq.statusEnum.labelFr },
                cells = cells
            )
        }

        // 2. SDMO Rows
        val sdmos = equipments.filter { it.categoryEnum == EquipmentCategory.SDMO }.sortedBy { it.orderNumber }
        sdmos.forEach { eq ->
            val cells = mutableMapOf<Pair<Int, Int>, GanttCell>()
            val avg = if (eq.monthlyAvgHours > 0.0) eq.monthlyAvgHours else 667.0

            if (eq.statusEnum == EquipmentStatus.A) {
                val (y, m) = fromMonthIndex(baseIdx)
                if (baseIdx in windowStartIdx..windowEndIdx) {
                    cells[y to m] = GanttCell(
                        year = y,
                        month = m,
                        label = "HS",
                        cellType = GanttCellType.OVERDUE,
                        note = eq.defectText.ifBlank { "Hors service" }
                    )
                }
            } else {
                projectSdmoMilestones(
                    eq = eq,
                    baseIdx = baseIdx,
                    windowStartIdx = windowStartIdx,
                    windowEndIdx = windowEndIdx,
                    monthlyAvg = avg,
                    targetMap = cells
                )
            }

            applyOverrides(eq.id, safeStart, safeEnd, overrideMap, cells)

            rows += GanttRow(
                rowKey = eq.id,
                section = GanttSection.SDMO,
                displayName = eq.code,
                currentHoursText = formatHours(eq.currentHours, includeUnit = false),
                referenceHoursText = if (eq.lastMajorHours > 0.0) formatHours(eq.lastMajorHours, includeUnit = false) else "—",
                obsText = eq.observationText.ifBlank { eq.statusEnum.labelFr },
                cells = cells
            )
        }

        // 3. Turbocompresseurs GTG (12 000 h cycle linked to parent GTG)
        gtgs.forEachIndexed { idx, eq ->
            val turboKey = "turbo_${eq.id}"
            val cells = mutableMapOf<Pair<Int, Int>, GanttCell>()
            val avg = if (eq.monthlyAvgHours > 0.0) eq.monthlyAvgHours else 750.0
            val revEndYm = if (eq.revisionEndMonth.isNotBlank()) parseYearMonth(eq.revisionEndMonth) else null
            val effectiveBaseIdx = revEndYm?.let { toMonthIndex(it.first, it.second) } ?: baseIdx

            projectTurboMilestones(
                currentHours = eq.currentHours,
                baseIdx = effectiveBaseIdx,
                referenceIdx = baseIdx,
                windowStartIdx = windowStartIdx,
                windowEndIdx = windowEndIdx,
                monthlyAvg = avg,
                targetMap = cells
            )

            applyOverrides(turboKey, safeStart, safeEnd, overrideMap, cells)

            rows += GanttRow(
                rowKey = turboKey,
                section = GanttSection.TURBO,
                displayName = "Turbo GTG ${idx + 1}",
                currentHoursText = formatHours(eq.currentHours, includeUnit = false),
                referenceHoursText = "12 000 h",
                obsText = if (eq.revisionEndMonth.isNotBlank()) "Contrôle révision" else "Palier 12 000 h",
                cells = cells
            )
        }

        // 4. Auxiliaires & Compresseurs sélectionnés (paliers configurables 2 000 / 4 000 / 8 000 h)
        val selectedAux = equipments
            .filter { it.isMeteredAuxiliary && it.includeInPlanning }
            .sortedBy { it.orderNumber }
        selectedAux.forEach { eq ->
            val cells = mutableMapOf<Pair<Int, Int>, GanttCell>()
            val minor = eq.minorIntervalHours.coerceAtLeast(100.0)
            val inter = eq.intermediateIntervalHours.coerceAtLeast(minor)
            val major = eq.majorIntervalHours.coerceAtLeast(inter)
            val avg = if (eq.monthlyAvgHours > 0.0) eq.monthlyAvgHours else 400.0

            when {
                eq.statusEnum == EquipmentStatus.A -> {
                    val (y, m) = fromMonthIndex(baseIdx)
                    if (baseIdx in windowStartIdx..windowEndIdx) {
                        cells[y to m] = GanttCell(
                            year = y,
                            month = m,
                            label = "Arrêt",
                            cellType = GanttCellType.OVERDUE,
                            note = eq.defectText.takeIf { it.isNotBlank() && !it.equals("RAS", true) }
                                ?: eq.observationText.ifBlank { "À l'arrêt" }
                        )
                    }
                }
                eq.fixedCounter -> {
                    // Compteur fixe : aucune projection automatique pour éviter les fausses alertes,
                    // les modifications manuelles case par case restent possibles.
                }
                else -> {
                    projectAuxiliaryMilestones(
                        eq = eq,
                        minor = minor,
                        inter = inter,
                        major = major,
                        baseIdx = baseIdx,
                        windowStartIdx = windowStartIdx,
                        windowEndIdx = windowEndIdx,
                        monthlyAvg = avg,
                        targetMap = cells
                    )
                }
            }

            applyOverrides(eq.id, safeStart, safeEnd, overrideMap, cells)

            val refIntervals = "${formatCompactInterval(minor)}/${formatCompactInterval(inter)}/${formatCompactInterval(major)}"
            rows += GanttRow(
                rowKey = eq.id,
                section = GanttSection.AUXILIARY,
                displayName = eq.code,
                currentHoursText = formatHours(eq.currentHours, includeUnit = false),
                referenceHoursText = refIntervals,
                obsText = eq.observationText.ifBlank { eq.statusEnum.labelFr },
                cells = cells
            )
        }

        return PlanningMatrix(
            startYear = safeStart,
            endYear = safeEnd,
            readingDate = readingDate,
            rows = rows
        )
    }

    private fun projectGtgMilestones(
        eq: Equipment,
        baseIdx: Int,
        referenceIdx: Int,
        windowStartIdx: Int,
        windowEndIdx: Int,
        monthlyAvg: Double,
        isPostRevision: Boolean,
        targetMap: MutableMap<Pair<Int, Int>, GanttCell>
    ) {
        val interval = 3000.0
        val hours = eq.currentHours
        val mod = hours % interval
        val recentlyCrossed = !isPostRevision && mod > 0.0 && mod <= 200.0 && (hours - eq.lastMajorHours) > 500.0

        var milestoneHours = if (recentlyCrossed) {
            floor(hours / interval) * interval
        } else {
            (floor(hours / interval) + 1.0) * interval
        }

        // Also show past milestones inside the visible window as completed (green) if in same year before reading
        var pastMilestone = milestoneHours - interval
        while (pastMilestone > 0.0) {
            val monthsBack = ceil((hours - pastMilestone) / monthlyAvg).toInt()
            val pastIdx = referenceIdx - monthsBack
            if (pastIdx < windowStartIdx) break
            if (pastIdx in windowStartIdx until referenceIdx) {
                val (y, m) = fromMonthIndex(pastIdx)
                val hInt = pastMilestone.roundToInt()
                targetMap[y to m] = GanttCell(
                    year = y,
                    month = m,
                    label = gtgShortCellLabel(hInt),
                    cellType = GanttCellType.DONE,
                    note = "Palier ${formatHours(pastMilestone)} effectué"
                )
            }
            pastMilestone -= interval
        }

        // Forward projection across the visible horizon
        var guard = 0
        while (guard < 16) {
            guard++
            val deltaHours = milestoneHours - hours
            val monthsOffset = if (deltaHours <= 0.0) 1 else max(1, ceil(deltaHours / monthlyAvg).toInt())
            val cellIdx = baseIdx + monthsOffset
            if (cellIdx > windowEndIdx) break

            if (cellIdx in windowStartIdx..windowEndIdx) {
                val (y, m) = fromMonthIndex(cellIdx)
                val hInt = milestoneHours.roundToInt()
                val baseType = gtgCellType(hInt)
                val finalType = if (deltaHours <= 350.0 && !isPostRevision) GanttCellType.OVERDUE else baseType
                targetMap[y to m] = GanttCell(
                    year = y,
                    month = m,
                    label = gtgShortCellLabel(hInt),
                    cellType = finalType,
                    note = "${gtgMilestoneLabel(hInt)} — Cible ${formatHours(milestoneHours)}"
                )
            }
            milestoneHours += interval
        }
    }

    private fun projectSdmoMilestones(
        eq: Equipment,
        baseIdx: Int,
        windowStartIdx: Int,
        windowEndIdx: Int,
        monthlyAvg: Double,
        targetMap: MutableMap<Pair<Int, Int>, GanttCell>
    ) {
        val interval = 2000.0
        val hours = eq.currentHours

        // Past completed milestones in visible window before reading date
        var pastMilestone = floor(hours / interval) * interval
        while (pastMilestone > 0.0) {
            val monthsBack = ceil((hours - pastMilestone) / monthlyAvg).toInt()
            val pastIdx = baseIdx - monthsBack
            if (pastIdx < windowStartIdx) break
            if (pastIdx in windowStartIdx until baseIdx) {
                val (y, m) = fromMonthIndex(pastIdx)
                val hInt = pastMilestone.roundToInt()
                targetMap[y to m] = GanttCell(
                    year = y,
                    month = m,
                    label = sdmoShortCellLabel(hInt),
                    cellType = GanttCellType.DONE,
                    note = "${sdmoMilestoneLabel(hInt)} (${formatHours(pastMilestone)}) effectué"
                )
            }
            pastMilestone -= interval
        }

        // Future projection
        var milestoneHours = (floor(hours / interval) + 1.0) * interval
        var guard = 0
        while (guard < 16) {
            guard++
            val deltaHours = milestoneHours - hours
            val monthsOffset = max(1, ceil(deltaHours / monthlyAvg).toInt())
            val cellIdx = baseIdx + monthsOffset
            if (cellIdx > windowEndIdx) break

            if (cellIdx in windowStartIdx..windowEndIdx) {
                val (y, m) = fromMonthIndex(cellIdx)
                val hInt = milestoneHours.roundToInt()
                val baseType = sdmoCellType(hInt)
                val finalType = if (deltaHours <= 250.0) GanttCellType.OVERDUE else baseType
                targetMap[y to m] = GanttCell(
                    year = y,
                    month = m,
                    label = sdmoShortCellLabel(hInt),
                    cellType = finalType,
                    note = "${sdmoMilestoneLabel(hInt)} — Cible ${formatHours(milestoneHours)}"
                )
            }
            milestoneHours += interval
        }
    }

    private fun projectTurboMilestones(
        currentHours: Double,
        baseIdx: Int,
        referenceIdx: Int,
        windowStartIdx: Int,
        windowEndIdx: Int,
        monthlyAvg: Double,
        targetMap: MutableMap<Pair<Int, Int>, GanttCell>
    ) {
        val interval = 12000.0
        var milestoneHours = (floor(currentHours / interval) + 1.0) * interval
        var guard = 0
        while (guard < 6) {
            guard++
            val delta = milestoneHours - currentHours
            val monthsOffset = max(1, ceil(delta / monthlyAvg).toInt())
            val cellIdx = baseIdx + monthsOffset
            if (cellIdx > windowEndIdx) break
            if (cellIdx in windowStartIdx..windowEndIdx) {
                val (y, m) = fromMonthIndex(cellIdx)
                val isImminent = delta <= 600.0 && cellIdx <= referenceIdx + 1
                targetMap[y to m] = GanttCell(
                    year = y,
                    month = m,
                    label = "12000h",
                    cellType = if (isImminent) GanttCellType.OVERDUE else GanttCellType.MAJOR,
                    note = "Entretien / Cartouche Turbo — Cible ${formatHours(milestoneHours)}"
                )
            }
            milestoneHours += interval
        }
    }

    private fun applyOverrides(
        rowKey: String,
        startYear: Int,
        endYear: Int,
        overrideMap: Map<Triple<String, Int, Int>, MaintenanceOverride>,
        cells: MutableMap<Pair<Int, Int>, GanttCell>
    ) {
        for (y in startYear..endYear) {
            for (m in 1..12) {
                val ov = overrideMap[Triple(rowKey, y, m)] ?: continue
                if (ov.cellTypeEnum == GanttCellType.CLEAR) {
                    cells.remove(y to m)
                } else {
                    cells[y to m] = GanttCell(
                        year = y,
                        month = m,
                        label = ov.label,
                        cellType = ov.cellTypeEnum,
                        isManualOverride = true,
                        overrideId = ov.id,
                        note = ov.note
                    )
                }
            }
        }
    }

    private fun gtgMilestoneLabel(hours: Int): String = when {
        hours % 24000 == 0 -> "Grand Entretien Majeur (${hours / 1000}k h)"
        hours % 12000 == 0 -> "Entretien Majeur (${hours / 1000}k h)"
        hours % 6000 == 0 -> "Entretien Intermédiaire 6000h"
        else -> "Entretien Mineur 3000h"
    }

    private fun gtgShortCellLabel(hours: Int): String = when {
        hours % 12000 == 0 -> "${hours}H"
        hours % 6000 == 0 -> "6000H"
        hours % 9000 == 0 -> "9000H"
        else -> "3000H"
    }

    private fun gtgCellType(hours: Int): GanttCellType = when {
        hours % 12000 == 0 -> GanttCellType.MAJOR
        hours % 6000 == 0 -> GanttCellType.INTERMEDIATE
        else -> GanttCellType.MINOR
    }

    private fun sdmoMilestoneLabel(hours: Int): String = when {
        hours % 24000 == 0 -> "3M8 (Majeur 24 000 h)"
        hours % 16000 == 0 -> "2M8 (Majeur 16 000 h)"
        hours % 8000 == 0 -> "M8 (Majeur 8 000 h)"
        hours % 6000 == 0 -> "M6 (Intermédiaire 6 000 h)"
        hours % 4000 == 0 -> "M4 (Intermédiaire 4 000 h)"
        else -> "M2 (Intermédiaire 2 000 h)"
    }

    private fun sdmoShortCellLabel(hours: Int): String = when {
        hours % 24000 == 0 -> "3M8"
        hours % 16000 == 0 -> "2M8"
        hours % 8000 == 0 -> "M8"
        hours % 6000 == 0 -> "M6"
        hours % 4000 == 0 -> "M4"
        else -> "M2"
    }

    private fun sdmoCellType(hours: Int): GanttCellType = when {
        hours % 8000 == 0 -> GanttCellType.MAJOR
        hours % 4000 == 0 -> GanttCellType.INTERMEDIATE
        else -> GanttCellType.MINOR
    }

    private fun projectAuxiliaryMilestones(
        eq: Equipment,
        minor: Double,
        inter: Double,
        major: Double,
        baseIdx: Int,
        windowStartIdx: Int,
        windowEndIdx: Int,
        monthlyAvg: Double,
        targetMap: MutableMap<Pair<Int, Int>, GanttCell>
    ) {
        val hours = eq.currentHours
        val minorInt = minor.roundToInt().coerceAtLeast(100)
        val interInt = inter.roundToInt().coerceAtLeast(minorInt)
        val majorInt = major.roundToInt().coerceAtLeast(interInt)

        // Past completed milestones in visible window before reading date
        var pastMilestone = floor(hours / minor) * minor
        while (pastMilestone > 0.0) {
            val monthsBack = ceil((hours - pastMilestone) / monthlyAvg).toInt()
            val pastIdx = baseIdx - monthsBack
            if (pastIdx < windowStartIdx) break
            if (pastIdx in windowStartIdx until baseIdx) {
                val (y, m) = fromMonthIndex(pastIdx)
                val hInt = pastMilestone.roundToInt()
                targetMap[y to m] = GanttCell(
                    year = y,
                    month = m,
                    label = auxiliaryShortCellLabel(hInt, minorInt, interInt, majorInt),
                    cellType = GanttCellType.DONE,
                    note = "${auxiliaryMilestoneLabel(hInt, minorInt, interInt, majorInt)} (${formatHours(pastMilestone)}) effectué"
                )
            }
            pastMilestone -= minor
        }

        // Future projection across visible horizon
        val mod = hours % minor
        val recentlyCrossed = mod > 0.0 && mod <= minOf(200.0, minor * 0.08) && (hours - eq.lastMajorHours) > minor * 0.25
        var milestoneHours = if (recentlyCrossed) {
            floor(hours / minor) * minor
        } else {
            (floor(hours / minor) + 1.0) * minor
        }
        var guard = 0
        while (guard < 16) {
            guard++
            val deltaHours = milestoneHours - hours
            val monthsOffset = if (deltaHours <= 0.0) 1 else max(1, ceil(deltaHours / monthlyAvg).toInt())
            val cellIdx = baseIdx + monthsOffset
            if (cellIdx > windowEndIdx) break

            if (cellIdx in windowStartIdx..windowEndIdx) {
                val (y, m) = fromMonthIndex(cellIdx)
                val hInt = milestoneHours.roundToInt()
                val baseType = auxiliaryCellType(hInt, interInt, majorInt)
                val imminentLimit = minOf(250.0, minor * 0.20)
                val finalType = if (deltaHours <= imminentLimit) GanttCellType.OVERDUE else baseType
                targetMap[y to m] = GanttCell(
                    year = y,
                    month = m,
                    label = auxiliaryShortCellLabel(hInt, minorInt, interInt, majorInt),
                    cellType = finalType,
                    note = "${auxiliaryMilestoneLabel(hInt, minorInt, interInt, majorInt)} — Cible ${formatHours(milestoneHours)}"
                )
            }
            milestoneHours += minor
        }
    }

    private fun auxiliaryMilestoneLabel(targetHours: Int, minor: Int, inter: Int, major: Int): String = when {
        major > 0 && targetHours % major == 0 -> "Entretien Majeur (${formatHours(major.toDouble())})"
        inter > 0 && targetHours % inter == 0 -> "Entretien Intermédiaire (${formatHours(inter.toDouble())})"
        else -> "Entretien Mineur (${formatHours(minor.toDouble())})"
    }

    private fun auxiliaryShortCellLabel(targetHours: Int, minor: Int, inter: Int, major: Int): String = when {
        major > 0 && targetHours % major == 0 -> "${major}h"
        inter > 0 && targetHours % inter == 0 -> "${inter}h"
        else -> "${minor}h"
    }

    private fun auxiliaryCellType(targetHours: Int, inter: Int, major: Int): GanttCellType = when {
        major > 0 && targetHours % major == 0 -> GanttCellType.MAJOR
        inter > 0 && targetHours % inter == 0 -> GanttCellType.INTERMEDIATE
        else -> GanttCellType.MINOR
    }

    fun formatCompactInterval(hours: Double): String {
        val h = hours.roundToInt()
        return if (h >= 1000 && h % 1000 == 0) "${h / 1000}k" else "${h}h"
    }
}
