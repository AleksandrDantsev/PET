
<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { NInput, NEmpty } from "naive-ui";

import { useCopyToClipboard } from "@/composables/useCopyToClipboard";
import { cutOverflowedText, normalizeForSorting } from "@/utils/normalize";
import { exportSearchResults as exportToExcel } from "@/utils/exportSearchResults";
import DownloadArrowIcon from "@/components/icons/DownloadArrowIcon.vue";
import type {
    DataObject,
    IGoogleTableData,
} from "@/types/TableSheetData";

import type { SalesDocument } from "@/utils/parse/sales/parseSalesExcel";
import type {
    ClientSalesStat,
    ClientItemStat,
} from "@/utils/parse/sales/salesAnalytics";

import { syncSalesData } from "@/services/supabase/salesStorage";

import {
    getUniqueItemsByClient,
    getItemsMatchingDemand,
} from "@/utils/parse/sales/salesAnalytics";

import { dataToObjects } from "@/helpers/dataHandlers";
import { check } from "@/helpers/checkInterchangeablePositions";
import { ih } from "@/helpers/interchangeableFilters";
import { CONST_TITLES } from "@/configs/CONFIG_CONST";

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
const ALL_BRANCHES = "Все филиалы";

type MatchType = "exact" | "interchangeable";
type MatchFilter = "all" | MatchType;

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

const { copy } = useCopyToClipboard();

const searchQuery = ref("");
const selectedContragent = ref<string | null>(null);

const selectedType = ref(ALL_TYPES);
const selectedStandard = ref(ALL_TYPES);

const selectedBranch = ref(ALL_BRANCHES);
const selectedMatchFilter = ref<MatchFilter>("all");

const salesDocuments = ref<SalesDocument[]>([]);
const clientSalesStats = ref<ClientSalesStat[]>([]);

const isSalesLoading = ref(false);
const salesLoadingError = ref<string | null>(null);

async function loadSalesData(): Promise<void> {
    isSalesLoading.value = true;
    salesLoadingError.value = null;

    try {
        await syncSalesData(documents => {
            salesDocuments.value = documents;
            clientSalesStats.value = getUniqueItemsByClient(documents);
        });
    } catch (error) {
        salesLoadingError.value =
            error instanceof Error
                ? error.message
                : "Не удалось загрузить продажи.";

        console.error(
            "Ошибка загрузки закупаемых номенклатур:",
            error,
        );
    } finally {
        isSalesLoading.value = false;
    }
}

onMounted(loadSalesData);

const clientNomenclaturesMap = computed(() => {
    const map = new Map<string, ClientItemStat[]>();

    for (const client of clientSalesStats.value) {
        const key = normalizeForSorting(client.counterparty);

        if (!key) continue;

        map.set(key, client.items);
    }

    return map;
});

function getClientPurchasedNomenclatures(
    demand: DataObject,
): string[] {
    const contragent = getString(demand[CONTRAGENT]).trim();

    if (!contragent) return [];

    const key = normalizeForSorting(contragent);
    const clientItems = clientNomenclaturesMap.value.get(key);

    if (!clientItems?.length) return [];

    return getItemsMatchingDemand(clientItems, demand)
        .map(item => item.name)
        .sort(compareNames);
}

const demandObjects = computed<DataObject[]>(() => {
    if (!props.interchangeableData) return [];

    return dataToObjects(props.interchangeableData);
});

const searchQueryTrimmed = computed(() => searchQuery.value.trim());

const normalizedSearchQuery = computed(() =>
    normalizeForSorting(searchQueryTrimmed.value),
);

function getString(value: unknown): string {
    return value == null ? "" : String(value);
}

function formatInfo(value: unknown): string {
    return getString(value).trim() || "Не указано";
}

function compareText(a: unknown, b: unknown): number {
    return normalizeForSorting(getString(a)).localeCompare(
        normalizeForSorting(getString(b)),
        "ru",
        {
            sensitivity: "base",
            numeric: true,
        },
    );
}

function compareNames(a: string, b: string): number {
    return compareText(a, b);
}

function compareDemandsAlphabetically(
    a: DataObject,
    b: DataObject,
): number {
    const fields = [
        CONTRAGENT,
        TYPE_OF_PRODUCT,
        STANDARD,
        WEIGHT_FROM,
        WEIGHT_TO,
        PRIMARY_COLOR,
        INTERCHANGEABLE_COLORS,
        POSSIBLE_COLORS,
    ];

    for (const field of fields) {
        const result = compareText(a[field], b[field]);

        if (result !== 0) return result;
    }

    return 0;
}

const contragentNames = computed(() => {
    const names = new Set<string>();

    for (const demand of demandObjects.value) {
        const name = getString(demand[CONTRAGENT]).trim();

        if (name) names.add(name);
    }

    return [...names].sort(compareNames);
});

function normalizeNomenclature(value: string): string {
    return ih.normalize(value);
}

function isExactNomenclatureMatch(
    demand: DataObject,
    normalizedSearchNomenclature: string,
): boolean {
    if (!normalizedSearchNomenclature) return false;

    return getClientPurchasedNomenclatures(demand).some(
        nomenclature =>
            normalizeNomenclature(nomenclature) ===
            normalizedSearchNomenclature,
    );
}

function compareClientSearchResults(a: string, b: string): number {
    const query = normalizedSearchQuery.value;

    const aNormalized = normalizeForSorting(a);
    const bNormalized = normalizeForSorting(b);

    const aExact = aNormalized === query;
    const bExact = bNormalized === query;

    if (aExact !== bExact) return aExact ? -1 : 1;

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

const clientMatches = computed(() => {
    if (!searchQueryTrimmed.value || selectedContragent.value) {
        return [];
    }

    return matchingClientNames.value;
});

const clientDemands = computed<DataObject[]>(() => {
    const contragent = selectedContragent.value;

    if (!contragent) return [];

    return demandObjects.value
        .filter(demand =>
            check.checkContragent(
                getString(demand[CONTRAGENT]),
                contragent,
            ),
        )
        .sort(compareDemandsAlphabetically);
});

const clientInfo = computed(() => {
    const [firstDemand] = clientDemands.value;

    if (!firstDemand) return null;

    const {
        [CONTRAGENT]: contragent,
        [BRANCH_DELIVERY]: branch,
        [MANAGER]: manager,
    } = firstDemand;

    return { contragent, branch, manager };
});

const NOMENCLATURE_GROUPS = [
    { label: "Преформы", pattern: /преформ/i },
    { label: "Крышки", pattern: /крышк/i },
    { label: "Ручки", pattern: /ручк/i },
    { label: "Бутылки", pattern: /бутыл/i },
    { label: "Флаконы", pattern: /флакон/i },
    { label: "Банки", pattern: /банк/i },
    { label: "Колпачки", pattern: /колпач/i },
    { label: "Дозаторы", pattern: /дозатор/i },
    { label: "Пробки", pattern: /пробк/i },
    { label: "Этикетки", pattern: /этикет/i },
    { label: "Контейнеры", pattern: /контейнер/i },
] as const;

const isNomenclatureExpanded = ref(false);
const nomenclatureSearch = ref("");

watch(selectedContragent, () => {
    isNomenclatureExpanded.value = false;
    nomenclatureSearch.value = "";
});

function getNomenclatureGroup(name: string): string {
    const group = NOMENCLATURE_GROUPS.find(({ pattern }) =>
        pattern.test(name),
    );

    return group?.label ?? "Преформы";
}

const selectedClientNomenclatures = computed(() => {
    const contragent = selectedContragent.value;

    if (!contragent) return [];

    const key = normalizeForSorting(contragent);
    const clientItems = clientNomenclaturesMap.value.get(key);

    if (!clientItems?.length) return [];

    return [
        ...new Set(
            clientItems
                .map(item => item.name.trim())
                .filter(Boolean),
        ),
    ].sort(compareNames);
});

const selectedClientNomenclatureGroups = computed(() => {
    const query = normalizeForSorting(nomenclatureSearch.value);
    const grouped = new Map<string, string[]>();

    for (const name of selectedClientNomenclatures.value) {
        if (query && !normalizeForSorting(name).includes(query)) {
            continue;
        }

        const group = getNomenclatureGroup(name);
        const items = grouped.get(group) ?? [];

        items.push(name);
        grouped.set(group, items);
    }

    const orderedLabels = [
        "Преформы",
        ...NOMENCLATURE_GROUPS
            .map(group => group.label)
            .filter(label => label !== "Преформы"),
    ];

    return orderedLabels
        .filter(label => grouped.has(label))
        .map(label => ({
            label,
            items: (grouped.get(label) ?? []).sort(compareNames),
        }));
});

const filteredNomenclatureCount = computed(() =>
    selectedClientNomenclatureGroups.value.reduce(
        (total, group) => total + group.items.length,
        0,
    ),
);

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
        a.localeCompare(b, "ru", {
            sensitivity: "base",
            numeric,
        }),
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

function handleSearchKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape" && searchQuery.value) {
        clearSearch();
    }
}

