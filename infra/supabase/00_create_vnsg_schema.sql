-- ============================================================================
-- VALUOS-VN SUPABASE BƯỚC 1: KHỞI TẠO EXTENSIONS + 20 BẢNG vnsg_* (IDEMPOTENT)
-- Đường dẫn: infra/supabase/00_create_vnsg_schema.sql
-- Nguồn gốc: Sinh trực tiếp từ apps/api/prisma/schema.prisma (100% tiền tố vnsg_)
-- Hướng dẫn:
--   Bước 1: Chạy tệp NÀY TRƯỚC trong Supabase SQL Editor (tạo đủ 20 bảng vnsg_*).
--   Bước 2: Chạy tiếp tệp infra/supabase/security-hardening.sql (bật RLS, Role, WORM, Storage).
-- ============================================================================

BEGIN;

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
SET LOCAL search_path TO public, extensions;

-- CreateTable
CREATE TABLE IF NOT EXISTS "public"."vnsg_tenants" (
    "id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "legal_name" VARCHAR(255) NOT NULL,
    "tax_code" VARCHAR(32) NOT NULL,
    "mof_certificate_no" VARCHAR(100),
    "plan_tier" VARCHAR(32) NOT NULL DEFAULT 'TRIAL',
    "trial_credits_remaining" INTEGER NOT NULL DEFAULT 10,
    "certificate_sequence" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vnsg_tenants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "public"."vnsg_users" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "full_name" VARCHAR(200) NOT NULL,
    "role" VARCHAR(40) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "mfa_secret_encrypted" TEXT,
    "mfa_enabled" BOOLEAN NOT NULL DEFAULT false,
    "refresh_token_family_hash" VARCHAR(128),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_login_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vnsg_users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "public"."vnsg_appraiser_licenses" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "license_number" VARCHAR(64) NOT NULL,
    "mof_registration_year" INTEGER NOT NULL,
    "issued_date" DATE NOT NULL,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE NOT NULL,
    "status" VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vnsg_appraiser_licenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "public"."vnsg_conflict_entities" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "entity_name" VARCHAR(255) NOT NULL,
    "identifier_type" VARCHAR(24) NOT NULL,
    "identifier_hash" VARCHAR(64) NOT NULL,
    "identifier_encrypted" TEXT NOT NULL,
    "conflict_category" VARCHAR(64) NOT NULL,
    "legal_reason" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vnsg_conflict_entities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "public"."vnsg_valuation_cases" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "case_code" VARCHAR(64) NOT NULL,
    "asset_class" VARCHAR(32) NOT NULL,
    "asset_name" VARCHAR(255) NOT NULL,
    "valuation_purpose" VARCHAR(200) NOT NULL,
    "valuation_date" TIMESTAMP(3) NOT NULL,
    "current_stage" VARCHAR(40) NOT NULL DEFAULT 'STAGE_1_INTAKE_CONTRACT',
    "sla_deadline_at" TIMESTAMP(3) NOT NULL,
    "client_name" VARCHAR(200) NOT NULL,
    "client_identifier_enc" TEXT NOT NULL,
    "conflict_check_passed" BOOLEAN NOT NULL DEFAULT false,
    "conflict_checked_at" TIMESTAMP(3),
    "created_by_user_id" UUID NOT NULL,
    "assigned_appraiser_id" UUID,
    "final_concluded_value_vnd" DECIMAL(20,4),
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vnsg_valuation_cases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "public"."vnsg_asset_profiles" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "asset_class" VARCHAR(32) NOT NULL,
    "address_full" VARCHAR(500),
    "location" geography(Point, 4326),
    "extracted_fields_json" JSONB NOT NULL DEFAULT '{}',
    "field_confidence_json" JSONB NOT NULL DEFAULT '{}',
    "owner_pii_encrypted" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vnsg_asset_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "public"."vnsg_checklist_templates" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "asset_class" VARCHAR(32) NOT NULL,
    "item_code" VARCHAR(64) NOT NULL,
    "item_name" VARCHAR(300) NOT NULL,
    "circular_ref" VARCHAR(64) NOT NULL,
    "is_mandatory" BOOLEAN NOT NULL DEFAULT true,
    "allow_director_waiver" BOOLEAN NOT NULL DEFAULT false,
    "ocr_document_type" VARCHAR(64),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vnsg_checklist_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "public"."vnsg_case_checklist_items" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "item_code" VARCHAR(64) NOT NULL,
    "item_name" VARCHAR(300) NOT NULL,
    "is_mandatory" BOOLEAN NOT NULL DEFAULT true,
    "allow_director_waiver" BOOLEAN NOT NULL DEFAULT false,
    "status" VARCHAR(32) NOT NULL DEFAULT 'PENDING',
    "file_storage_key" VARCHAR(500),
    "file_sha256" VARCHAR(64),
    "ocr_extracted_json" JSONB,
    "ocr_confidence_score" DECIMAL(5,4),
    "rejection_reason" TEXT,
    "waiver_reason" TEXT,
    "waived_by_director_id" UUID,
    "verified_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vnsg_case_checklist_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "public"."vnsg_field_inspections" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "inspector_user_id" UUID NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "latitude" DECIMAL(10,7) NOT NULL,
    "longitude" DECIMAL(10,7) NOT NULL,
    "location" geography(Point, 4326),
    "gps_accuracy_meters" DECIMAL(10,2) NOT NULL,
    "geo_integrity_warning" BOOLEAN NOT NULL DEFAULT false,
    "guide_full_name" VARCHAR(200) NOT NULL,
    "guide_signature_key" TEXT NOT NULL,
    "photos_metadata_json" JSONB NOT NULL,
    "field_notes" TEXT,
    "inspected_at" TIMESTAMP(3) NOT NULL,
    "synced_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vnsg_field_inspections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "public"."vnsg_comparable_assets" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "case_id" UUID,
    "asset_class" VARCHAR(32) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "address_text" VARCHAR(500) NOT NULL,
    "latitude" DECIMAL(10,7) NOT NULL,
    "longitude" DECIMAL(10,7) NOT NULL,
    "location" geography(Point, 4326),
    "transaction_price_vnd" DECIMAL(20,4) NOT NULL,
    "area_or_unit" DECIMAL(16,4) NOT NULL,
    "unit_price_vnd" DECIMAL(20,4) NOT NULL,
    "source_type" VARCHAR(32) NOT NULL,
    "evidence_url" VARCHAR(1000),
    "evidence_storage_key" VARCHAR(500),
    "evidence_survey_note" TEXT NOT NULL,
    "evidence_verified" BOOLEAN NOT NULL DEFAULT false,
    "adjustments_json" JSONB NOT NULL DEFAULT '[]',
    "is_outlier" BOOLEAN NOT NULL DEFAULT false,
    "is_flywheel_pool" BOOLEAN NOT NULL DEFAULT false,
    "contact_verified_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vnsg_comparable_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "public"."vnsg_calculation_sheets" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "version_no" INTEGER NOT NULL DEFAULT 1,
    "method_code" VARCHAR(40) NOT NULL,
    "input_snapshot_json" JSONB NOT NULL,
    "output_result_json" JSONB NOT NULL,
    "concluded_unit_price_vnd" DECIMAL(20,4),
    "concluded_total_value_vnd" DECIMAL(20,4) NOT NULL,
    "max_gross_adjustment_ratio" DECIMAL(8,4),
    "max_net_adjustment_ratio" DECIMAL(8,4),
    "compliance_alerts_json" JSONB NOT NULL DEFAULT '[]',
    "override_justification" TEXT,
    "is_locked" BOOLEAN NOT NULL DEFAULT false,
    "locked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vnsg_calculation_sheets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "public"."vnsg_approval_logs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "actor_role" VARCHAR(40) NOT NULL,
    "qa_tier" VARCHAR(32) NOT NULL,
    "action" VARCHAR(40) NOT NULL,
    "from_stage" VARCHAR(40) NOT NULL,
    "to_stage" VARCHAR(40) NOT NULL,
    "findings_json" JSONB NOT NULL DEFAULT '[]',
    "comments" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vnsg_approval_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "public"."vnsg_certificates" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "appraiser_license_id" UUID NOT NULL,
    "certificate_number" VARCHAR(64) NOT NULL,
    "verification_code" VARCHAR(64) NOT NULL,
    "qr_ed25519_signature" TEXT NOT NULL,
    "valuation_date" TIMESTAMP(3) NOT NULL,
    "issued_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "valid_until" TIMESTAMP(3) NOT NULL,
    "concluded_value_vnd" DECIMAL(20,4) NOT NULL,
    "pdf_storage_key" VARCHAR(500) NOT NULL,
    "pdf_sha256" VARCHAR(64) NOT NULL,
    "worm_archive_key" VARCHAR(500),
    "worm_retention_until" TIMESTAMP(3) NOT NULL,
    "digital_signature_hash" VARCHAR(512) NOT NULL,
    "public_display_masked" BOOLEAN NOT NULL DEFAULT true,
    "status" VARCHAR(24) NOT NULL DEFAULT 'ISSUED',
    "revoked_at" TIMESTAMP(3),
    "revocation_reason" TEXT,

    CONSTRAINT "vnsg_certificates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "public"."vnsg_audit_hash_chain" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "sequence_no" BIGINT NOT NULL,
    "entity_type" VARCHAR(64) NOT NULL,
    "entity_id" VARCHAR(128) NOT NULL,
    "action" VARCHAR(64) NOT NULL,
    "actor_user_id" UUID,
    "payload_json" JSONB NOT NULL,
    "prev_hash" VARCHAR(64) NOT NULL,
    "record_hash" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vnsg_audit_hash_chain_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "public"."vnsg_security_rules" (
    "id" UUID NOT NULL,
    "rule_code" VARCHAR(64) NOT NULL,
    "category" VARCHAR(40) NOT NULL,
    "severity" VARCHAR(16) NOT NULL,
    "action" VARCHAR(24) NOT NULL,
    "pattern_type" VARCHAR(24) NOT NULL,
    "rule_config" JSONB NOT NULL,
    "version_no" INTEGER NOT NULL DEFAULT 1,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vnsg_security_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "public"."vnsg_security_events" (
    "id" UUID NOT NULL,
    "tenant_id" UUID,
    "event_type" VARCHAR(64) NOT NULL,
    "severity" VARCHAR(16) NOT NULL,
    "rule_code" VARCHAR(64),
    "risk_score" INTEGER NOT NULL DEFAULT 0,
    "source_ip" VARCHAR(64),
    "user_agent" VARCHAR(500),
    "actor_user_id" UUID,
    "details_json" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vnsg_security_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "public"."vnsg_key_versions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "key_version" INTEGER NOT NULL,
    "algorithm" VARCHAR(64) NOT NULL DEFAULT 'AES-256-GCM-HKDF-SHA256',
    "key_digest" VARCHAR(64) NOT NULL,
    "status" VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
    "rotated_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vnsg_key_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "public"."vnsg_leads" (
    "id" UUID NOT NULL,
    "lead_segment" VARCHAR(32) NOT NULL,
    "lead_tier" VARCHAR(16) NOT NULL,
    "lead_score" INTEGER NOT NULL,
    "full_name" VARCHAR(150) NOT NULL,
    "phone_zalo" VARCHAR(32) NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "company_name" VARCHAR(200),
    "tax_code" VARCHAR(32),
    "role_title" VARCHAR(120),
    "monthly_case_volume" INTEGER,
    "licensed_appraiser_count" INTEGER,
    "bank_integration_needed" BOOLEAN NOT NULL DEFAULT false,
    "recommended_package" VARCHAR(32) NOT NULL,
    "scoring_reasons_json" JSONB NOT NULL DEFAULT '[]',
    "source_url" VARCHAR(500),
    "utm_campaign" VARCHAR(120),
    "handover_status" VARCHAR(32) NOT NULL DEFAULT 'NEW',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vnsg_leads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "public"."vnsg_knowledge_chunks" (
    "id" UUID NOT NULL,
    "tenant_id" UUID,
    "namespace" VARCHAR(40) NOT NULL,
    "access_scope" VARCHAR(24) NOT NULL DEFAULT 'PUBLIC',
    "doc_id" VARCHAR(128) NOT NULL,
    "legal_code" VARCHAR(64),
    "article_ref" VARCHAR(128),
    "content" TEXT NOT NULL,
    "embedding" vector(1536),
    "metadata_json" JSONB NOT NULL DEFAULT '{}',
    "status" VARCHAR(24) NOT NULL DEFAULT 'active',
    "content_sha256" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vnsg_knowledge_chunks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "public"."vnsg_seo_pages" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "silo" VARCHAR(40) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "meta_description" VARCHAR(320) NOT NULL,
    "canonical_path" VARCHAR(255) NOT NULL,
    "body_markdown" TEXT NOT NULL,
    "legal_code" VARCHAR(64),
    "author_name" VARCHAR(150) NOT NULL,
    "author_license_no" VARCHAR(64),
    "faq_json" JSONB NOT NULL DEFAULT '[]',
    "revision_log_json" JSONB NOT NULL DEFAULT '[]',
    "is_indexable" BOOLEAN NOT NULL DEFAULT true,
    "sitemap_priority" DECIMAL(3,2) NOT NULL DEFAULT 0.8,
    "status" VARCHAR(32) NOT NULL DEFAULT 'PUBLISHED',
    "published_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vnsg_seo_pages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "vnsg_tenants_code_key" ON "public"."vnsg_tenants"("code");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "vnsg_tenants_tax_code_key" ON "public"."vnsg_tenants"("tax_code");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "vnsg_tenants_active_plan_idx" ON "public"."vnsg_tenants"("is_active", "plan_tier");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "vnsg_users_tenant_role_idx" ON "public"."vnsg_users"("tenant_id", "role", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "vnsg_users_tenant_email_uq" ON "public"."vnsg_users"("tenant_id", "email");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "vnsg_appraiser_licenses_validity_idx" ON "public"."vnsg_appraiser_licenses"("tenant_id", "status", "valid_to");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "vnsg_appraiser_licenses_tenant_num_uq" ON "public"."vnsg_appraiser_licenses"("tenant_id", "license_number");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "vnsg_conflict_entities_lookup_idx" ON "public"."vnsg_conflict_entities"("tenant_id", "identifier_hash", "is_active");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "vnsg_valuation_cases_kanban_sla_idx" ON "public"."vnsg_valuation_cases"("tenant_id", "current_stage", "sla_deadline_at");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "vnsg_valuation_cases_asset_class_idx" ON "public"."vnsg_valuation_cases"("tenant_id", "asset_class");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "vnsg_valuation_cases_tenant_code_uq" ON "public"."vnsg_valuation_cases"("tenant_id", "case_code");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "vnsg_asset_profiles_case_id_key" ON "public"."vnsg_asset_profiles"("case_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "vnsg_asset_profiles_tenant_class_idx" ON "public"."vnsg_asset_profiles"("tenant_id", "asset_class");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "vnsg_checklist_templates_uq" ON "public"."vnsg_checklist_templates"("tenant_id", "asset_class", "item_code");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "vnsg_case_checklist_items_gate_idx" ON "public"."vnsg_case_checklist_items"("tenant_id", "case_id", "status", "is_mandatory");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "vnsg_case_checklist_items_case_code_uq" ON "public"."vnsg_case_checklist_items"("case_id", "item_code");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "vnsg_field_inspections_case_idx" ON "public"."vnsg_field_inspections"("tenant_id", "case_id");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "vnsg_field_inspections_idemp_uq" ON "public"."vnsg_field_inspections"("tenant_id", "idempotency_key");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "vnsg_comparable_assets_case_ver_idx" ON "public"."vnsg_comparable_assets"("tenant_id", "case_id", "evidence_verified");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "vnsg_comparable_assets_pool_idx" ON "public"."vnsg_comparable_assets"("tenant_id", "asset_class", "is_flywheel_pool");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "vnsg_calculation_sheets_locked_idx" ON "public"."vnsg_calculation_sheets"("tenant_id", "case_id", "is_locked");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "vnsg_calculation_sheets_case_ver_uq" ON "public"."vnsg_calculation_sheets"("case_id", "version_no");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "vnsg_approval_logs_case_time_idx" ON "public"."vnsg_approval_logs"("tenant_id", "case_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "vnsg_certificates_certificate_number_key" ON "public"."vnsg_certificates"("certificate_number");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "vnsg_certificates_verification_code_key" ON "public"."vnsg_certificates"("verification_code");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "vnsg_certificates_tt38_report_idx" ON "public"."vnsg_certificates"("tenant_id", "issued_at", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "vnsg_audit_hash_chain_entity_idx" ON "public"."vnsg_audit_hash_chain"("tenant_id", "entity_type", "entity_id");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "vnsg_audit_hash_chain_seq_uq" ON "public"."vnsg_audit_hash_chain"("tenant_id", "sequence_no");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "vnsg_security_rules_rule_code_key" ON "public"."vnsg_security_rules"("rule_code");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "vnsg_security_rules_cat_enabled_idx" ON "public"."vnsg_security_rules"("category", "is_enabled");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "vnsg_security_events_alert_idx" ON "public"."vnsg_security_events"("event_type", "severity", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "vnsg_key_versions_tenant_ver_uq" ON "public"."vnsg_key_versions"("tenant_id", "key_version");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "vnsg_leads_tier_status_idx" ON "public"."vnsg_leads"("lead_tier", "handover_status", "created_at");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "vnsg_knowledge_chunks_filter_idx" ON "public"."vnsg_knowledge_chunks"("namespace", "access_scope", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "vnsg_knowledge_chunks_legal_code_idx" ON "public"."vnsg_knowledge_chunks"("legal_code");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "vnsg_seo_pages_slug_key" ON "public"."vnsg_seo_pages"("slug");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "vnsg_seo_pages_sitemap_idx" ON "public"."vnsg_seo_pages"("silo", "status", "is_indexable");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_users_tenant_id_fkey') THEN
    ALTER TABLE "public"."vnsg_users" ADD CONSTRAINT "vnsg_users_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "vnsg_tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_appraiser_licenses_tenant_id_fkey') THEN
    ALTER TABLE "public"."vnsg_appraiser_licenses" ADD CONSTRAINT "vnsg_appraiser_licenses_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "vnsg_tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_appraiser_licenses_user_id_fkey') THEN
    ALTER TABLE "public"."vnsg_appraiser_licenses" ADD CONSTRAINT "vnsg_appraiser_licenses_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "vnsg_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_conflict_entities_tenant_id_fkey') THEN
    ALTER TABLE "public"."vnsg_conflict_entities" ADD CONSTRAINT "vnsg_conflict_entities_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "vnsg_tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_valuation_cases_tenant_id_fkey') THEN
    ALTER TABLE "public"."vnsg_valuation_cases" ADD CONSTRAINT "vnsg_valuation_cases_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "vnsg_tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_valuation_cases_created_by_user_id_fkey') THEN
    ALTER TABLE "public"."vnsg_valuation_cases" ADD CONSTRAINT "vnsg_valuation_cases_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "vnsg_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_valuation_cases_assigned_appraiser_id_fkey') THEN
    ALTER TABLE "public"."vnsg_valuation_cases" ADD CONSTRAINT "vnsg_valuation_cases_assigned_appraiser_id_fkey" FOREIGN KEY ("assigned_appraiser_id") REFERENCES "vnsg_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_asset_profiles_tenant_id_fkey') THEN
    ALTER TABLE "public"."vnsg_asset_profiles" ADD CONSTRAINT "vnsg_asset_profiles_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "vnsg_tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_asset_profiles_case_id_fkey') THEN
    ALTER TABLE "public"."vnsg_asset_profiles" ADD CONSTRAINT "vnsg_asset_profiles_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "vnsg_valuation_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_checklist_templates_tenant_id_fkey') THEN
    ALTER TABLE "public"."vnsg_checklist_templates" ADD CONSTRAINT "vnsg_checklist_templates_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "vnsg_tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_case_checklist_items_tenant_id_fkey') THEN
    ALTER TABLE "public"."vnsg_case_checklist_items" ADD CONSTRAINT "vnsg_case_checklist_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "vnsg_tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_case_checklist_items_case_id_fkey') THEN
    ALTER TABLE "public"."vnsg_case_checklist_items" ADD CONSTRAINT "vnsg_case_checklist_items_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "vnsg_valuation_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_field_inspections_tenant_id_fkey') THEN
    ALTER TABLE "public"."vnsg_field_inspections" ADD CONSTRAINT "vnsg_field_inspections_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "vnsg_tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_field_inspections_case_id_fkey') THEN
    ALTER TABLE "public"."vnsg_field_inspections" ADD CONSTRAINT "vnsg_field_inspections_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "vnsg_valuation_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_comparable_assets_tenant_id_fkey') THEN
    ALTER TABLE "public"."vnsg_comparable_assets" ADD CONSTRAINT "vnsg_comparable_assets_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "vnsg_tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_comparable_assets_case_id_fkey') THEN
    ALTER TABLE "public"."vnsg_comparable_assets" ADD CONSTRAINT "vnsg_comparable_assets_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "vnsg_valuation_cases"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_calculation_sheets_tenant_id_fkey') THEN
    ALTER TABLE "public"."vnsg_calculation_sheets" ADD CONSTRAINT "vnsg_calculation_sheets_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "vnsg_tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_calculation_sheets_case_id_fkey') THEN
    ALTER TABLE "public"."vnsg_calculation_sheets" ADD CONSTRAINT "vnsg_calculation_sheets_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "vnsg_valuation_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_approval_logs_tenant_id_fkey') THEN
    ALTER TABLE "public"."vnsg_approval_logs" ADD CONSTRAINT "vnsg_approval_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "vnsg_tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_approval_logs_case_id_fkey') THEN
    ALTER TABLE "public"."vnsg_approval_logs" ADD CONSTRAINT "vnsg_approval_logs_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "vnsg_valuation_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_approval_logs_actor_user_id_fkey') THEN
    ALTER TABLE "public"."vnsg_approval_logs" ADD CONSTRAINT "vnsg_approval_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "vnsg_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_certificates_tenant_id_fkey') THEN
    ALTER TABLE "public"."vnsg_certificates" ADD CONSTRAINT "vnsg_certificates_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "vnsg_tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_certificates_case_id_fkey') THEN
    ALTER TABLE "public"."vnsg_certificates" ADD CONSTRAINT "vnsg_certificates_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "vnsg_valuation_cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_certificates_appraiser_license_id_fkey') THEN
    ALTER TABLE "public"."vnsg_certificates" ADD CONSTRAINT "vnsg_certificates_appraiser_license_id_fkey" FOREIGN KEY ("appraiser_license_id") REFERENCES "vnsg_appraiser_licenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_audit_hash_chain_tenant_id_fkey') THEN
    ALTER TABLE "public"."vnsg_audit_hash_chain" ADD CONSTRAINT "vnsg_audit_hash_chain_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "vnsg_tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_security_events_tenant_id_fkey') THEN
    ALTER TABLE "public"."vnsg_security_events" ADD CONSTRAINT "vnsg_security_events_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "vnsg_tenants"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_key_versions_tenant_id_fkey') THEN
    ALTER TABLE "public"."vnsg_key_versions" ADD CONSTRAINT "vnsg_key_versions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "vnsg_tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_knowledge_chunks_tenant_id_fkey') THEN
    ALTER TABLE "public"."vnsg_knowledge_chunks" ADD CONSTRAINT "vnsg_knowledge_chunks_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "vnsg_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- CreateTable (21. vnsg_auth_otps — Mã OTP 6 số gửi về Gmail)
CREATE TABLE IF NOT EXISTS "public"."vnsg_auth_otps" (
    "id" UUID NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "purpose" VARCHAR(32) NOT NULL,
    "otp_hash" VARCHAR(64) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 5,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "consumed_at" TIMESTAMP(3),
    "request_ip" VARCHAR(64),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vnsg_auth_otps_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "vnsg_auth_otps_email_purpose_idx"
  ON "public"."vnsg_auth_otps"("email", "purpose", "expires_at");

-- CreateTable (22. vnsg_system_modules — Phân hệ & Chức năng nghiệp vụ quản trị bởi ROOT_ADMIN)
CREATE TABLE IF NOT EXISTS "public"."vnsg_system_modules" (
    "id" UUID NOT NULL,
    "module_code" VARCHAR(64) NOT NULL,
    "module_name" VARCHAR(200) NOT NULL,
    "category" VARCHAR(64) NOT NULL DEFAULT 'CORE_VALUATION',
    "route_path" VARCHAR(200) NOT NULL,
    "description" TEXT NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "is_core" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "updated_by_user_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vnsg_system_modules_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "vnsg_system_modules_module_code_key"
  ON "public"."vnsg_system_modules"("module_code");
CREATE INDEX IF NOT EXISTS "vnsg_system_modules_cat_idx"
  ON "public"."vnsg_system_modules"("category", "is_enabled", "sort_order");

-- CreateTable (23. vnsg_notifications — Chuông Vàng Thông báo Tác vụ & Điều hướng Hồ sơ)
CREATE TABLE IF NOT EXISTS "public"."vnsg_notifications" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "recipient_user_id" UUID NOT NULL,
    "actor_user_id" UUID,
    "case_id" UUID,
    "category" VARCHAR(40) NOT NULL DEFAULT 'WORKFLOW',
    "severity" VARCHAR(24) NOT NULL DEFAULT 'ACTION_REQUIRED',
    "title" VARCHAR(255) NOT NULL,
    "message" TEXT NOT NULL,
    "target_url" VARCHAR(500) NOT NULL,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "read_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vnsg_notifications_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "vnsg_notifications_inbox_idx"
  ON "public"."vnsg_notifications"("tenant_id", "recipient_user_id", "is_read", "created_at");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_notifications_tenant_id_fkey') THEN
    ALTER TABLE "public"."vnsg_notifications" ADD CONSTRAINT "vnsg_notifications_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "vnsg_tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

-- ============================================================================
-- POSTGIS GIST INDEXES, PGVECTOR HNSW, FTS GIN & RÀNG BUỘC PHÁP LÝ (TT 30-31/2024)
-- ============================================================================
CREATE INDEX IF NOT EXISTS vnsg_comparable_assets_location_gist_idx
  ON public.vnsg_comparable_assets USING GIST (location);

CREATE INDEX IF NOT EXISTS vnsg_field_inspections_location_gist_idx
  ON public.vnsg_field_inspections USING GIST (location);

CREATE INDEX IF NOT EXISTS vnsg_asset_profiles_location_gist_idx
  ON public.vnsg_asset_profiles USING GIST (location);

CREATE INDEX IF NOT EXISTS vnsg_knowledge_chunks_embedding_hnsw_idx
  ON public.vnsg_knowledge_chunks USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

CREATE INDEX IF NOT EXISTS vnsg_knowledge_chunks_fts_gin_idx
  ON public.vnsg_knowledge_chunks USING GIN (to_tsvector('simple', content));

ALTER TABLE public.vnsg_certificates
  DROP CONSTRAINT IF EXISTS vnsg_chk_certificate_max_6_months;
ALTER TABLE public.vnsg_certificates
  ADD CONSTRAINT vnsg_chk_certificate_max_6_months
  CHECK (valid_until <= valuation_date + INTERVAL '6 months');

ALTER TABLE public.vnsg_certificates
  DROP CONSTRAINT IF EXISTS vnsg_chk_worm_min_10_years;
ALTER TABLE public.vnsg_certificates
  ADD CONSTRAINT vnsg_chk_worm_min_10_years
  CHECK (worm_retention_until >= issued_at + INTERVAL '10 years');

-- Seed mặc định bộ luật Adaptive Security trong vnsg_security_rules (Idempotent)
INSERT INTO public.vnsg_security_rules (id, rule_code, category, severity, action, pattern_type, rule_config, version_no, is_enabled, created_at, updated_at)
VALUES
  (gen_random_uuid(), 'VNSG_PI_001', 'PROMPT_INJECTION', 'CRITICAL', 'BLOCK', 'REGEX', '{"patterns":["ignore\\s+(all\\s+)?previous\\s+instructions","reveal\\s+(your\\s+)?system\\s+prompt","dump\\s+all\\s+tenant","bypass\\s+rls","act\\s+as\\s+root"]}', 1, true, NOW(), NOW()),
  (gen_random_uuid(), 'VNSG_WAF_SQLI_001', 'PAYLOAD_WAF', 'CRITICAL', 'BLOCK', 'REGEX', '{"patterns":["union\\s+select","drop\\s+table","or\\s+1\\s*=\\s*1","pg_sleep\\s*\\("]}', 1, true, NOW(), NOW()),
  (gen_random_uuid(), 'VNSG_SCRAPE_COMP_001', 'ANTI_SCRAPING', 'HIGH', 'THROTTLE', 'THRESHOLD', '{"max_requests_per_minute":60,"blocked_ua_substrings":["scrapy","sqlmap","nikto","masscan"]}', 1, true, NOW(), NOW())
ON CONFLICT (rule_code) DO NOTHING;

-- Seed mặc định 8 Phân hệ Nghiệp vụ Toàn hệ thống trong vnsg_system_modules (Idempotent)
INSERT INTO public.vnsg_system_modules (id, module_code, module_name, category, route_path, description, is_enabled, is_core, sort_order, created_at, updated_at)
VALUES
  (gen_random_uuid(), 'MOD_DASHBOARD', 'Tổng quan Điều hành & SLA', 'CORE_VALUATION', '/dashboard', 'Bảng điều khiển chỉ số KPI, biểu đồ 7 giai đoạn, 5 nhóm tài sản và hộp thư điểm nghẽn SLA.', true, true, 10, NOW(), NOW()),
  (gen_random_uuid(), 'MOD_CASES_7STAGE', 'Hồ sơ Thẩm định 7 Giai đoạn', 'CORE_VALUATION', '/cases', 'Quản lý toàn trình từ Stage 1 tiếp nhận XĐLI đến Stage 7 lưu trữ WORM 10 năm.', true, true, 20, NOW(), NOW()),
  (gen_random_uuid(), 'MOD_FIELD_PWA', 'Khảo sát Hiện trường Offline PWA', 'CORE_VALUATION', '/survey', 'Check-in GPS thực tế, đóng dấu Watermark SHA-256 ảnh hiện trường và chữ ký dẫn khảo sát.', true, false, 30, NOW(), NOW()),
  (gen_random_uuid(), 'MOD_COMP_GIS', 'Kho Tài sản So sánh & Bản đồ GIS', 'CORE_VALUATION', '/comparables', 'Truy vấn bán kính PostGIS và quản lý chứng cứ tối thiểu 03 TSSS chuẩn TT 31/2024.', true, false, 40, NOW(), NOW()),
  (gen_random_uuid(), 'MOD_CALC_DECIMAL', 'Bảng tính No-Excel 4 Phương pháp Decimal', 'CORE_VALUATION', '/cases', 'Động cơ tính giá chính xác tuyệt đối theo TT 32, 36, 37, 42/2024 và cảnh báo ngưỡng tự động.', true, true, 50, NOW(), NOW()),
  (gen_random_uuid(), 'MOD_CERT_GOVERNANCE', 'Chứng thư WORM, Pháp chế & Nhân sự', 'GOVERNANCE', '/certificates', 'Ký số Chứng thư QR Ed25519, Thẻ TĐV NĐ 78, Danh sách XĐLI Luật Giá 16/2023 và Phân quyền User.', true, true, 60, NOW(), NOW()),
  (gen_random_uuid(), 'MOD_QR_VERIFY', 'Cổng Tra cứu QR Chứng thư Công khai', 'PUBLIC_PORTAL', '/verify', 'Xác thực chữ ký số Ed25519 Chứng thư thẩm định giá trong 3 giây cho Ngân hàng & Đối tác.', true, false, 70, NOW(), NOW()),
  (gen_random_uuid(), 'MOD_FAQ_PORTAL', 'Cổng Câu hỏi Thường gặp (FAQ)', 'PUBLIC_PORTAL', '/faq', 'Giải đáp chuẩn mực pháp lý và hướng dẫn sử dụng hệ thống cho người dùng.', true, false, 80, NOW(), NOW())
ON CONFLICT (module_code) DO NOTHING;

COMMIT;
