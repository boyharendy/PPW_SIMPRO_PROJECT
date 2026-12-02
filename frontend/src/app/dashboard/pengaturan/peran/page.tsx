'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Edit2,
  CheckCircle2,
  FileText,
  Calendar,
  X,
  Mail,
  Lock,
  ArrowLeft,
} from 'lucide-react';
import { useUser } from '@/lib/context';
import { PageHeader } from '@/components/layout/PageHeader';
import { mockProfiles } from '@/lib/mock-data';
import { storageSync } from '@/lib/storage-sync';
import type { Role } from '@/lib/types';

interface RoleAssignment {
  id: string;
  roleKey: Role;
  roleTitle: string;
  category: string;
  description: string;
  currentUserId: string;
  skNumber: string;
  periode: string;
}

const initialAssignments: RoleAssignment[] = [
  {
    id: 'ra-kaprodi',
    roleKey: 'KAPRODI',
    roleTitle: 'Kaprodi (Ketua Program Studi)',
    category: 'Pimpinan Program Studi',
    description: 'Otorisasi laporan perwalian, penetapan dosen verifikator, pembina himpunan serta persetujuan & pengesahan proposal/LPJ himpunan, dan rekap mutu kemahasiswaan.',
    currentUserId: 'u-kaprodi',
    skNumber: 'SK-REKTOR/2024/01/001',
    periode: '2024 - 2028',
  },
  {
    id: 'ra-admin',
    roleKey: 'ADMIN_PRODI',
    roleTitle: 'Admin Prodi',
    category: 'Administrasi & Data Master',
    description: 'Mengelola akun pengguna, penugasan awal, daftar penerima beasiswa (FR-05), dan direktori UKM (FR-14).',
    currentUserId: 'u-admin',
    skNumber: 'SK-REKTOR/2023/12/045',
    periode: '2024 - 2026',
  },
  {
    id: 'ra-dosen-wali',
    roleKey: 'DOSEN_WALI',
    roleTitle: 'Dosen Wali',
    category: 'Bimbingan Akademik (Modul 1)',
    description: 'Mendampingi studi perwalian, menerima laporan ketua kelas, dan otomatis bertindak sebagai verifikator default mahasiswa perwaliannya.',
    currentUserId: 'u-dosen1',
    skNumber: 'SK-DEKAN/2024/08/020',
    periode: '2024 - 2025',
  },
  {
    id: 'ra-verifikator',
    roleKey: 'DOSEN_VERIFIKATOR',
    roleTitle: 'Dosen Verifikator',
    category: 'Verifikasi & Validasi (Modul 2, 3, 6)',
    description: 'Memverifikasi catatan jam karya beasiswa, pelaksanaan sanksi sosial pelanggaran, dan sertifikat kompetensi/bahasa mahasiswa.',
    currentUserId: 'u-dosen1',
    skNumber: 'SK-DEKAN/2024/08/018',
    periode: '2024 - 2025',
  },
  {
    id: 'ra-pembina',
    roleKey: 'DOSEN_PEMBINA',
    roleTitle: 'Dosen Pembina UKM',
    category: 'Kemahasiswaan UKM (Modul 4)',
    description: 'Membimbing unit kegiatan mahasiswa dan memvalidasi pendaftaran serta keanggotaan UKM mahasiswa.',
    currentUserId: 'u-dosen1',
    skNumber: 'SK-DEKAN/2024/08/022',
    periode: '2024 - 2026',
  },
  {
    id: 'ra-ketua-kelas',
    roleKey: 'KETUA_KELAS',
    roleTitle: 'Ketua Kelas',
    category: 'Perwakilan Kelas (Modul 1)',
    description: 'Menyusun dan melaporkan evaluasi perkuliahan kelas perwalian berkala kepada Dosen Wali.',
    currentUserId: 'u-mhs1',
    skNumber: 'SK-WALI/2024/09/01',
    periode: '2024/2025 Ganjil',
  },
  {
    id: 'ra-pengurus-himpunan',
    roleKey: 'PENGURUS_HIMPUNAN',
    roleTitle: 'Pengurus Himpunan',
    category: 'Organisasi Mahasiswa (Modul 5)',
    description: 'Menginput program kerja tahunan, mengajukan proposal terstruktur, dan melaporkan LPJ beserta bukti sah.',
    currentUserId: 'u-mhs1',
    skNumber: 'SK-PEMBINA/2024/01/01',
    periode: '2024 - 2025',
  },
];

