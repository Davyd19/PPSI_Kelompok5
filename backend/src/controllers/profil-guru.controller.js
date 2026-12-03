// Profil akun Guru (aplikasi mobile): lihat data diri & tugas, ubah kontak, ganti kata sandi.
// Nama, NIP, dan identitas login dikelola Admin sehingga hanya dapat dibaca di sini.
const { QueryTypes } = require('sequelize');
const { sequelize, models } = require('../models');
const { today } = require('./auth.controller');

const select = (sql, replacements) => sequelize.query(sql, { type: QueryTypes.SELECT, replacements });

async function view(guruId) {
  const g = await models.guru.unscoped().findByPk(guruId);
  const day = today();
  const active = 'x.tanggal_mulai<=:day AND (x.tanggal_selesai IS NULL OR x.tanggal_selesai>=:day)';
  const [wali, pembina, peran] = await Promise.all([
    select(`SELECT c.nama FROM penugasan_wali_kelas x JOIN kelas c ON c.id=x.id_kelas
      WHERE x.id_guru=:id AND ${active} ORDER BY c.nama`, { id: guruId, day }),
    select(`SELECT DISTINCT e.nama FROM penugasan_pembina x
      JOIN periode_ekstrakurikuler pe ON pe.id=x.id_periode_ekstrakurikuler
      JOIN ekstrakurikuler e ON e.id=pe.id_ekstrakurikuler
      WHERE x.id_guru=:id AND ${active} ORDER BY e.nama`, { id: guruId, day }),
    select(`SELECT p.nama FROM guru g JOIN peran p ON p.id=g.id_peran_utama WHERE g.id=:id`, { id:guruId })
  ]);
  return {
    nama: g.nama,
    nip: g.identitas_pegawai,
    identitas_login: g.identitas_login,
    email: g.email,
    telepon: g.telepon,
    status_akun: g.status_akun,
    peran: peran.map(r => r.nama),
    wali_kelas: wali.map(r => r.nama),
    pembina_ekstrakurikuler: pembina.map(r => r.nama)
  };
}

// GET /guru/profil
exports.show = async (req, res) => {
  res.set('Cache-Control', 'no-store').json({ data: await view(req.user.id) });
};

// POST /guru/profil — Body: { email?, telepon? } (string kosong = hapus).
exports.update=(req,res)=>require('./profile.controller').update(req,res);

// POST /guru/profil/kata-sandi — Body: { kata_sandi_lama, kata_sandi_baru }.
// Semua sesi lain dicabut; perangkat ini menerima sesi baru agar tetap masuk.
exports.changePassword=async(req,res)=>{req.body={...req.body,konfirmasi_kata_sandi:req.body?.kata_sandi_baru};return require('./profile.controller').password(req,res);};
exports.view=view;
