import checklistsData from './checklists.json';
import legalThresholdsData from './legal-thresholds.json';

export * from './lead-scoring';
export * from './seo-schemas';

export type VnsgRuleAssetClass =
  | 'REAL_ESTATE'
  | 'MACHINERY'
  | 'VEHICLE'
  | 'ENTERPRISE'
  | 'INTANGIBLE';

export type VnsgChecklistStatusRule =
  | 'PENDING'
  | 'SUBMITTED'
  | 'VERIFIED'
  | 'REJECTED'
  | 'WAIVED_BY_DIRECTOR';

export interface ChecklistTemplateItemRule {
  code: string;
  name: string;
  is_mandatory: boolean;
  allow_director_waiver: boolean;
  ocr_document_type?: string;
  condition_tag?: string;
  accepted_mime_types: string[];
}

export interface AssetChecklistTemplateRule {
  asset_class: VnsgRuleAssetClass;
  display_name: string;
  circular_ref: string;
  allowed_methods: string[];
  ocr_fields: string[];
  items: ChecklistTemplateItemRule[];
}

export const VNSG_CHECKLIST_RULES = checklistsData as {
  version: string;
  legal_basis: string[];
  checklist_statuses: VnsgChecklistStatusRule[];
  templates: Record<VnsgRuleAssetClass, AssetChecklistTemplateRule>;
};

export const VNSG_LEGAL_THRESHOLDS = legalThresholdsData;

export function getChecklistTemplateForAsset(
  assetClass: VnsgRuleAssetClass,
): AssetChecklistTemplateRule {
  return VNSG_CHECKLIST_RULES.templates[assetClass];
}
