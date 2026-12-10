'use client';

import { create } from 'zustand';
import type { VnsgUserRole } from '@valuos/shared-types';
import { setVnsgAccessToken, vnsgApiRequest } from '@/lib/api-client';

export interface RolePermissionMatrix {
  canCreateCase: boolean;
  canVerifyChecklist: boolean;
  canWaiveChecklist: boolean;
  canSubmitFieldSurvey: boolean;
  canManageComparables: boolean;
  canEvaluateCalculation: boolean;
  canApproveQaTier2: boolean;
  canIssueCertificate: boolean;
  canManageLicensesAndConflicts: boolean;
  canManageOrgUsers?: boolean;
  canManageAllOrganizations?: boolean;
  canDeleteOrganizations?: boolean;
  canManageRootSystem?: boolean;
  canDisableUsersOnly?: boolean;
  roleLabelVi: string;
  dashboardSubtitle: string;
}

export interface VnsgSessionUser {
  id: string;
  tenantId: string;
  tenantCode: string;
  tenantName: string;
  tenantTaxCode?: string;
  email: string;
  fullName: string;
  role: VnsgUserRole;
  mfaEnabled: boolean;
  mfaVerified: boolean;
  permissions: RolePermissionMatrix;
  clientIp?: string;
}

interface PersistedSessionPayload {
  user: VnsgSessionUser;
  accessToken: string;
  rememberMe: boolean;
}

const STORAGE_KEY = 'vnsg_dinhgia_session_v2';
const REMEMBER_EMAIL_KEY = 'vnsg_dinhgia_remember_email';
const REMEMBER_TENANT_KEY = 'vnsg_dinhgia_remember_tenant';

interface AuthSessionState {
  user: VnsgSessionUser | null;
  accessToken: string | null;
  rememberMe: boolean;
  hydrated: boolean;
  hydrateSession: () => Promise<void>;
  setSession: (user: VnsgSessionUser, accessToken: string, rememberMe?: boolean) => void;
  updateUserLocal: (partial: Partial<VnsgSessionUser>) => void;
  clearSession: () => void;
  logout: () => Promise<void>;
}

export function getRememberedLoginEmail(): string {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(REMEMBER_EMAIL_KEY) ?? '';
}

export function getRememberedTenantCode(): string {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(REMEMBER_TENANT_KEY) ?? '';
}

export function saveRememberedLoginEmail(email: string, remember: boolean, tenantCode?: string): void {
  if (typeof window === 'undefined') return;
  if (remember && email.trim()) {
    window.localStorage.setItem(REMEMBER_EMAIL_KEY, email.trim().toLowerCase());
    if (tenantCode?.trim()) {
      window.localStorage.setItem(REMEMBER_TENANT_KEY, tenantCode.trim().toUpperCase());
    }
  } else {
    window.localStorage.removeItem(REMEMBER_EMAIL_KEY);
    window.localStorage.removeItem(REMEMBER_TENANT_KEY);
  }
}

export const useVnsgSessionStore = create<AuthSessionState>((set, get) => ({
  user: null,
  accessToken: null,
  rememberMe: false,
  hydrated: false,

  hydrateSession: async () => {
    if (get().hydrated) return;
    if (typeof window === 'undefined') {
      set({ hydrated: true });
      return;
    }

    const raw =
      window.localStorage.getItem(STORAGE_KEY) ?? window.sessionStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as PersistedSessionPayload;
        if (parsed?.user && parsed?.accessToken) {
          setVnsgAccessToken(parsed.accessToken);
          set({
            user: parsed.user,
            accessToken: parsed.accessToken,
            rememberMe: Boolean(parsed.rememberMe),
            hydrated: true,
          });
          void vnsgApiRequest<VnsgSessionUser>('/auth/me')
            .then((fresh) => {
              get().updateUserLocal(fresh);
            })
            .catch(() => undefined);
          return;
        }
      } catch {
        window.localStorage.removeItem(STORAGE_KEY);
        window.sessionStorage.removeItem(STORAGE_KEY);
      }
    }

    try {
      const refreshed = await vnsgApiRequest<{
        accessToken: string;
        rememberMe: boolean;
        user: VnsgSessionUser;
      }>('/auth/refresh', { method: 'POST', authenticated: false, body: {} });
      get().setSession(refreshed.user, refreshed.accessToken, refreshed.rememberMe);
    } catch {
      setVnsgAccessToken(null);
      set({ user: null, accessToken: null, hydrated: true });
    }
  },

  setSession: (user, accessToken, rememberMe = false) => {
    setVnsgAccessToken(accessToken);
    if (typeof window !== 'undefined') {
      const payload: PersistedSessionPayload = { user, accessToken, rememberMe };
      window.localStorage.removeItem(STORAGE_KEY);
      window.sessionStorage.removeItem(STORAGE_KEY);
      if (rememberMe) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
        window.localStorage.setItem(REMEMBER_EMAIL_KEY, user.email);
        window.localStorage.setItem(REMEMBER_TENANT_KEY, user.tenantCode);
      } else {
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      }
    }
    set({ user, accessToken, rememberMe, hydrated: true });
  },

  updateUserLocal: (partial) => {
    const prev = get();
    if (!prev.user) return;
    const nextUser = { ...prev.user, ...partial };
    set({ user: nextUser });
    if (typeof window !== 'undefined' && prev.accessToken) {
      const payload: PersistedSessionPayload = {
        user: nextUser,
        accessToken: prev.accessToken,
        rememberMe: prev.rememberMe,
      };
      if (prev.rememberMe) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      } else {
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      }
    }
  },

  clearSession: () => {
    setVnsgAccessToken(null);
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(STORAGE_KEY);
      window.sessionStorage.removeItem(STORAGE_KEY);
    }
    set({ user: null, accessToken: null, rememberMe: false, hydrated: true });
  },

  logout: async () => {
    try {
      await vnsgApiRequest('/auth/logout', { method: 'POST', authenticated: false });
    } catch {
      // ignore network failure
    } finally {
      get().clearSession();
    }
  },
}));

