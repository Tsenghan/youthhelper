import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, ArrowUpDown } from 'lucide-react';
import { useRoster } from '../context/RosterContext';
import { MainTab, YouthMember } from '../types/roster';
import { GenderMark } from './GenderMark';

interface OverviewViewProps {
  onSelectMember: (member: YouthMember) => void;
  onNavigateTab: (tab: MainTab) => void;
}

type AlertSortKey = 'name' | 'branch' | 'birthDate' | 'age' | 'metric';

export const OverviewView: React.FC<OverviewViewProps> = ({
  onSelectMember,
  onNavigateTab,
}) => {
  const {
    branches,
    scopedMembers,
    members,
    evaluatedMap,
    branchNameMap,
    branchScope,
    setBranchScope,
    settings,
    pendingSubmissionsCount,
  } = useRoster();

  const [alertTab, setAlertTab] = useState<'age28' | 'age35' | 'missing'>('age28');
  const [sortKey, setSortKey] = useState<AlertSortKey>('metric');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const handleSort = (key: AlertSortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const renderSortIcon = (key: AlertSortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="w-3 h-3 opacity-35" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-[#1C1917]" />
    ) : (
      <ArrowDown className="w-3 h-3 text-[#1C1917]" />
    );
  };

  const stats = useMemo(() => {
    let activeYouth = 0;
    let leagueTotal = 0;
    let leagueRegular = 0;
    let leaguePartyRetain = 0;
    let leagueCadreRetain = 0;
    let partyTotal = 0;
    let singleTotal = 0;
    let laborDispatch = 0;
    let verifiedCount = 0;

    const upcoming28: { member: YouthMember; age: number | null; days: number }[] = [];
    const upcoming35: { member: YouthMember; age: number | null; days: number }[] = [];
    const needsAttention: { member: YouthMember; age: number | null; reasons: string[] }[] = [];

    for (const m of scopedMembers) {
      const st = evaluatedMap.get(m.id);
      if (!st || !st.isActiveAtDate) continue;

      const inRoster = st.isYouth || st.isEffectiveLeagueMember;
      if (inRoster) {
        activeYouth += 1;
        if (st.isSingle) singleTotal += 1;
        if (m.isLaborDispatch) laborDispatch += 1;
        if (m.politicalStatus === '中共党员' || m.politicalStatus === '中共预备党员') {
          partyTotal += 1;
        }
        if (m.verificationStatus === 'verified') verifiedCount += 1;
      }

      if (st.isEffectiveLeagueMember) {
        leagueTotal += 1;
        if (st.leagueStatus === 'league_member') leagueRegular += 1;
        else if (st.leagueStatus === 'party_retaining_league') leaguePartyRetain += 1;
        else if (st.leagueStatus === 'cadre_retaining_league') leagueCadreRetain += 1;
      }

      if (
        st.isEffectiveLeagueMember &&
        st.leagueStatus !== 'cadre_retaining_league' &&
        st.daysUntil28 !== null &&
        st.daysUntil28 >= 0 &&
        st.daysUntil28 <= 365
      ) {
        upcoming28.push({ member: m, age: st.age, days: st.daysUntil28 });
      }

      if (st.isYouth && st.daysUntil35 !== null && st.daysUntil35 >= 0 && st.daysUntil35 <= 365) {
        upcoming35.push({ member: m, age: st.age, days: st.daysUntil35 });
      }

      if (inRoster && (st.missingFields.length > 0 || m.verificationStatus === 'needs_fix')) {
        needsAttention.push({
          member: m,
          age: st.age,
          reasons:
            st.missingFields.length > 0
              ? st.missingFields
              : [m.verificationNote || '待核'],
        });
      }
    }

    return {
      activeYouth,
      leagueTotal,
      leagueRegular,
      leaguePartyRetain,
      leagueCadreRetain,
      partyTotal,
      singleTotal,
      laborDispatch,
      verifiedCount,
      upcoming28,
      upcoming35,
      needsAttention,
    };
  }, [scopedMembers, evaluatedMap]);

  const sortedAlerts = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    if (alertTab === 'missing') {
      return [...stats.needsAttention].sort((a, b) => {
        let cmp = 0;
        if (sortKey === 'name') cmp = a.member.name.localeCompare(b.member.name, 'zh-CN');
        else if (sortKey === 'branch')
          cmp = (branchNameMap.get(a.member.branchId) || '').localeCompare(
            branchNameMap.get(b.member.branchId) || '',
            'zh-CN'
          );
        else if (sortKey === 'birthDate')
          cmp = (a.member.birthDate || '').localeCompare(b.member.birthDate || '');
        else if (sortKey === 'age') cmp = (a.age ?? -1) - (b.age ?? -1);
        else cmp = b.reasons.length - a.reasons.length;
        return cmp * dir;
      });
    }
    const src = alertTab === 'age28' ? stats.upcoming28 : stats.upcoming35;
    return [...src].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'name') cmp = a.member.name.localeCompare(b.member.name, 'zh-CN');
      else if (sortKey === 'branch')
        cmp = (branchNameMap.get(a.member.branchId) || '').localeCompare(
          branchNameMap.get(b.member.branchId) || '',
          'zh-CN'
        );
      else if (sortKey === 'birthDate')
        cmp = (a.member.birthDate || '').localeCompare(b.member.birthDate || '');
      else if (sortKey === 'age') cmp = (a.age ?? -1) - (b.age ?? -1);
      else cmp = a.days - b.days;
      return cmp * dir;
    });
  }, [alertTab, stats, sortKey, sortDir, branchNameMap]);

  const branchSummaries = useMemo(() => {
    return branches.map((b) => {
      const list = members.filter((m) => m.branchId === b.id);
      let youth = 0;
      let league = 0;
      let party = 0;
      let verified = 0;
      for (const m of list) {
        const st = evaluatedMap.get(m.id);
        if (!st || !st.isActiveAtDate) continue;
        if (st.isYouth || st.isEffectiveLeagueMember) {
          youth += 1;
          if (m.politicalStatus === '中共党员' || m.politicalStatus === '中共预备党员') party += 1;
          if (m.verificationStatus === 'verified') verified += 1;
        }
        if (st.isEffectiveLeagueMember) league += 1;
      }
      return { branch: b, youth, league, party, verified };
    });
  }, [branches, members, evaluatedMap]);

  const thBtnCls =
    'inline-flex items-center gap-1 hover:text-[#1C1917] transition-colors cursor-pointer select-none';

  return (
    <div className="space-y-6">
      {pendingSubmissionsCount > 0 && (
        <div className="bg-[#FEF3C7]/70 border border-[#FCD34D] px-4 py-2.5 flex items-center justify-between text-xs text-[#92400E]">
          <span>
            <strong className="tabular-num">{pendingSubmissionsCount}</strong> 条移动端提交待审核
          </span>
          <button
            type="button"
            onClick={() => onNavigateTab('intake')}
            className="inline-flex items-center gap-1 font-medium hover:underline cursor-pointer"
          >
            去处理 <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Hairline Metric Strip */}
      <section className="bg-white border border-[#E2DDD3] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#EFECE5]">
        <div className="p-5">
          <div className="text-xs text-[#78716C]">在册青年</div>
          <div className="tabular-num text-3xl font-semibold text-[#1C1917] mt-1.5">
            {stats.activeYouth}
          </div>
          <div className="text-[11px] text-[#78716C] mt-1.5">
            劳派 {stats.laborDispatch} · 单身 {stats.singleTotal}
          </div>
        </div>

        <div className="p-5 bg-[#F4FBF6]/50">
          <div className="text-xs text-[#1F4E3D] font-medium">统计团员</div>
          <div className="tabular-num text-3xl font-semibold text-[#1F4E3D] mt-1.5">
            {stats.leagueTotal}
          </div>
          <div className="text-[11px] text-[#57534E] mt-1.5">
            团员 {stats.leagueRegular} · 留籍党员 {stats.leaguePartyRetain} · 团干 {stats.leagueCadreRetain}
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs text-[#78716C]">中共党员</div>
          <div className="tabular-num text-3xl font-semibold text-[#1C1917] mt-1.5">
            {stats.partyTotal}
          </div>
          <div className="text-[11px] text-[#78716C] mt-1.5">含预备党员</div>
        </div>

        <div className="p-5">
          <div className="text-xs text-[#78716C]">核对进度</div>
          <div className="flex items-baseline gap-1.5 mt-1.5">
            <span className="tabular-num text-3xl font-semibold text-[#1C1917]">
              {stats.verifiedCount}
            </span>
            <span className="tabular-num text-sm text-[#78716C]">/ {stats.activeYouth}</span>
          </div>
          <div className="w-full h-1 bg-[#EFECE5] mt-2.5">
            <div
              className="h-full bg-[#1F4E3D]"
              style={{
                width: `${stats.activeYouth ? Math.round((stats.verifiedCount / stats.activeYouth) * 100) : 0}%`,
              }}
            />
          </div>
        </div>
      </section>

      {branchScope === 'all' && branchSummaries.length > 0 && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {branchSummaries.map(({ branch, youth, league, party, verified }) => (
            <button
              key={branch.id}
              type="button"
              onClick={() => setBranchScope(branch.id)}
              className="bg-white border border-[#E2DDD3] hover:border-[#1C1917] px-5 py-4 text-left transition-colors cursor-pointer flex items-center justify-between gap-4 group"
            >
              <div>
                <div className="font-editorial text-base font-semibold text-[#1C1917]">
                  {branch.name}
                </div>
                <div className="text-xs text-[#78716C] mt-1 tabular-num">
                  青年 {youth} · <span className="text-[#1F4E3D] font-medium">团员 {league}</span> · 党员 {party} · 已核 {verified}
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#78716C] group-hover:text-[#1C1917] shrink-0" />
            </button>
          ))}
        </section>
      )}

      {/* Sortable Tabbed Reminders Table */}
      <section className="bg-white border border-[#E2DDD3]">
        <div className="px-5 border-b border-[#EFECE5] flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            {(
              [
                ['age28', `一年内满${settings.leagueMaxAge}岁`, stats.upcoming28.length],
                ['age35', `一年内满${settings.youthMaxAge}岁`, stats.upcoming35.length],
                ['missing', '待补全', stats.needsAttention.length],
              ] as const
            ).map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                onClick={() => setAlertTab(key)}
                className={`py-3 text-xs border-b-2 transition-colors cursor-pointer ${
                  alertTab === key
                    ? 'border-[#1C1917] text-[#1C1917] font-semibold'
                    : 'border-transparent text-[#78716C] hover:text-[#1C1917]'
                }`}
              >
                {label} <span className="tabular-num ml-1">{count}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('directory')}
            className="text-xs text-[#57534E] hover:text-[#1C1917] cursor-pointer"
          >
            全部名录 →
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#FAF8F4] border-b border-[#EFECE5] text-[11px] font-medium text-[#78716C]">
                <th className="py-2 px-5">
                  <button type="button" onClick={() => handleSort('name')} className={thBtnCls}>
                    姓名 {renderSortIcon('name')}
                  </button>
                </th>
                <th className="py-2 px-3">
                  <button type="button" onClick={() => handleSort('branch')} className={thBtnCls}>
                    支部 {renderSortIcon('branch')}
                  </button>
                </th>
                <th className="py-2 px-3">
                  <button type="button" onClick={() => handleSort('birthDate')} className={thBtnCls}>
                    出生日期 {renderSortIcon('birthDate')}
                  </button>
                </th>
                <th className="py-2 px-3">
                  <button type="button" onClick={() => handleSort('age')} className={thBtnCls}>
                    周岁 {renderSortIcon('age')}
                  </button>
                </th>
                <th className="py-2 px-5 text-right">
                  <button type="button" onClick={() => handleSort('metric')} className={thBtnCls}>
                    {alertTab === 'missing' ? '缺项' : '倒计时'} {renderSortIcon('metric')}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE5] text-xs">
              {sortedAlerts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-[#78716C]">
                    无
                  </td>
                </tr>
              ) : (
                sortedAlerts.map((item) => (
                  <tr
                    key={item.member.id}
                    onClick={() => onSelectMember(item.member)}
                    className="hover:bg-[#FAF8F4] cursor-pointer"
                  >
                    <td className="py-2 px-5 font-medium text-[#1C1917]">
                      <span>{item.member.name}</span>
                      <GenderMark gender={item.member.gender} className="ml-1.5 text-xs" />
                    </td>
                    <td className="py-2 px-3 text-[#78716C]">
                      {branchNameMap.get(item.member.branchId)}
                    </td>
                    <td className="py-2 px-3 tabular-num text-[#57534E]">
                      {item.member.birthDate || '—'}
                    </td>
                    <td className="py-2 px-3 tabular-num text-[#57534E]">
                      {item.age !== null ? `${item.age}岁` : '—'}
                    </td>
                    <td className="py-2 px-5 text-right">
                      {'days' in item ? (
                        <span
                          className={`tabular-num font-medium ${
                            alertTab === 'age28' ? 'text-[#8C6239]' : 'text-[#1E3A5F]'
                          }`}
                        >
                          {item.days === 0 ? '今日' : `${item.days} 天后`}
                        </span>
                      ) : (
                        <span className="text-[#B45309]">{item.reasons.join('、')}</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
