"use client";

import { useRef, useState, type KeyboardEvent, type RefObject } from "react";
import {
  ArrowElbowDownRightIcon,
  BackspaceIcon,
  BinaryIcon,
  BracketsCurlyIcon,
  BrowserIcon,
  CalendarBlankIcon,
  ClockIcon,
  DetectiveIcon,
  DotsThreeVerticalIcon,
  EyeSlashIcon,
  GlobeIcon,
  LinkIcon,
  PaletteIcon,
  PencilSimpleIcon,
  TreeStructureIcon,
} from "@phosphor-icons/react";
import { ANONYMIZATION_LABELS, type AnonymizationKind } from "@/core/anonymization/types";
import { ARRAY_MODE_LABELS } from "@/components/data-table/ShowAsSubRowsButton";
import { useArrayKeyByField } from "@/components/data-table/useArrayKeyByField";
import { PATTERN_LABELS } from "@/components/data-table/useDetectedPatterns";
import { UNIFORM_LABELS, uniformTitle } from "@/components/data-table/useUniformColumns";
import { TimezoneDialog } from "@/components/data-table/TimezoneDialog";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { UniformColumn } from "@/core/dataset/uniformFields";
import type { ArrayMode } from "@/core/json/types";
import type { ColumnPatternKind } from "@/core/derived-fields/detectColumnPatterns";
import { derivedFieldKey } from "@/core/derived-fields/derivedFieldKey";
import type { DerivedFieldSpec } from "@/core/derived-fields/types";
import { MAX_COLOR_VALUES, type ColorFit } from "@/core/display/colorFit";
import { arrayModeOf, hasColumnOption } from "@/core/profile/columnOptions";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/state/useAppStore";

const DERIVED_KIND_LABELS: Record<DerivedFieldSpec["kind"], string> = {
  date: "date",
  "json-key": "JSON",
  "key-value-key": "key=value",
  "key-value-text": "key=value text",
  "url-part": "URL",
  "url-query-key": "URL query",
  unescape: "unescaped",
  base64: "base64 decoded",
  "user-agent": "user agent",
};

interface RenameInputProps {
  initial: string;
  inputRef: RefObject<HTMLInputElement | null>;
  onCommit: (value: string) => void;
  onCancel: () => void;
}

function RenameInput({ initial, inputRef, onCommit, onCancel }: RenameInputProps) {
  const [value, setValue] = useState(initial);
  const finished = useRef(false);

  function finish(commit: boolean) {
    if (finished.current) return;
    finished.current = true;
    if (commit) onCommit(value);
    else onCancel();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") finish(true);
    else if (event.key === "Escape") finish(false);
  }

  return (
    <Input
      ref={inputRef}
      aria-label="Column name"
      className="h-7 w-44 font-mono text-[0.8125rem]"
      value={value}
      onChange={(event) => setValue(event.target.value)}
      onKeyDown={handleKeyDown}
      onBlur={() => finish(true)}
    />
  );
}

interface ColumnHeaderProps {
  fieldKey: string;
  /** Detected patterns for this column (base columns only). */
  detected: ColumnPatternKind[];
  /** How well the column's values suit color-coding. */
  colorFit?: ColorFit;
  /** Set when every value of the column is blank, or the same. */
  uniform?: UniformColumn;
  /** How the column should probably be anonymized, when it looks like personal data. */
  sensitive?: AnonymizationKind;
}

