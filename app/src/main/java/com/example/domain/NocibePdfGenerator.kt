package com.example.domain

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import com.example.data.DefectRecord
import com.example.data.DefectStatus
import com.example.data.Equipment
import com.example.data.EquipmentCategory
import com.example.data.EquipmentStatus
import com.example.data.GanttCellType
import com.example.data.OrderStatus
import com.example.data.PdfExportOptions
import com.example.data.PlantProfile
import com.example.data.PurchaseOrder
import com.example.data.SignatoryEntry
import java.io.File
import java.io.FileOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

data class GeneratedPdfResult(
    val file: File,
    val pageCount: Int,
    val fileName: String
)

object NocibePdfGenerator {

    // A4 dimensions at 72 dpi (standard Android PdfDocument points)
    private const val A4_PORTRAIT_W = 595
    private const val A4_PORTRAIT_H = 842
    private const val A4_LANDSCAPE_W = 842
    private const val A4_LANDSCAPE_H = 595

    private val colorPrimary = Color.rgb(15, 61, 110)
    private val colorHeaderGray = Color.rgb(150, 150, 150)
    private val colorZebraBlue = Color.rgb(184, 204, 228)
    private val colorZebraLight = Color.rgb(220, 230, 241)
    private val colorOrderHeader = Color.rgb(252, 238, 214)
    private val colorOrderRowEven = Color.rgb(216, 228, 188)
    private val colorOrderRowOdd = Color.rgb(235, 241, 222)
    private val colorGreenBadge = Color.rgb(107, 191, 59)
    private val colorRedBadge = Color.rgb(224, 58, 45)
    private val colorYellowBadge = Color.rgb(250, 204, 21)
    private val colorBlueBadge = Color.rgb(0, 156, 232)
    private val colorBorder = Color.rgb(90, 100, 115)
    private val colorTextDark = Color.rgb(20, 28, 40)
    private val colorTextMuted = Color.rgb(90, 102, 120)

    fun generateFullReport(
        context: Context,
        profile: PlantProfile,
        equipments: List<Equipment>,
        milestones: List<EquipmentMilestone>,
        planningMatrix: PlanningMatrix,
        purchaseOrders: List<PurchaseOrder>,
        defects: List<DefectRecord>,
        options: PdfExportOptions
    ): GeneratedPdfResult {
        val document = PdfDocument()
        var pageNumber = 0

        try {
            if (options.includeHoursSynthesis) {
                pageNumber++
                drawHoursSynthesisPage(document, pageNumber, profile, equipments, milestones, options)
            }

            if (options.includeEquipmentStatus) {
                val sorted = equipments.sortedBy { it.orderNumber }
                val chunks = sorted.chunked(24)
                chunks.forEachIndexed { idx, chunk ->
                    pageNumber++
                    drawEquipmentStatusPage(
                        document = document,
                        pageNumber = pageNumber,
                        profile = profile,
                        equipments = chunk,
                        options = options,
                        partIndex = idx + 1,
                        totalParts = chunks.size
                    )
                }
            }

            if (options.includePredictivePlanning) {
                pageNumber = drawPredictivePlanningPages(
                    document = document,
                    startingPageNumber = pageNumber,
                    profile = profile,
                    matrix = planningMatrix,
                    options = options
                )
            }

            if (options.includePurchaseOrders) {
                val sortedOrders = purchaseOrders.sortedBy { it.orderNumber }
                val chunks = if (sortedOrders.isEmpty()) listOf(emptyList()) else sortedOrders.chunked(28)
                chunks.forEachIndexed { idx, chunk ->
                    pageNumber++
                    drawPurchaseOrdersPage(
                        document = document,
                        pageNumber = pageNumber,
                        profile = profile,
                        orders = chunk,
                        options = options,
                        partIndex = idx + 1,
                        totalParts = chunks.size
                    )
                }
            }

            if (options.includeDefectsList) {
                val sortedDefects = defects.sortedBy { it.orderNumber }
                val chunks = if (sortedDefects.isEmpty()) listOf(emptyList()) else sortedDefects.chunked(18)
                chunks.forEachIndexed { idx, chunk ->
                    pageNumber++
                    drawDefectsPage(
                        document = document,
                        pageNumber = pageNumber,
                        profile = profile,
                        defects = chunk,
                        options = options,
                        partIndex = idx + 1,
                        totalParts = chunks.size
                    )
                }
            }

            if (pageNumber == 0) {
                pageNumber = 1
                drawHoursSynthesisPage(document, pageNumber, profile, equipments, milestones, options)
            }

            val reportsDir = File(context.cacheDir, "reports").apply { mkdirs() }
            val dateStamp = options.reportDate.replace("/", "-").replace(" ", "_")
            val fileName = "Rapport_NOCIBE_${dateStamp}.pdf"
            val outputFile = File(reportsDir, fileName)
            FileOutputStream(outputFile).use { out ->
                document.writeTo(out)
            }
            return GeneratedPdfResult(
                file = outputFile,
                pageCount = pageNumber,
                fileName = fileName
            )
        } finally {
            document.close()
        }
    }

