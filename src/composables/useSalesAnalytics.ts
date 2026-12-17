import { computed, h, onMounted, ref } from "vue";
import { NTag, NTooltip } from "naive-ui";
import type { DataTableColumns } from "naive-ui";

import { syncSalesData } from "@/services/supabase/salesStorage";
import type { SalesDocument } from "@/utils/parse/sales/parseSalesExcel";

import {
    getUniqueItems,
    getItemSalesStat,
    getItemSalesByDate,
    getItemClientsStat,
    getItemPriceStat,
    getItemClientsActivity,
    getSalesPeriod,
} from "@/utils/parse/sales/salesAnalytics";

import type {
    ItemSalesRecord,
    ItemClientStat,
    ItemDailyStat,
    ItemClientActivity,
} from "@/utils/parse/sales/salesAnalytics";

import { cutOverflowedText } from "@/utils/normalize";


export function useSalesAnalytics() {
// =====================================================
// TYPES
// =====================================================

type AnalyticsMode = "product" | "client";

type ClientStatus =
    | "active"
    | "sleeping"
    | "lost"
    | "insufficient";

interface ClientItemRow {
    name: string;
    totalQuantity: number;
    totalAmount: number;
    documentsCount: number;
    averagePrice: number;
    minPrice: number;
    maxPrice: number;
    companyAveragePrice: number | null;
}

interface ClientHistoryRow {
    date: string;
    document: string;
    warehouse: string;
    totalQuantity: number;
    totalAmount: number;
}

interface ClientMonthStat {
    month: string;
    label: string;
    totalAmount: number;
    totalQuantity: number;
    documentsCount: number;
}

interface ClientComparison {
    currentAmount: number;
    previousAmount: number;
    currentQuantity: number;
    previousQuantity: number;
    currentDocuments: number;
    previousDocuments: number;
}

interface CoPurchaseRow {
    name: string;
    documentsCount: number;
    clientsCount: number;
    totalQuantity: number;
    totalAmount: number;
}

interface ClientOpportunityRow {
    counterparty: string;
    lastSaleDate: string;
    documentsCount: number;
    daysSinceLastSale: number;
    medianInterval: number | null;
    overdueDays: number;
    status: ClientStatus;
}

interface ClientCrossSellRow {
    name: string;
    documentsCount: number;
    clientsCount: number;
    totalQuantity: number;
    totalAmount: number;
}

// =====================================================
// STATE
// =====================================================

const documents = ref<SalesDocument[]>([]);

const analyticsMode = ref<AnalyticsMode>("product");

const selectedItem = ref<string | null>(null);
const selectedClient = ref<string | null>(null);

const dateFrom = ref<number | null>(null);
const dateTo = ref<number | null>(null);

const loading = ref(true);
const syncing = ref(false);

const error = ref<string | null>(null);
const dataSource = ref<"local" | "cloud" | null>(null);

// =====================================================
// NORMALIZATION AND DATE HELPERS
// =====================================================

const normalize = (value: string): string =>
    value.trim().replace(/\s+/g, " ").toLowerCase();

const EXCLUDED_COUNTERPARTIES = new Set([
    "!ИНВЕНТАРИЗАЦИЯ",
].map(normalize));

const EXCLUDED_COUNTERPARTY_PARTS = [
    "Частное лицо",
].map(normalize);

const isExcludedDocument = (document: SalesDocument): boolean => {
    const counterparty = normalize(document.counterparty);

    return (
        EXCLUDED_COUNTERPARTIES.has(counterparty) ||
        EXCLUDED_COUNTERPARTY_PARTS.some((part) =>
            counterparty.includes(part),
        )
    );
};

const getLocalDate = (): string => {
    const date = new Date();

    return [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0"),
    ].join("-");
};

const timestampToLocalDate = (timestamp: number): string => {
    const date = new Date(timestamp);

    return [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0"),
    ].join("-");
};

const formatDate = (value: string | null): string => {
    if (!value) return "—";

    const [year, month, day] = value.split("-");

    return year && month && day
        ? `${day}.${month}.${year}`
        : value;
};

const formatNumber = (value: number): string =>
    new Intl.NumberFormat("ru-RU", {
        maximumFractionDigits: 2,
    }).format(value);

const formatMoney = (value: number): string =>
    `${formatNumber(value)} ₽`;

const formatInterval = (value: number | null): string =>
    value === null ? "—" : `${formatNumber(value)} дн.`;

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

// Положительное значение означает, что вторая дата позже первой.
const getSignedDaysBetween = (
    firstDate: string,
    secondDate: string,
): number => {
    const first = Date.parse(`${firstDate}T00:00:00Z`);
    const second = Date.parse(`${secondDate}T00:00:00Z`);

    if (!Number.isFinite(first) || !Number.isFinite(second)) {
        return 0;
    }

    return Math.round((second - first) / 86_400_000);
};

const addDays = (date: string, days: number): string => {
    const value = new Date(`${date}T00:00:00Z`);
    value.setUTCDate(value.getUTCDate() + days);

    return value.toISOString().slice(0, 10);
};

const getMonthKey = (date: string): string =>
    date.slice(0, 7);

const formatMonth = (month: string): string => {
    const [year, value] = month.split("-");
    const date = new Date(Date.UTC(Number(year), Number(value) - 1, 1));

    return new Intl.DateTimeFormat("ru-RU", {
        month: "short",
        year: "2-digit",
        timeZone: "UTC",
    }).format(date).replace(".", "");
};

const getDocumentKey = (document: SalesDocument): string =>
    [
        document.date,
        document.document.trim(),
        normalize(document.counterparty),
    ].join("|");

const getUniqueDocuments = (
    source: SalesDocument[],
): SalesDocument[] => {
    const unique = new Map<string, SalesDocument>();

    for (const document of source) {
        unique.set(getDocumentKey(document), document);
    }

    return Array.from(unique.values());
};

const getMedian = (values: number[]): number | null => {
    if (!values.length) return null;

    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);

    return sorted.length % 2
        ? sorted[middle]
        : (sorted[middle - 1] + sorted[middle]) / 2;
};

