
import { supabase } from "@/services/supabase/client";

const PAGE_SIZE = 1000;

export type UserDataBackup = {
    schemaVersion: 1;
    exportedAt: string;
    general_comments: Record<string, unknown>[];
    client_comments: Record<string, unknown>[];
    hidden_rows: Record<string, unknown>[];
    row_tests: Record<string, unknown>[];
};

type BackupResult = {
    created: boolean;
    filePath?: string;
};

async function fetchAllRows<T>(
    fetchPage: (
        from: number,
        to: number,
    ) => PromiseLike<{
        data: T[] | null;
        error: { message: string } | null;
    }>,
): Promise<T[]> {
    const rows: T[] = [];
    let from = 0;

    while (true) {
        const { data, error } = await fetchPage(
            from,
            from + PAGE_SIZE - 1,
        );

        if (error) throw error;

        const page = data ?? [];

        rows.push(...page);

        if (page.length < PAGE_SIZE) break;

        from += PAGE_SIZE;
    }

    return rows;
}

export async function exportUserData(): Promise<UserDataBackup> {
    const [
        general_comments,
        client_comments,
        hidden_rows,
        row_tests,
    ] = await Promise.all([
        fetchAllRows<Record<string, unknown>>(
            (from, to) =>
                supabase
                    .from("general_comments")
                    .select("*")
                    .range(from, to),
        ),

        fetchAllRows<Record<string, unknown>>(
            (from, to) =>
                supabase
                    .from("client_comments")
                    .select("*")
                    .range(from, to),
        ),

        fetchAllRows<Record<string, unknown>>(
            (from, to) =>
                supabase
                    .from("hidden_rows")
                    .select("*")
                    .range(from, to),
        ),

        fetchAllRows<Record<string, unknown>>(
            (from, to) =>
                supabase
                    .from("row_tests")
                    .select("*")
                    .range(from, to),
        ),
    ]);

    return {
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        general_comments,
        client_comments,
        hidden_rows,
        row_tests,
    };
}

export async function createDailyBackup(): Promise<BackupResult> {
    // Проверяем наличие сегодняшней копии.
    const backupExists =
        await window.electronAPI.hasDailyBackup();

    if (backupExists) {
        console.info(
            "Резервная копия за сегодня уже существует.",
        );

        return {
            created: false,
        };
    }

    // Получаем актуальные данные из Supabase.
    const backup = await exportUserData();

    // Сохраняем JSON на компьютере.
    const result = await window.electronAPI.saveDailyBackup(
        JSON.stringify(backup, null, 4),
    );

    if (result.created) {
        console.info(
            "Резервная копия создана:",
            result.filePath,
        );
    }

    return result;
}
