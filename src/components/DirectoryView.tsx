import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, CheckCircle2, Search, Send, X } from 'lucide-react';
import { useRoster } from '../context/RosterContext';
import { YouthMember } from '../types/roster';
import { api } from '../lib/api';
import { getLeagueStatusMeta } from '../lib/youthRules';
import { GenderMark } from './GenderMark';

interface DirectoryViewProps {
  onSelectMember: (member: YouthMember) => void;
  onCreateMember: () => void;
  onGoIntake: () => void;
}

type SortKey =
  | 'name'
  | 'branch'
  | 'birthDate'
  | 'age'
  | 'league'
  | 'political'
  | 'education'
  | 'phone'
  | 'tags'
  | 'verify';

const EDU_RANK: Record<string, number> = {
  博士: 6,
  硕士: 5,
  本科: 4,
  大专: 3,
  中专: 2,
  高中及以下: 1,
  '': 0,
};

const VERIFY_RANK: Record<string, number> = {
  pending_review: 3,
  needs_fix: 2,
  unverified: 1,
  verified: 0,
};

export const DirectoryView: React.FC<DirectoryViewProps> = ({
  onSelectMember,
  onGoIntake,
}) => {
  const {
    scopedMembers,
    evaluatedMap,
    branches,
    branchNameMap,
    branchScope,
    asOfDate,
    settings,
    refresh,
    notify,
  } = useRoster();

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'active_roster' | 'league_only' | 'non_league_youth' | 'over_age' | 'all'
  >('active_roster');
  const [sortKey, setSortKey] = useState<SortKey>('birthDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [batchBusy, setBatchBusy] = useState(false);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'birthDate' ? 'desc' : 'asc');
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="w-3 h-3 opacity-35" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-[#1C1917]" />
    ) : (
      <ArrowDown className="w-3 h-3 text-[#1C1917]" />
    );
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = scopedMembers.filter((m) => {
      const st = evaluatedMap.get(m.id);
      if (!st) return false;

      if (statusFilter === 'active_roster') {
        if (!st.isActiveAtDate || (!st.isYouth && !st.isEffectiveLeagueMember)) return false;
      } else if (statusFilter === 'league_only') {
        if (!st.isEffectiveLeagueMember) return false;
      } else if (statusFilter === 'non_league_youth') {
        if (!st.isYouth || st.isEffectiveLeagueMember) return false;
      } else if (statusFilter === 'over_age') {
        if (st.isYouth || st.isEffectiveLeagueMember) return false;
      }

      if (q) {
        const hay = [
          m.name,
          m.phone,
          m.idCard,
          m.nativePlace,
          m.politicalStatus,
          m.education,
          m.professionalTitle,
          m.deptRole,
          m.leagueRole,
          m.honors,
          m.notes,
          m.isLaborDispatch ? '劳派' : '',
          st.isSingle ? '单身' : '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const dir = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      const sta = evaluatedMap.get(a.id)!;
      const stb = evaluatedMap.get(b.id)!;
      let cmp = 0;
      switch (sortKey) {
        case 'name':
          cmp = a.name.localeCompare(b.name, 'zh-CN');
          break;
        case 'branch':
          cmp = (branchNameMap.get(a.branchId) || '').localeCompare(
            branchNameMap.get(b.branchId) || '',
            'zh-CN'
          );
          break;
        case 'birthDate':
          cmp = (a.birthDate || '').localeCompare(b.birthDate || '');
          break;
        case 'age':
          cmp = (sta.age ?? -1) - (stb.age ?? -1);
          break;
        case 'league':
          cmp = Number(sta.isEffectiveLeagueMember) - Number(stb.isEffectiveLeagueMember);
          if (cmp === 0) cmp = sta.leagueStatus.localeCompare(stb.leagueStatus);
          break;
        case 'political':
          cmp = a.politicalStatus.localeCompare(b.politicalStatus, 'zh-CN');
          break;
        case 'education':
          cmp = (EDU_RANK[a.education] ?? 0) - (EDU_RANK[b.education] ?? 0);
          break;
        case 'phone':
          cmp = (a.phone || '').localeCompare(b.phone || '');
          break;
        case 'tags':
          cmp = sta.missingFields.length - stb.missingFields.length;
          break;
        case 'verify':
          cmp =
            (VERIFY_RANK[a.verificationStatus] ?? 0) -
            (VERIFY_RANK[b.verificationStatus] ?? 0);
          break;
      }
      if (cmp !== 0) return cmp * dir;
      return (b.birthDate || '').localeCompare(a.birthDate || '');
    });
  }, [scopedMembers, evaluatedMap, statusFilter, query, sortKey, sortDir, branchNameMap]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === filtered.length && filtered.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((m) => m.id)));
    }
  };

  const handleBatchVerifyCards = async () => {
    if (selectedIds.size === 0) return;
    setBatchBusy(true);
    try {
      await api.batchCreateVerificationTokens({
        memberIds: Array.from(selectedIds),
        campaignTitle: `${asOfDate.slice(0, 4)}年度支部青年信息核对`,
        requireAuth: settings.defaultVerifyRequireAuth,
      });
      await refresh();
      notify(`已生成 ${selectedIds.size} 份核对卡`, 'success');
      setSelectedIds(new Set());
      onGoIntake();
    } catch (err) {
      notify(err instanceof Error ? err.message : '生成失败', 'error');
    } finally {
      setBatchBusy(false);
    }
  };

  const handleBatchMarkVerified = async () => {
    if (selectedIds.size === 0) return;
    setBatchBusy(true);
    try {
      await api.batchUpdateMembers(Array.from(selectedIds), { verificationStatus: 'verified' });
      await refresh();
      notify(`已标记 ${selectedIds.size} 人`, 'success');
      setSelectedIds(new Set());
    } catch (err) {
      notify(err instanceof Error ? err.message : '操作失败', 'error');
    } finally {
      setBatchBusy(false);
    }
  };

  const handleBatchMoveBranch = async (targetBranchId: string) => {
    if (!targetBranchId || selectedIds.size === 0) return;
    setBatchBusy(true);
    try {
      await api.batchUpdateMembers(Array.from(selectedIds), { branchId: targetBranchId });
      await refresh();
      notify(`已调至 ${branchNameMap.get(targetBranchId)}`, 'success');
      setSelectedIds(new Set());
    } catch (err) {
      notify(err instanceof Error ? err.message : '调整失败', 'error');
    } finally {
      setBatchBusy(false);
    }
  };

  const thBtnCls =
    'inline-flex items-center gap-1 hover:text-[#1C1917] transition-colors cursor-pointer select-none';

  return (
    <div className="space-y-4">
      {/* Clean Toolbar (No filter dropdowns) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              ['active_roster', '在册'],
              ['league_only', '团员'],
              ['non_league_youth', '非团员'],
              ['over_age', '归档'],
              ['all', '全部'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`px-2.5 h-8 text-xs transition-colors cursor-pointer ${
                statusFilter === key
                  ? 'bg-[#1C1917] text-[#F8F6F1] font-medium'
                  : 'bg-white border border-[#E2DDD3] text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              {label}
            </button>
          ))}
          <span className="ml-2 text-xs text-[#78716C] tabular-num">{filtered.length} 人</span>
        </div>

        <div className="relative w-60 sm:w-72">
          <Search className="w-3.5 h-3.5 text-[#78716C] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜姓名、面貌、学历、劳派、单身…"
            className="w-full h-8 pl-8 pr-7 text-xs bg-white border border-[#E2DDD3] focus:outline-none focus:border-[#1C1917]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[#78716C] cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Batch Action Bar */}
      {selectedIds.size > 0 && (
        <div className="bg-[#1C1917] text-[#F8F6F1] px-4 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span>已选 {selectedIds.size} 人</span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={batchBusy}
              onClick={() => void handleBatchVerifyCards()}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white text-[#1C1917] font-medium cursor-pointer"
            >
              <Send className="w-3 h-3" /> 生成核对卡
            </button>
            <button
              type="button"
              disabled={batchBusy}
              onClick={() => void handleBatchMarkVerified()}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white/15 hover:bg-white/25 cursor-pointer"
            >
              <CheckCircle2 className="w-3 h-3" /> 标已核
            </button>
            <select
              defaultValue=""
              disabled={batchBusy}
              onChange={(e) => {
                if (e.target.value) {
                  void handleBatchMoveBranch(e.target.value);
                  e.target.value = '';
                }
              }}
              className="h-6 px-2 text-xs bg-white/15 text-white border border-white/25 focus:outline-none"
            >
              <option value="" className="text-[#1C1917]">
                调支部…
              </option>
              {branches.map((b) => (
                <option key={b.id} value={b.id} className="text-[#1C1917]">
                  {b.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="text-white/70 hover:text-white px-1 cursor-pointer"
            >
              取消
            </button>
          </div>
        </div>
      )}

      {/* Sortable Table */}
      <div className="bg-white border border-[#E2DDD3] overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[920px]">
          <thead>
            <tr className="bg-[#FAF8F4] border-b border-[#E2DDD3] text-[11px] font-medium text-[#78716C]">
              <th className="py-2.5 px-3 w-9">
                <input
                  type="checkbox"
                  checked={filtered.length > 0 && selectedIds.size === filtered.length}
                  onChange={toggleSelectAll}
                  className="accent-[#1C1917]"
                />
              </th>
              <th className="py-2.5 px-3">
                <button type="button" onClick={() => handleSort('name')} className={thBtnCls}>
                  姓名 {renderSortIcon('name')}
                </button>
              </th>
              {branchScope === 'all' && (
                <th className="py-2.5 px-3">
                  <button type="button" onClick={() => handleSort('branch')} className={thBtnCls}>
                    支部 {renderSortIcon('branch')}
                  </button>
                </th>
              )}
              <th className="py-2.5 px-3">
                <button type="button" onClick={() => handleSort('birthDate')} className={thBtnCls}>
                  出生日期 {renderSortIcon('birthDate')}
                </button>
              </th>
              <th className="py-2.5 px-3">
                <button type="button" onClick={() => handleSort('age')} className={thBtnCls}>
                  周岁 {renderSortIcon('age')}
                </button>
              </th>
              <th className="py-2.5 px-3">
                <button type="button" onClick={() => handleSort('league')} className={thBtnCls}>
                  团籍 {renderSortIcon('league')}
                </button>
              </th>
              <th className="py-2.5 px-3">
                <button type="button" onClick={() => handleSort('political')} className={thBtnCls}>
                  面貌 / 团职 {renderSortIcon('political')}
                </button>
              </th>
              <th className="py-2.5 px-3">
                <button type="button" onClick={() => handleSort('education')} className={thBtnCls}>
                  学历 / 职称 {renderSortIcon('education')}
                </button>
              </th>
              <th className="py-2.5 px-3">
                <button type="button" onClick={() => handleSort('phone')} className={thBtnCls}>
                  手机 {renderSortIcon('phone')}
                </button>
              </th>
              <th className="py-2.5 px-3">
                <button type="button" onClick={() => handleSort('tags')} className={thBtnCls}>
                  标注 {renderSortIcon('tags')}
                </button>
              </th>
              <th className="py-2.5 px-3">
                <button type="button" onClick={() => handleSort('verify')} className={thBtnCls}>
                  核对 {renderSortIcon('verify')}
                </button>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFECE5] text-xs">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={11} className="py-10 text-center text-[#78716C]">
                  无匹配记录
                </td>
              </tr>
            ) : (
              filtered.map((m) => {
                const st = evaluatedMap.get(m.id)!;
                const meta = getLeagueStatusMeta(st.leagueStatus);
                return (
                  <tr
                    key={m.id}
                    onClick={() => onSelectMember(m)}
                    className={`transition-colors cursor-pointer ${
                      st.isEffectiveLeagueMember
                        ? 'bg-[#F4FBF6]/75 hover:bg-[#EAF6EE]'
                        : 'hover:bg-[#FAF8F4]'
                    }`}
                  >
                    <td
                      className="py-2 px-3"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelect(m.id);
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={selectedIds.has(m.id)}
                        onChange={() => {}}
                        className="accent-[#1C1917]"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <span className="font-medium text-[#1C1917]">{m.name}</span>
                      <GenderMark gender={m.gender} className="ml-1.5 text-xs" />
                    </td>
                    {branchScope === 'all' && (
                      <td className="py-2 px-3 text-[#57534E]">
                        {branches.find((b) => b.id === m.branchId)?.shortName ||
                          branchNameMap.get(m.branchId)}
                      </td>
                    )}
                    <td className="py-2 px-3 tabular-num text-[#1C1917]">{m.birthDate || '—'}</td>
                    <td className="py-2 px-3 tabular-num text-[#57534E]">
                      {st.age !== null ? `${st.age}岁` : '—'}
                    </td>
                    <td className="py-2 px-3">
                      <span
                        title={st.leagueReason}
                        className={`inline-block text-[11px] px-1.5 py-0.5 border ${meta.badgeClass}`}
                      >
                        {meta.shortLabel}
                      </span>
                    </td>
                    <td className="py-2 px-3">
                      <span>{m.politicalStatus}</span>
                      {m.leagueRole && (
                        <div className="text-[11px] text-[#1E3A5F] truncate max-w-[160px]">
                          {m.leagueRole}
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-3 text-[#57534E]">
                      {m.education || '—'}
                      {m.professionalTitle ? ` · ${m.professionalTitle}` : ''}
                    </td>
                    <td className="py-2 px-3 tabular-num text-[#57534E]">{m.phone || '—'}</td>
                    <td className="py-2 px-3 text-[11px] text-[#78716C]">
                      {[
                        m.employmentStatus !== '在岗' ? m.employmentStatus : '',
                        st.isSingle ? '单身' : '',
                        m.isLaborDispatch ? '劳派' : '',
                        st.missingFields.length > 0 ? `缺${st.missingFields.length}` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </td>
                    <td className="py-2 px-3 text-[11px]">
                      {m.verificationStatus === 'verified' ? (
                        <span className="text-[#1F4E3D]">已核</span>
                      ) : m.verificationStatus === 'pending_review' ? (
                        <span className="text-[#92400E] font-medium">待审</span>
                      ) : (
                        <span className="text-[#78716C]">未核</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
