import { useEffect, useState } from 'react';
import { apiRequest } from '../../api/client';
import Button from '../../components/Button';

const options = [['ADMIN', 'Admin'], ['KESISWAAN', 'Kesiswaan'], ['KEPALA_SEKOLAH', 'Kepala Sekolah'], ['GURU_BK', 'Guru BK']];

export default function AccountRoleGrants({ teacher, onSaved }) {
  const [roles, setRoles] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const primary = teacher.peran_utama?.kode;
  useEffect(() => {
    let live = true;
    apiRequest(`/admin/guru/${teacher.id}/grants`).then(response => { if (live) setRoles(response.data); })
      .catch(e => { if (live) setError(e.message); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [teacher.id]);
  async function save() {
    setBusy(true); setError('');
    try {
      const response = await apiRequest(`/admin/guru/${teacher.id}/grants`, { method: 'PUT', body: { roles } });
      setRoles(response.data); onSaved('Peran tambahan diperbarui. Sesi akun tersebut dicabut agar akses diperbarui saat login.');
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <section className="card"><h2>Peran tambahan</h2><p className="muted">Akun guru yang sama dapat mengakses tugas sekolah yang dicentang. Peran utama tetap tercatat sebagai {teacher.peran_utama?.nama || 'Guru'}.</p>
    {loading ? <p>Memuat peran…</p> : <div className="admin-form-grid">{options.filter(([code]) => code !== primary && (code !== 'GURU_BK' || ['GURU', 'GURU_BK'].includes(primary))).map(([code, label]) => <label key={code} className="admin-field"><span><input type="checkbox" checked={roles.includes(code)} disabled={busy} onChange={e => setRoles(current => e.target.checked ? [...current, code] : current.filter(value => value !== code))} /> {label}</span></label>)}</div>}
    {error && <p role="alert" className="form-error">{error}</p>}
    <div className="form-actions"><Button className="primary" disabled={loading || busy} onClick={save}>Simpan peran tambahan</Button></div>
  </section>;
}
