package database

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// RestContext identifies who a REST request acts for. Supabase receives it as
// X-Simpro-* headers, which app.ctx() trusts only for the service_role key
// (migration 20261215045619_enable_https_backend_access.sql).
type RestContext struct {
	UserID      string
	Role        string
	SurveyToken string
	TicketHash  string
}

// RestStore implements Scoped over the Supabase REST API (HTTPS, port 443), for
// networks that block direct PostgreSQL connections. Every call is its own
// database transaction; multi-table rules run inside the wrapped database functions.
type RestStore struct {
	client     *SupabaseClient
	ctx        context.Context
	rc         RestContext
	internal   bool
	onRollback []func()
}

var (
	_ Scoped = (*RestStore)(nil)
	_ Scoped = (*TxStore)(nil)
)

func NewRestStore(client *SupabaseClient) *RestStore {
	return &RestStore{client: client, ctx: context.Background()}
}

// Scope returns a store bound to one request. internal marks a signed-in user.
func (s *RestStore) Scope(ctx context.Context, rc RestContext, internal bool) *RestStore {
	return &RestStore{client: s.client, ctx: ctx, rc: rc, internal: internal}
}

// ConcurrentReads reports whether several reads may use the store at once. Each REST call
// is independent; a TxStore shares one PostgreSQL connection and must stay sequential.
func ConcurrentReads(store Store) bool {
	_, ok := store.(*RestStore)
	return ok
}

func (s *RestStore) Context() context.Context { return s.ctx }
func (s *RestStore) Internal() bool           { return s.internal }
func (s *RestStore) OnRollback(f func())      { s.onRollback = append(s.onRollback, f) }

// Cleanup runs the compensation callbacks of a failed request (e.g. delete uploaded bytes).
func (s *RestStore) Cleanup() {
	for _, f := range s.onRollback {
		f()
	}
	s.onRollback = nil
}

func (s *RestStore) do(method, endpoint string, body any, prefer string) ([]byte, http.Header, error) {
	var reader io.Reader
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			return nil, nil, err
		}
		reader = bytes.NewReader(raw)
	}
	req, err := s.client.newRequest(method, endpoint, reader)
	if err != nil {
		return nil, nil, err
	}
	req = req.WithContext(s.ctx)
	for name, value := range map[string]string{
		"X-Simpro-User-Id": s.rc.UserID, "X-Simpro-Active-Role": s.rc.Role,
		"X-Simpro-Survey-Token": s.rc.SurveyToken, "X-Simpro-Ticket-Hash": s.rc.TicketHash,
	} {
		if value != "" {
			req.Header.Set(name, value)
		}
	}
	if prefer != "" {
		req.Header.Set("Prefer", prefer)
	}
	resp, err := s.client.HTTPClient.Do(req)
	if err != nil {
		return nil, nil, errors.New("layanan Supabase tidak dapat dihubungi")
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 32<<20))
	if err != nil {
		return nil, nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		var pg struct {
			Code    string `json:"code"`
			Message string `json:"message"`
		}
		_ = json.Unmarshal(raw, &pg)
		return nil, nil, fmt.Errorf("supabase %s %s gagal (status %d, kode %s): %s", method, strings.SplitN(endpoint, "?", 2)[0], resp.StatusCode, pg.Code, pg.Message)
	}
	return raw, resp.Header, nil
}

