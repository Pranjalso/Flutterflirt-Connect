"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.pool = void 0;
exports.query = query;
exports.one = one;
exports.tx = tx;
const pg_1 = require("pg");
const config_1 = require("../config");
// Return BIGINT (seq, counts) as JS numbers instead of strings. Safe up to 2^53.
pg_1.types.setTypeParser(20, (v) => parseInt(v, 10));
exports.pool = new pg_1.Pool({ connectionString: config_1.config.DATABASE_URL, max: 20 });
async function query(text, params = []) {
    const res = await exports.pool.query(text, params);
    return res.rows;
}
async function one(text, params = []) {
    const rows = await query(text, params);
    return rows[0];
}
/** Run several statements atomically. */
async function tx(fn) {
    const client = await exports.pool.connect();
    try {
        await client.query('BEGIN');
        const out = await fn(client);
        await client.query('COMMIT');
        return out;
    }
    catch (e) {
        await client.query('ROLLBACK');
        throw e;
    }
    finally {
        client.release();
    }
}
