
<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { NAutoComplete, NEmpty } from "naive-ui";
import { exportSearchResults as exportToExcel } from "@/utils/exportSearchResults";
import type {
    DataObject,
    IGoogleTableData,
} from "@/types/TableSheetData";

import { dataToObjects } from "@/helpers/dataHandlers";
import { check } from "@/helpers/checkInterchangeablePositions";
import { ih } from "@/helpers/interchangeableFilters";

import { CONST_TITLES } from "@/configs/CONFIG_CONST";
import { normalizeForSorting } from "@/utils/normalize";

import ClientDemandCard from "./ClientDemandCard.vue";


const {
    CONTRAGENT,
    BRANCH_DELIVERY,
    MANAGER,
    TYPE_OF_PRODUCT,
    STANDARD,
    WEIGHT_FROM,
    WEIGHT_TO,
    PRIMARY_COLOR,
    INTERCHANGEABLE_COLORS,
    POSSIBLE_COLORS,
} = CONST_TITLES;

const ALL_TYPES = "Все";

const CLIENT_NOMENCLATURES_TITLE =
    "Номенклатуры которые берет клиент (разделитель ; )";

type MatchType = "exact" | "interchangeable";

type DemandSearchResult = {
    demand: DataObject;
    matchType: MatchType;
    score: number;
    index: number;
};

type FilterOption = {
    label: string;
    value: string;
    count: number;
};

const props = defineProps<{
    interchangeableData: IGoogleTableData | null;
}>();

const searchQuery = ref("");
const selectedContragent = ref<string | null>(null);

const selectedType = ref(ALL_TYPES);
const selectedStandard = ref(ALL_TYPES);

const demandObjects = computed<DataObject[]>(() => {
    if (!props.interchangeableData) return [];

    return dataToObjects(props.interchangeableData);
});

const searchQueryTrimmed = computed(() => searchQuery.value.trim());

const normalizedSearchQuery = computed(() =>
    normalizeForSorting(searchQueryTrimmed.value),
);

const contragentNames = computed(() => {
    const names = new Set<string>();

    for (const demand of demandObjects.value) {
        const name = getString(demand[CONTRAGENT]).trim();

        if (name) names.add(name);
    }

    return [...names].sort(compareNames);
});

function getString(value: unknown): string {
    return value == null ? "" : String(value);
}

function formatInfo(value: unknown): string {
    return getString(value).trim() || "Не указано";
}

function normalizeNomenclature(value: string): string {
    return ih.normalize(value);
}

function getClientNomenclatures(value: unknown): string[] {
    if (value == null || value === "") return [];

    return getString(value)
        .split(";")
        .map(item => item.trim())
        .filter(Boolean);
}

function getClientNomenclaturesForDemand(
    demand: DataObject,
): string[] {
    return getClientNomenclatures(
        demand[CLIENT_NOMENCLATURES_TITLE],
    );
}

function handleExport(): void {
    exportToExcel(
        searchResults.value,
        searchQueryTrimmed.value,
    );
}

function isExactNomenclatureMatch(
    demand: DataObject,
    normalizedSearchNomenclature: string,
): boolean {
    if (!normalizedSearchNomenclature) return false;

    return getClientNomenclaturesForDemand(demand).some(
        nomenclature =>
            normalizeNomenclature(nomenclature) ===
            normalizedSearchNomenclature,
    );
}

function compareNames(a: string, b: string): number {
    return normalizeForSorting(a).localeCompare(
        normalizeForSorting(b),
        "ru",
        { sensitivity: "base" },
    );
}

function compareClientSearchResults(a: string, b: string): number {
    const query = normalizedSearchQuery.value;

    const aNormalized = normalizeForSorting(a);
    const bNormalized = normalizeForSorting(b);

    const aExact = aNormalized === query;
    const bExact = bNormalized === query;

    if (aExact !== bExact) {
        return aExact ? -1 : 1;
    }

    return compareNames(a, b);
}

const matchingClientNames = computed(() => {
    const query = normalizedSearchQuery.value;

    if (!query) return [];

    return contragentNames.value
        .filter(name =>
            normalizeForSorting(name).includes(query),
        )
        .sort(compareClientSearchResults)
        .slice(0, 20);
});

const clientAutocompleteOptions = computed(() => {
    const names = normalizedSearchQuery.value
        ? matchingClientNames.value
        : contragentNames.value.slice(0, 20);

    return names.map(name => ({
        label: name,
        value: name,
    }));
});

const clientMatches = computed(() => {
    if (!searchQueryTrimmed.value || selectedContragent.value) {
        return [];
    }

    return matchingClientNames.value;
});

const clientDemands = computed<DataObject[]>(() => {
    const contragent = selectedContragent.value;

    if (!contragent) return [];

    return demandObjects.value.filter(demand =>
        check.checkContragent(
            getString(demand[CONTRAGENT]),
            contragent,
        ),
    );
});

