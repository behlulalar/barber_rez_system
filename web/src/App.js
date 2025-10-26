import { useEffect, useState } from 'react';

export default function App() {
  const [services, setServices] = useState([]);
  const [barbers, setBarbers] = useState([]);
  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    serviceId: '',
    barberId: '',
    date: '',
    time: ''
  });
  const [slots, setSlots] = useState([]);
  const [status, setStatus] = useState({ type: '', msg: '' });

  // İlk yüklemede servis ve berberleri çek
  useEffect(() => {
    Promise.all([
      fetch('/api/services').then(r => r.json()),
      fetch('/api/barbers').then(r => r.json())
    ])
      .then(([s, b]) => {
        setServices(s);
        setBarbers(b);
      })
      .catch(() => setStatus({ type: 'error', msg: 'Sunucuya bağlanılamadı' }));
  }, []);

  // Berber + tarih seçilince uygun saatleri çek
  useEffect(() => {
    if (!form.barberId || !form.date) {
      setSlots([]);
      return;
    }
    const p = new URLSearchParams({
      barberId: String(form.barberId),
      date: form.date
    }).toString();
    fetch(`/api/availability?${p}`)
      .then(r => r.json())
      .then(({ slots = [] }) => setSlots(slots))
      .catch(() => setSlots([]));
  }, [form.barberId, form.date]);

  function setField(k, v) {
    setForm(s => ({ ...s, [k]: v }));
    setStatus({ type: '', msg: '' });
  }

  async function submit(e) {
    e.preventDefault();
    setStatus({ type: 'info', msg: 'Gönderiliyor...' });
    try {
      const payload = {
        ...form,
        serviceId: Number(form.serviceId),
        barberId: Number(form.barberId)
      };
      const res = await fetch('/api/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Hata');
      setStatus({ type: 'success', msg: `Rezervasyon alındı (#${data.id}).` });
      // Formu sıfırla
      setForm({
        name: '',
        phone: '',
        email: '',
        serviceId: '',
        barberId: '',
        date: '',
        time: ''
      });
      setSlots([]);
    } catch (err) {
      setStatus({ type: 'error', msg: String(err.message || err) });
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  const fmtPrice = cents => (Number(cents) / 100).toFixed(2);

  return (
    <div className="container">
      <h1>Rezervasyon</h1>
      <p className="muted">
        Hizmetini ve berberi seç, tarih/saat belirle, bilgilerini gir ve gönder.
      </p>

      <form className="grid" onSubmit={submit}>
        <div>
          <label>Hizmet</label>
          <select
            value={form.serviceId}
            onChange={e => setField('serviceId', e.target.value)}
            required
          >
            <option value="">Seçin</option>
            {services.map(s => (
              <option key={s.id} value={s.id}>
                {s.name} — {fmtPrice(s.price_cents)}₺ / {s.duration_min}dk
              </option>
            ))}
          </select>
        </div>
        <div>
          <label>Berber</label>
          <select
            value={form.barberId}
            onChange={e => setField('barberId', e.target.value)}
            required
          >
            <option value="">Seçin</option>
            {barbers.map(b => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label>Tarih</label>
          <input
            type="date"
            min={today}
            value={form.date}
            onChange={e => setField('date', e.target.value)}
            required
          />
        </div>
        <div>
          <label>Uygun Saatler</label>
          <div className="list">
            {!form.barberId || !form.date ? (
              <span className="muted">Önce berber ve tarihi seç.</span>
            ) : slots.length === 0 ? (
              <span className="muted">Uygun saat yok.</span>
            ) : (
              slots.map(hhmm => (
                <div
                  key={hhmm}
                  role="button"
                  tabIndex={0}
                  className={'chip ' + (form.time === hhmm ? 'active' : '')}
                  onClick={() => setField('time', hhmm)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') setField('time', hhmm);
                  }}
                >
                  {hhmm}
                </div>
              ))
            )}
          </div>
        </div>
        <div>
          <label>Ad Soyad</label>
          <input
            value={form.name}
            onChange={e => setField('name', e.target.value)}
            placeholder="Ad Soyad"
            required
          />
        </div>
        <div>
          <label>Telefon</label>
          <input
            value={form.phone}
            onChange={e => setField('phone', e.target.value)}
            placeholder="05xx..."
            required
          />
        </div>
        <div>
          <label>E-posta (opsiyonel)</label>
          <input
            type="email"
            value={form.email}
            onChange={e => setField('email', e.target.value)}
            placeholder="mail@ornek.com"
          />
        </div>

        <div
          style={{
            gridColumn: '1 / -1',
            display: 'flex',
            gap: 8,
            alignItems: 'center'
          }}
        >
          <button
            type="submit"
            disabled={
              !form.serviceId || !form.barberId || !form.date || !form.time
            }
          >
            Rezervasyonu Gönder
          </button>
          {status.msg && (
            <span
              className={
                status.type === 'error'
                  ? 'error'
                  : status.type === 'success'
                  ? 'success'
                  : 'muted'
              }
            >
              {status.msg}
            </span>
          )}
        </div>
      </form>

      <div className="divider" />

      <AdminList />
    </div>
  );
}

function AdminList() {
  const [items, setItems] = useState([]);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    fetch('/api/reservations')
      .then(r => r.json())
      .then(setItems);
  }, [refresh]);

  async function cancel(id) {
    await fetch(`/api/reservations/${id}/cancel`, { method: 'PATCH' });
    setRefresh(x => x + 1);
  }

  return (
    <div>
      <h2>Admin — Rezervasyonlar</h2>
      <table
        width="100%"
        cellPadding="8"
        style={{ borderCollapse: 'collapse' }}
      >
        <thead>
          <tr style={{ textAlign: 'left', borderBottom: '1px solid #24242a' }}>
            <th>Tarih</th>
            <th>Saat</th>
            <th>Durum</th>
            <th>Hizmet</th>
            <th>Berber</th>
            <th>Müşteri</th>
            <th>Telefon</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {items.map(r => (
            <tr key={r.id} style={{ borderBottom: '1px solid #24242a' }}>
              <td>{r.date}</td>
              <td>{r.time}</td>
              <td>{r.status}</td>
              <td>
                {r.service_name} ({r.duration_min}dk)
              </td>
              <td>{r.barber_name}</td>
              <td>{r.user_name}</td>
              <td>{r.phone}</td>
              <td>
                {r.status === 'confirmed' && (
                  <button onClick={() => cancel(r.id)}>İptal</button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
