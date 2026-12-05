import { DEFAULT_FAILURE_THRESHOLD } from '@vigie/core';
import { listStatusPages } from '@/server/admin-queries';
import { saveMonitor } from '../actions';
import { MonitorForm } from '../monitor-form';

export const metadata = { title: 'Ajouter un moniteur' };

export default async function NewMonitorPage() {
  const statusPages = await listStatusPages();
  return (
    <>
      <h1 className="font-expanded text-3xl font-semibold tracking-[-0.03em]">
        Ajouter un moniteur
      </h1>
      <MonitorForm
        action={saveMonitor.bind(null, null)}
        statusPages={statusPages}
        submitLabel="Ajouter le moniteur"
        cancelHref="/admin"
        initial={{
          errors: {},
          values: {
            name: '',
            url: '',
            method: 'GET',
            intervalSeconds: '60',
            timeoutSeconds: '10',
            expectedStatus: '200',
            keyword: '',
            failureThreshold: String(DEFAULT_FAILURE_THRESHOLD),
            statusPageIds: statusPages.map((p) => p.id),
          },
        }}
      />
    </>
  );
}
