
import { supabase } from "./client";
import type { SalesDocument } from "@/utils/parse/sales/parseSalesExcel";

const BUCKET_NAME = "sales-data";
const FILE_PATH = "sales.json";

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export interface SalesSyncResult {
    documents: SalesDocument[];
    source: "local" | "cloud";
    synced: boolean;
    error?: string;
}

// -----------------------------------------------------------------------------
// Validation
// -----------------------------------------------------------------------------

const isSalesDocument = (value: unknown): value is SalesDocument => {
    if (typeof value !== "object" || value === null) {
        return false;
    }

    const document = value as Record<string, unknown>;

    return (
        typeof document.date === "string" &&
        typeof document.document === "string" &&
        typeof document.counterparty === "string" &&
        typeof document.warehouse === "string" &&
        typeof document.totalAmount === "number" &&
        typeof document.totalQuantity === "number" &&
        Array.isArray(document.items) &&
        document.items.every(item => {
            if (typeof item !== "object" || item === null) {
                return false;
            }

            const salesItem = item as Record<string, unknown>;

            return (
                typeof salesItem.name === "string" &&
                typeof salesItem.amount === "number" &&
                typeof salesItem.quantity === "number"
            );
        })
    );
};

const parseSalesJson = (json: string): SalesDocument[] => {
    const parsed: unknown = JSON.parse(json);

    if (
        !Array.isArray(parsed) ||
        !parsed.every(isSalesDocument)
    ) {
        throw new Error("Некорректный формат файла sales.json.");
    }

    return parsed;
};

// -----------------------------------------------------------------------------
// Local Cache
// -----------------------------------------------------------------------------

/**
 * Получает продажи из локального кэша Electron.
 * Если кэш отсутствует, возвращает null.
 */
export const getLocalSalesData = async (): Promise<SalesDocument[] | null> => {
    const json = await window.electronAPI.getSalesCache();

    if (!json) {
        return null;
    }

    return parseSalesJson(json);
};

/**
 * Сохраняет продажи в локальный кэш Electron.
 */
const saveLocalSalesData = async (
    documents: SalesDocument[],
): Promise<void> => {
    await window.electronAPI.saveSalesCache(
        JSON.stringify(documents, null, 4),
    );
};

// -----------------------------------------------------------------------------
// Supabase
// -----------------------------------------------------------------------------

/**
 * Загружает данные продаж в Supabase Storage.
 * После успешной загрузки обновляет локальный кэш.
 */
export const uploadSalesData = async (
    documents: SalesDocument[],
): Promise<void> => {
    if (!documents.length) {
        throw new Error("Нет данных для загрузки.");
    }

    const json = JSON.stringify(documents, null, 2);

    const { error } = await supabase.storage
        .from(BUCKET_NAME)
        .upload(
            FILE_PATH,
            new Blob([json], {
                type: "application/json",
            }),
            {
                contentType: "application/json",
                upsert: true,
            },
        );

    if (error) {
        throw new Error(
            `Ошибка загрузки продаж: ${error.message}`,
        );
    }

    // Ошибка локального кэша не отменяет успешную загрузку в облако.
    try {
        await saveLocalSalesData(documents);
    } catch (error) {
        console.warn(
            "Не удалось обновить локальный кэш продаж:",
            error,
        );
    }
};

/**
 * Получает актуальные данные из Supabase Storage.
 * После получения обновляет локальный кэш.
 */
export const getSalesData = async (): Promise<SalesDocument[]> => {
    const { data, error } = await supabase.storage
        .from(BUCKET_NAME)
        .download(FILE_PATH);

    if (error) {
        throw new Error(
            `Ошибка получения продаж: ${error.message}`,
        );
    }

    if (!data) {
        throw new Error("Supabase вернул пустой файл sales.json.");
    }

    const documents = parseSalesJson(await data.text());

    try {
        await saveLocalSalesData(documents);
    } catch (error) {
        console.warn(
            "Не удалось обновить локальный кэш продаж:",
            error,
        );
    }

    return documents;
};

// -----------------------------------------------------------------------------
// Synchronization
// -----------------------------------------------------------------------------

/**
 * Сначала отдаёт локальные данные через onData,
 * затем загружает актуальную версию из Supabase.
 *
 * Если облако недоступно, возвращает локальные данные,
 * если они существуют.
 */
export const syncSalesData = async (
    onData?: (documents: SalesDocument[], source: "local" | "cloud") => void,
): Promise<SalesSyncResult> => {
    let localData: SalesDocument[] | null = null;

    try {
        localData = await getLocalSalesData();

        if (localData) {
            onData?.(localData, "local");
        }
    } catch (error) {
        console.warn("Ошибка чтения локального кэша:", error);
    }

    try {
        const cloudData = await getSalesData();

        onData?.(cloudData, "cloud");

        return {
            documents: cloudData,
            source: "cloud",
            synced: true,
        };
    } catch (error) {
        const errorMessage =
            error instanceof Error
                ? error.message
                : "Не удалось синхронизировать продажи.";

        if (localData) {
            return {
                documents: localData,
                source: "local",
                synced: false,
                error: errorMessage,
            };
        }

        throw new Error(errorMessage, {
            cause: error,
        });
    }
};
