
<script setup lang="ts">
import { computed, ref, watch } from "vue";

import type {
    DataObject,
    IGoogleTableData,
} from "@/types/TableSheetData";

import { dataToObjects } from "@/helpers/dataHandlers";
import { check } from "@/helpers/checkInterchangeablePositions";
import { CONST_TITLES } from "@/configs/CONFIG_CONST";
import { normalizeForSorting } from "@/utils/normalize";

import ClientDemandCard from "./ClientDemandCard.vue";

import { NEmpty, NSelect } from "naive-ui";

const props = defineProps<{
    interchangeableData: IGoogleTableData | null;
}>();

const ALL_TYPES = "Все";

const selectedContragent = ref<string | null>(null);
const selectedType = ref(ALL_TYPES);
const selectedStandard = ref(ALL_TYPES);

const demandObjects = computed<DataObject[]>(() => {
    if (!props.interchangeableData) return [];

    return dataToObjects(props.interchangeableData);
});

const contragentOptions = computed(() => {
    const names = new Set<string>();

    demandObjects.value.forEach(item => {
        const name = String(
            item[CONST_TITLES.CONTRAGENT] ?? ""
        ).trim();

        if (name) names.add(name);
    });

    return Array.from(names)
        .sort((a, b) =>
            normalizeForSorting(a).localeCompare(
                normalizeForSorting(b),
                undefined,
                { sensitivity: "base" }
            )
        )
        .map(name => ({
            label: name,
            value: name,
        }));
});

const clientDemands = computed<DataObject[]>(() => {
    if (!selectedContragent.value) return [];

    return demandObjects.value.filter(item =>
        check.checkContragent(
            String(item[CONST_TITLES.CONTRAGENT] ?? ""),
            selectedContragent.value!,
        )
    );
});

const clientInfo = computed(() => {
    const first = clientDemands.value[0];

    if (!first) return null;

    return {
        contragent: first[CONST_TITLES.CONTRAGENT],
        branch: first[CONST_TITLES.BRANCH_DELIVERY],
        manager: first[CONST_TITLES.MANAGER],
    };
});

const productTypes = computed(() => {
    const types = new Set<string>();

    clientDemands.value.forEach(item => {
        const type = String(
            item[CONST_TITLES.TYPE_OF_PRODUCT] ?? ""
        ).trim();

        if (type) types.add(type);
    });

    return Array.from(types).sort((a, b) =>
        a.localeCompare(b, "ru")
    );
});

const productStandards = computed(() => {
    const standards = new Set<string>();

    clientDemands.value.forEach(item => {
        const standard = String(
            item[CONST_TITLES.STANDARD] ?? ""
        ).trim();

        if (standard) standards.add(standard);
    });

    return Array.from(standards).sort((a, b) =>
        a.localeCompare(b, "ru", { numeric: true })
    );
});

const typeOptions = computed(() => [
    {
        label: ALL_TYPES,
        value: ALL_TYPES,
        count: clientDemands.value.length,
    },
    ...productTypes.value.map(type => ({
        label: type,
        value: type,
        count: clientDemands.value.filter(item =>
            String(
                item[CONST_TITLES.TYPE_OF_PRODUCT] ?? ""
            ).trim() === type
        ).length,
    })),
]);

const standardOptions = computed(() => [
    {
        label: ALL_TYPES,
        value: ALL_TYPES,
        count: clientDemands.value.length,
    },
    ...productStandards.value.map(standard => ({
        label: standard,
        value: standard,
        count: clientDemands.value.filter(item =>
            String(
                item[CONST_TITLES.STANDARD] ?? ""
            ).trim() === standard
        ).length,
    })),
]);

const filteredDemands = computed(() => {
    return clientDemands.value.filter(item => {
        const type = String(
            item[CONST_TITLES.TYPE_OF_PRODUCT] ?? ""
        ).trim();

        const standard = String(
            item[CONST_TITLES.STANDARD] ?? ""
        ).trim();

        const matchesType =
            selectedType.value === ALL_TYPES ||
            type === selectedType.value;

        const matchesStandard =
            selectedStandard.value === ALL_TYPES ||
            standard === selectedStandard.value;

        return matchesType && matchesStandard;
    });
});

const formatInfo = (value: unknown): string => {
    if (value == null || String(value).trim() === "") {
        return "Не указано";
    }

    return String(value);
};

watch(selectedContragent, () => {
    selectedType.value = ALL_TYPES;
    selectedStandard.value = ALL_TYPES;
});
</script>

