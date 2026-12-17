
import * as XLSX from "xlsx";

import type { DataObject } from "@/types/TableSheetData";
import { CONST_TITLES } from "@/configs/CONFIG_CONST";

const {
    CONTRAGENT,
    BRANCH_DELIVERY,
    MANAGER,
    TYPE_OF_PRODUCT,
    STANDARD,
    LITRAZH,
    WEIGHT_FROM,
    WEIGHT_TO,
    PRIMARY_COLOR,
    INTERCHANGEABLE_COLORS,
    POSSIBLE_COLORS,
} = CONST_TITLES;

const CLIENT_NOMENCLATURES_TITLE =
    "Номенклатуры которые берет клиент (разделитель ; )";

type MatchType = "exact" | "interchangeable";

export type ExportSearchResult = {
    demand: DataObject;
    matchType: MatchType;
};

function getString(value: unknown): string {
    return value == null ? "" : String(value);
}

export function exportSearchResults(
    results: ExportSearchResult[],
    searchQuery: string,
): void {
    if (!results.length) return;

    const rows = results.map(({ demand, matchType }) => ({
        "Тип совпадения":
            matchType === "exact"
                ? "Продавалось клиенту"
                : "Может быть взаимозаменяемым",
        "Контрагент": getString(demand[CONTRAGENT]),
        "Филиал": getString(demand[BRANCH_DELIVERY]),
        "Менеджер": getString(demand[MANAGER]),
        "Тип продукции": getString(demand[TYPE_OF_PRODUCT]),
        "Стандарт": getString(demand[STANDARD]),
        "Литраж": getString(demand[LITRAZH]),
        "Граммаж от": getString(demand[WEIGHT_FROM]),
        "Граммаж до": getString(demand[WEIGHT_TO]),
        "Основной цвет": getString(demand[PRIMARY_COLOR]),
        "Взаимозаменяемые цвета": getString(
            demand[INTERCHANGEABLE_COLORS],
        ),
        "Возможные цвета": getString(demand[POSSIBLE_COLORS]),
        "Закупаемые номенклатуры": getString(
            demand[CLIENT_NOMENCLATURES_TITLE],
        ),
    }));

    const worksheet = XLSX.utils.json_to_sheet(rows);

    worksheet["!cols"] = [
        { wch: 33 },
        { wch: 30 },
        { wch: 10 },
        { wch: 20 },
        { wch: 12 },
        { wch: 10 },
        { wch: 10 },
        { wch: 10 },
        { wch: 10 },
        { wch: 30 },
        { wch: 10 },
        { wch: 10 },
        { wch: 10 },
        { wch: 40 },
    ];

    worksheet["!autofilter"] = {
        ref: XLSX.utils.encode_range({
            s: { r: 0, c: 0 },
            e: {
                r: rows.length,
                c: Object.keys(rows[0]).length - 1,
            },
        }),
    };

    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(
        workbook,
        worksheet,
        "Результаты поиска",
    );

    const filename = `Поиск_${searchQuery
        .replace(/[\\/:*?"<>|]/g, "_")
        .slice(0, 50)}.xlsx`;

    XLSX.writeFile(workbook, filename);
}
