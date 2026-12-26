-- Menambah pengaturan mutu yang sudah dibaca aplikasi tetapi belum punya baris di app_settings.
-- Aman dijalankan ulang: nilai yang sudah ada tidak ditimpa.
INSERT INTO app_settings (key, value, description) VALUES
 ('survey_reminder_days', '7', 'Hari sebelum koordinator diingatkan kuesioner belum diisi'),
 ('trip_report_deadline_days', '7', 'Batas laporan perjalanan dinas sejak tanggal kembali (hari)'),
 ('cpmk_threshold', '70', 'Target ketercapaian CPMK pada evaluasi perkuliahan (%)')
ON CONFLICT (key) DO NOTHING;