function scrollToTop(): void {
    window.scrollTo({ top: 0 });
}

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

    const results: DemandSearchResult[] = [];

    if (!description) return results;

    demandObjects.value.forEach((demand, index) => {
        if (!matchesInterchangeableDemand(demand, description)) {
            return;
        }

        const isExactMatch = isExactNomenclatureMatch(
            demand,
            normalizedQuery,
        );

        results.push({
            demand,
            matchType: isExactMatch ? "exact" : "interchangeable",
            score: isExactMatch
                ? 10000
                : getInterchangeableScore(demand, description),
            index,
        });
    });

    return results.sort((a, b) => {
        if (a.matchType !== b.matchType) {
            return a.matchType === "exact" ? -1 : 1;
        }

        const alphabeticalResult = compareDemandsAlphabetically(
            a.demand,
            b.demand,
        );

        return alphabeticalResult || a.index - b.index;
    });
});

const branchOptions = computed<FilterOption[]>(() => {
    const counts = new Map<string, number>();

    for (const result of searchResults.value) {
        const branch = getString(
            result.demand[BRANCH_DELIVERY],
        ).trim() || "Не указан";

        counts.set(branch, (counts.get(branch) ?? 0) + 1);
    }

    const branches = [...counts.keys()].sort(compareNames);

    return [
        {
            label: ALL_BRANCHES,
            value: ALL_BRANCHES,
            count: searchResults.value.length,
        },
        ...branches.map(branch => ({
            label: branch,
            value: branch,
            count: counts.get(branch) ?? 0,
        })),
    ];
});

const branchFilteredResults = computed(() => {
    if (selectedBranch.value === ALL_BRANCHES) {
        return searchResults.value;
    }

    return searchResults.value.filter(result => {
        const branch = getString(
            result.demand[BRANCH_DELIVERY],
        ).trim() || "Не указан";

        return branch === selectedBranch.value;
    });
});

const displayedSearchResults = computed(() => {
    if (selectedMatchFilter.value === "all") {
        return branchFilteredResults.value;
    }

    return branchFilteredResults.value.filter(
        result => result.matchType === selectedMatchFilter.value,
    );
});

const exactMatchesCount = computed(() =>
    branchFilteredResults.value.filter(
        result => result.matchType === "exact",
    ).length,
);

const interchangeableMatchesCount = computed(() =>
    branchFilteredResults.value.filter(
        result => result.matchType === "interchangeable",
    ).length,
);

const allMatchesCount = computed(
    () => branchFilteredResults.value.length,
);

const displayedClientNames = computed(() => {
    const names = new Set<string>();

    for (const result of displayedSearchResults.value) {
        const name = getString(result.demand[CONTRAGENT]).trim();

        if (name) names.add(name);
    }

    return [...names].sort(compareNames);
});

function copyClientNames(
    names: string[],
    message: string,
): void {
    if (!names.length) return;

    copy(names.join("\n"), message);
}

const hasSearchResults = computed(
    () =>
        clientMatches.value.length > 0 ||
        searchResults.value.length > 0,
);

function handleExport(): void {
    exportToExcel(
        searchResults.value,
        searchQueryTrimmed.value,
    );
}

function clearSearch(): void {
    searchQuery.value = "";
    selectedContragent.value = null;
    selectedBranch.value = ALL_BRANCHES;
    selectedMatchFilter.value = "all";
}

