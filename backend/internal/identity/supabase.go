// Package identity authenticates SIMPRO requests against the shared Supabase project.
package identity

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"math/big"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"simpro-backend/internal/database"
	"simpro-backend/internal/model"
)

var (
	ErrSession     = errors.New("sesi tidak valid atau profil belum memperoleh akses")
	ErrCredentials = errors.New("username atau kata sandi salah")
	ErrNoAccess    = errors.New("akun belum diberi akses SIMPRO")
	ErrUnavailable = errors.New("layanan autentikasi tidak tersedia")
)

const (
	sessionCacheTTL = 60 * time.Second
	sessionCacheMax = 512
)

type cachedProfile struct {
	user      model.User
	expiresAt time.Time
}

type Provider struct {
	issuer, key string
	http        *http.Client
	sessions    Sessions
	mu          sync.Mutex
	keys        map[string]any
	fetched     time.Time
	cacheMu     sync.RWMutex
	cache       map[string]cachedProfile
	serviceKey  string
	mail        Mailer
	codes       codes
}

// Sessions resolves a Supabase Auth session to a SIMPRO profile and keeps the
// active role per session. It reaches the database directly or over HTTPS.
type Sessions interface {
	Profile(ctx context.Context, subject, sid string) ([]byte, error)
	Switch(ctx context.Context, subject, sid, role string) (bool, error)
	Revoke(ctx context.Context, subject, sid string) error
}

type pgSessions struct{ pool *pgxpool.Pool }

func (s pgSessions) Profile(ctx context.Context, subject, sid string) ([]byte, error) {
	var data []byte
	err := s.pool.QueryRow(ctx, "select app.session_profile($1,$2)", subject, sid).Scan(&data)
	return data, err
}
func (s pgSessions) Switch(ctx context.Context, subject, sid, role string) (bool, error) {
	var ok bool
	err := s.pool.QueryRow(ctx, "select app.switch_session_role($1,$2,$3)", subject, sid, role).Scan(&ok)
	return ok, err
}
func (s pgSessions) Revoke(ctx context.Context, subject, sid string) error {
	_, err := s.pool.Exec(ctx, "select app.revoke_session($1,$2)", subject, sid)
	return err
}

// restSessions calls the public.simpro_*session* wrappers with the secret key.
type restSessions struct{ store *database.RestStore }

func (s restSessions) Profile(ctx context.Context, subject, sid string) ([]byte, error) {
	raw, err := s.store.Scope(ctx, database.RestContext{}, false).CallJSON("simpro_session_profile", map[string]any{"p_subject": subject, "p_sid": sid})
	if err != nil || string(raw) == "null" {
		return nil, ErrSession
	}
	return raw, nil
}
func (s restSessions) Switch(ctx context.Context, subject, sid, role string) (bool, error) {
	raw, err := s.store.Scope(ctx, database.RestContext{}, false).CallJSON("simpro_switch_session_role", map[string]any{"p_subject": subject, "p_sid": sid, "p_role": role})
	if err != nil {
		return false, err
	}
	var ok bool
	return ok, json.Unmarshal(raw, &ok)
}
func (s restSessions) Revoke(ctx context.Context, subject, sid string) error {
	_, err := s.store.Scope(ctx, database.RestContext{}, false).CallJSON("simpro_revoke_session", map[string]any{"p_subject": subject, "p_sid": sid})
	return err
}

// New authenticates against Supabase Auth and resolves profiles through a direct PostgreSQL pool.
func New(url, key string, pool *pgxpool.Pool) *Provider {
	return NewWithSessions(url, key, pgSessions{pool})
}

// NewREST resolves profiles through the Supabase REST API (HTTPS only).
func NewREST(url, key string, store *database.RestStore) *Provider {
	return NewWithSessions(url, key, restSessions{store})
}

