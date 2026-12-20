import { ITEM_TYPES } from '../domain/inventory.mjs';

/**
 * GET /dashboard/stats
 *
 * Totals across donations, requests, deliveries and volunteers for the admin
 * dashboard and the impact page. Available stock counts only active listings.
 */
export function registerDashboardRoutes(router) {
  router.add('GET', '/dashboard/stats', getStats);
}

async function getStats(ctx) {
  const [donations, requests, deliveries, activities] = await Promise.all([
    ctx.store.listDonations(),
    ctx.store.listRequests(),
    ctx.store.listDeliveries(),
    ctx.store.listActivities(8).catch(() => []),
  ]);

  const byItemType = ITEM_TYPES.map((itemType) => ({
    itemType,
    collected: 0,
    available: 0,
    reserved: 0,
    delivered: 0,
    requested: 0,
  }));
  const byType = new Map(byItemType.map((row) => [row.itemType, row]));

  const totals = {
    donations: donations.length,
    itemsTotal: 0,
    itemsAvailable: 0,
    itemsReserved: 0,
    itemsDelivered: 0,
    requests: requests.length,
    requestsPending: 0,
    requestsApproved: 0,
    requestsRejected: 0,
    requestsPartiallyFulfilled: 0,
    requestsFulfilled: 0,
    deliveries: deliveries.length,
    deliveriesAvailable: 0,
    deliveriesInProgress: 0,
    deliveriesCompleted: 0,
    sheltersServed: 0,
  };

  for (const donation of donations) {
    // Available stock counts only active listings: paused and archived listings
    // cannot be reserved for shelter requests.
    const active = donation.status === 'active';
    totals.itemsTotal += donation.quantity;
    if (active) totals.itemsAvailable += donation.available;
    totals.itemsReserved += donation.reserved;
    totals.itemsDelivered += donation.delivered;

    const row = byType.get(donation.itemType);
    if (row) {
      row.collected += donation.quantity;
      if (active) row.available += donation.available;
      row.reserved += donation.reserved;
      row.delivered += donation.delivered;
    }
  }

  const servedShelters = new Set();
  for (const request of requests) {
    if (request.status === 'pending') totals.requestsPending += 1;
    else if (request.status === 'approved') totals.requestsApproved += 1;
    else if (request.status === 'rejected') totals.requestsRejected += 1;
    else if (request.status === 'partially_fulfilled') totals.requestsPartiallyFulfilled += 1;
    else if (request.status === 'fulfilled') totals.requestsFulfilled += 1;

    let anyFulfilled = false;
    for (const line of request.items) {
      const row = byType.get(line.itemType);
      if (row) row.requested += line.quantity;
      if (line.fulfilled > 0) anyFulfilled = true;
    }
    if (anyFulfilled) servedShelters.add(request.shelterName.trim().toLowerCase());
  }
  totals.sheltersServed = servedShelters.size;

  const activeVolunteers = new Set();
  for (const delivery of deliveries) {
    if (delivery.status === 'available') {
      totals.deliveriesAvailable += 1;
    } else if (delivery.status === 'delivered') {
      totals.deliveriesCompleted += 1;
    } else {
      totals.deliveriesInProgress += 1;
      if (delivery.claimedBy?.name) activeVolunteers.add(delivery.claimedBy.name.trim().toLowerCase());
    }
  }

  return {
    status: 200,
    body: {
      totals,
      volunteers: { active: activeVolunteers.size },
      byItemType,
      recentActivity: activities.map((activity) => ({
        id: activity.id,
        type: activity.type,
        message: activity.message,
        actor: activity.actor,
        isSample: Boolean(activity.isSample),
        createdAt: activity.createdAt,
      })),
      containsSampleData:
        donations.some((donation) => donation.isSample) ||
        requests.some((request) => request.isSample) ||
        deliveries.some((delivery) => delivery.isSample) ||
        activities.some((activity) => activity.isSample),
    },
  };
}
