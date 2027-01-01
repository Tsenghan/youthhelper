import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Edit3,
  ImageDown,
  Link2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useRoster } from '../context/RosterContext';
import { YouthMember } from '../types/roster';
import { api } from '../lib/api';
import { copyToClipboard } from '../lib/clipboard';
import { getLeagueStatusMeta } from '../lib/youthRules';
import { buildWechatVerifyText, downloadVerificationCardPng } from '../lib/cardImageExport';
import { GenderMark } from './GenderMark';

interface MemberDetailDrawerProps {
  member: YouthMember | null;
  onClose: () => void;
  onEdit: (member: YouthMember) => void;
}

export const MemberDetailDrawer: React.FC<MemberDetailDrawerProps> = ({
  member,
  onClose,
  onEdit,
}) => {
  const {
    evaluatedMap,
    branchNameMap,
    settings,
    asOfDate,
    verificationTokens,
    publicBaseUrl,
    refresh,
    notify,
  } = useRoster();

  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!member) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [member, onClose]);

  if (!member) return null;

  const status = evaluatedMap.get(member.id);
  const branchName = branchNameMap.get(member.branchId) || '未分配支部';
  const leagueMeta = status ? getLeagueStatusMeta(status.leagueStatus) : null;
  const activeCardToken = verificationTokens.find((t) => t.memberId === member.id && t.active);

  const handleGenerateVerifyLink = async () => {
    setBusy(true);
    try {
      const res = await api.batchCreateVerificationTokens({
        memberIds: [member.id],
        campaignTitle: `${asOfDate.slice(0, 4)}年度支部青年信息核对`,
        requireAuth: settings.defaultVerifyRequireAuth,
      });
      await refresh();
      const tok = res.tokens[0];
      if (tok) {
        const url = `${publicBaseUrl}/v/${tok.token}`;
        const copied = await copyToClipboard(url);
        notify(
          copied ? '已生成并复制纯链接' : '已生成核对卡，请手动复制链接',
          'success'
        );
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : '生成核对卡失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyText = async () => {
    if (!status) return;
    const url = activeCardToken ? `${publicBaseUrl}/v/${activeCardToken.token}` : undefined;
    const msg = buildWechatVerifyText(member, branchName, status, url);
    const copied = await copyToClipboard(msg);
    if (copied) {
      notify(url ? '已复制带链接的微信核对通知' : '已复制纯文本微信核对信息', 'success');
    } else {
      notify('当前浏览器限制自动复制，请手动选择复制', 'error');
    }
  };

  const handleMarkVerified = async () => {
    setBusy(true);
    try {
      await api.updateMember(member.id, {
        verificationStatus: 'verified',
        verificationNote: '',
      });
      await refresh();
      notify(`已将 ${member.name} 标记为已核对`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : '操作失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`确定将「${member.name}」移入回收站吗？（可在设置中恢复）`)) return;
    setBusy(true);
    try {
      await api.deleteMember(member.id);
      await refresh();
      notify(`已将 ${member.name} 移入回收站`, 'info');
      onClose();
    } catch (err) {
      notify(err instanceof Error ? err.message : '删除失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const detailGroups: { title: string; items: [string, string][] }[] = [
    {
      title: '基础档案',
      items: [
        ['所属支部', branchName],
        ['身份证号码', member.idCard || '—'],
        ['出生日期', `${member.birthDate || '—'}${status?.age !== null && status?.age !== undefined ? `（截至基准日 ${status.age} 周岁）` : ''}`],
        ['性别 / 民族', `${member.gender || '—'} / ${member.ethnicity || '汉'}`],
        ['手机号码', member.phone || '—'],
        ['最高学历', member.education || '—'],
        ['籍贯', member.nativePlace || '—'],
        ['婚姻状况', member.maritalStatus],
        ['是否上海户口', member.isShanghaiHukou === null ? '待补充' : member.isShanghaiHukou ? '是' : '否'],
      ],
    },
    {
      title: '政治面貌与团务',
      items: [
        ['档案政治面貌', member.politicalStatus],
        ['导出表口径面貌', status?.effectivePoliticalLabel || member.politicalStatus],
        ['是否曾入团', member.everJoinedLeague ? '是' : '否'],
        ['入团年月', member.leagueJoinDate || '—'],
        ['团内职务', member.leagueRole || '无'],
        ['曾获荣誉', member.honors || '无'],
      ],
    },
    {
      title: '工作与备注',
      items: [
        ['在职状态', `${member.employmentStatus}${member.leaveDate ? `（${member.leaveDate}）` : ''}`],
        ['入院时间', member.hireDate || '—'],
        ['院内分机', member.officeExt || '—'],
        ['院中层/H型人才职务', member.talentTitle || '—'],
        ['部门职务', member.deptRole || '—'],
        ['从事工种/借调', member.workType || '—'],
        ['职称', member.professionalTitle || '—'],
        ['是否劳务派遣', member.isLaborDispatch ? '是（劳派）' : '否'],
        ['备注', member.notes || '—'],
      ],
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#1C1917]/30 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-[#F8F6F1] h-full shadow-2xl border-l border-[#E2DDD3] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="px-6 py-4 bg-white border-b border-[#E2DDD3] flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-editorial text-xl font-semibold text-[#1C1917]">
                {member.name}
              </h3>
              <GenderMark gender={member.gender} className="text-sm" />
              {leagueMeta && (
                <span className={`text-[11px] px-2 py-0.5 border font-medium ${leagueMeta.badgeClass}`}>
                  {leagueMeta.label}
                </span>
              )}
              {member.isLaborDispatch && (
                <span className="text-[11px] px-1.5 py-0.5 bg-[#EFECE5] text-[#57534E]">劳派</span>
              )}
            </div>
            <p className="text-xs text-[#78716C] mt-0.5">{branchName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#78716C] hover:text-[#1C1917] cursor-pointer"
            aria-label="关闭"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Dynamic Status Card */}
          {status && (
            <div
              className={`p-4 border ${
                status.isEffectiveLeagueMember
                  ? 'bg-[#F4FBF6] border-[#B7DFC2]'
                  : 'bg-white border-[#E2DDD3]'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-medium text-[#1C1917] mb-1.5">
                <ShieldCheck className="w-4 h-4 text-[#1F4E3D]" />
                <span>基准日（{asOfDate}）动态判定依据</span>
              </div>
              <p className="text-xs text-[#57534E] leading-relaxed">{status.leagueReason}</p>
              <div className="flex flex-wrap gap-3 mt-2.5 pt-2.5 border-t border-black/5 text-[11px] text-[#78716C]">
                <span>
                  青年口径：
                  <strong className={status.isYouth ? 'text-[#1F4E3D]' : 'text-[#991B1B]'}>
                    {status.isYouth ? `在青（<${settings.youthMaxAge}岁）` : `已满${settings.youthMaxAge}岁或离岗`}
                  </strong>
                </span>
                {status.daysUntil28 !== null && status.daysUntil28 >= 0 && (
                  <span>距满 {settings.leagueMaxAge} 岁：<strong className="tabular-num text-[#1C1917]">{status.daysUntil28}</strong> 天</span>
                )}
                {status.daysUntil35 !== null && status.daysUntil35 >= 0 && (
                  <span>距满 {settings.youthMaxAge} 岁：<strong className="tabular-num text-[#1C1917]">{status.daysUntil35}</strong> 天</span>
                )}
              </div>
            </div>
          )}

          {/* Quick Share / Verify Actions */}
          <div className="bg-white border border-[#E2DDD3] p-4 space-y-2.5">
            <div className="text-xs font-medium text-[#57534E]">移动端核对卡与分享</div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGenerateVerifyLink()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1E3A5F] text-white hover:bg-[#162C49] transition-colors cursor-pointer disabled:opacity-50"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>{activeCardToken ? '复制专属核对卡链接' : '生成并复制核对卡链接'}</span>
              </button>
              <button
                type="button"
                disabled={!status}
                onClick={() =>
                  status &&
                  downloadVerificationCardPng(member, branchName, status, settings, asOfDate)
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#E2DDD3] text-[#1C1917] hover:bg-[#F8F6F1] transition-colors cursor-pointer"
              >
                <ImageDown className="w-3.5 h-3.5" />
                <span>导出核对卡长图 (PNG)</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyText()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#E2DDD3] text-[#1C1917] hover:bg-[#F8F6F1] transition-colors cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>复制微信文本</span>
              </button>
              {member.verificationStatus !== 'verified' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleMarkVerified()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#E6F4EA] text-[#1F4E3D] border border-[#B7DFC2] hover:bg-[#D5ECDC] transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>手动标为已核对</span>
                </button>
              )}
            </div>
          </div>

          {/* Field Groups */}
          {detailGroups.map((group) => (
            <div key={group.title} className="bg-white border border-[#E2DDD3]">
              <div className="px-4 py-2.5 bg-[#FAF8F4] border-b border-[#EFECE5] text-xs font-semibold text-[#57534E]">
                {group.title}
              </div>
              <div className="divide-y divide-[#EFECE5]">
                {group.items.map(([label, val]) => (
                  <div key={label} className="px-4 py-2.5 grid grid-cols-3 gap-3 text-xs">
                    <div className="text-[#78716C]">{label}</div>
                    <div className="col-span-2 text-[#1C1917] break-words font-medium">{val}</div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-white border-t border-[#E2DDD3] flex items-center justify-between">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleDelete()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-[#991B1B] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>移入回收站</span>
          </button>
          <button
            type="button"
            onClick={() => onEdit(member)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1C1917] text-[#F8F6F1] hover:bg-[#292524] transition-colors cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>编辑档案</span>
          </button>
        </div>
      </div>
    </div>
  );
};