function handleSearchInput(value: string): void {
    searchQuery.value = value;
    selectedContragent.value = null;
    selectedBranch.value = ALL_BRANCHES;
    selectedMatchFilter.value = "all";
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

                    <n-input
                        :value="searchQuery"
                        placeholder="Введите название клиента или номенклатуры..."
                        :input-props="{
                            autocomplete: 'off',
                            'aria-label': 'Поиск клиента или номенклатуры',
                        }"
                        @update:value="handleSearchInput"
                        @keydown="handleSearchKeydown"
                        @focus="($event: FocusEvent) => {
                            ($event.target as HTMLInputElement).select();
                        }"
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

                    <span class="search-field__shortcut">ESC</span>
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
                            <strong>{{ formatInfo(clientInfo?.branch) }}</strong>
                        </div>

                        <div class="client-overview__meta-item">
                            <span>Менеджер</span>
                            <strong>{{ formatInfo(clientInfo?.manager) }}</strong>
                        </div>
                    </div>

                    <div class="client-overview__stat">
                        <strong>{{ clientDemands.length }}</strong>
                        <span>потребностей</span>
                    </div>
                </section>

                <section
                    class="purchased-nomenclatures"
                    :class="{
                        'purchased-nomenclatures--expanded':
                            isNomenclatureExpanded,
                    }"
                >
                    <button
                        type="button"
                        class="purchased-nomenclatures__toggle"
                        :aria-expanded="isNomenclatureExpanded"
                        @click="
                            isNomenclatureExpanded =
                                !isNomenclatureExpanded
                        "
                    >
                        <span class="purchased-nomenclatures__toggle-icon">
                            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                <path
                                    d="M5 7.5h14M5 12h14M5 16.5h8"
                                    stroke="currentColor"
                                    stroke-width="1.7"
                                    stroke-linecap="round"
                                />
                            </svg>
                        </span>

                        <span class="purchased-nomenclatures__toggle-copy">
                            <span class="purchased-nomenclatures__eyebrow">
                                ИСТОРИЯ ПОКУПОК
                            </span>
                            <strong>Закупаемые номенклатуры</strong>
                            <span class="purchased-nomenclatures__hint">
                                Просмотр ассортимента клиента
                            </span>
                        </span>

                        <span class="purchased-nomenclatures__count">
                            <strong>{{ selectedClientNomenclatures.length }}</strong>
                            <span>поз.</span>
                        </span>

                        <span
                            class="purchased-nomenclatures__chevron"
                            :class="{
                                'purchased-nomenclatures__chevron--open':
                                    isNomenclatureExpanded,
                            }"
                        >
                            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                                <path
                                    d="m5 7.5 5 5 5-5"
                                    stroke="currentColor"
                                    stroke-width="1.7"
                                    stroke-linecap="round"
                                    stroke-linejoin="round"
                                />
                            </svg>
                        </span>
                    </button>

                    <div
                        v-show="isNomenclatureExpanded"
                        class="purchased-nomenclatures__content"
                    >
                        <div
                            v-if="selectedClientNomenclatures.length"
                            class="purchased-nomenclatures__toolbar"
                        >
                            <div class="purchased-nomenclatures__search">
                                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                                    <circle
                                        cx="8.8"
                                        cy="8.8"
                                        r="5.8"
                                        stroke="currentColor"
                                        stroke-width="1.5"
                                    />
                                    <path
                                        d="m13.2 13.2 4 4"
                                        stroke="currentColor"
                                        stroke-width="1.5"
                                        stroke-linecap="round"
                                    />
                                </svg>
                                <NInput
                                    v-model:value="nomenclatureSearch"
                                    size="small"
                                    clearable
                                    placeholder="Найти номенклатуру..."
                                />
                            </div>

                            <span class="purchased-nomenclatures__result-count">
                                {{ filteredNomenclatureCount }} из
                                {{ selectedClientNomenclatures.length }}
                            </span>
                        </div>

                        <div
                            v-if="selectedClientNomenclatures.length"
                            class="purchased-nomenclatures__groups"
                        >
                            <section
                                v-for="group in selectedClientNomenclatureGroups"
                                :key="group.label"
                                class="purchased-nomenclatures__group"
                            >
                                <h3>
                                    <span>{{ group.label }}</span>
                                    <span class="purchased-nomenclatures__group-count">
                                        {{ group.items.length }}
                                    </span>
                                </h3>

                                <ul>
                                    <li
                                        v-for="name in group.items"
                                        :key="name"
                                        :title="name"
                                    >
                                        {{ name }}
                                    </li>
                                </ul>
                            </section>

                            <div
                                v-if="!filteredNomenclatureCount"
                                class="purchased-nomenclatures__no-results"
                            >
                                Совпадений не найдено
                            </div>
                        </div>

                        <div
                            v-else
                            class="purchased-nomenclatures__empty"
                        >
                            {{
                                isSalesLoading
                                    ? "Загрузка истории покупок..."
                                    : "История покупок по этому клиенту не найдена"
                            }}
                        </div>
                    </div>
                </section>

                <section class="content-section">
                    <div class="catalog-sticky">
                        <div class="section-heading">
                            <div>
                                <span class="section-heading__eyebrow">
                                    КАТАЛОГ
                                </span>
                                <h2>{{`Потребности клиента - "${formatInfo(clientInfo?.contragent)}"`}}</h2>
                                <p>
                                    {{ filteredDemands.length }} из
                                    {{ clientDemands.length }} записей
                                </p>
                            </div>

                            <button
                                type="button"
                                class="text-button"
                                @click="() => { clearSearch(); scrollToTop(); }"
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
                                :purchased-nomenclatures="
                                    getClientPurchasedNomenclatures(demand)
                                "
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

        <template v-else-if="searchQuery.trim()">
            <section class="content-section search-results">
                <div class="search-results__sticky">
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

                        <div
                            v-if="searchResults.length"
                            class="search-results__actions"
                        >
                            <div class="result-stats">
                                <span class="result-stats__exact">
                                    <i />
                                    Точных: {{ exactMatchesCount }}
                                </span>

                                <span class="result-stats__similar">
                                    <i />
                                    Взаимозаменяемых:
                                    {{ interchangeableMatchesCount }}
                                </span>
                            </div>

                            <button
                                type="button"
                                class="export-button"
                                @click="handleExport"
                            >
                                <DownloadArrowIcon />
                                Выгрузить в Excel
                            </button>
                        </div>
                    </div>
                </div>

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

                            <span
                                class="client-result__name"
                                :title="name"
                            >
                                {{ cutOverflowedText(name, 50) }}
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
                    class="matched-clients"
                >
                    <div class="matched-clients__header">
                        <div>
                            <h3>Клиенты по найденной позиции</h3>
                            <span>
                                {{ displayedClientNames.length }}
                                клиентов ·
                                {{ displayedSearchResults.length }}
                                {{ displayedSearchResults.length === 1 ? "запись" : "записей" }}
                            </span>
                        </div>

                        <button
                            v-if="displayedClientNames.length"
                            type="button"
                            class="matched-clients__copy-all"
                            @click="
                                copyClientNames(
                                    displayedClientNames,
                                    'Список клиентов скопирован',
                                )
                            "
                        >
                            <svg viewBox="0 0 24 24" fill="none">
                                <rect
                                    x="8"
                                    y="8"
                                    width="12"
                                    height="12"
                                    rx="2"
                                    stroke="currentColor"
                                    stroke-width="1.7"
                                />
                                <path
                                    d="M16 8V5C16 3.89543 15.1046 3 14 3H5C3.89543 3 3 3.89543 3 5V14C3 15.1046 3.89543 16 5 16H8"
                                    stroke="currentColor"
                                    stroke-width="1.7"
                                />
                            </svg>
                            Копировать список
                        </button>
                    </div>

                    <div class="matched-clients__filters">
                        <div class="matched-clients__filter">
                            <span class="matched-clients__filter-label">
                                Филиал
                            </span>

                            <div
                                class="radio-options radio-options--branches"
                                role="radiogroup"
                                aria-label="Фильтр по филиалу"
                            >
                                <button
                                    v-for="branch in branchOptions"
                                    :key="branch.value"
                                    type="button"
                                    role="radio"
                                    :aria-checked="selectedBranch === branch.value"
                                    class="radio-option"
                                    :class="{
                                        'radio-option--active':
                                            selectedBranch === branch.value,
                                    }"
                                    @click="selectedBranch = branch.value"
                                >
                                    <span>{{ branch.label }}</span>
                                    <span class="radio-option__count">
                                        {{ branch.count }}
                                    </span>
                                </button>
                            </div>
                        </div>

                        <div class="matched-clients__filter">
                            <span class="matched-clients__filter-label">
                                Тип совпадения
                            </span>

                            <div
                                class="radio-options"
                                role="radiogroup"
                                aria-label="Тип совпадения"
                            >
                                <button
                                    type="button"
                                    role="radio"
                                    :aria-checked="selectedMatchFilter === 'all'"
                                    class="radio-option"
                                    :class="{
                                        'radio-option--active':
                                            selectedMatchFilter === 'all',
                                    }"
                                    @click="selectedMatchFilter = 'all'"
                                >
                                    <span>Все</span>
                                    <span class="radio-option__count">
                                        {{ allMatchesCount }}
                                    </span>
                                </button>

                                <button
                                    type="button"
                                    role="radio"
                                    :aria-checked="selectedMatchFilter === 'exact'"
                                    class="radio-option"
                                    :class="{
                                        'radio-option--active':
                                            selectedMatchFilter === 'exact',
                                    }"
                                    @click="selectedMatchFilter = 'exact'"
                                >
                                    <span>Точные</span>
                                    <span class="radio-option__count">
                                        {{ exactMatchesCount }}
                                    </span>
                                </button>

                                <button
                                    type="button"
                                    role="radio"
                                    :aria-checked="
                                        selectedMatchFilter === 'interchangeable'
                                    "
                                    class="radio-option"
                                    :class="{
                                        'radio-option--active':
                                            selectedMatchFilter === 'interchangeable',
                                    }"
                                    @click="selectedMatchFilter = 'interchangeable'"
                                >
                                    <span>Взаимозаменяемые</span>
                                    <span class="radio-option__count">
                                        {{ interchangeableMatchesCount }}
                                    </span>
                                </button>
                            </div>
                        </div>
                    </div>

                    <div class="matched-clients__summary">
                        <div class="matched-clients__summary-item">
                            <strong>{{ displayedClientNames.length }}</strong>
                            <span>
                                {{ displayedClientNames.length === 1 ? "клиент" : "клиентов" }}
                            </span>
                        </div>

                        <div class="matched-clients__summary-divider" />

                        <div class="matched-clients__summary-item">
                            <strong>{{ displayedSearchResults.length }}</strong>
                            <span>
                                {{ displayedSearchResults.length === 1 ? "найденная запись" : "найденных записей" }}
                            </span>
                        </div>

                        <div class="matched-clients__summary-context">
                            {{ selectedBranch === ALL_BRANCHES ? "Все филиалы" : selectedBranch }}
                            <span>·</span>
                            {{
                                selectedMatchFilter === "all"
                                    ? "Все совпадения"
                                    : selectedMatchFilter === "exact"
                                        ? "Точные совпадения"
                                        : "Взаимозаменяемые"
                            }}
                        </div>
                    </div>

                    <div
                        v-if="displayedClientNames.length"
                        class="matched-clients__names"
                    >
                        <span
                            v-for="name in displayedClientNames"
                            :key="name"
                            class="matched-clients__name"
                            :title="name"
                        >
                            {{ cutOverflowedText(name, 70) }}
                        </span>
                    </div>

                    <div
                        v-else
                        class="matched-clients__empty-state"
                    >
                        <NEmpty
                            description="Нет клиентов по выбранным фильтрам"
                            size="small"
                        />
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
                                Показано {{ displayedSearchResults.length }}
                                из {{ searchResults.length }} записей
                            </span>
                        </div>
                    </div>

                    <div
                        v-if="displayedSearchResults.length"
                        class="demands-list"
                    >
                        <div
                            v-for="result in displayedSearchResults"
                            :key="result.index"
                            class="demand-item"
                        >
                            <ClientDemandCard
                                :demand="result.demand"
                                :match-type="result.matchType"
                                :normalized-search-query="normalizedSearchQuery"
                                :purchased-nomenclatures="
                                    getClientPurchasedNomenclatures(result.demand)
                                "
                                show-client
                            />
                        </div>
                    </div>

                    <div v-else class="empty-state">
                        <NEmpty
                            description="Нет записей по выбранным фильтрам"
                            size="medium"
                        />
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
            <div class="welcome-art">
                <div class="art-ring art-ring--outer"></div>
                <div class="art-ring art-ring--inner"></div>

                <div class="art-card art-card--left">
                    <span class="art-card__icon">⌕</span>
                    <span>Клиент</span>
                    <span class="art-card__dot"></span>
                </div>

                <div class="art-card art-card--right">
                    <span class="art-check">✓</span>
                    <span>Найдено</span>
                </div>

                <div class="art-search">
                    <svg viewBox="0 0 64 64" fill="none"
                         xmlns="http://www.w3.org/2000/svg">
                        <circle cx="27" cy="27" r="17"
                                stroke="currentColor" stroke-width="4"/>
                        <path d="M40 40L54 54"
                              stroke="currentColor" stroke-width="5"
                              stroke-linecap="round"/>
                        <path d="M20 27H34M27 20V34"
                              stroke="currentColor" stroke-width="2.5"
                              stroke-linecap="round"
                        />
                    </svg>
                </div>

                <span class="art-spark art-spark--one">✳</span>
                <span class="art-spark art-spark--two">·</span>
            </div>

            <div class="welcome-copy">
                <span class="welcome-label">ПОИСК</span>

                <h2>Что будем искать?</h2>

                <p>
                    Введите название клиента или товара.
                    Подберём совпадения и похожие позиции.
                </p>

                <div class="welcome-hints">
                    <span>Клиенты</span>
                    <span>Номенклатура</span>
                    <span>Аналоги</span>
                </div>
            </div>
        </section>
    </main>
