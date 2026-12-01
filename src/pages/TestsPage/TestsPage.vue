<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import {
    NAutoComplete,
    NButton,
    NDatePicker,
    NEmpty,
    NForm,
    NFormItem,
    NInput,
    NPopconfirm,
    NSelect,
    useMessage,
} from "naive-ui";
import type { FormInst, FormRules, SelectOption } from "naive-ui";

import PenIcon from "@/components/icons/PenIcon.vue";
import TrashBinIcon from "@/components/icons/TrashBinIcon.vue";

import { capitalize } from "@/utils/normalize";
import { CONTRAGENTS, CONST_TITLES } from "@/configs/CONFIG_CONST";
import { useUserData } from "@/stores/userDataStore";
import { useTableTests } from "@/composables/useTableTests";
import { normalize, normalizeForSorting } from "@/utils/normalize";

type ActualData = {
    values?: (string | number)[][] | null;
} | null;

type ResultFilter = "all" | "suitable" | "unsuitable";

const props = defineProps<{
    actualData: ActualData;
}>();

const message = useMessage();
const { initialize } = useUserData();

const {
    getAllTests,
    addTestFor,
    editTest,
    removeTest,
} = useTableTests();

// Состояния асинхронных операций

const isAdding = ref(false);
const isSavingEdit = ref(false);
const deletingTestId = ref<string | null>(null);

// Форма добавления

const formRef = ref<FormInst | null>(null);

const initialFormValue = {
    contragent: "",
    nomenclature: "",
    testedAt: Date.now() as number | null,
    comment: "",
    isSuitable: true,
};

const formValue = reactive({ ...initialFormValue });

const suitabilityOptions: SelectOption[] = [
    { label: "Подходит", value: "true" },
    { label: "Не подходит", value: "false" },
];

const formRules: FormRules = {
    contragent: {
        required: true,
        message: "Выберите клиента",
        trigger: ["blur", "input"],
        type: "string",
    },
    nomenclature: {
        required: true,
        message: "Введите номенклатуру",
        trigger: ["blur", "input"],
        type: "string",
    },
    testedAt: {
        required: true,
        message: "Укажите дату тестирования",
        trigger: ["change"],
        type: "number",
    },
    isSuitable: {
        required: true,
        message: "Укажите результат тестирования",
        trigger: ["change"],
        type: "boolean",
    },
};

// Сортировка и фильтрация вариантов

const sortOptions = (values: string[]) =>
    [...new Set(values)]
        .filter(Boolean)
        .sort((a, b) =>
            normalizeForSorting(a).localeCompare(
                normalizeForSorting(b),
                undefined,
                { sensitivity: "base" },
            )
        );

const contragentNames = computed(() =>
    sortOptions(Object.keys(CONTRAGENTS ?? {}))
);

const contragentNamesByKey = computed(() =>
    new Map(
        contragentNames.value.map(name => [
            normalize(name),
            name,
        ])
    )
);

const getContragentLabel = (key: string) =>
    contragentNamesByKey.value.get(key) ?? key;

const nomenclatureNames = computed(() => {
    const rows = props.actualData?.values;

    if (!rows?.length) {
        return [];
    }

    const columnIndex = rows[0].indexOf(
        CONST_TITLES.ONE_C_NOMENCLATURE,
    );

    if (columnIndex === -1) {
        return [];
    }

    return sortOptions(
        rows
            .slice(1)
            .map(row => String(row[columnIndex] ?? "").trim()),
    );
});

const nomenclatureNamesByKey = computed(() =>
    new Map(
        nomenclatureNames.value.map(name => [
            normalize(name),
            name,
        ])
    )
);

const getNomenclatureLabel = (key: string) =>
    nomenclatureNamesByKey.value.get(key) ?? key;

const getAutocompleteOptions = (
    values: string[],
    query: string,
) => {
    const normalizedQuery = query.trim().toLowerCase();

    return values
        .filter(value =>
            !normalizedQuery ||
            value.toLowerCase().includes(normalizedQuery)
        )
        .map(value => ({
            label: value,
            value,
        }));
};

const contragentOptions = computed(() =>
    getAutocompleteOptions(
        contragentNames.value,
        formValue.contragent,
    )
);

