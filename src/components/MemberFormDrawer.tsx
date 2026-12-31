import React, { useEffect, useState } from 'react';
import { Save, X } from 'lucide-react';
import { useRoster } from '../context/RosterContext';
import {
  EDUCATION_OPTIONS,
  EMPLOYMENT_OPTIONS,
  MARITAL_OPTIONS,
  POLITICAL_STATUS_OPTIONS,
  YouthMember,
} from '../types/roster';
import { api } from '../lib/api';
import { parseChineseIdCard } from '../lib/youthRules';

interface MemberFormDrawerProps {
  open: boolean;
  editingMember: YouthMember | null;
  onClose: () => void;
}

export const MemberFormDrawer: React.FC<MemberFormDrawerProps> = ({
  open,
  editingMember,
  onClose,
}) => {
  const { branches, branchScope, settings, refresh, notify } = useRoster();
  const [saving, setSaving] = useState(false);
  const [idHint, setIdHint] = useState<string>('');

  const [form, setForm] = useState<Partial<YouthMember>>({});

  useEffect(() => {
    if (!open) return;
    setIdHint('');
    if (editingMember) {
      setForm({ ...editingMember });
    } else {
      const defaultBranch =
        branchScope !== 'all' ? branchScope : branches[0]?.id || 'branch_yjs';
      setForm({
        branchId: defaultBranch,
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
        employmentStatus: '在岗',
        leaveDate: '',
        verificationStatus: 'unverified',
        verificationNote: '',
      });
    }
  }, [open, editingMember, branchScope, branches]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleIdCardChange = (val: string) => {
    const clean = val.trim().toUpperCase();
    const parsed = parseChineseIdCard(clean);
    if (clean.length === 18) {
      if (parsed.valid) {
        setIdHint(`已自动识别：${parsed.birthDate} · ${parsed.gender}`);
      } else {
        setIdHint(parsed.error || '身份证校验失败');
      }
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
    if (!form.name?.trim()) {
      notify('请填写姓名', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editingMember) {
        await api.updateMember(editingMember.id, form);
        notify(`已更新 ${form.name} 的档案`, 'success');
      } else {
        await api.createMember(form);
        notify(`已新增青年档案：${form.name}`, 'success');
      }
      await refresh();
      onClose();
    } catch (err) {
      notify(err instanceof Error ? err.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full h-9 px-3 text-xs bg-[#F8F6F1] border border-[#E2DDD3] focus:outline-none focus:border-[#1E3A5F] focus:bg-white';
  const labelCls = 'block text-[11px] font-medium text-[#57534E] mb-1';

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#1C1917]/30 backdrop-blur-[1px]">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-2xl bg-[#F8F6F1] h-full shadow-2xl border-l border-[#E2DDD3] flex flex-col"
      >
        <div className="px-6 py-4 bg-white border-b border-[#E2DDD3] flex items-center justify-between">
          <h3 className="font-editorial text-xl font-semibold text-[#1C1917]">
            {editingMember ? `编辑档案 · ${editingMember.name}` : '新增青年档案'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#78716C] hover:text-[#1C1917] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Section 1 */}
          <div className="bg-white border border-[#E2DDD3] p-4 space-y-3">
            <div className="text-xs font-semibold text-[#1E3A5F] pb-2 border-b border-[#EFECE5]">
              一、基础信息
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>所属支部 *</label>
                <select
                  value={form.branchId || ''}
                  onChange={(e) => setForm({ ...form, branchId: e.target.value })}
                  className={inputCls}
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>姓名 *</label>
                <input
                  required
                  value={form.name || ''}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelCls}>身份证号码（输入 18 位自动提取出生日期与性别）</label>
                <input
                  value={form.idCard || ''}
                  onChange={(e) => handleIdCardChange(e.target.value)}
                  maxLength={18}
                  placeholder="18位身份证号"
                  className={`${inputCls} font-mono`}
                />
                {idHint && (
                  <p className="text-[11px] mt-1 text-[#1E3A5F]">{idHint}</p>
                )}
              </div>
              <div>
                <label className={labelCls}>出生日期</label>
                <input
                  type="date"
                  value={form.birthDate || ''}
                  onChange={(e) => setForm({ ...form, birthDate: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>性别</label>
                <select
                  value={form.gender || ''}
                  onChange={(e) => setForm({ ...form, gender: e.target.value as YouthMember['gender'] })}
                  className={inputCls}
                >
                  <option value="">请选择</option>
                  <option value="男">男</option>
                  <option value="女">女</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>手机号码</label>
                <input
                  value={form.phone || ''}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className={labelCls}>最高学历</label>
                <select
                  value={form.education || ''}
                  onChange={(e) =>
                    setForm({ ...form, education: e.target.value as YouthMember['education'] })
                  }
                  className={inputCls}
                >
                  <option value="">待补充</option>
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
                <select
                  value={form.maritalStatus || '未婚'}
                  onChange={(e) =>
                    setForm({
                      ...form,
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
                <label className={labelCls}>是否上海户口</label>
                <select
                  value={
                    form.isShanghaiHukou === null || form.isShanghaiHukou === undefined
                      ? ''
                      : form.isShanghaiHukou
                        ? 'yes'
                        : 'no'
                  }
                  onChange={(e) =>
                    setForm({
                      ...form,
                      isShanghaiHukou:
                        e.target.value === '' ? null : e.target.value === 'yes',
                    })
                  }
                  className={inputCls}
                >
                  <option value="">待补充</option>
                  <option value="yes">是</option>
                  <option value="no">否</option>
                </select>
              </div>
            </div>
          </div>

          {/* Section 2 */}
          <div className="bg-white border border-[#E2DDD3] p-4 space-y-3">
            <div className="text-xs font-semibold text-[#1F4E3D] pb-2 border-b border-[#EFECE5]">
              二、政治面貌与团务（决定团籍动态判定）
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>政治面貌</label>
                <select
                  value={form.politicalStatus || '群众'}
                  onChange={(e) => {
                    const next = e.target.value as YouthMember['politicalStatus'];
                    setForm({
                      ...form,
                      politicalStatus: next,
                      everJoinedLeague: next === '共青团员' ? true : form.everJoinedLeague,
                    });
                  }}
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
                <label className={labelCls}>入团年月（如 2015-05）</label>
                <input
                  value={form.leagueJoinDate || ''}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      leagueJoinDate: e.target.value,
                      everJoinedLeague: e.target.value.trim() ? true : form.everJoinedLeague,
                    })
                  }
                  placeholder="YYYY-MM 或 YYYY-MM-DD"
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div className="sm:col-span-2 flex items-center gap-2 pt-1">
                <input
                  id="ever-joined-league"
                  type="checkbox"
                  checked={Boolean(form.everJoinedLeague)}
                  onChange={(e) => setForm({ ...form, everJoinedLeague: e.target.checked })}
                  className="w-4 h-4 accent-[#1F4E3D]"
                />
                <label htmlFor="ever-joined-league" className="text-xs text-[#57534E]">
                  曾加入共青团（未满 {settings.leagueMaxAge} 岁党员勾选此项将自动计为「保留团籍党员」）
                </label>
              </div>
              <div className="sm:col-span-2">
                <label className={labelCls}>团内职务（填写后即使满 28 岁仍自动保留团籍）</label>
                <input
                  value={form.leagueRole || ''}
                  onChange={(e) => setForm({ ...form, leagueRole: e.target.value })}
                  placeholder="如：团支部书记、组织委员、宣传委员（无则留空）"
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelCls}>曾获荣誉</label>
                <textarea
                  rows={2}
                  value={form.honors || ''}
                  onChange={(e) => setForm({ ...form, honors: e.target.value })}
                  className="w-full p-2.5 text-xs bg-[#F8F6F1] border border-[#E2DDD3] focus:outline-none focus:border-[#1E3A5F] focus:bg-white"
                />
              </div>
            </div>
          </div>

          {/* Section 3 */}
          <div className="bg-white border border-[#E2DDD3] p-4 space-y-3">
            <div className="text-xs font-semibold text-[#8C6239] pb-2 border-b border-[#EFECE5]">
              三、工作履历与在职状态
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>入院时间</label>
                <input
                  value={form.hireDate || ''}
                  onChange={(e) => setForm({ ...form, hireDate: e.target.value })}
                  placeholder="如 2025-07-01 或 2025-07"
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className={labelCls}>院内分机</label>
                <input
                  value={form.officeExt || ''}
                  onChange={(e) => setForm({ ...form, officeExt: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className={labelCls}>部门职务</label>
                <input
                  value={form.deptRole || ''}
                  onChange={(e) => setForm({ ...form, deptRole: e.target.value })}
                  placeholder="如：课题骨干、课题组长"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>从事工种或借调情况</label>
                <input
                  value={form.workType || ''}
                  onChange={(e) => setForm({ ...form, workType: e.target.value })}
                  placeholder="如：研发、分析测试"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>职称</label>
                <input
                  value={form.professionalTitle || ''}
                  onChange={(e) => setForm({ ...form, professionalTitle: e.target.value })}
                  placeholder="如：助理工程师、工程师、高级工程师"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>院中层或H型人才职务</label>
                <input
                  value={form.talentTitle || ''}
                  onChange={(e) => setForm({ ...form, talentTitle: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>在职状态</label>
                <select
                  value={form.employmentStatus || '在岗'}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      employmentStatus: e.target.value as YouthMember['employmentStatus'],
                    })
                  }
                  className={inputCls}
                >
                  {EMPLOYMENT_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              {(form.employmentStatus === '离职' || form.employmentStatus === '调出') && (
                <div>
                  <label className={labelCls}>离职/调出日期（用于历史基准日回溯）</label>
                  <input
                    type="date"
                    value={form.leaveDate || ''}
                    onChange={(e) => setForm({ ...form, leaveDate: e.target.value })}
                    className={inputCls}
                  />
                </div>
              )}
              <div className="sm:col-span-2 flex items-center gap-2 pt-1">
                <input
                  id="is-labor-dispatch"
                  type="checkbox"
                  checked={Boolean(form.isLaborDispatch)}
                  onChange={(e) => setForm({ ...form, isLaborDispatch: e.target.checked })}
                  className="w-4 h-4 accent-[#1E3A5F]"
                />
                <label htmlFor="is-labor-dispatch" className="text-xs text-[#57534E]">
                  劳务派遣人员（导出备注自动标注「劳派」）
                </label>
              </div>
              <div className="sm:col-span-2">
                <label className={labelCls}>其他备注</label>
                <input
                  value={form.notes || ''}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="px-6 py-3.5 bg-white border-t border-[#E2DDD3] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs text-[#57534E] hover:text-[#1C1917] cursor-pointer"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1C1917] text-[#F8F6F1] hover:bg-[#292524] transition-colors cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? '保存中…' : '保存档案'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
