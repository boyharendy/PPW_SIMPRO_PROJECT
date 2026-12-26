/** Inisial untuk avatar, tanpa gelar: "Ir. Hendra Wijaya, M.Sc." menjadi "HW". */
export function nameInitials(fullName: string): string {
  const words = fullName.split(',')[0].split(/\s+/).filter((word) => word && !word.endsWith('.'));
  return words.slice(0, 2).map((word) => word.charAt(0).toUpperCase()).join('') || 'P';
}
