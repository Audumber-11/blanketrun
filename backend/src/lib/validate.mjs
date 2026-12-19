/** Small, dependency-free input helpers shared by domain modules. */

export function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Collapse whitespace, trim, and remove control characters from single-line text. */
export function singleLine(value) {
  return value
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Normalize newlines, trim, and remove control characters (except newline and tab). */
export function multiLine(value) {
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Validate and clean a text field. On failure, writes a friendly message to
 * errors[field] and returns undefined.
 */
export function readText(input, field, label, { errors, min = 0, max, required = true, multiline = false }) {
  const value = input[field];
  if (value === undefined || value === null) {
    if (required) errors[field] = `${label} is required.`;
    return required ? undefined : '';
  }
  if (typeof value !== 'string') {
    errors[field] = `${label} must be text.`;
    return undefined;
  }
  const cleaned = multiline ? multiLine(value) : singleLine(value);
  if (cleaned.length === 0) {
    if (required) {
      errors[field] = `${label} is required.`;
      return undefined;
    }
    return '';
  }
  if (cleaned.length < min) {
    errors[field] = `${label} must be at least ${min} characters.`;
    return undefined;
  }
  if (cleaned.length > max) {
    errors[field] = `${label} must be ${max} characters or fewer.`;
    return undefined;
  }
  return cleaned;
}

/** Validate that a value is one of the allowed strings. */
export function readEnum(input, field, label, allowed, errors) {
  const value = input[field];
  if (value === undefined || value === null) {
    errors[field] = `${label} is required.`;
    return undefined;
  }
  if (typeof value !== 'string' || !allowed.includes(value)) {
    errors[field] = `${label} must be one of: ${allowed.join(', ')}.`;
    return undefined;
  }
  return value;
}