const getPercentageChange = (
    current: number,
    previous: number,
): number | null => {
    if (previous === 0) return null;

    return ((current - previous) / previous) * 100;
};

const formatChange = (value: number | null): string => {
    if (value === null) return "Нет базы для сравнения";

    const sign = value > 0 ? "+" : "";

    return `${sign}${formatNumber(value)}%`;
};

const getChangeClass = (value: number | null): string => {
    if (value === null || value === 0) return "change-neutral";

    return value > 0 ? "change-positive" : "change-negative";
};

// =====================================================
// BASE DATA
// =====================================================

const analyticsDocuments = computed(() =>
    documents.value.filter((document) => !isExcludedDocument(document)),
);

const salesPeriod = computed(() =>
    getSalesPeriod(analyticsDocuments.value),
);

const salesPeriodLabel = computed(() => {
    const { firstDate, lastDate } = salesPeriod.value;

    if (!firstDate || !lastDate) {
        return "Период данных не определён";
    }

    return `${formatDate(firstDate)} — ${formatDate(lastDate)}`;
});

// =====================================================
// DOCUMENT SEARCH
// =====================================================

const selectedDocumentIndex = ref<string | null>(null);

const documentSearchOptions = computed(() =>
    analyticsDocuments.value.map((document, index) => ({
        label: [
            document.document,
            formatDate(document.date),
            document.counterparty,
        ].filter(Boolean).join(" · "),
        value: String(index),
    })),
);

const selectedSalesDocument = computed(() => {
    if (selectedDocumentIndex.value === null) return null;

    return analyticsDocuments.value[
        Number(selectedDocumentIndex.value)
    ] ?? null;
});

// =====================================================
// PERIOD FILTER
// =====================================================

const filteredDocuments = computed(() => {
    const startDate = dateFrom.value !== null
        ? timestampToLocalDate(dateFrom.value)
        : null;

    const endDate = dateTo.value !== null
        ? timestampToLocalDate(dateTo.value)
        : null;

    return analyticsDocuments.value.filter((document) => {
        if (startDate && document.date < startDate) return false;
        if (endDate && document.date > endDate) return false;

        return true;
    });
});

const resetPeriod = () => {
    dateFrom.value = null;
    dateTo.value = null;
};

// =====================================================
// SORTING
// =====================================================

const compareText = (a: string, b: string): number =>
    (a ?? "").localeCompare(b ?? "", "ru", {
        sensitivity: "base",
        numeric: true,
    });

// =====================================================
// SELECT OPTIONS
// =====================================================

const itemOptions = computed(() =>
    getUniqueItems(analyticsDocuments.value)
        .filter((item) => item.trim())
        .map((item) => ({
            label: item,
            value: item,
        })),
);

const clientOptions = computed(() => {
    const clients = new Map<string, string>();

    for (const document of analyticsDocuments.value) {
        const name = document.counterparty.trim();
        const key = normalize(name);

        if (name && !clients.has(key)) {
            clients.set(key, name);
        }
    }

    return Array.from(clients.values())
        .sort(compareText)
        .map((name) => ({
            label: name,
            value: name,
        }));
});

// =====================================================
// PRODUCT ANALYTICS
// =====================================================

const itemStat = computed(() => {
    if (!selectedItem.value) return null;

    return getItemSalesStat(
        filteredDocuments.value,
        selectedItem.value,
    );
});

const dailyStats = computed<ItemDailyStat[]>(() => {
    if (!selectedItem.value) return [];

    return getItemSalesByDate(
        filteredDocuments.value,
        selectedItem.value,
    );
});

const clientsStats = computed<ItemClientStat[]>(() => {
    if (!selectedItem.value) return [];

    return getItemClientsStat(
        filteredDocuments.value,
        selectedItem.value,
    );
});

const priceStats = computed(() => {
    if (!selectedItem.value) return null;

    return getItemPriceStat(
        filteredDocuments.value,
        selectedItem.value,
    );
});

// Активность покупателей товара рассчитывается по всей истории.
const clientsActivity = computed<ItemClientActivity[]>(() => {
    if (!selectedItem.value) return [];

    return getItemClientsActivity(
        analyticsDocuments.value,
        selectedItem.value,
        getLocalDate(),
    );
});

const averageDocumentQuantity = computed(() => {
    if (!itemStat.value?.documentsCount) return 0;

    return itemStat.value.totalQuantity / itemStat.value.documentsCount;
});

const averageDocumentAmount = computed(() => {
    if (!itemStat.value?.documentsCount) return 0;

    return itemStat.value.totalAmount / itemStat.value.documentsCount;
});

const repeatClientsCount = computed(() =>
    clientsStats.value.filter(
        (client) => client.documentsCount > 1,
    ).length,
);

const largestClient = computed(() => {
    if (!clientsStats.value.length) return null;

    return [...clientsStats.value].sort(
        (a, b) => b.totalAmount - a.totalAmount,
    )[0];
});

const largestClientShare = computed(() => {
    const totalAmount = itemStat.value?.totalAmount ?? 0;

    if (!totalAmount || !largestClient.value) return 0;

    return (largestClient.value.totalAmount / totalAmount) * 100;
});

const lastSaleDate = computed(() => {
    const history = itemStat.value?.history ?? [];

    if (!history.length) return null;

    return history.reduce(
        (latest, sale) => sale.date > latest ? sale.date : latest,
        history[0].date,
    );
});

const chartDailyStats = computed(() => dailyStats.value);

const maxDailyQuantity = computed(() =>
    Math.max(
        ...chartDailyStats.value.map((item) => item.totalQuantity),
        0,
    ),
);

