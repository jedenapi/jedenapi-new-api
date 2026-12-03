package controller

import (
	"bytes"
	"encoding/csv"
	"net/http"
	"net/mail"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
)

// JEDEN: invoice details (Dane do faktury) that customers keep in their
// profile, and the administrator's export of them.

type billingProfileRequest struct {
	CustomerType     string `json:"customer_type"`
	CountryCode      string `json:"country_code"`
	TaxId            string `json:"tax_id"`
	CompanyName      string `json:"company_name"`
	FullName         string `json:"full_name"`
	Street           string `json:"street"`
	PostalCode       string `json:"postal_code"`
	City             string `json:"city"`
	InvoiceEmail     string `json:"invoice_email"`
	WantsInvoice     bool   `json:"wants_invoice"`
	BusinessDeclared bool   `json:"business_declared"`
}

type taxIdLookupRequest struct {
	CountryCode string `json:"country_code"`
	TaxId       string `json:"tax_id"`
}

// A registry check is repeated when a saved tax ID was last confirmed longer
// ago than this.
const billingVerificationMaxAge = 30 * 24 * time.Hour

var countryCodePattern = regexp.MustCompile(`^[A-Z]{2}$`)

func GetBillingProfile(c *gin.Context) {
	profile, err := model.GetBillingProfile(c.GetInt("id"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, profile)
}

func LookupBillingTaxId(c *gin.Context) {
	var req taxIdLookupRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	countryCode := strings.ToUpper(strings.TrimSpace(req.CountryCode))
	if !countryCodePattern.MatchString(countryCode) {
		common.ApiErrorT(c, "Choose your country")
		return
	}
	taxId := service.NormalizeTaxId(countryCode, req.TaxId)
	if !service.ValidTaxIdFormat(countryCode, taxId) {
		common.ApiErrorT(c, "Enter a valid tax ID")
		return
	}
	common.ApiSuccess(c, service.LookupTaxId(c.Request.Context(), countryCode, taxId))
}

func UpdateBillingProfile(c *gin.Context) {
	userId := c.GetInt("id")
	var req billingProfileRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	profile := model.BillingProfile{
		UserId:       userId,
		CustomerType: strings.TrimSpace(req.CustomerType),
		CountryCode:  strings.ToUpper(strings.TrimSpace(req.CountryCode)),
		CompanyName:  strings.TrimSpace(req.CompanyName),
		FullName:     strings.TrimSpace(req.FullName),
		Street:       strings.TrimSpace(req.Street),
		PostalCode:   strings.TrimSpace(req.PostalCode),
		City:         strings.TrimSpace(req.City),
		InvoiceEmail: strings.TrimSpace(req.InvoiceEmail),
	}
	if profile.CustomerType != model.BillingCustomerBusiness && profile.CustomerType != model.BillingCustomerIndividual {
		common.ApiErrorT(c, "Choose whether you buy as a business or as a private person")
		return
	}
	if !countryCodePattern.MatchString(profile.CountryCode) {
		common.ApiErrorT(c, "Choose your country")
		return
	}
	for _, field := range []struct {
		value string
		max   int
	}{
		{profile.CompanyName, 255}, {profile.FullName, 255}, {profile.Street, 255},
		{profile.PostalCode, 32}, {profile.City, 128}, {profile.InvoiceEmail, 255},
	} {
		if utf8.RuneCountInString(field.value) > field.max {
			common.ApiErrorT(c, "A field is too long")
			return
		}
	}
	if profile.InvoiceEmail != "" {
		address, err := mail.ParseAddress(profile.InvoiceEmail)
		if err != nil || address.Address != profile.InvoiceEmail {
			common.ApiErrorT(c, "Enter a valid email address")
			return
		}
	}
	hasAddress := profile.Street != "" && profile.PostalCode != "" && profile.City != ""

	if profile.CustomerType == model.BillingCustomerIndividual {
		// Keep only what an invoice to a private person needs.
		profile.FullName = strings.TrimSpace(req.FullName)
		profile.WantsInvoice = req.WantsInvoice
		if !profile.WantsInvoice {
			profile.FullName, profile.Street, profile.PostalCode, profile.City = "", "", "", ""
		} else if profile.FullName == "" || !hasAddress {
			common.ApiErrorT(c, "Fill in your name and address to receive invoices")
			return
		}
		profile.CompanyName = ""
		profile.VerificationStatus = model.BillingTaxIdNotChecked
		if err := model.SaveBillingProfile(&profile); err != nil {
			common.ApiError(c, err)
			return
		}
		common.ApiSuccessT(c, "Invoice details saved", profile)
		return
	}

	profile.TaxId = service.NormalizeTaxId(profile.CountryCode, req.TaxId)
	profile.FullName = ""
	profile.BusinessDeclared = req.BusinessDeclared
	if !service.ValidTaxIdFormat(profile.CountryCode, profile.TaxId) {
		common.ApiErrorT(c, "Enter a valid tax ID")
		return
	}
	if profile.CompanyName == "" || !hasAddress {
		common.ApiErrorT(c, "Fill in the company name and address")
		return
	}
	if !profile.BusinessDeclared {
		common.ApiErrorT(c, "Confirm that you buy for your business activity")
		return
	}

	existing, err := model.GetBillingProfile(userId)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	recentlyVerified := existing != nil &&
		existing.CustomerType == model.BillingCustomerBusiness &&
		existing.CountryCode == profile.CountryCode &&
		existing.TaxId == profile.TaxId &&
		existing.VerificationStatus == model.BillingTaxIdVerified &&
		time.Since(time.Unix(existing.VerifiedAt, 0)) < billingVerificationMaxAge
	if recentlyVerified {
		profile.VerificationStatus = existing.VerificationStatus
		profile.VerificationSource = existing.VerificationSource
		profile.VerifiedName = existing.VerifiedName
		profile.VerifiedAddress = existing.VerifiedAddress
		profile.VerifiedVatStatus = existing.VerifiedVatStatus
		profile.VerificationRef = existing.VerificationRef
		profile.VerifiedAt = existing.VerifiedAt
	} else {
		lookup := service.LookupTaxId(c.Request.Context(), profile.CountryCode, profile.TaxId)
		profile.VerificationStatus = lookup.Status
		profile.VerificationSource = lookup.Source
		profile.VerifiedName = lookup.Name
		profile.VerifiedAddress = lookup.Address
		profile.VerifiedVatStatus = lookup.VatStatus
		profile.VerificationRef = lookup.Reference
		if lookup.Status == model.BillingTaxIdVerified {
			profile.VerifiedAt = lookup.CheckedAt
		}
	}
	if err := model.SaveBillingProfile(&profile); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccessT(c, "Invoice details saved", profile)
}

// ExportBillingProfiles sends every saved profile as a CSV file for the
// accountant or the invoicing software.
func ExportBillingProfiles(c *gin.Context) {
	rows, err := model.ListBillingProfiles()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	var buffer bytes.Buffer
	buffer.WriteString("\uFEFF") // lets spreadsheet programs read UTF-8
	writer := csv.NewWriter(&buffer)
	_ = writer.Write([]string{
		"user_id", "username", "account_email", "customer_type", "country_code", "tax_id",
		"company_name", "full_name", "street", "postal_code", "city", "invoice_email",
		"wants_invoice", "business_declared", "verification_status", "verification_source",
		"verified_name", "verified_address", "verified_vat_status", "verification_ref",
		"verified_at", "updated_at",
	})
	formatTime := func(timestamp int64) string {
		if timestamp == 0 {
			return ""
		}
		return time.Unix(timestamp, 0).UTC().Format(time.RFC3339)
	}
	for _, row := range rows {
		record := []string{
			strconv.Itoa(row.UserId), row.Username, row.Email, row.CustomerType, row.CountryCode, row.TaxId,
			row.CompanyName, row.FullName, row.Street, row.PostalCode, row.City, row.InvoiceEmail,
			strconv.FormatBool(row.WantsInvoice), strconv.FormatBool(row.BusinessDeclared),
			row.VerificationStatus, row.VerificationSource, row.VerifiedName, row.VerifiedAddress,
			row.VerifiedVatStatus, row.VerificationRef, formatTime(row.VerifiedAt), formatTime(row.UpdatedAt),
		}
		// A cell that starts with a formula character would run as a formula
		// when the file is opened in a spreadsheet program.
		for i, cell := range record {
			if cell != "" && strings.ContainsRune("=+-@\t\r", rune(cell[0])) {
				record[i] = "'" + cell
			}
		}
		_ = writer.Write(record)
	}
	writer.Flush()
	if err := writer.Error(); err != nil {
		common.ApiError(c, err)
		return
	}
	filename := "billing-profiles-" + time.Now().UTC().Format("20060102-150405") + ".csv"
	c.Header("Content-Disposition", `attachment; filename="`+filename+`"`)
	c.Data(http.StatusOK, "text/csv; charset=utf-8", buffer.Bytes())
}