<template>
    <div class="client-demands-page">
        <header class="page-header">
            <div class="page-header__main">
                <div class="page-heading">
                    <h2>Потребности клиентов</h2>
                    <p>
                        Актуальный список заявок и потребностей контрагентов
                    </p>
                </div>
            </div>

            <div class="search-panel">
                <label class="search-panel__label">
                    Контрагент
                </label>

                <NSelect
                    v-model:value="selectedContragent"
                    :options="contragentOptions"
                    filterable
                    clearable
                    placeholder="Найти контрагента..."
                    size="large"
                />

                <span class="search-panel__hint">
                    Выберите клиента для просмотра его потребностей
                </span>
            </div>
        </header>

        <template v-if="selectedContragent">
            <template v-if="clientDemands.length">
                <section class="client-info">
                    <div class="client-info__heading">
                        <span class="client-info__caption">
                            ТЕКУЩИЙ КОНТРАГЕНТ
                        </span>
                        <strong class="client-info__name">
                            {{ formatInfo(clientInfo?.contragent) }}
                        </strong>
                    </div>

                    <div class="client-info__details">
                        <div class="client-info__item">
                            <span>Филиал</span>
                            <strong>
                                {{ formatInfo(clientInfo?.branch) }}
                            </strong>
                        </div>

                        <div class="client-info__item">
                            <span>Менеджер</span>
                            <strong>
                                {{ formatInfo(clientInfo?.manager) }}
                            </strong>
                        </div>
                    </div>

                    <div class="client-info__total">
                        <strong>{{ clientDemands.length }}</strong>
                        <span>потребностей</span>
                    </div>
                </section>

                <section class="demands-section">
                    <div class="section-heading">
                        <div>
                            <h3>Список потребностей</h3>
                            <span>
                                Найдено {{ filteredDemands.length }}
                                из {{ clientDemands.length }} записей
                            </span>
                        </div>

                        <div class="section-heading__decoration">
                            <span></span>
                            ДАННЫЕ КЛИЕНТА
                        </div>
                    </div>

                    <div class="filters-panel">
                        <div class="filters-panel__heading">
                            <div class="filters-panel__title">
                                <svg
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    xmlns="http://www.w3.org/2000/svg"
                                >
                                    <path
                                        d="M4 7H20M7 12H17M10 17H14"
                                        stroke="currentColor"
                                        stroke-width="1.8"
                                        stroke-linecap="round"
                                    />
                                </svg>
                                Фильтрация
                            </div>

                            <button
                                v-if="
                                    selectedType !== ALL_TYPES ||
                                        selectedStandard !== ALL_TYPES
                                "
                                type="button"
                                class="filters-reset"
                                @click="
                                    selectedType = ALL_TYPES;
                                    selectedStandard = ALL_TYPES;
                                "
                            >
                                Сбросить фильтры
                            </button>
                        </div>

                        <div class="filters">
                            <div class="filter-group">
                                <span class="filter-label">
                                    Тип товара
                                </span>

                                <div class="type-filter">
                                    <button
                                        v-for="type in typeOptions"
                                        :key="type.value"
                                        type="button"
                                        class="type-filter__button"
                                        :class="{
                                            'type-filter__button--active':
                                                selectedType === type.value
                                        }"
                                        :aria-pressed="
                                            selectedType === type.value
                                        "
                                        @click="selectedType = type.value"
                                    >
                                        {{ type.label }}
                                        <span>{{ type.count }}</span>
                                    </button>
                                </div>
                            </div>

                            <div class="filter-group">
                                <span class="filter-label">
                                    Стандарт
                                </span>

                                <div class="type-filter">
                                    <button
                                        v-for="standard in standardOptions"
                                        :key="standard.value"
                                        type="button"
                                        class="type-filter__button"
                                        :class="{
                                            'type-filter__button--active':
                                                selectedStandard === standard.value
                                        }"
                                        :aria-pressed="
                                            selectedStandard === standard.value
                                        "
                                        @click="
                                            selectedStandard = standard.value
                                        "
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
                        <ClientDemandCard
                            v-for="(demand, index) in filteredDemands"
                            :key="index"
                            :demand="demand"
                        />
                    </div>

                    <div 
                        v-else 
                        class="empty-wrapper"
                    >
                        <NEmpty
                            description="Нет потребностей по выбранным фильтрам"
                            size="medium"
                        />
                    </div>
                </section>
            </template>

            <div 
                v-else 
                class="empty-wrapper empty-wrapper--large"
            >
                <NEmpty
                    description="У этого контрагента пока нет потребностей"
                    size="medium"
                />
            </div>
        </template>

        <div 
            v-else 
            class="start-state"
        >
            <div class="start-state__icon">
                <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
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
            </div>

            <strong>Выберите контрагента</strong>
            <span>
                Найдите нужного клиента через поиск выше,
                чтобы увидеть список его потребностей
            </span>
        </div>
    </div>
