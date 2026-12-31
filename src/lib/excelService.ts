import ExcelJS from 'exceljs';
import {
  Branch,
  RuleSettings,
  YouthMember,
} from '../types/roster';
import {
  evaluateMemberStatus,
  normalizeEducation,
  normalizeFlexDate,
  normalizeMaritalStatus,
  normalizePoliticalStatus,
  parseChineseIdCard,
} from './youthRules';

export interface ExportWorkbookOptions {
  branches: Branch[];
  members: YouthMember[];
  settings: RuleSettings;
  asOfDate: string;
  branchId: string; // 'all' or specific branchId
  includeOverAge?: boolean;
}

function formatRemarksForExport(member: YouthMember, isSingle: boolean): string {
  const parts: string[] = [];
  if (member.isLaborDispatch) parts.push('劳派');
  if (isSingle) parts.push('单身');
  if (member.notes && member.notes.trim()) {
    const clean = member.notes.trim();
    if (!parts.includes(clean)) parts.push(clean);
  }
  return parts.join('、');
}

function formatBirthForExport(birthDate: string): string {
  if (!birthDate) return '';
  return birthDate.replace(/-/g, '/');
}

export async function buildRosterExcelBuffer(
  options: ExportWorkbookOptions
): Promise<Buffer> {
  const { branches, members, settings, asOfDate, branchId, includeOverAge = false } = options;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = '青册 YouthHelper';
  workbook.created = new Date();

  const targetBranches =
    branchId === 'all'
      ? [...branches].sort((a, b) => a.sortOrder - b.sortOrder)
      : branches.filter((b) => b.id === branchId);

  const yearLabel = asOfDate.slice(0, 7).replace('-', '.');

  for (const branch of targetBranches) {
    const sheetName = branch.name.slice(0, 31);
    const sheet = workbook.addWorksheet(sheetName, {
      views: [{ state: 'frozen', ySplit: 2, xSplit: 1 }],
    });

    // Title Row
    const title = `${branch.name} - ${settings.organizationName}团员青年通讯录（${yearLabel}）`;
    sheet.mergeCells('A1:U1');
    const titleCell = sheet.getCell('A1');
    titleCell.value = title;
    titleCell.font = { name: '微软雅黑', size: 14, bold: true, color: { argb: 'FF1C1917' } };
    titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDAE3F3' } };
    sheet.getRow(1).height = 30;

    // Header Row (21 standard columns matching user's template)
    const headers = [
      '姓 名',
      '身份证号码',
      '出生日期',
      '性别',
      '手机号码',
      '最高学历',
      '民 族',
      '入团年月',
      '政治面貌',
      '婚姻状况',
      '团内职务',
      '曾获荣誉',
      '籍 贯',
      '入院时间',
      '院内分机',
      '院中层或H型人才职务',
      '部门职务',
      '从事工种或借调情况',
      '职 称',
      '是否上海户口',
      '备 注（劳派、单身）',
    ];

    const headerRow = sheet.addRow(headers);
    headerRow.height = 28;
    headerRow.eachCell((cell) => {
      cell.font = { name: '微软雅黑', size: 10, bold: true, color: { argb: 'FF1C1917' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFBE5D6' } };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFD6D0C4' } },
        bottom: { style: 'thin', color: { argb: 'FFD6D0C4' } },
        left: { style: 'thin', color: { argb: 'FFD6D0C4' } },
        right: { style: 'thin', color: { argb: 'FFD6D0C4' } },
      };
    });

    // Filter & sort branch members (youngest first, matching original sheet)
    const branchMembers = members
      .filter((m) => m.branchId === branch.id)
      .map((m) => ({
        member: m,
        status: evaluateMemberStatus(m, asOfDate, settings),
      }))
      .filter(({ status }) => {
        if (!status.isActiveAtDate) return false;
        if (!includeOverAge && !status.isYouth && !status.isEffectiveLeagueMember) {
          return false;
        }
        return true;
      })
      .sort((a, b) => (b.member.birthDate || '').localeCompare(a.member.birthDate || ''));

    let leagueCount = 0;

    for (const { member, status } of branchMembers) {
      if (status.isEffectiveLeagueMember) leagueCount += 1;

      const rowValues = [
        member.name,
        member.idCard,
        formatBirthForExport(member.birthDate),
        member.gender,
        member.phone,
        member.education,
        member.ethnicity,
        member.leagueJoinDate || (member.everJoinedLeague ? '' : '无'),
        status.effectivePoliticalLabel,
        member.maritalStatus,
        member.leagueRole,
        member.honors,
        member.nativePlace,
        member.hireDate,
        member.officeExt,
        member.talentTitle,
        member.deptRole,
        member.workType,
        member.professionalTitle,
        member.isShanghaiHukou === null ? '' : member.isShanghaiHukou ? '是' : '否',
        formatRemarksForExport(member, status.isSingle),
      ];

      const row = sheet.addRow(rowValues);
      row.height = 22;
      row.eachCell((cell, colNumber) => {
        // Force text format for ID card, phone, ext
        if (colNumber === 2 || colNumber === 5 || colNumber === 15) {
          cell.numFmt = '@';
        }
        cell.font = {
          name: '微软雅黑',
          size: 10,
          bold: status.isEffectiveLeagueMember,
          color: { argb: 'FF1C1917' },
        };
        cell.alignment = {
          horizontal: [1, 3, 4, 6, 7, 8, 9, 10, 14, 15, 20].includes(colNumber)
            ? 'center'
            : 'left',
          vertical: 'middle',
          wrapText: colNumber === 12 || colNumber === 17,
        };
        if (status.isEffectiveLeagueMember) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2F0D9' } };
        }
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFE2DDD3' } },
          bottom: { style: 'thin', color: { argb: 'FFE2DDD3' } },
          left: { style: 'thin', color: { argb: 'FFE2DDD3' } },
          right: { style: 'thin', color: { argb: 'FFE2DDD3' } },
        };
      });
    }

    // Footer summary row
    const footerRow = sheet.addRow([
      '',
      `备注：绿色加重为团员，共 ${leagueCount} 人；本表在册青年共 ${branchMembers.length} 人（统计基准日：${asOfDate}）。`,
    ]);
    sheet.mergeCells(`B${footerRow.number}:K${footerRow.number}`);
    footerRow.getCell(2).font = {
      name: '微软雅黑',
      size: 10,
      bold: true,
      color: { argb: 'FF1F4E3D' },
    };
    footerRow.height = 24;

    // Column widths
    const widths = [11, 21, 13, 6, 15, 10, 8, 12, 13, 10, 18, 28, 14, 13, 10, 16, 16, 14, 13, 12, 16];
    widths.forEach((w, idx) => {
      sheet.getColumn(idx + 1).width = w;
    });

    sheet.autoFilter = {
      from: { row: 2, column: 1 },
      to: { row: Math.max(2, branchMembers.length + 2), column: 21 },
    };
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export interface ParsedExcelImportRow {
  rowIndex: number;
  sheetName: string;
  action: 'create' | 'update' | 'skip';
  matchedMemberId?: string;
  matchedMemberName?: string;
  warnings: string[];
  data: Partial<YouthMember>;
}

