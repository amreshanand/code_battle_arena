import {
  adminCreateProblemSchema,
  adminCreateTestCaseSchema,
  adminIdParamSchema,
  adminUpdateProblemSchema,
  adminUpdateTestCaseSchema,
  adminUpdateUserRoleSchema,
  adminUpdateUserSuspensionSchema,
} from '@code-battle-arena/shared';
import { Router } from 'express';
import { requireAdmin, requireAuth } from '../../middleware/auth.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import {
  cancelMatchHandler,
  cleanupTokensHandler,
  createProblemHandler,
  createTestCaseHandler,
  deleteProblemHandler,
  deleteTestCaseHandler,
  getMatchDetailHandler,
  getOverviewHandler,
  getProblemHandler,
  getSubmissionHandler,
  getUserDetailHandler,
  listAuditLogsHandler,
  listMatchesHandler,
  listProblemsHandler,
  listSubmissionsHandler,
  listUsersHandler,
  revokeUserSessionsHandler,
  updateProblemHandler,
  updateTestCaseHandler,
  updateUserRoleHandler,
  updateUserSuspensionHandler,
  verifyUserEmailHandler,
} from './admin.controller.js';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireAdmin);

adminRouter.get('/overview', getOverviewHandler);

adminRouter.get('/users', listUsersHandler);
adminRouter.get(
  '/users/:id',
  validateParams(adminIdParamSchema),
  getUserDetailHandler,
);
adminRouter.post(
  '/users/:id/revoke-sessions',
  validateParams(adminIdParamSchema),
  revokeUserSessionsHandler,
);
adminRouter.post(
  '/users/:id/verify-email',
  validateParams(adminIdParamSchema),
  verifyUserEmailHandler,
);
adminRouter.patch(
  '/users/:id/role',
  validateParams(adminIdParamSchema),
  validateBody(adminUpdateUserRoleSchema),
  updateUserRoleHandler,
);
adminRouter.patch(
  '/users/:id/suspension',
  validateParams(adminIdParamSchema),
  validateBody(adminUpdateUserSuspensionSchema),
  updateUserSuspensionHandler,
);

adminRouter.get('/problems', listProblemsHandler);
adminRouter.get(
  '/problems/:id',
  validateParams(adminIdParamSchema),
  getProblemHandler,
);
adminRouter.post(
  '/problems',
  validateBody(adminCreateProblemSchema),
  createProblemHandler,
);
adminRouter.patch(
  '/problems/:id',
  validateParams(adminIdParamSchema),
  validateBody(adminUpdateProblemSchema),
  updateProblemHandler,
);
adminRouter.delete(
  '/problems/:id',
  validateParams(adminIdParamSchema),
  deleteProblemHandler,
);

adminRouter.post(
  '/problems/:id/test-cases',
  validateParams(adminIdParamSchema),
  validateBody(adminCreateTestCaseSchema),
  createTestCaseHandler,
);
adminRouter.patch(
  '/test-cases/:id',
  validateParams(adminIdParamSchema),
  validateBody(adminUpdateTestCaseSchema),
  updateTestCaseHandler,
);
adminRouter.delete(
  '/test-cases/:id',
  validateParams(adminIdParamSchema),
  deleteTestCaseHandler,
);

adminRouter.get('/matches', listMatchesHandler);
adminRouter.get(
  '/matches/:id',
  validateParams(adminIdParamSchema),
  getMatchDetailHandler,
);
adminRouter.post(
  '/matches/:id/cancel',
  validateParams(adminIdParamSchema),
  cancelMatchHandler,
);

adminRouter.get('/submissions', listSubmissionsHandler);
adminRouter.get(
  '/submissions/:id',
  validateParams(adminIdParamSchema),
  getSubmissionHandler,
);

adminRouter.post('/maintenance/cleanup-tokens', cleanupTokensHandler);

adminRouter.get('/audit-logs', listAuditLogsHandler);
