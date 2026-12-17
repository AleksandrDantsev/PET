
<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
    NModal,
    NButton,
    NUpload,
    NUploadDragger,
    NTag,
    NAlert,
    useMessage,
} from "naive-ui";
import type { UploadFileInfo } from "naive-ui";
import { uploadSalesData } from "@/services/supabase/salesStorage";
import { parseSalesExcel } from "@/utils/parse/sales/parseSalesExcel";
import type { SalesDocument } from "@/utils/parse/sales/parseSalesExcel";

import {
    getSalesSummary,
    getSalesPeriod,
} from "@/utils/parse/sales/salesAnalytics";

const props = defineProps<{
    show: boolean;
}>();

const emit = defineEmits<{
    "update:show": [value: boolean];
}>();

const message = useMessage();
const isUploading = ref(false);

const selectedFile = ref<File | null>(null);
const documents = ref<SalesDocument[]>([]);
const isParsing = ref(false);
const errorMessage = ref("");

const summary = computed(() => getSalesSummary(documents.value));
const period = computed(() => getSalesPeriod(documents.value));

const formatNumber = (value: number) =>
    new Intl.NumberFormat("ru-RU").format(value);

const formatCurrency = (value: number) =>
    new Intl.NumberFormat("ru-RU", {
        style: "currency",
        currency: "RUB",
        maximumFractionDigits: 0,
    }).format(value);

const formatDate = (value: string | null) => {
    if (!value) return "—";

    const [year, month, day] = value.split("-");
    return `${day}.${month}.${year}`;
};

const reset = () => {
    selectedFile.value = null;
    documents.value = [];
    errorMessage.value = "";
    isParsing.value = false;
};

const close = () => {
    if (isParsing.value) return;

    emit("update:show", false);
};

watch(
    () => props.show,
    (visible) => {
        if (!visible) reset();
    },
);

const handleFileChange = async (options: {
    file: UploadFileInfo;
}) => {
    const file = options.file.file;

    if (!file) return;

    reset();

    const extension = file.name.split(".").pop()?.toLowerCase();

    if (!["xlsx", "xls"].includes(extension ?? "")) {
        errorMessage.value = "Выберите файл Excel (.xlsx или .xls).";
        return;
    }

    selectedFile.value = file;
    isParsing.value = true;

    try {
        const result = await parseSalesExcel(file);

        if (!result.length) {
            throw new Error("В файле не найдено ни одного документа.");
        }

        documents.value = result;
        message.success("Файл успешно обработан.");
    } catch (error) {
        selectedFile.value = null;

        errorMessage.value =
            error instanceof Error
                ? error.message
                : "Не удалось обработать Excel-файл.";
    } finally {
        isParsing.value = false;
    }
};


const confirmImport = async () => {
    if (!documents.value.length || isUploading.value) return;

    isUploading.value = true;

    try {
        await uploadSalesData(documents.value);

        message.success("Данные продаж успешно сохранены.");

        emit("update:show", false);
    } catch (error) {
        console.error("Sales import error:", error);

        message.error(
            error instanceof Error
                ? error.message
                : "Не удалось сохранить данные продаж.",
        );
    } finally {
        isUploading.value = false;
    }
};

</script>

<template>
    <NModal
        :show="show"
        preset="card"
        title="Импорт продаж"
        :style="{ width: 'min(540px, calc(100vw - 28px))' }"
        :mask-closable="!isParsing"
        :close-on-esc="!isParsing"
        @update:show="emit('update:show', $event)"
    >
        <div class="import-modal">
            <div class="description">
                Загрузка отчёта о продажах из 1С
            </div>

            <NUpload
                accept=".xlsx,.xls"
                :multiple="false"
                :show-file-list="false"
                :disabled="isParsing"
                @change="handleFileChange"
            >
                <NUploadDragger class="upload-dragger">
                    <div class="upload-content">
                        <svg
                            class="upload-icon"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="1.7"
                            stroke-linecap="round"
                            stroke-linejoin="round"
                        >
                            <path d="M12 16V4" />
                            <path d="m7 9 5-5 5 5" />
                            <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
                        </svg>

                        <div class="upload-text">
                            <strong>Выберите Excel-файл</strong>
                            <span>Или перетащите его сюда · XLS, XLSX</span>
                        </div>
                    </div>
                </NUploadDragger>
            </NUpload>

            <NAlert
                v-if="errorMessage"
                type="error"
                :show-icon="true"
                class="error-alert"
            >
                {{ errorMessage }}
            </NAlert>

            <div v-if="isParsing" class="processing">
                <span class="processing-indicator"></span>
                Обработка файла...
            </div>

            <div
                v-if="selectedFile && !isParsing && documents.length"
                class="selected-file"
            >
                <div class="file-info">
                    <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="1.7"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                    >
                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                        <path d="M14 2v6h6" />
                        <path d="M8 13h8M8 17h8" />
                    </svg>

                    <div class="file-name">
                        <strong>{{ selectedFile.name }}</strong>
                        <span>
                            {{ (selectedFile.size / 1024 / 1024).toFixed(2) }} МБ
                        </span>
                    </div>
                </div>

                <NTag type="success" :bordered="false" size="small">
                    Готово
                </NTag>
            </div>

            <section v-if="documents.length" class="preview">
                <div class="preview-heading">
                    <span>Содержимое отчёта</span>
                    <NTag type="success" :bordered="false" size="small">
                        Обработан
                    </NTag>
                </div>

                <div class="stats">
                    <div class="stat">
                        <span>Документы</span>
                        <strong>{{ formatNumber(summary.documentsCount) }}</strong>
                    </div>

                    <div class="stat">
                        <span>Контрагенты</span>
                        <strong>{{ formatNumber(summary.counterpartiesCount) }}</strong>
                    </div>

                    <div class="stat">
                        <span>Позиций</span>
                        <strong>{{ formatNumber(summary.itemsCount) }}</strong>
                    </div>
                </div>

                <div class="summary-row">
                    <span>Сумма продаж</span>
                    <strong>{{ formatCurrency(summary.totalAmount) }}</strong>
                </div>

                <div class="summary-row period-row">
                    <span>Период</span>
                    <strong>
                        {{ formatDate(period.firstDate) }}
                        <span>–</span>
                        {{ formatDate(period.lastDate) }}
                        <small>({{ formatNumber(period.daysCount) }} дн.)</small>
                    </strong>
                </div>
            </section>

            <div class="modal-footer">
                <NButton
                    size="small"
                    secondary
                    :disabled="isParsing"
                    @click="close"
                >
                    Закрыть
                </NButton>

                <NButton
                    type="primary"
                    size="small"
                    :loading="isUploading"
                    :disabled="!documents.length || isParsing || isUploading"
                    @click="confirmImport"
                >
                    Импортировать
                </NButton>
            </div>
        </div>
    </NModal>
