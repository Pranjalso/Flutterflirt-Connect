"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ah = exports.conflict = exports.notFound = exports.forbidden = exports.unauthorized = exports.badRequest = exports.HttpError = void 0;
exports.errorHandler = errorHandler;
const zod_1 = require("zod");
const logger_1 = require("./logger");
class HttpError extends Error {
    status;
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}
exports.HttpError = HttpError;
const badRequest = (m = 'Bad request') => new HttpError(400, m);
exports.badRequest = badRequest;
const unauthorized = (m = 'Unauthorized') => new HttpError(401, m);
exports.unauthorized = unauthorized;
const forbidden = (m = 'Forbidden') => new HttpError(403, m);
exports.forbidden = forbidden;
const notFound = (m = 'Not found') => new HttpError(404, m);
exports.notFound = notFound;
const conflict = (m = 'Conflict') => new HttpError(409, m);
exports.conflict = conflict;
/** Wrap async route handlers so thrown errors reach the error middleware. */
const ah = (fn) => (req, res, next) => fn(req, res, next).catch(next);
exports.ah = ah;
function errorHandler(err, _req, res, _next) {
    if (err instanceof zod_1.ZodError) {
        return res.status(400).json({ error: 'Validation failed', details: err.flatten().fieldErrors });
    }
    if (err instanceof HttpError) {
        return res.status(err.status).json({ error: err.message });
    }
    if (err?.code === '23505') {
        return res.status(409).json({ error: 'Already exists' });
    }
    logger_1.logger.error({ err }, 'Unhandled error');
    res.status(500).json({ error: 'Internal server error' });
}
