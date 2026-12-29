import {
  adminAuditLogsQuerySchema,
  adminMatchesQuerySchema,
  adminSubmissionsQuerySchema,
  adminUsersQuerySchema,
  type AdminBulkTestCasesInput,
  type AdminBulkUserActionInput,
  type AdminCloneProblemInput,
  type AdminCreateProblemInput,
  type AdminCreateTestCaseInput,
  type AdminDryRunInput,
  type AdminForceDrawInput,
  type AdminUpdateProblemInput,
  type AdminUpdateTestCaseInput,
  type UserRole,
} from '@code-battle-arena/shared';
import type { Request, RequestHandler } from 'express';
import { AppError } from '../../utils/errors.js';
import {
  adminVerifyUserEmail,
  bulkImportAdminTestCases,
  bulkUserActionAdmin,
  cleanupExpiredTokens,
  cloneAdminProblem,
  createAdminProblem,
  createAdminTestCase,
  deleteAdminProblem,
  deleteAdminTestCase,
  dryRunAdminProblem,
  forceCancelAdminMatch,
  forceDrawAdminMatch,
  getAdminAnalytics,
  getAdminMatchDetail,
  getAdminOverview,
  getAdminProblemById,
  getAdminSubmissionById,
  getAdminUserDetail,
  listAdminAuditLogs,
  listAdminMatches,
  listAdminProblems,
  listAdminSubmissions,
  listAdminUserSessions,
  listAdminUsers,
  reconcileOverdueMatchesAdmin,
  rejudgeAdminSubmission,
  revokeAdminUserSessions,
  revokeSingleAdminUserSession,
  sendAdminUserPasswordReset,
  updateAdminProblem,
  updateAdminTestCase,
  updateAdminUserRole,
  updateAdminUserSuspension,
} from './admin.service.js';

function getAdminId(req: Request): string {
  if (!req.user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  return req.user.id;
}

function getParam(req: Request, name: string): string {
  const val = req.params[name];
  if (typeof val !== 'string' || val.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', `Missing parameter: ${name}`);
  }
  return val;
}

function parseQuery<T>(schema: { safeParse: (input: unknown) => { success: true; data: T } | { success: false; error: { issues: Array<{ path: PropertyKey[]; message: string }> } } }, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Invalid query parameters',
      parsed.error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      })),
    );
  }
  return parsed.data;
}

export const getOverviewHandler: RequestHandler = async (_req, res, next) => {
  try {
    const overview = await getAdminOverview();
    res.status(200).json({ ok: true, data: { overview } });
  } catch (err) {
    next(err);
  }
};

export const listUsersHandler: RequestHandler = async (req, res, next) => {
  try {
    const query = parseQuery(adminUsersQuerySchema, req.query);
    const data = await listAdminUsers(query);
    res.status(200).json({ ok: true, data });
  } catch (err) {
    next(err);
  }
};

export const updateUserRoleHandler: RequestHandler = async (req, res, next) => {
  try {
    const adminId = getAdminId(req);
    const targetId = getParam(req, 'id');
    const { role } = req.body as { role: UserRole };
    const user = await updateAdminUserRole(adminId, targetId, role);
    res.status(200).json({ ok: true, data: { user } });
  } catch (err) {
    next(err);
  }
};

export const updateUserSuspensionHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const adminId = getAdminId(req);
    const targetId = getParam(req, 'id');
    const { isSuspended, reason } = req.body as {
      isSuspended: boolean;
      reason?: string;
    };
    const user = await updateAdminUserSuspension(
      adminId,
      targetId,
      isSuspended,
      reason,
    );
    res.status(200).json({ ok: true, data: { user } });
  } catch (err) {
    next(err);
  }
};

export const listProblemsHandler: RequestHandler = async (_req, res, next) => {
  try {
    const problems = await listAdminProblems();
    res.status(200).json({ ok: true, data: { problems } });
  } catch (err) {
    next(err);
  }
};

export const getProblemHandler: RequestHandler = async (req, res, next) => {
  try {
    const problem = await getAdminProblemById(getParam(req, 'id'));
    res.status(200).json({ ok: true, data: { problem } });
  } catch (err) {
    next(err);
  }
};

