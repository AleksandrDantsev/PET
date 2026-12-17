
import { computed } from "vue";

import type { DataObject } from "@/types/TableSheetData";
import { CONST_TITLES } from "@/configs/CONFIG_CONST";
import { normalize } from "@/utils/normalize";
import { useUserData } from "@/stores/userDataStore";
import { useAppAuthorization } from "@/composables/useAppAuthorization";

import type {
    TestRecord,
    TestRecordType,
    TestUpdate,
} from "@/services/supabase/userDataService";

export type TestListRecord = TestRecord & {
    contragentKey: string;
    nomenclatureKey: string;
};

export type TestInput = {
    contragent: string;
    nomenclature: string;
    testedAt: number;
    comment: string;
    isSuitable: boolean;
    recordType: TestRecordType;
};

export const useTableTests = () => {
    const {
        authorizedDepartment,
    } = useAppAuthorization();

    const {
        tests,
        addTest: createTest,
        updateTest,
        deleteTest,
    } = useUserData();

    const getNomenclature = (row: DataObject): string =>
        normalize(row[CONST_TITLES.ONE_C_NOMENCLATURE]);

    const getClientKey = (row: DataObject): string =>
        normalize(row[CONST_TITLES.CURRENT_CLIENT]);

    const getTestKey = (
        contragent: string,
        nomenclature: string,
    ): string =>
        JSON.stringify([
            normalize(contragent),
            normalize(nomenclature),
        ]);

    const getTests = (row: DataObject): TestRecord[] => {
        const key = getTestKey(
            getClientKey(row),
            getNomenclature(row),
        );

        return tests.value[key] ?? [];
    };

    const getAllTests = computed<TestListRecord[]>(() =>
        Object.entries(tests.value)
            .flatMap(([key, records]) => {
                let parsedKey: unknown;

                try {
                    parsedKey = JSON.parse(key);
                } catch {
                    return [];
                }

                if (
                    !Array.isArray(parsedKey) ||
                    typeof parsedKey[0] !== "string" ||
                    typeof parsedKey[1] !== "string"
                ) {
                    return [];
                }

                const [contragentKey, nomenclatureKey] = parsedKey;

                return records.map(record => ({
                    ...record,
                    recordType: record.recordType ?? "test",
                    contragentKey,
                    nomenclatureKey,
                }));
            })
            .sort((a, b) => b.testedAt - a.testedAt),
    );

    const addTestFor = async (input: TestInput): Promise<void> => {
        const contragentKey = normalize(input.contragent);
        const nomenclatureKey = normalize(input.nomenclature);

        if (!contragentKey || !nomenclatureKey) {
            throw new Error("Укажите клиента и номенклатуру");
        }

        if (!Number.isFinite(input.testedAt) || input.testedAt < 0) {
            throw new Error("Некорректная дата записи");
        }

        const department = authorizedDepartment.value;

        if (
            department !== "sales" &&
            department !== "procurement"
        ) {
            throw new Error("Не определён отдел пользователя");
        }

        await createTest(
            contragentKey,
            nomenclatureKey,
            input.testedAt,
            input.comment,
            input.isSuitable,
            input.recordType,
            department,
        );
    };

    const addTest = async (
        row: DataObject,
        testedAt: number,
        comment: string,
        isSuitable: boolean,
        recordType: TestRecordType = "test",
    ): Promise<void> => {
        await addTestFor({
            contragent: getClientKey(row),
            nomenclature: getNomenclature(row),
            testedAt,
            comment,
            isSuitable,
            recordType,
        });
    };

    const editTest = async (
        id: string,
        updates: TestUpdate,
    ): Promise<void> => {
        await updateTest(id, updates);
    };

    const removeTest = async (id: string): Promise<void> => {
        if (!id) return;

        await deleteTest(id);
    };

    return {
        tests,
        getTests,
        getAllTests,
        addTest,
        addTestFor,
        editTest,
        removeTest,
    };
};
