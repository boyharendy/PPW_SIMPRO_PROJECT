import type { ReactNode } from 'react';

/**
 * Pembatas gaya untuk halaman mutu & tata kelola prodi (kepuasan mitra, publikasi,
 * perjalanan dinas, RKA, RPS, evaluasi perkuliahan, aduan, dan pengaturan).
 * Gayanya ditulis di globals.css di bawah selector `.governance-ui`, sehingga tidak
 * memengaruhi halaman fitur kemahasiswaan.
 * `display: contents` menjaga tata letak halaman tetap sama seperti tanpa pembungkus.
 */
export default function GovernanceScope({ children }: { children: ReactNode }) {
  return <div className="governance-ui contents">{children}</div>;
}
