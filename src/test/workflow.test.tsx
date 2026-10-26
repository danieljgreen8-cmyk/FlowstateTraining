/**
 * End-to-end workout flow through the real UI and a real (in-memory)
 * IndexedDB: onboarding → start workout → log sets → leave and reopen →
 * resume → finish → progression suggestion → history.
 */
import { describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../App';
import { db } from '../db/database';

async function onboard(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Get started' }));
  // Several tracks are offered and none is preselected.
  await user.click(screen.getByRole('radio', { name: /12-Week Squat Rebuild/ }));
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await user.click(await screen.findByLabelText('I understand'));
  await user.click(screen.getByRole('button', { name: 'Start Squat Rebuild' }));
  await screen.findByRole('heading', { name: 'Flowstate', level: 1 });
}

describe('workout flow', () => {
  it('shows onboarding first, then the dashboard with Week 1 ready', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByRole('heading', { name: /Flowstate\s*Training/, level: 1 })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Get started' }));
    expect(await screen.findByRole('heading', { name: 'Choose your track' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(screen.getByRole('radio', { name: /Hyrox Prep/ })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
    await user.click(screen.getByRole('radio', { name: /12-Week Squat Rebuild/ }));
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    // Nothing is created until the user commits, and only after the disclaimer.
    expect(await db.programmes.count()).toBe(0);
    expect(screen.getByRole('button', { name: 'Start Squat Rebuild' })).toBeDisabled();
    await user.click(screen.getByLabelText('I understand'));
    await user.click(screen.getByRole('button', { name: 'Start Squat Rebuild' }));
    await screen.findByRole('heading', { name: 'Flowstate', level: 1 });
    expect(await db.programmes.toArray()).toMatchObject([{ trackId: 'squat-rebuild-12', active: true, cycle: 1 }]);
    expect(screen.getByText('Week 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Start workout/ })).toBeInTheDocument();
  });

  it('logs sets with autosave, survives closing the app, resumes and completes', async () => {
    const user = userEvent.setup();
    const first = render(<App />);
    await onboard(user);
    await user.click(screen.getByRole('button', { name: /Start workout/ }));

    // A — readiness
    await screen.findByRole('heading', { name: 'Readiness check' });
    await user.click(screen.getByRole('button', { name: 'Left hip/groin discomfort 1' }));
    await user.click(screen.getByRole('button', { name: 'Confidence under the bar 4' }));

    // C — primary squat
    await user.click(screen.getByRole('button', { name: /Primary squat/ }));
    const weight1 = screen.getByLabelText('Set 1 weight kg');
    await user.type(weight1, '82.5');
    await user.type(screen.getByLabelText('Set 1 RPE'), '6');
    await user.click(screen.getByRole('checkbox', { name: 'Set 1 complete' }));
    // Ticking complete fills reps from the plan (6) — shown as a real value.
    expect(screen.getByLabelText('Set 1 reps')).toHaveValue('6');
    // Set 2 shows set 1's weight as a placeholder (plan/suggestion, not a value).
    expect(screen.getByLabelText('Set 2 weight kg')).toHaveValue('');
    expect(screen.getByLabelText('Set 2 weight kg')).toHaveAttribute('placeholder', '82.5');
    // Invalid input is flagged and not stored.
    await user.type(screen.getByLabelText('Set 2 RPE'), '12');
    expect(screen.getByLabelText('Set 2 RPE')).toHaveAttribute('aria-invalid', 'true');

    await waitFor(async () => {
      const s = (await db.sessions.toArray())[0]!;
      expect(s.exercises[0]!.sets[0]).toMatchObject({ weightKg: 82.5, actualReps: 6, rpe: 6, completed: true });
      expect(s.exercises[0]!.sets[1]!.rpe).toBeNull();
      expect(s.readiness.hipGroin).toBe(1);
    }, { timeout: 3000 });

    // "Close" the app and reopen at the root.
    first.unmount();
    window.location.hash = '';
    render(<App />);
    await user.click(await screen.findByText(/Resume Week 1/));
    await user.click(await screen.findByRole('button', { name: /Primary squat/ }));
    expect(screen.getByLabelText('Set 1 weight kg')).toHaveValue('82.5');
    expect(screen.getByRole('checkbox', { name: 'Set 1 complete' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('button', { name: 'Left hip/groin discomfort 1' })).toHaveAttribute('aria-pressed', 'true');
    expect(await db.sessions.count()).toBe(1); // resumed, not duplicated

    // Log remaining sets: weight placeholder is adopted when ticked.
    for (const n of [2, 3, 4]) {
      await user.clear(screen.getByLabelText(`Set ${n} RPE`));
      await user.type(screen.getByLabelText(`Set ${n} RPE`), '6');
      await user.click(screen.getByRole('checkbox', { name: `Set ${n} complete` }));
    }

    // E — review and finish
    await user.click(screen.getByRole('button', { name: /Session review/ }));
    await user.click(screen.getByRole('button', { name: 'Overall session RPE 7' }));
    await user.click(screen.getByRole('button', { name: 'Hip/groin discomfort after 1' }));
    await user.click(screen.getByRole('button', { name: 'Squat confidence after 4' }));
    await user.click(screen.getByRole('button', { name: 'Technique / position quality 4' }));
    await user.click(screen.getByRole('button', { name: 'Finish workout' }));
    const dialog = await screen.findByRole('dialog', { name: 'Mark session as completed?' });
    expect(within(dialog).getByText(/4\/4 planned sets completed/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Mark completed' }));

    const done = await screen.findByRole('dialog', { name: 'Session completed' }, { timeout: 3000 });
    expect(within(done).getByText('Progress slightly')).toBeInTheDocument();
    await user.click(within(done).getByRole('button', { name: 'Accept' }));

    const stored = (await db.sessions.toArray())[0]!;
    expect(stored.status).toBe('completed');
    expect(stored.completedAt).not.toBeNull();
    expect(stored.exercises[0]!.sets.map((s) => s.weightKg)).toEqual([82.5, 82.5, 82.5, 82.5]);
    await waitFor(async () => expect((await db.suggestions.toArray())[0]?.status).toBe('accepted'));

    // Dashboard now points at Week 2 (front squat) and lists the last workout.
    await user.click(within(done).getByRole('button', { name: 'Back to dashboard' }));
    expect(await screen.findByText('Week 2')).toBeInTheDocument();
    expect(screen.getByText('Last workout')).toBeInTheDocument();

    // History shows it; reopening it allows amendment without losing completion.
    await user.click(screen.getByRole('link', { name: 'History' }));
    await user.click(await screen.findByText(/Top 82.5 kg/));
    await screen.findByText(/You can still correct anything/);
    await user.click(screen.getByRole('button', { name: /Primary squat/ }));
    await user.clear(screen.getByLabelText('Set 4 RPE'));
    await user.type(screen.getByLabelText('Set 4 RPE'), '6.5');
    await waitFor(async () => {
      const s = (await db.sessions.toArray())[0]!;
      expect(s.exercises[0]!.sets[3]!.rpe).toBe(6.5);
      expect(s.status).toBe('completed');
      expect(s.amendedAt).toHaveLength(1);
    }, { timeout: 3000 });
  }, 20000);

  it('navigates all 12 weeks of the programme', async () => {
    const user = userEvent.setup();
    render(<App />);
    await onboard(user);
    await user.click(screen.getByRole('link', { name: 'Programme' }));
    for (const phase of ['Rebuild', 'Develop', 'Transition']) expect(await screen.findByRole('heading', { name: phase })).toBeInTheDocument();
    const links = screen.getAllByRole('link').filter((a) => a.getAttribute('href')?.startsWith('#/week/'));
    expect(links).toHaveLength(12);
    await user.click(links[11]!);
    expect(await screen.findByRole('heading', { name: /Week 12: Review session/ })).toBeInTheDocument();
    expect(screen.getByText(/Front squat/, { selector: '.badge' })).toBeInTheDocument();
  });
});