const hasSales = computed(() =>
    Boolean(itemStat.value?.history.length),
);

// =====================================================
// CO-PURCHASE ANALYTICS
// =====================================================

// Другие товары, которые встречались в одной реализации
// с выбранной номенклатурой.
const coPurchaseStats = computed<CoPurchaseRow[]>(() => {
    if (!selectedItem.value) return [];

    const selectedKey = normalize(selectedItem.value);

    const grouped = new Map<string, {
        name: string;
        documentKeys: Set<string>;
        clients: Set<string>;
        totalQuantity: number;
        totalAmount: number;
    }>();

    for (const document of filteredDocuments.value) {
        const documentHasSelectedItem = document.items.some(
            (item) => normalize(item.name) === selectedKey,
        );

        if (!documentHasSelectedItem) continue;

        const documentKey = getDocumentKey(document);
        const clientKey = normalize(document.counterparty);

        // Сначала агрегируем позиции внутри документа,
        // чтобы не считать один документ несколько раз.
        const documentItems = new Map<string, {
            name: string;
            quantity: number;
            amount: number;
        }>();

        for (const item of document.items) {
            const key = normalize(item.name);

            if (!key || key === selectedKey) continue;

            const current = documentItems.get(key);

            if (current) {
                current.quantity += item.quantity;
                current.amount += item.amount;
            } else {
                documentItems.set(key, {
                    name: item.name,
                    quantity: item.quantity,
                    amount: item.amount,
                });
            }
        }

        for (const [key, item] of documentItems) {
            if (!grouped.has(key)) {
                grouped.set(key, {
                    name: item.name,
                    documentKeys: new Set(),
                    clients: new Set(),
                    totalQuantity: 0,
                    totalAmount: 0,
                });
            }

            const current = grouped.get(key)!;

            current.documentKeys.add(documentKey);

            if (clientKey) {
                current.clients.add(clientKey);
            }

            current.totalQuantity += item.quantity;
            current.totalAmount += item.amount;
        }
    }

    return Array.from(grouped.values())
        .map((item) => ({
            name: item.name,
            documentsCount: item.documentKeys.size,
            clientsCount: item.clients.size,
            totalQuantity: item.totalQuantity,
            totalAmount: item.totalAmount,
        }))
        .sort((a, b) =>
            b.documentsCount - a.documentsCount ||
            b.totalAmount - a.totalAmount,
        );
});

// =====================================================
// CLIENT ANALYTICS
// =====================================================

const clientDocuments = computed(() => {
    if (!selectedClient.value) return [];

    const clientKey = normalize(selectedClient.value);

    return filteredDocuments.value.filter(
        (document) => normalize(document.counterparty) === clientKey,
    );
});

const clientAllDocuments = computed(() => {
    if (!selectedClient.value) return [];

    const clientKey = normalize(selectedClient.value);

    return analyticsDocuments.value.filter(
        (document) => normalize(document.counterparty) === clientKey,
    );
});

const clientUniqueDocuments = computed(() =>
    getUniqueDocuments(clientDocuments.value),
);

const clientHistory = computed<ClientHistoryRow[]>(() =>
    clientUniqueDocuments.value
        .map((document) => ({
            date: document.date,
            document: document.document,
            warehouse: document.warehouse,
            totalQuantity: document.totalQuantity,
            totalAmount: document.totalAmount,
        }))
        .sort((a, b) =>
            b.date.localeCompare(a.date) ||
            compareText(a.document, b.document),
        ),
);

const clientTotalAmount = computed(() =>
    clientUniqueDocuments.value.reduce(
        (sum, document) => sum + document.totalAmount,
        0,
    ),
);

const clientTotalQuantity = computed(() =>
    clientUniqueDocuments.value.reduce(
        (sum, document) => sum + document.totalQuantity,
        0,
    ),
);

const clientDocumentsCount = computed(() =>
    clientUniqueDocuments.value.length,
);

const clientAverageCheck = computed(() =>
    clientDocumentsCount.value > 0
        ? clientTotalAmount.value / clientDocumentsCount.value
        : 0,
);

const clientFirstSaleDate = computed(() => {
    const dates = clientAllDocuments.value
        .map((document) => document.date)
        .filter(Boolean)
        .sort();

    return dates[0] ?? null;
});

const clientLastSaleDate = computed(() => {
    const dates = clientAllDocuments.value
        .map((document) => document.date)
        .filter(Boolean)
        .sort();

    return dates[dates.length - 1] ?? null;
});

const clientDaysSinceLastSale = computed(() => {
    if (!clientLastSaleDate.value) return null;

    return getDaysBetween(
        clientLastSaleDate.value,
        getLocalDate(),
    );
});

const clientPurchaseDates = computed(() =>
    Array.from(new Set(
        clientAllDocuments.value.map((document) => document.date),
    )).sort(),
);

const clientIntervals = computed(() => {
    const dates = clientPurchaseDates.value;
    const intervals: number[] = [];

    for (let i = 1; i < dates.length; i++) {
        intervals.push(getDaysBetween(dates[i - 1], dates[i]));
    }

    return intervals;
});

const clientAverageInterval = computed(() => {
    if (!clientIntervals.value.length) return null;

    return clientIntervals.value.reduce(
        (sum, interval) => sum + interval,
        0,
    ) / clientIntervals.value.length;
});

const clientMedianInterval = computed(() =>
    getMedian(clientIntervals.value),
);

const clientActivityRatio = computed(() => {
    if (
        clientDaysSinceLastSale.value === null ||
        clientAverageInterval.value === null ||
        clientAverageInterval.value <= 0
    ) {
        return null;
    }

    return clientDaysSinceLastSale.value / clientAverageInterval.value;
});