const nomenclatureOptions = computed(() =>
    getAutocompleteOptions(
        nomenclatureNames.value,
        formValue.nomenclature,
    )
);

// Добавление теста

const selectedSuitability = computed<string>({
    get: () => String(formValue.isSuitable),
    set: value => {
        formValue.isSuitable = value === "true";
    },
});

const resetForm = () => {
    if (isAdding.value) {
        return;
    }

    Object.assign(formValue, {
        ...initialFormValue,
        testedAt: Date.now(),
    });

    formRef.value?.restoreValidation();
};

const addTest = async () => {
    if (isAdding.value) {
        return;
    }

    isAdding.value = true;

    try {
        await formRef.value?.validate();

        if (
            !formValue.contragent.trim() ||
            !formValue.nomenclature.trim() ||
            formValue.testedAt === null
        ) {
            return;
        }

        await addTestFor({
            contragent: formValue.contragent.trim(),
            nomenclature: formValue.nomenclature.trim(),
            testedAt: formValue.testedAt,
            comment: capitalize(formValue.comment.trim()),
            isSuitable: formValue.isSuitable,
        });

        message.success("Тестирование добавлено");
        resetFormAfterAdding();
    } catch (error) {
        // Ошибки валидации уже отображаются возле полей.
        if (error instanceof Error && error.name !== "ValidationError") {
            console.error("Не удалось добавить тестирование:", error);
            message.error("Не удалось добавить тестирование");
        }
    } finally {
        isAdding.value = false;
    }
};

const resetFormAfterAdding = () => {
    Object.assign(formValue, {
        ...initialFormValue,
        testedAt: Date.now(),
    });

    formRef.value?.restoreValidation();
};


const hasFormData = computed(() =>
    Boolean(
        formValue.contragent.trim() ||
        formValue.nomenclature.trim() ||
        formValue.comment.trim() ||
        !formValue.isSuitable ||
        formValue.testedAt === null
    )
);


const searchQuery = ref("");
const resultFilter = ref<ResultFilter>("all");

const filteredTests = computed(() => {
    const query = searchQuery.value.trim().toLowerCase();

    return getAllTests.value.filter(test => {
        const matchesQuery =
            !query ||
            test.contragentKey.toLowerCase().includes(query) ||
            test.nomenclatureKey.toLowerCase().includes(query) ||
            test.comment.toLowerCase().includes(query);

        const matchesResult =
            resultFilter.value === "all" ||
            (resultFilter.value === "suitable" && test.isSuitable) ||
            (resultFilter.value === "unsuitable" && !test.isSuitable);

        return matchesQuery && matchesResult;
    });
});

// Редактирование теста

const editingTestId = ref<string | null>(null);

const editForm = reactive({
    testedAt: null as number | null,
    comment: "",
    isSuitable: "true",
});

const selectedEditSuitability = computed<string>({
    get: () => editForm.isSuitable,
    set: value => {
        editForm.isSuitable = value;
    },
});

const startEditing = (test: (typeof getAllTests.value)[number]) => {
    if (isSavingEdit.value || deletingTestId.value) {
        return;
    }

    editingTestId.value = test.id;

    Object.assign(editForm, {
        testedAt: test.testedAt,
        comment: test.comment,
        isSuitable: String(test.isSuitable),
    });
};

const cancelEditing = () => {
    if (isSavingEdit.value) {
        return;
    }

    editingTestId.value = null;
};

const saveEditing = async (id: string) => {
    if (isSavingEdit.value) {
        return;
    }

    if (editForm.testedAt === null) {
        message.warning("Укажите дату тестирования");
        return;
    }

    isSavingEdit.value = true;

    try {
        await editTest(id, {
            testedAt: editForm.testedAt,
            comment: capitalize(editForm.comment.trim()),
            isSuitable: editForm.isSuitable === "true",
        });

        editingTestId.value = null;
        message.success("Изменения сохранены");
    } catch (error) {
        console.error("Не удалось изменить тестирование:", error);
        message.error("Не удалось сохранить изменения");
    } finally {
        isSavingEdit.value = false;
    }
};

// Удаление теста

