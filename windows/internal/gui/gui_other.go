//go:build !windows

package gui

import "fmt"

func Run(string, func() string) error                    { return ErrNoWebView2 }
func Fallback(indirizzo, _ func() string, _ func() bool) { Apri(indirizzo()) }
func Apri(url string)                                    { fmt.Println("Apri nel browser:", url) }
func Error(msg string)                                   { fmt.Println(msg) }
func RuntimeVersion() string                             { return "" }
