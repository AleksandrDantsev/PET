
import type { SalesDocument } from "@/utils/parse/sales/parseSalesExcel";
import type { DataObject } from "@/types/TableSheetData";

import { ih } from "@/helpers/interchangeableFilters";
import { check } from "@/helpers/checkInterchangeablePositions";
import { CONST_TITLES } from "@/configs/CONFIG_CONST";

// =====================================================
// НОРМАЛИЗАЦИЯ
// =====================================================

const normalize = (value: string): string =>
    value.trim().replace(/\s+/g, " ").toLowerCase();


// =====================================================
// ИСКЛЮЧЕНИЯ ИЗ АНАЛИТИКИ
// =====================================================

const EXCLUDED_COUNTERPARTIES = new Set([
    "!ИНВЕНТАРИЗАЦИЯ",
].map(normalize));

// Исключение по вхождению части текста
const EXCLUDED_COUNTERPARTY_PARTS = [
    "Частное лицо"
].map(normalize);

const filterDocuments = (
    documents: SalesDocument[],
): SalesDocument[] =>
    documents.filter(document => {
        const counterparty = normalize(document.counterparty);

        // Проверка точного совпадения
        if (EXCLUDED_COUNTERPARTIES.has(counterparty)) {
            return false;
        }

        // Проверка вхождения части текста
        if (
            EXCLUDED_COUNTERPARTY_PARTS.some(part =>
                counterparty.includes(part),
            )
        ) {
            return false;
        }

        return true;
    });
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

export interface ItemClientStat {
    counterparty: string;
    totalQuantity: number;
    totalAmount: number;
    documentsCount: number;
    lastSaleDate: string;
    averageIntervalDays: number | null;
}

export interface ItemPriceStat {
    averagePrice: number;
    minPrice: number;
    maxPrice: number;
}

export interface ItemPeriodComparison {
    currentQuantity: number;
    previousQuantity: number;
    quantityChangePercent: number | null;
    currentAmount: number;
    previousAmount: number;
    amountChangePercent: number | null;
}

export interface ItemClientActivity {
    counterparty: string;
    lastSaleDate: string;
    daysSinceLastSale: number;
    averageIntervalDays: number | null;
    totalQuantity: number;
    totalAmount: number;
    documentsCount: number;
}


// =====================================================
// ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
// =====================================================

const getDocumentKey = (sale: ItemSalesRecord): string =>
    [
        sale.date,
        sale.document.trim(),
        normalize(sale.counterparty),
    ].join("|");

const getUniqueDocumentCount = (
    history: ItemSalesRecord[],
): number =>
    new Set(history.map(getDocumentKey)).size;

const getDaysBetween = (
    firstDate: string,
    secondDate: string,
): number => {
    const first = Date.parse(`${firstDate}T00:00:00Z`);
    const second = Date.parse(`${secondDate}T00:00:00Z`);

    if (!Number.isFinite(first) || !Number.isFinite(second)) {
        return 0;
    }

    return Math.round(Math.abs(second - first) / 86_400_000);
};

const getAverageInterval = (
    dates: string[],
): number | null => {
    const uniqueDates = Array.from(new Set(dates))
        .sort((a, b) => a.localeCompare(b));

    if (uniqueDates.length < 2) return null;

    let totalDays = 0;

    for (let i = 1; i < uniqueDates.length; i++) {
        totalDays += getDaysBetween(
            uniqueDates[i - 1],
            uniqueDates[i],
        );
    }

    return totalDays / (uniqueDates.length - 1);
};

const filterHistoryByPeriod = (
    history: ItemSalesRecord[],
    startDate?: string,
    endDate?: string,
): ItemSalesRecord[] =>
    history.filter(sale => {
        if (startDate && sale.date < startDate) return false;
        if (endDate && sale.date > endDate) return false;
        return true;
    });

const getPercentageChange = (
    current: number,
    previous: number,
): number | null => {
    if (previous === 0) return null;
    return ((current - previous) / previous) * 100;
};

// =====================================================
// 1. УНИКАЛЬНЫЕ ТОВАРЫ КАЖДОГО КЛИЕНТА
// =====================================================

