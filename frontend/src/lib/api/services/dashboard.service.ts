import { apiRequest } from '../client';
import { API_ENDPOINTS } from '../endpoints';
import type { ApiResponse, DashboardOverview } from '@/lib/types/api';
import type { Role, AcademicPeriod, Course, CourseClass, Partner } from '@/lib/types';
import type { NotificationFeed } from '@/lib/notifications';

export const dashboardService = {
  // Tugas dan angka ringkas satu peran milik akun; tanpa peran berarti peran aktif sesi
  getOverview: async (peran?: Role): Promise<ApiResponse<DashboardOverview>> => {
    return apiRequest<DashboardOverview>(API_ENDPOINTS.DASHBOARD.OVERVIEW, { params: { peran } });
  },

  // Bagian fitur kemahasiswaan pada beranda
  getStudentAffairsOverview: async (peran?: Role): Promise<ApiResponse<DashboardOverview>> => {
    return apiRequest<DashboardOverview>(API_ENDPOINTS.DASHBOARD.STUDENT_AFFAIRS_OVERVIEW, { params: { peran } });
  },

  // Isi lonceng satu peran milik akun; tanpa peran berarti peran aktif sesi
  getNotifications: async (peran?: Role): Promise<ApiResponse<NotificationFeed>> => {
    return apiRequest<NotificationFeed>(API_ENDPOINTS.NOTIFICATIONS.LIST, { params: { peran } });
  },

  // Bagian fitur kemahasiswaan pada lonceng
  getStudentAffairsNotifications: async (peran?: Role): Promise<ApiResponse<NotificationFeed>> => {
    return apiRequest<NotificationFeed>(API_ENDPOINTS.NOTIFICATIONS.STUDENT_AFFAIRS, { params: { peran } });
  },

  // Ambil data referensi periode akademik
  getReferencePeriods: async (): Promise<ApiResponse<AcademicPeriod[]>> => {
    return apiRequest<AcademicPeriod[]>(API_ENDPOINTS.REF.ACADEMIC_PERIODS);
  },

  // Ambil data referensi mata kuliah
  getReferenceCourses: async (): Promise<ApiResponse<Course[]>> => {
    return apiRequest<Course[]>(API_ENDPOINTS.REF.COURSES);
  },

  // Ambil data referensi kelas mata kuliah
  getReferenceCourseClasses: async (courseId?: string): Promise<ApiResponse<CourseClass[]>> => {
    return apiRequest<CourseClass[]>(API_ENDPOINTS.REF.COURSE_CLASSES, {
      params: courseId ? { course_id: courseId } : undefined,
    });
  },

  // Ambil data referensi mitra institusi
  getReferencePartners: async (): Promise<ApiResponse<Partner[]>> => {
    return apiRequest<Partner[]>(API_ENDPOINTS.REF.PARTNERS);
  },
};

export default dashboardService;
