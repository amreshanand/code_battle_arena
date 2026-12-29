import {
  adminBulkTestCasesSchema,
  adminBulkUserActionSchema,
  adminCloneProblemSchema,
  adminCreateProblemSchema,
  adminCreateTestCaseSchema,
  adminDryRunSchema,
  adminForceDrawSchema,
  adminIdParamSchema,
  adminUpdateProblemSchema,
  adminUpdateTestCaseSchema,
  adminUpdateUserRoleSchema,
  adminUpdateUserSuspensionSchema,
  adminUserSessionParamSchema,
} from '@code-battle-arena/shared';
import { Router } from 'express';
import { requireAdmin, requireAuth } from '../../middleware/auth.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import {
  bulkImportTestCasesHandler,
  bulkUserActionHandler,
  cancelMatchHandler,
  cleanupTokensHandler,
  cloneProblemHandler,
  createProblemHandler,
  createTestCaseHandler,
  deleteProblemHandler,
  deleteTestCaseHandler,
  dryRunProblemHandler,
  forceDrawMatchHandler,
  getAnalyticsHandler,
  getMatchDetailHandler,
  getOverviewHandler,
  getProblemHandler,
  getSubmissionHandler,
  getUserDetailHandler,
  listAuditLogsHandler,
  listMatchesHandler,
  listProblemsHandler,
  listSubmissionsHandler,
  listUserSessionsHandler,
  listUsersHandler,
  reconcileMatchesHandler,
  rejudgeSubmissionHandler,
  revokeSingleUserSessionHandler,
  revokeUserSessionsHandler,
  sendUserPasswordResetHandler,
  updateProblemHandler,
  updateTestCaseHandler,
  updateUserRoleHandler,
  updateUserSuspensionHandler,
  verifyUserEmailHandler,
} from './admin.controller.js';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireAdmin);

adminRouter.get('/overview', getOverviewHandler);
adminRouter.get('/analytics', getAnalyticsHandler);

adminRouter.get('/users', listUsersHandler);
adminRouter.post(
  '/users/bulk-action',
  validateBody(adminBulkUserActionSchema),
  bulkUserActionHandler,
);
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
adminRouter.get(
  '/users/:id/sessions',
  validateParams(adminIdParamSchema),
  listUserSessionsHandler,
);
adminRouter.delete(
  '/users/:id/sessions/:sessionId',
  validateParams(adminUserSessionParamSchema),
  revokeSingleUserSessionHandler,
);
adminRouter.post(
  '/users/:id/send-password-reset',
  validateParams(adminIdParamSchema),
  sendUserPasswordResetHandler,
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
adminRouter.post(
  '/problems/:id/clone',
  validateParams(adminIdParamSchema),
  validateBody(adminCloneProblemSchema),
  cloneProblemHandler,
);
adminRouter.post(
  '/problems/:id/test-cases/bulk',
  validateParams(adminIdParamSchema),
  validateBody(adminBulkTestCasesSchema),
  bulkImportTestCasesHandler,
);
adminRouter.post(
  '/problems/:id/dry-run',
  validateParams(adminIdParamSchema),
  validateBody(adminDryRunSchema),
  dryRunProblemHandler,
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
adminRouter.post(
  '/matches/:id/force-draw',
  validateParams(adminIdParamSchema),
  validateBody(adminForceDrawSchema),
  forceDrawMatchHandler,
);

adminRouter.get('/submissions', listSubmissionsHandler);
adminRouter.get(
  '/submissions/:id',
  validateParams(adminIdParamSchema),
  getSubmissionHandler,
);
adminRouter.post(
  '/submissions/:id/rejudge',
  validateParams(adminIdParamSchema),
  rejudgeSubmissionHandler,
);

adminRouter.post('/maintenance/cleanup-tokens', cleanupTokensHandler);
adminRouter.post('/maintenance/reconcile-matches', reconcileMatchesHandler);

adminRouter.get('/audit-logs', listAuditLogsHandler);
