import {
  listMatchHistoryQuerySchema,
  type ApiResponse,
  type CustomRunResponse,
  type JoinByCodeInput,
  type JoinByIdInput,
  type MatchHistoryResponse,
  type MatchResultsResponse,
  type MatchSubmissionsResponse,
  type ReadyToggleInput,
  type RoomPreviewResponse,
  type RoomResponse,
  type RunCodeInput,
  type RunCodeResponse,
  type RunCustomInput,
  type SubmissionCodeResponse,
  type SubmitCodeInput,
  type SubmitCodeResponse,
} from '@code-battle-arena/shared';
import type { Request, RequestHandler } from 'express';
import {
  listMySubmissions,
  runCustomInputCode,
  runSampleCode,
  submitSolution,
} from '../../services/judge/judge.service.js';
import { emitMatchCountdown } from '../../sockets/emitters.js';
import { getSocketServer, matchRoomName } from '../../sockets/presence.js';
import { AppError } from '../../utils/errors.js';
import { listUserMatches } from '../users/users.service.js';
import {
  createRoom,
  getMatchResults,
  getMySubmissionCode,
  getRoomById,
  getRoomPreviewByCode,
  joinRoomByCode,
  joinRoomById,
  leaveRoom,
  setPlayerReady,
} from './matches.service.js';

function getAuthUserId(req: Request): string {
  if (!req.user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  return req.user.id;
}

function getParam(req: Request, key: string): string {
  const val = req.params[key];
  if (typeof val !== 'string' || val.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', `Missing route parameter: ${key}`);
  }
  return val;
}

export const createRoomHandler: RequestHandler = async (req, res, next) => {
  try {
    const userId = getAuthUserId(req);
    const room = await createRoom(userId);
    const body: ApiResponse<RoomResponse> = {
      ok: true,
      data: { room },
    };
    res.status(201).json(body);
  } catch (err) {
    next(err);
  }
};

export const previewRoomByCodeHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const userId = getAuthUserId(req);
    const roomCode = getParam(req, 'roomCode');
    const preview = await getRoomPreviewByCode(roomCode, userId);
    const body: ApiResponse<RoomPreviewResponse> = {
      ok: true,
      data: { preview },
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};

export const getRoomHandler: RequestHandler = async (req, res, next) => {
  try {
    const userId = getAuthUserId(req);
    const matchId = getParam(req, 'id');
    const room = await getRoomById(matchId, userId);
    const body: ApiResponse<RoomResponse> = {
      ok: true,
      data: { room },
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};

export const joinRoomByCodeHandler: RequestHandler = async (req, res, next) => {
  try {
    const userId = getAuthUserId(req);
    const { roomCode } = req.body as JoinByCodeInput;
    const { state, joinedPlayer } = await joinRoomByCode(roomCode, userId);

    getSocketServer()
      ?.to(matchRoomName(state.id))
      .emit('room:player-joined', {
        matchId: state.id,
        player: joinedPlayer,
        state,
      });

    const body: ApiResponse<RoomResponse> = {
      ok: true,
      data: { room: state },
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};

export const joinRoomByIdHandler: RequestHandler = async (req, res, next) => {
  try {
    const userId = getAuthUserId(req);
    const matchId = getParam(req, 'id');
    const { roomCode } = req.body as JoinByIdInput;
    const { state, joinedPlayer } = await joinRoomById(
      matchId,
      roomCode,
      userId,
    );

    getSocketServer()
      ?.to(matchRoomName(state.id))
      .emit('room:player-joined', {
        matchId: state.id,
        player: joinedPlayer,
        state,
      });

    const body: ApiResponse<RoomResponse> = {
      ok: true,
      data: { room: state },
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};

export const leaveRoomHandler: RequestHandler = async (req, res, next) => {
  try {
    const userId = getAuthUserId(req);
    const matchId = getParam(req, 'id');
    const { state, newHostId } = await leaveRoom(matchId, userId);

    getSocketServer()
      ?.to(matchRoomName(matchId))
      .emit('room:player-left', {
        matchId,
        userId,
        newHostId,
        state,
      });

    const body: ApiResponse<RoomResponse> = {
      ok: true,
      data: { room: state },
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};

export const readyRoomHandler: RequestHandler = async (req, res, next) => {
  try {
    const userId = getAuthUserId(req);
    const matchId = getParam(req, 'id');
    const { isReady: explicitReady } = (req.body ?? {}) as ReadyToggleInput;
    const { state, isReady } = await setPlayerReady(
      matchId,
      userId,
      explicitReady,
    );

    getSocketServer()
      ?.to(matchRoomName(matchId))
      .emit('room:ready-state', {
        matchId,
        userId,
        isReady,
        bothReady: state.bothReady,
        state,
      });

    if (state.status === 'COUNTDOWN' && state.countdownEndsAt) {
      emitMatchCountdown(state);
    }

    const body: ApiResponse<RoomResponse> = {
      ok: true,
      data: { room: state },
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};

export const runCodeHandler: RequestHandler = async (req, res, next) => {
  try {
    const userId = getAuthUserId(req);
    const matchId = getParam(req, 'id');
    const input = req.body as RunCodeInput;
    const result = await runSampleCode(matchId, userId, input);
    const body: ApiResponse<RunCodeResponse> = {
      ok: true,
      data: result,
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};

export const runCustomInputHandler: RequestHandler = async (req, res, next) => {
  try {
    const userId = getAuthUserId(req);
    const matchId = getParam(req, 'id');
    const input = req.body as RunCustomInput;
    const result = await runCustomInputCode(matchId, userId, input);
    const body: ApiResponse<CustomRunResponse> = {
      ok: true,
      data: result,
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};

export const submitCodeHandler: RequestHandler = async (req, res, next) => {
  try {
    const userId = getAuthUserId(req);
    const matchId = getParam(req, 'id');
    const input = req.body as SubmitCodeInput;
    const result = await submitSolution(matchId, userId, input);
    const body: ApiResponse<SubmitCodeResponse> = {
      ok: true,
      data: result,
    };
    res.status(result.deduplicated ? 200 : 202).json(body);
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
    const userId = getAuthUserId(req);
    const matchId = getParam(req, 'id');
    const submissions = await listMySubmissions(matchId, userId);
    const body: ApiResponse<MatchSubmissionsResponse> = {
      ok: true,
      data: { submissions },
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};

export const getMySubmissionCodeHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const userId = getAuthUserId(req);
    const matchId = getParam(req, 'id');
    const submissionId = getParam(req, 'submissionId');
    const submission = await getMySubmissionCode(matchId, submissionId, userId);
    const body: ApiResponse<SubmissionCodeResponse> = {
      ok: true,
      data: { submission },
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};

export const getMatchResultsHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const userId = getAuthUserId(req);
    const matchId = getParam(req, 'id');
    const result = await getMatchResults(matchId, userId);
    const body: ApiResponse<MatchResultsResponse> = {
      ok: true,
      data: { result },
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};

export const listMatchesHandler: RequestHandler = async (req, res, next) => {
  try {
    const userId = getAuthUserId(req);
    const parsed = listMatchHistoryQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Invalid match history query parameters',
        parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      );
    }
    const data = await listUserMatches(userId, parsed.data);
    const body: ApiResponse<MatchHistoryResponse> = {
      ok: true,
      data,
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};
