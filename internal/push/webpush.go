// Package push envoie des alertes Web Push (VAPID, RFC 8292, et chiffrement
// aes128gcm, RFC 8291 et 8188), avec la bibliothèque standard seule.
package push

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/jplanckeel/Parkadou/internal/atomicfile"
)

const recordSize = 4096

var b64 = base64.RawURLEncoding

// decode accepte le base64url avec ou sans remplissage.
func decode(s string) ([]byte, error) { return b64.DecodeString(strings.TrimRight(s, "=")) }

// seal chiffre plaintext pour le navigateur (clé ua, secret auth).
func seal(plaintext, auth, salt []byte, ua *ecdh.PublicKey, as *ecdh.PrivateKey) ([]byte, error) {
	if len(plaintext) > recordSize-17-86 {
		return nil, errors.New("message trop long")
	}
	secret, err := as.ECDH(ua)
	if err != nil {
		return nil, err
	}
	asPub := as.PublicKey().Bytes()
	info := "WebPush: info\x00" + string(ua.Bytes()) + string(asPub)
	ikm, err := hkdf.Key(sha256.New, secret, auth, info, 32)
	if err != nil {
		return nil, err
	}
	key, err := hkdf.Key(sha256.New, ikm, salt, "Content-Encoding: aes128gcm\x00", 16)
	if err != nil {
		return nil, err
	}
	nonce, err := hkdf.Key(sha256.New, ikm, salt, "Content-Encoding: nonce\x00", 12)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	out := append([]byte{}, salt...)
	out = binary.BigEndian.AppendUint32(out, recordSize)
	out = append(out, byte(len(asPub)))
	out = append(out, asPub...)
	// 0x02 marque le dernier (et seul) enregistrement.
	return gcm.Seal(out, nonce, append(append([]byte{}, plaintext...), 2), nil), nil
}

// Encrypt chiffre un message avec une clé éphémère et un sel neufs.
func Encrypt(plaintext []byte, p256dh, auth string) ([]byte, error) {
	ua, secret, err := parseKeys(p256dh, auth)
	if err != nil {
		return nil, err
	}
	as, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		return nil, err
	}
	salt := make([]byte, 16)
	rand.Read(salt)
	return seal(plaintext, secret, salt, ua, as)
}

func parseKeys(p256dh, auth string) (*ecdh.PublicKey, []byte, error) {
	raw, err := decode(p256dh)
	if err != nil {
		return nil, nil, errors.New("clé p256dh illisible")
	}
	ua, err := ecdh.P256().NewPublicKey(raw)
	if err != nil {
		return nil, nil, errors.New("clé p256dh invalide")
	}
	secret, err := decode(auth)
	if err != nil || len(secret) != 16 {
		return nil, nil, errors.New("secret auth invalide")
	}
	return ua, secret, nil
}

// vapid est la paire de clés qui identifie ce serveur auprès des services push.
type vapid struct {
	key     *ecdsa.PrivateKey
	public  string
	contact string
}

// loadVAPID lit la clé, ou la crée une fois pour toutes.
func loadVAPID(path, contact string) (*vapid, error) {
	var file struct {
		Private string `json:"private"`
	}
	var key *ecdsa.PrivateKey
	data, err := os.ReadFile(path)
	switch {
	case errors.Is(err, fs.ErrNotExist):
		if key, err = ecdsa.GenerateKey(elliptic.P256(), rand.Reader); err != nil {
			return nil, err
		}
		d, err := key.Bytes()
		if err != nil {
			return nil, err
		}
		file.Private = b64.EncodeToString(d)
		if err := atomicfile.WriteJSON(path, file, 0o600); err != nil {
			return nil, err
		}
	case err != nil:
		return nil, err
	default:
		// Une clé illisible n'est pas remplacée : tous les abonnements seraient perdus.
		if err := json.Unmarshal(data, &file); err != nil {
			return nil, fmt.Errorf("%s : %w", path, err)
		}
		d, err := decode(file.Private)
		if err != nil {
			return nil, fmt.Errorf("%s : %w", path, err)
		}
		if key, err = ecdsa.ParseRawPrivateKey(elliptic.P256(), d); err != nil {
			return nil, fmt.Errorf("%s : %w", path, err)
		}
	}
	pub, err := key.PublicKey.Bytes()
	if err != nil {
		return nil, err
	}
	return &vapid{key: key, public: b64.EncodeToString(pub), contact: contact}, nil
}

// authorization construit l'en-tête VAPID pour un point de terminaison.
func (v *vapid) authorization(endpoint string, now time.Time) (string, error) {
	u, err := url.Parse(endpoint)
	if err != nil {
		return "", err
	}
	fields := map[string]any{"aud": u.Scheme + "://" + u.Host, "exp": now.Add(12 * time.Hour).Unix()}
	if v.contact != "" {
		fields["sub"] = v.contact
	}
	claims, err := json.Marshal(fields)
	if err != nil {
		return "", err
	}
	signed := b64.EncodeToString([]byte(`{"typ":"JWT","alg":"ES256"}`)) + "." + b64.EncodeToString(claims)
	h := sha256.Sum256([]byte(signed))
	r, s, err := ecdsa.Sign(rand.Reader, v.key, h[:])
	if err != nil {
		return "", err
	}
	sig := make([]byte, 64)
	r.FillBytes(sig[:32])
	s.FillBytes(sig[32:])
	return "vapid t=" + signed + "." + b64.EncodeToString(sig) + ", k=" + v.public, nil
}

// checkEndpoint n'autorise que les services push connus : le serveur ne doit
// pas pouvoir être dirigé vers une adresse choisie par un visiteur.
func checkEndpoint(endpoint string) error {
	bad := errors.New("point de terminaison push non autorisé")
	u, err := url.Parse(endpoint)
	if err != nil || len(endpoint) > 2048 || u.Scheme != "https" || u.User != nil || (u.Port() != "" && u.Port() != "443") {
		return bad
	}
	h := strings.ToLower(u.Hostname())
	if h == "fcm.googleapis.com" || h == "web.push.apple.com" {
		return nil
	}
	for _, suffix := range []string{".push.apple.com", ".push.services.mozilla.com", ".notify.windows.com"} {
		if strings.HasSuffix(h, suffix) {
			return nil
		}
	}
	return bad
}
