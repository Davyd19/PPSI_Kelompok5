import { useState } from 'react';
import { apiRequest } from '../../api/client';
import Button from '../../components/Button';
import PasswordInput from '../../components/PasswordInput';
import { TableFrame } from '../../components/TableUi';
import { Modal } from '../../components/ManagementUi';
import { useConfirm } from '../../hooks/useConfirm';
import { chosenAction, importDecisions, importStatusLabels, summarizeImport } from './student-import-choices';

const fieldLabels = { nama: 'Nama', nis: 'NIS', jenis_kelamin: 'Jenis kelamin', agama: 'Agama', email: 'Email', telepon: 'Telepon' };

export default function StudentImport({ year, years, onClose, onSaved }) {
  const confirm = useConfirm();
  const [mode, setMode] = useState('ADD');
  const [selectedYear, setSelectedYear] = useState(year || '');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [choices, setChoices] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(0);
  const [result, setResult] = useState(null);
  const [editing, setEditing] = useState(null);
  const summary = preview ? summarizeImport(preview.rows, choices) : null;

  function clearPreview() {
    setPreview(null);
    setEditing(null);
    setChoices({});
    setPage(0);
  }
  async function run(fn) {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await fn(); }
    catch (e) {
      setError(e.message);
      if (e.status === 409) clearPreview();
    } finally { setBusy(false); }
  }
  async function template() {
    await run(async () => {
      const blob = await apiRequest('/admin/student-import/template', { responseType: 'blob' });
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url;
      a.download = 'Template_Impor_Siswa.xlsx';
      a.click();
      URL.revokeObjectURL(url);
    });
  }
  async function inspectFile() {
    await run(async () => {
      clearPreview();
      if (file.size > 5 * 1024 * 1024) throw Error('File maksimal 5 MB.');
      const response = await apiRequest(`/admin/student-import/preview?mode=${mode}&year=${selectedYear}`, {
        method: 'POST', body: file,
        headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      });
      setPreview(response.data);
    });
  }
  async function save() {
    if (busy || !summary || summary.invalid || summary.unresolved) return;
    const decisions = importDecisions(preview.rows, choices);
    if (!(await confirm({
      title: 'Simpan hasil impor?',
      message: `${summary.created} siswa baru, ${summary.updated} pembaruan, dan ${summary.skipped} baris dilewati. Data siswa pada baris yang dilewati tetap dipertahankan. Username dan kata sandi akun lama tidak diubah.`,
      accept: 'Simpan impor',
    }))) return;
    await run(async () => {
      const response = await apiRequest(`/admin/student-import/${preview.batch_id}/commit`, {
        method: 'POST', body: { konfirmasi: true, decisions },
      });
      setResult(response.data);
      onSaved();
    });
  }
  async function saveEdit() {
    if (!editing || busy) return;
    await run(async () => {
      const response = await apiRequest(`/admin/student-import/${preview.batch_id}/rows/${editing.line}`, {
        method: 'PATCH', body: Object.fromEntries(Object.entries(editing.values).filter(([key, value]) => key !== 'kata_sandi_awal' || value)),
      });
      setPreview(response.data);
      setChoices({});
      setEditing(null);
    });
  }

  return <Modal title="Impor Siswa dari Excel" onClose={onClose} busy={busy} wide={Boolean(preview)}>
    <p>Gunakan template .xlsx, maksimal 1.000 siswa/5 MB. NISN disimpan sebagai teks. Periksa dan ubah isian baris bila perlu sebelum menyimpan.</p>
    {error && <p role="alert" className="form-error">{error}</p>}
    {result ? <div role="status">
      <h3>Impor selesai</h3>
      <p>{result.created} baru · {result.updated} diperbarui · {result.skipped} dilewati</p>
      <Button onClick={onClose}>Selesai</Button>
    </div> : <>
      <div className="admin-form-grid">
        <label className="admin-field">Mode<select disabled={busy} value={mode} onChange={e => { setMode(e.target.value); clearPreview(); }}>
          <option value="ADD">Tambah siswa baru</option><option value="UPDATE">Perbarui data siswa</option>
        </select></label>
        <label className="admin-field">Tahun ajaran untuk penempatan kelas<select value={selectedYear} disabled={busy} onChange={e => { setSelectedYear(e.target.value); clearPreview(); }}>
          <option value="">Tanpa penempatan kelas</option>{years.map(y => <option key={y.id} value={y.id}>{y.nama}</option>)}
        </select></label>
        <label className="admin-field">File Excel<input type="file" accept=".xlsx" disabled={busy} onChange={e => { setFile(e.target.files[0] || null); clearPreview(); }}/></label>
      </div>
      <div className="form-actions">
        <Button disabled={busy} onClick={template}>Unduh template</Button>
        <Button className="primary" disabled={busy || !file} onClick={inspectFile}>{busy ? 'Memproses…' : 'Periksa file'}</Button>
      </div>
      {preview && <>
        <p className="muted">Lewati baris hanya mengabaikan baris dari file ini, bukan menghapus siswa. Baris dapat diubah di pratinjau dan akan diperiksa ulang oleh server.</p>
        <p role="status" aria-live="polite">{summary.created} akan ditambahkan · {summary.updated} akan diperbarui · {summary.skipped} dilewati · {summary.unresolved} konflik belum dipilih · {summary.invalid} bermasalah</p>
        <TableFrame label="Pratinjau impor siswa" className="student-import-preview">
          <table><thead><tr><th>Baris</th><th>NISN / nama</th><th>Hasil pemeriksaan</th><th>Perubahan / keterangan</th><th>Tindakan</th></tr></thead><tbody>
            {preview.rows.slice(page * 20, (page + 1) * 20).map(row => <tr key={row.line}>
              <td>{row.line}</td><td>{row.nisn}<br/>{row.name}</td>
              <td>{importStatusLabels[row.status]}</td>
              <td>{row.errors.join('; ')}{row.changes.map(change => <div key={change.field}>
                <strong>{fieldLabels[change.field] || change.field}:</strong> {change.before ?? '—'} → {change.after ?? '—'}
              </div>)}</td>
              <td>{row.allowed_actions?.length ? <select aria-label={`Tindakan baris ${row.line}`} disabled={busy} value={chosenAction(row, choices)} onChange={e => setChoices(previous => ({ ...previous, [row.line]: e.target.value }))}>
                {row.status === 'CONFLICT' && <option value="">Pilih tindakan</option>}
                <option value="APPLY">{row.status === 'NEW' ? 'Impor siswa baru' : 'Gunakan perubahan dari file'}</option>
                <option value="SKIP">Lewati baris</option>
              </select> : <span className="muted">{row.status === 'ERROR' ? 'Perbaiki baris' : 'Tidak ada perubahan'}</span>} <Button disabled={busy} onClick={() => setEditing({ line: row.line, values: { ...row.values, kata_sandi_awal: '' } })}>Ubah</Button></td>
            </tr>)}
          </tbody></table>
        </TableFrame>
        {editing && <section className="card"><h3>Ubah baris {editing.line}</h3><div className="admin-form-grid">{['nisn', 'nama', 'nis', 'jenis_kelamin', 'agama', 'identitas_login', 'email', 'telepon', 'kelas', 'tanggal_masuk', 'kata_sandi_awal'].map(key => <label className="admin-field" key={key}>{fieldLabels[key] || key.replaceAll('_', ' ')}{key === 'kata_sandi_awal' ? <PasswordInput value={editing.values[key] ?? ''} onChange={event => setEditing(current => ({ ...current, values: { ...current.values, [key]: event.target.value } }))} /> : <input type="text" value={editing.values[key] ?? ''} onChange={event => setEditing(current => ({ ...current, values: { ...current.values, [key]: event.target.value } }))} />}</label>)}</div><p className="muted">Kata sandi lama tidak ditampilkan atau diubah. Isi kata sandi awal hanya untuk siswa baru bila diperlukan.</p><div className="form-actions"><Button onClick={() => setEditing(null)}>Batal</Button><Button className="primary" disabled={busy} onClick={saveEdit}>Periksa perubahan</Button></div></section>}
        <div className="form-actions">
          <Button disabled={page === 0 || busy} onClick={() => setPage(p => p - 1)}>Sebelumnya</Button>
          <span>{page + 1} / {Math.max(1, Math.ceil(preview.rows.length / 20))}</span>
          <Button disabled={(page + 1) * 20 >= preview.rows.length || busy} onClick={() => setPage(p => p + 1)}>Berikutnya</Button>
          <Button className="primary" disabled={busy || summary.invalid > 0 || summary.unresolved > 0} onClick={save}>Simpan impor</Button>
        </div>
      </>}
    </>}
  </Modal>;
}
