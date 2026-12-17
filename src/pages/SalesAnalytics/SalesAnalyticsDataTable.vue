<script setup lang="ts">
import { NDataTable } from "naive-ui";
import type { DataTableColumns } from "naive-ui";

/* eslint-disable @typescript-eslint/no-explicit-any */
defineProps<{
    columns: DataTableColumns<any>;
    data: any[];
    pageSize: number;
}>();
</script>

<template>
    <NDataTable
        :columns="columns"
        :data="data"
        :pagination="{ pageSize }"
        :bordered="false"
        :single-line="true"
        table-layout="fixed"
        size="small"
    />
</template>
