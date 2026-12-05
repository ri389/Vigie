'use client';

import { useActionState } from 'react';
import { addChannel, type ChannelFormState } from './actions';

const initialState: ChannelFormState = {
  values: { type: 'EMAIL', name: '', target: '' },
  error: null,
  saved: false,
};

export function ChannelForm() {
  const [state, action, pending] = useActionState(addChannel, initialState);
  return (
    // React resets a form after its action runs, and a <select> then returns to the
    // value it was first rendered with. Remounting on every new state makes the
    // defaults always match the latest submission.
    <form
      key={JSON.stringify(state)}
      action={action}
      className="mt-4 grid max-w-3xl gap-4 sm:grid-cols-[9rem_1fr_1fr_auto] sm:items-end"
    >
      <label className="block">
        <span className="text-sm font-medium">Type</span>
        <select name="type" defaultValue={state.values.type} className="field mt-1.5">
          <option value="EMAIL">Email</option>
          <option value="TELEGRAM">Telegram</option>
        </select>
      </label>
      <label className="block">
        <span className="text-sm font-medium">Name</span>
        <input
          name="name"
          required
          maxLength={100}
          placeholder="On-call phone"
          defaultValue={state.values.name}

          className="field mt-1.5"
        />
      </label>
      <label className="block">
        <span className="text-sm font-medium">Email address or Telegram chat id</span>
        <input
          name="target"
          required
          defaultValue={state.values.target}

          aria-invalid={state.error ? true : undefined}
          className="field mt-1.5"
        />
      </label>
      <button type="submit" disabled={pending} className="btn-primary">
        {pending ? 'Adding…' : 'Add channel'}
      </button>
      {state.error && (
        <p role="alert" className="text-down text-sm font-medium sm:col-span-4">
          {state.error}
        </p>
      )}
      {state.saved && (
        <p role="status" className="text-up text-sm font-medium sm:col-span-4">
          Channel added.
        </p>
      )}
    </form>
  );
}
