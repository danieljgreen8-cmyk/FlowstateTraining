/**
 * Track selection after onboarding, through the real UI: Settings → Training
 * tracks lists every track and stored programme, starts another track and
 * switches back without losing anything, using the real Hyrox placeholder.
 */
import { describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../App';
import { db } from '../db/database';
import { startOrResumeSession } from '../db/repository';

async function onboard(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Get started' }));
  await user.click(screen.getByRole('radio', { name: /12-Week Squat Rebuild/ }));
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await user.click(await screen.findByLabelText('I understand'));
  await user.click(screen.getByRole('button', { name: 'Start Squat Rebuild' }));
  await screen.findByRole('heading', { name: 'Flowstate', level: 1 });
}

async function openTracks(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('link', { name: 'Settings' }));
  await user.click(await screen.findByRole('link', { name: /Change track/ }));
  await screen.findByRole('heading', { name: 'Training tracks', level: 1 });
}

describe('training tracks screen', () => {
  it('lists tracks and programmes, starts another track and switches back', async () => {
    const user = userEvent.setup();
    render(<App />);
    await onboard(user);

    // Leave a Week 1 session unfinished in the squat track.
    const squat = (await db.programmes.toArray())[0]!;
    const week1 = (await db.weeks.where('programmeId').equals(squat.id).toArray()).find((w) => w.weekNumber === 1)!;
    const unfinished = await startOrResumeSession(week1.id);

    await openTracks(user);
    expect(screen.getByText('1 programme on this device')).toBeInTheDocument();
    expect(screen.getAllByText('Active')).toHaveLength(2); // track card + programme row
    expect(screen.getByText('Not started')).toBeInTheDocument();
    const programmes = screen.getByRole('list', { name: 'Programmes on this device' });
    expect(within(programmes).getAllByRole('listitem')).toHaveLength(1);
    expect(within(programmes).getByText(/0 of 12 weeks done · 1 session/)).toBeInTheDocument();

    // Start the second track.
    await user.click(screen.getByRole('button', { name: 'Start this track' }));
    const start = await screen.findByRole('dialog', { name: 'Start Hyrox Prep (placeholder)?' });
    await user.click(within(start).getByRole('button', { name: 'Start Hyrox Prep' }));
    await screen.findByRole('heading', { name: 'Flowstate', level: 1 });
    const active = (await db.programmes.filter((p) => p.active).toArray());
    expect(active).toMatchObject([{ trackId: 'hyrox-prep', cycle: 1, weekCount: 4 }]);
    // Home now shows the Hyrox programme's 4 weeks.
    expect(screen.getByText('of 4')).toBeInTheDocument();
    // The unfinished squat session is still there and resumable from Home.
    expect(await db.sessions.get(unfinished.id)).toEqual(unfinished);
    expect(screen.getByRole('heading', { name: 'Resume Week 1' })).toBeInTheDocument();

    // History tags it with its track.
    await user.click(screen.getByRole('link', { name: 'History' }));
    expect(await screen.findByText('Squat Rebuild · cycle 1')).toBeInTheDocument();

    // Both programmes are listed; switch back to the squat track.
    await openTracks(user);
    expect(screen.getByText('2 programmes on this device')).toBeInTheDocument();
    expect(screen.getByText('Paused')).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Programmes on this device' })).getAllByRole('listitem')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Switch to this track' }));
    const sw = await screen.findByRole('dialog', { name: 'Switch to Squat Rebuild?' });
    expect(within(sw).getByText(/Nothing is deleted/)).toBeInTheDocument();
    await user.click(within(sw).getByRole('button', { name: 'Switch' }));
    await screen.findByRole('heading', { name: 'Flowstate', level: 1 });
    await waitFor(async () => expect((await db.programmes.filter((p) => p.active).toArray()).map((p) => p.id)).toEqual([squat.id]));
    expect(await db.programmes.count()).toBe(2);
    expect(await db.sessions.count()).toBe(1);
  }, 20000);

  it('opens from the Programme header and returns there', async () => {
    const user = userEvent.setup();
    render(<App />);
    await onboard(user);
    await user.click(screen.getByRole('link', { name: 'Programme' }));
    await user.click(await screen.findByRole('link', { name: 'Change track or programme' }));
    await screen.findByRole('heading', { name: 'Training tracks', level: 1 });
    expect(window.location.hash).toBe('#/tracks/programme');
    // The Programme tab stays selected; the back link goes to Programme.
    expect(screen.getByRole('link', { name: 'Programme', current: 'page' })).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: /^Programme$/, current: false }));
    expect(await screen.findByRole('heading', { name: 'Programme', level: 1 })).toBeInTheDocument();
  });
});
