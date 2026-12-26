const USERNAME_KEY = 'simpro_saved_username';

type PasswordCredentialClass = new (data: { id: string; password: string; name?: string }) => Credential;

/** Username yang disimpan lewat "Simpan login", atau teks kosong. */
export function savedUsername(): string {
  try {
    return localStorage.getItem(USERNAME_KEY) ?? '';
  } catch {
    return '';
  }
}

/**
 * Username disimpan di perangkat ini. Kata sandi hanya dititipkan ke pengelola kata sandi peramban,
 * tidak pernah ditulis sendiri oleh aplikasi karena siapa pun yang membuka komputer ini bisa membacanya.
 */
export function rememberLogin(username: string, password: string): void {
  try {
    localStorage.setItem(USERNAME_KEY, username);
  } catch {
    // Penyimpanan peramban ditutup; login tetap berjalan.
  }
  const PasswordCredential = (window as unknown as { PasswordCredential?: PasswordCredentialClass }).PasswordCredential;
  // Peramban tanpa fitur ini (Firefox, Safari) menawarkan penyimpanan dengan caranya sendiri.
  if (!PasswordCredential || !navigator.credentials) return;
  void navigator.credentials.store(new PasswordCredential({ id: username, password, name: username })).catch(() => undefined);
}

export function forgetLogin(): void {
  try {
    localStorage.removeItem(USERNAME_KEY);
  } catch {
    // Tidak ada yang tersimpan.
  }
}
