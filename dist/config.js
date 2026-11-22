"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.corsOrigins = exports.config = void 0;
require("dotenv/config");
const zod_1 = require("zod");
const schema = zod_1.z.object({
    NODE_ENV: zod_1.z.enum(['development', 'production', 'test']).default('development'),
    PORT: zod_1.z.coerce.number().default(4000),
    PUBLIC_URL: zod_1.z.string().default('http://localhost:4000'),
    CORS_ORIGINS: zod_1.z.string().default('*'),
    JWT_ACCESS_SECRET: zod_1.z.string().min(16),
    JWT_REFRESH_SECRET: zod_1.z.string().min(16),
    ACCESS_TOKEN_TTL: zod_1.z.string().default('15m'),
    REFRESH_TOKEN_TTL_DAYS: zod_1.z.coerce.number().default(30),
    DATABASE_URL: zod_1.z.string(),
    REDIS_URL: zod_1.z.string().default('redis://localhost:6379'),
    S3_ENDPOINT: zod_1.z.string().optional(),
    S3_PUBLIC_ENDPOINT: zod_1.z.string().optional(),
    S3_REGION: zod_1.z.string().default('us-east-1'),
    S3_BUCKET: zod_1.z.string().default('ffconnect-files'),
    S3_ACCESS_KEY: zod_1.z.string().default(''),
    S3_SECRET_KEY: zod_1.z.string().default(''),
    MAX_UPLOAD_MB: zod_1.z.coerce.number().default(100),
});
const parsed = schema.safeParse(process.env);
if (!parsed.success) {
    console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
    process.exit(1);
}
exports.config = parsed.data;
exports.corsOrigins = exports.config.CORS_ORIGINS === '*' ? true : exports.config.CORS_ORIGINS.split(',').map((s) => s.trim());
