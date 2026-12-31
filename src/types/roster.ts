export type PoliticalStatus =
  | '共青团员'
  | '中共党员'
  | '中共预备党员'
  | '发展对象'
  | '入党积极分子'
  | '群众';

export type MaritalStatus = '单身' | '未婚' | '已婚';

export type EducationLevel =
  | '博士'
  | '硕士'
  | '本科'
  | '大专'
  | '中专'
  | '高中及以下'
  | '';

export type EmploymentStatus = '在岗' | '借调' | '调出' | '离职';

export type VerificationStatus =
  | 'unverified' // 未核对
  | 'pending_review' // 本人已提交修改待审核
  | 'verified' // 已核对无误
  | 'needs_fix'; // 存在待补/待核字段

export type LeagueStatusCode =
  | 'league_member' // 普通共青团员（<28）
  | 'party_retaining_league' // 保留团籍党员（<28）
  | 'cadre_retaining_league' // 团干部保留团籍（>=28 任团内职务）
  | 'over_age_left' // 超龄离团（>=28 无团内职务）
  | 'non_league'; // 非团员

export interface Branch {
  id: string;
  name: string;
  department: string;
  shortName?: string;
  description?: string;
  sortOrder: number;
}

export interface YouthMember {
  id: string;
  branchId: string;
  name: string;
  idCard: string; // 18位身份证号
  birthDate: string; // YYYY-MM-DD
  gender: '男' | '女' | '';
  phone: string;
  education: EducationLevel;
  ethnicity: string;
  everJoinedLeague: boolean; // 是否曾入团（含未填具体年月但曾入团）
  leagueJoinDate: string; // YYYY-MM 或 YYYY-MM-DD 或 ''
  politicalStatus: PoliticalStatus;
  maritalStatus: MaritalStatus;
  leagueRole: string; // 团内职务（有值则超28岁仍保留团籍）
  honors: string; // 2024年以来团口所获荣誉
  nativePlace: string; // 籍贯
  hireDate: string; // 入院时间 YYYY-MM-DD 或 YYYY-MM 或 YYYY
  officeExt: string; // 院内分机
  talentTitle: string; // 院中层或H型人才职务
  deptRole: string; // 部门职务
  workType: string; // 从事工种或借调情况
  professionalTitle: string; // 职称
  isShanghaiHukou: boolean | null; // 是否上海户口
  isLaborDispatch: boolean; // 是否劳务派遣
  notes: string; // 其他自由备注
  employmentStatus: EmploymentStatus;
  leaveDate?: string; // 离职/调出日期 YYYY-MM-DD
  verificationStatus: VerificationStatus;
  verificationNote?: string; // 核对备注（如“年份待核”）
  lastVerifiedAt?: string; // ISO 时间
  createdAt: string;
  updatedAt: string;
}

export interface EvaluatedMemberStatus {
  age: number | null;
  isActiveAtDate: boolean; // 在基准日是否在岗（非离职/调出）
  isYouth: boolean; // 截至基准日是否属于青年（< youthMaxAge 且在岗）
  leagueStatus: LeagueStatusCode;
  isEffectiveLeagueMember: boolean; // 是否计入统计口径团员（标绿）
  effectivePoliticalLabel: string; // 导出表口径政治面貌
  leagueReason: string; // 判定依据文字说明
  isSingle: boolean;
  daysUntil28: number | null; // 距离满28周岁的天数（负数表示已满）
  daysUntil35: number | null; // 距离满35周岁的天数（负数表示已满）
  missingFields: string[];
}

