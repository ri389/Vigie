'use client';

import { MONITOR_LIMITS } from '@vigie/core';
import Link from 'next/link';
import { useActionState } from 'react';
import type { MonitorFormState } from './actions';

interface Props {
  action: (state: MonitorFormState, formData: FormData) => Promise<MonitorFormState>;
  initial: MonitorFormState;
  statusPages: { id: string; title: string; slug: string }[];
  submitLabel: string;
  cancelHref: string;
}

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {error ? (
        <span className="text-down mt-1 block text-sm">{error}</span>
      ) : (
        hint && <span className="text-muted mt-1 block text-sm">{hint}</span>
      )}
    </label>
  );
}

export function MonitorForm({ action, initial, statusPages, submitLabel, cancelHref }: Props) {
  const [state, formAction, pending] = useActionState(action, initial);
  const { values, errors } = state;
  const invalid = (key: keyof typeof errors) => (errors[key] ? true : undefined);

  return (
    // Remount on every new state: after an action React resets the form, and
    // <select> elements would otherwise return to their first rendered value.
    <form key={JSON.stringify(state)} action={formAction} className="mt-8 max-w-2xl space-y-6">
      {errors.form && (
        <p role="alert" className="text-down font-medium">
          {errors.form}
        </p>
      )}
      <Field label="Nom" error={errors.name}>
        <input
          name="name"
          required
          maxLength={MONITOR_LIMITS.nameMaxLength}
          defaultValue={values.name}
          aria-invalid={invalid('name')}
          className="field mt-1.5"
        />
      </Field>

      <div className="grid gap-6 sm:grid-cols-[1fr_8rem]">
        <Field label="URL" error={errors.url}>
          <input
            name="url"
            type="url"
            required
            placeholder="https://example.com/health"
            defaultValue={values.url}
            aria-invalid={invalid('url')}
            className="field mt-1.5"
          />
        </Field>
        <Field label="Méthode" error={errors.method}>
          <select name="method" defaultValue={values.method} className="field mt-1.5">
            <option>GET</option>
            <option>HEAD</option>
            <option>POST</option>
          </select>
        </Field>
      </div>

      <div className="grid gap-6 sm:grid-cols-3">
        <Field label="Vérifier toutes les" hint="De 30 s à 10 min" error={errors.intervalSeconds}>
          <select
            name="intervalSeconds"
            defaultValue={values.intervalSeconds}
            aria-invalid={invalid('intervalSeconds')}
            className="field mt-1.5"
          >
            <option value="30">30 secondes</option>
            <option value="60">1 minute</option>
            <option value="120">2 minutes</option>
            <option value="300">5 minutes</option>
            <option value="600">10 minutes</option>
          </select>
        </Field>
        <Field
          label="Délai maximal (secondes)"
          hint="Inférieur à l’intervalle"
          error={errors.timeoutSeconds}
        >
          <input
            name="timeoutSeconds"
            type="number"
            min={1}
            max={60}
            step="any"
            required
            defaultValue={values.timeoutSeconds}
            aria-invalid={invalid('timeoutSeconds')}
            className="field mt-1.5"
          />
        </Field>
        <Field label="Statut HTTP attendu" error={errors.expectedStatus}>
          <input
            name="expectedStatus"
            type="number"
            min={100}
            max={599}
            required
            defaultValue={values.expectedStatus}
            aria-invalid={invalid('expectedStatus')}
            className="field mt-1.5"
          />
        </Field>
      </div>

      <div className="grid gap-6 sm:grid-cols-[1fr_12rem]">
        <Field
          label="Mot-clé attendu (facultatif)"
          hint="La vérification échoue si la réponse ne le contient pas."
          error={errors.keyword}
        >
          <input
            name="keyword"
            maxLength={MONITOR_LIMITS.keywordMaxLength}
            defaultValue={values.keyword}
            aria-invalid={invalid('keyword')}
            className="field mt-1.5"
          />
        </Field>
        <Field label="Alerter après" hint="Échecs consécutifs" error={errors.failureThreshold}>
          <input
            name="failureThreshold"
            type="number"
            min={1}
            max={10}
            required
            defaultValue={values.failureThreshold}
            aria-invalid={invalid('failureThreshold')}
            className="field mt-1.5"
          />
        </Field>
      </div>

      {statusPages.length > 0 && (
        <fieldset>
          <legend className="text-sm font-medium">Afficher sur les pages de statut</legend>
          <div className="mt-2 space-y-2">
            {statusPages.map((page) => (
              <label key={page.id} className="flex items-center gap-3">
                <input
                  type="checkbox"
                  name="statusPageIds"
                  value={page.id}
                  defaultChecked={values.statusPageIds.includes(page.id)}
                  className="size-4 accent-current"
                />
                <span>
                  {page.title} <span className="text-muted">/status/{page.slug}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div className="flex gap-3 pt-2">
        <button type="submit" disabled={pending} className="btn-primary">
          {pending ? 'Enregistrement…' : submitLabel}
        </button>
        <Link href={cancelHref} className="btn-secondary">
          Annuler
        </Link>
      </div>
    </form>
  );
}
