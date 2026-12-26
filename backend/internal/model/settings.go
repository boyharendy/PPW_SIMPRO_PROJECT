package model

// Kunci pengaturan mutu yang dapat diubah Kaprodi dan dipakai langsung oleh sistem.
const (
	SettingMaxUploadMB        = "max_upload_mb"
	SettingSurveyExpiryDays   = "survey_invitation_expiry_days"
	SettingSurveyReminderDays = "survey_reminder_days"
	SettingTripReportDays     = "trip_report_deadline_days"
	SettingComplaintSLADays   = "complaint_sla_days"
	SettingComplaintVerify    = "aduan_sla_verifikasi_hari"
	SettingComplaintAutoClose = "autoclose_aduan_hari"
	SettingCpmkTarget         = "cpmk_threshold"
)

// SettingRule memuat nilai bawaan dan rentang yang diterima sebuah pengaturan angka.
type SettingRule struct {
	Label             string
	Default, Min, Max int
}

var SettingRules = map[string]SettingRule{
	SettingMaxUploadMB:        {"Batas unggahan (MB)", 10, 1, 256},
	SettingSurveyExpiryDays:   {"Masa berlaku tautan survei (hari)", 30, 1, 365},
	SettingSurveyReminderDays: {"Pengingat survei mitra (hari)", 7, 1, 365},
	SettingTripReportDays:     {"Batas laporan perjalanan dinas (hari)", 7, 1, 90},
	SettingComplaintSLADays:   {"Target penyelesaian aduan (hari)", 5, 1, 90},
	SettingComplaintAutoClose: {"Penutupan otomatis aduan selesai (hari)", 14, 1, 365},
	SettingCpmkTarget:         {"Target ketercapaian CPMK (%)", 70, 1, 100},
}

// ComplaintVerifyDays adalah batas verifikasi aduan sebelum dieskalasi ke Kaprodi.
type ComplaintVerifyDays struct {
	Sensitif    int `json:"sensitif"`
	NonSensitif int `json:"non_sensitif"`
}

var DefaultComplaintVerifyDays = ComplaintVerifyDays{Sensitif: 1, NonSensitif: 3}

func (d ComplaintVerifyDays) Valid() bool {
	return d.Sensitif >= 1 && d.Sensitif <= 30 && d.NonSensitif >= 1 && d.NonSensitif <= 30
}
