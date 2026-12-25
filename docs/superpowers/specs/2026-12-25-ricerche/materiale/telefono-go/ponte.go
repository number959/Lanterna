//go:build ponte

package main

// Il ponte senza porta aperta: Java (su Android, Kotlin) chiama l'agente nello stesso processo. Richiesta e risposta
// passano come testo HTTP, solo per tenere corta la prova.

/*
#include <jni.h>
static jsize lung(JNIEnv *e, jbyteArray a) { return (*e)->GetArrayLength(e, a); }
static void leggi(JNIEnv *e, jbyteArray a, jsize n, void *p) { (*e)->GetByteArrayRegion(e, a, 0, n, p); }
static jbyteArray scrivi(JNIEnv *e, jsize n, void *p) {
	jbyteArray a = (*e)->NewByteArray(e, n);
	if (a) (*e)->SetByteArrayRegion(e, a, 0, n, p);
	return a;
}
*/
import "C"

import (
	"bufio"
	"bytes"
	"net/http"
	"net/http/httptest"
	"os"
	"sync"
	"unsafe"
)

var agente = sync.OnceValue(func() http.Handler { _, h := prepara(os.Getenv("DATI")); return h })

//export Java_Ponte_rispondi
func Java_Ponte_rispondi(env *C.JNIEnv, _ C.jclass, richiesta C.jbyteArray) C.jbyteArray {
	b := make([]byte, int(C.lung(env, richiesta))+1) // +1: mai un buffer vuoto
	C.leggi(env, richiesta, C.jsize(len(b)-1), unsafe.Pointer(&b[0]))
	w := httptest.NewRecorder()
	if r, err := http.ReadRequest(bufio.NewReader(bytes.NewReader(b[:len(b)-1]))); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
	} else {
		r.Host = "127.0.0.1"
		r.Header.Del("Origin")
		r.Header.Del("Sec-Fetch-Site")
		agente().ServeHTTP(w, r)
	}
	var u bytes.Buffer
	_ = w.Result().Write(&u)
	return C.scrivi(env, C.jsize(u.Len()), unsafe.Pointer(&u.Bytes()[0]))
}
