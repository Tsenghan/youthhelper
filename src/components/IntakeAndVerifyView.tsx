import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Copy,
  ExternalLink,
  ImageDown,
  Link2,
  Plus,
  QrCode,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useRoster } from '../context/RosterContext';
import { api } from '../lib/api';
import { copyToClipboard } from '../lib/clipboard';
import { computeSubmissionDiff } from '../lib/youthRules';
import { buildWechatVerifyText, downloadVerificationCardPng } from '../lib/cardImageExport';
import { GenderMark } from './GenderMark';

export const IntakeAndVerifyView: React.FC = () => {
  const {
    branches,
    members,
    scopedMembers,
    evaluatedMap,
    branchNameMap,
    branchScope,
    intakeLinks,
    verificationTokens,
    submissions,
    settings,
    asOfDate,
    publicBaseUrl,
    refresh,
    notify,
  } = useRoster();

  const [subTab, setSubTab] = useState<'review' | 'verify_cards' | 'intake_links'>(() =>
    submissions.some((s) => s.status === 'pending') ? 'review' : 'verify_cards'
  );
  const [busy, setBusy] = useState(false);
  const [qrModal, setQrModal] = useState<{ title: string; url: string; dataUrl: string } | null>(
    null
  );

  const [newIntakeOpen, setNewIntakeOpen] = useState(false);
  const [newIntakeBranch, setNewIntakeBranch] = useState(
    branchScope !== 'all' ? branchScope : branches[0]?.id || 'branch_yjs'
  );
  const [newIntakeTitle, setNewIntakeTitle] = useState('');
  const [newIntakeDesc, setNewIntakeDesc] = useState('');
  const [newIntakeExpires, setNewIntakeExpires] = useState('');

  const [campaignTitle, setCampaignTitle] = useState(
    `${asOfDate.slice(0, 4)}年度信息核对`
  );
  const [verifyExpires, setVerifyExpires] = useState('');
  const [verifyRequireAuth, setVerifyRequireAuth] = useState(settings.defaultVerifyRequireAuth);
  const [vSortKey, setVSortKey] = useState<'name' | 'branch' | 'missing' | 'status'>('name');
  const [vSortDir, setVSortDir] = useState<'asc' | 'desc'>('asc');

  const handleVSort = (key: 'name' | 'branch' | 'missing' | 'status') => {
    if (vSortKey === key) setVSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setVSortKey(key);
      setVSortDir('asc');
    }
  };

  const renderVSortIcon = (key: 'name' | 'branch' | 'missing' | 'status') => {
    if (vSortKey !== key) return <ArrowUpDown className="w-3 h-3 opacity-35" />;
    return vSortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-[#1C1917]" />
    ) : (
      <ArrowDown className="w-3 h-3 text-[#1C1917]" />
    );
  };

  useEffect(() => {
    if (branchScope !== 'all') setNewIntakeBranch(branchScope);
  }, [branchScope]);

  useEffect(() => {
    if (!qrModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setQrModal(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [qrModal]);

  const openQr = async (title: string, url: string) => {
    try {
      const dataUrl = await QRCode.toDataURL(url, {
        width: 260,
        margin: 2,
        color: { dark: '#1C1917', light: '#FFFFFF' },
      });
      setQrModal({ title, url, dataUrl });
    } catch {
      notify('二维码生成失败', 'error');
    }
  };

  const handleCopy = async (text: string, msg = '已复制') => {
    const ok = await copyToClipboard(text);
    if (ok) {
      notify(msg, 'success');
    } else {
      notify('当前浏览器限制自动复制，请手动选择复制', 'error');
    }
  };

  const handleCreateIntake = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.createIntakeLink({
        branchId: newIntakeBranch,
        title: newIntakeTitle.trim() || undefined,
        description: newIntakeDesc.trim() || undefined,
        expiresAt: newIntakeExpires || undefined,
      });
      await refresh();
      setNewIntakeOpen(false);
      setNewIntakeTitle('');
      notify('已创建收集链接', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : '创建失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleBatchGenerateCards = async (mode: 'all_active' | 'unverified') => {
    const targets = scopedMembers.filter((m) => {
      const st = evaluatedMap.get(m.id);
      if (!st || !st.isActiveAtDate) return false;
      if (!st.isYouth && !st.isEffectiveLeagueMember) return false;
      if (mode === 'unverified' && m.verificationStatus === 'verified') return false;
      return true;
    });
    if (targets.length === 0) {
      notify('无可生成人员', 'info');
      return;
    }
    setBusy(true);
    try {
      await api.batchCreateVerificationTokens({
        memberIds: targets.map((m) => m.id),
        campaignTitle,
        requireAuth: verifyRequireAuth,
        expiresAt: verifyExpires || undefined,
      });
      await refresh();
      notify(`已生成 ${targets.length} 份核对卡`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : '生成失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleApprove = async (id: string) => {
    setBusy(true);
    try {
      await api.approveSubmission(id);
      await refresh();
      notify('已入库', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : '审核失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async (id: string) => {
    setBusy(true);
    try {
      await api.rejectSubmission(id, '');
      await refresh();
      notify('已退回', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : '操作失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const scopedSubmissions = useMemo(
    () =>
      branchScope === 'all'
        ? submissions
        : submissions.filter((s) => s.branchId === branchScope),
    [submissions, branchScope]
  );

  const scopedIntakeLinks = useMemo(
    () =>
      branchScope === 'all'
        ? intakeLinks
        : intakeLinks.filter((l) => l.branchId === branchScope),
    [intakeLinks, branchScope]
  );

  const pendingCount = useMemo(
    () => scopedSubmissions.filter((s) => s.status === 'pending').length,
    [scopedSubmissions]
  );

  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  const verifyRows = useMemo(() => {
    const tokenByMember = new Map<string, (typeof verificationTokens)[number]>();
    for (const t of verificationTokens) {
      if (!t.active) continue;
      if (!tokenByMember.has(t.memberId)) tokenByMember.set(t.memberId, t);
    }
    const statusRank = (m: (typeof scopedMembers)[number], t: (typeof verificationTokens)[number] | null) => {
      if (m.verificationStatus === 'pending_review') return 4;
      if (m.verificationStatus === 'verified') return 0;
      if (t?.status === 'opened') return 3;
      if (t) return 2;
      return 1;
    };
    const dir = vSortDir === 'asc' ? 1 : -1;
    return scopedMembers
      .filter((m) => {
        const st = evaluatedMap.get(m.id);
        return st && st.isActiveAtDate && (st.isYouth || st.isEffectiveLeagueMember);
      })
      .map((m) => ({
        member: m,
        status: evaluatedMap.get(m.id)!,
        token: tokenByMember.get(m.id) || null,
      }))
      .sort((a, b) => {
        let cmp = 0;
        if (vSortKey === 'name') cmp = a.member.name.localeCompare(b.member.name, 'zh-CN');
        else if (vSortKey === 'branch')
          cmp = (branchNameMap.get(a.member.branchId) || '').localeCompare(
            branchNameMap.get(b.member.branchId) || '',
            'zh-CN'
          );
        else if (vSortKey === 'missing')
          cmp = a.status.missingFields.length - b.status.missingFields.length;
        else cmp = statusRank(a.member, a.token) - statusRank(b.member, b.token);
        if (cmp !== 0) return cmp * dir;
        return (b.member.birthDate || '').localeCompare(a.member.birthDate || '');
      });
  }, [scopedMembers, evaluatedMap, verificationTokens, vSortKey, vSortDir, branchNameMap]);

  const confirmedCount = useMemo(
    () => verifyRows.filter((r) => r.member.verificationStatus === 'verified').length,
    [verifyRows]
  );

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DDD3] pb-3">
        <div className="flex items-center gap-5 text-xs">
          {(
            [
              ['verify_cards', `核对卡 ${confirmedCount}/${verifyRows.length}`],
              ['review', `待审核 ${pendingCount}`],
              ['intake_links', `收集表 ${scopedIntakeLinks.length}`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSubTab(key)}
              className={`pb-1 border-b-2 transition-colors cursor-pointer ${
                subTab === key
                  ? 'border-[#1C1917] text-[#1C1917] font-semibold'
                  : 'border-transparent text-[#78716C] hover:text-[#1C1917]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {subTab === 'intake_links' && (
          <button
            type="button"
            onClick={() => setNewIntakeOpen((v) => !v)}
            className="inline-flex items-center gap-1 px-3 h-8 text-xs font-medium bg-[#1C1917] text-[#F8F6F1] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> 新建收集表
          </button>
        )}
      </div>

      {/* Sub-tab 1: Verification Cards */}
      {subTab === 'verify_cards' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-[#E2DDD3] px-4 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                value={campaignTitle}
                onChange={(e) => setCampaignTitle(e.target.value)}
                className="h-7 px-2.5 w-44 bg-[#F8F6F1] border border-[#E2DDD3] focus:outline-none focus:border-[#1C1917]"
              />
              <input
                type="date"
                value={verifyExpires}
                onChange={(e) => setVerifyExpires(e.target.value)}
                title="有效期（可选）"
                className="h-7 px-2 bg-[#F8F6F1] border border-[#E2DDD3] font-mono text-[11px]"
              />
              <label className="inline-flex items-center gap-1.5 text-[#57534E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={verifyRequireAuth}
                  onChange={(e) => setVerifyRequireAuth(e.target.checked)}
                  className="accent-[#1C1917]"
                />
                <span>姓名/手机核验</span>
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleBatchGenerateCards('unverified')}
                className="px-3 h-7 bg-[#1C1917] text-[#F8F6F1] font-medium cursor-pointer disabled:opacity-50"
              >
                未核对批量生成
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleBatchGenerateCards('all_active')}
                className="px-3 h-7 border border-[#E2DDD3] text-[#1C1917] hover:bg-[#F8F6F1] cursor-pointer disabled:opacity-50"
              >
                全员生成
              </button>
            </div>
          </div>

          <div className="bg-white border border-[#E2DDD3] overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[720px]">
              <thead>
                <tr className="bg-[#FAF8F4] border-b border-[#E2DDD3] text-[11px] font-medium text-[#78716C]">
                  <th className="py-2.5 px-4">
                    <button
                      type="button"
                      onClick={() => handleVSort('name')}
                      className="inline-flex items-center gap-1 hover:text-[#1C1917] cursor-pointer"
                    >
                      姓名 {renderVSortIcon('name')}
                    </button>
                  </th>
                  <th className="py-2.5 px-3">
                    <button
                      type="button"
                      onClick={() => handleVSort('branch')}
                      className="inline-flex items-center gap-1 hover:text-[#1C1917] cursor-pointer"
                    >
                      支部 {renderVSortIcon('branch')}
                    </button>
                  </th>
                  <th className="py-2.5 px-3">
                    <button
                      type="button"
                      onClick={() => handleVSort('missing')}
                      className="inline-flex items-center gap-1 hover:text-[#1C1917] cursor-pointer"
                    >
                      缺项 {renderVSortIcon('missing')}
                    </button>
                  </th>
                  <th className="py-2.5 px-3">
                    <button
                      type="button"
                      onClick={() => handleVSort('status')}
                      className="inline-flex items-center gap-1 hover:text-[#1C1917] cursor-pointer"
                    >
                      状态 {renderVSortIcon('status')}
                    </button>
                  </th>
                  <th className="py-2.5 px-4 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5] text-xs">
                {verifyRows.map(({ member, status, token }) => {
                  const branchName = branchNameMap.get(member.branchId) || '';
                  const cardUrl = token ? `${publicBaseUrl}/v/${token.token}` : '';
                  return (
                    <tr key={member.id} className="hover:bg-[#FAF8F4]">
                      <td className="py-2 px-4 font-medium text-[#1C1917]">
                        <span>{member.name}</span>
                        <GenderMark gender={member.gender} className="ml-1.5 text-xs" />
                      </td>
                      <td className="py-2 px-3 text-[#78716C]">{branchName}</td>
                      <td className="py-2 px-3 text-[11px] text-[#B45309]">
                        {status.missingFields.length > 0 ? status.missingFields.join('、') : '—'}
                      </td>
                      <td className="py-2 px-3 text-[11px]">
                        {member.verificationStatus === 'verified' ? (
                          <span className="text-[#1F4E3D] font-medium">已确认</span>
                        ) : member.verificationStatus === 'pending_review' ? (
                          <span className="text-[#92400E] font-medium">待审核</span>
                        ) : token?.status === 'opened' ? (
                          <span className="text-[#1E3A5F]">已打开</span>
                        ) : token ? (
                          <span className="text-[#57534E]">待发送</span>
                        ) : (
                          <span className="text-[#78716C]">未生成</span>
                        )}
                      </td>
                      <td className="py-2 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          {token ? (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleCopy(cardUrl, `已复制 ${member.name} 的核对链接`)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-[#E2DDD3] text-[#1C1917] hover:bg-[#F8F6F1] cursor-pointer"
                              >
                                <Link2 className="w-3 h-3" /> 复制链接
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopy(
                                    buildWechatVerifyText(member, branchName, status, cardUrl),
                                    `已复制发给 ${member.name} 的通知`
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] bg-[#1E3A5F] text-white hover:bg-[#162C49] cursor-pointer"
                              >
                                <Copy className="w-3 h-3" /> 复制通知
                              </button>
                              <button
                                type="button"
                                onClick={() => void openQr(`${member.name} · 核对卡`, cardUrl)}
                                className="p-1 border border-[#E2DDD3] text-[#57534E] hover:bg-[#F8F6F1] cursor-pointer"
                                title="二维码"
                              >
                                <QrCode className="w-3.5 h-3.5" />
                              </button>
                              <a
                                href={`/v/${token.token}`}
                                target="_blank"
                                rel="noreferrer"
                                className="p-1 border border-[#E2DDD3] text-[#57534E] hover:bg-[#F8F6F1]"
                                title="预览"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  const res = await api.batchCreateVerificationTokens({
                                    memberIds: [member.id],
                                    campaignTitle,
                                    requireAuth: verifyRequireAuth,
                                    expiresAt: verifyExpires || undefined,
                                  });
                                  await refresh();
                                  const t = res.tokens[0];
                                  if (t) {
                                    await handleCopy(
                                      `${publicBaseUrl}/v/${t.token}`,
                                      `已生成并复制 ${member.name} 的核对链接`
                                    );
                                  }
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] border border-[#E2DDD3] hover:bg-[#F8F6F1] cursor-pointer"
                            >
                              <Link2 className="w-3 h-3" /> 生成链接
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              downloadVerificationCardPng(
                                member,
                                branchName,
                                status,
                                settings,
                                asOfDate
                              )
                            }
                            className="p-1 border border-[#E2DDD3] text-[#57534E] hover:bg-[#F8F6F1] cursor-pointer"
                            title="导出长图 PNG"
                          >
                            <ImageDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sub-tab 2: Review Queue */}
      {subTab === 'review' && (
        <div className="space-y-3">
          {scopedSubmissions.length === 0 ? (
            <div className="bg-white border border-[#E2DDD3] py-12 text-center text-xs text-[#78716C]">
              暂无待审核提交
            </div>
          ) : (
            scopedSubmissions.map((sub) => {
              const existing = sub.targetMemberId ? memberById.get(sub.targetMemberId) || null : null;
              const diffs = computeSubmissionDiff(existing, sub.payload, branchNameMap);
              return (
                <div
                  key={sub.id}
                  className={`bg-white border p-4 space-y-3 ${
                    sub.status === 'pending' ? 'border-[#D6D0C4]' : 'border-[#EFECE5] opacity-70'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-sm text-[#1C1917]">{sub.submitterName}</span>
                      <span className="text-[#78716C]">
                        {sub.type === 'intake_new' ? '新登记' : '信息修改'} ·{' '}
                        {new Date(sub.submittedAt).toLocaleString('zh-CN')}
                      </span>
                    </div>

                    {sub.status === 'pending' ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleReject(sub.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-[#E2DDD3] text-[#57534E] hover:text-[#991B1B] cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" /> 退回
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleApprove(sub.id)}
                          className="inline-flex items-center gap-1 px-3 py-1 text-xs font-medium bg-[#1F4E3D] text-white cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" /> 通过入库
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-xs">
                        <span className={sub.status === 'approved' ? 'text-[#1F4E3D]' : 'text-[#991B1B]'}>
                          {sub.status === 'approved' ? '已入库' : '已退回'}
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.deleteSubmission(sub.id);
                            await refresh();
                          }}
                          className="text-[#78716C] hover:text-[#991B1B] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {diffs.length > 0 && (
                    <table className="w-full text-xs border-t border-[#EFECE5]">
                      <tbody className="divide-y divide-[#EFECE5]">
                        {diffs.map((d) => (
                          <tr key={d.field}>
                            <td className="py-1.5 pr-3 text-[#78716C] w-28">{d.label}</td>
                            {existing && (
                              <td className="py-1.5 px-2 text-[#991B1B] line-through">{d.oldValue}</td>
                            )}
                            <td className="py-1.5 px-2 text-[#1F4E3D] font-medium">{d.newValue}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Sub-tab 3: Intake Links */}
      {subTab === 'intake_links' && (
        <div className="space-y-4">
          {newIntakeOpen && (
            <form
              onSubmit={(e) => void handleCreateIntake(e)}
              className="bg-white border border-[#1C1917] p-4 flex flex-wrap items-end gap-3 text-xs"
            >
              <select
                value={newIntakeBranch}
                onChange={(e) => setNewIntakeBranch(e.target.value)}
                className="h-8 px-2.5 bg-[#F8F6F1] border border-[#E2DDD3]"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <input
                value={newIntakeTitle}
                onChange={(e) => setNewIntakeTitle(e.target.value)}
                placeholder="收集表标题（如：2026新入职登记）"
                className="flex-1 min-w-[200px] h-8 px-2.5 bg-[#F8F6F1] border border-[#E2DDD3]"
              />
              <input
                type="date"
                value={newIntakeExpires}
                onChange={(e) => setNewIntakeExpires(e.target.value)}
                className="h-8 px-2 bg-[#F8F6F1] border border-[#E2DDD3] font-mono"
              />
              <button
                type="submit"
                disabled={busy}
                className="px-3.5 h-8 bg-[#1C1917] text-white cursor-pointer"
              >
                创建
              </button>
              <button
                type="button"
                onClick={() => setNewIntakeOpen(false)}
                className="px-2 h-8 text-[#78716C] cursor-pointer"
              >
                取消
              </button>
            </form>
          )}

          {scopedIntakeLinks.length === 0 ? (
            <div className="bg-white border border-[#E2DDD3] py-12 text-center text-xs text-[#78716C]">
              暂无收集表链接
            </div>
          ) : (
            <div className="divide-y divide-[#EFECE5] bg-white border border-[#E2DDD3]">
              {scopedIntakeLinks.map((link) => {
                const url = `${publicBaseUrl}/c/${link.token}`;
                return (
                  <div
                    key={link.id}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-medium text-[#1C1917] flex items-center gap-2">
                        <span>{link.title}</span>
                        <span className="text-[11px] font-normal text-[#78716C]">
                          {branchNameMap.get(link.branchId)} · {link.submissionCount} 份
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-[#78716C] mt-0.5">{url}</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(`【${link.title}】请点击填写：\n${url}`, '已复制')
                        }
                        className="px-2.5 py-1 bg-[#1E3A5F] text-white text-[11px] cursor-pointer"
                      >
                        复制链接
                      </button>
                      <button
                        type="button"
                        onClick={() => void openQr(link.title, url)}
                        className="p-1 border border-[#E2DDD3] text-[#57534E] cursor-pointer"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                      </button>
                      <a
                        href={`/c/${link.token}`}
                        target="_blank"
                        rel="noreferrer"
                        className="p-1 border border-[#E2DDD3] text-[#57534E]"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.deleteIntakeLink(link.id);
                          await refresh();
                        }}
                        className="p-1 text-[#78716C] hover:text-[#991B1B] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* QR Modal */}
      {qrModal && (
        <div
          className="fixed inset-0 z-50 bg-[#1C1917]/40 flex items-center justify-center p-4"
          onClick={() => setQrModal(null)}
        >
          <div
            className="bg-white border border-[#E2DDD3] p-5 max-w-xs w-full space-y-3 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between text-xs font-medium">
              <span>{qrModal.title}</span>
              <button type="button" onClick={() => setQrModal(null)} className="cursor-pointer">
                <X className="w-4 h-4 text-[#78716C]" />
              </button>
            </div>
            <img src={qrModal.dataUrl} alt="QR" className="mx-auto w-52 h-52 border border-[#EFECE5]" />
            <div className="flex justify-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => void handleCopy(qrModal.url, '已复制链接')}
                className="px-3 py-1.5 bg-[#1C1917] text-white cursor-pointer"
              >
                复制链接
              </button>
              <a
                href={qrModal.dataUrl}
                download={`${qrModal.title}.png`}
                className="px-3 py-1.5 border border-[#E2DDD3]"
              >
                保存图片
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
