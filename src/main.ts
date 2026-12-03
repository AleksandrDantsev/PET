
import "@/assets/styles/normalize.scss";
import "@fontsource/inter";

import { createApp, watch } from "vue";

import App from "@/app/App.vue";
import router from "@/router";

import { reportAppError } from "@/utils/appErrors";

import { useSupabaseAuth } from "@/composables/useSupabaseAuth";
import { useUserData } from "@/stores/userDataStore";

import { createDailyBackup } from "@/services/supabase/backupService";

async function initializeCloudData(): Promise<void> {
    try {
        await useUserData().initialize();

        console.info(
            "Supabase: облачное хранилище инициализировано",
        );
    } catch (error) {
        reportAppError(
            "Не удалось загрузить данные из Supabase",
            error,
        );

        return;
    }

    try {
        const result = await createDailyBackup();

        if (result.created) {
            console.info(
                "Supabase: ежедневная резервная копия создана",
            );
        }
    } catch (error) {
        reportAppError(
            "Не удалось создать резервную копию Supabase",
            error,
        );
    }
}

async function bootstrap(): Promise<void> {
    const auth = useSupabaseAuth();

    let initializationPromise: Promise<void> | null = null;

    function startCloudInitialization(): Promise<void> {
        if (initializationPromise) {
            return initializationPromise;
        }

        initializationPromise = initializeCloudData()
            .finally(() => {
                initializationPromise = null;
            });

        return initializationPromise;
    }

    // Отслеживаем вход в Supabase после запуска приложения.
    watch(
        auth.isAuthenticated,
        (isAuthenticated) => {
            if (isAuthenticated) {
                void startCloudInitialization();
            }
        },
    );

    await auth.initialize();

    // Обрабатываем восстановленную при запуске сессию.
    if (auth.isAuthenticated.value) {
        await startCloudInitialization();
    }

    const app = createApp(App);

    app.config.errorHandler = (error, _instance, info) => {
        reportAppError(`Ошибка Vue: ${info}`, error);
    };

    app.use(router);

    await router.isReady();

    app.mount("#app");
}

bootstrap().catch(error => {
    reportAppError(
        "Ошибка запуска приложения",
        error,
    );
});
