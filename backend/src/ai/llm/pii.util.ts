/**
 * Best-effort PII redaction applied to user text before it is sent to a
 * third-party LLM (M5, FR-AI-10). This is a safety net, not a compliance
 * guarantee: it masks the obvious, high-risk identifiers (emails, phone numbers,
 * card-like and SSN-like number runs) so a careless one-liner doesn't leak a
 * customer's contact details into a provider's logs. Structure and wording are
 * preserved so the model still has enough context to draft/triage.
 */

const EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
// 13–19 digit runs (optionally space/dash separated) — credit-card shaped.
const CARD = /\b(?:\d[ -]?){13,19}\b/g;
// US SSN shape; a cheap, common case.
const SSN = /\b\d{3}-\d{2}-\d{4}\b/g;
// Phone-ish: 10+ digits with common separators, optional leading +.
const PHONE = /\+?\d[\d\s().-]{8,}\d/g;

export function redactPii(input: string): string {
  return input
    .replace(EMAIL, '[redacted-email]')
    .replace(SSN, '[redacted-ssn]')
    .replace(CARD, '[redacted-number]')
    .replace(PHONE, '[redacted-phone]');
}
