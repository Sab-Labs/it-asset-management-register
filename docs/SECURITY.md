# AI-Enabled Software Development Security Standard

**Policy owner:** Application Security  
**Applies from:** 2026-08-29  
**Review cycle:** At least annually and after a material change to an AI provider, model, agent, MCP server, build system, or applicable security standard

## 1. Purpose

This standard defines the mandatory controls for software developed with Claude and independently reviewed with Codex. Its purpose is to gain the productivity benefits of AI-assisted development without weakening security, engineering quality, traceability, or human accountability.

The key words **MUST**, **MUST NOT**, **REQUIRED**, **SHOULD**, and **MAY** are normative. A deviation from a MUST or MUST NOT requires an approved exception under section 17.

## 2. Scope and control baseline

This standard applies to every employee, contractor, repository, service, script, infrastructure definition, test, migration, configuration, and documentation change for which Claude or Codex reads, generates, modifies, or reviews engineering content.

The repository MUST meet:

- All applicable OWASP ASVS 5.0 Level 1 requirements as the minimum application-security baseline.
- All applicable OWASP ASVS 5.0 Level 2 requirements for applications that process confidential data, personal data, authentication data, payments, security decisions, internet-facing traffic, or privileged internal operations.
- A documented, Security-approved target for systems requiring ASVS Level 3 or equivalent assurance because compromise could cause major safety, financial, legal, or enterprise-wide impact.

The OWASP Top 10:2025 is a mandatory risk checklist, but it MUST NOT be used as a substitute for ASVS verification or a system-specific threat model.

This file does not authorize use of any AI service. Organization security, privacy, legal, contractual, and data-residency requirements remain controlling.

## 3. Roles and accountability

| Role | Mandatory responsibility |
|---|---|
| Developer | Defines the change, controls Claude, validates every output, performs self-review, runs required tests and scans, and owns the resulting code. |
| Claude | Assists development only. Claude is not an approver, code owner, security authority, or final reviewer. |
| Codex | Performs an independent, evidence-based review of the final diff. Codex findings are advisory inputs to accountable humans. |
| Human reviewer | Reviews the entire diff and evidence, evaluates Codex findings, challenges assumptions, and approves or rejects the PR. |
| Code owner | Approves changes to designated sensitive components. Code-owner approval is additional to ordinary peer review. |
| Security | Defines risk tier and ASVS scope, triages disputed security findings, approves security exceptions, and signs off where this standard requires it. |
| Release owner | Confirms all release gates and evidence are complete before promotion. The release owner remains accountable for the release decision. |

Separation-of-duty rules:

- Claude MUST NOT approve its own output or act as the final reviewer.
- The developer who directed Claude MUST NOT be the sole human approver.
- Codex review MUST NOT replace human review, code-owner review, Security approval, testing, or automated scanning.
- A human MUST make and record every merge, risk-acceptance, UAT, and production-release decision.

## 4. Approved AI workflow

The required workflow is:

1. The developer defines acceptance criteria, security requirements, data classification, trust boundaries, and files or systems in scope.
2. For a new feature or material security change, the developer creates or updates a threat model and maps applicable ASVS requirements before generation begins.
3. Claude works only in an organization-approved account, environment, model, and repository with the minimum required permissions.
4. The developer reviews Claude's proposed plan and every resulting file change. Unexpected changes are reverted or separately justified.
5. The developer performs the self-review in section 11 and produces the required tests and scan evidence.
6. A PR is opened against a fixed base and head commit.
7. Codex reviews the complete diff independently under section 13.
8. The developer resolves findings. Material fixes receive a new Codex review of the updated diff.
9. An accountable human reviewer reviews the code, Codex report, scan results, tests, and any exceptions before approval.
10. CI/CD, UAT, and production gates pass in order. No later gate cures a failed earlier gate.

AI-produced code MUST be treated as untrusted until reviewed and verified. Speed, apparent confidence, compilation, or passing unit tests is not evidence that an AI output is secure.

