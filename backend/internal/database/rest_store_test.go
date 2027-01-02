package database_test

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/jackc/pgx/v5"
	"simpro-backend/internal/database"
)

type recorded struct {
	method, path, query, prefer, user, role, body string
}

func restFixture(t *testing.T, reply func(r *http.Request) (int, string, map[string]string)) (*database.RestStore, *[]recorded) {
	t.Helper()
	var mu sync.Mutex
	var calls []recorded
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("apikey") != "secret-key" {
			http.Error(w, `{"message":"Invalid API key"}`, http.StatusUnauthorized)
			return
		}
		body, _ := io.ReadAll(r.Body)
		mu.Lock()
		calls = append(calls, recorded{r.Method, r.URL.Path, r.URL.RawQuery, r.Header.Get("Prefer"), r.Header.Get("X-Simpro-User-Id"), r.Header.Get("X-Simpro-Active-Role"), string(body)})
		mu.Unlock()
		status, out, headers := reply(r)
		for k, v := range headers {
			w.Header().Set(k, v)
		}
		w.WriteHeader(status)
		_, _ = io.WriteString(w, out)
	}))
	t.Cleanup(srv.Close)
	base := database.NewRestStore(database.NewSupabaseClient(srv.URL, "secret-key"))
	return base.Scope(context.Background(), database.RestContext{UserID: "u-1", Role: "DOSEN"}, true), &calls
}

func TestRestStoreSendsUserContextAndTranslatesSearch(t *testing.T) {
	store, calls := restFixture(t, func(*http.Request) (int, string, map[string]string) { return 200, `[{"id":"p1"}]`, nil })
	var rows []map[string]string
	if err := store.Select("profiles", map[string]string{"search": "Rina", "select": "id", "limit": "5"}, &rows); err != nil {
		t.Fatal(err)
	}
	c := (*calls)[0]
	if c.user != "u-1" || c.role != "DOSEN" || c.path != "/rest/v1/profiles" {
		t.Fatalf("context headers or path missing: %+v", c)
	}
	if !strings.Contains(c.query, "or=%28nama_lengkap.ilike.%22%2ARina%2A%22%2Cemail.ilike.%22%2ARina%2A%22%29") || !strings.Contains(c.query, "limit=5") {
		t.Fatalf("search not translated: %s", c.query)
	}
	if len(rows) != 1 || !store.Internal() {
		t.Fatal("rows or internal flag lost")
	}
}

func TestRestStoreTripParticipantUsesMemberships(t *testing.T) {
	store, calls := restFixture(t, func(r *http.Request) (int, string, map[string]string) {
		if r.URL.Path == "/rest/v1/travel_members" {
			return 200, `[{"travel_order_id":"t-9"}]`, nil
		}
		return 200, `[]`, nil
	})
	if err := store.Select("travel_orders", map[string]string{"trip_participant": "u-1", "status": "eq.DIAJUKAN"}, nil); err != nil {
		t.Fatal(err)
	}
	if len(*calls) != 2 || !strings.Contains((*calls)[1].query, "or=%28diajukan_oleh.eq.%22u-1%22%2Cid.in.%28%22t-9%22%29%29") || !strings.Contains((*calls)[1].query, "status=eq.DIAJUKAN") {
		t.Fatalf("participant filter wrong: %+v", *calls)
	}
}

func TestRestStoreMutationsRequireRows(t *testing.T) {
	store, calls := restFixture(t, func(*http.Request) (int, string, map[string]string) { return 200, `[]`, nil })
	err := store.Update("travel_orders", map[string]string{"id": "eq.t-1"}, map[string]string{"status": "DIAJUKAN"}, nil)
	if !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("missing row not reported: %v", err)
	}
	if (*calls)[0].method != http.MethodPatch || (*calls)[0].prefer != "return=representation" || strings.Contains((*calls)[0].query, "limit") {
		t.Fatalf("update request wrong: %+v", (*calls)[0])
	}
	if store.Update("travel_orders", map[string]string{}, map[string]string{"status": "x"}, nil) == nil {
		t.Fatal("unfiltered update accepted")
	}
	if store.Delete("travel_costs", map[string]string{"travel_order_id": "gt.1"}) == nil {
		t.Fatal("unsupported filter accepted")
	}
}

