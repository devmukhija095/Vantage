import type { SchemaFieldDescriptor, SchemaShapeMap } from '@vantage/shared';

const SENSITIVE_KEY_PATTERN =
  /(pass(word)?|token|secret|auth|jwt|pan|aadhaar|aadhar|ssn|account.?no|ifsc|mobile|phone|email|otp|cvv|card|pin)/i;

const SHORT_STATUS_KEY_PATTERN = /(status|state|type|kind|mode|code|currency|role|stage)/i;

/**
 * Redacts fintech/enterprise PII and auth secrets inside the browser before transmission.
 */
export function maskPiiString(input: string): string {
  if (!input) return '';
  return input
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [MASKED_TOKEN]')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\b/g, '[MASKED_JWT]')
    .replace(/\b[A-Z]{5}[0-9]{4}[A-Z]\b/g, '[MASKED_PAN]')
    .replace(/\b[2-9][0-9]{3}[\s-]?[0-9]{4}[\s-]?[0-9]{4}\b/g, '[MASKED_AADHAAR]')
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[MASKED_EMAIL]')
    .replace(/(?:\+?91[\s-]?)?\b[6-9][0-9]{9}\b/g, '[MASKED_PHONE]')
    .replace(/\b[0-9]{9,18}\b/g, '[MASKED_NUM]');
}

/**
 * Normalizes dynamic URL path segments (UUIDs, numeric loan/client IDs) into stable route patterns.
 */
export function normalizeEndpointPath(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl, 'http://localhost');
    const clean = parsed.pathname
      .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/gi, '/:uuid')
      .replace(/\/[0-9a-f]{24}(?=\/|$)/gi, '/:id')
      .replace(/\/\d+(?=\/|$)/g, '/:id');
    return clean || '/';
  } catch {
    return rawUrl.split('?')[0] || '/';
  }
}

/**
 * Captures safe UI interaction descriptions while discarding form input contents.
 */
export function sanitizeElementLabel(el: EventTarget | null): { label: string; masked: boolean } {
  if (!el || typeof el !== 'object' || !('tagName' in el)) {
    return { label: 'UI Element', masked: false };
  }

  const node = el as HTMLElement;
  const tag = node.tagName.toLowerCase();
  const roleName = node.getAttribute?.('aria-label') || node.getAttribute?.('data-testid') || '';

  if (tag === 'input' || tag === 'textarea' || tag === 'select') {
    const fieldName =
      node.getAttribute?.('formcontrolname') ||
      node.getAttribute?.('name') ||
      roleName ||
      tag;
    return {
      label: `Field: ${maskPiiString(fieldName)} [MASKED]`,
      masked: true,
    };
  }

  const rawText = (node.innerText || node.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const labelText = roleName || rawText || tag;
  return {
    label: `${tag === 'a' ? 'Link' : 'Click'}: ${maskPiiString(labelText)}`,
    masked: true,
  };
}

/**
 * Extracts pure JSON structural schema shapes (types + nullability + bounded status enums)
 * without keeping any real customer values.
 */
export function extractSchemaShape(
  payload: unknown,
  maxDepth = 3,
  depth = 0,
): SchemaShapeMap | undefined {
  if (payload === null || payload === undefined || typeof payload !== 'object') {
    return undefined;
  }

  const record: Record<string, unknown> = Array.isArray(payload)
    ? payload.length > 0 && payload[0] && typeof payload[0] === 'object'
      ? (payload[0] as Record<string, unknown>)
      : {}
    : (payload as Record<string, unknown>);

  const shape: SchemaShapeMap = {};
  const entries = Object.entries(record).slice(0, 35);

  for (const [key, val] of entries) {
    shape[key] = describeValue(key, val, maxDepth, depth);
  }

  return shape;
}

function describeValue(
  key: string,
  val: unknown,
  maxDepth: number,
  depth: number,
): SchemaFieldDescriptor {
  if (val === null || val === undefined) {
    return {
      type: 'null',
      nullable: true,
      sampleCount: 1,
      nullCount: 1,
    };
  }

  if (Array.isArray(val)) {
    const first = val[0];
    const nested =
      first && typeof first === 'object' && depth < maxDepth
        ? extractSchemaShape(first, maxDepth, depth + 1)
        : undefined;
    return {
      type: val.length > 0 ? `array<${typeof first}>` : 'array<unknown>',
      nullable: false,
      sampleCount: 1,
      nullCount: 0,
      nested,
    };
  }

  if (typeof val === 'object') {
    const nested =
      depth < maxDepth ? extractSchemaShape(val, maxDepth, depth + 1) : undefined;
    return {
      type: 'object',
      nullable: false,
      sampleCount: 1,
      nullCount: 0,
      nested,
    };
  }

  const primitiveType = typeof val;
  const descriptor: SchemaFieldDescriptor = {
    type: primitiveType,
    nullable: false,
    sampleCount: 1,
    nullCount: 0,
  };

  if (
    primitiveType === 'string' &&
    !SENSITIVE_KEY_PATTERN.test(key) &&
    SHORT_STATUS_KEY_PATTERN.test(key)
  ) {
    const raw = String(val).trim();
    if (raw.length > 0 && raw.length <= 32 && /^[A-Za-z0-9_.\- ]+$/.test(raw)) {
      descriptor.enumValues = [raw];
    }
  }

  return descriptor;
}
