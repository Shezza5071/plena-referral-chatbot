/**
 * Plena Healthcare Referral → Google Sheets via Google Apps Script
 * ════════════════════════════════════════════════════════════════
 * DATA RESIDENCY: Google Sheets data is stored in your Google account.
 * For Australian data residency compliance, ensure your Google Workspace
 * account is configured with Australia as the data region:
 *   Admin Console → Account → Account settings → Data regions → Australia
 *
 * SETUP (one time only):
 *   1. Go to https://script.google.com → New project
 *   2. Paste this entire file
 *   3. Replace SHEET_ID below with your Google Sheet ID (from the URL)
 *   4. Run setupSheet() once manually to create headers
 *      (Run → Run function → setupSheet)
 *   5. Deploy → New Deployment → Web App
 *      Execute as: Me  |  Who has access: Anyone
 *   6. Authorise when prompted (allows script to write to your Sheet)
 *   7. Copy the Web App URL → paste into 2-wordpress-embed.html
 *
 * GOOGLE SHEET SETUP:
 *   1. Go to sheets.google.com → Create new spreadsheet
 *   2. Name it "Plena Healthcare Referrals"
 *   3. Copy the Sheet ID from the URL:
 *      https://docs.google.com/spreadsheets/d/SHEET_ID_IS_HERE/edit
 *   4. Paste it below
 */

const SHEET_ID  = '1bP5fuWcGp3HSJY3q4QVDfzG1lU_sWRsGJ19N2-V8Ql0'; // ← paste your Sheet ID
const TAB_NAME  = 'Referrals';                  // tab name (created automatically)

// Column headers — matches all Plena form fields
const HEADERS = [
  'Referral ID',
  'Submitted At',
  'Source URL',
  // Personal
  'First Name',
  'Last Name',
  'Date of Birth',
  'Phone',
  'Gender',
  'Email',
  'Address Unit',
  'Street Number',
  'Street Name',
  'City/Suburb',
  'State',
  'Postcode',
  'Country',
  // Alt Contact
  'Alt Contact First Name',
  'Alt Contact Last Name',
  'Alt Contact Phone',
  'Alt Contact Email',
  'Alt Contact Relationship',
  'Preferred Booking Contact',
  // Referral
  'Start Date',
  'Location',
  'Preferred Language',
  'Interpreter Required',
  'Therapist Gender Preference',
  'Service Type',
  'Referring Person/Company',
  'Funding Type',
  // Funding / Invoice
  'Funding First Name',
  'Funding Last Name',
  'Invoice Contact Name',
  'Invoice Email',
  'Funding Contact Phone',
  'Funding Contact Email',
  'Funding Company',
  // Clinical
  'Medical History',
  'Reason for Referral',
  'Primary Goal',
  'Further Documents Noted',
];

// ── Entry points ──────────────────────────────────────────────────────────────

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    validateAustralianData(body);
    const id = writeToSheet(body);
    return respond({ ok: true, referralId: id });
  } catch (err) {
    console.error('doPost error:', err.message);
    return respond({ ok: false, error: err.message });
  }
}

function doGet() {
  return respond({ ok: true, status: 'Plena Referral API active' });
}

// ── Australian data residency guard ──────────────────────────────────────────

function validateAustralianData(body) {
  const country = (body.country || 'australia').toLowerCase().trim();
  if (country && !['australia', 'au'].includes(country)) {
    throw new Error('Data residency: only Australian referrals accepted. Country: ' + body.country);
  }
  const state = (body.state || '').toUpperCase().trim();
  const auStates = ['NSW','VIC','QLD','SA','WA','TAS','NT','ACT'];
  if (state && !auStates.includes(state)) {
    throw new Error('Data residency: unrecognised Australian state: ' + body.state);
  }
  const postcode = (body.postcode || '').trim();
  if (postcode && !/^\d{4}$/.test(postcode)) {
    throw new Error('Invalid Australian postcode: ' + postcode);
  }
}

// ── Google Sheets writer ──────────────────────────────────────────────────────

function getOrCreateTab() {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  let sheet = ss.getSheetByName(TAB_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(TAB_NAME);
    // Write headers on first creation
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    // Style header row
    const headerRange = sheet.getRange(1, 1, 1, HEADERS.length);
    headerRange.setBackground('#2E7D5E');
    headerRange.setFontColor('#FFFFFF');
    headerRange.setFontWeight('bold');
    sheet.setFrozenRows(1);
    // Auto-resize columns
    sheet.autoResizeColumns(1, HEADERS.length);
  }
  return sheet;
}

function writeToSheet(d) {
  const sheet = getOrCreateTab();
  const id = Utilities.getUuid();
  const now = new Date().toISOString();

  const row = [
    id,
    now,
    d.sourceUrl       || '',
    // Personal
    d.firstName       || '',
    d.lastName        || '',
    d.dateOfBirth     || '',
    d.phone           || '',
    d.gender          || '',
    d.email           || '',
    d.addressUnit     || '',
    d.addressStreetNo || '',
    d.addressStreet   || '',
    d.citySuburb      || '',
    d.state           || '',
    d.postcode        || '',
    d.country         || 'Australia',
    // Alt Contact
    d.altFirstName            || '',
    d.altLastName             || '',
    d.altPhone                || '',
    d.altEmail                || '',
    d.altRelationship         || '',
    d.preferredBookingContact || '',
    // Referral
    d.startDate               || '',
    d.location                || '',
    d.preferredLanguage       || '',
    d.interpreterRequired     || '',
    d.therapistGender         || '',
    d.serviceType             || '',
    d.referringPersonCompany  || '',
    d.fundingType             || '',
    // Funding / Invoice
    d.fundingFirstName    || '',
    d.fundingLastName     || '',
    d.invoiceContactName  || '',
    d.invoiceEmail        || '',
    d.fundingContactPhone || '',
    d.fundingContactEmail || '',
    d.fundingCompany      || '',
    // Clinical
    d.medicalHistory    || '',
    d.reasonForReferral || '',
    d.primaryGoal       || '',
    d.furtherDocsNoted  || '',
  ];

  sheet.appendRow(row);

  // Alternate row shading for readability
  const lastRow = sheet.getLastRow();
  if (lastRow % 2 === 0) {
    sheet.getRange(lastRow, 1, 1, HEADERS.length).setBackground('#F0F8F5');
  }

  return id;
}

// ── One-time setup (run manually once before deploying) ───────────────────────

function setupSheet() {
  const sheet = getOrCreateTab();
  SpreadsheetApp.getUi().alert(
    '✅ Sheet ready!\n\nTab "' + TAB_NAME + '" created with headers.\nNow deploy this script as a Web App.'
  );
}

// ── Helper ────────────────────────────────────────────────────────────────────

function respond(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
