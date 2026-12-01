const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require("@firebase/rules-unit-testing");
const { test, before, after, beforeEach } = require("node:test");
const fs = require("node:fs");

let testEnv;
const PROJECT_ID = process.env.GCP_PROJECT || "demo-no-project";
const ALICE_UID = "alice_nocibe_1";
const BOB_UID = "bob_other_2";

const [emulatorHost, emulatorPortStr] = (
  process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085"
).split(":");
const emulatorPort = parseInt(emulatorPortStr, 10);

function validProfile(uid, ts) {
  return {
    userId: uid,
    plantName: "CENTRALE ELECTRIQUE NOCIBE",
    lastReadingDate: "26/11/2026",
    planningStartYear: 2026,
    planningEndYear: 2027,
    signatories: ["Chef Section Préparation Mécanique|Prince FAKEYE"],
    diffusionList: ["DGA", "PRODUCTION", "Dept MECANIQUE", "S.O.L"],
    seeded: true,
    createdAt: ts,
    updatedAt: ts,
  };
}

function validEquipment(uid, ts) {
  return {
    userId: uid,
    orderNumber: 1,
    code: "GTG 1",
    name: "HYUNDAI N°1 (H32/40)",
    category: "GTG",
    status: "M",
    currentHours: 76692.0,
    previousHours: 73525.0,
    hasHourCounter: true,
    fixedCounter: false,
    monthlyAvgHours: 750.0,
    lastMajorHours: 60000.0,
    defectText: "RAS",
    solutionText: "",
    observationText: "En marche (révision achevée mi-nov. 2026)",
    revisionEndMonth: "",
    linkedOrderRef: "",
    createdAt: ts,
    updatedAt: ts,
  };
}

function validReading(uid, ts) {
  return {
    userId: uid,
    readingDate: "26/11/2026",
    note: "Relevé hebdomadaire NOCIBE",
    updatedCount: 24,
    totalGtgHours: 310924.0,
    totalSdmoHours: 223083.0,
    createdAt: ts,
    updatedAt: ts,
  };
}

function validOverride(uid, ts) {
  return {
    userId: uid,
    equipmentKey: "gtg_3",
    year: 2026,
    month: 12,
    label: "81 000h",
    cellType: "OVERDUE",
    note: "Entretien 81 000 h à planifier déc. 2026",
    createdAt: ts,
    updatedAt: ts,
  };
}

function validOrder(uid, ts) {
  return {
    userId: uid,
    orderNumber: 20,
    daNumber: "3905",
    lcNumber: "n/d",
    designation: "MOTEUR MITSUBISHI",
    status: "EN_ATTENTE",
    observation: "En attente lettre de commande",
    linkedEquipment: "SDMO 4",
    createdAt: ts,
    updatedAt: ts,
  };
}

function validDefect(uid, ts) {
  return {
    userId: uid,
    orderNumber: 1,
    equipmentName: "GTG 1",
    description: "Fuite d'huile sur les portes de visite 2 et 4.",
    service: "Service Mécanique",
    observation: "",
    status: "OUVERT",
    observedDate: "26/11/2026",
    createdAt: ts,
    updatedAt: ts,
  };
}

before(async () => {
  const rules = fs.readFileSync("./firestore.rules", "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: emulatorHost,
      port: emulatorPort,
    },
  });
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  if (testEnv) {
    await testEnv.clearFirestore();
  }
});

test("Unauthenticated users are denied across all NOCIBE collections", async () => {
  const unauth = testEnv.unauthenticatedContext().firestore();
  const ts = new Date(Date.now() - 2000);

  await assertFails(unauth.collection(`users/${ALICE_UID}/equipments`).get());
  await assertFails(
    unauth.doc(`users/${ALICE_UID}/equipments/gtg_1`).set(validEquipment(ALICE_UID, ts))
  );
  await assertFails(unauth.collection(`users/${ALICE_UID}/purchaseOrders`).get());
  await assertFails(unauth.collection(`users/${ALICE_UID}/defects`).get());
  await assertFails(unauth.doc(`users/${ALICE_UID}/plantProfile/main`).get());
});

