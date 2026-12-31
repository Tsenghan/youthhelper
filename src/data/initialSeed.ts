import { Branch, RosterStoreFile, YouthMember } from '../types/roster';
import { DEFAULT_RULE_SETTINGS } from '../lib/youthRules';

export const INITIAL_BRANCHES: Branch[] = [
  {
    id: 'branch_yjs',
    name: '有机所团支部',
    shortName: '有机所',
    department: '有机化工研究所',
    description: '有机所-上海化工研究院有限公司团员青年台账',
    sortOrder: 1,
  },
  {
    id: 'branch_dwbz',
    name: '多维表征联合团支部',
    shortName: '多维表征',
    department: '多维表征联合部门',
    description: '多维表征联合团支部青年通讯录',
    sortOrder: 2,
  },
];

type RawSeedMember = Omit<
  YouthMember,
  'id' | 'employmentStatus' | 'verificationStatus' | 'createdAt' | 'updatedAt'
> & {
  verificationStatus?: YouthMember['verificationStatus'];
  verificationNote?: string;
};

const SEED_TIMESTAMP = '2026-12-22T00:00:00.000Z';

// 公开仓库不包含真实人员数据，请在生产环境部署后通过系统导入功能导入名单
const RAW_DWBZ_MEMBERS: RawSeedMember[] = [];
const RAW_YJS_MEMBERS: RawSeedMember[] = [];

export function createInitialStore(empty = false): RosterStoreFile {
  const members: YouthMember[] = empty
    ? []
    : [...RAW_YJS_MEMBERS, ...RAW_DWBZ_MEMBERS].map((m, idx) => ({
        ...m,
        id: `m_${String(idx + 1).padStart(4, '0')}`,
        employmentStatus: '在岗',
        verificationStatus: m.verificationStatus || 'unverified',
        createdAt: SEED_TIMESTAMP,
        updatedAt: SEED_TIMESTAMP,
      }));

  return {
    schemaVersion: '1.0.0',
    revision: 1,
    settings: { ...DEFAULT_RULE_SETTINGS },
    branches: INITIAL_BRANCHES.map((b) => ({ ...b })),
    members,
    intakeLinks: [],
    verificationTokens: [],
    submissions: [],
    trash: [],
  };
}
