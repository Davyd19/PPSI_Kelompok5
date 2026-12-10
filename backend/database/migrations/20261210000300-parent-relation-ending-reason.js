module.exports = {
  async up(q, S) {
    await q.addColumn('hubungan_orang_tua_anak', 'alasan_berakhir', {
      type: S.STRING(191), allowNull: true,
    });
  },
  async down() {
    throw new Error('Riwayat alasan pengakhiran hubungan harus dipertahankan.');
  },
};
