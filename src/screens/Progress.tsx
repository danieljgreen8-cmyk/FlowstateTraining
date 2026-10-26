import { loggedPrs, summariseSession } from '../domain/calculations';
import type { SquatVariation, WorkoutSession } from '../domain/schema';
import { formatNumber } from '../domain/validation';
import { VARIATION_LABEL } from '../programme/defaultProgramme';
import { LineChart, type ChartSeries } from '../components/LineChart';
import { completedChronological, formatDate, type AppData } from '../state/data';
import { href } from '../state/router';

// Gold vs silver, plus line style and marker shape as secondary encoding:
// solid/round = back squat (and "after"), dashed/square = front squat ("before").
const COLOR: Record<SquatVariation, string> = { back_squat: 'var(--series-gold)', front_squat: 'var(--series-silver)' };
const STYLE: Record<SquatVariation, Pick<ChartSeries, 'dashed' | 'shape'>> = {
  back_squat: { shape: 'circle' },
  front_squat: { dashed: true, shape: 'square' },
};
const BEFORE = { color: 'var(--series-silver)', dashed: true, shape: 'square' } as const;
const AFTER = { color: 'var(--series-gold)', shape: 'circle' } as const;

function bySeries(sessions: WorkoutSession[], pick: (s: WorkoutSession) => number | null): ChartSeries[] {
  return (['back_squat', 'front_squat'] as const).map((v) => ({
    key: v,
    label: VARIATION_LABEL[v],
    color: COLOR[v],
    ...STYLE[v],
    values: sessions.map((s) => (s.variation === v ? pick(s) : null)),
  }));
}

const fmtKg = (v: number) => formatNumber(Math.round(v * 10) / 10);