const deleteTest = async (id: string) => {
    if (deletingTestId.value || isSavingEdit.value) {
        return;
    }

    deletingTestId.value = id;

    try {
        await removeTest(id);
        message.success("Тестирование удалено");
    } catch (error) {
        console.error("Не удалось удалить тестирование:", error);
        message.error("Не удалось удалить тестирование");
    } finally {
        deletingTestId.value = null;
    }
};

// Форматирование даты

const formatTestDate = (timestamp: number) =>
    new Date(timestamp).toLocaleDateString("ru-RU", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
    });

onMounted(() => {
    initialize();
});
</script>

<template>
    <section class="tests-page">
        <header class="page-header">
            <div class="page-heading">
                <h1>Тесты</h1>
                <p>
                    История результатов тестирования
                </p>
            </div>

            <div class="page-total">
                <span>Всего тестов</span>
                <strong>{{ getAllTests.length }}</strong>
            </div>
        </header>

        <div class="workspace">
            <!-- Добавление теста -->

            <section class="form-panel">
                <div class="panel-heading">
                    <div class="heading-icon">
                        <span>01</span>
                    </div>

                    <div>
                        <h2>Новый тест</h2>
                        <p>Заполните данные тестирования</p>
                    </div>
                </div>

                <NForm
                    ref="formRef"
                    :model="formValue"
                    :rules="formRules"
                    label-placement="top"
                    class="tests-form"
                >
                    <NFormItem
                        label="Клиент"
                        path="contragent"
                    >
                        <NAutoComplete
                            v-model:value="formValue.contragent"
                            :options="contragentOptions"
                            placeholder="Выберите клиента"
                            clearable
                            :disabled="isAdding"
                            :input-props="{ autocomplete: 'off' }"
                        />
                    </NFormItem>

                    <NFormItem
                        label="Номенклатура"
                        path="nomenclature"
                    >
                        <NAutoComplete
                            v-model:value="formValue.nomenclature"
                            :options="nomenclatureOptions"
                            placeholder="Выберите номенклатуру"
                            clearable
                            :disabled="isAdding"
                            :input-props="{ autocomplete: 'off' }"
                        />
                    </NFormItem>

                    <div class="form-row">
                        <NFormItem
                            label="Дата проверки"
                            path="testedAt"
                        >
                            <NDatePicker
                                v-model:value="formValue.testedAt"
                                type="date"
                                clearable
                                :disabled="isAdding"
                            />
                        </NFormItem>

                        <NFormItem
                            label="Результат"
                            path="isSuitable"
                        >
                            <NSelect
                                v-model:value="selectedSuitability"
                                :options="suitabilityOptions"
                                :disabled="isAdding"
                            />
                        </NFormItem>
                    </div>

                    <NFormItem label="Комментарий">
                        <NInput
                            v-model:value="formValue.comment"
                            type="textarea"
                            placeholder="Укажите дополнительные сведения..."
                            :autosize="{ minRows: 3, maxRows: 5 }"
                            :disabled="isAdding"
                        />
                    </NFormItem>

                    <div class="form-footer">
                        <NButton
                            secondary
                            :disabled="isAdding || !hasFormData"
                            @click="resetForm"
                        >
                            Очистить
                        </NButton>

                        <NButton
                            type="primary"
                            :loading="isAdding"
                            :disabled="isAdding"
                            @click="addTest"
                        >
                            Сохранить
                        </NButton>
                    </div>
                </NForm>
            </section>

            <!-- История тестирования -->

            <section class="history-panel">
                <div class="panel-heading">
                    <div class="heading-icon history-icon">
                        <span>02</span>
                    </div>

                    <div>
                        <h2>История тестирования</h2>
                        <p>
                            Сохранённые результаты тестирования
                        </p>
                    </div>
                </div>

                <div class="search-panel">
                    <NInput
                        v-model:value="searchQuery"
                        placeholder="Поиск по клиенту, номенклатуре или комментарию"
                        clearable
                        size="large"
                    >
                        <template #prefix>
                            <span class="search-icon">⌕</span>
                        </template>
                    </NInput>

                    <div class="history-filters">
                        <button
                            :class="{ active: resultFilter === 'all' }"
                            @click="resultFilter = 'all'"
                        >
                            Все
                            <span>{{ getAllTests.length }}</span>
                        </button>

                        <button
                            :class="{ active: resultFilter === 'suitable' }"
                            @click="resultFilter = 'suitable'"
                        >
                            Подходит
                        </button>

                        <button
                            :class="{ active: resultFilter === 'unsuitable' }"
                            @click="resultFilter = 'unsuitable'"
                        >
                            Не подходит
                        </button>
                    </div>

                    <div class="search-summary">
                        <span>
                            {{
                                searchQuery || resultFilter !== "all"
                                    ? "Результаты поиска"
                                    : "Последние проверки"
                            }}
                        </span>

                        <span>
                            {{ filteredTests.length }} найдено
                        </span>
                    </div>
                </div>

                <NEmpty
                    v-if="!filteredTests.length"
                    description="По вашему запросу ничего не найдено"
                    class="empty-state"
                />

                <div
                    v-else
                    class="tests-list"
                >
                    <article
                        v-for="test in filteredTests"
                        :key="test.id"
                        class="test-record"
                    >
                        <template v-if="editingTestId === test.id">
                            <div class="edit-record">
                                <div class="edit-heading">
                                    <strong>Редактирование тестирования</strong>
                                    <span>Изменение результата проверки</span>
                                </div>

                                <div class="edit-fields">
                                    <NFormItem label="Дата тестирования">
                                        <NDatePicker
                                            v-model:value="editForm.testedAt"
                                            type="date"
                                            clearable
                                            :disabled="isSavingEdit"
                                        />
                                    </NFormItem>

                                    <NFormItem label="Результат">
                                        <NSelect
                                            v-model:value="selectedEditSuitability"
                                            :options="suitabilityOptions"
                                            :disabled="isSavingEdit"
                                        />
                                    </NFormItem>
                                </div>

                                <NFormItem
                                    label="Комментарий"
                                    class="edit-comment"
                                >
                                    <NInput
                                        v-model:value="editForm.comment"
                                        type="textarea"
                                        placeholder="Укажите комментарий к тестированию..."
                                        :autosize="{ minRows: 2, maxRows: 4 }"
                                        :disabled="isSavingEdit"
                                    />
                                </NFormItem>

                                <div class="record-actions edit-actions">
                                    <NButton
                                        type="primary"
                                        size="small"
                                        :loading="isSavingEdit"
                                        :disabled="isSavingEdit"
                                        @click="saveEditing(test.id)"
                                    >
                                        Сохранить
                                    </NButton>

                                    <NButton
                                        secondary
                                        size="small"
                                        :disabled="isSavingEdit"
                                        @click="cancelEditing"
                                    >
                                        Отмена
                                    </NButton>
                                </div>
                            </div>
                        </template>

                        <template v-else>
                            <div class="record-top">
                                <div class="record-info">
                                    <h3>
                                        {{ getNomenclatureLabel(test.nomenclatureKey) }}
                                    </h3>

                                    <span class="record-client">
                                        {{ getContragentLabel(test.contragentKey) }}
                                    </span>
                                </div>

                                <span
                                    class="result-label"
                                    :class="test.isSuitable
                                        ? 'result-success'
                                        : 'result-failure'"
                                >
                                    {{
                                        test.isSuitable
                                            ? "Подходит"
                                            : "Не подходит"
                                    }}
                                </span>
                            </div>

                            <p
                                v-if="test.comment"
                                class="record-comment"
                            >
                                {{ test.comment }}
                            </p>

                            <div class="record-bottom">
                                <span class="record-date">
                                    {{ formatTestDate(test.testedAt) }}
                                </span>

                                <div class="record-actions">
                                    <NButton
                                        quaternary
                                        class="icon-action"
                                        aria-label="Редактировать тест"
                                        :disabled="!!deletingTestId || isSavingEdit"
                                        @click="startEditing(test)"
                                    >
                                        <PenIcon />
                                    </NButton>

                                    <NPopconfirm
                                        positive-text="Удалить"
                                        negative-text="Отмена"
                                        :disabled="!!deletingTestId || isSavingEdit"
                                        @positive-click="deleteTest(test.id)"
                                    >
                                        <template #trigger>
                                            <NButton
                                                quaternary
                                                type="error"
                                                class="icon-action"
                                                aria-label="Удалить тест"
                                                :loading="deletingTestId === test.id"
                                                :disabled="!!deletingTestId || isSavingEdit"
                                            >
                                                <TrashBinIcon />
                                            </NButton>
                                        </template>

                                        Удалить это тестирование?
                                    </NPopconfirm>
                                </div>
                            </div>
                        </template>
                    </article>
                </div>
            </section>
        </div>
    </section>
