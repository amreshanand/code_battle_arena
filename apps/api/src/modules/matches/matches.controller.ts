import type {
  ApiResponse,
  JoinByCodeInput,
  JoinByIdInput,
  ReadyToggleInput,
  RoomPreviewResponse,
  RoomResponse,
} from '@code-battle-arena/shared';
import type { Request, RequestHandler } from 'express';
import { emitMatchCountdown } from '../../sockets/emitters.js';
import { getSocketServer, matchRoomName } from '../../sockets/presence.js';
import { AppError } from '../../utils/errors.js';
import {
  createRoom,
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
