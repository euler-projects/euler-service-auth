import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
    AlertTriangle,
    Check,
    ChevronRight,
    Copy,
    Info,
    ShieldAlert,
} from 'lucide-react';

import { cn } from '@euler-ui/core/utils';
import { Alert, AlertDescription, AlertTitle } from '@euler-ui/nova/alert';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogMedia,
    AlertDialogTitle,
} from '@euler-ui/nova/alert-dialog';
import { Badge } from '@euler-ui/nova/badge';
import { Button } from '@euler-ui/nova/button';
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from '@euler-ui/nova/collapsible';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@euler-ui/nova/dialog';
import { FieldGroup } from '@euler-ui/nova/field';
import {
    Select,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@euler-ui/nova/select';
import { Skeleton } from '@euler-ui/nova/skeleton';
import { Spinner } from '@euler-ui/nova/spinner';
import { Switch } from '@euler-ui/nova/switch';
import { toast } from '@euler-ui/nova/toast';

import { ApiError, apiPatch, apiPost, apiPut, extractApiError } from '../_shared/api';
import { SettingsDivider, SettingsRow, SettingsSection } from './SettingsLayout';

const CRYPTO_BASE_API = '/admin/api/crypto';
const ENCRYPTION_POLICY_API = `${CRYPTO_BASE_API}/encryption-policy`;
const ENCRYPTION_ALGORITHMS_API = `${CRYPTO_BASE_API}/encryption-algorithms`;
const ENCRYPTION_KEYS_API = `${CRYPTO_BASE_API}/encryption-keys`;
const JWKS_API = '/admin/api/jwks';

const DEFAULT_ALGORITHM = 'A256GCM';
const CONFIRM_COUNTDOWN_SECONDS = 5;

const FALLBACK_ALGORITHMS = [
    'A128GCM',
    'A192GCM',
    'A256GCM',
    'A128CBC-HS256',
    'A192CBC-HS384',
    'A256CBC-HS512',
] as const;

interface DataEncryptionPolicyDto {
    enabled: boolean;
    alg: string | null;
    kid: string | null;
}

interface JwkMetadataDto {
    kid: string;
    kty?: string | null;
    alg?: string | null;
    use?: string | null;
    iat?: string | number | null;
    hasPrivate?: boolean | null;
    status?: string | null;
    fingerprint?: string | null;
}

type ConfirmState =
    | { type: 'enable' }
    | { type: 'disable' }
    | { type: 'switchAlg'; fromAlg: string; targetAlg: string };

type CopyField = 'kid' | 'fingerprint' | 'summary-kid' | 'summary-fingerprint';

function formatDateTime(value: string | number | null | undefined, language: string): string | null {
    if (value == null || value === '') return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return new Intl.DateTimeFormat(language || 'en', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    }).format(date);
}

const FINGERPRINT_TAIL_LENGTH = 6;

const SHA256_PREFIX = 'SHA256: ';

function stripSha256Prefix(raw: string): string {
    return raw.replace(/^SHA256:\s*/i, '');
}

function splitFingerprintBody(
    raw: string,
): { head: string; tail: string } | null {
    const body = stripSha256Prefix(raw);
    if (body.length <= FINGERPRINT_TAIL_LENGTH + 4) {
        return null;
    }
    return {
        head: body.slice(0, body.length - FINGERPRINT_TAIL_LENGTH),
        tail: body.slice(body.length - FINGERPRINT_TAIL_LENGTH),
    };
}

function resolveDefaultAlg(
    currentPolicy: DataEncryptionPolicyDto,
    availableAlgs: string[],
): string {
    if (currentPolicy.alg) {
        return currentPolicy.alg;
    }
    return availableAlgs.includes(DEFAULT_ALGORITHM)
        ? DEFAULT_ALGORITHM
        : availableAlgs[0] ?? DEFAULT_ALGORITHM;
}

