
import type {
    SalesDocument,
} from "./parseSalesExcel";

import type {
    DataObject,
} from "@/types/TableSheetData";

import { ih } from "@/helpers/interchangeableFilters";
import { check } from "@/helpers/checkInterchangeablePositions";
import { CONST_TITLES } from "@/configs/CONFIG_CONST";

// =====================================================
// НОРМАЛИЗАЦИЯ
// =====================================================

const normalize = (value: string): string => {
    return value
        .trim()
        .replace(/\s+/g, " ")
        .toLowerCase();
};

// =====================================================
// ТИПЫ РЕЗУЛЬТАТОВ
// =====================================================

export interface ClientItemStat {
    name: string;
    totalQuantity: number;
    totalAmount: number;
    documentsCount: number;
}

export interface ClientSalesStat {
    counterparty: string;
    totalAmount: number;
    totalQuantity: number;
    documentsCount: number;
    itemsCount: number;
    items: ClientItemStat[];
}

export interface ItemSalesRecord {
    date: string;
    document: string;
    counterparty: string;
    warehouse: string;
    amount: number;
    quantity: number;
}

export interface ItemDailyStat {
    date: string;
    totalAmount: number;
    totalQuantity: number;
    documentsCount: number;
    sales: ItemSalesRecord[];
}

export interface ItemSalesStat {
    name: string;
    totalAmount: number;
    totalQuantity: number;
    documentsCount: number;
    counterpartiesCount: number;
    history: ItemSalesRecord[];
}

export interface SalesSummary {
    documentsCount: number;
    counterpartiesCount: number;
    itemsCount: number;
    totalAmount: number;
    totalQuantity: number;
}

export interface SalesPeriod {
    firstDate: string | null;
    lastDate: string | null;
    daysCount: number;
}

// =====================================================
// 1. УНИКАЛЬНЫЕ ТОВАРЫ КАЖДОГО КЛИЕНТА
// =====================================================

export const getUniqueItemsByClient = (
    documents: SalesDocument[],
): ClientSalesStat[] => {
    const clients = new Map<string, ClientSalesStat>();

    for (const document of documents) {
        const clientKey = normalize(document.counterparty);

        if (!clients.has(clientKey)) {
            clients.set(clientKey, {
                counterparty: document.counterparty,
                totalAmount: 0,
                totalQuantity: 0,
                documentsCount: 0,
                itemsCount: 0,
                items: [],
            });
        }

        const client = clients.get(clientKey)!;

        client.totalAmount += document.totalAmount;
        client.totalQuantity += document.totalQuantity;
        client.documentsCount++;

        for (const item of document.items) {
            const itemKey = normalize(item.name);

            let itemStat = client.items.find(
                (entry) => normalize(entry.name) === itemKey,
            );

            if (!itemStat) {
                itemStat = {
                    name: item.name,
                    totalQuantity: 0,
                    totalAmount: 0,
                    documentsCount: 0,
                };

                client.items.push(itemStat);
            }

            itemStat.totalQuantity += item.quantity;
            itemStat.totalAmount += item.amount;
            itemStat.documentsCount++;
        }
    }

    return Array.from(clients.values())
        .map((client) => ({
            ...client,
            itemsCount: client.items.length,
            items: client.items.sort(
                (a, b) => b.totalAmount - a.totalAmount,
            ),
        }))
        .sort((a, b) => b.totalAmount - a.totalAmount);
};

// =====================================================
// 1.1. ФИЛЬТРАЦИЯ ТОВАРОВ ПО ПОТРЕБНОСТИ
// =====================================================

const getDemandValue = (
    demand: DataObject,
    constant: string,
): string => {
    const title = CONST_TITLES[constant];

    if (!title) return "";

    return String(demand[title] ?? "").trim();
};

