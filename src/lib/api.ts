import {
  Branch,
  IntakeLink,
  PendingSubmission,
  RosterStoreFile,
  RuleSettings,
  VerificationCardToken,
  YouthMember,
} from '../types/roster';
import type { ParsedExcelImportRow } from './excelService';

export interface BackupFileMeta {
  filename: string;
  size: number;
  createdAt: string;
}

export interface BootstrapResponse extends RosterStoreFile {
  backups: BackupFileMeta[];
  publicUrlEnv: string;
  authRequired: boolean;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `请求失败 (${res.status})`);
  }
  return data as T;
}

export const api = {
  authStatus: () =>
    requestJson<{ authRequired: boolean; authenticated: boolean }>('/api/v1/auth/status'),
  login: (token: string) =>
    requestJson<{ ok: boolean }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),
  logout: () => requestJson<{ ok: boolean }>('/api/v1/auth/logout', { method: 'POST' }),

  bootstrap: () => requestJson<BootstrapResponse>('/api/v1/bootstrap'),

  updateSettings: (settings: Partial<RuleSettings>) =>
    requestJson<{ ok: boolean; settings: RuleSettings }>('/api/v1/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  createBranch: (payload: Partial<Branch>) =>
    requestJson<{ ok: boolean; branch: Branch }>('/api/v1/branches', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateBranch: (id: string, payload: Partial<Branch>) =>
    requestJson<{ ok: boolean; branch: Branch }>(`/api/v1/branches/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteBranch: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/v1/branches/${id}`, { method: 'DELETE' }),

  createMember: (payload: Partial<YouthMember>) =>
    requestJson<{ ok: boolean; member: YouthMember }>('/api/v1/members', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateMember: (id: string, payload: Partial<YouthMember>) =>
    requestJson<{ ok: boolean; member: YouthMember }>(`/api/v1/members/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  batchUpdateMembers: (ids: string[], patch: Partial<YouthMember>) =>
    requestJson<{ ok: boolean; updatedCount: number }>('/api/v1/members/batch', {
      method: 'POST',
      body: JSON.stringify({ ids, patch }),
    }),
  deleteMember: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/v1/members/${id}`, { method: 'DELETE' }),
  restoreTrash: (id: string) =>
    requestJson<{ ok: boolean; member: YouthMember }>(`/api/v1/trash/${id}/restore`, {
      method: 'POST',
    }),
  purgeTrash: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/v1/trash/${id}`, { method: 'DELETE' }),

  createIntakeLink: (payload: Partial<IntakeLink>) =>
    requestJson<{ ok: boolean; link: IntakeLink }>('/api/v1/intake-links', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateIntakeLink: (id: string, payload: Partial<IntakeLink>) =>
    requestJson<{ ok: boolean; link: IntakeLink }>(`/api/v1/intake-links/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteIntakeLink: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/v1/intake-links/${id}`, { method: 'DELETE' }),

  batchCreateVerificationTokens: (payload: {
    memberIds: string[];
    campaignTitle: string;
    requireAuth?: boolean;
    expiresAt?: string;
    replaceExisting?: boolean;
  }) =>
    requestJson<{ ok: boolean; tokens: VerificationCardToken[] }>(
      '/api/v1/verification-tokens/batch',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),
  updateVerificationToken: (id: string, payload: Partial<VerificationCardToken>) =>
    requestJson<{ ok: boolean; token: VerificationCardToken }>(`/api/v1/verification-tokens/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteVerificationToken: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/v1/verification-tokens/${id}`, { method: 'DELETE' }),

  approveSubmission: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/v1/submissions/${id}/approve`, { method: 'POST' }),
  rejectSubmission: (id: string, note = '') =>
    requestJson<{ ok: boolean }>(`/api/v1/submissions/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),
  deleteSubmission: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/v1/submissions/${id}`, { method: 'DELETE' }),

  previewExcelImport: (fileBase64: string, branchId: string) =>
    requestJson<{ ok: boolean; rows: ParsedExcelImportRow[] }>('/api/v1/import/xlsx/preview', {
      method: 'POST',
      body: JSON.stringify({ fileBase64, branchId }),
    }),
  commitExcelImport: (
    items: {
      action: 'create' | 'update' | 'skip';
      matchedMemberId?: string;
      data: Partial<YouthMember>;
    }[]
  ) =>
    requestJson<{ ok: boolean; created: number; updated: number }>('/api/v1/import/xlsx/commit', {
      method: 'POST',
      body: JSON.stringify({ items }),
    }),

  createBackup: () =>
    requestJson<{ ok: boolean; filename: string; backups: BackupFileMeta[] }>(
      '/api/v1/backups/create',
      { method: 'POST' }
    ),
  restoreBackup: (filename: string) =>
    requestJson<{ ok: boolean }>(`/api/v1/backups/${encodeURIComponent(filename)}/restore`, {
      method: 'POST',
    }),
  importJson: (snapshot: unknown) =>
    requestJson<{ ok: boolean }>('/api/v1/import/json', {
      method: 'POST',
      body: JSON.stringify(snapshot),
    }),

  // Public Mobile Endpoints
  publicGetIntake: (token: string) =>
    requestJson<{
      id: string;
      title: string;
      description: string;
      branchId: string;
      branchName: string;
      organizationName: string;
      honorSinceYear: number;
      active: boolean;
      expired: boolean;
      expiresAt: string | null;
    }>(`/api/public/intake/${encodeURIComponent(token)}`),
  publicSubmitIntake: (token: string, payload: Partial<YouthMember>) =>
    requestJson<{ ok: boolean; matchedExisting: boolean; submissionId: string }>(
      `/api/public/intake/${encodeURIComponent(token)}/submit`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  publicGetVerify: (token: string) =>
    requestJson<{
      id: string;
      campaignTitle: string;
      branchName: string;
      organizationName: string;
      honorSinceYear: number;
      memberNameMasked: string;
      requireAuth: boolean;
      active: boolean;
      expired: boolean;
      expiresAt: string | null;
      status: VerificationCardToken['status'];
      respondedAt: string | null;
      unlocked: boolean;
      member?: YouthMember;
      evaluated?: {
        age: number | null;
        isEffectiveLeagueMember: boolean;
        leagueReason: string;
      };
    }>(`/api/public/verify/${encodeURIComponent(token)}`),

  publicUnlockVerify: (token: string, credential: string) =>
    requestJson<{
      ok: boolean;
      member: YouthMember;
      evaluated: {
        age: number | null;
        isEffectiveLeagueMember: boolean;
        leagueReason: string;
      };
    }>(`/api/public/verify/${encodeURIComponent(token)}/unlock`, {
      method: 'POST',
      body: JSON.stringify({ credential }),
    }),

  publicConfirmVerify: (token: string, credential: string) =>
    requestJson<{ ok: boolean; respondedAt: string }>(
      `/api/public/verify/${encodeURIComponent(token)}/confirm`,
      {
        method: 'POST',
        body: JSON.stringify({ credential }),
      }
    ),

  publicSubmitVerifyChanges: (
    token: string,
    credential: string,
    changes: Partial<YouthMember>
  ) =>
    requestJson<{ ok: boolean; submissionId: string }>(
      `/api/public/verify/${encodeURIComponent(token)}/submit`,
      {
        method: 'POST',
        body: JSON.stringify({ credential, changes }),
      }
    ),
};

export type { PendingSubmission };
