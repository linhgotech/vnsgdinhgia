'use client';

import { create } from 'zustand';
import type { VnsgUserRole } from '@valuos/shared-types';
import { setVnsgAccessToken } from '@/lib/api-client';

export interface VnsgSessionUser {
  id: string;
  tenantId: string;
  email: string;
  fullName: string;
  role: VnsgUserRole;
  mfaVerified: boolean;
  clientIp: string;
}

interface AuthSessionState {
  user: VnsgSessionUser | null;
  setSession: (user: VnsgSessionUser, accessToken: string) => void;
  clearSession: () => void;
}

const DEFAULT_DEMO_SESSION: VnsgSessionUser = {
  id: 'usr-tdv-001',
  tenantId: 'tenant-vnsg-001',
  email: 'tuan.tdv@valuos.vn',
  fullName: 'Nguyễn Minh Tuấn (TĐV)',
  role: 'DIRECTOR',
  mfaVerified: true,
  clientIp: '118.69.184.22',
};

export const useVnsgSessionStore = create<AuthSessionState>((set) => ({
  user: DEFAULT_DEMO_SESSION,
  setSession: (user, accessToken) => {
    setVnsgAccessToken(accessToken);
    set({ user });
  },
  clearSession: () => {
    setVnsgAccessToken(null);
    set({ user: null });
  },
}));

export function useRbac() {
  const user = useVnsgSessionStore((s) => s.user);

  const hasRole = (...roles: VnsgUserRole[]): boolean => {
    if (!user) return false;
    if (user.role === 'SUPER_ADMIN') return true;
    return roles.includes(user.role);
  };

  const canWaiveChecklist = hasRole('DIRECTOR');
  const canVerifyChecklist = hasRole(
    'CS_ADMIN',
    'APPRAISER_STAFF',
    'QC_MANAGER',
    'LICENSED_APPRAISER',
    'DIRECTOR',
  );
  const canApproveTier2 = (assignedAppraiserId?: string | null): boolean => {
    if (!user) return false;
    if (!hasRole('QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR')) return false;
    return assignedAppraiserId !== user.id;
  };
  const canSignCertificate = (assignedAppraiserId?: string | null): boolean => {
    if (!user || !user.mfaVerified) return false;
    if (!hasRole('LICENSED_APPRAISER', 'DIRECTOR')) return false;
    return assignedAppraiserId !== user.id;
  };

  return {
    user,
    hasRole,
    canWaiveChecklist,
    canVerifyChecklist,
    canApproveTier2,
    canSignCertificate,
  };
}
