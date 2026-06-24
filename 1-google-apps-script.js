/**
 * Plena Healthcare Referral → Snowflake via Google Apps Script
 * ═════════════════════════════════════════════════════════════
 * DATA RESIDENCY: Snowflake must be hosted on an Australian region:
 *   - AWS:   ap-southeast-2 (Sydney)
 *   - Azure: australiaeast
 * Verify your account region in Snowflake: SELECT CURRENT_REGION();
 *
 * SETUP:
 *   1. Go to https://script.google.com → New project → paste this file
 *   2. Fill in the CONFIG block below
 *   3. Deploy → New Deployment → Web App
 *      Execute as: Me  |  Who has access: Anyone
 *   4. Copy the Web App URL → paste into 2-wordpress-embed.html
 *
 * SECURITY TIP: Store credentials in Script Properties instead of hardcoding:
 *   Project Settings → Script Properties → Add:
 *     SF_USER, SF_PASSWORD, SF_ACCOUNT, SF_ROLE, SF_WAREHOUSE
 *   Then use: PropertiesService.getScriptProperties().getProperty('SF_USER')
 */

const CONFIG = {
  // ⚠️  Must be an Australian-region Snowflake account
  // Account identifier format: orgname-accountname  (find in Admin → Accounts)
  SNOWFLAKE_URL:      'https://YOUR_ACCOUNT.snowflakecomputing.com/api/v2/statements',
  SNOWFLAKE_USER:     'YOUR_SNOWFLAKE_USER',
  SNOWFLAKE_PASSWORD: 'YOUR_SNOWFLAKE_PASSWORD',
  SNOWFLAKE_ROLE:     'YOUR_ROLE',
  SNOWFLAKE_WAREHOUSE:'YOUR_WAREHOUSE',
  DATABASE:           'PLENA_DEV',
  SCHEMA:             'SANDBOX',
  TABLE:              'PLENA_DEV.SANDBOX.REFERRALS',
};

// ── Entry points ─────────────────────────────────────────────────────────────

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    validateAustralianData(body);
    ensureTable();
    const id = insertReferral(body);
    return respond({ ok: true, referralId: id });
  } catch (err) {
    console.error('doPost error:', err.message);
    return respond({ ok: false, error: err.message });
  }
}

function doGet() {
  return respond({ ok: true, status: 'Plena Referral API active' });
}

// ── Data residency guard ──────────────────────────────────────────────────────

function validateAustralianData(body) {
  const country = (body.country || '').toLowerCase().trim();
  const allowed = ['australia', 'au'];
  if (country && !allowed.includes(country)) {
    throw new Error('Data residency violation: only Australian referrals accepted. Received country: ' + body.country);
  }
  const state = (body.state || '').toUpperCase().trim();
  const auStates = ['NSW','VIC','QLD','SA','WA','TAS','NT','ACT'];
  if (state && !auStates.includes(state)) {
    throw new Error('Data residency violation: unrecognised Australian state: ' + body.state);
  }
  // Postcode: Australian postcodes are 4 digits
  const postcode = (body.postcode || '').trim();
  if (postcode && !/^\d{4}$/.test(postcode)) {
    throw new Error('Invalid Australian postcode format: ' + postcode);
  }
}

// ── Snowflake helpers ─────────────────────────────────────────────────────────

function sfAuth() {
  return 'Basic ' + Utilities.base64Encode(CONFIG.SNOWFLAKE_USER + ':' + CONFIG.SNOWFLAKE_PASSWORD);
}

function runSQL(sql, bindings) {
  const payload = {
    statement: sql, timeout: 60,
    role: CONFIG.SNOWFLAKE_ROLE, warehouse: CONFIG.SNOWFLAKE_WAREHOUSE,
    database: CONFIG.DATABASE, schema: CONFIG.SCHEMA,
  };
  if (bindings) payload.bindings = bindings;

  const res = UrlFetchApp.fetch(CONFIG.SNOWFLAKE_URL, {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'Authorization': sfAuth(),
      'X-Snowflake-Authorization-Token-Type': 'BASIC',
      'Accept': 'application/json',
    },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });

  const code = res.getResponseCode();
  const data = JSON.parse(res.getContentText());
  if (code !== 200) throw new Error('Snowflake SQL error: ' + JSON.stringify(data.message || data));
  return data;
}

