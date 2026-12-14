# Module 4 Threat Model — Asset Lifecycle (Week 3)

**Status:** Draft for human and Security review. Each module's rows are written **before** that module's code (SEC §4 step 2). The "Verified by" column names the test that proves the control.
**Scope:** Transfers (M7), warranty and AMC (M8), maintenance (M9), retirement (M10), depreciation (M11) and notifications (M12): their API, database and screens.
**Out of scope:** The dashboard, reports and the audit-log screen (Week 4).

## 1. Classification

| Item         | Value                                                                                                                                    |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Data handled | Custody history (personal data, internal); contract and repair costs (internal); maintenance descriptions (internal, may mention people) |
| Risk tier    | Security-sensitive: authorization scoping, workflow integrity, background processing (SEC §10)                                           |
| ASVS target  | Level 2, proposed (SEC-10)                                                                                                               |

## 2. Assets

1. Custody: who holds an asset now and who held it before.
2. Integrity of workflow state: transfers, maintenance tickets, retirement.
3. Confidentiality of costs and personal details outside a user's scope.
4. History that proves what happened, kept after retirement.

## 3. Threats

| Id  | Threat                                                                                            | STRIDE                 | Control                                                                                                                                        | Verified by                             |
| --- | ------------------------------------------------------------------------------------------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| T90 | An Asset Manager transfers an asset to themselves, or a manager approves a transfer to themselves | Elevation of privilege | SOD-1 and SOD-2 checked in the use case against the trusted employee record (`SELF_TRANSFER`, `SELF_APPROVAL`)                                 | `transfers.integration.spec.ts` TRF-S03 |
| T91 | A transfer leaves an asset with two holders, or none, after a race or a rejection                 | Tampering              | TRF-2: hand-over only on acknowledgement, in one serializable transaction with conditional updates; one open transfer per asset (unique index) | TRF-I03, TRF-I08, TRF-D02               |
| T92 | Someone other than the receiver acknowledges, taking or forcing custody                           | Spoofing               | Acknowledge only when the transfer's receiver is the caller's employee record; others 404 and logged                                           | TRF-S04                                 |
| T93 | A user reads transfers (who held what) outside their scope                                        | Information disclosure | Scope resolver from the session: all, department (from or to), own (sender or receiver); out of scope 404 and logged                           | TRF-S05, TRF-S06, TRF-U05               |
| T94 | A held asset's department is changed directly, hiding it from its holder's manager                | Tampering              | TRF-1: department transfers refused for held assets (`TRANSFER_FOLLOWS_HOLDER`)                                                                | TRF-I05                                 |
| T95 | Status, requester or completion fields are set by the client                                      | Tampering              | Strict DTOs reject unknown fields; status changes only through workflow endpoints                                                              | TRF-I11                                 |
| T96 | A transfer's reason text leaks through audit rows or logs                                         | Information disclosure | Audit metadata holds ids, kind and statuses only                                                                                               | TRF-S08                                 |

Also applies from earlier models: T8 (deny by default), T15 (no personal data in logs), T16 (error contract), T19 (allowed origins), T79 (conditional updates), T82 (out-of-scope 404 and `authz.denied`).
