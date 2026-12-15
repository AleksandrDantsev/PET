
import { ref, onUnmounted } from "vue";
import { useNotification } from "naive-ui";

import { api } from "@/api/api";
import type { IGoogleTableData } from "@/types/TableSheetData";
import { ID_LIST } from "@/configs/ID_LIST";
import { LocalStorage } from "@/utils/localStorage";
import { reportAppError } from "@/utils/appErrors";

import {
    CONFIG_DATA_STORAGE_KEY,
    ACTUAL_DATA_STORAGE_KEY,
    INTERCHANGEABLE_DATA_STORAGE_KEY,
    initializeConfig,
} from "@/configs/CONFIG_CONST";

const CHECK_INTERVAL = 120_000;

export const useGoogleSheets = () => {
    const notification = useNotification();

    const actualData = ref<IGoogleTableData | null>(null);
    const interchangeableData = ref<IGoogleTableData | null>(null);

    let intervalId: ReturnType<typeof setInterval> | null = null;
    let isChecking = false;
    let isStarted = false;
    let hasActiveSyncError = false;

    const isLoading = ref(false);

    function hasDataChanged(
        previous: IGoogleTableData | null,
        current: IGoogleTableData,
    ): boolean {
        return JSON.stringify(previous) !== JSON.stringify(current);
    }

    async function loadGoogleSheets() {
        if (isChecking) return;

        isChecking = true;

        let hasUpdates = false;

        const failedSheets: string[] = [];
        const errors: unknown[] = [];

        try {
            const [
                actualDataFromApi,
                configDataFromApi,
                interchangeableDataFromApi,
            ] = await Promise.all([
                api.google.getSheetValuesById(ID_LIST.actual).catch(error => {
                    failedSheets.push("недопроданного");
                    errors.push(error);
                    return null;
                }),

                api.google.getSheetValuesById(ID_LIST.config).catch(error => {
                    failedSheets.push("конфигурации");
                    errors.push(error);
                    return null;
                }),

                api.google.getSheetValuesById(ID_LIST.interchangeable).catch(error => {
                    failedSheets.push("потребностей клиентов");
                    errors.push(error);
                    return null;
                }),
            ]);

            if (actualDataFromApi) {
                const savedActualData =
                    LocalStorage.get<IGoogleTableData>(
                        ACTUAL_DATA_STORAGE_KEY,
                    );

                const changed =
                    savedActualData != null &&
                    hasDataChanged(savedActualData, actualDataFromApi);

                if (savedActualData == null || changed) {
                    actualData.value = actualDataFromApi;

                    LocalStorage.save(
                        ACTUAL_DATA_STORAGE_KEY,
                        actualDataFromApi,
                    );

                    if (changed) hasUpdates = true;
                } else {
                    actualData.value = savedActualData;
                }
            }

            const savedConfigData =
                LocalStorage.get<IGoogleTableData>(
                    CONFIG_DATA_STORAGE_KEY,
                );

            const configForApp =
                configDataFromApi ?? savedConfigData;

            if (configForApp) {
                try {
                    initializeConfig(configForApp);

                    if (configDataFromApi) {
                        const changed =
                            savedConfigData != null &&
                            hasDataChanged(
                                savedConfigData,
                                configDataFromApi,
                            );

                        if (savedConfigData == null || changed) {
                            LocalStorage.save(
                                CONFIG_DATA_STORAGE_KEY,
                                configDataFromApi,
                            );

                            if (changed) hasUpdates = true;
                        }
                    }
                } catch (error) {
                    reportAppError(
                        "Ошибка обработки конфигурации Google Sheets",
                        error,
                    );
                }
            }

            if (interchangeableDataFromApi) {
                const savedInterchangeableData =
                    LocalStorage.get<IGoogleTableData>(
                        INTERCHANGEABLE_DATA_STORAGE_KEY,
                    );

                const changed =
                    savedInterchangeableData != null &&
                    hasDataChanged(
                        savedInterchangeableData,
                        interchangeableDataFromApi,
                    );

                if (savedInterchangeableData == null || changed) {
                    interchangeableData.value =
                        interchangeableDataFromApi;

                    LocalStorage.save(
                        INTERCHANGEABLE_DATA_STORAGE_KEY,
                        interchangeableDataFromApi,
                    );

                    if (changed) hasUpdates = true;
                } else {
                    interchangeableData.value = savedInterchangeableData;
                }
            }

            if (failedSheets.length > 0) {
                console.error(
                    "[Google Sheets] Ошибки загрузки:",
                    errors,
                );

                if (!hasActiveSyncError) {
                    notification.error({
                        title: "Ошибка получения данных",
                        content:
                            "Не удалось загрузить: " +
                            failedSheets.join(", "),
                        duration: 4000,
                        closable: false,
                    });
                }

                hasActiveSyncError = true;
                return;
            }

            hasActiveSyncError = false;

            if (hasUpdates) {
                console.log(
                    `Данные в Local Storage обновлены. Интервал проверки: ${CHECK_INTERVAL / 60_000} мин.`,
                );

                notification.success({
                    title: "Данные обновлены",
                    duration: 2000,
                    closable: false,
                });
            }
        } finally {
            isChecking = false;
        }
    }

    async function startApp() {
        if (isStarted) return;

        isStarted = true;

        window.scrollTo(0, 0);

        const savedActualData =
            LocalStorage.get<IGoogleTableData>(
                ACTUAL_DATA_STORAGE_KEY,
            );

        const savedInterchangeableData =
            LocalStorage.get<IGoogleTableData>(
                INTERCHANGEABLE_DATA_STORAGE_KEY,
            );

        const savedConfigData =
            LocalStorage.get<IGoogleTableData>(
                CONFIG_DATA_STORAGE_KEY,
            );

        if (savedActualData) {
            actualData.value = savedActualData;
        }

        if (savedInterchangeableData) {
            interchangeableData.value = savedInterchangeableData;
        }

        if (savedConfigData) {
            try {
                initializeConfig(savedConfigData);
            } catch (error) {
                reportAppError(
                    "Ошибка загрузки локальной конфигурации",
                    error,
                );
            }
        }

        isLoading.value = false;

        // void loadGoogleSheets().catch(error => {
        //     reportAppError(
        //         "Ошибка первоначального обновления Google Sheets",
        //         error,
        //     );
        // });

        // intervalId = setInterval(() => {
        //     void loadGoogleSheets().catch(error => {
        //         reportAppError(
        //             "Ошибка автоматического обновления Google Sheets",
        //             error,
        //         );
        //     });

        //     console.log(
        //         `Проверка обновлений. Интервал: ${CHECK_INTERVAL / 60_000} мин.`,
        //     );
        // }, CHECK_INTERVAL);
    }

    function stopApp() {
        if (intervalId !== null) {
            clearInterval(intervalId);
            intervalId = null;
        }

        isStarted = false;
    }

    onUnmounted(stopApp);

    return {
        actualData,
        interchangeableData,
        startApp,
        stopApp,
        isLoading,
        loadGoogleSheets,
    };
};
