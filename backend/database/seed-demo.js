'use strict';
const {fs,path,database,models,sequelize,schema,PASSWORD,shift,at,asOf,assertEnvironment,assertPresentationTarget,connection,empty,counts}=require('./demo-utils');
const {hashPassword}=require('../src/utils/security');
const {reconcile}=require('../src/services/badges');
const PDFDocument=require('pdfkit');
const sharp=require('sharp');
const {randomUUID}=require('node:crypto');
const staffNames=['Rina Maharani','Ratna Puspita','Dedi Kurniawan','Arif Rahman','Siti Rahmawati','Fajar Maulana','Budi Santoso','Dewi Lestari','Hendra Saputra','Nadia Putri','Rizki Ramadhan','Intan Permata','Agus Setiawan','Maya Anggraini','Yusuf Hidayat','Fitri Amalia','Andi Prasetyo','Nur Aini','Dimas Saputra','Rani Oktaviani','Eko Prabowo','Lina Marlina','Wahyu Nugroho','Tika Andini'];
const boys=['Naufal','Rafi','Farhan','Fikri','Rizky','Daffa','Ilham','Fauzan','Reza','Akbar','Bagas','Arkan','Hafiz','Aditya','Rayhan'];
const girls=['Alya','Zahra','Nabila','Salma','Aisyah','Nadira','Putri','Salsabila','Amelia','Nisa','Kayla','Dinda','Tiara','Syifa','Laras'];
const maleLast=['Pratama','Saputra','Maulana','Prayoga','Setiawan','Nugroho'];
const femaleLast=['Ramadhani','Lestari','Permatasari','Wulandari','Maharani','Kusumawati'];
const fathers=['Rizal','Herman','Syafrizal','Zulkifli','Hasan','Firman','Bambang','Irfan','Surya','Rahmat','Ferry','Yusri','Ridwan','Faisal','Taufik','Rudi','Beni','Ahmad','Yudi','Dedi','Agus','Hendra','Arman','Doni','Indra','Yanto','Junaidi','Fadli','Rusdi','Heri'];
const mothers=['Marlina','Yuni','Mira','Erna','Leni','Rika','Desi','Lilis','Dewita','Susi'];
async function attachment(title,folder,key){
 await fs.mkdir(folder,{recursive:true});const doc=new PDFDocument({size:'A4',margin:55});const chunks=[];doc.on('data',b=>chunks.push(b));const done=new Promise(r=>doc.on('end',r));
 doc.fontSize(20).text('SIM Kesiswaan SMAN 12 Padang');doc.moveDown().fontSize(15).text(title);doc.moveDown().fontSize(12).text('DOKUMEN DEMO FIKTIF\n\nDibuat untuk demonstrasi aplikasi. Bukan bukti atau catatan siswa yang sebenarnya.');doc.end();await done;await fs.writeFile(path.join(folder,key),Buffer.concat(chunks));
}
async function achievementEvidence(title,name,folder,key){
 await fs.mkdir(folder,{recursive:true});
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="#f8fafc"/><rect x="48" y="48" width="1104" height="704" rx="24" fill="white" stroke="#17365c" stroke-width="10"/><text x="600" y="205" text-anchor="middle" fill="#17365c" font-family="sans-serif" font-size="54" font-weight="bold">SERTIFIKAT PRESTASI</text><text x="600" y="315" text-anchor="middle" fill="#334155" font-family="sans-serif" font-size="38">${name}</text><text x="600" y="415" text-anchor="middle" fill="#17365c" font-family="sans-serif" font-size="30">${title}</text><text x="600" y="600" text-anchor="middle" fill="#a16207" font-family="sans-serif" font-size="28">DOKUMEN FIKTIF UNTUK PRESENTASI</text></svg>`;
 await sharp(Buffer.from(svg)).jpeg({quality:86}).toFile(path.join(folder,key));
}
async function seed({presentation=false,password=PASSWORD}={}){
 if(presentation)assertPresentationTarget(database.database);else assertEnvironment();
 if(typeof password!=='string'||password.length<10||password.length>128)throw Error('Sandi pengisian tidak valid.');
 await empty();
 const day=asOf(),y=Number(day.slice(0,4)),m=Number(day.slice(5,7)),fy=m>=7?y:y-1;
 const yearStart=fy+'-07-01',yearEnd=(fy+1)+'-06-30',start=m>=7?y+'-07-01':y+'-01-01',end=m>=7?y+'-12-31':y+'-06-30';
 if(day<shift(start,70))throw Error('Dataset semester memerlukan sekurangnya 70 hari riwayat. Jalankan pada semester berjalan yang sudah cukup panjang.');
 const identitySet=new Set(),accounts=[],auditRows=[],notify=[];const hash=await hashPassword(password);
 const identity=name=>{const base=name.toLowerCase().replace(/[^a-z ]/g,'').trim().replace(/ +/g,'.');let value=base,n=2;while(identitySet.has(value))value=base+'.'+n++;identitySet.add(value);return value;};
 const last=n=>shift(day,-n);
 await sequelize.transaction(async t=>{
  const add=async(k,v)=>{if(k==='peran'){const existing=await models.peran.findOne({where:{kode:v.kode},transaction:t});if(existing)return existing;}const row=await models[k].create(v,{transaction:t});if(!['guru_peran','peserta','lampiran','lampiran_laporan','penerima'].includes(k)){const sample=Object.fromEntries(Object.entries(v).filter(([key])=>['nama','judul','status','status_verifikasi','status_usulan','jenis','tanggal'].includes(key)));auditRows.push({key:k,id:row.id,time:v.waktu||v.waktu_kejadian||v.tanggal_daftar||(v.tanggal&&v.tanggal<=day?at(v.tanggal):at(day,'08:00:00')),sample});}return row;};
  const bulk=async(k,rows)=>{for(let i=0;i<rows.length;i+=800)await models[k].bulkCreate(rows.slice(i,i+800),{transaction:t});};
  const roles={};for(const [kode,nama] of [['GURU','Guru'],['ADMIN','Admin'],['KESISWAAN','Kesiswaan'],['KEPALA_SEKOLAH','Kepala Sekolah'],['GURU_BK','Guru BK']])roles[kode]=await add('peran',{kode,nama});
  const teachers=[];
  for(let i=0;i<24;i++){const role=i===0?'ADMIN':i<=2?'KESISWAAN':i===3?'KEPALA_SEKOLAH':i<=5?'GURU_BK':'GURU';const login=identity(i===0?'admin':staffNames[i]);const row=await add('guru',{nama:i===0?'Administrator Sekolah':staffNames[i],identitas_login:login,hash_kata_sandi:hash,id_peran_utama:roles[role].id,identitas_pegawai:'SIM-'+String(1001+i),email:login+'@sekolah.example.invalid',status_akun:'AKTIF'});teachers.push(row);await add('guru_peran',{id_guru:row.id,id_peran:roles[role].id,tanggal_mulai:yearStart});accounts.push({kind:'Guru',name:row.nama,login,role,platform:i<=3?'Web':'Mobile',detail:''});}
  const year=await add('tahun',{nama:fy+'/'+(fy+1),tanggal_mulai:yearStart,tanggal_selesai:yearEnd,aktif:true});
  const odd=await add('semester',{id_tahun_ajaran:year.id,nama:'Ganjil',tanggal_mulai:yearStart,tanggal_selesai:fy+'-12-31'});
  const even=await add('semester',{id_tahun_ajaran:year.id,nama:'Genap',tanggal_mulai:(fy+1)+'-01-01',tanggal_selesai:yearEnd});const sem=m>=7?odd:even;
  const classes=[];for(let i=0;i<6;i++)classes.push(await add('kelas',{id_tahun_ajaran:year.id,nama:['X-1','X-2','XI-1','XI-2','XII-1','XII-2'][i],tingkat:['X','X','XI','XI','XII','XII'][i],status:'AKTIF'}));
  const changeDay=shift(start,45);
  for(let i=0;i<6;i++){if(i===0)await add('wali',{id_guru:teachers[16].id,id_kelas:classes[i].id,tanggal_mulai:yearStart,tanggal_selesai:shift(changeDay,-1)});await add('wali',{id_guru:teachers[6+i].id,id_kelas:classes[i].id,tanggal_mulai:i===0?changeDay:yearStart});accounts[6+i].detail='Wali kelas '+classes[i].nama;}
  const students=[];
  for(let i=0;i<180;i++){const name=(i%2?girls:boys)[Math.floor(i%30/2)]+' '+(i%2?femaleLast:maleLast)[Math.floor(i/30)],login=identity(name);const row=await add('siswa',{nama:name,jenis_kelamin:i%2?'P':'L',agama:i%15===14?'KRISTEN':'ISLAM',nisn:String(9900000001+i),nis:String(260001+i),identitas_login:login,hash_kata_sandi:hash,status_siswa:'AKTIF',status_akun:'AKTIF'});students.push(row);accounts.push({kind:'Siswa',name,login,role:'SISWA',platform:'Mobile',detail:classes[Math.floor(i/30)].nama});}
  const moved=new Set([0,30,60,90,120,150]);
  for(let i=0;i<180;i++){const ci=Math.floor(i/30);if(moved.has(i))await add('riwayat_kelas',{id_siswa:students[i].id,id_kelas:classes[ci^1].id,tanggal_mulai:yearStart,tanggal_selesai:shift(changeDay,-1)});await add('riwayat_kelas',{id_siswa:students[i].id,id_kelas:classes[ci].id,tanggal_mulai:moved.has(i)?changeDay:yearStart});}
  const familyForStudent=new Map(),parents=[];let childIndex=0;
  for(let f=0;f<150;f++){const kids=students.slice(childIndex,childIndex+(f<30?2:1));childIndex+=kids.length;
   for(let parentNo=0;parentNo<(f<10?2:1);parentNo++){const name=parentNo===0?fathers[f%30]+' '+maleLast[Math.floor(f/30)%6]:mothers[f]+' '+femaleLast[f%6];const login=identity(name);const row=await add('orang_tua',{nama:name,identitas_login:login,hash_kata_sandi:hash,email:login+'@keluarga.example.invalid',status_akun:'AKTIF'});parents.push(row);accounts.push({kind:'Orang Tua',name,login,role:'ORANG_TUA',platform:'Mobile',detail:'Orang tua/wali: '+kids.map(x=>x.nama).join(', ')});
    for(const kid of kids){await add('hubungan',{id_orang_tua:row.id,id_siswa:kid.id,jenis_hubungan:parentNo===0?'AYAH':'IBU',tanggal_mulai:yearStart});if(!familyForStudent.has(kid.id))familyForStudent.set(kid.id,[]);familyForStudent.get(kid.id).push(row.id);}
   }
  }
  // Historical school sessions only; today's sessions are reserved for a live demo.
  let dayIndex=0;for(let d=start;d<day;d=shift(d,1)){const weekday=new Date(d+'T12:00:00Z').getUTCDay();if(weekday===0||weekday===6)continue;
   for(const type of ['PAGI','ZUHUR']){const session=await add('sesi',{id_semester:sem.id,id_guru_pembuka:teachers[6+dayIndex%18].id,jenis_sesi:type,tanggal:d,waktu_buka:at(d,type==='PAGI'?'06:30:00':'12:00:00'),waktu_tutup:at(d,type==='PAGI'?'08:00:00':'13:30:00'),status:'DITUTUP',aturan_zuhur_baru:type==='ZUHUR',zuhur_finalisasi_pada:type==='ZUHUR'?at(d,'13:30:00'):null});
    if(type==='ZUHUR')await bulk('peserta_zuhur',students.filter(s=>s.agama==='ISLAM').map(s=>({id_sesi_presensi_sekolah:session.id,id_siswa:s.id})));
    const rows=[];for(let i=0;i<180;i++){if(type==='ZUHUR'&&students[i].agama!=='ISLAM')continue;if(type==='PAGI'&&i>=170&&d>=last(5)&&(i+dayIndex)%4===0)continue;const n=(i*17+dayIndex*13+(type==='ZUHUR'?3:0))%100;const status=i<24?'HADIR':type==='ZUHUR'?(students[i].jenis_kelamin==='P'&&n<4?'PENGECUALIAN_SAH':n<10?'TIDAK_SALAT':'HADIR'):n<4?'SAKIT':n<8?'IZIN':n<10?'ALFA':'HADIR';rows.push({id_sesi_presensi_sekolah:session.id,id_siswa:students[i].id,id_guru_pencatat:teachers[6+dayIndex%18].id,status_kehadiran:status,waktu_presensi:status==='HADIR'?at(d,type==='PAGI'?'07:00:00':'12:20:00'):null,metode:'MANUAL',keterangan:status==='HADIR'?null:'Catatan kehadiran fiktif untuk demonstrasi'});}
    await bulk('presensi',rows);
   }dayIndex++;
  }
  const clubNames=['Pramuka','Futsal','Paskibra','PMR','Seni Musik','KIR'],sizes=[50,30,24,28,25,24],coachIndex=[6,7,12,13,14,15];
  const clubs=[],periods=[],membersByClub=[],meetings=[];
  const beginMember=shift(start,7);
  for(let c=0;c<6;c++){
   const club=await add('ekskul',{nama:clubNames[c],deskripsi:['Latihan kepramukaan dan kepemimpinan.','Pembinaan olahraga futsal dan kerja sama tim.','Latihan baris-berbaris dan upacara sekolah.','Pendidikan pertolongan pertama dan kegiatan kemanusiaan.','Latihan vokal, ansambel, dan penampilan seni.','Penelitian sederhana dan karya ilmiah remaja.'][c],status:'AKTIF'});clubs.push(club);
   const period=await add('periode_ekskul',{id_ekstrakurikuler:club.id,id_tahun_ajaran:year.id,kapasitas:[60,30,30,35,30,24][c],pendaftaran_mulai:at(start,'08:00:00'),pendaftaran_selesai:at(c===3?last(4):end,'16:00:00'),status_pendaftaran:c===3?'DITUTUP':'DIBUKA',status_kegiatan:'AKTIF'});periods.push(period);
   if(c===0)await add('pembina',{id_guru:teachers[17].id,id_periode_ekstrakurikuler:period.id,tanggal_mulai:yearStart,tanggal_selesai:shift(changeDay,-1)});
   await add('pembina',{id_guru:teachers[coachIndex[c]].id,id_periode_ekstrakurikuler:period.id,tanggal_mulai:c===0?changeDay:yearStart});accounts[coachIndex[c]].detail+=(accounts[coachIndex[c]].detail?'; ':'')+'Pembina '+club.nama;
   const list=[];
   for(let j=0;j<sizes[c];j++){const si=(c*23+j)%180,s=students[si];await add('pendaftaran',{id_siswa:s.id,id_periode_ekstrakurikuler:period.id,tanggal_daftar:at(shift(start,3)),status_keputusan:'DITERIMA',id_guru_pemeriksa:teachers[c===0?17:coachIndex[c]].id,tanggal_keputusan:at(beginMember),alasan:'Diterima berdasarkan ketersediaan tempat dan minat siswa.'});const member=await add('anggota',{id_siswa:s.id,id_periode_ekstrakurikuler:period.id});
    const spans=[];if(j===0&&c===0){spans.push([beginMember,last(28)]);spans.push([last(14),null]);}else spans.push([beginMember,j===0&&c===4?last(10):null]);
    for(const [from,to]of spans)await add('masa',{id_keanggotaan_ekstrakurikuler:member.id,tanggal_mulai:from,tanggal_selesai:to,alasan_berakhir:to?'Mengakhiri masa keanggotaan atas permintaan siswa.':null});
    if(j===0&&c===0)await add('pendaftaran',{id_siswa:s.id,id_periode_ekstrakurikuler:period.id,tanggal_daftar:at(last(16)),status_keputusan:'DITERIMA',id_guru_pemeriksa:teachers[coachIndex[c]].id,tanggal_keputusan:at(last(14)),alasan:'Bergabung kembali setelah masa keanggotaan sebelumnya berakhir.'});
    list.push({member,student:s,spans});
   }membersByClub.push(list);
   const active=(item,d)=>item.spans.some(([from,to])=>from<=d&&(!to||to>d));
   const manager=await add('pengurus_pendaftaran',{id_keanggotaan_ekstrakurikuler:list[1].member.id,id_guru_pemberi:teachers[coachIndex[c]].id,waktu_mulai:at(last(20))});
   for(let j=0;j<8;j++){const s=students[(c*23+sizes[c]+j)%180];const rejected=j>=6;const reg=await add('pendaftaran',{id_siswa:s.id,id_periode_ekstrakurikuler:period.id,tanggal_daftar:at(last(6-j%3)),status_keputusan:rejected?'DITOLAK':'MENUNGGU',id_guru_pemeriksa:rejected?teachers[coachIndex[c]].id:null,tanggal_keputusan:rejected?at(last(2)):null,alasan:rejected?'Jadwal latihan berbenturan; siswa dipersilakan memilih kegiatan lain.':null});
    if(j<3)await add('tinjauan_pendaftaran',{id_pendaftaran_ekstrakurikuler:reg.id,id_pengurus_pendaftaran:manager.id,waktu:at(last(2)),rekomendasi:j===2?'TOLAK':'TERIMA',catatan:j===2?'Perlu konfirmasi kesesuaian jadwal.':'Data pendaftaran sudah lengkap; menunggu keputusan Pembina.'});
   }
   let index=0;for(let d=beginMember;d<=shift(day,14)&&d<=yearEnd;d=shift(d,1)){if(new Date(d+'T12:00:00Z').getUTCDay()!==(c%5)+1)continue;const future=d>=day,cancel=index%9===6;const holder=c===0&&d<changeDay?teachers[17]:teachers[coachIndex[c]];
    const studentClerk=index%4===0&&active(list[1],d);const meeting=await add('pertemuan',{id_periode_ekstrakurikuler:period.id,tanggal:d,jam_mulai:'15:15:00',jam_selesai:'16:45:00',lokasi:['Lapangan utama','Lapangan futsal','Lapangan upacara','Ruang UKS','Ruang seni','Laboratorium IPA'][c],agenda:['Latihan dasar dan evaluasi kelompok','Latihan rutin dan persiapan penampilan','Diskusi program dan praktik keterampilan'][index%3],status_pertemuan:cancel?'DIBATALKAN':future?'TERJADWAL':'SELESAI',alasan_batal:cancel?'Ruangan atau lapangan digunakan kegiatan sekolah.':null,status_presensi:cancel||future?'BELUM_DIBUKA':'DITUTUP',waktu_buka:!cancel&&!future?at(d,'15:15:00'):null,waktu_tutup:!cancel&&!future?at(d,'16:45:00'):null,id_guru_pembuka:!cancel&&!future&&!studentClerk?holder.id:null,id_guru_penutup:!cancel&&!future&&!studentClerk?holder.id:null,id_siswa_pembuka:!cancel&&!future&&studentClerk?list[1].student.id:null,id_siswa_penutup:!cancel&&!future&&studentClerk?list[1].student.id:null});meetings.push(meeting);
    if(!cancel&&(studentClerk||future))await add('pj_pertemuan',{id_pertemuan_ekstrakurikuler:meeting.id,id_keanggotaan_ekstrakurikuler:list[1].member.id,id_guru_pemberi:holder.id,waktu_mulai:at(d>=day?day:d,'08:00:00')});
    if(!cancel&&!future){const rows=[];for(const [j,item]of list.entries()){if(!active(item,d))continue;if(d>=last(10)&&j===sizes[c]-1)continue;rows.push({id_pertemuan_ekstrakurikuler:meeting.id,id_keanggotaan_ekstrakurikuler:item.member.id,id_guru_pencatat:studentClerk?null:holder.id,id_siswa_pencatat:studentClerk?list[1].student.id:null,status_kehadiran:j<5||((j+index)%17)>1?'HADIR':(j+index)%17===0?'IZIN':'SAKIT',waktu_pencatatan:at(d,'15:30:00')});}await bulk('presensi_ekskul',rows);}index++;
   }
  }
  const portfolioDir=path.resolve(process.env.PRESTASI_UPLOAD_DIR||path.join(__dirname,'../storage/prestasi'));
  const reportDir=path.resolve(process.env.PELANGGARAN_UPLOAD_DIR||path.join(__dirname,'../storage/pelanggaran'));
  let firstAchievement=null;
  for(let i=0;i<24;i++){
   const c=i%6,award=i<16,d=last(3+i*3),type=award?'PRESTASI':'KEGIATAN';const external=award&&i%5===0;const title=award?['Juara lomba karya ilmiah pelajar','Finalis festival seni pelajar','Juara turnamen futsal antarsekolah','Penghargaan tim pertolongan pertama'][i%4]+' '+(i+1):['Bakti sosial lingkungan sekolah','Pentas seni semester ganjil','Pelatihan kepemimpinan anggota','Pameran hasil penelitian siswa'][i%4];
   const canceled=i===15;const p=await add('portofolio',{id_periode_ekstrakurikuler:external?null:periods[c].id,id_guru_pencatat:external?teachers[1].id:teachers[c===0&&d<changeDay?17:coachIndex[c]].id,jenis:type,judul:title,tanggal:d,deskripsi:'Catatan kegiatan fiktif yang menunjukkan proses belajar, kerja sama, dan perkembangan keterampilan siswa.',tingkat_prestasi:award?['SEKOLAH','KOTA','PROVINSI'][i%3]:null,hasil_prestasi:award?['Juara I','Juara II','Finalis'][i%3]:null,nama_tim:i%3===0?null:'Tim '+clubNames[c],status_catatan:canceled?'DIBATALKAN':'AKTIF'});
   const eligible=membersByClub[c].filter(x=>x.spans.some(([from,to])=>from<=d&&(!to||to>d))).map(x=>x.student); const entrants=external?[students[i]]:eligible.slice(0,i%3===0?1:5);
   if(i===0)firstAchievement={portfolio:p,student:entrants[0]};
   for(const s of entrants)await add('peserta',{id_portofolio:p.id,id_siswa:s.id});
   const key='demo-'+database.database+'-portofolio-'+p.id+'.pdf';await attachment(title,portfolioDir,key);await add('lampiran',{id_portofolio:p.id,nama_berkas:'Dokumentasi '+title+'.pdf',lokasi_berkas:key,jenis_berkas:'application/pdf',waktu_unggah:at(d,'17:00:00')});
   if(canceled)auditRows.push({key:'portofolio',id:p.id,time:at(shift(d,1)),sample:{status_catatan:'DIBATALKAN'}});
  }
  const submissionTitles=['Finalis Olimpiade Matematika Sekolah','Juara Lomba Menulis Cerpen','Penghargaan Lomba Pidato Bahasa Indonesia','Juara Kompetisi Sains Pelajar','Finalis Festival Seni Daerah','Juara Turnamen Catur Pelajar'];
  for(let i=0;i<7;i++){
   const accepted=i===6,status=i<2?'DRAF':i<5?'MENUNGGU':i===5?'DITOLAK':'DITERIMA';
   const student=accepted?firstAchievement.student:students[70+i],portfolio=accepted?firstAchievement.portfolio:null;
   const title=accepted?portfolio.judul:submissionTitles[i],date=accepted?portfolio.tanggal:last(5+i);
   const key=i===0?null:randomUUID();
   if(key)await achievementEvidence(title,student.nama,portfolioDir,key);
   const created=accepted?last(2):last(3+i),submitted=accepted?last(1):last(2+i),decided=accepted?day:last(1+i);
   const row=await add('pengajuan_prestasi',{id_siswa:student.id,client_request_id:randomUUID(),judul:title,tanggal:date,deskripsi:'Prestasi siswa fiktif untuk memperagakan pengajuan dan pemeriksaan oleh Kesiswaan.',tingkat_prestasi:['SEKOLAH','KOTA','PROVINSI'][i%3],hasil_prestasi:['Juara I','Juara II','Finalis'][i%3],status,waktu_dibuat:at(created,'09:00:00'),waktu_diajukan:status==='DRAF'?null:at(submitted,'10:00:00'),nama_berkas:key?'Sertifikat Prestasi.jpg':null,lokasi_berkas:key,jenis_berkas:key?'image/jpeg':null,waktu_unggah:key?at(created,'09:15:00'):null,id_guru_pemeriksa:['DITERIMA','DITOLAK'].includes(status)?teachers[1].id:null,waktu_keputusan:['DITERIMA','DITOLAK'].includes(status)?at(decided,'11:00:00'):null,catatan_keputusan:status==='DITERIMA'?'Bukti prestasi sesuai dan dapat dicatat.':status==='DITOLAK'?'Bukti perlu diperjelas sebelum dicatat sebagai prestasi sekolah.':null,id_portofolio:portfolio?.id??null});
   if(accepted)await add('lampiran',{id_portofolio:portfolio.id,nama_berkas:row.nama_berkas,lokasi_berkas:key,jenis_berkas:'image/jpeg',waktu_unggah:row.waktu_unggah});
  }
  const categories=[];const ruleVersions=[];
  for(const [i,name]of ['Ketertiban Kelas','Kelengkapan Seragam','Penggunaan Fasilitas','Kepatuhan Tata Tertib','Interaksi dan Kerja Sama','Kebersihan Lingkungan'].entries()){
   const category=await add('kategori',{nama:name,deskripsi:'Pedoman pembinaan melalui klarifikasi, dialog, dan tindak lanjut yang proporsional.',status:'AKTIF'});categories.push(category);
   const old=await add('aturan',{id_kategori_pelanggaran:category.id,nomor_versi:1,ketentuan:'Guru mencatat kejadian, memeriksa konteks, dan memberikan pembinaan awal. Tidak menggunakan poin atau sanksi otomatis.',berlaku_mulai:yearStart,berlaku_sampai:i===0?shift(changeDay,-1):null});
   const current=i===0?await add('aturan',{id_kategori_pelanggaran:category.id,nomor_versi:2,ketentuan:'Lakukan klarifikasi, libatkan wali kelas jika perlu, dan catat evaluasi tindak lanjut. Pendampingan BK mengikuti kebutuhan siswa.',berlaku_mulai:changeDay}):old;ruleVersions.push(current);
  }
  const reports=[];
  for(let i=0;i<42;i++){
   const si=30+i%50,s=students[si],d=last(1+i%30),status=i<10?'MENUNGGU':i<16?'DITOLAK':'TERVERIFIKASI';
   const report=await add('laporan',{id_siswa:s.id,id_versi_aturan_penanganan:ruleVersions[i%6].id,id_guru_pelapor:teachers[6+i%18].id,waktu_kejadian:at(d,'09:30:00'),uraian:['Siswa belum menyiapkan perlengkapan pembelajaran saat kegiatan dimulai.','Siswa menggunakan fasilitas kelas tanpa merapikannya kembali.','Siswa belum mengikuti kesepakatan kerja kelompok dan memerlukan klarifikasi.','Siswa belum melengkapi atribut seragam sesuai kegiatan sekolah.'][i%4],tempat_kejadian:['Ruang kelas','Perpustakaan','Lapangan sekolah','Laboratorium'][i%4],status_verifikasi:status,id_guru_pemeriksa:status==='MENUNGGU'?null:teachers[1+i%2].id,waktu_verifikasi:status==='MENUNGGU'?null:at(d,'11:00:00'),hasil_verifikasi:status==='MENUNGGU'?null:status==='DITOLAK'?'Laporan tidak diteruskan karena hasil klarifikasi berbeda.':'Kejadian telah diklarifikasi dan ditindaklanjuti sesuai pedoman.',status_tindak_lanjut:status==='TERVERIFIKASI'&&i%3===0?'SELESAI':'BELUM_DITANGANI'});reports.push(report);
   if(status==='TERVERIFIKASI')notify.push({student:s.id,time:at(d,'11:00:00'),type:'PENANGANAN',title:'Laporan pelanggaran telah diverifikasi',body:'Laporan anak telah diperiksa. Hubungi wali kelas untuk ringkasan tindak lanjut yang diizinkan.',target:null});
   if(i<8){const key='demo-'+database.database+'-laporan-'+report.id+'.pdf';await attachment('Catatan kejadian dan klarifikasi fiktif',reportDir,key);await add('lampiran_laporan',{id_laporan_pelanggaran:report.id,nama_berkas:'Catatan klarifikasi.pdf',lokasi_berkas:key,jenis_berkas:'application/pdf',waktu_unggah:at(d,'10:00:00')});}
   if(status==='TERVERIFIKASI'&&i%3===0)await add('riwayat',{id_laporan_pelanggaran:report.id,id_guru_pencatat:teachers[6+Math.floor(si/30)].id,jenis:'PEMBINAAN',waktu:at(d,'13:00:00'),ringkasan_diizinkan:'Pembinaan awal telah dilakukan; siswa memahami tindak lanjut dan laporan selesai.',orang_tua_dilibatkan:false});
  }
  for(let i=0;i<18;i++){
   const linked=i<10?reports[16+i]:null,s=linked?students.find(s=>s.id===linked.id_siswa):students[95+i];const bk=teachers[4+i%2],closed=i>=14,d=last(12+i%6);
   const handling=await add('penanganan',{id_siswa:s.id,id_guru_bk_penanggung_jawab:bk.id,tanggal_dibuka:d,sumber_pengajuan:linked?'LAPORAN_PELANGGARAN':'KONSELING',alasan_pembukaan:linked?'Pendampingan lanjutan untuk memahami kebutuhan siswa dan memperbaiki kebiasaan belajar.':'Permintaan pendampingan penyesuaian belajar dan pengembangan diri.',status:closed?'SELESAI':'TERBUKA',ringkasan_diizinkan:closed?'Pendampingan selesai setelah evaluasi bersama.':'Pendampingan sedang berjalan; tindak lanjut dikoordinasikan dengan wali kelas.'});
   if(linked)await linked.update({id_penanganan_siswa:handling.id,status_tindak_lanjut:closed?'SELESAI':'DALAM_PENANGANAN'},{transaction:t});
   const plan=await add('rencana',{id_penanganan_siswa:handling.id,id_guru_penyusun:bk.id,tujuan:'Mengembangkan kebiasaan belajar dan komunikasi yang lebih terarah.',bentuk_kegiatan:'KONSELING_INDIVIDU',jadwal:at(closed?last(7):shift(day,1+i%10),'10:00:00'),rencana_tindak_lanjut:'Evaluasi kebiasaan belajar bersama siswa pada pertemuan berikutnya.',status:closed?'SELESAI':'DIRENCANAKAN',dibagikan_ke_orang_tua:i%2===0});
   await add('riwayat',{id_penanganan_siswa:handling.id,id_guru_pencatat:bk.id,jenis:'ASESMEN',waktu:at(d,'10:30:00'),isi_internal:'Catatan BK fiktif: eksplorasi kebutuhan dan tujuan belajar siswa. Hanya untuk BK yang berwenang.',ringkasan_diizinkan:'Asesmen awal telah dilakukan.',orang_tua_dilibatkan:false});
   await add('riwayat',{id_penanganan_siswa:handling.id,id_rencana_konseling:plan.id,id_guru_pencatat:bk.id,jenis:'RENCANA_KONSELING',waktu:at(shift(d,1)),isi_internal:'Rencana individual dicatat oleh BK.',ringkasan_diizinkan:i%2===0?'Jadwal pendampingan telah disiapkan. Silakan berkoordinasi dengan Guru BK.':null,orang_tua_dilibatkan:i%2===0});
   await add('riwayat',{id_penanganan_siswa:handling.id,id_guru_pencatat:bk.id,jenis:'KONSELING',waktu:at(shift(d,2)),isi_internal:'Catatan konseling fiktif: siswa menyusun target dan langkah belajar sederhana bersama pendamping.',ringkasan_diizinkan:'Pertemuan pendampingan sudah dilaksanakan; evaluasi dilakukan bertahap.',orang_tua_dilibatkan:false});
   if(i%2===0){await add('riwayat',{id_penanganan_siswa:handling.id,id_guru_pencatat:bk.id,jenis:'TINDAK_LANJUT_ORANG_TUA',waktu:at(shift(d,3)),isi_internal:'Koordinasi fiktif dengan keluarga mengenai dukungan kebiasaan belajar.',ringkasan_diizinkan:'Orang tua diundang berkoordinasi mengenai dukungan belajar anak.',orang_tua_dilibatkan:true});notify.push({student:s.id,time:at(shift(d,3)),type:'PENANGANAN',title:'Informasi pendampingan anak',body:'Silakan berkoordinasi dengan Guru BK mengenai jadwal pendampingan anak.',target:handling.id});}
   if(i<12){const state=['MENUNGGU','DISETUJUI','DITOLAK','PERLU_REVISI'][i%4];const proposal=await add('riwayat',{id_penanganan_siswa:handling.id,id_guru_pencatat:bk.id,jenis:i%2===0?'USULAN_ESKALASI':'USULAN_RUJUKAN',waktu:at(shift(d,4)),ringkasan_diizinkan:i%2===0?'Memerlukan koordinasi tindak lanjut dengan Kesiswaan.':'Memerlukan peninjauan dukungan pendampingan dari layanan terkait.',isi_internal:'Evaluasi pendukung fiktif hanya untuk BK.',orang_tua_dilibatkan:false,status_usulan:state});
    if(state!=='MENUNGGU')await add('riwayat',{id_penanganan_siswa:handling.id,id_riwayat_acuan:proposal.id,id_guru_pencatat:teachers[1].id,jenis:state==='PERLU_REVISI'?'RESPONS':'KEPUTUSAN',waktu:at(shift(d,5)),hasil_keputusan:state==='DISETUJUI'?'SETUJUI':state==='DITOLAK'?'TOLAK':'MINTA_REVISI',alasan_keputusan:state==='PERLU_REVISI'?'Lengkapi ringkasan tujuan dan hasil tindak lanjut awal.':'Keputusan berdasarkan ringkasan kebutuhan dan kewenangan penanganan.',arahan_tindak_lanjut:'Koordinasikan langkah berikutnya dan catat hasil evaluasi.',orang_tua_dilibatkan:false});
   }
   if(closed)await add('riwayat',{id_penanganan_siswa:handling.id,id_guru_pencatat:bk.id,jenis:'PENUTUPAN',waktu:at(last(2)),isi_internal:'Evaluasi penutupan fiktif telah dilakukan.',ringkasan_diizinkan:'Pendampingan selesai; siswa dapat menghubungi wali kelas jika memerlukan dukungan.',orang_tua_dilibatkan:true});
  }
  const definitions=[
   ['Langkah Pagi','sun','PRESENSI_SEKOLAH','AKUMULASI',[10,40,100],'PAGI'],
   ['Konsisten Beribadah','school','PRESENSI_SEKOLAH','BERUNTUN',[5,15,30],'ZUHUR'],
   ['Kehadiran Satu Semester','calendar','PRESENSI_SEKOLAH','PERSENTASE',[80,90,95],'PAGI'],
   ['Aktif Berlatih','sports','PRESENSI_EKSKUL','AKUMULASI',[3,10,20]],
   ['Jejak Prestasi','trophy','PRESTASI','AKUMULASI',[1,3,5]],
   ['Berkarya Bersama','palette','KEGIATAN','AKUMULASI',[1,2,4]],
   ['Jelajah Minat','users','KEANGGOTAAN_EKSKUL','AKUMULASI',[1,2,3]],
   ['Tumbuh Disiplin','shield','PELANGGARAN','HARI_TANPA_PELANGGARAN',[7,30,60]],
  ];
  for(const [name,icon,source,method,targets,type]of definitions){const badge=await add('badge',{nama:name,deskripsi:'Pencapaian otomatis berdasarkan '+name.toLowerCase()+'.',ikon:icon,status:'AKTIF'});const version=await add('versi_badge',{id_badge:badge.id,nomor_versi:1,id_semester_mulai:sem.id,status:'AKTIF'});
   for(let i=0;i<targets.length;i++)await add('level',{id_versi_aturan_badge:version.id,urutan:i+1,nama:['Tunas','Berkembang','Teladan'][i],sumber_data:source,cara_hitung:method,target:targets[i],jenis_presensi:type||null,status_kehadiran_yang_dihitung:source.startsWith('PRESENSI_')?'HADIR':null,cakupan_perhitungan:'SEMESTER'});
  }
  // Notifications are linked to real seeded events and only to their permitted recipients.
  const recentSession=await models.sesi.findOne({where:{jenis_sesi:'PAGI'},order:[['tanggal','DESC']],transaction:t});
  for(let i=0;i<180;i++)notify.push({student:students[i].id,time:at(recentSession.tanggal,'07:00:00'),type:'PRESENSI',title:'Presensi sekolah tercatat',body:'Informasi kehadiran anak pada '+recentSession.tanggal+' tersedia pada rekap presensi.',target:recentSession.id});
  for(const [i,n]of notify.entries()){const notification=await add('notifikasi',{jenis:n.type,judul:n.title,isi:n.body,waktu_dibuat:n.time,id_siswa_terkait:n.student,tujuan:n.type,identitas_tujuan:n.target,kunci_kejadian:'demo:'+database.database+':'+i});for(const parent of familyForStudent.get(n.student)||[])await add('penerima',{id_notifikasi:notification.id,id_orang_tua:parent,waktu_dibaca:i%3===0?new Date(n.time.getTime()+3600000):null});}
  for(const e of auditRows){const a=await models.audit.create({id_guru:teachers[0].id,jenis_tindakan:'SEED_DEMO',nama_tabel:schema[e.key].table,identitas_data:String(e.id),waktu:e.time,alasan:'Data fiktif demonstrasi; bukan transaksi pengguna nyata.'},{transaction:t});await bulk('detail_audit',Object.entries(e.sample).map(([key,value])=>({id_audit_perubahan:a.id,nama_atribut:key,nilai_sebelum:null,nilai_sesudah:String(value)})));}
 });
 const result=await reconcile();if(result.skipped)throw Error('Penghitungan badge sedang digunakan proses lain; jalankan badge:recalculate sebelum demo.');
 const totals=await counts();if(totals.guru!==24||totals.siswa!==180||totals.orang_tua!==160||totals.kelas!==6||totals.pencapaian===0)throw Error('Jumlah dataset tidak sesuai rancangan.');
 const folder=path.resolve(__dirname,'../storage/demo',database.database);await fs.mkdir(folder,{recursive:true,mode:0o700});
 const quote=v=>'"'+String(v??'').replaceAll('"','""')+'"';
 const rows=presentation?[['Nama','Identitas login','Jenis akun','Peran utama','Platform','Tugas atau keluarga'],...accounts.map(a=>[a.name,a.login,a.kind,a.role,a.platform,a.detail])]:[['Nama','Identitas login','Jenis akun','Peran utama','Platform','Tugas atau keluarga','Sandi demo'],...accounts.map(a=>[a.name,a.login,a.kind,a.role,a.platform,a.detail,password])];
 await fs.writeFile(path.join(folder,'akun-demo.csv'),'\ufeff'+rows.map(row=>row.map(quote).join(',')).join('\r\n'),{mode:0o600});
 await fs.writeFile(path.join(folder,'ringkasan-demo.json'),JSON.stringify({database:database.database,as_of:day,semester:start+' sampai '+end,totals,accounts:accounts.map(({name,login,role,platform,detail})=>({name,login,role,platform,detail}))},null,2),{mode:0o600});
 console.log('Demo selesai: '+totals.siswa+' siswa, '+totals.guru+' pegawai, '+totals.orang_tua+' orang tua, '+totals.pencapaian+' pencapaian badge.');console.log('Daftar akun: '+path.join(folder,'akun-demo.csv'));
 return {folder,totals};
}
async function main(){assertEnvironment();const c=await connection();let locked=false;try{const [[r]]=await c.query('SELECT GET_LOCK(?,0) AS acquired',[database.database+':demo-seed']);if(r.acquired!==1)throw Error('Proses demo lain sedang berjalan.');locked=true;await seed();}finally{if(locked)await c.query('SELECT RELEASE_LOCK(?)',[database.database+':demo-seed']);await c.end();await sequelize.close();}}
module.exports={seed};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
