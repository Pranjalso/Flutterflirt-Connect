"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const http_1 = __importDefault(require("http"));
const config_1 = require("./config");
const app_1 = require("./app");
const db_1 = require("./lib/db");
const logger_1 = require("./lib/logger");
const redis_1 = require("./lib/redis");
const socket_1 = require("./realtime/socket");
const server = http_1.default.createServer((0, app_1.createApp)());
const io = (0, socket_1.createRealtime)(server);
server.listen(config_1.config.PORT, () => logger_1.logger.info(`FlutterFlirt Connect API listening on :${config_1.config.PORT}`));
async function shutdown(signal) {
    logger_1.logger.info(`${signal} received, shutting down`);
    io.close();
    server.close();
    await Promise.allSettled([db_1.pool.end(), redis_1.redis.quit(), redis_1.pubClient.quit(), redis_1.subClient.quit()]);
    process.exit(0);
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
