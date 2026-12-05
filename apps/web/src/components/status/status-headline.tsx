import type { StatusPageView } from '@/lib/status-view';
import { formatTime } from '@/lib/format';
import { OVERALL_SIGNAL } from './signal';

export function StatusHeadline({
  overall,
  generatedAt,
}: Pick<StatusPageView, 'overall' | 'generatedAt'>) {
  const alarming = overall.state === 'partial-outage' || overall.state === 'major-outage';
  const signal = OVERALL_SIGNAL[overall.state];

  return (
    <section aria-labelledby="overall-status" className="pt-14 pb-12 sm:pt-20 sm:pb-16">
      <div className="flex items-start gap-4 sm:gap-6">
        <span aria-hidden="true" className="relative mt-[0.55em] flex size-4 shrink-0 sm:size-5">
          {alarming && (
            <span className={`animate-beacon absolute inset-0 rounded-full ${signal}`} />
          )}
          <span className={`relative inline-flex size-full rounded-full ${signal}`} />
        </span>
        <h1
          id="overall-status"
          className="font-expanded text-[clamp(2.25rem,7vw,4.5rem)] leading-[1.02] font-semibold tracking-[-0.03em] text-balance"
        >
          {overall.headline}
        </h1>
      </div>
      <p className="text-muted mt-6 pl-8 text-base sm:pl-11">
        Vérifié à {formatTime(generatedAt)}. Cette page se met à jour chaque minute.
      </p>
    </section>
  );
}