const clientInfo = computed(() => {
    const [firstDemand] = clientDemands.value;

    if (!firstDemand) return null;

    const {
        [CONTRAGENT]: contragent,
        [BRANCH_DELIVERY]: branch,
        [MANAGER]: manager,
    } = firstDemand;

    return {
        contragent,
        branch,
        manager,
    };
});

function getUniqueValues(
    demands: DataObject[],
    field: string,
    numeric = false,
): string[] {
    const values = new Set<string>();

    for (const demand of demands) {
        const value = getString(demand[field]).trim();

        if (value) values.add(value);
    }

    return [...values].sort((a, b) =>
        a.localeCompare(b, "ru", { numeric }),
    );
}

const productTypes = computed(() =>
    getUniqueValues(clientDemands.value, TYPE_OF_PRODUCT),
);

const productStandards = computed(() =>
    getUniqueValues(clientDemands.value, STANDARD, true),
);

function createFilterOptions(
    values: string[],
    field: string,
): FilterOption[] {
    const counts = new Map<string, number>();

    for (const demand of clientDemands.value) {
        const value = getString(demand[field]).trim();

        if (!value) continue;

        counts.set(value, (counts.get(value) ?? 0) + 1);
    }

    return [
        {
            label: ALL_TYPES,
            value: ALL_TYPES,
            count: clientDemands.value.length,
        },
        ...values.map(value => ({
            label: value,
            value,
            count: counts.get(value) ?? 0,
        })),
    ];
}

const typeOptions = computed(() =>
    createFilterOptions(productTypes.value, TYPE_OF_PRODUCT),
);

const standardOptions = computed(() =>
    createFilterOptions(productStandards.value, STANDARD),
);

const filteredDemands = computed(() => {
    return clientDemands.value.filter(demand => {
        const type = getString(demand[TYPE_OF_PRODUCT]).trim();
        const standard = getString(demand[STANDARD]).trim();

        const matchesType =
            selectedType.value === ALL_TYPES ||
            type === selectedType.value;

        const matchesStandard =
            selectedStandard.value === ALL_TYPES ||
            standard === selectedStandard.value;

        return matchesType && matchesStandard;
    });
});

function getInterchangeableScore(
    demand: DataObject,
    description: ReturnType<typeof ih.getDescriptionProduct>,
): number {
    const demandStandard = normalizeNomenclature(
        getString(demand[STANDARD]).trim(),
    );

    const hasExactStandard = (description?.standard ?? []).some(
        standard =>
            normalizeNomenclature(getString(standard)) === demandStandard,
    );

    return hasExactStandard ? 100 : 0;
}

function matchesInterchangeableDemand(
    demand: DataObject,
    description: NonNullable<
        ReturnType<typeof ih.getDescriptionProduct>
    >,
): boolean {
    const { type, standard, grams, color } = description;

    if (!type) return false;

    const matchesType = check.checkType(
        getString(demand[TYPE_OF_PRODUCT]),
        type,
    );

    if (!matchesType) return false;

    const matchesStandard = check.checkStandart(
        getString(demand[STANDARD]),
        standard,
    );

    if (!matchesStandard) return false;

    if (type === "преформа") {
        const matchesGrams = check.checkGrams(
            {
                from: getString(demand[WEIGHT_FROM]),
                to: getString(demand[WEIGHT_TO]),
            },
            grams,
        );

        if (!matchesGrams) return false;
    }

    return check.checkIncludeColors(
        color,
        [
            getString(demand[PRIMARY_COLOR]),
            getString(demand[INTERCHANGEABLE_COLORS]),
            getString(demand[POSSIBLE_COLORS]),
        ],
    );
}

const searchResults = computed<DemandSearchResult[]>(() => {
    const query = searchQueryTrimmed.value;

    if (!query || selectedContragent.value) return [];

    const normalizedQuery = normalizeNomenclature(query);
    const description = ih.getDescriptionProduct(query);

    const exactMatches: DemandSearchResult[] = [];
    const interchangeableMatches: DemandSearchResult[] = [];

    demandObjects.value.forEach((demand, index) => {
        const isExactMatch = isExactNomenclatureMatch(
            demand,
            normalizedQuery,
        );

        if (isExactMatch) {
            exactMatches.push({
                demand,
                matchType: "exact",
                score: 10000,
                index,
            });

            return;
        }

        if (
            !description ||
            !matchesInterchangeableDemand(demand, description)
        ) {
            return;
        }

        interchangeableMatches.push({
            demand,
            matchType: "interchangeable",
            score: getInterchangeableScore(demand, description),
            index,
        });
    });

    interchangeableMatches.sort(
        (a, b) => b.score - a.score || a.index - b.index,
    );

    return [...exactMatches, ...interchangeableMatches];
});

const exactMatchesCount = computed(() =>
    searchResults.value.filter(
        ({ matchType }) => matchType === "exact",
    ).length,
);

