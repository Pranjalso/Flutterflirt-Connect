"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.s3 = void 0;
exports.presignUpload = presignUpload;
exports.presignDownload = presignDownload;
const client_s3_1 = require("@aws-sdk/client-s3");
const s3_request_presigner_1 = require("@aws-sdk/s3-request-presigner");
const config_1 = require("../config");
const common = {
    region: config_1.config.S3_REGION,
    forcePathStyle: true, // required for MinIO
    credentials: { accessKeyId: config_1.config.S3_ACCESS_KEY, secretAccessKey: config_1.config.S3_SECRET_KEY },
};
// Internal client (server -> MinIO) and public client (signs URLs the browser can reach).
exports.s3 = new client_s3_1.S3Client({ ...common, endpoint: config_1.config.S3_ENDPOINT });
const s3Public = new client_s3_1.S3Client({ ...common, endpoint: config_1.config.S3_PUBLIC_ENDPOINT ?? config_1.config.S3_ENDPOINT });
function presignUpload(key, contentType) {
    return (0, s3_request_presigner_1.getSignedUrl)(s3Public, new client_s3_1.PutObjectCommand({ Bucket: config_1.config.S3_BUCKET, Key: key, ContentType: contentType }), { expiresIn: 600 });
}
function presignDownload(key, filename) {
    return (0, s3_request_presigner_1.getSignedUrl)(s3Public, new client_s3_1.GetObjectCommand({
        Bucket: config_1.config.S3_BUCKET,
        Key: key,
        ResponseContentDisposition: `inline; filename="${encodeURIComponent(filename)}"`,
    }), { expiresIn: 3600 });
}