</template>

<style scoped>
.import-modal {
    display: flex;
    flex-direction: column;
    gap: 14px;
}

.description {
    margin-top: -7px;
    color: #9299a2;
    font-size: 12px;
}

.upload-dragger {
    border: 1px dashed #d8dde3 !important;
    border-radius: 8px;
    background: #fafbfc !important;
    transition: border-color 0.18s ease, background 0.18s ease;
}

.upload-dragger:hover {
    border-color: #8b98a6 !important;
    background: #f6f8fa !important;
}

.upload-content {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 11px;
    padding: 12px;
}

.upload-icon {
    width: 23px;
    height: 23px;
    flex-shrink: 0;
    color: #788493;
}

.upload-text {
    display: flex;
    flex-direction: column;
    gap: 3px;
    text-align: left;
}

.upload-text strong {
    color: #343b44;
    font-size: 12px;
    font-weight: 600;
}

.upload-text span {
    color: #9299a2;
    font-size: 11px;
}

.error-alert {
    margin-top: -3px;
}

.processing {
    display: flex;
    align-items: center;
    gap: 8px;
    color: #697480;
    font-size: 12px;
}

.processing-indicator {
    width: 7px;
    height: 7px;
    background: #647d9a;
    border-radius: 50%;
    animation: pulse 1.2s ease-in-out infinite;
}

@keyframes pulse {
    0%, 100% {
        opacity: 0.35;
    }

    50% {
        opacity: 1;
    }
}

.selected-file {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 10px;
    border: 1px solid #e8ebee;
    border-radius: 7px;
}

.file-info {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
}

.file-info > svg {
    width: 17px;
    height: 17px;
    flex-shrink: 0;
    color: #788493;
}

.file-name {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
}

.file-name strong {
    overflow: hidden;
    color: #343b44;
    font-size: 11px;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.file-name span {
    color: #9299a2;
    font-size: 10px;
}

.preview {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding-top: 13px;
    border-top: 1px solid #edf0f2;
}

.preview-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    color: #343b44;
    font-size: 12px;
    font-weight: 600;
}

.stats {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 7px;
}

.stat {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 9px 10px;
    background: #f7f8f9;
    border-radius: 7px;
}

.stat span {
    color: #89919b;
    font-size: 10px;
}

.stat strong {
    color: #303943;
    font-size: 17px;
    font-weight: 650;
    letter-spacing: -0.4px;
}

.summary-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 2px 1px;
}

.summary-row > span {
    color: #89919b;
    font-size: 11px;
}

.summary-row > strong {
    color: #343b44;
    font-size: 12px;
    font-weight: 600;
    text-align: right;
}

.period-row {
    padding-top: 9px;
    border-top: 1px solid #edf0f2;
}

.period-row > strong {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
}

.period-row small {
    color: #9299a2;
    font-size: 10px;
    font-weight: 400;
}

.modal-footer {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    padding-top: 12px;
    border-top: 1px solid #edf0f2;
}

@media (max-width: 420px) {
    .stats {
        gap: 5px;
    }

    .stat {
        padding: 8px;
    }

    .stat strong {
        font-size: 15px;
    }

    .summary-row > strong {
        font-size: 11px;
    }
}
</style>
