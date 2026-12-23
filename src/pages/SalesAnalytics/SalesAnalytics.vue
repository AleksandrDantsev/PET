
<script setup lang="ts">
import {
    NAlert,
    NButton,
    NDatePicker,
    NSelect,
    NSpin,
    NTag,
    NTooltip,
} from "naive-ui";

import SalesAnalyticsDataTable from "./SalesAnalyticsDataTable.vue";
import SalesAnalyticsModeSwitch from "./SalesAnalyticsModeSwitch.vue";
import { useSalesAnalytics } from "@/composables/useSalesAnalytics";

const analytics = useSalesAnalytics();

const {
    analyticsMode,
    selectedItem,
    selectedClient,
    dateFrom,
    dateTo,
    loading,
    syncing,
    error,
    dataSource,
    formatDate,
    formatNumber,
    formatMoney,
    formatInterval,
    formatChange,
    getChangeClass,
    analyticsDocuments,
    documentSearchOptions,
    selectedDocumentIndex,
    selectedSalesDocument,
    salesPeriod,
    salesPeriodLabel,
    resetPeriod,
    itemOptions,
    clientOptions,
    itemStat,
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
    clientHistory,
    clientTotalAmount,
    clientTotalQuantity,
    clientDocumentsCount,
    clientAverageCheck,
    clientFirstSaleDate,
    clientLastSaleDate,
    clientDaysSinceLastSale,
    clientPurchaseDates,
    clientAverageInterval,
    clientMedianInterval,
    clientActivityRatio,
    clientActivityLabel,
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
    clientComparison,
    clientAmountChange,
    clientQuantityChange,
    clientDocumentsChange,
    hasClientSales,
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
} = analytics;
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
            <SalesAnalyticsModeSwitch
                :mode="analyticsMode"
                @change="setMode"
            />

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

            <!-- DOCUMENT SEARCH -->

            <section
                v-if="analyticsDocuments.length"
                class="document-search"
            >
                <div class="document-search__header">
                    <div>
                        <h3>Поиск реализации</h3>
                        <span>
                            Поиск по номеру документа, дате или контрагенту
                        </span>
                    </div>

                    <NTag size="small" :bordered="false">
                        {{ documentSearchOptions.length }}
                    </NTag>
                </div>

                <NSelect
                    v-model:value="selectedDocumentIndex"
                    :options="documentSearchOptions"
                    filterable
                    clearable
                    placeholder="Введите номер или название реализации..."
                    size="small"
                    class="document-search__select"
                />

                <div
                    v-if="selectedSalesDocument"
                    class="document-card"
                >
                    <div class="document-card__header">
                        <div class="document-card__title">
                            <span>Реализация</span>
                            <strong>
                                {{ selectedSalesDocument.document || "Без номера" }}
                            </strong>
                        </div>

                        <NTag size="small" :bordered="false" type="success">
                            {{ formatDate(selectedSalesDocument.date) }}
                        </NTag>
                    </div>

                    <div class="document-card__info">
                        <div class="document-card__field">
                            <span>Контрагент</span>
                            <strong>
                                {{ selectedSalesDocument.counterparty || "—" }}
                            </strong>
                        </div>

                        <div class="document-card__field">
                            <span>Склад</span>
                            <strong>
                                {{ selectedSalesDocument.warehouse || "—" }}
                            </strong>
                        </div>

                        <div class="document-card__field">
                            <span>Общая сумма</span>
                            <strong>
                                {{ formatMoney(selectedSalesDocument.totalAmount) }}
                            </strong>
                        </div>

                        <div class="document-card__field">
                            <span>Общее количество</span>
                            <strong>
                                {{ formatNumber(selectedSalesDocument.totalQuantity) }} кор.
                            </strong>
                        </div>
                    </div>

                    <div class="document-card__items">
                        <div class="document-card__items-heading">
                            <h4>Состав реализации</h4>

                            <NTag size="small" :bordered="false">
                                {{ selectedSalesDocument.items.length }} поз.
                            </NTag>
                        </div>

                        <div class="document-items">
                            <div
                                v-for="(item, index) in selectedSalesDocument.items"
                                :key="`${item.name}-${index}`"
                                class="document-items__row"
                            >
                                <span class="document-items__index">
                                    {{ index + 1 }}
                                </span>

                                <span class="document-items__name">
                                    {{ item.name }}
                                </span>

                                <span class="document-items__quantity">
                                    {{ formatNumber(item.quantity) }} кор.
                                </span>

                                <strong class="document-items__amount">
                                    {{ formatMoney(item.amount) }}
                                </strong>
                            </div>

                            <div
                                v-if="!selectedSalesDocument.items.length"
                                class="document-items__empty"
                            >
                                В реализации нет товарных позиций.
                            </div>
                        </div>
                    </div>
                </div>
            </section>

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
                            <span class="kpi__label">Средняя цена (за кор.)</span>
                            <strong class="kpi__value">
                                {{ formatMoney(priceStats?.averagePrice ?? 0) }}
                            </strong>
                        </div>

                        <div class="kpi__item">
                            <span class="kpi__label">Постоянных клиентов (>=2 отгрузок)</span>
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
                                    <strong>{{ formatNumber(averageDocumentQuantity) + " кор." }}</strong>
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

                        <SalesAnalyticsDataTable
                            :columns="clientColumns"
                            :data="clientsStats"
                            :page-size="10"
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

                        <SalesAnalyticsDataTable
                            :columns="activityColumns"
                            :data="clientsActivity"
                            :page-size="10"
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

                        <SalesAnalyticsDataTable
                            :columns="coPurchaseColumns"
                            :data="coPurchaseStats"
                            :page-size="10"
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

                        <SalesAnalyticsDataTable
                            :columns="historyColumns"
                            :data="itemStat.history"
                            :page-size="15"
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

                        <SalesAnalyticsDataTable
                            :columns="clientOpportunityColumns"
                            :data="clientOpportunityRows"
                            :page-size="15"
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

                        <SalesAnalyticsDataTable
                            :columns="clientItemColumns"
                            :data="clientItems"
                            :page-size="10"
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

                        <SalesAnalyticsDataTable
                            :columns="clientCrossSellColumns"
                            :data="clientCrossSellStats"
                            :page-size="10"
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

                        <SalesAnalyticsDataTable
                            :columns="clientHistoryColumns"
                            :data="clientHistory"
                            :page-size="15"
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

