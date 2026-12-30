# NexusHRMS — REST API Reference

Base URL: `http://localhost:4000/api/v1`  
Interactive Swagger UI: `http://localhost:4000/api/docs`

All endpoints except `/auth/login`, `/auth/refresh`, and `/health` require `Authorization: Bearer <accessToken>`.

## Auth & System
- `POST /auth/login` — Authenticate and issue JWT access + refresh tokens
- `POST /auth/refresh` — Rotate refresh token and issue new access token
- `POST /auth/logout` — Revoke refresh token
- `GET /auth/me` — Current user profile, roles, permissions, employee linkage
- `GET /auth/users` — List tenant users (Admin)
- `POST /auth/users` — Create user with role assignments (Super Admin / HR Admin)
- `PATCH /auth/users/:id/roles` — Update user role assignments (Super Admin)
- `GET /audit-logs` — Filterable audit trail (Super Admin / HR Admin)

## Organization
- `GET /organization/company` / `PATCH /organization/company`
- `GET /organization/branches` / `POST /organization/branches`
- `GET /organization/departments` / `POST /organization/departments` / `PATCH /organization/departments/:id`
- `GET /organization/designations` / `POST /organization/designations`
- `GET /organization/org-chart` — Hierarchical reporting tree

## Recruitment
- `GET /recruitment/requisitions` / `POST /recruitment/requisitions`
- `POST /recruitment/requisitions/:id/approve` — Multi-level approval/rejection
- `GET /recruitment/internal-jobs` — Open internal job postings
- `GET /recruitment/candidates` / `POST /recruitment/candidates`
- `POST /recruitment/candidates/:id/upload-resume` — Upload resume to S3/local storage
- `POST /recruitment/applications/:id/ai-screen` — Explainable AI resume matching (advisory)
- `PATCH /recruitment/applications/:id/stage` — Move pipeline stage
- `GET /recruitment/interviews` / `POST /recruitment/interviews`
- `POST /recruitment/interviews/:id/feedback` — Submit round evaluation
- `POST /recruitment/offers` / `PATCH /recruitment/offers/:id/status` (Accepting auto-triggers Onboarding)

## Onboarding
- `GET /onboarding` / `GET /onboarding/:id`
- `PATCH /onboarding/tasks/:taskId` — Toggle/update onboarding checklist item
- `POST /onboarding/:id/documents` — Upload/register onboarding document
- `PATCH /onboarding/documents/:docId/verify` — Verify or reject document
- `POST /onboarding/:id/activate` — Generate Employee ID, create Employee profile, leave balances, induction enrollment

## Employees & Assets
- `GET /employees` — Paginated, searchable, filterable employee directory
- `GET /employees/:id` — Full profile (sensitive fields role-masked)
- `POST /employees` / `PATCH /employees/:id`
- `POST /employees/:id/transfer` — Department/branch/manager transfer or promotion with history log
- `GET /employees/assets/all` / `POST /employees/assets` / `PATCH /employees/assets/:assetId/assign`
- `GET /employees/asset-requests` / `POST /employees/asset-requests` / `PATCH /employees/asset-requests/:id`

## Attendance & Leave
- `GET /attendance/today` / `POST /attendance/check-in` / `POST /attendance/check-out`
- `GET /attendance` — Filtered attendance logs + anomaly flags
- `GET /attendance/shifts` / `POST /attendance/shifts`
- `GET /attendance/holidays` / `POST /attendance/holidays`
- `GET /attendance/corrections` / `POST /attendance/corrections` / `PATCH /attendance/corrections/:id/review`
- `GET /leave/types` / `POST /leave/types`
- `GET /leave/balances` — Employee or company balances
- `GET /leave/applications` / `POST /leave/applications` / `PATCH /leave/applications/:id/review`

## Payroll
- `GET /payroll/statutory-config` / `PATCH /payroll/statutory-config`
- `GET /payroll/structures` / `POST /payroll/structures`
- `GET /payroll/runs` / `POST /payroll/runs/process` — Attendance + LOP + Indian statutory calculation
- `PATCH /payroll/runs/:id/status` — Review / Approve / Mark Paid
- `GET /payroll/payslips` / `GET /payroll/payslips/:id`
- `GET /payroll/runs/:id/export-bank` — Bank payment CSV export

## Performance
- `GET /performance/kras` / `POST /performance/kras`
- `POST /performance/kpis`
- `GET /performance/goals` / `POST /performance/goals` / `PATCH /performance/goals/:id`
- `GET /performance/reviews` / `POST /performance/reviews` / `PATCH /performance/reviews/:id`
- `POST /performance/reviews/:id/peer-feedback`
- `GET /performance/appraisals` / `POST /performance/appraisals`
- `GET /performance/pips` / `POST /performance/pips` / `PATCH /performance/pips/:id`

## Induction, Learning & Development
- `GET /learning/policies` / `POST /learning/policies` / `POST /learning/policies/:id/acknowledge`
- `GET /learning/courses` / `POST /learning/courses`
- `GET /learning/sessions` / `POST /learning/sessions`
- `GET /learning/enrollments` / `POST /learning/enrollments` / `PATCH /learning/enrollments/:id`
- `GET /learning/skills` / `POST /learning/skills`
- `GET /learning/skill-matrix` / `POST /learning/employee-skills`
- `GET /learning/recommendations` — Explainable AI course recommendations

## Exit Management
- `GET /exit/resignations` / `POST /exit/resignations` / `PATCH /exit/resignations/:id/review`
- `POST /exit/resignations/:id/interview` — Exit interview
- `PATCH /exit/clearances/:id` — IT / Finance / HR / Manager clearance sign-off
- `POST /exit/resignations/:id/settlement` — Compute & approve F&F settlement + issue relieving letter

## Analytics, AI & Engagement
- `GET /analytics/dashboard` — Role-aware live database KPIs & chart series
- `GET /analytics/reports/:type` — `workforce | recruitment | attendance | leave | payroll | performance | training | turnover`
- `GET /analytics/reports/:type/export?format=csv|xlsx`
- `POST /ai/assistant` — Context-aware advisory HR assistant
- `GET /engagement/notifications` / `PATCH /engagement/notifications/:id/read` / `PATCH /engagement/notifications/read-all`
- `GET /engagement/tasks` / `POST /engagement/tasks` / `PATCH /engagement/tasks/:id`
- `GET /engagement/recognitions` / `POST /engagement/recognitions`
- `GET /engagement/surveys` / `POST /engagement/surveys` / `POST /engagement/surveys/:id/respond`
- `GET /engagement/announcements` / `POST /engagement/announcements`
- `GET /engagement/calendar` / `POST /engagement/calendar`
- `GET /engagement/workflows` / `POST /engagement/workflows`
