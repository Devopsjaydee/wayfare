# Security Specification — Wayfare Newsletter & Firebase Rules

## 1. Data Invariants
- Every document in `/newsletter_subscriptions/{subscriptionId}` must have a valid `subscriptionId` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
- Every subscriber document must carry an owner `uid` strictly matching `request.auth.uid`, and writes/reads require `request.auth != null` with `request.auth.token.email_verified == true`.
- Because `email` is PII, `get` and `list` operations on `/newsletter_subscriptions` are strictly restricted to the owning user (`resource.data.uid == request.auth.uid`) or verified admin (on `get`, never calling `exists`/`get` on `list`).
- `createdAt` and `updatedAt` must equal `request.time` on creation, `createdAt` and `uid` are immutable on update, and `updatedAt` must equal `request.time` on update.
- Updates are strictly partitioned into explicit allowlisted actions (`affectedKeys().hasOnly(['dealsAlert', 'travelUpdates', 'updatedAt'])` or `affectedKeys().hasOnly(['googleSheetSynced', 'googleSheetId', 'updatedAt'])`).

## 2. The Dirty Dozen Adversarial Payloads
1. Unauthenticated create in `/newsletter_subscriptions/sub1` -> `PERMISSION_DENIED`
2. Unverified email user (`email_verified: false`) create -> `PERMISSION_DENIED`
3. Identity spoofing (`uid != request.auth.uid`) -> `PERMISSION_DENIED`
4. Shadow/ghost field injection (`isAdmin: true`) -> `PERMISSION_DENIED`
5. Client-forged `createdAt` timestamp (`!= request.time`) -> `PERMISSION_DENIED`
6. Invalid email format or oversized email (>254 chars) -> `PERMISSION_DENIED`
7. Oversized or invalid document ID (`../../etc/passwd`) -> `PERMISSION_DENIED`
8. Cross-user PII read (`get` another user's subscription) -> `PERMISSION_DENIED`
9. Blanket collection `list` without `uid == request.auth.uid` filter -> `PERMISSION_DENIED`
10. Immutable field tampering (`uid` or `createdAt` modified on update) -> `PERMISSION_DENIED`
11. Value poisoning (`dealsAlert: "yes"` string instead of boolean on update) -> `PERMISSION_DENIED`
12. Privilege escalation write into `/admins/{uid}` -> `PERMISSION_DENIED`
