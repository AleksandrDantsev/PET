
from openpyxl import load_workbook, Workbook
from openpyxl.styles import Font
from pathlib import Path
import re

BASE_DIR = Path(__file__).resolve().parent
INPUT_FILE = BASE_DIR / "sales.xlsx"
OUTPUT_FILE = BASE_DIR / "result.xlsx"


def normalize(value):
    if value is None:
        return ""
    return str(value).replace("\u00a0", " ").strip()


def get_category(name):
    for marker, category in [
        ("1810", 1),
        ("1881", 2),
        ("28", 3),
        ("38", 4),
        ("48", 5),
        ("50", 6),
    ]:
        if marker in name:
            return category
    return 7


def get_weight(name):
    match = re.match(
        r"^\s*(\d+(?:[,.]\d+)?)\s*гр",
        name,
        re.IGNORECASE,
    )

    if not match:
        return 999999

    return float(match.group(1).replace(",", "."))


def get_type(name):
    if re.match(r"^\s*\d", name):
        return 0
    if "Крышка" in name:
        return 1
    if "Ручка" in name:
        return 2
    return 3


def sort_key(name):
    return (
        get_category(name),
        get_weight(name),
        get_type(name),
        name.casefold(),
    )


def is_document(name):
    return name.casefold().startswith(
        "реализация товаров и услуг".casefold()
    )


def is_warehouse(name):
    return name.casefold().startswith("склад")


def main():
    if not INPUT_FILE.exists():
        print(f"Файл не найден: {INPUT_FILE}")
        return

    print("Читаю Excel-файл...")

    workbook = load_workbook(
        INPUT_FILE,
        read_only=True,
        data_only=True,
    )

    sheet = workbook.active
    clients = {}
    current_client = ""

    try:
        for row in sheet.iter_rows(values_only=True):
            name = normalize(row[1] if len(row) > 1 else None)
            counterparty = normalize(
                row[2] if len(row) > 2 else None
            )

            if is_document(name):
                current_client = counterparty

                if current_client:
                    clients.setdefault(current_client, set())

                continue

            if not name or not current_client:
                continue

            if name.casefold() == "номенклатура":
                continue

            if is_warehouse(name):
                continue

            if counterparty:
                continue

            if re.search(
                r"Реализация товаров и услуг|Склад",
                name,
                re.IGNORECASE,
            ):
                continue

            clients[current_client].add(name)

    finally:
        workbook.close()

    print(f"Найдено клиентов: {len(clients)}")
    print("Формирую результат...")

    output = Workbook()
    output_sheet = output.create_sheet("Позиции по клиентам")

    bold_font = Font(bold=True)
    total = 0

    for client in sorted(clients, key=str.casefold):
        # Название клиента жирным шрифтом.
        row = output_sheet.append([client])
        output_sheet.cell(
            row=output_sheet.max_row,
            column=1,
        ).font = bold_font

        positions = sorted(clients[client], key=sort_key)

        for position in positions:
            output_sheet.append([position])
            total += 1

        output_sheet.append([])

    output.save(OUTPUT_FILE)

    print(f"Готово! Клиентов: {len(clients)}")
    print(f"Уникальных позиций: {total}")
    print(f"Файл сохранён: {OUTPUT_FILE}")


if __name__ == "__main__":
    main()
