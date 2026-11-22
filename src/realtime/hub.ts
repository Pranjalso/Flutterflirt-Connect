import type { Server } from 'socket.io';

/**
 * Room naming:
 * user:<userId> every socket of one user (all devices)
 * channel:<channelId> everyone currently subscribed to a channel
 * ws:<workspaceId> everyone online in a workspace (presence, channel created, ...)
 */
let io: Server | null = null;
export const setIO = (server: Server) => (io = server);

export const emitToChannel = (channelId: string, event: string, payload: unknown) =>
  io?.to(`channel:${channelId}`).emit(event, payload);

export const emitToUser = (userId: string, event: string, payload: unknown) =>
  io?.to(`user:${userId}`).emit(event, payload);

export const emitToWorkspace = (workspaceId: string, event: string, payload: unknown) =>
  io?.to(`ws:${workspaceId}`).emit(event, payload);

/** Make every socket of a user join/leave a channel room (after join/leave/invite). */
export const joinUserToChannel = (userId: string, channelId: string) =>
  io?.in(`user:${userId}`).socketsJoin(`channel:${channelId}`);

export const removeUserFromChannel = (userId: string, channelId: string) =>
  io?.in(`user:${userId}`).socketsLeave(`channel:${channelId}`);
