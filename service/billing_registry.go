package service

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
)

// JEDEN: checks the tax ID of a business customer in a public registry.
// Polish NIPs go to the Ministry of Finance Biała lista podatników VAT, which
// also covers taxpayers without an EU VAT number; tax IDs of other EU countries
// go to the European Commission's VIES. Countries outside the EU have no
// registry we can query, so their tax IDs are stored as entered.

// EUCountryCodes are the ISO 3166-1 codes of the EU member states.
var EUCountryCodes = []string{
	"AT", "BE", "BG", "CY", "CZ", "DE", "DK", "EE", "ES", "FI", "FR", "GR", "HR", "HU",
	"IE", "IT", "LT", "LU", "LV", "MT", "NL", "PL", "PT", "RO", "SE", "SI", "SK",
}

// TaxIdLookup is what a registry says about a tax ID.
type TaxIdLookup struct {
	Status     string `json:"status"`
	Source     string `json:"source,omitempty"`
	Name       string `json:"name,omitempty"`
	Address    string `json:"address,omitempty"`
	Street     string `json:"street,omitempty"`
	PostalCode string `json:"postal_code,omitempty"`
	City       string `json:"city,omitempty"`
	VatStatus  string `json:"vat_status,omitempty"`
	Reference  string `json:"reference,omitempty"`
	CheckedAt  int64  `json:"checked_at,omitempty"`
}

const (
	mfWhitelistURL      = "https://wl-api.mf.gov.pl/api/search/nip/%s?date=%s"
	viesURL             = "https://ec.europa.eu/taxation_customs/vies/rest-api/ms/%s/vat/%s"
	taxIdLookupCacheTTL = 24 * time.Hour
)

var (
	taxIdLookupCache sync.Map // "PL:5260250274" -> cachedTaxIdLookup
	taxIdHTTPClient  = &http.Client{Timeout: 12 * time.Second}
	taxIdCharacters  = regexp.MustCompile(`^[A-Z0-9+*]{2,20}$`)
	polishPostalCode = regexp.MustCompile(`^(\d{2}-\d{3})\s+(.+)$`)
)

type cachedTaxIdLookup struct {
	lookup  TaxIdLookup
	expires time.Time
}

// NormalizeTaxId removes spaces, dots and dashes, and the country prefix of an
// EU VAT number (PL5260250274 becomes 5260250274). Greece uses EL in VIES.
func NormalizeTaxId(countryCode, raw string) string {
	taxId := strings.ToUpper(strings.TrimSpace(raw))
	taxId = strings.NewReplacer(" ", "", "-", "", ".", "", "/", "").Replace(taxId)
	prefix := countryCode
	if countryCode == "GR" {
		prefix = "EL"
	}
	if trimmed, ok := strings.CutPrefix(taxId, prefix); ok && countryCode != "" {
		return trimmed
	}
	return taxId
}

// ValidTaxIdFormat checks the format of a normalized tax ID. A Polish NIP must
// pass its checksum; other countries only get a character and length check,
// because the registry is the authority on them.
func ValidTaxIdFormat(countryCode, taxId string) bool {
	if countryCode == "PL" {
		return ValidPolishNIP(taxId)
	}
	return taxIdCharacters.MatchString(taxId)
}

// ValidPolishNIP checks the ten digits and the checksum of a Polish NIP.
func ValidPolishNIP(nip string) bool {
	if len(nip) != 10 {
		return false
	}
	weights := []int{6, 5, 7, 2, 3, 4, 5, 6, 7}
	sum := 0
	for i := range 10 {
		if nip[i] < '0' || nip[i] > '9' {
			return false
		}
		if i < 9 {
			sum += int(nip[i]-'0') * weights[i]
		}
	}
	return sum%11 == int(nip[9]-'0')
}

// LookupTaxId checks a normalized tax ID in the registry of its country.
// Answers are cached for a day: the Biała lista limits daily searches.
func LookupTaxId(ctx context.Context, countryCode, taxId string) TaxIdLookup {
	if !slices.Contains(EUCountryCodes, countryCode) {
		return TaxIdLookup{Status: model.BillingTaxIdNotChecked}
	}
	key := countryCode + ":" + taxId
	if cached, ok := taxIdLookupCache.Load(key); ok {
		entry := cached.(cachedTaxIdLookup)
		if time.Now().Before(entry.expires) {
			return entry.lookup
		}
	}
	var lookup TaxIdLookup
	if countryCode == "PL" {
		lookup = lookupMFWhitelist(ctx, taxId)
	} else {
		lookup = lookupVIES(ctx, countryCode, taxId)
	}
	lookup.CheckedAt = common.GetTimestamp()
	// A registry that could not be reached is asked again on the next request.
	if lookup.Status != model.BillingTaxIdUnavailable {
		taxIdLookupCache.Store(key, cachedTaxIdLookup{lookup: lookup, expires: time.Now().Add(taxIdLookupCacheTTL)})
	}
	return lookup
}

