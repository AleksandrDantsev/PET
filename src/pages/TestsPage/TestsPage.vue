
<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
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

import { capitalize, normalize, normalizeForSorting } from "@/utils/normalize";
import { CONTRAGENTS, CONST_TITLES } from "@/configs/CONFIG_CONST";
import { useUserData } from "@/stores/userDataStore";
import { useTableTests } from "@/composables/useTableTests";
import type { TestListRecord } from "@/composables/useTableTests";

type ActualData = {
    values?: (string | number)[][] | null;
} | null;

type ResultFilter = "all" | "suitable" | "unsuitable";

type TestGroup = {
    contragentKey: string;
    nomenclatureKey: string;
    tests: TestListRecord[];
};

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

// Варианты клиентов и номенклатуры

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
            nomenclature: capitalize(formValue.nomenclature.trim()),
            testedAt: formValue.testedAt,
            comment: capitalize(formValue.comment.trim()),
            isSuitable: formValue.isSuitable,
        });

        message.success("Тестирование добавлено");
        resetFormAfterAdding();
    } catch (error) {
        if (error instanceof Error && error.name !== "ValidationError") {
            console.error("Не удалось добавить тестирование:", error);
            message.error("Не удалось добавить тестирование");
        }
    } finally {
        isAdding.value = false;
    }
};

// Поиск, фильтрация и группировка истории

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

const groupedTests = computed<TestGroup[]>(() => {
    const groups = new Map<string, TestGroup>();

    for (const test of filteredTests.value) {
        const key = JSON.stringify([
            test.contragentKey,
            test.nomenclatureKey,
        ]);

        const group = groups.get(key);

        if (group) {
            group.tests.push(test);
            continue;
        }

        groups.set(key, {
            contragentKey: test.contragentKey,
            nomenclatureKey: test.nomenclatureKey,
            tests: [test],
        });
    }

    return [...groups.values()]
        .map(group => ({
            ...group,

            // Внутри группы: сначала последние проверки.
            tests: [...group.tests].sort(
                (a, b) => b.testedAt - a.testedAt,
            ),
        }))
        .sort((a, b) => {
            // Карточки: сначала группы с последним созданным тестом.
            const latestCreatedA = Math.max(
                ...a.tests.map(test => test.createdAt),
            );

            const latestCreatedB = Math.max(
                ...b.tests.map(test => test.createdAt),
            );

            return latestCreatedB - latestCreatedA;
        });
});

// Постепенная загрузка истории

const PAGE_SIZE = 10;

const visibleGroupsCount = ref(PAGE_SIZE);

const visibleGroups = computed(() =>
    groupedTests.value.slice(0, visibleGroupsCount.value)
);

const hasMoreGroups = computed(() =>
    visibleGroupsCount.value < groupedTests.value.length
);

const remainingGroupsCount = computed(() =>
    groupedTests.value.length - visibleGroupsCount.value
);

const loadMoreGroups = () => {
    visibleGroupsCount.value = Math.min(
        visibleGroupsCount.value + PAGE_SIZE,
        groupedTests.value.length,
    );
};

// При изменении поиска или фильтра начинаем с начала списка.
watch(
    [searchQuery, resultFilter],
    () => {
        visibleGroupsCount.value = PAGE_SIZE;
    },
);

const filteredTestCount = computed(() =>
    filteredTests.value.length
);

// Отдел пользователя

const getDepartmentLabel = (
    department: TestListRecord["department"],
): string => {
    if (department === "sales") {
        return "Отдел продаж";
    }

    if (department === "procurement") {
        return "Отдел закупок";
    }

    return "Отдел не указан";
};

const getEditedDepartmentLabel = (
    department: TestListRecord["updatedByDepartment"],
): string => {
    if (department === "sales") {
        return "Отдел продаж";
    }

    if (department === "procurement") {
        return "Отдел закупок";
    }

    return "Отдел не указан";
};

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

