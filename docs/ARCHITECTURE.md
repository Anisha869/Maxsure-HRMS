# NexusHRMS — System Architecture & Database Design

## 1. End-to-End Connected Employee Lifecycle

```mermaid
flowchart LR
  A["Job Requisition & Approval"] --> B["Candidate Sourcing & AI Screening"]
  B --> C["Interviews & Feedback"]
  C --> D["Offer Negotiation & Acceptance"]
  D --> E["Onboarding & Verification"]
  E --> F["IT Asset & Account Provisioning"]
  F --> G["Employee ID & Activation"]
  G --> H["Induction & Training"]
  H --> I["Attendance & Leave"]
  I --> J["Payroll & Statutory Processing"]
  G --> K["KRA/KPI & Performance"]
  K --> L["Appraisals & Promotions"]
  K --> M["L&D & Skill Matrix"]
  G --> N["Resignation & Notice Period"]
  N --> O["Multi-Dept Clearance & Asset Return"]
  O --> P["F&F Settlement & Relieving Letter"]
```

### Automated Cross-Module Handoffs
1. **Offer Accepted → Onboarding**: Accepting an offer auto-creates an `OnboardingRecord`, default checklist tasks (documents, verification, IT setup, induction), and an IT asset request queue item.
2. **Onboarding Activated → Employee + Leave + Induction**: Completing onboarding generates the unique sequential Employee ID (`EMP-YYYY-XXXX`), creates the `Employee` profile and `EmployeeHistory` joining record, activates the user account, allocates annual leave balances for every active `LeaveType`, and auto-enrolls the employee in mandatory `Induction` courses.
3. **Attendance + Approved Leave → Payroll**: Running payroll aggregates present days, overtime hours, late/absent deductions, and unpaid leave (`LOP`) days from `attendance` and approved `leave_applications` for the exact pay period.
4. **Performance Reviews → Appraisals & PIPs**: Completed reviews calculate weighted scores and surface promotion/increment recommendations or trigger a structured `PIP` plan.
5. **Resignation → Clearance → F&F Settlement → Archive**: Submitting and approving a resignation auto-generates 4 clearance records (`IT`, `FINANCE`, `HR`, `MANAGER`) and lists allocated company assets. Completing clearance enables Full & Final settlement calculation (pro-rata salary, leave encashment, gratuity eligibility, notice recovery, deductions), issues relieving/experience letter data, and deactivates the user account while archiving records.

## 2. Multi-Tenant Data Isolation & Security

- Every domain table includes a non-null `companyId` foreign key indexed for tenant-scoped queries.
- All backend controllers extract `companyId` strictly from the verified JWT payload (`@CurrentUser()`), never trusting client-supplied tenant IDs.
- **Password Hashing**: `bcryptjs` (cost 12).
- **JWT + Refresh Token Rotation**: Short-lived access tokens (`15m`) + database-hashed refresh tokens (`7d`) rotated on refresh and revoked on logout/deactivation.
- **Field-Level Encryption**: Sensitive identifiers (PAN, Aadhaar, bank account numbers, UAN) use AES-256-GCM encryption via `EncryptionService` with masked API projections for unauthorized roles.
- **Document Storage**: Files are stored in S3/MinIO (or local dev adapter) using random tenant-prefixed object keys; never stored as PostgreSQL BLOBs.
- **Audit Logging**: Sensitive mutations (auth events, salary/bank edits, role changes, payroll approvals, offer acceptance, exit settlement) write immutable records to `audit_logs`.
- **AI Governance**: Resume screening, course recommendations, and the HR Assistant return explainable, deterministic/advisory outputs with explicit human-in-the-loop disclaimers.

## 3. RBAC Matrix (Summary)

| Module / Capability | SUPER_ADMIN | HR_ADMIN | DEPT_MGR | EMPLOYEE | INTERVIEWER | IT_TEAM | FINANCE |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| System / Tenant / RBAC / Audit | Full | Read | — | — | — | — | — |
| Organization & Org Chart | Full | Full | Read | Read | Read | Read | Read |
| Recruitment & Offers | Full | Full | Requisitions / View | Internal Jobs | Assigned Interviews | — | Offer Comp Read |
| Onboarding & Verification | Full | Full | View Team | Self Docs | — | IT Tasks | — |
| Employees & History | Full | Full | Team View | Self Profile | — | Asset View | Comp View |
| Attendance & Leave | Full | Full | Team Approve | Self | Self | Self | Self |
| Performance & KRA/KPI | Full | Full | Team Review | Self Assess | — | Self | Self |
| Payroll & Bank Exports | Full | Read/Approve | — | Self Payslips | — | — | Full |
| Induction & L&D | Full | Full | Team View | Self | Self | Self | Self |
| Exit & F&F Settlement | Full | Full | Clearance | Self Resign | — | IT Clearance | F&F + Clearance |
| Analytics & Reports | Full | Full | Team KPIs | — | — | Asset KPIs | Payroll KPIs |

## 4. Indian Statutory Payroll Defaults (Configurable per Tenant)

Stored in `statutory_configs` so HR/Finance can update rates without code deployments:
- **EPF (Provident Fund)**: Employee 12%, Employer 12% (optional wage ceiling ₹15,000 toggle).
- **ESI (Employee State Insurance)**: Employee 0.75%, Employer 3.25% when gross monthly salary ≤ ₹21,000.
- **Professional Tax (PT)**: Configurable monthly slab (e.g., ₹200/month above threshold).
- **TDS (Income Tax)**: Configurable annual slab projection (New Regime default slabs) divided monthly.
- **Gratuity**: Eligibility flag at ≥ 5 years continuous service, formula `(15 / 26) × Basic × Years`.

## 5. Development Roadmap

- **Phase 1 (Foundation & Talent Acquisition)**: Auth/RBAC, multi-tenant schema, organization structure, recruitment pipeline + AI resume screening, onboarding + ID generation + document verification, employee directory & org chart.
- **Phase 2 (Core Operations & Compensation)**: Attendance check-in/out + anomalies + corrections, shifts/holidays, leave balances & multi-level approvals, payroll engine with Indian statutory rules & bank export, performance (KRA/KPI/reviews/appraisals/PIP), induction & L&D skill matrix, exit clearance & F&F settlement.
- **Phase 3 (Intelligence & Engagement)**: Live HR analytics with Recharts & CSV/Excel exports, AI HR Assistant, recognition & kudos, pulse surveys, internal job portal, announcements, calendar, task management, workflow automation engine, audit log explorer.