function cellToString(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    if (y < 1920) return ''; // Guard against Excel 1905 serial corruption
    return `${y}-${m}-${d}`;
  }
  if (typeof val === 'object') {
    if ('result' in val && val.result !== undefined) {
      return cellToString(val.result as ExcelJS.CellValue);
    }
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((r) => r.text).join('').trim();
    }
    if ('text' in val && typeof val.text === 'string') {
      return val.text.trim();
    }
    return '';
  }
  return String(val).trim();
}

export async function parseRosterExcelBuffer(
  buffer: Buffer,
  defaultBranchId: string,
  existingMembers: YouthMember[],
  branches: Branch[] = []
): Promise<ParsedExcelImportRow[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);

  const byIdCard = new Map<string, YouthMember>();
  const byName = new Map<string, YouthMember>();
  for (const m of existingMembers) {
    if (m.idCard) byIdCard.set(m.idCard.trim().toUpperCase(), m);
    if (m.name) byName.set(m.name.replace(/\s+/g, ''), m);
  }

  const results: ParsedExcelImportRow[] = [];

  workbook.eachSheet((sheet) => {
    // Match sheet name to an existing branch if possible
    const matchedBranch = branches.find(
      (b) =>
        sheet.name.includes(b.name) ||
        (b.shortName && sheet.name.includes(b.shortName))
    );
    const sheetBranchId = matchedBranch?.id || defaultBranchId;

    // Find header row (contains 姓名 or 姓 名 and 身份证)
    let headerRowIdx = -1;
    const colMap: Record<string, number> = {};

    sheet.eachRow((row, rowNumber) => {
      if (headerRowIdx !== -1 || rowNumber > 6) return;
      const texts: string[] = [];
      row.eachCell((cell, colNumber) => {
        const t = cellToString(cell.value).replace(/\s+/g, '');
        texts.push(t);
        if (t.includes('姓名')) colMap.name = colNumber;
        else if (t.includes('身份证')) colMap.idCard = colNumber;
        else if (t.includes('出生日期')) colMap.birthDate = colNumber;
        else if (t.includes('性别')) colMap.gender = colNumber;
        else if (t.includes('手机')) colMap.phone = colNumber;
        else if (t.includes('学历')) colMap.education = colNumber;
        else if (t.includes('民族')) colMap.ethnicity = colNumber;
        else if (t.includes('入团')) colMap.leagueJoinDate = colNumber;
        else if (t.includes('政治面貌')) colMap.politicalStatus = colNumber;
        else if (t.includes('婚姻')) colMap.maritalStatus = colNumber;
        else if (t.includes('团内职务')) colMap.leagueRole = colNumber;
        else if (t.includes('荣誉')) colMap.honors = colNumber;
        else if (t.includes('籍贯')) colMap.nativePlace = colNumber;
        else if (t.includes('入院')) colMap.hireDate = colNumber;
        else if (t.includes('分机')) colMap.officeExt = colNumber;
        else if (t.includes('中层') || t.includes('H型')) colMap.talentTitle = colNumber;
        else if (t.includes('部门职务')) colMap.deptRole = colNumber;
        else if (t.includes('工种') || t.includes('借调')) colMap.workType = colNumber;
        else if (t.includes('职称')) colMap.professionalTitle = colNumber;
        else if (t.includes('上海户口') || t.includes('户口')) colMap.isShanghaiHukou = colNumber;
        else if (t.includes('备注')) colMap.notes = colNumber;
      });
      if (colMap.name && (colMap.idCard || colMap.phone)) {
        headerRowIdx = rowNumber;
      }
    });

    if (headerRowIdx === -1) return;

    sheet.eachRow((row, rowNumber) => {
      if (rowNumber <= headerRowIdx) return;
      const getVal = (key: string) =>
        colMap[key] ? cellToString(row.getCell(colMap[key]).value) : '';

      const rawName = getVal('name').replace(/\s+/g, '');
      const rawId = getVal('idCard').toUpperCase();
      if (!rawName || rawName.startsWith('备注')) return;

      const warnings: string[] = [];
      const idInfo = parseChineseIdCard(rawId);
      if (rawId && !idInfo.valid && idInfo.error) {
        warnings.push(idInfo.error);
      }

      const birthDate = idInfo.birthDate || normalizeFlexDate(getVal('birthDate'));
      const genderRaw = getVal('gender');
      const gender: '男' | '女' | '' =
        idInfo.gender || (genderRaw === '男' || genderRaw === '女' ? genderRaw : '');

      const politicalStatus = normalizePoliticalStatus(getVal('politicalStatus'));
      const leagueJoinDate = normalizeFlexDate(getVal('leagueJoinDate'));
      const rawNotes = getVal('notes');
      const isLaborDispatch = /劳派|劳务派遣/.test(rawNotes);
      const cleanedNotes = rawNotes
        .replace(/劳务派遣|劳派|单身|未婚|已婚/g, '')
        .replace(/^[、，,\s]+|[、，,\s]+$/g, '')
        .trim();

      const shRaw = getVal('isShanghaiHukou');
      const isShanghaiHukou = shRaw === '是' ? true : shRaw === '否' ? false : null;

      const matched = (rawId && byIdCard.get(rawId)) || byName.get(rawName) || undefined;

      const data: Partial<YouthMember> = {
        branchId: matched ? matched.branchId : sheetBranchId,
        name: rawName,
        idCard: rawId,
        birthDate,
        gender,
        phone: getVal('phone'),
        education: normalizeEducation(getVal('education')),
        ethnicity: getVal('ethnicity') || '汉',
        everJoinedLeague:
          Boolean(leagueJoinDate) ||
          politicalStatus === '共青团员' ||
          Boolean(matched?.everJoinedLeague),
        leagueJoinDate,
        politicalStatus,
        maritalStatus: normalizeMaritalStatus(getVal('maritalStatus')),
        leagueRole: getVal('leagueRole') === '无' ? '' : getVal('leagueRole'),
        honors: getVal('honors') === '无' ? '' : getVal('honors'),
        nativePlace: getVal('nativePlace'),
        hireDate: normalizeFlexDate(getVal('hireDate')),
        officeExt: getVal('officeExt') === '/' || getVal('officeExt') === '无' ? '' : getVal('officeExt'),
        talentTitle: getVal('talentTitle') === '无' ? '' : getVal('talentTitle'),
        deptRole: getVal('deptRole') === '无' ? '' : getVal('deptRole'),
        workType: getVal('workType') === '无' ? '' : getVal('workType'),
        professionalTitle:
          getVal('professionalTitle') === '/' || getVal('professionalTitle') === '无'
            ? ''
            : getVal('professionalTitle'),
        isShanghaiHukou,
        isLaborDispatch,
        notes: cleanedNotes,
      };

      results.push({
        rowIndex: rowNumber,
        sheetName: sheet.name,
        action: matched ? 'update' : 'create',
        matchedMemberId: matched?.id,
        matchedMemberName: matched?.name,
        warnings,
        data,
      });
    });
  });

  return results;
}
