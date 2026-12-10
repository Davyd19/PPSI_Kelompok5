module.exports = Object.freeze({
  siswa: require('./student-import-format'),
  guru: ['identitas_pegawai', 'nama', 'identitas_login', 'kata_sandi_awal', 'email', 'telepon'],
  orang_tua: ['identitas_login', 'nama', 'kata_sandi_awal', 'email', 'telepon', 'nisn_anak', 'jenis_hubungan', 'tanggal_mulai'],
});
