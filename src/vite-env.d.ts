
/// <reference types="vite/client" />

import type { IGoogleTableData } from "./types/TableSheetData";

declare global {
    interface Window {
        electronAPI: {
            // Google Sheets
            getSheet(range: string): Promise<IGoogleTableData>;

            getSheetValuesById(
                id: string | number,
            ): Promise<IGoogleTableData>;

            getSheetsGID(): Promise<IGoogleTableData>;

            appendToGoogleSheet(
                sheetId: number | string,
                data: Record<string, string | number>,
                requiredColumn: string,
                spreadsheetId?: string,
            ): Promise<IGoogleTableData>;

            // Backup
            hasDailyBackup(): Promise<boolean>;

            saveDailyBackup(content: string): Promise<{
                created: boolean;
                filePath: string;
            }>;

            // Sales Cache
            getSalesCache(): Promise<string | null>;

            saveSalesCache(content: string): Promise<void>;
        };
    }
}

export {};
