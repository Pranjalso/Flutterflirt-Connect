"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const crypto_1 = __importDefault(require("crypto"));
const client_s3_1 = require("@aws-sdk/client-s3");
const zod_1 = require("zod");
const config_1 = require("../config");
const db_1 = require("../lib/db");
const errors_1 = require("../lib/errors");
const access_1 = require("../lib/access");
const storage_1 = require("../lib/storage");
const auth_1 = require("../middleware/auth");
/**
 * Upload flow (the API server never streams file bytes):
 * 1. POST /files/upload-url -> { file_id, upload_url }
 * 2. Browser PUTs the file straight to MinIO/S3 using upload_url
 * 3. POST /files/:id/complete -> server verifies object exists, marks ready
 * 4. POST /channels/:id/messages with file_ids: [file_id]
 */
const r = (0, express_1.Router)();
r.use(auth_1.requireAuth);
const BLOCKED = /\.(exe|bat|cmd|msi|scr|js|vbs|ps1)$/i;
r.post('/files/upload-url', (0, errors_1.ah)(async (req, res) => {
    const b = zod_1.z.object({
        workspace_id: zod_1.z.string().uuid(),
        filename: zod_1.z.string().min(1).max(255),
        mime_type: zod_1.z.string().min(1).max(127),
        size_bytes: zod_1.z.number().int().positive(),
    }).parse(req.body);
    await (0, access_1.requireWorkspaceRole)((0, auth_1.uid)(req), b.workspace_id);
    if (b.size_bytes > config_1.config.MAX_UPLOAD_MB * 1024 * 1024) {
        throw (0, errors_1.badRequest)(`Max upload is ${config_1.config.MAX_UPLOAD_MB} MB`);
    }
    if (BLOCKED.test(b.filename))
        throw (0, errors_1.badRequest)('File type not allowed');
    const key = `${b.workspace_id}/${new Date().toISOString().slice(0, 7)}/${crypto_1.default.randomUUID()}`;
    const file = await (0, db_1.one)(`INSERT INTO files (workspace_id, uploader_id, storage_key, filename, mime_type, size_bytes)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [b.workspace_id, (0, auth_1.uid)(req), key, b.filename, b.mime_type, b.size_bytes]);
    res.status(201).json({
        file_id: file.id,
        upload_url: await (0, storage_1.presignUpload)(key, b.mime_type),
        method: 'PUT',
    });
}));
r.post('/files/:id/complete', (0, errors_1.ah)(async (req, res) => {
    const f = await (0, db_1.one)(`SELECT * FROM files WHERE id = $1 AND uploader_id = $2`, [req.params.id, (0, auth_1.uid)(req)]);
    if (!f)
        throw (0, errors_1.notFound)('File not found');
    try {
        const head = await storage_1.s3.send(new client_s3_1.HeadObjectCommand({ Bucket: config_1.config.S3_BUCKET, Key: f.storage_key }));
        if (head.ContentLength && head.ContentLength > config_1.config.MAX_UPLOAD_MB * 1024 * 1024) {
            throw (0, errors_1.badRequest)('File too large');
        }
        await (0, db_1.one)(`UPDATE files SET status = 'ready', size_bytes = COALESCE($2, size_bytes) WHERE id = $1`, [
            f.id,
            head.ContentLength ?? null,
        ]);
    }
    catch (e) {
        if (e?.name === 'NotFound' || e?.$metadata?.httpStatusCode === 404) {
            throw (0, errors_1.badRequest)('Upload not found in storage');
        }
        throw e;
    }
    res.json({ file_id: f.id, status: 'ready' });
}));
/** Download link is only issued if the user can see the message the file is attached to. */
r.get('/files/:id', (0, errors_1.ah)(async (req, res) => {
    const f = await (0, db_1.one)(`SELECT f.*, m.channel_id FROM files f LEFT JOIN messages m ON m.id = f.message_id WHERE f.id = $1`, [req.params.id]);
    if (!f)
        throw (0, errors_1.notFound)('File not found');
    if (f.channel_id)
        await (0, access_1.requireChannelAccess)((0, auth_1.uid)(req), f.channel_id);
    else if (f.uploader_id !== (0, auth_1.uid)(req))
        throw (0, errors_1.forbidden)();
    res.json({
        id: f.id,
        filename: f.filename,
        mime_type: f.mime_type,
        size_bytes: f.size_bytes,
        url: await (0, storage_1.presignDownload)(f.storage_key, f.filename),
    });
}));
exports.default = r;
