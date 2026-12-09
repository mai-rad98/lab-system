# Lab System – Platform Architecture

A shared, multi-tenant laboratory information system for private labs in Botswana and the doctors who send them requests.

**Actors:** Platform Super-admin · Lab Admin · Scientist (`canVerify` for the authorising scientist or pathologist) · Doctor

---

## 1. Platform architecture

```mermaid
flowchart LR
  subgraph Clients["Clients (React + TypeScript, Vite)"]
    DP[Doctor Portal]
    LP[Lab Portal<br/>Admin · Scientist]
    SA[Super-admin Console]
  end

  subgraph API["Express API (TypeScript)"]
    MW[Middleware<br/>JWT auth · RBAC · Tenant · Zod · Audit]
    MOD[Domain modules<br/>labs · users · doctors · departments · rotations<br/>tests · reference · medicalAids · patients<br/>requests · samples · workflow · results<br/>reports · invoices · notifications · analytics]
    WS[Socket.IO<br/>live notifications]
  end

  subgraph Workers["Agenda jobs (stored in MongoDB)"]
    J1[Email sender]
    J2[Rotation generator]
    J3[Report PDF<br/>Puppeteer]
    J4[Invoice PDF +<br/>claim email]
  end

  DB[(MongoDB)]
  FS[(File storage<br/>local disk / S3)]
  SMTP[SMTP server]
  MA[Medical aid<br/>claims inbox]

  DP & LP & SA -->|HTTPS REST| MW --> MOD
  DP & LP <-->|WebSocket| WS
  MOD --> DB
  MOD -->|scanned forms| FS
  MOD -->|queue jobs| Workers
  Workers --> DB
  J3 & J4 --> FS
  J1 --> SMTP
  J4 --> SMTP
  SMTP -->|invoices| MA
  SMTP -->|notification emails| DP & LP
```

---

## 2. Request workflow (status machine)

```mermaid
stateDiagram-v2
  [*] --> SUBMITTED: Doctor sends request
  SUBMITTED --> PENDING_CAPTURE: Scanned PDF
  SUBMITTED --> CAPTURED: Electronic form (admin reviews)
  PENDING_CAPTURE --> CAPTURED: Admin types in details
  CAPTURED --> COLLECTED: Samples collected + IDs assigned
  COLLECTED --> RECEIVED: Reception accepts
  COLLECTED --> REJECTED: Reception rejects
  REJECTED --> COLLECTED: Recollection
  RECEIVED --> IN_PROGRESS: First department starts
  IN_PROGRESS --> RESULTED: All results entered
  RESULTED --> IN_PROGRESS: Verifier sends back
  RESULTED --> VERIFIED: Authorised scientist verifies
  VERIFIED --> REPORTED: Report released to doctor
  REPORTED --> [*]

  SUBMITTED --> CANCELLED
  PENDING_CAPTURE --> CANCELLED
  CAPTURED --> CANCELLED
  CANCELLED --> [*]
```

---

## 3. From request to invoice

```mermaid
sequenceDiagram
  autonumber
  actor Doc as Doctor
  actor Adm as Lab Admin
  participant Sys as System
  actor S1 as Scientist (Dept 1)
  actor S2 as Scientist (Dept 2)
  actor Ver as Verifier
  participant MA as Medical Aid

  Doc->>Sys: Submit request (electronic form or scanned PDF)
  Sys-->>Adm: In-app + email: new request
  Adm->>Sys: Capture request (if scanned) and patient bio data
  Sys-->>Adm: Show patient's earlier requests for the same tests
  Adm->>Sys: Record sample collection (name, volume)
  Sys-->>Adm: Unique sample IDs + barcode labels
  Adm->>Sys: Reception: quality checks, accept
  Note over Sys: Create DepartmentTasks in the lab's department priority order
  Sys-->>S1: Notify Dept 1 (scientists on rotation now)
  S1->>Sys: Process, enter results, mark Dept 1 done
  Sys-->>S2: Notify Dept 2 (next in priority)
  S2->>Sys: Process, enter results, mark Dept 2 done
  Sys-->>Ver: Results waiting for verification
  Ver->>Sys: Verify results
  Sys->>Sys: Generate report PDF
  Sys-->>Doc: Report on dashboard + email
  Sys->>Sys: Generate invoice (scheme price + co-pay)
  Sys->>MA: Email invoice PDF to claims address
  Adm->>Sys: Update claim status
```

---

## 4. Data model

