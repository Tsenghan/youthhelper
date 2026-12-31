import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  Branch,
  IntakeLink,
  PendingSubmission,
  RosterStoreFile,
  RuleSettings,
  VerificationCardToken,
  YouthMember,
} from './src/types/roster';
import { createInitialStore } from './src/data/initialSeed';
import {
  DEFAULT_RULE_SETTINGS,
  evaluateMemberStatus,
  getTodayIso,
  normalizeEducation,
  normalizeFlexDate,
  normalizeMaritalStatus,
  normalizePoliticalStatus,
  parseChineseIdCard,
} from './src/lib/youthRules';
import { buildRosterExcelBuffer, parseRosterExcelBuffer } from './src/lib/excelService';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(process.cwd(), 'data');
const STORE_FILE = path.resolve(DATA_DIR, 'roster-store.json');
const BACKUP_DIR = path.resolve(DATA_DIR, 'backups');
const INIT_EMPTY =
  process.env.YOUTHHELPER_INIT_EMPTY === '1' || process.env.YOUTHHELPER_INIT_EMPTY === 'true';

const API_TOKEN = (process.env.YOUTHHELPER_API_TOKEN || '').trim();
const SESSION_COOKIE_NAME = 'youthhelper_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const HOST = (process.env.HOST || '').trim() || (API_TOKEN ? '0.0.0.0' : '127.0.0.1');
const BACKUP_KEEP = Math.max(5, Number(process.env.YOUTHHELPER_BACKUP_KEEP) || 30);
const PUBLIC_URL_ENV = (process.env.YOUTHHELPER_PUBLIC_URL || '').trim().replace(/\/+$/, '');

// ---------------------------------------------------------------------------
// Write lock, atomic storage, backups & SSE
// ---------------------------------------------------------------------------

let writeQueue: Promise<unknown> = Promise.resolve();

