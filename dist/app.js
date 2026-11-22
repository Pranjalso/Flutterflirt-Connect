"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createApp = createApp;
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const pino_http_1 = __importDefault(require("pino-http"));
const config_1 = require("./config");
const db_1 = require("./lib/db");
const errors_1 = require("./lib/errors");
const logger_1 = require("./lib/logger");
const redis_1 = require("./lib/redis");
const auth_1 = __importDefault(require("./routes/auth"));
const workspaces_1 = __importStar(require("./routes/workspaces"));
const channels_1 = __importDefault(require("./routes/channels"));
const messages_1 = __importDefault(require("./routes/messages"));
const files_1 = __importDefault(require("./routes/files"));
const search_1 = __importDefault(require("./routes/search"));
const webhooks_1 = require("./routes/webhooks");
function createApp() {
    const app = (0, express_1.default)();
    app.set('trust proxy', 1); // behind Nginx
    app.use((0, helmet_1.default)());
    app.use((0, cors_1.default)({ origin: config_1.corsOrigins, credentials: true }));
    app.use(express_1.default.json({ limit: '1mb' }));
    app.use((0, pino_http_1.default)({ logger: logger_1.logger, autoLogging: { ignore: (req) => req.url === '/health' } }));
    app.get('/health', async (_req, res) => {
        try {
            await db_1.pool.query('SELECT 1');
            await redis_1.redis.ping();
            res.json({ status: 'ok' });
        }
        catch {
            res.status(503).json({ status: 'degraded' });
        }
    });
    const api = express_1.default.Router();
    api.use('/auth', auth_1.default);
    api.use('/workspaces', workspaces_1.default);
    api.use('/invites', workspaces_1.inviteRouter);
    api.use(channels_1.default);
    api.use(messages_1.default);
    api.use(files_1.default);
    api.use(search_1.default);
    api.use(webhooks_1.webhookAdmin);
    app.use('/api/v1', api);
    app.use('/hooks', webhooks_1.webhookPublic);
    app.use((_req, res) => res.status(404).json({ error: 'Not found' }));
    app.use(errors_1.errorHandler);
    return app;
}
