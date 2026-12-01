package com.example

import com.example.data.GanttCellType
import com.example.data.NocibeSeedData
import com.example.domain.GanttSection
import com.example.domain.MaintenanceScheduleEngine
import com.example.domain.MilestoneUrgency
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class MaintenanceScheduleEngineTest {

    @Test
    fun computeMilestones_flagsGtg3OverdueAndGtg4ImminentAndGtg2Revision() {
        val equipments = NocibeSeedData.defaultEquipments("test_uid")
        val milestones = MaintenanceScheduleEngine.computeMilestones(
            equipments = equipments,
            readingDate = "26/11/2026"
        )

        val gtg3 = milestones.first { it.equipment.id == "gtg_3" }
        assertEquals(MilestoneUrgency.OVERDUE, gtg3.urgency)
        assertEquals(81000.0, gtg3.nextTargetHours, 0.1)

        val gtg4 = milestones.first { it.equipment.id == "gtg_4" }
        assertEquals(MilestoneUrgency.IMMINENT, gtg4.urgency)
        assertEquals(75000.0, gtg4.nextTargetHours, 0.1)

        val gtg2 = milestones.first { it.equipment.id == "gtg_2" }
        assertEquals(MilestoneUrgency.REVISION, gtg2.urgency)

        val sdmo4 = milestones.first { it.equipment.id == "sdmo_4" }
        assertEquals(MilestoneUrgency.OUT_OF_SERVICE, sdmo4.urgency)
    }

    @Test
    fun buildPlanningMatrix_generatesGtgSdmoTurboRowsWithOverrides() {
        val equipments = NocibeSeedData.defaultEquipments("test_uid")
        val overrides = NocibeSeedData.defaultOverrides("test_uid")
        val matrix = MaintenanceScheduleEngine.buildPlanningMatrix(
            equipments = equipments,
            overrides = overrides,
            readingDate = "26/11/2026",
            startYear = 2026,
            endYear = 2027
        )

        assertEquals(listOf(2026, 2027), matrix.years)
        assertEquals(4, matrix.rows.count { it.section == GanttSection.GTG })
        assertEquals(8, matrix.rows.count { it.section == GanttSection.SDMO })
        assertEquals(4, matrix.rows.count { it.section == GanttSection.TURBO })

        val gtg1Row = matrix.rows.first { it.rowKey == "gtg_1" }
        val nov2026 = gtg1Row.cells[2026 to 11]
        assertNotNull(nov2026)
        assertEquals(GanttCellType.DONE, nov2026?.cellType)

        val gtg2Row = matrix.rows.first { it.rowKey == "gtg_2" }
        val jan2027 = gtg2Row.cells[2027 to 1]
        assertNotNull(jan2027)
        assertEquals(GanttCellType.MAJOR, jan2027?.cellType)
        assertTrue(gtg2Row.cells.isNotEmpty())

        // All 12 metered auxiliaries/compressors are included by default
        assertEquals(12, matrix.rows.count { it.section == GanttSection.AUXILIARY })
    }

    @Test
    fun auxiliaries_respectSelectionCustomIntervalsAndFixedCounters() {
        val base = NocibeSeedData.defaultEquipments("test_uid")
        // Verify CENTRI 2 (7950.74 h) flags imminent 8000h major milestone by default
        val defaultMilestones = MaintenanceScheduleEngine.computeMilestones(base, "26/11/2026")
        val centri2 = defaultMilestones.first { it.equipment.id == "centrifugeuse_2" }
        assertEquals(MilestoneUrgency.IMMINENT, centri2.urgency)
        assertEquals(8000.0, centri2.nextTargetHours, 0.1)

        // Fixed counter HFO 1 stays NORMAL (no false urgent alert)
        val hfo1 = defaultMilestones.first { it.equipment.id == "hfo_1" }
        assertEquals(MilestoneUrgency.NORMAL, hfo1.urgency)

        // Customize COMP 7B intervals to 1000 / 2000 / 4000 and deselect HFO 1
        val customized = base.map { eq ->
            when (eq.id) {
                "hfo_1" -> eq.copy(includeInPlanning = false)
                "comp_7bar" -> eq.copy(
                    minorIntervalHours = 1000.0,
                    intermediateIntervalHours = 2000.0,
                    majorIntervalHours = 4000.0
                )
                else -> eq
            }
        }

        val customMilestones = MaintenanceScheduleEngine.computeMilestones(customized, "26/11/2026")
        assertTrue(customMilestones.none { it.equipment.id == "hfo_1" })

        val comp7b = customMilestones.first { it.equipment.id == "comp_7bar" }
        assertEquals(1000.0, comp7b.nextTargetHours, 0.1)

        val customMatrix = MaintenanceScheduleEngine.buildPlanningMatrix(
            equipments = customized,
            overrides = emptyList(),
            readingDate = "26/11/2026",
            startYear = 2026,
            endYear = 2027
        )
        assertEquals(11, customMatrix.rows.count { it.section == GanttSection.AUXILIARY })
        val comp7bRow = customMatrix.rows.first { it.rowKey == "comp_7bar" }
        assertEquals("1k/2k/4k", comp7bRow.referenceHoursText)
        assertTrue(comp7bRow.cells.values.any { it.label == "1000h" || it.label == "2000h" || it.label == "4000h" })
    }
}