const matchesDemand = (
    itemName: string,
    demand: DataObject,
): boolean => {
    const description = ih.getDescriptionProduct(itemName);

    if (!description) return false;

    const {
        type,
        standard,
        grams,
        color,
    } = description;

    if (!type) return false;

    // Тип продукции
    const demandType = getDemandValue(
        demand,
        "TYPE_OF_PRODUCT",
    );

    if (
        demandType &&
        !check.checkType(demandType, type)
    ) {
        return false;
    }

    // Стандарт
    const demandStandard = getDemandValue(
        demand,
        "STANDARD",
    );

    if (
        demandStandard &&
        !check.checkStandart(demandStandard, standard)
    ) {
        return false;
    }

    // Граммовка
    const weightFrom = getDemandValue(
        demand,
        "WEIGHT_FROM",
    );

    const weightTo = getDemandValue(
        demand,
        "WEIGHT_TO",
    );

    if (weightFrom || weightTo) {
        if (grams === null) return false;

        const min = weightFrom
            ? ih.toNumGr(weightFrom)
            : -Infinity;

        const max = weightTo
            ? ih.toNumGr(weightTo)
            : Infinity;

        if (
            (weightFrom && !Number.isFinite(min)) ||
            (weightTo && !Number.isFinite(max))
        ) {
            return false;
        }

        if (grams < min || grams > max) {
            return false;
        }
    }

    // Цвета
    const demandColors = [
        getDemandValue(demand, "PRIMARY_COLOR"),
        getDemandValue(demand, "INTERCHANGEABLE_COLORS"),
        getDemandValue(demand, "POSSIBLE_COLORS"),
    ].filter(Boolean);

    if (
        demandColors.length &&
        !check.checkIncludeColors(color, demandColors)
    ) {
        return false;
    }

    return true;
};

/**
 * Возвращает товары клиента, соответствующие
 * параметрам конкретной потребности.
 */
export const getItemsMatchingDemand = (
    items: ClientItemStat[],
    demand: DataObject,
): ClientItemStat[] => {
    return items.filter(item =>
        matchesDemand(item.name, demand),
    );
};

// =====================================================
// 2. ИСТОРИЯ ПРОДАЖ КОНКРЕТНОГО ТОВАРА
// =====================================================

export const getItemSalesHistory = (
    documents: SalesDocument[],
    itemName: string,
): ItemSalesRecord[] => {
    const target = normalize(itemName);

    const history: ItemSalesRecord[] = [];

    for (const document of documents) {
        for (const item of document.items) {
            if (normalize(item.name) !== target) continue;

            history.push({
                date: document.date,
                document: document.document,
                counterparty: document.counterparty,
                warehouse: document.warehouse,
                amount: item.amount,
                quantity: item.quantity,
            });
        }
    }

    return history.sort((a, b) =>
        a.date.localeCompare(b.date),
    );
};

// =====================================================
// 3. ИСТОРИЯ ПРОДАЖ ТОВАРА ПО ДАТАМ
// =====================================================

export const getItemSalesByDate = (
    documents: SalesDocument[],
    itemName: string,
): ItemDailyStat[] => {
    const history = getItemSalesHistory(documents, itemName);

    const grouped = new Map<string, ItemDailyStat>();

    for (const sale of history) {
        if (!grouped.has(sale.date)) {
            grouped.set(sale.date, {
                date: sale.date,
                totalAmount: 0,
                totalQuantity: 0,
                documentsCount: 0,
                sales: [],
            });
        }

        const day = grouped.get(sale.date)!;

        day.totalAmount += sale.amount;
        day.totalQuantity += sale.quantity;
        day.documentsCount++;
        day.sales.push(sale);
    }

    return Array.from(grouped.values())
        .sort((a, b) => a.date.localeCompare(b.date));
};

// =====================================================
// 4. ПОЛНАЯ СТАТИСТИКА ПО КОНКРЕТНОМУ ТОВАРУ
// =====================================================

