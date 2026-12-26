package mailer

import (
	"bufio"
	"net"
	"strings"
	"testing"
)

func TestSend(t *testing.T) {
	if New("smtp.gmail.com:587", "", "x") != nil || New("smtp.gmail.com:587", "a@gmail.com", " ") != nil {
		t.Fatal("akun pengirim yang belum lengkap harus dianggap belum aktif")
	}
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	got := make(chan string, 1)
	go func() {
		conn, err := ln.Accept()
		if err != nil {
			return
		}
		defer conn.Close()
		reply := func(s string) { _, _ = conn.Write([]byte(s + "\r\n")) }
		reply("220 uji")
		var data strings.Builder
		inData := false
		for lines := bufio.NewScanner(conn); lines.Scan(); {
			line := lines.Text()
			switch {
			case inData && line == ".":
				inData = false
				reply("250 ok")
			case inData:
				data.WriteString(line + "\n")
			case strings.HasPrefix(line, "EHLO"):
				reply("250-uji\r\n250 AUTH PLAIN")
			case strings.HasPrefix(line, "AUTH"):
				reply("235 ok")
			case line == "DATA":
				inData = true
				reply("354 lanjut")
			case line == "QUIT":
				reply("221 selesai")
				got <- data.String()
				return
			default:
				reply("250 ok")
			}
		}
	}()
	m := New(ln.Addr().String(), "simpro@gmail.com", "abcd efgh ijkl mnop")
	if m.password != "abcdefghijklmnop" {
		t.Fatal("spasi pada sandi aplikasi harus dibuang")
	}
	if err := m.Send("a@gmail.com\r\nBcc: b@gmail.com", "Kode", "isi"); err == nil {
		t.Fatal("alamat berisi baris baru diterima")
	}
	if err := m.Send("a@gmail.com", "Kode SIMPRO", "baris satu\nbaris dua"); err != nil {
		t.Fatal(err)
	}
	if text := <-got; !strings.Contains(text, "To: a@gmail.com\nSubject: Kode SIMPRO\n") || !strings.HasSuffix(text, "\n\nbaris satu\nbaris dua\n") {
		t.Fatalf("isi email: %q", text)
	}
}