const startEditing = (test: TestListRecord) => {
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

// Форматирование дат

const formatTestDate = (timestamp: number) =>
    new Date(timestamp).toLocaleDateString("ru-RU", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
    });

const formatDateTime = (timestamp: number) =>
    new Date(timestamp).toLocaleString("ru-RU", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });

const isTestEdited = (test: TestListRecord): boolean =>
    test.updatedAt > test.createdAt;

onMounted(() => {
    initialize();
});
</script>

<template>
    <section class="tests-page">
        <header class="page-header">
            <div class="page-heading">
                <h1>Тесты</h1>
                <p>История результатов тестирования</p>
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
                    <NFormItem label="Клиент" path="contragent">
                        <NAutoComplete
                            v-model:value="formValue.contragent"
                            :options="contragentOptions"
                            placeholder="Выберите клиента"
                            clearable
                            :disabled="isAdding"
                            :input-props="{ autocomplete: 'off' }"
                        />
                    </NFormItem>

                    <NFormItem label="Номенклатура" path="nomenclature">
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
                        <NFormItem label="Дата проверки" path="testedAt">
                            <NDatePicker
                                v-model:value="formValue.testedAt"
                                type="date"
                                clearable
                                :disabled="isAdding"
                            />
                        </NFormItem>

                        <NFormItem label="Результат" path="isSuitable">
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
                        <p>Сохранённые результаты тестирования</p>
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
                            <span class="quantity-test">
                                {{ getAllTests.length }}
                            </span>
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
                            {{ groupedTests.length }} карточек ·
                            {{ filteredTestCount }} проверок
                        </span>
                    </div>
                </div>

                <Transition name="record-switch" mode="out-in">
                    <NEmpty
                        v-if="!groupedTests.length"
                        key="empty"
                        description="По вашему запросу ничего не найдено"
                        class="empty-state"
                    />

                    <div
                        v-else
                        key="list"
                        class="history-results"
                    >
                        <TransitionGroup
                            name="test-list"
                            tag="div"
                            class="tests-list"
                        >
                            <article
                                v-for="group in visibleGroups"
                                :key="JSON.stringify([
                                    group.contragentKey,
                                    group.nomenclatureKey,
                                ])"
                                class="test-group"
                            >
                                <div class="group-header">
                                    <div class="record-info">
                                        <h3>
                                            {{ getNomenclatureLabel(group.nomenclatureKey) }}
                                        </h3>

                                        <span class="record-client">
                                            {{ getContragentLabel(group.contragentKey) }}
                                        </span>
                                    </div>

                                    <span class="group-count">
                                        {{ group.tests.length }}
                                        {{
                                            group.tests.length === 1
                                                ? "тест"
                                                : group.tests.length < 5
                                                    ? "теста"
                                                    : "тестов"
                                        }}
                                    </span>
                                </div>

                                <div class="group-history">
                                    <div
                                        v-for="test in group.tests"
                                        :key="test.id"
                                        class="test-record"
                                    >
                                        <Transition
                                            name="record-switch"
                                            mode="out-in"
                                        >
                                            <!-- Редактирование -->
                                            <div
                                                v-if="editingTestId === test.id"
                                                key="edit"
                                                class="edit-record"
                                            >
                                                <div class="edit-heading">
                                                    <strong>
                                                        Редактирование тестирования
                                                    </strong>
                                                    <span>
                                                        Изменение результата проверки
                                                    </span>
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

                                            <!-- Просмотр теста -->
                                            <div
                                                v-else
                                                key="content"
                                                class="test-record-content"
                                            >
                                                <div class="test-record-main">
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

                                                    <p
                                                        v-if="test.comment"
                                                        class="record-comment"
                                                    >
                                                        {{ test.comment }}
                                                    </p>
                                                </div>

                                                <div class="record-side">
                                                    <div class="record-tested">
                                                        <span class="record-date">
                                                            {{ formatTestDate(test.testedAt) }}
                                                        </span>

                                                        <span class="record-author">
                                                            Создал:
                                                            {{ getDepartmentLabel(test.department) }}
                                                        </span>
                                                    </div>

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

                                                <div class="record-audit">
                                                    <div class="record-created">
                                                        <span class="audit-label">
                                                            Создано
                                                        </span>

                                                        <span>
                                                            {{ formatDateTime(test.createdAt) }}
                                                        </span>
                                                    </div>

                                                    <div
                                                        v-if="isTestEdited(test)"
                                                        class="record-edited"
                                                    >
                                                        <span class="audit-label">
                                                            Изменено
                                                        </span>

                                                        <span>
                                                            {{ formatDateTime(test.updatedAt) }}
                                                        </span>

                                                        <span class="audit-separator">·</span>

                                                        <span>
                                                            {{ getEditedDepartmentLabel(test.updatedByDepartment) }}
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>
                                        </Transition>
                                    </div>
                                </div>
                            </article>
                        </TransitionGroup>

                        <!-- Кнопка следующей порции -->
                        <div
                            v-if="hasMoreGroups"
                            class="load-more"
                        >
                            <NButton
                                secondary
                                class="load-more-button"
                                @click="loadMoreGroups"
                            >
                                Показать ещё

                                <span class="load-more-count">
                                    +{{ Math.min(PAGE_SIZE, remainingGroupsCount) }}
                                </span>
                            </NButton>

                            <span class="load-more-hint">
                                Показано {{ visibleGroups.length }} из {{ groupedTests.length }} карточек
                            </span>
                        </div>

                        <!-- Конец списка -->
                        <div
                            v-else-if="groupedTests.length > PAGE_SIZE"
                            class="list-end"
                        >
                            Показаны все {{ groupedTests.length }} карточек
                        </div>
                    </div>
                </Transition>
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

