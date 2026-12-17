<script setup lang="ts">
import { computed, h, onMounted, ref } from "vue";
import {
    NAlert,
    NButton,
    NDataTable,
    NDatePicker,
    NSelect,
    NSpin,
    NTag,
    NTooltip,
} from "naive-ui";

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
        align: "center",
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
        align: "center",
    },
    {
        title: "Клиентов",
        key: "clientsCount",
        sorter: (a, b) => a.clientsCount - b.clientsCount,
        width: "12%",
        align: "center",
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
        align: "center",
    },
    {
        title: "Клиентов",
        key: "clientsCount",
        sorter: (a, b) => a.clientsCount - b.clientsCount,
        width: "13%",
        align: "center",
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
</script>

<template>
    <div class="sales-page">
        <header class="topbar">
            <div class="topbar__title">
                <h2>Анализ продаж</h2>
                <span>Товарная и клиентская аналитика</span>
            </div>

            <div class="topbar__actions">
                <span
                    v-if="dataSource"
                    class="source-indicator"
                    :class="`source-indicator--${dataSource}`"
                >
                    <span class="source-indicator__dot" />
                    {{
                        dataSource === "cloud"
                            ? "Синхронизировано"
                            : "Локальные данные"
                    }}
                </span>

                <NButton
                    size="small"
                    secondary
                    :loading="syncing"
                    @click="loadSales"
                >
                    Обновить
                </NButton>
            </div>
        </header>

        <NAlert
            v-if="error"
            type="warning"
            :show-icon="false"
            class="page-alert"
        >
            {{ error }}
        </NAlert>

        <NSpin :show="loading">
            <section class="mode-switch">
                <button
                    type="button"
                    class="mode-switch__button"
                    :class="{ 'mode-switch__button--active': analyticsMode === 'product' }"
                    @click="setMode('product')"
                >
                    <span class="mode-switch__icon">▦</span>
                    Товар
                </button>

                <button
                    type="button"
                    class="mode-switch__button"
                    :class="{ 'mode-switch__button--active': analyticsMode === 'client' }"
                    @click="setMode('client')"
                >
                    <span class="mode-switch__icon">◉</span>
                    Клиент
                </button>
            </section>

            <section class="toolbar">
                <div class="toolbar__search">
                    <span class="toolbar__label">
                        {{ analyticsMode === "product" ? "Номенклатура" : "Покупатель" }}
                    </span>

                    <NSelect
                        v-if="analyticsMode === 'product'"
                        v-model:value="selectedItem"
                        :options="itemOptions"
                        filterable
                        clearable
                        placeholder="Поиск товара..."
                        size="small"
                    />

                    <NSelect
                        v-else
                        v-model:value="selectedClient"
                        :options="clientOptions"
                        filterable
                        clearable
                        placeholder="Поиск покупателя..."
                        size="small"
                    />
                </div>

                <div class="toolbar__date">
                    <span class="toolbar__label">С даты</span>

                    <NDatePicker
                        v-model:value="dateFrom"
                        type="date"
                        clearable
                        format="dd.MM.yyyy"
                        placeholder="Начало"
                        size="small"
                    />
                </div>

                <div class="toolbar__date">
                    <span class="toolbar__label">По дату</span>

                    <NDatePicker
                        v-model:value="dateTo"
                        type="date"
                        clearable
                        format="dd.MM.yyyy"
                        placeholder="Конец"
                        size="small"
                    />
                </div>

                <NButton
                    v-if="dateFrom !== null || dateTo !== null"
                    class="toolbar__reset"
                    size="tiny"
                    quaternary
                    @click="resetPeriod"
                >
                    Сбросить даты
                </NButton>
            </section>

            <div
                v-if="analyticsDocuments.length && salesPeriod.firstDate"
                class="data-coverage"
            >
                <div class="data-coverage__icon">
                    <span />
                    <span />
                    <span />
                    <span />
                </div>

                <div class="data-coverage__text">
                    <span class="data-coverage__label">История продаж в базе</span>
                    <strong>{{ salesPeriodLabel }}</strong>
                </div>

                <span class="data-coverage__days">
                    {{ formatNumber(salesPeriod.daysCount) }} дн.
                </span>
            </div>

            <Transition name="view" mode="out-in">
                <section
                    v-if="!analyticsDocuments.length && !loading"
                    key="no-data"
                    class="empty-state"
                >
                    <div class="empty-state__visual">
                        <div class="empty-illustration">
                            <div class="empty-illustration__bars">
                                <span />
                                <span />
                                <span />
                                <span />
                                <span />
                            </div>
                        </div>
                    </div>

                    <h3>Пока нет данных о продажах</h3>
                    <p>
                        После загрузки истории здесь появится аналитика
                        по товарам и покупателям.
                    </p>

                    <NButton
                        size="small"
                        secondary
                        :loading="syncing"
                        @click="loadSales"
                    >
                        Повторить загрузку
                    </NButton>
                </section>

                <!-- PRODUCT MODE -->

                <section
                    v-else-if="analyticsMode === 'product' && !selectedItem && !loading"
                    key="select-product"
                    class="empty-state"
                >
                    <div class="empty-state__visual">
                        <div class="empty-illustration">
                            <div class="empty-illustration__bars">
                                <span />
                                <span />
                                <span />
                                <span />
                                <span />
                            </div>
                        </div>
                    </div>

                    <span class="empty-state__eyebrow">Товарная аналитика</span>
                    <h3>Выберите номенклатуру</h3>
                    <p>
                        Изучайте динамику продаж, цены, покупателей,
                        повторные покупки и историю реализаций.
                    </p>

                    <div class="empty-state__hints">
                        <span><i class="hint-dot hint-dot--green" /> Динамика продаж</span>
                        <span><i class="hint-dot hint-dot--blue" /> Анализ покупателей</span>
                        <span><i class="hint-dot hint-dot--orange" /> История реализаций</span>
                    </div>
                </section>

                <section
                    v-else-if="analyticsMode === 'product' && selectedItem && !hasSales && !loading"
                    key="no-product-sales"
                    class="empty-state empty-state--compact"
                >
                    <h3>Продаж за этот период не найдено</h3>
                    <p>
                        По товару «{{ selectedItem }}» нет реализаций
                        в выбранном диапазоне дат.
                    </p>
                    <NButton size="small" secondary @click="resetPeriod">
                        Показать всю историю
                    </NButton>
                </section>

                <div
                    v-else-if="analyticsMode === 'product' && selectedItem && itemStat && hasSales"
                    key="product-analytics"
                    class="analytics-content"
                >
                    <div class="product-heading">
                        <div class="product-heading__name">{{ selectedItem }}</div>

                        <div class="product-heading__meta">
                            <span>{{ itemStat.history.length }} позиций в реализациях</span>
                            <span v-if="lastSaleDate">
                                Последняя продажа {{ formatDate(lastSaleDate) }}
                            </span>
                        </div>
                    </div>

                    <section class="kpi">
                        <div class="kpi__item">
                            <span class="kpi__label">Продано</span>
                            <strong class="kpi__value">
                                {{ formatNumber(itemStat.totalQuantity) }} кор.
                            </strong>
                        </div>

                        <div class="kpi__item">
                            <span class="kpi__label">Общая сумма</span>
                            <strong class="kpi__value">
                                {{ formatMoney(itemStat.totalAmount) }}
                            </strong>
                        </div>

                        <div class="kpi__item">
                            <span class="kpi__label">Клиентов</span>
                            <strong class="kpi__value">
                                {{ itemStat.counterpartiesCount }}
                            </strong>
                        </div>

                        <div class="kpi__item">
                            <span class="kpi__label">Реализаций</span>
                            <strong class="kpi__value">
                                {{ itemStat.documentsCount }}
                            </strong>
                        </div>

                        <div class="kpi__item">
                            <span class="kpi__label">Средняя цена</span>
                            <strong class="kpi__value">
                                {{ formatMoney(priceStats?.averagePrice ?? 0) }}
                            </strong>
                        </div>

                        <div class="kpi__item">
                            <span class="kpi__label">Постоянных клиентов</span>
                            <strong class="kpi__value">{{ repeatClientsCount }}</strong>
                        </div>

                        <div class="kpi__item kpi__item--largest-client">
                            <span class="kpi__label">Крупнейший клиент</span>

                            <div class="kpi__client">
                                <NTooltip
                                    v-if="largestClient?.counterparty"
                                    placement="top"
                                    :delay="300"
                                >
                                    <template #trigger>
                                        <strong class="kpi__client-name">
                                            {{ largestClient.counterparty }}
                                        </strong>
                                    </template>
                                    {{ largestClient.counterparty }}
                                </NTooltip>

                                <strong v-else class="kpi__client-name">—</strong>

                                <span class="kpi__client-share">
                                    {{ formatNumber(largestClientShare) }}%
                                </span>
                            </div>
                        </div>
                    </section>

                    <section class="overview">
                        <div class="panel chart-panel">
                            <div class="panel__heading">
                                <div><h3>Продажи</h3></div>
                            </div>

                            <div v-if="chartDailyStats.length" class="chart">
                                <div
                                    v-for="(item, index) in chartDailyStats"
                                    :key="item.date"
                                    class="chart__column"
                                    :style="{ '--bar-index': index }"
                                >
                                    <NTooltip placement="top" :delay="200">
                                        <template #trigger>
                                            <span class="chart__number">
                                                {{ formatNumber(item.totalQuantity) }}
                                            </span>
                                        </template>
                                        <div class="chart-tooltip">
                                            <strong>{{ formatDate(item.date) }}</strong>
                                            <span>
                                                Продано: {{ formatNumber(item.totalQuantity) }} кор.
                                            </span>
                                        </div>
                                    </NTooltip>

                                    <div class="chart__track">
                                        <div
                                            class="chart__bar"
                                            :style="{
                                                height: `${
                                                    maxDailyQuantity > 0
                                                        ? Math.max(3, item.totalQuantity / maxDailyQuantity * 100)
                                                        : 3
                                                }%`,
                                            }"
                                        />
                                    </div>

                                    <span class="chart__date">
                                        {{ formatDate(item.date).slice(0, 5) }}
                                    </span>
                                </div>
                            </div>

                            <div v-else class="chart-empty">Нет данных для графика</div>

                            <div class="chart-summary">
                                <div>
                                    <span>Средний объём реализации</span>
                                    <strong>{{ formatNumber(averageDocumentQuantity) }}</strong>
                                </div>
                                <div>
                                    <span>Средняя сумма реализации</span>
                                    <strong>{{ formatMoney(averageDocumentAmount) }}</strong>
                                </div>
                            </div>
                        </div>

                        <div class="panel price-panel">
                            <div class="panel__heading">
                                <div>
                                    <h3>Цены (за кор.)</h3>
                                    <span>За выбранный период</span>
                                </div>
                            </div>

                            <div class="price-list">
                                <div class="price-list__row">
                                    <span>Средняя</span>
                                    <strong>{{ formatMoney(priceStats?.averagePrice ?? 0) }}</strong>
                                </div>
                                <div class="price-list__row">
                                    <span>Минимальная</span>
                                    <strong>{{ formatMoney(priceStats?.minPrice ?? 0) }}</strong>
                                </div>
                                <div class="price-list__row">
                                    <span>Максимальная</span>
                                    <strong>{{ formatMoney(priceStats?.maxPrice ?? 0) }}</strong>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section class="panel">
                        <div class="panel__heading">
                            <div>
                                <h3>Покупатели</h3>
                                <span>Распределение продаж по контрагентам</span>
                            </div>
                            <NTag size="small" :bordered="false">
                                {{ clientsStats.length }}
                            </NTag>
                        </div>

                        <NDataTable
                            :columns="clientColumns"
                            :data="clientsStats"
                            :pagination="{ pageSize: 10 }"
                            :bordered="false"
                            :single-line="true"
                            table-layout="fixed"
                            size="small"
                        />
                    </section>

                    <section class="panel">
                        <div class="panel__heading">
                            <div>
                                <h3>Активность покупателей</h3>
                                <span>История покупок без ограничения выбранным периодом</span>
                            </div>
                            <NTag size="small" :bordered="false">
                                {{ clientsActivity.length }}
                            </NTag>
                        </div>

                        <NDataTable
                            :columns="activityColumns"
                            :data="clientsActivity"
                            :pagination="{ pageSize: 10 }"
                            :bordered="false"
                            :single-line="true"
                            table-layout="fixed"
                            size="small"
                        />
                    </section>

                    <!-- CO-PURCHASES -->

                    <section class="panel">
                        <div class="panel__heading">
                            <div>
                                <h3>Совместные покупки</h3>
                                <span>
                                    Какие товары покупают вместе с выбранной номенклатурой
                                </span>
                            </div>

                            <NTag size="small" :bordered="false">
                                {{ coPurchaseStats.length }}
                            </NTag>
                        </div>

                        <NDataTable
                            :columns="coPurchaseColumns"
                            :data="coPurchaseStats"
                            :pagination="{ pageSize: 10 }"
                            :bordered="false"
                            :single-line="true"
                            table-layout="fixed"
                            size="small"
                        />

                        <p v-if="!coPurchaseStats.length" class="panel-note">
                            В выбранном периоде не найдено других товаров,
                            которые продавались вместе с этой номенклатурой.
                        </p>

                        <p v-else class="panel-note">
                            Совместная покупка определяется по наличию товаров
                            в одной реализации. Если товары оформляются разными
                            документами, такая связь не учитывается.
                        </p>
                    </section>

                    <section class="panel">
                        <div class="panel__heading">
                            <div>
                                <h3>Позиции в реализациях</h3>
                                <span>Все продажи выбранной номенклатуры за период</span>
                            </div>
                            <NTag size="small" :bordered="false">
                                {{ itemStat.history.length }}
                            </NTag>
                        </div>

                        <NDataTable
                            :columns="historyColumns"
                            :data="itemStat.history"
                            :pagination="{ pageSize: 15 }"
                            :bordered="false"
                            :single-line="true"
                            table-layout="fixed"
                            size="small"
                        />
                    </section>
                </div>

                <!-- CLIENT MODE -->

                <!-- CLIENT OPPORTUNITIES -->

                <div
                    v-else-if="analyticsMode === 'client' && !selectedClient && !loading"
                    key="client-opportunities"
                    class="analytics-content"
                >
                    <div class="product-heading">
                        <div class="product-heading__name">
                            Клиентская активность
                        </div>

                        <div class="product-heading__meta">
                            <span>
                                Оценка регулярности закупок по всей истории продаж
                            </span>
                        </div>
                    </div>

                    <section class="kpi">
                        <div class="kpi__item">
                            <span class="kpi__label">Всего клиентов</span>
                            <strong class="kpi__value">
                                {{ clientOpportunityRows.length }}
                            </strong>
                        </div>

                        <div class="kpi__item">
                            <span class="kpi__label">Активные</span>
                            <strong class="kpi__value">
                                {{
                                    clientOpportunityRows.filter(
                                        (client) => client.status === "active",
                                    ).length
                                }}
                            </strong>
                        </div>

                        <div class="kpi__item">
                            <span class="kpi__label">Засыпающие</span>
                            <strong class="kpi__value">
                                {{ sleepingClientsCount }}
                            </strong>
                        </div>

                        <div class="kpi__item">
                            <span class="kpi__label">Потерянные</span>
                            <strong class="kpi__value">
                                {{ lostClientsCount }}
                            </strong>
                        </div>
                    </section>

                    <section class="panel">
                        <div class="panel__heading">
                            <div>
                                <h3>Клиенты, требующие внимания</h3>
                                <span>
                                    Сортировка по статусу и просрочке следующей покупки
                                </span>
                            </div>

                            <NTag size="small" :bordered="false">
                                {{ sleepingClientsCount + lostClientsCount }}
                            </NTag>
                        </div>

                        <NDataTable
                            :columns="clientOpportunityColumns"
                            :data="clientOpportunityRows"
                            :pagination="{ pageSize: 15 }"
                            :bordered="false"
                            :single-line="true"
                            table-layout="fixed"
                            size="small"
                        />

                        <p class="panel-note">
                            Статус рассчитывается по медианному интервалу между датами
                            закупок. Для клиентов с одной датой покупки истории
                            недостаточно. Это аналитический сигнал, а не подтверждение
                            потери клиента.
                        </p>
                    </section>
                </div>

                <section
                    v-else-if="analyticsMode === 'client' && selectedClient && !hasClientSales && !loading"
                    key="no-client-sales"
                    class="empty-state empty-state--compact"
                >
                    <h3>Покупок за этот период не найдено</h3>
                    <p>
                        У клиента «{{ selectedClient }}» нет реализаций
                        в выбранном диапазоне дат.
                    </p>
                    <NButton size="small" secondary @click="resetPeriod">
                        Показать всю историю
                    </NButton>
                </section>

                <div
                    v-else-if="analyticsMode === 'client' && selectedClient && hasClientSales"
                    key="client-analytics"
                    class="analytics-content"
                >
                    <div class="product-heading">
                        <div class="product-heading__name">{{ selectedClient }}</div>

                        <div class="product-heading__meta">
                            <span v-if="clientFirstSaleDate">
                                Первый заказ: {{ formatDate(clientFirstSaleDate) }}
                            </span>
                            <span v-if="clientLastSaleDate">
                                Последний заказ: {{ formatDate(clientLastSaleDate) }}
                            </span>
                            <span>{{ clientActivityLabel }}</span>
                        </div>
                    </div>

                    <!-- CLIENT KPI -->

                    <section class="kpi">
                        <div class="kpi__item">
                            <span class="kpi__label">Выручка</span>
                            <strong class="kpi__value">
                                {{ formatMoney(clientTotalAmount) }}
                            </strong>
                        </div>

                        <div class="kpi__item">
                            <span class="kpi__label">Количество закупок</span>
                            <strong class="kpi__value">
                                {{ clientDocumentsCount }}
                            </strong>
                        </div>

                        <div class="kpi__item">
                            <span class="kpi__label">Средний чек</span>
                            <strong class="kpi__value">
                                {{ formatMoney(clientAverageCheck) }}
                            </strong>
                        </div>

                        <div class="kpi__item">
                            <span class="kpi__label">Закуплено</span>
                            <strong class="kpi__value">
                                {{ formatNumber(clientTotalQuantity) }} кор.
                            </strong>
                        </div>

                        <div class="kpi__item">
                            <span class="kpi__label">Номенклатур</span>
                            <strong class="kpi__value">
                                {{ clientUniqueItemsCount }}
                            </strong>
                        </div>

                        <div class="kpi__item">
                            <span class="kpi__label">Доля выручки компании</span>
                            <strong class="kpi__value">
                                {{ formatNumber(clientRevenueShare) }}%
                            </strong>
                        </div>
                    </section>

                    <!-- PURCHASE REGULARITY -->

                    <section class="overview overview--client">
                        <div class="panel">
                            <div class="panel__heading">
                                <div>
                                    <h3>Регулярность закупок</h3>
                                    <span>По всей истории клиента</span>
                                </div>
                                <NTag
                                    size="small"
                                    :bordered="false"
                                    :type="clientActivityRatio !== null && clientActivityRatio > 2 ? 'warning' : 'success'"
                                >
                                    {{ clientActivityLabel }}
                                </NTag>
                            </div>

                            <div class="regularity-grid">
                                <div class="regularity-item">
                                    <span>Средний интервал</span>
                                    <strong>{{ formatInterval(clientAverageInterval) }}</strong>
                                </div>
                                <div class="regularity-item">
                                    <span>Медианный интервал</span>
                                    <strong>{{ formatInterval(clientMedianInterval) }}</strong>
                                </div>
                                <div class="regularity-item">
                                    <span>Дней без закупки</span>
                                    <strong>
                                        {{ clientDaysSinceLastSale === null ? "—" : `${formatNumber(clientDaysSinceLastSale)} дн.` }}
                                    </strong>
                                </div>
                                <div class="regularity-item">
                                    <span>Дат закупок</span>
                                    <strong>{{ clientPurchaseDates.length }}</strong>
                                </div>
                            </div>

                            <p class="panel-note">
                                Статус активности сравнивает время с последней покупки
                                со средним интервалом между закупками. Это ориентир,
                                а не автоматическое заключение о потере клиента.
                            </p>
                        </div>

                        <div class="panel">
                            <div class="panel__heading">
                                <div>
                                    <h3>Сравнение периодов</h3>
                                    <span>
                                        Текущий период и предыдущий равной длительности
                                    </span>
                                </div>
                            </div>

                            <div class="comparison-list">
                                <div class="comparison-row">
                                    <span>Выручка</span>
                                    <strong>{{ formatChange(clientAmountChange) }}</strong>
                                    <small :class="getChangeClass(clientAmountChange)">
                                        {{ formatMoney(clientComparison.currentAmount) }}
                                        против
                                        {{ formatMoney(clientComparison.previousAmount) }}
                                    </small>
                                </div>

                                <div class="comparison-row">
                                    <span>Количество, кор.</span>
                                    <strong>{{ formatChange(clientQuantityChange) }}</strong>
                                    <small :class="getChangeClass(clientQuantityChange)">
                                        {{ formatNumber(clientComparison.currentQuantity) }}
                                        против
                                        {{ formatNumber(clientComparison.previousQuantity) }}
                                    </small>
                                </div>

                                <div class="comparison-row">
                                    <span>Реализации</span>
                                    <strong>{{ formatChange(clientDocumentsChange) }}</strong>
                                    <small :class="getChangeClass(clientDocumentsChange)">
                                        {{ clientComparison.currentDocuments }}
                                        против
                                        {{ clientComparison.previousDocuments }}
                                    </small>
                                </div>
                            </div>
                        </div>
                    </section>

                    <!-- PURCHASE FORECAST -->

                    <section class="panel">
                        <div class="panel__heading">
                            <div>
                                <h3>Прогноз следующей покупки</h3>
                                <span>На основании истории закупок клиента</span>
                            </div>

                            <NTag
                                size="small"
                                :bordered="false"
                                :type="
                                    clientOverdueDays > 0
                                        ? 'warning'
                                        : 'success'
                                "
                            >
                                {{ clientForecastLabel }}
                            </NTag>
                        </div>

                        <div class="forecast-grid">
                            <div class="forecast-item">
                                <span>Ожидаемая дата</span>
                                <strong>
                                    {{ formatDate(clientExpectedNextDate) }}
                                </strong>
                            </div>

                            <div class="forecast-item">
                                <span>До следующей покупки</span>
                                <strong>
                                    {{
                                        clientDaysUntilNextPurchase === null
                                            ? "—"
                                            : clientDaysUntilNextPurchase > 0
                                                ? `${clientDaysUntilNextPurchase} дн.`
                                                : clientDaysUntilNextPurchase === 0
                                                    ? "Сегодня"
                                                    : `Просрочка ${clientOverdueDays} дн.`
                                    }}
                                </strong>
                            </div>

                            <div class="forecast-item">
                                <span>Ориентировочная сумма</span>
                                <strong>
                                    {{ formatMoney(clientExpectedAmount) }}
                                </strong>
                            </div>

                            <div class="forecast-item">
                                <span>Медианный интервал</span>
                                <strong>
                                    {{ formatInterval(clientMedianInterval) }}
                                </strong>
                            </div>
                        </div>

                        <p class="panel-note">
                            Дата рассчитана от последней покупки на основании
                            медианного интервала между закупками. Сумма представляет
                            собой средний чек по истории клиента, а не гарантированный
                            прогноз заказа.
                        </p>
                    </section>

                    <!-- MONTHLY DYNAMICS -->

                    <section class="panel">
                        <div class="panel__heading">
                            <div>
                                <h3>Динамика закупок</h3>
                                <span>Выручка по месяцам за выбранный период</span>
                            </div>
                            <NTag size="small" :bordered="false">
                                {{ clientMonthlyStats.length }} мес.
                            </NTag>
                        </div>

                        <div v-if="clientMonthlyStats.length" class="month-chart">
                            <div
                                v-for="month in clientMonthlyStats"
                                :key="month.month"
                                class="month-chart__column"
                            >
                                <div class="month-chart__track">
                                    <NTooltip placement="top" :delay="200">
                                        <template #trigger>
                                            <div
                                                class="month-chart__bar"
                                                :style="{
                                                    height: `${
                                                        maxClientMonthlyAmount > 0
                                                            ? Math.max(3, month.totalAmount / maxClientMonthlyAmount * 100)
                                                            : 3
                                                    }%`,
                                                }"
                                            />
                                        </template>

                                        <div class="chart-tooltip">
                                            <strong>{{ month.label }}</strong>
                                            <span>
                                                Выручка: {{ formatMoney(month.totalAmount) }}
                                            </span>
                                            <span>
                                                Реализаций: {{ month.documentsCount }}
                                            </span>
                                            <span>
                                                Количество: {{ formatNumber(month.totalQuantity) }} кор.
                                            </span>
                                        </div>
                                    </NTooltip>
                                </div>

                                <span class="month-chart__label">
                                    {{ month.label }}
                                </span>
                            </div>
                        </div>

                        <div v-else class="chart-empty">
                            Нет данных для графика
                        </div>

                        <div class="chart-summary">
                            <div>
                                <span>Средняя сумма реализации</span>
                                <strong>{{ formatMoney(clientAverageCheck) }}</strong>
                            </div>
                            <div>
                                <span>Средний объём реализации</span>
                                <strong>
                                    {{ formatNumber(clientDocumentsCount ? clientTotalQuantity / clientDocumentsCount : 0) }} кор.
                                </strong>
                            </div>
                        </div>
                    </section>

                    <!-- ASSORTMENT -->

                    <section class="panel">
                        <div class="panel__heading">
                            <div>
                                <h3>Ассортимент клиента</h3>
                                <span>
                                    Продажи по каждой номенклатуре и сравнение цен
                                </span>
                            </div>
                            <NTag size="small" :bordered="false">
                                {{ clientItems.length }}
                            </NTag>
                        </div>

                        <NDataTable
                            :columns="clientItemColumns"
                            :data="clientItems"
                            :pagination="{ pageSize: 10 }"
                            :bordered="false"
                            :single-line="true"
                            table-layout="fixed"
                            size="small"
                        />
                    </section>

                    <!-- CLIENT CROSS-SELL -->

                    <section class="panel">
                        <div class="panel__heading">
                            <div>
                                <h3>Возможности дополнительных продаж</h3>
                                <span>
                                    Товары, которые другие покупатели приобретают
                                    вместе с ассортиментом этого клиента
                                </span>
                            </div>

                            <NTag size="small" :bordered="false">
                                {{ clientCrossSellStats.length }}
                            </NTag>
                        </div>

                        <NDataTable
                            :columns="clientCrossSellColumns"
                            :data="clientCrossSellStats"
                            :pagination="{ pageSize: 10 }"
                            :bordered="false"
                            :single-line="true"
                            table-layout="fixed"
                            size="small"
                        />

                        <p v-if="!clientCrossSellStats.length" class="panel-note">
                            Пока нет подходящих рекомендаций по совместным покупкам.
                        </p>

                        <p v-else class="panel-note">
                            Рекомендации основаны на товарах, которые другие клиенты
                            покупали в одной реализации с товарами из ассортимента
                            выбранного клиента. Это подсказка для анализа ассортимента,
                            а не подтверждение потребности клиента.
                        </p>
                    </section>

                    <!-- CLIENT HISTORY -->

                    <section class="panel">
                        <div class="panel__heading">
                            <div>
                                <h3>История реализаций</h3>
                                <span>Документы выбранного клиента за период</span>
                            </div>
                            <NTag size="small" :bordered="false">
                                {{ clientHistory.length }}
                            </NTag>
                        </div>

                        <NDataTable
                            :columns="clientHistoryColumns"
                            :data="clientHistory"
                            :pagination="{ pageSize: 15 }"
                            :bordered="false"
                            :single-line="true"
                            table-layout="fixed"
                            size="small"
                        />
                    </section>
                </div>
            </Transition>
        </NSpin>
    </div>
