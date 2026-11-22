"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.uid = void 0;
exports.requireAuth = requireAuth;
const errors_1 = require("../lib/errors");
const tokens_1 = require("../lib/tokens");
function requireAuth(req, _res, next) {
    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token)
        return next((0, errors_1.unauthorized)());
    try {
        const claims = (0, tokens_1.verifyAccessToken)(token);
        req.user = { id: claims.sub, email: claims.email };
        next();
    }
    catch {
        next((0, errors_1.unauthorized)('Invalid or expired token'));
    }
}
const uid = (req) => req.user.id;
exports.uid = uid;