export const getItemSalesStat = (
    documents: SalesDocument[],
    itemName: string,
): ItemSalesStat | null => {
    const history = getItemSalesHistory(documents, itemName);

    if (!history.length) return null;

    const counterparties = new Set(
        history.map((sale) => normalize(sale.counterparty)),
    );

    return {
        name: itemName,
        totalAmount: history.reduce(
            (sum, sale) => sum + sale.amount,
            0,
        ),
        totalQuantity: history.reduce(
            (sum, sale) => sum + sale.quantity,
            0,
        ),
        documentsCount: history.length,
        counterpartiesCount: counterparties.size,
        history,
    };
};

// =====================================================
// 5. ПРОДАЖИ ТОВАРА КОНКРЕТНОМУ КЛИЕНТУ
// =====================================================

export const getClientItemSales = (
    documents: SalesDocument[],
    counterparty: string,
    itemName: string,
): ItemSalesRecord[] => {
    const clientKey = normalize(counterparty);
    const itemKey = normalize(itemName);

    return documents.flatMap((document) => {
        if (normalize(document.counterparty) !== clientKey) {
            return [];
        }

        return document.items
            .filter((item) => normalize(item.name) === itemKey)
            .map((item) => ({
                date: document.date,
                document: document.document,
                counterparty: document.counterparty,
                warehouse: document.warehouse,
                amount: item.amount,
                quantity: item.quantity,
            }));
    }).sort((a, b) => a.date.localeCompare(b.date));
};

// =====================================================
// 6. ВСЕ УНИКАЛЬНЫЕ ТОВАРЫ
// =====================================================

export const getUniqueItems = (
    documents: SalesDocument[],
): string[] => {
    const items = new Map<string, string>();

    for (const document of documents) {
        for (const item of document.items) {
            const key = normalize(item.name);

            if (!items.has(key)) {
                items.set(key, item.name);
            }
        }
    }

    return Array.from(items.values()).sort(
        (a, b) => a.localeCompare(b, "ru"),
    );
};

// =====================================================
// 7. ОБЩАЯ СТАТИСТИКА ПРОДАЖ
// =====================================================

export const getSalesSummary = (
    documents: SalesDocument[],
): SalesSummary => {
    const counterparties = new Set<string>();
    const items = new Set<string>();

    let totalAmount = 0;
    let totalQuantity = 0;

    for (const document of documents) {
        counterparties.add(normalize(document.counterparty));

        totalAmount += document.totalAmount;
        totalQuantity += document.totalQuantity;

        for (const item of document.items) {
            items.add(normalize(item.name));
        }
    }

    return {
        documentsCount: documents.length,
        counterpartiesCount: counterparties.size,
        itemsCount: items.size,
        totalAmount,
        totalQuantity,
    };
};

// =====================================================
// 8. ПЕРИОД ПРОДАЖ В ФАЙЛЕ
// =====================================================

export const getSalesPeriod = (
    documents: SalesDocument[],
): SalesPeriod => {
    if (!documents.length) {
        return {
            firstDate: null,
            lastDate: null,
            daysCount: 0,
        };
    }

    let firstDate: string | null = null;
    let lastDate: string | null = null;

    for (const document of documents) {
        const date = document.date;

        if (!date) continue;

        if (firstDate === null || date < firstDate) {
            firstDate = date;
        }

        if (lastDate === null || date > lastDate) {
            lastDate = date;
        }
    }

    if (!firstDate || !lastDate) {
        return {
            firstDate: null,
            lastDate: null,
            daysCount: 0,
        };
    }

    const firstTimestamp = Date.parse(`${firstDate}T00:00:00Z`);
    const lastTimestamp = Date.parse(`${lastDate}T00:00:00Z`);

    const daysCount = Math.floor(
        (lastTimestamp - firstTimestamp) / 86_400_000,
    ) + 1;

    return {
        firstDate,
        lastDate,
        daysCount,
    };
};
