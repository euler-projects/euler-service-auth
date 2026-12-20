import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Alert,
    App as AntdApp,
    Button,
    Form,
    Input,
    Modal,
    Select,
    Space,
    Switch,
    Typography,
} from 'antd';
import type { TablePaginationConfig, TableProps } from 'antd';
import { Trans, useTranslation } from 'react-i18next';

import { DataTable, FilterField } from '@euler-ui/console-kit/components';
import {
    ACTION_COLUMN_WIDTH,
    CopyableCell,
    MiddleEllipsisText,
    OverflowTags,
    RowActions,
    computeActionsColumnWidth,
} from '@euler-ui/console-kit/table';
import type { RowAction } from '@euler-ui/console-kit/table';

import { apiDelete, apiPatch, apiPost, extractApiError } from './_shared/api';

const CRYPTO_KEYS_API = '/admin/api/crypto/keys';

const ALG_COLUMN_WIDTH = 180;
const ROLE_COLUMN_WIDTH = 150;
const STATUS_COLUMN_WIDTH = 140;

const DEFAULT_ALGORITHM = 'A256GCM';

const SUPPORTED_ALGORITHMS = [
    'A256GCM',
    'A192GCM',
    'A128GCM',
    'A256CBC-HS512',
    'A192CBC-HS384',
    'A128CBC-HS256',
] as const;

export type KeyStatus = 'ACTIVE' | 'DISABLED';

/** DTO returned by `/admin/api/crypto/keys` (`CryptoKey`). */
export interface CryptoKeyRow {
    kid: string;
    alg: string;
    status: KeyStatus;
    primary: boolean;
}

interface CryptoKeyRewrapView {
    rewrappedCount: number;
}

interface CreateKeyFormValues {
    alg: string;
    kid?: string;
    primary?: boolean;
}

interface AppliedFilter {
    alg?: string;
    status?: KeyStatus;
    kid?: string;
}

type ConfirmActionType = 'set-primary' | 'enable' | 'disable' | 'delete';

interface ConfirmState {
    type: ConfirmActionType;
    record: CryptoKeyRow;
}

const KID_PATTERN = /^[^\s/\x00-\x1F\x7F]+$/;

