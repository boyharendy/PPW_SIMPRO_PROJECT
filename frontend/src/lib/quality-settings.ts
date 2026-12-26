/** Kunci pengaturan mutu; sama dengan yang dibaca backend (internal/model/settings.go). */
export const QUALITY_SETTINGS = {
  maxUpload: { key: 'max_upload_mb', label: 'Ukuran Maksimum Unggah Berkas (MB)', fallback: 10, min: 1, max: 256 },
  surveyReminder: { key: 'survey_reminder_days', label: 'Pengingat Kuesioner Belum Diisi (Hari)', fallback: 7, min: 1, max: 365 },
  surveyExpiry: { key: 'survey_invitation_expiry_days', label: 'Masa Berlaku Tautan Survei Mitra (Hari)', fallback: 30, min: 1, max: 365 },
  tripReport: { key: 'trip_report_deadline_days', label: 'Batas Laporan Perjalanan Dinas (Hari)', fallback: 7, min: 1, max: 90 },
  complaintSla: { key: 'complaint_sla_days', label: 'Target Penyelesaian Aduan (Hari)', fallback: 5, min: 1, max: 90 },
  complaintAutoClose: { key: 'autoclose_aduan_hari', label: 'Tutup Otomatis Aduan Selesai (Hari)', fallback: 14, min: 1, max: 365 },
  cpmkTarget: { key: 'cpmk_threshold', label: 'Target Ketercapaian CPMK (%)', fallback: 70, min: 1, max: 100 },
  verifyGeneral: { key: 'aduan_sla_verifikasi_hari', label: 'Batas Verifikasi Aduan Umum (Hari)', fallback: 3, min: 1, max: 30 },
  verifySensitive: { key: 'aduan_sla_verifikasi_hari', label: 'Batas Verifikasi Aduan Sensitif (Hari)', fallback: 1, min: 1, max: 30 },
} as const;

export type QualitySettingName = keyof typeof QUALITY_SETTINGS;
export type QualitySettings = Record<QualitySettingName, number>;

interface StoredSetting {
  key: string;
  value: string;
}

export function parseQualitySettings(rows: StoredSetting[] | null | undefined): QualitySettings {
  const byKey = new Map((rows || []).map((s) => [s.key, s.value]));
  let verify: { sensitif?: unknown; non_sensitif?: unknown } = {};
  try {
    verify = JSON.parse(byKey.get('aduan_sla_verifikasi_hari') || '{}') || {};
  } catch {
    // Nilai rusak: pakai bawaan, sama seperti backend.
  }
  const names = Object.keys(QUALITY_SETTINGS) as QualitySettingName[];
  return Object.fromEntries(
    names.map((name) => {
      const rule = QUALITY_SETTINGS[name];
      const raw =
        name === 'verifyGeneral' ? verify.non_sensitif : name === 'verifySensitive' ? verify.sensitif : byKey.get(rule.key);
      const n = Number(raw);
      return [name, raw != null && Number.isInteger(n) && n >= rule.min && n <= rule.max ? n : rule.fallback];
    })
  ) as QualitySettings;
}

/** Pasangan kunci dan nilai yang benar-benar berubah, siap dikirim ke backend. */
export function changedSettings(before: QualitySettings, after: QualitySettings): Array<[string, string]> {
  const changes = new Map<string, string>();
  for (const name of Object.keys(QUALITY_SETTINGS) as QualitySettingName[]) {
    if (before[name] === after[name]) continue;
    const isVerify = name === 'verifyGeneral' || name === 'verifySensitive';
    changes.set(
      QUALITY_SETTINGS[name].key,
      isVerify
        ? JSON.stringify({ sensitif: after.verifySensitive, non_sensitif: after.verifyGeneral })
        : String(after[name])
    );
  }
  return [...changes];
}