/** A column's title cell: its name, what was detected in it, and a menu with everything you can do to the column. */
export function ColumnHeader({ fieldKey, detected, colorFit, uniform, sensitive }: ColumnHeaderProps) {
  const activeProfile = useAppStore((s) => s.activeProfile);
  const toggleFieldVisibility = useAppStore((s) => s.toggleFieldVisibility);
  const toggleColumnOption = useAppStore((s) => s.toggleColumnOption);
  const renameField = useAppStore((s) => s.renameField);
  const addDefaultDateDerivedFields = useAppStore((s) => s.addDefaultDateDerivedFields);
  const addDateTimeSplitDerivedFields = useAppStore((s) => s.addDateTimeSplitDerivedFields);
  const addJsonKeyDerivedFields = useAppStore((s) => s.addJsonKeyDerivedFields);
  const addKeyValueKeyDerivedFields = useAppStore((s) => s.addKeyValueKeyDerivedFields);
  const addUrlDerivedFields = useAppStore((s) => s.addUrlDerivedFields);
  const addUnescapeDerivedField = useAppStore((s) => s.addUnescapeDerivedField);
  const addBase64DerivedField = useAppStore((s) => s.addBase64DerivedField);
  const addUserAgentDerivedFields = useAppStore((s) => s.addUserAgentDerivedFields);
  const setJsonParsing = useAppStore((s) => s.setJsonParsing);
  const setArrayMode = useAppStore((s) => s.setArrayMode);
  const setFieldAnonymization = useAppStore((s) => s.setFieldAnonymization);
  const setAnonymizeDialogOpen = useAppStore((s) => s.setAnonymizeDialogOpen);
  const jsonInfo = useAppStore((s) => s.jsonColumns[fieldKey]);
  const arrayKeyByField = useArrayKeyByField();

  const [renaming, setRenaming] = useState(false);
  const [timezoneOpen, setTimezoneOpen] = useState(false);
  const keepFocusOffTrigger = useRef(false);
  const renameInputRef = useRef<HTMLInputElement>(null);

  if (!activeProfile) return null;
  const { fieldLabels, derivedFieldSelections } = activeProfile.display;

  const labelOf = (key: string) => fieldLabels[key] ?? key;
  const label = labelOf(fieldKey);
  const derivedSpec = derivedFieldSelections.find((spec) => derivedFieldKey(spec) === fieldKey);
  const fromThisField = derivedFieldSelections.filter((spec) => spec.sourceFieldKey === fieldKey);
  const hasDate = fromThisField.some((spec) => spec.kind === "date");
  // "Parse as date" gives the ISO / local-time pair; "Add timezone" only makes sense once that pair (or a timezone) exists.
  const hasZonedDate = fromThisField.some(
    (spec) => spec.kind === "date" && (spec.representation === "iso" || spec.representation === "timezone"),
  );
  const isDateSplit = (spec: DerivedFieldSpec) =>
    spec.kind === "date" && (spec.representation === "utc-date" || spec.representation === "utc-time");
  const hasDateSplit = fromThisField.some(isDateSplit);
  // For a derived date column: whether its source already has the date/time split.
  const sourceHasDateSplit = derivedSpec
    ? derivedFieldSelections.some((spec) => spec.sourceFieldKey === derivedSpec.sourceFieldKey && isDateSplit(spec))
    : false;
  const hasJson = fromThisField.some((spec) => spec.kind === "json-key");
  const hasKeyValue = fromThisField.some((spec) => spec.kind === "key-value-key");
  const hasUrl = fromThisField.some((spec) => spec.kind === "url-part" || spec.kind === "url-query-key");
  const hasUnescape = fromThisField.some((spec) => spec.kind === "unescape");
  const hasBase64 = fromThisField.some((spec) => spec.kind === "base64");
  const userAgentParts = fromThisField.filter((spec) => spec.kind === "user-agent").length;
  // The parsing rule's JSON option: offered on the columns parsing split, not on columns it produced.
  const parsesJson = activeProfile.parsing.jsonFieldKeys?.includes(fieldKey) === true;
  const jsonDetected = detected.includes("json") || detected.includes("json-in-text");
  const arrayKey = arrayKeyByField.get(fieldKey);
  const arrayMode = arrayKey ? arrayModeOf(activeProfile.display.columnOptions, arrayKey) : undefined;

  // Color-coding suits a column with a handful of different values; with more than there are colors it is switched off
  // (but a column that already has it on can always be turned back off).
  const anonymized = activeProfile.display.anonymizedFields?.[fieldKey];

  const colorOn = hasColumnOption(activeProfile.display.columnOptions, fieldKey, "colorCode");
  const colorSuggested = colorFit?.status === "good" && !colorOn;
  const colorBlocked = colorFit?.status === "too-many" && !colorOn;
  const colorBlockedHint = `Too many different values to tell apart by color: this column has more than ${MAX_COLOR_VALUES}. Works best with a handful, like a method or a level.`;

  const suggest = "bg-accent font-semibold";
  const detectedTag = <span className="ml-auto border border-border bg-background px-1 text-[0.6875rem] font-medium text-muted-foreground">detected</span>;

  return (
    <div className="flex min-w-0 flex-col gap-0.5 py-1">
      <div className="flex min-w-0 items-center gap-1.5">
        {renaming ? (
          <RenameInput
            initial={label}
            inputRef={renameInputRef}
            onCommit={(value) => {
              renameField(fieldKey, value.trim() === "" ? fieldKey : value.trim());
              setRenaming(false);
            }}
            onCancel={() => setRenaming(false)}
          />
        ) : (
          <span data-testid="column-label" data-label={label} title={label} className="min-w-0 truncate font-mono text-[0.8125rem] font-semibold">
            {label}
          </span>
        )}
        {!renaming && anonymized && (
          <span
            data-testid="anonymized-hint"
            title={`Anonymized (${ANONYMIZATION_LABELS[anonymized].toLowerCase()}): these are fake values, in the table and in exports`}
            className="flex items-center gap-0.5 border border-primary bg-accent px-1 text-[0.625rem] font-medium tracking-wide whitespace-nowrap text-accent-foreground uppercase"
          >
            <DetectiveIcon aria-hidden className="size-3" />
            anonymized
          </span>
        )}
        {!renaming && !anonymized && sensitive && (
          <span
            data-testid="sensitive-hint"
            title={`Looks like personal data (${ANONYMIZATION_LABELS[sensitive].toLowerCase()}): anonymize it from the column menu`}
            className="border border-border bg-background px-1 text-[0.625rem] font-medium tracking-wide whitespace-nowrap text-muted-foreground uppercase"
          >
            personal data
          </span>
        )}
        {!renaming && uniform && (
          <span
            data-testid="uniform-column-hint"
            title={uniformTitle(uniform)}
            className="border border-border bg-background px-1 text-[0.625rem] font-medium tracking-wide whitespace-nowrap text-muted-foreground uppercase"
          >
            {UNIFORM_LABELS[uniform.kind]}
          </span>
        )}
        {!renaming && colorSuggested && (
          <span
            data-testid="color-hint"
            title={`Only ${colorFit?.distinct} different values: good for color-coding`}
            className="border border-border bg-background px-1 text-[0.625rem] font-medium tracking-wide text-muted-foreground uppercase"
          >
            few values
          </span>
        )}
        {!renaming &&
          detected.map((kind) => (
            <span
              key={kind}
              data-testid="detected-hint"
              title={`Detected: ${PATTERN_LABELS[kind]}`}
              className="border border-border bg-background px-1 text-[0.625rem] font-medium tracking-wide text-muted-foreground uppercase"
            >
              {PATTERN_LABELS[kind]}
            </span>
          ))}

        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`Column options for ${label}`}
            className="ml-auto grid size-6 shrink-0 place-items-center text-muted-foreground outline-none hover:bg-border hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring aria-expanded:bg-border aria-expanded:text-foreground"
          >
            <DotsThreeVerticalIcon className="size-4" weight="bold" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            className="w-64"
            finalFocus={() => {
              // After "Rename column", focus the input (with its text selected) instead of handing
              // focus back to the menu trigger. It has to happen here: while the menu is open it
              // keeps focus trapped, so an autoFocus on mount gets pulled away.
              if (!keepFocusOffTrigger.current) return true;
              keepFocusOffTrigger.current = false;
              renameInputRef.current?.focus();
              renameInputRef.current?.select();
              return false;
            }}
          >
            <DropdownMenuItem
              onClick={() => {
                keepFocusOffTrigger.current = true;
                setRenaming(true);
              }}
            >
              <PencilSimpleIcon />
              Rename column
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => toggleFieldVisibility(fieldKey)}>
              <EyeSlashIcon />
              Hide column
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => toggleColumnOption(fieldKey, "secondLine")}>
              <ArrowElbowDownRightIcon />
              Show on a second line
            </DropdownMenuItem>
            {colorBlocked ? (
              // A disabled item gets no pointer events, so the explanation hangs on a wrapper around it.
              <div title={colorBlockedHint} data-testid="color-code-blocked">
                <DropdownMenuItem disabled>
                  <PaletteIcon />
                  <span className="whitespace-nowrap">Color-code values</span>
                  <span className="ml-auto text-xs whitespace-nowrap text-muted-foreground">over {MAX_COLOR_VALUES} values</span>
                </DropdownMenuItem>
              </div>
            ) : (
              <DropdownMenuItem
                className={cn(colorSuggested && suggest)}
                onClick={() => toggleColumnOption(fieldKey, "colorCode")}
              >
                <PaletteIcon />
                {colorOn ? "Stop color-coding" : "Color-code values"}
                {colorSuggested && detectedTag}
              </DropdownMenuItem>
            )}

            <DropdownMenuSeparator />
            {anonymized ? (
              <DropdownMenuItem onClick={() => setFieldAnonymization(fieldKey, null)}>
                <DetectiveIcon />
                Stop anonymizing
                <span className="ml-auto text-xs text-muted-foreground">{ANONYMIZATION_LABELS[anonymized]}</span>
              </DropdownMenuItem>
            ) : (
              sensitive && (
                <DropdownMenuItem className={suggest} onClick={() => setFieldAnonymization(fieldKey, sensitive)}>
                  <DetectiveIcon />
                  <span className="whitespace-nowrap">Anonymize as {ANONYMIZATION_LABELS[sensitive].toLowerCase()}</span>
                  {detectedTag}
                </DropdownMenuItem>
              )
            )}
            <DropdownMenuItem onClick={() => setAnonymizeDialogOpen(true)}>
              {!anonymized && !sensitive ? <DetectiveIcon /> : <span className="size-4" />}
              Anonymize columns…
            </DropdownMenuItem>

            {derivedSpec?.kind === "date" && (
              <>
                <DropdownMenuSeparator />
                {/* The source column is usually hidden once derived from, so its date actions are offered here too. */}
                <DropdownMenuItem onClick={() => setTimezoneOpen(true)}>
                  <GlobeIcon />
                  Add timezone…
                </DropdownMenuItem>
                {!sourceHasDateSplit && (
                  <DropdownMenuItem onClick={() => addDateTimeSplitDerivedFields(derivedSpec.sourceFieldKey)}>
                    <CalendarBlankIcon />
                    Split date and time
                    <span className="ml-auto text-xs text-muted-foreground">UTC</span>
                  </DropdownMenuItem>
                )}
              </>
            )}

            {arrayKey && arrayMode && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Show the {arrayKey} items as</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={arrayMode} onValueChange={(value) => setArrayMode(arrayKey, value as ArrayMode)}>
                  {(Object.keys(ARRAY_MODE_LABELS) as ArrayMode[]).map((mode) => (
                    <DropdownMenuRadioItem key={mode} value={mode}>
                      {ARRAY_MODE_LABELS[mode]}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
                <p className="px-2 py-1 text-xs text-muted-foreground">Sorting is not available on array columns.</p>
              </>
            )}

            {!derivedSpec && !jsonInfo && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className={cn(jsonDetected && !parsesJson && suggest)}
                  onClick={() => setJsonParsing(fieldKey, !parsesJson)}
                >
                  <TreeStructureIcon />
                  {parsesJson ? "Stop parsing JSON" : "Parse JSON (all levels)"}
                  {jsonDetected && !parsesJson && detectedTag}
                </DropdownMenuItem>
              </>
            )}

            {!derivedSpec && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Derive new column</DropdownMenuLabel>
                {hasZonedDate ? (
                  <DropdownMenuItem onClick={() => setTimezoneOpen(true)}>
                    <GlobeIcon />
                    Add timezone…
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem
                    className={cn(detected.includes("date") && suggest)}
                    onClick={() => addDefaultDateDerivedFields(fieldKey)}
                  >
                    <ClockIcon />
                    Parse as date
                    {detected.includes("date") && detectedTag}
                  </DropdownMenuItem>
                )}
                {!hasDateSplit && (
                  <DropdownMenuItem onClick={() => addDateTimeSplitDerivedFields(fieldKey)}>
                    <CalendarBlankIcon />
                    Split date and time
                    <span className="ml-auto text-xs text-muted-foreground">UTC</span>
                  </DropdownMenuItem>
                )}
                {!hasJson && !parsesJson && !jsonInfo && (
                  <DropdownMenuItem
                    className={cn(detected.includes("json") && suggest)}
                    onClick={() => addJsonKeyDerivedFields(fieldKey)}
                  >
                    <BracketsCurlyIcon />
                    Extract JSON keys
                    {detected.includes("json") && detectedTag}
                  </DropdownMenuItem>
                )}
                {!hasKeyValue && (
                  <DropdownMenuItem
                    className={cn(detected.includes("key-value") && suggest)}
                    onClick={() => addKeyValueKeyDerivedFields(fieldKey)}
                  >
                    <BracketsCurlyIcon />
                    Extract key=value pairs
                    {detected.includes("key-value") && detectedTag}
                  </DropdownMenuItem>
                )}
                {!hasUrl && (
                  <DropdownMenuItem className={cn(detected.includes("url") && suggest)} onClick={() => addUrlDerivedFields(fieldKey)}>
                    <LinkIcon />
                    Parse URL
                    {detected.includes("url") && detectedTag}
                  </DropdownMenuItem>
                )}
                {!hasUnescape && (
                  <DropdownMenuItem
                    className={cn(detected.includes("stringified-escapes") && suggest)}
                    onClick={() => addUnescapeDerivedField(fieldKey)}
                  >
                    <BackspaceIcon />
                    Strip escape characters
                    {detected.includes("stringified-escapes") && detectedTag}
                  </DropdownMenuItem>
                )}
                {!hasBase64 && (
                  <DropdownMenuItem
                    className={cn(detected.includes("base64") && suggest)}
                    onClick={() => addBase64DerivedField(fieldKey)}
                  >
                    <BinaryIcon />
                    Decode base64
                    {detected.includes("base64") && detectedTag}
                  </DropdownMenuItem>
                )}
                {userAgentParts < 4 && (
                  <DropdownMenuItem
                    className={cn(detected.includes("user-agent") && suggest)}
                    onClick={() => addUserAgentDerivedFields(fieldKey)}
                  >
                    <BrowserIcon />
                    Parse user agent
                    {detected.includes("user-agent") && detectedTag}
                  </DropdownMenuItem>
                )}
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {derivedSpec && (
        <span className="truncate text-[0.6875rem] font-normal text-muted-foreground">
          from {labelOf(derivedSpec.sourceFieldKey)} · {DERIVED_KIND_LABELS[derivedSpec.kind]}
        </span>
      )}
      {jsonInfo && (
        <span className="truncate text-[0.6875rem] font-normal text-muted-foreground">
          from {labelOf(jsonInfo.sourceKey)} · {jsonInfo.text ? "text around the JSON" : jsonInfo.arrayKey ? "JSON array" : "JSON"}
        </span>
      )}

      {(hasDate || derivedSpec?.kind === "date") && (
        <TimezoneDialog
          open={timezoneOpen}
          onOpenChange={setTimezoneOpen}
          sourceFieldKey={derivedSpec ? derivedSpec.sourceFieldKey : fieldKey}
          sourceLabel={derivedSpec ? labelOf(derivedSpec.sourceFieldKey) : label}
        />
      )}
    </div>
  );
}
