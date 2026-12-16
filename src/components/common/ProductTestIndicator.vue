<script setup lang="ts">
import { computed, ref } from "vue";
import {
    NButton,
    NDatePicker,
    NInput,
    NPopover,
    NPopconfirm,
    NSwitch,
    NTooltip,
} from "naive-ui";

import { capitalize } from "@/utils/normalize";
import type { DataObject } from "@/types/TableSheetData";
import type { useTableTests } from "@/composables/useTableTests";
import type {
    TestRecord,
    TestUpdate,
} from "@/services/supabase/userDataService";

import FlaskIcon from "@/components/icons/FlaskIcon.vue";
import TrashBinIcon from "../icons/TrashBinIcon.vue";
import PenIcon from "../icons/PenIcon.vue";
import CalendarIcon from "../icons/CalendarIcon.vue";
import ChevronIcon from "../icons/ChevronIcon.vue";

type TableTests = Pick<
    ReturnType<typeof useTableTests>,
    "getTests" | "addTest" | "editTest" | "removeTest"
>;

const props = defineProps<{
    row: DataObject;
    tests: TableTests;
}>();

const TOOLTIP_DELAY = 600;

const showPopover = ref(false);
const showForm = ref(false);
const showDatePicker = ref(false);

const editingTestId = ref<string | null>(null);

const formDate = ref<number | null>(Date.now());
const formComment = ref("");
const formIsSuitable = ref(true);

const isSaving = ref(false);
const processingTestIds = ref<Set<string>>(new Set());
const suitabilityOverrides = ref<Record<string, boolean>>({});

const testRecords = computed(() =>
    [...props.tests.getTests(props.row)].sort(
        (a, b) => a.testedAt - b.testedAt,
    ),
);

const hasTests = computed(() => testRecords.value.length > 0);

const latestTest = computed(
    () => testRecords.value.at(-1) ?? null,
);

const latestTestIsSuitable = computed(() =>
    latestTest.value
        ? getDisplayedSuitability(latestTest.value)
        : false,
);

const isFormChanged = computed(() => {
    if (!editingTestId.value) return true;

    const original = testRecords.value.find(
        test => test.id === editingTestId.value,
    );

    if (!original) return false;

    return (
        formDate.value !== original.testedAt ||
        capitalize(formComment.value).trim() !== original.comment.trim() ||
        formIsSuitable.value !== original.isSuitable
    );
});

const formatDate = (timestamp: number): string =>
    new Date(timestamp).toLocaleDateString("ru-RU");

const getDepartmentLabel = (
    department: TestRecord["department"],
): string => {
    if (department === "sales") return "Отдел продаж";
    if (department === "procurement") return "Отдел закупки";

    return "Не указан";
};

const getDisplayedSuitability = (test: TestRecord): boolean =>
    suitabilityOverrides.value[test.id] ?? test.isSuitable;

const setProcessing = (id: string, processing: boolean): void => {
    const next = new Set(processingTestIds.value);

    if (processing) {
        next.add(id);
    } else {
        next.delete(id);
    }

    processingTestIds.value = next;
};

const resetForm = (open = false): void => {
    editingTestId.value = null;
    formDate.value = Date.now();
    formComment.value = "";
    formIsSuitable.value = true;

    showDatePicker.value = false;
    showForm.value = open;
};

const startAdding = (): void => {
    resetForm(true);
};

const startEditing = (test: TestRecord): void => {
    editingTestId.value = test.id;
    formDate.value = test.testedAt;
    formComment.value = test.comment;
    formIsSuitable.value = test.isSuitable;

    showDatePicker.value = false;
    showForm.value = true;
};