const clientActivityLabel = computed(() => {
    const ratio = clientActivityRatio.value;

    if (ratio === null) return "Недостаточно истории";

    if (ratio <= 1.25) return "В обычном ритме";
    if (ratio <= 2) return "Интервал увеличился";

    return "Давно не закупался";
});

const companyRevenue = computed(() =>
    getUniqueDocuments(filteredDocuments.value).reduce(
        (sum, document) => sum + document.totalAmount,
        0,
    ),
);

const clientRevenueShare = computed(() => {
    if (!companyRevenue.value) return 0;

    return clientTotalAmount.value / companyRevenue.value * 100;
});

// =====================================================
// CLIENT PURCHASE FORECAST
// =====================================================

const clientExpectedNextDate = computed<string | null>(() => {
    if (
        !clientLastSaleDate.value ||
        clientMedianInterval.value === null
    ) {
        return null;
    }

    return addDays(
        clientLastSaleDate.value,
        Math.round(clientMedianInterval.value),
    );
});

const clientDaysUntilNextPurchase = computed<number | null>(() => {
    if (!clientExpectedNextDate.value) return null;

    return getSignedDaysBetween(
        getLocalDate(),
        clientExpectedNextDate.value,
    );
});

const clientOverdueDays = computed(() => {
    const days = clientDaysUntilNextPurchase.value;

    if (days === null || days >= 0) return 0;

    return Math.abs(days);
});

const clientExpectedAmount = computed(() => {
    if (!clientAllDocuments.value.length) return 0;

    const uniqueDocuments = getUniqueDocuments(clientAllDocuments.value);

    const total = uniqueDocuments.reduce(
        (sum, document) => sum + document.totalAmount,
        0,
    );

    return total / uniqueDocuments.length;
});

const clientForecastLabel = computed(() => {
    if (
        !clientExpectedNextDate.value ||
        clientMedianInterval.value === null
    ) {
        return "Недостаточно данных";
    }

    const days = clientDaysUntilNextPurchase.value;

    if (days === null) return "Недостаточно данных";
    if (days < 0) return "Просрочено";
    if (days === 0) return "Ожидается сегодня";

    return "Ожидается";
});

// =====================================================
// CLIENT ITEMS
// =====================================================

const clientItems = computed<ClientItemRow[]>(() => {
    const items = new Map<string, {
        name: string;
        quantity: number;
        amount: number;
        documentKeys: Set<string>;
        prices: number[];
    }>();

    for (const document of clientDocuments.value) {
        const documentKey = getDocumentKey(document);

        for (const item of document.items) {
            const key = normalize(item.name);

            if (!key) continue;

            if (!items.has(key)) {
                items.set(key, {
                    name: item.name,
                    quantity: 0,
                    amount: 0,
                    documentKeys: new Set(),
                    prices: [],
                });
            }

            const current = items.get(key)!;

            current.quantity += item.quantity;
            current.amount += item.amount;
            current.documentKeys.add(documentKey);

            if (item.quantity > 0) {
                current.prices.push(item.amount / item.quantity);
            }
        }
    }

    const companyPrices = new Map<string, {
        amount: number;
        quantity: number;
    }>();

    for (const document of filteredDocuments.value) {
        for (const item of document.items) {
            const key = normalize(item.name);

            if (!key || item.quantity <= 0) continue;

            if (!companyPrices.has(key)) {
                companyPrices.set(key, {
                    amount: 0,
                    quantity: 0,
                });
            }

            const current = companyPrices.get(key)!;
            current.amount += item.amount;
            current.quantity += item.quantity;
        }
    }

    return Array.from(items.entries())
        .map(([key, item]) => {
            const prices = item.prices;
            const companyPrice = companyPrices.get(key);

            return {
                name: item.name,
                totalQuantity: item.quantity,
                totalAmount: item.amount,
                documentsCount: item.documentKeys.size,
                averagePrice: item.quantity > 0
                    ? item.amount / item.quantity
                    : 0,
                minPrice: prices.length ? Math.min(...prices) : 0,
                maxPrice: prices.length ? Math.max(...prices) : 0,
                companyAveragePrice: companyPrice && companyPrice.quantity > 0
                    ? companyPrice.amount / companyPrice.quantity
                    : null,
            };
        })
        .sort((a, b) => b.totalAmount - a.totalAmount);
});

const clientUniqueItemsCount = computed(() =>
    clientItems.value.length,
);

// =====================================================
// CLIENT CROSS-SELL
// =====================================================

// Ищем товары, которые другие клиенты покупали в одной реализации
// с товарами из ассортимента выбранного клиента.
// Товары, которые выбранный клиент уже покупал, исключаем.
const clientCrossSellStats = computed<ClientCrossSellRow[]>(() => {
    if (!selectedClient.value) return [];

    const clientKey = normalize(selectedClient.value);

    const clientItemKeys = new Set<string>();

    for (const document of clientAllDocuments.value) {
        for (const item of document.items) {
            const key = normalize(item.name);

            if (key) clientItemKeys.add(key);
        }
    }

    if (!clientItemKeys.size) return [];

    const grouped = new Map<string, {
        name: string;
        documentKeys: Set<string>;
        clients: Set<string>;
        totalQuantity: number;
        totalAmount: number;
    }>();

    for (const document of filteredDocuments.value) {
        const documentClientKey = normalize(document.counterparty);

        if (!documentClientKey || documentClientKey === clientKey) {
            continue;
        }

        const hasClientAssortment = document.items.some(
            (item) => clientItemKeys.has(normalize(item.name)),
        );

        if (!hasClientAssortment) continue;

        const documentKey = getDocumentKey(document);

        const documentItems = new Map<string, {
            name: string;
            quantity: number;
            amount: number;
        }>();

        for (const item of document.items) {
            const key = normalize(item.name);

            if (!key || clientItemKeys.has(key)) continue;

            const current = documentItems.get(key);

            if (current) {
                current.quantity += item.quantity;
                current.amount += item.amount;
            } else {
                documentItems.set(key, {
                    name: item.name,
                    quantity: item.quantity,
                    amount: item.amount,
                });
            }
        }

        for (const [key, item] of documentItems) {
            if (!grouped.has(key)) {
                grouped.set(key, {
                    name: item.name,
                    documentKeys: new Set(),
                    clients: new Set(),
                    totalQuantity: 0,
                    totalAmount: 0,
                });
            }

            const current = grouped.get(key)!;

            current.documentKeys.add(documentKey);
            current.clients.add(documentClientKey);
            current.totalQuantity += item.quantity;
            current.totalAmount += item.amount;
        }
    }

    return Array.from(grouped.values())
        .map((item) => ({
            name: item.name,
            documentsCount: item.documentKeys.size,
            clientsCount: item.clients.size,
            totalQuantity: item.totalQuantity,
            totalAmount: item.totalAmount,
        }))
        .sort((a, b) =>
            b.documentsCount - a.documentsCount ||
            b.totalAmount - a.totalAmount,
        );
});

