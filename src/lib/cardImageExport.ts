import { EvaluatedMemberStatus, RuleSettings, YouthMember } from '../types/roster';
import { maskIdCard } from './youthRules';

/**
 * Generates a crisp mobile-friendly PNG verification card image for offline WeChat sharing.
 */
export function downloadVerificationCardPng(
  member: YouthMember,
  branchName: string,
  status: EvaluatedMemberStatus,
  settings: RuleSettings,
  asOfDate: string,
  maskSensitive = false
) {
  const width = 760;
  const rows: [string, string][] = [
    ['姓 名', member.name || '—'],
    ['所属支部', branchName],
    ['身份证号码', maskSensitive ? maskIdCard(member.idCard) : member.idCard || '—'],
    ['出生日期 / 年龄', `${member.birthDate || '—'}（${status.age ?? '—'} 周岁）`],
    ['性别 / 民族', `${member.gender || '—'} / ${member.ethnicity || '汉'}`],
    ['手机号码', member.phone || '—'],
    ['最高学历', member.education || '—'],
    ['政治面貌', member.politicalStatus],
    ['入团年月', member.leagueJoinDate || (member.everJoinedLeague ? '待补充' : '无')],
    ['团内职务', member.leagueRole || '无'],
    ['婚姻状况', member.maritalStatus],
    ['籍 贯', member.nativePlace || '—'],
    ['入院时间', member.hireDate || '—'],
    ['院内分机', member.officeExt || '—'],
    ['部门职务 / 工种', [member.deptRole, member.workType].filter(Boolean).join(' · ') || '—'],
    ['职 称', member.professionalTitle || '—'],
    ['是否上海户口', member.isShanghaiHukou === null ? '待补充' : member.isShanghaiHukou ? '是' : '否'],
    ['是否劳务派遣', member.isLaborDispatch ? '是（劳派）' : '否'],
    ['曾获荣誉', member.honors || '无'],
    ['备 注', member.notes || '—'],
  ];

  const rowHeight = 46;
  const headerHeight = 152;
  const footerHeight = 110;
  const height = headerHeight + rows.length * rowHeight + footerHeight;

  const canvas = document.createElement('canvas');
  const dpr = 2;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(dpr, dpr);

  // Paper background
  ctx.fillStyle = '#F8F6F1';
  ctx.fillRect(0, 0, width, height);

  // Top ink bar
  ctx.fillStyle = '#1E3A5F';
  ctx.fillRect(0, 0, width, 10);

  // Header
  ctx.fillStyle = '#57534E';
  ctx.font = '500 18px "Noto Sans SC", sans-serif';
  ctx.fillText(`${settings.organizationName} · ${branchName}`, 40, 52);

  ctx.fillStyle = '#1C1917';
  ctx.font = '700 32px "Noto Serif SC", Georgia, serif';
  ctx.fillText(`${member.name} · 个人青年信息核对卡`, 40, 98);

  // Status badge
  const badgeText = status.isEffectiveLeagueMember
    ? `统计口径：在籍团员（基准日 ${asOfDate}）`
    : `统计口径：非团员青年（基准日 ${asOfDate}）`;
  ctx.fillStyle = status.isEffectiveLeagueMember ? '#E6F4EA' : '#EFECE5';
  ctx.fillRect(40, 112, 420, 28);
  ctx.fillStyle = status.isEffectiveLeagueMember ? '#1F4E3D' : '#57534E';
  ctx.font = '500 15px "Noto Sans SC", sans-serif';
  ctx.fillText(badgeText, 52, 131);

  // Table card
  const cardX = 36;
  const cardY = headerHeight;
  const cardW = width - 72;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(cardX, cardY, cardW, rows.length * rowHeight);
  ctx.strokeStyle = '#E2DDD3';
  ctx.lineWidth = 1;
  ctx.strokeRect(cardX, cardY, cardW, rows.length * rowHeight);

  rows.forEach(([label, val], idx) => {
    const y = cardY + idx * rowHeight;
    if (idx > 0) {
      ctx.beginPath();
      ctx.moveTo(cardX, y);
      ctx.lineTo(cardX + cardW, y);
      ctx.strokeStyle = '#EFECE5';
      ctx.stroke();
    }
    // Label column
    ctx.fillStyle = '#FAF8F4';
    ctx.fillRect(cardX + 1, y + 1, 210, rowHeight - 2);
    ctx.fillStyle = '#57534E';
    ctx.font = '500 16px "Noto Sans SC", sans-serif';
    ctx.fillText(label, cardX + 18, y + 29);

    // Value column
    ctx.fillStyle = val === '待补充' ? '#B45309' : '#1C1917';
    ctx.font = '400 16px "Noto Sans SC", sans-serif';
    const maxChars = 28;
    const text = val.length > maxChars ? `${val.slice(0, maxChars - 1)}…` : val;
    ctx.fillText(text, cardX + 230, y + 29);
  });

  // Footer instructions
  const fy = cardY + rows.length * rowHeight + 34;
  ctx.fillStyle = '#57534E';
  ctx.font = '500 15px "Noto Sans SC", sans-serif';
  ctx.fillText('核对说明：请确认以上信息是否准确。如有变动（婚恋、职称、政治面貌、荣誉、手机号等），', 40, fy);
  ctx.fillText('请直接微信回复团支部书记或通过专属核对链接在线提交修改。', 40, fy + 26);

  ctx.fillStyle = '#78716C';
  ctx.font = '400 13px "IBM Plex Mono", monospace';
  ctx.fillText(`青册 YouthHelper · 生成日期 ${asOfDate}`, 40, fy + 58);

  const link = document.createElement('a');
  link.download = `信息核对卡-${member.name}-${asOfDate}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

export function buildWechatVerifyText(
  member: YouthMember,
  branchName: string,
  status: EvaluatedMemberStatus,
  url?: string
): string {
  if (url) {
    return `${member.name}你好，请抽空核对一下${branchName}青年信息（点开后输入本人姓名或手机后4位即可查看，无误可一键确认，有变动可直接修改）：\n${url}`;
  }
  return [
    `【${branchName} · 个人青年信息核对】`,
    `姓名：${member.name}（${member.gender || '—'}，${member.birthDate || '—'}）`,
    `手机号：${member.phone || '待补充'}`,
    `学历/职称：${member.education || '—'} / ${member.professionalTitle || '无'}`,
    `政治面貌：${member.politicalStatus}（入团年月：${member.leagueJoinDate || '无'}）`,
    `婚姻状况：${member.maritalStatus}${status.isSingle ? '（单身）' : ''} | 上海户口：${member.isShanghaiHukou === null ? '待补充' : member.isShanghaiHukou ? '是' : '否'}${member.isLaborDispatch ? ' | 劳派' : ''}`,
    `团内职务：${member.leagueRole || '无'}`,
    `荣誉：${member.honors || '无'}`,
    `—— 如有变动请直接回复告知，无误请回复“确认”。`,
  ].join('\n');
}
