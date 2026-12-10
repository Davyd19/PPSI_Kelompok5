import { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import Icon from './Icon';
export default function ReportEvidence({
  id
}) {
  const [items, setItems] = useState([]),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(true),
    [retry, setRetry] = useState(0),
    [preview, setPreview] = useState(null),
    [opening, setOpening] = useState(false);
  useEffect(() => () => {
    if (preview?.url) URL.revokeObjectURL(preview.url);
  }, [preview]);
  useEffect(() => {
    const c = new AbortController();
    apiRequest('/kesiswaan/reports/' + id + '/bukti', {
      signal: c.signal
    }).then(p => setItems(p.data)).catch(e => {
      if (e.name !== 'AbortError') setError(e.message);
    }).finally(() => {
      if (!c.signal.aborted) setLoading(false);
    });
    return () => c.abort();
  }, [id, retry]);
  async function openPreview(item) {
    setOpening(true);
    try {
      const blob = await apiRequest('/kesiswaan/bukti/' + item.id, {
        responseType: 'blob'
      });
      if (!['application/pdf', 'image/jpeg', 'image/png'].includes(blob.type)) throw Error('Format bukti tidak dapat ditampilkan.');
      setPreview({ url: URL.createObjectURL(blob), name: item.nama_berkas, type: blob.type });
    } catch (e) {
      setError(e.message);
    } finally {
      setOpening(false);
    }
  }
  return <section className="ks-panel ks-form-panel"><h2>Bukti Laporan</h2>
    {loading ? <p>Memuat bukti…</p> : error ? <p role="alert">{error} <button type="button" onClick={() => {
        setError('');
        setLoading(true);
        setRetry(n => n + 1);
      }}>Coba lagi</button></p> : items.length ? items.map(item => <button type="button" key={item.id} disabled={opening} onClick={() => openPreview(item)}><Icon name="eye" size={16} /> Lihat {item.nama_berkas}</button>) : <p>Belum ada bukti yang diunggah.</p>}
    {preview && <div className="evidence-preview-backdrop" role="presentation" onClick={() => setPreview(null)}><div className="evidence-preview" role="dialog" aria-modal="true" aria-label={`Pratinjau ${preview.name}`} onClick={event => event.stopPropagation()}><header><strong>{preview.name}</strong><button type="button" onClick={() => setPreview(null)} aria-label="Tutup pratinjau">×</button></header>{preview.type === 'application/pdf' ? <iframe title={preview.name} src={preview.url} /> : <img src={preview.url} alt={`Bukti ${preview.name}`} />}<a href={preview.url} download={preview.name}>Unduh berkas</a></div></div>}
  </section>;
}