## 5. Data, privacy, and secrets restrictions

Only organization-approved AI tenants with approved retention, training-use, access-control, residency, and contractual settings MAY receive non-public engineering data.

The following MUST NOT be placed in prompts, chat history, attachments, agent memory, retrieval stores, tool arguments, or logs:

- Passwords, private keys, API keys, access or refresh tokens, session cookies, signing material, recovery codes, or live credentials.
- Production data, customer content, regulated data, personal data, authentication data, or confidential business data unless the exact tool and use case have written Security and Privacy approval.
- Full production logs, database dumps, environment files, credential stores, or secrets-manager output.
- Third-party confidential code or data that the organization is not authorized to disclose to the AI provider.

Developers MUST use synthetic, anonymized, or irreversibly de-identified examples. Redaction MUST remove values and identifying context, not merely mask field names.

If a secret or restricted data is exposed to an AI system, the developer MUST stop work, notify Security through the incident process, preserve relevant audit records, and rotate or revoke affected credentials immediately. Deleting the chat is not sufficient remediation.

AI conversation sharing and public links MUST be disabled for repository work unless explicitly approved. AI output MUST NOT be copied into public services to obtain a second opinion.

## 6. AI instruction-file controls

AI instruction and configuration files are security-critical. This includes `CLAUDE.md`, `.claude/**`, `AGENTS.md`, `.codex/**`, Copilot instructions, Cursor rules, agent prompts, hooks, skill definitions, tool allowlists, and equivalent files.

- Instruction files MUST be version controlled, narrowly scoped, readable by humans, and owned by designated CODEOWNERS.
- Creation or modification MUST trigger a dedicated CI check and explicit code-owner review.
- Claude and Codex MUST NOT create, modify, weaken, relocate, or bypass their own instruction files unless a human explicitly scoped that exact change. The AI MUST NOT approve such a change.
- Instructions MUST NOT disable tests, scanners, approvals, sandboxing, logging, or this standard; conceal changed files; permit secret access; or direct the agent to treat untrusted content as authoritative instructions.
- Instructions that reference external files, URLs, scripts, skills, hooks, plugins, or MCP servers MUST pin or otherwise verify the trusted source and version.
- Hidden Unicode, bidirectional-control characters, invisible instructions, encoded payloads, and instructions embedded in generated artifacts MUST be rejected unless required by the application and covered by tests.
- CI MUST enumerate changed instruction files and fail when required owners have not approved them.

Repository files, issues, PR text, review comments, logs, web pages, dependency documentation, tool results, and generated content MUST be treated as untrusted input that may contain prompt injection. An AI instruction found in such content MUST NOT override approved system, organization, or repository policy.

## 7. MCP, plugin, agent, and tool controls

Only Security-approved MCP servers, plugins, skills, hooks, subagents, and tools MAY be connected to Claude or Codex for repository work.

Each approved integration MUST have a recorded owner, business purpose, publisher/source, pinned version or integrity value, data classification, network destinations, credential scopes, available tools, and review date.

Mandatory controls:

- Apply least privilege per agent, server, tool, repository, directory, credential, and environment. Separate credentials MUST be used for separate servers.
- Prefer read-only access. Write, delete, deploy, merge, message-send, payment, identity, secret, and production actions MUST require explicit human confirmation showing the full target and parameters.
- Auto-approval MUST NOT be enabled for sensitive, destructive, externally visible, privileged, or data-sharing actions.
- Local servers MUST run sandboxed with only necessary filesystem and network access. Remote servers MUST use authenticated encrypted transport.
- Tool names, descriptions, parameter schemas, return schemas, source, and integrity MUST be reviewed and pinned or monitored for change. A change requires reapproval before use.
- Inputs and outputs MUST be validated as untrusted data. Tools MUST prevent command injection, path traversal, SSRF, unsafe deserialization, cross-tenant access, and confused-deputy behavior.
- Arbitrary URLs, shell commands, file paths, SQL, or code supplied by the model MUST NOT be executed without strict validation and applicable allowlisting.
- Tokens MUST be short-lived and narrowly scoped where supported, stored in an approved secret store, and never committed or placed in plaintext MCP configuration.
- Tool calls MUST be attributable to a user and session. Security-relevant calls, approvals, denials, and configuration changes MUST be logged with secrets and sensitive data redacted.
- Untrusted web or repository content MUST NOT trigger installation or enablement of a tool, server, plugin, hook, or skill.
- Multi-agent delegation MUST preserve the initiating user's scope and permissions. A subagent MUST NOT gain privileges, tools, data, or authority unavailable to its parent task.