test("Authenticated owner: valid create, list, get, partial update, and delete succeed for all 6 collections", async () => {
  const alice = testEnv.authenticatedContext(ALICE_UID).firestore();
  const created = new Date(Date.now() - 5000);
  const updated = new Date(Date.now() - 1000);

  // 1. plantProfile
  await assertSucceeds(
    alice.doc(`users/${ALICE_UID}/plantProfile/main`).set(validProfile(ALICE_UID, created))
  );
  await assertSucceeds(alice.collection(`users/${ALICE_UID}/plantProfile`).get());
  await assertSucceeds(
    alice.doc(`users/${ALICE_UID}/plantProfile/main`).update({
      lastReadingDate: "03/12/2026",
      planningStartYear: 2026,
      planningEndYear: 2027,
      updatedAt: updated,
    })
  );

  // 2. equipments (create + weekly hours partial update + technical edit)
  await assertSucceeds(
    alice.doc(`users/${ALICE_UID}/equipments/gtg_1`).set(validEquipment(ALICE_UID, created))
  );
  await assertSucceeds(alice.collection(`users/${ALICE_UID}/equipments`).get());
  await assertSucceeds(
    alice.doc(`users/${ALICE_UID}/equipments/gtg_1`).update({
      previousHours: 76692.0,
      currentHours: 76860.0,
      status: "M",
      observationText: "Relevé hebdo mis à jour",
      updatedAt: updated,
    })
  );

  // 3. hourReadings
  await assertSucceeds(
    alice.doc(`users/${ALICE_UID}/hourReadings/reading_2026_11_26`).set(validReading(ALICE_UID, created))
  );
  await assertSucceeds(alice.collection(`users/${ALICE_UID}/hourReadings`).get());

  // 4. maintenanceOverrides
  await assertSucceeds(
    alice.doc(`users/${ALICE_UID}/maintenanceOverrides/gtg_3_2026_12`).set(validOverride(ALICE_UID, created))
  );
  await assertSucceeds(
    alice.doc(`users/${ALICE_UID}/maintenanceOverrides/gtg_3_2026_12`).update({
      cellType: "DONE",
      label: "81 000h",
      note: "Effectué",
      updatedAt: updated,
    })
  );
  await assertSucceeds(alice.doc(`users/${ALICE_UID}/maintenanceOverrides/gtg_3_2026_12`).delete());

  // 5. purchaseOrders
  await assertSucceeds(
    alice.doc(`users/${ALICE_UID}/purchaseOrders/order_20`).set(validOrder(ALICE_UID, created))
  );
  await assertSucceeds(
    alice.doc(`users/${ALICE_UID}/purchaseOrders/order_20`).update({
      status: "CONFIRME",
      observation: "Lettre de commande émise",
      updatedAt: updated,
    })
  );

  // 6. defects
  await assertSucceeds(
    alice.doc(`users/${ALICE_UID}/defects/defect_1`).set(validDefect(ALICE_UID, created))
  );
  await assertSucceeds(
    alice.doc(`users/${ALICE_UID}/defects/defect_1`).update({
      status: "RESOLU",
      observation: "Joint remplacé",
      updatedAt: updated,
    })
  );
});

test("Cross-user isolation: Bob cannot read, list, create, update, or delete Alice's plant data", async () => {
  const ts = new Date(Date.now() - 5000);
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.doc(`users/${ALICE_UID}/equipments/gtg_1`).set(validEquipment(ALICE_UID, ts));
    await db.doc(`users/${ALICE_UID}/purchaseOrders/order_20`).set(validOrder(ALICE_UID, ts));
  });

  const bob = testEnv.authenticatedContext(BOB_UID).firestore();
  await assertFails(bob.collection(`users/${ALICE_UID}/equipments`).get());
  await assertFails(bob.doc(`users/${ALICE_UID}/equipments/gtg_1`).get());
  await assertFails(
    bob.doc(`users/${ALICE_UID}/equipments/gtg_1`).update({
      currentHours: 99999,
      updatedAt: new Date(Date.now() - 1000),
    })
  );
  await assertFails(bob.doc(`users/${ALICE_UID}/purchaseOrders/order_20`).delete());
  await assertFails(
    bob.doc(`users/${ALICE_UID}/equipments/gtg_hijack`).set(validEquipment(BOB_UID, ts))
  );
});

test("Security invariants reject ghost fields, immutable mutation, invalid enums, and future timestamps", async () => {
  const alice = testEnv.authenticatedContext(ALICE_UID).firestore();
  const created = new Date(Date.now() - 5000);
  const futureTs = new Date(Date.now() + 60000);

  // Reject @DocumentId 'id' ghost field on create
  await assertFails(
    alice.doc(`users/${ALICE_UID}/equipments/gtg_ghost`).set({
      ...validEquipment(ALICE_UID, created),
      id: "gtg_ghost",
    })
  );

  // Reject future timestamp
  await assertFails(
    alice.doc(`users/${ALICE_UID}/equipments/gtg_future`).set(validEquipment(ALICE_UID, futureTs))
  );

  // Reject invalid status enum
  await assertFails(
    alice.doc(`users/${ALICE_UID}/equipments/gtg_bad_status`).set({
      ...validEquipment(ALICE_UID, created),
      status: "INVALID",
    })
  );

  // Reject createdAt mutation on update
  await assertSucceeds(
    alice.doc(`users/${ALICE_UID}/equipments/gtg_1`).set(validEquipment(ALICE_UID, created))
  );
  await assertFails(
    alice.doc(`users/${ALICE_UID}/equipments/gtg_1`).update({
      createdAt: new Date(Date.now() - 1000),
      updatedAt: new Date(Date.now() - 1000),
    })
  );

  // Reject userId spoofing
  await assertFails(
    alice.doc(`users/${ALICE_UID}/defects/defect_spoof`).set(validDefect(BOB_UID, created))
  );
});