export const createProblemHandler: RequestHandler = async (req, res, next) => {
  try {
    const adminId = getAdminId(req);
    const problem = await createAdminProblem(
      adminId,
      req.body as AdminCreateProblemInput,
    );
    res.status(201).json({ ok: true, data: { problem } });
  } catch (err) {
    next(err);
  }
};

export const updateProblemHandler: RequestHandler = async (req, res, next) => {
  try {
    const adminId = getAdminId(req);
    const problem = await updateAdminProblem(
      adminId,
      getParam(req, 'id'),
      req.body as AdminUpdateProblemInput,
    );
    res.status(200).json({ ok: true, data: { problem } });
  } catch (err) {
    next(err);
  }
};

export const deleteProblemHandler: RequestHandler = async (req, res, next) => {
  try {
    const adminId = getAdminId(req);
    await deleteAdminProblem(adminId, getParam(req, 'id'));
    res.status(200).json({ ok: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
};

export const createTestCaseHandler: RequestHandler = async (req, res, next) => {
  try {
    const adminId = getAdminId(req);
    const testCase = await createAdminTestCase(
      adminId,
      getParam(req, 'id'),
      req.body as AdminCreateTestCaseInput,
    );
    res.status(201).json({ ok: true, data: { testCase } });
  } catch (err) {
    next(err);
  }
};

export const updateTestCaseHandler: RequestHandler = async (req, res, next) => {
  try {
    const adminId = getAdminId(req);
    const testCase = await updateAdminTestCase(
      adminId,
      getParam(req, 'id'),
      req.body as AdminUpdateTestCaseInput,
    );
    res.status(200).json({ ok: true, data: { testCase } });
  } catch (err) {
    next(err);
  }
};

export const deleteTestCaseHandler: RequestHandler = async (req, res, next) => {
  try {
    const adminId = getAdminId(req);
    await deleteAdminTestCase(adminId, getParam(req, 'id'));
    res.status(200).json({ ok: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
};

export const listMatchesHandler: RequestHandler = async (req, res, next) => {
  try {
    const query = parseQuery(adminMatchesQuerySchema, req.query);
    const data = await listAdminMatches(query);
    res.status(200).json({ ok: true, data });
  } catch (err) {
    next(err);
  }
};

export const getMatchDetailHandler: RequestHandler = async (req, res, next) => {
  try {
    const match = await getAdminMatchDetail(getParam(req, 'id'));
    res.status(200).json({ ok: true, data: { match } });
  } catch (err) {
    next(err);
  }
};

export const cancelMatchHandler: RequestHandler = async (req, res, next) => {
  try {
    const adminId = getAdminId(req);
    const match = await forceCancelAdminMatch(adminId, getParam(req, 'id'));
    res.status(200).json({ ok: true, data: { match } });
  } catch (err) {
    next(err);
  }
};

export const listAuditLogsHandler: RequestHandler = async (req, res, next) => {
  try {
    const query = parseQuery(adminAuditLogsQuerySchema, req.query);
    const data = await listAdminAuditLogs(query);
    res.status(200).json({ ok: true, data });
  } catch (err) {
    next(err);
  }
};

export const getUserDetailHandler: RequestHandler = async (req, res, next) => {
  try {
    const user = await getAdminUserDetail(getParam(req, 'id'));
    res.status(200).json({ ok: true, data: { user } });
  } catch (err) {
    next(err);
  }
};

export const revokeUserSessionsHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const adminId = getAdminId(req);
    const targetId = getParam(req, 'id');
    const result = await revokeAdminUserSessions(adminId, targetId);
    res.status(200).json({ ok: true, data: result });
  } catch (err) {
    next(err);
  }
};

export const verifyUserEmailHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const adminId = getAdminId(req);
    const targetId = getParam(req, 'id');
    const user = await adminVerifyUserEmail(adminId, targetId);
    res.status(200).json({ ok: true, data: { user } });
  } catch (err) {
    next(err);
  }
};

export const listSubmissionsHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const query = parseQuery(adminSubmissionsQuerySchema, req.query);
    const data = await listAdminSubmissions(query);
    res.status(200).json({ ok: true, data });
  } catch (err) {
    next(err);
  }
};