const interchangeableMatchesCount = computed(() =>
    searchResults.value.filter(
        ({ matchType }) => matchType === "interchangeable",
    ).length,
);

const hasSearchResults = computed(
    () =>
        clientMatches.value.length > 0 ||
        searchResults.value.length > 0,
);


function clearSearch(): void {
    searchQuery.value = "";
    selectedContragent.value = null;
}

function handleSearchInput(value: string): void {
    searchQuery.value = value;
    selectedContragent.value = null;
}

function selectClient(name: string): void {
    selectedContragent.value = name;
    searchQuery.value = name;
}

function resetFilters(): void {
    selectedType.value = ALL_TYPES;
    selectedStandard.value = ALL_TYPES;
}

watch(selectedContragent, resetFilters);
</script>

<template>
    <main class="client-demands-page">
        <header class="page-header">
            <div class="page-header__top">
                <div class="page-heading">
                    <span class="page-heading__eyebrow">
                        КЛИЕНТСКАЯ БАЗА
                    </span>

                    <h1>Потребности клиентов</h1>

                    <p>
                        Поиск клиентов и подбор совместимых номенклатур
                    </p>
                </div>

                <div class="page-header__counter">
                    <span class="page-header__counter-value">
                        {{ contragentNames.length }}
                    </span>
                    <span class="page-header__counter-label">
                        клиентов в базе
                    </span>
                </div>
            </div>

            <div class="search-area">
                <div class="search-field">
                    <svg
                        class="search-field__icon"
                        viewBox="0 0 24 24"
                        fill="none"
                        aria-hidden="true"
                    >
                        <circle
                            cx="10.8"
                            cy="10.8"
                            r="6.3"
                            stroke="currentColor"
                            stroke-width="1.7"
                        />
                        <path
                            d="M15.5 15.5L20 20"
                            stroke="currentColor"
                            stroke-width="1.7"
                            stroke-linecap="round"
                        />
                    </svg>

                    <n-auto-complete
                        :value="searchQuery"
                        :options="clientAutocompleteOptions"
                        placeholder="Введите название клиента или номенклатуру..."
                        :input-props="{
                            autocomplete: 'off',
                            'aria-label': 'Поиск клиента или номенклатуры',
                        }"
                        @update:value="handleSearchInput"
                        @select="selectClient"
                    />

                    <button
                        v-if="searchQuery"
                        type="button"
                        class="search-field__clear"
                        aria-label="Очистить поиск"
                        @click="clearSearch"
                    >
                        <svg viewBox="0 0 24 24" fill="none">
                            <path
                                d="M6 6L18 18M18 6L6 18"
                                stroke="currentColor"
                                stroke-width="1.8"
                                stroke-linecap="round"
                            />
                        </svg>
                    </button>

                    <span class="search-field__shortcut">
                        ESC
                    </span>
                </div>

                <div class="search-area__hint">
                    <span>Поиск по клиентам</span>
                    <i />
                    <span>Точные совпадения</span>
                    <i />
                    <span>Взаимозаменяемые позиции</span>
                </div>
            </div>
        </header>

        <!-- Выбранный клиент -->
        <template v-if="selectedContragent">
            <template v-if="clientDemands.length">
                <section class="client-overview">
                    <div class="client-overview__identity">
                        <div class="client-overview__avatar">
                            <svg viewBox="0 0 24 24" fill="none">
                                <path
                                    d="M16 20V18C16 16.3431 14.6569 15 13 15H7C5.34315 15 4 16.3431 4 18V20"
                                    stroke="currentColor"
                                    stroke-width="1.7"
                                    stroke-linecap="round"
                                />
                                <circle
                                    cx="10"
                                    cy="8"
                                    r="3.5"
                                    stroke="currentColor"
                                    stroke-width="1.7"
                                />
                                <path
                                    d="M17 11C18.6569 11 20 12.3431 20 14V16"
                                    stroke="currentColor"
                                    stroke-width="1.7"
                                    stroke-linecap="round"
                                />
                                <path
                                    d="M16 4.5C17.6569 4.5 19 5.84315 19 7.5C19 9.15685 17.6569 10.5 16 10.5"
                                    stroke="currentColor"
                                    stroke-width="1.7"
                                    stroke-linecap="round"
                                />
                            </svg>
                        </div>

                        <div class="client-overview__name">
                            <span>ВЫБРАННЫЙ КЛИЕНТ</span>
                            <strong>
                                {{ formatInfo(clientInfo?.contragent) }}
                            </strong>
                        </div>
                    </div>

                    <div class="client-overview__meta">
                        <div class="client-overview__meta-item">
                            <span>Филиал</span>
                            <strong>
                                {{ formatInfo(clientInfo?.branch) }}
                            </strong>
                        </div>

                        <div class="client-overview__meta-item">
                            <span>Менеджер</span>
                            <strong>
                                {{ formatInfo(clientInfo?.manager) }}
                            </strong>
                        </div>
                    </div>

                    <div class="client-overview__stat">
                        <strong>{{ clientDemands.length }}</strong>
                        <span>потребностей</span>
                    </div>
                </section>

                <section class="content-section">
                    <div class="section-heading">
                        <div>
                            <span class="section-heading__eyebrow">
                                КАТАЛОГ
                            </span>
                            <h2>Потребности клиента</h2>
                            <p>
                                {{ filteredDemands.length }} из
                                {{ clientDemands.length }} записей
                            </p>
                        </div>

                        <button
                            type="button"
                            class="text-button"
                            @click="clearSearch"
                        >
                            <svg viewBox="0 0 24 24" fill="none">
                                <path
                                    d="M19 12A7 7 0 1 1 16.95 7.05M19 5V10H14"
                                    stroke="currentColor"
                                    stroke-width="1.7"
                                    stroke-linecap="round"
                                    stroke-linejoin="round"
                                />
                            </svg>
                            К поиску
                        </button>
                    </div>

                    <div class="filters-panel">
                        <div class="filters-panel__heading">
                            <div class="filters-panel__title">
                                <svg viewBox="0 0 24 24" fill="none">
                                    <path
                                        d="M4 7H20M7 12H17M10 17H14"
                                        stroke="currentColor"
                                        stroke-width="1.7"
                                        stroke-linecap="round"
                                    />
                                </svg>
                                Фильтры
                            </div>

                            <button
                                v-if="
                                    selectedType !== ALL_TYPES ||
                                        selectedStandard !== ALL_TYPES
                                "
                                type="button"
                                class="filters-reset"
                                @click="resetFilters"
                            >
                                Сбросить
                            </button>
                        </div>

                        <div class="filter-group">
                            <span class="filter-label">Тип продукции</span>

                            <div class="filter-options">
                                <button
                                    v-for="type in typeOptions"
                                    :key="type.value"
                                    type="button"
                                    class="filter-option"
                                    :class="{
                                        'filter-option--active':
                                            selectedType === type.value,
                                    }"
                                    @click="selectedType = type.value"
                                >
                                    {{ type.label }}
                                    <span>{{ type.count }}</span>
                                </button>
                            </div>
                        </div>

                        <div class="filter-group">
                            <span class="filter-label">Стандарт</span>

                            <div class="filter-options">
                                <button
                                    v-for="standard in standardOptions"
                                    :key="standard.value"
                                    type="button"
                                    class="filter-option"
                                    :class="{
                                        'filter-option--active':
                                            selectedStandard === standard.value,
                                    }"
                                    @click="selectedStandard = standard.value"
                                >
                                    {{ standard.label }}
                                    <span>{{ standard.count }}</span>
                                </button>
                            </div>
                        </div>
                    </div>

                    <div
                        v-if="filteredDemands.length"
                        class="demands-list"
                    >
                        <div
                            v-for="(demand, index) in filteredDemands"
                            :key="index"
                            class="demand-item"
                        >
                            <ClientDemandCard 
                                :demand="demand" 
                                :normalized-search-query="normalizedSearchQuery" 
                            />
                        </div>
                    </div>

                    <div v-else class="empty-state">
                        <NEmpty
                            description="Нет потребностей по выбранным фильтрам"
                            size="medium"
                        />
                    </div>
                </section>
            </template>

            <div v-else class="empty-state">
                <NEmpty
                    description="У этого контрагента пока нет потребностей"
                    size="medium"
                />
            </div>
        </template>

        <!-- Общий поиск -->
        <template v-else-if="searchQuery.trim()">
            <section class="content-section search-results">
                <div class="section-heading">
                    <div>
                        <span class="section-heading__eyebrow">
                            РЕЗУЛЬТАТЫ
                        </span>
                        <h2>Результаты поиска</h2>
                        <p>
                            По запросу «{{ searchQuery.trim() }}»
                        </p>
                    </div>

                    <div v-if="searchResults.length" class="search-results__actions">
                        <div class="result-stats">
                            <span class="result-stats__exact">
                                <i />
                                Точных: {{ exactMatchesCount }}
                            </span>

                            <span class="result-stats__similar">
                                <i />
                                Взаимозаменяемых: {{ interchangeableMatchesCount }}
                            </span>
                        </div>

                        <button
                            type="button"
                            class="export-button"
                            @click="handleExport"
                        >
                            <svg viewBox="0 0 24 24" fill="none">
                                <path
                                    d="M12 3V15M7 10L12 15L17 10M5 19H19"
                                    stroke="currentColor"
                                    stroke-width="1.7"
                                    stroke-linecap="round"
                                    stroke-linejoin="round"
                                />
                            </svg>
                            Выгрузить в Excel
                        </button>
                    </div>
                </div>
                <!-- Совпадения по клиентам -->
                <div
                    v-if="clientMatches.length"
                    class="result-group"
                >
                    <div class="result-group__heading">
                        <div>
                            <h3>Клиенты</h3>
                            <span>
                                Найдено {{ clientMatches.length }}
                            </span>
                        </div>
                    </div>

                    <div class="client-results">
                        <button
                            v-for="name in clientMatches"
                            :key="name"
                            type="button"
                            class="client-result"
                            @click="selectClient(name)"
                        >
                            <span class="client-result__avatar">
                                <svg viewBox="0 0 24 24" fill="none">
                                    <circle
                                        cx="12"
                                        cy="8"
                                        r="3.5"
                                        stroke="currentColor"
                                        stroke-width="1.7"
                                    />
                                    <path
                                        d="M5 20C5 16.6863 7.68629 14 11 14H13C16.3137 14 19 16.6863 19 20"
                                        stroke="currentColor"
                                        stroke-width="1.7"
                                        stroke-linecap="round"
                                    />
                                </svg>
                            </span>

                            <span class="client-result__name">
                                {{ name }}
                            </span>

                            <svg
                                class="client-result__arrow"
                                viewBox="0 0 24 24"
                                fill="none"
                            >
                                <path
                                    d="M5 12H19M13 6L19 12L13 18"
                                    stroke="currentColor"
                                    stroke-width="1.7"
                                    stroke-linecap="round"
                                    stroke-linejoin="round"
                                />
                            </svg>
                        </button>
                    </div>
                </div>
                <div
                    v-if="searchResults.length"
                    class="result-group"
                >
                    <div class="result-group__heading">
                        <div>
                            <h3>Подходящие потребности</h3>
                            <span>
                                Найдено {{ searchResults.length }} записей
                            </span>
                        </div>
                    </div>

                    <div class="demands-list">
                        <div
                            v-for="result in searchResults"
                            :key="result.index"
                            class="demand-item"
                        >
                            <ClientDemandCard
                                :demand="result.demand"
                                :match-type="result.matchType"
                                :normalized-search-query="normalizedSearchQuery" 
                                show-client
                            />
                        </div>
                    </div>
                </div>

                <div
                    v-if="!hasSearchResults"
                    class="empty-state"
                >
                    <NEmpty
                        description="По вашему запросу ничего не найдено"
                        size="medium"
                    />
                </div>
            </section>
        </template>

        <section v-else class="welcome-state">
            <div class="welcome-state__visual">
                <div class="welcome-state__circle welcome-state__circle--outer" />
                <div class="welcome-state__circle welcome-state__circle--inner" />

                <svg viewBox="0 0 64 64" fill="none">
                    <circle
                        cx="27"
                        cy="27"
                        r="14"
                        stroke="currentColor"
                        stroke-width="2"
                    />
                    <path
                        d="M37 37L49 49"
                        stroke="currentColor"
                        stroke-width="2.5"
                        stroke-linecap="round"
                    />
                    <path
                        d="M21 27H33M27 21V33"
                        stroke="currentColor"
                        stroke-width="1.7"
                        stroke-linecap="round"
                    />
                </svg>
            </div>

            <h2>Что будем искать?</h2>

            <p>
                Введите название клиента или номенклатуру.
                Система найдёт нужные записи и подберёт совместимые позиции.
            </p>

            <div class="welcome-state__tips">
                <span>
                    <i class="welcome-state__dot welcome-state__dot--blue" />
                    Клиенты
                </span>
                <span>
                    <i class="welcome-state__dot welcome-state__dot--green" />
                    Точные совпадения
                </span>
                <span>
                    <i class="welcome-state__dot welcome-state__dot--orange" />
                    Взаимозаменяемые позиции
                </span>
            </div>
        </section>
    </main>
