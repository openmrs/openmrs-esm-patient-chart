type RestErrorEntry = { code?: string; message?: string };

type RestErrorBody = {
  error?: {
    message?: string;
    rawMessage?: string;
    translatedMessage?: string;
    globalErrors?: Array<RestErrorEntry>;
    fieldErrors?: Record<string, Array<RestErrorEntry>>;
  };
};

// HAPI's error code, e.g. "HAPI-0389: "
const hapiCodePrefix = /^HAPI-\d+:\s*/;
// HAPI's wrapper around exceptions thrown from a resource provider method
const accessMethodPrefix = /^Failed to call access method:\s*/;
// One or more fully qualified Java exception class names, e.g. "org.openmrs.api.APIAuthenticationException: ".
// There are several when one exception wraps another.
const javaExceptionPrefixes = /^(?:(?:[a-z_$][\w$]*\.)+[A-Z][\w$]*(?:Exception|Error):\s*)+/;

/**
 * Returns the reason text from a FHIR OperationOutcome: the `diagnostics` of its first issue that has one, with the
 * HAPI error code, "Failed to call access method:" and Java exception class prefixes removed. OpenMRS's FHIR module
 * puts a single issue in its error OperationOutcomes, but the FHIR specification allows several.
 *
 * Returns `undefined` when there is no reason text: the response body is not an object with an `issue` list (such as a
 * REST error body, an HTML error page or no body at all), the list is empty, no issue has string `diagnostics`, or
 * every issue's `diagnostics` is empty once the prefixes are removed.
 */
function extractFhirOperationOutcomeReasonText(responseBody: Partial<fhir.OperationOutcome>): string | undefined {
  const issues = Array.isArray(responseBody?.issue) ? responseBody.issue : [];

  for (const issue of issues) {
    if (typeof issue?.diagnostics !== 'string') {
      continue;
    }

    const reason = issue.diagnostics
      .trim()
      .replace(hapiCodePrefix, '')
      .replace(accessMethodPrefix, '')
      .replace(javaExceptionPrefixes, '')
      .trim();
    if (reason) {
      return reason;
    }
  }

  return undefined;
}

/**
 * Returns a message to show the user for an error thrown by an OpenMRS REST or FHIR call.
 *
 * Plain-text response bodies are returned unless they look like HTML.
 * For FHIR OperationOutcomes, the diagnostics of the first issue that gives a reason are used, without HAPI's prefixes.
 * For structured REST errors, global and field validation messages are joined with `separator` (", " by default).
 * Without validation messages, the server's error message is used: its translation when the message is a message code
 * that the server could translate, otherwise the message itself.
 * If the server gives no reason, `fallback` is returned when given, otherwise the error's own message.
 */
export function extractErrorMessage(error: unknown, fallback?: string, separator = ', '): string | undefined {
  const responseBody = (error as { responseBody?: RestErrorBody | Partial<fhir.OperationOutcome> | string })
    ?.responseBody;

  if (typeof responseBody === 'string' && responseBody.trim() && !responseBody.trimStart().startsWith('<')) {
    return responseBody;
  }

  const fhirReason = extractFhirOperationOutcomeReasonText(responseBody as Partial<fhir.OperationOutcome>);
  if (fhirReason) {
    return fhirReason;
  }

  const {
    message,
    rawMessage,
    translatedMessage,
    globalErrors = [],
    fieldErrors = {},
  } = (responseBody as RestErrorBody)?.error ?? {};
  const validationMessages = [...globalErrors, ...Object.values(fieldErrors).flat()]
    .map((entry) => entry?.message)
    .filter(Boolean);

  if (validationMessages.length > 0) {
    return validationMessages.join(separator);
  }

  // RestUtil.wrapErrorResponse also sends the exception's message as `rawMessage` and that message looked up as a
  // message code as `translatedMessage`. They only differ when the message is a code the server has a translation for,
  // such as "Order.cannot.have.more.than.one", and then the translation is the text to show.
  if (typeof translatedMessage === 'string' && translatedMessage.trim() && translatedMessage !== rawMessage) {
    return translatedMessage.trim();
  }

  // RestUtil.wrapErrorResponse formats this as "reason [message]" or "[message]", and a missing message becomes "[null]"
  const serverMessage = message?.replace(/ ?\[null\]$/, '').replace(/^\[([\s\S]*)\]$/, '$1');
  if (serverMessage) {
    return serverMessage;
  }

  if (fallback !== undefined) {
    return fallback;
  }

  const ownMessage = (error as { message?: unknown })?.message;
  return typeof ownMessage === 'string' ? ownMessage : undefined;
}