function withWriteLock<T>(task: () => Promise<T> | T): Promise<T> {
  const next = writeQueue.then(task, task);
  writeQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

const sseClients = new Set<Response>();

function broadcastUpdate(revision: number, event = 'sync') {
  const payload = `event: ${event}\ndata: ${JSON.stringify({ revision, ts: Date.now() })}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

let cachedStore: RosterStoreFile | null = null;

function atomicWriteJson(filePath: string, data: unknown) {
  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const json = JSON.stringify(data, null, 2);
  const fd = fs.openSync(tmpPath, 'w');
  try {
    fs.writeFileSync(fd, json, 'utf8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmpPath, filePath);
}

function listBackupFiles(): { filename: string; size: number; createdAt: string }[] {
  ensureDirs();
  const files = fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((filename) => {
      const stat = fs.statSync(path.join(BACKUP_DIR, filename));
      return {
        filename,
        size: stat.size,
        createdAt: stat.mtime.toISOString(),
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return files;
}

function createBackupSnapshot(tag: string) {
  ensureDirs();
  if (!fs.existsSync(STORE_FILE)) return null;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `roster-store.${stamp}.${tag}.json`;
  const dest = path.join(BACKUP_DIR, filename);
  fs.copyFileSync(STORE_FILE, dest);

  // Prune old backups
  const all = listBackupFiles();
  if (all.length > BACKUP_KEEP) {
    for (const old of all.slice(BACKUP_KEEP)) {
      try {
        fs.unlinkSync(path.join(BACKUP_DIR, old.filename));
      } catch {
        // ignore
      }
    }
  }
  return filename;
}

let lastDailyBackupDay = '';

function maybeDailyBackup() {
  const today = getTodayIso();
  if (lastDailyBackupDay === today) return;
  lastDailyBackupDay = today;
  const existing = listBackupFiles();
  if (!existing.some((b) => b.createdAt.startsWith(today))) {
    createBackupSnapshot('daily');
  }
}

function loadStore(): RosterStoreFile {
  if (cachedStore) return cachedStore;
  ensureDirs();
  if (fs.existsSync(STORE_FILE)) {
    try {
      const raw = fs.readFileSync(STORE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as RosterStoreFile;
      cachedStore = {
        schemaVersion: '1.0.0',
        revision: parsed.revision || 1,
        settings: { ...DEFAULT_RULE_SETTINGS, ...(parsed.settings || {}) },
        branches: Array.isArray(parsed.branches) ? parsed.branches : [],
        members: Array.isArray(parsed.members) ? parsed.members : [],
        intakeLinks: Array.isArray(parsed.intakeLinks) ? parsed.intakeLinks : [],
        verificationTokens: Array.isArray(parsed.verificationTokens)
          ? parsed.verificationTokens
          : [],
        submissions: Array.isArray(parsed.submissions) ? parsed.submissions : [],
        trash: Array.isArray(parsed.trash) ? parsed.trash : [],
      };
      return cachedStore;
    } catch (err) {
      console.error('[youthhelper] Failed to parse store file, backing up corrupted file:', err);
      fs.copyFileSync(STORE_FILE, `${STORE_FILE}.corrupted.${Date.now()}`);
    }
  }
  cachedStore = createInitialStore(INIT_EMPTY);
  atomicWriteJson(STORE_FILE, cachedStore);
  return cachedStore;
}

function saveStore(store: RosterStoreFile, backupTag?: string): RosterStoreFile {
  ensureDirs();
  if (backupTag) {
    createBackupSnapshot(backupTag);
  } else {
    maybeDailyBackup();
  }
  store.revision = (store.revision || 0) + 1;
  atomicWriteJson(STORE_FILE, store);
  cachedStore = store;
  broadcastUpdate(store.revision);
  return store;
}

// ---------------------------------------------------------------------------
// Auth helpers (only for /api/v1/* admin routes; /api/public/* is open)
// ---------------------------------------------------------------------------

const sessionSecret = crypto.randomBytes(32);
const activeSessions = new Map<string, number>();

// Simple in-memory rate limiter for auth & verify-unlock endpoints
const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, maxAttempts = 12, windowMs = 15 * 60 * 1000): boolean {
  const now = Date.now();
  const bucket = rateLimitBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateLimitBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= maxAttempts;
}

function resetRateLimit(key: string) {
  rateLimitBuckets.delete(key);
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie || '';
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function createSessionToken(): string {
  const id = crypto.randomBytes(24).toString('hex');
  const sig = crypto.createHmac('sha256', sessionSecret).update(id).digest('hex');
  const token = `${id}.${sig}`;
  activeSessions.set(token, Date.now() + SESSION_TTL_MS);
  return token;
}

function isAuthenticated(req: Request): boolean {
  if (!API_TOKEN) return true;

  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const provided = authHeader.slice(7).trim();
    if (
      provided.length === API_TOKEN.length &&
      crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(API_TOKEN))
    ) {
      return true;
    }
  }

  const cookies = parseCookies(req);
  const cookieVal = cookies[SESSION_COOKIE_NAME];
  if (!cookieVal) return false;
  const exp = activeSessions.get(cookieVal);
  if (!exp || exp < Date.now()) {
    activeSessions.delete(cookieVal);
    return false;
  }
  return true;
}

function requireAdminAuth(req: Request, res: Response, next: NextFunction) {
  if (isAuthenticated(req)) {
    next();
    return;
  }
  res.status(401).json({ error: '需要管理员口令认证' });
}

// ---------------------------------------------------------------------------
// Input sanitizers
// ---------------------------------------------------------------------------

function sanitizeMemberPayload(
  input: Partial<YouthMember>,
  fallbackBranchId: string
): Partial<YouthMember> {
  const out: Partial<YouthMember> = {};
  if (input.branchId !== undefined) out.branchId = String(input.branchId).trim() || fallbackBranchId;
  if (input.name !== undefined) out.name = String(input.name).replace(/\s+/g, '').slice(0, 40);
  if (input.idCard !== undefined) {
    const cleanId = String(input.idCard).trim().toUpperCase().slice(0, 18);
    out.idCard = cleanId;
    const parsed = parseChineseIdCard(cleanId);
    if (parsed.birthDate && !input.birthDate) out.birthDate = parsed.birthDate;
    if (parsed.gender && !input.gender) out.gender = parsed.gender;
  }
  if (input.birthDate !== undefined) out.birthDate = normalizeFlexDate(String(input.birthDate));
  if (input.gender !== undefined) {
    const g = String(input.gender).trim();
    out.gender = g === '男' || g === '女' ? g : '';
  }
  if (input.phone !== undefined) out.phone = String(input.phone).replace(/\s+/g, '').slice(0, 24);
  if (input.education !== undefined) out.education = normalizeEducation(String(input.education));
  if (input.ethnicity !== undefined) out.ethnicity = String(input.ethnicity).trim().slice(0, 20) || '汉';
  if (input.everJoinedLeague !== undefined) out.everJoinedLeague = Boolean(input.everJoinedLeague);
  if (input.leagueJoinDate !== undefined) {
    out.leagueJoinDate = normalizeFlexDate(String(input.leagueJoinDate));
    if (out.leagueJoinDate) out.everJoinedLeague = true;
  }
  if (input.politicalStatus !== undefined) {
    out.politicalStatus = normalizePoliticalStatus(String(input.politicalStatus));
    if (out.politicalStatus === '共青团员') out.everJoinedLeague = true;
  }
  if (input.maritalStatus !== undefined) {
    out.maritalStatus = normalizeMaritalStatus(String(input.maritalStatus));
  }
  if (input.leagueRole !== undefined) out.leagueRole = String(input.leagueRole).trim().slice(0, 100);
  if (input.honors !== undefined) out.honors = String(input.honors).trim().slice(0, 500);
  if (input.nativePlace !== undefined) out.nativePlace = String(input.nativePlace).trim().slice(0, 60);
  if (input.hireDate !== undefined) out.hireDate = normalizeFlexDate(String(input.hireDate));
  if (input.officeExt !== undefined) out.officeExt = String(input.officeExt).trim().slice(0, 24);
  if (input.talentTitle !== undefined) out.talentTitle = String(input.talentTitle).trim().slice(0, 80);
  if (input.deptRole !== undefined) out.deptRole = String(input.deptRole).trim().slice(0, 120);
  if (input.workType !== undefined) out.workType = String(input.workType).trim().slice(0, 80);
  if (input.professionalTitle !== undefined) {
    out.professionalTitle = String(input.professionalTitle).trim().slice(0, 60);
  }
  if (input.isShanghaiHukou !== undefined) {
    out.isShanghaiHukou =
      input.isShanghaiHukou === null ? null : Boolean(input.isShanghaiHukou);
  }
  if (input.isLaborDispatch !== undefined) out.isLaborDispatch = Boolean(input.isLaborDispatch);
  if (input.notes !== undefined) out.notes = String(input.notes).trim().slice(0, 300);
  if (input.employmentStatus !== undefined) {
    const st = String(input.employmentStatus);
    if (['在岗', '借调', '调出', '离职'].includes(st)) {
      out.employmentStatus = st as YouthMember['employmentStatus'];
    }
  }
  if (input.leaveDate !== undefined) out.leaveDate = normalizeFlexDate(String(input.leaveDate));
  if (input.verificationStatus !== undefined) {
    const vs = String(input.verificationStatus);
    if (['unverified', 'pending_review', 'verified', 'needs_fix'].includes(vs)) {
      out.verificationStatus = vs as YouthMember['verificationStatus'];
    }
  }
  if (input.verificationNote !== undefined) {
    out.verificationNote = String(input.verificationNote).trim().slice(0, 200);
  }
  return out;
}

function maskName(name: string): string {
  const s = (name || '').trim();
  if (s.length <= 1) return s;
  if (s.length === 2) return `${s[0]}*`;
  return `${s[0]}${'*'.repeat(s.length - 2)}${s[s.length - 1]}`;
}

function checkVerifyCredential(member: YouthMember, credential: string): boolean {
  const c = (credential || '').trim().toUpperCase();
  if (!c) return false;
  if (c === member.name.trim().toUpperCase()) return true;
  if (member.phone && c.length >= 4 && member.phone.endsWith(c)) return true;
  if (member.idCard && c.length >= 4 && member.idCard.toUpperCase().endsWith(c)) return true;
  return false;
}

function genId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function genPublicToken(): string {
  return crypto.randomBytes(12).toString('base64url');
}

function isTokenExpired(expiresAt?: string): boolean {
  if (!expiresAt) return false;
  return getTodayIso() > expiresAt;
}

// ---------------------------------------------------------------------------
// Express App
// ---------------------------------------------------------------------------

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  // Ensure initial store is loaded
  loadStore();

  // ---- Health & Auth ----
  app.get('/api/v1/health', (_req, res) => {
    const store = loadStore();
    res.json({
      ok: true,
      revision: store.revision,
      branches: store.branches.length,
      members: store.members.length,
      pendingSubmissions: store.submissions.filter((s) => s.status === 'pending').length,
      backups: listBackupFiles().length,
      authRequired: Boolean(API_TOKEN),
      publicUrlEnv: PUBLIC_URL_ENV,
    });
  });

  app.get('/api/v1/auth/status', (req, res) => {
    res.json({
      authRequired: Boolean(API_TOKEN),
      authenticated: isAuthenticated(req),
    });
  });

  app.post('/api/v1/auth/login', (req, res) => {
    if (!API_TOKEN) {
      res.json({ ok: true });
      return;
    }
    const rlKey = `login:${req.ip || 'unknown'}`;
    if (!checkRateLimit(rlKey, 10, 15 * 60 * 1000)) {
      res.status(429).json({ error: '尝试次数过多，请 15 分钟后再试' });
      return;
    }
    const token = String(req.body?.token || '').trim();
    if (
      token.length === API_TOKEN.length &&
      crypto.timingSafeEqual(Buffer.from(token), Buffer.from(API_TOKEN))
    ) {
      resetRateLimit(rlKey);
      const session = createSessionToken();
      res.setHeader(
        'Set-Cookie',
        `${SESSION_COOKIE_NAME}=${encodeURIComponent(session)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`
      );
      res.json({ ok: true });
      return;
    }
    res.status(401).json({ error: '访问口令错误' });
  });

  app.post('/api/v1/auth/logout', (req, res) => {
    const cookies = parseCookies(req);
    const cookieVal = cookies[SESSION_COOKIE_NAME];
    if (cookieVal) activeSessions.delete(cookieVal);
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
    );
    res.json({ ok: true });
  });

  // =========================================================================
  // PUBLIC MOBILE ENDPOINTS (No Admin Auth Required!)
  // =========================================================================

  app.get('/api/public/intake/:token', (req, res) => {
    const store = loadStore();
    const link = store.intakeLinks.find((l) => l.token === req.params.token);
    if (!link) {
      res.status(404).json({ error: '该信息收集链接不存在或已被删除' });
      return;
    }
    const branch = store.branches.find((b) => b.id === link.branchId);
    const expired = isTokenExpired(link.expiresAt);
    res.json({
      id: link.id,
      title: link.title,
      description: link.description,
      branchId: link.branchId,
      branchName: branch?.name || '团支部',
      organizationName: store.settings.organizationName,
      honorSinceYear: store.settings.honorSinceYear,
      active: link.active && !expired,
      expired,
      expiresAt: link.expiresAt || null,
    });
  });

  app.post('/api/public/intake/:token/submit', async (req, res) => {
    try {
      const result = await withWriteLock(() => {
        const store = loadStore();
        const link = store.intakeLinks.find((l) => l.token === req.params.token);
        if (!link || !link.active || isTokenExpired(link.expiresAt)) {
          return { status: 400, body: { error: '该信息收集通道已关闭或已过期' } };
        }

        const sanitized = sanitizeMemberPayload(req.body || {}, link.branchId);
        sanitized.branchId = link.branchId;
        if (!sanitized.name) {
          return { status: 400, body: { error: '请填写姓名' } };
        }
        if (!sanitized.idCard) {
          return { status: 400, body: { error: '请填写 18 位身份证号码' } };
        }
        const idCheck = parseChineseIdCard(sanitized.idCard);
        if (!idCheck.valid) {
          return { status: 400, body: { error: idCheck.error || '身份证号码格式有误' } };
        }
        sanitized.birthDate = idCheck.birthDate;
        sanitized.gender = idCheck.gender;

        const existing = store.members.find(
          (m) => m.idCard && m.idCard.toUpperCase() === sanitized.idCard?.toUpperCase()
        );

        const submission: PendingSubmission = {
          id: genId('sub'),
          type: existing ? 'intake_update' : 'intake_new',
          sourceTokenId: link.id,
          sourceLabel: link.title,
          branchId: existing ? existing.branchId : link.branchId,
          targetMemberId: existing?.id,
          submitterName: sanitized.name,
          payload: sanitized,
          status: 'pending',
          submittedAt: new Date().toISOString(),
        };

        store.submissions.unshift(submission);
        link.submissionCount += 1;
        if (existing) {
          existing.verificationStatus = 'pending_review';
        }
        saveStore(store);

        return {
          status: 200,
          body: {
            ok: true,
            matchedExisting: Boolean(existing),
            submissionId: submission.id,
          },
        };
      });
      res.status(result.status).json(result.body);
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  app.get('/api/public/verify/:token', (req, res) => {
    const store = loadStore();
    const card = store.verificationTokens.find((t) => t.token === req.params.token);
    if (!card) {
      res.status(404).json({ error: '该核对卡链接不存在或已被撤销' });
      return;
    }
    const member = store.members.find((m) => m.id === card.memberId);
    if (!member) {
      res.status(404).json({ error: '对应人员档案不存在' });
      return;
    }
    const branch = store.branches.find((b) => b.id === member.branchId);
    const expired = isTokenExpired(card.expiresAt);
    const active = card.active && !expired;

    const baseInfo = {
      id: card.id,
      campaignTitle: card.campaignTitle,
      branchName: branch?.name || '团支部',
      organizationName: store.settings.organizationName,
      honorSinceYear: store.settings.honorSinceYear,
      memberNameMasked: maskName(member.name),
      requireAuth: card.requireAuth,
      active,
      expired,
      expiresAt: card.expiresAt || null,
      status: card.status,
      respondedAt: card.respondedAt || null,
    };

    if (!card.requireAuth && active) {
      const evaluated = evaluateMemberStatus(member, getTodayIso(), store.settings);
      res.json({ ...baseInfo, unlocked: true, member, evaluated });
      return;
    }
    res.json({ ...baseInfo, unlocked: false });
  });

  app.post('/api/public/verify/:token/unlock', async (req, res) => {
    const rlKey = `unlock:${req.ip || 'unknown'}:${req.params.token}`;
    if (!checkRateLimit(rlKey, 10, 15 * 60 * 1000)) {
      res.status(429).json({ error: '验证尝试次数过多，请稍后再试' });
      return;
    }
    const credential = String(req.body?.credential || '').trim();
    const result = await withWriteLock(() => {
      const store = loadStore();
      const card = store.verificationTokens.find((t) => t.token === req.params.token);
      if (!card || !card.active || isTokenExpired(card.expiresAt)) {
        return { status: 400, body: { error: '该核对卡已关闭或已过期' } };
      }
      const member = store.members.find((m) => m.id === card.memberId);
      if (!member) {
        return { status: 404, body: { error: '人员档案不存在' } };
      }
      if (card.requireAuth && !checkVerifyCredential(member, credential)) {
        return { status: 403, body: { error: '验证未通过，请输入本人姓名或手机号后 4 位' } };
      }
      resetRateLimit(rlKey);
      if (card.status === 'sent') {
        card.status = 'opened';
        card.openedAt = new Date().toISOString();
        saveStore(store);
      }
      const evaluated = evaluateMemberStatus(member, getTodayIso(), store.settings);
      return { status: 200, body: { ok: true, member, evaluated } };
    });
    res.status(result.status).json(result.body);
  });

  app.post('/api/public/verify/:token/confirm', async (req, res) => {
    const credential = String(req.body?.credential || '').trim();
    const result = await withWriteLock(() => {
      const store = loadStore();
      const card = store.verificationTokens.find((t) => t.token === req.params.token);
      if (!card || !card.active || isTokenExpired(card.expiresAt)) {
        return { status: 400, body: { error: '该核对卡已关闭或已过期' } };
      }
      const member = store.members.find((m) => m.id === card.memberId);
      if (!member) {
        return { status: 404, body: { error: '人员档案不存在' } };
      }
      if (card.requireAuth && !checkVerifyCredential(member, credential)) {
        return { status: 403, body: { error: '身份校验未通过' } };
      }
      const now = new Date().toISOString();
      card.status = 'confirmed';
      card.respondedAt = now;
      member.verificationStatus = 'verified';
      member.lastVerifiedAt = now;
      member.verificationNote = '';
      member.updatedAt = now;
      saveStore(store);
      return { status: 200, body: { ok: true, respondedAt: now } };
    });
    res.status(result.status).json(result.body);
  });

  app.post('/api/public/verify/:token/submit', async (req, res) => {
    const credential = String(req.body?.credential || '').trim();
    const changes = (req.body?.changes || {}) as Partial<YouthMember>;
    const result = await withWriteLock(() => {
      const store = loadStore();
      const card = store.verificationTokens.find((t) => t.token === req.params.token);
      if (!card || !card.active || isTokenExpired(card.expiresAt)) {
        return { status: 400, body: { error: '该核对卡已关闭或已过期' } };
      }
      const member = store.members.find((m) => m.id === card.memberId);
      if (!member) {
        return { status: 404, body: { error: '人员档案不存在' } };
      }
      if (card.requireAuth && !checkVerifyCredential(member, credential)) {
        return { status: 403, body: { error: '身份校验未通过' } };
      }

      const sanitized = sanitizeMemberPayload(changes, member.branchId);
      delete sanitized.branchId; // Member shouldn't self-move branch silently
      delete sanitized.employmentStatus;
      if (sanitized.idCard) {
        const idCheck = parseChineseIdCard(sanitized.idCard);
        if (!idCheck.valid) {
          return { status: 400, body: { error: idCheck.error || '身份证号无效' } };
        }
        sanitized.birthDate = idCheck.birthDate;
        sanitized.gender = idCheck.gender;
      }

      const now = new Date().toISOString();
      const submission: PendingSubmission = {
        id: genId('sub'),
        type: 'verify_changes',
        sourceTokenId: card.id,
        sourceLabel: card.campaignTitle,
        branchId: member.branchId,
        targetMemberId: member.id,
        submitterName: member.name,
        payload: sanitized,
        status: 'pending',
        submittedAt: now,
      };
      store.submissions.unshift(submission);
      card.status = 'submitted_changes';
      card.respondedAt = now;
      member.verificationStatus = 'pending_review';
      saveStore(store);

      return { status: 200, body: { ok: true, submissionId: submission.id } };
    });
    res.status(result.status).json(result.body);
  });

  // =========================================================================
  // ADMIN API ENDPOINTS (/api/v1/*)
  // =========================================================================

  app.get('/api/v1/events', requireAdminAuth, (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    const store = loadStore();
    res.write(`event: connected\ndata: ${JSON.stringify({ revision: store.revision })}\n\n`);
    sseClients.add(res);
    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 25000);
    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  app.get('/api/v1/bootstrap', requireAdminAuth, (_req, res) => {
    const store = loadStore();
    res.json({
      ...store,
      backups: listBackupFiles(),
      publicUrlEnv: PUBLIC_URL_ENV,
      authRequired: Boolean(API_TOKEN),
    });
  });

  app.put('/api/v1/settings', requireAdminAuth, async (req, res) => {
    const body = req.body as Partial<RuleSettings>;
    const updated = await withWriteLock(() => {
      const store = loadStore();
      store.settings = {
        ...store.settings,
        organizationName:
          body.organizationName !== undefined
            ? String(body.organizationName).trim() || store.settings.organizationName
            : store.settings.organizationName,
        youthMaxAge:
          body.youthMaxAge !== undefined
            ? Math.max(18, Math.min(45, Number(body.youthMaxAge) || 35))
            : store.settings.youthMaxAge,
        leagueMaxAge:
          body.leagueMaxAge !== undefined
            ? Math.max(18, Math.min(35, Number(body.leagueMaxAge) || 28))
            : store.settings.leagueMaxAge,
        cadreRetainsLeague:
          body.cadreRetainsLeague !== undefined
            ? Boolean(body.cadreRetainsLeague)
            : store.settings.cadreRetainsLeague,
        partyUnderMaxAgeRetainsLeague:
          body.partyUnderMaxAgeRetainsLeague !== undefined
            ? Boolean(body.partyUnderMaxAgeRetainsLeague)
            : store.settings.partyUnderMaxAgeRetainsLeague,
        honorSinceYear:
          body.honorSinceYear !== undefined
            ? Math.max(2000, Math.min(2040, Number(body.honorSinceYear) || 2024))
            : store.settings.honorSinceYear,
        defaultVerifyRequireAuth:
          body.defaultVerifyRequireAuth !== undefined
            ? Boolean(body.defaultVerifyRequireAuth)
            : store.settings.defaultVerifyRequireAuth,
        publicBaseUrl:
          body.publicBaseUrl !== undefined
            ? String(body.publicBaseUrl).trim().replace(/\/+$/, '')
            : store.settings.publicBaseUrl,
      };
      return saveStore(store);
    });
    res.json({ ok: true, settings: updated.settings, revision: updated.revision });
  });

  // ---- Branches ----
  app.post('/api/v1/branches', requireAdminAuth, async (req, res) => {
    const name = String(req.body?.name || '').trim();
    if (!name) {
      res.status(400).json({ error: '支部名称不能为空' });
      return;
    }
    const branch = await withWriteLock(() => {
      const store = loadStore();
      const item: Branch = {
        id: genId('branch'),
        name,
        shortName: String(req.body?.shortName || '').trim() || name.slice(0, 6),
        department: String(req.body?.department || '').trim() || name,
        description: String(req.body?.description || '').trim(),
        sortOrder: store.branches.length + 1,
      };
      store.branches.push(item);
      saveStore(store);
      return item;
    });
    res.json({ ok: true, branch });
  });

  app.put('/api/v1/branches/:id', requireAdminAuth, async (req, res) => {
    const result = await withWriteLock(() => {
      const store = loadStore();
      const b = store.branches.find((x) => x.id === req.params.id);
      if (!b) return null;
      if (req.body?.name !== undefined) b.name = String(req.body.name).trim() || b.name;
      if (req.body?.shortName !== undefined) b.shortName = String(req.body.shortName).trim();
      if (req.body?.department !== undefined) b.department = String(req.body.department).trim();
      if (req.body?.description !== undefined) b.description = String(req.body.description).trim();
      saveStore(store);
      return b;
    });
    if (!result) {
      res.status(404).json({ error: '支部不存在' });
      return;
    }
    res.json({ ok: true, branch: result });
  });

  app.delete('/api/v1/branches/:id', requireAdminAuth, async (req, res) => {
    const result = await withWriteLock(() => {
      const store = loadStore();
      if (store.branches.length <= 1) {
        return { status: 400, body: { error: '至少需要保留一个支部' } };
      }
      const inUse = store.members.some((m) => m.branchId === req.params.id);
      if (inUse) {
        return { status: 400, body: { error: '该支部下仍有成员，请先转移成员后再删除' } };
      }
      store.branches = store.branches.filter((b) => b.id !== req.params.id);
      saveStore(store, 'before-delete-branch');
      return { status: 200, body: { ok: true } };
    });
    res.status(result.status).json(result.body);
  });

  // ---- Members ----
  app.post('/api/v1/members', requireAdminAuth, async (req, res) => {
    const result = await withWriteLock(() => {
      const store = loadStore();
      const fallbackBranch = store.branches[0]?.id || 'branch_yjs';
      const sanitized = sanitizeMemberPayload(req.body || {}, fallbackBranch);
      if (!sanitized.name) {
        return { status: 400, body: { error: '姓名不能为空' } };
      }
      if (sanitized.idCard) {
        const dup = store.members.find(
          (m) => m.idCard && m.idCard.toUpperCase() === sanitized.idCard?.toUpperCase()
        );
        if (dup) {
          return { status: 409, body: { error: `身份证号已存在于档案「${dup.name}」中` } };
        }
      }
      const now = new Date().toISOString();
      const member: YouthMember = {
        id: genId('m'),
        branchId: sanitized.branchId || fallbackBranch,
        name: sanitized.name,
        idCard: sanitized.idCard || '',
        birthDate: sanitized.birthDate || '',
        gender: sanitized.gender || '',
        phone: sanitized.phone || '',
        education: sanitized.education || '',
        ethnicity: sanitized.ethnicity || '汉',
        everJoinedLeague: Boolean(sanitized.everJoinedLeague),
        leagueJoinDate: sanitized.leagueJoinDate || '',
        politicalStatus: sanitized.politicalStatus || '群众',
        maritalStatus: sanitized.maritalStatus || '未婚',
        leagueRole: sanitized.leagueRole || '',
        honors: sanitized.honors || '',
        nativePlace: sanitized.nativePlace || '',
        hireDate: sanitized.hireDate || '',
        officeExt: sanitized.officeExt || '',
        talentTitle: sanitized.talentTitle || '',
        deptRole: sanitized.deptRole || '',
        workType: sanitized.workType || '',
        professionalTitle: sanitized.professionalTitle || '',
        isShanghaiHukou: sanitized.isShanghaiHukou ?? null,
        isLaborDispatch: Boolean(sanitized.isLaborDispatch),
        notes: sanitized.notes || '',
        employmentStatus: sanitized.employmentStatus || '在岗',
        leaveDate: sanitized.leaveDate || '',
        verificationStatus: sanitized.verificationStatus || 'unverified',
        verificationNote: sanitized.verificationNote || '',
        createdAt: now,
        updatedAt: now,
      };
      store.members.unshift(member);
      saveStore(store);
      return { status: 200, body: { ok: true, member } };
    });
    res.status(result.status).json(result.body);
  });

  app.put('/api/v1/members/:id', requireAdminAuth, async (req, res) => {
    const result = await withWriteLock(() => {
      const store = loadStore();
      const idx = store.members.findIndex((m) => m.id === req.params.id);
      if (idx === -1) return { status: 404, body: { error: '人员不存在' } };
      const existing = store.members[idx];
      const sanitized = sanitizeMemberPayload(req.body || {}, existing.branchId);
      if (sanitized.idCard) {
        const dup = store.members.find(
          (m) =>
            m.id !== existing.id &&
            m.idCard &&
            m.idCard.toUpperCase() === sanitized.idCard?.toUpperCase()
        );
        if (dup) {
          return { status: 409, body: { error: `身份证号已存在于档案「${dup.name}」中` } };
        }
      }
      const updated: YouthMember = {
        ...existing,
        ...sanitized,
        updatedAt: new Date().toISOString(),
      };
      if (sanitized.verificationStatus === 'verified' && !updated.lastVerifiedAt) {
        updated.lastVerifiedAt = updated.updatedAt;
      }
      store.members[idx] = updated;
      saveStore(store);
      return { status: 200, body: { ok: true, member: updated } };
    });
    res.status(result.status).json(result.body);
  });

  app.post('/api/v1/members/batch', requireAdminAuth, async (req, res) => {
    const ids = Array.isArray(req.body?.ids) ? (req.body.ids as string[]) : [];
    const patch = (req.body?.patch || {}) as Partial<YouthMember>;
    if (ids.length === 0) {
      res.status(400).json({ error: '未选择人员' });
      return;
    }
    const count = await withWriteLock(() => {
      const store = loadStore();
      const idSet = new Set(ids);
      let updatedCount = 0;
      const now = new Date().toISOString();
      for (const m of store.members) {
        if (!idSet.has(m.id)) continue;
        if (patch.branchId) m.branchId = patch.branchId;
        if (patch.verificationStatus) {
          m.verificationStatus = patch.verificationStatus;
          if (patch.verificationStatus === 'verified') {
            m.lastVerifiedAt = now;
            m.verificationNote = '';
          }
        }
        if (patch.employmentStatus) m.employmentStatus = patch.employmentStatus;
        m.updatedAt = now;
        updatedCount += 1;
      }
      saveStore(store);
      return updatedCount;
    });
    res.json({ ok: true, updatedCount: count });
  });

  app.delete('/api/v1/members/:id', requireAdminAuth, async (req, res) => {
    const result = await withWriteLock(() => {
      const store = loadStore();
      const idx = store.members.findIndex((m) => m.id === req.params.id);
      if (idx === -1) return null;
      const [removed] = store.members.splice(idx, 1);
      store.trash.unshift({ member: removed, deletedAt: new Date().toISOString() });
      saveStore(store, 'before-delete-member');
      return removed;
    });
    if (!result) {
      res.status(404).json({ error: '人员不存在' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/v1/trash/:id/restore', requireAdminAuth, async (req, res) => {
    const restored = await withWriteLock(() => {
      const store = loadStore();
      const idx = store.trash.findIndex((t) => t.member.id === req.params.id);
      if (idx === -1) return null;
      const [entry] = store.trash.splice(idx, 1);
      store.members.unshift(entry.member);
      saveStore(store);
      return entry.member;
    });
    if (!restored) {
      res.status(404).json({ error: '回收站中未找到该记录' });
      return;
    }
    res.json({ ok: true, member: restored });
  });

  app.delete('/api/v1/trash/:id', requireAdminAuth, async (req, res) => {
    await withWriteLock(() => {
      const store = loadStore();
      store.trash = store.trash.filter((t) => t.member.id !== req.params.id);
      saveStore(store);
    });
    res.json({ ok: true });
  });

  // ---- Intake Links ----
  app.post('/api/v1/intake-links', requireAdminAuth, async (req, res) => {
    const item = await withWriteLock(() => {
      const store = loadStore();
      const branchId = String(req.body?.branchId || store.branches[0]?.id || '');
      const branch = store.branches.find((b) => b.id === branchId);
      const link: IntakeLink = {
        id: genId('intake'),
        token: genPublicToken(),
        title:
          String(req.body?.title || '').trim() ||
          `${branch?.name || '团支部'}青年信息收集表`,
        branchId,
        description:
          String(req.body?.description || '').trim() ||
          '请如实填写个人基础信息，提交后由团支部书记审核入库。政治面貌请按当前实际填写，已婚以外默认计为单身。',
        active: true,
        expiresAt: req.body?.expiresAt ? normalizeFlexDate(String(req.body.expiresAt)) : '',
        submissionCount: 0,
        createdAt: new Date().toISOString(),
      };
      store.intakeLinks.unshift(link);
      saveStore(store);
      return link;
    });
    res.json({ ok: true, link: item });
  });

  app.put('/api/v1/intake-links/:id', requireAdminAuth, async (req, res) => {
    const updated = await withWriteLock(() => {
      const store = loadStore();
      const link = store.intakeLinks.find((l) => l.id === req.params.id);
      if (!link) return null;
      if (req.body?.title !== undefined) link.title = String(req.body.title).trim() || link.title;
      if (req.body?.description !== undefined) link.description = String(req.body.description).trim();
      if (req.body?.active !== undefined) link.active = Boolean(req.body.active);
      if (req.body?.expiresAt !== undefined) {
        link.expiresAt = normalizeFlexDate(String(req.body.expiresAt));
      }
      saveStore(store);
      return link;
    });
    if (!updated) {
      res.status(404).json({ error: '收集链接不存在' });
      return;
    }
    res.json({ ok: true, link: updated });
  });

  app.delete('/api/v1/intake-links/:id', requireAdminAuth, async (req, res) => {
    await withWriteLock(() => {
      const store = loadStore();
      store.intakeLinks = store.intakeLinks.filter((l) => l.id !== req.params.id);
      saveStore(store);
    });
    res.json({ ok: true });
  });

  // ---- Verification Card Tokens ----
  app.post('/api/v1/verification-tokens/batch', requireAdminAuth, async (req, res) => {
    const memberIds = Array.isArray(req.body?.memberIds) ? (req.body.memberIds as string[]) : [];
    const campaignTitle =
      String(req.body?.campaignTitle || '').trim() ||
      `${new Date().getFullYear()}年度支部青年信息核对`;
    const expiresAt = req.body?.expiresAt ? normalizeFlexDate(String(req.body.expiresAt)) : '';
    const replaceExisting = Boolean(req.body?.replaceExisting);

    if (memberIds.length === 0) {
      res.status(400).json({ error: '请选择至少一名成员' });
      return;
    }

    const created = await withWriteLock(() => {
      const store = loadStore();
      const requireAuth =
        req.body?.requireAuth !== undefined
          ? Boolean(req.body.requireAuth)
          : store.settings.defaultVerifyRequireAuth;

      const out: VerificationCardToken[] = [];
      for (const memberId of memberIds) {
        const member = store.members.find((m) => m.id === memberId);
        if (!member) continue;
        const existing = store.verificationTokens.find(
          (t) => t.memberId === memberId && t.active && !isTokenExpired(t.expiresAt)
        );
        if (existing && !replaceExisting) {
          out.push(existing);
          continue;
        }
        if (existing && replaceExisting) {
          existing.active = false;
        }
        const tokenObj: VerificationCardToken = {
          id: genId('vtok'),
          token: genPublicToken(),
          memberId: member.id,
          branchId: member.branchId,
          campaignTitle,
          requireAuth,
          active: true,
          expiresAt,
          status: 'sent',
          createdAt: new Date().toISOString(),
        };
        store.verificationTokens.unshift(tokenObj);
        out.push(tokenObj);
      }
      saveStore(store);
      return out;
    });

    res.json({ ok: true, tokens: created });
  });

  app.put('/api/v1/verification-tokens/:id', requireAdminAuth, async (req, res) => {
    const updated = await withWriteLock(() => {
      const store = loadStore();
      const tok = store.verificationTokens.find((t) => t.id === req.params.id);
      if (!tok) return null;
      if (req.body?.active !== undefined) tok.active = Boolean(req.body.active);
      if (req.body?.requireAuth !== undefined) tok.requireAuth = Boolean(req.body.requireAuth);
      saveStore(store);
      return tok;
    });
    if (!updated) {
      res.status(404).json({ error: '核对卡令牌不存在' });
      return;
    }
    res.json({ ok: true, token: updated });
  });

  app.delete('/api/v1/verification-tokens/:id', requireAdminAuth, async (req, res) => {
    await withWriteLock(() => {
      const store = loadStore();
      store.verificationTokens = store.verificationTokens.filter((t) => t.id !== req.params.id);
      saveStore(store);
    });
    res.json({ ok: true });
  });

  // ---- Submissions Review ----
  app.post('/api/v1/submissions/:id/approve', requireAdminAuth, async (req, res) => {
    const result = await withWriteLock(() => {
      const store = loadStore();
      const sub = store.submissions.find((s) => s.id === req.params.id);
      if (!sub) return { status: 404, body: { error: '提交记录不存在' } };
      if (sub.status !== 'pending') {
        return { status: 400, body: { error: '该记录已处理' } };
      }

      const now = new Date().toISOString();
      let targetMember: YouthMember | undefined;
      if (sub.targetMemberId) {
        targetMember = store.members.find((m) => m.id === sub.targetMemberId);
      }
      if (!targetMember && sub.payload.idCard) {
        targetMember = store.members.find(
          (m) => m.idCard && m.idCard.toUpperCase() === sub.payload.idCard?.toUpperCase()
        );
      }

      if (targetMember) {
        Object.assign(targetMember, sub.payload, {
          verificationStatus: 'verified',
          verificationNote: '',
          lastVerifiedAt: now,
          updatedAt: now,
        });
      } else {
        const newMember: YouthMember = {
          id: genId('m'),
          branchId: sub.branchId || store.branches[0]?.id || 'branch_yjs',
          name: sub.payload.name || sub.submitterName,
          idCard: sub.payload.idCard || '',
          birthDate: sub.payload.birthDate || '',
          gender: sub.payload.gender || '',
          phone: sub.payload.phone || '',
          education: sub.payload.education || '',
          ethnicity: sub.payload.ethnicity || '汉',
          everJoinedLeague: Boolean(
            sub.payload.everJoinedLeague ||
              sub.payload.leagueJoinDate ||
              sub.payload.politicalStatus === '共青团员'
          ),
          leagueJoinDate: sub.payload.leagueJoinDate || '',
          politicalStatus: sub.payload.politicalStatus || '群众',
          maritalStatus: sub.payload.maritalStatus || '未婚',
          leagueRole: sub.payload.leagueRole || '',
          honors: sub.payload.honors || '',
          nativePlace: sub.payload.nativePlace || '',
          hireDate: sub.payload.hireDate || '',
          officeExt: sub.payload.officeExt || '',
          talentTitle: sub.payload.talentTitle || '',
          deptRole: sub.payload.deptRole || '',
          workType: sub.payload.workType || '',
          professionalTitle: sub.payload.professionalTitle || '',
          isShanghaiHukou: sub.payload.isShanghaiHukou ?? null,
          isLaborDispatch: Boolean(sub.payload.isLaborDispatch),
          notes: sub.payload.notes || '',
          employmentStatus: '在岗',
          verificationStatus: 'verified',
          lastVerifiedAt: now,
          createdAt: now,
          updatedAt: now,
        };
        store.members.unshift(newMember);
        sub.targetMemberId = newMember.id;
      }

      sub.status = 'approved';
      sub.reviewedAt = now;
      saveStore(store);
      return { status: 200, body: { ok: true } };
    });
    res.status(result.status).json(result.body);
  });

  app.post('/api/v1/submissions/:id/reject', requireAdminAuth, async (req, res) => {
    const note = String(req.body?.note || '').trim();
    const result = await withWriteLock(() => {
      const store = loadStore();
      const sub = store.submissions.find((s) => s.id === req.params.id);
      if (!sub) return null;
      sub.status = 'rejected';
      sub.reviewerNote = note;
      sub.reviewedAt = new Date().toISOString();
      if (sub.targetMemberId) {
        const m = store.members.find((x) => x.id === sub.targetMemberId);
        if (m && m.verificationStatus === 'pending_review') {
          m.verificationStatus = 'unverified';
        }
      }
      saveStore(store);
      return sub;
    });
    if (!result) {
      res.status(404).json({ error: '提交记录不存在' });
      return;
    }
    res.json({ ok: true });
  });

  app.delete('/api/v1/submissions/:id', requireAdminAuth, async (req, res) => {
    await withWriteLock(() => {
      const store = loadStore();
      store.submissions = store.submissions.filter((s) => s.id !== req.params.id);
      saveStore(store);
    });
    res.json({ ok: true });
  });

  // ---- Excel Export & Import ----
  app.get('/api/v1/export/xlsx', requireAdminAuth, async (req, res) => {
    try {
      const store = loadStore();
      const asOf = String(req.query.asOf || getTodayIso());
      const branchId = String(req.query.branchId || 'all');
      const includeOverAge = req.query.includeOverAge === '1';

      const buffer = await buildRosterExcelBuffer({
        branches: store.branches,
        members: store.members,
        settings: store.settings,
        asOfDate: asOf,
        branchId,
        includeOverAge,
      });

      const branchLabel =
        branchId === 'all'
          ? '全部支部'
          : store.branches.find((b) => b.id === branchId)?.shortName || '支部';
      const filename = encodeURIComponent(
        `${branchLabel}-团员青年通讯录-${asOf}.xlsx`
      );
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${filename}`);
      res.send(buffer);
    } catch (err) {
      res.status(500).json({ error: `导出 Excel 失败: ${String(err)}` });
    }
  });

  app.post('/api/v1/import/xlsx/preview', requireAdminAuth, async (req, res) => {
    try {
      const base64 = String(req.body?.fileBase64 || '');
      const branchId = String(req.body?.branchId || '');
      if (!base64) {
        res.status(400).json({ error: '缺少 Excel 文件内容' });
        return;
      }
      const store = loadStore();
      const fallbackBranch = branchId || store.branches[0]?.id || 'branch_yjs';
      const buffer = Buffer.from(base64, 'base64');
      const rows = await parseRosterExcelBuffer(buffer, fallbackBranch, store.members, store.branches);
      res.json({ ok: true, rows });
    } catch (err) {
      res.status(400).json({ error: `解析 Excel 失败，请确认为 .xlsx 格式：${String(err)}` });
    }
  });

  app.post('/api/v1/import/xlsx/commit', requireAdminAuth, async (req, res) => {
    const items = Array.isArray(req.body?.items)
      ? (req.body.items as {
          action: 'create' | 'update' | 'skip';
          matchedMemberId?: string;
          data: Partial<YouthMember>;
        }[])
      : [];

    if (items.length === 0) {
      res.status(400).json({ error: '没有可导入的数据' });
      return;
    }

    const summary = await withWriteLock(() => {
      const store = loadStore();
      const fallbackBranch = store.branches[0]?.id || 'branch_yjs';
      let created = 0;
      let updated = 0;
      const now = new Date().toISOString();

      for (const item of items) {
        if (item.action === 'skip') continue;
        const sanitized = sanitizeMemberPayload(item.data, fallbackBranch);
        if (!sanitized.name) continue;

        if (item.action === 'update' && item.matchedMemberId) {
          const existing = store.members.find((m) => m.id === item.matchedMemberId);
          if (existing) {
            // Only overwrite non-empty incoming fields so we don't wipe existing data with blanks
            for (const [k, v] of Object.entries(sanitized)) {
              if (v !== '' && v !== null && v !== undefined) {
                (existing as unknown as Record<string, unknown>)[k] = v;
              }
            }
            existing.updatedAt = now;
            updated += 1;
            continue;
          }
        }

        const newMember: YouthMember = {
          id: genId('m'),
          branchId: sanitized.branchId || fallbackBranch,
          name: sanitized.name,
          idCard: sanitized.idCard || '',
          birthDate: sanitized.birthDate || '',
          gender: sanitized.gender || '',
          phone: sanitized.phone || '',
          education: sanitized.education || '',
          ethnicity: sanitized.ethnicity || '汉',
          everJoinedLeague: Boolean(sanitized.everJoinedLeague),
          leagueJoinDate: sanitized.leagueJoinDate || '',
          politicalStatus: sanitized.politicalStatus || '群众',
          maritalStatus: sanitized.maritalStatus || '未婚',
          leagueRole: sanitized.leagueRole || '',
          honors: sanitized.honors || '',
          nativePlace: sanitized.nativePlace || '',
          hireDate: sanitized.hireDate || '',
          officeExt: sanitized.officeExt || '',
          talentTitle: sanitized.talentTitle || '',
          deptRole: sanitized.deptRole || '',
          workType: sanitized.workType || '',
          professionalTitle: sanitized.professionalTitle || '',
          isShanghaiHukou: sanitized.isShanghaiHukou ?? null,
          isLaborDispatch: Boolean(sanitized.isLaborDispatch),
          notes: sanitized.notes || '',
          employmentStatus: '在岗',
          verificationStatus: 'unverified',
          createdAt: now,
          updatedAt: now,
        };
        store.members.unshift(newMember);
        created += 1;
      }

      saveStore(store, 'before-xlsx-import');
      return { created, updated };
    });

    res.json({ ok: true, ...summary });
  });

  // ---- Backups & JSON Snapshot ----
  app.post('/api/v1/backups/create', requireAdminAuth, async (_req, res) => {
    const filename = await withWriteLock(() => createBackupSnapshot('manual'));
    res.json({ ok: true, filename, backups: listBackupFiles() });
  });

  app.post('/api/v1/backups/:filename/restore', requireAdminAuth, async (req, res) => {
    const safeName = path.basename(req.params.filename);
    const fullPath = path.join(BACKUP_DIR, safeName);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: '备份文件不存在' });
      return;
    }
    await withWriteLock(() => {
      createBackupSnapshot('before-restore');
      const raw = fs.readFileSync(fullPath, 'utf8');
      const parsed = JSON.parse(raw) as RosterStoreFile;
      saveStore(parsed);
    });
    res.json({ ok: true });
  });

  app.get('/api/v1/export/json', requireAdminAuth, (_req, res) => {
    const store = loadStore();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="youthhelper-backup-${getTodayIso()}.json"`
    );
    res.send(JSON.stringify(store, null, 2));
  });

  app.post('/api/v1/import/json', requireAdminAuth, async (req, res) => {
    const incoming = req.body as Partial<RosterStoreFile>;
    if (!incoming || !Array.isArray(incoming.members) || !Array.isArray(incoming.branches)) {
      res.status(400).json({ error: '无效的青册 JSON 快照格式' });
      return;
    }
    await withWriteLock(() => {
      const nextStore: RosterStoreFile = {
        schemaVersion: '1.0.0',
        revision: (loadStore().revision || 1) + 1,
        settings: { ...DEFAULT_RULE_SETTINGS, ...(incoming.settings || {}) },
        branches: incoming.branches || [],
        members: incoming.members || [],
        intakeLinks: incoming.intakeLinks || [],
        verificationTokens: incoming.verificationTokens || [],
        submissions: incoming.submissions || [],
        trash: incoming.trash || [],
      };
      saveStore(nextStore, 'before-json-import');
    });
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // Frontend serving (Vite dev middleware in dev, static dist in production)
  // ---------------------------------------------------------------------------
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, HOST, () => {
    console.log(`[youthhelper] 青册服务已启动: http://${HOST}:${PORT}`);
    console.log(`[youthhelper] 数据目录: ${DATA_DIR}`);
  });

  const gracefulShutdown = () => {
    server.close(() => {
      void writeQueue.finally(() => process.exit(0));
    });
  };
  process.on('SIGTERM', gracefulShutdown);
  process.on('SIGINT', gracefulShutdown);
}

void startServer();