function ensureTable() {
  runSQL(`
    CREATE TABLE IF NOT EXISTS ${CONFIG.TABLE} (
      -- Internal
      REFERRAL_ID           VARCHAR(36)    DEFAULT UUID_STRING() PRIMARY KEY,
      SUBMITTED_AT          TIMESTAMP_TZ   DEFAULT CURRENT_TIMESTAMP(),
      SOURCE_URL            VARCHAR(500),
      DATA_REGION           VARCHAR(50)    DEFAULT 'Australia',

      -- Personal Information
      FIRST_NAME            VARCHAR(100),
      LAST_NAME             VARCHAR(100),
      DATE_OF_BIRTH         VARCHAR(20),
      PHONE                 VARCHAR(30),
      GENDER                VARCHAR(50),
      EMAIL                 VARCHAR(200),
      HOME_ADDRESS_UNIT     VARCHAR(100),
      HOME_ADDRESS_STREET_NO VARCHAR(20),
      HOME_ADDRESS_STREET   VARCHAR(200),
      CITY_SUBURB           VARCHAR(100),
      STATE                 VARCHAR(10),
      POSTCODE              VARCHAR(10),
      COUNTRY               VARCHAR(50)    DEFAULT 'Australia',

      -- Alternative Contact
      ALT_CONTACT_FIRST_NAME  VARCHAR(100),
      ALT_CONTACT_LAST_NAME   VARCHAR(100),
      ALT_CONTACT_PHONE       VARCHAR(30),
      ALT_CONTACT_EMAIL       VARCHAR(200),
      ALT_CONTACT_RELATIONSHIP VARCHAR(100),
      PREFERRED_BOOKING_CONTACT VARCHAR(50),

      -- Referral Details
      START_DATE            VARCHAR(20),
      LOCATION              VARCHAR(200),
      PREFERRED_LANGUAGE    VARCHAR(100),
      INTERPRETER_REQUIRED  VARCHAR(10),
      THERAPIST_GENDER_PREF VARCHAR(50),
      SERVICE_TYPE          VARCHAR(200),
      REFERRING_PERSON_COMPANY VARCHAR(200),
      FUNDING_TYPE          VARCHAR(100),

      -- Funding / Invoice Contact
      FUNDING_FIRST_NAME    VARCHAR(100),
      FUNDING_LAST_NAME     VARCHAR(100),
      INVOICE_CONTACT_NAME  VARCHAR(200),
      INVOICE_EMAIL         VARCHAR(200),
      FUNDING_CONTACT_PHONE VARCHAR(30),
      FUNDING_CONTACT_EMAIL VARCHAR(200),
      FUNDING_COMPANY       VARCHAR(200),

      -- Medical / Clinical
      MEDICAL_HISTORY       VARCHAR(4000),
      REASON_FOR_REFERRAL   VARCHAR(4000),
      PRIMARY_GOAL          VARCHAR(4000),
      FURTHER_DOCS_NOTED    VARCHAR(10),

      -- Raw payload
      RAW_JSON              VARIANT
    )
  `);
}

function insertReferral(d) {
  const id = Utilities.getUuid();
  const b = (v) => ({ type: 'TEXT', value: String(v || '') });

  runSQL(`
    INSERT INTO ${CONFIG.TABLE} (
      REFERRAL_ID, SOURCE_URL,
      FIRST_NAME, LAST_NAME, DATE_OF_BIRTH, PHONE, GENDER, EMAIL,
      HOME_ADDRESS_UNIT, HOME_ADDRESS_STREET_NO, HOME_ADDRESS_STREET,
      CITY_SUBURB, STATE, POSTCODE, COUNTRY,
      ALT_CONTACT_FIRST_NAME, ALT_CONTACT_LAST_NAME, ALT_CONTACT_PHONE,
      ALT_CONTACT_EMAIL, ALT_CONTACT_RELATIONSHIP, PREFERRED_BOOKING_CONTACT,
      START_DATE, LOCATION, PREFERRED_LANGUAGE, INTERPRETER_REQUIRED,
      THERAPIST_GENDER_PREF, SERVICE_TYPE, REFERRING_PERSON_COMPANY, FUNDING_TYPE,
      FUNDING_FIRST_NAME, FUNDING_LAST_NAME, INVOICE_CONTACT_NAME, INVOICE_EMAIL,
      FUNDING_CONTACT_PHONE, FUNDING_CONTACT_EMAIL, FUNDING_COMPANY,
      MEDICAL_HISTORY, REASON_FOR_REFERRAL, PRIMARY_GOAL, FURTHER_DOCS_NOTED,
      RAW_JSON
    ) SELECT
      :1,:2,:3,:4,:5,:6,:7,:8,:9,:10,
      :11,:12,:13,:14,:15,:16,:17,:18,:19,:20,
      :21,:22,:23,:24,:25,:26,:27,:28,:29,:30,
      :31,:32,:33,:34,:35,:36,:37,:38,:39,:40,
      PARSE_JSON(:41)
  `, {
    '1':  b(id),                          '2':  b(d.sourceUrl),
    '3':  b(d.firstName),                 '4':  b(d.lastName),
    '5':  b(d.dateOfBirth),               '6':  b(d.phone),
    '7':  b(d.gender),                    '8':  b(d.email),
    '9':  b(d.addressUnit),               '10': b(d.addressStreetNo),
    '11': b(d.addressStreet),             '12': b(d.citySuburb),
    '13': b(d.state),                     '14': b(d.postcode),
    '15': b(d.country || 'Australia'),    '16': b(d.altFirstName),
    '17': b(d.altLastName),               '18': b(d.altPhone),
    '19': b(d.altEmail),                  '20': b(d.altRelationship),
    '21': b(d.preferredBookingContact),   '22': b(d.startDate),
    '23': b(d.location),                  '24': b(d.preferredLanguage),
    '25': b(d.interpreterRequired),       '26': b(d.therapistGender),
    '27': b(d.serviceType),               '28': b(d.referringPersonCompany),
    '29': b(d.fundingType),               '30': b(d.fundingFirstName),
    '31': b(d.fundingLastName),           '32': b(d.invoiceContactName),
    '33': b(d.invoiceEmail),              '34': b(d.fundingContactPhone),
    '35': b(d.fundingContactEmail),       '36': b(d.fundingCompany),
    '37': b(d.medicalHistory),            '38': b(d.reasonForReferral),
    '39': b(d.primaryGoal),              '40': b(d.furtherDocsNoted),
    '41': b(JSON.stringify(d)),
  });
  return id;
}

function respond(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
