package model

import (
	"errors"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

// JEDEN: invoice details of a customer (Dane do faktury). One row per user.
// It never holds a PESEL or another personal identification number: a Polish
// invoice to a private person needs only the name and address.

const (
	BillingCustomerBusiness   = "business"
	BillingCustomerIndividual = "individual"
)

// Results of checking a tax ID in a public registry.
const (
	// The registry confirmed the tax ID.
	BillingTaxIdVerified = "verified"
	// The registry does not know the tax ID, or reports it as not valid.
	BillingTaxIdNotFound = "not_found"
	// The registry could not be reached; the check can be repeated later.
	BillingTaxIdUnavailable = "unavailable"
	// No public registry is checked: a private person or a country outside the EU.
	BillingTaxIdNotChecked = "not_checked"
)

type BillingProfile struct {
	Id           int    `json:"id" gorm:"primaryKey;autoIncrement"`
	UserId       int    `json:"user_id" gorm:"not null;uniqueIndex"`
	CustomerType string `json:"customer_type" gorm:"type:varchar(16);not null"`
	// ISO 3166-1 alpha-2, for example PL, DE or US.
	CountryCode string `json:"country_code" gorm:"type:varchar(2);not null"`
	// Tax ID without the country prefix, for example the ten digits of a NIP.
	TaxId        string `json:"tax_id" gorm:"type:varchar(32);index"`
	CompanyName  string `json:"company_name" gorm:"type:varchar(255)"`
	FullName     string `json:"full_name" gorm:"type:varchar(255)"`
	Street       string `json:"street" gorm:"type:varchar(255)"`
	PostalCode   string `json:"postal_code" gorm:"type:varchar(32)"`
	City         string `json:"city" gorm:"type:varchar(128)"`
	InvoiceEmail string `json:"invoice_email" gorm:"type:varchar(255)"`
	// A private person who wants invoices with their name and address.
	WantsInvoice bool `json:"wants_invoice"`
	// The customer declared that they buy for their business activity.
	BusinessDeclared bool `json:"business_declared"`

	VerificationStatus string `json:"verification_status" gorm:"type:varchar(16)"`
	// mf_whitelist (Polish Biała lista podatników VAT) or vies (EU VIES).
	VerificationSource string `json:"verification_source" gorm:"type:varchar(16)"`
	VerifiedName       string `json:"verified_name" gorm:"type:varchar(255)"`
	VerifiedAddress    string `json:"verified_address" gorm:"type:varchar(512)"`
	// VAT status in the Biała lista, for example Czynny or Zwolniony.
	VerifiedVatStatus string `json:"verified_vat_status" gorm:"type:varchar(32)"`
	// Request identifier the registry returned, kept as proof of the check.
	VerificationRef string `json:"verification_ref" gorm:"type:varchar(128)"`
	VerifiedAt      int64  `json:"verified_at" gorm:"bigint"`

	CreatedAt int64 `json:"created_at" gorm:"bigint"`
	UpdatedAt int64 `json:"updated_at" gorm:"bigint"`
}

func (BillingProfile) TableName() string {
	return "billing_profiles"
}

// GetBillingProfile returns the user's invoice details, or nil when the user
// has saved none.
func GetBillingProfile(userId int) (*BillingProfile, error) {
	var profile BillingProfile
	err := DB.Where("user_id = ?", userId).First(&profile).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &profile, nil
}

// SaveBillingProfile creates or replaces the user's invoice details.
func SaveBillingProfile(profile *BillingProfile) error {
	now := common.GetTimestamp()
	profile.UpdatedAt = now
	existing, err := GetBillingProfile(profile.UserId)
	if err != nil {
		return err
	}
	if existing == nil {
		profile.Id = 0
		profile.CreatedAt = now
		return DB.Create(profile).Error
	}
	profile.Id = existing.Id
	profile.CreatedAt = existing.CreatedAt
	return DB.Save(profile).Error
}

// BillingProfileExport is one row of the administrator's export.
type BillingProfileExport struct {
	BillingProfile
	Username string `json:"username"`
	Email    string `json:"email"`
}

// ListBillingProfiles returns every saved profile with the account it belongs
// to, oldest first.
func ListBillingProfiles() ([]BillingProfileExport, error) {
	var profiles []BillingProfile
	if err := DB.Order("id asc").Find(&profiles).Error; err != nil {
		return nil, err
	}
	userIds := make([]int, 0, len(profiles))
	for _, profile := range profiles {
		userIds = append(userIds, profile.UserId)
	}
	var users []User
	if len(userIds) > 0 {
		if err := DB.Unscoped().Select("id", "username", "email").Where("id IN ?", userIds).Find(&users).Error; err != nil {
			return nil, err
		}
	}
	accounts := make(map[int]User, len(users))
	for _, user := range users {
		accounts[user.Id] = user
	}
	rows := make([]BillingProfileExport, 0, len(profiles))
	for _, profile := range profiles {
		account := accounts[profile.UserId]
		rows = append(rows, BillingProfileExport{BillingProfile: profile, Username: account.Username, Email: account.Email})
	}
	return rows, nil
}