    fun renderPreviewBitmaps(file: File, maxWidthPx: Int = 1100): List<Bitmap> {
        val result = mutableListOf<Bitmap>()
        ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY).use { pfd ->
            PdfRenderer(pfd).use { renderer ->
                for (i in 0 until renderer.pageCount) {
                    renderer.openPage(i).use { page ->
                        val scale = maxWidthPx.toFloat() / page.width.toFloat().coerceAtLeast(1f)
                        val targetW = (page.width * scale).toInt().coerceAtLeast(200)
                        val targetH = (page.height * scale).toInt().coerceAtLeast(200)
                        val bitmap = Bitmap.createBitmap(targetW, targetH, Bitmap.Config.ARGB_8888)
                        bitmap.eraseColor(Color.WHITE)
                        page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                        result += bitmap
                    }
                }
            }
        }
        return result
    }

    // =========================================================================
    // VOLET 1 : SYNTHÈSE DES HEURES DE MARCHE & ALERTES PALIERS (A4 PORTRAIT)
    // =========================================================================
    private fun drawHoursSynthesisPage(
        document: PdfDocument,
        pageNumber: Int,
        profile: PlantProfile,
        equipments: List<Equipment>,
        milestones: List<EquipmentMilestone>,
        options: PdfExportOptions
    ) {
        val pageInfo = PdfDocument.PageInfo.Builder(A4_PORTRAIT_W, A4_PORTRAIT_H, pageNumber).create()
        val page = document.startPage(pageInfo)
        val canvas = page.canvas

        val margin = 28f
        val contentW = A4_PORTRAIT_W - margin * 2

        // Top executive banner
        val bannerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = colorPrimary }
        canvas.drawRoundRect(RectF(margin, margin, margin + contentW, margin + 62f), 6f, 6f, bannerPaint)

        val titlePaint = paintText(15f, Color.WHITE, bold = true)
        val subPaint = paintText(9.5f, Color.rgb(210, 228, 248), bold = false)
        canvas.drawText(profile.plantName.uppercase(Locale.FRANCE), margin + 14f, margin + 24f, titlePaint)
        canvas.drawText(
            "SYNTHÈSE COMPLÈTE DES HEURES DE MARCHE — ARRÊTÉ AU ${options.reportDate}",
            margin + 14f,
            margin + 42f,
            subPaint
        )
        canvas.drawText(
            "Horizon planning : ${options.startYear} – ${options.endYear}  |  Édité le ${todayFr()}",
            margin + 14f,
            margin + 55f,
            paintText(8f, Color.rgb(180, 210, 240))
        )

        var y = margin + 76f

        // KPI strip
        val runningCount = equipments.count { it.statusEnum == EquipmentStatus.M }
        val stoppedCount = equipments.count { it.statusEnum == EquipmentStatus.A }
        val urgentCount = milestones.count {
            it.urgency == MilestoneUrgency.OVERDUE || it.urgency == MilestoneUrgency.IMMINENT
        }
        val kpiW = (contentW - 18f) / 4f
        drawKpiBox(canvas, margin, y, kpiW, 38f, "ÉQUIPEMENTS SUIVIS", "${equipments.size}", colorPrimary)
        drawKpiBox(canvas, margin + (kpiW + 6f), y, kpiW, 38f, "EN MARCHE (M)", "$runningCount", colorGreenBadge)
        drawKpiBox(canvas, margin + (kpiW + 6f) * 2, y, kpiW, 38f, "ARRÊT / HS (A)", "$stoppedCount", colorRedBadge)
        drawKpiBox(canvas, margin + (kpiW + 6f) * 3, y, kpiW, 38f, "PALIERS URGENTS", "$urgentCount", Color.rgb(217, 119, 6))
        y += 50f

        // Table 1: GTG
        val gtgs = equipments.filter { it.categoryEnum == EquipmentCategory.GTG }.sortedBy { it.orderNumber }
        y = drawHoursTableSection(
            canvas = canvas,
            title = "1. Groupes Centrale GTG (Hyundai H32/40)",
            dateLabel = options.reportDate,
            items = gtgs,
            startX = margin,
            startY = y,
            width = contentW,
            rowHeight = 18f
        )
        y += 10f

        // Table 2: SDMO
        val sdmos = equipments.filter { it.categoryEnum == EquipmentCategory.SDMO }.sortedBy { it.orderNumber }
        y = drawHoursTableSection(
            canvas = canvas,
            title = "2. Groupes Centrale SDMO (GE SDMO 1 à 8)",
            dateLabel = options.reportDate,
            items = sdmos,
            startX = margin,
            startY = y,
            width = contentW,
            rowHeight = 17f
        )
        y += 10f

        // Table 3: Auxiliaires & Compresseurs with counters
        val auxWithCounters = equipments
            .filter {
                (it.categoryEnum == EquipmentCategory.AUXILIARY || it.categoryEnum == EquipmentCategory.COMPRESSOR) &&
                    it.hasHourCounter
            }
            .sortedBy { it.orderNumber }
        y = drawHoursTableSection(
            canvas = canvas,
            title = "3. Auxiliaires & Compresseurs (Compteurs horaires)",
            dateLabel = options.reportDate,
            items = auxWithCounters,
            startX = margin,
            startY = y,
            width = contentW,
            rowHeight = 16.5f
        )

        drawFooter(canvas, A4_PORTRAIT_W.toFloat(), A4_PORTRAIT_H.toFloat(), pageNumber, profile.plantName)
        document.finishPage(page)
    }

    private fun drawHoursTableSection(
        canvas: Canvas,
        title: String,
        dateLabel: String,
        items: List<Equipment>,
        startX: Float,
        startY: Float,
        width: Float,
        rowHeight: Float
    ): Float {
        var y = startY
        canvas.drawText(title, startX, y + 10f, paintText(10.5f, colorPrimary, bold = true))
        y += 15f

        val col1 = width * 0.28f
        val col2 = width * 0.22f
        val col3 = width - col1 - col2
        val borderPaint = paintStroke(0.6f, colorBorder)

        // Header
        canvas.drawRect(startX, y, startX + width, y + rowHeight, Paint().apply { color = Color.rgb(228, 236, 246) })
        canvas.drawRect(startX, y, startX + width, y + rowHeight, borderPaint)
        canvas.drawLine(startX + col1, y, startX + col1, y + rowHeight, borderPaint)
        canvas.drawLine(startX + col1 + col2, y, startX + col1 + col2, y + rowHeight, borderPaint)

        val headPaint = paintText(8.5f, colorTextDark, bold = true)
        canvas.drawText("Équipement", startX + 5f, y + rowHeight - 5f, headPaint)
        canvas.drawText("Heures au $dateLabel", startX + col1 + 5f, y + rowHeight - 5f, headPaint)
        canvas.drawText("État / Observation", startX + col1 + col2 + 5f, y + rowHeight - 5f, headPaint)
        y += rowHeight

        val textPaint = paintText(8.2f, colorTextDark)
        val monoBoldPaint = paintText(8.4f, colorTextDark, bold = true, mono = true)

        items.forEachIndexed { idx, eq ->
            val bg = if (idx % 2 == 0) Color.WHITE else Color.rgb(245, 248, 252)
            canvas.drawRect(startX, y, startX + width, y + rowHeight, Paint().apply { color = bg })
            canvas.drawRect(startX, y, startX + width, y + rowHeight, borderPaint)
            canvas.drawLine(startX + col1, y, startX + col1, y + rowHeight, borderPaint)
            canvas.drawLine(startX + col1 + col2, y, startX + col1 + col2, y + rowHeight, borderPaint)

            val hoursStr = MaintenanceScheduleEngine.formatHours(eq.currentHours)
            val obs = eq.observationText.ifBlank { eq.statusEnum.labelFr }

            canvas.drawText(ellipsize(eq.name, col1 - 8f, textPaint), startX + 5f, y + rowHeight - 5f, textPaint)
            canvas.drawText(ellipsize(hoursStr, col2 - 8f, monoBoldPaint), startX + col1 + 5f, y + rowHeight - 5f, monoBoldPaint)
            canvas.drawText(ellipsize(obs, col3 - 8f, textPaint), startX + col1 + col2 + 5f, y + rowHeight - 5f, textPaint)
            y += rowHeight
        }
        return y
    }

    // =========================================================================
    // VOLET 2 : ÉTAT DES ÉQUIPEMENTS CENTRALE ÉLECTRIQUE (A4 PAYSAGE - PAGE 1)
    // =========================================================================
    private fun drawEquipmentStatusPage(
        document: PdfDocument,
        pageNumber: Int,
        profile: PlantProfile,
        equipments: List<Equipment>,
        options: PdfExportOptions,
        partIndex: Int,
        totalParts: Int
    ) {
        val pageInfo = PdfDocument.PageInfo.Builder(A4_LANDSCAPE_W, A4_LANDSCAPE_H, pageNumber).create()
        val page = document.startPage(pageInfo)
        val canvas = page.canvas

        val margin = 28f
        val contentW = A4_LANDSCAPE_W - margin * 2
        var y = margin

        // Gray official banner matching NOCIBE Page 1
        canvas.drawRect(margin, y, margin + contentW, y + 26f, Paint().apply { color = colorHeaderGray })
        val headerTitle = if (totalParts > 1) {
            "État équipements centrale électrique — Au ${options.reportDate} ($partIndex/$totalParts)"
        } else {
            "État équipements centrale électrique — Au ${options.reportDate}"
        }
        val titleP = paintText(13.5f, Color.BLACK, bold = true).apply { textAlign = Paint.Align.CENTER }
        canvas.drawText(headerTitle, margin + contentW / 2f, y + 18f, titleP)
        y += 28f

        val widths = floatArrayOf(30f, 138f, 36f, 200f, 196f, contentW - 600f)
        val headers = listOf("N°", "Équipement", "État", "Défaut", "Solution", "Observation")
        val rowH = 20f
        val borderP = paintStroke(0.6f, colorBorder)

        // Header row
        canvas.drawRect(margin, y, margin + contentW, y + rowH, Paint().apply { color = Color.rgb(220, 228, 240) })
        var cx = margin
        val headP = paintText(8.5f, Color.BLACK, bold = true)
        headers.forEachIndexed { i, h ->
            canvas.drawRect(cx, y, cx + widths[i], y + rowH, borderP)
            canvas.drawText(h, cx + 4f, y + 13.5f, headP)
            cx += widths[i]
        }
        y += rowH

        val cellP = paintText(8f, colorTextDark)
        val badgeTextP = paintText(8.5f, Color.BLACK, bold = true).apply { textAlign = Paint.Align.CENTER }

        equipments.forEachIndexed { idx, eq ->
            val bgColor = if (idx % 2 == 0) colorZebraBlue else colorZebraLight
            cx = margin
            val values = listOf(
                eq.orderNumber.toString(),
                eq.name,
                eq.statusEnum.code,
                eq.defectText.ifBlank { "RAS" },
                eq.solutionText,
                eq.observationText
            )
            values.forEachIndexed { colIdx, text ->
                val cellColor = if (colIdx == 2) {
                    when (eq.statusEnum) {
                        EquipmentStatus.M -> colorGreenBadge
                        EquipmentStatus.A -> colorRedBadge
                        EquipmentStatus.S -> colorYellowBadge
                    }
                } else {
                    bgColor
                }
                canvas.drawRect(cx, y, cx + widths[colIdx], y + rowH, Paint().apply { color = cellColor })
                canvas.drawRect(cx, y, cx + widths[colIdx], y + rowH, borderP)
                if (colIdx == 2) {
                    canvas.drawText(text, cx + widths[colIdx] / 2f, y + 13.5f, badgeTextP)
                } else {
                    canvas.drawText(ellipsize(text, widths[colIdx] - 8f, cellP), cx + 4f, y + 13.5f, cellP)
                }
                cx += widths[colIdx]
            }
            y += rowH
        }

        drawFooter(canvas, A4_LANDSCAPE_W.toFloat(), A4_LANDSCAPE_H.toFloat(), pageNumber, profile.plantName)
        document.finishPage(page)
    }

    // =========================================================================
    // VOLET 3 : PLANNING PRÉVISIONNEL GANTT 24 MOIS + SIGNATAIRES (A4 PAYSAGE)
    // =========================================================================
    private fun drawPredictivePlanningPages(
        document: PdfDocument,
        startingPageNumber: Int,
        profile: PlantProfile,
        matrix: PlanningMatrix,
        options: PdfExportOptions
    ): Int {
        var currentPage = startingPageNumber

        val primarySections = listOf(GanttSection.GTG, GanttSection.SDMO, GanttSection.TURBO)
        val auxiliaryRows = matrix.rows.filter { it.section == GanttSection.AUXILIARY }
        val hasAuxPage = auxiliaryRows.isNotEmpty()

        currentPage++
        drawSinglePlanningLandscapePage(
            document = document,
            pageNumber = currentPage,
            profile = profile,
            matrix = matrix,
            sectionsToRender = primarySections,
            bannerTitle = if (hasAuxPage) {
                "Planning prévisionnel des grands travaux d'entretien — Groupes & Turbos (1/2)"
            } else {
                "Planning prévisionnel des grands travaux d'entretien de la centrale électrique"
            },
            intervalFooterNote = "SDMO / MITSUBISHI (2 000 h / trim.) : M2=2000h | M4=4000h | M6=6000h | M8=8000h majeur | 2M8=16000h | 3M8=24000h    •    GTG / HYUNDAI (3 000 h / 4 mois) : 3000h mineur | 6000h inter. | 12000h/24000h/60000h+ majeur",
            thirdColHeader = "Observation",
            useReferenceForThirdCol = false,
            options = options
        )

        if (hasAuxPage) {
            currentPage++
            drawSinglePlanningLandscapePage(
                document = document,
                pageNumber = currentPage,
                profile = profile,
                matrix = matrix,
                sectionsToRender = listOf(GanttSection.AUXILIARY),
                bannerTitle = "Planning prévisionnel d'entretien — Auxiliaires & Compresseurs (2/2)",
                intervalFooterNote = "AUXILIAIRES & COMPRESSEURS : paliers horaires configurables par machine (défaut 2 000 h mineur | 4 000 h intermédiaire | 8 000 h majeur) — Compteurs fixes ou à l'arrêt gérés par saisie manuelle.",
                thirdColHeader = "Paliers / Obs.",
                useReferenceForThirdCol = true,
                options = options
            )
        }

        return currentPage
    }

    private fun drawSinglePlanningLandscapePage(
        document: PdfDocument,
        pageNumber: Int,
        profile: PlantProfile,
        matrix: PlanningMatrix,
        sectionsToRender: List<GanttSection>,
        bannerTitle: String,
        intervalFooterNote: String,
        thirdColHeader: String,
        useReferenceForThirdCol: Boolean,
        options: PdfExportOptions
    ) {
        val pageInfo = PdfDocument.PageInfo.Builder(A4_LANDSCAPE_W, A4_LANDSCAPE_H, pageNumber).create()
        val page = document.startPage(pageInfo)
        val canvas = page.canvas

        val margin = 16f
        val contentW = A4_LANDSCAPE_W - margin * 2
        var y = margin

        // Top metadata strip
        canvas.drawText(profile.plantName.uppercase(Locale.FRANCE), margin, y + 10f, paintText(9f, colorTextDark, bold = true))
        val periodText = "${matrix.startYear} - ${matrix.endYear}"
        canvas.drawText(
            periodText,
            margin + contentW / 2f,
            y + 10f,
            paintText(10f, colorTextDark, bold = true).apply { textAlign = Paint.Align.CENTER }
        )
        canvas.drawText(
            options.reportDate,
            margin + contentW,
            y + 10f,
            paintText(9f, colorTextDark).apply { textAlign = Paint.Align.RIGHT }
        )
        y += 15f

        // Yellow title bar matching official NOCIBE Page 2
        canvas.drawRect(margin, y, margin + contentW, y + 20f, Paint().apply { color = Color.rgb(255, 240, 150) })
        canvas.drawRect(margin, y, margin + contentW, y + 20f, paintStroke(0.7f, colorPrimary))
        canvas.drawText(
            bannerTitle,
            margin + contentW / 2f,
            y + 14f,
            paintText(11f, Color.BLACK, bold = true).apply { textAlign = Paint.Align.CENTER }
        )
        y += 23f

        val years = matrix.years.take(2)
        val totalMonths = years.size * 12
        val leftEqW = 72f
        val leftHoursW = 46f
        val leftObsW = 72f
        val leftTotalW = leftEqW + leftHoursW + leftObsW
        val gridW = contentW - leftTotalW
        val monthW = gridW / totalMonths.toFloat()

        val borderP = paintStroke(0.5f, Color.rgb(60, 70, 85))
        val tinyBold = paintText(6.5f, Color.BLACK, bold = true)
        val tinyCenter = paintText(6.2f, Color.BLACK, bold = true).apply { textAlign = Paint.Align.CENTER }
        val tinyRegular = paintText(6.0f, colorTextDark)

        // Year headers row
        canvas.drawRect(margin, y, margin + leftTotalW, y + 13f, Paint().apply { color = Color.rgb(230, 236, 244) })
        canvas.drawRect(margin, y, margin + leftTotalW, y + 13f, borderP)
        canvas.drawText("Équipements / Relevé ${options.reportDate}", margin + 3f, y + 9.5f, tinyBold)

        years.forEachIndexed { yIdx, yr ->
            val x0 = margin + leftTotalW + yIdx * 12 * monthW
            val x1 = x0 + 12 * monthW
            canvas.drawRect(x0, y, x1, y + 13f, Paint().apply { color = Color.rgb(218, 229, 242) })
            canvas.drawRect(x0, y, x1, y + 13f, borderP)
            canvas.drawText(yr.toString(), (x0 + x1) / 2f, y + 9.5f, paintText(8f, Color.BLACK, bold = true).apply { textAlign = Paint.Align.CENTER })
        }
        y += 13f

        // Subheader row (columns + 24 months)
        val subH = 12f
        canvas.drawRect(margin, y, margin + leftTotalW, y + subH, Paint().apply { color = Color.rgb(240, 244, 249) })
        canvas.drawRect(margin, y, margin + leftEqW, y + subH, borderP)
        canvas.drawRect(margin + leftEqW, y, margin + leftEqW + leftHoursW, y + subH, borderP)
        canvas.drawRect(margin + leftEqW + leftHoursW, y, margin + leftTotalW, y + subH, borderP)
        canvas.drawText("Machine", margin + 3f, y + 8.5f, tinyBold)
        canvas.drawText("Heures", margin + leftEqW + 3f, y + 8.5f, tinyBold)
        canvas.drawText(thirdColHeader, margin + leftEqW + leftHoursW + 3f, y + 8.5f, tinyBold)

        var mx = margin + leftTotalW
        years.forEach { _ ->
            for (m in 1..12) {
                canvas.drawRect(mx, y, mx + monthW, y + subH, Paint().apply { color = Color.rgb(240, 244, 249) })
                canvas.drawRect(mx, y, mx + monthW, y + subH, borderP)
                canvas.drawText(MaintenanceScheduleEngine.monthNameShort(m).take(3), mx + monthW / 2f, y + 8.5f, tinyCenter)
                mx += monthW
            }
        }
        y += subH

        // Rows grouped by section
        val grouped = sectionsToRender.map { sec -> sec to matrix.rows.filter { it.section == sec } }
        val totalRowsOnPage = grouped.sumOf { it.second.size }.coerceAtLeast(1)
        val rowH = if (totalRowsOnPage <= 12) 19f else 15.2f
        val sectionH = 11.5f

        grouped.forEach { (section, sectionRows) ->
            if (sectionRows.isEmpty()) return@forEach
            canvas.drawRect(margin, y, margin + contentW, y + sectionH, Paint().apply { color = Color.rgb(215, 225, 238) })
            canvas.drawRect(margin, y, margin + contentW, y + sectionH, borderP)
            canvas.drawText(
                section.titleFr,
                margin + leftTotalW + gridW / 2f,
                y + 8.5f,
                paintText(7f, colorPrimary, bold = true).apply { textAlign = Paint.Align.CENTER }
            )
            y += sectionH

            sectionRows.forEach { row ->
                canvas.drawRect(margin, y, margin + leftEqW, y + rowH, borderP)
                canvas.drawRect(margin + leftEqW, y, margin + leftEqW + leftHoursW, y + rowH, borderP)
                canvas.drawRect(margin + leftEqW + leftHoursW, y, margin + leftTotalW, y + rowH, borderP)

                val textBaseline = y + (rowH / 2f) + 2.5f
                val thirdColValue = if (useReferenceForThirdCol) {
                    "${row.referenceHoursText} • ${row.obsText}"
                } else {
                    row.obsText
                }
                canvas.drawText(ellipsize(row.displayName, leftEqW - 5f, tinyBold), margin + 3f, textBaseline, tinyBold)
                canvas.drawText(ellipsize(row.currentHoursText, leftHoursW - 4f, tinyRegular), margin + leftEqW + 2.5f, textBaseline, tinyRegular)
                canvas.drawText(ellipsize(thirdColValue, leftObsW - 4f, tinyRegular), margin + leftEqW + leftHoursW + 2.5f, textBaseline, tinyRegular)

                var cellX = margin + leftTotalW
                years.forEach { yr ->
                    for (m in 1..12) {
                        val cell = row.cells[yr to m]
                        val bg = when (cell?.cellType) {
                            GanttCellType.OVERDUE -> colorRedBadge
                            GanttCellType.MAJOR -> colorYellowBadge
                            GanttCellType.DONE -> colorGreenBadge
                            GanttCellType.INTERMEDIATE -> colorBlueBadge
                            GanttCellType.MINOR -> Color.WHITE
                            else -> Color.rgb(245, 247, 250)
                        }
                        canvas.drawRect(cellX, y, cellX + monthW, y + rowH, Paint().apply { color = bg })
                        canvas.drawRect(cellX, y, cellX + monthW, y + rowH, borderP)
                        if (cell != null) {
                            val txtColor = if (cell.cellType == GanttCellType.OVERDUE || cell.cellType == GanttCellType.INTERMEDIATE) {
                                Color.WHITE
                            } else {
                                Color.BLACK
                            }
                            val p = paintText(5.6f, txtColor, bold = true).apply { textAlign = Paint.Align.CENTER }
                            canvas.drawText(ellipsize(cell.label, monthW - 2f, p), cellX + monthW / 2f, textBaseline, p)
                        }
                        cellX += monthW
                    }
                }
                y += rowH
            }
        }

        y += 6f

        // Legend bar (Code couleur)
        val legendItems = listOf(
            "Imminent / Retard" to colorRedBadge,
            "Entretien majeur" to colorYellowBadge,
            "Déjà effectué" to colorGreenBadge,
            "Intermédiaire" to colorBlueBadge,
            "Mineur" to Color.WHITE
        )
        var lx = margin
        canvas.drawText("Code couleur :", lx, y + 9f, tinyBold)
        lx += 58f
        legendItems.forEach { (label, col) ->
            canvas.drawRect(lx, y + 1f, lx + 12f, y + 10f, Paint().apply { color = col })
            canvas.drawRect(lx, y + 1f, lx + 12f, y + 10f, borderP)
            canvas.drawText(label, lx + 15f, y + 8.5f, tinyRegular)
            lx += 82f
        }
        y += 14f

        canvas.drawText(
            ellipsize(intervalFooterNote, contentW, paintText(6.2f, colorTextMuted)),
            margin,
            y + 8f,
            paintText(6.2f, colorTextMuted)
        )
        y += 14f

        // Official Signatories & Diffusion footer boxes
        val sigList = profile.signatories.map { SignatoryEntry.decode(it) }.take(5)
        val diffW = 92f
        val sigAreaW = contentW - diffW - 8f
        val sigBoxCount = sigList.size.coerceAtLeast(1)
        val sigGap = 6f
        val sigW = (sigAreaW - sigGap * (sigBoxCount - 1)) / sigBoxCount
        val boxH = (A4_LANDSCAPE_H - y - 16f).coerceIn(42f, 64f)

        sigList.forEachIndexed { idx, sig ->
            val bx = margin + idx * (sigW + sigGap)
            canvas.drawRect(bx, y, bx + sigW, y + boxH, borderP)
            canvas.drawLine(bx, y + 15f, bx + sigW, y + 15f, borderP)
            val roleP = paintText(6.3f, Color.BLACK, bold = true).apply { textAlign = Paint.Align.CENTER }
            val nameP = paintText(7.2f, colorPrimary, bold = true).apply { textAlign = Paint.Align.CENTER }
            canvas.drawText(ellipsize(sig.role, sigW - 6f, roleP), bx + sigW / 2f, y + 10.5f, roleP)
            canvas.drawText(ellipsize(sig.name, sigW - 6f, nameP), bx + sigW / 2f, y + boxH - 8f, nameP)
        }

        // Diffusion box
        val dx = margin + sigAreaW + 8f
        canvas.drawRect(dx, y, dx + diffW, y + boxH, borderP)
        canvas.drawLine(dx, y + 13f, dx + diffW, y + 13f, borderP)
        canvas.drawText("DIFFUSION", dx + diffW / 2f, y + 9.5f, paintText(6.5f, Color.BLACK, bold = true).apply { textAlign = Paint.Align.CENTER })
        var dy = y + 22f
        profile.diffusionList.take(5).forEach { dest ->
            canvas.drawText(ellipsize(dest, diffW - 8f, tinyRegular), dx + 4f, dy, tinyRegular)
            dy += 8.5f
        }

        document.finishPage(page)
    }

    // =========================================================================
    // VOLET 4 : COMMANDES EN COURS POUR GTG ET SDMO (A4 PORTRAIT - PAGE 3)
    // =========================================================================
    private fun drawPurchaseOrdersPage(
        document: PdfDocument,
        pageNumber: Int,
        profile: PlantProfile,
        orders: List<PurchaseOrder>,
        options: PdfExportOptions,
        partIndex: Int,
        totalParts: Int
    ) {
        val pageInfo = PdfDocument.PageInfo.Builder(A4_PORTRAIT_W, A4_PORTRAIT_H, pageNumber).create()
        val page = document.startPage(pageInfo)
        val canvas = page.canvas

        val margin = 28f
        val contentW = A4_PORTRAIT_W - margin * 2
        var y = margin

        canvas.drawRect(margin, y, margin + contentW, y + 28f, Paint().apply { color = colorOrderHeader })
        canvas.drawRect(margin, y, margin + contentW, y + 28f, paintStroke(0.7f, colorBorder))
        val title = if (totalParts > 1) {
            "Commandes en cours pour GTG et SDMO ($partIndex/$totalParts)"
        } else {
            "Commandes en cours pour GTG et SDMO"
        }
        canvas.drawText(
            title,
            margin + contentW / 2f,
            y + 18f,
            paintText(12.5f, Color.BLACK, bold = true).apply { textAlign = Paint.Align.CENTER }
        )
        y += 32f
        canvas.drawText("${profile.plantName}  •  Mise à jour : ${options.reportDate}", margin, y + 8f, paintText(8.5f, colorTextMuted))
        y += 14f

        val widths = floatArrayOf(28f, 64f, 88f, 240f, contentW - 420f)
        val headers = listOf("N°", "DA", "Commandes", "Désignations", "Observations / Statut")
        val rowH = 21f
        val borderP = paintStroke(0.6f, colorBorder)

        canvas.drawRect(margin, y, margin + contentW, y + rowH, Paint().apply { color = Color.rgb(200, 218, 175) })
        var cx = margin
        val headP = paintText(8.5f, Color.BLACK, bold = true)
        headers.forEachIndexed { i, h ->
            canvas.drawRect(cx, y, cx + widths[i], y + rowH, borderP)
            canvas.drawText(h, cx + 4f, y + 14f, headP)
            cx += widths[i]
        }
        y += rowH

        val cellP = paintText(8f, colorTextDark)
        orders.forEachIndexed { idx, po ->
            val bg = if (idx % 2 == 0) colorOrderRowEven else colorOrderRowOdd
            val statusObs = if (po.observation.isNotBlank() && !po.observation.equals("n/d", ignoreCase = true)) {
                "${po.statusEnum.labelFr} (${po.observation})"
            } else {
                po.statusEnum.labelFr
            }
            val vals = listOf(
                po.orderNumber.toString(),
                po.daNumber.ifBlank { "n/d" },
                po.lcNumber.ifBlank { "n/d" },
                po.designation,
                statusObs
            )
            cx = margin
            vals.forEachIndexed { colIdx, text ->
                canvas.drawRect(cx, y, cx + widths[colIdx], y + rowH, Paint().apply { color = bg })
                canvas.drawRect(cx, y, cx + widths[colIdx], y + rowH, borderP)
                val p = if (colIdx == 4) {
                    val col = when (po.statusEnum) {
                        OrderStatus.LIVRE -> Color.rgb(21, 128, 61)
                        OrderStatus.ANNULE -> colorRedBadge
                        OrderStatus.CONFIRME -> colorPrimary
                        OrderStatus.PARTIEL -> Color.rgb(180, 83, 9)
                        OrderStatus.EN_ATTENTE -> colorTextMuted
                    }
                    paintText(7.8f, col, bold = true)
                } else {
                    cellP
                }
                canvas.drawText(ellipsize(text, widths[colIdx] - 8f, p), cx + 4f, y + 14f, p)
                cx += widths[colIdx]
            }
            y += rowH
        }

        drawFooter(canvas, A4_PORTRAIT_W.toFloat(), A4_PORTRAIT_H.toFloat(), pageNumber, profile.plantName)
        document.finishPage(page)
    }

    // =========================================================================
    // VOLET 5 : LISTE DES SITUATIONS & DÉFAUTS OBSERVÉS (A4 PORTRAIT - PAGE 4)
    // =========================================================================
    private fun drawDefectsPage(
        document: PdfDocument,
        pageNumber: Int,
        profile: PlantProfile,
        defects: List<DefectRecord>,
        options: PdfExportOptions,
        partIndex: Int,
        totalParts: Int
    ) {
        val pageInfo = PdfDocument.PageInfo.Builder(A4_PORTRAIT_W, A4_PORTRAIT_H, pageNumber).create()
        val page = document.startPage(pageInfo)
        val canvas = page.canvas

        val margin = 28f
        val contentW = A4_PORTRAIT_W - margin * 2
        var y = margin

        canvas.drawText(
            "Centrale de production électrique",
            margin + contentW / 2f,
            y + 14f,
            paintText(13f, colorPrimary, bold = true).apply { textAlign = Paint.Align.CENTER }
        )
        y += 26f
        canvas.drawText("Date : ${options.reportDate}", margin, y, paintText(9f, Color.BLACK, bold = true))
        y += 14f
        val subtitle = if (totalParts > 1) {
            "Liste des situations des équipements de la centrale observées à ce jour ($partIndex/$totalParts)"
        } else {
            "Liste des situations des équipements de la centrale de production électrique observées à ce jour."
        }
        canvas.drawText(
            subtitle,
            margin + contentW / 2f,
            y,
            paintText(8.5f, colorRedBadge, bold = true).apply { textAlign = Paint.Align.CENTER }
        )
        y += 12f

        val widths = floatArrayOf(30f, 82f, 232f, 95f, contentW - 439f)
        val headers = listOf("Ordre", "Équipements", "Défauts", "Services", "Statut / Obs.")
        val headerH = 22f
        val borderP = paintStroke(0.6f, colorBorder)

        canvas.drawRect(margin, y, margin + contentW, y + headerH, Paint().apply { color = Color.rgb(232, 236, 242) })
        var cx = margin
        val headP = paintText(8.3f, Color.BLACK, bold = true)
        headers.forEachIndexed { i, h ->
            canvas.drawRect(cx, y, cx + widths[i], y + headerH, borderP)
            canvas.drawText(h, cx + 4f, y + 14f, headP)
            cx += widths[i]
        }
        y += headerH

        val cellP = paintText(7.8f, colorTextDark)
        val serviceP = paintText(7.8f, colorPrimary)

        defects.forEachIndexed { idx, def ->
            val descLines = wrapText(def.description, widths[2] - 8f, cellP, maxLines = 3)
            val rowH = maxOf(24f, descLines.size * 11f + 10f)
            val bg = if (idx % 2 == 0) Color.WHITE else Color.rgb(242, 245, 250)

            cx = margin
            widths.forEach { w ->
                canvas.drawRect(cx, y, cx + w, y + rowH, Paint().apply { color = bg })
                canvas.drawRect(cx, y, cx + w, y + rowH, borderP)
                cx += w
            }

            canvas.drawText(def.orderNumber.toString(), margin + 8f, y + 14f, cellP)
            canvas.drawText(ellipsize(def.equipmentName, widths[1] - 8f, paintText(7.8f, colorTextDark, bold = true)), margin + widths[0] + 4f, y + 14f, paintText(7.8f, colorTextDark, bold = true))

            var ly = y + 12f
            descLines.forEach { line ->
                canvas.drawText(line, margin + widths[0] + widths[1] + 4f, ly, cellP)
                ly += 10.5f
            }

            canvas.drawText(
                ellipsize(def.service, widths[3] - 8f, serviceP),
                margin + widths[0] + widths[1] + widths[2] + 4f,
                y + 14f,
                serviceP
            )

            val obsCombined = buildString {
                append(def.statusEnum.labelFr)
                if (def.observation.isNotBlank()) append(" — ${def.observation}")
            }
            val statusColor = when (def.statusEnum) {
                DefectStatus.RESOLU -> Color.rgb(21, 128, 61)
                DefectStatus.EN_COURS -> Color.rgb(180, 83, 9)
                DefectStatus.OUVERT -> colorRedBadge
            }
            val obsP = paintText(7.4f, statusColor, bold = true)
            val obsLines = wrapText(obsCombined, widths[4] - 8f, obsP, maxLines = 2)
            var oy = y + 12f
            obsLines.forEach { line ->
                canvas.drawText(line, margin + widths[0] + widths[1] + widths[2] + widths[3] + 4f, oy, obsP)
                oy += 10f
            }

            y += rowH
        }

        drawFooter(canvas, A4_PORTRAIT_W.toFloat(), A4_PORTRAIT_H.toFloat(), pageNumber, profile.plantName)
        document.finishPage(page)
    }

    private fun drawKpiBox(
        canvas: Canvas,
        x: Float,
        y: Float,
        w: Float,
        h: Float,
        label: String,
        value: String,
        accentColor: Int
    ) {
        canvas.drawRoundRect(RectF(x, y, x + w, y + h), 5f, 5f, Paint().apply { color = Color.rgb(246, 248, 252) })
        canvas.drawRoundRect(RectF(x, y, x + w, y + h), 5f, 5f, paintStroke(0.7f, Color.rgb(205, 215, 228)))
        canvas.drawRect(x, y + 4f, x + 3.5f, y + h - 4f, Paint().apply { color = accentColor })
        canvas.drawText(label, x + 9f, y + 13f, paintText(6.8f, colorTextMuted, bold = true))
        canvas.drawText(value, x + 9f, y + 30f, paintText(14f, accentColor, bold = true, mono = true))
    }

    private fun drawFooter(canvas: Canvas, pageW: Float, pageH: Float, pageNumber: Int, plantName: String) {
        val p = paintText(7.5f, colorTextMuted)
        canvas.drawLine(28f, pageH - 26f, pageW - 28f, pageH - 26f, paintStroke(0.5f, Color.rgb(210, 218, 228)))
        canvas.drawText("$plantName — Rapport technique généré automatiquement", 28f, pageH - 14f, p)
        val rightP = paintText(7.5f, colorTextMuted).apply { textAlign = Paint.Align.RIGHT }
        canvas.drawText("Page $pageNumber", pageW - 28f, pageH - 14f, rightP)
    }

    private fun paintText(size: Float, color: Int, bold: Boolean = false, mono: Boolean = false): Paint =
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textSize = size
            this.color = color
            typeface = when {
                mono && bold -> Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
                mono -> Typeface.MONOSPACE
                bold -> Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
                else -> Typeface.SANS_SERIF
            }
        }

    private fun paintStroke(width: Float, color: Int): Paint =
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = width
            this.color = color
        }

    private fun ellipsize(text: String, maxWidth: Float, paint: Paint): String {
        if (paint.measureText(text) <= maxWidth) return text
        var end = text.length
        while (end > 1 && paint.measureText(text.substring(0, end) + "…") > maxWidth) {
            end--
        }
        return text.substring(0, end) + "…"
    }

    private fun wrapText(text: String, maxWidth: Float, paint: Paint, maxLines: Int): List<String> {
        val words = text.split(Regex("\\s+")).filter { it.isNotEmpty() }
        if (words.isEmpty()) return listOf("")
        val lines = mutableListOf<String>()
        var current = StringBuilder()
        for (word in words) {
            val candidate = if (current.isEmpty()) word else "$current $word"
            if (paint.measureText(candidate) <= maxWidth) {
                current = StringBuilder(candidate)
            } else {
                if (current.isNotEmpty()) {
                    lines += current.toString()
                    if (lines.size >= maxLines) break
                }
                current = StringBuilder(word)
            }
        }
        if (lines.size < maxLines && current.isNotEmpty()) {
            lines += current.toString()
        }
        if (lines.size == maxLines && words.joinToString(" ").length > lines.joinToString(" ").length) {
            lines[maxLines - 1] = ellipsize(lines[maxLines - 1], maxWidth, paint)
        }
        return lines
    }

    private fun todayFr(): String = SimpleDateFormat("dd/MM/yyyy", Locale.FRANCE).format(Date())
}