// =====================================================
// CLIENT MONTHLY STATISTICS
// =====================================================

const clientMonthlyStats = computed<ClientMonthStat[]>(() => {
    const grouped = new Map<string, ClientMonthStat>();

    for (const document of clientUniqueDocuments.value) {
        const month = getMonthKey(document.date);

        if (!grouped.has(month)) {
            grouped.set(month, {
                month,
                label: formatMonth(month),
                totalAmount: 0,
                totalQuantity: 0,
                documentsCount: 0,
            });
        }

        const current = grouped.get(month)!;
        current.totalAmount += document.totalAmount;
        current.totalQuantity += document.totalQuantity;
        current.documentsCount++;
    }

    return Array.from(grouped.values())
        .sort((a, b) => a.month.localeCompare(b.month));
});

const maxClientMonthlyAmount = computed(() =>
    Math.max(
        ...clientMonthlyStats.value.map((month) => month.totalAmount),
        0,
    ),
);

// =====================================================
// CLIENT OPPORTUNITIES
// =====================================================

const clientOpportunityRows = computed<ClientOpportunityRow[]>(() => {
    const grouped = new Map<string, {
        name: string;
        documents: SalesDocument[];
    }>();

    for (const document of analyticsDocuments.value) {
        const name = document.counterparty.trim();
        const key = normalize(name);

        if (!key) continue;

        if (!grouped.has(key)) {
            grouped.set(key, {
                name,
                documents: [],
            });
        }

        grouped.get(key)!.documents.push(document);
    }

    const today = getLocalDate();

    const statusOrder: Record<ClientStatus, number> = {
        lost: 0,
        sleeping: 1,
        active: 2,
        insufficient: 3,
    };

    return Array.from(grouped.values())
        .map(({ name, documents: clientDocs }) => {
            const uniqueDocuments = getUniqueDocuments(clientDocs);

            const dates = Array.from(new Set(
                uniqueDocuments
                    .map((document) => document.date)
                    .filter(Boolean),
            )).sort();

            const lastSaleDate = dates[dates.length - 1] ?? "";

            const daysSinceLastSale = lastSaleDate
                ? getDaysBetween(lastSaleDate, today)
                : 0;

            const intervals: number[] = [];

            for (let i = 1; i < dates.length; i++) {
                intervals.push(
                    getDaysBetween(dates[i - 1], dates[i]),
                );
            }

            const medianInterval = getMedian(intervals);

            let status: ClientStatus = "insufficient";
            let overdueDays = 0;

            if (medianInterval !== null && medianInterval > 0) {
                const ratio = daysSinceLastSale / medianInterval;

                if (ratio <= 1.25) {
                    status = "active";
                } else if (ratio <= 2) {
                    status = "sleeping";
                } else {
                    status = "lost";
                }

                overdueDays = Math.max(
                    0,
                    Math.round(daysSinceLastSale - medianInterval),
                );
            }

            return {
                counterparty: name,
                lastSaleDate,
                documentsCount: uniqueDocuments.length,
                daysSinceLastSale,
                medianInterval,
                overdueDays,
                status,
            };
        })
        .sort((a, b) =>
            statusOrder[a.status] - statusOrder[b.status] ||
            b.overdueDays - a.overdueDays ||
            b.daysSinceLastSale - a.daysSinceLastSale,
        );
});

const sleepingClientsCount = computed(() =>
    clientOpportunityRows.value.filter(
        (client) => client.status === "sleeping",
    ).length,
);

const lostClientsCount = computed(() =>
    clientOpportunityRows.value.filter(
        (client) => client.status === "lost",
    ).length,
);

// =====================================================
// CLIENT PERIOD COMPARISON
// =====================================================

const comparisonBounds = computed(() => {
    const dates = filteredDocuments.value
        .map((document) => document.date)
        .filter(Boolean)
        .sort();

    if (!dates.length) return null;

    const start = dateFrom.value !== null
        ? timestampToLocalDate(dateFrom.value)
        : dates[0];

    const end = dateTo.value !== null
        ? timestampToLocalDate(dateTo.value)
        : dates[dates.length - 1];

    const duration = getDaysBetween(start, end) + 1;

    return {
        start,
        end,
        previousStart: addDays(start, -duration),
        previousEnd: addDays(start, -1),
    };
});

