import { useState } from 'react';
import { apiRequest } from '../../api/client';
import Button from '../../components/Button';
import { Modal } from '../../components/ManagementUi';
import { RelationField } from './AdminForms';

export default function GrantExistingRole({ role, label, onSaved, onClose }) {
  const [teacherId, setTeacherId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(event) {
    event.preventDefault();
    if (!teacherId || busy) return;
    setBusy(true); setError('');
    try {
      const existing = await apiRequest(`/admin/guru/${teacherId}/grants`);
      if (existing.data.includes(role)) throw Error(`Guru ini sudah memiliki akses ${label}.`);
      await apiRequest(`/admin/guru/${teacherId}/grants`, { method: 'PUT', body: { roles: [...existing.data, role] } });
      onSaved(`Akses ${label} diberikan pada akun guru yang sudah ada. Guru perlu masuk ulang.`);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <Modal title={`Gunakan akun guru sebagai ${label}`} onClose={onClose} busy={busy}><form onSubmit={save}>
    <p className="muted">Pilih guru yang sudah memiliki akun. Peran Guru dan penugasannya tetap ada.</p>
    <label className="admin-field">Akun guru *<RelationField field={{ ref: 'guru', label: 'Guru', lookupGroup: 'teachers' }} value={teacherId} onChange={setTeacherId} /></label>
    {error && <p role="alert" className="form-error">{error}</p>}
    <div className="form-actions"><Button onClick={onClose}>Batal</Button><Button className="primary" type="submit" disabled={!teacherId || busy}>Berikan akses</Button></div>
  </form></Modal>;
}