func getRegistryJSON(ctx context.Context, endpoint string, target any) (int, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return 0, err
	}
	req.Header.Set("Accept", "application/json")
	resp, err := taxIdHTTPClient.Do(req)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	if err := common.DecodeJson(resp.Body, target); err != nil {
		return resp.StatusCode, err
	}
	return resp.StatusCode, nil
}

func lookupMFWhitelist(ctx context.Context, nip string) TaxIdLookup {
	var body struct {
		Result *struct {
			Subject *struct {
				Name             string `json:"name"`
				StatusVat        string `json:"statusVat"`
				WorkingAddress   string `json:"workingAddress"`
				ResidenceAddress string `json:"residenceAddress"`
			} `json:"subject"`
			RequestId string `json:"requestId"`
		} `json:"result"`
		Code string `json:"code"`
	}
	endpoint := fmt.Sprintf(mfWhitelistURL, url.PathEscape(nip), time.Now().Format("2006-01-02"))
	status, err := getRegistryJSON(ctx, endpoint, &body)
	if err != nil || status >= 500 || status == http.StatusTooManyRequests {
		common.SysLog(common.LogText("Biała lista lookup failed: status %d", status))
		return TaxIdLookup{Status: model.BillingTaxIdUnavailable, Source: "mf_whitelist"}
	}
	// The list has only VAT taxpayers; a business that is not registered for
	// VAT has a valid NIP that the list does not know.
	if body.Result == nil || body.Result.Subject == nil {
		return TaxIdLookup{Status: model.BillingTaxIdNotFound, Source: "mf_whitelist"}
	}
	subject := body.Result.Subject
	address := subject.WorkingAddress
	if address == "" {
		address = subject.ResidenceAddress
	}
	lookup := TaxIdLookup{
		Status:    model.BillingTaxIdVerified,
		Source:    "mf_whitelist",
		Name:      subject.Name,
		Address:   address,
		VatStatus: subject.StatusVat,
		Reference: body.Result.RequestId,
	}
	// "ŚWIĘTOKRZYSKA 12, 00-916 WARSZAWA"
	if i := strings.LastIndex(address, ", "); i >= 0 {
		if match := polishPostalCode.FindStringSubmatch(address[i+2:]); match != nil {
			lookup.Street, lookup.PostalCode, lookup.City = address[:i], match[1], match[2]
		}
	}
	return lookup
}

func lookupVIES(ctx context.Context, countryCode, vatNumber string) TaxIdLookup {
	memberState := countryCode
	if countryCode == "GR" {
		memberState = "EL"
	}
	var body struct {
		IsValid   bool   `json:"isValid"`
		UserError string `json:"userError"`
		Name      string `json:"name"`
		Address   string `json:"address"`
		RequestId string `json:"requestIdentifier"`
	}
	endpoint := fmt.Sprintf(viesURL, memberState, url.PathEscape(vatNumber))
	status, err := getRegistryJSON(ctx, endpoint, &body)
	if err != nil || status >= 500 {
		common.SysLog(common.LogText("VIES lookup failed: status %d", status))
		return TaxIdLookup{Status: model.BillingTaxIdUnavailable, Source: "vies"}
	}
	switch {
	case body.IsValid:
	case body.UserError == "INVALID" || body.UserError == "INVALID_INPUT":
		return TaxIdLookup{Status: model.BillingTaxIdNotFound, Source: "vies"}
	default:
		// MS_UNAVAILABLE, TIMEOUT, MS_MAX_CONCURRENT_REQ and similar.
		return TaxIdLookup{Status: model.BillingTaxIdUnavailable, Source: "vies"}
	}
	lookup := TaxIdLookup{Status: model.BillingTaxIdVerified, Source: "vies", Reference: body.RequestId}
	// Some member states do not disclose the name or address and send "---".
	if body.Name != "---" {
		lookup.Name = strings.TrimSpace(body.Name)
	}
	if body.Address != "---" {
		address := strings.TrimSpace(body.Address)
		lookup.Address = strings.Join(strings.Fields(strings.ReplaceAll(address, "\n", " , ")), " ")
		lookup.Address = strings.ReplaceAll(lookup.Address, " , ", ", ")
		lines := strings.Split(address, "\n")
		if len(lines) == 2 {
			lookup.Street = strings.TrimSpace(lines[0])
			if postal, city, ok := strings.Cut(strings.TrimSpace(lines[1]), " "); ok {
				lookup.PostalCode, lookup.City = postal, strings.TrimSpace(city)
			}
		}
	}
	return lookup
}