export const getSubmissionHandler: RequestHandler = async (req, res, next) => {
  try {
    const adminId = getAdminId(req);
    const submission = await getAdminSubmissionById(
      adminId,
      getParam(req, 'id'),
    );
    res.status(200).json({ ok: true, data: { submission } });
  } catch (err) {
    next(err);
  }
};

export const cleanupTokensHandler: RequestHandler = async (req, res, next) => {
  try {
    const adminId = getAdminId(req);
    const result = await cleanupExpiredTokens(adminId);
    res.status(200).json({ ok: true, data: { result } });
  } catch (err) {
    next(err);
  }
};

export const getAnalyticsHandler: RequestHandler = async (_req, res, next) => {
  try {
    const analytics = await getAdminAnalytics();
    res.status(200).json({ ok: true, data: { analytics } });
  } catch (err) {
    next(err);
  }
};

export const cloneProblemHandler: RequestHandler = async (req, res, next) => {
  try {
    const adminId = getAdminId(req);
    const problem = await cloneAdminProblem(
      adminId,
      getParam(req, 'id'),
      (req.body ?? {}) as AdminCloneProblemInput,
    );
    res.status(201).json({ ok: true, data: { problem } });
  } catch (err) {
    next(err);
  }
};

export const bulkImportTestCasesHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const adminId = getAdminId(req);
    const result = await bulkImportAdminTestCases(
      adminId,
      getParam(req, 'id'),
      req.body as AdminBulkTestCasesInput,
    );
    res.status(200).json({ ok: true, data: result });
  } catch (err) {
    next(err);
  }
};

export const dryRunProblemHandler: RequestHandler = async (req, res, next) => {
  try {
    const adminId = getAdminId(req);
    const result = await dryRunAdminProblem(
      adminId,
      getParam(req, 'id'),
      req.body as AdminDryRunInput,
    );
    res.status(200).json({ ok: true, data: { result } });
  } catch (err) {
    next(err);
  }
};

export const listUserSessionsHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const sessions = await listAdminUserSessions(getParam(req, 'id'));
    res.status(200).json({ ok: true, data: { sessions } });
  } catch (err) {
    next(err);
  }
};

export const revokeSingleUserSessionHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const adminId = getAdminId(req);
    const result = await revokeSingleAdminUserSession(
      adminId,
      getParam(req, 'id'),
      getParam(req, 'sessionId'),
    );
    res.status(200).json({ ok: true, data: result });
  } catch (err) {
    next(err);
  }
};

export const sendUserPasswordResetHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const adminId = getAdminId(req);
    const result = await sendAdminUserPasswordReset(
      adminId,
      getParam(req, 'id'),
      req.ip,
    );
    res.status(200).json({ ok: true, data: result });
  } catch (err) {
    next(err);
  }
};

export const reconcileMatchesHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const adminId = getAdminId(req);
    const result = await reconcileOverdueMatchesAdmin(adminId);
    res.status(200).json({ ok: true, data: { result } });
  } catch (err) {
    next(err);
  }
};

export const bulkUserActionHandler: RequestHandler = async (req, res, next) => {
  try {
    const adminId = getAdminId(req);
    const result = await bulkUserActionAdmin(
      adminId,
      req.body as AdminBulkUserActionInput,
    );
    res.status(200).json({ ok: true, data: result });
  } catch (err) {
    next(err);
  }
};

export const forceDrawMatchHandler: RequestHandler = async (req, res, next) => {
  try {
    const adminId = getAdminId(req);
    const { reason } = (req.body ?? {}) as AdminForceDrawInput;
    const match = await forceDrawAdminMatch(
      adminId,
      getParam(req, 'id'),
      reason,
    );
    res.status(200).json({ ok: true, data: { match } });
  } catch (err) {
    next(err);
  }
};

export const rejudgeSubmissionHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const adminId = getAdminId(req);
    const result = await rejudgeAdminSubmission(adminId, getParam(req, 'id'));
    res.status(200).json({ ok: true, data: result });
  } catch (err) {
    next(err);
  }
};
