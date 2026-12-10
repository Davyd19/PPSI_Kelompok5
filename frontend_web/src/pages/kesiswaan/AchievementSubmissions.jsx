import { useEffect, useState } from 'react';
import { apiRequest } from '../../api/client';
import { Modal, RowAction, StatusBadge, Notice, LoadingState } from '../../components/ManagementUi';
import { TableIdentity } from '../../components/TableUi';
import { Rows } from './KesiswaanForms';
import { useConfirm } from '../../hooks/useConfirm';

const base = '/kesiswaan/achievement-submissions';
export default function AchievementSubmissions({ rows, onChange, filtered, onReset }) {
  const [selected, setSelected] = useState(null), [detail, setDetail] = useState(null);
  const [preview, setPreview] = useState(null);
  useEffect(() => () => { if (preview?.url) URL.revokeObjectURL(preview.url); }, [preview]);
  const [error, setError] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false), [retry, setRetry] = useState(0);
  const [message, setMessage] = useState('');
  const confirm = useConfirm();
  useEffect(() => {
    if (selected == null) return;
    const controller = new AbortController();
    apiRequest(`${base}/${selected}`, { signal: controller.signal }).then(r => { setDetail(r.data); setError(''); }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [selected, retry]);
  function open(row) { setDetail(null); setError(''); setNote(''); setMessage(''); setSelected(row.id); }
  async function openPreview() {
    setError('');
    try {
      const blob = await apiRequest(`${base}/${selected}/attachment`, { responseType: 'blob' });
      if (!['image/jpeg', 'image/png'].includes(blob.type)) throw Error('Format bukti tidak dapat ditampilkan.');
      setPreview({ url: URL.createObjectURL(blob), name: detail.nama_berkas || 'Bukti_Prestasi.jpg' });
    } catch (e) { setError(e.message); }
  }
  async function decide(keputusan) {
    if (busy) return;
    if (keputusan === 'TOLAK' && !note.trim()) { setError('Alasan penolakan wajib diisi.'); return; }
    const accepted = await confirm({ title: keputusan === 'TERIMA' ? 'Terima pengajuan prestasi?' : 'Tolak pengajuan prestasi?', subject: detail.judul,
      message: keputusan === 'TERIMA' ? 'Prestasi akan dicatat resmi atas nama Anda untuk siswa pemohon dan menjadi sumber perhitungan badge sesuai aturan.' : 'Siswa akan menerima status ditolak beserta catatan pemeriksa.', accept: 'Catat keputusan', danger: keputusan === 'TOLAK' });
    if (!accepted) return;
    setBusy(true); setError('');
    try {
      const result = await apiRequest(`${base}/${selected}/decision`, { method: 'POST', body: { keputusan, catatan: note } });
      setDetail(previous => ({ ...previous, ...result.data, siswa: previous.siswa }));
      const savedMessage = result.meta?.badge_recalculation === 'pending' ? 'Keputusan tersimpan. Perhitungan badge akan diperbarui otomatis.' : 'Keputusan tersimpan.';
      setMessage(savedMessage);
      onChange(savedMessage);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <>
    <section className="ks-panel ks-table-panel"><div className="ks-panel-heading"><h2>Pengajuan Prestasi Siswa</h2></div>
      <Rows headers={['Siswa / NISN', 'Prestasi', 'Tanggal', 'Status', 'Aksi']} items={rows} filtered={filtered} onReset={onReset} onOpen={open} render={row => <>
        <td><TableIdentity title={row.siswa?.nama} subtitle={row.siswa?.nisn}/></td><td>{row.judul}<small>{row.tingkat_prestasi} · {row.hasil_prestasi}</small></td><td>{row.tanggal}</td><td><StatusBadge value={row.status}/></td>
        <td><RowAction action={row.status === 'MENUNGGU' ? 'review' : 'detail'} label={row.status === 'MENUNGGU' ? 'Tinjau pengajuan' : 'Detail pengajuan'} onClick={() => open(row)}/></td>
      </>}/>
    </section>
    {selected != null && <Modal title="Pengajuan Prestasi" busy={busy} onClose={() => setSelected(null)}>
      <Notice message={error} error onClose={() => setError('')}/>
      <Notice message={message} onClose={() => setMessage('')}/>
      {!detail ? error ? <button onClick={() => setRetry(v => v + 1)}>Coba lagi</button> : <LoadingState/> : <>
        <h3>{detail.judul}</h3><p>{detail.siswa?.nama} · {detail.siswa?.nisn}</p><StatusBadge value={detail.status}/>
        <dl><dt>Tanggal prestasi</dt><dd>{detail.tanggal}</dd><dt>Tingkat</dt><dd>{detail.tingkat_prestasi}</dd><dt>Hasil</dt><dd>{detail.hasil_prestasi}</dd><dt>Deskripsi</dt><dd className="ks-report-text">{detail.deskripsi || 'Tidak ada deskripsi tambahan.'}</dd></dl>
        <button type="button" onClick={openPreview} disabled={busy || !detail.has_attachment}>Lihat bukti foto</button>
        {detail.status === 'MENUNGGU' ? <>
          <label className="ks-field"><span>Catatan pemeriksa (wajib untuk penolakan)</span><textarea rows={3} maxLength={1000} value={note} disabled={busy} onChange={e => setNote(e.target.value)}/></label>
          <footer className="mg-footer"><button type="button" disabled={busy} onClick={() => setSelected(null)}>Batal</button><button type="button" className="mg-danger" disabled={busy} onClick={() => decide('TOLAK')}>Tolak</button><button type="button" className="mg-primary" disabled={busy} onClick={() => decide('TERIMA')}>Terima</button></footer>
        </> : <><p>{detail.catatan_keputusan || 'Pengajuan telah diputuskan.'}</p><p>{detail.pemeriksa?.nama ? `Pemeriksa: ${detail.pemeriksa.nama}` : ''}</p><footer className="mg-footer"><button type="button" onClick={() => setSelected(null)}>Tutup</button></footer></>}
      </>}
    </Modal>}
    {preview && <div className="evidence-preview-backdrop" role="presentation" onClick={() => setPreview(null)}><div className="evidence-preview" role="dialog" aria-modal="true" aria-label={`Pratinjau ${preview.name}`} onClick={event => event.stopPropagation()}><header><strong>{preview.name}</strong><button type="button" onClick={() => setPreview(null)} aria-label="Tutup pratinjau">×</button></header><img src={preview.url} alt={`Bukti ${preview.name}`} /><a href={preview.url} download={preview.name}>Unduh berkas</a></div></div>}
  </>;
}
