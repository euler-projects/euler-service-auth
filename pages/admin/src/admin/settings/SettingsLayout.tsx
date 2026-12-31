import type { ReactElement, ReactNode } from 'react';

import { cn } from '@euler-ui/core/utils';
import {
    Field,
    FieldContent,
    FieldDescription,
    FieldError,
    FieldGroup,
    FieldLabel,
    FieldSeparator,
    FieldTitle,
} from '@euler-ui/nova/field';

export interface SettingsPageProps {
    title: ReactNode;
    description?: ReactNode;
    actions?: ReactNode;
    children: ReactNode;
    className?: string;
}

/**
 * Flat, borderless grouped settings page shell (pure shadcn / @euler-ui/nova).
 * Kept local to this app while polishing before graduating into @euler-ui/console-kit.
 */
export function SettingsPage({
    title,
    description,
    actions,
    children,
    className,
}: SettingsPageProps): ReactElement {
    return (
        <div className={cn('flex w-full max-w-3xl flex-col gap-8 py-2', className)}>
            <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-6">
                <div className="flex flex-col gap-1">
                    <h1 className="text-xl font-semibold tracking-tight text-foreground">
                        {title}
                    </h1>
                    {description && (
                        <p className="text-sm text-muted-foreground">{description}</p>
                    )}
                </div>
                {actions && (
                    <div className="flex shrink-0 items-center gap-2">{actions}</div>
                )}
            </header>

            <div className="flex flex-col gap-10 [&>*+*]:border-t [&>*+*]:border-border [&>*+*]:pt-10">
                {children}
            </div>
        </div>
    );
}

export interface SettingsSectionProps {
    id?: string;
    title: ReactNode;
    description?: ReactNode;
    action?: ReactNode;
    footer?: ReactNode;
    children?: ReactNode;
    className?: string;
}

/**
 * One logical group of settings rendered cleanly on the page surface
 * without an outer card border, with header action vertically centered
 * across the title and description block.
 */
export function SettingsSection({
    id,
    title,
    description,
    action,
    footer,
    children,
    className,
}: SettingsSectionProps): ReactElement {
    return (
        <section id={id} className={cn('flex flex-col gap-5', className)}>
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <h2 className="text-base font-medium text-foreground">{title}</h2>
                    {description && (
                        <p className="text-xs leading-relaxed text-muted-foreground">
                            {description}
                        </p>
                    )}
                </div>
                {action && (
                    <div className="flex shrink-0 items-center gap-2">{action}</div>
                )}
            </div>

            {children && <FieldGroup>{children}</FieldGroup>}

            {footer && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
                    {footer}
                </div>
            )}
        </section>
    );
}

export interface SettingsRowProps {
    label: ReactNode;
    description?: ReactNode;
    htmlFor?: string;
    disabled?: boolean;
    invalid?: boolean;
    error?: ReactNode;
    children: ReactNode;
    className?: string;
}

/**
 * Responsive horizontal setting row: label + description on the left,
 * interactive control on the right (stacks vertically on narrow screens).
 */
export function SettingsRow({
    label,
    description,
    htmlFor,
    disabled,
    invalid,
    error,
    children,
    className,
}: SettingsRowProps): ReactElement {
    return (
        <Field
            orientation="responsive"
            data-disabled={disabled || undefined}
            data-invalid={invalid || undefined}
            className={cn('sm:gap-x-6!', className)}
        >
            <FieldContent className="min-w-0">
                {htmlFor ? (
                    <FieldLabel htmlFor={htmlFor}>{label}</FieldLabel>
                ) : (
                    <FieldTitle>{label}</FieldTitle>
                )}
                {description && (
                    <FieldDescription className="min-w-0 text-xs!">
                        {description}
                    </FieldDescription>
                )}
                {error && <FieldError>{error}</FieldError>}
            </FieldContent>
            <div className="flex shrink-0 items-center sm:justify-end">
                {children}
            </div>
        </Field>
    );
}

export function SettingsDivider(): ReactElement {
    return <FieldSeparator />;
}
