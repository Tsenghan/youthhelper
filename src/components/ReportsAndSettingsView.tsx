import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Plus, RotateCcw, Save, Trash2, Upload } from 'lucide-react';
import { useRoster } from '../context/RosterContext';
import { api } from '../lib/api';
import type { ParsedExcelImportRow } from '../lib/excelService';

export const ReportsAndSettingsView: React.FC = () => {
  const {
    branches,
    settings,
    branchScope,
    asOfDate,
    trash,
    backups,
    refresh,
    notify,
  } = useRoster();

  const [exportBranch, setExportBranch] = useState(branchScope);
  const [includeOverAge, setIncludeOverAge] = useState(false);

  useEffect(() => {
    setExportBranch(branchScope);
  }, [branchScope]);

  const [importBranch, setImportBranch] = useState(branches[0]?.id || 'branch_yjs');
  const [importPreview, setImportPreview] = useState<ParsedExcelImportRow[] | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [impSortKey, setImpSortKey] = useState<'name' | 'idCard' | 'action' | 'warnings'>('name');
  const [impSortDir, setImpSortDir] = useState<'asc' | 'desc'>('asc');

  const sortedImportPreview = useMemo(() => {
    if (!importPreview) return null;
    const dir = impSortDir === 'asc' ? 1 : -1;
    return [...importPreview].sort((a, b) => {
      let cmp = 0;
      if (impSortKey === 'name') cmp = (a.data.name || '').localeCompare(b.data.name || '', 'zh-CN');
      else if (impSortKey === 'idCard') cmp = (a.data.idCard || '').localeCompare(b.data.idCard || '');
      else if (impSortKey === 'action') cmp = a.action.localeCompare(b.action);
      else cmp = a.warnings.length - b.warnings.length;
      return cmp * dir;
    });
  }, [importPreview, impSortKey, impSortDir]);

  const handleImpSort = (key: 'name' | 'idCard' | 'action' | 'warnings') => {
    if (impSortKey === key) setImpSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setImpSortKey(key);
      setImpSortDir('asc');
    }
  };

  const renderImpSortIcon = (key: 'name' | 'idCard' | 'action' | 'warnings') => {
    if (impSortKey !== key) return <ArrowUpDown className="w-3 h-3 opacity-35" />;
    return impSortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-[#1C1917]" />
    ) : (
      <ArrowDown className="w-3 h-3 text-[#1C1917]" />
    );
  };

  const [ruleForm, setRuleForm] = useState({ ...settings });
  const [savingRules, setSavingRules] = useState(false);

  useEffect(() => {
    setRuleForm({ ...settings });
  }, [settings]);

  const [newBranchName, setNewBranchName] = useState('');
  const [newBranchDept, setNewBranchDept] = useState('');

  const handleDownloadExcel = () => {
    const url = `/api/v1/export/xlsx?asOf=${encodeURIComponent(asOfDate)}&branchId=${encodeURIComponent(exportBranch)}&includeOverAge=${includeOverAge ? '1' : '0'}`;
    window.open(url, '_blank');
  };

  const handleExcelFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportBusy(true);
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
      const res = await api.previewExcelImport(btoa(binary), importBranch);
      setImportPreview(res.rows);
      notify(`识别 ${res.rows.length} 条记录`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : '解析失败', 'error');
    } finally {
      setImportBusy(false);
      e.target.value = '';
    }
  };

  const handleCommitExcelImport = async () => {
    if (!importPreview || importPreview.length === 0) return;
    setImportBusy(true);
    try {
      const res = await api.commitExcelImport(
        importPreview.map((r) => ({
          action: r.action,
          matchedMemberId: r.matchedMemberId,
          data: r.data,
        }))
      );
      await refresh();
      setImportPreview(null);
      notify(`新增 ${res.created}，更新 ${res.updated}`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : '导入失败', 'error');
    } finally {
      setImportBusy(false);
    }
  };

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRules(true);
    try {
      await api.updateSettings(ruleForm);
      await refresh();
      notify('已保存', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : '保存失败', 'error');
    } finally {
      setSavingRules(false);
    }
  };

  const handleAddBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBranchName.trim()) return;
    try {
      await api.createBranch({
        name: newBranchName.trim(),
        department: newBranchDept.trim() || newBranchName.trim(),
      });
      await refresh();
      setNewBranchName('');
      setNewBranchDept('');
      notify('已新增支部', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : '新增失败', 'error');
    }
  };

  const inputCls =
    'w-full h-8 px-2.5 text-xs bg-[#F8F6F1] border border-[#E2DDD3] focus:outline-none focus:border-[#1C1917] focus:bg-white';

  return (
    <div className="space-y-5">
      {/* Row 1: Export & Import */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-[#E2DDD3] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-editorial text-base font-semibold">导出通讯录 (.xlsx)</h3>
            <span className="text-[11px] font-mono text-[#78716C]">基准日 {asOfDate}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={exportBranch}
              onChange={(e) => setExportBranch(e.target.value)}
              className="h-8 px-2.5 text-xs bg-[#F8F6F1] border border-[#E2DDD3]"
            >
              <option value="all">全部支部（多 Sheet）</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <label className="inline-flex items-center gap-1.5 text-xs text-[#57534E] cursor-pointer">
              <input
                type="checkbox"
                checked={includeOverAge}
                onChange={(e) => setIncludeOverAge(e.target.checked)}
                className="accent-[#1C1917]"
              />
              <span>含超龄</span>
            </label>
            <button
              type="button"
              onClick={handleDownloadExcel}
              className="ml-auto inline-flex items-center gap-1.5 px-3.5 h-8 text-xs font-medium bg-[#1F4E3D] text-white hover:bg-[#173B2E] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> 导出 Excel
            </button>
          </div>
        </div>

        <div className="bg-white border border-[#E2DDD3] p-5 space-y-3">
          <h3 className="font-editorial text-base font-semibold">导入 Excel (.xlsx)</h3>
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={importBranch}
              onChange={(e) => setImportBranch(e.target.value)}
              className="h-8 px-2.5 text-xs bg-[#F8F6F1] border border-[#E2DDD3]"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  默认归属：{b.name}
                </option>
              ))}
            </select>
            <label className="ml-auto inline-flex items-center gap-1.5 px-3.5 h-8 text-xs font-medium bg-[#1C1917] text-[#F8F6F1] cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{importBusy ? '解析中…' : '选择文件'}</span>
              <input
                type="file"
                accept=".xlsx"
                className="hidden"
                disabled={importBusy}
                onChange={(e) => void handleExcelFileSelect(e)}
              />
            </label>
          </div>
        </div>
      </div>

      {importPreview && (
        <div className="bg-white border border-[#1C1917] p-4 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span>
              预览 {importPreview.length} 条（新增{' '}
              {importPreview.filter((r) => r.action === 'create').length}，更新{' '}
              {importPreview.filter((r) => r.action === 'update').length}）
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setImportPreview(null)}
                className="px-2.5 py-1 text-[#78716C] cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                disabled={importBusy}
                onClick={() => void handleCommitExcelImport()}
                className="px-3.5 py-1 bg-[#1F4E3D] text-white font-medium cursor-pointer"
              >
                确认导入
              </button>
            </div>
          </div>
          <div className="max-h-48 overflow-y-auto border-t border-[#EFECE5]">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#FAF8F4] text-[11px] text-[#78716C] border-b border-[#EFECE5]">
                  <th className="py-1.5 pr-3 text-left">
                    <button
                      type="button"
                      onClick={() => handleImpSort('name')}
                      className="inline-flex items-center gap-1 hover:text-[#1C1917] cursor-pointer"
                    >
                      姓名 {renderImpSortIcon('name')}
                    </button>
                  </th>
                  <th className="py-1.5 px-3 text-left">
                    <button
                      type="button"
                      onClick={() => handleImpSort('idCard')}
                      className="inline-flex items-center gap-1 hover:text-[#1C1917] cursor-pointer"
                    >
                      身份证 {renderImpSortIcon('idCard')}
                    </button>
                  </th>
                  <th className="py-1.5 px-3 text-left">
                    <button
                      type="button"
                      onClick={() => handleImpSort('action')}
                      className="inline-flex items-center gap-1 hover:text-[#1C1917] cursor-pointer"
                    >
                      方式 {renderImpSortIcon('action')}
                    </button>
                  </th>
                  <th className="py-1.5 px-3 text-left">
                    <button
                      type="button"
                      onClick={() => handleImpSort('warnings')}
                      className="inline-flex items-center gap-1 hover:text-[#1C1917] cursor-pointer"
                    >
                      提示 {renderImpSortIcon('warnings')}
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5]">
                {(sortedImportPreview || []).map((r, idx) => (
                  <tr key={idx}>
                    <td className="py-1.5 pr-3 font-medium">{r.data.name}</td>
                    <td className="py-1.5 px-3 font-mono text-[#78716C]">{r.data.idCard || '—'}</td>
                    <td className="py-1.5 px-3">
                      {r.action === 'create' ? '新增' : `更新 (${r.matchedMemberName})`}
                    </td>
                    <td className="py-1.5 px-3 text-[#B45309]">{r.warnings.join('；')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Row 2: Rules & Branches */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form
          onSubmit={(e) => void handleSaveRules(e)}
          className="bg-white border border-[#E2DDD3] p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-editorial text-base font-semibold">统计口径</h3>
            <button
              type="submit"
              disabled={savingRules}
              className="inline-flex items-center gap-1 px-3 h-7 text-xs bg-[#1C1917] text-white cursor-pointer"
            >
              <Save className="w-3 h-3" /> 保存
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="col-span-2">
              <label className="block text-[11px] text-[#78716C] mb-1">单位名称</label>
              <input
                value={ruleForm.organizationName}
                onChange={(e) => setRuleForm({ ...ruleForm, organizationName: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#78716C] mb-1">青年上限（岁）</label>
              <input
                type="number"
                value={ruleForm.youthMaxAge}
                onChange={(e) => setRuleForm({ ...ruleForm, youthMaxAge: Number(e.target.value) })}
                className={`${inputCls} tabular-num`}
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#78716C] mb-1">离团年龄（岁）</label>
              <input
                type="number"
                value={ruleForm.leagueMaxAge}
                onChange={(e) => setRuleForm({ ...ruleForm, leagueMaxAge: Number(e.target.value) })}
                className={`${inputCls} tabular-num`}
              />
            </div>
            <div className="col-span-2">
              <label className="block text-[11px] text-[#78716C] mb-1">外发域名（可选）</label>
              <input
                value={ruleForm.publicBaseUrl || ''}
                onChange={(e) => setRuleForm({ ...ruleForm, publicBaseUrl: e.target.value })}
                placeholder="默认当前地址"
                className={inputCls}
              />
            </div>
            <label className="col-span-2 flex items-center gap-2 text-[#57534E]">
              <input
                type="checkbox"
                checked={ruleForm.partyUnderMaxAgeRetainsLeague}
                onChange={(e) =>
                  setRuleForm({ ...ruleForm, partyUnderMaxAgeRetainsLeague: e.target.checked })
                }
                className="accent-[#1F4E3D]"
              />
              <span>未满 {ruleForm.leagueMaxAge} 岁党员保留团籍</span>
            </label>
            <label className="col-span-2 flex items-center gap-2 text-[#57534E]">
              <input
                type="checkbox"
                checked={ruleForm.cadreRetainsLeague}
                onChange={(e) =>
                  setRuleForm({ ...ruleForm, cadreRetainsLeague: e.target.checked })
                }
                className="accent-[#1F4E3D]"
              />
              <span>团内职务超龄保留团籍</span>
            </label>
          </div>
        </form>

        <div className="bg-white border border-[#E2DDD3] p-5 space-y-3">
          <h3 className="font-editorial text-base font-semibold">支部</h3>
          <div className="divide-y divide-[#EFECE5] border-y border-[#EFECE5]">
            {branches.map((b) => (
              <div key={b.id} className="py-2 flex items-center justify-between text-xs">
                <div>
                  <span className="font-medium text-[#1C1917]">{b.name}</span>
                  <span className="ml-2 text-[#78716C]">{b.department}</span>
                </div>
                {branches.length > 1 && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await api.deleteBranch(b.id);
                        await refresh();
                      } catch (err) {
                        notify(err instanceof Error ? err.message : '删除失败', 'error');
                      }
                    }}
                    className="text-[#78716C] hover:text-[#991B1B] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
          <form onSubmit={(e) => void handleAddBranch(e)} className="flex gap-2">
            <input
              value={newBranchName}
              onChange={(e) => setNewBranchName(e.target.value)}
              placeholder="支部名称"
              className="flex-1 h-8 px-2.5 text-xs bg-[#F8F6F1] border border-[#E2DDD3]"
            />
            <input
              value={newBranchDept}
              onChange={(e) => setNewBranchDept(e.target.value)}
              placeholder="部门"
              className="w-28 h-8 px-2.5 text-xs bg-[#F8F6F1] border border-[#E2DDD3]"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3 h-8 text-xs bg-[#1C1917] text-white cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> 新增
            </button>
          </form>
        </div>
      </div>

      {/* Row 3: Backups & Trash */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-[#E2DDD3] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-editorial text-base font-semibold">备份 ({backups.length})</h3>
            <div className="flex gap-2 text-[11px]">
              <a
                href="/api/v1/export/json"
                className="px-2.5 py-1 border border-[#E2DDD3] hover:bg-[#F8F6F1]"
              >
                下载 JSON
              </a>
              <label className="px-2.5 py-1 border border-[#E2DDD3] hover:bg-[#F8F6F1] cursor-pointer">
                导入 JSON
                <input
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const text = await file.text();
                      const parsed = JSON.parse(text);
                      if (!window.confirm('导入 JSON 将覆盖当前全部数据（导入前会自动备份），确定继续？')) return;
                      await api.importJson(parsed);
                      await refresh();
                      notify('JSON 快照导入成功', 'success');
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'JSON 导入失败', 'error');
                    } finally {
                      e.target.value = '';
                    }
                  }}
                />
              </label>
              <button
                type="button"
                onClick={async () => {
                  await api.createBackup();
                  await refresh();
                  notify('已备份', 'success');
                }}
                className="px-2.5 py-1 bg-[#1C1917] text-white cursor-pointer"
              >
                立即备份
              </button>
            </div>
          </div>
          <div className="max-h-40 overflow-y-auto divide-y divide-[#EFECE5] text-xs">
            {backups.length === 0 ? (
              <div className="py-4 text-center text-[#78716C]">无</div>
            ) : (
              backups.slice(0, 8).map((b) => (
                <div key={b.filename} className="py-1.5 flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] truncate text-[#57534E]">{b.filename}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm(`恢复至 ${b.filename}？`)) return;
                      await api.restoreBackup(b.filename);
                      await refresh();
                      notify('已恢复', 'success');
                    }}
                    className="inline-flex items-center gap-1 text-[11px] text-[#1E3A5F] hover:underline shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> 恢复
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white border border-[#E2DDD3] p-5 space-y-3">
          <h3 className="font-editorial text-base font-semibold">回收站 ({trash.length})</h3>
          <div className="max-h-40 overflow-y-auto divide-y divide-[#EFECE5] text-xs">
            {trash.length === 0 ? (
              <div className="py-4 text-center text-[#78716C]">空</div>
            ) : (
              trash.map((entry) => (
                <div key={entry.member.id} className="py-1.5 flex items-center justify-between">
                  <span className="font-medium">{entry.member.name}</span>
                  <div className="flex gap-3 text-[11px]">
                    <button
                      type="button"
                      onClick={async () => {
                        await api.restoreTrash(entry.member.id);
                        await refresh();
                      }}
                      className="text-[#1F4E3D] hover:underline cursor-pointer"
                    >
                      恢复
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.purgeTrash(entry.member.id);
                        await refresh();
                      }}
                      className="text-[#991B1B] hover:underline cursor-pointer"
                    >
                      删除
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
