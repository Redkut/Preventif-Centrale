package com.example.data

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Transaction
import androidx.room.TypeConverter
import androidx.room.TypeConverters
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase
import kotlinx.coroutines.flow.Flow
import org.json.JSONArray

class NocibeTypeConverters {
    @TypeConverter
    fun fromStringList(list: List<String>?): String {
        val array = JSONArray()
        list.orEmpty().forEach { array.put(it) }
        return array.toString()
    }

    @TypeConverter
    fun toStringList(raw: String?): List<String> {
        if (raw.isNullOrBlank()) return emptyList()
        return try {
            val array = JSONArray(raw)
            List(array.length()) { index -> array.optString(index, "") }
        } catch (_: Exception) {
            emptyList()
        }
    }
}

@Dao
interface NocibeDao {
    @Query("SELECT * FROM plant_profile WHERE id = 'main' LIMIT 1")
    fun observePlantProfile(): Flow<PlantProfile?>

    @Query("SELECT * FROM plant_profile WHERE id = 'main' LIMIT 1")
    suspend fun getPlantProfileOnce(): PlantProfile?

    @Query("SELECT * FROM equipments ORDER BY orderNumber ASC")
    fun observeEquipments(): Flow<List<Equipment>>

    @Query("SELECT * FROM hour_readings ORDER BY createdAtMillis DESC")
    fun observeHourReadings(): Flow<List<HourReading>>

    @Query("SELECT * FROM maintenance_overrides")
    fun observeMaintenanceOverrides(): Flow<List<MaintenanceOverride>>

    @Query("SELECT * FROM purchase_orders ORDER BY orderNumber ASC")
    fun observePurchaseOrders(): Flow<List<PurchaseOrder>>

    @Query("SELECT * FROM defects ORDER BY orderNumber ASC")
    fun observeDefects(): Flow<List<DefectRecord>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertPlantProfile(profile: PlantProfile)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertEquipment(equipment: Equipment)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertEquipments(equipments: List<Equipment>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertHourReading(reading: HourReading)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertOverride(override: MaintenanceOverride)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertOverrides(overrides: List<MaintenanceOverride>)

    @Query("DELETE FROM maintenance_overrides WHERE id = :overrideId")
    suspend fun deleteOverrideById(overrideId: String)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertPurchaseOrder(order: PurchaseOrder)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertPurchaseOrders(orders: List<PurchaseOrder>)

    @Query("DELETE FROM purchase_orders WHERE id = :orderId")
    suspend fun deletePurchaseOrderById(orderId: String)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertDefect(defect: DefectRecord)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertDefects(defects: List<DefectRecord>)

    @Query("DELETE FROM defects WHERE id = :defectId")
    suspend fun deleteDefectById(defectId: String)

    @Query("UPDATE plant_profile SET lastReadingDate = :readingDate, updatedAtMillis = :updatedAtMillis WHERE id = 'main'")
    suspend fun updateLastReadingDate(readingDate: String, updatedAtMillis: Long)

    @Transaction
    suspend fun seedDatabase(
        profile: PlantProfile,
        equipments: List<Equipment>,
        initialReading: HourReading,
        overrides: List<MaintenanceOverride>,
        orders: List<PurchaseOrder>,
        defects: List<DefectRecord>
    ) {
        upsertPlantProfile(profile)
        upsertEquipments(equipments)
        insertHourReading(initialReading)
        upsertOverrides(overrides)
        upsertPurchaseOrders(orders)
        upsertDefects(defects)
    }

    @Transaction
    suspend fun applyWeeklyReading(
        updatedEquipments: List<Equipment>,
        reading: HourReading,
        readingDate: String,
        updatedAtMillis: Long
    ) {
        if (updatedEquipments.isNotEmpty()) {
            upsertEquipments(updatedEquipments)
        }
        insertHourReading(reading)
        updateLastReadingDate(readingDate, updatedAtMillis)
    }
}

@Database(
    entities = [
        PlantProfile::class,
        Equipment::class,
        HourReading::class,
        MaintenanceOverride::class,
        PurchaseOrder::class,
        DefectRecord::class
    ],
    version = 2,
    exportSchema = false
)
@TypeConverters(NocibeTypeConverters::class)
abstract class NocibeDatabase : RoomDatabase() {
    abstract fun nocibeDao(): NocibeDao

    companion object {
        @Volatile
        private var INSTANCE: NocibeDatabase? = null

        val MIGRATION_1_2: Migration = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE equipments ADD COLUMN includeInPlanning INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE equipments ADD COLUMN minorIntervalHours REAL NOT NULL DEFAULT 2000.0")
                db.execSQL("ALTER TABLE equipments ADD COLUMN intermediateIntervalHours REAL NOT NULL DEFAULT 4000.0")
                db.execSQL("ALTER TABLE equipments ADD COLUMN majorIntervalHours REAL NOT NULL DEFAULT 8000.0")
                db.execSQL(
                    """
                    UPDATE equipments
                    SET includeInPlanning = 1
                    WHERE category IN ('GTG', 'SDMO')
                       OR (category IN ('AUXILIARY', 'COMPRESSOR') AND hasHourCounter = 1)
                    """.trimIndent()
                )
            }
        }

        fun getInstance(context: Context): NocibeDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    NocibeDatabase::class.java,
                    "nocibe_planning.db"
                )
                    .addMigrations(MIGRATION_1_2)
                    .build()
                    .also { INSTANCE = it }
            }
        }
    }
}
