
import {
    app,
    BrowserWindow,
    dialog,
    Menu,
    ipcMain,
} from "electron";

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import "./ipc/google.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BACKUP_FOLDER = "backups";

// -----------------------------------------------------------------------------
// Backup
// -----------------------------------------------------------------------------

function getLocalDateString(): string {
    const date = new Date();

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

function getDailyBackupPath(): string {
    return path.join(
        app.getPath("userData"),
        BACKUP_FOLDER,
        `rp-equiv-backup-${getLocalDateString()}.json`,
    );
}

function isFileAlreadyExists(error: unknown): boolean {
    return (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "EEXIST"
    );
}

ipcMain.handle("backup:has-daily", async () => {
    const filePath = getDailyBackupPath();

    try {
        await fs.access(filePath);
        return true;
    } catch (error) {
        if (
            typeof error === "object" &&
            error !== null &&
            "code" in error &&
            error.code === "ENOENT"
        ) {
            return false;
        }

        throw error;
    }
});

ipcMain.handle(
    "backup:save-daily",
    async (_event, content: string) => {
        if (typeof content !== "string") {
            throw new Error(
                "Некорректные данные резервной копии.",
            );
        }

        const backup: unknown = JSON.parse(content);

        const requiredTables = [
            "general_comments",
            "client_comments",
            "hidden_rows",
            "row_tests",
        ];

        if (
            typeof backup !== "object" ||
            backup === null ||
            !requiredTables.every(
                table =>
                    table in backup &&
                    Array.isArray(
                        (backup as Record<string, unknown>)[table],
                    ),
            )
        ) {
            throw new Error(
                "Неверная структура резервной копии.",
            );
        }

        const filePath = getDailyBackupPath();
        const directory = path.dirname(filePath);

        await fs.mkdir(directory, {
            recursive: true,
        });

        try {
            await fs.writeFile(filePath, content, {
                encoding: "utf8",
                flag: "wx",
            });

            return {
                created: true,
                filePath,
            };
        } catch (error) {
            if (isFileAlreadyExists(error)) {
                return {
                    created: false,
                    filePath,
                };
            }

            throw error;
        }
    },
);

// -----------------------------------------------------------------------------
// Sales Cache
// -----------------------------------------------------------------------------

function getSalesCachePath(): string {
    return path.join(
        app.getPath("userData"),
        "sales-cache",
        "sales.json",
    );
}

ipcMain.handle("sales-cache:get", async () => {
    const filePath = getSalesCachePath();

    try {
        return await fs.readFile(filePath, "utf8");
    } catch (error) {
        if (
            typeof error === "object" &&
            error !== null &&
            "code" in error &&
            error.code === "ENOENT"
        ) {
            return null;
        }

        throw error;
    }
});

ipcMain.handle(
    "sales-cache:save",
    async (_event, content: string) => {
        if (typeof content !== "string") {
            throw new Error("Некорректные данные кэша продаж.");
        }

        const parsed: unknown = JSON.parse(content);

        if (
            !Array.isArray(parsed) ||
            !parsed.every(
                item =>
                    typeof item === "object" &&
                    item !== null &&
                    typeof item.date === "string" &&
                    typeof item.document === "string" &&
                    typeof item.counterparty === "string" &&
                    typeof item.totalAmount === "number" &&
                    typeof item.totalQuantity === "number" &&
                    Array.isArray(item.items),
            )
        ) {
            throw new Error("Некорректная структура данных продаж.");
        }

        const filePath = getSalesCachePath();
        const directory = path.dirname(filePath);
        const temporaryPath = `${filePath}.tmp`;

        await fs.mkdir(directory, {
            recursive: true,
        });

        try {
            await fs.writeFile(temporaryPath, content, "utf8");
            await fs.rename(temporaryPath, filePath);
        } catch (error) {
            await fs.rm(temporaryPath, { force: true });
            throw error;
        }
    },
);

// -----------------------------------------------------------------------------
// Google Credentials
// -----------------------------------------------------------------------------

function getCredentialsPath(): string {
    return path.join(
        app.getPath("userData"),
        "credentials",
        "service-account.json",
    );
}

async function validateCredentials(
    content: string,
): Promise<void> {
    const credentials: unknown = JSON.parse(content);

    if (
        typeof credentials !== "object" ||
        credentials === null ||
        !("client_email" in credentials) ||
        !("private_key" in credentials) ||
        typeof credentials.client_email !== "string" ||
        typeof credentials.private_key !== "string"
    ) {
        throw new Error(
            "Файл не содержит корректные данные сервисного аккаунта Google.",
        );
    }
}

async function ensureGoogleCredentials(): Promise<boolean> {
    const credentialsPath = getCredentialsPath();

    await fs.mkdir(path.dirname(credentialsPath), {
        recursive: true,
    });

    if (!app.isPackaged) {
        const developmentPath = path.join(
            process.cwd(),
            "credentials",
            "service-account.json",
        );

        try {
            await fs.access(credentialsPath);
        } catch {
            try {
                const content = await fs.readFile(
                    developmentPath,
                    "utf8",
                );

                await validateCredentials(content);

                await fs.writeFile(
                    credentialsPath,
                    content,
                    "utf8",
                );
            } catch {
                // Если файла нет, предложим выбрать его вручную.
            }
        }
    }

    try {
        const content = await fs.readFile(
            credentialsPath,
            "utf8",
        );

        await validateCredentials(content);

        return true;
    } catch {
        // Файл отсутствует или не прошёл проверку.
    }

    while (true) {
        const result = await dialog.showOpenDialog({
            title: "Выберите service-account.json",
            properties: ["openFile"],
            filters: [
                {
                    name: "JSON",
                    extensions: ["json"],
                },
            ],
        });

        if (result.canceled || !result.filePaths[0]) {
            await dialog.showMessageBox({
                type: "warning",
                title: "Настройка не завершена",
                message:
                    "Без ключа сервисного аккаунта Google приложение не сможет загружать таблицы.",
            });

            return false;
        }

        try {
            const content = await fs.readFile(
                result.filePaths[0],
                "utf8",
            );

            await validateCredentials(content);

            await fs.writeFile(credentialsPath, content, {
                encoding: "utf8",
                mode: 0o600,
            });

            return true;
        } catch (error) {
            await dialog.showMessageBox({
                type: "error",
                title: "Ошибка credentials",
                message:
                    error instanceof Error
                        ? error.message
                        : String(error),
            });
        }
    }
}

// -----------------------------------------------------------------------------
// Window
// -----------------------------------------------------------------------------

function createWindow(): void {
    const win = new BrowserWindow({
        title: "RP Equiv",
        width: 1100,
        height: 700,
        icon: path.join(
            process.cwd(),
            "src/assets/images/icon.ico",
        ),
        webPreferences: {
            preload: path.join(
                __dirname,
                "../../preload/index.js",
            ),
            contextIsolation: true,
            nodeIntegration: false,
        },
    });

    win.maximize();

    const contextMenu = Menu.buildFromTemplate([
        {
            label: "Перезагрузить",
            click: () => {
                win.webContents.reload();
            },
        },
        {
            label: "Отменить",
            role: "undo",
        },
        { type: "separator" },
        { role: "copy", label: "Копировать" },
        { role: "paste", label: "Вставить" },
        { role: "cut", label: "Вырезать" },
        { role: "selectAll", label: "Выделить всё" },
        { type: "separator" },
        { type: "separator" },
        {
            label: "Открыть DevTools",
            click: () => win.webContents.openDevTools(),
        },
        {
            label: "О приложении",
            click: () => {
                dialog.showMessageBox(win, {
                    type: "info",
                    title: "О приложении",
                    message: "PET App",
                    detail: `Версия: ${app.getVersion()}\nElectron: ${process.versions.electron}\nChrome: ${process.versions.chrome}`,
                    buttons: ["OK"],
                });
            },
        },
    ]);

    win.webContents.on("context-menu", (_event, params) => {
        contextMenu.popup({
            window: win,
            ...(params.isEditable ? {} : {}),
        });
    });

    if (app.isPackaged) {
        win.loadFile(
            path.join(app.getAppPath(), "dist", "index.html"),
        );
    } else {
        win.loadURL("http://localhost:5173");
    }
}

// -----------------------------------------------------------------------------
// Application lifecycle
// -----------------------------------------------------------------------------

app.whenReady().then(async () => {
    try {
        const credentialsReady =
            await ensureGoogleCredentials();

        if (!credentialsReady) {
            app.quit();
            return;
        }

        createWindow();

        app.on("activate", () => {
            if (BrowserWindow.getAllWindows().length === 0) {
                createWindow();
            }
        });
    } catch (error) {
        dialog.showErrorBox(
            "Ошибка запуска приложения",
            error instanceof Error
                ? error.message
                : String(error),
        );

        app.quit();
    }
});

app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
        app.quit();
    }
});