</template>

<style lang="scss" scoped>
.tests-page {
    --accent: #3569a8;
    --text: #292d32;
    --muted: #85827b;
    --border: #e9e9e5;
    --success: #188b5b;
    --danger: #c94d4d;

    width: calc(100% - 64px);
    max-width: 1800px;
    margin: 32px auto 48px;
    color: var(--text);
}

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

    .eyebrow {
        color: #9eafc0;
        font-size: 10px;
        font-weight: 600;
        letter-spacing: 1.4px;
    }

    h1 {
        margin: 9px 0 5px;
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

.page-total {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 4px;
    flex-shrink: 0;

    span {
        color: #aeb8c2;
        font-size: 12px;
    }

    strong {
        color: #fff;
        font-size: 27px;
        font-weight: 600;
    }
}

.workspace {
    display: grid;
    grid-template-columns: minmax(320px, 0.85fr) minmax(0, 1.8fr);
    gap: 24px;
    align-items: start;
}

.history-panel,
.form-panel {
    min-width: 0;
    padding: 24px;
    border: 1px solid var(--border);
    border-radius: 9px;
    background: #fff;
}

.form-panel {
    position: sticky;
    top: 20px;
}

.panel-heading {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 22px;

    h2 {
        margin: 0;
        font-size: 16px;
        font-weight: 600;
    }

    p {
        margin: 5px 0 0;
        color: var(--muted);
        font-size: 12px;
    }
}

.heading-icon {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    flex-shrink: 0;
    border-radius: 7px;
    background: #edf2f8;
    color: var(--accent);
    user-select: none;
    font-size: 12px;
    font-weight: 700;
}

.history-icon {
    background: #f0f0ec;
    color: #77756f;
}

.tests-form {
    :deep(.n-form-item) {
        margin-bottom: 17px;
    }

    :deep(.n-form-item-feedback-wrapper) {
        font-size: 11px;
    }

    :deep(.n-form-item-label) {
        padding-bottom: 6px;
    }

    :deep(.n-form-item-label__text) {
        color: #555b62;
        font-size: 12px;
        font-weight: 500;
    }

    :deep(.n-input),
    :deep(.n-base-selection),
    :deep(.n-date-picker) {
        width: 100%;
        font-size: 13px;
    }

    :deep(.n-input),
    :deep(.n-base-selection),
    :deep(.n-date-picker .n-input) {
        --n-height: 38px;
        border-radius: 5px;
    }
}

.form-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
}