```mermaid
erDiagram
  LAB ||--o{ USER : employs
  LAB ||--o{ DEPARTMENT : has
  LAB ||--o{ TEST : "test catalogue"
  LAB ||--o{ MEDICAL_AID : configures
  LAB ||--o{ PATIENT : registers
  LAB ||--o{ TEST_REQUEST : receives
  LAB ||--o{ ROTATION_SCHEDULE : defines
  LAB }o--o{ DOCTOR : "linked doctors"

  DOCTOR ||--|| USER : "login account"
  DOCTOR ||--o{ TEST_REQUEST : orders

  DEPARTMENT ||--o{ TEST : performs
  DEPARTMENT ||--o{ STAFF_ASSIGNMENT : staffed_by
  USER ||--o{ STAFF_ASSIGNMENT : assigned
  ROTATION_SCHEDULE ||--o{ STAFF_ASSIGNMENT : generates

  TEST }o--o{ TARIFF_CODE : "billed as"
  MEDICAL_AID ||--o{ MEDICAL_AID_PRICE : prices
  TARIFF_CODE ||--o{ MEDICAL_AID_PRICE : "priced in"

  PATIENT ||--o{ TEST_REQUEST : "is subject of"
  PATIENT }o--o| MEDICAL_AID : "member of"
  TEST_REQUEST }o--o{ TEST : requests
  TEST_REQUEST }o--o{ ICD10_CODE : "justified by"
  TEST_REQUEST ||--o{ SAMPLE : yields
  SAMPLE ||--o{ DEPARTMENT_TASK : "routed as"
  DEPARTMENT ||--o{ DEPARTMENT_TASK : handles
  TEST_REQUEST ||--o{ RESULT : produces
  SAMPLE ||--o{ RESULT : "measured from"
  TEST_REQUEST ||--o{ REPORT : "reported in"
  TEST_REQUEST ||--o| INVOICE : "billed by"
  INVOICE }o--o| MEDICAL_AID : "claimed from"
  USER ||--o{ NOTIFICATION : receives

  LAB {
    string name
    object banking
    array practiceNumbers
    object settings
  }
  DOCTOR {
    string name
    string clinic
    string practiceName
    string phone
    array practiceNumbers
  }
  MEDICAL_AID {
    string code
    string claimsEmail
    object copay
  }
  SAMPLE {
    string sampleId
    string sampleType
    number volume
    object reception
  }
  INVOICE {
    string invoiceNo
    array lines
    number total
    string claimStatus
  }
```

---

## 5. Key technical rules

### Tech stack

| Layer     | Choice                                                                                                                      |
| --------- | --------------------------------------------------------------------------------------------------------------------------- |
| Frontend  | React 18, TypeScript, Vite, React Router, TanStack Query, react-hook-form + Zod, Mantine UI, Recharts, react-pdf, JsBarcode |
| API       | Node 20, Express, TypeScript, Mongoose, Zod, JWT (access + httpOnly refresh cookie), bcrypt, multer, Socket.IO              |
| Jobs      | Agenda (stored in MongoDB): emails, rotations, report and invoice PDFs                                                      |
| Documents | Puppeteer (HTML templates → PDF), Nodemailer (SMTP)                                                                         |
| Data      | MongoDB; file storage interface (local disk in development, S3 in production)                                               |
| Testing   | Vitest, supertest, mongodb-memory-server, Playwright                                                                        |

### Multi-tenancy

- Every lab-scoped collection carries `labId`. A tenant middleware takes it from the logged-in user, and a Mongoose plugin **refuses any query that has no `labId`**.
- **Doctors are platform-wide.** Only lab admins register doctors. If the email or phone already exists, the existing doctor is linked to that lab instead of being duplicated. A doctor can order only from labs they are linked to.
- Scientists see only the departments their current rotation assigns them to.
- Every change to patients, requests, samples, results and invoices is written to the `AuditLog` (Botswana Data Protection Act).

### Billing rules (checked against the sample invoice)

- Each lab test links to one or more **tariff codes**. Invoice lines show the lab's own test name.
- Unit price = `MedicalAidPrice(scheme, tariff)`, or the test's cash price if there is none.
- Patient share = the scheme's co-pay rule (for example BPOMAS 10%) or `copaymentAbs` from the price list; the medical aid pays the rest.
- Sample check: BPOMAS, I10, tariffs 3887/3924/3895/3909/3867 → **595.50** total, **59.55** patient, **535.95** medical aid.

### Locale

BWP currency · Africa/Gaborone timezone · `+267` phone numbers · Omang validation (9 digits; the 5th digit gives sex)

### Monorepo layout

```
apps/api/src/
  config/ db/ middleware/ (auth, rbac, tenant, validate, errors, upload)
  modules/<name>/ {model, routes, controller, service, schema}.ts
  jobs/  pdf/templates/  scripts/ (seed-reference, seed-demo)
apps/web/src/
  app/ (router, auth, a layout per role)  api/  features/<module>/  components/
packages/shared/src/  (enums, Zod schemas, status machines, money helpers)
docs/  (reference CSVs, sample invoice, this file, PROGRESS.md)
```

### Reference data (`docs/`)

| File                            | Rows  | Notes                                                                                                            |
| ------------------------------- | ----- | ---------------------------------------------------------------------------------------------------------------- |
| `icd10_codes (1).csv`           | 5,567 | Descriptions contain commas inside quotes, so use `csv-parse` (not line splitting)                               |
| `tariff_codes (1).csv`          | 714   | 713 valid codes: the row with id 605 (line 607) is blank and skipped. Codes are strings (some look like `S4614`) |
| `insurance_pricings (1).csv`    | 2,539 | BOMAID, BOTSOGO, BPOMAS, PULA; `copayment_abs` is 0 everywhere                                                   |
| `kamerah-vanessa_invoice...pdf` | n/a   | Target invoice layout                                                                                            |
