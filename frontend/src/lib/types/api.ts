// ============================================================
// SIMPRO - Golang Backend API Types & Envelopes
// ============================================================

import type { Role } from '@/lib/types';

/**
 * Standard Success Response envelope from Golang backend
 * Format matches Golang: gin.H{"success": true, "message": "...", "data": ...}
 */
export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data: T;
  meta?: PaginationMeta;
}

/**
 * Standard Error Response envelope from Golang backend
 */
export interface ApiErrorResponse {
  success: false;
  message: string;
  code?: string;
  errors?: Record<string, string[] | string>;
  error?: {
    code?: string;
    message?: string;
    details?: Array<{ field?: string; reason?: string }>;
  };
}

/**
 * Standard Pagination Metadata from Golang backend
 */
export interface PaginationMeta {
  page: number;
  limit: number;
  total_records: number;
  total_pages: number;
  has_next?: boolean;
  has_prev?: boolean;
}

/**
 * Standard Request Query Parameters for List/Paginated Endpoints
 */
export interface PaginationParams {
  page?: number;
  limit?: number;
  search?: string;
  sort_by?: string;
  sort_order?: 'asc' | 'desc';
  [key: string]: unknown;
}

/**
 * Authentication tokens returned by Golang backend (JWT)
 */
export interface AuthTokens {
  access_token: string;
  refresh_token?: string;
  token_type: string; // usually 'Bearer'
  expires_in?: number; // seconds
}

/**
 * Authenticated User Profile from Golang backend
 */
export interface UserSession {
  id: string;
  nama_lengkap: string;
  email: string;
  /** Hanya pada profil sendiri; tidak dapat diubah. */
  username?: string;
  /** Alamat yang menerima kode ganti kata sandi; hanya pada profil sendiri. */
  gmail?: string;
  roles: Role[];
  active_role: Role;
  penanganan_kekerasan?: boolean;
  avatar_url?: string;
  nomor_induk?: string;
  tipe_pengguna?: 'DOSEN' | 'MAHASISWA' | 'TENDIK';
  angkatan?: number;
  status_akademik?: string;
  punya_kata_sandi?: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * Auth Login payload
 */
export interface LoginPayload {
  username: string;
  password: string;
}

/** Perubahan menunggu kode yang baru dikirim ke alamat ini (disamarkan). */
export interface CodeSent {
  perlu_kode: boolean;
  gmail: string;
}

/**
 * Auth Register payload
 */
export interface RegisterPayload {
  nama_lengkap: string;
  email: string;
  password: string;
}

/**
 * Auth Response after successful login/register
 */
export interface AuthResponse {
  user: UserSession;
  token?: string;
  refresh_token?: string;
  tokens?: AuthTokens;
}

// ============================================================
// Tipe rekap & agregasi fitur mutu & tata kelola
// ============================================================

export interface SurveyTrendPoint {
  periode: string;
  skor_rata_rata: number;
  responden: number;
}

export interface SurveyRecap {
  template_id?: string;
  survey_id?: string;
  judul?: string;
  total_undangan?: number;
  total_responden: number;
  response_rate?: number;
  undangan_terisi?: number;
  rata_rata_skor: number;
  skor_rata_rata?: number;
  skala_maks: number;
  skor_per_aspek: Record<string, number>;
  skor_per_program?: Record<string, number>;
  skor_per_mitra?: Record<string, number>;
  tren_periode?: SurveyTrendPoint[];
}

export interface PublicationRecap {
  total: number;
  disetujui: number;
  menunggu_verifikasi: number;
  perlu_revisi: number;
  ditolak: number;
  kategori_distribusi: Record<string, number>;
  peringkat_distribusi?: Record<string, number>;
  status_distribusi?: Record<string, number>;
}

export interface TripRecap {
  total_perjalanan: number;
  total_estimasi: number;
  total_realisasi: number;
  total_efisiensi: number;
  status_distribusi: Record<string, number>;
}

export interface RkaSerapan {
  tahun_anggaran: string;
  total_pagu: number;
  total_realisasi: number;
  persentase_serapan: number;
  sisa_anggaran: number;
}

export interface RpsRecap {
  total_rps: number;
  total_mata_kuliah?: number;
  total_pengajuan?: number;
  total_disetujui?: number;
  belum_mengumpulkan?: number;
  belum_selesai_revisi?: number;
  disahkan: number;
  direview: number;
  draf: number;
  persentase_kepatuhan: number;
  status_distribusi?: Record<string, number>;
}

export interface EvaluationRecap {
  total_evaluasi: number;
  total_kelas?: number;
  sudah_mengisi?: number;
  belum_mengisi?: number;
  selesai: number;
  draf: number;
  rata_rata_cpmk: number;
  rata_rata_kelulusan?: number;
  rata_rata_kepuasan?: number;
  persentase_cpmk_tercapai?: number;
  persentase_submitted?: number;
}

export interface ComplaintRecap {
  total_aduan: number;
  selesai: number;
  dalam_proses: number;
  melewati_sla: number;
  status_distribusi: Record<string, number>;
  kategori_distribusi: Record<string, number>;
}

/** Satu pekerjaan yang menunggu pengguna pada salah satu perannya. */
export interface DashboardTask {
  id: string;
  judul: string;
  pesan: string;
  tipe: 'TINDAKAN' | 'PERINGATAN';
  tautan: string;
  sejak: string;
}

export interface DashboardMetric {
  kunci: string;
  label: string;
  /** null berarti belum ada datanya atau gagal dimuat, bukan nol. */
  nilai: number | null;
  satuan?: 'PERSEN' | 'SKOR';
  keterangan: string;
  tautan: string;
  utama: boolean;
  capaian?: number;
  label_capaian?: string;
}

export interface DashboardOverview {
  peran: Role;
  peran_dimiliki: Role[];
  tugas: DashboardTask[];
  ringkasan: DashboardMetric[];
  tidak_lengkap: boolean;
}