</template>

<style scoped lang="scss">

.client-demands-page {
    --accent: #6575a6;
    --accent-dark: #48577f;
    --accent-light: #eef0f8;
    --text: #252b36;
    --text-secondary: #626c7d;
    --muted: #8b93a1;
    --border: #e5e8ee;
    --surface: #fff;
    --background: #f5f6f8;

    width: 100%;
    min-height: 100%;
    padding: 28px;
    box-sizing: border-box;
    color: var(--text);
    background: var(--background);
    font-family: inherit;
    -webkit-font-smoothing: antialiased;
}

.page-header {
    position: relative;
    overflow: hidden;
    padding: 28px 30px 24px;
    margin-bottom: 27px;
    border: 1px solid var(--border);
    border-radius: 15px;
    background:
        radial-gradient(ellipse at 100% 0%, rgb(205 211 231 / 38%), transparent 38%),
        linear-gradient(135deg, #fff 0%, #fcfcfe 100%);
    box-shadow: 0 2px 5px rgb(35 43 58 / 3%), 0 12px 32px rgb(35 43 58 / 3%);

    &::before {
        position: absolute;
        inset: 0 0 auto;
        height: 3px;
        background: linear-gradient(90deg, #6575a6, #a5afd0 45%, transparent);
        content: "";
    }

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
        gap: 5px;
        padding-left: 25px;
        border-left: 1px solid var(--border);
    }

    &__counter-value {
        color: var(--accent);
        font-size: 30px;
        font-weight: 750;
        line-height: 1;
        letter-spacing: -1.5px;
        font-variant-numeric: tabular-nums;
    }

    &__counter-label {
        color: var(--muted);
        font-size: 12px;
        font-weight: 500;
    }
}

.page-heading {
    &__eyebrow {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        color: var(--accent);
        font-size: 10px;
        font-weight: 750;
        letter-spacing: 1.7px;

        &::before {
            width: 7px;
            height: 7px;
            border-radius: 50%;
            background: #8998c0;
            box-shadow: 0 0 0 3px rgb(137 152 192 / 13%);
            content: "";
        }
    }

    h1 {
        margin: 9px 0 6px;
        color: #29303d;
        font-size: 26px;
        font-weight: 750;
        letter-spacing: -.9px;
        line-height: 1.2;
    }

    p {
        margin: 0;
        color: var(--muted);
        font-size: 13px;
        line-height: 1.5;
    }
}

.search-area {
    &__hint {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 11px;
        margin: 12px 2px 0;
        color: #8b93a1;
        font-size: 11px;

        i {
            width: 4px;
            height: 4px;
            border-radius: 50%;
            background: #c1c6d1;
        }
    }
}

.search-field {
    position: relative;
    min-height: 55px;
    padding: 0 16px;
    border: 1px solid #e1e5ed;
    border-radius: 10px;
    background: #fff;
    box-shadow: 0 3px 12px rgb(44 52 70 / 4%);
    transition: border-color .25s ease, box-shadow .25s ease;

    &:hover {
        border-color: #c8cee0;
    }

    &:focus-within {
        border-color: #8795bd;
        box-shadow: 0 0 0 3px rgb(101 117 166 / 10%), 0 6px 20px rgb(44 52 70 / 6%);
    }

    &__icon {
        position: absolute;
        z-index: 2;
        top: 50%;
        left: 17px;
        width: 21px;
        height: 21px;
        color: #7d8bb4;
        transform: translateY(-50%);
        pointer-events: none;
    }

    &__clear {
        position: absolute;
        z-index: 3;
        top: 50%;
        right: 49px;
        display: grid;
        place-items: center;
        width: 29px;
        height: 29px;
        padding: 5px;
        border: 0;
        margin-right: 6px;
        border-radius: 7px;
        background: #f0f1f6;
        color: #858da0;
        cursor: pointer;
        transform: translateY(-50%);
        transition: background .2s ease, color .2s ease;

        &:hover {
            background: #e8eaf3;
            color: var(--accent-dark);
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
        padding: 4px 7px;
        border: 1px solid #e8eaf0;
        border-radius: 5px;
        background: #fafafd;
        color: #9aa0ad;
        font-size: 9px;
        font-weight: 650;
        letter-spacing: .5px;
        pointer-events: none;
        transform: translateY(-50%);
    }

    :deep(.n-input) {
        position: absolute;
        z-index: 1;
        inset: 0;
        width: 100%;
        height: 100%;
        --n-border: transparent;
        --n-border-hover: transparent;
        --n-border-focus: transparent;
        --n-box-shadow-focus: none;
        --n-color: transparent;
        --n-color-focus: transparent;
        background: transparent;
        box-shadow: none;
    }

    :deep(.n-input__border),
    :deep(.n-input__state-border) {
        display: none;
    }

    :deep(.n-input-wrapper) {
        padding-left: 49px;
        padding-right: 105px;
    }

    :deep(.n-input__input-el) {
        height: 53px;
        padding: 0 !important;
        color: #343b49;
        font-family: inherit;
        font-size: 14px;

        &::placeholder {
            color: #a0a6b2;
            opacity: 1;
        }
    }
}

.client-overview {
    display: grid;
    grid-template-columns: minmax(200px, 1.2fr) minmax(0, 2fr) auto;
    align-items: center;
    gap: 25px;
    padding: 20px 23px;
    margin-bottom: 29px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--surface);
    box-shadow: 0 3px 12px rgb(35 43 58 / 3%);
    animation: slide-up .35s ease both;

    &__identity {
        display: flex;
        align-items: center;
        gap: 13px;
        min-width: 0;
    }

    &__avatar {
        display: grid;
        flex: 0 0 43px;
        place-items: center;
        width: 43px;
        height: 43px;
        border: 1px solid #e4e7f0;
        border-radius: 11px;
        background: linear-gradient(145deg, #f1f2f8, #e9ebf5);
        color: var(--accent);

        svg {
            width: 23px;
            height: 23px;
        }
    }

    &__name {
        display: flex;
        flex-direction: column;
        gap: 5px;
        min-width: 0;

        span {
            color: #9299a7;
            font-size: 10px;
            font-weight: 750;
            letter-spacing: .9px;
        }

        strong {
            overflow: hidden;
            color: #343b49;
            font-size: 14px;
            font-weight: 700;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
    }

    &__meta {
        display: flex;
        gap: 30px;
        min-width: 0;
        padding-left: 26px;
        border-left: 1px solid #edf0f4;
    }

    &__meta-item {
        display: flex;
        flex-direction: column;
        gap: 6px;
        min-width: 0;

        span {
            color: #9299a7;
            font-size: 11px;
        }

        strong {
            overflow: hidden;
            color: #596273;
            font-size: 12px;
            font-weight: 650;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
    }

    &__stat {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
        min-width: 85px;
        padding-left: 21px;
        border-left: 1px solid #edf0f4;

        strong {
            color: var(--accent);
            font-size: 25px;
            font-weight: 750;
            line-height: 1;
        }

        span {
            color: #9299a7;
            font-size: 11px;
        }
    }
}

.purchased-nomenclatures {
    margin: -13px 0 26px;
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: 11px;
    background: var(--surface);
    box-shadow: 0 2px 7px rgb(35 43 58 / 2%);
    transition: border-color .18s ease, box-shadow .18s ease;

    &:hover {
        border-color: #d6dae6;
    }

    &--expanded {
        border-color: #d6dae6;
        box-shadow: 0 3px 12px rgb(35 43 58 / 4%);
    }

    &__toggle {
        display: flex;
        align-items: center;
        width: 100%;
        min-height: 67px;
        gap: 12px;
        padding: 11px 15px;
        border: 0;
        background: transparent;
        color: inherit;
        text-align: left;
        cursor: pointer;
        transition: background .18s ease;

        &:hover {
            background: #fafafd;
        }

        &:focus-visible {
            outline: 2px solid var(--accent);
            outline-offset: -3px;
        }
    }

    &__toggle-icon {
        display: grid;
        width: 34px;
        height: 34px;
        flex: 0 0 34px;
        place-items: center;
        border: 1px solid #e7e9f1;
        border-radius: 9px;
        background: #f7f8fb;
        color: #7885a8;

        svg {
            width: 17px;
            height: 17px;
        }
    }

    &__toggle-copy {
        display: flex;
        min-width: 0;
        flex: 1;
        flex-direction: column;
        gap: 2px;

        strong {
            color: #3d4554;
            font-size: 13px;
            font-weight: 700;
            line-height: 1.35;
        }
    }

    &__eyebrow {
        color: #9299a7;
        font-size: 9px;
        font-weight: 750;
        letter-spacing: 1.15px;
        line-height: 1.2;
    }

    &__hint {
        color: #9aa0ad;
        font-size: 10px;
        line-height: 1.3;
    }

    &__count {
        display: inline-flex;
        align-items: baseline;
        gap: 4px;
        flex: 0 0 auto;
        padding: 5px 8px;
        border: 1px solid #e9eaf1;
        border-radius: 7px;
        background: #f8f8fb;
        color: #8991a0;

        strong {
            color: #5e6b91;
            font-size: 13px;
            font-weight: 750;
            font-variant-numeric: tabular-nums;
        }

        span {
            font-size: 10px;
        }
    }

    &__chevron {
        display: grid;
        width: 25px;
        height: 25px;
        flex: 0 0 25px;
        place-items: center;
        border-radius: 6px;
        color: #9299a7;
        transition: transform .2s ease, background .18s ease;

        svg {
            width: 17px;
            height: 17px;
        }

        &--open {
            transform: rotate(180deg);
            background: #f0f1f7;
        }
    }

    &__content {
        padding: 0 15px 15px;
        border-top: 1px solid #eef0f4;
        animation: nomenclature-reveal .18s ease both;
    }

    &__toolbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 12px 0 13px;
    }

    &__search {
        display: flex;
        width: min(100%, 340px);
        min-width: 0;
        align-items: center;
        gap: 7px;
        color: #9aa0ad;

        > svg {
            width: 16px;
            height: 16px;
            flex: 0 0 16px;
        }

        :deep(.n-input) {
            --n-border: 1px solid #e8eaf0 !important;
            --n-border-hover: 1px solid #cbd0e0 !important;
            --n-border-focus: 1px solid #b9c1db !important;
            --n-box-shadow-focus: 0 0 0 2px rgb(101 117 166 / 8%) !important;
            font-size: 11px;
        }
    }

    &__result-count {
        flex: 0 0 auto;
        color: #9aa0ad;
        font-size: 10px;
        font-variant-numeric: tabular-nums;
    }

    &__groups {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
        gap: 13px 24px;
        max-height: 330px;
        overflow: auto;
        padding: 1px 3px 2px 0;
        scrollbar-color: #dce0eb transparent;
        scrollbar-width: thin;
    }

    &__group {
        min-width: 0;

        h3 {
            display: flex;
            align-items: center;
            gap: 7px;
            margin: 0 0 6px;
            color: #586585;
            font-size: 11px;
            font-weight: 750;
            line-height: 1.4;
        }

        ul {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
            gap: 3px 14px;
            margin: 0;
            padding: 0;
            list-style: none;
        }

        li {
            position: relative;
            min-width: 0;
            padding: 3px 0 3px 10px;
            color: #687182;
            font-size: 10px;
            line-height: 1.4;
            overflow-wrap: anywhere;

            &::before {
                position: absolute;
                top: 9px;
                left: 0;
                width: 3px;
                height: 3px;
                border-radius: 50%;
                background: #aeb6cc;
                content: "";
            }
        }
    }

    &__group-count {
        display: inline-grid;
        min-width: 17px;
        height: 17px;
        place-items: center;
        padding: 0 4px;
        border-radius: 5px;
        background: #f0f1f7;
        color: #7f8bab;
        font-size: 9px;
        font-weight: 650;
        font-variant-numeric: tabular-nums;
    }

    &__empty,
    &__no-results {
        padding: 17px 0 3px;
        color: #9299a7;
        font-size: 11px;
    }
}

@keyframes nomenclature-reveal {
    from {
        opacity: 0;
    }

    to {
        opacity: 1;
    }
}

.content-section {
    display: flex;
    flex-direction: column;
    gap: 18px;
    animation: slide-up .4s ease both;
}

.section-heading,
.result-group__heading {
    padding: 0 5px 5px;
}

.section-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;

    &__eyebrow {
        color: #818ba8;
        font-size: 10px;
        font-weight: 750;
        letter-spacing: 1.5px;
    }

    h2 {
        margin: 6px 0 5px;
        color: #2e3543;
        font-size: 20px;
        font-weight: 750;
        letter-spacing: -.5px;
    }

    p {
        margin: 0;
        color: #8c94a2;
        font-size: 12px;
    }
}

.text-button {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 9px 13px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: #fff;
    color: #707c99;
    font-family: inherit;
    font-size: 12px;
    font-weight: 650;
    cursor: pointer;
    transition: color .2s ease, border-color .2s ease, background .2s ease;

    &:hover {
        border-color: #c6cce0;
        background: #f3f4fa;
        color: var(--accent-dark);
    }

    svg {
        width: 16px;
        height: 16px;
    }
}

/* Фильтры */

.filters-panel {
    display: flex;
    flex-direction: column;
    gap: 15px;
    padding: 17px 19px;
    border: 1px solid var(--border);
    border-radius: 11px;
    background: #fff;
    box-shadow: 0 2px 8px rgb(35 43 58 / 2%);

    &__heading {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding-bottom: 2px;
    }

    &__title {
        display: flex;
        align-items: center;
        gap: 8px;
        color: #566176;
        font-size: 12px;
        font-weight: 700;

        svg {
            width: 17px;
            height: 17px;
            color: #8792ad;
        }
    }
}

.filters-reset,
.matched-clients__reset {
    padding: 4px 0;
    border: 0;
    background: transparent;
    color: #8992a5;
    font-family: inherit;
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
    transition: color .16s ease;

    &:hover {
        color: #48577f;
    }
}

.filter-group {
    display: grid;
    grid-template-columns: 105px minmax(0, 1fr);
    align-items: center;
    gap: 15px;

    &:not(:last-child) {
        padding-bottom: 13px;
        border-bottom: 1px solid #f0f1f5;
    }
}

.filter-label {
    padding: 0;
    color: #9299a7;
    font-size: 11px;
    font-weight: 600;
}

.filter-options {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    min-width: 0;
    padding: 3px;
    border-radius: 8px;
    background: #f5f6f9;
}

.filter-option {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    min-height: 30px;
    padding: 5px 11px;
    border: 1px solid transparent;
    border-radius: 6px;
    background: transparent;
    color: #727b8b;
    font-family: inherit;
    font-size: 11px;
    font-weight: 550;
    white-space: nowrap;
    cursor: pointer;
    transition:
        background .16s ease,
        color .16s ease,
        box-shadow .16s ease;

    > span {
        display: inline-grid;
        place-items: center;
        min-width: 18px;
        height: 18px;
        padding: 0 4px;
        border-radius: 5px;
        background: rgb(110 120 140 / 8%);
        color: #8992a1;
        font-size: 10px;
        font-weight: 650;
        font-variant-numeric: tabular-nums;
    }

    &:hover:not(.filter-option--active) {
        background: rgb(255 255 255 / 75%);
        color: #48577f;
    }

    &--active {
        border-color: #e5e8f1;
        background: #fff;
        color: #4e5e88;
        box-shadow: 0 1px 3px rgb(35 43 58 / 7%);

        > span {
            background: #eef0f7;
            color: #63739e;
        }
    }

    &:focus-visible {
        outline: 2px solid rgb(101 117 166 / 30%);
        outline-offset: 2px;
    }
}

.catalog-sticky {
    position: sticky;
    top: 0;
    z-index: 15;
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 18px 0 14px;
    margin: -35px 0 -2px;
    border-bottom: 1px solid var(--border);
    background: var(--background);
    isolation: isolate;
}

.demands-list {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: 11px;
    background: #fff;
    box-shadow: 0 3px 12px rgb(35 43 58 / 3%);
}

.demand-item {
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: 0 17px;
    margin: 0;

    &:not(:last-child) {
        border-bottom: 1px solid #edf0f4;
    }

    &:hover {
        background: #fafbfc;
    }

    :deep(.demand-row) {
        border-bottom: 0;
    }
}

.search-results {
    margin-top: 3px;
    animation: none;

    &__sticky {
        position: sticky;
        top: 0;
        z-index: 20;
        padding: 18px 0 14px;
        margin: -18px 0 -2px;
        border-bottom: 1px solid #e1e5ed;
        background: #f5f6f8;
    }

    .section-heading {
        animation: none;
    }
}

.search-results__actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 15px;
}

.result-stats {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 14px;

    span {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        color: #6f798a;
        font-size: 11px;
        font-weight: 650;
    }

    i {
        width: 8px;
        height: 8px;
        border-radius: 50%;
    }

    &__exact i {
        background: #6d9d85;
        box-shadow: 0 0 0 3px rgb(109 157 133 / 12%);
    }

    &__similar i {
        background: #7894c0;
        box-shadow: 0 0 0 3px rgb(120 148 192 / 12%);
    }
}

.result-group {
    display: flex;
    flex-direction: column;
    gap: 12px;
    animation: slide-up .35s ease both;

    &__heading {
        display: flex;
        align-items: center;
        justify-content: space-between;

        h3 {
            margin: 0;
            color: #414b5e;
            font-size: 14px;
            font-weight: 750;
        }

        span {
            display: block;
            margin-top: 4px;
            color: #9299a7;
            font-size: 11px;
        }
    }
}

.client-results {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: #fff;
    box-shadow: 0 2px 8px rgb(35 43 58 / 2%);
}

.client-result {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 55px;
    padding: 9px 15px;
    border: 0;
    background: #fff;
    text-align: left;
    cursor: pointer;
    transition: background .2s ease;

    &:not(:last-child) {
        border-bottom: 1px solid #edf0f4;
    }

    &:hover {
        background: #f6f7fb;
    }

    &__avatar {
        display: grid;
        flex: 0 0 34px;
        place-items: center;
        width: 34px;
        height: 34px;
        border: 1px solid #e7e9f1;
        border-radius: 9px;
        background: #f0f1f7;
        color: #7181ad;

        svg {
            width: 19px;
            height: 19px;
        }
    }

    &__name {
        flex: 1;
        min-width: 0;
        color: #414b5d;
        font-size: 13px;
        font-weight: 650;
        overflow-wrap: anywhere;
    }

    &__arrow {
        width: 17px;
        height: 17px;
        color: #a2a9b5;
        transition: color .2s ease;
    }

    &:hover &__arrow {
        color: var(--accent);
    }
}

.matched-clients {
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 19px 21px;
    border: 1px solid #e3e6ee;
    border-radius: 12px;
    background: #fff;
    box-shadow: 0 2px 8px rgb(35 43 58 / 3%), 0 8px 20px rgb(35 43 58 / 2%);
    animation: slide-up .3s ease both;

    &__header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding-bottom: 13px;
        border-bottom: 1px solid #edf0f4;

        h3 {
            margin: 0;
            color: #354052;
            font-size: 14px;
            font-weight: 750;
        }

        > div > span {
            display: block;
            margin-top: 4px;
            color: #9299a7;
            font-size: 11px;
        }
    }

    &__copy-all {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        gap: 7px;
        min-height: 30px;
        padding: 7px 8px;
        border: 1px solid #d8dced;
        border-radius: 7px;
        background: #f0f1f8;
        color: #596b9c;
        font-family: inherit;
        font-size: 11px;
        font-weight: 700;
        white-space: nowrap;
        cursor: pointer;
        transition: background .2s ease, border-color .2s ease, color .2s ease;

        svg {
            width: 15px;
            height: 15px;
        }

        &:hover {
            border-color: #b8c2df;
            background: #e7eaf5;
            color: #48577f;
        }
    }

    &__filters {
        display: flex;
        justify-content: space-between;
        gap: 15px;
    }

    &__filter {
        display: flex;
        flex-direction: column;
        gap: 8px;
    }

    &__filter-label {
        color: #8490a2;
        font-size: 10px;
        font-weight: 750;
        letter-spacing: .8px;
        text-transform: uppercase;
    }

    &__reset {
        align-self: flex-start;
        margin-top: -5px;
    }

    &__summary {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 12px;
        min-height: 53px;
        padding: 10px 14px;
        border: 1px solid #e7e9f0;
        border-radius: 8px;
        background: #f8f8fb;
    }

    &__summary-item {
        display: flex;
        align-items: baseline;
        gap: 6px;

        strong {
            color: #586b9e;
            font-size: 19px;
            font-weight: 750;
            line-height: 1;
            font-variant-numeric: tabular-nums;
        }

        span {
            color: #778092;
            font-size: 11px;
        }
    }

    &__summary-divider {
        width: 1px;
        height: 22px;
        background: #dfe2eb;
    }

    &__summary-context {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        margin-left: auto;
        color: #8490a2;
        font-size: 10px;

        span {
            color: #bdc3cf;
        }
    }

    &__names {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 0 22px;
        padding: 2px 4px;
    }

    &__name {
        display: block;
        min-width: 0;
        padding: 9px 3px;
        border-bottom: 1px solid #edf0f4;
        color: #596475;
        font-size: 12px;
        line-height: 1.45;
        overflow-wrap: anywhere;
        transition: color .15s ease;

        &:hover {
            color: var(--accent-dark);
        }
    }

    &__empty-state {
        display: flex;
        justify-content: center;
        padding: 20px;
        border: 1px dashed #e2e5ed;
        border-radius: 8px;
        background: #fafafd;

        :deep(.n-empty__description) {
            color: #8992a1;
            font-size: 12px;
        }
    }
}

