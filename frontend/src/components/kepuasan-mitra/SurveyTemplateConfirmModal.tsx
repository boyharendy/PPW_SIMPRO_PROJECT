'use client';

import { Archive } from 'lucide-react';
import ConfirmDeleteModal from '@/components/ui/ConfirmDeleteModal';
import { surveyService } from '@/lib/api';
import type { PartnerSurveyTemplate } from '@/lib/types';

export interface SurveyTemplateAction {
  kind: 'archive' | 'delete';
  template: PartnerSurveyTemplate;
}

interface SurveyTemplateConfirmModalProps {
  action: SurveyTemplateAction | null;
  onClose: () => void;
  onDone: (action: SurveyTemplateAction) => Promise<void> | void;
}

/** Konfirmasi arsip (instrumen aktif) dan hapus (instrumen draf); keduanya tidak dapat dibatalkan. */
export default function SurveyTemplateConfirmModal({ action, onClose, onDone }: SurveyTemplateConfirmModalProps) {
  const isArchive = action?.kind === 'archive';

  const handleConfirm = async () => {
    if (!action) return;
    if (action.kind === 'archive') await surveyService.archiveTemplate(action.template.id);
    else await surveyService.deleteSurvey(action.template.id);
    await onDone(action);
  };

  return (
    <ConfirmDeleteModal
      open={Boolean(action)}
      title={isArchive ? 'Arsipkan Instrumen' : 'Hapus Draf Instrumen'}
      description={
        isArchive
          ? 'Instrumen yang diarsipkan tidak dapat diubah, diaktifkan kembali, atau dipakai untuk undangan baru. Rekapnya tetap tersimpan, dan isinya masih dapat diduplikasi sebagai draf baru.'
          : 'Draf ini beserta seluruh aspek penilaiannya akan dihapus permanen dan tidak dapat dikembalikan.'
      }
      itemLabel={action?.template.nama}
      confirmLabel={isArchive ? 'Arsipkan' : 'Hapus Draf'}
      busyLabel={isArchive ? 'Mengarsipkan...' : undefined}
      icon={isArchive ? <Archive size={14} /> : undefined}
      onClose={onClose}
      onConfirm={handleConfirm}
    />
  );
}
