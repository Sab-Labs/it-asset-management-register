# Module 5 Threat Model — Dashboard, Reports and Audit Log (Week 4)

**Status:** Draft for human and Security review. Each module's rows are written **before** that module's code (SEC §4 step 2). The "Verified by" column names the test that proves the control.
**Scope:** The dashboard (M13), and the reports, exports and audit-log screen (M14): their API and screens.
**Out of scope:** Deployment, backups and monitoring (SEC-11).

## 1. Classification

| Item         | Value                                                                                                      |
| ------------ | ---------------------------------------------------------------------------------------------------------- |
| Data handled | Aggregate counts and costs over assets (internal); report rows with custody and costs (internal, personal) |
| Risk tier    | Security-sensitive: authorization scoping of aggregates and bulk data (SEC §10)                            |
| ASVS target  | Level 2, proposed (SEC-10)                                                                                 |

## 2. Assets

1. Confidentiality of asset counts, costs and custody outside a user's scope.
2. Availability of the API under heavy aggregate and export queries.
3. Integrity of the audit log, which must stay read-only.

## 3. Threats

| Id   | Threat                                                                                           | STRIDE                 | Control                                                                                                                   | Verified by                             |
| ---- | ------------------------------------------------------------------------------------------------ | ---------------------- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| T133 | A Department Manager or Employee reads organization-wide counts through the dashboard            | Information disclosure | DSH-1: every figure is filtered by the caller's asset scope from the session (all, department including held assets, own) | `dashboard.integration.spec.ts` DSH-S01 |
| T134 | Costs leak to callers below organization-wide scope through the procurement chart                | Information disclosure | DSH-3: procurement cost only with organization-wide scope; others get counts                                              | `dashboard.integration.spec.ts` DSH-S02 |
| T135 | Category, department or location breakdowns name records outside the caller's scope              | Information disclosure | Breakdowns are built only from the scoped assets; empty groups are not listed                                             | `dashboard.integration.spec.ts` DSH-S01 |
| T136 | A caller with no known scope (DM without a department, user without an employee record) sees all | Elevation of privilege | Uncertain scope is refused with 403 (existing asset scope resolver)                                                       | `dashboard.integration.spec.ts` DSH-S03 |
| T137 | Repeated dashboard loads overload the database                                                   | Denial of service      | Grouped counts with indexes, no per-asset reads; one request per page load; the general rate limit                        | `dashboard.integration.spec.ts` DSH-A06 |
| T138 | Maintenance figures reveal tickets the caller may not see                                        | Information disclosure | The maintenance panel uses the maintenance scope resolver and only for holders of a maintenance read permission           | `dashboard.integration.spec.ts` DSH-S04 |

Also applies from earlier models: T8 (deny by default), T15 (no personal data in logs), T16 (error contract), T82 (out-of-scope 404 and `authz.denied`).