/* Шапка */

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

/* Основная сетка */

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

/* Заголовки */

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

/* Форма */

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

/* Поиск */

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
    transform: translate(-1px, -2.5px);
}

/* Фильтры */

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
        transition:
            color 0.2s ease,
            background-color 0.2s ease,
            border-color 0.2s ease;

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

.quantity-test {
    transform: translate(-1px, 1px);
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

/* Список карточек */

.history-results {
    min-width: 0;
}

.tests-list {
    position: relative;
    margin-top: 15px;
}

.test-group {
    margin-bottom: 14px;
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: #fff;
    transition: border-color 0.2s ease;

    &:hover {
        border-color: #d5d9de;
    }
}

.group-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 15px;
    padding: 17px;
    background: #fafaf8;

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
}

.record-client {
    display: block;
    margin-top: 5px;
    color: var(--muted);
    font-size: 12px;
}

.group-count {
    flex-shrink: 0;
    padding: 5px 9px;
    border-radius: 5px;
    background: #edf2f8;
    color: var(--accent);
    font-size: 11px;
    white-space: nowrap;
}

.group-history {
    padding: 0 17px;
}

/* Отдельная запись */

.test-record {
    padding: 15px 0;
    border-bottom: 1px solid var(--border);

    &:last-child {
        border-bottom: none;
    }

    &:has(.edit-record) {
        padding: 17px 0;
    }
}

.test-record-content {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-rows: auto auto;
    column-gap: 20px;
    row-gap: 15px;
}

.test-record-main {
    grid-column: 1;
    grid-row: 1;
    min-width: 0;
}

/* Правая верхняя часть */

.record-side {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    justify-content: flex-start;
    gap: 10px;
    grid-column: 2;
    grid-row: 1;
    min-width: 130px;
}

.record-tested {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 5px;
}

.record-date {
    color: #666b70;
    font-size: 12px;
    font-weight: 500;
    white-space: nowrap;
}

.record-author {
    color: #99968e;
    font-size: 10px;
    text-align: right;
}