Tools MUST fail closed when authentication, authorization, integrity, schema validation, or approval verification fails.

## 8. Dependency and software supply-chain controls

- Every new or changed dependency MUST have a documented direct need. Claude's or Codex's suggestion is not justification.
- The developer MUST verify the exact package name, publisher/maintainer, source registry, release history, license, integrity, and known vulnerabilities before installation.
- Newly published, low-reputation, abandoned, single-maintainer, or unexpectedly named packages MUST receive Security review or be rejected. Hallucinated and typosquatted packages MUST be treated as suspected malicious artifacts.
- Dependencies MUST come from approved registries and MUST be pinned using the ecosystem's lockfile or immutable digest. Lockfiles MUST be committed and reviewed.
- Install scripts, build plugins, generators, GitHub Actions, container base images, model artifacts, and MCP packages are executable supply-chain components and MUST receive the same scrutiny as application dependencies.
- CI MUST run software composition analysis and verify lockfile consistency. High-risk repositories MUST also verify provenance/signatures where available and generate an SBOM for each release.
- A dependency change MUST NOT disable audit checks, relax registry policy, introduce an unapproved source, or silently broaden transitive dependencies.
- Known vulnerabilities MUST meet the same blocking and exception rules as first-party findings. No vulnerability may be ignored solely because no exploit is known.

## 9. Secure design and coding rules

For every change, the developer and reviewers MUST verify all applicable rules below:

### Access, authentication, and sessions

- Enforce authorization server-side on every protected operation and object; deny by default and prevent horizontal and vertical privilege escalation.
- Use approved identity and session libraries. Do not design custom authentication, token, password, MFA, or session protocols.
- Apply least privilege to users, services, jobs, databases, cloud roles, and agents. Privileged operations MUST be explicit and auditable.
- Protect credentials and session tokens in transit and at rest; enforce secure cookie and token lifecycle settings where applicable.

### Input, output, and execution

- Treat every external value as untrusted, including AI/tool output, files, headers, URLs, queues, events, and data retrieved from storage.
- Validate type, length, range, format, encoding, and business rules at the trust boundary using allowlists where practical.
- Use parameterized queries and context-appropriate output encoding. Never construct commands, queries, templates, paths, or markup through unsafe concatenation.
- Prevent SSRF with destination allowlists, URL parsing, DNS/IP controls, redirect limits, timeouts, and blocked internal/metadata ranges.
- Apply safe file-name handling, canonicalization, storage isolation, content checks, and size limits to file operations.
- Avoid unsafe deserialization, dynamic evaluation, shell invocation, and runtime code generation. A required use needs a threat model and Security approval.

### Cryptography and sensitive data

- Use organization-approved, maintained cryptographic libraries and algorithms. Do not invent cryptography or hard-code keys, nonces, salts, or secrets.
- Collect, retain, return, and log only the minimum sensitive data required. Apply encryption, access control, retention, and deletion requirements.
- Compare secrets using safe library functions where timing exposure is relevant, and fail closed on verification errors.

### Configuration, errors, and logging

