import React, { useEffect, useState } from 'react';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';
import { parseChineseIdCard } from '../lib/youthRules';
import {
  EDUCATION_OPTIONS,
  MARITAL_OPTIONS,
  POLITICAL_STATUS_OPTIONS,
  YouthMember,
} from '../types/roster';

interface PublicIntakePageProps {
  token: string;
}

export const PublicIntakePage: React.FC<PublicIntakePageProps> = ({ token }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [meta, setMeta] = useState<{
    title: string;
    description: string;
    branchName: string;
    organizationName: string;
    honorSinceYear: number;
    active: boolean;
    expired: boolean;
  } | null>(null);

  const [form, setForm] = useState<Partial<YouthMember>>({
    name: '',
    idCard: '',
    birthDate: '',
    gender: '',
    phone: '',
    education: '硕士',
    ethnicity: '汉',
    everJoinedLeague: true,
    leagueJoinDate: '',
    politicalStatus: '共青团员',
    maritalStatus: '未婚',
    leagueRole: '',
    honors: '',
    nativePlace: '',
    hireDate: '',
    officeExt: '',
    talentTitle: '',
    deptRole: '',
    workType: '',
    professionalTitle: '',
    isShanghaiHukou: null,
    isLaborDispatch: false,
    notes: '',
  });

  const [idHint, setIdHint] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<{ matchedExisting: boolean } | null>(null);

  useEffect(() => {
    api
      .publicGetIntake(token)
      .then((data) => setMeta(data))
      .catch((err) => setError(err instanceof Error ? err.message : '链接加载失败'))
      .finally(() => setLoading(false));
  }, [token]);

  const handleIdChange = (val: string) => {
    const clean = val.trim().toUpperCase();
    const parsed = parseChineseIdCard(clean);
    if (clean.length === 18) {
      setIdHint(
        parsed.valid
          ? `自动识别：${parsed.birthDate} · ${parsed.gender}`
          : parsed.error || '身份证格式有误'
      );
    } else {
      setIdHint('');
    }
    setForm((prev) => ({
      ...prev,
      idCard: clean,
      birthDate: parsed.birthDate || prev.birthDate,
      gender: parsed.gender || prev.gender,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.publicSubmitIntake(token, form);
      setSubmitted({ matchedExisting: res.matchedExisting });
    } catch (err) {
      setError(err instanceof Error ? err.message : '提交失败，请检查填写内容');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8F6F1] flex items-center justify-center p-6 text-sm text-[#78716C]">
        正在加载收集表…
      </div>
    );
  }

  if (!meta) {
    return (
      <div className="min-h-screen bg-[#F8F6F1] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E2DDD3] p-6 text-center space-y-2">
          <h1 className="font-editorial text-xl font-semibold text-[#1C1917]">无法访问</h1>
          <p className="text-sm text-[#78716C]">{error || '该信息收集链接不存在'}</p>
        </div>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="min-h-screen bg-[#F8F6F1] border-t-4 border-t-[#1F4E3D] flex items-center justify-center p-5">
        <div className="max-w-md w-full bg-white border border-[#E2DDD3] p-7 text-center space-y-4">
          <CheckCircle2 className="w-12 h-12 text-[#1F4E3D] mx-auto" />
          <h1 className="font-editorial text-2xl font-semibold text-[#1C1917]">信息已提交</h1>
          <p className="text-sm text-[#57534E] leading-relaxed">
            {submitted.matchedExisting
              ? '系统已匹配到你的已有档案，本次更新已提交给团支部书记审核入库。'
              : '你的个人信息已提交给团支部书记审核建档。'}
          </p>
          <p className="text-xs text-[#78716C]">现在可以直接关闭此页面。</p>
        </div>
      </div>
    );
  }

  const inputCls =
    'w-full h-11 px-3.5 text-sm bg-[#F8F6F1] border border-[#E2DDD3] rounded-none focus:outline-none focus:border-[#1E3A5F] focus:bg-white';
  const labelCls = 'block text-xs font-medium text-[#57534E] mb-1.5';

  return (
    <div className="min-h-screen bg-[#F8F6F1] border-t-4 border-t-[#1E3A5F] pb-24">
      <div className="max-w-lg mx-auto px-4 pt-6 space-y-5">
        {/* Header Card */}
        <div className="bg-white border border-[#E2DDD3] p-5 space-y-2">
          <div className="flex items-center gap-1.5 text-xs text-[#1E3A5F] font-medium">
            <ShieldCheck className="w-4 h-4" />
            <span>
              {meta.organizationName} · {meta.branchName}
            </span>
          </div>
          <h1 className="font-editorial text-2xl font-semibold text-[#1C1917]">{meta.title}</h1>
          {meta.description && (
            <p className="text-xs text-[#57534E] leading-relaxed">{meta.description}</p>
          )}
          {!meta.active && (
            <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
              该信息收集通道已暂停或已过截止日期，暂不接受新提交。
            </div>
          )}
        </div>

        {meta.active && (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {/* Group 1 */}
            <div className="bg-white border border-[#E2DDD3] p-5 space-y-4">
              <div className="text-xs font-semibold text-[#1E3A5F] pb-2 border-b border-[#EFECE5]">
                基础信息
              </div>
              <div>
                <label className={labelCls}>姓名 *</label>
                <input
                  required
                  value={form.name || ''}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="请输入真实姓名"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>身份证号码 *（自动识别出生日期与性别）</label>
                <input
                  required
                  maxLength={18}
                  value={form.idCard || ''}
                  onChange={(e) => handleIdChange(e.target.value)}
                  placeholder="18位身份证号码"
                  className={`${inputCls} font-mono`}
                />
                {idHint && <p className="text-xs mt-1 text-[#1E3A5F]">{idHint}</p>}
              </div>
              <div>
                <label className={labelCls}>手机号码 *</label>
                <input
                  required
                  type="tel"
                  value={form.phone || ''}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="11位手机号"
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>最高学历</label>
                  <select
                    value={form.education || ''}
                    onChange={(e) =>
                      setForm({ ...form, education: e.target.value as YouthMember['education'] })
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
                <div>
                  <label className={labelCls}>民族</label>
                  <input
                    value={form.ethnicity || ''}
                    onChange={(e) => setForm({ ...form, ethnicity: e.target.value })}
                    placeholder="汉"
                    className={inputCls}
                  />
                </div>
              </div>
              <div>
                <label className={labelCls}>籍贯</label>
                <input
                  value={form.nativePlace || ''}
                  onChange={(e) => setForm({ ...form, nativePlace: e.target.value })}
                  placeholder="如：上海、江苏南京"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>婚姻状况</label>
                <div className="grid grid-cols-3 gap-2">
                  {MARITAL_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setForm({ ...form, maritalStatus: opt })}
                      className={`h-10 text-xs border cursor-pointer ${
                        form.maritalStatus === opt
                          ? 'bg-[#1E3A5F] text-white border-[#1E3A5F] font-medium'
                          : 'bg-[#F8F6F1] text-[#57534E] border-[#E2DDD3]'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>是否上海户口</label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      [true, '是'],
                      [false, '否'],
                    ].map(([val, label]) => (
                      <button
                        key={String(label)}
                        type="button"
                        onClick={() => setForm({ ...form, isShanghaiHukou: val as boolean })}
                        className={`h-10 text-xs border cursor-pointer ${
                          form.isShanghaiHukou === val
                            ? 'bg-[#1E3A5F] text-white border-[#1E3A5F] font-medium'
                            : 'bg-[#F8F6F1] text-[#57534E] border-[#E2DDD3]'
                        }`}
                      >
                        {String(label)}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className={labelCls}>是否劳务派遣</label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      [false, '正式/非劳派'],
                      [true, '劳务派遣'],
                    ].map(([val, label]) => (
                      <button
                        key={String(label)}
                        type="button"
                        onClick={() => setForm({ ...form, isLaborDispatch: val as boolean })}
                        className={`h-10 text-xs border cursor-pointer ${
                          form.isLaborDispatch === val
                            ? 'bg-[#1E3A5F] text-white border-[#1E3A5F] font-medium'
                            : 'bg-[#F8F6F1] text-[#57534E] border-[#E2DDD3]'
                        }`}
                      >
                        {String(label)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Group 2 */}
            <div className="bg-white border border-[#E2DDD3] p-5 space-y-4">
              <div className="text-xs font-semibold text-[#1F4E3D] pb-2 border-b border-[#EFECE5]">
                政治面貌与团务
              </div>
              <div>
                <label className={labelCls}>当前政治面貌</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {POLITICAL_STATUS_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          politicalStatus: opt,
                          everJoinedLeague: opt === '共青团员' ? true : form.everJoinedLeague,
                        })
                      }
                      className={`h-10 text-xs border cursor-pointer ${
                        form.politicalStatus === opt
                          ? 'bg-[#1F4E3D] text-white border-[#1F4E3D] font-medium'
                          : 'bg-[#F8F6F1] text-[#57534E] border-[#E2DDD3]'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className={labelCls}>入团年月（未入团请留空）</label>
                <input
                  value={form.leagueJoinDate || ''}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      leagueJoinDate: e.target.value,
                      everJoinedLeague: Boolean(e.target.value.trim()),
                    })
                  }
                  placeholder="如：2015-05"
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className={labelCls}>团内职务（无则留空）</label>
                <input
                  value={form.leagueRole || ''}
                  onChange={(e) => setForm({ ...form, leagueRole: e.target.value })}
                  placeholder="如：组织委员、宣传委员"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>曾获荣誉</label>
                <textarea
                  rows={2}
                  value={form.honors || ''}
                  onChange={(e) => setForm({ ...form, honors: e.target.value })}
                  placeholder="请注明获奖年份与名称，无则留空"
                  className="w-full p-3 text-sm bg-[#F8F6F1] border border-[#E2DDD3] focus:outline-none focus:border-[#1E3A5F] focus:bg-white"
                />
              </div>
            </div>

            {/* Group 3 */}
            <div className="bg-white border border-[#E2DDD3] p-5 space-y-4">
              <div className="text-xs font-semibold text-[#8C6239] pb-2 border-b border-[#EFECE5]">
                工作信息
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>入院时间</label>
                  <input
                    value={form.hireDate || ''}
                    onChange={(e) => setForm({ ...form, hireDate: e.target.value })}
                    placeholder="如 2025-07-01"
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div>
                  <label className={labelCls}>院内分机</label>
                  <input
                    value={form.officeExt || ''}
                    onChange={(e) => setForm({ ...form, officeExt: e.target.value })}
                    placeholder="办公室分机号"
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>部门职务</label>
                  <input
                    value={form.deptRole || ''}
                    onChange={(e) => setForm({ ...form, deptRole: e.target.value })}
                    placeholder="如：课题骨干"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>从事工种/借调</label>
                  <input
                    value={form.workType || ''}
                    onChange={(e) => setForm({ ...form, workType: e.target.value })}
                    placeholder="如：研发"
                    className={inputCls}
                  />
                </div>
              </div>
              <div>
                <label className={labelCls}>职称</label>
                <input
                  value={form.professionalTitle || ''}
                  onChange={(e) => setForm({ ...form, professionalTitle: e.target.value })}
                  placeholder="如：助理工程师、工程师"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>其他备注</label>
                <input
                  value={form.notes || ''}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>

            {error && (
              <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
                {error}
              </div>
            )}

            {/* Sticky Submit Bar */}
            <div className="fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur border-t border-[#E2DDD3] p-3.5">
              <div className="max-w-lg mx-auto">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-12 text-sm font-medium bg-[#1C1917] text-[#F8F6F1] active:bg-[#292524] disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? '提交中…' : '提交给团支部书记审核'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
