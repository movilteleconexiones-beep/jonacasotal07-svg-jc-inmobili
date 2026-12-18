-- #490: deployed via migration agency_policy_fk_indexes_postlaunch, 09-Dec-2026.
-- Production verified empty target tables; future populated tables require scheduled index construction.
CREATE INDEX IF NOT EXISTS jco_policy_ext_evidence_doc_org_idx ON private.agency_policy_external_evidence (document_id,organization_id);
CREATE INDEX IF NOT EXISTS jco_policy_ext_upload_org_idx ON private.agency_policy_external_uploads (organization_id);
CREATE INDEX IF NOT EXISTS jco_policy_ext_upload_request_idx ON private.agency_policy_external_uploads (request_id);
CREATE INDEX IF NOT EXISTS jco_policy_owner_decl_rep_scope_idx ON private.agency_policy_owner_declarations (representative_id,organization_id,actor_user_id);
CREATE INDEX IF NOT EXISTS jco_policy_owner_decl_doc_scope_idx ON private.agency_policy_owner_declarations (document_id,organization_id);
CREATE INDEX IF NOT EXISTS jco_policy_owner_decl_request_idx ON private.agency_policy_owner_declarations (draft_request_id);
CREATE INDEX IF NOT EXISTS jco_policy_publication_ext_scope_idx ON private.agency_policy_publications (external_evidence_id,organization_id,document_id);
CREATE INDEX IF NOT EXISTS jco_policy_publication_doc_scope_idx ON private.agency_policy_publications (document_id,organization_id);
CREATE INDEX IF NOT EXISTS jco_policy_publication_signature_idx ON private.agency_policy_publications (signature_id);
CREATE INDEX IF NOT EXISTS jco_policy_review_decision_doc_scope_idx ON private.agency_policy_review_decisions (document_id,organization_id);
CREATE INDEX IF NOT EXISTS jco_policy_review_decision_org_idx ON private.agency_policy_review_decisions (organization_id);
CREATE INDEX IF NOT EXISTS jco_policy_review_decision_rep_idx ON private.agency_policy_review_decisions (representative_id);
CREATE INDEX IF NOT EXISTS jco_policy_review_doc_org_idx ON private.agency_policy_reviewed_documents (organization_id);
CREATE INDEX IF NOT EXISTS jco_policy_signature_rep_scope_idx ON private.agency_policy_signature_evidence (representative_id,organization_id,actor_user_id);
CREATE INDEX IF NOT EXISTS jco_policy_signature_doc_scope_idx ON private.agency_policy_signature_evidence (document_id,organization_id);
