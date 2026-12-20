import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import {
    Alert,
    App as AntdApp,
    Button,
    Card,
    Descriptions,
    Form,
    Select,
    Space,
    Switch,
    Tag,
    Typography,
} from 'antd';
import { useTranslation } from 'react-i18next';

import { CopyableCell, MiddleEllipsisText } from '@euler-ui/console-kit/table';

import { apiPut, extractApiError } from './_shared/api';
import {
    CRYPTO_KEYS_API,
    DEFAULT_ALGORITHM,
    SUPPORTED_ALGORITHMS,
} from './CryptoKeys';
import type { CryptoKeyRow } from './CryptoKeys';

const DATA_ENCRYPTION_API = '/admin/api/crypto/encryption';

interface DataEncryptionPolicyDto {
    enabled: boolean;
    alg: string | null;
    kid: string | null;
}

interface PolicyFormValues {
    enabled: boolean;
    alg: string;
    kid?: string;
}

const DataEncryption = () => {
    const { t } = useTranslation();
    const { message } = AntdApp.useApp();
    const navigate = useNavigate();
    const [form] = Form.useForm<PolicyFormValues>();

    const [policy, setPolicy] = useState<DataEncryptionPolicyDto>({
        enabled: false,
        alg: null,
        kid: null,
    });
    const [algorithms, setAlgorithms] = useState<string[]>([...SUPPORTED_ALGORITHMS]);
    const [keys, setKeys] = useState<CryptoKeyRow[]>([]);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [endpointUnavailable, setEndpointUnavailable] = useState(false);

    const watchedEnabled = Form.useWatch('enabled', form) ?? false;
    const watchedAlg = Form.useWatch('alg', form) ?? DEFAULT_ALGORITHM;
    const watchedKid = Form.useWatch('kid', form);

    const activeKeysForSelectedAlg = useMemo(
        () =>
            keys.filter(
                (k) =>
                    k.status === 'ACTIVE' &&
                    k.alg.toUpperCase() === watchedAlg.toUpperCase(),
            ),
        [keys, watchedAlg],
    );

    const syncFormToPolicy = useCallback(
        (nextPolicy: DataEncryptionPolicyDto, availableKeys: CryptoKeyRow[]) => {
            const defaultAlg = nextPolicy.alg ?? DEFAULT_ALGORITHM;
            let defaultKid = nextPolicy.kid ?? undefined;
            if (!defaultKid) {
                const candidate = availableKeys.find(
                    (k) =>
                        k.status === 'ACTIVE' &&
                        k.alg.toUpperCase() === defaultAlg.toUpperCase(),
                );
                defaultKid = candidate?.kid;
            }
            form.setFieldsValue({
                enabled: Boolean(nextPolicy.enabled),
                alg: defaultAlg,
                kid: defaultKid,
            });
        },
        [form],
    );

    const loadAll = useCallback(async () => {
        setLoading(true);
        try {
            const policyRes = await fetch(DATA_ENCRYPTION_API, {
                headers: { Accept: 'application/json' },
            });
            if (policyRes.status === 404) {
                setEndpointUnavailable(true);
                return;
            }
            if (!policyRes.ok) {
                throw new Error((await policyRes.text()) || `HTTP ${policyRes.status}`);
            }
            const loadedPolicy = (await policyRes.json()) as DataEncryptionPolicyDto;

            const [algsRes, keysRes] = await Promise.all([
                fetch(`${DATA_ENCRYPTION_API}/algorithms`, {
                    headers: { Accept: 'application/json' },
                }),
                fetch(CRYPTO_KEYS_API, {
                    headers: { Accept: 'application/json' },
                }),
            ]);

            if (algsRes.ok) {
                const loadedAlgs = (await algsRes.json()) as string[];
                if (Array.isArray(loadedAlgs) && loadedAlgs.length > 0) {
                    setAlgorithms(loadedAlgs);
                }
            }

            let loadedKeys: CryptoKeyRow[] = [];
            if (keysRes.ok) {
                loadedKeys = (await keysRes.json()) as CryptoKeyRow[];
            }

            setEndpointUnavailable(false);
            setPolicy(loadedPolicy);
            setKeys(loadedKeys);
            syncFormToPolicy(loadedPolicy, loadedKeys);
        } catch (err) {
            message.error(extractApiError(err));
        } finally {
            setLoading(false);
        }
    }, [message, syncFormToPolicy]);

    useEffect(() => {
        void loadAll();
    }, [loadAll]);

    const handleAlgChange = (nextAlg: string) => {
        const currentKid = form.getFieldValue('kid');
        const stillValid = keys.some(
            (k) =>
                k.kid === currentKid &&
                k.status === 'ACTIVE' &&
                k.alg.toUpperCase() === nextAlg.toUpperCase(),
        );
        if (!stillValid) {
            const firstMatch = keys.find(
                (k) =>
                    k.status === 'ACTIVE' &&
                    k.alg.toUpperCase() === nextAlg.toUpperCase(),
            );
            form.setFieldValue('kid', firstMatch?.kid);
        }
    };

    const isDirty = useMemo(() => {
        if (Boolean(watchedEnabled) !== Boolean(policy.enabled)) {
            return true;
        }
        if (!watchedEnabled) {
            return false;
        }
        return (
            watchedAlg.toUpperCase() !== (policy.alg ?? '').toUpperCase() ||
            (watchedKid ?? '') !== (policy.kid ?? '')
        );
    }, [watchedEnabled, watchedAlg, watchedKid, policy]);

    const handleSave = async (values: PolicyFormValues) => {
        setSaving(true);
        try {
            const payload = values.enabled
                ? {
                      enabled: true,
                      alg: values.alg,
                      kid: values.kid ?? null,
                  }
                : {
                      enabled: false,
                      alg: null,
                      kid: null,
                  };
            const updated = await apiPut<DataEncryptionPolicyDto>(DATA_ENCRYPTION_API, payload);
            const effectivePolicy: DataEncryptionPolicyDto = updated ?? payload;
            setPolicy(effectivePolicy);
            syncFormToPolicy(effectivePolicy, keys);
            message.success(
                effectivePolicy.enabled
                    ? t('dataEncryption.toast.savedEnabled', {
                          alg: effectivePolicy.alg,
                          kid: effectivePolicy.kid,
                      })
                    : t('dataEncryption.toast.savedDisabled'),
            );
        } catch (err) {
            message.error(extractApiError(err));
        } finally {
            setSaving(false);
        }
    };

    const handleReset = () => {
        syncFormToPolicy(policy, keys);
    };

    return (
        <Space direction="vertical" size={16} style={{ width: '100%' }}>
            {endpointUnavailable && (
                <Alert
                    type="info"
                    showIcon
                    message={t('dataEncryption.unavailable.title')}
                    description={t('dataEncryption.unavailable.description')}
                />
            )}

            <Card
                title={t('dataEncryption.statusCard.title')}
                loading={loading}
                extra={
                    <Button
                        disabled={loading}
                        onClick={() => void loadAll()}
                    >
                        {t('common.refresh')}
                    </Button>
                }
            >
                <Space direction="vertical" size={16} style={{ width: '100%' }}>
                    <Descriptions column={{ xs: 1, sm: 3 }} size="small">
                        <Descriptions.Item label={t('dataEncryption.statusCard.mode')}>
                            {policy.enabled ? (
                                <Tag color="green">{t('dataEncryption.status.enabled')}</Tag>
                            ) : (
                                <Tag>{t('dataEncryption.status.disabled')}</Tag>
                            )}
                        </Descriptions.Item>
                        <Descriptions.Item label={t('dataEncryption.statusCard.alg')}>
                            {policy.enabled && policy.alg ? (
                                <Tag color="blue">{policy.alg}</Tag>
                            ) : (
                                <Typography.Text type="secondary">
                                    {t('dataEncryption.status.plainAlg')}
                                </Typography.Text>
                            )}
                        </Descriptions.Item>
                        <Descriptions.Item label={t('dataEncryption.statusCard.kid')}>
                            {policy.enabled && policy.kid ? (
                                <CopyableCell
                                    mono
                                    value={policy.kid}
                                    display={(v) => <MiddleEllipsisText text={v} mono />}
                                />
                            ) : (
                                <Typography.Text type="secondary">—</Typography.Text>
                            )}
                        </Descriptions.Item>
                    </Descriptions>

                    <Alert
                        type="info"
                        showIcon
                        message={t('dataEncryption.statusCard.hint')}
                    />
                </Space>
            </Card>

            <Card title={t('dataEncryption.formCard.title')}>
                <Form<PolicyFormValues>
                    form={form}
                    layout="vertical"
                    style={{ maxWidth: 560 }}
                    disabled={endpointUnavailable || loading}
                    onFinish={(vals) => void handleSave(vals)}
                    initialValues={{
                        enabled: false,
                        alg: DEFAULT_ALGORITHM,
                    }}
                >
                    <Form.Item
                        name="enabled"
                        label={t('dataEncryption.form.enabled')}
                        valuePropName="checked"
                        extra={t('dataEncryption.form.enabledHelp')}
                    >
                        <Switch />
                    </Form.Item>

                    {watchedEnabled && (
                        <>
                            <Form.Item
                                name="alg"
                                label={t('dataEncryption.form.alg')}
                                rules={[
                                    {
                                        required: true,
                                        message: t('dataEncryption.form.algRequired'),
                                    },
                                ]}
                            >
                                <Select
                                    options={algorithms.map((alg) => ({
                                        label: alg,
                                        value: alg,
                                    }))}
                                    onChange={handleAlgChange}
                                />
                            </Form.Item>

                            <Form.Item
                                name="kid"
                                label={t('dataEncryption.form.kid')}
                                extra={t('dataEncryption.form.kidHelp')}
                                rules={[
                                    {
                                        required: true,
                                        message: t('dataEncryption.form.kidRequired'),
                                    },
                                ]}
                            >
                                <Select
                                    showSearch
                                    placeholder={t('dataEncryption.form.kidPlaceholder')}
                                    options={activeKeysForSelectedAlg.map((k) => ({
                                        label: `${k.kid} (${k.alg})`,
                                        value: k.kid,
                                    }))}
                                />
                            </Form.Item>

                            {activeKeysForSelectedAlg.length === 0 && (
                                <Alert
                                    style={{ marginBottom: 24 }}
                                    type="warning"
                                    showIcon
                                    message={t('dataEncryption.form.noActiveKeysTitle', {
                                        alg: watchedAlg,
                                    })}
                                    description={t('dataEncryption.form.noActiveKeysDescription')}
                                    action={
                                        <Button
                                            size="small"
                                            onClick={() => navigate('/settings/crypto-keys')}
                                        >
                                            {t('dataEncryption.form.goToCryptoKeys')}
                                        </Button>
                                    }
                                />
                            )}
                        </>
                    )}

                    {!watchedEnabled && policy.enabled && (
                        <Alert
                            style={{ marginBottom: 24 }}
                            type="warning"
                            showIcon
                            message={t('dataEncryption.form.disableNotice')}
                        />
                    )}

                    <Form.Item style={{ marginBottom: 0 }}>
                        <Space>
                            <Button
                                type="primary"
                                htmlType="submit"
                                loading={saving}
                                disabled={
                                    endpointUnavailable ||
                                    !isDirty ||
                                    (watchedEnabled && !watchedKid)
                                }
                            >
                                {t('common.save')}
                            </Button>
                            <Button
                                disabled={endpointUnavailable || !isDirty || saving}
                                onClick={handleReset}
                            >
                                {t('common.reset')}
                            </Button>
                        </Space>
                    </Form.Item>
                </Form>
            </Card>
        </Space>
    );
};

export default DataEncryption;
