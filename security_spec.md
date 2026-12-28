# Order Monitoring Security Specification

## 1. Data Invariants

1. **Ownership Isolation**: Every `Order`, `OrderImage`, and `OrderUpdate` belongs strictly to one authenticated, email-verified user (`ownerId == request.auth.uid`). No user can read, list, create, update, or delete another user's records.
2. **Master Gate Subcollection Sync**: `OrderImage` and `OrderUpdate` documents are only accessible when their parent `/orders/{orderId}` exists (or is created in the same atomic batch via `getAfter` on create) and has `ownerId == request.auth.uid`.
3. **Progress–Status Synchronization**:
   - `progress == 0` requires `status == 'encoded'`
   - `1 <= progress <= 99` requires `status == 'in_progress'`
   - `progress == 100` requires `status == 'done_ready'`
4. **Reference Image Bounds**: Each order accepts between `0` and `5` reference images (`imageCount` in `0..5`, `slotIndex` in `1..5`). Image data URLs are strictly validated as image base64 data URLs and capped at `450000` characters (`< 450 KB`), keeping documents well under Firestore's 1 MB limit.
5. **Immutable Audit Fields**: `ownerId`, `createdAt`, and `orderCode` cannot be modified after creation. `OrderUpdate` entries are strictly append-only (no client updates allowed).
6. **Temporal Integrity**: `createdAt` on create and `updatedAt` on create/update must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Identity Spoofing on Create**: Creating `/orders/ord_1` with `ownerId: "victim_uid"` while authenticated as `attacker_uid` -> **DENIED**.
2. **Unverified Email Write**: Creating `/orders/ord_1` with `request.auth.token.email_verified == false` -> **DENIED**.
3. **Blanket List Query**: Listing `/orders` without `where('ownerId', '==', uid)` -> **DENIED**.
4. **Shadow Field Injection**: Creating `/orders/ord_1` with an extra undeclared field `isAdmin: true` -> **DENIED**.
5. **Status–Progress Mismatch**: Creating/updating an order with `progress: 25` and `status: "done_ready"` -> **DENIED**.
6. **Out-of-Bounds Progress**: Updating `progress: 150` or `progress: -5` -> **DENIED**.
7. **Image Count Overflow**: Updating `imageCount: 6` or uploading an `OrderImage` with `slotIndex: 6` -> **DENIED**.
8. **Malformed or Oversized Image Payload**: Uploading `OrderImage` with `dataUrl: "javascript:alert(1)"` or a >450 KB string -> **DENIED**.
9. **ID Poisoning**: Writing to `/orders/<150-char-junk-id>` or `/orders/bad$id!` -> **DENIED**.
10. **Immutable Field Tampering**: Updating `ownerId`, `createdAt`, or `orderCode` on an existing order -> **DENIED**.
11. **Client-Spoofed Timestamp**: Creating an order with `createdAt` set to a past client timestamp instead of `request.time` -> **DENIED**.
12. **Orphaned / Cross-Tenant Subcollection Write**: Creating `/orders/victim_order/images/img_1` or mutating an immutable `/orders/ord_1/updates/upd_1` entry -> **DENIED**.
