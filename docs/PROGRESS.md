# Build Progress

Tick items (`- [x]`) as they are finished. Each phase should end working and demo-able.
See [ARCHITECTURE.md](ARCHITECTURE.md) for the design.

## Phase 0 – Docs

- [x] Architecture diagrams (ARCHITECTURE.md)
- [x] Progress checklist (this file)

## Phase 1 – Foundation ✅ (2026-12-09)

- [x] Monorepo (npm workspaces: apps/api, apps/web, packages/shared), TS, ESLint/Prettier
- [x] Docker Compose: MongoDB + Mailpit _(file written; not run yet because Docker wasn't running)_
- [x] API skeleton: config, db, error handling, logging, Zod validate middleware
- [x] Auth: login, refresh, logout, invite + set password, password reset
- [x] RBAC middleware (SUPER_ADMIN, LAB_ADMIN, SCIENTIST[canVerify], DOCTOR)
- [x] Tenant plugin (labId enforced) + isolation tests
- [x] Audit log
- [x] seed-reference: ICD-10 (5,567), tariffs (713 + 1 blank row skipped), insurance prices (2,539) → demo lab
- [x] Web shell: router, auth context, a layout per role

Also done in this phase: super-admin “Labs” page (create a lab and invite its first admin), basic lab audit log page, ICD-10/tariff search endpoints, account lockout after 5 failed logins, refresh-token reuse detection.

## Phase 2 – Lab setup ✅ (2026-12-09, branch `feat/phase-2-lab-setup`)

- [x] Lab profile, banking, practice numbers (+ billing/workflow settings)
- [x] Departments + drag-to-reorder priority
- [x] Test catalogue (tariff links, sample type, result fields, reference ranges)
- [x] Medical aids: claims email, co-pay rule, CSV price import + editor
- [x] Staff management (scientists, canVerify)
- [x] Department assignments + rotation generator (weekly/monthly/quarterly) + calendar

Design note: rosters are **calculated from the rotation rules when needed** (no stored rows, no background job). Manual assignments override rotations and can be permanent for labs without rotations. `scientistsOnDuty(labId, departmentId, date)` in `rotations.service.ts` is what Phase 5 will use to notify the right scientists.

Seed now adds a demo catalogue: 4 departments, 11 tests (incl. the 5 pus swab tests from the sample invoice) and a monthly rotation.

## Phase 3 – Doctors & requests ✅ (2026-12-09, branch `feat/phase-2-lab-setup`)

- [x] Admin registers doctor (or links an existing one) + invite email
- [x] Doctor portal shell (My requests, New request, request detail, Profile)
- [x] Electronic request form (lab, patient, medical aid, tests, ICD-10 picker, notes)
- [x] Scanned PDF/image upload (encrypted at rest, AES-256-GCM)
- [x] Notifications: in-app (Socket.IO) + email to lab admins

> Notes: a doctor is one platform-wide record linked to many labs. Registering an existing email links the doctor to the lab; a phone number already used with a different email is refused, and the error masks that email. Request numbers are `<LAB>-RYYMMDD-NNN`, taken from an atomic counter. The lab request inbox (list + detail) is read-only for now; capture comes in Phase 4.

## Phase 4 – Intake ✅ (2026-12-09, branch `feat/phase-2-lab-setup`)

- [x] Request inbox (work queues: to capture / to collect / at reception, with counts)
- [x] Split-screen capture for scanned requests (electronic requests: review + confirm)
- [x] Patient match/create (Omang, phone validation)
- [x] Test history panel + repeat warning
- [x] Sample collection, unique sample IDs, barcode labels
- [x] Reception: label + quality checks, accept/reject, rejection notice to doctor

> Notes: patients are matched on Omang, on surname + date of birth, or on phone. An Omang can belong to only one patient per lab, so a duplicate returns 409 and the existing record is offered instead. Patient numbers are `<LAB>-PNNNNNN`. Sample IDs are `<LAB>-YYMMDD-NNNN`, printed as Code 128 on 50 × 25 mm labels. Every test still waiting for a sample must go into exactly one sample. A rejection moves the request to REJECTED and emails the doctor. Only the rejected tests are collected again, and the new sample records which sample it `replaces`. Requests can be cancelled up to collection (and after a rejection); the doctor is told the reason. The repeat warning window is set in Settings (`repeatTestWarningDays`, default 30).

## Phase 5 – Processing

- [ ] DepartmentTask routing by lab priority
- [ ] Notify scientists currently on rotation in that department
- [ ] Scientist worklist
- [ ] Result entry + automatic H/L/critical flags
- [ ] Verification (second person), send back, amend with versions
- [ ] Critical value alerts

## Phase 6 – Reports

- [ ] Report PDF template
- [ ] Release + delivery to doctor dashboard + email
- [ ] Doctor result viewer / download

## Phase 7 – Billing

- [ ] Pricing engine (medical aid price → cash fallback, co-pay)
- [ ] Invoice check: sample invoice totals 595.50 / 59.55 / 535.95
- [ ] Invoice PDF matching sample layout
- [ ] Automatic generation at the step set in lab settings + email to medical aid claims address
- [ ] Claim status tracking + CSV export

## Phase 8 – Analytics & polish

- [ ] Doctor analytics (volume, top tests, turnaround, abnormal rate, by lab/medical aid)
- [ ] Lab dashboard
- [ ] Audit log viewer (basic list done in Phase 1; filters and change details still to do)
- [ ] Playwright end-to-end: full request → report → invoice
