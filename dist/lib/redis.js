"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.subClient = exports.pubClient = exports.redis = void 0;
const ioredis_1 = __importDefault(require("ioredis"));
const config_1 = require("../config");
// One connection for commands, two dedicated ones for the Socket.IO pub/sub adapter.
exports.redis = new ioredis_1.default(config_1.config.REDIS_URL, { maxRetriesPerRequest: 3 });
exports.pubClient = new ioredis_1.default(config_1.config.REDIS_URL);
exports.subClient = exports.pubClient.duplicate();