</template>

<style scoped lang="scss">
.client-demands-page {
    --accent: #527d68;
    --accent-dark: #3e6652;
    --accent-soft: #edf4ef;
    --text: #29352f;
    --muted: #89958e;
    --border: #e9eeea;
    --surface: #ffffff;
    --background: #f7f9f7;

    width: 100%;
    min-height: 100%;
    padding: 30px;
    box-sizing: border-box;
    color: var(--text);
    background: var(--background);
}

.page-header {
    padding: 28px 30px 22px;
    margin-bottom: 27px;
    border: 1px solid #e8eee9;
    border-radius: 14px;
    background:
        radial-gradient(
            circle at 95% 0%,
            rgb(220 235 224 / 55%),
            transparent 34%
        ),
        #fff;

    &__top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 20px;
        margin-bottom: 25px;
    }

    &__counter {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 3px;
        padding-left: 25px;
        border-left: 1px solid #e7ece8;
    }

    &__counter-value {
        color: var(--accent);
        font-size: 25px;
        font-weight: 750;
        line-height: 1;
    }

    &__counter-label {
        color: var(--muted);
        font-size: 11px;
    }
}

.page-heading {
    &__eyebrow {
        color: #8a9b8f;
        font-size: 9px;
        font-weight: 750;
        letter-spacing: 1.5px;
    }

    h1 {
        margin: 8px 0 5px;
        color: #2e3933;
        font-size: 25px;
        font-weight: 700;
        letter-spacing: -0.7px;
    }

    p {
        margin: 0;
        color: #929d96;
        font-size: 12px;
    }
}