/* Результат */

.result-label {
    display: inline-block;
    min-width: 86px;
    padding: 5px 9px;
    border-radius: 5px;
    font-size: 11px;
    font-weight: 500;
    text-align: center;
    white-space: nowrap;
    user-select: none;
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
    margin: 9px 0 0;
    color: #64676a;
    font-size: 12px;
    line-height: 1.55;
    overflow-wrap: anywhere;
}

/* Нижняя строка аудита */

.record-audit {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 18px;
    grid-column: 1 / -1;
    grid-row: 2;
    min-width: 0;
}

.record-created,
.record-edited {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
    font-size: 10px;
    line-height: 1.5;
}

.record-created {
    color: #99968e;
}

.record-edited {
    justify-content: flex-end;
    margin-left: auto;
    color: #a47735;
    text-align: right;
}

.audit-label {
    color: #aaa69e;
    font-size: 10px;
}

.record-edited .audit-label {
    color: #b38b51;
}

.audit-separator {
    color: #c5b18f;
}

/* Кнопки действий */

.record-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 5px;
}

.icon-action {
    width: 30px;
    height: 30px;
    padding: 0;

    :deep(svg) {
        display: block;
        width: 18px;
        height: 18px;
    }
}

/* Редактирование */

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

/* Постепенная загрузка истории */

.load-more {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 9px;
    padding: 10px 0 5px;
}

.load-more-button {
    min-width: 180px;
    border-radius: 6px;
    color: #53677e;
    transition:
        color 0.2s ease,
        border-color 0.2s ease,
        background-color 0.2s ease;

    &:hover {
        color: var(--accent);
    }
}

.load-more-count {
    margin-left: 4px;
    color: #9299a1;
    font-size: 11px;
}

.load-more-hint,
.list-end {
    color: #aaa69e;
    font-size: 11px;
}

.list-end {
    padding: 17px 0 5px;
    text-align: center;
}

/* Пустое состояние */

.empty-state {
    padding: 45px 0;
}

/* Анимации */

.form-panel,
.history-panel {
    animation: panel-appear 0.24s cubic-bezier(0.2, 0.7, 0.3, 1) both;
}

.history-panel {
    animation-delay: 0.04s;
}

@keyframes panel-appear {
    from {
        opacity: 0;
    }

    to {
        opacity: 1;
    }
}

.test-list-enter-active,
.test-list-leave-active {
    transition: opacity 0.24s cubic-bezier(0.2, 0.7, 0.3, 1);
}

.test-list-enter-from,
.test-list-leave-to {
    opacity: 0;
}

.test-list-leave-active {
    position: absolute;
    width: 100%;
    pointer-events: none;
}

.record-switch-enter-active,
.record-switch-leave-active {
    transition: opacity 0.18s cubic-bezier(0.2, 0.7, 0.3, 1);
}

.record-switch-enter-from,
.record-switch-leave-to {
    opacity: 0;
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

    .group-header {
        padding: 14px;
    }

    .group-history {
        padding: 0 14px;
    }

    .test-record-content {
        column-gap: 10px;
        row-gap: 12px;
    }

    .record-side {
        min-width: 105px;
    }

    .record-date {
        font-size: 11px;
    }

    .record-author {
        max-width: 130px;
        font-size: 9px;
    }

    .record-audit {
        align-items: flex-start;
        gap: 7px;
    }

    .record-created,
    .record-edited {
        font-size: 9px;
    }

    .record-edited {
        max-width: 65%;
    }

    .edit-actions {
        align-self: flex-end;
    }
}

/* Учитываем системное ограничение анимации */

@media (prefers-reduced-motion: reduce) {
    .form-panel,
    .history-panel {
        animation: none;
    }

    .test-list-enter-active,
    .test-list-leave-active,
    .record-switch-enter-active,
    .record-switch-leave-active {
        transition: none;
    }
}
</style>
