
/// <reference types="vite/client" />

import type { IGoogleTableData } from "./types/TableSheetData";

interface ImportMetaEnv {
    readonly VITE_SUPABASE_URL: string;
    readonly VITE_SUPABASE_PUBLISHABLE_KEY: string;
}

interface ImportMeta {
    readonly env: ImportMetaEnv;
}

declare global {
    interface Window {
        electronAPI: {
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

            hasDailyBackup(): Promise<boolean>;

            saveDailyBackup(content: string): Promise<{
                created: boolean;
                filePath: string;
            }>;
        };
    }
}

export {};
