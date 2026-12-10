export const managementRoles = {
  guru_bk: 'GURU_BK',
  admin: 'ADMIN',
  kesiswaan: 'KESISWAAN',
  kepala_sekolah: 'KEPALA_SEKOLAH',
};
export const masterTabs = [
  ['siswa', 'Siswa'], ['guru', 'Guru'], ['guru_bk', 'Guru BK'], ['orang_tua', 'Orang Tua'],
  ['admin', 'Admin'], ['kesiswaan', 'Kesiswaan'], ['kepala_sekolah', 'Kepala Sekolah'],
];
export function accountScope(section, tab) {
  if (section === 'master' && managementRoles[tab]) return {resource:'guru', query:'&primary_role=' + managementRoles[tab]};
  return {resource:tab === 'guru_bk' ? 'guru' : tab, query:tab === 'guru' ? '&group=teaching' : tab === 'guru_bk' ? '&group=bk' : ''};
}
