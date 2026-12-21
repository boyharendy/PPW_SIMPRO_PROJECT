import { rpsService } from '@/lib/api';
import { errorText } from '@/components/ui/LoadErrorNotice';
import { uploadRpsDocument } from '@/lib/rps-document';

export interface NewRpsInput {
  courseId: string;
  periodId: string;
  /** Tautan dokumen luar; diabaikan bila `file` diisi. */
  link: string;
  file: File | null;
  catatan: string;
  /** Rencana perbaikan dari server yang ditandai penerapannya. */
  plans: Array<{ id: string; applied: boolean; catatanPenerapan: string }>;
  submitImmediately: boolean;
}

/**
 * Buat pengajuan RPS baru: simpan draf, unggah berkas, tandai rencana perbaikan, lalu ajukan.
 * Melempar error bila draf gagal dibuat. Setelah draf ada, kegagalan langkah berikutnya
 * dikembalikan di `problems` agar pemanggil tidak membuat pengajuan ganda.
 */
export async function createRpsSubmission(input: NewRpsInput): Promise<{ id: string; problems: string[] }> {
  const created = await rpsService.createSubmission({
    course_id: input.courseId,
    academic_period_id: input.periodId,
    dokumen_url: input.file ? undefined : input.link,
    catatan_pengaju: input.catatan,
  });
  const id = created.data?.id;
  if (!id) throw new Error('Server tidak mengembalikan pengajuan RPS yang dibuat.');

  const problems: string[] = [];
  if (input.file) {
    try {
      const doc = await uploadRpsDocument(id, input.file);
      await rpsService.updateSubmission(id, { dokumen_url: doc, catatan_pengaju: input.catatan });
    } catch (err) {
      problems.push(`berkas RPS gagal diunggah (${errorText(err, 'coba unggah ulang')})`);
    }
  }
  if (input.plans.length > 0) {
    try {
      await rpsService.updateImprovementPlans(
        id,
        input.plans.map((p) => {
          const status = p.applied ? 'SUDAH_DITERAPKAN' : 'BELUM_DITERAPKAN';
          return { id: p.id, status, status_penerapan: status, catatan_penerapan: p.catatanPenerapan };
        })
      );
    } catch (err) {
      problems.push(`status rencana perbaikan gagal disimpan (${errorText(err, 'coba simpan ulang')})`);
    }
  }
  if (input.submitImmediately && problems.length === 0) {
    try {
      await rpsService.submitForReview(id);
    } catch (err) {
      problems.push(`RPS belum terkirim untuk direview (${errorText(err, 'coba ajukan ulang')})`);
    }
  }
  return { id, problems };
}
