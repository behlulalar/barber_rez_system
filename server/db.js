import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';


const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);


const dbPath = path.join(__dirname, 'reservation.db');
const db = new Database(dbPath);


// Run schema on first load
const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
db.exec(schemaSql);


export function seedIfEmpty() {
const row = db.prepare('SELECT COUNT(*) as c FROM services').get();
if (row.c === 0) {
const seedSql = fs.readFileSync(path.join(__dirname, 'seed.sql'), 'utf8');
db.exec(seedSql);
}
}


export default db;