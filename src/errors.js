export class CytronicError extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = new.target.name;
  }
}

export class APIError extends CytronicError {
  constructor(status, body, message) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

export class BadRequestError extends APIError {
  constructor(status, body, message) {
    super(status, body, message);
    this.errors = validationErrorsFromBody(body);
  }
}

export class AuthenticationError extends APIError {}

export class PermissionDeniedError extends APIError {}

export class NotFoundError extends APIError {}

export class UnsupportedMediaTypeError extends APIError {}

export class ServerError extends APIError {}

export class APIConnectionError extends CytronicError {}

export class WebhookSignatureError extends CytronicError {}

const ERROR_CLASSES_BY_STATUS = new Map([
  [400, BadRequestError],
  [401, AuthenticationError],
  [403, PermissionDeniedError],
  [404, NotFoundError],
  [415, UnsupportedMediaTypeError],
]);

export function errorFromResponse(status, body) {
  const message = messageFromBody(status, body);
  const ErrorClass = ERROR_CLASSES_BY_STATUS.get(status) ?? (status >= 500 ? ServerError : APIError);
  return new ErrorClass(status, body, message);
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validationErrorsFromBody(body) {
  if (isPlainObject(body)) {
    return body;
  }
  if (Array.isArray(body)) {
    return { non_field_errors: body };
  }
  return {};
}

// DRF bodies: {"detail": "..."}, {"field": ["..."]}, {"non_field_errors": ["..."]}, nested for lines and variants.
// A body that is not JSON, such as a proxy's HTML error page, gives the status only.
function messageFromBody(status, body) {
  if (isPlainObject(body) && typeof body.detail === 'string') {
    return body.detail;
  }
  if (isPlainObject(body) || Array.isArray(body)) {
    const fieldMessage = firstErrorMessage(body, '');
    if (fieldMessage) {
      return fieldMessage;
    }
  }
  return `Cytronic API returned HTTP ${status}.`;
}

function firstErrorMessage(value, fieldPath) {
  if (typeof value === 'string') {
    return fieldPath ? `${fieldPath}: ${value}` : value;
  }
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      const itemPath = typeof item === 'string' ? fieldPath : `${fieldPath}[${index}]`;
      const message = firstErrorMessage(item, itemPath);
      if (message) {
        return message;
      }
    }
    return null;
  }
  if (isPlainObject(value)) {
    for (const [key, item] of Object.entries(value)) {
      let itemPath = fieldPath;
      if (key !== 'non_field_errors' && key !== 'detail') {
        itemPath = fieldPath ? `${fieldPath}.${key}` : key;
      }
      const message = firstErrorMessage(item, itemPath);
      if (message) {
        return message;
      }
    }
  }
  return null;
}
