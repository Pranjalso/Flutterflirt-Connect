"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const db_1 = require("../lib/db");
/** Minimal migration runner: applies each .sql file in /migrations once, in order. */
async function main() {
    await db_1.pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
    const dir = path_1.default.join(__dirname, 'migrations');
    const files = fs_1.default.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
    for (const file of files) {
        const done = await db_1.pool.query('SELECT 1 FROM schema_migrations WHERE name = $1', [file]);
        if (done.rowCount)
            continue;
        const sql = fs_1.default.readFileSync(path_1.default.join(dir, file), 'utf8');
        const client = await db_1.pool.connect();
        try {
            await client.query('BEGIN');
            await client.query(sql);
            await client.query('INSERT INTO schema_migrations(name) VALUES ($1)', [file]);
            await client.query('COMMIT');
            console.log(`applied ${file}`);
        }
        catch (e) {
            await client.query('ROLLBACK');
            throw e;
        }
        finally {
            client.release();
        }
    }
    await db_1.pool.end();
}
main().catch((e) => {
    console.error(e);
    process.exit(1);
});
