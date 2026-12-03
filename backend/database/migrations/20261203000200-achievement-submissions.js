const spec = require('./20261203000200-achievement-submissions-schema.json');
module.exports = {
  async up(q, S) {
    const types = { id: S.INTEGER.UNSIGNED, string: S.STRING(191), text: S.TEXT, date: S.DATEONLY, datetime: S.DATE(3) };
    const columns = { id: { type: S.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true, allowNull: false } };
    for (const f of spec.fields) columns[f.name] = { type: types[f.type], allowNull: f.nullable, ...(f.defaultValue ? { defaultValue: f.defaultValue } : {}) };
    await q.createTable(spec.table, columns, { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' });
    for (const [i, fields] of spec.unique.entries()) await q.addIndex(spec.table, fields, { unique: true, name: `uq_pengajuan_prestasi_${i + 1}` });
    await q.addIndex(spec.table, ['status', 'waktu_diajukan', 'id'], { name: 'ix_pengajuan_prestasi_antrean' });
    for (const f of spec.fields.filter(f => f.ref)) await q.addConstraint(spec.table, {
      fields: [f.name], type: 'foreign key', name: `fk_pengajuan_prestasi_${f.name}`,
      references: { table: { siswa: 'siswa', guru: 'guru', portofolio: 'portofolio' }[f.ref], field: 'id' }, onDelete: 'RESTRICT', onUpdate: 'RESTRICT',
    });
    await q.sequelize.query("ALTER TABLE pengajuan_prestasi ADD CONSTRAINT pengajuan_prestasi_ck_status CHECK (status IN ('DRAF','MENUNGGU','DITERIMA','DITOLAK'))");
    await q.sequelize.query("ALTER TABLE pengajuan_prestasi ADD CONSTRAINT pengajuan_prestasi_ck_keputusan CHECK ((status='DITERIMA' AND id_portofolio IS NOT NULL) OR (status<>'DITERIMA' AND id_portofolio IS NULL))");
    await q.sequelize.query("ALTER TABLE pengajuan_prestasi ADD CONSTRAINT pengajuan_prestasi_ck_pemeriksa CHECK ((status IN ('DITERIMA','DITOLAK') AND id_guru_pemeriksa IS NOT NULL AND waktu_keputusan IS NOT NULL) OR (status IN ('DRAF','MENUNGGU') AND id_guru_pemeriksa IS NULL AND waktu_keputusan IS NULL))");
  },
  async down() { throw new Error('Pengajuan menyimpan riwayat keputusan. Gunakan migrasi tambahan.'); },
};
