
import * as XLSX from "xlsx";

export interface SalesItem {
    name: string;
    amount: number;
    quantity: number;
}

export interface SalesDocument {
    date: string;
    document: string;
    counterparty: string;
    warehouse: string;
    totalAmount: number;
    totalQuantity: number;
    items: SalesItem[];
}

type ExcelRow = unknown[];

const isDateValue = (value: unknown): boolean => {
    return (
        value instanceof Date ||
        typeof value === "number" ||
        (typeof value === "string" &&
            /^\d{2}\.\d{2}\.\d{4}$/.test(value.trim()))
    );
};

const parseDate = (value: unknown): string => {
    let date: Date;

    if (value instanceof Date) {
        date = value;
    } else if (typeof value === "number") {
        const parsed = XLSX.SSF.parse_date_code(value);

        if (!parsed) {
            throw new Error(`Некорректная дата: ${value}`);
        }

        return [
            parsed.y,
            String(parsed.m).padStart(2, "0"),
            String(parsed.d).padStart(2, "0"),
        ].join("-");
    } else if (typeof value === "string") {
        const match = value.trim().match(/^(\d{2})\.(\d{2})\.(\d{4})$/);

        if (!match) {
            throw new Error(`Некорректная дата: ${value}`);
        }

        return `${match[3]}-${match[2]}-${match[1]}`;
    } else {
        throw new Error(`Неизвестный формат даты: ${value}`);
    }

    if (Number.isNaN(date.getTime())) {
        throw new Error(`Некорректная дата: ${value}`);
    }

    return [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0"),
    ].join("-");
};

const parseNumber = (value: unknown): number => {
    if (typeof value === "number") {
        return value;
    }

    if (typeof value === "string") {
        const normalized = value
            .trim()
            .replace(/\s/g, "")
            .replace(",", ".");

        const result = Number(normalized);

        if (Number.isFinite(result)) {
            return result;
        }
    }

    if (value === null || value === undefined || value === "") {
        return 0;
    }

    throw new Error(`Не удалось преобразовать число: ${value}`);
};

const getCell = (row: ExcelRow, index: number): unknown => {
    return row[index] ?? null;
};

const isEmptyRow = (row: ExcelRow): boolean => {
    return row.every(
        (cell) => cell === null || cell === undefined || cell === "",
    );
};

export const parseSalesExcel = async (
    file: File,
): Promise<SalesDocument[]> => {
    const buffer = await file.arrayBuffer();

    const workbook = XLSX.read(buffer, {
        type: "array",
        cellDates: true,
    });

    const sheetName = workbook.SheetNames[0];

    if (!sheetName) {
        throw new Error("В Excel-файле отсутствуют листы");
    }

    const worksheet = workbook.Sheets[sheetName];

    const rows = XLSX.utils.sheet_to_json<ExcelRow>(worksheet, {
        header: 1,
        raw: true,
        defval: null,
        blankrows: true,
    });

    const documents: SalesDocument[] = [];

    let rowIndex = 0;

    while (rowIndex < rows.length) {
        const row = rows[rowIndex];

        // Ищем начало документа по дате в первом столбце.
        if (!isDateValue(getCell(row, 0))) {
            rowIndex++;
            continue;
        }

        const documentRow = row;

        const date = parseDate(getCell(documentRow, 0));
        const document = String(getCell(documentRow, 1) ?? "").trim();
        const counterparty = String(getCell(documentRow, 2) ?? "").trim();

        const totalAmount = parseNumber(getCell(documentRow, 3));
        const totalQuantity = parseNumber(getCell(documentRow, 4));

        if (!document) {
            throw new Error(
                `Не найден номер документа в строке ${rowIndex + 1}`,
            );
        }

        // Следующая строка должна содержать склад.
        const warehouseRow = rows[rowIndex + 1];

        if (!warehouseRow) {
            throw new Error(
                `Не найдена строка склада для документа: ${document}`,
            );
        }

        const warehouseName = String(
            getCell(warehouseRow, 1) ?? "",
        ).trim();

        const warehouseDuplicate = String(
            getCell(warehouseRow, 2) ?? "",
        ).trim();

        if (!warehouseName || warehouseName !== warehouseDuplicate) {
            throw new Error(
                `Не удалось определить склад для документа: ${document}`,
            );
        }

        const items: SalesItem[] = [];

        rowIndex += 2;

        // Собираем товары до пустой строки или следующего документа.
        while (rowIndex < rows.length) {
            const itemRow = rows[rowIndex];

            if (isEmptyRow(itemRow)) {
                break;
            }

            // Начался следующий документ.
            if (isDateValue(getCell(itemRow, 0))) {
                break;
            }

            const itemName = String(
                getCell(itemRow, 1) ?? "",
            ).trim();

            const counterpartyCell = getCell(itemRow, 2);

            // Товарная строка: название есть, контрагент пустой.
            if (itemName && counterpartyCell == null) {
                items.push({
                    name: itemName,
                    amount: parseNumber(getCell(itemRow, 3)),
                    quantity: parseNumber(getCell(itemRow, 4)),
                });

                rowIndex++;
                continue;
            }

            throw new Error(
                `Неизвестная структура строки ${rowIndex + 1}: ${itemName}`,
            );
        }

        documents.push({
            date,
            document,
            counterparty,
            warehouse: warehouseName,
            totalAmount,
            totalQuantity,
            items,
        });

        // Переходим к следующей строке после завершённого документа.
        rowIndex++;
    }

    return documents;
};