/* DOCUMENT SEARCH */

.document-search {
    min-width: 0;
    padding: 14px 15px;
    margin-bottom: 16px;
    border: 1px solid var(--n-border-color, #e8e8e8);
    border-radius: 8px;
    background: var(--n-card-color, #fff);
}

.document-search__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 11px;
}

.document-search__header h3 {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    line-height: 1.4;
}

.document-search__header span {
    display: block;
    margin-top: 3px;
    font-size: 11px;
    color: var(--n-text-color-3, #999);
}

.document-search__select {
    width: 100%;
}

.document-search__select :deep(.n-base-selection-label) {
    font-size: 12px;
}

.document-card {
    min-width: 0;
    margin-top: 14px;
    padding-top: 14px;
    border-top: 1px solid var(--n-border-color, #e8e8e8);
}

.document-card__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 14px;
}

.document-card__title {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
}

.document-card__title span,
.document-card__field > span {
    font-size: 10px;
    color: var(--n-text-color-3, #999);
}

.document-card__title strong {
    font-size: 15px;
    font-weight: 600;
    overflow-wrap: anywhere;
}

.document-card__info {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 1px;
    overflow: hidden;
    border: 1px solid var(--n-border-color, #e8e8e8);
    border-radius: 6px;
    background: var(--n-border-color, #e8e8e8);
}

.document-card__field {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 7px;
    min-width: 0;
    min-height: 65px;
    padding: 10px 12px;
    background: var(--n-card-color, #fff);
}

.document-card__field strong {
    font-size: 12px;
    line-height: 1.4;
    font-weight: 600;
    overflow-wrap: anywhere;
    font-variant-numeric: tabular-nums;
}

.document-card__items {
    margin-top: 15px;
}

.document-card__items-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 9px;
}

.document-card__items-heading h4 {
    margin: 0;
    font-size: 12px;
    font-weight: 600;
}

.document-items {
    display: flex;
    flex-direction: column;
    min-width: 0;
}

.document-items__row {
    display: grid;
    grid-template-columns: 25px minmax(0, 1fr) 110px 130px;
    align-items: center;
    gap: 10px;
    min-width: 0;
    padding: 9px 5px;
    border-bottom: 1px solid var(--n-border-color, #e8e8e8);
}

.document-items__row:last-child {
    border-bottom: 0;
}

.document-items__index {
    font-size: 10px;
    color: var(--n-text-color-3, #999);
    font-variant-numeric: tabular-nums;
}

.document-items__name {
    min-width: 0;
    font-size: 11px;
    line-height: 1.45;
    overflow-wrap: anywhere;
}

.document-items__quantity {
    font-size: 11px;
    color: var(--n-text-color-2, #666);
    text-align: right;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
}

.document-items__amount {
    font-size: 11px;
    font-weight: 600;
    text-align: right;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
}

.document-items__empty {
    padding: 18px 5px;
    font-size: 11px;
    text-align: center;
    color: var(--n-text-color-3, #999);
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

    .document-card__info {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .document-items__row {
        grid-template-columns: 20px minmax(0, 1fr) auto;
        gap: 7px;
    }

    .document-items__quantity {
        grid-column: 2;
        text-align: left;
        font-size: 10px;
    }

    .document-items__amount {
        grid-column: 3;
        grid-row: 1 / 3;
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
