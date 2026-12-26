package repository_test

import (
	"testing"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

func TestMemoryReferenceRepository(t *testing.T) {
	repo := repository.NewMemoryReferenceRepository()

	periods, err := repo.GetAcademicPeriods()
	if err != nil {
		t.Fatalf("GetAcademicPeriods failed: %v", err)
	}
	if len(periods) == 0 {
		t.Errorf("expected at least 1 academic period")
	}

	courses, err := repo.GetCourses()
	if err != nil {
		t.Fatalf("GetCourses failed: %v", err)
	}
	if len(courses) == 0 {
		t.Errorf("expected at least 1 course")
	}

	classes, err := repo.GetCourseClasses()
	if err != nil {
		t.Fatalf("GetCourseClasses failed: %v", err)
	}
	if len(classes) == 0 {
		t.Errorf("expected at least 1 course class")
	}

	partners, err := repo.GetPartners()
	if err != nil {
		t.Fatalf("GetPartners failed: %v", err)
	}
	if len(partners) != 0 {
		t.Errorf("mitra contoh tidak boleh ada di awal")
	}

	lecturers, err := repo.Lecturers()
	if err != nil {
		t.Fatalf("Lecturers failed: %v", err)
	}
	if len(lecturers) < 2 {
		t.Errorf("expected at least 2 dummy lecturers so current user is not the only verifier candidate, got %d", len(lecturers))
	}

	// Dynamic creation tests (flexible reference data)
	createdCourse, err := repo.CreateCourse(&model.Course{
		KodeMK: "SI499",
		NamaMK: "Kecerdasan Buatan Terapan",
		SKS:    3,
	})
	if err != nil || createdCourse.ID == "" {
		t.Fatalf("CreateCourse failed: %v", err)
	}
	coursesAfter, _ := repo.GetCourses()
	if len(coursesAfter) != len(courses)+1 {
		t.Errorf("expected courses count %d, got %d", len(courses)+1, len(coursesAfter))
	}

	createdPeriod, err := repo.CreateAcademicPeriod(&model.AcademicPeriod{
		TahunAkademik: "2025/2026",
		Semester:      "GANJIL",
		IsActive:      true,
	})
	if err != nil || createdPeriod.ID == "" {
		t.Fatalf("CreateAcademicPeriod failed: %v", err)
	}
	periodsAfter, _ := repo.GetAcademicPeriods()
	if len(periodsAfter) != len(periods)+1 {
		t.Errorf("expected periods count %d, got %d", len(periods)+1, len(periodsAfter))
	}

	createdLecturer, err := repo.CreateLecturer(&model.Lecturer{
		Nama: "Dr. Budi Raharjo, M.T.",
	})
	if err != nil || createdLecturer.ID == "" {
		t.Fatalf("CreateLecturer failed: %v", err)
	}
	lecturersAfter, _ := repo.Lecturers()
	if len(lecturersAfter) != len(lecturers)+1 {
		t.Errorf("expected lecturers count %d, got %d", len(lecturers)+1, len(lecturersAfter))
	}

	createdClass, err := repo.CreateCourseClass(&model.CourseClass{
		CourseID:         createdCourse.ID,
		AcademicPeriodID: createdPeriod.ID,
		KodeKelas:        "B",
		DosenPengampuID:  createdLecturer.ID,
		JumlahMahasiswa:  40,
	})
	if err != nil || createdClass.ID == "" {
		t.Fatalf("CreateCourseClass failed: %v", err)
	}
	classesAfter, _ := repo.GetCourseClasses()
	if len(classesAfter) != len(classes)+1 {
		t.Errorf("expected classes count %d, got %d", len(classes)+1, len(classesAfter))
	}

	createdPartner, err := repo.CreatePartner(&model.PartnerInstitution{
		NamaInstansi: "PT Nusantara Digital",
		NamaKontak:   "Rizky Pratama",
		EmailKontak:  "rizky@nusantara.id",
	})
	if err != nil || createdPartner.ID == "" {
		t.Fatalf("CreatePartner failed: %v", err)
	}
	partnersAfter, _ := repo.GetPartners()
	if len(partnersAfter) != len(partners)+1 {
		t.Errorf("expected partners count %d, got %d", len(partners)+1, len(partnersAfter))
	}
}

