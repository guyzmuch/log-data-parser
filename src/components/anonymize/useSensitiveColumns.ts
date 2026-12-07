"use client";

import { useMemo } from "react";
import { detectSensitiveColumn } from "@/core/anonymization/detectSensitiveColumn";
import type { AnonymizationKind } from "@/core/anonymization/types";
import { useAppStore } from "@/state/useAppStore";

/** More than for the other hints: an email in one message out of a hundred is still worth flagging. */
const SAMPLE_SIZE = 200;

/**
 * The anonymization each column (Derived Fields included) probably needs, by Field key; columns that don't look
 * like personal data have no entry. Memoised on `records`, so it doesn't re-run on search or display changes.
 */
export function useSensitiveColumns(): Record<string, AnonymizationKind> {
  const records = useAppStore((s) => s.records);

  return useMemo(() => {
    const valuesByKey = new Map<string, string[]>();
    for (const record of records.slice(0, SAMPLE_SIZE)) {
      for (const field of record.fields) {
        if (field.parseError) continue;
        let values = valuesByKey.get(field.key);
        if (!values) valuesByKey.set(field.key, (values = []));
        // A JSON array column is judged on its items.
        values.push(...(field.items ?? [field.value]));
      }
    }

    const detected: Record<string, AnonymizationKind> = {};
    for (const [key, values] of valuesByKey) {
      const kind = detectSensitiveColumn(key, values);
      if (kind) detected[key] = kind;
    }
    return detected;
  }, [records]);
}
