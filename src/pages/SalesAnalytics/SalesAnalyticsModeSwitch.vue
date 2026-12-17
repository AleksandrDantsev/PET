<script setup lang="ts">
import PackageIcon from '@/components/icons/PackageIcon.vue';
import ClientIcon from '@/components/icons/ClientIcon.vue';
defineProps<{
    mode: "product" | "client";
}>();

const emit = defineEmits<{
    (event: "change", mode: "product" | "client"): void;
}>();
</script>

<template>
    <section class="mode-switch">
        <button
            type="button"
            class="mode-switch__button"
            :class="{ 'mode-switch__button--active': mode === 'product' }"
            @click="emit('change', 'product')"
        >
            <span class="mode-switch__icon">
                <PackageIcon />
            </span>
            Товар
        </button>

        <button
            type="button"
            class="mode-switch__button"
            :class="{ 'mode-switch__button--active': mode === 'client' }"
            @click="emit('change', 'client')"
        >
            <span class="mode-switch__icon">
                <ClientIcon />
            </span>
            Клиент
        </button>
    </section>
</template>

<style scoped>
.mode-switch {
    display: flex;
    width: fit-content;
    gap: 3px;
    padding: 3px;
    margin-bottom: 10px;
    border: 1px solid var(--n-border-color, #e8e8e8);
    border-radius: 8px;
    background: var(--n-card-color, #fff);
}

.mode-switch__button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    min-width: 112px;
    padding: 7px 13px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--n-text-color-3, #999);
    font: inherit;
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    transition: background 0.15s ease, color 0.15s ease;
}

.mode-switch__button:hover {
    color: var(--n-text-color, #333639);
    background: rgba(128, 128, 128, 0.07);
}

.mode-switch__button--active {
    background: rgba(24, 160, 88, 0.1);
    color: #16834b;
    font-weight: 600;
}

.mode-switch__icon {
    font-size: 14px;
    line-height: 1;
}

@media (max-width: 640px) {
    .mode-switch {
        width: 100%;
    }

    .mode-switch__button {
        flex: 1;
        min-width: 0;
    }
}
</style>