.search-area {
    &__hint {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 9px;
        margin: 10px 2px 0;
        color: #98a39c;
        font-size: 10px;

        i {
            width: 3px;
            height: 3px;
            border-radius: 50%;
            background: #bdc8c0;
        }
    }
}

.search-field {
    position: relative;
    min-height: 53px;
    padding: 0 15px;
    border: 1px solid #e1e9e3;
    border-radius: 9px;
    background: #fff;
    box-shadow: 0 3px 12px rgb(44 66 51 / 4%);
    transition:
        border-color 0.2s ease,
        box-shadow 0.2s ease;

    &:focus-within {
        border-color: #9ab6a2;
        box-shadow: 0 0 0 3px rgb(82 125 104 / 9%);
    }

    &__icon {
        position: absolute;
        z-index: 2;
        top: 50%;
        left: 15px;
        width: 20px;
        height: 20px;
        color: #7d9785;
        transform: translateY(-50%);
        pointer-events: none;
    }

    &__clear {
        position: absolute;
        z-index: 3;
        top: 50%;
        right: 48px;
        display: grid;
        place-items: center;
        width: 27px;
        height: 27px;
        padding: 5px;
        margin-right: 5px;
        border: 0;
        border-radius: 6px;
        background: #f1f4f1;
        color: #8b978f;
        cursor: pointer;
        transform: translateY(-50%);
        transition: background 0.15s ease;

        &:hover {
            background: #e6ece7;
        }

        svg {
            width: 16px;
            height: 16px;
        }
    }

    &__shortcut {
        position: absolute;
        z-index: 3;
        top: 50%;
        right: 15px;
        padding: 3px 6px;
        border: 1px solid #edf0ed;
        border-radius: 4px;
        color: #aab3ac;
        font-size: 9px;
        letter-spacing: 0.4px;
        pointer-events: none;
        transform: translateY(-50%);
    }

    :deep(.n-auto-complete) {
        position: absolute;
        z-index: 1;
        inset: 0;
        width: 100%;
        height: 100%;
    }

    :deep(.n-input) {
        --n-border: transparent;
        --n-border-hover: transparent;
        --n-border-focus: transparent;
        --n-box-shadow-focus: none;
        --n-color: transparent;
        --n-color-focus: transparent;

        width: 100%;
        height: 100%;
        background: transparent;
        box-shadow: none;
    }

    :deep(.n-input__border),
    :deep(.n-input__state-border) {
        display: none;
    }

    :deep(.n-input-wrapper) {
        padding-left: 48px;
        padding-right: 105px;
    }

    :deep(.n-input__input-el) {
        height: 50px;
        padding: 0 !important;
        color: #344239;
        font-family: inherit;
        font-size: 13px;

        &::placeholder {
            color: #a4aea7;
            opacity: 1;
        }
    }

    :deep(.n-auto-complete-menu) {
        overflow: hidden;
        border: 1px solid #e5ece6;
        border-radius: 9px;
        box-shadow: 0 8px 24px rgb(44 66 51 / 10%);
    }
}

