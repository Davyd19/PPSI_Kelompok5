const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isUrgent } = require('../src/controllers/notifications.controller');

test('isUrgent classifies parent notifications accurately', () => {
  assert.equal(
    isUrgent(
      { jenis: 'PRESENSI', judul: 'Presensi sekolah tercatat', isi: 'Presensi PAGI tanggal 2026-12-03: ALFA.' },
      'orang_tua',
    ),
    true,
  );
  assert.equal(
    isUrgent(
      { jenis: 'PRESENSI', judul: 'Koreksi presensi sekolah', isi: 'Presensi PAGI tanggal 2026-12-03: TERLAMBAT.' },
      'orang_tua',
    ),
    true,
  );
  for (const status of ['HADIR', 'IZIN', 'SAKIT']) {
    assert.equal(
      isUrgent(
        { jenis: 'PRESENSI', judul: 'Presensi sekolah tercatat', isi: `Presensi PAGI tanggal 2026-12-03: ${status}.` },
        'orang_tua',
      ),
      false,
    );
  }
  assert.equal(
    isUrgent(
      { jenis: 'PENANGANAN', judul: 'Laporan pelanggaran telah diverifikasi', isi: 'Laporan kejadian anak telah diperiksa.' },
      'orang_tua',
    ),
    true,
  );
  assert.equal(
    isUrgent(
      { jenis: 'PENANGANAN', judul: 'Jadwal pendampingan anak', isi: 'Jadwal pendampingan: 4/12/2026 09.00 WIB.' },
      'orang_tua',
    ),
    true,
  );
});

test('isUrgent classifies student notifications accurately', () => {
  assert.equal(
    isUrgent(
      { jenis: 'TUGAS_EKSKUL', judul: 'Penugasan ekskul baru', isi: 'Penugasan penanggung jawab pertemuan Anda telah diperbarui.' },
      'siswa',
    ),
    true,
  );
  assert.equal(
    isUrgent(
      { jenis: 'TUGAS_EKSKUL', judul: 'Tugas ekskul berakhir', isi: 'Penugasan penanggung jawab pertemuan Anda telah diperbarui.' },
      'siswa',
    ),
    false,
  );
  assert.equal(
    isUrgent(
      { jenis: 'EKSKUL', judul: 'Hasil pendaftaran ekstrakurikuler', isi: 'Status pengajuan Anda: DITERIMA.' },
      'siswa',
    ),
    true,
  );
  assert.equal(
    isUrgent(
      { jenis: 'PENANGANAN', judul: 'Jadwal konseling terjadwal', isi: 'Jadwal pendampingan: 4/12/2026 09.00 WIB.' },
      'siswa',
    ),
    true,
  );
  assert.equal(
    isUrgent(
      { jenis: 'PRESENSI', judul: 'Peringatan presensi sekolah', isi: 'Presensi PAGI tanggal 2026-12-03 tercatat ALFA.' },
      'siswa',
    ),
    true,
  );
  assert.equal(
    isUrgent(
      { jenis: 'BADGE', judul: 'Badge berhasil diperoleh', isi: 'Anda memenuhi syarat badge.' },
      'siswa',
    ),
    false,
  );
});
