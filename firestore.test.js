const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require("@firebase/rules-unit-testing");
const {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp,
} = require("firebase/firestore");
const { test, before, after, beforeEach } = require("node:test");
const fs = require("node:fs");

const PROJECT_ID = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || "demo-nocibe";
const ALICE_UID = "nocibe_owner_alice";
const BOB_UID = "other_user_bob";
const [emulatorHost, emulatorPortText] = (
  process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085"
).split(":");

let testEnv;

function signedIn(uid, emailVerified = true) {
  return testEnv.authenticatedContext(uid, {
    email: `${uid}@example.test`,
    email_verified: emailVerified,
  }).firestore();
}

function plantState(uid) {
  return {
    userId: uid,
    profile: {
      plantName: "CENTRALE NOCIBE",
      lastReadingDate: "24/12/2026",
      planningStartYear: 2026,
      planningEndYear: 2027,
    },
    equipments: [{ id: "gtg_1", code: "GTG 1", currentHours: 80000 }],
    hourReadings: [],
    overrides: [],
    purchaseOrders: [],
    defects: [],
    turboUnits: [],
    sparePartsMeta: {},
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function sparePartsMeta(uid, chunkCount = 1, totalItems = 1) {
  return {
    userId: uid,
    chunkCount,
    totalItems,
    lastUpdatedAt: "2026-12-24T10:00:00.000Z",
    lastUpdatedMonth: "2026-12",
    lastImportFileName: "catalogue.json",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function sparePartsChunk(uid, index = 0, items = [{ code_article: "00001" }]) {
  return {
    userId: uid,
    index,
    items,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function equipmentPartsMeta(uid, chunkCount = 1, totalItems = 1) {
  return {
    userId: uid,
    chunkCount,
    totalItems,
    clientUpdatedAt: "2026-12-24T10:00:00.000Z",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function equipmentPartsChunk(uid, index = 0, items = [{ manufacturerRef: "REF-001" }]) {
  return {
    userId: uid,
    index,
    items,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

before(async () => {
  const rules = fs.readFileSync("./firestore.rules", "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      host: emulatorHost,
      port: Number(emulatorPortText),
      rules,
    },
  });
});

after(async () => {
  if (testEnv) await testEnv.cleanup();
});

beforeEach(async () => {
  if (testEnv) await testEnv.clearFirestore();
});

test("unauthenticated and unverified users cannot access private plant data", async () => {
  const unauthenticated = testEnv.unauthenticatedContext().firestore();
  const unverified = signedIn(ALICE_UID, false);

  await assertFails(getDoc(doc(unauthenticated, `users/${ALICE_UID}/plantState/nocibe_main`)));
  await assertFails(setDoc(
    doc(unverified, `users/${ALICE_UID}/plantState/nocibe_main`),
    plantState(ALICE_UID)
  ));
});

test("owner can create, read and update their plantState document", async () => {
  const alice = signedIn(ALICE_UID);
  const ref = doc(alice, `users/${ALICE_UID}/plantState/nocibe_main`);

  await assertSucceeds(setDoc(ref, plantState(ALICE_UID)));
  await assertSucceeds(getDoc(ref));
  await assertSucceeds(updateDoc(ref, {
    equipments: [{ id: "gtg_1", code: "GTG 1", currentHours: 80100 }],
    updatedAt: serverTimestamp(),
  }));
});

test("plantState rejects another user's identity and unexpected fields", async () => {
  const alice = signedIn(ALICE_UID);

  await assertFails(setDoc(
    doc(alice, `users/${ALICE_UID}/plantState/nocibe_main`),
    plantState(BOB_UID)
  ));
  await assertFails(setDoc(
    doc(alice, `users/${ALICE_UID}/plantState/invalid`),
    { ...plantState(ALICE_UID), admin: true }
  ));
});

test("users cannot read or modify another user's plantState", async () => {
  const alice = signedIn(ALICE_UID);
  const bob = signedIn(BOB_UID);
  const aliceRef = doc(alice, `users/${ALICE_UID}/plantState/nocibe_main`);

  await assertSucceeds(setDoc(aliceRef, plantState(ALICE_UID)));
  const bobRef = doc(bob, `users/${ALICE_UID}/plantState/nocibe_main`);
  await assertFails(getDoc(bobRef));
  await assertFails(updateDoc(bobRef, {
    updatedAt: serverTimestamp(),
    equipments: [],
  }));
});

test("owner can synchronize spare-parts catalogues, including an empty catalogue", async () => {
  const alice = signedIn(ALICE_UID);
  const metaRef = doc(alice, `users/${ALICE_UID}/sparePartsMeta/global`);
  const chunkRef = doc(alice, `users/${ALICE_UID}/sparePartsChunks/chunk_0`);

  await assertSucceeds(setDoc(metaRef, sparePartsMeta(ALICE_UID)));
  await assertSucceeds(setDoc(chunkRef, sparePartsChunk(ALICE_UID)));
  await assertSucceeds(updateDoc(metaRef, {
    chunkCount: 0,
    totalItems: 0,
    updatedAt: serverTimestamp(),
  }));
});

test("owner can synchronize equipment spare-parts catalogues", async () => {
  const alice = signedIn(ALICE_UID);

  await assertSucceeds(setDoc(
    doc(alice, `users/${ALICE_UID}/equipmentSparePartsMeta/global`),
    equipmentPartsMeta(ALICE_UID)
  ));
  await assertSucceeds(setDoc(
    doc(alice, `users/${ALICE_UID}/equipmentSparePartsChunks/chunk_0`),
    equipmentPartsChunk(ALICE_UID)
  ));
});

test("catalogue documents reject forged ownership and cross-user access", async () => {
  const alice = signedIn(ALICE_UID);
  const bob = signedIn(BOB_UID);
  const aliceMeta = doc(alice, `users/${ALICE_UID}/sparePartsMeta/global`);

  await assertFails(setDoc(aliceMeta, sparePartsMeta(BOB_UID)));
  await assertSucceeds(setDoc(aliceMeta, sparePartsMeta(ALICE_UID)));
  await assertFails(getDoc(doc(bob, `users/${ALICE_UID}/sparePartsMeta/global`)));
  await assertFails(setDoc(
    doc(alice, `users/${ALICE_UID}/equipmentSparePartsChunks/chunk_0`),
    equipmentPartsChunk(BOB_UID)
  ));
});
