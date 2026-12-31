import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useRoster } from '../context/RosterContext';
import { evaluateMemberStatus } from '../lib/youthRules';

// Restrained editorial print palette harmonized with #F8F6F1 paper
const PIE_COLORS = ['#4A7C6A', '#3B5B7C', '#B89368', '#8B9BB0', '#C48B7B', '#B8B0A4'];

const TOOLTIP_STYLE = {
  backgroundColor: '#FFFFFF',
  borderColor: '#E2DDD3',
  borderRadius: 0,
  fontSize: 12,
  boxShadow: '0 2px 8px rgba(28, 25, 23, 0.06)',
};

const AXIS_TICK = {
  fill: '#78716C',
  fontSize: 11,
  fontFamily: 'IBM Plex Mono, monospace',
};

export const AnalyticsView: React.FC = () => {
  const { scopedMembers, evaluatedMap, asOfDate, settings } = useRoster();

  const activeRoster = useMemo(
    () =>
      scopedMembers.filter((m) => {
        const st = evaluatedMap.get(m.id);
        return st && st.isActiveAtDate && (st.isYouth || st.isEffectiveLeagueMember);
      }),
    [scopedMembers, evaluatedMap]
  );

  const politicalData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of activeRoster) {
      counts.set(m.politicalStatus, (counts.get(m.politicalStatus) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [activeRoster]);

  const educationData = useMemo(() => {
    const order = ['博士', '硕士', '本科', '大专', '中专', '高中及以下', '未填'];
    const counts = new Map<string, number>();
    for (const m of activeRoster) {
      const k = m.education || '未填';
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    return order
      .filter((k) => (counts.get(k) || 0) > 0)
      .map((name) => ({ name, count: counts.get(name) || 0 }));
  }, [activeRoster]);

  const ageBucketData = useMemo(() => {
    const buckets: Record<string, number> = {
      '≤22': 0,
      '23-25': 0,
      '26-27': 0,
      '28-30': 0,
      '31-34': 0,
      '≥35': 0,
    };
    for (const m of activeRoster) {
      const age = evaluatedMap.get(m.id)?.age;
      if (age === null || age === undefined) continue;
      if (age <= 22) buckets['≤22'] += 1;
      else if (age <= 25) buckets['23-25'] += 1;
      else if (age <= 27) buckets['26-27'] += 1;
      else if (age <= 30) buckets['28-30'] += 1;
      else if (age <= 34) buckets['31-34'] += 1;
      else buckets['≥35'] += 1;
    }
    return Object.entries(buckets).map(([name, count]) => ({ name, count }));
  }, [activeRoster, evaluatedMap]);

  const forecastData = useMemo(() => {
    const baseYear = Number(asOfDate.slice(0, 4)) || 2026;
    return [baseYear, baseYear + 1, baseYear + 2, baseYear + 3].map((yr) => {
      const snapDate = `${yr}-12-31`;
      let youth = 0;
      let league = 0;
      for (const m of scopedMembers) {
        const st = evaluateMemberStatus(m, snapDate, settings);
        if (!st.isActiveAtDate) continue;
        if (st.isYouth || st.isEffectiveLeagueMember) youth += 1;
        if (st.isEffectiveLeagueMember) league += 1;
      }
      return { year: `${yr}`, 青年: youth, 团员: league };
    });
  }, [scopedMembers, asOfDate, settings]);

  const summary = useMemo(() => {
    let male = 0;
    let female = 0;
    let shanghai = 0;
    let single = 0;
    let married = 0;
    let labor = 0;
    for (const m of activeRoster) {
      if (m.gender === '男') male += 1;
      else if (m.gender === '女') female += 1;
      if (m.isShanghaiHukou === true) shanghai += 1;
      if (m.maritalStatus === '已婚') married += 1;
      else single += 1;
      if (m.isLaborDispatch) labor += 1;
    }
    return { male, female, shanghai, single, married, labor };
  }, [activeRoster]);

  return (
    <div className="space-y-5">
      {/* Hairline Summary Strip */}
      <div className="bg-white border border-[#E2DDD3] grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#EFECE5] text-xs">
        <div className="px-4 py-3">
          <span className="text-[#78716C]">男女</span>
          <div className="tabular-num text-base font-semibold mt-0.5">
            <span className="text-[#3B6287]">{summary.male}</span>
            <span className="text-[#D6D0C4] mx-1">/</span>
            <span className="text-[#A85866]">{summary.female}</span>
          </div>
        </div>
        <div className="px-4 py-3">
          <span className="text-[#78716C]">单身 / 已婚</span>
          <div className="tabular-num text-base font-semibold mt-0.5">
            {summary.single} <span className="text-[#D6D0C4]">/</span> {summary.married}
          </div>
        </div>
        <div className="px-4 py-3">
          <span className="text-[#78716C]">沪籍</span>
          <div className="tabular-num text-base font-semibold mt-0.5">{summary.shanghai}</div>
        </div>
        <div className="px-4 py-3">
          <span className="text-[#78716C]">劳派</span>
          <div className="tabular-num text-base font-semibold mt-0.5">{summary.labor}</div>
        </div>
      </div>

      {/* Charts 2x2 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 3-Year Forecast */}
        <div className="bg-white border border-[#E2DDD3] p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-editorial text-sm font-semibold text-[#1C1917]">未来 3 年减员推演</h3>
            <div className="flex items-center gap-3 text-[11px] text-[#57534E]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-[#3B5B7C] inline-block" /> 青年
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-[#4A7C6A] inline-block" /> 团员
              </span>
            </div>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={forecastData} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="2 3" stroke="#E8E3D9" vertical={false} />
                <XAxis
                  dataKey="year"
                  tick={AXIS_TICK}
                  axisLine={{ stroke: '#E2DDD3' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip cursor={{ fill: '#F8F6F1' }} contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="青年" fill="#3B5B7C" barSize={22} />
                <Bar dataKey="团员" fill="#4A7C6A" barSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Age Distribution */}
        <div className="bg-white border border-[#E2DDD3] p-5">
          <h3 className="font-editorial text-sm font-semibold text-[#1C1917] mb-4">年龄分布</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ageBucketData} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="2 3" stroke="#E8E3D9" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={AXIS_TICK}
                  axisLine={{ stroke: '#E2DDD3' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip cursor={{ fill: '#F8F6F1' }} contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="count" name="人数" fill="#B89368" barSize={26} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Political Status Donut */}
        <div className="bg-white border border-[#E2DDD3] p-5">
          <h3 className="font-editorial text-sm font-semibold text-[#1C1917] mb-4">政治面貌</h3>
          <div className="h-56 flex items-center gap-4">
            <div className="w-1/2 h-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={politicalData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={44}
                    outerRadius={74}
                    paddingAngle={2}
                    stroke="#FFFFFF"
                    strokeWidth={2}
                  >
                    {politicalData.map((entry, idx) => (
                      <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="w-1/2 space-y-2 text-xs">
              {politicalData.map((item, idx) => (
                <div key={item.name} className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 shrink-0 inline-block"
                      style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                    />
                    <span className="text-[#57534E] truncate">{item.name}</span>
                  </div>
                  <span className="tabular-num font-medium text-[#1C1917]">{item.value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Education Structure */}
        <div className="bg-white border border-[#E2DDD3] p-5">
          <h3 className="font-editorial text-sm font-semibold text-[#1C1917] mb-4">学历结构</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={educationData}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="2 3" stroke="#E8E3D9" horizontal={false} />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={AXIS_TICK}
                  axisLine={{ stroke: '#E2DDD3' }}
                  tickLine={false}
                />
                <YAxis
                  dataKey="name"
                  type="category"
                  width={52}
                  tick={{ fill: '#57534E', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip cursor={{ fill: '#F8F6F1' }} contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="count" name="人数" fill="#6B8299" barSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
