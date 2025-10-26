PRAGMA foreign_keys = ON;


CREATE TABLE IF NOT EXISTS users (
id INTEGER PRIMARY KEY AUTOINCREMENT,
name TEXT NOT NULL,
phone TEXT,
email TEXT
);


CREATE TABLE IF NOT EXISTS services (
id INTEGER PRIMARY KEY AUTOINCREMENT,
name TEXT NOT NULL,
price_cents INTEGER NOT NULL,
duration_min INTEGER NOT NULL
);


CREATE TABLE IF NOT EXISTS barbers (
id INTEGER PRIMARY KEY AUTOINCREMENT,
name TEXT NOT NULL,
work_start TEXT NOT NULL DEFAULT '10:00', -- HH:MM
work_end TEXT NOT NULL DEFAULT '20:00'
);


CREATE TABLE IF NOT EXISTS reservations (
id INTEGER PRIMARY KEY AUTOINCREMENT,
user_id INTEGER NOT NULL,
service_id INTEGER NOT NULL,
barber_id INTEGER NOT NULL,
date TEXT NOT NULL, -- YYYY-MM-DD
time TEXT NOT NULL, -- HH:MM (slot start)
status TEXT NOT NULL DEFAULT 'confirmed', -- confirmed | cancelled
created_at TEXT NOT NULL DEFAULT (datetime('now')),
FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
FOREIGN KEY(service_id) REFERENCES services(id),
FOREIGN KEY(barber_id) REFERENCES barbers(id)
);


CREATE INDEX IF NOT EXISTS idx_resv_barber_date ON reservations(barber_id, date);