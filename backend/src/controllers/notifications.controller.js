const { Op } = require('sequelize');
const { models } = require('../models');
const fail = require('../utils/api-error');
const { resolveChildContext, jakartaDate, fmtDate, fmtTime, fmtDateLong } = require('./parent/helpers');
const id = value => {
  if (!/^[1-9]\d*$/.test(String(value)) || !Number.isSafeInteger(Number(value))) throw fail(422, 'VALIDATION_ERROR', 'ID notifikasi atau anak tidak valid.');
  return Number(value);
};
async function scope(req, kind) {
  if (req.authPlatform !== 'mobile' || req.user.kind !== kind) throw fail(403, 'FORBIDDEN', 'Notifikasi tidak tersedia untuk akun ini.');
  let children = [], selected = null;
  if (kind === 'orang_tua') {
    if (req.query.child_id !== undefined) id(req.query.child_id);
    ({ children } = await resolveChildContext(req));
    if (req.query.child_id) selected = children.find(c => c.id === Number(req.query.child_id));
  }
  const where = { [kind === 'siswa' ? 'id_siswa' : 'id_orang_tua']: req.user.id };
  const context = kind === 'siswa' ? { [Op.or]: [{ id_siswa_terkait: req.user.id }, { id_siswa_terkait: null }] } : selected ? { id_siswa_terkait: selected.id } : { [Op.or]: [{ id_siswa_terkait: { [Op.in]: children.map(c => c.id) } }, { id_siswa_terkait: null }] };
  return { children, selected, where, include: [{ model: models.notifikasi, as: 'notifikasi', required: true, where: context }] };
}
async function visible(req, kind) {
  const context = await scope(req, kind);
  const rows = await models.penerima.findAll({ where: context.where, include: context.include, order: [[{ model: models.notifikasi, as: 'notifikasi' }, 'waktu_dibuat', 'DESC'], ['id','DESC']] });
  return { ...context, rows };
}
function isUrgent(n, kind) {
  const type = String(n.jenis || '').toUpperCase();
  const title = String(n.judul || '');
  const body = String(n.isi || '');
  if (type === 'PRESENSI') return /\b(ALFA|TERLAMBAT)\b/i.test(body);
  if (type === 'PENANGANAN') return true;
  if (kind === 'siswa') {
    if (type === 'EKSKUL') return true;
    if (type === 'TUGAS_EKSKUL') return !/berakhir/i.test(title);
  }
  return false;
}
function item(row, children, kind) {
  const n = row.notifikasi;
  const child = children.find(c => c.id === n.id_siswa_terkait);
  return { id: row.id, notif_id: n.id, title: n.judul, description: n.isi, category: n.jenis.toUpperCase(), type: n.jenis,
    child_id: n.id_siswa_terkait, child_name: child?.name || null, unread: !row.waktu_dibaca, urgent: isUrgent(n, kind),
    time_ago: jakartaDate(n.waktu_dibuat) === jakartaDate() ? fmtTime(n.waktu_dibuat) : fmtDate(n.waktu_dibuat),
    target: n.tujuan ? { kind: n.tujuan, id: n.identitas_tujuan, child_id: n.id_siswa_terkait } : null };
}
module.exports = kind => ({
  notifications: async (req, res) => {
    const { rows, children, selected } = await visible(req, kind);
    const groups = new Map(), types = new Map();
    let urgentUnreadCount = 0;
    for (const row of rows) {
      const date = jakartaDate(row.notifikasi.waktu_dibuat);
      const label = date === jakartaDate() ? 'Hari Ini' : fmtDate(row.notifikasi.waktu_dibuat);
      if (!groups.has(date)) groups.set(date, { group_name: label, date_label: label, items: [] });
      const mapped = item(row, children, kind);
      if (mapped.unread && mapped.urgent) urgentUnreadCount += 1;
      groups.get(date).items.push(mapped);
      types.set(row.notifikasi.jenis, (types.get(row.notifikasi.jenis) || 0) + 1);
    }
    res.set('Cache-Control','no-store').json({ data: { children, child_name: selected?.name || null, unread_count: rows.filter(r => !r.waktu_dibaca).length,
      urgent_unread_count: urgentUnreadCount,
      filter_tabs: [{ key:'all',label:'Semua',count:rows.length }, ...[...types].map(([key,count]) => ({key,label:key.replaceAll('_',' '),count}))], groups:[...groups.values()] } });
  },
  notificationDetail: async (req, res) => {
    const s = await scope(req, kind);
    const row = await models.penerima.findOne({ where: { ...s.where, id: id(req.params.id) }, include: s.include });
    if (!row) throw fail(404, 'NOT_FOUND', 'Notifikasi tidak tersedia dalam kewenangan Anda.');
    if (!row.waktu_dibaca) await row.update({ waktu_dibaca: new Date() });
    const n = row.notifikasi;
    res.set('Cache-Control','no-store').json({ data: { ...item(row,s.children,kind), jenis:n.jenis, isi:n.isi, date_time:fmtDateLong(n.waktu_dibuat), time:fmtTime(n.waktu_dibuat), unread:false } });
  },
  markNotificationsRead: async (req, res) => {
    const { rows } = await visible(req, kind);
    const requested = req.body?.id == null ? null : id(req.body.id);
    if (requested && !rows.some(r => r.id === requested)) throw fail(404,'NOT_FOUND','Notifikasi tidak tersedia.');
    const ids = rows.filter(r => !requested || r.id === requested).map(r => r.id);
    if (ids.length) await models.penerima.update({ waktu_dibaca:new Date() }, { where:{ id:{ [Op.in]:ids }, waktu_dibaca:null } });
    res.set('Cache-Control','no-store').json({ data:{ status:'success', message:'Notifikasi berhasil ditandai dibaca.' } });
  }
});
module.exports.visible = visible;
module.exports.isUrgent = isUrgent;