.radio-options {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    border: 1px solid #e8eaf0;
    border-radius: 8px;
    gap: 4px;
    padding: 2px 5px;
    background: #f5f6f9;

    &--branches {
        .radio-option {
            max-width: 260px;
        }
    }
}

.radio-option {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 26px;
    padding: 4px 12px;
    border: 1px solid transparent;
    border-radius: 6px;
    background: transparent;
    color: #788191;
    font-family: inherit;
    font-size: 11px;
    font-weight: 550;
    text-align: left;
    white-space: nowrap;
    cursor: pointer;
    user-select: none;
    transition:
        background .16s ease,
        color .16s ease,
        border-color .16s ease,
        box-shadow .16s ease;

    &:hover:not(.radio-option--active) {
        background: rgb(255 255 255 / 70%);
        color: #53638f;
    }

    &--active {
        border-color: #e3e6ef;
        background: #fff;
        color: #4e5e88;
        font-weight: 650;
        box-shadow: 0 1px 3px rgb(35 43 58 / 7%);

        .radio-option__count {
            background: #eef0f7;
            color: #63739e;
        }
    }

    &__count {
        display: inline-grid;
        place-items: center;
        min-width: 19px;
        height: 19px;
        padding: 0 5px;
        border-radius: 5px;
        background: rgb(110 120 140 / 8%);
        color: #8992a1;
        font-size: 10px;
        font-weight: 650;
        font-variant-numeric: tabular-nums;
    }

    &:focus-visible {
        outline: 2px solid rgb(101 117 166 / 30%);
        outline-offset: 2px;
    }
}

