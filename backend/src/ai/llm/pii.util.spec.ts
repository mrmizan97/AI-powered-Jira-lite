import { redactPii } from './pii.util';

describe('redactPii', () => {
  it('masks email addresses', () => {
    expect(redactPii('ping jane.doe@example.com please')).toBe(
      'ping [redacted-email] please',
    );
  });

  it('masks card-like and SSN-like numbers', () => {
    expect(redactPii('card 4111 1111 1111 1111')).toContain('[redacted-number]');
    expect(redactPii('ssn 123-45-6789')).toContain('[redacted-ssn]');
  });

  it('masks phone numbers', () => {
    expect(redactPii('call +1 (415) 555-2671 now')).toContain(
      '[redacted-phone]',
    );
  });

  it('leaves ordinary prose untouched', () => {
    const text = 'Checkout button does nothing on mobile Safari';
    expect(redactPii(text)).toBe(text);
  });
});