.form-footer {
    display: flex;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 9px;
}

.search-panel {
    padding: 17px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: #fafaf8;

    :deep(.n-input) {
        --n-height: 42px;
        --n-border: #e5e5e0;
        --n-border-hover: #c6cbd3;
        --n-border-focus: #8daee0;

        border-radius: 6px;
        background: #fff;
    }

    :deep(.n-input__input-el) {
        font-size: 13px;
    }
}

.search-icon {
    color: #85827b;
    font-size: 23px;
    line-height: 1;
}

.history-filters {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 13px;

    button {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        padding: 7px 12px;
        border: 1px solid #e8e8e3;
        border-radius: 5px;
        background: #fff;
        color: #77756f;
        font-size: 12px;
        cursor: pointer;
        user-select: none;
        transition: 0.15s ease;

        &:hover {
            border-color: #b9c9dc;
        }

        &.active {
            border-color: #b9c9dc;
            background: #edf2f8;
            color: var(--accent);
        }

        span {
            color: inherit;
            opacity: 0.7;
            font-size: 11px;
        }

        &:nth-child(2) {
            &:hover {
                border-color: #9acbad;
                color: #188b5b;
            }

            &.active {
                border-color: #a8d7ba;
                background: #eaf5ee;
                color: #188b5b;
            }
        }

        &:nth-child(3) {
            &:hover {
                border-color: #e4aaaa;
                color: #c94d4d;
            }

            &.active {
                border-color: #e8b5b5;
                background: #faeeee;
                color: #c94d4d;
            }
        }
    }
}

