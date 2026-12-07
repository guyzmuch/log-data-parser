"use client";

import { useMemo, useState } from "react";
import { DetectiveIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import { AnonymizationKindSelect } from "@/components/anonymize/AnonymizationKindSelect";
import { useSensitiveColumns } from "@/components/anonymize/useSensitiveColumns";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { AnonymizationKind } from "@/core/anonymization/types";
import { currentFieldOrder } from "@/core/profile/fieldOrder";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/state/useAppStore";

/** Toolbar button opening the "Anonymize columns" dialog; shows how many columns are anonymized. */
export function AnonymizeButton() {
  const count = useAppStore((s) => Object.keys(s.activeProfile?.display.anonymizedFields ?? {}).length);
  const open = useAppStore((s) => s.anonymizeDialogOpen);
  const setOpen = useAppStore((s) => s.setAnonymizeDialogOpen);

  return (
    <>
      <Button
        variant="outline"
        title="Replace personal data (emails, IPs, names…) with fake values, in the table and in exports"
        onClick={() => setOpen(true)}
        className={cn(count > 0 && "bg-accent")}
      >
        <DetectiveIcon />
        Anonymize
        {count > 0 && <span className="text-muted-foreground">{count}</span>}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        {/* Header, body, footer: the column list scrolls, the footer stays in view. */}
        <DialogContent className="max-h-[calc(100%-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 sm:max-w-2xl">
          <AnonymizeForm onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}

// Inside DialogContent, so the choices start from the profile's each time the dialog opens.
function AnonymizeForm({ onDone }: { onDone: () => void }) {
  const activeProfile = useAppStore((s) => s.activeProfile);
  const baseFieldNames = useAppStore((s) => s.baseFieldNames);
  const records = useAppStore((s) => s.records);
  const setAnonymization = useAppStore((s) => s.setAnonymization);
  const detected = useSensitiveColumns();

  const current = activeProfile?.display.anonymizedFields ?? {};
  const [ticked, setTicked] = useState(() => new Set(Object.keys(current)));
  // The kind picked for each column, ticked or not; a column never touched gets the detected kind, else "scramble".
  const [kinds, setKinds] = useState<Record<string, AnonymizationKind>>(() => ({ ...current }));
  const [query, setQuery] = useState("");

  // An example value per column, to recognise it (already fake for a column that is anonymized).
  const examples = useMemo(() => {
    const found = new Map<string, string>();
    for (const record of records.slice(0, 50)) {
      for (const field of record.fields) {
        if (!found.has(field.key) && !field.parseError && field.value.trim() !== "") found.set(field.key, field.value);
      }
    }
    return found;
  }, [records]);

  if (!activeProfile) return null;
  const { fieldLabels, visibleFieldKeys } = activeProfile.display;
  const labelOf = (key: string) => fieldLabels[key] ?? key;
  const kindOf = (key: string): AnonymizationKind => kinds[key] ?? detected[key] ?? "scramble";

  const columns = currentFieldOrder(activeProfile.display, baseFieldNames);
  const visible = new Set(visibleFieldKeys);
  const needle = query.trim().toLowerCase();
  const listed = needle ? columns.filter((key) => labelOf(key).toLowerCase().includes(needle)) : columns;
  const detectedKeys = columns.filter((key) => detected[key]);
  const untickedDetected = detectedKeys.filter((key) => !ticked.has(key));

  function setTick(key: string, on: boolean) {
    const next = new Set(ticked);
    if (on) next.add(key);
    else next.delete(key);
    setTicked(next);
  }

  function tickDetected() {
    setTicked(new Set([...ticked, ...detectedKeys]));
    setKinds({ ...kinds, ...Object.fromEntries(untickedDetected.map((key) => [key, detected[key]])) });
  }

  function apply() {
    setAnonymization(Object.fromEntries(columns.filter((key) => ticked.has(key)).map((key) => [key, kindOf(key)])));
    onDone();
  }

  return (
    <>
      <DialogHeader className="border-b border-border px-6 pt-5 pb-4">
        <DialogTitle className="text-base">Anonymize columns</DialogTitle>
        <DialogDescription>
          The values of the ticked columns are replaced by fake ones, in the table and in the CSV export. The same real
          value always gets the same fake one, so rows can still be compared. Saved with the profile by “Save view”.
        </DialogDescription>
      </DialogHeader>

      <div className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-3 px-6 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1">
            <MagnifyingGlassIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-8"
              placeholder="Find a column…"
              aria-label="Find a column"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <Button variant="outline" disabled={untickedDetected.length === 0} onClick={tickDetected}>
            Tick detected
            <span className="text-muted-foreground">{detectedKeys.length}</span>
          </Button>
          <Button variant="outline" disabled={ticked.size === 0} onClick={() => setTicked(new Set())}>
            Untick all
          </Button>
        </div>

        <ul className="min-h-0 overflow-y-auto border border-border" aria-label="Columns">
          {listed.map((key) => (
            <li key={key} className="flex items-center gap-3 border-t border-border px-3 py-2 first:border-t-0">
              <Checkbox
                checked={ticked.has(key)}
                onCheckedChange={(value) => setTick(key, value === true)}
                aria-label={`Anonymize ${labelOf(key)}`}
              />
              <div className={cn("grid min-w-0 flex-1", !visible.has(key) && "opacity-60")}>
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate font-mono text-[0.8125rem] font-semibold">{labelOf(key)}</span>
                  {!visible.has(key) && <span className="text-xs text-muted-foreground">hidden</span>}
                  {detected[key] && (
                    <span
                      title="Looks like personal data"
                      className="border border-border bg-background px-1 text-[0.6875rem] font-medium text-muted-foreground"
                    >
                      detected
                    </span>
                  )}
                </span>
                <span className="truncate font-mono text-xs text-muted-foreground">{examples.get(key) ?? "—"}</span>
              </div>
              <AnonymizationKindSelect
                label={`How to anonymize ${labelOf(key)}`}
                value={kindOf(key)}
                onChange={(kind) => {
                  setKinds({ ...kinds, [key]: kind });
                  setTick(key, true);
                }}
              />
            </li>
          ))}
          {listed.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted-foreground">No column matches.</li>}
        </ul>
      </div>

      <DialogFooter className="border-t border-border px-6 py-4">
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button onClick={apply}>
          Anonymize {ticked.size} {ticked.size === 1 ? "column" : "columns"}
        </Button>
      </DialogFooter>
    </>
  );
}
