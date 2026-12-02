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
  CERTIFICATES: 'simpro_certificates',
  VIOLATIONS: 'simpro_violations',
  SANCTION_LOGS: 'simpro_sanction_logs',
  VIOLATION_RETENTION_LOGS: 'simpro_violation_retention_logs',
  UKM_DIRECTORIES: 'simpro_ukm_directories',
  UKM_MEMBERSHIPS: 'simpro_ukm_memberships',
  REF_COURSES: 'simpro_ref_courses',
  REF_PERIODS: 'simpro_ref_periods',
  REF_CLASSES: 'simpro_ref_classes',
  REF_PARTNERS: 'simpro_ref_partners',
  REF_LECTURERS: 'simpro_ref_lecturers',
} as const;

export const storageSync = {
  get<T>(key: string, fallback: T): T {
    if (typeof window === 'undefined') return fallback;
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
    try {
      localStorage.setItem(key, JSON.stringify(data));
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