.search-summary {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    margin-top: 15px;
    padding-top: 12px;
    border-top: 1px solid var(--border);
    color: var(--muted);
    font-size: 11px;
}

.tests-list {
    margin-top: 15px;
    border-top: 1px solid var(--border);
}

.test-record {
    padding: 17px 10px;
    border-bottom: 1px solid var(--border);
    transition: background 0.15s ease;

    &:hover {
        background: #fafaf8;
    }

    &:has(.edit-record) {
        padding: 17px 0;
    }
}

.record-top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 15px;
}

.record-info {
    min-width: 0;

    h3 {
        margin: 0;
        font-size: 14px;
        font-weight: 600;
        line-height: 1.45;
        overflow-wrap: anywhere;
    }
}

.record-client {
    display: block;
    margin-top: 5px;
    color: var(--muted);
    font-size: 12px;
}

.result-label {
    flex-shrink: 0;
    padding: 5px 9px;
    border-radius: 5px;
    font-size: 11px;
    text-align: center;
    width: 68px;
    text-wrap: nowrap;
    user-select: none;
    font-weight: 500;
}

.result-success {
    background: #eaf5ee;
    color: var(--success);
}

.result-failure {
    background: #faeeee;
    color: var(--danger);
}

.record-comment {
    margin: 12px 0 0;
    color: #64676a;
    font-size: 12px;
    line-height: 1.55;
    overflow-wrap: anywhere;
}

.record-bottom {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 12px;
}

.record-date {
    color: var(--muted);
    font-size: 11px;
}

.record-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 7px;
    flex-shrink: 0;
    min-width: 150px;
}

.icon-action {
    width: 30px;
    height: 30px;
    padding: 0;

    :deep(svg) {
        width: 18px;
        height: 18px;
        display: block;
    }
}

/* Редактирование теста */

.edit-record {
    display: flex;
    flex-direction: column;
    width: 100%;
    padding: 0;
    border: none;
    border-radius: 0;
    background: transparent;
}

.edit-heading {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-bottom: 16px;

    strong {
        color: var(--text);
        font-size: 14px;
        font-weight: 600;
    }

    span {
        color: var(--muted);
        font-size: 12px;
    }
}

.edit-fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;

    :deep(.n-form-item-label__text) {
        color: #555b62;
        font-size: 12px;
        font-weight: 500;
    }

    :deep(.n-date-picker),
    :deep(.n-base-selection) {
        width: 100%;
    }
}

.edit-comment {
    margin-top: 2px;

    :deep(.n-form-item-label__text) {
        color: #555b62;
        font-size: 12px;
        font-weight: 500;
    }

    :deep(.n-input) {
        border-radius: 5px;
    }
}

.edit-actions {
    align-self: flex-end;
    margin-top: 8px;
}

.empty-state {
    padding: 45px 0;
}

/* Адаптивность */

@media (max-width: 1100px) {
    .tests-page {
        width: calc(100% - 40px);
    }

    .workspace {
        grid-template-columns: minmax(290px, 1fr) minmax(0, 1.5fr);
        gap: 18px;
    }

    .history-panel,
    .form-panel {
        padding: 18px;
    }
}

@media (max-width: 800px) {
    .workspace {
        grid-template-columns: 1fr;
    }

    .form-panel {
        position: static;
    }
}

@media (max-width: 520px) {
    .tests-page {
        width: calc(100% - 24px);
        margin: 12px auto 30px;
    }

    .page-header {
        align-items: flex-start;
        padding: 20px;
    }

    .page-total strong {
        font-size: 22px;
    }

    .history-panel,
    .form-panel {
        padding: 16px;
    }

    .form-row,
    .edit-fields {
        grid-template-columns: 1fr;
        gap: 0;
    }

    .record-top {
        flex-direction: column;
        gap: 9px;
    }

    .record-bottom {
        align-items: flex-start;
        flex-direction: column;
    }

    .record-actions {
        align-self: flex-end;
    }

    .edit-record {
        padding: 0;
    }

    .edit-actions {
        align-self: flex-end;
    }
}
</style>