const handleSave = async (): Promise<void> => {
    if (
        formDate.value === null ||
        isSaving.value ||
        !isFormChanged.value
    ) {
        return;
    }

    isSaving.value = true;

    try {
        if (editingTestId.value) {
            const updates: TestUpdate = {
                testedAt: formDate.value,
                comment: capitalize(formComment.value),
                isSuitable: formIsSuitable.value,
            };

            await props.tests.editTest(
                editingTestId.value,
                updates,
            );
        } else {
            await props.tests.addTest(
                props.row,
                formDate.value,
                capitalize(formComment.value),
                formIsSuitable.value,
            );
        }

        resetForm();
    } catch (error) {
        console.error(
            "Не удалось сохранить тестирование:",
            error,
        );
    } finally {
        isSaving.value = false;
    }
};

const handleSuitabilityChange = async (
    test: TestRecord,
    value: boolean,
): Promise<void> => {
    if (processingTestIds.value.has(test.id)) return;

    suitabilityOverrides.value = {
        ...suitabilityOverrides.value,
        [test.id]: value,
    };

    setProcessing(test.id, true);

    try {
        await props.tests.editTest(test.id, {
            isSuitable: value,
        });
    } catch (error) {
        console.error(
            "Не удалось изменить результат тестирования:",
            error,
        );
    } finally {
        const next = { ...suitabilityOverrides.value };

        delete next[test.id];

        suitabilityOverrides.value = next;

        setProcessing(test.id, false);
    }
};

const handleDelete = async (test: TestRecord): Promise<void> => {
    if (processingTestIds.value.has(test.id)) return;

    setProcessing(test.id, true);

    try {
        await props.tests.removeTest(test.id);

        if (editingTestId.value === test.id) {
            resetForm();
        }
    } catch (error) {
        console.error(
            "Не удалось удалить тестирование:",
            error,
        );
    } finally {
        setProcessing(test.id, false);
    }
};

const handlePopoverClose = (): void => {
    showPopover.value = false;
    resetForm();
};

const isSuitableText = (condition: boolean) =>
    condition ? "Подходит" : "Не подходит";
</script>

