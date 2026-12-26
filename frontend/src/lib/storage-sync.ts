// ============================================================
// SIMPRO — Storage Sync & Resilient Local Persistence
// Menjaga data tetap tersimpan saat direfresh (F5) baik saat online (Go Backend/Supabase)
// maupun saat backend offline / mode dev.
// ============================================================

export const STORAGE_KEYS = {
  SURVEYS: 'simpro_surveys',
  SURVEY_INVITATIONS: 'simpro_survey_invitations',
  SURVEY_RESPONSES: 'simpro_survey_responses',
  PUBLICATIONS: 'simpro_publications',
  PUBLICATION_VERIFICATIONS: 'simpro_publication_verifications',
  TRIPS: 'simpro_trips',
  RKA_DOCUMENTS: 'simpro_rka_documents',
  RKA_REALIZATIONS: 'simpro_rka_realizations',
  RPS_SUBMISSIONS: 'simpro_rps_submissions',
  EVALUATIONS: 'simpro_evaluations',
  COMPLAINTS: 'simpro_complaints',
  REF_COURSES: 'simpro_ref_courses',
  REF_PERIODS: 'simpro_ref_periods',
  REF_CLASSES: 'simpro_ref_classes',
  REF_PARTNERS: 'simpro_ref_partners',
  REF_LECTURERS: 'simpro_ref_lecturers',
  PERWALIAN_REPORTS: 'simpro_perwalian_reports',
  PERWALIAN_SESSIONS: 'simpro_perwalian_sessions',
  BEASISWA_RECIPIENTS: 'simpro_beasiswa_recipients',
  BEASISWA_LOGS: 'simpro_beasiswa_logs',
  VIOLATIONS: 'simpro_violations',
  SANCTION_LOGS: 'simpro_sanction_logs',
  RETENTION_LOGS: 'simpro_retention_logs',
  UKM_DIRECTORIES: 'simpro_ukm_directories',
  UKM_MEMBERSHIPS: 'simpro_ukm_memberships',
  HIMPUNAN_PROKERS: 'simpro_himpunan_prokers',
  HIMPUNAN_PROPOSALS: 'simpro_himpunan_proposals',
  HIMPUNAN_LPJS: 'simpro_himpunan_lpjs',
  HIMPUNAN_REPORTS: 'simpro_himpunan_deviation_reports',
  CERTIFICATES: 'simpro_student_certificates',
} as const;

// Cache fitur mutu & tata kelola yang dulu terisi data contoh (mock). Dibuang sekali per browser agar
// tampilan hanya berisi data asli dari backend/Supabase.
const DEMO_CACHE_KEYS = [
  STORAGE_KEYS.SURVEYS,
  STORAGE_KEYS.SURVEY_INVITATIONS,
  STORAGE_KEYS.SURVEY_RESPONSES,
  STORAGE_KEYS.PUBLICATIONS,
  STORAGE_KEYS.PUBLICATION_VERIFICATIONS,
  STORAGE_KEYS.TRIPS,
  STORAGE_KEYS.RKA_DOCUMENTS,
  STORAGE_KEYS.RKA_REALIZATIONS,
  STORAGE_KEYS.RPS_SUBMISSIONS,
  STORAGE_KEYS.EVALUATIONS,
  STORAGE_KEYS.COMPLAINTS,
  STORAGE_KEYS.REF_PARTNERS,
];
const CACHE_VERSION_KEY = 'simpro_modul713_cache_version';
const CACHE_VERSION = 'data-asli-1';
let demoCacheChecked = false;

function purgeDemoCacheOnce(): void {
  if (demoCacheChecked || typeof window === 'undefined') return;
  demoCacheChecked = true;
  try {
    if (localStorage.getItem(CACHE_VERSION_KEY) === CACHE_VERSION) return;
    DEMO_CACHE_KEYS.forEach((key) => localStorage.removeItem(key));
    localStorage.setItem(CACHE_VERSION_KEY, CACHE_VERSION);
  } catch {
    // localStorage tidak tersedia (mode privat): tidak ada cache yang perlu dibuang.
  }
}

export const storageSync = {
  get<T>(key: string, fallback: T): T {
    if (typeof window === 'undefined') return fallback;
    purgeDemoCacheOnce();
    try {
      const item = localStorage.getItem(key);
      if (!item) return fallback;
      return JSON.parse(item) as T;
    } catch {
      return fallback;
    }
  },

  set<T>(key: string, data: T): void {
    if (typeof window === 'undefined') return;
    purgeDemoCacheOnce();
    try {
      const serialized = JSON.stringify(data);
      // Isi sama → jangan tulis ulang dan jangan kirim event. Tanpa ini, halaman yang
      // memuat ulang data saat menerima 'simpro_storage_change' akan berputar tanpa henti
      // (muat → simpan → event → muat lagi), seperti yang terjadi di halaman RKA.
      if (localStorage.getItem(key) === serialized) return;
      localStorage.setItem(key, serialized);
      if (typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('simpro_storage_change', { detail: { key } }));
      }
    } catch (e) {
      console.warn('Gagal menyimpan ke localStorage:', e);
    }
  },

  prepend<T extends { id?: string }>(key: string, item: T, defaultList: T[] = []): T[] {
    const list = this.get<T[]>(key, defaultList);
    // Hindari duplikasi ID
    const filtered = item.id ? list.filter((i) => i.id !== item.id) : list;
    const updated = [item, ...filtered];
    this.set(key, updated);
    return updated;
  },

  update<T extends { id?: string }>(key: string, id: string, patch: Partial<T>, defaultList: T[] = []): T[] {
    const list = this.get<T[]>(key, defaultList);
    const updated = list.map((item) => (item.id === id ? { ...item, ...patch } : item));
    this.set(key, updated);
    return updated;
  },

  remove<T extends { id?: string }>(key: string, id: string, defaultList: T[] = []): T[] {
    const list = this.get<T[]>(key, defaultList);
    const updated = list.filter((item) => item.id !== id);
    this.set(key, updated);
    return updated;
  },
};
