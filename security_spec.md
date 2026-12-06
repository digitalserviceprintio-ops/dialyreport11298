# Security Specification (`users/{userId}`)

## 1. Data Invariants
- Every `/users/{userId}` document belongs exclusively to `request.auth.uid == userId`.
- Document writes (`create`, `update`) strictly require `request.auth.token.email_verified == true`.
- The `role` field is immutable and pinned to `'user'` (no client self-escalation).
- The `uid` and `createdAt` fields are immutable after creation, and `createdAt`/`updatedAt` must equal `request.time`.
- PII (`email`) cannot be read or listed by any other user (`allow list: if false`, `allow get` strictly restricted to owner).

## 2. Adversarial Payloads ("Dirty Dozen")
1. Unauthenticated write (`request.auth == null`) -> `PERMISSION_DENIED`
2. Unverified email write (`email_verified == false`) -> `PERMISSION_DENIED`
3. Cross-user read (`get /users/otherUid`) -> `PERMISSION_DENIED`
4. Collection scraping (`list /users`) -> `PERMISSION_DENIED`
5. Identity spoofing on create (`uid != request.auth.uid`) -> `PERMISSION_DENIED`
6. Email spoofing (`email != request.auth.token.email`) -> `PERMISSION_DENIED`
7. Privilege escalation (`role: 'admin'`) -> `PERMISSION_DENIED`
8. Shadow field injection (`isAdmin: true`) -> `PERMISSION_DENIED`
9. Client timestamp tampering (`createdAt != request.time`) -> `PERMISSION_DENIED`
10. Immutable field mutation on update (modifying `uid` or `createdAt`) -> `PERMISSION_DENIED`
11. Oversized string DoS (`name` > 120 chars or `userId` > 128 chars) -> `PERMISSION_DENIED`
12. Delete attempt (`delete /users/{uid}`) -> `PERMISSION_DENIED`
