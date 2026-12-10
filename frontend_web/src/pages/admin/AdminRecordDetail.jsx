import { useEffect, useState } from 'react';
import { apiRequest } from '../../api/client';
import Button from '../../components/Button';
import { LoadingState, StatusBadge } from '../../components/ManagementUi';

function display(value) {
  if (value == null || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Ya' : 'Tidak';
  if (typeof value === 'object') return value.nama || value.nomor_versi && `Versi ${value.nomor_versi}` || `#${value.id}`;
  return String(value);
}

// A selected relation is shown inside its parent's workspace, never as an editor dialog.
export default function AdminRecordDetail({resource, id, spec, parentField, parentId, readOnly, reload, onBack, onEdit, onDelete, onEnd, onReplace}) {
  const [result, setResult] = useState(null), [retry, setRetry] = useState(0);
  const key = `${resource}:${id}:${parentField}:${parentId}:${reload}:${retry}`;
  useEffect(() => {
    const controller = new AbortController();
    apiRequest(`/admin/${resource}/${id}`, {signal: controller.signal}).then(p => {
      if (controller.signal.aborted) return;
      if (parentField && String(p.data[parentField]) !== String(parentId)) throw new Error('Catatan tidak termasuk dalam data yang sedang dibuka.');
      setResult({key, row: p.data});
    }).catch(e => { if (!controller.signal.aborted) setResult({key, error: e.message}); });
    return () => controller.abort();
  }, [resource, id, parentField, parentId, key]);
  const row = result?.key === key ? result.row : null;
  return <section className="admin-record-detail" aria-label={`Detail ${spec?.label || 'data'}`}>
    <div className="card-heading"><h3>Detail {spec?.label || 'data'}</h3><Button onClick={onBack}>Kembali ke daftar</Button></div>
    {result?.key !== key ? <LoadingState/> : result.error ? <div role="alert"><p>{result.error}</p><Button onClick={() => setRetry(n => n + 1)}>Coba Lagi</Button></div> : <>
      <dl className="admin-info-grid">{spec?.fields.map(f => <div key={f.name}><dt>{f.label}</dt><dd>{f.name.startsWith('status') || f.name === 'aktif' ? <StatusBadge value={f.name === 'aktif' ? row[f.name] ? 'AKTIF' : 'NONAKTIF' : row[f.name]}/> : display(f.ref ? row[f.name.slice(3)] || row[f.name] : row[f.name])}</dd></div>)}</dl>
      {readOnly ? <p className="admin-info">Aturan yang berlaku atau sudah digunakan dilindungi. Buat versi baru melalui badge induk.</p> : <div className="form-actions">
        {resource !== 'hubungan' && <Button onClick={() => onEdit(resource, row)}>Ubah</Button>}
        {['riwayat_kelas', 'hubungan', 'wali', 'pembina'].includes(resource) && !row.tanggal_selesai && <Button onClick={() => onEnd(resource, row)}>{resource === 'hubungan' ? 'Akhiri hubungan' : 'Akhiri masa berlaku'}</Button>}
        {['riwayat_kelas', 'wali', 'pembina'].includes(resource) && <Button onClick={() => onReplace(resource, row)}>Ganti</Button>}
        {resource !== 'hubungan' && <Button className="danger-text" onClick={async () => { if (await onDelete(resource, row)) onBack(); }}>Hapus jika belum digunakan</Button>}
      </div>}
    </>}
  </section>;
}
