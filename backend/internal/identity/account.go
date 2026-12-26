package identity

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"errors"
	"fmt"
	"log"
	"math/big"
	"net/mail"
	"strings"
	"sync"
	"time"

	"simpro-backend/internal/model"
)

// loginDomain melengkapi username menjadi alamat yang diminta Supabase Auth. Domain .invalid tidak
// pernah menerima email, jadi alamat ini hanya identitas login. Samakan dengan scripts/buat-akun-login.mjs.
const loginDomain = "@akun.simpro.invalid"

func loginEmail(username string) string {
	username = strings.ToLower(strings.TrimSpace(username))
	if strings.Contains(username, "@") {
		return username
	}
	return username + loginDomain
}

// Mailer mengirim email teks ke satu penerima.
type Mailer interface {
	Send(to, subject, text string) error
}

// WithGmail mengaktifkan kaitan Gmail: serviceKey menyimpan alamatnya, mail mengirim kodenya.
// mail boleh nil; kode lalu ditolak dengan pesan bahwa pengiriman email belum diatur.
func (p *Provider) WithGmail(serviceKey string, mail Mailer) *Provider {
	p.serviceKey, p.mail = serviceKey, mail
	return p
}

const (
	codeLife     = 10 * time.Minute
	codeCooldown = time.Minute
	codeAttempts = 5
)

type sentCode struct {
	code     string
	sent     time.Time
	attempts int
}

// codes menyimpan kode yang sedang berlaku di memori proses ini. Kode yang hilang karena server
// dimulai ulang cukup diminta lagi.
type codes struct {
	mu    sync.Mutex
	items map[string]*sentCode
}

func (c *codes) create(key string) (string, error) {
	n, err := rand.Int(rand.Reader, big.NewInt(1_000_000))
	if err != nil {
		return "", err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.items == nil {
		c.items = map[string]*sentCode{}
	}
	for k, item := range c.items {
		if time.Since(item.sent) > codeLife {
			delete(c.items, k)
		}
	}
	if old := c.items[key]; old != nil && time.Since(old.sent) < codeCooldown {
		return "", model.ErrCodeTooSoon
	}
	code := fmt.Sprintf("%06d", n)
	c.items[key] = &sentCode{code: code, sent: time.Now()}
	return code, nil
}

// check tidak menghapus kode yang benar; kode dihapus setelah perubahannya benar-benar berhasil.
func (c *codes) check(key, code string) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	item := c.items[key]
	if item == nil || time.Since(item.sent) > codeLife || item.attempts >= codeAttempts {
		return model.ErrCodeExpired
	}
	if subtle.ConstantTimeCompare([]byte(item.code), []byte(strings.TrimSpace(code))) != 1 {
		item.attempts++
		return model.ErrCodeWrong
	}
	return nil
}

func (c *codes) drop(key string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	delete(c.items, key)
}

// sendCode mengirim kode ke alamat to. Kegagalan kirim membatalkan kodenya supaya bisa langsung dicoba lagi.
func (p *Provider) sendCode(key, to, purpose string) (*model.CodeSent, error) {
	if p.mail == nil {
		return nil, model.ErrMailOff
	}
	code, err := p.codes.create(key)
	if err != nil {
		return nil, err
	}
	text := fmt.Sprintf("Kode SIMPRO Anda: %s\n\nKode ini untuk %s dan berlaku 10 menit.\nJangan berikan kode ini kepada siapa pun. Bila Anda tidak memintanya, abaikan email ini dan beri tahu Admin Prodi.", code, purpose)
	if err = p.mail.Send(to, "Kode SIMPRO", text); err != nil {
		p.codes.drop(key)
		log.Printf("Email kode gagal dikirim: %v", err)
		return nil, model.ErrMailFailed
	}
	return &model.CodeSent{CodeRequired: true, Gmail: maskEmail(to)}, nil
}

// notify memberi tahu pemilik akun tanpa menahan atau membatalkan perubahan yang sudah berhasil.
func (p *Provider) notify(to, subject, text string) {
	if p.mail == nil || to == "" {
		return
	}
	go func() {
		if err := p.mail.Send(to, subject, text); err != nil {
			log.Printf("Email pemberitahuan gagal dikirim: %v", err)
		}
	}()
}

func maskEmail(email string) string {
	name, domain, _ := strings.Cut(email, "@")
	if len(name) > 2 {
		name = name[:2]
	}
	return name + "***@" + domain
}

// Account membaca username dan Gmail pemilik sesi langsung dari Supabase Auth.
func (p *Provider) Account(ctx context.Context, token string) (*model.LoginAccount, error) {
	var user struct {
		Email string `json:"email"`
		App   struct {
			Gmail string `json:"gmail"`
		} `json:"app_metadata"`
	}
	if err := p.call(ctx, "GET", "/user", token, nil, &user); err != nil {
		return nil, err
	}
	username, ok := strings.CutSuffix(user.Email, loginDomain)
	if !ok {
		username = ""
	}
	return &model.LoginAccount{Username: username, Gmail: user.App.Gmail}, nil
}

