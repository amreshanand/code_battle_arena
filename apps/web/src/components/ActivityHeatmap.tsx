import type { ActivityDayDTO } from '@code-battle-arena/shared';

function cellClass(total: number): string {
  if (total <= 0) return 'bg-slate-800/70 border-slate-800';
  if (total === 1) return 'bg-accent/30 border-accent/40';
  if (total <= 3) return 'bg-accent/60 border-accent/70';
  return 'bg-accent border-accent';
}

export function ActivityHeatmap({
  days,
  activeStreakDays,
  longestStreakDays,
}: {
  days: ActivityDayDTO[];
  activeStreakDays: number;
  longestStreakDays: number;
}) {
  const totalActions = days.reduce((sum, d) => sum + d.total, 0);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <span>
          <span className="font-mono font-medium text-slate-100 tabular-nums">
            {totalActions}
          </span>{' '}
          actions in the last 12 weeks
        </span>
        <div className="flex items-center gap-4 font-mono tabular-nums">
          <span>
            Streak:{' '}
            <strong className="text-emerald-400">{activeStreakDays}d</strong>
          </span>
          <span>
            Best:{' '}
            <strong className="text-slate-200">{longestStreakDays}d</strong>
          </span>
        </div>
      </div>

      <div
        className="overflow-x-auto pb-1"
        role="img"
        aria-label={`Activity heatmap showing ${totalActions} actions over the past 12 weeks`}
      >
        <div className="grid grid-flow-col grid-rows-7 gap-1 w-max">
          {days.map((day) => (
            <div
              key={day.date}
              title={`${day.date}: ${day.matches} match(es), ${day.submissions} submission(s)`}
              className={`h-3.5 w-3.5 rounded-[3px] border ${cellClass(day.total)}`}
            />
          ))}
        </div>
      </div>

      <div className="mt-2.5 flex items-center justify-end gap-1.5 text-[10px] text-slate-500">
        <span>Less</span>
        <span className="h-2.5 w-2.5 rounded-[2px] border border-slate-800 bg-slate-800/70" />
        <span className="h-2.5 w-2.5 rounded-[2px] border border-accent/40 bg-accent/30" />
        <span className="h-2.5 w-2.5 rounded-[2px] border border-accent/70 bg-accent/60" />
        <span className="h-2.5 w-2.5 rounded-[2px] border border-accent bg-accent" />
        <span>More</span>
      </div>
    </div>
  );
}
