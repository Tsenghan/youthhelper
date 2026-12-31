import {
  EducationLevel,
  EvaluatedMemberStatus,
  LeagueStatusCode,
  MaritalStatus,
  MEMBER_FIELD_LABELS,
  MemberFieldDiff,
  PoliticalStatus,
  RuleSettings,
  YouthMember,
} from '../types/roster';

export const DEFAULT_RULE_SETTINGS: RuleSettings = {
  organizationName: '上海化工研究院有限公司',
  youthMaxAge: 35,
  leagueMaxAge: 28,
  cadreRetainsLeague: true,
  partyUnderMaxAgeRetainsLeague: true,
  honorSinceYear: 2024,
  defaultVerifyRequireAuth: true,
  publicBaseUrl: '',
};

/**
 * Parse 18-digit Chinese Resident ID Card.
 * Extracts birthDate (YYYY-MM-DD), gender, and verifies checksum.
 */
export function parseChineseIdCard(raw: string): {
  valid: boolean;
  birthDate: string;
  gender: '男' | '女' | '';
  error?: string;
} {
  const id = (raw || '').trim().toUpperCase();
  if (!id) {
    return { valid: false, birthDate: '', gender: '', error: '身份证号为空' };
  }
  if (!/^\d{17}[\dX]$/.test(id)) {
    return { valid: false, birthDate: '', gender: '', error: '身份证号应为18位数字或末位X' };
  }

  const year = Number(id.slice(6, 10));
  const month = Number(id.slice(10, 12));
  const day = Number(id.slice(12, 14));
  const dateObj = new Date(Date.UTC(year, month - 1, day));
  if (
    dateObj.getUTCFullYear() !== year ||
    dateObj.getUTCMonth() + 1 !== month ||
    dateObj.getUTCDate() !== day ||
    year < 1950 ||
    year > 2030
  ) {
    return { valid: false, birthDate: '', gender: '', error: '身份证出生日期无效' };
  }

  const birthDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const genderDigit = Number(id.charAt(16));
  const gender: '男' | '女' = genderDigit % 2 === 1 ? '男' : '女';

  const weights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
  const checkCodes = ['1', '0', 'X', '9', '8', '7', '6', '5', '4', '3', '2'];
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    sum += Number(id.charAt(i)) * weights[i];
  }
  const expected = checkCodes[sum % 11];
  if (id.charAt(17) !== expected) {
    return { valid: false, birthDate, gender, error: `校验码不匹配（预期末位 ${expected}）` };
  }

  return { valid: true, birthDate, gender };
}

export function getTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function parseDateParts(dateStr: string): { y: number; m: number; d: number } | null {
  if (!dateStr) return null;
  const clean = dateStr.trim();
  const m = clean.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return null;
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
}

/**
 * Exact completed age in years on `asOfDate`.
 */
export function calcAgeAt(birthDate: string, asOfDate: string): number | null {
  const b = parseDateParts(birthDate);
  const t = parseDateParts(asOfDate);
  if (!b || !t) return null;
  let age = t.y - b.y;
  if (t.m < b.m || (t.m === b.m && t.d < b.d)) {
    age -= 1;
  }
  return age;
}

/**
 * Days from `asOfDate` until the person reaches `targetAge` birthday.
 * Negative means they already reached `targetAge`.
 */
export function daysUntilBirthdayAge(
  birthDate: string,
  asOfDate: string,
  targetAge: number
): number | null {
  const b = parseDateParts(birthDate);
  const t = parseDateParts(asOfDate);
  if (!b || !t) return null;
  const targetMs = Date.UTC(b.y + targetAge, b.m - 1, b.d);
  const asOfMs = Date.UTC(t.y, t.m - 1, t.d);
  return Math.round((targetMs - asOfMs) / (24 * 60 * 60 * 1000));
}

export function hasRealValue(val: string | undefined | null): boolean {
  if (!val) return false;
  const trimmed = val.trim();
  return Boolean(trimmed && trimmed !== '无' && trimmed !== '/' && trimmed !== '-');
}

/**
 * Core rule engine: dynamically evaluates a member's youth & league status
 * on any given `asOfDate` (YYYY-MM-DD).
 */