export function useRbac() {
  const user = useVnsgSessionStore((s) => s.user);
  const hydrated = useVnsgSessionStore((s) => s.hydrated);

  const isRootAdmin = user?.role === 'ROOT_ADMIN';
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const isPlatformAdmin = isRootAdmin || isSuperAdmin;
  const isOrgOwner = user?.role === 'DIRECTOR' || user?.role === 'DEPUTY_DIRECTOR';

  const hasRole = (...roles: VnsgUserRole[]): boolean => {
    if (!user) return false;
    if (user.role === 'ROOT_ADMIN') return true;
    const rootOnly = roles.length === 1 && roles[0] === 'ROOT_ADMIN';
    if (rootOnly) return false;
    if (user.role === 'SUPER_ADMIN') return true;
    if (user.role === 'DEPUTY_DIRECTOR' && roles.includes('DIRECTOR')) return true;
    return roles.includes(user.role);
  };

  // ROOT_ADMIN & SUPER_ADMIN quản trị tổng thể hệ thống, KHÔNG tham gia nghiệp vụ thẩm định giá (Req 1d)
  const canCreateCase = !isPlatformAdmin && hasRole('CLIENT_BANK', 'CS_ADMIN', 'DIRECTOR');
  const canWaiveChecklist = !isPlatformAdmin && hasRole('DIRECTOR');
  const canVerifyChecklist =
    !isPlatformAdmin &&
    hasRole('CS_ADMIN', 'APPRAISER_STAFF', 'QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR');
  const canSubmitFieldSurvey =
    !isPlatformAdmin && hasRole('APPRAISER_STAFF', 'LICENSED_APPRAISER', 'DIRECTOR');
  const canManageComparables =
    !isPlatformAdmin && hasRole('APPRAISER_STAFF', 'QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR');
  const canEvaluateCalculation =
    !isPlatformAdmin && hasRole('APPRAISER_STAFF', 'LICENSED_APPRAISER', 'DIRECTOR');
  const canManageGovernance = !isPlatformAdmin && hasRole('QC_MANAGER', 'DIRECTOR');
  const canManageUsers = !isPlatformAdmin && hasRole('DIRECTOR');
  const canCreateOrgUsers = isOrgOwner;
  const canFullCrudUsers = isRootAdmin;
  const canDisableUsersOnly = !isRootAdmin && (isSuperAdmin || isOrgOwner);
  const canManageAllOrganizations = isPlatformAdmin;
  const canDeleteOrganizations = isRootAdmin;

  const canApproveTier2 = (assignedAppraiserId?: string | null): boolean => {
    if (!user || isPlatformAdmin) return false;
    if (!hasRole('QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR')) return false;
    return assignedAppraiserId !== user.id;
  };
  const canSignCertificate = (assignedAppraiserId?: string | null): boolean => {
    if (!user || isPlatformAdmin) return false;
    if (!hasRole('LICENSED_APPRAISER', 'DIRECTOR')) return false;
    return assignedAppraiserId !== user.id;
  };

  return {
    user,
    hydrated,
    isRootAdmin,
    isSuperAdmin,
    isPlatformAdmin,
    isOrgOwner,
    hasRole,
    canCreateCase,
    canWaiveChecklist,
    canVerifyChecklist,
    canSubmitFieldSurvey,
    canManageComparables,
    canEvaluateCalculation,
    canManageGovernance,
    canManageUsers,
    canCreateOrgUsers,
    canFullCrudUsers,
    canDisableUsersOnly,
    canManageAllOrganizations,
    canDeleteOrganizations,
    canApproveTier2,
    canSignCertificate,
  };
}
