const additions = require('./20261130000100-ekskul-delegation-schema.json');
const tables = { guru: 'guru', siswa: 'siswa', anggota: 'keanggotaan_ekstrakurikuler', pertemuan: 'pertemuan_ekstrakurikuler', pendaftaran: 'pendaftaran_ekstrakurikuler', pengurus_pendaftaran: 'pengurus_pendaftaran_ekskul' };
module.exports = {
  async up(q, S) {
    const types = { id: S.INTEGER.UNSIGNED, datetime: S.DATE(3), string: S.STRING(191), text: S.TEXT };
    const existing = await q.showAllTables();
    for (const spec of Object.values(additions)) {
      if (existing.includes(spec.table)) continue;
      const cols = { id: { type: S.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true, allowNull: false } };
      for (const f of spec.fields) cols[f.name] = { type: types[f.type], allowNull: f.nullable,
        ...(f.ref ? { references: { model: tables[f.ref], key: 'id' }, onDelete: 'RESTRICT', onUpdate: 'RESTRICT' } : {}) };
      await q.createTable(spec.table, cols, { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' });
      const first = spec.fields[0].name;
      await q.addIndex(spec.table, spec.fields.some(f => f.name === 'waktu_berakhir') ? [first, 'waktu_berakhir'] : [first, 'waktu'], { name: 'ix_' + spec.table + '_konteks' });
    }
    for (const [table, field] of [['presensi_ekstrakurikuler', 'id_siswa_pencatat'], ['pertemuan_ekstrakurikuler', 'id_siswa_pembuka'], ['pertemuan_ekstrakurikuler', 'id_siswa_penutup']]) {
      if (!(await q.describeTable(table))[field]) await q.addColumn(table, field, { type: S.INTEGER.UNSIGNED, allowNull: true, references: { model: 'siswa', key: 'id' }, onDelete: 'RESTRICT', onUpdate: 'RESTRICT' });
    }
    // MODIFY preserves the existing teacher FK and all historical actor values.
    await q.sequelize.query('ALTER TABLE presensi_ekstrakurikuler MODIFY id_guru_pencatat INT UNSIGNED NULL');
    const checks = [
      ['presensi_ekstrakurikuler', 'presensi_ekskul_CK_pelaku', '(id_guru_pencatat IS NOT NULL) + (id_siswa_pencatat IS NOT NULL) = 1'],
      ['pertemuan_ekstrakurikuler', 'pertemuan_CK_pembuka', '(waktu_buka IS NULL AND id_guru_pembuka IS NULL AND id_siswa_pembuka IS NULL) OR (waktu_buka IS NOT NULL AND (id_guru_pembuka IS NOT NULL) + (id_siswa_pembuka IS NOT NULL) = 1)'],
      ['pertemuan_ekstrakurikuler', 'pertemuan_CK_penutup', '(waktu_tutup IS NULL AND id_guru_penutup IS NULL AND id_siswa_penutup IS NULL) OR (waktu_tutup IS NOT NULL AND (id_guru_penutup IS NOT NULL) + (id_siswa_penutup IS NOT NULL) = 1)'],
      ['penanggung_jawab_pertemuan', 'pj_pertemuan_CK_waktu', 'waktu_berakhir IS NULL OR waktu_berakhir >= waktu_mulai'],
      ['pengurus_pendaftaran_ekskul', 'pengurus_ekskul_CK_waktu', 'waktu_berakhir IS NULL OR waktu_berakhir >= waktu_mulai'],
      ['tinjauan_pendaftaran_ekskul', 'tinjauan_ekskul_CK_rekomendasi', "rekomendasi IN ('TERIMA','TOLAK')"],
    ];
    for (const [table, name, expression] of checks) {
      const [rows] = await q.sequelize.query('SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=:table AND CONSTRAINT_NAME=:name', { replacements: { table, name } });
      if (!rows.length) await q.sequelize.query(`ALTER TABLE \`${table}\` ADD CONSTRAINT \`${name}\` CHECK (${expression})`);
    }
  },
  async down() { throw Error('Delegasi dan identitas pelaku menyimpan riwayat. Gunakan migrasi lanjutan tanpa menghapus data.'); },
};