export function ProgressScreen({ data }: { data: AppData }) {
  const sessions = completedChronological(data.sessions);
  const labels = sessions.map((s) => `W${s.weekNumber}`);
  const summaries = new Map(sessions.map((s) => [s.id, summariseSession(s)]));
  const sum = (s: WorkoutSession) => summaries.get(s.id)!;

  if (sessions.length === 0) {
    return (
      <main className="screen">
        <header className="screen-header"><h1>Progress</h1></header>
        <div className="empty">
          <p>Complete your first session to see trends.</p>
          <a className="btn primary" href={href({ name: 'dashboard' })}>Start Week 1</a>
        </div>
      </main>
    );
  }

  const totals = (['back_squat', 'front_squat'] as const).map((v) => {
    const own = sessions.filter((s) => s.variation === v);
    return { v, count: own.length, volume: own.reduce((a, s) => a + sum(s).volumeKg, 0) };
  });

  return (
    <main className="screen">
      <header className="screen-header">
        <div>
          <span className="sub">{sessions.length} completed session{sessions.length === 1 ? '' : 's'}</span>
          <h1>Progress</h1>
        </div>
      </header>

      <section className="grid-2">
        {totals.map((t) => (
          <div key={t.v} className="stat">
            <span className="l"><span className="dot" style={{ background: COLOR[t.v], marginRight: 6 }} />{VARIATION_LABEL[t.v]}</span>
            <span className="v">{t.count} <span className="small faint">sessions</span></span>
            <span className="xsmall faint num">{Math.round(t.volume).toLocaleString('en-GB')} kg total volume</span>
          </div>
        ))}
      </section>

      <section className="card">
        <h3>Top set weight</h3>
        <p className="xsmall faint">Heaviest completed working set each session (kg).</p>
        <LineChart title="Top set weight" xLabels={labels} unit=" kg" format={fmtKg} series={bySeries(sessions, (s) => sum(s).topSetKg)} />
      </section>

      <section className="card">
        <h3>Squat volume</h3>
        <p className="xsmall faint">Weight × completed reps, primary squat only (kg).</p>
        <LineChart title="Squat volume" xLabels={labels} unit=" kg" yMin={0} format={(v) => Math.round(v).toLocaleString('en-GB')} series={bySeries(sessions, (s) => sum(s).volumeKg || null)} />
      </section>

      <section className="card">
        <h3>Average RPE</h3>
        <p className="xsmall faint">Mean RPE of completed primary sets.</p>
        <LineChart title="Average RPE" xLabels={labels} yMin={5} yMax={10} series={bySeries(sessions, (s) => sum(s).avgRpe)} />
      </section>

      <section className="card">
        <h3>Reps completed</h3>
        <p className="xsmall faint">Total primary squat reps completed per session.</p>
        <LineChart title="Reps completed" xLabels={labels} yMin={0} series={bySeries(sessions, (s) => sum(s).totalReps || null)} />
      </section>

      <section className="card">
        <h3>Hip/groin discomfort</h3>
        <p className="xsmall faint">0–10, before and after each session.</p>
        <LineChart
          title="Hip/groin discomfort"
          xLabels={labels}
          yMin={0}
          yMax={10}
          series={[
            { key: 'pre', label: 'Before', ...BEFORE, values: sessions.map((s) => s.readiness.hipGroin) },
            { key: 'post', label: 'After', ...AFTER, values: sessions.map((s) => s.review.hipGroin) },
          ]}
        />
      </section>

      <section className="card">
        <h3>Confidence under the bar</h3>
        <p className="xsmall faint">1–5, before and after each session.</p>
        <LineChart
          title="Confidence"
          xLabels={labels}
          yMin={1}
          yMax={5}
          series={[
            { key: 'pre', label: 'Before', ...BEFORE, values: sessions.map((s) => s.readiness.confidence) },
            { key: 'post', label: 'After', ...AFTER, values: sessions.map((s) => s.review.confidence) },
          ]}
        />
      </section>

      <section className="card">
        <h3>Readiness & ankle</h3>
        <p className="xsmall faint">Readiness 1–5 before training.</p>
        <LineChart title="Readiness" xLabels={labels} yMin={1} yMax={5} series={[{ key: 'r', label: 'Readiness', ...AFTER, values: sessions.map((s) => s.readiness.readiness) }]} />
        <p className="xsmall faint">Ankle stiffness 0–10, before and after.</p>
        <LineChart
          title="Ankle stiffness"
          xLabels={labels}
          yMin={0}
          yMax={10}
          series={[
            { key: 'pre', label: 'Before', ...BEFORE, values: sessions.map((s) => s.readiness.ankleStiffness) },
            { key: 'post', label: 'After', ...AFTER, values: sessions.map((s) => s.review.ankleStiffness) },
          ]}
        />
        {sessions.some((s) => s.readiness.kneeToWallLeftCm !== null || s.readiness.kneeToWallRightCm !== null) && (
          <>
            <p className="xsmall faint">Knee-to-wall distance (cm), left vs right.</p>
            <LineChart
              title="Knee-to-wall"
              xLabels={labels}
              unit=" cm"
              series={[
                { key: 'l', label: 'Left', ...AFTER, values: sessions.map((s) => s.readiness.kneeToWallLeftCm) },
                { key: 'r', label: 'Right', ...BEFORE, values: sessions.map((s) => s.readiness.kneeToWallRightCm) },
              ]}
            />
          </>
        )}
      </section>

      <section className="card">
        <h3>Planned vs actual</h3>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr><th>Session</th><th>Sets</th><th>Reps</th><th>Top</th><th>RPE</th></tr>
            </thead>
            <tbody>
              {[...sessions].reverse().map((s) => {
                const x = sum(s);
                return (
                  <tr key={s.id}>
                    <td><a href={href({ name: 'workout', sessionId: s.id })}>W{s.weekNumber} {s.variation === 'back_squat' ? 'BS' : 'FS'}</a> <span className="faint">{formatDate(s.completedAt)}</span></td>
                    <td>{x.adherence.completedSets}/{x.adherence.plannedSets}</td>
                    <td>{x.adherence.completedReps}/{x.adherence.plannedReps}</td>
                    <td>{x.topSetKg !== null ? fmtKg(x.topSetKg) : '–'}</td>
                    <td>{x.avgRpe ?? '–'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="xsmall faint">Sets/Reps: completed vs planned (extra sets excluded). RPE: average of completed primary sets.</p>
      </section>

      {(['back_squat', 'front_squat'] as const).map((v) => {
        const prs = loggedPrs(sessions, v);
        return (
          <section key={v} className="card">
            <h3>{VARIATION_LABEL[v]} — best logged sets</h3>
            <p className="xsmall faint">Heaviest weight lifted in training for each rep count. These are logged training sets, <strong>not tested one-rep maxes</strong>.</p>
            {prs.length === 0 ? (
              <p className="small faint">No completed sets yet.</p>
            ) : (
              <table className="data-table">
                <thead><tr><th>Reps</th><th>Weight</th><th>RPE</th><th>When</th></tr></thead>
                <tbody>
                  {prs.map((p) => (
                    <tr key={p.reps}>
                      <td>{p.reps}</td>
                      <td>{fmtKg(p.weightKg)} kg</td>
                      <td>{p.rpe ?? '–'}</td>
                      <td>W{p.weekNumber} · {formatDate(p.date)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        );
      })}
    </main>
  );
}
