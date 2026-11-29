# G203 — provenance of six applied production migrations (2026-11-29)

Source: read-only comparison of production Supabase `supabase_migrations.schema_migrations` against `supabase/migrations` at Git commit `1ef291e334973ef2cc1a94546436b53c36f554ed`.

- 114 production versions; 108 canonical repository SQL files.
- 108 common versions, zero repository-only versions, six production-only versions.
- Do not run `db push`, `migration repair`, or replay any of these statements on production.

| Version | Applied name | Statements | Characters | MD5 of SQL statements joined with LF |
|---|---|---:|---:|---|
| 20261110062359 | privacy_policy_document_receipts_guard | 1 | 1227 | `5ddc671d4f2921e7674c99dd9c2fdcfc` |
| 20261113024259 | g08_prod_16_scoped_fk_ownership_guard_atomic_20261112 | 1 | 13059 | `7e579e24ff3eacbae52477dd8c951a14` |
| 20261113201924 | g10_platform_members_safe_admin_20261113 | 1 | 6338 | `2a3bed392600329f42ccbc74e78da201` |
| 20261124054538 | g07_private_approvals_and_immutable_consignments_20261124 | 1 | 18638 | `cfffa327f3f677e154aeca979397105d` |
| 20261124054553 | g07_approved_public_crm_receipt_guard_20261124 | 1 | 4757 | `1798df2ad2f2298186e19b1767fcb66b` |
| 20261129082708 | g203_checkout_pause_and_admin_reason_five | 1 | 5209 | `41fb00c7a322497756e7ef682645a939` |

The exact latest SQL body is preserved in [the read-only snapshot](snapshots/applied-original-20261129082708-g203_checkout_pause_and_admin_reason_five.sql). Its ledger version is 20261129082708, installed successfully and independently verified (issue #203, comment 7253120242). It includes production-specific preconditions and postconditions, so it is **not a bootstrap migration**. In particular, the precondition requires LIVE configuration and no outstanding LIVE orders; function hashes depend on the installed baseline. Its presence in this archive does not authorize execution.

The remaining five bodies have been identified by ledger metadata; they have not yet been archived or reviewed for replay suitability. The 108-file canonical replay suite is deliberately unchanged. A separate reconciliation needs exact bodies, provenance checks and isolated PG17 replay with explicitly reviewed prerequisites and updated manifests. No production writes were performed during this provenance extraction.