.client-overview {
    display: grid;
    grid-template-columns: minmax(200px, 1.2fr) minmax(0, 2fr) auto;
    align-items: center;
    gap: 24px;
    padding: 19px 22px;
    margin-bottom: 29px;
    border: 1px solid #e5ece6;
    border-radius: 11px;
    background: #fff;

    &__identity {
        display: flex;
        align-items: center;
        gap: 13px;
        min-width: 0;
    }

    &__avatar {
        display: grid;
        flex: 0 0 40px;
        place-items: center;
        width: 40px;
        height: 40px;
        border-radius: 10px;
        background: #edf4ef;
        color: #60856d;

        svg {
            width: 22px;
            height: 22px;
        }
    }

    &__name {
        display: flex;
        flex-direction: column;
        gap: 5px;
        min-width: 0;

        span {
            color: #9aa59d;
            font-size: 9px;
            font-weight: 700;
            letter-spacing: 0.8px;
        }

        strong {
            overflow: hidden;
            color: #344139;
            font-size: 13px;
            font-weight: 700;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
    }

    &__meta {
        display: flex;
        gap: 28px;
        min-width: 0;
        padding-left: 25px;
        border-left: 1px solid #edf0ed;
    }

    &__meta-item {
        display: flex;
        flex-direction: column;
        gap: 5px;
        min-width: 0;

        span {
            color: #9aa59d;
            font-size: 10px;
        }

        strong {
            overflow: hidden;
            color: #58645c;
            font-size: 11px;
            font-weight: 600;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
    }

    &__stat {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 3px;
        min-width: 80px;
        padding-left: 20px;
        border-left: 1px solid #edf0ed;

        strong {
            color: var(--accent);
            font-size: 23px;
            font-weight: 750;
            line-height: 1;
        }

        span {
            color: #99a49c;
            font-size: 10px;
        }
    }
}

.section-heading,
.result-group__heading {
    padding: 0 10px 5px 10px;
}


.content-section {
    display: flex;
    flex-direction: column;
    gap: 17px;
}

.section-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;

    &__eyebrow {
        color: #93a398;
        font-size: 9px;
        font-weight: 750;
        letter-spacing: 1.3px;
    }

    h2 {
        margin: 5px 0 4px;
        color: #303c34;
        font-size: 18px;
        font-weight: 700;
        letter-spacing: -0.3px;
    }

    p {
        margin: 0;
        color: #99a39c;
        font-size: 11px;
    }
}

.text-button {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 8px 11px;
    border: 1px solid #e5ece6;
    border-radius: 7px;
    background: #fff;
    color: #718578;
    font-family: inherit;
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.16s ease;

    &:hover {
        border-color: #c9d9cd;
        background: #f4f8f5;
        color: var(--accent-dark);
    }

    svg {
        width: 15px;
        height: 15px;
    }
}

.filters-panel {
    display: flex;
    flex-direction: column;
    gap: 13px;
    padding: 14px 17px;
    border: 1px solid #e8eee9;
    border-radius: 9px;
    background: #fff;

    &__heading {
        display: flex;
        align-items: center;
        justify-content: space-between;
    }

    &__title {
        display: flex;
        align-items: center;
        gap: 7px;
        color: #66746a;
        font-size: 11px;
        font-weight: 700;

        svg {
            width: 17px;
            height: 17px;
            color: #8ba394;
        }
    }
}

.filters-reset {
    padding: 3px 0;
    border: 0;
    background: transparent;
    color: #6d9478;
    font-family: inherit;
    font-size: 10px;
    font-weight: 600;
    cursor: pointer;

    &:hover {
        color: #416d4e;
    }
}

.filter-group {
    display: flex;
    align-items: flex-start;
    gap: 15px;
}

.filter-label {
    flex: 0 0 95px;
    padding-top: 7px;
    color: #929e95;
    font-size: 10px;
    font-weight: 600;
}

.filter-options {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    gap: 6px;
}

.filter-option {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-height: 29px;
    padding: 4px 9px;
    border: 1px solid #e9eeea;
    border-radius: 6px;
    background: #fff;
    color: #69766d;
    font-family: inherit;
    font-size: 10px;
    font-weight: 550;
    cursor: pointer;
    transition: all 0.15s ease;

    > span {
        min-width: 17px;
        padding: 2px 4px;
        border-radius: 4px;
        background: #f1f4f1;
        color: #8b978e;
        font-size: 9px;
        text-align: center;
    }

    &:hover {
        border-color: #bfd2c4;
        background: #f8faf8;
        color: var(--accent-dark);
    }

    &--active {
        border-color: #6d9478;
        background: #6d9478;
        color: #fff;

        > span {
            background: rgb(255 255 255 / 18%);
            color: #fff;
        }

        &:hover {
            border-color: #527d60;
            background: #527d60;
            color: #fff;
        }
    }
}

.demands-list {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border: 1px solid #e8ede9;
    border-radius: 10px;
    background: #fff;
}

.demand-item {
    display: flex;
    flex-direction: column;
    gap: 0;
    min-width: 0;
    padding: 0 15px;
    margin: 10px 0;

    &:not(:last-child) {
        border-bottom: 1px solid #edf0ed;
    }

    :deep(.demand-row) {
        border-bottom: 0;
    }
}

.search-results {
    margin-top: 3px;
}

.result-stats {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 13px;

    span {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        color: #7d8981;
        font-size: 10px;
        font-weight: 600;
    }

    i {
        width: 7px;
        height: 7px;
        border-radius: 50%;
    }

    &__exact i {
        background: #6d9c78;
    }

    &__similar i {
        background: #7297b9;
    }
}

.result-group {
    display: flex;
    flex-direction: column;
    gap: 10px;

    &__heading {
        display: flex;
        align-items: center;
        justify-content: space-between;

        h3 {
            margin: 0;
            color: #47544b;
            font-size: 13px;
            font-weight: 700;
        }

        span {
            display: block;
            margin-top: 3px;
            color: #9ba59e;
            font-size: 10px;
        }
    }
}

.client-results {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border: 1px solid #e8ede9;
    border-radius: 9px;
    background: #fff;
}

.client-result {
    display: flex;
    align-items: center;
    gap: 11px;
    min-height: 51px;
    padding: 8px 14px;
    border: 0;
    background: #fff;
    text-align: left;
    cursor: pointer;
    transition: background 0.15s ease;

    &:not(:last-child) {
        border-bottom: 1px solid #eff2ef;
    }

    &:hover {
        background: #f7faf7;
    }

    &__avatar {
        display: grid;
        flex: 0 0 31px;
        place-items: center;
        width: 31px;
        height: 31px;
        border-radius: 8px;
        background: #eff5f0;
        color: #78927e;

        svg {
            width: 18px;
            height: 18px;
        }
    }

    &__name {
        flex: 1;
        min-width: 0;
        color: #46534a;
        font-size: 11px;
        font-weight: 600;
        overflow-wrap: anywhere;
    }

    &__arrow {
        width: 16px;
        height: 16px;
        color: #a3afa5;
        transition:
            color 0.15s ease,
            transform 0.15s ease;
    }

    &:hover &__arrow {
        color: var(--accent);
        transform: translateX(3px);
    }
}

.empty-state {
    display: flex;
    justify-content: center;
    padding: 45px 20px;
    border: 1px dashed #e2e9e3;
    border-radius: 10px;
    background: #fbfcfb;
}

.welcome-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 310px;
    padding: 35px 20px;
    text-align: center;

    &__visual {
        position: relative;
        display: grid;
        place-items: center;
        width: 90px;
        height: 90px;
        margin-bottom: 19px;
        color: #6d9278;

        svg {
            position: relative;
            z-index: 1;
            width: 52px;
            height: 52px;
        }
    }

    &__circle {
        position: absolute;
        border: 1px solid #e1ebe3;
        border-radius: 50%;

        &--outer {
            inset: 0;
            background: #f1f6f2;
        }

        &--inner {
            inset: 10px;
            border-color: #dce8df;
            background: #e9f1eb;
        }
    }

    h2 {
        margin: 0;
        color: #435147;
        font-size: 17px;
        font-weight: 700;
    }

    > p {
        max-width: 390px;
        margin: 8px 0 19px;
        color: #929e95;
        font-size: 11px;
        line-height: 1.7;
    }

    &__tips {
        display: flex;
        align-items: center;
        justify-content: center;
        flex-wrap: wrap;
        gap: 16px;

        span {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            color: #859188;
            font-size: 10px;
        }
    }

    &__dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;

        &--blue {
            background: #7297b9;
        }

        &--green {
            background: #6d9c78;
        }

        &--orange {
            background: #c59b67;
        }
    }
}

