"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { ANONYMIZATION_KINDS, ANONYMIZATION_LABELS, type AnonymizationKind } from "@/core/anonymization/types";

/** Shown in the list under each kind's name, so the choice is clear without trying it. */
export const ANONYMIZATION_EXAMPLES: Record<AnonymizationKind, string> = {
  email: "emma.martin@gmail.com",
  ip: "10.42.7.19, port kept",
  "full-name": "Emma Martin",
  "first-name": "Emma",
  "last-name": "Martin",
  username: "emma.martin",
  phone: "same layout, new digits",
  address: "12 Oak Street, Springfield",
  text: "only what's inside is replaced",
  placeholder: "anonyme 1, anonyme_1@mail.com, 001.001.001.001",
  scramble: "AB-12 → QZ-87",
  redact: "[redacted]",
};

interface AnonymizationKindSelectProps {
  value: AnonymizationKind;
  onChange: (kind: AnonymizationKind) => void;
  /** Accessible name, e.g. "How to anonymize email". */
  label: string;
  disabled?: boolean;
  className?: string;
}

/** Picks how a column is anonymized. */
export function AnonymizationKindSelect({ value, onChange, label, disabled, className }: AnonymizationKindSelectProps) {
  return (
    <Select
      value={value}
      onValueChange={(kind) => kind && onChange(kind as AnonymizationKind)}
      items={ANONYMIZATION_LABELS}
      disabled={disabled}
    >
      <SelectTrigger size="sm" aria-label={label} className={cn("w-44 shrink-0", className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="end" className="min-w-56">
        {ANONYMIZATION_KINDS.map((kind) => (
          <SelectItem key={kind} value={kind}>
            <span className="grid">
              {ANONYMIZATION_LABELS[kind]}
              <span className="font-mono text-[0.6875rem] text-muted-foreground">{ANONYMIZATION_EXAMPLES[kind]}</span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
