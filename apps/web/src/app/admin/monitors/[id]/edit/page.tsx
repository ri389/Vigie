import { notFound } from 'next/navigation';
import { getDb } from '@/server/db';
import { listStatusPages } from '@/server/admin-queries';
import { saveMonitor } from '../../actions';
import { MonitorForm } from '../../monitor-form';

export const metadata = { title: 'Modifier le moniteur' };

export default async function EditMonitorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [monitor, statusPages] = await Promise.all([
    getDb().monitor.findUnique({
      where: { id },
      include: { statusPages: { select: { statusPageId: true } } },
    }),
    listStatusPages(),
  ]);
  if (!monitor) notFound();

  return (
    <>
      <h1 className="font-expanded text-3xl font-semibold tracking-[-0.03em]">
        Modifier {monitor.name}
      </h1>
      <MonitorForm
        action={saveMonitor.bind(null, monitor.id)}
        statusPages={statusPages}
        submitLabel="Enregistrer les modifications"
        cancelHref={`/admin/monitors/${monitor.id}`}
        initial={{
          errors: {},
          values: {
            name: monitor.name,
            url: monitor.url,
            method: monitor.method,
            intervalSeconds: String(monitor.intervalSeconds),
            timeoutSeconds: String(monitor.timeoutMs / 1000),
            expectedStatus: String(monitor.expectedStatus),
            keyword: monitor.keyword ?? '',
            failureThreshold: String(monitor.failureThreshold),
            statusPageIds: monitor.statusPages.map((link) => link.statusPageId),
          },
        }}
      />
    </>
  );
}
