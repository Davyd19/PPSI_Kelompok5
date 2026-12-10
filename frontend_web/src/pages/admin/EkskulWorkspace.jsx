import { useEffect, useRef, useState } from 'react';
import Button from '../../components/Button';
import { EmptyState, LoadingState, Modal, StatusBadge } from '../../components/ManagementUi';
import { TableFrame, TableIdentity, TableToolbar } from '../../components/TableUi';
import { apiRequest } from '../../api/client';
import { useConfirm } from '../../hooks/useConfirm';
import { Editor } from './AdminForms';

const tabs = [['info', 'Informasi'], ['pembina', 'Pembina'], ['agenda', 'Agenda Pertemuan'], ['anggota', 'Anggota']];
const initialMeeting = { tanggal: '', jam_mulai: '', jam_selesai: '', lokasi: '', agenda: '' };
function MeetingForm({ periodId, year, row, onSaved, onClose, registerGuard }) {
  const [values, setValues] = useState(() => Object.fromEntries(Object.keys(initialMeeting).map(k => [k, row?.[k] ?? ''])));
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const lock = useRef(false), confirm = useConfirm();
  const dirty = Object.keys(values).some(k => values[k] !== (row?.[k] ?? ''));
  useEffect(() => {
    registerGuard.current = async () => !busy && (!dirty || await confirm({ title: 'Buang perubahan agenda?', message: 'Isian yang belum disimpan akan dibuang.', accept: 'Buang Perubahan', danger: true }));
    return () => { registerGuard.current = null; };
  }, [busy, dirty, confirm, registerGuard]);
  async function close() { if (await registerGuard.current()) onClose(); }
  async function submit(e) {
    e.preventDefault();
    if (lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try {
      await apiRequest(row ? `/admin/pertemuan-ekskul/${row.id}` : `/admin/periode-ekskul/${periodId}/pertemuan`, {
        method: row ? 'PATCH' : 'POST', body: { ...values, agenda: values.agenda.trim() || null },
      });
      onSaved('Agenda pertemuan berhasil disimpan.');
    } catch (e) { setError(e.message); } finally { lock.current = false; setBusy(false); }
  }
  return <section className="card"><h2>{row ? 'Ubah' : 'Tambah'} Pertemuan</h2><p className="muted">{year.nama} · Presensi tetap dikelola Pembina melalui mobile.</p><form onSubmit={submit}>
    <fieldset disabled={busy} className="mg-form-fields"><div className="admin-form-grid">
      {[
        ['tanggal', 'Tanggal', 'date'], ['jam_mulai', 'Jam mulai', 'time'], ['jam_selesai', 'Jam selesai', 'time'], ['lokasi', 'Lokasi', 'text'],
      ].map(([key, label, type]) => <label className="admin-field" key={key}>{label} *<input type={type} required value={type === 'time' ? values[key].slice(0, 5) : values[key]} min={type === 'date' ? year.tanggal_mulai : undefined} max={type === 'date' ? year.tanggal_selesai : undefined} maxLength={type === 'text' ? 191 : undefined} onChange={e => setValues(v => ({ ...v, [key]: e.target.value }))}/></label>)}
    </div><label className="admin-field">Agenda<textarea maxLength={191} value={values.agenda} onChange={e => setValues(v => ({ ...v, agenda: e.target.value }))}/></label></fieldset>
    {error && <p role="alert" className="form-error">{error}</p>}<div className="form-actions"><Button disabled={busy} onClick={close}>Batal</Button><Button type="submit" className="primary" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan Pertemuan'}</Button></div>
  </form></section>;
}
function Cancellation({ row, onSaved, onClose }) {
  const [reason, setReason] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const lock = useRef(false);
  async function submit(e) {
    e.preventDefault(); if (lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try { await apiRequest(`/admin/pertemuan-ekskul/${row.id}/batal`, { method: 'POST', body: { alasan_batal: reason } }); onSaved('Agenda dibatalkan; riwayat tetap tersedia.'); }
    catch (e) { setError(e.message); } finally { lock.current = false; setBusy(false); }
  }
  return <Modal busy={busy} title="Batalkan pertemuan?" onClose={() => { if (!busy) onClose(); }}><form onSubmit={submit}><p>{row.tanggal} · {row.agenda || row.lokasi}. Pertemuan tidak akan dihapus.</p><label className="admin-field">Alasan pembatalan *<textarea required maxLength={191} value={reason} disabled={busy} onChange={e => setReason(e.target.value)}/></label>{error && <p role="alert">{error}</p>}<div className="form-actions"><Button onClick={onClose} disabled={busy}>Kembali</Button><Button className="danger" type="submit" disabled={busy}>{busy ? 'Menyimpan…' : 'Batalkan Pertemuan'}</Button></div></form></Modal>;
}
export default function EkskulWorkspace({ data, years, year, view, onView, onYear, onBack, onReload, metadata, catalog, registerGuard, tableProps, components }) {
  const UI = components;
  const period = (data.periods || []).find(p => String(p.id_tahun_ajaran) === String(year));
  const yearRow = years.find(y => String(y.id) === String(year));
  const tab = tabs.some(([key]) => key === view) ? view : 'info';
  const [editor, setEditor] = useState(null), [meeting, setMeeting] = useState(null), [cancel, setCancel] = useState(null), [detail, setDetail] = useState(null);
  const [result, setResult] = useState(null), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [page, setPage] = useState(1), [q, setQ] = useState(''), [retry, setRetry] = useState(0);
  const requestKey = `${period?.id || ''}:${tab}:${page}:${q}:${retry}`;
  useEffect(() => {
    if (!period || tab === 'info') return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const path = tab === 'pembina' ? `/admin/periode_ekskul/${period.id}/workspace?group=pembina&page=${page}`
        : `/admin/periode-ekskul/${period.id}/${tab === 'agenda' ? 'pertemuan' : 'anggota'}?page=${page}&limit=10&q=${encodeURIComponent(q)}`;
      apiRequest(path, { signal: controller.signal }).then(p => { if (!controller.signal.aborted) { setResult({ key: requestKey, payload: p }); setError(''); } }).catch(e => { if (!controller.signal.aborted) { setError(e.message); setResult({ key: requestKey }); } });
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [period, tab, page, q, retry, requestKey]);
  function saved(message) { setDetail(null); setEditor(null); setMeeting(null); setCancel(null); setNotice(message); setRetry(n => n + 1); onReload(); }
  function edit(resource, row, fixedValues = {}, preset = {}) { setEditor({ resource, row, fixedValues, preset }); }
  const editing = !!editor || !!meeting;
  const load = result?.key === requestKey ? result.payload : null;
  const group = tab === 'pembina' ? load?.data.relations.find(g => g.resource === 'pembina') : null;
  const rows = group?.rows ?? load?.data ?? [];
  const meta = group || load?.meta;
  const editable = row => row.dapat_diubah === true;
  const selectedMeeting = detail?.periodId === period?.id && tab === 'agenda' ? detail.row : null;
  return <>
    <nav className="admin-breadcrumb"><Button onClick={onBack}>Daftar Ekstrakurikuler</Button><span>{data.row.nama}</span></nav>
    <section className="card admin-profile-head"><div><h2>{data.row.nama}</h2><p>{data.row.deskripsi || 'Kelola informasi, pembina, dan agenda ekstrakurikuler.'}</p><StatusBadge value={data.row.status}/></div><label className="admin-field ekskul-year">Tahun ajaran<select value={year} disabled={editing} onChange={e => { setPage(1); setQ(''); onYear(e.target.value); }}>{years.map(y => <option key={y.id} value={y.id}>{y.nama}{y.aktif ? ' · aktif' : ''}</option>)}</select></label></section>
    {notice && <div className="card" role="status">{notice}</div>}
    <nav className="admin-tabs" aria-label="Detail ekstrakurikuler">{tabs.map(([key, label]) => <Button key={key} disabled={editing} className={tab === key ? 'selected' : ''} aria-pressed={tab === key} onClick={() => { setPage(1); setQ(''); onView(key); }}>{label}</Button>)}</nav>
    {editor ? <Editor key={editor.resource + (editor.row?.id || 'new')} {...editor} spec={metadata[editor.resource]} catalog={catalog} registerGuard={registerGuard} onClose={() => setEditor(null)} onSaved={saved}/> : meeting ? <MeetingForm key={meeting.row?.id || 'new'} periodId={period.id} year={yearRow} row={meeting.row} registerGuard={registerGuard} onClose={() => setMeeting(null)} onSaved={saved}/> : <>
      {tab === 'info' && <section className="card"><div className="card-heading"><h2>Informasi Ekstrakurikuler</h2><div className="form-actions"><Button onClick={() => edit('ekskul', data.row)}>Ubah Informasi</Button><Button className="danger-text" onClick={() => tableProps.onDelete('ekskul', data.row)}>Hapus jika belum digunakan</Button></div></div><dl className="admin-info-grid"><div><dt>Nama</dt><dd>{data.row.nama}</dd></div><div><dt>Deskripsi</dt><dd>{data.row.deskripsi || '—'}</dd></div><div><dt>Status</dt><dd><StatusBadge value={data.row.status}/></dd></div></dl></section>}
      {!period ? <section className="card"><h2>Periode belum tersedia</h2><p>{data.row.nama} belum disiapkan untuk tahun ajaran {yearRow?.nama || 'yang dipilih'}.</p><Button className="primary" disabled={!yearRow} onClick={() => edit('periode_ekskul', null, { id_ekstrakurikuler: data.row.id, id_tahun_ajaran: Number(year) }, { status_pendaftaran: 'DITUTUP', status_kegiatan: 'AKTIF' })}>Siapkan Tahun Ajaran</Button></section> : tab === 'info' ? <section className="card"><div className="card-heading"><h2>Pengaturan {yearRow?.nama}</h2><Button onClick={() => edit('periode_ekskul', period, { id_ekstrakurikuler: data.row.id, id_tahun_ajaran: Number(year) })}>Ubah Pengaturan</Button></div><dl className="admin-info-grid"><div><dt>Kapasitas</dt><dd>{period.kapasitas ?? 'Tanpa batas'}</dd></div><div><dt>Status ekskul tahun ini</dt><dd><StatusBadge value={period.status_kegiatan}/></dd></div><div><dt>Pendaftaran</dt><dd><StatusBadge value={period.status_pendaftaran}/></dd></div><div><dt>Mulai pendaftaran</dt><dd>{period.pendaftaran_mulai ? new Date(period.pendaftaran_mulai).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB' : '—'}</dd></div><div><dt>Akhir pendaftaran</dt><dd>{period.pendaftaran_selesai ? new Date(period.pendaftaran_selesai).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB' : '—'}</dd></div></dl></section> : <section className="card"><div className="card-heading"><h2>{tabs.find(([key]) => key === tab)[1]}</h2>{tab === 'pembina' && <Button className="primary" onClick={() => edit('pembina', null, { id_periode_ekstrakurikuler: period.id }, { tanggal_mulai: yearRow.tanggal_mulai })}>Tambah Pembina</Button>}{tab === 'agenda' && <Button className="primary" onClick={() => setMeeting({ row: null })}>Tambah Pertemuan</Button>}</div>
        {tab !== 'pembina' && <TableToolbar><label className="admin-search">Cari<input aria-label={tab === 'agenda' ? 'Cari agenda atau lokasi' : 'Cari anggota atau NISN'} type="search" value={q} onChange={e => { setQ(e.target.value); setPage(1); }}/></label><Button onClick={() => setRetry(n => n + 1)}>Muat ulang</Button></TableToolbar>}
        {result?.key !== requestKey ? <LoadingState/> : error ? <div role="alert"><p>{error}</p><Button onClick={() => setRetry(n => n + 1)}>Coba Lagi</Button></div> : tab === 'pembina' ? <UI.DataTable {...tableProps} resource="pembina" rows={rows} onEdit={(resource, row) => edit(resource, row, { id_periode_ekstrakurikuler: period.id })} onOpen={tableProps.onOpen}/> : selectedMeeting ? <section className="admin-record-detail"><div className="card-heading"><h3>Detail pertemuan</h3><Button onClick={() => setDetail(null)}>Kembali ke daftar</Button></div><dl className="admin-info-grid">{[['Tanggal', selectedMeeting.tanggal], ['Jam', `${selectedMeeting.jam_mulai.slice(0, 5)}–${selectedMeeting.jam_selesai.slice(0, 5)} WIB`], ['Agenda', selectedMeeting.agenda || '—'], ['Lokasi', selectedMeeting.lokasi], ['Penanggung jawab', selectedMeeting.penanggung_jawab?.berlaku ? selectedMeeting.penanggung_jawab.nama : 'Guru Pembina']].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}<div><dt>Pertemuan</dt><dd><StatusBadge value={selectedMeeting.status_pertemuan}/></dd></div><div><dt>Presensi</dt><dd><StatusBadge value={selectedMeeting.status_presensi}/></dd></div>{selectedMeeting.alasan_batal && <div><dt>Alasan pembatalan</dt><dd>{selectedMeeting.alasan_batal}</dd></div>}</dl><div className="form-actions"><Button disabled={!editable(selectedMeeting)} onClick={() => setMeeting({row: selectedMeeting})}>Ubah pertemuan</Button><Button className="danger-text" disabled={!editable(selectedMeeting)} onClick={() => setCancel(selectedMeeting)}>Batalkan pertemuan</Button></div></section> : <TableFrame label={tab === 'agenda' ? 'Agenda pertemuan' : 'Anggota ekstrakurikuler'}><table><thead><tr>{(tab === 'agenda' ? ['Tanggal / jam', 'Agenda / lokasi', 'Penanggung jawab', 'Pertemuan', 'Presensi', 'Aksi'] : ['Siswa / NISN', 'Keanggotaan', 'Status', 'Aksi']).map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>{!rows.length ? <tr><td colSpan={tab === 'agenda' ? 6 : 4}><EmptyState filtered={!!q}/></td></tr> : rows.map(row => tab === 'agenda' ? <tr key={row.id}><td>{row.tanggal}<small>{row.jam_mulai.slice(0, 5)}–{row.jam_selesai.slice(0, 5)} WIB</small></td><td><TableIdentity title={row.agenda || 'Pertemuan ekstrakurikuler'} subtitle={row.lokasi} onOpen={() => setDetail({row, periodId: period.id})}/>{row.alasan_batal && <small>Alasan: {row.alasan_batal}</small>}</td><td>{row.penanggung_jawab?.berlaku ? row.penanggung_jawab.nama : 'Guru Pembina'}</td><td><StatusBadge value={row.status_pertemuan}/></td><td><StatusBadge value={row.status_presensi}/></td><td><Button onClick={() => setDetail({row, periodId: period.id})}>Detail</Button></td></tr> : <tr key={row.id}><td><TableIdentity title={row.siswa.nama} subtitle={row.siswa.nisn} onOpen={() => tableProps.onOpen('siswa', row.siswa)}/></td><td>{row.masa.length ? row.masa.map(m => <div key={m.id}>{m.tanggal_selesai ? `Berakhir ${m.tanggal_selesai}` : `Aktif sejak ${m.tanggal_mulai}`}{m.alasan_berakhir && <small>{m.alasan_berakhir}</small>}</div>) : 'Belum ada masa keanggotaan'}</td><td><StatusBadge value={row.status}/></td><td><Button onClick={() => tableProps.onOpen('siswa', row.siswa)}>Detail</Button></td></tr>)}</tbody></table></TableFrame>}
        {meta && result?.key === requestKey && !error && !selectedMeeting && <UI.Pager page={page} total={meta.total} totalPages={meta.totalPages} onPage={setPage}/>}
      </section>}
    </>}
    {cancel && <Cancellation row={cancel} onClose={() => setCancel(null)} onSaved={saved}/>}
  </>;
}
