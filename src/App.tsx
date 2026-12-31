import React, { useState } from 'react';
import { Building2, Calendar, Lock, Plus, X } from 'lucide-react';
import { RosterProvider, useRoster } from './context/RosterContext';
import { OverviewView } from './components/OverviewView';
import { DirectoryView } from './components/DirectoryView';
import { IntakeAndVerifyView } from './components/IntakeAndVerifyView';
import { AnalyticsView } from './components/AnalyticsView';
import { ReportsAndSettingsView } from './components/ReportsAndSettingsView';
import { MemberDetailDrawer } from './components/MemberDetailDrawer';
import { MemberFormDrawer } from './components/MemberFormDrawer';
import { PublicIntakePage } from './components/PublicIntakePage';
import { PublicVerifyCardPage } from './components/PublicVerifyCardPage';
import { MainTab, YouthMember } from './types/roster';
import { getTodayIso } from './lib/youthRules';

function AccessTokenGate() {
  const { loginWithToken, syncing, toasts, dismissToast } = useRoster();
  const [tokenInput, setTokenInput] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenInput.trim()) return;
    const ok = await loginWithToken(tokenInput.trim());
    if (ok) setTokenInput('');
  };

  return (
    <div className="min-h-screen bg-[#F8F6F1] text-[#1C1917] border-t-[3px] border-t-[#1C1917] flex items-center justify-center px-5">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-sm bg-white border border-[#E2DDD3] p-7 space-y-5"
      >
        <div className="space-y-1">
          <h1 className="font-editorial text-2xl font-semibold text-[#1C1917]">青册</h1>
          <p className="text-xs text-[#78716C]">请输入访问口令</p>
        </div>

        <input
          id="access-token-input"
          type="password"
          required
          autoFocus
          value={tokenInput}
          onChange={(e) => setTokenInput(e.target.value)}
          placeholder="访问口令"
          className="w-full h-10 px-3 text-sm bg-[#F8F6F1] border border-[#E2DDD3] focus:outline-none focus:border-[#1E3A5F] focus:bg-white"
        />

        <button
          type="submit"
          disabled={syncing || !tokenInput.trim()}
          className="w-full h-10 text-sm font-medium bg-[#1C1917] text-[#F8F6F1] hover:bg-[#292524] transition-colors cursor-pointer disabled:opacity-50"
        >
          {syncing ? '验证中…' : '进入'}
        </button>
      </form>

      {toasts.length > 0 && (
        <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-2 max-w-sm">
          {toasts.map((t) => (
            <div
              key={t.id}
              className="px-4 py-2.5 text-xs shadow-sm border bg-[#FEF2F2] border-[#FECACA] text-[#991B1B] flex items-center justify-between gap-3"
            >
              <span>{t.text}</span>
              <button type="button" onClick={() => dismissToast(t.id)} className="cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AdminShell() {
  const {
    loading,
    authRequired,
    authenticated,
    logoutSession,
    branches,
    members,
    branchScope,
    setBranchScope,
    asOfDate,
    setAsOfDate,
    pendingSubmissionsCount,
    toasts,
    dismissToast,
  } = useRoster();

  const [activeTab, setActiveTab] = useState<MainTab>('overview');
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<YouthMember | null>(null);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8F6F1] flex items-center justify-center text-xs text-[#78716C]">
        加载中…
      </div>
    );
  }

  if (authRequired && !authenticated) {
    return <AccessTokenGate />;
  }

  const selectedMember = selectedMemberId
    ? members.find((m) => m.id === selectedMemberId) || null
    : null;

  const currentYear = Number(getTodayIso().slice(0, 4)) || 2026;

  const navItems: Array<{ id: MainTab; label: string; badge?: number }> = [
    { id: 'overview', label: '总览' },
    { id: 'directory', label: '名录' },
    {
      id: 'intake',
      label: '核对',
      badge: pendingSubmissionsCount > 0 ? pendingSubmissionsCount : undefined,
    },
    { id: 'analytics', label: '统计' },
    { id: 'reports', label: '导出' },
  ];

  return (
    <div className="min-h-screen bg-[#F8F6F1] text-[#1C1917] flex flex-col">
      {/* Strict 3-Zone Editorial Top Bar (matching jinianlu) */}
      <header className="sticky top-0 z-30 bg-[#F8F6F1]/95 backdrop-blur-xs border-t-[3px] border-t-[#1C1917] border-b border-b-[#E2DDD3]">
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="font-editorial text-xl font-semibold tracking-tight text-[#1C1917] whitespace-nowrap shrink-0 cursor-pointer"
          >
            青册
          </button>

          <nav
            role="tablist"
            aria-label="主导航"
            className="flex items-center gap-5 sm:gap-7 overflow-x-auto"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 border-b cursor-pointer inline-flex items-center gap-1.5 ${
                    active
                      ? 'text-[#1C1917] border-[#1C1917]'
                      : 'text-[#57534E] border-transparent hover:text-[#1C1917] hover:border-[#D6D0C4]'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.badge !== undefined && (
                    <span className="px-1.5 py-0.2 text-[10px] tabular-num bg-[#FEF3C7] text-[#92400E] border border-[#FCD34D]">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => {
              setEditingMember(null);
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs sm:text-sm font-medium bg-[#1C1917] text-[#F8F6F1] hover:bg-[#292524] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>新增</span>
          </button>
        </div>
      </header>

      {/* Compact Operational Utility Ribbon */}
      <div className="border-b border-[#E2DDD3] bg-[#EFECE5]/65">
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 min-h-11 py-1.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 text-[#1C1917]">
              <Building2 className="w-3.5 h-3.5 text-[#57534E]" />
              <select
                value={branchScope}
                onChange={(e) => setBranchScope(e.target.value)}
                className="font-medium bg-transparent focus:outline-none cursor-pointer pr-1"
              >
                <option value="all">全部支部</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>

            <span aria-hidden="true" className="text-[#D6D0C4]">
              /
            </span>

            <div className="inline-flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#57534E]" />
              <span className="text-[#78716C]">基准日</span>
              <input
                type="date"
                value={asOfDate}
                onChange={(e) => e.target.value && setAsOfDate(e.target.value)}
                className="font-mono text-[#1C1917] bg-transparent focus:outline-none cursor-pointer"
              />
              <div className="hidden sm:flex items-center gap-1 ml-1">
                {[
                  ['今', getTodayIso()],
                  ['年底', `${currentYear}-12-31`],
                  ['五四', `${currentYear + 1}-05-04`],
                ].map(([label, d]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setAsOfDate(d)}
                    className={`px-1.5 py-0.5 text-[11px] transition-colors cursor-pointer ${
                      asOfDate === d
                        ? 'bg-[#1C1917] text-[#F8F6F1]'
                        : 'text-[#57534E] hover:bg-[#E2DDD3]/60'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {authRequired && (
            <button
              type="button"
              onClick={() => void logoutSession()}
              className="inline-flex items-center gap-1 h-7 text-[#57534E] hover:text-[#1C1917] cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>锁定</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Content */}
      <main className="max-w-[1200px] w-full mx-auto px-5 sm:px-8 py-7 flex-1">
        {activeTab === 'overview' && (
          <OverviewView
            onSelectMember={(m) => setSelectedMemberId(m.id)}
            onNavigateTab={(tab) => setActiveTab(tab)}
          />
        )}
        {activeTab === 'directory' && (
          <DirectoryView
            onSelectMember={(m) => setSelectedMemberId(m.id)}
            onCreateMember={() => {
              setEditingMember(null);
              setFormOpen(true);
            }}
            onGoIntake={() => setActiveTab('intake')}
          />
        )}
        {activeTab === 'intake' && <IntakeAndVerifyView />}
        {activeTab === 'analytics' && <AnalyticsView />}
        {activeTab === 'reports' && <ReportsAndSettingsView />}
      </main>

      {/* Drawers */}
      <MemberDetailDrawer
        member={selectedMember}
        onClose={() => setSelectedMemberId(null)}
        onEdit={(m) => {
          setSelectedMemberId(null);
          setEditingMember(m);
          setFormOpen(true);
        }}
      />
      <MemberFormDrawer
        open={formOpen}
        editingMember={editingMember}
        onClose={() => setFormOpen(false)}
      />

      {/* Toasts */}
      {toasts.length > 0 && (
        <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-2 max-w-sm">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`px-4 py-2.5 text-xs shadow-sm border flex items-center justify-between gap-3 ${
                t.tone === 'error'
                  ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                  : t.tone === 'success'
                    ? 'bg-[#F4FBF6] border-[#B7DFC2] text-[#1F4E3D]'
                    : 'bg-white border-[#E2DDD3] text-[#1C1917]'
              }`}
            >
              <span>{t.text}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="opacity-70 hover:opacity-100 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function App() {
  const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';

  const intakeMatch = pathname.match(/^\/c\/([^/]+)\/?$/);
  if (intakeMatch) {
    return <PublicIntakePage token={decodeURIComponent(intakeMatch[1])} />;
  }

  const verifyMatch = pathname.match(/^\/v\/([^/]+)\/?$/);
  if (verifyMatch) {
    return <PublicVerifyCardPage token={decodeURIComponent(verifyMatch[1])} />;
  }

  return (
    <RosterProvider>
      <AdminShell />
    </RosterProvider>
  );
}
