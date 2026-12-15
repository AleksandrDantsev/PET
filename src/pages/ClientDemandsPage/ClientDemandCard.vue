<script setup lang="ts">
import { computed } from "vue";

import type { DataObject } from "@/types/TableSheetData";
import { useCopyToClipboard } from "@/composables/useCopyToClipboard";
import { setColorText } from "@/utils/colorHelpers";
import { CONST_TITLES } from "@/configs/CONFIG_CONST";
import { normalizeForSorting } from "@/utils/normalize";
import {
    formatValue,
    formatRange,
    formatLitrazh,
} from "@/utils/demandFormatters";

type MatchType = "exact" | "interchangeable" | null;

const {
    CONTRAGENT,
    MANAGER,
    STANDARD,
    LITRAZH,
    WEIGHT_FROM,
    WEIGHT_TO,
    PRIMARY_COLOR,
    TYPE_OF_PRODUCT,
    BRANCH_DELIVERY,
} = CONST_TITLES;

const { copy } = useCopyToClipboard();

const copyClientName = () => {
    copy(props.demand[CONTRAGENT], "Контрагент скопирован");
};

const CLIENT_NOMENCLATURES_TITLE =
    "Номенклатуры которые берет клиент (разделитель ; )";

const props = withDefaults(
    defineProps<{
        demand: DataObject;
        normalizedSearchQuery: string;
        matchType?: MatchType;
        showClient?: boolean;
    }>(),
    {
        matchType: null,
        showClient: false,
    },
);

function getString(value: unknown): string {
    return value == null ? "" : String(value);
}

function formatInfo(value: unknown): string {
    return getString(value).trim() || "Не указано";
}

const clientName = computed(() =>
    formatInfo(props.demand[CONTRAGENT]),
);

const productType = computed(() =>
    formatValue(props.demand[TYPE_OF_PRODUCT]),
);

const fields = computed(() => {
    const {
        [STANDARD]: standard,
        [LITRAZH]: litrazh,
        [WEIGHT_FROM]: weightFrom,
        [WEIGHT_TO]: weightTo,
    } = props.demand;

    return [
        {
            key: "standard",
            label: "Стандарт",
            value: formatValue(standard),
        },
        {
            key: "litrazh",
            label: "Литраж",
            value: formatLitrazh(litrazh),
        },
        {
            key: "grams",
            label: "Граммаж",
            value: formatRange(weightFrom, weightTo),
        },
        {
            key: "manager",
            label: "Менеджер",
            value: formatValue(props.demand[MANAGER]),
        },
        {
            key: "branch",
            label: "Филиал",
            value: formatValue(props.demand[BRANCH_DELIVERY]),
        },
    ];
});

const colors = computed(() =>
    setColorText(props.demand[PRIMARY_COLOR]).filter(
        value => value.colorName !== "-",
    ),
);

function isWhiteColor(color: string): boolean {
    const normalized = color.trim().toLowerCase();

    return [
        "#fff",
        "#ffffff",
        "white",
        "rgb(255, 255, 255)",
        "rgba(255, 255, 255, 1)",
    ].includes(normalized);
}

const purchasedNomenclatures = computed(() => {
    const value = props.demand[CLIENT_NOMENCLATURES_TITLE];

    if (value == null || value === "") return [];

    return getString(value)
        .split(";")
        .map(item => item.trim())
        .filter(Boolean);
});

const matchLabel = computed(() => {
    if (props.matchType === "exact") {
        return "Точное совпадение";
    }

    if (props.matchType === "interchangeable") {
        return "Взаимозаменяемая позиция";
    }

    return "";
});
</script>

<template>
    <article class="demand-card">
        <div
            v-if="matchType"
            class="demand-card__match"
            :class="`demand-card__match--${matchType}`"
        >
            <i />
            {{ matchLabel }}
        </div>

        <div v-if="showClient" class="demand-card__client">
            <span class="demand-card__eyebrow">КЛИЕНТ</span>
            <strong
                class="demand-card__client-name"
                @click="copyClientName"
            >
                {{ clientName }}
            </strong>
        </div>

        <div class="demand-card__body">
            <div class="demand-card__heading">
                <div class="demand-card__product">
                    <span class="demand-card__eyebrow">
                        ТИП ПРОДУКЦИИ
                    </span>

                    <strong class="demand-card__product-title">
                        {{ productType }}
                    </strong>
                </div>
                <div
                    v-if="colors.length"
                    class="demand-card__colors"
                >
                    <span
                        v-for="color in colors"
                        :key="`${color.colorName}-${color.color}`"
                        class="demand-card__color-chip"
                        :class="{
                            'demand-card__color-chip--white': isWhiteColor(color.color),
                        }"
                        :style="{
                            '--chip-color': color.color,
                        }"
                    >
                        {{ color.colorName || "-" }}
                    </span>
                </div>
            </div>

            <div class="demand-card__fields">
                <div
                    v-for="field in fields"
                    :key="field.key"
                    class="demand-card__field"
                >
                    <span>{{ field.label }}</span>
                    <strong>{{ field.value }}</strong>
                </div>
            </div>
        </div>

        <details
            v-if="purchasedNomenclatures.length"
            class="purchased-list"
        >
            <summary>
                <span class="purchased-list__icon">
                    <svg viewBox="0 0 24 24" fill="none">
                        <path
                            d="M5 6H19M5 12H19M5 18H14"
                            stroke="currentColor"
                            stroke-width="1.7"
                            stroke-linecap="round"
                        />
                    </svg>
                </span>

                <span>Закупаемые номенклатуры</span>

                <span class="purchased-list__count">
                    {{ purchasedNomenclatures.length }}
                </span>

                <svg
                    class="purchased-list__chevron"
                    viewBox="0 0 24 24"
                    fill="none"
                >
                    <path
                        d="M6 9L12 15L18 9"
                        stroke="currentColor"
                        stroke-width="1.8"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                    />
                </svg>
            </summary>

            <ul>
                <li
                    v-for="(name, index) in purchasedNomenclatures"
                    :key="`${name}-${index}`"
                >
                    <span
                        :class="{
                            'purchased-list__item--matched':
                                normalizedSearchQuery === normalizeForSorting(name),
                        }"
                    >
                        {{ name }}
                    </span>
                </li>
            </ul>
        </details>
    </article>