export function evaluateMemberStatus(
  member: YouthMember,
  asOfDate: string,
  rules: RuleSettings = DEFAULT_RULE_SETTINGS
): EvaluatedMemberStatus {
  const birthDate = member.birthDate || parseChineseIdCard(member.idCard).birthDate;
  const age = calcAgeAt(birthDate, asOfDate);
  const daysUntil28 = daysUntilBirthdayAge(birthDate, asOfDate, rules.leagueMaxAge);
  const daysUntil35 = daysUntilBirthdayAge(birthDate, asOfDate, rules.youthMaxAge);

  // Check if active at asOfDate
  let isActiveAtDate = member.employmentStatus === '在岗' || member.employmentStatus === '借调';
  if (!isActiveAtDate && member.leaveDate && parseDateParts(member.leaveDate)) {
    // If querying a historical date before they left, they were still active!
    if (asOfDate < member.leaveDate) {
      isActiveAtDate = true;
    }
  }

  const isYouth = Boolean(isActiveAtDate && age !== null && age < rules.youthMaxAge);

  const hasLeagueRole = hasRealValue(member.leagueRole);
  const hasLeagueHistory =
    Boolean(member.everJoinedLeague) ||
    hasRealValue(member.leagueJoinDate) ||
    member.politicalStatus === '共青团员' ||
    hasLeagueRole;

  const isPartyMember =
    member.politicalStatus === '中共党员' || member.politicalStatus === '中共预备党员';

  let leagueStatus: LeagueStatusCode = 'non_league';
  let isEffectiveLeagueMember = false;
  let leagueReason = '未入团';

  if (!isActiveAtDate) {
    leagueStatus = 'non_league';
    isEffectiveLeagueMember = false;
    leagueReason = `当前状态为「${member.employmentStatus}」`;
  } else if (age !== null && age < rules.leagueMaxAge) {
    if (member.politicalStatus === '共青团员') {
      leagueStatus = 'league_member';
      isEffectiveLeagueMember = true;
      leagueReason = `未满 ${rules.leagueMaxAge} 周岁（${age} 岁），在籍共青团员`;
    } else if (isPartyMember && hasLeagueHistory && rules.partyUnderMaxAgeRetainsLeague) {
      leagueStatus = 'party_retaining_league';
      isEffectiveLeagueMember = true;
      leagueReason = `${member.politicalStatus}，未满 ${rules.leagueMaxAge} 周岁（${age} 岁），按团章保留团籍`;
    } else if (hasLeagueHistory && (member.politicalStatus === '入党积极分子' || member.politicalStatus === '发展对象')) {
      leagueStatus = 'league_member';
      isEffectiveLeagueMember = true;
      leagueReason = `${member.politicalStatus}，曾入团且未满 ${rules.leagueMaxAge} 周岁（${age} 岁），保留团籍`;
    } else if (hasLeagueRole && rules.cadreRetainsLeague) {
      leagueStatus = 'cadre_retaining_league';
      isEffectiveLeagueMember = true;
      leagueReason = `担任团内职务（${member.leagueRole}），保留团籍`;
    } else {
      leagueStatus = 'non_league';
      isEffectiveLeagueMember = false;
      leagueReason = member.politicalStatus === '群众' ? '非团员青年（群众）' : `${member.politicalStatus}（无入团记录）`;
    }
  } else if (age !== null && age >= rules.leagueMaxAge) {
    if (hasLeagueRole && rules.cadreRetainsLeague) {
      leagueStatus = 'cadre_retaining_league';
      isEffectiveLeagueMember = true;
      leagueReason = `已满 ${rules.leagueMaxAge} 周岁（${age} 岁），因担任团内职务（${member.leagueRole}）保留团籍`;
    } else if (hasLeagueHistory) {
      leagueStatus = 'over_age_left';
      isEffectiveLeagueMember = false;
      leagueReason = `截至基准日已满 ${rules.leagueMaxAge} 周岁（${age} 岁）且未任团内职务，已超龄离团`;
    } else {
      leagueStatus = 'non_league';
      isEffectiveLeagueMember = false;
      leagueReason = '非团员';
    }
  }

  // Official report political status label
  let effectivePoliticalLabel: string = member.politicalStatus;
  if (leagueStatus === 'over_age_left' && member.politicalStatus === '共青团员') {
    effectivePoliticalLabel = '群众';
  }

  const isSingle = member.maritalStatus !== '已婚';

  const missingFields: string[] = [];
  if (!member.idCard) missingFields.push('身份证号');
  if (!member.phone) missingFields.push('手机号');
  if (!member.education) missingFields.push('最高学历');
  if (!member.nativePlace) missingFields.push('籍贯');
  if (!member.hireDate) missingFields.push('入院时间');
  if (isEffectiveLeagueMember && !hasRealValue(member.leagueJoinDate)) {
    missingFields.push('入团年月');
  }
  if (member.isShanghaiHukou === null) missingFields.push('是否上海户口');
  if (member.honors && member.honors.includes('待核')) missingFields.push('荣誉年份待核');
  if (member.deptRole && member.deptRole.includes('待核')) missingFields.push('部门职务待核');

  return {
    age,
    isActiveAtDate,
    isYouth,
    leagueStatus,
    isEffectiveLeagueMember,
    effectivePoliticalLabel,
    leagueReason,
    isSingle,
    daysUntil28,
    daysUntil35,
    missingFields,
  };
}

