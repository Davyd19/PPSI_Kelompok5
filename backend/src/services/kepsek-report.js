// Laporan Sekolah untuk Kepala Sekolah: satu sumber tabel yang dipakai bersama oleh
// tampilan web, CSV, Excel, dan PDF agar isi laporan selalu sama. Hanya angka agregat.
const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');

const label = {
  HADIR: 'Hadir', TERLAMBAT: 'Terlambat', IZIN: 'Izin', SAKIT: 'Sakit', ALFA: 'Alfa', BELUM_DIISI: 'Belum diisi',
  PENGECUALIAN_SAH: 'Pengecualian sah', PENGECUALIAN_SAH_ZUHUR: 'Pengecualian sah Zuhur',
  MENUNGGU: 'Menunggu', TERVERIFIKASI: 'Terverifikasi', DITOLAK: 'Ditolak',
  TERBUKA: 'Terbuka', DALAM_PENANGANAN: 'Dalam penanganan', SELESAI: 'Selesai', DITUTUP: 'Ditutup',
  SEKOLAH: 'Sekolah', KECAMATAN: 'Kecamatan', KOTA: 'Kota/Kabupaten', KABUPATEN: 'Kota/Kabupaten',
  PROVINSI: 'Provinsi', NASIONAL: 'Nasional', INTERNASIONAL: 'Internasional'
};
const pretty = v => label[v] ?? (v == null ? '–' : String(v));
const share = (part, total) => (total ? Math.round(part / total * 1000) / 10 : null);
const longDate = iso => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  .format(new Date(`${iso}T00:00:00Z`));

// Isi unduhan mengikuti halaman yang sedang dibuka; "lengkap" dipakai halaman Laporan Sekolah.
const scopes = {
  ringkasan: { judul: 'Ringkasan Eksekutif', slug: 'ringkasan-eksekutif',
    bagian: ['utama', 'kehadiran', 'tren', 'verifikasi', 'kategori', 'partisipasi', 'prestasi'] },
  kasus: { judul: 'Kasus & Penanganan', slug: 'kasus-penanganan', bagian: ['kasus', 'kategoriKasus', 'usia'] },
  ekskul: { judul: 'Ekstrakurikuler', slug: 'ekstrakurikuler', bagian: ['ekskul'] },
  lengkap: { judul: 'Laporan Sekolah Lengkap', slug: 'laporan-sekolah',
    bagian: ['utama', 'kehadiran', 'tren', 'verifikasi', 'kategoriKasus', 'kasus', 'usia', 'ekskul', 'prestasi'] }
};
const SCOPES = Object.keys(scopes);

/**
 * @param {{scope: string, periode: {mulai: string, sampai: string}, d?: object, kegiatan?: Array, kasus?: object}} input
 *   d: snapshot dashboard, kegiatan: ringkasan per ekskul, kasus: ringkasan kasus. Hanya yang dibutuhkan scope yang wajib ada.
 */
