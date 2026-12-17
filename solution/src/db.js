import pg from 'pg';

pg.types.setTypeParser(1082, value => value);

export const pool = new pg.Pool({
    connectionTimeoutMillis: 5000,
    max: 8
});

export async function inTransaction(action) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const result = await action(client);
        await client.query('COMMIT');
        return result;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

export function camelCase(row) {
    if (!row) return null;
    return Object.fromEntries(
        Object.entries(row).map(([field, value]) => [field.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase()), value])
    );
}

export async function rows(db, sql, params = []) {
    const result = await db.query(sql, params);
    return result.rows.map(camelCase);
}

export async function one(db, sql, params = []) {
    const [row] = await rows(db, sql, params);
    return row ?? null;
}
