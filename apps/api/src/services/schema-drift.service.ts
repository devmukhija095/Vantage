import type { SchemaDriftField, SchemaFieldDescriptor, SchemaShapeMap } from '@vantage/shared';

/**
 * Merges an incoming schema snapshot into an accumulated endpoint schema map
 * without storing any raw payload values.
 */
export function mergeSchemaShape(
  existing: SchemaShapeMap,
  incoming: SchemaShapeMap,
): SchemaShapeMap {
  const merged: SchemaShapeMap = { ...existing };

  for (const [key, incField] of Object.entries(incoming)) {
    const prev = merged[key];
    if (!prev) {
      merged[key] = cloneDescriptor(incField);
      continue;
    }

    const combinedEnums = Array.from(
      new Set([...(prev.enumValues ?? []), ...(incField.enumValues ?? [])]),
    ).slice(0, 15);

    const dominantType =
      prev.type === 'null' && incField.type !== 'null' ? incField.type : prev.type;

    merged[key] = {
      type: dominantType,
      nullable: prev.nullable || incField.nullable,
      sampleCount: prev.sampleCount + incField.sampleCount,
      nullCount: prev.nullCount + incField.nullCount,
      ...(combinedEnums.length > 0 ? { enumValues: combinedEnums } : {}),
      ...(prev.nested || incField.nested
        ? { nested: mergeSchemaShape(prev.nested ?? {}, incField.nested ?? {}) }
        : {}),
    };
  }

  return merged;
}

/**
 * Compares a newly observed API response shape against an endpoint's locked baseline
 * to catch silent breaking changes inside HTTP 200 responses.
 */
export function detectSchemaDrift(
  baseline: SchemaShapeMap,
  observed: SchemaShapeMap,
  prefix = '',
): SchemaDriftField[] {
  const diffs: SchemaDriftField[] = [];

  for (const [key, baseField] of Object.entries(baseline)) {
    const fieldPath = prefix ? `${prefix}.${key}` : key;
    const obsField = observed[key];

    if (!obsField) {
      diffs.push({
        path: fieldPath,
        kind: 'missing_field',
        expected: baseField.type,
        observed: 'missing',
      });
      continue;
    }

    if (obsField.type === 'null' && !baseField.nullable) {
      const ratePct =
        obsField.sampleCount > 0
          ? Math.round((obsField.nullCount / Math.max(1, obsField.sampleCount)) * 100)
          : 100;
      diffs.push({
        path: fieldPath,
        kind: 'now_nullable',
        expected: `${baseField.type} (non-null)`,
        observed: 'null',
        nullableRatePct: ratePct,
      });
      continue;
    }

    if (
      baseField.type !== 'null' &&
      obsField.type !== 'null' &&
      baseField.type !== obsField.type
    ) {
      diffs.push({
        path: fieldPath,
        kind: 'type_changed',
        expected: baseField.type,
        observed: obsField.type,
      });
    }

    if (baseField.enumValues?.length && obsField.enumValues?.length) {
      const baseSet = new Set(baseField.enumValues);
      for (const val of obsField.enumValues) {
        if (!baseSet.has(val)) {
          diffs.push({
            path: fieldPath,
            kind: 'unexpected_enum',
            expected: baseField.enumValues.join(' | '),
            observed: val,
          });
        }
      }
    }

    if (baseField.nested && obsField.nested) {
      diffs.push(...detectSchemaDrift(baseField.nested, obsField.nested, fieldPath));
    }
  }

  for (const [key, obsField] of Object.entries(observed)) {
    if (!(key in baseline)) {
      const fieldPath = prefix ? `${prefix}.${key}` : key;
      diffs.push({
        path: fieldPath,
        kind: 'new_field',
        expected: 'absent in baseline',
        observed: obsField.type,
      });
    }
  }

  return diffs;
}

export function calculateP95Latency(samples: number[]): number {
  if (samples.length === 0) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);
  return Math.round(sorted[idx] ?? 0);
}

export function hasBreakingSchemaDrift(diffs: SchemaDriftField[]): boolean {
  return diffs.some((d) => d.kind !== 'new_field');
}

function cloneDescriptor(src: SchemaFieldDescriptor): SchemaFieldDescriptor {
  return {
    type: src.type,
    nullable: src.nullable,
    sampleCount: src.sampleCount,
    nullCount: src.nullCount,
    ...(src.enumValues ? { enumValues: [...src.enumValues] } : {}),
    ...(src.nested
      ? {
          nested: Object.fromEntries(
            Object.entries(src.nested).map(([k, v]) => [k, cloneDescriptor(v)]),
          ),
        }
      : {}),
  };
}
