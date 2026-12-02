module.exports = {
  async up(q, S) {
    const plan = await q.describeTable('rencana_konseling');
    if (!plan.dibagikan_ke_orang_tua) await q.addColumn('rencana_konseling', 'dibagikan_ke_orang_tua', { type: S.BOOLEAN, allowNull: false, defaultValue: false });
    const fields = await q.describeTable('notifikasi');
    for (const [name, definition] of Object.entries({
      id_siswa_terkait: { type: S.INTEGER.UNSIGNED, references: { model: 'siswa', key: 'id' }, onDelete: 'RESTRICT', onUpdate: 'RESTRICT' },
      tujuan: { type: S.STRING(191) },
      identitas_tujuan: { type: S.INTEGER.UNSIGNED },
      kunci_kejadian: { type: S.STRING(191) }
    })) if (!fields[name]) await q.addColumn('notifikasi', name, { ...definition, allowNull: true });
    const indexes = await q.showIndex('notifikasi');
    if (!indexes.some(i => i.name === 'uq_notifikasi_kejadian')) await q.addIndex('notifikasi', ['kunci_kejadian'], { name: 'uq_notifikasi_kejadian', unique: true });
    if (!indexes.some(i => i.name === 'ix_notifikasi_siswa_waktu')) await q.addIndex('notifikasi', ['id_siswa_terkait','waktu_dibuat'], { name: 'ix_notifikasi_siswa_waktu' });
  },
  async down() { throw new Error('Riwayat notifikasi dipertahankan. Gunakan migrasi perbaikan ke depan.'); }
};
