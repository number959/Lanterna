package formato

import (
	"bytes"
	"testing"
)

func TestScriviCSV(t *testing.T) {
	casi := []struct {
		nome         string
		intestazione []string
		righe        [][]string
		testo        []bool
		voluto       string
	}{
		{"testo e numeri", []string{"A", "B"}, [][]string{{`x"y`, "3"}, {"p;q", ""}}, []bool{true, false},
			"\uFEFFA;B\r\n\"x\"\"y\";3\r\n\"p;q\";\r\n"},
		{"numeri fra virgolette solo se serve", []string{"N"},
			[][]string{{"1;2"}, {"a\nb"}, {`q"`}, {"x\ry"}, {"7"}}, nil,
			"\uFEFFN\r\n\"1;2\"\r\n\"a\nb\"\r\n\"q\"\"\"\r\n\"x\ry\"\r\n7\r\n"},
	}
	for _, c := range casi {
		var b bytes.Buffer
		if err := ScriviCSV(&b, c.intestazione, c.righe, c.testo); err != nil {
			t.Fatalf("%s: %v", c.nome, err)
		}
		if b.String() != c.voluto {
			t.Errorf("%s:\n%q\nvoluto:\n%q", c.nome, b.String(), c.voluto)
		}
	}
}