<template>
    <NPopover
        v-model:show="showPopover"
        trigger="manual"
        placement="right-start"
        :to="true"
        :z-index="99999"
        @clickoutside="handlePopoverClose"
    >
        <template #trigger>
            <NTooltip
                placement="top"
                :disabled="showPopover"
                :delay="TOOLTIP_DELAY"
            >
                <template #trigger>
                    <span
                        class="product-test-indicator"
                        :class="{
                            'product-test-indicator--suitable':
                                hasTests && latestTestIsSuitable,
                            'product-test-indicator--unsuitable':
                                hasTests && !latestTestIsSuitable,
                        }"
                        @click.stop="showPopover = !showPopover"
                    >
                        <FlaskIcon />
                    </span>
                </template>

                <template v-if="latestTest">
                    Последнее тестирование:
                    {{ isSuitableText(latestTestIsSuitable) }}
                    ({{ formatDate(latestTest.testedAt) }})
                </template>

                <template v-else>
                    Тестирований нет
                </template>
            </NTooltip>
        </template>

        <div class="product-test-panel">
            <!-- Заголовок -->
            <div class="product-test-header">
                <div class="product-test-heading">
                    <div class="product-test-heading-icon">
                        <FlaskIcon />
                    </div>

                    <div class="product-test-heading-text">
                        <span class="product-test-title">
                            История тестирований
                        </span>

                        <span class="product-test-subtitle">
                            Результаты проверки номенклатуры
                        </span>
                    </div>

                    <span class="product-test-count">
                        {{ testRecords.length }}
                    </span>
                </div>

                <NButton
                    v-if="!showForm"
                    size="small"
                    type="primary"
                    secondary
                    class="product-test-add-button"
                    @click="startAdding"
                >
                    <template #icon>
                        <span class="add-icon">+</span>
                    </template>

                    Добавить тест
                </NButton>
            </div>

            <!-- История -->
            <div
                v-if="testRecords.length"
                class="product-test-list"
            >
                <div
                    v-for="test in testRecords"
                    :key="test.id"
                    class="product-test-row"
                    :class="{
                        'product-test-row--unsuitable':
                            !getDisplayedSuitability(test),
                    }"
                >
                    <div class="product-test-meta">
                        <span class="product-test-date">
                            {{ formatDate(test.testedAt) }}
                        </span>

                        <span
                            class="product-test-department"
                            :class="{
                                'product-test-department--sales':
                                    test.department === 'sales',
                                'product-test-department--procurement':
                                    test.department === 'procurement',
                                'product-test-department--unknown':
                                    !test.department,
                            }"
                        >
                            {{ getDepartmentLabel(test.department) }}
                        </span>
                    </div>

                    <div class="product-test-comment-wrapper">
                        <NTooltip
                            v-if="test.comment"
                            placement="top"
                            :delay="TOOLTIP_DELAY"
                        >
                            <template #trigger>
                                <span class="product-test-comment">
                                    {{ test.comment }}
                                </span>
                            </template>

                            {{ test.comment }}
                        </NTooltip>

                        <span
                            v-else
                            class="product-test-comment product-test-comment--empty"
                        >
                            Без комментария
                        </span>
                    </div>

                    <div class="product-test-result">
                        <span
                            class="product-test-status"
                            :class="{
                                'product-test-status--positive':
                                    getDisplayedSuitability(test),
                                'product-test-status--negative':
                                    !getDisplayedSuitability(test),
                            }"
                        >
                            <span class="product-test-status-dot"></span>

                            {{
                                isSuitableText(
                                    getDisplayedSuitability(test)
                                )
                            }}
                        </span>
                    </div>

                    <div class="product-test-actions">
                        <NTooltip
                            placement="top"
                            :delay="TOOLTIP_DELAY"
                        >
                            <template #trigger>
                                <NSwitch
                                    size="small"
                                    :value="getDisplayedSuitability(test)"
                                    :disabled="processingTestIds.has(test.id)"
                                    @update:value="
                                        value => handleSuitabilityChange(test, value)
                                    "
                                />
                            </template>

                            Изменить результат
                        </NTooltip>

                        <NTooltip
                            placement="top"
                            :delay="TOOLTIP_DELAY"
                        >
                            <template #trigger>
                                <button
                                    type="button"
                                    class="product-test-icon-button"
                                    aria-label="Редактировать тестирование"
                                    :disabled="processingTestIds.has(test.id)"
                                    @click="startEditing(test)"
                                >
                                    <PenIcon />
                                </button>
                            </template>

                            Редактировать
                        </NTooltip>

                        <NPopconfirm
                            positive-text="Удалить"
                            negative-text="Отмена"
                            @positive-click="handleDelete(test)"
                        >
                            <template #trigger>
                                <button
                                    type="button"
                                    class="product-test-icon-button product-test-icon-button--danger"
                                    aria-label="Удалить тестирование"
                                    :disabled="processingTestIds.has(test.id)"
                                >
                                    <TrashBinIcon />
                                </button>
                            </template>

                            Удалить это тестирование?
                        </NPopconfirm>
                    </div>
                </div>
            </div>

            <!-- Пустая история -->
            <div
                v-else-if="!showForm"
                class="product-test-empty"
            >
                <div class="product-test-empty-icon">
                    <FlaskIcon />
                </div>

                <div class="product-test-empty-text">
                    <span>История пока пуста</span>
                    <small>Добавьте первое тестирование номенклатуры</small>
                </div>
            </div>

            <!-- Форма -->
            <div
                v-if="showForm"
                class="product-test-form"
            >
                <div class="product-test-form-heading">
                    <span class="product-test-form-title">
                        {{ editingTestId ? "Редактирование" : "Новое тестирование" }}
                    </span>

                    <span class="product-test-form-hint">
                        Заполните данные проверки
                    </span>
                </div>

                <div class="product-test-form-fields">
                    <NPopover
                        v-model:show="showDatePicker"
                        trigger="click"
                        placement="bottom-start"
                    >
                        <template #trigger>
                            <button
                                type="button"
                                class="product-test-date-trigger"
                                :class="{
                                    'product-test-date-trigger--open': showDatePicker,
                                }"
                            >
                                <CalendarIcon />

                                <span>
                                    {{
                                        formDate
                                            ? formatDate(formDate)
                                            : "Выбрать дату"
                                    }}
                                </span>

                                <ChevronIcon class="product-test-date-chevron" />
                            </button>
                        </template>

                        <NDatePicker
                            v-model:value="formDate"
                            type="date"
                            :actions="[]"
                            @update:value="showDatePicker = false"
                        />
                    </NPopover>

                    <NInput
                        v-model:value="formComment"
                        class="product-test-comment-input"
                        size="small"
                        placeholder="Комментарий к тестированию"
                        maxlength="500"
                        clearable
                    />

                    <div class="product-test-form-result">
                        <span
                            :class="{
                                'product-test-result--positive': formIsSuitable,
                                'product-test-result--negative': !formIsSuitable,
                            }"
                        >
                            {{ formIsSuitable ? "Подходит" : "Не подходит" }}
                        </span>

                        <NSwitch
                            v-model:value="formIsSuitable"
                            size="small"
                        />
                    </div>
                </div>

                <div class="product-test-form-actions">
                    <NButton
                        size="small"
                        quaternary
                        :disabled="isSaving"
                        @click="resetForm()"
                    >
                        Отмена
                    </NButton>

                    <NButton
                        size="small"
                        type="primary"
                        :loading="isSaving"
                        :disabled="formDate === null || !isFormChanged"
                        @click="handleSave"
                    >
                        {{ editingTestId ? "Сохранить" : "Добавить" }}
                    </NButton>
                </div>
            </div>

            <!-- Нижняя линия -->
            <div
                v-if="!showForm && testRecords.length"
                class="product-test-footer"
            >
                <span>Всего проверок: {{ testRecords.length }}</span>

                <span v-if="latestTest">
                    Последняя:
                    {{ formatDate(latestTest.testedAt) }}
                </span>
            </div>
        </div>
    </NPopover>
