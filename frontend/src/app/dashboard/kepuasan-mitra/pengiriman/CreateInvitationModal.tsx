'use client';

import React, { useEffect, useState } from 'react';
import Modal from '@/components/ui/Modal';
import { referenceService } from '@/lib/api';
import { useApp } from '@/lib/context';
import { academicYearOptions, currentAcademicYear } from '@/lib/academic-period';
import { surveyProgramOptions } from '@/lib/survey-programs';
import type { Partner, PartnerSurveyTemplate, PartnerSurveyInvitation } from '@/lib/types';

interface Props {
  open: boolean;
  onClose: () => void;
  templates: PartnerSurveyTemplate[];
  onCreated: (invitation: PartnerSurveyInvitation, periode: string) => void;
}

export default function CreateInvitationModal({ open, onClose, templates, onCreated }: Props) {
  const [partners, setPartners] = useState<Partner[]>([]);
  const [selectedPartnerId, setSelectedPartnerId] = useState('');
  const [program, setProgram] = useState<'KP' | 'PSI' | 'PDLK'>('KP');
  const [templateId, setTemplateId] = useState('');
  const { user } = useApp();
  const programOptions = surveyProgramOptions(user.activeRole);
  const activeProgram = programOptions.some((o) => o.value === program) ? program : programOptions[0].value;
  const usable = templates.filter((t) => t.status === 'AKTIF' && t.program === activeProgram);
  const assignedTmpl = usable.find((t) => t.id === templateId) || usable[0];
  const [mitra, setMitra] = useState('');
  const [mahasiswa, setMahasiswa] = useState('');
  const [nim, setNim] = useState('');
  const [pic, setPic] = useState('');
  const [emailPic, setEmailPic] = useState('');
  const [telepon, setTelepon] = useState('');
  const [periode, setPeriode] = useState(currentAcademicYear);
  const hasContact = Boolean(emailPic.trim() || telepon.trim());

  useEffect(() => {
    if (!open) return;
    let active = true;
    referenceService
      .getPartners()
      .then((res) => {
        if (active) setPartners(res.data || []);
      })
      .catch(() => {
        if (active) setPartners([]);
      });
    return () => {
      active = false;
    };
  }, [open]);

  const handleSelectSavedPartner = (pid: string) => {
    setSelectedPartnerId(pid);
    const found = partners.find((p) => p.id === pid);
    if (found) {
      setMitra(found.nama_mitra);
      setPic(found.nama_kontak || '');
      setEmailPic(found.email_kontak || '');
      setTelepon(found.telepon_kontak || '');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mitra.trim() || !mahasiswa.trim() || !assignedTmpl || !hasContact) return;

    let partnerId = selectedPartnerId || `partner-${Date.now()}`;
    if (!selectedPartnerId) {
      const createdPartner = await referenceService
        .createPartner({
          nama_mitra: mitra.trim(),
          nama_kontak: pic.trim() || undefined,
          email_kontak: emailPic.trim() || undefined,
          telepon_kontak: telepon.trim() || undefined,
        })
        .catch(() => ({ data: null }));
      if (createdPartner.data?.id) partnerId = createdPartner.data.id;
    }

    const invId = `inv-${Date.now()}`;
    const token = `tok_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;

    const newInv: PartnerSurveyInvitation = {
      id: invId,
      template_id: assignedTmpl.id,
      placement_id: `place-${Date.now()}`,
      token_hash: token,
      token_plain: token,
      status: 'DIBUAT',
      kedaluwarsa_at: new Date(Date.now() + 30 * 86400000).toISOString(),
      jumlah_pengingat: 0,
      dibuat_oleh: 'u-koordinator',
      created_at: new Date().toLocaleDateString('en-CA'),
      placement: {
        id: `place-${Date.now()}`,
        partner_id: partnerId,
        student_id: `student-${Date.now()}`,
        academic_period_id: '',
        program: activeProgram,
        partner: {
          id: partnerId,
          nama_mitra: mitra.trim(),
          nama_kontak: pic.trim() || 'Pembimbing Lapangan',
          email_kontak: emailPic.trim() || undefined,
          telepon_kontak: telepon.trim() || undefined,
          is_active: true,
        },
        student: {
          id: `student-${Date.now()}`,
          nama_lengkap: mahasiswa.trim(),
          nomor_induk: nim.trim(),
          email: '',
          is_active: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      },
      template: assignedTmpl,
    };

    onCreated(newInv, periode);
    setSelectedPartnerId('');
    setMitra('');
    setMahasiswa('');
    setNim('');
    setPic('');
    setEmailPic('');
    setTelepon('');
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Tambah Penempatan Mitra & Buat Undangan" size="md">
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">Program</label>
            <select
              value={activeProgram}
              onChange={(e) => setProgram(e.target.value as 'KP' | 'PSI' | 'PDLK')}
              className="select-field"
            >
              {programOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">Pilih Kuesioner</label>
            <select
              value={assignedTmpl?.id || ''}
              onChange={(e) => setTemplateId(e.target.value)}
              className="select-field"
            >
              {usable.length === 0 && <option value="">Belum ada instrumen aktif</option>}
              {usable.map((tmpl) => (
                <option key={tmpl.id} value={tmpl.id}>{tmpl.nama}</option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-700 block mb-1" htmlFor="undangan-periode">Tahun Akademik Penempatan</label>
          <select id="undangan-periode" value={periode} onChange={(e) => setPeriode(e.target.value)} className="select-field">
            {academicYearOptions([assignedTmpl?.tahun_akademik]).map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>

        {partners.length > 0 && (
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">
              Isi Cepat dari Direktori Mitra (Opsional)
            </label>
            <select
              value={selectedPartnerId}
              onChange={(e) => handleSelectSavedPartner(e.target.value)}
              className="select-field text-xs"
            >
              <option value="">— Ketik Perusahaan / Mitra Baru di Bawah —</option>
              {partners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nama_mitra} {p.nama_kontak ? `(${p.nama_kontak})` : ''}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="text-xs font-semibold text-slate-700 block mb-1">Perusahaan / Mitra Industri</label>
          <input
            type="text"
            value={mitra}
            onChange={(e) => {
              setMitra(e.target.value);
              setSelectedPartnerId('');
            }}
            placeholder="Contoh: PT GoTo Gojek Tokopedia"
            className="input-field"
            required
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">Nama Mahasiswa</label>
            <input
              type="text"
              value={mahasiswa}
              onChange={(e) => setMahasiswa(e.target.value)}
              placeholder="Nama mahasiswa"
              className="input-field"
              required
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">NIM (Opsional)</label>
            <input
              type="text"
              value={nim}
              onChange={(e) => setNim(e.target.value)}
              placeholder="1201220000"
              maxLength={30}
              className="input-field"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">Nama PIC Mitra</label>
            <input
              type="text"
              value={pic}
              onChange={(e) => setPic(e.target.value)}
              placeholder="Nama pembimbing"
              className="input-field"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">Email PIC</label>
            <input
              type="email"
              value={emailPic}
              onChange={(e) => setEmailPic(e.target.value)}
              placeholder="pic@mitra.co.id"
              className="input-field"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">No. WhatsApp PIC</label>
            <input
              type="text"
              value={telepon}
              onChange={(e) => setTelepon(e.target.value)}
              placeholder="08123456789"
              className="input-field"
            />
          </div>
        </div>

        {!hasContact && <p className="text-xs text-slate-500">Isi email atau nomor WhatsApp PIC, cukup salah satu.</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button type="button" onClick={onClose} className="btn-secondary text-xs px-4 py-2">
            Batal
          </button>
          <button type="submit" disabled={!assignedTmpl || !hasContact} className="btn-primary text-xs px-4 py-2 disabled:opacity-50">
            Simpan &amp; Buat Tautan
          </button>
        </div>
      </form>
    </Modal>
  );
}