export function normalizePoliticalStatus(raw: string): PoliticalStatus {
  const s = (raw || '').trim();
  if (s === '党员' || s === '中共党员') return '中共党员';
  if (s === '预备党员' || s === '中共预备党员') return '中共预备党员';
  if (s === '团员' || s === '共青团员') return '共青团员';
  if (s === '发展对象') return '发展对象';
  if (s === '入党积极分子') return '入党积极分子';
  return '群众';
}

export function normalizeEducation(raw: string): EducationLevel {
  const s = (raw || '').trim();
  if (!s || s === '无' || s === '/') return '';
  if (s.includes('博士')) return '博士';
  if (s.includes('硕士') || s.includes('研究生')) return '硕士';
  if (s.includes('本科')) return '本科';
  if (s.includes('大专') || s.includes('专科')) return '大专';
  if (s.includes('中专') || s.includes('技校')) return '中专';
  return '高中及以下';
}

export function normalizeMaritalStatus(raw: string): MaritalStatus {
  const s = (raw || '').trim();
  if (s === '已婚') return '已婚';
  if (s === '单身') return '单身';
  return '未婚';
}

export function normalizeFlexDate(raw: string): string {
  const s = (raw || '').trim();
  if (!s || s === '无' || s === '/' || s === '-') return '';

  // YYYY-MM-DD or YYYY/M/D or YYYY.M.D
  const ymd = s.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
  if (ymd) {
    return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
  }
  // YYYY-MM or YYYY/M or YYYY.M or YYYY年M月
  const ym = s.match(/^(\d{4})[-/.年](\d{1,2})/);
  if (ym) {
    return `${ym[1]}-${ym[2].padStart(2, '0')}`;
  }
  // M/D/YYYY
  const mdy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (mdy) {
    return `${mdy[3]}-${mdy[1].padStart(2, '0')}-${mdy[2].padStart(2, '0')}`;
  }
  // YYYY年 or YYYY
  const y = s.match(/^(\d{4})年?$/);
  if (y) return y[1];

  return s;
}

export function formatFieldValue(key: keyof YouthMember, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? '是' : '否';
  return String(value);
}

export function computeSubmissionDiff(
  existing: YouthMember | null,
  incoming: Partial<YouthMember>,
  branchNameMap?: Map<string, string>
): MemberFieldDiff[] {
  const diffs: MemberFieldDiff[] = [];
  const keys = Object.keys(MEMBER_FIELD_LABELS) as (keyof YouthMember)[];
  for (const key of keys) {
    if (incoming[key] === undefined) continue;
    const oldRaw = existing ? existing[key] : undefined;
    const newRaw = incoming[key];
    const oldStr =
      key === 'branchId' && branchNameMap && typeof oldRaw === 'string'
        ? branchNameMap.get(oldRaw) || oldRaw
        : formatFieldValue(key, oldRaw);
    const newStr =
      key === 'branchId' && branchNameMap && typeof newRaw === 'string'
        ? branchNameMap.get(newRaw) || newRaw
        : formatFieldValue(key, newRaw);
    if (oldStr !== newStr) {
      diffs.push({
        field: key,
        label: MEMBER_FIELD_LABELS[key] || String(key),
        oldValue: oldStr,
        newValue: newStr,
      });
    }
  }
  return diffs;
}

export function maskIdCard(idCard: string): string {
  const s = (idCard || '').trim();
  if (s.length < 10) return s || '—';
  return `${s.slice(0, 6)}********${s.slice(-4)}`;
}

export function maskPhone(phone: string): string {
  const s = (phone || '').trim();
  if (s.length < 7) return s || '—';
  return `${s.slice(0, 3)}****${s.slice(-4)}`;
}

export function getLeagueStatusMeta(code: LeagueStatusCode): {
  label: string;
  shortLabel: string;
  badgeClass: string;
} {
  switch (code) {
    case 'league_member':
      return {
        label: '共青团员',
        shortLabel: '团员',
        badgeClass: 'bg-[#E6F4EA] text-[#1F4E3D] border-[#B7DFC2]',
      };
    case 'party_retaining_league':
      return {
        label: '保留团籍党员',
        shortLabel: '留籍党员',
        badgeClass: 'bg-[#E6F4EA] text-[#1F4E3D] border-[#B7DFC2]',
      };
    case 'cadre_retaining_league':
      return {
        label: '团干部（留籍）',
        shortLabel: '团干部',
        badgeClass: 'bg-[#E8F0F8] text-[#1E3A5F] border-[#BDD3EA]',
      };
    case 'over_age_left':
      return {
        label: '已超龄离团',
        shortLabel: '超龄离团',
        badgeClass: 'bg-[#F5F1EA] text-[#78716C] border-[#E2DDD3]',
      };
    default:
      return {
        label: '非团员',
        shortLabel: '非团员',
        badgeClass: 'bg-[#F5F1EA] text-[#78716C] border-[#E2DDD3]',
      };
  }
}