.search-results__actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 14px;
}

.export-button {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-height: 34px;
    padding: 7px 12px;
    border: 1px solid #dce8df;
    border-radius: 7px;
    background: #fff;
    color: #527d68;
    font-family: inherit;
    font-size: 11px;
    font-weight: 650;
    cursor: pointer;
    transition: background 0.15s ease, border-color 0.15s ease;

    &:hover {
        background: #edf4ef;
        border-color: #b9d0bf;
    }

    svg {
        width: 16px;
        height: 16px;
    }
}

@media (max-width: 900px) {
    .client-overview {
        grid-template-columns: minmax(0, 1fr) auto;

        &__meta {
            grid-column: 1 / -1;
            grid-row: 2;
            padding: 13px 0 0;
            border-top: 1px solid #edf0ed;
            border-left: 0;
        }

        &__stat {
            grid-column: 2;
            grid-row: 1;
        }
    }
}

@media (max-width: 600px) {
    .client-demands-page {
        padding: 18px 13px;
    }

    .page-header {
        padding: 20px 17px;

        &__top {
            margin-bottom: 19px;
        }

        &__counter {
            padding-left: 15px;
        }

        &__counter-value {
            font-size: 21px;
        }
    }

    .page-heading {
        h1 {
            font-size: 20px;
        }

        p {
            max-width: 230px;
            line-height: 1.5;
        }
    }

    .search-area__hint {
        gap: 6px;
        font-size: 9px;
    }

    .client-overview {
        gap: 14px;
        padding: 15px;

        &__meta {
            flex-direction: column;
            gap: 12px;
        }

        &__stat {
            min-width: 65px;
            padding-left: 12px;
        }
    }

    .filter-group {
        flex-direction: column;
        gap: 7px;
    }

    .filter-label {
        flex-basis: auto;
        padding-top: 0;
    }

    .section-heading {
        align-items: flex-start;
    }

    .result-stats {
        gap: 8px;
    }

    .demand-item {
        padding: 0 10px;
    }

    .welcome-state {
        min-height: 280px;

        &__tips {
            gap: 9px 13px;
        }
    }
}

@media (max-width: 420px) {
    .page-header__counter-label {
        max-width: 55px;
        text-align: right;
    }

    .section-heading {
        flex-direction: column;
    }

    .result-stats {
        width: 100%;
    }

    .client-overview__meta-item strong {
        max-width: 250px;
    }
}
</style>