// confirmPassword memastikan kata sandi benar dengan login baru dan mengembalikan token sesi pemeriksaan itu.
func (p *Provider) confirmPassword(ctx context.Context, c *claims, password string) (string, error) {
	var fresh model.AuthTokens
	err := p.call(ctx, "POST", "/token?grant_type=password", "", map[string]string{"email": c.Email, "password": password}, &fresh)
	if errors.Is(err, ErrSession) {
		return "", model.ErrWrongPassword
	}
	return fresh.AccessToken, err
}

// ChangePassword memeriksa kata sandi lama. Bila Gmail sudah dikaitkan, permintaan tanpa kode hanya
// mengirim kode ke sana; kata sandi baru berganti setelah kodenya benar. Semua sesi lain lalu ditutup.
func (p *Provider) ChangePassword(ctx context.Context, token string, req *model.ChangePasswordRequest) (*model.CodeSent, error) {
	c, err := p.verify(ctx, token)
	if err != nil {
		return nil, err
	}
	account, err := p.Account(ctx, token)
	if err != nil {
		return nil, err
	}
	fresh, err := p.confirmPassword(ctx, c, req.Current)
	if err != nil {
		return nil, err
	}
	changed := false
	defer func() {
		if !changed {
			_ = p.call(ctx, "POST", "/logout?scope=local", fresh, nil, nil)
		}
	}()
	key := c.Subject + "|sandi|" + account.Gmail
	if account.Gmail != "" {
		if req.Code == "" {
			return p.sendCode(key, account.Gmail, "mengganti kata sandi")
		}
		if err = p.codes.check(key, req.Code); err != nil {
			return nil, err
		}
	}
	err = p.call(ctx, "PUT", "/user", fresh, map[string]string{"password": req.New}, nil)
	if errors.Is(err, ErrSession) {
		return nil, model.ErrPasswordRejected
	}
	if err != nil {
		return nil, err
	}
	changed = true
	p.codes.drop(key)
	// Sesi pemeriksaan di atas ikut tertutup; kegagalan menutup sesi lain tidak membatalkan penggantian.
	_ = p.call(ctx, "POST", "/logout?scope=others", token, nil, nil)
	p.notify(account.Gmail, "Kata sandi SIMPRO diganti", "Kata sandi akun SIMPRO Anda baru saja diganti.\n\nBila bukan Anda yang menggantinya, segera hubungi Admin Prodi.")
	return nil, nil
}

// LinkGmail mengaitkan atau mengganti Gmail akun. Tanpa kode, kodenya dikirim ke alamat baru itu;
// dengan kode yang benar, alamatnya disimpan.
func (p *Provider) LinkGmail(ctx context.Context, token string, req *model.LinkGmailRequest) (*model.CodeSent, error) {
	gmail := strings.ToLower(strings.TrimSpace(req.Gmail))
	if addr, err := mail.ParseAddress(gmail); err != nil || addr.Address != gmail || strings.HasSuffix(gmail, loginDomain) {
		return nil, model.ErrGmailInvalid
	}
	if p.serviceKey == "" {
		return nil, model.ErrMailOff
	}
	c, err := p.verify(ctx, token)
	if err != nil {
		return nil, err
	}
	account, err := p.Account(ctx, token)
	if err != nil {
		return nil, err
	}
	fresh, err := p.confirmPassword(ctx, c, req.Password)
	if err != nil {
		return nil, err
	}
	_ = p.call(ctx, "POST", "/logout?scope=local", fresh, nil, nil)
	key := c.Subject + "|gmail|" + gmail
	if req.Code == "" {
		return p.sendCode(key, gmail, "mengaitkan alamat ini ke akun SIMPRO")
	}
	if err = p.codes.check(key, req.Code); err != nil {
		return nil, err
	}
	// Hanya kunci server yang boleh menulis app_metadata, jadi alamatnya tidak bisa diganti dari peramban.
	if err = p.send(ctx, p.serviceKey, "PUT", "/admin/users/"+c.Subject, "", map[string]any{"app_metadata": map[string]string{"gmail": gmail}}, nil); err != nil {
		return nil, ErrUnavailable
	}
	p.codes.drop(key)
	if account.Gmail != gmail {
		p.notify(account.Gmail, "Gmail akun SIMPRO diganti", "Akun SIMPRO Anda sekarang dikaitkan ke "+maskEmail(gmail)+", bukan lagi ke alamat ini.\n\nBila bukan Anda yang menggantinya, segera hubungi Admin Prodi.")
	}
	return nil, nil
}