</template>

<style scoped lang="scss">
$green: #329b70;
$red: #d45b5b;
$blue: #638bd4;

.product-test-indicator {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 24px;
    width: 22px;
    height: 22px;
    padding: 2px;
    color: #a0a0a0;
    cursor: pointer;
    border-radius: 6px;
    transition:
        color 0.18s ease,
        background-color 0.18s ease;

    svg {
        display: block;
        width: 14px;
        height: 14px;
    }

    &:hover {
        color: #d6b93b;
        background: rgb(214 185 59 / 9%);
    }

    &--suitable {
        color: $green;

        &:hover {
            color: #27895b;
            background: rgb(50 155 112 / 10%);
        }
    }

    &--unsuitable {
        color: $red;

        &:hover {
            color: #bd4444;
            background: rgb(212 91 91 / 10%);
        }
    }
}

// Основная панель
.product-test-panel {
    width: 660px;
    max-width: calc(100vw - 32px);
    padding: 12px 14px 9px;
    contain: layout;
}

// Заголовок
.product-test-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    min-height: 39px;
    margin-bottom: 10px;
}

.product-test-heading {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
}

.product-test-heading-icon {
    display: flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 32px;
    width: 32px;
    height: 32px;
    color: $blue;
    background: rgb(99 139 212 / 10%);
    border-radius: 9px;

    :deep(svg) {
        width: 17px;
        height: 17px;
    }
}

.product-test-heading-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
}

.product-test-title {
    color: var(--n-text-color);
    font-size: 13px;
    font-weight: 650;
    letter-spacing: -0.2px;
}

.product-test-subtitle {
    color: var(--n-text-color-3);
    font-size: 10px;
}

.product-test-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 21px;
    height: 21px;
    padding: 0 6px;
    color: var(--n-text-color-2);
    font-size: 10px;
    font-weight: 650;
    font-variant-numeric: tabular-nums;
    background: var(--n-color-embedded);
    border: 1px solid var(--n-border-color);
    border-radius: 7px;
}

