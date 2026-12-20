package repository

import "github.com/google/uuid"

// isUUID memastikan sebuah ID boleh dikirim ke kolom bertipe uuid di database.
func isUUID(s string) bool {
	if len(s) != 36 {
		return false
	}
	_, err := uuid.Parse(s)
	return err == nil
}
