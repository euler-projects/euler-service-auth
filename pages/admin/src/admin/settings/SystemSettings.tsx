import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { DataEncryptionSection } from './DataEncryptionSection';
import { SettingsPage } from './SettingsLayout';

/**
 * Flat, grouped system settings page (pure shadcn / @euler-ui/nova).
 * Lives outside `<AntdAppRoute />` in router.tsx so no antd runtime rules
 * pollute this surface. Additional settings sections (such as KMS key
 * management) plug in vertically as peer `<SettingsSection>` blocks.
 */
const SystemSettings = (): ReactElement => {
    const { t } = useTranslation();

    return (
        <SettingsPage
            title={t('settings.title')}
            description={t('settings.description')}
        >
            <DataEncryptionSection />
        </SettingsPage>
    );
};

export default SystemSettings;