.product-test-add-button {
    flex-shrink: 0;
}

// Список
.product-test-list {
    display: flex;
    flex-direction: column;
    gap: 3px;
    max-height: 290px;
    overflow-y: auto;
    scrollbar-gutter: stable;
    padding: 1px 2px 3px 0;
}

.product-test-row {
    display: grid;
    grid-template-columns: 102px minmax(0, 1fr) 105px 100px;
    align-items: center;
    gap: 10px;
    min-width: 0;
    min-height: 39px;
    padding: 6px 10px;
    margin-bottom: 2px;
    background: var(--n-color-embedded);
    border: 1px solid transparent;
    border-radius: 3px;
    transition:
        background-color 0.15s ease,
        border-color 200ms ease;

    &:hover {
        background: var(--n-color-hover);
        border-color: #e0e0e0ea;
    }

    &--unsuitable {
        background: rgb(212 91 91 / 3%);
    }
}

// Дата и отдел
.product-test-meta {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    gap: 3px;
    min-width: 0;
}

.product-test-date {
    color: var(--n-text-color);
    font-size: 11px;
    font-weight: 650;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
}

.product-test-department {
    display: inline-flex;
    align-items: center;
    width: fit-content;
    max-width: 100%;
    padding: 2px 5px;
    overflow: hidden;
    font-size: 9px;
    line-height: 1.2;
    text-overflow: ellipsis;
    white-space: nowrap;
    border-radius: 4px;

    &--sales {
        color: #5b91d5;
        background: rgb(91 145 213 / 11%);
    }

    &--procurement {
        color: #b28a4c;
        background: rgb(178 138 76 / 12%);
    }

    &--unknown {
        color: var(--n-text-color-3);
        background: var(--n-color);
    }
}

// Комментарий
.product-test-comment-wrapper {
    min-width: 0;
    overflow: hidden;
}

.product-test-comment {
    display: block;
    overflow: hidden;
    color: var(--n-text-color-2);
    font-size: 11px;
    line-height: 1.4;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: help;
}

.product-test-comment--empty {
    color: var(--n-text-color-3);
    font-style: italic;
}

// Результат
.product-test-result {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    min-width: 0;
}

.product-test-status {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 10px;
    font-weight: 600;
    white-space: nowrap;

    &--positive {
        color: $green;

        .product-test-status-dot {
            background: $green;
            box-shadow: 0 0 0 3px rgb(50 155 112 / 11%);
        }
    }

    &--negative {
        color: $red;

        .product-test-status-dot {
            background: $red;
            box-shadow: 0 0 0 3px rgb(212 91 91 / 11%);
        }
    }
}

.product-test-status-dot {
    width: 6px;
    height: 6px;
    flex-shrink: 0;
    border-radius: 50%;
}

// Кнопки
.product-test-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 3px;
    min-width: 0;
}

.product-test-icon-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 25px;
    width: 25px;
    height: 25px;
    padding: 0;
    color: #9299a3;
    cursor: pointer;
    background: transparent;
    border: 0;
    border-radius: 6px;
    transition:
        color 0.15s ease,
        background-color 0.15s ease;

    :deep(svg) {
        display: block;
        width: 14px;
        height: 14px;
        color: inherit;
        stroke: currentColor;
    }

    &:hover:not(:disabled) {
        color: var(--n-text-color);
        background: var(--n-color-hover);
    }

    &:disabled {
        cursor: not-allowed;
        opacity: 0.4;
    }

    &--danger:hover:not(:disabled) {
        color: $red;
        background: rgb(217 75 75 / 10%);
    }
}

// Пустая история
.product-test-empty {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 64px;
    padding: 0 12px;
    background: var(--n-color-embedded);
    border: 1px dashed var(--n-border-color);
    border-radius: 9px;
}