</template>

<style scoped>
.sales-page {
    width: 100%;
    min-width: 0;
    padding: 18px 22px 28px;
    box-sizing: border-box;
    color: var(--n-text-color, #333639);
}

/* HEADER */

.topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 18px;
}

.topbar__title {
    display: flex;
    flex-direction: column;
    gap: 3px;
}

.topbar__title h2 {
    margin: 0;
    font-size: 19px;
    line-height: 1.3;
    font-weight: 600;
}

.topbar__title span {
    font-size: 12px;
    color: var(--n-text-color-3, #999);
}

.topbar__actions {
    display: flex;
    align-items: center;
    gap: 14px;
}

.source-indicator {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-size: 11px;
    color: var(--n-text-color-3, #999);
    white-space: nowrap;
}

.source-indicator__dot {
    width: 6px;
    height: 6px;
    flex: 0 0 6px;
    border-radius: 50%;
    background: #d6a64b;
}

.source-indicator--cloud .source-indicator__dot {
    background: #18a058;
}

.page-alert {
    margin-bottom: 14px;
}

/* MODE SWITCH */

.mode-switch {
    display: flex;
    width: fit-content;
    gap: 3px;
    padding: 3px;
    margin-bottom: 10px;
    border: 1px solid var(--n-border-color, #e8e8e8);
    border-radius: 8px;
    background: var(--n-card-color, #fff);
}

.mode-switch__button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    min-width: 112px;
    padding: 7px 13px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--n-text-color-3, #999);
    font: inherit;
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    transition: background 0.15s ease, color 0.15s ease;
}

.mode-switch__button:hover {
    color: var(--n-text-color, #333639);
    background: rgba(128, 128, 128, 0.07);
}

.mode-switch__button--active {
    background: rgba(24, 160, 88, 0.1);
    color: #16834b;
    font-weight: 600;
}

.mode-switch__icon {
    font-size: 14px;
    line-height: 1;
}

/* TOOLBAR */

.toolbar {
    display: grid;
    grid-template-columns: minmax(220px, 1fr) 150px 150px auto;
    align-items: end;
    gap: 10px;
    padding: 11px 12px;
    margin-bottom: 9px;
    border: 1px solid var(--n-border-color, #e8e8e8);
    border-radius: 8px;
    background: var(--n-card-color, #fff);
}

.toolbar__search,
.toolbar__date {
    min-width: 0;
}

.toolbar__label {
    display: block;
    margin-bottom: 5px;
    font-size: 10px;
    line-height: 1.2;
    color: var(--n-text-color-3, #999);
}

.toolbar__date :deep(.n-date-picker) {
    width: 100%;
}

.toolbar__date :deep(.n-input) {
    min-height: 30px;
    font-size: 11px;
}

.toolbar__date :deep(.n-input__input-el) {
    font-size: 11px;
}

.toolbar__search :deep(.n-base-selection) {
    min-height: 30px;
}

.toolbar__search :deep(.n-base-selection-label) {
    font-size: 11px;
}

.toolbar__reset {
    margin-bottom: 1px;
    white-space: nowrap;
}

/* DATA COVERAGE */

.data-coverage {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    padding: 7px 12px;
    margin-bottom: 16px;
    border: 1px solid var(--n-border-color, #e8e8e8);
    border-radius: 7px;
    background: var(--n-card-color, #fff);
}

.data-coverage__icon {
    display: flex;
    align-items: flex-end;
    justify-content: center;
    gap: 2px;
    width: 25px;
    height: 24px;
    padding: 4px;
    box-sizing: border-box;
    border-radius: 5px;
    background: rgba(24, 160, 88, 0.08);
}

.data-coverage__icon span {
    width: 3px;
    border-radius: 2px 2px 0 0;
    background: #18a058;
}

.data-coverage__icon span:nth-child(1) { height: 6px; }
.data-coverage__icon span:nth-child(2) { height: 11px; }
.data-coverage__icon span:nth-child(3) { height: 8px; }
.data-coverage__icon span:nth-child(4) { height: 15px; }

.data-coverage__text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
}

.data-coverage__label {
    font-size: 10px;
    color: var(--n-text-color-3, #999);
}

.data-coverage__text strong {
    font-size: 12px;
    line-height: 1.3;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
}

.data-coverage__days {
    margin-left: auto;
    font-size: 10px;
    color: var(--n-text-color-3, #999);
    white-space: nowrap;
}

/* EMPTY STATES */

.empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 340px;
    padding: 34px 20px 42px;
    text-align: center;
    border: 1px solid var(--n-border-color, #e8e8e8);
    border-radius: 9px;
    background: var(--n-card-color, #fff);
    overflow: hidden;
}

.empty-state--compact {
    min-height: 260px;
}

.empty-state__visual {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 150px;
    height: 112px;
    margin-bottom: 18px;
    border-radius: 16px;
    background: radial-gradient(
        circle at 50% 55%,
        rgba(24, 160, 88, 0.09),
        transparent 70%
    );
}

.empty-illustration {
    display: flex;
    align-items: flex-end;
    justify-content: center;
    gap: 7px;
    width: 112px;
    height: 78px;
    padding: 13px;
    box-sizing: border-box;
    border: 1px solid var(--n-border-color, #e5e5e5);
    border-radius: 8px;
    background: var(--n-card-color, #fff);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.045);
}

.empty-illustration__bars {
    display: flex;
    align-items: flex-end;
    gap: 7px;
    height: 43px;
}

.empty-illustration__bars span {
    width: 10px;
    height: 35%;
    border-radius: 3px 3px 1px 1px;
    background: rgba(24, 160, 88, 0.35);
}

.empty-illustration__bars span:nth-child(2) { height: 65%; }
.empty-illustration__bars span:nth-child(3) { height: 45%; }
.empty-illustration__bars span:nth-child(4) { height: 85%; }
.empty-illustration__bars span:nth-child(5) { height: 58%; }

.empty-state__eyebrow {
    margin-bottom: 8px;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #18a058;
}

.empty-state h3 {
    max-width: 460px;
    margin: 0;
    font-size: 16px;
    line-height: 1.4;
    font-weight: 600;
}

.empty-state p {
    max-width: 440px;
    margin: 9px 0 0;
    font-size: 12px;
    line-height: 1.65;
    color: var(--n-text-color-3, #999);
}

.empty-state > :deep(.n-button) {
    margin-top: 17px;
}

.empty-state__hints {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 9px 17px;
    margin-top: 22px;
}

.empty-state__hints span {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 10px;
    color: var(--n-text-color-3, #999);
}

.hint-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
}

.hint-dot--green { background: #18a058; }
.hint-dot--blue { background: #4285d4; }
.hint-dot--orange { background: #d69a45; }

/* HEADINGS */

.product-heading {
    display: flex;
    flex-direction: column;
    gap: 5px;
    margin: 4px 0 14px;
}

.product-heading__name {
    font-size: 16px;
    line-height: 1.4;
    font-weight: 600;
    overflow-wrap: anywhere;
}

.product-heading__meta {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    font-size: 11px;
    color: var(--n-text-color-3, #999);
}

/* KPI */

.kpi {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 1px;
    margin-bottom: 14px;
    overflow: hidden;
    border: 1px solid var(--n-border-color, #e8e8e8);
    border-radius: 8px;
    background: var(--n-border-color, #e8e8e8);
}

.kpi__item {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 8px;
    min-width: 0;
    min-height: 76px;
    padding: 12px 15px;
    background: var(--n-card-color, #fff);
}

.kpi__label {
    font-size: 10px;
    line-height: 1.35;
    color: var(--n-text-color-3, #999);
}

.kpi__value {
    font-size: 19px;
    line-height: 1.25;
    font-weight: 600;
    overflow-wrap: anywhere;
    font-variant-numeric: tabular-nums;
}

.kpi__item--largest-client {
    gap: 9px;
}

.kpi__client {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-width: 0;
}

.kpi__client-name {
    display: block;
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    color: var(--n-text-color, #333639);
    font-size: 14px;
    line-height: 1.35;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.kpi__client-share {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    min-height: 23px;
    padding: 2px 7px;
    border: 1px solid rgba(24, 160, 88, 0.13);
    border-radius: 5px;
    background: rgba(24, 160, 88, 0.08);
    color: #16834b;
    font-size: 11px;
    line-height: 1;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
}

/* PANELS */

.overview {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 260px;
    gap: 12px;
    margin-bottom: 12px;
}

.overview--client {
    grid-template-columns: repeat(2, minmax(0, 1fr));
}

.panel {
    min-width: 0;
    padding: 15px 16px;
    margin-bottom: 12px;
    border: 1px solid var(--n-border-color, #e8e8e8);
    border-radius: 8px;
    background: var(--n-card-color, #fff);
}

.overview .panel {
    margin-bottom: 0;
}

.panel__heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 14px;
}

.panel__heading h3 {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    line-height: 1.4;
}

.panel__heading span {
    display: block;
    margin-top: 3px;
    font-size: 11px;
    color: var(--n-text-color-3, #999);
}

/* CHART */

.chart,
.month-chart {
    display: flex;
    align-items: stretch;
    gap: 10px;
    height: 150px;
    padding: 8px 0 0;
    overflow-x: auto;
}

.chart__column,
.month-chart__column {
    display: flex;
    flex: 1 0 26px;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    min-width: 0;
}

.chart__number {
    font-size: 9px;
    color: var(--n-text-color-3, #999);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
}

.chart__track,
.month-chart__track {
    display: flex;
    flex: 1;
    align-items: flex-end;
    justify-content: center;
    width: 100%;
    min-height: 0;
    border-bottom: 1px solid var(--n-border-color, #e8e8e8);
}

.chart__bar,
.month-chart__bar {
    width: min(100%, 24px);
    min-height: 3px;
    border-radius: 3px 3px 0 0;
    background: var(--n-primary-color, #18a058);
    opacity: 0.78;
    transform-origin: bottom;
    transition: opacity 0.15s ease;
}

.chart__column:hover .chart__bar,
.month-chart__column:hover .month-chart__bar {
    opacity: 1;
}

.chart__date,
.month-chart__label {
    font-size: 9px;
    color: var(--n-text-color-3, #999);
    white-space: nowrap;
}

.month-chart__column {
    flex: 1 0 30px;
}

.month-chart__track {
    cursor: pointer;
}

.month-chart__bar {
    cursor: pointer;
}

.chart-tooltip {
    display: flex;
    flex-direction: column;
    gap: 5px;
    font-size: 11px;
    line-height: 1.4;
}

.chart-tooltip strong {
    margin-bottom: 2px;
    font-size: 12px;
}

.chart-empty {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 150px;
    font-size: 11px;
    color: var(--n-text-color-3, #999);
}

.chart-empty--short {
    height: 60px;
}

.chart-summary {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    margin-top: 14px;
    padding-top: 12px;
    border-top: 1px solid var(--n-border-color, #e8e8e8);
}

.chart-summary div {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
}

.chart-summary span {
    font-size: 10px;
    line-height: 1.4;
    color: var(--n-text-color-3, #999);
}

.chart-summary strong {
    font-size: 13px;
    font-weight: 600;
    overflow-wrap: anywhere;
    font-variant-numeric: tabular-nums;
}

/* PRICE */

.price-panel {
    display: flex;
    flex-direction: column;
}

.price-list {
    display: flex;
    flex-direction: column;
}

.price-list__row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 13px 0;
    border-bottom: 1px solid var(--n-border-color, #e8e8e8);
}

.price-list__row:first-child { padding-top: 4px; }
.price-list__row:last-child { border-bottom: 0; }

.price-list__row span {
    font-size: 11px;
    color: var(--n-text-color-3, #999);
}

.price-list__row strong {
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
}

/* CLIENT REGULARITY */

.regularity-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1px;
    overflow: hidden;
    border: 1px solid var(--n-border-color, #e8e8e8);
    border-radius: 6px;
    background: var(--n-border-color, #e8e8e8);
}

.regularity-item {
    display: flex;
    flex-direction: column;
    gap: 7px;
    min-width: 0;
    padding: 12px;
    background: var(--n-card-color, #fff);
}

.regularity-item span {
    font-size: 10px;
    color: var(--n-text-color-3, #999);
}

.regularity-item strong {
    font-size: 15px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
}

.panel-note {
    margin: 12px 0 0;
    font-size: 10px;
    line-height: 1.55;
    color: var(--n-text-color-3, #999);
}

/* PURCHASE FORECAST */

.forecast-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 1px;
    overflow: hidden;
    border: 1px solid var(--n-border-color, #e8e8e8);
    border-radius: 6px;
    background: var(--n-border-color, #e8e8e8);
}

.forecast-item {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 8px;
    min-width: 0;
    min-height: 76px;
    padding: 12px;
    background: var(--n-card-color, #fff);
}

.forecast-item span {
    font-size: 10px;
    color: var(--n-text-color-3, #999);
}

.forecast-item strong {
    font-size: 15px;
    font-weight: 600;
    overflow-wrap: anywhere;
    font-variant-numeric: tabular-nums;
}

/* PERIOD COMPARISON */

.comparison-list {
    display: flex;
    flex-direction: column;
}

.comparison-row {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 5px 12px;
    align-items: center;
    padding: 12px 0;
    border-bottom: 1px solid var(--n-border-color, #e8e8e8);
}

.comparison-row:first-child { padding-top: 2px; }
.comparison-row:last-child { border-bottom: 0; }

.comparison-row > span {
    font-size: 11px;
    color: var(--n-text-color-3, #999);
}

.comparison-row > strong {
    font-size: 14px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
}

.comparison-row small {
    grid-column: 1 / -1;
    font-size: 10px;
    font-variant-numeric: tabular-nums;
}

.change-positive { color: #16834b; }
.change-negative { color: #c45b54; }
.change-neutral { color: var(--n-text-color-3, #999); }

/* TABLES */

.panel :deep(.n-data-table) {
    width: 100%;
    max-width: 100%;
    font-size: 12px;
}

.panel :deep(.n-data-table-wrapper) {
    width: 100%;
    max-width: 100%;
    overflow: hidden;
}

.panel :deep(.n-data-table-table) {
    width: 100%;
    table-layout: fixed;
}

.panel :deep(.n-data-table-th),
.panel :deep(.n-data-table-td) {
    min-width: 0;
    overflow: hidden;
    overflow-wrap: normal;
    word-break: normal;
}

.panel :deep(.n-data-table-th) {
    white-space: nowrap;
    font-size: 11px;
    font-weight: 500;
    color: var(--n-text-color-3, #999);
}

.panel :deep(.n-data-table-td) {
    font-size: 12px;
    font-variant-numeric: tabular-nums;
}

.panel :deep(.n-data-table-td:has(.table-text)),
.panel :deep(.n-data-table-td:has(.document-cell)),
.panel :deep(.n-data-table-td:has(.warehouse-cell)) {
    white-space: normal;
}

.panel :deep(.n-data-table-td:not(:has(.table-text)):not(:has(.document-cell)):not(:has(.warehouse-cell))) {
    white-space: nowrap;
}

.panel :deep(.table-text) {
    display: block;
    width: 100%;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.panel :deep(.document-cell),
.panel :deep(.warehouse-cell) {
    display: block;
    width: 100%;
    min-width: 0;
    white-space: normal;
    overflow-wrap: anywhere;
    word-break: normal;
    line-height: 1.5;
}

/* TRANSITIONS */

.view-enter-active,
.view-leave-active {
    transition: opacity 0.2s ease;
}

.view-enter-from,
.view-leave-to {
    opacity: 0;
}

/* RESPONSIVE */

@media (max-width: 900px) {
    .kpi {
        grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .overview {
        grid-template-columns: minmax(0, 1fr) 220px;
    }

    .overview--client {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .toolbar {
        grid-template-columns: minmax(180px, 1fr) 140px 140px;
    }

    .toolbar__reset {
        grid-column: 1 / -1;
        justify-self: end;
    }

    .forecast-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
}

@media (max-width: 640px) {
    .sales-page {
        padding: 12px;
    }

    .topbar {
        align-items: flex-start;
        gap: 10px;
    }

    .topbar__title h2 {
        font-size: 17px;
    }

    .topbar__actions {
        flex-direction: column;
        align-items: flex-end;
        gap: 7px;
    }

    .source-indicator {
        font-size: 10px;
    }

    .mode-switch {
        width: 100%;
    }

    .mode-switch__button {
        flex: 1;
        min-width: 0;
    }

    .toolbar {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        gap: 10px;
        padding: 10px;
    }

    .toolbar__search {
        grid-column: 1 / -1;
    }

    .toolbar__reset {
        grid-column: 1 / -1;
    }

    .data-coverage {
        gap: 8px;
        padding: 7px 9px;
    }

    .data-coverage__text strong {
        font-size: 11px;
    }

    .data-coverage__days {
        font-size: 9px;
    }

    .empty-state {
        min-height: 300px;
        padding: 28px 16px;
    }

    .empty-state h3 {
        font-size: 15px;
    }

    .empty-state p {
        font-size: 11px;
    }

    .empty-state__hints {
        gap: 9px 12px;
    }

    .kpi {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .kpi__item {
        min-height: 68px;
        padding: 10px 12px;
    }

    .kpi__value {
        font-size: 17px;
    }

    .kpi__client {
        gap: 6px;
    }

    .kpi__client-name {
        font-size: 13px;
    }

    .kpi__client-share {
        min-height: 21px;
        padding: 2px 6px;
        font-size: 10px;
    }

    .overview,
    .overview--client {
        grid-template-columns: minmax(0, 1fr);
    }

    .panel {
        padding: 12px;
    }

    .chart,
    .month-chart {
        height: 130px;
    }

    .chart-summary {
        gap: 8px;
    }

    .chart-summary span {
        font-size: 9px;
    }

    .regularity-item {
        padding: 10px;
    }

    .regularity-item strong {
        font-size: 13px;
    }

    .forecast-item {
        min-height: 68px;
        padding: 10px;
    }

    .forecast-item strong {
        font-size: 13px;
    }
}

@media (prefers-reduced-motion: reduce) {
    .view-enter-active,
    .view-leave-active,
    .mode-switch__button {
        transition: none;
    }
}
</style>