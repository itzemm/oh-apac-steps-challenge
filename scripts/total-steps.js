#!/usr/bin/env node
// Read-only: adds up every step ever logged in the challenge. Sums each
// steps/{uid} doc's `days` map directly (same math as totalStepsOf() in
// index.html), skips admin accounts (they aren't participants), and
// cross-checks the result against the `total` field already cached on each
// users/{uid} doc (kept up to date by saveMySteps()/adminSetDaySteps()) --
// if those two disagree for someone, their cached total is stale and it's
// worth knowing before trusting the grand total. Makes no changes.
//
// Usage: node total-steps.js

import { initAdmin } from './lib/firebase-admin-init.js';

async function main() {
  const { db } = initAdmin();
  const [usersSnap, stepsSnap] = await Promise.all([
    db.collection('users').get(),
    db.collection('steps').get(),
  ]);

  const usersById = {};
  usersSnap.forEach(d => { usersById[d.id] = d.data(); });

  let grandTotal = 0;
  let participantsWithSteps = 0;
  const mismatches = [];

  stepsSnap.forEach(doc => {
    const uid = doc.id;
    const user = usersById[uid];
    if (user && user.role === 'admin') return; // not a participant

    const days = doc.data().days || {};
    const computed = Object.values(days).reduce((s, d) => s + (d.steps || 0), 0);
    if (computed <= 0) return;

    grandTotal += computed;
    participantsWithSteps++;

    const cached = user ? (user.total || 0) : undefined;
    if (cached !== undefined && cached !== computed) {
      mismatches.push({ uid, name: user.name, cached, computed });
    }
  });

  console.log(`Total steps clocked across the challenge: ${grandTotal.toLocaleString()}`);
  console.log(`(${participantsWithSteps} participant(s) with at least one logged day, out of ${Object.values(usersById).filter(u => u.role !== 'admin').length} non-admin accounts.)`);

  if (mismatches.length) {
    console.log(`\n${mismatches.length} participant(s) whose cached users/{uid}.total doesn't match their steps/{uid} days sum (grand total above uses the recomputed figure, not the stale cache):`);
    mismatches.forEach(m => console.log(`  ${m.name} (${m.uid}): cached=${m.cached.toLocaleString()} vs recomputed=${m.computed.toLocaleString()}`));
  } else {
    console.log('\nEvery participant\'s cached total matches their logged days -- no stale data found.');
  }
}

main().catch(e => { console.error(e); process.exit(1); });
