import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import db, { seedIfEmpty } from './db.js';
import { z } from 'zod';

const app = express();
app.use(cors({ origin: true }));
app.use(express.json());
app.use(morgan('dev'));

// -------------------------------------------------
// INIT
if (process.argv.includes('--init')) {
  seedIfEmpty();
  console.log('Database initialized and seeded.');
  process.exit(0);
}

// -------------------------------------------------
// Helpers
function toMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}
function toHHMM(mins) {
  const h = Math.floor(mins / 60).toString().padStart(2, '0');
  const m = (mins % 60).toString().padStart(2, '0');
  return `${h}:${m}`;
}

// -------------------------------------------------
// Endpoints
app.get('/api/services', (req, res) => {
  const rows = db.prepare('SELECT * FROM services ORDER BY id').all();
  res.json(rows);
});

app.get('/api/barbers', (req, res) => {
  const rows = db.prepare('SELECT * FROM barbers ORDER BY id').all();
  res.json(rows);
});

// Availability
app.get('/api/availability', (req, res) => {
  const schema = z.object({
    barberId: z.string(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
  });
  const parsed = schema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid query' });

  const { barberId, date } = parsed.data;
  const barber = db.prepare('SELECT * FROM barbers WHERE id = ?').get(barberId);
  if (!barber) return res.status(404).json({ error: 'Barber not found' });

  const serviceDurations = db
    .prepare('SELECT DISTINCT duration_min FROM services')
    .all()
    .map(r => r.duration_min);
  const maxDur = Math.max(...serviceDurations, 30);

  const start = toMinutes(barber.work_start);
  const end = toMinutes(barber.work_end);

  const reservations = db
    .prepare(
      `SELECT r.time, s.duration_min AS dur
       FROM reservations r
       JOIN services s ON s.id = r.service_id
       WHERE r.barber_id = ? AND r.date = ? AND r.status = 'confirmed'
       ORDER BY r.time`
    )
    .all(barberId, date);

  const occupied = new Set();
  for (const r of reservations) {
    const t0 = toMinutes(r.time);
    for (let t = t0; t < t0 + r.dur; t += 10) occupied.add(toHHMM(t));
  }

  const slots = [];
  for (let t = start; t + maxDur <= end; t += 10) {
    const hhmm = toHHMM(t);
    if (!occupied.has(hhmm)) slots.push(hhmm);
  }

  res.json({
    slots,
    work_start: barber.work_start,
    work_end: barber.work_end
  });
});

// Create reservation
app.post('/api/reservations', (req, res) => {
  const schema = z.object({
    name: z.string().min(2),
    phone: z.string().min(5),
    email: z.string().email().optional().or(z.literal('')),
    serviceId: z.number().int(),
    barberId: z.number().int(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    time: z.string().regex(/^\d{2}:\d{2}$/)
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid body' });

  const { name, phone, email, serviceId, barberId, date, time } = parsed.data;

  const insertUser = db.prepare(
    'INSERT INTO users (name, phone, email) VALUES (?, ?, ?)'
  );
  const insertResv = db.prepare(
    `INSERT INTO reservations (user_id, service_id, barber_id, date, time)
     VALUES (?, ?, ?, ?, ?)`
  );

  const getService = db.prepare(
    'SELECT duration_min FROM services WHERE id = ?'
  );
  const getBarber = db.prepare(
    'SELECT work_start, work_end FROM barbers WHERE id = ?'
  );
  const getOverlap = db.prepare(
    `SELECT r.* 
     FROM reservations r
     JOIN services s ON s.id = r.service_id
     WHERE r.barber_id = ? 
       AND r.date = ? 
       AND r.status = 'confirmed'
       AND (
         (time(r.time) <= time(?) 
           AND time(?) < time(strftime('%H:%M', r.time, '+' || s.duration_min || ' minutes'))
         )
         OR (
           time(?) < time(strftime('%H:%M', r.time, '+' || s.duration_min || ' minutes')) 
           AND time(r.time) < time(strftime('%H:%M', ?, '+' || (SELECT duration_min FROM services WHERE id = ?) || ' minutes'))
         )
       )`
  );

  try {
    const trx = db.transaction(() => {
      const service = getService.get(serviceId);
      const barber = getBarber.get(barberId);
      if (!service || !barber)
        throw new Error('Service or barber not found');

      // çalışma saatleri kontrolü
      const t = toMinutes(time);
      if (
        t < toMinutes(barber.work_start) ||
        t + service.duration_min > toMinutes(barber.work_end)
      ) {
        throw new Error('Slot outside working hours');
      }

      // çakışma kontrolü
      const overlap = getOverlap.all(
        barberId,
        date,
        time,
        time,
        time,
        time,
        serviceId
      );
      if (overlap.length > 0)
        throw new Error('Slot overlaps with another reservation');

      const user = insertUser.run(name, phone, email || null);
      const userId = user.lastInsertRowid;

      const result = insertResv.run(userId, serviceId, barberId, date, time);
      return result.lastInsertRowid;
    });

    const id = trx();
    res.status(201).json({ id, status: 'confirmed' });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// Reservations list (admin)
app.get('/api/reservations', (req, res) => {
  const rows = db
    .prepare(
      `SELECT r.id, r.date, r.time, r.status,
              s.name AS service_name, s.duration_min,
              b.name AS barber_name,
              u.name AS user_name, u.phone, u.email
       FROM reservations r
       JOIN services s ON s.id = r.service_id
       JOIN barbers b ON b.id = r.barber_id
       JOIN users u ON u.id = r.user_id
       ORDER BY r.date DESC, r.time DESC`
    )
    .all();
  res.json(rows);
});

// Cancel reservation
app.patch('/api/reservations/:id/cancel', (req, res) => {
  const { id } = req.params;
  const r = db
    .prepare('UPDATE reservations SET status = "cancelled" WHERE id = ?')
    .run(id);
  if (r.changes === 0) return res.status(404).json({ error: 'Not found' });
  res.json({ id: Number(id), status: 'cancelled' });
});

// -------------------------------------------------
// Listen
const port = process.env.PORT || 4000;
app.listen(port, () => {
  seedIfEmpty();
  console.log(`API listening on http://localhost:${port}`);
});