</template>

<style scoped lang="scss">

.client-demands-page {
    --accent: #3977bd;
    --accent-soft: #edf4fb;
    --text-primary: #29323d;
    --text-secondary: #87919d;
    --border: #e9edf2;

    width: 100%;
    min-height: 100%;
    padding: 32px 28px;
    box-sizing: border-box;
    color: var(--text-primary);
}

// Header

.page-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
    margin-bottom: 26px;
    padding: 26px 30px;
    border-radius: 10px;
    background: #252b32;
    color: #fff;

    &__main {
        display: flex;
        align-items: center;
        gap: 18px;
        min-width: 0;
    }

    &__icon {
        display: grid;
        place-items: center;
        width: 52px;
        height: 52px;
        flex-shrink: 0;
        border: 1px solid rgb(255 255 255 / 12%);
        border-radius: 13px;
        background: rgb(255 255 255 / 7%);
        color: #c1d0df;

        svg {
            width: 25px;
            height: 25px;
        }
    }
}

.page-heading {
    min-width: 0;

    &__eyebrow {
        display: block;
        margin-bottom: 5px;
        color: #9eafc0;
        font-size: 10px;
        font-weight: 600;
        letter-spacing: 1.4px;
    }

    h2 {
        margin: 9px 0 5px;
        color: #fff;
        font-size: 25px;
        font-weight: 600;
        letter-spacing: -0.5px;
    }

    p {
        margin: 0;
        color: #b7c0c9;
        font-size: 13px;
    }
}

.search-panel {
    width: min(100%, 390px);
    flex-shrink: 0;

    &__label {
        display: block;
        margin-bottom: 7px;
        color: #c1cbd5;
        font-size: 11px;
        font-weight: 600;
    }

    &__hint {
        display: block;
        margin-top: 6px;
        color: #9eafc0;
        font-size: 10px;
    }
}

// Client info

