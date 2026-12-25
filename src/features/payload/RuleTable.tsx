// The table-grouped body without its groups: one row per rule and model (model pattern, action,
// number of fields, remove).
import { icons } from "../../components/icons.ts";
import { providerIcon } from "../../components/ProviderIcon.tsx";
import { rowStyles } from "../../components/rowStyles.ts";
import { label } from "../../lib/credentials.ts";
import { useEffect, useRef, type KeyboardEvent } from "react";
import { useAppShellMobile } from "@astryxdesign/core/AppShell";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
} from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { fieldCount, NO_MODEL, UNREADABLE, type RuleRow } from "./rules.ts";

export const patternName = (name: string) => {
  if (name === NO_MODEL) return t("payload.group.noModels");
  if (name === UNREADABLE) return t("payload.row.unreadable");
  return name;
};

export const fieldsOf = (row: RuleRow) => fieldCount(row.rule ? row.rule.params : row.entry);

/** Activates on Enter or Space when the row itself has focus (table-filter). */
const onActivate = (run: () => void) => (event: KeyboardEvent<HTMLTableRowElement>) => {
  if (event.target !== event.currentTarget) return;
  if (event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  run();
};

/** Takes focus when `focused` turns true: the row that moved up into a removed rule's place. */
function RemoveButton({ focused, onRemove }: { focused: boolean; onRemove: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focused) ref.current?.focus();
  }, [focused]);
  return (
    <IconButton
      ref={ref}
      label={t("payload.row.remove")}
      tooltip={t("payload.row.remove")}
      variant={roles.rowAction.variant}
      size={roles.rowAction.size}
      icon={<Icon icon={icons.delete} size="sm" />}
      onClick={onRemove}
    />
  );
}

function Pattern({ row, isMobile }: { row: RuleRow; isMobile: boolean }) {
  return (
    <VStack gap={1}>
      <HStack gap={2} vAlign="center" wrap="wrap">
        <Text type={roles.textType.identifier}>{patternName(row.name)}</Text>
        {row.model?.protocol && (
          <Token
            label={label(row.model.protocol)}
            icon={<Icon icon={providerIcon(row.model.protocol)} size="xsm" />}
            size="sm"
          />
        )}
      </HStack>
      {isMobile && (
        <Text type={roles.textType.supporting} color="secondary">
          {t("payload.row.summary", { kind: row.kind, count: fieldsOf(row) })}
        </Text>
      )}
    </VStack>
  );
}

type RowProps = {
  row: RuleRow;
  isMobile: boolean;
  isOpen: boolean;
  focused: boolean;
  onOpen: () => void;
  onRemove: () => void;
};

function RuleRowView({ row, isMobile, isOpen, focused, onOpen, onRemove }: RowProps) {
  return (
    <TableRow
      tabIndex={0}
      aria-current={isOpen ? true : undefined}
      xstyle={[rowStyles.clickableRow, isOpen && rowStyles.activeRow]}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest("button, a")) return;
        onOpen();
      }}
      onKeyDown={onActivate(onOpen)}
    >
      <TableCell>
        <Pattern row={row} isMobile={isMobile} />
      </TableCell>
      {!isMobile && (
        <TableCell>
          <Text type={roles.textType.identifier}>{row.kind}</Text>
        </TableCell>
      )}
      {!isMobile && (
        <TableCell>
          <HStack hAlign="end">
            <Text hasTabularNumbers>{fieldsOf(row)}</Text>
          </HStack>
        </TableCell>
      )}
      <TableCell>
        <HStack hAlign="end">
          <RemoveButton focused={focused} onRemove={onRemove} />
        </HStack>
      </TableCell>
    </TableRow>
  );
}

type Column = { key: string; header: string; isEnd?: boolean };

const columnsFor = (isMobile: boolean): Column[] => [
  { key: "pattern", header: t("payload.col.pattern") },
  ...(isMobile
    ? []
    : [
        { key: "kind", header: t("payload.col.kind") },
        { key: "fields", header: t("payload.col.fields"), isEnd: true },
      ]),
  { key: "actions", header: t("payload.col.actions"), isEnd: true },
];

/** The column headings; the body is hand-built rows, so the Table draws none itself. */
function Header({ columns }: { columns: Column[] }) {
  return (
    <TableHeader>
      <TableRow isHeaderRow>
        {columns.map((column) => (
          <TableHeaderCell key={column.key} scope="col">
            {column.isEnd ? <HStack hAlign="end">{column.header}</HStack> : column.header}
          </TableHeaderCell>
        ))}
      </TableRow>
    </TableHeader>
  );
}

function SkeletonRows({ span }: { span: number }) {
  return ["a", "b", "c", "d"].map((id) => (
    <TableRow key={id} aria-hidden>
      <TableCell colSpan={span}>
        <Skeleton width={layout.valueSkeleton.width} height={layout.valueSkeleton.height} />
      </TableCell>
    </TableRow>
  ));
}

export function RuleTable({
  rows,
  openKey,
  focus,
  onOpen,
  onRemove,
}: {
  /** Undefined while the config loads. */
  rows: RuleRow[] | undefined;
  openKey: string | undefined;
  /** `<kind>:<index>` of the Remove button that should hold focus, if any. */
  focus: string | null;
  onOpen: (row: RuleRow) => void;
  onRemove: (row: RuleRow) => void;
}) {
  const isMobile = useAppShellMobile().isMobile;
  const columns = columnsFor(isMobile);
  return (
    <Table density={roles.table.density} dividers="rows" hasHover={!!rows}>
      <Header columns={columns} />
      <TableBody>
        {rows ? (
          rows.map((row) => (
            <RuleRowView
              key={row.id}
              row={row}
              isMobile={isMobile}
              isOpen={row.key === openKey}
              focused={row.key === focus}
              onOpen={() => onOpen(row)}
              onRemove={() => onRemove(row)}
            />
          ))
        ) : (
          <SkeletonRows span={columns.length} />
        )}
      </TableBody>
    </Table>
  );
}