const ROLE_ASSIGNMENTS_KEY = 'simpro_role_assignments_modul1_6';
const STUDENT_ROLE_KEYS: Role[] = ['KETUA_KELAS', 'PENGURUS_HIMPUNAN', 'MAHASISWA', 'HIMPUNAN'];
const MODUL_1_6_STAFF_IDS = new Set(['u-kaprodi', 'u-admin', 'u-dosen1', 'u-dosen2']);

export default function PenetapanPeranPage() {
  const { currentRole } = useUser();
  const [assignments, setAssignments] = useState<RoleAssignment[]>(initialAssignments);
  const [selectedRole, setSelectedRole] = useState<RoleAssignment | null>(null);
  const [editForm, setEditForm] = useState({
    userId: '',
    skNumber: '',
    periode: '',
  });
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    const saved = storageSync.get<RoleAssignment[]>(ROLE_ASSIGNMENTS_KEY, initialAssignments);
    if (Array.isArray(saved) && saved.length > 0) {
      setAssignments(saved);
    }
  }, []);

  const isAuthorized = currentRole === 'KAPRODI' || currentRole === 'ADMIN_PRODI';

  if (!isAuthorized) {
    return (
      <div className="p-8 rounded-xl border border-rose-200 bg-rose-50 text-center max-w-2xl mx-auto my-12 space-y-4">
        <Lock className="h-12 w-12 text-rose-500 mx-auto" />
        <h3 className="text-lg font-bold text-rose-900">
          Akses Dibatasi — Khusus Kaprodi &amp; Admin Prodi
        </h3>
        <p className="text-xs sm:text-sm text-rose-700 leading-relaxed">
          Halaman <strong>Penetapan Peran &amp; Gugus Tugas Prodi</strong> hanya dapat diakses dan diubah oleh{' '}
          <strong>Kaprodi</strong> dan <strong>Admin Prodi</strong>. Peran Anda saat ini tidak memiliki kewenangan pada halaman ini.
        </p>
        <div className="pt-2">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Kembali ke Dashboard Utama
          </Link>
        </div>
      </div>
    );
  }

  const handleOpenEdit = (item: RoleAssignment) => {
    setSelectedRole(item);
    setEditForm({
      userId: item.currentUserId,
      skNumber: item.skNumber,
      periode: item.periode,
    });
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRole) return;

    const nextAssignments = assignments.map((a) => {
      if (a.id === selectedRole.id) {
        return {
          ...a,
          currentUserId: editForm.userId,
          skNumber: editForm.skNumber,
          periode: editForm.periode,
        };
      }
      return a;
    });

    setAssignments(nextAssignments);
    storageSync.set(ROLE_ASSIGNMENTS_KEY, nextAssignments);

    setToastMessage(`Pejabat tugas untuk ${selectedRole.roleTitle} berhasil diperbarui.`);
    setSelectedRole(null);
    setTimeout(() => setToastMessage(null), 3500);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Penetapan Peran &amp; Gugus Tugas Prodi"
        subtitle="Kelola pejabat tugas Modul 1–6: Kaprodi, Admin Prodi, Dosen Wali, Dosen Verifikator, Dosen Pembina UKM, Ketua Kelas, dan Pengurus Himpunan."
        badge={
          <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-800">
            Kewenangan Kaprodi &amp; Admin Prodi
          </span>
        }
      />

      {toastMessage && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 animate-in fade-in">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Grid of Role Assignments */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {assignments.map((item) => {
          const profile = mockProfiles.find((p) => p.id === item.currentUserId);
          const isSensitiveRole = false;

          return (
            <div
              key={item.id}
              className={`rounded-xl border bg-white p-5 shadow-xs transition-shadow hover:shadow-sm flex flex-col justify-between ${
                isSensitiveRole ? 'border-red-200' : 'border-slate-200'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span
                      className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold mb-1.5 ${
                        isSensitiveRole
                          ? 'bg-red-100 text-red-800'
                          : 'bg-blue-100 text-blue-800'
                      }`}
                    >
                      {item.category}
                    </span>
                    <h3 className="text-base font-bold text-slate-900">{item.roleTitle}</h3>
                  </div>

                  <button
                    onClick={() => handleOpenEdit(item)}
                    className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 hover:text-blue-600 transition-colors"
                    title="Ubah Pejabat Tugas"
                  >
                    <Edit2 className="h-4 w-4" />
                  </button>
                </div>

                <p className="mt-2 text-xs text-slate-600 leading-relaxed">{item.description}</p>

                {/* Assigned Profile Card */}
                <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/70 p-3 flex items-center gap-3">
                  <div
                    className={`h-10 w-10 rounded-full flex items-center justify-center font-bold text-xs text-white shrink-0 ${
                      isSensitiveRole ? 'bg-red-600' : 'bg-blue-600'
                    }`}
                  >
                    {profile?.nama_lengkap.charAt(0) || 'U'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900 truncate">
                      {profile?.nama_lengkap || 'Belum ditugaskan'}
                    </p>
                    <p className="text-[11px] text-slate-500 font-mono">
                      NIP/NIDN: {profile?.nomor_induk || '-'}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate flex items-center gap-1 mt-0.5">
                      <Mail className="h-3 w-3 text-slate-400" />
                      {profile?.email}
                    </p>
                  </div>
                </div>
              </div>

              {/* Legal Reference & Period */}
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <div className="flex items-center gap-1 truncate max-w-[200px]" title={item.skNumber}>
                  <FileText className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  <span className="font-mono">{item.skNumber}</span>
                </div>
                <div className="flex items-center gap-1 font-medium text-slate-600">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                  <span>Periode: {item.periode}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Edit Role Modal */}
      {selectedRole && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-lg">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Penugasan Pejabat Peran</h3>
                <p className="text-xs text-slate-500">{selectedRole.roleTitle}</p>
              </div>
              <button
                onClick={() => setSelectedRole(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {STUDENT_ROLE_KEYS.includes(selectedRole.roleKey)
                    ? 'Pilih Mahasiswa'
                    : 'Pilih Dosen / Admin Prodi'}{' '}
                  <span className="text-red-500">*</span>
                </label>
                <select
                  value={editForm.userId}
                  onChange={(e) => setEditForm({ ...editForm, userId: e.target.value })}
                  required
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                >
                  {mockProfiles
                    .filter((p) =>
                      STUDENT_ROLE_KEYS.includes(selectedRole.roleKey)
                        ? p.tipe_pengguna === 'MAHASISWA'
                        : MODUL_1_6_STAFF_IDS.has(p.id)
                    )
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nama_lengkap} — {STUDENT_ROLE_KEYS.includes(selectedRole.roleKey) ? 'NIM' : 'NIP'}: {p.nomor_induk}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nomor Surat Keputusan (SK) <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={editForm.skNumber}
                  onChange={(e) => setEditForm({ ...editForm, skNumber: e.target.value })}
                  required
                  placeholder="Contoh: SK-DEKAN/2025/08/022"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Periode Masa Jabatan <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={editForm.periode}
                  onChange={(e) => setEditForm({ ...editForm, periode: e.target.value })}
                  required
                  placeholder="Contoh: 2024 - 2026"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setSelectedRole(null)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
                >
                  Simpan Perubahan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