export function DataEncryptionSection(): ReactElement {
    const { t, i18n } = useTranslation();

    const [policy, setPolicy] = useState<DataEncryptionPolicyDto>({
        enabled: false,
        alg: null,
        kid: null,
    });
    const [algorithms, setAlgorithms] = useState<string[]>([...FALLBACK_ALGORITHMS]);
    const [advancedOpen, setAdvancedOpen] = useState(false);

    const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
    const [countdown, setCountdown] = useState(0);
    const [confirming, setConfirming] = useState(false);

    const [keyInfoOpen, setKeyInfoOpen] = useState(false);
    const [keyInfo, setKeyInfo] = useState<JwkMetadataDto | null>(null);
    const [keyInfoLoading, setKeyInfoLoading] = useState(false);
    const [keyInfoError, setKeyInfoError] = useState<string | null>(null);
    const [copiedField, setCopiedField] = useState<CopyField | null>(null);
    const copyTimerRef = useRef<number | null>(null);

    const [initialized, setInitialized] = useState(false);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [endpointUnavailable, setEndpointUnavailable] = useState(false);
    const [readOnly, setReadOnly] = useState(false);

    const loadAll = useCallback(async () => {
        setLoading(true);
        setLoadError(null);
        try {
            const policyRes = await fetch(ENCRYPTION_POLICY_API, {
                headers: { Accept: 'application/json' },
            });
            if (policyRes.status === 404) {
                setEndpointUnavailable(true);
                setInitialized(true);
                return;
            }
            if (!policyRes.ok) {
                throw new ApiError(
                    policyRes.status,
                    (await policyRes.text()) || `HTTP ${policyRes.status}`,
                );
            }
            const loadedPolicy = (await policyRes.json()) as DataEncryptionPolicyDto;

            const [algsRes, keyRes] = await Promise.all([
                fetch(ENCRYPTION_ALGORITHMS_API, {
                    headers: { Accept: 'application/json' },
                }),
                loadedPolicy.enabled && loadedPolicy.kid
                    ? fetch(
                          `${ENCRYPTION_KEYS_API}/${encodeURIComponent(loadedPolicy.kid)}`,
                          { headers: { Accept: 'application/json' } },
                      ).catch(() => null)
                    : Promise.resolve(null),
            ]);
            let loadedAlgs: string[] = [...FALLBACK_ALGORITHMS];
            if (algsRes.ok) {
                const parsed = (await algsRes.json()) as string[];
                if (Array.isArray(parsed) && parsed.length > 0) {
                    loadedAlgs = parsed;
                }
            }
            if (
                loadedPolicy.alg &&
                !loadedAlgs.some((a) => a.toUpperCase() === loadedPolicy.alg!.toUpperCase())
            ) {
                loadedAlgs = [loadedPolicy.alg, ...loadedAlgs];
            }

            let loadedKeyInfo: JwkMetadataDto | null = null;
            if (keyRes && keyRes.ok) {
                const parsed = (await keyRes.json()) as JwkMetadataDto;
                if (parsed?.kid) {
                    loadedKeyInfo = parsed;
                }
            }

            setEndpointUnavailable(false);
            setPolicy(loadedPolicy);
            setAlgorithms(loadedAlgs);
            setKeyInfo(loadedKeyInfo);
            setInitialized(true);
        } catch (err) {
            const description = extractApiError(err);
            setLoadError(description);
            toast.add({
                type: 'error',
                title: t('dataEncryption.toast.loadFailed'),
                description,
            });
        } finally {
            setLoading(false);
        }
    }, [t]);

    useEffect(() => {
        void loadAll();
    }, [loadAll]);

    useEffect(() => {
        return () => {
            if (copyTimerRef.current != null) {
                window.clearTimeout(copyTimerRef.current);
            }
        };
    }, []);

    useEffect(() => {
        if (!confirmState) {
            setCountdown(0);
            return undefined;
        }
        setCountdown(CONFIRM_COUNTDOWN_SECONDS);
        const timer = window.setInterval(() => {
            setCountdown((prev) => {
                if (prev <= 1) {
                    window.clearInterval(timer);
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);
        return () => window.clearInterval(timer);
    }, [confirmState]);

    const loadKeyInfo = useCallback(async (kid: string) => {
        setKeyInfoLoading(true);
        setKeyInfoError(null);
        try {
            const res = await fetch(
                `${ENCRYPTION_KEYS_API}/${encodeURIComponent(kid)}`,
                { headers: { Accept: 'application/json' } },
            );
            if (!res.ok) {
                throw new ApiError(
                    res.status,
                    (await res.text()) || `HTTP ${res.status}`,
                );
            }
            const loaded = (await res.json()) as JwkMetadataDto;
            setKeyInfo(loaded);
        } catch (err) {
            setKeyInfoError(extractApiError(err));
        } finally {
            setKeyInfoLoading(false);
        }
    }, []);

    const handleOpenKeyInfo = () => {
        if (!policy.kid) return;
        setKeyInfoOpen(true);
        void loadKeyInfo(policy.kid);
    };

    const handleCopy = async (field: CopyField, value: string) => {
        try {
            await navigator.clipboard.writeText(value);
            setCopiedField(field);
            if (copyTimerRef.current != null) {
                window.clearTimeout(copyTimerRef.current);
            }
            copyTimerRef.current = window.setTimeout(() => {
                setCopiedField(null);
            }, 1500);
        } catch {
            toast.add({
                type: 'error',
                title: t('dataEncryption.keyInfo.copyFailed'),
            });
        }
    };

    /**
     * Always creates a brand-new symmetric key via the JWK endpoint and binds it to the
     * data-encryption policy. Never auto-selects pre-existing keys from the
     * keystore because they may belong to other consumers or purposes.
     */
    const createFreshKeyAndEnable = useCallback(
        async (targetAlg: string): Promise<boolean> => {
            let created: JwkMetadataDto | null;
            try {
                created = await apiPost<JwkMetadataDto>(JWKS_API, {
                    alg: targetAlg,
                });
            } catch (err) {
                if (err instanceof ApiError && err.status === 404) {
                    toast.add({
                        type: 'error',
                        title: t('dataEncryption.toast.autoCreateKeyUnavailableTitle'),
                        description: t(
                            'dataEncryption.toast.autoCreateKeyUnavailableDescription',
                        ),
                    });
                    return false;
                }
                throw err;
            }
            if (!created?.kid) {
                throw new Error(t('dataEncryption.toast.autoCreateKeyFailed'));
            }

            const resolvedAlg = created.alg || targetAlg;
            const payload: DataEncryptionPolicyDto = {
                enabled: true,
                alg: resolvedAlg,
                kid: created.kid,
            };
            const updated = await apiPut<DataEncryptionPolicyDto>(
                ENCRYPTION_POLICY_API,
                payload,
            );
            const effectivePolicy: DataEncryptionPolicyDto = updated ?? payload;
            setReadOnly(false);
            setPolicy(effectivePolicy);
            setKeyInfo(created);
            return true;
        },
        [t],
    );

    const controlsDisabled =
        !initialized ||
        endpointUnavailable ||
        readOnly ||
        loading ||
        confirming;

    const currentAlg = resolveDefaultAlg(policy, algorithms);

    const handleToggleRequest = (nextChecked: boolean) => {
        if (controlsDisabled) return;
        setConfirmState(nextChecked ? { type: 'enable' } : { type: 'disable' });
    };

    const handleAlgSelect = (nextAlg: string | null) => {
        if (controlsDisabled || !nextAlg) return;
        if (nextAlg.toUpperCase() === currentAlg.toUpperCase()) return;
        setConfirmState({ type: 'switchAlg', fromAlg: currentAlg, targetAlg: nextAlg });
    };

    const handleConfirmAction = async () => {
        if (!confirmState || countdown > 0 || confirming) return;
        setConfirming(true);
        try {
            if (confirmState.type === 'disable') {
                const updated = await apiPatch<DataEncryptionPolicyDto>(
                    ENCRYPTION_POLICY_API,
                    { enabled: false },
                );
                const effectivePolicy: DataEncryptionPolicyDto = updated ?? {
                    enabled: false,
                    alg: policy.alg,
                    kid: policy.kid,
                };
                setReadOnly(false);
                setPolicy(effectivePolicy);
                setAdvancedOpen(false);
                setConfirmState(null);
                toast.add({
                    type: 'success',
                    title: t('dataEncryption.toast.savedDisabled'),
                });
                return;
            }

            if (confirmState.type === 'switchAlg') {
                // Switching algorithm always creates a dedicated new key for the target algorithm.
                const succeeded = await createFreshKeyAndEnable(confirmState.targetAlg);
                setConfirmState(null);
                if (succeeded) {
                    toast.add({
                        type: 'success',
                        title: t('dataEncryption.toast.savedEnabled'),
                    });
                }
                return;
            }

            // Re-enabling: reuse the previously stored kid if present in policy;
            // otherwise always create a brand-new key (never pick an unrelated key).
            if (policy.kid) {
                const updated = await apiPatch<DataEncryptionPolicyDto>(
                    ENCRYPTION_POLICY_API,
                    { enabled: true },
                );
                const effectivePolicy: DataEncryptionPolicyDto = updated ?? {
                    enabled: true,
                    alg: policy.alg,
                    kid: policy.kid,
                };
                setReadOnly(false);
                setPolicy(effectivePolicy);
                setConfirmState(null);
                if (effectivePolicy.kid && keyInfo?.kid !== effectivePolicy.kid) {
                    void loadKeyInfo(effectivePolicy.kid);
                }
                toast.add({
                    type: 'success',
                    title: t('dataEncryption.toast.enabledSuccess'),
                });
                return;
            }

            const succeeded = await createFreshKeyAndEnable(currentAlg);
            setConfirmState(null);
            if (succeeded) {
                toast.add({
                    type: 'success',
                    title: t('dataEncryption.toast.enabledSuccess'),
                });
            }
        } catch (err) {
            if (err instanceof ApiError && err.status === 405) {
                setReadOnly(true);
            }
            setConfirmState(null);
            toast.add({
                type: 'error',
                title: t('dataEncryption.toast.saveFailed'),
                description: extractApiError(err),
            });
        } finally {
            setConfirming(false);
        }
    };

    const algItems = useMemo(
        () => algorithms.map((alg) => ({ value: alg, label: alg })),
        [algorithms],
    );

    const headerToggle = !initialized && loading ? (
        <Skeleton className="h-6 w-11 rounded-full" />
    ) : !initialized && loadError ? (
        <span className="text-xs font-medium text-destructive">
            {t('dataEncryption.status.loadError')}
        </span>
    ) : endpointUnavailable ? (
        <span className="text-xs text-muted-foreground">
            {t('dataEncryption.status.unavailable')}
        </span>
    ) : (
        <Switch
            id="data-encryption-enabled"
            size="lg"
            checked={policy.enabled}
            disabled={controlsDisabled}
            aria-label={t('dataEncryption.form.enabled')}
            onCheckedChange={handleToggleRequest}
        />
    );

    const hasSectionBody =
        (!initialized && loading) ||
        (!initialized && Boolean(loadError)) ||
        endpointUnavailable ||
        (readOnly && !endpointUnavailable) ||
        policy.enabled;

    let confirmTitle = '';
    let confirmDescription = '';
    let confirmCancelLabel = t('common.cancel');
    let confirmButtonLabel = '';
    if (confirmState?.type === 'enable') {
        confirmTitle = t('dataEncryption.confirm.enableTitle');
        confirmDescription = !policy.kid
            ? t('dataEncryption.confirm.enableDescriptionAutoKey')
            : t('dataEncryption.confirm.enableDescription');
        confirmButtonLabel =
            countdown > 0
                ? t('dataEncryption.confirm.enableButtonCountdown', { seconds: countdown })
                : t('dataEncryption.confirm.enableButton');
    } else if (confirmState?.type === 'disable') {
        confirmTitle = t('dataEncryption.confirm.disableTitle');
        confirmDescription = t('dataEncryption.confirm.disableDescription');
        confirmButtonLabel =
            countdown > 0
                ? t('dataEncryption.confirm.disableButtonCountdown', { seconds: countdown })
                : t('dataEncryption.confirm.disableButton');
    } else if (confirmState?.type === 'switchAlg') {
        confirmTitle = t('dataEncryption.confirm.switchAlgTitle');
        confirmDescription = t('dataEncryption.confirm.switchAlgDescription', {
            alg: confirmState.targetAlg,
        });
        confirmCancelLabel = t('dataEncryption.confirm.switchAlgCancelButton', {
            alg: confirmState.fromAlg,
        });
        confirmButtonLabel =
            countdown > 0
                ? t('dataEncryption.confirm.switchAlgButtonCountdown', {
                      alg: confirmState.targetAlg,
                      seconds: countdown,
                  })
                : t('dataEncryption.confirm.switchAlgButton', {
                      alg: confirmState.targetAlg,
                  });
    }

    const activeFingerprintBody =
        keyInfo?.kid === policy.kid && keyInfo.fingerprint
            ? stripSha256Prefix(keyInfo.fingerprint)
            : null;
    const activeFingerprintParts = activeFingerprintBody
        ? splitFingerprintBody(activeFingerprintBody)
        : null;
    const dialogFingerprintValue = keyInfo?.fingerprint
        ? stripSha256Prefix(keyInfo.fingerprint)
        : null;

    const resolvedKeyStatus = keyInfo?.status?.toUpperCase();
    const keyStatusLabel = resolvedKeyStatus
        ? t(`dataEncryption.keyInfo.statusValues.${resolvedKeyStatus}`, {
              defaultValue: resolvedKeyStatus,
          })
        : '—';
    const keyStatusVariant: 'default' | 'secondary' | 'outline' =
        resolvedKeyStatus === 'ACTIVE'
            ? 'default'
            : resolvedKeyStatus === 'DEPRECATED' || resolvedKeyStatus === 'PENDING'
                ? 'secondary'
                : 'outline';
    const keyCreatedAt = formatDateTime(keyInfo?.iat, i18n.language);

    return (
        <>
            <SettingsSection
                id="data-encryption"
                title={t('dataEncryption.section.title')}
                description={t('dataEncryption.section.description')}
                action={headerToggle}
            >
                {!hasSectionBody ? null : !initialized && loading ? (
                    <div className="flex flex-col gap-3 py-1">
                        <Skeleton className="h-4 w-24" />
                    </div>
                ) : !initialized && loadError ? (
                    <Alert
                        variant="destructive"
                        className="border-0! bg-destructive/10! px-3.5 py-3"
                    >
                        <ShieldAlert />
                        <AlertTitle>{t('dataEncryption.toast.loadFailed')}</AlertTitle>
                        <AlertDescription className="flex flex-col items-start gap-2.5">
                            <span>{loadError}</span>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => void loadAll()}
                            >
                                {t('settings.retry')}
                            </Button>
                        </AlertDescription>
                    </Alert>
                ) : (
                    <>
                        {endpointUnavailable && (
                            <Alert className="border-0! bg-muted/60! px-3.5 py-3">
                                <Info />
                                <AlertTitle>{t('dataEncryption.unavailable.title')}</AlertTitle>
                                <AlertDescription>
                                    {t('dataEncryption.unavailable.description')}
                                </AlertDescription>
                            </Alert>
                        )}

                        {readOnly && !endpointUnavailable && (
                            <Alert
                                variant="destructive"
                                className="border-0! bg-destructive/10! px-3.5 py-3"
                            >
                                <ShieldAlert />
                                <AlertTitle>{t('dataEncryption.readOnly.title')}</AlertTitle>
                                <AlertDescription>
                                    {t('dataEncryption.readOnly.description')}
                                </AlertDescription>
                            </Alert>
                        )}

                        {policy.enabled && (
                            <Collapsible
                                open={advancedOpen}
                                onOpenChange={setAdvancedOpen}
                                className="flex flex-col"
                            >
                                <CollapsibleTrigger
                                    type="button"
                                    className="flex w-fit cursor-pointer items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:outline-none"
                                >
                                    <ChevronRight
                                        className={cn(
                                            'size-3.5 transition-transform duration-150',
                                            advancedOpen && 'rotate-90',
                                        )}
                                    />
                                    <span>{t('dataEncryption.form.advanced')}</span>
                                </CollapsibleTrigger>

                                <CollapsibleContent className="pt-5 pl-5">
                                    <FieldGroup>
                                        <SettingsRow
                                            htmlFor="data-encryption-alg"
                                            label={t('dataEncryption.form.alg')}
                                            description={t('dataEncryption.form.algHelp')}
                                            disabled={controlsDisabled}
                                        >
                                            <Select
                                                items={algItems}
                                                value={currentAlg}
                                                disabled={controlsDisabled}
                                                onValueChange={handleAlgSelect}
                                            >
                                                <SelectTrigger
                                                    id="data-encryption-alg"
                                                    className="w-full sm:w-64"
                                                >
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent
                                                    align="end"
                                                    alignItemWithTrigger={false}
                                                >
                                                    <SelectGroup>
                                                        {algorithms.map((alg) => (
                                                            <SelectItem key={alg} value={alg}>
                                                                <span className="font-mono">
                                                                    {alg}
                                                                </span>
                                                            </SelectItem>
                                                        ))}
                                                    </SelectGroup>
                                                </SelectContent>
                                            </Select>
                                        </SettingsRow>

                                        {policy.kid && (
                                            <>
                                                <SettingsDivider />

                                                <SettingsRow
                                                    label={t('dataEncryption.keyInfo.title')}
                                                    className="sm:items-center!"
                                                    description={
                                                        <span className="flex min-w-0 max-w-full flex-col gap-0.5 font-mono">
                                                            <span
                                                                className="group/kid flex w-fit max-w-full min-w-0 items-center"
                                                                title={policy.kid}
                                                            >
                                                                <span className="shrink-0 whitespace-pre text-muted-foreground select-none">
                                                                    {'Key ID: '}
                                                                </span>
                                                                <span className="min-w-0 truncate text-foreground/85">
                                                                    {policy.kid}
                                                                </span>
                                                                <button
                                                                    type="button"
                                                                    aria-label={t('common.copy')}
                                                                    title={
                                                                        copiedField === 'summary-kid'
                                                                            ? t('common.copied')
                                                                            : t('common.copy')
                                                                    }
                                                                    onClick={() =>
                                                                        void handleCopy(
                                                                            'summary-kid',
                                                                            policy.kid!,
                                                                        )
                                                                    }
                                                                    className={cn(
                                                                        'ml-1.5 inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground transition-opacity hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none [&_svg]:size-3',
                                                                        copiedField === 'summary-kid'
                                                                            ? 'opacity-100 text-foreground'
                                                                            : 'opacity-0 group-hover/kid:opacity-100',
                                                                    )}
                                                                >
                                                                    {copiedField === 'summary-kid' ? (
                                                                        <Check />
                                                                    ) : (
                                                                        <Copy />
                                                                    )}
                                                                </button>
                                                            </span>
                                                            {activeFingerprintBody && (
                                                                <span
                                                                    className="group/fp flex w-fit max-w-full min-w-0 items-center"
                                                                    title={activeFingerprintBody}
                                                                >
                                                                    <span className="shrink-0 whitespace-pre text-muted-foreground select-none">
                                                                        {SHA256_PREFIX}
                                                                    </span>
                                                                    <span className="inline-flex min-w-0 items-baseline text-muted-foreground">
                                                                        {activeFingerprintParts ? (
                                                                            <>
                                                                                <span className="min-w-0 truncate">
                                                                                    {
                                                                                        activeFingerprintParts.head
                                                                                    }
                                                                                </span>
                                                                                <span className="shrink-0">
                                                                                    {
                                                                                        activeFingerprintParts.tail
                                                                                    }
                                                                                </span>
                                                                            </>
                                                                        ) : (
                                                                            <span className="min-w-0 truncate">
                                                                                {
                                                                                    activeFingerprintBody
                                                                                }
                                                                            </span>
                                                                        )}
                                                                    </span>
                                                                    <button
                                                                        type="button"
                                                                        aria-label={t(
                                                                            'common.copy',
                                                                        )}
                                                                        title={
                                                                            copiedField ===
                                                                            'summary-fingerprint'
                                                                                ? t(
                                                                                      'common.copied',
                                                                                  )
                                                                                : t('common.copy')
                                                                        }
                                                                        onClick={() =>
                                                                            void handleCopy(
                                                                                'summary-fingerprint',
                                                                                activeFingerprintBody,
                                                                            )
                                                                        }
                                                                        className={cn(
                                                                            'ml-1.5 inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground transition-opacity hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none [&_svg]:size-3',
                                                                            copiedField ===
                                                                                'summary-fingerprint'
                                                                                ? 'opacity-100 text-foreground'
                                                                                : 'opacity-0 group-hover/fp:opacity-100',
                                                                        )}
                                                                    >
                                                                        {copiedField ===
                                                                        'summary-fingerprint' ? (
                                                                            <Check />
                                                                        ) : (
                                                                            <Copy />
                                                                        )}
                                                                    </button>
                                                                </span>
                                                            )}
                                                        </span>
                                                    }
                                                >
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={handleOpenKeyInfo}
                                                    >
                                                        {t('common.detail')}
                                                    </Button>
                                                </SettingsRow>
                                            </>
                                        )}
                                    </FieldGroup>
                                </CollapsibleContent>
                            </Collapsible>
                        )}
                    </>
                )}
            </SettingsSection>

            {/* High-risk confirmation dialog with red 5-second countdown */}
            <AlertDialog
                open={confirmState !== null}
                onOpenChange={(next) => {
                    if (!next && !confirming) {
                        setConfirmState(null);
                    }
                }}
            >
                <AlertDialogContent
                    className={cn(confirmState?.type === 'switchAlg' && 'sm:max-w-lg!')}
                >
                    <AlertDialogHeader>
                        <AlertDialogMedia className="bg-destructive/10! text-destructive!">
                            <AlertTriangle />
                        </AlertDialogMedia>
                        <AlertDialogTitle>{confirmTitle}</AlertDialogTitle>
                        <AlertDialogDescription>{confirmDescription}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={confirming}>
                            {confirmCancelLabel}
                        </AlertDialogCancel>
                        <AlertDialogAction
                            type="button"
                            variant="destructive"
                            className="bg-destructive! text-white! hover:bg-destructive/90! tabular-nums"
                            disabled={countdown > 0 || confirming}
                            onClick={() => void handleConfirmAction()}
                        >
                            {confirming && <Spinner data-icon="inline-start" />}
                            {confirmButtonLabel}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Active encryption key metadata dialog */}
            <Dialog open={keyInfoOpen} onOpenChange={setKeyInfoOpen}>
                <DialogContent className="sm:max-w-md!">
                    <DialogHeader>
                        <DialogTitle>{t('dataEncryption.keyInfo.title')}</DialogTitle>
                        <DialogDescription>
                            {t('dataEncryption.keyInfo.description')}
                        </DialogDescription>
                    </DialogHeader>

                    {keyInfoLoading && !keyInfo ? (
                        <div className="flex flex-col gap-3 py-2">
                            <Skeleton className="h-4 w-full" />
                            <Skeleton className="h-4 w-3/4" />
                            <Skeleton className="h-4 w-5/6" />
                            <Skeleton className="h-8 w-full" />
                        </div>
                    ) : keyInfoError ? (
                        <Alert
                            variant="destructive"
                            className="border-0! bg-destructive/10! px-3.5 py-3"
                        >
                            <ShieldAlert />
                            <AlertTitle>{t('dataEncryption.keyInfo.loadFailed')}</AlertTitle>
                            <AlertDescription className="flex flex-col items-start gap-2.5">
                                <span>{keyInfoError}</span>
                                {policy.kid && (
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        onClick={() => void loadKeyInfo(policy.kid!)}
                                    >
                                        {t('settings.retry')}
                                    </Button>
                                )}
                            </AlertDescription>
                        </Alert>
                    ) : (
                        <dl className="flex flex-col divide-y divide-border text-sm">
                            <div className="flex items-start justify-between gap-4 py-2.5 first:pt-0">
                                <dt className="shrink-0 text-xs text-muted-foreground">
                                    {t('dataEncryption.keyInfo.kid')}
                                </dt>
                                <dd className="flex min-w-0 items-center gap-1.5 text-right">
                                    <span className="break-all font-mono text-xs text-foreground">
                                        {keyInfo?.kid ?? policy.kid ?? '—'}
                                    </span>
                                    {(keyInfo?.kid ?? policy.kid) && (
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon-xs"
                                            aria-label={t('common.copy')}
                                            onClick={() =>
                                                void handleCopy(
                                                    'kid',
                                                    (keyInfo?.kid ?? policy.kid)!,
                                                )
                                            }
                                        >
                                            {copiedField === 'kid' ? <Check /> : <Copy />}
                                        </Button>
                                    )}
                                </dd>
                            </div>

                            <div className="flex items-center justify-between gap-4 py-2.5">
                                <dt className="shrink-0 text-xs text-muted-foreground">
                                    {t('dataEncryption.keyInfo.alg')}
                                </dt>
                                <dd className="font-mono text-xs text-foreground">
                                    {keyInfo?.alg ?? policy.alg ?? '—'}
                                </dd>
                            </div>

                            <div className="flex items-center justify-between gap-4 py-2.5">
                                <dt className="shrink-0 text-xs text-muted-foreground">
                                    {t('dataEncryption.keyInfo.status')}
                                </dt>
                                <dd>
                                    <Badge variant={keyStatusVariant}>
                                        {keyStatusLabel}
                                    </Badge>
                                </dd>
                            </div>

                            <div className="flex items-center justify-between gap-4 py-2.5">
                                <dt className="shrink-0 text-xs text-muted-foreground">
                                    {t('dataEncryption.keyInfo.createdAt')}
                                </dt>
                                <dd className="text-xs text-foreground">
                                    {keyCreatedAt ?? '—'}
                                </dd>
                            </div>

                            <div className="flex flex-col gap-1.5 pt-2.5">
                                <div className="flex items-center justify-between gap-2">
                                    <dt className="text-xs text-muted-foreground">
                                        {t('dataEncryption.keyInfo.fingerprint')}
                                    </dt>
                                    {dialogFingerprintValue && (
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon-xs"
                                            aria-label={t('common.copy')}
                                            onClick={() =>
                                                void handleCopy(
                                                    'fingerprint',
                                                    dialogFingerprintValue,
                                                )
                                            }
                                        >
                                            {copiedField === 'fingerprint' ? (
                                                <Check />
                                            ) : (
                                                <Copy />
                                            )}
                                        </Button>
                                    )}
                                </div>
                                <dd className="rounded-md bg-muted/60 px-2.5 py-2 font-mono text-xs break-all text-foreground">
                                    {dialogFingerprintValue ?? '—'}
                                </dd>
                            </div>
                        </dl>
                    )}

                    <DialogFooter showCloseButton />
                </DialogContent>
            </Dialog>
        </>
    );
}
