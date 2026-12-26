'use client';

import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { errorText } from '@/components/ui/LoadErrorNotice';
import { referenceService } from '@/lib/api';
import AcademicYearInput from '@/components/ui/AcademicYearInput';
import PeriodSelect from '@/components/srms/PeriodSelect';
import { currentAcademicYear, currentPeriodValue, isAcademicYear, semesterDates } from '@/lib/academic-period';
import type { AcademicPeriod, Course, CourseClass } from '@/lib/types';
import type { EligibleLecturerOption } from '@/lib/publication-verifiers';

export function AddCourseModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (course: Course) => void;
}) {
  const [kodeMk, setKodeMk] = useState('');
  const [namaMk, setNamaMk] = useState('');
  const [sks, setSks] = useState(3);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kodeMk.trim() || !namaMk.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await referenceService.createCourse({ kode_mk: kodeMk, nama_mk: namaMk, sks });
      if (res.data) onCreated(res.data);
      setKodeMk('');
      setNamaMk('');
      setSks(3);
      onClose();
    } catch (err) {
      setError(errorText(err, 'Data gagal disimpan.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Tambah Mata Kuliah Baru" size="md">
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="label">Kode MK</label>
            <input
              type="text"
              value={kodeMk}
              onChange={(e) => setKodeMk(e.target.value.toUpperCase())}
              placeholder="SI405"
              className="input-field font-mono"
              required
            />
          </div>
          <div className="sm:col-span-2">
            <label className="label">Beban Kredit (SKS)</label>
            <input
              type="number"
              min={1}
              max={20}
              value={sks}
              onChange={(e) => setSks(Number(e.target.value) || 3)}
              className="input-field"
              required
            />
          </div>
        </div>
        <div>
          <label className="label">Nama Mata Kuliah</label>
          <input
            type="text"
            value={namaMk}
            onChange={(e) => setNamaMk(e.target.value)}
            placeholder="Contoh: Kecerdasan Buatan Terapan"
            className="input-field"
            required
          />
        </div>
        {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800">{error}</p>}
        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
          <button type="button" onClick={onClose} className="btn-secondary text-sm">Batal</button>
          <button type="submit" disabled={busy} className="btn-primary text-sm">
            {busy ? 'Menyimpan...' : 'Simpan Mata Kuliah'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function AddPeriodModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (period: AcademicPeriod) => void;
}) {
  const [tahunAjaran, setTahunAjaran] = useState(currentAcademicYear);
  const [semester, setSemester] = useState<'GANJIL' | 'GENAP'>('GANJIL');
  // Kosong berarti mengikuti rentang semester bawaan.
  const [mulai, setMulai] = useState('');
  const [selesai, setSelesai] = useState('');
  const [isAktif, setIsAktif] = useState(false);
  const tahunValid = isAcademicYear(tahunAjaran);
  const bawaan = tahunValid ? semesterDates(tahunAjaran.trim(), semester) : { mulai: '', selesai: '' };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tahunValid) {
      setError(`Tahun akademik harus berurutan, misalnya ${currentAcademicYear()}.`);
      return;
    }
    const tanggalMulai = mulai || bawaan.mulai;
    const tanggalSelesai = selesai || bawaan.selesai;
    if (tanggalSelesai <= tanggalMulai) {
      setError('Tanggal selesai harus setelah tanggal mulai.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await referenceService.createAcademicPeriod({
        tahun_ajaran: tahunAjaran,
        semester,
        is_aktif: isAktif,
        tanggal_mulai: tanggalMulai,
        tanggal_selesai: tanggalSelesai,
      });
      if (res.data) onCreated(res.data);
      onClose();
    } catch (err) {
      setError(errorText(err, 'Data gagal disimpan.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Tambah Periode Akademik Baru" size="md">
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="label">Tahun Akademik</label>
            <AcademicYearInput value={tahunAjaran} onChange={setTahunAjaran} />
          </div>
          <div>
            <label className="label">Semester</label>
            <select
              value={semester}
              onChange={(e) => setSemester(e.target.value as 'GANJIL' | 'GENAP')}
              className="select-field"
            >
              <option value="GANJIL">Ganjil</option>
              <option value="GENAP">Genap</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="periode-mulai">Tanggal Mulai</label>
            <input id="periode-mulai" type="date" value={mulai || bawaan.mulai} onChange={(e) => setMulai(e.target.value)} className="input-field" required />
          </div>
          <div>
            <label className="label" htmlFor="periode-selesai">Tanggal Selesai</label>
            <input id="periode-selesai" type="date" value={selesai || bawaan.selesai} onChange={(e) => setSelesai(e.target.value)} className="input-field" required />
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={isAktif}
            onChange={(e) => setIsAktif(e.target.checked)}
            className="checkbox-field"
          />
          <span>Tandai sebagai periode akademik berjalan</span>
        </label>
        {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800">{error}</p>}
        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
          <button type="button" onClick={onClose} className="btn-secondary text-sm">Batal</button>
          <button type="submit" disabled={busy} className="btn-primary text-sm">
            {busy ? 'Menyimpan...' : 'Simpan Periode'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function AddLecturerModal({
  open,
  onClose,
  title = 'Tambah Dosen / Personel Baru',
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  onCreated: (lecturer: EligibleLecturerOption) => void;
}) {
  const [namaLengkap, setNamaLengkap] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!namaLengkap.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await referenceService.createLecturer({ nama_lengkap: namaLengkap });
      if (res.data) onCreated(res.data);
      setNamaLengkap('');
      onClose();
    } catch (err) {
      setError(errorText(err, 'Data gagal disimpan.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={title} size="md">
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label className="label">Nama Lengkap beserta Gelar</label>
          <input
            type="text"
            value={namaLengkap}
            onChange={(e) => setNamaLengkap(e.target.value)}
            placeholder="Contoh: Dr. Budi Raharjo, S.Kom., M.T."
            className="input-field"
            required
          />
          <p className="text-xs text-slate-500 mt-1">
            Data yang ditambahkan langsung tersedia di daftar Dosen/Personel lintas modul.
          </p>
        </div>
        {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800">{error}</p>}
        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
          <button type="button" onClick={onClose} className="btn-secondary text-sm">Batal</button>
          <button type="submit" disabled={busy} className="btn-primary text-sm">
            {busy ? 'Menyimpan...' : 'Simpan Nama'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function AddCourseClassModal({
  open,
  onClose,
  courses,
  periods,
  lecturers,
  defaultDosenId,
  onCourseCreated,
  onLecturerCreated,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  courses: Course[];
  periods: AcademicPeriod[];
  lecturers: EligibleLecturerOption[];
  defaultDosenId?: string;
  onCourseCreated: (course: Course) => void;
  onLecturerCreated: (lecturer: EligibleLecturerOption) => void;
  onCreated: (cls: CourseClass) => void;
}) {
  const [courseId, setCourseId] = useState(courses[0]?.id || '');
  const [periodId, setPeriodId] = useState('');
  const [kodeKelas, setKodeKelas] = useState('A');
  const [dosenId, setDosenId] = useState(defaultDosenId || lecturers[0]?.id || '');
  const [jumlahMhs, setJumlahMhs] = useState(35);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addCourseOpen, setAddCourseOpen] = useState(false);
  const [addLecOpen, setAddLecOpen] = useState(false);

  const selectedCourseId = courseId || courses[0]?.id || '';
  const selectedPeriodId = periodId || currentPeriodValue(periods);
  const selectedDosenId = dosenId || defaultDosenId || lecturers[0]?.id || '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourseId) return;
    setBusy(true);
    setError(null);
    try {
      const dosen = lecturers.find((l) => l.id === selectedDosenId);
      const res = await referenceService.createCourseClass({
        course_id: selectedCourseId,
        academic_period_id: await referenceService.ensurePeriod(selectedPeriodId),
        kode_kelas: kodeKelas,
        dosen_pengampu_id: selectedDosenId,
        dosen_nama: dosen?.nama_lengkap || dosen?.nama,
        jumlah_mahasiswa: jumlahMhs,
      });
      if (res.data) onCreated(res.data);
      onClose();
    } catch (err) {
      setError(errorText(err, 'Data gagal disimpan.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Modal open={open} onClose={onClose} title="Tambah Kelas Perkuliahan Baru" size="md">
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="label mb-0">Mata Kuliah</label>
              <button
                type="button"
                onClick={() => setAddCourseOpen(true)}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
              >
                <Plus size={12} /> Tambah MK Baru
              </button>
            </div>
            <select value={selectedCourseId} onChange={(e) => setCourseId(e.target.value)} className="select-field" required>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.kode_mk} — {c.nama_mk} ({c.sks} SKS)
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="label">Periode Akademik</label>
              <PeriodSelect periods={periods} value={selectedPeriodId} onChange={setPeriodId} />
            </div>
            <div>
              <label className="label">Kode Kelas</label>
              <input
                type="text"
                value={kodeKelas}
                onChange={(e) => setKodeKelas(e.target.value.toUpperCase())}
                placeholder="A / B / C"
                className="input-field font-mono text-center"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="label mb-0">Dosen Pengampu</label>
                <button
                  type="button"
                  onClick={() => setAddLecOpen(true)}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
                >
                  <Plus size={12} /> Dosen Baru
                </button>
              </div>
              <select value={selectedDosenId} onChange={(e) => setDosenId(e.target.value)} className="select-field">
                {lecturers.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.nama_lengkap || l.nama}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Jml Mahasiswa</label>
              <input
                type="number"
                min={1}
                max={300}
                value={jumlahMhs}
                onChange={(e) => setJumlahMhs(Number(e.target.value) || 30)}
                className="input-field font-mono"
                required
              />
            </div>
          </div>

          {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800">{error}</p>}
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={onClose} className="btn-secondary text-sm">Batal</button>
            <button type="submit" disabled={busy} className="btn-primary text-sm">
              {busy ? 'Menyimpan...' : 'Simpan Kelas'}
            </button>
          </div>
        </form>
      </Modal>

      <AddCourseModal
        open={addCourseOpen}
        onClose={() => setAddCourseOpen(false)}
        onCreated={(c) => {
          onCourseCreated(c);
          setCourseId(c.id);
        }}
      />
      <AddLecturerModal
        open={addLecOpen}
        onClose={() => setAddLecOpen(false)}
        onCreated={(l) => {
          onLecturerCreated(l);
          setDosenId(l.id);
        }}
      />
    </>
  );
}
