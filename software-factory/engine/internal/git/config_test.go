package git

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
)

// writeFile escribe content en path, creando sus carpetas.
func writeFile(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o750); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
}

// writeScript escribe en path un guion de sh ejecutable con body.
func writeScript(t *testing.T, path, body string) {
	t.Helper()
	writeFile(t, path, "#!/bin/sh\n"+body)
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(path, info.Mode()|0o100); err != nil {
		t.Fatal(err)
	}
}

// markerScript escribe en path un guion que crea mark y devuelve unas credenciales.
func markerScript(t *testing.T, path, mark string) {
	t.Helper()
	writeScript(t, path, "touch '"+mark+"'\necho username=persona\necho password=secreto\n")
}

// La configuración de la persona (HOME y XDG_CONFIG_HOME) y un GIT_ASKPASS heredado no cambian lo
// que hace Repo: ni sus credenciales llegan a un remoto que rechaza la autenticación, ni su firma
// o su ignore cambian un commit.
func TestIgnoresThePersonsConfiguration(t *testing.T) {
	ctx := t.Context()
	origin, _ := newOrigin(t)
	home := t.TempDir()
	marks := t.TempDir()
	markerScript(t, filepath.Join(home, "helper"), filepath.Join(marks, "helper"))
	markerScript(t, filepath.Join(home, "askpass"), filepath.Join(marks, "askpass"))
	writeFile(t, filepath.Join(home, ".gitconfig"), "[credential]\n\thelper = "+filepath.Join(home, "helper")+
		"\n[commit]\n\tgpgsign = true\n")
	writeFile(t, filepath.Join(home, ".config", "git", "ignore"), "ignorado.txt\n")
	t.Setenv("HOME", home)
	t.Setenv("XDG_CONFIG_HOME", filepath.Join(home, ".config"))
	t.Setenv("GIT_ASKPASS", filepath.Join(home, "askpass"))
	// Con un proxy, el 401 no llegaría y la prueba aprobaría en falso.
	t.Setenv("NO_PROXY", "*")
	t.Setenv("no_proxy", "*")

	var requests atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		requests.Add(1)
		w.Header().Set("WWW-Authenticate", `Basic realm="GitHub"`)
		w.WriteHeader(http.StatusUnauthorized)
	}))
	defer server.Close()

	r, dir := cloneOrigin(t, origin)
	var remoteErr *RemoteError
	if err := r.Fetch(ctx, server.URL+"/a/b.git"); !errors.As(err, &remoteErr) {
		t.Errorf("Fetch con un 401: err = %v, se esperaba *RemoteError", err)
	}
	if requests.Load() == 0 {
		t.Fatal("git no ha llegado al servidor que responde 401")
	}
	for _, mark := range []string{"helper", "askpass"} {
		if _, err := os.Stat(filepath.Join(marks, mark)); err == nil {
			t.Errorf("git ha pedido las credenciales de la persona a su %s", mark)
		}
	}

	writeFile(t, filepath.Join(dir, "ignorado.txt"), "x\n")
	for _, args := range [][]string{{"add", "ignorado.txt"}, {"commit", "-q", "-m", "sin firma"}} {
		if _, err := r.(*repo).git(ctx, args...); err != nil {
			t.Fatal(err)
		}
	}
	if files := setupGit(t, dir, "show", "--name-only", "--format=", "HEAD"); files != "ignorado.txt" {
		t.Errorf("ficheros del commit = %q, se esperaba ignorado.txt", files)
	}
}
