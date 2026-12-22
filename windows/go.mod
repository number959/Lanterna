module lanterna

go 1.27.2

require (
	github.com/dop251/goja v0.0.0-20250630131328-58d95d85e994
	github.com/gorilla/websocket v1.5.3
	github.com/gosnmp/gosnmp v1.47.0
	github.com/jchv/go-webview2 v0.0.0-20250406165304-0bcfea011047
	github.com/t3rm1n4l/go-mega v0.0.0-20261202162641-a908fc347dec
	golang.org/x/sys v0.30.0
	golang.org/x/text v0.3.8
)

require (
	github.com/dlclark/regexp2 v1.11.4 // indirect
	github.com/go-sourcemap/sourcemap v2.1.3+incompatible // indirect
	github.com/google/pprof v0.0.0-20230207041349-798e818bf904 // indirect
	github.com/jchv/go-winloader v0.0.0-20250406163304-c1995be93bd1 // indirect
)

replace github.com/t3rm1n4l/go-mega => ./third_party/go-mega
