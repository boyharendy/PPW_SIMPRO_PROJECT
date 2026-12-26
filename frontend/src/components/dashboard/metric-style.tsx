import type { ReactNode } from 'react';
import {
  Award, BookCheck, BookOpen, Building2, Calendar, ClipboardCheck, Coins, Compass, FileBadge, FileText,
  MessageSquareHeart, Plane, Send, ShieldAlert, Users,
} from 'lucide-react';
import type { SrmsTone } from '@/components/srms/SrmsComponents';

const SIZE = 21;

/** Warna dan ikon mengikuti fiturnya, jadi fitur yang sama tampil sama di semua peran. */
const STYLES: Record<string, { tone: SrmsTone; icon: ReactNode }> = {
  'kepuasan-mitra': { tone: 'blue', icon: <Building2 size={SIZE} /> },
  instrumen: { tone: 'violet', icon: <ClipboardCheck size={SIZE} /> },
  undangan: { tone: 'amber', icon: <Send size={SIZE} /> },
  publikasi: { tone: 'emerald', icon: <BookOpen size={SIZE} /> },
  perjalanan: { tone: 'amber', icon: <Plane size={SIZE} /> },
  rka: { tone: 'emerald', icon: <Coins size={SIZE} /> },
  rps: { tone: 'violet', icon: <BookCheck size={SIZE} /> },
  evaluasi: { tone: 'blue', icon: <FileText size={SIZE} /> },
  aduan: { tone: 'rose', icon: <MessageSquareHeart size={SIZE} /> },
  perwalian: { tone: 'blue', icon: <Users size={SIZE} /> },
  beasiswa: { tone: 'amber', icon: <Award size={SIZE} /> },
  'jam-karya': { tone: 'amber', icon: <Award size={SIZE} /> },
  pelanggaran: { tone: 'rose', icon: <ShieldAlert size={SIZE} /> },
  sanksi: { tone: 'rose', icon: <ShieldAlert size={SIZE} /> },
  ukm: { tone: 'violet', icon: <Compass size={SIZE} /> },
  'anggota-ukm': { tone: 'emerald', icon: <Users size={SIZE} /> },
  himpunan: { tone: 'emerald', icon: <Calendar size={SIZE} /> },
  proposal: { tone: 'blue', icon: <FileText size={SIZE} /> },
  lpj: { tone: 'violet', icon: <ClipboardCheck size={SIZE} /> },
  sertifikat: { tone: 'blue', icon: <FileBadge size={SIZE} /> },
};

/** Angka milik sendiri ("rps-saya", "ukm-binaan") dan antrean verifikasi memakai gaya fitur induknya. */
export function metricStyle(kunci: string) {
  return STYLES[kunci] ?? STYLES[kunci.replace(/^verifikasi-|-(saya|binaan)$/g, '')] ?? STYLES.evaluasi;
}