function buildReport({ scope = 'lengkap', periode, d, kegiatan, kasus }) {
  const statuses = d ? Object.entries(d.kehadiran.per_status) : [];
  const attendanceTotal = statuses.reduce((s, [, v]) => s + v, 0);
  const tables = {
    utama: () => ({ judul: 'Ringkasan utama', kolom: ['Indikator', 'Nilai'], baris: [
      ['Kehadiran hari ini (%)', d.kehadiran.hari_ini.persen],
      ['Catatan kehadiran pada periode', attendanceTotal],
      ['Kasus aktif', d.kasus.aktif],
      ['Kasus selesai/ditutup', d.kasus.selesai],
      ['Siswa mengikuti ekstrakurikuler', d.ekskul.siswa_unik],
      ['Siswa aktif', d.ekskul.total_siswa],
      ['Partisipasi ekstrakurikuler (%)', d.ekskul.persen_partisipasi],
      ['Prestasi pada periode', d.ekskul.prestasi.total]
    ] }),
    kehadiran: () => ({ judul: 'Kehadiran per status', kolom: ['Status', 'Jumlah catatan', 'Persentase (%)'],
      baris: statuses.map(([k, v]) => [pretty(k), v, share(v, attendanceTotal)]) }),
    tren: () => ({ judul: 'Tren kehadiran harian', kolom: ['Tanggal', 'Kehadiran (%)'],
      baris: d.kehadiran.tren.map(t => [t.tanggal, t.persen]) }),
    verifikasi: () => ({ judul: 'Laporan pelanggaran per status verifikasi', kolom: ['Status', 'Jumlah laporan'],
      baris: Object.entries(d.pelanggaran.laporan).map(([k, v]) => [pretty(k), v]) }),
    kategori: () => ({ judul: 'Pelanggaran terverifikasi per kategori', kolom: ['Kategori', 'Jumlah laporan'],
      baris: d.pelanggaran.per_kategori.map(r => [r.kategori, r.total]) }),
    partisipasi: () => ({ judul: 'Partisipasi ekstrakurikuler per kegiatan', kolom: ['Kegiatan', 'Anggota aktif'],
      baris: d.ekskul.per_kegiatan.map(r => [r.nama, r.anggota]) }),
    prestasi: () => ({ judul: 'Prestasi per tingkat', kolom: ['Tingkat', 'Jumlah prestasi'],
      baris: d.ekskul.prestasi.per_tingkat.map(r => [pretty(r.tingkat), r.total]) }),
    kasus: () => ({ judul: 'Kasus per status penanganan', kolom: ['Status', 'Jumlah kasus'],
      baris: kasus.per_status.map(r => [pretty(r.status), r.total]) }),
    kategoriKasus: () => ({ judul: 'Pelanggaran terverifikasi per kategori', kolom: ['Kategori', 'Jumlah laporan', 'Masih berjalan'],
      baris: kasus.per_kategori.map(r => [r.kategori, r.total, r.berjalan]) }),
    usia: () => ({ judul: 'Usia kasus aktif', kolom: ['Lama sejak dibuka', 'Jumlah kasus'], baris: [
      ['Sampai 7 hari', kasus.usia_kasus_aktif.sampai_7_hari],
      ['8–30 hari', kasus.usia_kasus_aktif.dari_8_30_hari],
      ['Lebih dari 30 hari', kasus.usia_kasus_aktif.lebih_30_hari]
    ] }),
    ekskul: () => ({ judul: 'Ekstrakurikuler per kegiatan', kolom: ['Kegiatan', 'Anggota aktif', 'Kapasitas', 'Pertemuan', 'Kehadiran (%)', 'Prestasi'],
      baris: kegiatan.map(r => [r.nama, r.anggota, r.kapasitas, r.pertemuan, r.persen_hadir, r.prestasi]) })
  };
  const meta = scopes[scope];
  return {
    judul: meta.judul,
    bagian_halaman: scope,
    slug: meta.slug,
    sekolah: 'SMAN 12 Padang',
    periode: { mulai: periode.mulai, sampai: periode.sampai, teks: `${longDate(periode.mulai)} – ${longDate(periode.sampai)}` },
    dibuat: new Date().toISOString(),
    bagian: meta.bagian.map(key => tables[key]())
  };
}

const fileName = (r, ext) => `${r.slug}-${r.periode.mulai}_${r.periode.sampai}.${ext}`;

