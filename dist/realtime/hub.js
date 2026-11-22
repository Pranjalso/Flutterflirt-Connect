"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.removeUserFromChannel = exports.joinUserToChannel = exports.emitToWorkspace = exports.emitToUser = exports.emitToChannel = exports.setIO = void 0;
/**
 * Room naming:
 * user:<userId> every socket of one user (all devices)
 * channel:<channelId> everyone currently subscribed to a channel
 * ws:<workspaceId> everyone online in a workspace (presence, channel created, ...)
 */
let io = null;
const setIO = (server) => (io = server);
exports.setIO = setIO;
const emitToChannel = (channelId, event, payload) => io?.to(`channel:${channelId}`).emit(event, payload);
exports.emitToChannel = emitToChannel;
const emitToUser = (userId, event, payload) => io?.to(`user:${userId}`).emit(event, payload);
exports.emitToUser = emitToUser;
const emitToWorkspace = (workspaceId, event, payload) => io?.to(`ws:${workspaceId}`).emit(event, payload);
exports.emitToWorkspace = emitToWorkspace;
/** Make every socket of a user join/leave a channel room (after join/leave/invite). */
const joinUserToChannel = (userId, channelId) => io?.in(`user:${userId}`).socketsJoin(`channel:${channelId}`);
exports.joinUserToChannel = joinUserToChannel;
const removeUserFromChannel = (userId, channelId) => io?.in(`user:${userId}`).socketsLeave(`channel:${channelId}`);
exports.removeUserFromChannel = removeUserFromChannel;