func NewWithSessions(url, key string, sessions Sessions) *Provider {
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.MaxIdleConns = 64
	transport.MaxIdleConnsPerHost = 16
	transport.IdleConnTimeout = 90 * time.Second
	transport.ForceAttemptHTTP2 = true
	return &Provider{
		issuer:   strings.TrimRight(url, "/") + "/auth/v1",
		key:      key,
		http:     &http.Client{Timeout: 10 * time.Second, Transport: transport},
		sessions: sessions,
		cache:    make(map[string]cachedProfile),
	}
}
func (p *Provider) call(ctx context.Context, method, path, token string, input, output any) error {
	return p.send(ctx, p.key, method, path, token, input, output)
}
func (p *Provider) send(ctx context.Context, key, method, path, token string, input, output any) error {
	var body io.Reader
	if input != nil {
		raw, err := json.Marshal(input)
		if err != nil {
			return err
		}
		body = bytes.NewReader(raw)
	}
	req, err := http.NewRequestWithContext(ctx, method, p.issuer+path, body)
	if err != nil {
		return err
	}
	req.Header.Set("apikey", key)
	if token == "" && key == p.serviceKey && strings.HasPrefix(key, "ey") {
		token = key // kunci server versi lama berupa JWT dan harus dikirim juga sebagai Bearer
	}
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	resp, err := p.http.Do(req)
	if err != nil {
		return ErrUnavailable
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusTooManyRequests || resp.StatusCode >= 500 {
		return ErrUnavailable
	}
	if resp.StatusCode/100 != 2 {
		return ErrSession
	}
	if output != nil {
		return json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(output)
	}
	return nil
}

type jwk struct{ Kid, Kty, Crv, X, Y, N, E string }

func (k jwk) publicKey() any {
	number := func(s string) *big.Int {
		b, err := base64.RawURLEncoding.DecodeString(s)
		if err != nil {
			return new(big.Int)
		}
		return new(big.Int).SetBytes(b)
	}
	switch k.Kty {
	case "EC":
		x, y := number(k.X), number(k.Y)
		if k.Crv == "P-256" && elliptic.P256().IsOnCurve(x, y) {
			return &ecdsa.PublicKey{Curve: elliptic.P256(), X: x, Y: y}
		}
	case "RSA":
		n, e := number(k.N), number(k.E)
		if n.BitLen() >= 2048 && e.IsInt64() && e.Int64() >= 3 && e.BitLen() <= 31 {
			return &rsa.PublicKey{N: n, E: int(e.Int64())}
		}
	}
	return nil
}
func (p *Provider) keyFor(ctx context.Context, kid string) (any, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	age := time.Since(p.fetched)
	if k := p.keys[kid]; k != nil && age < 5*time.Minute {
		return k, nil
	}
	if age < 10*time.Second {
		return nil, ErrSession
	}
	p.fetched = time.Now()
	p.keys = nil
	var data struct{ Keys []jwk }
	if err := p.call(ctx, "GET", "/.well-known/jwks.json", "", nil, &data); err != nil {
		return nil, err
	}
	p.keys = map[string]any{}
	for _, k := range data.Keys {
		if key := k.publicKey(); key != nil {
			p.keys[k.Kid] = key
		}
	}
	if k := p.keys[kid]; k != nil {
		return k, nil
	}
	return nil, ErrSession
}

type claims struct {
	SessionID string `json:"session_id"`
	Email     string `json:"email"`
	jwt.RegisteredClaims
}

func (p *Provider) verify(ctx context.Context, raw string) (*claims, error) {
	c := new(claims)
	_, err := jwt.ParseWithClaims(raw, c, func(t *jwt.Token) (any, error) {
		kid, _ := t.Header["kid"].(string)
		if kid == "" {
			return nil, ErrSession
		}
		return p.keyFor(ctx, kid)
	}, jwt.WithValidMethods([]string{"ES256", "RS256"}), jwt.WithAudience("authenticated"), jwt.WithIssuer(p.issuer), jwt.WithExpirationRequired())
	if err != nil || uuid.Validate(c.SessionID) != nil || uuid.Validate(c.Subject) != nil {
		return nil, ErrSession
	}
	return c, nil
}
func cloneUser(u model.User) *model.User {
	copied := u
	if len(u.Roles) > 0 {
		copied.Roles = append([]model.Role(nil), u.Roles...)
	}
	return &copied
}

func (p *Provider) sessionCacheKey(subject, sid string) string {
	return subject + ":" + sid
}

func (p *Provider) evictSession(subject, sid string) {
	if p.cache == nil {
		return
	}
	p.cacheMu.Lock()
	delete(p.cache, p.sessionCacheKey(subject, sid))
	p.cacheMu.Unlock()
}

func (p *Provider) profile(ctx context.Context, c *claims) (*model.User, error) {
	key := p.sessionCacheKey(c.Subject, c.SessionID)
	now := time.Now()
	if p.cache != nil {
		p.cacheMu.RLock()
		entry, ok := p.cache[key]
		p.cacheMu.RUnlock()
		if ok && now.Before(entry.expiresAt) {
			return cloneUser(entry.user), nil
		}
	}
	var user model.User
	data, err := p.sessions.Profile(ctx, c.Subject, c.SessionID)
	if err != nil || len(data) == 0 || json.Unmarshal(data, &user) != nil || !user.IsActive || user.ActiveRole == "" {
		return nil, ErrSession
	}
	if p.cache != nil {
		p.cacheMu.Lock()
		if len(p.cache) >= sessionCacheMax {
			for k, v := range p.cache {
				if now.After(v.expiresAt) {
					delete(p.cache, k)
				}
			}
			if len(p.cache) >= sessionCacheMax {
				clear(p.cache)
			}
		}
		p.cache[key] = cachedProfile{user: *cloneUser(user), expiresAt: now.Add(sessionCacheTTL)}
		p.cacheMu.Unlock()
	}
	return cloneUser(user), nil
}
func (p *Provider) Authenticate(ctx context.Context, token string) (*model.User, error) {
	c, err := p.verify(ctx, token)
	if err != nil {
		return nil, err
	}
	return p.profile(ctx, c)
}
func (p *Provider) exchange(ctx context.Context, grant string, body any) (*model.AuthResponse, error) {
	var tokens model.AuthTokens
	if err := p.call(ctx, "POST", "/token?grant_type="+grant, "", body, &tokens); err != nil {
		return nil, err
	}
	user, err := p.Authenticate(ctx, tokens.AccessToken)
	if err != nil {
		return nil, err
	}
	return &model.AuthResponse{User: user, Tokens: &tokens}, nil
}
func (p *Provider) Login(ctx context.Context, req *model.LoginRequest) (*model.AuthResponse, error) {
	var tokens model.AuthTokens
	err := p.call(ctx, "POST", "/token?grant_type=password", "", map[string]string{"email": loginEmail(req.Username), "password": req.Password}, &tokens)
	if errors.Is(err, ErrSession) {
		return nil, ErrCredentials
	}
	if err != nil {
		return nil, err
	}
	c, err := p.verify(ctx, tokens.AccessToken)
	if err != nil {
		return nil, ErrUnavailable
	}
	user, err := p.profile(ctx, c)
	if err != nil {
		// Kata sandinya benar, tetapi profilnya nonaktif atau belum punya peran.
		return nil, ErrNoAccess
	}
	return &model.AuthResponse{User: user, Tokens: &tokens}, nil
}
func (p *Provider) Refresh(ctx context.Context, req *model.RefreshTokenRequest) (*model.AuthTokens, error) {
	out, err := p.exchange(ctx, "refresh_token", req)
	if err != nil {
		return nil, err
	}
	return out.Tokens, nil
}
func (p *Provider) Register(ctx context.Context, req *model.RegisterRequest) error {
	return p.call(ctx, "POST", "/signup", "", map[string]any{"email": req.Email, "password": req.Password, "data": map[string]string{"nama_lengkap": req.NamaLengkap}}, nil)
}
func (p *Provider) Switch(ctx context.Context, token string, role model.Role) (*model.AuthResponse, error) {
	c, err := p.verify(ctx, token)
	if err != nil {
		return nil, err
	}
	ok, err := p.sessions.Switch(ctx, c.Subject, c.SessionID, string(role))
	if err != nil || !ok {
		return nil, ErrSession
	}
	p.evictSession(c.Subject, c.SessionID)
	u, err := p.profile(ctx, c)
	if err != nil {
		return nil, err
	}
	return &model.AuthResponse{User: u, Tokens: &model.AuthTokens{AccessToken: token, TokenType: "Bearer", ExpiresIn: int64(time.Until(c.ExpiresAt.Time).Seconds())}}, nil
}

func (p *Provider) Logout(ctx context.Context, token string) error {
	c, err := p.verify(ctx, token)
	if err != nil {
		return err
	}
	p.evictSession(c.Subject, c.SessionID)
	if err = p.sessions.Revoke(ctx, c.Subject, c.SessionID); err != nil {
		return ErrSession
	}
	return p.call(ctx, "POST", "/logout?scope=local", token, nil, nil)
}