.client-info {
    display: grid;
    grid-template-columns: minmax(200px, 1.5fr) minmax(0, 2fr) auto;
    align-items: center;
    gap: 24px;
    padding: 20px 22px;
    margin-bottom: 30px;
    border: 1px solid #e4ebf3;
    border-radius: 13px;
    background:
        linear-gradient(110deg, #f7faff 0%, #fbfcfe 65%, #f5f8fc 100%);

    &__heading {
        display: flex;
        flex-direction: column;
        gap: 7px;
        min-width: 0;
    }

    &__caption {
        color: #8b9aaa;
        font-size: 9px;
        font-weight: 750;
        letter-spacing: 0.9px;
    }

    &__name {
        overflow: hidden;
        color: #34465a;
        font-size: 15px;
        font-weight: 700;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    &__details {
        display: flex;
        align-items: center;
        gap: 26px;
        min-width: 0;
        padding-left: 24px;
        border-left: 1px solid #e1e8f0;
    }

    &__item {
        display: flex;
        flex-direction: column;
        gap: 6px;
        min-width: 0;

        span {
            color: #96a0ac;
            font-size: 10px;
        }

        strong {
            overflow: hidden;
            color: #505d6b;
            font-size: 12px;
            font-weight: 600;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
    }

    &__total {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        min-width: 82px;
        padding-left: 22px;
        border-left: 1px solid #e1e8f0;

        strong {
            color: var(--accent);
            font-size: 25px;
            line-height: 1.1;
            font-weight: 750;
        }

        span {
            margin-top: 4px;
            color: #8794a2;
            font-size: 10px;
        }
    }
}

// Demands section

.demands-section {
    display: flex;
    flex-direction: column;
    gap: 17px;
}

.section-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;

    h3 {
        margin: 0;
        color: #303a46;
        font-size: 17px;
        font-weight: 700;
        letter-spacing: -0.2px;
    }

    > div:first-child > span {
        display: block;
        margin-top: 5px;
        color: var(--text-secondary);
        font-size: 11px;
    }

    &__decoration {
        display: flex;
        align-items: center;
        gap: 8px;
        color: #a0a9b4;
        font-size: 9px;
        font-weight: 700;
        letter-spacing: 0.8px;

        span {
            width: 7px;
            height: 7px;
            border-radius: 50%;
            background: #75a5d5;
            box-shadow: 0 0 0 3px #edf4fb;
        }
    }
}

// Filters

.filters-panel {
    padding: 15px 18px 17px;
    border: 1px solid var(--border);
    border-radius: 11px;
    background: #fff;

    &__heading {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 14px;
    }

    &__title {
        display: flex;
        align-items: center;
        gap: 8px;
        color: #586574;
        font-size: 11px;
        font-weight: 700;

        svg {
            width: 17px;
            height: 17px;
            color: #8298ae;
        }
    }
}

.filters-reset {
    padding: 4px 0;
    border: 0;
    background: transparent;
    color: var(--accent);
    font-family: inherit;
    font-size: 10px;
    font-weight: 600;
    cursor: pointer;
    transition: color 0.18s ease;

    &:hover {
        color: #245b98;
    }
}

.filters {
    display: flex;
    flex-direction: column;
    gap: 13px;
}

.filter-group {
    display: flex;
    align-items: flex-start;
    gap: 16px;
}

.filter-label {
    width: 90px;
    flex-shrink: 0;
    padding-top: 7px;
    color: #8a95a2;
    font-size: 11px;
    font-weight: 600;
}

.type-filter {
    display: flex;
    flex: 1;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;

    &__button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        min-height: 31px;
        padding: 5px 10px;
        border: 1px solid #e8edf2;
        border-radius: 7px;
        background: #fff;
        color: #65717e;
        font-family: inherit;
        font-size: 11px;
        font-weight: 550;
        cursor: pointer;
        transition:
            background 0.16s ease,
            color 0.16s ease,
            border-color 0.16s ease;

        > span {
            min-width: 18px;
            padding: 2px 5px;
            border-radius: 5px;
            background: #f0f3f6;
            color: #85909c;
            font-size: 10px;
            text-align: center;
            transition: inherit;
        }

        &:hover {
            border-color: #b8cce1;
            background: #f7faff;
            color: var(--accent);
        }

        &--active {
            border-color: #3977bd;
            background: #3977bd;
            color: #fff;

            > span {
                background: rgb(255 255 255 / 19%);
                color: #fff;
            }

            &:hover {
                border-color: #326ba9;
                background: #326ba9;
                color: #fff;
            }
        }
    }
}

// Demands list

.demands-list {
    display: grid;
    grid-template-columns: repeat(
        auto-fill,
        minmax(min(100%, 390px), 1fr)
    );
    gap: 13px;
}

// Empty states

.empty-wrapper {
    display: flex;
    justify-content: center;
    padding: 45px 20px;
    border: 1px dashed #e4e9ef;
    border-radius: 12px;
    background: #fafbfd;

    &--large {
        margin-top: 24px;
        padding: 65px 20px;
    }
}

.start-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 350px;
    padding: 30px 20px;
    text-align: center;
    user-select: none;

    &__icon {
        display: grid;
        place-items: center;
        width: 62px;
        height: 62px;
        margin-bottom: 17px;
        border: 1px solid #e2ebf5;
        border-radius: 18px;
        background: linear-gradient(145deg, #f4f8fc, #eaf2fa);
        color: #6492c0;

        svg {
            width: 27px;
            height: 27px;
        }
    }

    strong {
        color: #3d4956;
        font-size: 14px;
        font-weight: 700;
    }

    > span {
        max-width: 330px;
        margin-top: 7px;
        color: #929daa;
        font-size: 11px;
        line-height: 1.6;
    }
}

// Responsive

@media (max-width: 900px) {
    .page-header {
        align-items: stretch;
        flex-direction: column;
        gap: 20px;
    }

    .search-panel {
        width: 100%;
    }

    .client-info {
        grid-template-columns: minmax(0, 1fr) auto;

        &__details {
            grid-column: 1 / -1;
            grid-row: 2;
            padding: 14px 0 0;
            border-top: 1px solid #e1e8f0;
            border-left: 0;
        }

        &__total {
            grid-column: 2;
            grid-row: 1;
        }
    }
}

@media (max-width: 600px) {
    .client-demands-page {
        padding: 22px 15px;
    }

    .page-header {
        padding: 22px;
    }

    .page-heading h2 {
        font-size: 20px;
    }

    .client-info {
        gap: 16px;
        padding: 16px;

        &__details {
            flex-direction: column;
            align-items: flex-start;
            gap: 13px;
        }
    }

    .filter-group {
        flex-direction: column;
        gap: 8px;
    }

    .filter-label {
        width: auto;
        padding-top: 0;
    }

    .section-heading__decoration {
        display: none;
    }
}

@media (max-width: 480px) {
    .client-demands-page {
        padding: 18px 12px;
    }

    .page-header {
        padding: 20px 16px;

        &__main {
            align-items: flex-start;
            gap: 12px;
        }

        &__icon {
            width: 43px;
            height: 43px;
            border-radius: 12px;

            svg {
                width: 21px;
                height: 21px;
            }
        }
    }

    .page-heading h2 {
        font-size: 18px;
    }

    .demands-list {
        grid-template-columns: 1fr;
    }

    .filters-panel {
        padding: 13px;
    }
}
</style>
