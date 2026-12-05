import { formatDateTime } from '@/lib/format';
import { listChannels } from '@/server/admin-queries';
import { removeChannel, setChannelEnabled } from './actions';
import { ChannelForm } from './channel-form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Alert channels' };

export default async function ChannelsPage() {
  const { channels, failures } = await listChannels();

  return (
    <>
      <h1 className="font-expanded text-3xl font-semibold tracking-[-0.03em]">Alert channels</h1>
      <p className="text-muted mt-2 max-w-[65ch]">
        Every enabled channel is notified when an incident opens and when it is resolved. Email and
        Telegram delivery are configured on the server.
      </p>

      {channels.length === 0 ? (
        <p className="text-muted border-rule mt-8 border-t py-6">
          No channels yet: incidents are recorded, but nobody is alerted.
        </p>
      ) : (
        <ul className="border-rule mt-8 border-b">
          {channels.map((channel) => (
            <li
              key={channel.id}
              className="border-rule flex flex-wrap items-center gap-x-6 gap-y-2 border-t py-4"
            >
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {channel.name}{' '}
                  {!channel.enabled && <span className="text-muted font-normal">(disabled)</span>}
                </p>
                <p className="text-muted text-sm break-all">
                  {channel.type === 'EMAIL' ? 'Email' : 'Telegram'}: {channel.target}
                </p>
              </div>
              <form action={setChannelEnabled.bind(null, channel.id, !channel.enabled)}>
                <button type="submit" className="btn-secondary">
                  {channel.enabled ? 'Disable' : 'Enable'}
                </button>
              </form>
              <form action={removeChannel.bind(null, channel.id)}>
                <button type="submit" className="link text-down text-sm">
                  Remove
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}

      <section aria-labelledby="add-channel" className="mt-12">
        <h2 id="add-channel" className="text-lg font-semibold">
          Add a channel
        </h2>
        <ChannelForm />
      </section>

      {failures.length > 0 && (
        <section aria-labelledby="failures" className="mt-12">
          <h2 id="failures" className="text-lg font-semibold">
            Undelivered alerts
          </h2>
          <ul className="mt-3 text-sm">
            {failures.map((failure) => (
              <li key={failure.id} className="border-rule border-t py-2.5">
                <p className="font-medium">
                  {failure.incident.monitor.name},{' '}
                  {failure.event === 'OPENED' ? 'outage' : 'recovery'} alert to{' '}
                  {failure.channel.name}
                </p>
                <p className="text-muted">
                  {formatDateTime(failure.createdAt)}. {failure.lastError ?? 'Unknown error'} (
                  {failure.attempts} attempt{failure.attempts > 1 ? 's' : ''})
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