</template>

<style scoped lang="scss">
.demand-card {
    min-width: 0;
    padding: 12px 10px;

    &__match {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        margin-bottom: 10px;
        font-size: 11px;
        font-weight: 650;

        i {
            width: 6px;
            height: 6px;
            border-radius: 50%;
        }

        &--exact {
            color: #72c990;

            i {
                background: #72c990;
            }
        }

        &--interchangeable {
            color: #739ec7;

            i {
                background: #739ec7;
            }
        }
    }

    &__client {
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding-bottom: 11px;
    }

    &__eyebrow {
        color: #a0aaa2;
        font-size: 9px;
        font-weight: 700;
        letter-spacing: 0.8px;
    }

    &__client strong {
        color: #536157;
        font-size: 12px;
        font-weight: 650;
        overflow-wrap: anywhere;
    }

    &__body {
        min-width: 0;
    }

    &__heading {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 12px;
    }

    &__product {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 5px;
    }

    &__product-title {
        color: #344f3c;
        font-size: 17px;
        font-weight: 750;
        line-height: 1.25;
        letter-spacing: -0.3px;
    }

    &__colors {
        display: flex;
        flex-wrap: wrap;
        justify-content: flex-end;
        align-items: center;
        gap: 4px;
        min-width: 0;
    }

    &__color-chip {
        display: inline-flex;
        align-items: center;
        min-height: 19px;
        padding: 1px 7px;
        color: color-mix(in srgb, var(--chip-color) 80%, #292929);
        font-size: 10px;
        font-weight: 550;
        line-height: 1.3;
        white-space: nowrap;
        user-select: none;
        cursor: default;
        background: color-mix(in srgb, var(--chip-color) 10%, white);
        border: 1px solid color-mix(in srgb, var(--chip-color) 16%, white);
        border-radius: 5px;
        transition:
            background-color 0.15s ease,
            border-color 0.15s ease;

        &:hover {
            background: color-mix(in srgb, var(--chip-color) 17%, white);
            border-color: color-mix(in srgb, var(--chip-color) 25%, white);
        }

        &--white {
            color: #55555a;
            background: #fff;
            border-color: #dedee3;

            &:hover {
                background: #f5f5f7;
                border-color: #c7c7cc;
            }
        }
    }

    &__fields {
        display: flex;
        flex-wrap: wrap;
        gap: 10px 28px;
    }

    &__client-name {
    cursor: pointer;
    transition: opacity 0.15s ease;
    user-select: none;
    &:hover {
        opacity: 0.7;
    }

    &:active {
        opacity: 0.5;
    }
}

    &__field {
        display: flex;
        flex-direction: column;
        gap: 4px;

        span {
            color: #9aa59d;
            font-size: 10px;
        }

        strong {
            color: #58645c;
            font-size: 11px;
            font-weight: 600;
        }
    }
}

.purchased-list {
    padding: 0 0 2px;
    margin-top: 5px;

    summary {
        display: flex;
        align-items: center;
        gap: 8px;
        min-height: 32px;
        cursor: pointer;
        list-style: none;
        color: #7d8b81;
        font-size: 10px;
        font-weight: 600;

        &::-webkit-details-marker {
            display: none;
        }
    }

    &__icon {
        display: grid;
        place-items: center;
        width: 19px;
        height: 19px;
        border-radius: 5px;
        background: #f0f4f0;
        color: #819788;

        svg {
            width: 13px;
            height: 13px;
        }
    }

    &__item--matched {
        color: #42da77;
        font-weight: 650;
    }

    &__count {
        padding: 2px 6px;
        border-radius: 4px;
        background: #eff4f0;
        color: #6f8d77;
        font-size: 9px;
    }

    &__chevron {
        width: 15px;
        height: 15px;
        margin-left: auto;
        color: #a2ada4;
        transition: transform 0.18s ease;
    }

    &[open] &__chevron {
        transform: rotate(180deg);
    }

    ul {
        display: flex;
        flex-direction: column;
        gap: 6px;
        margin: 7px 0 2px 27px;
        padding: 0;
        list-style: none;
    }

    li {
        position: relative;
        padding-left: 12px;
        color: #69766d;
        font-size: 10px;
        line-height: 1.5;
        overflow-wrap: anywhere;

        &::before {
            position: absolute;
            top: 6px;
            left: 0;
            width: 4px;
            height: 4px;
            border-radius: 50%;
            background: #a6b8aa;
            content: "";
        }
    }
}
</style>