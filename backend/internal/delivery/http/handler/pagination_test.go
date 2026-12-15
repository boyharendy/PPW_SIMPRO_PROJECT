package handler

import (
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestPaginationQueryNormalizesInvalidValues(t *testing.T) {
	gin.SetMode(gin.TestMode)
	cases := []struct {
		query     string
		wantPage  int
		wantLimit int
	}{
		{"", 1, 20},
		{"?page=3&limit=8", 3, 8},
		{"?page=0&limit=0", 1, 20},
		{"?page=-2&limit=-5", 1, 20},
		{"?page=abc&limit=xyz", 1, 20},
	}
	for _, tc := range cases {
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest("GET", "/x"+tc.query, nil)
		page, limit := paginationQuery(c, 20)
		if page != tc.wantPage || limit != tc.wantLimit {
			t.Errorf("%q: got page=%d limit=%d, want %d/%d", tc.query, page, limit, tc.wantPage, tc.wantLimit)
		}
	}
}