const clientComparison = computed<ClientComparison>(() => {
    const bounds = comparisonBounds.value;

    if (!bounds || !selectedClient.value) {
        return {
            currentAmount: 0,
            previousAmount: 0,
            currentQuantity: 0,
            previousQuantity: 0,
            currentDocuments: 0,
            previousDocuments: 0,
        };
    }

    const clientKey = normalize(selectedClient.value);

    const current = getUniqueDocuments(
        analyticsDocuments.value.filter((document) =>
            normalize(document.counterparty) === clientKey &&
            document.date >= bounds.start &&
            document.date <= bounds.end,
        ),
    );

    const previous = getUniqueDocuments(
        analyticsDocuments.value.filter((document) =>
            normalize(document.counterparty) === clientKey &&
            document.date >= bounds.previousStart &&
            document.date <= bounds.previousEnd,
        ),
    );

    return {
        currentAmount: current.reduce(
            (sum, document) => sum + document.totalAmount,
            0,
        ),
        previousAmount: previous.reduce(
            (sum, document) => sum + document.totalAmount,
            0,
        ),
        currentQuantity: current.reduce(
            (sum, document) => sum + document.totalQuantity,
            0,
        ),
        previousQuantity: previous.reduce(
            (sum, document) => sum + document.totalQuantity,
            0,
        ),
        currentDocuments: current.length,
        previousDocuments: previous.length,
    };
});

const clientAmountChange = computed(() =>
    getPercentageChange(
        clientComparison.value.currentAmount,
        clientComparison.value.previousAmount,
    ),
);

const clientQuantityChange = computed(() =>
    getPercentageChange(
        clientComparison.value.currentQuantity,
        clientComparison.value.previousQuantity,
    ),
);

const clientDocumentsChange = computed(() =>
    getPercentageChange(
        clientComparison.value.currentDocuments,
        clientComparison.value.previousDocuments,
    ),
);

const hasClientSales = computed(() =>
    clientUniqueDocuments.value.length > 0,
);

// =====================================================
// TABLE TEXT
// =====================================================

function renderTableText(
    value: string | number | null | undefined,
    maxLength: number,
) {
    const fullText = String(value ?? "");
    const shortText = cutOverflowedText(fullText, maxLength);

    return h(
        NTooltip,
        {
            placement: "top",
            delay: 300,
        },
        {
            trigger: () => h(
                "span",
                { class: "table-text" },
                shortText || fullText,
            ),
            default: () => fullText,
        },
    );
}

// =====================================================
// PRODUCT TABLES
// =====================================================

const clientColumns: DataTableColumns<ItemClientStat> = [
    {
        title: "Покупатель",
        key: "counterparty",
        sorter: (a, b) => compareText(a.counterparty, b.counterparty),
        defaultSortOrder: "ascend",
        width: "32%",
        render: (row) => renderTableText(row.counterparty, 40),
    },
    {
        title: "Количество (кор.)",
        key: "totalQuantity",
        sorter: (a, b) => a.totalQuantity - b.totalQuantity,
        render: (row) => formatNumber(row.totalQuantity),
        width: "12%",
    },
    {
        title: "Общая сумма",
        key: "totalAmount",
        sorter: (a, b) => a.totalAmount - b.totalAmount,
        render: (row) => formatMoney(row.totalAmount),
        width: "16%",
        className: "amount-cell",
    },
    {
        title: "Реализаций",
        key: "documentsCount",
        sorter: (a, b) => a.documentsCount - b.documentsCount,
        render: (row) => row.documentsCount,
        width: "10%",
    },
    {
        title: "Последняя покупка",
        key: "lastSaleDate",
        sorter: (a, b) => a.lastSaleDate.localeCompare(b.lastSaleDate),
        render: (row) => formatDate(row.lastSaleDate),
        width: "17%",
        className: "date-cell",
    },
    {
        title: "Ср. интервал",
        key: "averageIntervalDays",
        sorter: (a, b) =>
            (a.averageIntervalDays ?? 0) - (b.averageIntervalDays ?? 0),
        render: (row) => formatInterval(row.averageIntervalDays),
        width: "13%",
    },
];

const activityColumns: DataTableColumns<ItemClientActivity> = [
    {
        title: "Покупатель",
        key: "counterparty",
        sorter: (a, b) => compareText(a.counterparty, b.counterparty),
        defaultSortOrder: "ascend",
        width: "26%",
        render: (row) => renderTableText(row.counterparty, 28),
    },
    {
        title: "Последняя покупка",
        key: "lastSaleDate",
        sorter: (a, b) => a.lastSaleDate.localeCompare(b.lastSaleDate),
        render: (row) => formatDate(row.lastSaleDate),
        width: "16%",
        className: "date-cell",
    },
    {
        title: "Кол-во покупок",
        key: "documentsCount",
        width: "10%",
    },
    {
        title: "Без покупки",
        key: "daysSinceLastSale",
        sorter: (a, b) => a.daysSinceLastSale - b.daysSinceLastSale,
        render: (row) => `${formatNumber(row.daysSinceLastSale)} дн.`,
        width: "12%",
    },
    {
        title: "Обычный интервал",
        key: "averageIntervalDays",
        sorter: (a, b) =>
            (a.averageIntervalDays ?? 0) - (b.averageIntervalDays ?? 0),
        render: (row) => formatInterval(row.averageIntervalDays),
        width: "16%",
    },
    {
        title: "Продано",
        key: "totalQuantity",
        sorter: (a, b) => a.totalQuantity - b.totalQuantity,
        render: (row) => `${formatNumber(row.totalQuantity)} кор.`,
        width: "12%",
    },
    {
        title: "Общая сумма",
        key: "totalAmount",
        sorter: (a, b) => a.totalAmount - b.totalAmount,
        render: (row) => formatMoney(row.totalAmount),
        width: "18%",
        className: "amount-cell",
    },
];

