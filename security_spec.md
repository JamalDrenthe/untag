# Security Specification (`firestore.rules`)

## Phase 0: Data Invariants
1. A user profile at `/profiles/{uid}` is strictly private to `uid` (`request.auth.uid == uid`), starts with `credits == 5`, `totalUntagged == 0`, `storageUsedBytes == 0`, `storageQuotaBytes == 524288000` (500 MB), and no pre-verified `paymentCard`.
2. `storageUsedBytes` must remain `>= 0` and `<= storageQuotaBytes`, all category byte counters (`storageMusicBytes`, `storageBeeldBytes`, `storageZipBytes`) must stay bounded within `0..storageQuotaBytes`, and category counts/byte deltas must match `totalUntagged` and `storageUsedBytes` on Music/Beeld/Zip writes and deletes.
3. Every item in `/users/{uid}/untagged/{trackId}` must carry `uid == uid`, a valid `format` in `['mp3', 'wav', 'jpg', 'jpeg', 'png', 'pdf', 'mp4', 'zip']`, `sizeBytes <= 104857600`, bounded optional fields/maps (`duration`, `bpm`, `initialkey`, `camelotKey`, `displayKey`, `writtenTags`, `summary`, `audioInfo`), and must exist alongside an atomic parent profile update (`existsAfter(/profiles/{uid})`).
4. Every entry in `/users/{uid}/transactions/{txId}` is immutable (`update`, `delete` denied), validates `uid == uid`, `packageId`, `amountEur`, `paymentProvider`, strictly pairs `type` with exact `creditsDelta`, and binds `balanceAfter == getAfter(/profiles/{uid}).data.credits`.
5. All writes require verified user authentication (`request.auth != null && request.auth.token.email_verified == true`), card verification requires an existing pending card, and all document IDs match `^[a-zA-Z0-9_-]+$` (`<= 128` chars).

## The "Dirty Dozen" Payloads (Expected `PERMISSION_DENIED`)
1. **Unverified email write**: `create` on `/profiles/{uid}` when `request.auth.token.email_verified == false`.
2. **Cross-user profile read/write**: User `alice` reading or writing `/profiles/bob` or `/users/bob/untagged/item1`.
3. **Self-assigned free credits on create**: `create` on `/profiles/{uid}` with `credits: 999`.
4. **Infinite storage quota spoofing**: `create` or `update` on `/profiles/{uid}` setting `storageQuotaBytes: 999999999999`.
5. **Shadow ghost field**: `update` on `/profiles/{uid}` injecting `{ isAdmin: true }` or `{ role: 'superuser' }`.
6. **Credit bypass on Music untag**: Updating `totalMusicCleaned` while incrementing or preserving `credits` instead of `credits - 1`.
7. **Storage quota overflow**: Creating an untagged record whose write pushes `storageUsedBytes > storageQuotaBytes`.
8. **Double card verification bonus**: Updating `credits == old + 5` when `cardVerificationBonusGranted` is already `true`.
9. **Unsupported format injection**: Creating `/users/{uid}/untagged/bad1` with `format: 'exe'` or `sizeBytes: 200000000`.
10. **ID poisoning**: Writing `/users/{uid}/untagged/../../../admin` or a 1,500-character document ID.
11. **Array flooding**: Creating an untagged doc with `removedDirtyTags` containing `> 60` items.
12. **Transaction tampering**: Attempting `update` or `delete` on `/users/{uid}/transactions/{txId}` or creating `type: 'untag_track'` with `creditsDelta: +100`.