.empty-state {
    display: flex;
    justify-content: center;
    padding: 48px 20px;
    border: 1px dashed #dce1eb;
    border-radius: 11px;
    background: radial-gradient(ellipse at center, #fff, #f8f8fb 75%);

    :deep(.n-empty__description) {
        color: #8992a1;
        font-size: 13px;
    }

    :deep(.n-empty__icon) {
        color: #a5aec5;
    }
}

.welcome-state {
    min-height: 390px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 36px 20px 44px;
    text-align: center;
    animation: welcome-appear .35s ease both;
    user-select: none;
}

.welcome-art {
    position: relative;
    width: 190px;
    height: 165px;
    display: grid;
    place-items: center;
    margin-bottom: 24px;
    animation: art-float 4s ease-in-out infinite;
}

.art-ring {
    position: absolute;
    border: 1px solid #e8eaf1;
    border-radius: 50%;

    &--outer {
        width: 158px;
        height: 158px;
        background: radial-gradient(circle, #f0f1f8, #fff);
        animation: ring-breathe 5s ease-in-out infinite;
    }

    &--inner {
        width: 112px;
        height: 112px;
        border-style: dashed;
        border-color: #dce0ed;
        animation: ring-rotate 24s linear infinite;
    }
}

.art-search {
    position: relative;
    z-index: 2;
    width: 76px;
    height: 76px;
    display: grid;
    place-items: center;
    border-radius: 25px;
    color: #6575a6;
    background: #fff;
    border: 1px solid #e8eaf1;
    box-shadow:
        0 8px 24px rgb(46 55 80 / 7%),
        0 2px 5px rgb(46 55 80 / 3%);

    svg {
        width: 48px;
        height: 48px;
    }
}

.art-card {
    position: absolute;
    z-index: 3;
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 9px 11px;
    border: 1px solid #edf0f4;
    border-radius: 10px;
    background: #fff;
    box-shadow: 0 5px 16px rgb(30 38 55 / 6%);
    color: #697283;
    font-size: 10px;
    font-weight: 600;
    white-space: nowrap;

    &--left {
        left: -3px;
        top: 28px;
        animation: card-float 4.5s ease-in-out infinite;
    }

    &--right {
        right: -9px;
        bottom: 23px;
        animation: card-float 4.5s ease-in-out infinite;
        animation-delay: -2.25s;
    }

    &__icon {
        font-size: 17px;
        color: #8795bb;
        line-height: 1;
    }

    &__dot {
        width: 5px;
        height: 5px;
        border-radius: 50%;
        background: #8999c2;
    }
}

.art-check {
    display: grid;
    place-items: center;
    width: 17px;
    height: 17px;
    border-radius: 50%;
    color: #fff;
    background: #7889b7;
    font-size: 11px;
}

.art-spark {
    position: absolute;
    color: #a4aecb;

    &--one {
        top: 10px;
        right: 35px;
        font-size: 17px;
        animation: spark-float 3s ease-in-out infinite;
    }

    &--two {
        left: 28px;
        bottom: 17px;
        font-size: 30px;
        animation: spark-float 3.5s ease-in-out infinite reverse;
    }
}

.welcome-copy {
    max-width: 390px;

    h2 {
        margin: 0;
        color: #303746;
        font-size: 22px;
        font-weight: 650;
        letter-spacing: -.6px;
    }

    p {
        max-width: 340px;
        margin: 9px auto 19px;
        color: #8991a0;
        font-size: 12px;
        line-height: 1.65;
    }
}

.welcome-label {
    display: inline-block;
    margin-bottom: 10px;
    color: #8c96b1;
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 2px;
}

.welcome-hints {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: 7px;

    span {
        padding: 6px 10px;
        border: 1px solid #edf0f4;
        border-radius: 6px;
        color: #7c8595;
        background: #fafafd;
        font-size: 10px;
        font-weight: 500;
    }
}

.export-button {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 37px;
    padding: 8px 14px;
    border: 1px solid #d9deed;
    border-radius: 8px;
    background: #fff;
    color: #6575a6;
    font-family: inherit;
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
    transition: background .2s ease, border-color .2s ease, box-shadow .2s ease;

    &:hover {
        border-color: #b8c2df;
        background: #eef0f8;
        box-shadow: 0 3px 10px rgb(101 117 166 / 9%);
    }

    svg {
        width: 17px;
        height: 17px;
    }
}

@keyframes welcome-appear {
    from { opacity: 0; }
    to { opacity: 1; }
}

@keyframes slide-up {
    from {
        opacity: 0;
    }

    to {
        opacity: 1;
    }
}

@keyframes art-float {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(-5px); }
}

@keyframes ring-breathe {
    0%, 100% { transform: scale(1); opacity: .8; }
    50% { transform: scale(1.035); opacity: 1; }
}

@keyframes ring-rotate {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
}

@keyframes card-float {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(-4px); }
}

