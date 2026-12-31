import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  Branch,
  EvaluatedMemberStatus,
  IntakeLink,
  PendingSubmission,
  RuleSettings,
  TrashRecord,
  VerificationCardToken,
  YouthMember,
} from '../types/roster';
import { api, BackupFileMeta } from '../lib/api';
import {
  DEFAULT_RULE_SETTINGS,
  evaluateMemberStatus,
  getTodayIso,
} from '../lib/youthRules';

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'error';
}

interface RosterContextValue {
  loading: boolean;
  syncing: boolean;
  authRequired: boolean;
  authenticated: boolean;
  loginWithToken: (token: string) => Promise<boolean>;
  logoutSession: () => Promise<void>;

  settings: RuleSettings;
  branches: Branch[];
  members: YouthMember[];
  intakeLinks: IntakeLink[];
  verificationTokens: VerificationCardToken[];
  submissions: PendingSubmission[];
  trash: TrashRecord[];
  backups: BackupFileMeta[];
  publicBaseUrl: string;

  branchScope: string; // 'all' or branchId
  setBranchScope: (scope: string) => void;
  asOfDate: string; // YYYY-MM-DD
  setAsOfDate: (date: string) => void;

  scopedMembers: YouthMember[];
  evaluatedMap: Map<string, EvaluatedMemberStatus>;
  branchNameMap: Map<string, string>;
  pendingSubmissionsCount: number;

  refresh: () => Promise<void>;
  notify: (text: string, tone?: ToastMessage['tone']) => void;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
}

const RosterContext = createContext<RosterContextValue | null>(null);

export const RosterProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);
  const [authenticated, setAuthenticated] = useState(true);

  const [settings, setSettings] = useState<RuleSettings>(DEFAULT_RULE_SETTINGS);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [members, setMembers] = useState<YouthMember[]>([]);
  const [intakeLinks, setIntakeLinks] = useState<IntakeLink[]>([]);
  const [verificationTokens, setVerificationTokens] = useState<VerificationCardToken[]>([]);
  const [submissions, setSubmissions] = useState<PendingSubmission[]>([]);
  const [trash, setTrash] = useState<TrashRecord[]>([]);
  const [backups, setBackups] = useState<BackupFileMeta[]>([]);
  const [publicUrlEnv, setPublicUrlEnv] = useState('');

  const [branchScope, setBranchScope] = useState<string>('all');
  const [asOfDate, setAsOfDate] = useState<string>(() => getTodayIso());
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const loadData = useCallback(async () => {
    try {
      const auth = await api.authStatus();
      setAuthRequired(auth.authRequired);
      setAuthenticated(auth.authenticated);
      if (auth.authRequired && !auth.authenticated) {
        setLoading(false);
        return;
      }
      const data = await api.bootstrap();
      setSettings(data.settings);
      setBranches(data.branches);
      setMembers(data.members);
      setIntakeLinks(data.intakeLinks);
      setVerificationTokens(data.verificationTokens);
      setSubmissions(data.submissions);
      setTrash(data.trash);
      setBackups(data.backups);
      setPublicUrlEnv(data.publicUrlEnv || '');
    } catch (err) {
      notify(err instanceof Error ? err.message : '数据加载失败', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // SSE live updates (e.g. when a member submits a mobile verification card!)
  useEffect(() => {
    if (!authenticated) return;
    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/v1/events');
      es.addEventListener('sync', () => {
        void loadData();
      });
    } catch {
      // ignore
    }
    return () => {
      es?.close();
    };
  }, [authenticated, loadData]);

  const loginWithToken = useCallback(
    async (token: string) => {
      setSyncing(true);
      try {
        await api.login(token);
        setAuthenticated(true);
        await loadData();
        return true;
      } catch (err) {
        notify(err instanceof Error ? err.message : '口令验证失败', 'error');
        return false;
      } finally {
        setSyncing(false);
      }
    },
    [loadData, notify]
  );

  const logoutSession = useCallback(async () => {
    await api.logout();
    setAuthenticated(false);
  }, []);

  const evaluatedMap = useMemo(() => {
    const map = new Map<string, EvaluatedMemberStatus>();
    for (const m of members) {
      map.set(m.id, evaluateMemberStatus(m, asOfDate, settings));
    }
    return map;
  }, [members, asOfDate, settings]);

  const branchNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of branches) {
      map.set(b.id, b.name);
    }
    return map;
  }, [branches]);

  const scopedMembers = useMemo(() => {
    if (branchScope === 'all') return members;
    return members.filter((m) => m.branchId === branchScope);
  }, [members, branchScope]);

  const pendingSubmissionsCount = useMemo(
    () => submissions.filter((s) => s.status === 'pending').length,
    [submissions]
  );

  const publicBaseUrl = useMemo(() => {
    const configured = (settings.publicBaseUrl || publicUrlEnv || '').trim().replace(/\/+$/, '');
    if (configured) return configured;
    return typeof window !== 'undefined' ? window.location.origin : '';
  }, [settings.publicBaseUrl, publicUrlEnv]);

  const value: RosterContextValue = {
    loading,
    syncing,
    authRequired,
    authenticated,
    loginWithToken,
    logoutSession,
    settings,
    branches,
    members,
    intakeLinks,
    verificationTokens,
    submissions,
    trash,
    backups,
    publicBaseUrl,
    branchScope,
    setBranchScope,
    asOfDate,
    setAsOfDate,
    scopedMembers,
    evaluatedMap,
    branchNameMap,
    pendingSubmissionsCount,
    refresh: loadData,
    notify,
    toasts,
    dismissToast,
  };

  return <RosterContext.Provider value={value}>{children}</RosterContext.Provider>;
};

export function useRoster() {
  const ctx = useContext(RosterContext);
  if (!ctx) throw new Error('useRoster must be used inside RosterProvider');
  return ctx;
}
