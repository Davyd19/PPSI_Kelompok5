module.exports = {
  async up(q, S) {
    await q.createTable('hibah_peran_guru', {
      id: { type: S.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true, allowNull: false },
      id_guru: { type: S.INTEGER.UNSIGNED, allowNull: false, references: { model: 'guru', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'RESTRICT' },
      kode_peran: { type: S.STRING(32), allowNull: false },
    }, { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' });
    await q.addIndex('hibah_peran_guru', ['id_guru', 'kode_peran'], { unique: true, name: 'uq_hibah_peran_guru' });
    await q.sequelize.query("ALTER TABLE hibah_peran_guru ADD CONSTRAINT ck_hibah_peran_guru CHECK (kode_peran IN ('ADMIN','KESISWAAN','KEPALA_SEKOLAH','GURU_BK'))");
  },
  async down() { throw new Error('Hibah peran memerlukan migrasi tambahan untuk perubahan.'); },
};