func TestRestStoreCountAndWrappedFunctions(t *testing.T) {
	store, calls := restFixture(t, func(r *http.Request) (int, string, map[string]string) {
		switch r.URL.Path {
		case "/rest/v1/complaints":
			return 206, `[{}]`, map[string]string{"Content-Range": "0-0/42"}
		case "/rest/v1/rpc/simpro_process_complaint_deadlines":
			return 200, `3`, nil
		}
		return 200, `{"success":true}`, nil
	})
	n, err := store.Count("complaints", map[string]string{"status": "eq.DITERIMA", "order": "created_at.desc"})
	if err != nil || n != 42 {
		t.Fatalf("count = %d, %v", n, err)
	}
	var out map[string]any
	if err := store.RPC("apply_rka_version", map[string]interface{}{"p_version": "v-1"}, &out); err != nil || out["success"] != true {
		t.Fatalf("rpc failed: %v %v", out, err)
	}
	if got, err := store.RunComplaintDeadlines(true); err != nil || got != 3 {
		t.Fatalf("deadlines = %d, %v", got, err)
	}
	if err := store.SaveTripCosts("t-1", []byte(`[{"komponen":"TRANSPORTASI"}]`), false); err != nil {
		t.Fatal(err)
	}
	if store.RPC("drop_everything", map[string]interface{}{}, nil) == nil {
		t.Fatal("unknown function reachable")
	}
	var args map[string]json.RawMessage
	last := (*calls)[len(*calls)-1]
	if last.path != "/rest/v1/rpc/simpro_save_trip_costs" || json.Unmarshal([]byte(last.body), &args) != nil || string(args["p_lines"]) != `[{"komponen":"TRANSPORTASI"}]` {
		t.Fatalf("trip costs call wrong: %+v", last)
	}
	if (*calls)[1].path != "/rest/v1/rpc/simpro_apply_rka_version" {
		t.Fatalf("wrapper not used: %+v", (*calls)[1])
	}
}

func TestRestStoreReportsRejectedKey(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, `{"message":"Invalid API key"}`, http.StatusUnauthorized)
	}))
	defer srv.Close()
	store := database.NewRestStore(database.NewSupabaseClient(srv.URL, "revoked"))
	if _, err := store.Count("app_settings", nil); err == nil || !strings.Contains(err.Error(), "401") {
		t.Fatalf("rejected key not reported: %v", err)
	}
}

func TestRestStoreBulkInsertAndSelectWithCount(t *testing.T) {
	store, calls := restFixture(t, func(r *http.Request) (int, string, map[string]string) {
		switch r.Method {
		case http.MethodPost:
			return 201, `[{"id":"q1"},{"id":"q2"}]`, nil
		case http.MethodGet:
			return 206, `[{"id":"t1"}]`, map[string]string{"Content-Range": "0-0/17"}
		}
		return 200, `[]`, nil
	})

	rows := []map[string]any{
		{"id": "q1", "aspek": "A"},
		{"id": "q2", "aspek": "B"},
	}
	if err := store.Insert("survey_questions", rows, nil); err != nil {
		t.Fatalf("bulk insert failed: %v", err)
	}
	if len(*calls) != 1 || (*calls)[0].method != http.MethodPost || !strings.Contains((*calls)[0].prefer, "missing=default") {
		t.Fatalf("bulk insert should send 1 POST with missing=default: %+v", *calls)
	}

	var out []map[string]string
	total, err := database.SelectWithCount(store, "travel_orders", map[string]string{"limit": "20", "offset": "0"}, nil, &out)
	if err != nil {
		t.Fatalf("SelectWithCount failed: %v", err)
	}
	if total != 17 || len(out) != 1 {
		t.Fatalf("SelectWithCount got total=%d len=%d", total, len(out))
	}
	if len(*calls) != 2 || (*calls)[1].prefer != "count=exact" {
		t.Fatalf("SelectWithCount should use 1 GET with count=exact: %+v", *calls)
	}
}

func TestSupabaseClientUsesPooledTransport(t *testing.T) {
	client := database.NewSupabaseClient("https://example.supabase.co", "key")
	tr, ok := client.HTTPClient.Transport.(*http.Transport)
	if !ok || tr == nil {
		t.Fatalf("expected custom *http.Transport, got %T", client.HTTPClient.Transport)
	}
	if tr.MaxIdleConnsPerHost < 16 || !tr.ForceAttemptHTTP2 {
		t.Fatalf("transport not tuned for concurrent HTTPS: MaxIdleConnsPerHost=%d HTTP2=%v", tr.MaxIdleConnsPerHost, tr.ForceAttemptHTTP2)
	}
}
