package service

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

// Customers type tax IDs with spaces, dashes and the VAT prefix; the stored
// value is the bare number, and a Polish NIP must pass its checksum before a
// registry is asked about it.
func TestTaxIdNormalizationAndFormat(t *testing.T) {
	for _, tc := range []struct {
		country string
		raw     string
		want    string
		valid   bool
	}{
		{"PL", "526-025-02-74", "5260250274", true},
		{"PL", "PL 526 025 02 74", "5260250274", true},
		{"PL", "pl5260250274", "5260250274", true},
		{"PL", "5260250275", "5260250275", false}, // wrong check digit
		{"PL", "526025027", "526025027", false},   // nine digits
		{"PL", "52602502AB", "52602502AB", false},
		{"DE", "DE 811 907 980", "811907980", true},
		{"GR", "EL123456789", "123456789", true},
		{"AT", "ATU12345678", "U12345678", true},
		{"US", "12-3456789", "123456789", true},
		{"DE", "", "", false},
		{"DE", "81190<script>", "81190<SCRIPT>", false},
	} {
		got := NormalizeTaxId(tc.country, tc.raw)
		assert.Equal(t, tc.want, got, tc.raw)
		assert.Equal(t, tc.valid, ValidTaxIdFormat(tc.country, got), tc.raw)
	}
}