const CryptoKeys = () => {
    const { t } = useTranslation();
    const { message } = AntdApp.useApp();

    const [allKeys, setAllKeys] = useState<CryptoKeyRow[]>([]);
    const [loading, setLoading] = useState(false);
    const [endpointUnavailable, setEndpointUnavailable] = useState(false);
    const [appliedFilter, setAppliedFilter] = useState<AppliedFilter>({});
    const [pagination, setPagination] = useState<TablePaginationConfig>({
        current: 1,
        pageSize: 10,
    });

    // --- Modals & submitting states ---
    const [createForm] = Form.useForm<CreateKeyFormValues>();
    const [createOpen, setCreateOpen] = useState(false);
    const [createSubmitting, setCreateSubmitting] = useState(false);

    const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
    const [confirmSubmitting, setConfirmSubmitting] = useState(false);

    const [rewrapOpen, setRewrapOpen] = useState(false);
    const [rewrapSubmitting, setRewrapSubmitting] = useState(false);

    const selectedAlg = Form.useWatch('alg', createForm) ?? DEFAULT_ALGORITHM;

    const existingPrimaryByAlg = useMemo(() => {
        const map = new Map<string, CryptoKeyRow>();
        for (const item of allKeys) {
            if (item.primary) {
                map.set(item.alg.toUpperCase(), item);
            }
        }
        return map;
    }, [allKeys]);

    const existingPrimaryForSelectedAlg = existingPrimaryByAlg.get(selectedAlg.toUpperCase());

    const fetchKeys = useCallback(
        async (algFilter?: string) => {
            setLoading(true);
            try {
                const url = algFilter
                    ? `${CRYPTO_KEYS_API}?alg=${encodeURIComponent(algFilter)}`
                    : CRYPTO_KEYS_API;
                const res = await fetch(url, {
                    headers: { Accept: 'application/json' },
                });
                if (res.status === 404) {
                    setEndpointUnavailable(true);
                    setAllKeys([]);
                    return;
                }
                if (!res.ok) {
                    throw new Error((await res.text()) || `HTTP ${res.status}`);
                }
                const rows = (await res.json()) as CryptoKeyRow[];
                setEndpointUnavailable(false);
                setAllKeys(rows);
            } catch (err) {
                message.error(extractApiError(err));
            } finally {
                setLoading(false);
            }
        },
        [message],
    );

    useEffect(() => {
        void fetchKeys(appliedFilter.alg);
    }, [fetchKeys, appliedFilter.alg]);

    const filteredKeys = useMemo(() => {
        const kidQuery = appliedFilter.kid?.trim().toLowerCase();
        return allKeys.filter((row) => {
            if (appliedFilter.status && row.status !== appliedFilter.status) {
                return false;
            }
            if (kidQuery && !row.kid.toLowerCase().includes(kidQuery)) {
                return false;
            }
            return true;
        });
    }, [allKeys, appliedFilter.status, appliedFilter.kid]);

    const algorithmOptions = useMemo(() => {
        const known = new Set<string>(SUPPORTED_ALGORITHMS);
        for (const row of allKeys) {
            known.add(row.alg);
        }
        return Array.from(known).map((alg) => ({ label: alg, value: alg }));
    }, [allKeys]);

    const toggleMeasureLabel = useMemo(() => {
        const disable = t('cryptoKey.action.disable');
        const enable = t('cryptoKey.action.enable');
        return disable.length >= enable.length ? disable : enable;
    }, [t]);

    const actionColumnWidth = useMemo(
        () =>
            computeActionsColumnWidth(
                [t('cryptoKey.action.setPrimary'), toggleMeasureLabel, t('cryptoKey.action.delete')],
                ACTION_COLUMN_WIDTH,
            ),
        [t, toggleMeasureLabel],
    );

    const openCreateModal = () => {
        const defaultHasPrimary = existingPrimaryByAlg.has(DEFAULT_ALGORITHM);
        createForm.resetFields();
        createForm.setFieldsValue({
            alg: DEFAULT_ALGORITHM,
            kid: '',
            primary: !defaultHasPrimary,
        });
        setCreateOpen(true);
    };

    const handleAlgChangeInModal = (nextAlg: string) => {
        const hasPrimary = existingPrimaryByAlg.has(nextAlg.toUpperCase());
        createForm.setFieldValue('primary', !hasPrimary);
    };

    const handleCreateSubmit = async (values: CreateKeyFormValues) => {
        setCreateSubmitting(true);
        try {
            const trimmedKid = values.kid?.trim();
            const payload: Record<string, unknown> = {
                alg: values.alg,
                primary: existingPrimaryForSelectedAlg ? false : Boolean(values.primary),
            };
            if (trimmedKid) {
                payload.kid = trimmedKid;
            }
            const created = await apiPost<CryptoKeyRow>(CRYPTO_KEYS_API, payload);
            message.success(t('cryptoKey.toast.created', { kid: created.kid }));
            setCreateOpen(false);
            createForm.resetFields();
            await fetchKeys(appliedFilter.alg);
        } catch (err) {
            message.error(extractApiError(err));
        } finally {
            setCreateSubmitting(false);
        }
    };

    const handleConfirmOk = async () => {
        if (!confirmState) return;
        const { type, record } = confirmState;
        const encodedKid = encodeURIComponent(record.kid);
        setConfirmSubmitting(true);
        try {
            if (type === 'set-primary') {
                await apiPatch<CryptoKeyRow>(`${CRYPTO_KEYS_API}/${encodedKid}`, { primary: true });
                message.success(
                    t('cryptoKey.toast.promotedPrimary', { kid: record.kid, alg: record.alg }),
                );
            } else if (type === 'enable' || type === 'disable') {
                const nextStatus: KeyStatus = type === 'enable' ? 'ACTIVE' : 'DISABLED';
                await apiPatch<CryptoKeyRow>(`${CRYPTO_KEYS_API}/${encodedKid}`, {
                    status: nextStatus,
                });
                message.success(
                    type === 'enable'
                        ? t('cryptoKey.toast.enabled', { kid: record.kid })
                        : t('cryptoKey.toast.disabled', { kid: record.kid }),
                );
            } else if (type === 'delete') {
                await apiDelete(`${CRYPTO_KEYS_API}/${encodedKid}`);
                message.success(t('cryptoKey.toast.deleted', { kid: record.kid }));
            }
            setConfirmState(null);
            await fetchKeys(appliedFilter.alg);
        } catch (err) {
            message.error(extractApiError(err));
        } finally {
            setConfirmSubmitting(false);
        }
    };

    const handleRewrapOk = async () => {
        setRewrapSubmitting(true);
        try {
            const res = await apiPost<CryptoKeyRewrapView>(`${CRYPTO_KEYS_API}/rewrap`);
            const count = res?.rewrappedCount ?? 0;
            if (count > 0) {
                message.success(t('cryptoKey.toast.rewrapped', { count }));
            } else {
                message.info(t('cryptoKey.toast.rewrapNoop'));
            }
            setRewrapOpen(false);
            await fetchKeys(appliedFilter.alg);
        } catch (err) {
            message.error(extractApiError(err));
        } finally {
            setRewrapSubmitting(false);
        }
    };

    const columns = useMemo<TableProps<CryptoKeyRow>['columns']>(
        () => [
            {
                title: t('cryptoKey.column.kid'),
                dataIndex: 'kid',
                // Single flexible column absorbing leftover space on wide screens.
                render: (kid: string) => (
                    <CopyableCell
                        mono
                        value={kid}
                        display={(v) => <MiddleEllipsisText text={v} mono />}
                    />
                ),
            },
            {
                title: t('cryptoKey.column.alg'),
                dataIndex: 'alg',
                width: ALG_COLUMN_WIDTH,
                render: (alg: string) => (
                    <OverflowTags
                        items={[{ key: alg, label: alg, color: 'blue' }]}
                        columnWidth={ALG_COLUMN_WIDTH}
                    />
                ),
            },
            {
                title: t('cryptoKey.column.role'),
                dataIndex: 'primary',
                width: ROLE_COLUMN_WIDTH,
                render: (primary: boolean) => (
                    <OverflowTags
                        items={[
                            primary
                                ? {
                                      key: 'primary',
                                      label: t('cryptoKey.role.primary'),
                                      color: 'gold',
                                  }
                                : {
                                      key: 'secondary',
                                      label: t('cryptoKey.role.secondary'),
                                  },
                        ]}
                        columnWidth={ROLE_COLUMN_WIDTH}
                    />
                ),
            },
            {
                title: t('cryptoKey.column.status'),
                dataIndex: 'status',
                width: STATUS_COLUMN_WIDTH,
                render: (status: KeyStatus) => (
                    <OverflowTags
                        items={[
                            status === 'ACTIVE'
                                ? {
                                      key: 'active',
                                      label: t('cryptoKey.status.ACTIVE'),
                                      color: 'green',
                                  }
                                : {
                                      key: 'disabled',
                                      label: t('cryptoKey.status.DISABLED'),
                                  },
                        ]}
                        columnWidth={STATUS_COLUMN_WIDTH}
                    />
                ),
            },
            {
                title: t('cryptoKey.column.action'),
                key: 'action',
                width: actionColumnWidth,
                fixed: 'right',
                render: (_, record) => {
                    const isActive = record.status === 'ACTIVE';
                    const actions: RowAction[] = [
                        {
                            key: 'setPrimary',
                            label: t('cryptoKey.action.setPrimary'),
                            disabled: record.primary || !isActive,
                            onClick: () => setConfirmState({ type: 'set-primary', record }),
                        },
                        {
                            key: 'toggle',
                            label: isActive
                                ? t('cryptoKey.action.disable')
                                : t('cryptoKey.action.enable'),
                            disabled: record.primary,
                            onClick: () =>
                                setConfirmState({
                                    type: isActive ? 'disable' : 'enable',
                                    record,
                                }),
                        },
                        {
                            key: 'delete',
                            label: t('cryptoKey.action.delete'),
                            danger: true,
                            disabled: record.primary,
                            onClick: () => setConfirmState({ type: 'delete', record }),
                        },
                    ];
                    return (
                        <RowActions
                            actions={actions}
                            columnWidth={actionColumnWidth}
                            moreLabel={t('common.more')}
                            measureLabels={{ toggle: toggleMeasureLabel }}
                        />
                    );
                },
            },
        ],
        [t, actionColumnWidth, toggleMeasureLabel],
    );

    const handleFilterApply = (values: Record<string, unknown>) => {
        setPagination((prev) => ({ ...prev, current: 1 }));
        setAppliedFilter({
            alg: typeof values.alg === 'string' && values.alg ? values.alg : undefined,
            status:
                values.status === 'ACTIVE' || values.status === 'DISABLED'
                    ? values.status
                    : undefined,
            kid: typeof values.kid === 'string' && values.kid ? values.kid : undefined,
        });
    };

    const handleTableChange: NonNullable<TableProps<CryptoKeyRow>['onChange']> = (nextPagination) => {
        setPagination(nextPagination);
    };

    const confirmModalTitle = confirmState
        ? t(`cryptoKey.modal.${confirmState.type}`)
        : '';

    return (
        <Space direction="vertical" size={16} style={{ width: '100%' }}>
            {endpointUnavailable && (
                <Alert
                    type="info"
                    showIcon
                    message={t('cryptoKey.unavailable.title')}
                    description={t('cryptoKey.unavailable.description')}
                />
            )}

            <DataTable<CryptoKeyRow>
                leading={
                    <Space wrap>
                        <Button
                            type="primary"
                            disabled={endpointUnavailable}
                            onClick={openCreateModal}
                        >
                            {t('cryptoKey.action.create')}
                        </Button>
                        <Button
                            disabled={endpointUnavailable}
                            onClick={() => setRewrapOpen(true)}
                        >
                            {t('cryptoKey.action.rewrap')}
                        </Button>
                    </Space>
                }
                filters={
                    <>
                        <FilterField name="alg" label={t('cryptoKey.filter.alg')}>
                            <Select
                                allowClear
                                placeholder={t('cryptoKey.filter.algPlaceholder')}
                                options={algorithmOptions}
                            />
                        </FilterField>
                        <FilterField name="status" label={t('cryptoKey.filter.status')}>
                            <Select
                                allowClear
                                placeholder={t('cryptoKey.filter.statusPlaceholder')}
                                options={[
                                    { label: t('cryptoKey.status.ACTIVE'), value: 'ACTIVE' },
                                    { label: t('cryptoKey.status.DISABLED'), value: 'DISABLED' },
                                ]}
                            />
                        </FilterField>
                        <FilterField name="kid" label={t('cryptoKey.filter.kid')}>
                            <Input
                                allowClear
                                placeholder={t('cryptoKey.filter.kidPlaceholder')}
                            />
                        </FilterField>
                    </>
                }
                onFilterApply={handleFilterApply}
                onRefresh={() => void fetchKeys(appliedFilter.alg)}
                rowKey={(record) => record.kid}
                dataSource={filteredKeys}
                columns={columns}
                pagination={{
                    ...pagination,
                    total: filteredKeys.length,
                }}
                loading={loading}
                onChange={handleTableChange}
                flexFloor={260}
            />

            {/* Generate new server-minted DEK modal */}
            <Modal
                title={t('cryptoKey.modal.create')}
                open={createOpen}
                confirmLoading={createSubmitting}
                onOk={() => createForm.submit()}
                onCancel={() => {
                    setCreateOpen(false);
                    createForm.resetFields();
                }}
                okText={t('common.create')}
                cancelText={t('common.cancel')}
                destroyOnHidden
            >
                <Form<CreateKeyFormValues>
                    form={createForm}
                    layout="vertical"
                    onFinish={(vals) => void handleCreateSubmit(vals)}
                    initialValues={{ alg: DEFAULT_ALGORITHM, primary: false }}
                >
                    <Form.Item
                        name="alg"
                        label={t('cryptoKey.form.alg')}
                        rules={[{ required: true, message: t('cryptoKey.form.algRequired') }]}
                    >
                        <Select
                            options={SUPPORTED_ALGORITHMS.map((alg) => ({
                                label: alg,
                                value: alg,
                            }))}
                            onChange={handleAlgChangeInModal}
                        />
                    </Form.Item>

                    <Form.Item
                        name="kid"
                        label={t('cryptoKey.form.kid')}
                        extra={t('cryptoKey.form.kidHelp')}
                        rules={[
                            { max: 128, message: t('cryptoKey.form.kidMaxLength') },
                            {
                                validator(_, value: string | undefined) {
                                    const trimmed = value?.trim();
                                    if (!trimmed || KID_PATTERN.test(trimmed)) {
                                        return Promise.resolve();
                                    }
                                    return Promise.reject(
                                        new Error(t('cryptoKey.form.kidInvalid')),
                                    );
                                },
                            },
                        ]}
                    >
                        <Input
                            allowClear
                            maxLength={128}
                            placeholder={t('cryptoKey.form.kidPlaceholder')}
                        />
                    </Form.Item>

                    <Form.Item
                        name="primary"
                        label={t('cryptoKey.form.primary')}
                        valuePropName="checked"
                        extra={
                            existingPrimaryForSelectedAlg ? (
                                <Trans
                                    i18nKey="cryptoKey.form.primaryConflictHint"
                                    values={{
                                        alg: selectedAlg,
                                        kid: existingPrimaryForSelectedAlg.kid,
                                    }}
                                    components={{ code: <code /> }}
                                />
                            ) : (
                                t('cryptoKey.form.primaryHelp')
                            )
                        }
                    >
                        <Switch disabled={Boolean(existingPrimaryForSelectedAlg)} />
                    </Form.Item>
                </Form>
            </Modal>

            {/* Row state transition / deletion confirmation modal */}
            <Modal
                title={confirmModalTitle}
                open={confirmState !== null}
                confirmLoading={confirmSubmitting}
                onOk={() => void handleConfirmOk()}
                onCancel={() => setConfirmState(null)}
                okText={
                    confirmState?.type === 'delete'
                        ? t('common.delete')
                        : t('common.ok')
                }
                okButtonProps={{ danger: confirmState?.type === 'delete' }}
                cancelText={t('common.cancel')}
            >
                {confirmState && (
                    <Space direction="vertical" size={8} style={{ width: '100%' }}>
                        <Typography.Paragraph style={{ marginBottom: 0 }}>
                            <Trans
                                i18nKey={`cryptoKey.confirm.${confirmState.type}`}
                                values={{
                                    kid: confirmState.record.kid,
                                    alg: confirmState.record.alg,
                                }}
                                components={{ code: <code /> }}
                            />
                        </Typography.Paragraph>
                        {confirmState.type === 'delete' && (
                            <Alert
                                type="warning"
                                showIcon
                                message={t('cryptoKey.confirm.deleteWarning')}
                            />
                        )}
                    </Space>
                )}
            </Modal>

            {/* Explicit Master Key (KEK) re-wrap confirmation modal */}
            <Modal
                title={t('cryptoKey.modal.rewrap')}
                open={rewrapOpen}
                confirmLoading={rewrapSubmitting}
                onOk={() => void handleRewrapOk()}
                onCancel={() => setRewrapOpen(false)}
                okText={t('cryptoKey.action.rewrapConfirm')}
                cancelText={t('common.cancel')}
            >
                <Typography.Paragraph style={{ marginBottom: 0 }}>
                    {t('cryptoKey.confirm.rewrap')}
                </Typography.Paragraph>
            </Modal>
        </Space>
    );
};

export default CryptoKeys;