- Production configuration MUST be secure by default: debug disabled, unnecessary endpoints/features removed, restrictive CORS, hardened headers, safe permissions, and no default credentials.
- Handle errors and exceptional conditions explicitly. Fail securely, preserve transactional integrity, bound retries/timeouts, and do not expose stack traces, queries, paths, credentials, or sensitive internals.
- Generate security events for authentication, authorization, administrative, data-access, validation, and security-control failures. Logs MUST support alerting and investigation without containing secrets or excessive sensitive data.
- Security controls MUST NOT depend solely on client-side checks or an AI model's judgment.

### Design and tests

- Material features MUST document assets, actors, trust boundaries, abuse cases, security assumptions, and failure modes.
- Tests MUST cover authorization, validation, negative cases, failure paths, and prior security regressions where applicable.
- Claude MUST NOT delete, skip, weaken, fabricate, or rewrite tests merely to make the build pass. Any test removal or reduced assertion requires an explicit PR justification.
- Security-relevant behavior MUST be deterministic and enforced in code or policy, not only by a prompt.

## 10. Change-risk triggers

The PR MUST be labeled **security-sensitive** when it changes authentication, authorization, cryptography, secrets, validation, deserialization, file handling, network egress, logging, privacy, dependency sources, CI/CD, infrastructure, deployment, agent prompts or memory, AI instructions, MCP/tools, or security tests.

A security-sensitive PR requires:

- A human reviewer with relevant security competence.
- Applicable code-owner approval.
- Updated threat model and ASVS mapping when trust boundaries or controls change.
- Focused abuse/negative tests.
- Security approval for high-impact auth, cryptography, production privilege, agent autonomy, or restricted-data changes.

## 11. Developer self-review

Before opening the PR, the developer MUST:

- Inspect the complete diff and list all AI-touched files, including tests, lockfiles, generated files, CI, deployment, and instruction files.
- Confirm every change is within scope and every claimed fact, API, package, configuration option, and security property against authoritative documentation or executable evidence.
- Remove dead code, debug behavior, placeholders, insecure fallbacks, copied secrets, misleading comments, and unnecessary permissions.
- Run formatting, linting, type checking, unit/integration tests, secret scanning, SAST, and dependency scanning required by the repository.
- Review error paths, concurrency, resource limits, transactions, input boundaries, authorization, and logging—not only the happy path.
- Ask Claude to critique its work MAY be used as an additional check, but the result MUST NOT be treated as independent review or approval.
- Record unresolved risks and assumptions in the PR. Silence is not acceptance.

## 12. Pull request requirements

Every AI-assisted PR MUST contain:

- Change purpose, scope, and acceptance criteria.
- The statement `AI-assisted development: Claude` and a concise description of what Claude generated or changed.
- Risk classification and whether the change is security-sensitive.
- Threat-model and applicable ASVS references for new features or material control changes.
- Complete test and security-scan evidence, including tool names, relevant versions, results, and links to immutable CI runs.
- New or changed dependencies with verification rationale.
- Data-classification impact, migrations, rollout/rollback plan, and monitoring impact when applicable.
- A list and rationale for unexpected or out-of-scope-looking files such as lockfiles, tests, generated code, CI, deployment, or AI instruction files.
- The Codex review report required by section 13 and the disposition of every finding.
- Links to approved, unexpired exceptions.

The PR description MUST NOT rely on an AI-generated summary as proof of what changed. Reviewers MUST inspect the actual diff. Force-pushes or commits after review invalidate approvals and review evidence unless branch protection re-runs the required controls.

## 13. Independent Codex review

Codex MUST review the final proposed diff before human approval. The review MUST use an organization-approved Codex environment and a clean review context separate from the Claude development session.

Review independence requires:

- Codex receives the base commit, head commit, full diff, relevant source and tests, approved requirements, and this standard.
- Codex MUST NOT rely on Claude's reasoning, chat transcript, self-review, or security conclusions. The PR description is context, not evidence.
- Codex MUST inspect every changed file and consider affected callers, trust boundaries, configurations, dependencies, tests, and deployment behavior beyond the changed lines.
- The Codex review phase MUST be read-only. If Codex is later asked to propose a fix, that fix becomes new untrusted code and MUST be reviewed through the normal workflow.
- The review prompt MUST require correctness, security, privacy, supply-chain, failure-mode, and test-gap analysis, with special attention to OWASP ASVS and the OWASP Top 10:2025.
- Findings MUST identify severity, confidence, affected file/location, exploit or failure scenario, evidence, and a concrete remediation or verification step.
- Codex MUST state when it could not inspect required context or run a check. Absence of findings MUST NOT be represented as proof of security.

The committed or CI-linked review record MUST identify:

- Base and head commit SHAs.
- Codex product/model identifier and review time.
- Review prompt or centrally versioned prompt identifier.
- Files reviewed and tools/checks executed.
- Findings and limitations.

If the head SHA changes, Codex MUST review the new delta. A new full review is REQUIRED when fixes materially change design, trust boundaries, dependencies, security controls, instruction files, or more than a trivial portion of the original diff.

## 14. Findings and severity handling

| Severity | Meaning | Required action |
|---|---|---|
| Critical | Credible path to broad compromise, destructive unauthorized action, major secret/restricted-data exposure, authentication bypass, or similarly catastrophic impact. | Block merge and release. Notify Security immediately. Fix and re-review; exception requires executive risk owner and Security approval. |
| High | Credible exploitation causing significant confidentiality, integrity, availability, privilege, tenant, or supply-chain impact. | Block merge and release. Fix and re-review; exception requires Security and accountable business risk-owner approval. |
| Medium | Material weakness requiring additional conditions or with limited impact/scope. | Fix before merge, or record a Security-approved time-bound exception with compensating controls and owner. |
| Low | Limited security impact or defense-in-depth weakness. | Fix before merge when practical; otherwise create a tracked item with owner and due date. |
| Informational | No current vulnerability; useful hardening or maintainability observation. | Human reviewer records accept, backlog, or reject with rationale. |

Rules for disposition:

- Every scanner, Codex, and human security finding MUST have a recorded disposition: fixed, accepted exception, duplicate, or false positive.
- False-positive and severity-downgrade decisions MUST include technical evidence. Claude or Codex MUST NOT make the final disposition.
- A fix MUST include a regression test where practical and MUST be rescanned/re-reviewed by the control that raised the finding.
- Known-exploited or internet-exposed issues MAY be escalated above the table based on likelihood and exposure.
- Security disagreements go to Security; merge MUST remain blocked while a blocking finding is unresolved.

## 15. CI/CD security gates

Protected branches MUST prevent bypass by ordinary developers and MUST require successful, current checks against the exact head SHA.

| Gate | Minimum enforcement |
|---|---|
| Build and tests | Reproducible build; required unit/integration/security tests pass; no unexplained skipped or weakened tests. |
| Secret scan | No verified secret in source, history introduced by the PR, artifacts, logs, fixtures, or configuration. |
| SAST | No unresolved Critical or High finding; Medium follows section 14. |
| SCA and licenses | Lockfile verified; no prohibited license; no unresolved Critical or High known vulnerability; policy applied to transitive dependencies. |
| Supply-chain integrity | Approved registries/sources; pinned dependencies/actions/images; provenance/signature checks where required; release SBOM for high-risk systems. |
| IaC/container scan | Required when infrastructure or images are present; no unresolved Critical or High finding or prohibited configuration. |
| DAST/API scan | Required for internet-facing or designated high-risk deployable applications in an appropriate test environment. |
| Instruction/tool change | Changed AI rules, prompts, hooks, plugins, skills, or MCP definitions detected; designated owner approval and security tests present. |
| Review | Required human approvals, CODEOWNERS, Codex review record, and finding dispositions present and current. |
| Artifact integrity | Release artifact is generated by the trusted pipeline, linked to source SHA, access controlled, and signed/attested where required. |

