# G203 — provenance of six applied production migrations (2026-11-29)

Source: read-only comparison of production Supabase `supabase_migrations.schema_migrations` against the repository's 108 canonical SQL files at commit `1ef291e334973ef2cc1a94546436b53c36f554ed`.

- 114 production versions; 108 canonical files; 108 common versions, no repository-only versions.
- Six remaining versions archived byte-for-byte as SQL statement bodies, with one ledger statement per version.
- **Historical evidence only. Do not run db push, migration repair, or replay these statements on production.**

| Version | Exact SQL snapshot | Characters | MD5 of SQL statement |
|---|---|---:|---|
| 20261110062359 | [privacy_policy_document_receipts_guard](snapshots/applied-original-20261110062359-privacy_policy_document_receipts_guard.sql) | 1227 | `5ddc671d4f2921e7674c99dd9c2fdcfc` |
| 20261113024259 | [g08_prod_16_scoped_fk_ownership_guard_atomic_20261112](snapshots/applied-original-20261113024259-g08_prod_16_scoped_fk_ownership_guard_atomic_20261112.sql) | 13059 | `7e579e24ff3eacbae52477dd8c951a14` |
| 20261113201924 | [g10_platform_members_safe_admin_20261113](snapshots/applied-original-20261113201924-g10_platform_members_safe_admin_20261113.sql) | 6338 | `2a3bed392600329f42ccbc74e78da201` |
| 20261124054538 | [g07_private_approvals_and_immutable_consignments_20261124](snapshots/applied-original-20261124054538-g07_private_approvals_and_immutable_consignments_20261124.sql) | 18638 | `cfffa327f3f677e154aeca979397105d` |
| 20261124054553 | [g07_approved_public_crm_receipt_guard_20261124](snapshots/applied-original-20261124054553-g07_approved_public_crm_receipt_guard_20261124.sql) | 4757 | `1798df2ad2f2298186e19b1767fcb66b` |
| 20261129082708 | [g203_checkout_pause_and_admin_reason_five](snapshots/applied-original-20261129082708-g203_checkout_pause_and_admin_reason_five.sql) | 5209 | `41fb00c7a322497756e7ef682645a939` |

The latest body is version 20261129082708 (issue #203, comment 7253120242). It requires LIVE payment configuration and exact existing function hashes. Several earlier scripts require specific PostgreSQL roles, prerequisites or explicit transactions. These bodies must not be placed into an automated replay sequence without isolated PG17 validation and approved changes to the canonical manifests. The 108-file canonical replay suite is deliberately unchanged. An archive is not canonical migration parity. No production writes performed.

## Rectification release: two further applied bodies

Production ledger now has 116 versions: 108 canonical files and eight exact archived SQL bodies. These release-specific guards are historical evidence, not fresh-install migrations.

| Version | Exact snapshot | Characters | MD5 |
|---|---|---:|---|
| 20261129091943 | [g203_checked_rectification_phase1](snapshots/applied-original-20261129091943-g203_checked_rectification_phase1.sql) | 4981 | `b5e094cb2bb120c87625af0c3637a303` |
| 20261129093048 | [g203_checked_rectification_phase2](snapshots/applied-original-20261129093048-g203_checked_rectification_phase2.sql) | 2405 | `f81d1c44a4b28ad59e9e6a4d788e254a` |

#466 deployed SHA 4d66235a; phase 2 only after both Railway services SUCCESS. New RPC authenticated=true, anon=false; legacy authenticated=false, anon=false; both bodies retained. See issue #203 comment 7253818572. No canonical replay or production re-execution authorized.