const historyColumns: DataTableColumns<ItemSalesRecord> = [
    {
        title: "Дата",
        key: "date",
        sorter: (a, b) => a.date.localeCompare(b.date),
        defaultSortOrder: "descend",
        render: (row) => formatDate(row.date),
        width: "11%",
        className: "date-cell",
    },
    {
        title: "Реализация",
        key: "document",
        sorter: (a, b) => compareText(a.document, b.document),
        width: "26%",
        render: (row) => h("div", { class: "document-cell" }, row.document),
    },
    {
        title: "Покупатель",
        key: "counterparty",
        sorter: (a, b) => compareText(a.counterparty, b.counterparty),
        width: "21%",
        render: (row) => renderTableText(row.counterparty, 25),
    },
    {
        title: "Склад",
        key: "warehouse",
        sorter: (a, b) => compareText(a.warehouse, b.warehouse),
        width: "16%",
        render: (row) => h("div", { class: "warehouse-cell" }, row.warehouse),
    },
    {
        title: "Количество (кор.)",
        key: "quantity",
        sorter: (a, b) => a.quantity - b.quantity,
        render: (row) => formatNumber(row.quantity),
        width: "12%",
    },
    {
        title: "Сумма реализации",
        key: "amount",
        sorter: (a, b) => a.amount - b.amount,
        render: (row) => formatMoney(row.amount),
        width: "14%",
        className: "amount-cell",
    },
];

const coPurchaseColumns: DataTableColumns<CoPurchaseRow> = [
    {
        title: "Номенклатура",
        key: "name",
        sorter: (a, b) => compareText(a.name, b.name),
        width: "34%",
        render: (row) => renderTableText(row.name, 45),
    },
    {
        title: "Реализаций вместе",
        key: "documentsCount",
        sorter: (a, b) => a.documentsCount - b.documentsCount,
        width: "17%",
    },
    {
        title: "Клиентов",
        key: "clientsCount",
        sorter: (a, b) => a.clientsCount - b.clientsCount,
        width: "12%",
    },
    {
        title: "Количество, кор.",
        key: "totalQuantity",
        sorter: (a, b) => a.totalQuantity - b.totalQuantity,
        width: "17%",
        render: (row) => formatNumber(row.totalQuantity),
    },
    {
        title: "Сумма",
        key: "totalAmount",
        sorter: (a, b) => a.totalAmount - b.totalAmount,
        width: "20%",
        render: (row) => formatMoney(row.totalAmount),
    },
];

// =====================================================
// CLIENT TABLES
// =====================================================

const clientItemColumns: DataTableColumns<ClientItemRow> = [
    {
        title: "Номенклатура",
        key: "name",
        sorter: (a, b) => compareText(a.name, b.name),
        width: "30%",
        render: (row) => renderTableText(row.name, 45),
    },
    {
        title: "Количество, кор.",
        key: "totalQuantity",
        sorter: (a, b) => a.totalQuantity - b.totalQuantity,
        width: "12%",
        render: (row) => formatNumber(row.totalQuantity),
    },
    {
        title: "Сумма",
        key: "totalAmount",
        sorter: (a, b) => a.totalAmount - b.totalAmount,
        width: "15%",
        render: (row) => formatMoney(row.totalAmount),
    },
    {
        title: "Реализаций",
        key: "documentsCount",
        sorter: (a, b) => a.documentsCount - b.documentsCount,
        width: "10%",
    },
    {
        title: "Средняя цена",
        key: "averagePrice",
        sorter: (a, b) => a.averagePrice - b.averagePrice,
        width: "13%",
        render: (row) => formatMoney(row.averagePrice),
    },
    {
        title: "Мин. / макс.",
        key: "priceRange",
        sorter: (a, b) => a.minPrice - b.minPrice,
        width: "15%",
        render: (row) =>
            `${formatNumber(row.minPrice)} / ${formatNumber(row.maxPrice)}`,
    },
    {
        title: "Средняя по компании",
        key: "companyAveragePrice",
        sorter: (a, b) =>
            (a.companyAveragePrice ?? 0) - (b.companyAveragePrice ?? 0),
        width: "15%",
        render: (row) =>
            row.companyAveragePrice === null
                ? "—"
                : formatMoney(row.companyAveragePrice),
    },
];

const clientCrossSellColumns: DataTableColumns<ClientCrossSellRow> = [
    {
        title: "Номенклатура",
        key: "name",
        sorter: (a, b) => compareText(a.name, b.name),
        width: "34%",
        render: (row) => renderTableText(row.name, 45),
    },
    {
        title: "Реализаций",
        key: "documentsCount",
        sorter: (a, b) => a.documentsCount - b.documentsCount,
        width: "15%",
    },
    {
        title: "Клиентов",
        key: "clientsCount",
        sorter: (a, b) => a.clientsCount - b.clientsCount,
        width: "13%",
    },
    {
        title: "Количество, кор.",
        key: "totalQuantity",
        sorter: (a, b) => a.totalQuantity - b.totalQuantity,
        width: "17%",
        render: (row) => formatNumber(row.totalQuantity),
    },
    {
        title: "Сумма",
        key: "totalAmount",
        sorter: (a, b) => a.totalAmount - b.totalAmount,
        width: "21%",
        render: (row) => formatMoney(row.totalAmount),
    },
];