@keyframes spark-float {
    0%, 100% { transform: translateY(0); opacity: .65; }
    50% { transform: translateY(-5px); opacity: 1; }
}

@media (max-width: 1100px) {
    .client-overview {
        grid-template-columns: minmax(0, 1fr) auto;
        gap: 18px;

        &__meta {
            grid-column: 1 / -1;
            grid-row: 2;
            padding: 14px 0 0;
            border-top: 1px solid #edf0f4;
            border-left: 0;
        }

        &__stat {
            grid-column: 2;
            grid-row: 1;
        }
    }
}

@media (max-width: 800px) {
    .client-demands-page {
        padding: 20px;
    }

    .page-header {
        padding: 23px 22px;

        &__top {
            margin-bottom: 20px;
        }
    }

    .search-results__actions {
        justify-content: flex-start;
    }

    .filter-group {
        grid-template-columns: 1fr;
        gap: 7px;
    }

    .filter-label {
        padding-left: 3px;
    }
}

@media (max-width: 700px) {
    .matched-clients__names {
        grid-template-columns: 1fr;
    }
}

@media (max-width: 600px) {
    .welcome-state {
        min-height: 310px;
        padding: 25px 12px;
    }

    .welcome-art {
        width: 170px;
        height: 150px;
        margin-bottom: 15px;
    }

    .art-ring--outer {
        width: 140px;
        height: 140px;
    }

    .art-ring--inner {
        width: 100px;
        height: 100px;
    }

    .welcome-copy h2 {
        font-size: 20px;
    }

    .welcome-copy p {
        font-size: 11px;
    }

    .client-demands-page {
        padding: 14px 11px;
    }

    .page-header {
        padding: 20px 16px;
        margin-bottom: 20px;
        border-radius: 12px;

        &__top {
            align-items: flex-start;
            gap: 10px;
            margin-bottom: 19px;
        }

        &__counter {
            padding-left: 13px;
        }

        &__counter-value {
            font-size: 24px;
        }

        &__counter-label {
            max-width: 75px;
            font-size: 10px;
            text-align: right;
        }
    }

    .page-heading {
        h1 {
            font-size: 21px;
        }

        p {
            max-width: 240px;
            font-size: 12px;
            line-height: 1.5;
        }
    }

    .search-field {
        min-height: 50px;

        :deep(.n-input__input-el) {
            height: 48px;
            font-size: 12px;
        }

        :deep(.n-input-wrapper) {
            padding-left: 43px;
            padding-right: 90px;
        }

        &__icon {
            left: 13px;
            width: 19px;
            height: 19px;
        }

        &__clear {
            right: 43px;
            width: 26px;
            height: 26px;
        }

        &__shortcut {
            right: 10px;
            font-size: 8px;
        }
    }

    .search-area__hint {
        gap: 7px;
        font-size: 10px;
        line-height: 1.5;
    }

    .client-overview {
        gap: 14px;
        padding: 15px;
        margin-bottom: 22px;

        &__meta {
            flex-direction: column;
            gap: 12px;
        }

        &__stat {
            min-width: 65px;
            padding-left: 12px;
        }

        &__name strong {
            font-size: 12px;
        }
    }

    .purchased-nomenclatures {
        margin-top: -7px;

        &__toggle {
            min-height: 62px;
            gap: 9px;
            padding: 10px;
        }

        &__toggle-icon {
            width: 31px;
            height: 31px;
            flex-basis: 31px;
        }

        &__hint {
            display: none;
        }

        &__content {
            padding: 0 10px 12px;
        }

        &__toolbar {
            align-items: flex-start;
            flex-direction: column;
            gap: 7px;
        }

        &__search {
            width: 100%;
        }

        &__groups {
            grid-template-columns: 1fr;
            gap: 12px;
            max-height: 280px;
        }

        &__group ul {
            grid-template-columns: 1fr;
        }
    }

    .section-heading {
        align-items: flex-start;

        h2 {
            font-size: 18px;
        }
    }

    .catalog-sticky {
        gap: 13px;
        padding: 13px 0 12px;
        margin-top: -13px;
    }

    .filters-panel {
        gap: 12px;
        padding: 13px;
    }

    .filter-options {
        gap: 4px;
        padding: 3px;
    }

    .filter-option {
        min-height: 29px;
        padding: 4px 9px;
        font-size: 10px;
    }

    .demand-item {
        padding: 0 10px;
    }

    .search-results__sticky {
        padding: 13px 0 12px;
        margin-top: -13px;
    }

    .search-results__actions {
        align-items: flex-start;
        flex-direction: column;
        gap: 11px;
    }

    .result-stats {
        gap: 9px;

        span {
            font-size: 10px;
        }
    }

    .matched-clients {
        padding: 14px;

        &__header {
            align-items: flex-start;
        }

        &__copy-all {
            min-height: 30px;
            padding: 6px 9px;
            font-size: 10px;
        }

        &__summary {
            gap: 9px;
        }

        &__summary-context {
            width: 100%;
            margin-left: 0;
        }
    }

    .radio-options {
        gap: 6px;
    }

    .radio-option {
        min-height: 32px;
        padding: 6px 8px;
        font-size: 10px;
    }

    .welcome-state {
        min-height: 290px;
        padding: 30px 12px;

        &__tips {
            gap: 11px 15px;
        }

        > p {
            font-size: 12px;
        }
    }
}

@media (max-width: 420px) {
    .page-heading {
        h1 {
            font-size: 19px;
        }

        p {
            max-width: 190px;
        }
    }

    .section-heading {
        flex-direction: column;
        gap: 10px;
    }

    .client-overview {
        grid-template-columns: minmax(0, 1fr) auto;

        &__meta-item strong {
            max-width: 230px;
        }
    }

    .result-stats {
        flex-direction: column;
        align-items: flex-start;
    }

    .export-button {
        width: 100%;
        justify-content: center;
    }

    .welcome-state__tips {
        flex-direction: column;
        align-items: flex-start;
    }

    .matched-clients__header {
        align-items: flex-start;
        flex-direction: column;
    }
}

@media (max-width: 380px) {
    .welcome-hints {
        gap: 5px;

        span {
            padding: 6px 8px;
            font-size: 9px;
        }
    }
}

@media (prefers-reduced-motion: reduce) {
    *,
    *::before,
    *::after {
        scroll-behavior: auto !important;
        animation-duration: .01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: .01ms !important;
    }
}

</style>