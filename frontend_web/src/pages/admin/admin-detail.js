// Fallback owner for relations opened outside a parent's relation tab.
export function relatedDestination(resource, row) {
  const owners = {
    riwayat_kelas: ['siswa', 'id_siswa'], hubungan: ['siswa', 'id_siswa'],
    wali: ['guru', 'id_guru'], pembina: ['guru', 'id_guru'],
    level: ['versi_badge', 'id_versi_aturan_badge'],
  };
  const owner = owners[resource];
  return owner && row[owner[1]] ? {resource: owner[0], id: row[owner[1]], view: resource} : null;
}