const clientOpportunityColumns: DataTableColumns<ClientOpportunityRow> = [
    {
        title: "Клиент",
        key: "counterparty",
        sorter: (a, b) => compareText(a.counterparty, b.counterparty),
        width: "28%",
        render: (row) => renderTableText(row.counterparty, 40),
    },
    {
        title: "Статус",
        key: "status",
        sorter: (a, b) => {
            const order: Record<ClientStatus, number> = {
                lost: 0,
                sleeping: 1,
                active: 2,
                insufficient: 3,
            };

            return order[a.status] - order[b.status];
        },
        width: "16%",
        render: (row) => {
            const labels: Record<ClientStatus, string> = {
                active: "Активный",
                sleeping: "Засыпает",
                lost: "Потерян",
                insufficient: "Мало данных",
            };

            const types: Record<ClientStatus, "success" | "warning" | "error" | "default"> = {
                active: "success",
                sleeping: "warning",
                lost: "error",
                insufficient: "default",
            };

            return h(
                NTag,
                {
                    size: "small",
                    bordered: false,
                    type: types[row.status],
                },
                {
                    default: () => labels[row.status],
                },
            );
        },
    },
    {
        title: "Последняя покупка",
        key: "lastSaleDate",
        sorter: (a, b) => a.lastSaleDate.localeCompare(b.lastSaleDate),
        width: "17%",
        render: (row) => formatDate(row.lastSaleDate),
    },
    {
        title: "Без покупки",
        key: "daysSinceLastSale",
        sorter: (a, b) => a.daysSinceLastSale - b.daysSinceLastSale,
        width: "13%",
        render: (row) => `${formatNumber(row.daysSinceLastSale)} дн.`,
    },
    {
        title: "Обычный интервал",
        key: "medianInterval",
        sorter: (a, b) =>
            (a.medianInterval ?? 0) - (b.medianInterval ?? 0),
        width: "14%",
        render: (row) => formatInterval(row.medianInterval),
    },
    {
        title: "Просрочка",
        key: "overdueDays",
        sorter: (a, b) => a.overdueDays - b.overdueDays,
        width: "12%",
        render: (row) =>
            row.medianInterval === null
                ? "—"
                : `${formatNumber(row.overdueDays)} дн.`,
    },
];

const clientHistoryColumns: DataTableColumns<ClientHistoryRow> = [
    {
        title: "Дата",
        key: "date",
        sorter: (a, b) => a.date.localeCompare(b.date),
        defaultSortOrder: "descend",
        width: "15%",
        className: "date-cell",
        render: (row) => formatDate(row.date),
    },
    {
        title: "Реализация",
        key: "document",
        sorter: (a, b) => compareText(a.document, b.document),
        width: "25%",
        render: (row) =>
            h("div", { class: "document-cell" }, row.document),
    },
    {
        title: "Склад",
        key: "warehouse",
        sorter: (a, b) => compareText(a.warehouse, b.warehouse),
        width: "23%",
        render: (row) => renderTableText(row.warehouse, 30),
    },
    {
        title: "Количество, кор.",
        key: "totalQuantity",
        sorter: (a, b) => a.totalQuantity - b.totalQuantity,
        width: "17%",
        render: (row) => formatNumber(row.totalQuantity),
    },
    {
        title: "Сумма",
        key: "totalAmount",
        sorter: (a, b) => a.totalAmount - b.totalAmount,
        width: "20%",
        render: (row) => formatMoney(row.totalAmount),
    },
];

// =====================================================
// LOAD
// =====================================================

const loadSales = async () => {
    if (syncing.value) return;

    loading.value = true;
    syncing.value = true;
    error.value = null;

    try {
        const result = await syncSalesData((data, source) => {
            documents.value = data;
            dataSource.value = source;
            loading.value = false;
        });

        documents.value = result.documents;
        dataSource.value = result.source;

        if (result.error) {
            error.value = result.error;
        }
    } catch (err) {
        error.value = err instanceof Error
            ? err.message
            : "Не удалось загрузить продажи";
    } finally {
        loading.value = false;
        syncing.value = false;
    }
};

const setMode = (mode: AnalyticsMode) => {
    analyticsMode.value = mode;
};

onMounted(loadSales);

return {
    documents,
    analyticsMode,
    selectedItem,
    selectedClient,
    dateFrom,
    dateTo,
    loading,
    syncing,
    error,
    dataSource,
    normalize,
    EXCLUDED_COUNTERPARTIES,
    EXCLUDED_COUNTERPARTY_PARTS,
    isExcludedDocument,
    getLocalDate,
    timestampToLocalDate,
    formatDate,
    formatNumber,
    formatMoney,
    formatInterval,
    getDaysBetween,
    getSignedDaysBetween,
    addDays,
    getMonthKey,
    formatMonth,
    getDocumentKey,
    getUniqueDocuments,
    getMedian,
    getPercentageChange,
    formatChange,
    getChangeClass,
    analyticsDocuments,
    salesPeriod,
    salesPeriodLabel,
    filteredDocuments,
    resetPeriod,
    compareText,
    itemOptions,
    clientOptions,
    itemStat,
    dailyStats,
    clientsStats,
    priceStats,
    clientsActivity,
    averageDocumentQuantity,
    averageDocumentAmount,
    repeatClientsCount,
    largestClient,
    largestClientShare,
    lastSaleDate,
    chartDailyStats,
    maxDailyQuantity,
    hasSales,
    coPurchaseStats,
    clientDocuments,
    clientAllDocuments,
    clientUniqueDocuments,
    clientHistory,
    clientTotalAmount,
    clientTotalQuantity,
    clientDocumentsCount,
    clientAverageCheck,
    clientFirstSaleDate,
    clientLastSaleDate,
    clientDaysSinceLastSale,
    clientPurchaseDates,
    clientIntervals,
    clientAverageInterval,
    clientMedianInterval,
    clientActivityRatio,
    clientActivityLabel,
    companyRevenue,
    clientRevenueShare,
    clientExpectedNextDate,
    clientDaysUntilNextPurchase,
    clientOverdueDays,
    clientExpectedAmount,
    clientForecastLabel,
    clientItems,
    clientUniqueItemsCount,
    clientCrossSellStats,
    clientMonthlyStats,
    maxClientMonthlyAmount,
    clientOpportunityRows,
    sleepingClientsCount,
    lostClientsCount,
    comparisonBounds,
    clientComparison,
    documentSearchOptions,
    selectedDocumentIndex,
    selectedSalesDocument,
    clientAmountChange,
    clientQuantityChange,
    clientDocumentsChange,
    hasClientSales,
    renderTableText,
    clientColumns,
    activityColumns,
    historyColumns,
    coPurchaseColumns,
    clientItemColumns,
    clientCrossSellColumns,
    clientOpportunityColumns,
    clientHistoryColumns,
    loadSales,
    setMode
};
}
