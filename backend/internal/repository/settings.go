package repository

import (
	"encoding/json"
	"strconv"
	"strings"

	"simpro-backend/internal/model"
)

// SettingReader adalah bagian AdminRepository yang dibutuhkan pemakai pengaturan.
type SettingReader interface {
	GetSettingByKey(key string) (*model.AppSetting, error)
}

// SettingDays membaca pengaturan angka; pengaturan yang belum ada atau di luar rentang memakai nilai bawaan.
func SettingDays(r SettingReader, key string) int {
	rule := model.SettingRules[key]
	if r == nil {
		return rule.Default
	}
	s, err := r.GetSettingByKey(key)
	if err != nil {
		return rule.Default
	}
	n, err := strconv.Atoi(strings.TrimSpace(s.Value))
	if err != nil || n < rule.Min || n > rule.Max {
		return rule.Default
	}
	return n
}

// ComplaintVerifySetting membaca batas verifikasi aduan sensitif dan non-sensitif.
func ComplaintVerifySetting(r SettingReader) model.ComplaintVerifyDays {
	if r == nil {
		return model.DefaultComplaintVerifyDays
	}
	s, err := r.GetSettingByKey(model.SettingComplaintVerify)
	if err != nil {
		return model.DefaultComplaintVerifyDays
	}
	var days model.ComplaintVerifyDays
	if json.Unmarshal([]byte(s.Value), &days) != nil || !days.Valid() {
		return model.DefaultComplaintVerifyDays
	}
	return days
}