export const getUniqueItemsByClient = (
    documents: SalesDocument[],
): ClientSalesStat[] => {
    const clients = new Map<string, ClientSalesStat>();
    documents = filterDocuments(documents);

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
                entry => normalize(entry.name) === itemKey,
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
        .map(client => ({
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

    const { type, standard, grams, color } = description;
    if (!type) return false;

    const demandType = getDemandValue(demand, "TYPE_OF_PRODUCT");

    if (demandType && !check.checkType(demandType, type)) {
        return false;
    }

    const demandStandard = getDemandValue(demand, "STANDARD");

    if (
        demandStandard &&
        !check.checkStandart(demandStandard, standard)
    ) {
        return false;
    }

    const weightFrom = getDemandValue(demand, "WEIGHT_FROM");
    const weightTo = getDemandValue(demand, "WEIGHT_TO");

    if (weightFrom || weightTo) {
        if (grams === null) return false;

        const min = weightFrom ? ih.toNumGr(weightFrom) : -Infinity;
        const max = weightTo ? ih.toNumGr(weightTo) : Infinity;

        if (
            (weightFrom && !Number.isFinite(min)) ||
            (weightTo && !Number.isFinite(max))
        ) {
            return false;
        }

        if (grams < min || grams > max) return false;
    }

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

export const getItemsMatchingDemand = (
    items: ClientItemStat[],
    demand: DataObject,
): ClientItemStat[] =>
    items.filter(item => matchesDemand(item.name, demand));

// =====================================================
// 2. ИСТОРИЯ ПРОДАЖ КОНКРЕТНОГО ТОВАРА
// =====================================================

export const getItemSalesHistory = (
    documents: SalesDocument[],
    itemName: string,
): ItemSalesRecord[] => {
    const target = normalize(itemName);
    const history: ItemSalesRecord[] = [];
    documents = filterDocuments(documents);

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
// 3. ИСТОРИЯ ПРОДАЖ ПО ДАТАМ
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
        day.sales.push(sale);
    }

    return Array.from(grouped.values())
        .sort((a, b) => a.date.localeCompare(b.date))
        .map(day => ({
            ...day,
            documentsCount: getUniqueDocumentCount(day.sales),
        }));
};

// =====================================================
// 4. ПОЛНАЯ СТАТИСТИКА ТОВАРА
// =====================================================

export const getItemSalesStat = (
    documents: SalesDocument[],
    itemName: string,
): ItemSalesStat | null => {
    const history = getItemSalesHistory(documents, itemName);

    if (!history.length) return null;

    const counterparties = new Set(
        history.map(sale => normalize(sale.counterparty)),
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
        documentsCount: getUniqueDocumentCount(history),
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
    documents = filterDocuments(documents);

    return documents.flatMap(document => {
        if (normalize(document.counterparty) !== clientKey) {
            return [];
        }

        return document.items
            .filter(item => normalize(item.name) === itemKey)
            .map(item => ({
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
    documents = filterDocuments(documents);

    for (const document of documents) {
        for (const item of document.items) {
            const key = normalize(item.name);
            if (!items.has(key)) items.set(key, item.name);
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
    documents = filterDocuments(documents);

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
// 8. ПЕРИОД ПРОДАЖ
// =====================================================

export const getSalesPeriod = (
    documents: SalesDocument[],
): SalesPeriod => {
    if (!documents.length) {
        return { firstDate: null, lastDate: null, daysCount: 0 };
    }
    documents = filterDocuments(documents);

    const dates = documents
        .map(document => document.date)
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b));

    if (!dates.length) {
        return { firstDate: null, lastDate: null, daysCount: 0 };
    }

    const firstDate = dates[0];
    const lastDate = dates[dates.length - 1];

    return {
        firstDate,
        lastDate,
        daysCount: getDaysBetween(firstDate, lastDate) + 1,
    };
};

// =====================================================
// 9. СТАТИСТИКА ПОКУПАТЕЛЕЙ ТОВАРА
// =====================================================

export const getItemClientsStat = (
    documents: SalesDocument[],
    itemName: string,
    startDate?: string,
    endDate?: string,
): ItemClientStat[] => {
    const history = filterHistoryByPeriod(
        getItemSalesHistory(documents, itemName),
        startDate,
        endDate,
    );

    const clients = new Map<string, ItemSalesRecord[]>();

    for (const sale of history) {
        const key = normalize(sale.counterparty);

        if (!clients.has(key)) clients.set(key, []);
        clients.get(key)!.push(sale);
    }

    return Array.from(clients.values())
        .map(sales => ({
            counterparty: sales[0].counterparty,
            totalQuantity: sales.reduce(
                (sum, sale) => sum + sale.quantity,
                0,
            ),
            totalAmount: sales.reduce(
                (sum, sale) => sum + sale.amount,
                0,
            ),
            documentsCount: getUniqueDocumentCount(sales),
            lastSaleDate: sales.reduce(
                (latest, sale) =>
                    sale.date > latest ? sale.date : latest,
                sales[0].date,
            ),
            averageIntervalDays: getAverageInterval(
                sales.map(sale => sale.date),
            ),
        }))
        .sort((a, b) => b.totalAmount - a.totalAmount);
};

// =====================================================
// 10. СТАТИСТИКА ЦЕНЫ ТОВАРА
// =====================================================

export const getItemPriceStat = (
    documents: SalesDocument[],
    itemName: string,
    startDate?: string,
    endDate?: string,
): ItemPriceStat | null => {
    const history = filterHistoryByPeriod(
        getItemSalesHistory(documents, itemName),
        startDate,
        endDate,
    ).filter(sale => sale.quantity > 0);

    if (!history.length) return null;

    const totalAmount = history.reduce(
        (sum, sale) => sum + sale.amount,
        0,
    );

    const totalQuantity = history.reduce(
        (sum, sale) => sum + sale.quantity,
        0,
    );

    const prices = history.map(
        sale => sale.amount / sale.quantity,
    );

    return {
        averagePrice: totalQuantity > 0
            ? totalAmount / totalQuantity
            : 0,
        minPrice: Math.min(...prices),
        maxPrice: Math.max(...prices),
    };
};

// =====================================================
// 11. СРАВНЕНИЕ ДВУХ ПЕРИОДОВ
// =====================================================

export const getItemPeriodComparison = (
    documents: SalesDocument[],
    itemName: string,
    currentStartDate: string,
    currentEndDate: string,
    previousStartDate: string,
    previousEndDate: string,
): ItemPeriodComparison => {
    const history = getItemSalesHistory(documents, itemName);

    const current = filterHistoryByPeriod(
        history,
        currentStartDate,
        currentEndDate,
    );

    const previous = filterHistoryByPeriod(
        history,
        previousStartDate,
        previousEndDate,
    );

    const currentQuantity = current.reduce(
        (sum, sale) => sum + sale.quantity,
        0,
    );

    const previousQuantity = previous.reduce(
        (sum, sale) => sum + sale.quantity,
        0,
    );

    const currentAmount = current.reduce(
        (sum, sale) => sum + sale.amount,
        0,
    );

    const previousAmount = previous.reduce(
        (sum, sale) => sum + sale.amount,
        0,
    );

    return {
        currentQuantity,
        previousQuantity,
        quantityChangePercent: getPercentageChange(
            currentQuantity,
            previousQuantity,
        ),
        currentAmount,
        previousAmount,
        amountChangePercent: getPercentageChange(
            currentAmount,
            previousAmount,
        ),
    };
};

// =====================================================
// 12. АКТИВНОСТЬ ПОКУПАТЕЛЕЙ
// =====================================================

export const getItemClientsActivity = (
    documents: SalesDocument[],
    itemName: string,
    referenceDate: string,
): ItemClientActivity[] => {
    return getItemClientsStat(documents, itemName)
        .map(client => ({
            counterparty: client.counterparty,
            lastSaleDate: client.lastSaleDate,
            daysSinceLastSale: getDaysBetween(
                client.lastSaleDate,
                referenceDate,
            ),
            averageIntervalDays: client.averageIntervalDays,
            totalQuantity: client.totalQuantity,
            totalAmount: client.totalAmount,
            documentsCount: client.documentsCount,
        }))
        .sort((a, b) =>
            b.daysSinceLastSale - a.daysSinceLastSale,
        );
};