// ============================================================
// SIMPRO - Centralized Backend API Endpoints (Golang)
// Endpoint fitur mutu & tata kelola dan lintas fitur
// ============================================================

export const API_ENDPOINTS = {
  // Authentication & Session
  AUTH: {
    LOGIN: '/auth/login',
    REGISTER: '/auth/register',
    LOGOUT: '/auth/logout',
    REFRESH: '/auth/refresh',
    ME: '/auth/me',
    SWITCH_ROLE: '/auth/switch-role',
    CHANGE_PASSWORD: '/auth/change-password',
    GMAIL: '/auth/gmail',
  },

  // Users & Roles
  USERS: {
    LIST: '/users',
    DETAIL: (id: string) => `/users/${id}`,
    CREATE: '/users',
    UPDATE: (id: string) => `/users/${id}`,
    DELETE: (id: string) => `/users/${id}`,
    ROLES: '/users/roles',
    ME: '/users/me',
  },

  // Reference Data (Lintas Modul)
  REF: {
    ACADEMIC_PERIODS: '/ref/academic-periods',
    LECTURERS: '/ref/lecturers',
    STAFF: '/ref/staff',
    COURSES: '/ref/courses',
    COURSE_CLASSES: '/ref/course-classes',
    DELETE_COURSE_CLASS: (id: string) => `/ref/course-classes/${id}`,
    PARTNERS: '/ref/partners',
  },

  // Public Endpoints (Tanpa Auth)
  PUBLIC: {
    COMPLAINT_CREATE: '/public/complaints',
    COMPLAINT_DETAIL: '/public/complaints/track',
    COMPLAINT_MESSAGE: '/public/complaints/track/messages',
    SURVEY_DETAIL: (token: string) => `/public/surveys/${token}`,
    SURVEY_SUBMIT: (token: string) => `/public/surveys/${token}/submit`,
  },

  // Laporan Perwalian
  PERWALIAN: {
    CLASS_LIST: '/perwalian/kelas',
    CLASS_CREATE: '/perwalian/kelas',
    CLASS_UPDATE: (id: string) => `/perwalian/kelas/${id}`,
    CLASS_VERIFY: (id: string) => `/perwalian/kelas/${id}/verify`,
    CLASS_ASSIGN_ADVISOR: (id: string) => `/perwalian/kelas/${id}/dosen-wali`,
    CLASS_REMINDER: (id: string) => `/perwalian/kelas/${id}/pengingat`,
    DOSEN_WALI_OPTIONS: '/perwalian/dosen-wali',
    SESSION_LIST: '/perwalian/sesi',
    SESSION_CREATE: '/perwalian/sesi',
    KELAS_BINAAN: '/perwalian/kelas-binaan',
    RECAP: '/perwalian/recap',
  },

  // Beasiswa & Jam Karya Mahasiswa
  BEASISWA: {
    RECIPIENTS: '/beasiswa/recipients',
    RECIPIENT_CREATE: '/beasiswa/recipients',
    RECIPIENT_STATUS: (id: string) => `/beasiswa/recipients/${id}/status`,
    RECIPIENT_VERIFIER: (id: string) => `/beasiswa/recipients/${id}/verifikator`,
    VERIFIER_OPTIONS: '/beasiswa/verifikator',
    LOGS: '/beasiswa/logs',
    LOG_CREATE: '/beasiswa/logs',
    LOG_UPDATE: (id: string) => `/beasiswa/logs/${id}`,
    LOG_VERIFY: (id: string) => `/beasiswa/logs/${id}/verify`,
    RECAP: '/beasiswa/recap',
  },

  // Pelanggaran & Jam Sanksi Sosial
  PELANGGARAN: {
    LIST: '/pelanggaran',
    CREATE: '/pelanggaran',
    ASSIGNMENT: (id: string) => `/pelanggaran/${id}/penugasan`,
    DOSEN_OPTIONS: '/pelanggaran/dosen',
    SANCTIONS: '/pelanggaran/sanctions',
    SANCTION_CREATE: '/pelanggaran/sanctions',
    SANCTION_VERIFY: (id: string) => `/pelanggaran/sanctions/${id}/verify`,
    RETENTION_LOGS: '/pelanggaran/retention-logs',
    RETENTION_PURGE: '/pelanggaran/retention-purge',
  },

  // Unit Kegiatan Mahasiswa (UKM)
  UKM: {
    DIRECTORIES: '/ukm/directories',
    DIRECTORY_CREATE: '/ukm/directories',
    DIRECTORY_UPDATE: (id: string) => `/ukm/directories/${id}`,
    PEMBINA_OPTIONS: '/ukm/pembina',
    MEMBERSHIPS: '/ukm/memberships',
    MEMBERSHIP_CREATE: '/ukm/memberships',
    MEMBERSHIP_VERIFY: (id: string) => `/ukm/memberships/${id}/verify`,
    RECAP: '/ukm/recap',
  },

  // Program Kerja Himpunan
  HIMPUNAN: {
    PROKERS: '/himpunan/prokers',
    PROKER_CREATE: '/himpunan/prokers',
    PROPOSALS: '/himpunan/proposals',
    PROPOSAL_CREATE: '/himpunan/proposals',
    PROPOSAL_REVISE: (id: string) => `/himpunan/proposals/${id}/revise`,
    PROPOSAL_VERIFY: (id: string) => `/himpunan/proposals/${id}/verify`,
    LPJS: '/himpunan/lpjs',
    LPJ_CREATE: '/himpunan/lpjs',
    LPJ_REVISE: (id: string) => `/himpunan/lpjs/${id}/revise`,
    LPJ_VERIFY: (id: string) => `/himpunan/lpjs/${id}/verify`,
    ANALYSIS: '/himpunan/analysis',
  },

  // Sertifikat Bahasa & Profesi
  SERTIFIKAT: {
    LIST: '/sertifikat',
    CREATE: '/sertifikat',
    UPDATE: (id: string) => `/sertifikat/${id}`,
    DELETE: (id: string) => `/sertifikat/${id}`,
    VERIFY: (id: string) => `/sertifikat/${id}/verify`,
    REMINDER: (id: string) => `/sertifikat/${id}/pengingat`,
    RECAP: '/sertifikat/recap',
  },

  // Kepuasan Mitra
  SURVEYS: {
    LIST: '/surveys',
    CREATE: '/surveys',
    INVITATIONS: '/surveys/invitations',
    PLACEMENTS: '/surveys/placements',
    MANUAL_RESPONSE: '/surveys/manual-responses',
    DETAIL: (id: string) => `/surveys/${id}`,
    UPDATE: (id: string) => `/surveys/${id}`,
    DELETE: (id: string) => `/surveys/${id}`,
    RECAP: (id: string) => `/surveys/${id}/recap`,
    ACTIVATE: (id: string) => `/surveys/templates/${id}/activate`,
    DUPLICATE: (id: string) => `/surveys/templates/${id}/duplicate`,
    ARCHIVE: (id: string) => `/surveys/templates/${id}/archive`,
    SEND_INVITATION: (id: string) => `/surveys/invitations/${id}/send`,
    REMIND_INVITATION: (id: string) => `/surveys/invitations/${id}/remind`,
    RESEND_INVITATION: (id: string) => `/surveys/invitations/${id}/resend`,
    CANCEL_INVITATION: (id: string) => `/surveys/invitations/${id}/cancel`,
    RESPONSES: '/surveys/responses',
    VOID_RESPONSE: (id: string) => `/surveys/responses/${id}/void`,
  },

  // Publikasi Ilmiah
  PUBLICATIONS: {
    LIST: '/publications',
    CREATE: '/publications',
    RECAP: '/publications/recap',
    VERIFICATION_QUEUE: '/publications/verification-queue',
    DETAIL: (id: string) => `/publications/${id}`,
    UPDATE: (id: string) => `/publications/${id}`,
    STATUS: (id: string) => `/publications/${id}/status`,
    DELETE: (id: string) => `/publications/${id}`,
    AUTHORS: (id: string) => `/publications/${id}/authors`,
    SUBMIT: (id: string) => `/publications/${id}/submit`,
    FORWARD_KINERJA: (id: string) => `/publications/${id}/forward-kinerja`,
    STAGES: (id: string) => `/publications/${id}/stages`,
    VERIFY_STAGE: (stageId: string) => `/publications/stages/${stageId}/verify`,
    VERIFY: (id: string) => `/publications/${id}/verify`,
    VERIFIER: (id: string) => `/publications/${id}/verifier`,
    REVIEWS: (id: string) => `/publications/${id}/reviews`,
    REVIEWS_LIST: '/publications/reviews',
    COMPLETE_REVIEW: (reviewId: string) => `/publications/reviews/${reviewId}/complete`,
  },

  // Perjalanan Dinas
  TRIPS: {
    LIST: '/trips',
    CREATE: '/trips',
    RECAP: '/trips/recap',
    FLAGS: '/trips/flags',
    BUDGET_OPTIONS: '/trips/budget-options',
    DETAIL: (id: string) => `/trips/${id}`,
    UPDATE: (id: string) => `/trips/${id}`,
    DELETE: (id: string) => `/trips/${id}`,
    SUBMIT: (id: string) => `/trips/${id}/submit`,
    APPROVE: (id: string) => `/trips/${id}/approve`,
    REPORT: (id: string) => `/trips/${id}/report`,
    CONFIRM: (id: string) => `/trips/${id}/confirm`,
    COMPLETENESS: (id: string) => `/trips/${id}/completeness`,
  },

  // RKA Prodi
  RKA: {
    LIST: '/rka',
    CREATE: '/rka',
    DETAIL: (tahun: string) => `/rka/${tahun}`,
    UPDATE: (tahun: string) => `/rka/${tahun}`,
    REALIZATIONS: (tahun: string) => `/rka/${tahun}/realizations`,
    SERAPAN: (tahun: string) => `/rka/${tahun}/serapan`,
    WORKING_VERSION: (tahun: string) => `/rka/${tahun}/working-version`,
    SUBMIT_VERSION: (tahun: string) => `/rka/${tahun}/working-version/submit`,
    VERSION_DIFF: (tahun: string, nomor: number | string) => `/rka/${tahun}/versions/${nomor}/diff`,
    VERSION_DECISION: (tahun: string, nomor: number | string) => `/rka/${tahun}/versions/${nomor}/decision`,
    CLOSE: (tahun: string) => `/rka/${tahun}/close`,
  },

  // Review RPS
  RPS: {
    LIST: '/rps',
    CREATE: '/rps',
    RECAP: '/rps/recap',
    DETAIL: (id: string) => `/rps/${id}`,
    UPDATE: (id: string) => `/rps/${id}`,
    SUBMIT: (id: string) => `/rps/${id}/submit`,
    ASSIGN_REVIEWER: (id: string) => `/rps/${id}/assign-reviewer`,
    REVIEW: (id: string) => `/rps/${id}/review`,
    REVIEW_ITEMS: (reviewId: string) => `/rps/reviews/${reviewId}/items`,
    COMPLETE_REVIEW: (reviewId: string) => `/rps/reviews/${reviewId}/complete`,
    CANCEL_REVIEW: (reviewId: string) => `/rps/reviews/${reviewId}/cancel`,
    IMPROVEMENT_PLANS: (id: string) => `/rps/submissions/${id}/improvement-plans`,
    RATIFY: (id: string) => `/rps/${id}/ratify`,
  },

  // Post Evaluasi Perkuliahan
  EVALUATIONS: {
    LIST: '/evaluations',
    SAVE: '/evaluations',
    RECAP: '/evaluations/recap',
    DETAIL: (id: string) => `/evaluations/${id}`,
    DELETE: (id: string) => `/evaluations/${id}`,
    REVIEW: (id: string) => `/evaluations/${id}/review`,
    STUDENT_FEEDBACK: (id: string) => `/evaluations/${id}/student-feedback`,
    BY_CLASS: (classId: string) => `/evaluations/class/${classId}`,
    SUBMIT: (classId: string) => `/evaluations/class/${classId}/submit`,
    COURSE_PLANS: (courseId: string) => `/evaluations/course/${courseId}/improvement-plans`,
    UPDATE_PLAN: (planId: string) => `/evaluations/improvement-plans/${planId}`,
  },

  // Layanan Aduan Mahasiswa
  COMPLAINTS: {
    LIST: '/complaints',
    CREATE: '/complaints',
    PERMIT: '/complaints/permit',
    RECAP: '/complaints/recap',
    ESCALATIONS: '/complaints/escalations',
    MY_DISPOSITIONS: '/complaints/my-dispositions',
    DETAIL: (id: string) => `/complaints/${id}`,
    UPDATE: (id: string) => `/complaints/${id}`,
    STATUS: (id: string) => `/complaints/${id}/status`,
    VERIFY: (id: string) => `/complaints/${id}/verify`,
    RESOLVE: (id: string) => `/complaints/${id}/resolve`,
    CLOSE: (id: string) => `/complaints/${id}/close`,
    MESSAGES: (id: string) => `/complaints/${id}/messages`,
    DISPOSITIONS: (id: string) => `/complaints/${id}/dispositions`,
    FORWARD_SATGAS: (id: string) => `/complaints/${id}/forward-satgas`,
  },

  // Cross-Module: Dashboard & Notifikasi
  DASHBOARD: {
    OVERVIEW: '/dashboard/overview',
    STUDENT_AFFAIRS_OVERVIEW: '/dashboard/overview/student-affairs',
  },
  NOTIFICATIONS: {
    LIST: '/notifications',
    STUDENT_AFFAIRS: '/notifications/student-affairs',
  },

  // Pengaturan Sistem & Manajemen Peran (Kaprodi / Admin Prodi)
  ADMIN: {
    SETTINGS: '/admin/settings',
    SETTING_KEY: (key: string) => `/admin/settings/${key}`,
    USER_ROLES: '/admin/user-roles',
    USER_ROLE_ID: (id: string) => `/admin/user-roles/${id}`,
    ACCOUNTS: '/admin/accounts',
    ACCOUNT_ROLES: (userId: string) => `/admin/accounts/${userId}/roles`,
    KAPRODI: '/admin/kaprodi',
    AUDIT_LOGS: '/admin/audit-logs',
    RUN_SCHEDULER: '/admin/scheduler/run',
  },

  // System & Health
  SYSTEM: {
    HEALTH: '/health',
  },
} as const;
