package parks

import "testing"

func TestConfig(t *testing.T) {
	list, err := Enabled("themeparks")
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 2 {
		t.Fatalf("2 parcs actifs attendus, reçu %d", len(list))
	}
}

func TestInvalidConfig(t *testing.T) {
	for name, data := range map[string]string{
		"chemin dans le slug": `[{"slug":"../x","timezone":"UTC"}]`,
		"fuseau absent":       `[{"slug":"x"}]`,
		"doublon":             `[{"slug":"x","timezone":"UTC"},{"slug":"x","timezone":"UTC"}]`,
		"source absente":      `[{"slug":"x","timezone":"UTC","enabled":true}]`,
	} {
		if _, err := parse([]byte(data), "themeparks"); err == nil {
			t.Errorf("%s : une erreur était attendue", name)
		}
	}
}
