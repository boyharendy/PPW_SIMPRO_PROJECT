package main

import (
	"sync"
	"time"

	"simpro-backend/internal/model"
	"simpro-backend/internal/repository"
)

const cachedUserTTL = 30 * time.Second

// cachedUsers menyimpan profil sebentar. Sesi lokal memeriksa pengguna pada setiap
// permintaan; tanpa ini setiap permintaan menambah satu perjalanan ke Supabase.
type cachedUsers struct {
	repository.UserRepository
	mu   sync.Mutex
	rows map[string]cachedUser
}

type cachedUser struct {
	user *model.User
	at   time.Time
}

func newCachedUsers(users repository.UserRepository) *cachedUsers {
	return &cachedUsers{UserRepository: users, rows: map[string]cachedUser{}}
}

func (c *cachedUsers) FindByID(id string) (*model.User, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if row, ok := c.rows[id]; ok && time.Since(row.at) < cachedUserTTL {
		return row.user, nil
	}
	user, err := c.UserRepository.FindByID(id)
	if err == nil {
		c.rows[id] = cachedUser{user: user, at: time.Now()}
	}
	return user, err
}
