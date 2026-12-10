import { useState } from 'react';
import { apiRequest } from '../../api/client';
import Button from '../../components/Button';
import { Modal } from '../../components/ManagementUi';
import { RelationField } from './AdminForms';

const labels = { NEW: 'Siap ditambahkan', SAME: 'Sudah anggota', CONFLICT: 'Konflik kelas', INACTIVE: 'Akun tidak aktif', MISSING: 'Tidak ditemukan' };
export default function BulkClassMembers({ classroom, startDate, onClose, onSaved }) {
  const [picker, setPicker] = useState('');
  const [students, setStudents] = useState([]);
  const [date, setDate] = useState(startDate);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function add() {
    if (!picker || students.some(student => String(student.id) === String(picker))) return;
    try {
      const response = await apiRequest(`/admin/siswa/${picker}`);
      setStudents(current => [...current, { id: Number(picker), name: response.data.nama, nisn: response.data.nisn }]);
      setPicker(''); setPreview(null); setError('');
    } catch (e) { setError(e.message); }
  }
  async function check() {
    if (!students.length || busy) return;
    setBusy(true); setError('');
    try {
      const response = await apiRequest(`/admin/classes/${classroom.id}/members/preview`, { method: 'POST', body: { student_ids: students.map(student => student.id), tanggal_mulai: date } });
      setPreview(response.data);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function save() {
    if (!preview?.length || preview.some(row => row.status !== 'NEW') || busy) return;
    setBusy(true); setError('');
    try {
      const response = await apiRequest(`/admin/classes/${classroom.id}/members/commit`, { method: 'POST', body: { student_ids: students.map(student => student.id), tanggal_mulai: date } });
      onSaved(`${response.data.created} siswa ditambahkan ke ${classroom.nama}.`);
    } catch (e) { setError(e.message); setPreview(null); }
    finally { setBusy(false); }
  }
  return <Modal title={`Tambah beberapa anggota ${classroom.nama}`} onClose={onClose} busy={busy} wide>
    <p>Tambahkan beberapa siswa, periksa konflik, lalu simpan bersama. Riwayat kelas yang bertumpuk harus diselesaikan secara manual.</p>
    <div className="admin-form-grid"><label className="admin-field">Cari siswa<RelationField field={{ ref: 'siswa', label: 'Siswa' }} value={picker} onChange={setPicker} /><Button onClick={add} disabled={!picker || busy}>Tambahkan ke daftar</Button></label><label className="admin-field">Tanggal mulai<input type="date" value={date} onChange={event => { setDate(event.target.value); setPreview(null); }} /></label></div>
    <div className="admin-form-grid">{students.map(student => <div key={student.id} className="admin-field"><span>{student.name} · {student.nisn}</span><Button disabled={busy} onClick={() => { setStudents(current => current.filter(row => row.id !== student.id)); setPreview(null); }}>Hapus dari daftar</Button></div>)}</div>
    {preview && <div role="status">{preview.map(row => <p key={row.id}><strong>{row.name || `#${row.id}`}</strong> · {labels[row.status]} · {row.note}</p>)}</div>}
    {error && <p role="alert" className="form-error">{error}</p>}
    <div className="form-actions"><Button onClick={onClose}>Batal</Button><Button disabled={!students.length || busy} onClick={check}>Periksa daftar</Button><Button className="primary" disabled={!preview?.length || preview.some(row => row.status !== 'NEW') || busy} onClick={save}>Simpan semua anggota</Button></div>
  </Modal>;
}