export interface RuleSettings {
  organizationName: string; // 如：上海化工研究院有限公司
  youthMaxAge: number; // 默认 35（未满35周岁）
  leagueMaxAge: number; // 默认 28（未满28周岁）
  cadreRetainsLeague: boolean; // 默认 true（担任团内职务超28岁保留团籍）
  partyUnderMaxAgeRetainsLeague: boolean; // 默认 true（28岁以下党员保留团籍）
  honorSinceYear: number; // 默认 2024（导出表列标题“2024年以来团口所获荣誉”）
  defaultVerifyRequireAuth: boolean; // 核对卡默认开启轻身份核验（姓名或手机后4位）
  publicBaseUrl?: string; // 可选：生成外发链接与二维码的基础域名
}

export interface IntakeLink {
  id: string;
  token: string;
  title: string;
  branchId: string;
  description: string;
  active: boolean;
  expiresAt?: string; // YYYY-MM-DD
  submissionCount: number;
  createdAt: string;
}

export interface VerificationCardToken {
  id: string;
  token: string;
  memberId: string;
  branchId: string;
  campaignTitle: string; // 如：2026年度支部青年信息核对
  requireAuth: boolean; // 是否需要输入姓名或手机号后4位解锁
  active: boolean;
  expiresAt?: string; // YYYY-MM-DD
  status: 'sent' | 'opened' | 'confirmed' | 'submitted_changes';
  openedAt?: string;
  respondedAt?: string;
  createdAt: string;
}

export interface PendingSubmission {
  id: string;
  type: 'intake_new' | 'intake_update' | 'verify_changes';
  sourceTokenId: string;
  sourceLabel: string; // 来源通道/核对卡名称
  branchId: string;
  targetMemberId?: string; // 匹配到的已有人员ID
  submitterName: string;
  payload: Partial<YouthMember>;
  status: 'pending' | 'approved' | 'rejected';
  reviewerNote?: string;
  submittedAt: string;
  reviewedAt?: string;
}

export interface TrashRecord {
  member: YouthMember;
  deletedAt: string;
}

export interface RosterStoreFile {
  schemaVersion: '1.0.0';
  revision: number;
  settings: RuleSettings;
  branches: Branch[];
  members: YouthMember[];
  intakeLinks: IntakeLink[];
  verificationTokens: VerificationCardToken[];
  submissions: PendingSubmission[];
  trash: TrashRecord[];
}

export type MainTab = 'overview' | 'directory' | 'intake' | 'analytics' | 'reports';

export interface MemberFieldDiff {
  field: keyof YouthMember;
  label: string;
  oldValue: string;
  newValue: string;
}

export const POLITICAL_STATUS_OPTIONS: PoliticalStatus[] = [
  '共青团员',
  '中共党员',
  '中共预备党员',
  '发展对象',
  '入党积极分子',
  '群众',
];

export const EDUCATION_OPTIONS: EducationLevel[] = [
  '博士',
  '硕士',
  '本科',
  '大专',
  '中专',
  '高中及以下',
];

export const MARITAL_OPTIONS: MaritalStatus[] = ['单身', '未婚', '已婚'];

export const EMPLOYMENT_OPTIONS: EmploymentStatus[] = ['在岗', '借调', '调出', '离职'];

export const MEMBER_FIELD_LABELS: Partial<Record<keyof YouthMember, string>> = {
  branchId: '所属支部',
  name: '姓名',
  idCard: '身份证号码',
  birthDate: '出生日期',
  gender: '性别',
  phone: '手机号码',
  education: '最高学历',
  ethnicity: '民族',
  everJoinedLeague: '是否曾入团',
  leagueJoinDate: '入团年月',
  politicalStatus: '政治面貌',
  maritalStatus: '婚姻状况',
  leagueRole: '团内职务',
  honors: '曾获荣誉',
  nativePlace: '籍贯',
  hireDate: '入院时间',
  officeExt: '院内分机',
  talentTitle: '院中层或H型人才职务',
  deptRole: '部门职务',
  workType: '从事工种或借调情况',
  professionalTitle: '职称',
  isShanghaiHukou: '是否上海户口',
  isLaborDispatch: '是否劳务派遣',
  notes: '备注',
  employmentStatus: '在职状态',
};
