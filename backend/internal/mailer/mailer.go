// Package mailer mengirim email pemberitahuan SIMPRO lewat server SMTP, misalnya Gmail.
package mailer

import (
	"crypto/tls"
	"errors"
	"fmt"
	"net"
	"net/mail"
	"net/smtp"
	"strings"
	"time"
)

type SMTP struct{ host, port, user, password string }

// New mengembalikan nil bila akun pengirim belum diisi, artinya pengiriman email belum aktif.
func New(address, user, password string) *SMTP {
	// Google menampilkan sandi aplikasi dengan spasi, padahal spasinya bukan bagian dari sandi.
	password = strings.ReplaceAll(password, " ", "")
	if user == "" || password == "" {
		return nil
	}
	host, port, err := net.SplitHostPort(address)
	if err != nil {
		host, port = address, "587"
	}
	return &SMTP{host: host, port: port, user: user, password: password}
}

// Send mengirim satu email teks. Tanpa TLS, sandi hanya dikirim bila servernya di komputer ini.
func (m *SMTP) Send(to, subject, text string) error {
	if addr, err := mail.ParseAddress(to); err != nil || addr.Address != to || strings.ContainsAny(to+subject, "\r\n") {
		return errors.New("alamat atau judul email tidak valid")
	}
	conn, err := net.DialTimeout("tcp", net.JoinHostPort(m.host, m.port), 10*time.Second)
	if err != nil {
		return err
	}
	_ = conn.SetDeadline(time.Now().Add(25 * time.Second))
	client, err := smtp.NewClient(conn, m.host)
	if err != nil {
		conn.Close()
		return err
	}
	defer client.Close()
	if ok, _ := client.Extension("STARTTLS"); ok {
		if err = client.StartTLS(&tls.Config{ServerName: m.host, MinVersion: tls.VersionTLS12}); err != nil {
			return err
		}
	}
	if err = client.Auth(smtp.PlainAuth("", m.user, m.password, m.host)); err != nil {
		return err
	}
	if err = client.Mail(m.user); err != nil {
		return err
	}
	if err = client.Rcpt(to); err != nil {
		return err
	}
	w, err := client.Data()
	if err != nil {
		return err
	}
	_, err = fmt.Fprintf(w, "From: SIMPRO <%s>\r\nTo: %s\r\nSubject: %s\r\nDate: %s\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n%s\r\n",
		m.user, to, subject, time.Now().Format(time.RFC1123Z), strings.ReplaceAll(text, "\n", "\r\n"))
	if err != nil {
		return err
	}
	if err = w.Close(); err != nil {
		return err
	}
	return client.Quit()
}
