import { randomUUID } from 'node:crypto';
import { buildDonation, itemCountLabel } from '../domain/inventory.mjs';
import { SAMPLE_DONATIONS } from './sampleData.mjs';

/**
 * Seed the sample donations through the store.
 * Safe to run more than once: existing ids are skipped.
 * Every record and activity is stored with isSample: true.
 */
export async function seedDemoDonations(store, { now = new Date().toISOString() } = {}) {
  const base = Date.parse(now);
  let created = 0;

  for (const sample of SAMPLE_DONATIONS) {
    const createdAt = new Date(base - sample.minutesAgo * 60_000).toISOString();
    const record = buildDonation(sample, { id: sample.id, now: createdAt, isSample: true });

    try {
      await store.createDonation(record);
    } catch (error) {
      if (error?.code === 'ALREADY_EXISTS') continue;
      throw error;
    }

    await store.addActivity({
      id: randomUUID(),
      type: 'donation.created',
      message: `${record.donorName} listed ${itemCountLabel(record.itemType, record.quantity)} at ${record.collectionPoint}.`,
      actor: record.donorName,
      meta: { donationId: record.id, itemType: record.itemType, quantity: record.quantity },
      isSample: true,
      createdAt,
    });
    created += 1;
  }

  return created;
}