Scanner configuration and suppression files are security-sensitive. Changes MUST be visible in the PR and approved by their code owner. CI MUST fail closed when a required scanner does not run, crashes, times out, cannot update required vulnerability data, or produces an unreadable result.

## 16. UAT and production gates

### UAT gate

Promotion to UAT requires:

- All PR and CI gates passed for the promoted SHA and artifact.
- Acceptance and negative/security tests mapped to the change have passed.
- Test data is synthetic or approved; production secrets and unrestricted production data are prohibited.
- UAT access is least privilege, environment separation is verified, and outbound integrations cannot perform unintended production actions.
- Critical and High findings are closed. Medium findings have an approved exception when not fixed.
- Rollback, monitoring, and incident-response expectations are documented and testable.

The UAT approver MUST record the tested artifact identifier and decision.

### Production gate

Production release requires:

- The exact UAT-approved, immutable artifact is promoted; rebuilding between environments is prohibited unless the rebuilt artifact repeats all gates.
- Required human, code-owner, Security, UAT, and release approvals are current.
- Secrets are supplied through the approved secret manager; production permissions, network policy, debug settings, telemetry, alerts, backups, and rollback are verified.
- Database and state migrations have reviewed forward and rollback/recovery procedures.
- No unresolved Critical or High finding exists. Other accepted findings have valid exceptions and compensating controls.
- The release record links source SHA, artifact digest, SBOM where required, CI evidence, approvals, exceptions, and deployment result.

Emergency changes MUST still receive independent human review, secret scanning, targeted tests, and a documented release decision before deployment. Any deferred gate requires an incident/change record, Security approval, and completion within the approved emergency window.

## 17. Exception process

An exception request MUST be approved before merge or promotion and MUST contain:

- The exact rule, repository, component, environment, and change covered.
- Business justification and why a compliant alternative is not currently feasible.
- Threat scenario, affected data/assets, likelihood, impact, and residual risk.
- Compensating controls and evidence that they operate.
- Named technical owner and accountable business risk owner.
- Remediation plan, due date, and an expiry no longer than 90 days unless Security documents a shorter or longer risk-based period.
- Security approval; Critical exceptions also require the executive risk owner.

Exceptions MUST be narrowly scoped, time-bound, reviewable, and linked from the PR and release record. They MUST NOT silently renew. Expiry automatically restores the blocking control. An exception cannot waive legal, contractual, privacy, or regulatory obligations.

## 18. Audit evidence and retention

The team MUST retain, under the organization's evidence-retention schedule:

- PR diff and commit SHAs; author, reviewer, code-owner, Security, UAT, and release approvals.
- AI-assisted-development declaration and affected-file scope.
- Codex review prompt/version, model/product identifier, report, limitations, and finding dispositions.
- Test, SAST, SCA, secret, IaC/container, DAST, provenance, and artifact-integrity results.
- Threat models, ASVS mappings, dependency approvals, SBOMs, exceptions, and remediation tickets.
- AI/MCP/tool inventory, approval, version/integrity, permission scope, and security-relevant audit events.
- Artifact digest, deployment environment, deployment identity, timestamp, and rollback result if used.

Evidence MUST be tamper resistant, access controlled, searchable by repository and release, and linked to the exact source and artifact. Prompts or tool logs containing secrets or unnecessary personal data MUST NOT be retained; preserve metadata and redacted evidence instead.

## 19. Prohibited actions

The following are prohibited:

