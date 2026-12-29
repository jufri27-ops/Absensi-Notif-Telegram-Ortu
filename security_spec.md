# Security Specification — HadirGo TG (Firestore)

## 1. Data Invariants
1. Every document ID must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
2. Every collection enforces strict `hasAll(...)` + `hasOnly(...)` key sets to block shadow/ghost fields.
3. Every string field enforces strict `.size()` upper bounds matching `firebase-blueprint.json`.
4. All `role`, `kelas`, `gender`, `codeMode`, `status`, `scanMethod`, `type`, and `deliveryStatus` fields are locked to strict allowlist enums.
5. Every write requires `updatedAt == request.time` (server timestamp integrity).
6. Base64 images are NEVER stored in Firestore documents to stay well below the 1 MiB limit.
7. Default-deny catch-all (`match /{document=**} { allow read, write: if false; }`) sits at the top of the ruleset.

## 2. "Dirty Dozen" Rejected Payloads
1. Shadow field `isSuperAdmin: true` injected on `/staff_accounts/{id}` create/update -> REJECTED by `hasOnly(...)`.
2. Invalid role `role: "owner"` on `/staff_accounts/{id}` -> REJECTED by role enum.
3. Oversized username (200 chars) on `/staff_accounts/{id}` -> REJECTED by `size() <= 80`.
4. Oversized document ID (200 chars or containing `$` / `.`) -> REJECTED by `isValidId()`.
5. Client-forged `updatedAt` timestamp string instead of `request.time` -> REJECTED by `data.updatedAt == request.time`.
6. Invalid class `kelas: "99"` on `/students/{id}` -> REJECTED by kelas enum `1..12`.
7. Invalid student status `status: "suspended"` -> REJECTED by status enum `aktif | alumni`.
8. Missing required `nis` on `/students/{id}` -> REJECTED by `hasAll(...)`.
9. Base64 photo blob injected in `/students/{id}` as `photoUrl` -> REJECTED by `hasOnly(...)`.
10. Invalid attendance status `status: "Bolos"` on `/attendance/{id}` -> REJECTED by status enum.
11. Oversized letterBody (10,000 chars) on `/leave_requests/{id}` -> REJECTED by `size() <= 4000`.
12. Write to undeclared collection `/secret_dump/{id}` -> REJECTED by default-deny catch-all.

## 3. Architecture Note on Cross-Device Login
HadirGo TG authenticates **Admin, Guru, Pos Scan, Kepsek, and Ortu (NIS/NIS)** via custom school credentials across laptop, tablet, and phone (without requiring Google Sign-In on every parent/teacher device). Rules therefore combine:
- Default-deny catch-all for all undeclared paths
- Strict schema validation blueprints, `isValidId()`, enum allowlists, mandatory `.size()` caps, and `request.time` server timestamp checks on every write
- Bootstrapped Google Admin identity helper (`jufri27@guru.sd.belajar.id` with `email_verified == true`) ready for optional lockdown before broad public sharing.
