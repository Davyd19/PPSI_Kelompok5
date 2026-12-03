export const managementRoles = {
  admin: 'ADMIN',
  kesiswaan: 'KESISWAAN',
  kepala_sekolah: 'KEPALA_SEKOLAH',
};
export const masterTabs = [
  ['siswa', 'Siswa'], ['guru', 'Guru'], ['orang_tua', 'Orang Tua'],
  ['admin', 'Admin'], ['kesiswaan', 'Kesiswaan'], ['kepala_sekolah', 'Kepala Sekolah'],
];
export function accountScope(section, tab) {
  if (section === 'master' && managementRoles[tab]) return {resource:'guru', query:'&primary_role=' + managementRoles[tab]};
  return {resource:tab, query:tab === 'guru' ? '&group=teaching' : ''};
}
