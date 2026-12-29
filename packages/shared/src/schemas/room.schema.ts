import { z } from 'zod';

export const ROOM_CODE_REGEX = /^[A-Z0-9]{6,16}$/;

export const roomCodeSchema = z
  .string()
  .trim()
  .transform((val) => val.toUpperCase())
  .pipe(
    z
      .string()
      .regex(
        ROOM_CODE_REGEX,
        'Invite code must be 6 to 16 alphanumeric characters',
      ),
  );

export const joinByCodeSchema = z.object({
  roomCode: roomCodeSchema,
});

export const joinByIdSchema = z.object({
  roomCode: roomCodeSchema,
});

export const matchIdParamSchema = z.object({
  id: z.string().trim().min(1, 'Room ID is required').max(64),
});

export const matchSubmissionIdParamSchema = z.object({
  id: z.string().trim().min(1, 'Room ID is required').max(64),
  submissionId: z.string().trim().min(1, 'Submission ID is required').max(64),
});

export const roomCodeParamSchema = z.object({
  roomCode: roomCodeSchema,
});

export const readyToggleSchema = z.object({
  isReady: z.boolean().optional(),
});

export const socketRoomSubscribeSchema = z.object({
  matchId: z.string().trim().min(1, 'Match ID is required').max(64),
});

export type JoinByCodeInput = z.infer<typeof joinByCodeSchema>;
export type JoinByIdInput = z.infer<typeof joinByIdSchema>;
export type ReadyToggleInput = z.infer<typeof readyToggleSchema>;
export type SocketRoomSubscribeInput = z.infer<typeof socketRoomSubscribeSchema>;
