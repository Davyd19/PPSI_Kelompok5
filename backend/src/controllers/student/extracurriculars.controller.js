'use strict';
const { Op } = require('sequelize');
const { models, sequelize } = require('../../models');
const audit = require('../../utils/audit');
const { today } = require('../auth.controller');
const activeMasa = () => ({ tanggal_mulai:{[Op.lte]:today()}, [Op.or]:[{tanggal_selesai:null},{tanggal_selesai:{[Op.gt]:today()}},{tanggal_selesai:today(),alasan_berakhir:null}] });
async function activeMember(member, transaction) { return member && await models.masa.count({where:{id_keanggotaan_ekstrakurikuler:member.id,...activeMasa()},transaction})>0; }
const validId = value => { if(!/^[1-9]\d*$/.test(String(value))||!Number.isSafeInteger(Number(value)))throw fail(422,'VALIDATION_ERROR','ID ekstrakurikuler tidak valid.');return Number(value); };
const fail = require('../../utils/api-error');
const { ensureStudent } = require('./helpers');
// Nilai status di database adalah DIBUKA/DITUTUP (sama dengan Admin dan Pembina).
// Rentang pendaftaran dari Admin (datetime) ikut berlaku bila diisi.
function registrationState(period, now = new Date()) {
  if (!['AKTIF','BERJALAN'].includes(period.status_kegiatan) || (period.ekstrakurikuler && period.ekstrakurikuler.status !== 'AKTIF') || period.status_pendaftaran !== 'DIBUKA') return 'closed';
  const start = period.pendaftaran_mulai ? new Date(period.pendaftaran_mulai) : null;
  const end = period.pendaftaran_selesai ? new Date(period.pendaftaran_selesai) : null;
  if ((start && now < start) || (end && now > end)) return 'outside';
  return 'open';
}

exports.extracurriculars = async (req, res) => {
  ensureStudent(req);

  const periods = await models.periode_ekskul.findAll({
    where: { status_kegiatan: { [Op.in]: ['AKTIF', 'BERJALAN'] } },
    include: [{ model: models.ekskul, as: 'ekstrakurikuler', required: true }],
    order: [['id', 'ASC']],
  });

  if (periods.length === 0) {
    return res.set('Cache-Control', 'no-store').json({
      data: { summary: { enrolled_count: 0, academic_year: '-' }, categories: [], items: [] },
    });
  }

  const memberships = await models.anggota.findAll({ where: { id_siswa: req.user.id } });
  const activeMemberships=(await Promise.all(memberships.map(async m=>await activeMember(m)?m:null))).filter(Boolean);
  // Count every active member, independent of the student reading the catalog.
  // A grouped query avoids one quota query per displayed extracurricular.
  const counts = await models.anggota.findAll({
    attributes: ['id_periode_ekstrakurikuler', [sequelize.fn('COUNT', sequelize.fn('DISTINCT', sequelize.col('KeanggotaanEkstrakurikuler.id'))), 'active_count']],
    where: { id_periode_ekstrakurikuler: { [Op.in]: periods.map(p => p.id) } },
    include: [{ model: models.masa, as: 'masa_id_keanggotaan_ekstrakurikuler', attributes: [], required: true, where: activeMasa() }],
    group: ['id_periode_ekstrakurikuler'], raw: true,
  });
  const activeCounts = new Map(counts.map(row => [row.id_periode_ekstrakurikuler, Number(row.active_count)]));
  const memberPeriodIds = new Set(activeMemberships.map(m=>m.id_periode_ekstrakurikuler));

  const pendingRegs = await models.pendaftaran.findAll({
    where: { id_siswa: req.user.id, status_keputusan: 'MENUNGGU' },
  });
  const pendingPeriodIds = new Set(pendingRegs.map((r) => r.id_periode_ekstrakurikuler));

  const coaches = await models.pembina.findAll({
    where: { id_periode_ekstrakurikuler: { [Op.in]: periods.map((p) => p.id) }, tanggal_mulai:{[Op.lte]:today()},[Op.or]:[{tanggal_selesai:null},{tanggal_selesai:{[Op.gte]:today()}}] },
    include: [{ model: models.guru, as: 'guru', required: false }],
  });
  const coachByPeriod = {};
  for (const c of coaches) {
    if (!coachByPeriod[c.id_periode_ekstrakurikuler]) {
      coachByPeriod[c.id_periode_ekstrakurikuler] = c.guru?.nama ?? null;
    }
  }

  const tahun = await models.tahun.findOne({ where: { aktif: true } });

  const categoryColors = {
    Kepemimpinan: '#0D9488',
    Olahraga: '#F97316',
    'Sains & TI': '#0284C7',
    'Seni & Budaya': '#8B5CF6',
    Kemanusiaan: '#EF4444',
    Kepanduan: '#10B981',
  };

  const items = periods.map((p) => {
    const ekskul = p.ekstrakurikuler;
    const isEnrolled = memberPeriodIds.has(p.id);
    const isPending = pendingPeriodIds.has(p.id);

    const enrolled = activeCounts.get(p.id) || 0;
    const remaining = p.kapasitas != null ? Math.max(0, p.kapasitas - enrolled) : null;

    const tag = isEnrolled
      ? 'Terdaftar'
      : isPending
        ? 'Menunggu Persetujuan'
        : remaining === 0
          ? 'Penuh'
          : remaining != null
            ? `Sisa ${remaining} Kursi`
            : 'Terbuka';

    return {
      id: p.id,
      ekskul_id: ekskul.id,
      name: ekskul.nama,
      category: ekskul.status ?? 'Umum',
      description: ekskul.deskripsi ?? '',
      schedule: null,
      coach: coachByPeriod[p.id] ?? null,
      is_enrolled: isEnrolled,
      is_pending: isPending,
      status: tag,
      tag,
      remaining_seats: remaining,
      capacity: p.kapasitas ?? null,
      registration_open: registrationState(p) === 'open',
      category_color: categoryColors[ekskul.status] ?? '#64748B',
    };
  });

  const categories = ['Semua', 'Diikuti', ...new Set(items.map((i) => i.category).filter(Boolean))];

  res.set('Cache-Control', 'no-store').json({
    data: {
      summary: {
        enrolled_count: memberPeriodIds.size,
        academic_year: tahun?.nama ?? '-',
      },
      categories,
      items,
    },
  });
};

