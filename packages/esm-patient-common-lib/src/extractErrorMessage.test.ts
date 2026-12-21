import { describe, expect, it } from 'vitest';
import { extractErrorMessage } from './extractErrorMessage';

function restError(responseBody: unknown) {
  return Object.assign(new Error('Server responded with 400 () for url /openmrs/ws/rest/v1/visit'), { responseBody });
}

function fhirError(...diagnostics: Array<unknown>) {
  return restError({
    resourceType: 'OperationOutcome',
    issue: diagnostics.map((d) => ({ severity: 'error', code: 'processing', diagnostics: d })),
  });
}

describe('extractErrorMessage', () => {
  it('returns global and field validation messages, joined with commas', () => {
    const error = restError({
      error: {
        message: 'Invalid Submission',
        globalErrors: [{ code: 'patient.dead', message: 'The patient has died' }],
        fieldErrors: {
          dateEnrolled: [{ code: 'error.date.future', message: 'Date enrolled cannot be in the future' }],
          location: [{ code: 'error.null', message: 'Location is required' }],
        },
      },
    });

    expect(extractErrorMessage(error)).toBe(
      'The patient has died, Date enrolled cannot be in the future, Location is required',
    );
  });

  it('joins validation messages with the given separator', () => {
    const error = restError({
      error: {
        message: 'Invalid Submission',
        fieldErrors: {
          dateEnrolled: [{ code: 'error.date.future', message: 'Date enrolled cannot be in the future' }],
          location: [{ code: 'error.null', message: 'Location is required' }],
        },
      },
    });

    expect(extractErrorMessage(error, undefined, '; ')).toBe(
      'Date enrolled cannot be in the future; Location is required',
    );
  });

  it("returns the server's error message when there are no validation messages", () => {
    const error = restError({ error: { message: 'Patient is already enrolled in this program', globalErrors: [] } });

    expect(extractErrorMessage(error)).toBe('Patient is already enrolled in this program');
  });

  it('removes the brackets the server wraps around its error message', () => {
    expect(
      extractErrorMessage(restError({ error: { message: '[Patient is already enrolled in this program]' } })),
    ).toBe('Patient is already enrolled in this program');
    expect(extractErrorMessage(restError({ error: { message: 'Unable to save visit [Visit is invalid]' } }))).toBe(
      'Unable to save visit [Visit is invalid]',
    );
  });

  it("returns the server's translation of a message code instead of the code", () => {
    const error = restError({
      error: {
        message: '[Order.cannot.have.more.than.one]',
        rawMessage: 'Order.cannot.have.more.than.one',
        translatedMessage: 'Cannot have more than one active order for the same orderable and care setting',
      },
    });

    expect(extractErrorMessage(error, 'Please try again')).toBe(
      'Cannot have more than one active order for the same orderable and care setting',
    );
  });

  it('ignores a translated message that is the same as the raw message', () => {
    const error = restError({
      error: {
        message: 'Unable to save visit [Visit is invalid]',
        rawMessage: 'Visit is invalid',
        translatedMessage: 'Visit is invalid',
      },
    });

    expect(extractErrorMessage(error)).toBe('Unable to save visit [Visit is invalid]');
  });

  it('ignores a missing or empty translated message', () => {
    expect(
      extractErrorMessage(
        restError({ error: { message: '[Some reason]', rawMessage: 'Some reason', translatedMessage: null } }),
      ),
    ).toBe('Some reason');
    expect(
      extractErrorMessage(
        restError({ error: { message: '[Some reason]', rawMessage: 'Some reason', translatedMessage: ' ' } }),
      ),
    ).toBe('Some reason');
  });

  it('prefers validation messages over a translated message', () => {
    const error = restError({
      error: {
        message: 'Invalid Submission',
        translatedMessage: 'Invalid Submission translated',
        fieldErrors: { location: [{ code: 'error.null', message: 'Location is required' }] },
      },
    });

    expect(extractErrorMessage(error)).toBe('Location is required');
  });

  it('removes a trailing "[null]" from the server error message', () => {
    expect(extractErrorMessage(restError({ error: { message: "Object with given uuid doesn't exist [null]" } }))).toBe(
      "Object with given uuid doesn't exist",
    );
  });

  it('falls back when the server error message is only "[null]"', () => {
    expect(extractErrorMessage(restError({ error: { message: '[null]' } }), 'Please try again')).toBe(
      'Please try again',
    );
    expect(extractErrorMessage(restError({ error: { message: '[null]' } }))).toBe(
      'Server responded with 400 () for url /openmrs/ws/rest/v1/visit',
    );
  });

  it('returns a plain-text response body as is', () => {
    expect(extractErrorMessage(restError('Visit start date is after the stop date'))).toBe(
      'Visit start date is after the stop date',
    );
  });

  it("returns the error's own message when the server gives no reason", () => {
    expect(extractErrorMessage(restError({}))).toBe('Server responded with 400 () for url /openmrs/ws/rest/v1/visit');
    expect(extractErrorMessage(new Error('Network request failed'))).toBe('Network request failed');
  });

  it('returns the fallback instead of the error message when the server gives no reason', () => {
    expect(extractErrorMessage(restError({}), 'Please try again')).toBe('Please try again');
    expect(extractErrorMessage(restError({ error: { message: 'Server reason' } }), 'Please try again')).toBe(
      'Server reason',
    );
    expect(extractErrorMessage(restError('Plain-text server reason'), 'Please try again')).toBe(
      'Plain-text server reason',
    );
  });

  it("returns the error's own message instead of an HTML error page", () => {
    expect(extractErrorMessage(restError('<html><body><h1>502 Bad Gateway</h1></body></html>'))).toBe(
      'Server responded with 400 () for url /openmrs/ws/rest/v1/visit',
    );
  });

  it('returns undefined when there is no message at all', () => {
    expect(extractErrorMessage(undefined)).toBeUndefined();
    expect(extractErrorMessage({})).toBeUndefined();
  });

  it('returns the reason from a FHIR OperationOutcome without the HAPI and Java exception prefixes', () => {
    const error = fhirError(
      'HAPI-0389: Failed to call access method: org.openmrs.api.APIAuthenticationException: Privileges required: Edit Conditions',
    );

    expect(extractErrorMessage(error)).toBe('Privileges required: Edit Conditions');
  });

  // When an exception wraps another without a message of its own, Java uses the wrapped exception's class name and
  // message as its message, so the only text is the innermost exception's. It can be too low-level to mean much to a
  // user, but it is still better than showing the exception class names.
  it('removes every Java exception prefix when one exception wraps another', () => {
    const error = fhirError(
      'HAPI-0389: Failed to call access method: org.openmrs.api.APIException: org.hibernate.exception.ConstraintViolationException: could not execute statement',
    );

    expect(extractErrorMessage(error)).toBe('could not execute statement');
  });

  it('returns FHIR diagnostics that have no prefixes unchanged', () => {
    const diagnostics = 'Resource of type Condition with ID abc is not known';

    expect(extractErrorMessage(fhirError(diagnostics))).toBe(diagnostics);
  });

  it('returns the first FHIR issue that gives a reason', () => {
    expect(extractErrorMessage(fhirError('HAPI-0389: ', 'First reason', 'Second reason'))).toBe('First reason');
  });

  it('falls back when a FHIR OperationOutcome gives no reason', () => {
    // Diagnostics that are only a prefix
    expect(extractErrorMessage(fhirError('HAPI-0389: '), 'Please try again')).toBe('Please try again');
    // No issues
    expect(extractErrorMessage(fhirError(), 'Please try again')).toBe('Please try again');
    // Diagnostics that are not a string
    expect(extractErrorMessage(fhirError({ text: 'not a string' }), 'Please try again')).toBe('Please try again');
  });
});
