import React, { useEffect, useState } from 'react';
import { CheckCircle2, Edit3, Lock, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';
import {
  EDUCATION_OPTIONS,
  MARITAL_OPTIONS,
  POLITICAL_STATUS_OPTIONS,
  YouthMember,
} from '../types/roster';

interface PublicVerifyCardPageProps {
  token: string;
}

export const PublicVerifyCardPage: React.FC<PublicVerifyCardPageProps> = ({ token }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cardInfo, setCardInfo] = useState<{
    campaignTitle: string;
    branchName: string;
    organizationName: string;
    honorSinceYear: number;
    memberNameMasked: string;
    requireAuth: boolean;
    active: boolean;
    expired: boolean;
    status: string;
    unlocked: boolean;
  } | null>(null);

  const [credential, setCredential] = useState('');
  const [member, setMember] = useState<YouthMember | null>(null);
  const [evaluated, setEvaluated] = useState<{
    age: number | null;
    isEffectiveLeagueMember: boolean;
    leagueReason: string;
  } | null>(null);

  const [editMode, setEditMode] = useState(false);
  const [draft, setDraft] = useState<Partial<YouthMember>>({});
  const [busy, setBusy] = useState(false);
  const [doneState, setDoneState] = useState<'confirmed' | 'submitted' | null>(null);

  useEffect(() => {
    api
      .publicGetVerify(token)
      .then((res) => {
        setCardInfo(res);
        if (res.unlocked && res.member) {
          setMember(res.member);
          setDraft({ ...res.member });
          setEvaluated(res.evaluated || null);
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : '核对卡加载失败'))
      .finally(() => setLoading(false));
  }, [token]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await api.publicUnlockVerify(token, credential.trim());
      setMember(res.member);
      setDraft({ ...res.member });
      setEvaluated(res.evaluated);
    } catch (err) {
      setError(err instanceof Error ? err.message : '验证失败');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async () => {
    setError('');
    setBusy(true);
    try {
      await api.publicConfirmVerify(token, credential.trim());
      setDoneState('confirmed');
    } catch (err) {
      setError(err instanceof Error ? err.message : '确认失败');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member) return;
    setError('');
    const changes: Partial<YouthMember> = {};
    const editableKeys: (keyof YouthMember)[] = [
      'phone',
      'education',
      'ethnicity',
      'leagueJoinDate',
      'politicalStatus',
      'maritalStatus',
      'leagueRole',
      'honors',
      'nativePlace',
      'hireDate',
      'officeExt',
      'deptRole',
      'workType',
      'professionalTitle',
      'isShanghaiHukou',
      'isLaborDispatch',
      'notes',
    ];
    for (const k of editableKeys) {
      if (draft[k] !== member[k]) {
        (changes as Record<string, unknown>)[k] = draft[k];
      }
    }
    if (Object.keys(changes).length === 0) {
      await handleConfirm();
      return;
    }
    setBusy(true);
    try {
      await api.publicSubmitVerifyChanges(token, credential.trim(), changes);
      setDoneState('submitted');
    } catch (err) {
      setError(err instanceof Error ? err.message : '提交修改失败');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8F6F1] flex items-center justify-center p-6 text-sm text-[#78716C]">
        正在加载个人核对卡…
      </div>
    );
  }

  if (!cardInfo) {
    return (
      <div className="min-h-screen bg-[#F8F6F1] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E2DDD3] p-6 text-center space-y-2">
          <h1 className="font-editorial text-xl font-semibold">核对卡不可用</h1>
          <p className="text-sm text-[#78716C]">{error || '该核对卡链接不存在或已被撤销'}</p>
        </div>
      </div>
    );
  }

  if (doneState) {
    return (
      <div className="min-h-screen bg-[#F8F6F1] border-t-4 border-t-[#1F4E3D] flex items-center justify-center p-5">
        <div className="max-w-md w-full bg-white border border-[#E2DDD3] p-7 text-center space-y-4">
          <CheckCircle2 className="w-12 h-12 text-[#1F4E3D] mx-auto" />
          <h1 className="font-editorial text-2xl font-semibold text-[#1C1917]">
            {doneState === 'confirmed' ? '已确认信息无误' : '修改已提交审核'}
          </h1>
          <p className="text-sm text-[#57534E] leading-relaxed">
            {doneState === 'confirmed'
              ? '感谢配合！系统已自动将你的个人档案标记为「已核对」。'
              : '你的信息变更已发送给团支部书记，审核通过后将自动更新至支部台账。'}
          </p>
          <p className="text-xs text-[#78716C]">现在可以关闭此页面。</p>
        </div>
      </div>
    );
  }

  // Step 1: Privacy Unlock Gate
  if (!member) {
    return (
      <div className="min-h-screen bg-[#F8F6F1] border-t-4 border-t-[#1E3A5F] flex items-center justify-center p-5">
        <form
          onSubmit={(e) => void handleUnlock(e)}
          className="max-w-md w-full bg-white border border-[#E2DDD3] p-6 space-y-5"
        >
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs text-[#1E3A5F] font-medium">
              <Lock className="w-3.5 h-3.5" />
              <span>个人隐私保护验证</span>
            </div>
            <h1 className="font-editorial text-2xl font-semibold text-[#1C1917]">
              {cardInfo.campaignTitle}
            </h1>
            <p className="text-xs text-[#78716C]">
              {cardInfo.organizationName} · {cardInfo.branchName} · 档案对象：
              <strong className="text-[#1C1917]">{cardInfo.memberNameMasked}</strong>
            </p>
          </div>

          {!cardInfo.active ? (
            <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
              该核对卡链接已关闭或已过期，请联系团支部书记重新发送。
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                  请输入本人<strong>真实姓名</strong>或<strong>手机号后 4 位</strong>解锁查看
                </label>
                <input
                  required
                  autoFocus
                  value={credential}
                  onChange={(e) => setCredential(e.target.value)}
                  placeholder="例如：张三 或 5619"
                  className="w-full h-11 px-3.5 text-sm bg-[#F8F6F1] border border-[#E2DDD3] focus:outline-none focus:border-[#1E3A5F] focus:bg-white"
                />
              </div>

              {error && (
                <div className="p-2.5 bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={busy || !credential.trim()}
                className="w-full h-11 text-sm font-medium bg-[#1E3A5F] text-white disabled:opacity-50 cursor-pointer"
              >
                {busy ? '验证中…' : '查看我的个人核对卡'}
              </button>
            </>
          )}
        </form>
      </div>
    );
  }

  const inputCls =
    'w-full h-10 px-3 text-sm bg-[#F8F6F1] border border-[#E2DDD3] focus:outline-none focus:border-[#1E3A5F] focus:bg-white';

  // Step 2: Unlocked Card View / Edit Mode
  const readGroups: { title: string; items: [string, string][] }[] = [
    {
      title: '基础档案',
      items: [
        ['姓名', member.name],
        ['身份证号', member.idCard || '待补充'],
        ['出生日期', `${member.birthDate || '—'}${evaluated?.age !== null && evaluated?.age !== undefined ? `（${evaluated.age}周岁）` : ''}`],
        ['性别 / 民族', `${member.gender || '—'} / ${member.ethnicity || '汉'}`],
        ['手机号码', member.phone || '待补充'],
        ['最高学历', member.education || '待补充'],
        ['籍贯', member.nativePlace || '待补充'],
        ['婚姻状况', member.maritalStatus],
        ['上海户口', member.isShanghaiHukou === null ? '待补充' : member.isShanghaiHukou ? '是' : '否'],
      ],
    },
    {
      title: '政治面貌与团务',
      items: [
        ['政治面貌', member.politicalStatus],
        ['入团年月', member.leagueJoinDate || (member.everJoinedLeague ? '待补充' : '无')],
        ['团内职务', member.leagueRole || '无'],
        ['曾获荣誉', member.honors || '无'],
      ],
    },
    {
      title: '工作与备注',
      items: [
        ['入院时间', member.hireDate || '待补充'],
        ['院内分机', member.officeExt || '—'],
        ['部门职务', member.deptRole || '—'],
        ['从事工种/借调', member.workType || '—'],
        ['职称', member.professionalTitle || '—'],
        ['劳务派遣', member.isLaborDispatch ? '是（劳派）' : '否'],
        ['其他备注', member.notes || '—'],
      ],
    },
  ];

  return (
    <div className="min-h-screen bg-[#F8F6F1] border-t-4 border-t-[#1E3A5F] pb-28">
      <div className="max-w-lg mx-auto px-4 pt-5 space-y-4">
        {/* Card Header */}
        <div className="bg-white border border-[#E2DDD3] p-5 space-y-2">
          <div className="text-xs text-[#78716C]">
            {cardInfo.organizationName} · {cardInfo.branchName}
          </div>
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-editorial text-2xl font-semibold text-[#1C1917]">
              {member.name} · 个人核对卡
            </h1>
          </div>
          {evaluated && (
            <div
              className={`p-2.5 text-xs flex items-start gap-2 border ${
                evaluated.isEffectiveLeagueMember
                  ? 'bg-[#F4FBF6] border-[#B7DFC2] text-[#1F4E3D]'
                  : 'bg-[#FAF8F4] border-[#E2DDD3] text-[#57534E]'
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{evaluated.leagueReason}</span>
            </div>
          )}
          {(cardInfo.status === 'confirmed' || cardInfo.status === 'submitted_changes') && (
            <div className="p-2.5 text-xs bg-[#E8F0F8] border border-[#BDD3EA] text-[#1E3A5F]">
              {cardInfo.status === 'confirmed'
                ? '你已确认过信息无误；如近期有新变动，仍可点击下方「有变动，去修改」重新提交。'
                : '你已提交过修改，当前正等待团支部书记审核；如需补充可再次提交。'}
            </div>
          )}
        </div>

        {!editMode ? (
          <>
            {readGroups.map((group) => (
              <div key={group.title} className="bg-white border border-[#E2DDD3]">
                <div className="px-4 py-2.5 bg-[#FAF8F4] border-b border-[#EFECE5] text-xs font-semibold text-[#57534E]">
                  {group.title}
                </div>
                <div className="divide-y divide-[#EFECE5]">
                  {group.items.map(([label, val]) => (
                    <div key={label} className="px-4 py-3 flex items-start justify-between gap-4 text-sm">
                      <span className="text-[#78716C] text-xs shrink-0 pt-0.5">{label}</span>
                      <span
                        className={`text-right break-words ${
                          val === '待补充' ? 'text-[#B45309] font-medium' : 'text-[#1C1917]'
                        }`}
                      >
                        {val}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}

            {error && (
              <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
                {error}
              </div>
            )}

            {/* Fixed Bottom Action Bar */}
            <div className="fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur border-t border-[#E2DDD3] p-3.5">
              <div className="max-w-lg mx-auto grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditMode(true)}
                  className="h-12 inline-flex items-center justify-center gap-1.5 text-sm font-medium bg-white border border-[#1E3A5F] text-[#1E3A5F] cursor-pointer"
                >
                  <Edit3 className="w-4 h-4" />
                  <span>有变动，去修改</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleConfirm()}
                  className="h-12 inline-flex items-center justify-center gap-1.5 text-sm font-medium bg-[#1F4E3D] text-white disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{busy ? '提交中…' : '信息无误，确认'}</span>
                </button>
              </div>
            </div>
          </>
        ) : (
          <form onSubmit={(e) => void handleSubmitChanges(e)} className="space-y-4">
            <div className="bg-white border border-[#1E3A5F] p-5 space-y-3.5">
              <div className="flex items-center justify-between pb-2 border-b border-[#EFECE5]">
                <span className="text-xs font-semibold text-[#1E3A5F]">
                  修改有变动的项目（未改项保持不变）
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDraft({ ...member });
                    setEditMode(false);
                  }}
                  className="text-xs text-[#78716C] cursor-pointer"
                >
                  返回查看
                </button>
              </div>

              <div>
                <label className="block text-xs text-[#57534E] mb-1">手机号码</label>
                <input
                  value={draft.phone || ''}
                  onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#57534E] mb-1">政治面貌</label>
                  <select
                    value={draft.politicalStatus || '群众'}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        politicalStatus: e.target.value as YouthMember['politicalStatus'],
                      })
                    }
                    className={inputCls}
                  >
                    {POLITICAL_STATUS_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#57534E] mb-1">入团年月</label>
                  <input
                    value={draft.leagueJoinDate || ''}
                    onChange={(e) => setDraft({ ...draft, leagueJoinDate: e.target.value })}
                    placeholder="YYYY-MM"
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#57534E] mb-1">婚姻状况</label>
                  <select
                    value={draft.maritalStatus || '未婚'}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        maritalStatus: e.target.value as YouthMember['maritalStatus'],
                      })
                    }
                    className={inputCls}
                  >
                    {MARITAL_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#57534E] mb-1">最高学历</label>
                  <select
                    value={draft.education || ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        education: e.target.value as YouthMember['education'],
                      })
                    }
                    className={inputCls}
                  >
                    <option value="">请选择</option>
                    {EDUCATION_OPTIONS.filter(Boolean).map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#57534E] mb-1">是否上海户口</label>
                  <select
                    value={
                      draft.isShanghaiHukou === null || draft.isShanghaiHukou === undefined
                        ? ''
                        : draft.isShanghaiHukou
                          ? 'yes'
                          : 'no'
                    }
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        isShanghaiHukou:
                          e.target.value === '' ? null : e.target.value === 'yes',
                      })
                    }
                    className={inputCls}
                  >
                    <option value="">请选择</option>
                    <option value="yes">是</option>
                    <option value="no">否</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#57534E] mb-1">职称</label>
                  <input
                    value={draft.professionalTitle || ''}
                    onChange={(e) => setDraft({ ...draft, professionalTitle: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#57534E] mb-1">籍贯</label>
                  <input
                    value={draft.nativePlace || ''}
                    onChange={(e) => setDraft({ ...draft, nativePlace: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#57534E] mb-1">入院时间</label>
                  <input
                    value={draft.hireDate || ''}
                    onChange={(e) => setDraft({ ...draft, hireDate: e.target.value })}
                    placeholder="YYYY-MM-DD"
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#57534E] mb-1">部门职务</label>
                  <input
                    value={draft.deptRole || ''}
                    onChange={(e) => setDraft({ ...draft, deptRole: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#57534E] mb-1">院内分机</label>
                  <input
                    value={draft.officeExt || ''}
                    onChange={(e) => setDraft({ ...draft, officeExt: e.target.value })}
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#57534E] mb-1">团内职务</label>
                <input
                  value={draft.leagueRole || ''}
                  onChange={(e) => setDraft({ ...draft, leagueRole: e.target.value })}
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs text-[#57534E] mb-1">曾获荣誉</label>
                <textarea
                  rows={2}
                  value={draft.honors || ''}
                  onChange={(e) => setDraft({ ...draft, honors: e.target.value })}
                  className="w-full p-2.5 text-sm bg-[#F8F6F1] border border-[#E2DDD3] focus:outline-none focus:border-[#1E3A5F] focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-xs text-[#57534E] mb-1">其他备注</label>
                <input
                  value={draft.notes || ''}
                  onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>

            {error && (
              <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
                {error}
              </div>
            )}

            <div className="fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur border-t border-[#E2DDD3] p-3.5">
              <div className="max-w-lg mx-auto">
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full h-12 text-sm font-medium bg-[#1E3A5F] text-white disabled:opacity-50 cursor-pointer"
                >
                  {busy ? '提交中…' : '提交修改给团支部书记审核'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
