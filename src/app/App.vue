<script setup lang="ts">
import { onMounted } from "vue";
import { provideAccess } from "@/composables/useAcces";
import { computed } from "vue";
import { RouterView } from "vue-router";

import { useAppAuthorization } from "@/composables/useAppAuthorization";
import { useAppReload } from "@/composables/useAppReload";

import {
    getUniqueItemsByClient,
    getItemSalesHistory,
    getItemSalesByDate,
    getItemSalesStat,
    getClientItemSales,
    getUniqueItems,
    getSalesSummary,
    getSalesPeriod,
} from "@/utils/parse/sales/salesAnalytics";

import {
    NConfigProvider,
    NMessageProvider,
    NNotificationProvider,
    NGlobalStyle,
    ruRU,
} from "naive-ui";

import { themeOverrides } from "@/theme/naiveTheme";
import { parseSalesExcel } from "@/utils/parseSalesExcel";
import { getLocalSalesData, syncSalesData } from "@/services/supabase/salesStorage";

const { authorizedDepartment } = useAppAuthorization();

provideAccess(
    computed(() => authorizedDepartment.value ?? "procurement"),
);

onMounted(async () => {
    try {

        // 1. Уникальные товары каждого клиента
// const clients = getUniqueItemsByClient(result);

// console.log("ТОВАРЫ КАЖДОГО КЛИЕНТА:");
// console.dir(clients, { depth: null });

// // 2. Все уникальные товары
// const uniqueItems = getUniqueItems(result);

// console.log("УНИКАЛЬНЫЕ ТОВАРЫ:");
// console.table(uniqueItems);

// // 3. История продаж конкретного товара
// const itemHistory = getItemSalesHistory(
//     result,
//     "Ручка синяя РПБ-38 НР (767) ЕК",
// );

// console.log("ИСТОРИЯ ПРОДАЖ ТОВАРА:");
// console.table(itemHistory);

// // 4. Продажи товара по датам
// const itemByDate = getItemSalesByDate(
//     result,
//     "Ручка синяя РПБ-38 НР (767) ЕК",
// );

// console.log("ПРОДАЖИ ПО ДАТАМ:");
// console.dir(itemByDate, { depth: null });

// // 5. Полная статистика товара
// const itemStat = getItemSalesStat(
//     result,
//     "Ручка синяя РПБ-38 НР (767) ЕК",
// );

// console.log("СТАТИСТИКА ТОВАРА:");
// console.dir(itemStat, { depth: null });

// // 6. Продажи товара конкретному клиенту
// const clientHistory = getClientItemSales(
//     result,
//     "!ИНВЕНТАРИЗАЦИЯ",
//     "Ручка синяя РПБ-38 НР (767) ЕК",
// );

// console.log("ИСТОРИЯ ПРОДАЖ КЛИЕНТУ:");
// console.table(clientHistory);

// // 7. Общая статистика
// const summary = getSalesSummary(result);

// console.log("ОБЩАЯ СТАТИСТИКА:");
// console.table(summary);

// const period = getSalesPeriod(result);

// console.log("Период продаж:", period);

        const testCache = async () => {
            const result = await syncSalesData();

            console.log("Результат синхронизации:", result);
        };

        testCache();

    } catch (error) {
        console.error("Ошибка парсинга Excel:", error);
    }
});

useAppReload();
</script>

<template>
    <n-config-provider
        :theme-overrides="themeOverrides"
        :locale="ruRU"
    >
        <n-notification-provider placement="bottom-right">
            <n-message-provider
                to="body"
                :container-style="{ zIndex: 99999999 }"
            >
                <n-global-style />

                <RouterView />
            </n-message-provider>
        </n-notification-provider>
    </n-config-provider>
</template>
<style lang="scss">
* {
    font-family: Inter,
    "Segoe UI",
    "Roboto",
    Helvetica,
    Arial,
    sans-serif;
}

body {
    font-variant-numeric: tabular-nums;
    scrollbar-gutter: stable;
}

$minWidthTooltip: 500px;

.n-tooltip {
    max-width: min($minWidthTooltip, calc(100vw - 24px)) !important;
    box-sizing: border-box;
    font-size: 12px !important;
    white-space: pre-line !important;
    overflow-wrap: anywhere !important;
    word-break: break-word;
    line-height: 1.4;
}

.n-popconfirm .n-popconfirm__content {
    font-size: 11px;
}

.n-popconfirm .n-popconfirm__action {
    margin-top: 6px;
    gap: 4px;
}

.n-popconfirm .n-button {
    height: 22px;
    min-height: 22px;
    padding: 0 7px;
    font-size: 12px;
}

::selection {
    background-color: #254f8554;
    color: white;
}
</style>