// CSV: tiap bagian ditulis berurutan. Nilai yang diawali = + - @ diberi tanda kutip tunggal (cegah formula injection).
function cell(v) {
  let text = v == null ? '' : String(v);
  if (/^[\s]*[=+@-]|^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
function toCsv(r) {
  const lines = [[r.judul], [r.sekolah], ['Periode', r.periode.teks], []];
  for (const b of r.bagian) {
    lines.push([b.judul], b.kolom);
    lines.push(...(b.baris.length ? b.baris : [['Belum ada data']]), []);
  }
  return '﻿' + lines.map(row => row.map(cell).join(',')).join('\r\n');
}

const NAVY = '0E2A47', SOFT = 'F1F4F9', LINE = 'E3E8F0';
async function toXlsx(r) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SIM Kesiswaan';
  wb.created = new Date(r.dibuat);
  const ws = wb.addWorksheet('Laporan Sekolah', { views: [{ showGridLines: false }], pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  const width = Math.max(...r.bagian.map(b => b.kolom.length));
  const widths = Array(width).fill(12);
  const add = (values, style) => {
    const row = ws.addRow(values);
    values.forEach((v, i) => { widths[i] = Math.max(widths[i], String(v ?? '').length + 2); });
    if (style) style(row);
    return row;
  };
  add([r.judul], row => { row.font = { bold: true, size: 15, color: { argb: NAVY } }; });
  add([`${r.sekolah} · Periode ${r.periode.teks}`], row => { row.font = { color: { argb: '5A6A7C' } }; });
  add([]);
  for (const b of r.bagian) {
    add([b.judul], row => { row.font = { bold: true, size: 12, color: { argb: NAVY } }; });
    add(b.kolom, row => b.kolom.forEach((_, i) => {
      const c = row.getCell(i + 1);
      c.font = { bold: true, color: { argb: 'FFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
      c.alignment = { vertical: 'middle', horizontal: i ? 'center' : 'left' };
    }));
    const rows = b.baris.length ? b.baris : [['Belum ada data']];
    rows.forEach((values, n) => add(values.map(v => v ?? '–'), row => values.forEach((v, i) => {
      const c = row.getCell(i + 1);
      if (n % 2) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SOFT } };
      c.border = { bottom: { style: 'thin', color: { argb: LINE } } };
      if (typeof v === 'number') c.alignment = { horizontal: 'center' };
    })));
    add([]);
  }
  // Judul dan periode tidak ikut menentukan lebar kolom pertama.
  widths[0] = Math.max(12, ...r.bagian.flatMap(b => [b.kolom[0], ...b.baris.map(x => x[0])]).map(v => String(v ?? '').length + 2));
  ws.columns.forEach((col, i) => { col.width = Math.min(widths[i] ?? 12, 48); });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function toPdf(r) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 42, bufferPages: true, info: { Title: r.judul, Author: 'SIM Kesiswaan' } });
    const chunks = [];
    doc.on('data', c => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    const left = doc.page.margins.left, full = doc.page.width - left - doc.page.margins.right;
    const bottom = () => doc.page.height - doc.page.margins.bottom;

    doc.rect(0, 0, doc.page.width, 6).fill('#3A7656');
    doc.fillColor('#' + NAVY).font('Helvetica-Bold').fontSize(17).text(r.judul, left, 36);
    doc.font('Helvetica').fontSize(10).fillColor('#5A6A7C')
      .text(`${r.sekolah} · Periode ${r.periode.teks} · hanya angka agregat, tanpa data pribadi`, { width: full });
    doc.moveDown(1.2);

    for (const b of r.bagian) {
      const cols = b.kolom.length;
      // Kolom pertama lebih lebar untuk nama; sisanya angka dibagi rata.
      const first = cols === 1 ? full : Math.max(full * (cols > 3 ? 0.34 : 0.5), 150);
      const rest = cols > 1 ? (full - first) / (cols - 1) : 0;
      const w = i => (i ? rest : first);
      const rowH = (values, bold) => Math.max(...values.map((v, i) =>
        doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).heightOfString(String(v ?? '–'), { width: w(i) - 12 }))) + 10;
      const header = () => {
        const h = rowH(b.kolom, true);
        doc.rect(left, doc.y, full, h).fill('#' + NAVY);
        const y = doc.y;
        let x = left;
        b.kolom.forEach((k, i) => {
          doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(9).text(k, x + 6, y + 5, { width: w(i) - 12, align: i ? 'center' : 'left' });
          x += w(i);
        });
        doc.y = y + h;
      };
      const rows = b.baris.length ? b.baris : [['Belum ada data', ...Array(cols - 1).fill('')]];
      if (doc.y + 40 + rowH(b.kolom, true) + rowH(rows[0]) > bottom()) doc.addPage();
      doc.fillColor('#' + NAVY).font('Helvetica-Bold').fontSize(11.5).text(b.judul, left, doc.y);
      doc.moveDown(0.35);
      header();
      rows.forEach((values, n) => {
        const h = rowH(values);
        if (doc.y + h > bottom()) { doc.addPage(); header(); }
        const y = doc.y;
        if (n % 2) doc.rect(left, y, full, h).fill('#' + SOFT);
        doc.moveTo(left, y + h).lineTo(left + full, y + h).lineWidth(0.5).strokeColor('#' + LINE).stroke();
        let x = left;
        values.forEach((v, i) => {
          doc.fillColor('#1F2B38').font('Helvetica').fontSize(9).text(v == null || v === '' ? (b.baris.length ? '–' : '') : /^d{4}-d{2}-d{2}$/.test(String(v)) ? longDate(String(v)) : String(v), x + 6, y + 5,
            { width: w(i) - 12, align: i ? 'center' : 'left' });
          x += w(i);
        });
        doc.y = y + h;
      });
      doc.moveDown(1.1);
    }
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0; // footer di bawah margin tanpa memicu halaman baru
      doc.font('Helvetica').fontSize(8).fillColor('#8A97A8')
        .text(`SIM Kesiswaan · dibuat ${new Date(r.dibuat).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB · halaman ${i + 1} dari ${range.count}`,
          left, doc.page.height - 30, { width: full, align: 'center', lineBreak: false });
    }
    doc.end();
  });
}

module.exports = { buildReport, toCsv, toXlsx, toPdf, fileName, SCOPES };
