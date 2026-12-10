import { useState } from 'react';
import { apiRequest } from '../../api/client';
import Button from '../../components/Button';
import PasswordInput from '../../components/PasswordInput';
import { Modal } from '../../components/ManagementUi';
import { TableFrame } from '../../components/TableUi';
import { useConfirm } from '../../hooks/useConfirm';
import { importStatusLabels } from './student-import-choices';

const columns = {
  guru: ['identitas_pegawai','nama','identitas_login','email','telepon','kata_sandi_awal'],
  orang_tua: ['identitas_login','nama','email','telepon','nisn_anak','jenis_hubungan','tanggal_mulai','kata_sandi_awal'],
};
const labels = { guru: 'Guru', orang_tua: 'Orang Tua' };
export default function AccountImport({ kind, onClose, onSaved }) {
  const confirm = useConfirm();
  const [mode,setMode] = useState('ADD');
  const [file,setFile] = useState(null);
  const [preview,setPreview] = useState(null);
  const [choice,setChoice] = useState({});
  const [editing,setEditing] = useState(null);
  const [result,setResult] = useState(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const base = `/admin/account-import/${kind}`;
  const clear = () => {setPreview(null);setChoice({});setEditing(null);setResult(null);};
  async function run(fn) { if(busy)return;setBusy(true);setError('');try{await fn();}catch(e){setError(e.message);if(e.status===409)clear();}finally{setBusy(false);} }
  async function template() {await run(async()=>{
    const blob=await apiRequest(`${base}/template`,{responseType:'blob'}),url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=`Template_Impor_${kind}.xlsx`;a.click();URL.revokeObjectURL(url);
  });}
  async function inspect() {await run(async()=>{
    clear();if(!file||file.size>5*1024*1024)throw Error('File .xlsx maksimal 5 MB.');
    const response=await apiRequest(`${base}/preview?mode=${mode}`,{method:'POST',body:file,
      headers:{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}});
    setPreview(response.data);
  });}
  async function saveEdit() {if(!editing)return;await run(async()=>{
    const response=await apiRequest(`${base}/${preview.batch_id}/rows/${editing.line}`,{method:'PATCH',body:editing.values});
    setPreview(response.data);setEditing(null);setChoice({});
  });}
  async function commit() {
    if(!preview||preview.rows.some(row=>row.status==='ERROR'||row.status==='CONFLICT'&&!choice[row.line]))return;
    if(!await confirm({title:'Simpan impor?',message:'Perubahan yang dipilih akan disimpan dalam satu transaksi. Akun lama tidak diganti kata sandinya.',accept:'Simpan impor'}))return;
    await run(async()=>{const decisions=Object.fromEntries(preview.rows.filter(row=>row.status==='CONFLICT').map(row=>[row.line,choice[row.line]]));
      const response=await apiRequest(`${base}/${preview.batch_id}/commit`,{method:'POST',body:{konfirmasi:true,decisions}});
      setResult(response.data);onSaved();});
  }
  return <Modal title={`Impor ${labels[kind]} dari Excel`} onClose={onClose} busy={busy} wide={Boolean(preview)}>
    <p>Unduh template, isi maksimal 1.000 baris, lalu periksa dan ubah data pada pratinjau. Akun yang sudah ada akan ditandai bila ada perubahan.</p>
    {kind==='orang_tua' && <p>Satu baris untuk satu anak. Ulangi username orang tua pada baris berikutnya untuk menghubungkan anak lain.</p>}
    {error && <p role="alert" className="form-error">{error}</p>}
    {result ? <div role="status"><p>Impor selesai: {result.created} akun baru, {result.updated} diperbarui, {result.skipped} dilewati.</p><Button onClick={onClose}>Selesai</Button></div> : <>
      <div className="admin-form-grid"><label className="admin-field">Mode<select value={mode} disabled={busy} onChange={e=>{setMode(e.target.value);clear();}}><option value="ADD">Tambah akun baru</option><option value="UPDATE">Perbarui akun</option></select></label>
        <label className="admin-field">File Excel<input type="file" accept=".xlsx" disabled={busy} onChange={e=>{setFile(e.target.files[0]||null);clear();}}/></label></div>
      <div className="form-actions"><Button onClick={template} disabled={busy}>Unduh template</Button><Button className="primary" onClick={inspect} disabled={busy||!file}>Periksa file</Button></div>
      {preview && <><TableFrame label={`Pratinjau impor ${labels[kind]}`} className="student-import-preview"><table><thead><tr><th>Baris</th><th>Akun</th><th>Status</th><th>Perubahan / masalah</th><th>Tindakan</th></tr></thead><tbody>
        {preview.rows.map(row=><tr key={row.line}><td>{row.line}</td><td>{row.values.nama}<br/>{row.values.identitas_login}</td><td>{importStatusLabels[row.status]}</td>
          <td>{row.errors?.join('; ')}{row.changes?.map(change=><div key={change.field}>{change.field}: {change.before??'—'} → {change.after??'—'}</div>)}</td>
          <td>{row.status==='CONFLICT' && <select aria-label={`Konflik baris ${row.line}`} value={choice[row.line]||''} onChange={e=>setChoice(previous=>({...previous,[row.line]:e.target.value}))}><option value="">Pilih</option><option value="SKIP">Lewati</option><option value="OVERWRITE">Timpa</option></select>}
            <Button disabled={busy} onClick={()=>setEditing({line:row.line,values:{...row.values,kata_sandi_awal:''}})}>Ubah</Button></td></tr>)}</tbody></table></TableFrame>
        {editing && <section className="card"><h3>Ubah baris {editing.line}</h3><div className="admin-form-grid">{columns[kind].map(key=><label key={key} className="admin-field">{key.replaceAll('_',' ')}{key==='kata_sandi_awal'?<PasswordInput value={editing.values[key]??''} onChange={e=>setEditing(current=>({...current,values:{...current.values,[key]:e.target.value}}))}/>:<input type="text" value={editing.values[key]??''} onChange={e=>setEditing(current=>({...current,values:{...current.values,[key]:e.target.value}}))}/>}</label>)}</div>
          <p className="muted">Kata sandi awal tidak ditampilkan kembali. Isi hanya untuk akun baru bila diperlukan.</p><div className="form-actions"><Button onClick={()=>setEditing(null)}>Batal</Button><Button className="primary" onClick={saveEdit} disabled={busy}>Periksa perubahan</Button></div></section>}
        <div className="form-actions"><Button className="primary" onClick={commit} disabled={busy||preview.rows.some(row=>row.status==='ERROR'||row.status==='CONFLICT'&&!choice[row.line])}>Simpan impor</Button></div>
      </>}
    </>}
  </Modal>;
}