.product-test-empty-icon {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    flex-shrink: 0;
    color: var(--n-text-color-3);
    background: var(--n-color);
    border-radius: 9px;

    :deep(svg) {
        width: 18px;
        height: 18px;
    }
}

.product-test-empty-text {
    display: flex;
    flex-direction: column;
    gap: 3px;

    span {
        color: var(--n-text-color);
        font-size: 12px;
        font-weight: 600;
    }

    small {
        color: var(--n-text-color-3);
        font-size: 10px;
    }
}

// Форма
.product-test-form {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: 9px;
    padding: 12px;
    background: var(--n-color-embedded);
    border: 1px solid var(--n-border-color);
    border-radius: 9px;
}

.product-test-form-heading {
    display: flex;
    align-items: baseline;
    gap: 8px;
    flex-wrap: wrap;
}

.product-test-form-title {
    color: var(--n-text-color);
    font-size: 12px;
    font-weight: 650;
}

.product-test-form-hint {
    color: var(--n-text-color-3);
    font-size: 10px;
}

.product-test-form-fields {
    display: grid;
    grid-template-columns: 125px minmax(0, 1fr) 115px;
    align-items: center;
    gap: 8px;
}

.product-test-date-trigger {
    display: flex;
    align-items: center;
    gap: 7px;
    box-sizing: border-box;
    width: 100%;
    height: 30px;
    padding: 0 8px;
    color: var(--n-text-color-2);
    font-size: 11px;
    cursor: pointer;
    background: var(--n-color);
    border: 1px solid var(--n-border-color);
    border-radius: 6px;
    outline: none;
    transition:
        background-color 0.15s ease,
        border-color 0.15s ease,
        color 0.15s ease;

    :deep(svg) {
        width: 14px;
        height: 14px;
        flex-shrink: 0;
        color: #9299a3;
    }

    &:hover,
    &--open {
        color: var(--n-text-color);
        border-color: var(--n-border-color-hover);
    }

    &:focus-visible {
        border-color: var(--n-border-color-focus);
        box-shadow: 0 0 0 2px var(--n-box-shadow);
    }
}

.product-test-date-chevron {
    margin-left: auto;
    transition: transform 0.15s ease;
}

.product-test-date-trigger--open .product-test-date-chevron {
    transform: rotate(180deg);
}

.product-test-comment-input {
    width: 100%;
    min-width: 0;

    :deep(.n-input) {
        width: 100%;
    }
}

.product-test-form-result {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    min-height: 30px;
    padding: 0 7px;
    background: var(--n-color);
    border: 1px solid var(--n-border-color);
    border-radius: 6px;
    font-size: 10px;
}

.product-test-result--positive {
    color: $green;
    font-weight: 600;
}

.product-test-result--negative {
    color: $red;
    font-weight: 600;
}

.product-test-form-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
    padding-top: 2px;
}

// Нижняя строка
.product-test-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 8px;
    padding-top: 7px;
    color: var(--n-text-color-3);
    font-size: 9px;
    border-top: 1px solid var(--n-divider-color);
}

// Адаптация
@media (max-width: 600px) {
    .product-test-panel {
        width: calc(100vw - 32px);
    }

    .product-test-row {
        grid-template-columns: 90px minmax(0, 1fr) 90px;
        gap: 7px;
    }

    .product-test-result {
        display: none;
    }

    .product-test-form-fields {
        grid-template-columns: 1fr;
    }

    .product-test-form-result {
        min-height: 32px;
    }
}

@media (max-width: 420px) {
    .product-test-row {
        grid-template-columns: 1fr auto;
    }

    .product-test-meta {
        grid-column: 1;
    }

    .product-test-comment-wrapper {
        grid-column: 1 / -1;
        grid-row: 2;
        padding-bottom: 3px;
    }

    .product-test-actions {
        grid-column: 2;
        grid-row: 1;
    }

    .product-test-header {
        gap: 6px;
    }

    .product-test-subtitle {
        display: none;
    }
}
</style>