exports.extracurricularDetail = async (req, res) => {
  ensureStudent(req);
  const periodeId = validId(req.params.id);

  const period = await models.periode_ekskul.findByPk(periodeId, {
    include: [{ model: models.ekskul, as: 'ekstrakurikuler', required: true }],
  });
  if (!period) throw fail(404, 'NOT_FOUND', 'Ekstrakurikuler tidak ditemukan.');

  const ekskul = period.ekstrakurikuler;
  const allMembers=await models.anggota.findAll({where:{id_periode_ekstrakurikuler:periodeId}});
  const memberships=(await Promise.all(allMembers.map(m=>activeMember(m)))).filter(Boolean).length;
  const myMembership = await models.anggota.findOne({
    where: { id_siswa: req.user.id, id_periode_ekstrakurikuler: periodeId },
  });
  const isActive = !!(await activeMember(myMembership));
  const myPending = await models.pendaftaran.findOne({
    where: { id_siswa: req.user.id, id_periode_ekstrakurikuler: periodeId, status_keputusan: 'MENUNGGU' },
  });

  const coach = await models.pembina.findOne({
    where: { id_periode_ekstrakurikuler: periodeId, tanggal_selesai: null },
    include: [{ model: models.guru, as: 'guru', required: false }],
  });

  const remaining = period.kapasitas != null ? Math.max(0, period.kapasitas - memberships) : null;
  const regStatus = isActive
    ? 'Sudah Terdaftar'
    : myPending
      ? 'Menunggu Persetujuan'
      : registrationState(period) === 'open'
        ? 'Pendaftaran Terbuka'
        : 'Pendaftaran Tutup';

  res.set('Cache-Control', 'no-store').json({
    data: {
      id: periodeId,
      ekskul_id: ekskul.id,
      title: ekskul.nama,
      subtitle: ekskul.nama,
      school: 'SMAN 12 Padang',
      category: ekskul.status ?? 'Umum',
      coach: coach?.guru?.nama ? `${coach.guru.nama} • Pembina Ekskul` : null,
      stats: {
        active_students: period.kapasitas ? `${memberships} / ${period.kapasitas} Siswa Aktif` : `${memberships} Siswa`,
        track: 'Peminatan',
        accreditation: null,
      },
      description: ekskul.deskripsi ?? null,
      schedule_place: { days_time: null, location: null },
      requirements: [
        'Siswa/i aktif SMAN 12 Padang.',
        'Mengikuti agenda pertemuan yang ditetapkan pembina.',
      ],
      remaining_quota: remaining,
      registration_status: regStatus,
      is_registered: isActive,
      is_pending: !!myPending,
    },
  });
};

exports.registerExtracurricular = async (req, res) => {
  ensureStudent(req);
  const periodeId = validId(req.params.id);

  await sequelize.transaction(async t=>{
    const period=await models.periode_ekskul.findByPk(periodeId,{transaction:t,lock:t.LOCK.UPDATE});
    if(!period)throw fail(404,'NOT_FOUND','Ekstrakurikuler tidak ditemukan.');
    const club=await models.ekskul.findByPk(period.id_ekstrakurikuler,{transaction:t});
    if(!club||club.status!=='AKTIF')throw fail(422,'REG_CLOSED','Ekstrakurikuler tidak aktif.');
    const state=registrationState(period);
    if(state!=='open')throw fail(422,'REG_CLOSED',state==='outside'?'Hari ini di luar masa pendaftaran.':'Pendaftaran ekstrakurikuler tidak dibuka.');
    const existing=await models.anggota.findOne({where:{id_siswa:req.user.id,id_periode_ekstrakurikuler:periodeId},transaction:t});
    if(await activeMember(existing,t))throw fail(409,'ALREADY_ENROLLED','Anda masih menjadi anggota aktif.');
    const pending=await models.pendaftaran.findOne({where:{id_siswa:req.user.id,id_periode_ekstrakurikuler:periodeId,status_keputusan:'MENUNGGU'},transaction:t,lock:t.LOCK.UPDATE});
    if(pending)throw fail(409,'ALREADY_PENDING','Pengajuan Anda sedang menunggu persetujuan.');
    const row=await models.pendaftaran.create({id_siswa:req.user.id,id_periode_ekstrakurikuler:periodeId,tanggal_daftar:new Date(),status_keputusan:'MENUNGGU'},{transaction:t});
    await audit(req,'pendaftaran',row.id,null,row.toJSON(),'DAFTAR_EKSKUL',t);
  });

  res.set('Cache-Control', 'no-store').json({
    data: {
      status: 'success',
      message: 'Pendaftaran Berhasil Diajukan',
      description: 'Pengajuan pendaftaran telah diterima dan menunggu persetujuan Pembina.',
      status_keputusan: 'MENUNGGU',
    },
  });
};
