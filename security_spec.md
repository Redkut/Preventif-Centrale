# Security Specification — NOCIBE Planning Firestore Rules

## 1. Data Invariants
1. Every document lives under `/users/{userId}/...` and is exclusively readable and writable by the authenticated, email-verified user whose `request.auth.uid == userId`.
2. Unauthenticated clients (`request.auth == null`) and users with unverified emails (`request.auth.token.email_verified != true`) are denied all read/write operations.
3. All document IDs (`userId`, `stateId`, `metaId`, `chunkId`) must satisfy `^[a-zA-Z0-9_\-]+$` with length 1..128.
4. Every write enforces strict schema validation (`hasAll`, `hasOnly`, type checks, string/array size limits) and server-side timestamps (`createdAt == request.time` on create; `createdAt == existing().createdAt` and `updatedAt == request.time` on update).
5. `userId` inside every document must equal the path `{userId}` and `request.auth.uid`, and is immutable on update.
6. No unauthenticated or cross-user `list` queries are permitted; `allow list` is bound strictly to `isVerifiedOwner(userId)` and `resource.data.userId == request.auth.uid`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated read** of `/users/alice/plantState/nocibe_main`.
2. **Cross-user read**: Bob (`uid: bob`) reading `/users/alice/plantState/nocibe_main`.
3. **Unverified email write**: Alice with `email_verified: false` writing `/users/alice/plantState/nocibe_main`.
4. **Identity spoofing**: Alice creating `/users/alice/plantState/nocibe_main` with `userId: "bob"`.
5. **Shadow field injection**: Creating `plantState` with an extra ghost field `isAdmin: true`.
6. **ID poisoning**: Writing to `/users/alice/plantState/` with a 200-char or symbol-injected doc ID.
7. **Timestamp forging on create**: Providing client timestamp `createdAt` != `request.time`.
8. **Immutable field tampering on update**: Modifying `createdAt` or `userId` during update.
9. **Type poisoning on update**: Updating `equipments` to a string instead of a list.
10. **Array overflow / Denial of Wallet**: Sending `equipments` with > 300 elements or `chunkCount: 999`.
11. **Missing required keys**: Creating `sparePartsChunks/chunk_0` without `items` or `index`.
12. **Unprotected root collection access**: Reading or writing `/plant_state/nocibe_main` or `/admins/alice`.
