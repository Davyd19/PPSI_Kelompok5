import { useEffect, useState } from 'react';
import { apiRequest, setAccessToken } from '../api/client';
import Button from './Button';
import PasswordInput from './PasswordInput';
import { Modal } from './ManagementUi';
import { useConfirm } from '../hooks/useConfirm';

export function AccountAvatar({ version, initials, size = 36 }) {
  const [image, setImage] = useState(null);
  useEffect(() => {
    let live = true, url;
    setImage(null);
    if (version) apiRequest('/auth/avatar', { responseType: 'blob' }).then(blob => {
      url = URL.createObjectURL(blob); if (live) setImage(url); else URL.revokeObjectURL(url);
    }).catch(() => {});
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [version]);
  return image ? <img src={image} alt="Foto profil" style={{width:size,height:size,borderRadius:'50%',objectFit:'cover'}}/> : <span aria-label="Avatar inisial">{initials}</span>;
}
export default function SelfProfile({ onClose }) {
  const confirm = useConfirm();
  const [data,setData]=useState(null), [error,setError]=useState(''),[busy,setBusy]=useState(false),[success,setSuccess]=useState(''),[retry,setRetry]=useState(0);
  const [contact,setContact]=useState({email:'',telepon:''}),[password,setPassword]=useState({kata_sandi_lama:'',kata_sandi_baru:'',konfirmasi_kata_sandi:''});
  const update = next => { setData(next); setContact({email:next.email||'',telepon:next.telepon||''}); window.dispatchEvent(new CustomEvent('sim-account-updated',{detail:next})); };
  useEffect(()=>{let live=true;setError('');apiRequest('/auth/profile').then(p=>{if(live){setData(p.data);setContact({email:p.data.email||'',telepon:p.data.telepon||''});}}).catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[retry]);
  async function action(fn,message){if(busy)return;setBusy(true);setError('');setSuccess('');try{await fn();setSuccess(message);}catch(e){setError(e.message);}finally{setBusy(false);}}
  const upload = file => { if(!file)return; action(async()=>{if(file.size>2*1024*1024)throw Error('Foto maksimal 2 MB.');const p=await apiRequest('/auth/avatar',{method:'POST',body:file,headers:{'Content-Type':file.type||'application/octet-stream'}});update(p.data);},'Foto profil diperbarui.'); };
  return <Modal title="Profil Saya" onClose={onClose} busy={busy}>
    {error&&<p className="form-error" role="alert">{error}</p>}{success&&<p role="status">{success}</p>}
    {!data?(error?<Button onClick={()=>setRetry(v=>v+1)}>Coba lagi</Button>:<p>Memuat profil…</p>):<>
      <div className="self-profile-head"><AccountAvatar version={data.avatar_version} initials={data.name.split(' ').slice(0,2).map(n=>n[0]).join('')} size={76}/><div><h3>{data.name}</h3><p>{data.identitas_login} · {data.primary_role?.replaceAll('_',' ')}</p></div></div>
      <div className="ks-actions"><label className="self-photo-picker">Ganti foto<input aria-label="Pilih foto profil" type="file" accept="image/jpeg,image/png" disabled={busy} onChange={e=>{upload(e.target.files[0]);e.target.value='';}}/></label>{data.avatar_version&&<Button disabled={busy} onClick={async()=>{if(await confirm({title:'Hapus foto profil?',message:'Avatar akan kembali menggunakan inisial.',accept:'Hapus',danger:true}))action(async()=>update((await apiRequest('/auth/avatar/remove',{method:'POST',body:{}})).data),'Foto dihapus.');}}>Hapus foto</Button>}</div>
      <p className="muted">Nama resmi, identitas, agama, jenis kelamin, kelas dan peran dikelola Admin. Hubungi Admin jika ada kesalahan.</p>
      <dl>{[['NISN',data.nisn],['NIS',data.nis],['Jenis kelamin',data.jenis_kelamin==='P'?'Perempuan':data.jenis_kelamin==='L'?'Laki-laki':null],['Agama',data.agama],['Kelas',data.classroom]].filter(([,v])=>v).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <form onSubmit={e=>{e.preventDefault();action(async()=>update((await apiRequest('/auth/profile',{method:'PATCH',body:contact})).data),'Kontak diperbarui.');}}><h3>Kontak</h3><div className="admin-form-grid">{['email','telepon'].map(k=><label className="admin-field" key={k}>{k==='email'?'Email':'Telepon'}<input type={k==='email'?'email':'tel'} value={contact[k]} disabled={busy} onChange={e=>setContact({...contact,[k]:e.target.value})}/></label>)}</div><div className="form-actions"><Button className="primary" type="submit" disabled={busy}>Simpan kontak</Button></div></form>
      <form onSubmit={e=>{e.preventDefault();action(async()=>{if(password.kata_sandi_baru!==password.konfirmasi_kata_sandi)throw Error('Konfirmasi kata sandi tidak sama.');const p=await apiRequest('/auth/password',{method:'POST',body:password});setAccessToken(p.data.access_token);window.dispatchEvent(new CustomEvent('sim-account-updated',{detail:{}}));setPassword({kata_sandi_lama:'',kata_sandi_baru:'',konfirmasi_kata_sandi:''});},'Kata sandi diperbarui. Sesi perangkat lain dicabut.');}}><h3>Ganti kata sandi</h3><div className="admin-form-grid">{[['kata_sandi_lama','Kata sandi lama'],['kata_sandi_baru','Kata sandi baru'],['konfirmasi_kata_sandi','Konfirmasi kata sandi baru']].map(([key,label])=><label className="admin-field" key={key}>{label}<PasswordInput required minLength={key==='kata_sandi_lama'?1:10} maxLength={128} autoComplete={key==='kata_sandi_lama'?'current-password':'new-password'} disabled={busy} value={password[key]} onChange={e=>setPassword({...password,[key]:e.target.value})}/></label>)}</div><div className="form-actions"><Button className="primary" type="submit" disabled={busy}>Ganti kata sandi</Button></div></form>
    </>}
  </Modal>;
}