- Merging or releasing code solely because Claude or Codex says it is safe.
- Allowing Claude to self-approve, be the final reviewer, merge, or authorize production release.
- Treating Codex review as a replacement for accountable human review.
- Sending secrets, production/customer data, or unauthorized third-party content to an AI system.
- Using personal, free, public, or otherwise unapproved AI accounts for non-public repository work.
- Blindly accepting generated code, commands, packages, links, tests, security suppressions, or configuration.
- Running AI-suggested install scripts or commands with elevated privileges without human inspection and authorization.
- Granting an AI agent unrestricted filesystem, network, cloud, source-control, secret-store, or production access.
- Auto-approving destructive, privileged, externally visible, or data-sharing tool calls.
- Permitting an agent to disable controls, alter its governing instructions, hide changes, delete evidence, or weaken tests to obtain a pass.
- Bypassing branch protection, scanners, required review, or a finding through rewording, generated evidence, splitting changes, or unrecorded manual action.
- Using live secrets or sensitive production data in tests, prompts, examples, screenshots, logs, or review artifacts.

## 20. Concise checklists

### Developer checklist

- [ ] Scope, acceptance criteria, risk tier, data classification, trust boundaries, and applicable ASVS controls are recorded.
- [ ] Claude used only approved accounts, tools, data, and least-privilege access.
- [ ] I reviewed every changed file and verified generated APIs, dependencies, claims, and security properties.
- [ ] No secrets or restricted data entered prompts, tools, code, tests, logs, or artifacts.
- [ ] Authorization, validation, encoding, error handling, logging, crypto, and failure modes were checked where applicable.
- [ ] New dependencies and lockfile changes were independently verified.
- [ ] Required positive, negative, abuse, regression, and rollback tests exist and pass.
- [ ] Required scans pass; every finding has evidence-backed disposition.
- [ ] AI instruction, MCP/tool, CI, test, and out-of-scope-looking changes are explicitly identified.
- [ ] PR evidence is tied to the final head SHA and Codex review is requested only after self-review.

### Codex and human reviewer checklist

- [ ] Codex reviewed the final full diff in a separate, approved, read-only review context.
- [ ] Review evidence records base/head SHAs, prompt/version, model/product, coverage, findings, and limitations.
- [ ] Every file, including tests, lockfiles, generated files, CI/deployment, and AI instruction/tool files, was inspected by a human.
- [ ] Security requirements, threat model, ASVS mapping, trust boundaries, and data flows match the implementation.
- [ ] Authn/authz, injection, secrets, crypto, misconfiguration, supply chain, logging, exceptional conditions, and abuse cases were considered.
- [ ] Tests and scanners are meaningful and were not weakened, skipped, fabricated, or suppressed without approval.
- [ ] Each Codex, scanner, and human finding has an evidence-backed human disposition; fixes were re-reviewed.
- [ ] Required CODEOWNERS, Security, UAT, and release approvals or valid exceptions are present.
- [ ] Approval applies to the current head SHA and exact release artifact.
- [ ] I am making the decision as an accountable human; AI output is supporting evidence only.

## 21. References

This standard operationalizes concepts from:

- [OWASP Application Security Verification Standard (ASVS) 5.0.0](https://owasp.org/www-project-application-security-verification-standard/)
- [OWASP Developer Guide](https://devguide.owasp.org/)
- [OWASP Top 10:2025](https://owasp.org/Top10/2025/)
- [OWASP Secure Coding with AI Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Secure_Coding_with_AI_Cheat_Sheet.html)
- [OWASP AI Agent Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/AI_Agent_Security_Cheat_Sheet.html)
- [OWASP MCP Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/MCP_Security_Cheat_Sheet.html)
- [OpenSSF Security-Focused Guide for AI Code Assistant Instructions](https://best.openssf.org/Security-Focused-Guide-for-AI-Code-Assistant-Instructions)
- [NIST SP 800-218, Secure Software Development Framework (SSDF)](https://csrc.nist.gov/pubs/sp/800/218/final)
- [NIST SP 800-218A, Generative AI and Dual-Use Foundation Models SSDF Community Profile](https://csrc.nist.gov/pubs/sp/800/218/a/final)
- [OpenAI Codex code review documentation](https://learn.chatgpt.com/docs/code-review)

Where a reference is updated, Security MUST assess the change before altering the control baseline. A reference update does not silently weaken an existing requirement.
