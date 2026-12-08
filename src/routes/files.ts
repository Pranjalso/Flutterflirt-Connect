import express, { Router } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { HeadObjectCommand } from '@aws-sdk/client-s3';
import { z } from 'zod';
import { config } from '../config';
import { one } from '../lib/db';
import { ah, badRequest, forbidden, notFound } from '../lib/errors';
import { requireChannelAccess, requireWorkspaceRole } from '../lib/access';
import { presignDownload, presignUpload, s3 } from '../lib/storage';
import { requireAuth, uid } from '../middleware/auth';

/**
 * Upload flow (the API server never streams file bytes):
 * 1. POST /files/upload-url -> { file_id, upload_url }
 * 2. Browser PUTs the file straight to MinIO/S3 using upload_url
 * 3. POST /files/:id/complete -> server verifies object exists, marks ready
 * 4. POST /channels/:id/messages with file_ids: [file_id]
 */
const r = Router();
r.use((req, _res, next) => {
  if (!req.headers.authorization && typeof req.query.token === 'string' && req.query.token) {
    req.headers.authorization = `Bearer ${req.query.token}`;
  }
  next();
});
r.use(requireAuth);

const BLOCKED = /\.(exe|bat|cmd|msi|scr|js|vbs|ps1)$/i;

r.post('/files/upload-url', ah(async (req, res) => {
  const b = z.object({
    workspace_id: z.string().uuid(),
    filename: z.string().min(1).max(255),
    mime_type: z.string().min(1).max(127),
    size_bytes: z.number().int().positive(),
  }).parse(req.body);

  await requireWorkspaceRole(uid(req), b.workspace_id);
  if (b.size_bytes > config.MAX_UPLOAD_MB * 1024 * 1024) {
    throw badRequest(`Max upload is ${config.MAX_UPLOAD_MB} MB`);
  }
  if (BLOCKED.test(b.filename)) throw badRequest('File type not allowed');

  const key = `${b.workspace_id}/${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}`;
  const file = await one(
    `INSERT INTO files (workspace_id, uploader_id, storage_key, filename, mime_type, size_bytes)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [b.workspace_id, uid(req), key, b.filename, b.mime_type, b.size_bytes],
  );

  res.status(201).json({
    file_id: file.id,
    upload_url: await presignUpload(key, b.mime_type),
    method: 'PUT',
  });
}));

r.post('/files/:id/complete', ah(async (req, res) => {
  const f = await one(`SELECT * FROM files WHERE id = $1 AND uploader_id = $2`, [req.params.id, uid(req)]);
  if (!f) throw notFound('File not found');

  try {
    const head = await s3.send(new HeadObjectCommand({ Bucket: config.S3_BUCKET, Key: f.storage_key }));
    if (head.ContentLength && head.ContentLength > config.MAX_UPLOAD_MB * 1024 * 1024) {
      throw badRequest('File too large');
    }
    await one(`UPDATE files SET status = 'ready', size_bytes = COALESCE($2, size_bytes) WHERE id = $1`, [
      f.id,
      head.ContentLength ?? null,
    ]);
  } catch (e: any) {
    if (e?.name === 'NotFound' || e?.$metadata?.httpStatusCode === 404) {
      throw badRequest('Upload not found in storage');
    }
    throw e;
  }

  res.json({ file_id: f.id, status: 'ready' });
}));

/** Download link is only issued if the user can see the message the file is attached to. */
r.get('/files/:id', ah(async (req, res) => {
  const f = await one(
    `SELECT f.*, m.channel_id FROM files f LEFT JOIN messages m ON m.id = f.message_id WHERE f.id = $1`,
    [req.params.id],
  );
  if (!f) throw notFound('File not found');
  if (f.channel_id) await requireChannelAccess(uid(req), f.channel_id);
  else if (f.uploader_id !== uid(req)) throw forbidden();

  res.json({
    id: f.id,
    filename: f.filename,
    mime_type: f.mime_type,
    size_bytes: f.size_bytes,
    url: await presignDownload(f.storage_key, f.filename),
  });
}));

r.put(
  '/files/:id/local-upload',
  express.raw({ type: '*/*', limit: '25mb' }),
  ah(async (req, res) => {
    const f = await one(`SELECT * FROM files WHERE id = $1 AND uploader_id = $2`, [req.params.id, uid(req)]);
    if (!f) throw notFound('File not found');
    const dir = path.resolve(process.cwd(), 'uploads');
    fs.mkdirSync(dir, { recursive: true });
    const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || '');
    fs.writeFileSync(path.join(dir, f.id), buf);
    await one(`UPDATE files SET status = 'ready', size_bytes = $2 WHERE id = $1`, [f.id, buf.length]);
    res.json({ file_id: f.id, status: 'ready' });
  }),
);

r.get('/files/:id/raw', ah(async (req, res) => {
  const f = await one(
    `SELECT f.*, m.channel_id FROM files f LEFT JOIN messages m ON m.id = f.message_id WHERE f.id = $1`,
    [req.params.id],
  );
  if (!f) throw notFound('File not found');
  if (f.channel_id) await requireChannelAccess(uid(req), f.channel_id);
  else if (f.uploader_id !== uid(req)) throw forbidden();

  const localPath = path.resolve(process.cwd(), 'uploads', f.id);
  if (fs.existsSync(localPath)) {
    res.setHeader('Content-Type', f.mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(f.filename)}"`);
    fs.createReadStream(localPath).pipe(res);
    return;
  }
  const url = await presignDownload(f.storage_key, f.filename);
  res.redirect(url);
}));

r.get('/files/:id/download', ah(async (req, res) => {
  const f = await one(
    `SELECT f.*, m.channel_id FROM files f LEFT JOIN messages m ON m.id = f.message_id WHERE f.id = $1`,
    [req.params.id],
  );
  if (!f) throw notFound('File not found');
  if (f.channel_id) await requireChannelAccess(uid(req), f.channel_id);
  else if (f.uploader_id !== uid(req)) throw forbidden();

  const localPath = path.resolve(process.cwd(), 'uploads', f.id);
  if (fs.existsSync(localPath)) {
    const publicUrl = (process.env.PUBLIC_URL || 'http://localhost:4100').replace(/\/$/, '');
    const tok = req.headers.authorization?.slice(7) || '';
    res.json({ download_url: `${publicUrl}/api/v1/files/${f.id}/raw?token=${encodeURIComponent(tok)}` });
    return;
  }
  res.json({ download_url: await presignDownload(f.storage_key, f.filename) });
}));

export default r;