// quote makes a value safe inside a PostgREST or=(...) list.
func quote(v string) string {
	return `"` + strings.NewReplacer(`\`, `\\`, `"`, `\"`).Replace(v) + `"`
}

// query converts repository filters (the TxStore dialect) to PostgREST parameters.
func (s *RestStore) query(params map[string]string, mutation bool) (url.Values, error) {
	v := url.Values{}
	var groups []string
	for key, value := range params {
		switch key {
		case "or":
			groups = append(groups, strings.TrimSuffix(strings.TrimPrefix(value, "("), ")"))
		case "search":
			pattern := quote("*" + value + "*")
			groups = append(groups, "nama_lengkap.ilike."+pattern+",email.ilike."+pattern)
		case "trip_participant":
			var rows []struct {
				ID string `json:"travel_order_id"`
			}
			if err := s.Select("travel_members", map[string]string{"select": "travel_order_id", "user_id": "eq." + value}, &rows); err != nil {
				return nil, err
			}
			cond := "diajukan_oleh.eq." + quote(value)
			if len(rows) > 0 {
				ids := make([]string, len(rows))
				for i, r := range rows {
					ids[i] = quote(r.ID)
				}
				cond += ",id.in.(" + strings.Join(ids, ",") + ")"
			}
			groups = append(groups, cond)
		case "select", "order", "limit", "offset":
			if !mutation {
				v.Set(key, value)
			}
		default:
			op, _, ok := strings.Cut(value, ".")
			if !ok || (op != "eq" && op != "in") {
				return nil, errors.New("unsupported repository filter")
			}
			v.Set(key, value)
		}
	}
	switch len(groups) {
	case 0:
	case 1:
		v.Set("or", "("+groups[0]+")")
	default:
		for i, g := range groups {
			groups[i] = "or(" + g + ")"
		}
		v.Set("and", "("+strings.Join(groups, ",")+")")
	}
	return v, nil
}

func endpoint(table string, v url.Values) string {
	if len(v) == 0 {
		return table
	}
	return table + "?" + v.Encode()
}

func decode(raw []byte, dest any) error {
	if dest == nil || len(raw) == 0 {
		return nil
	}
	return json.Unmarshal(raw, dest)
}

func (s *RestStore) Select(table string, params map[string]string, dest any) error {
	v, err := s.query(params, false)
	if err != nil {
		return err
	}
	raw, _, err := s.do(http.MethodGet, endpoint(table, v), nil, "")
	if err != nil {
		return err
	}
	return decode(raw, dest)
}

func parseTotalCount(header http.Header) (int, bool, error) {
	raw := header.Get("Content-Range")
	if raw == "" {
		return 0, false, nil
	}
	_, after, ok := strings.Cut(raw, "/")
	if !ok {
		return 0, false, nil
	}
	var total int
	if _, err := fmt.Sscanf(after, "%d", &total); err != nil {
		return 0, false, errors.New("jumlah data tidak terbaca")
	}
	return total, true, nil
}

// SelectCount fetches rows and the exact total count in a single PostgREST request.
func (s *RestStore) SelectCount(table string, params map[string]string, dest any) (int, error) {
	v, err := s.query(params, false)
	if err != nil {
		return 0, err
	}
	raw, header, err := s.do(http.MethodGet, endpoint(table, v), nil, "count=exact")
	if err != nil {
		return 0, err
	}
	if err := decode(raw, dest); err != nil {
		return 0, err
	}
	total, _, err := parseTotalCount(header)
	return total, err
}

// SelectWithCount combines Select and Count into one HTTP roundtrip when using RestStore,
// and falls back to Select + Count for TxStore or test stores.
func SelectWithCount(store Store, table string, params, countParams map[string]string, dest any) (int, error) {
	if rs, ok := store.(*RestStore); ok {
		return rs.SelectCount(table, params, dest)
	}
	if err := store.Select(table, params, dest); err != nil {
		return 0, err
	}
	total, _ := store.Count(table, countParams)
	return total, nil
}

func (s *RestStore) Count(table string, params map[string]string) (int, error) {
	filters := make(map[string]string, len(params))
	for k, val := range params {
		if k != "select" && k != "order" && k != "limit" && k != "offset" {
			filters[k] = val
		}
	}
	v, err := s.query(filters, false)
	if err != nil {
		return 0, err
	}
	v.Set("select", "*")
	v.Set("limit", "1")
	_, header, err := s.do(http.MethodGet, endpoint(table, v), nil, "count=exact")
	if err != nil {
		return 0, err
	}
	total, _, err := parseTotalCount(header)
	return total, err
}

// mutate mirrors TxStore: an operation that must touch a row returns pgx.ErrNoRows otherwise.
func (s *RestStore) mutate(method, table string, v url.Values, body, dest any, requireRow bool, prefer string) error {
	if prefer == "" {
		prefer = "return=representation"
	}
	raw, _, err := s.do(method, endpoint(table, v), body, prefer)
	if err != nil {
		return err
	}
	if requireRow {
		var rows []json.RawMessage
		if err := json.Unmarshal(raw, &rows); err != nil || len(rows) == 0 {
			return pgx.ErrNoRows
		}
	}
	return decode(raw, dest)
}

func isJSONArray(data any) bool {
	raw, err := json.Marshal(data)
	if err != nil {
		return false
	}
	trimmed := bytes.TrimSpace(raw)
	return len(trimmed) > 0 && trimmed[0] == '['
}

func (s *RestStore) Insert(table string, data, dest any) error {
	prefer := "return=representation"
	if isJSONArray(data) {
		prefer = "return=representation,missing=default"
	}
	return s.mutate(http.MethodPost, table, nil, data, dest, true, prefer)
}

func (s *RestStore) Update(table string, filters map[string]string, data, dest any) error {
	v, err := s.query(filters, true)
	if err != nil || len(v) == 0 {
		return errors.New("invalid update filter")
	}
	return s.mutate(http.MethodPatch, table, v, data, dest, true, "return=representation")
}

func (s *RestStore) Delete(table string, filters map[string]string) error {
	v, err := s.query(filters, true)
	if err != nil || len(v) == 0 {
		return errors.New("invalid delete filter")
	}
	return s.mutate(http.MethodDelete, table, v, nil, nil, filters["id"] != "", "return=representation")
}

// rpc calls one of the public.simpro_* wrappers; nothing else is reachable.
func (s *RestStore) rpc(name string, args map[string]any, dest any) error {
	raw, _, err := s.do(http.MethodPost, "rpc/"+name, args, "")
	if err != nil {
		return err
	}
	return decode(raw, dest)
}

func (s *RestStore) RPC(name string, data, dest any) error {
	p, ok := data.(map[string]interface{})
	if !ok {
		return errors.New("invalid function arguments")
	}
	switch name {
	case "apply_rka_version":
		return s.rpc("simpro_apply_rka_version", map[string]any{"p_version": p["p_version"]}, dest)
	case "confirm_business_trip":
		return s.rpc("simpro_confirm_business_trip", map[string]any{"p_trip": p["p_trip"]}, dest)
	}
	return errors.New("unknown database function")
}

func (s *RestStore) ScopeTicket(hash string) error {
	s.rc.TicketHash = hash
	return nil
}

func (s *RestStore) SpendPermit(digest string, expiry time.Time, ticket string) error {
	return s.rpc("simpro_spend_permit", map[string]any{"p_digest": digest, "p_expiry": expiry, "p_ticket": ticket}, nil)
}

func (s *RestStore) SaveTripCosts(trip string, lines []byte, actual bool) error {
	return s.rpc("simpro_save_trip_costs", map[string]any{"p_trip": trip, "p_lines": json.RawMessage(lines), "p_actual": actual}, nil)
}

func (s *RestStore) RunComplaintDeadlines(closeCompleted bool) (int, error) {
	var n int
	err := s.rpc("simpro_process_complaint_deadlines", map[string]any{"p_close_completed": closeCompleted}, &n)
	return n, err
}

// CallJSON calls a session wrapper for the identity provider and returns its raw JSON.
func (s *RestStore) CallJSON(name string, args map[string]any) (json.RawMessage, error) {
	switch name {
	case "simpro_session_profile", "simpro_switch_session_role", "simpro_revoke_session":
	default:
		return nil, errors.New("unknown session function")
	}
	raw, _, err := s.do(http.MethodPost, "rpc/"+name, args, "")
	return raw, err
}
