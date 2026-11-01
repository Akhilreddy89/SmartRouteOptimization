/**
 * seedBus.js
 *
 * Reads the raw TGSRTC GTFS .txt files and populates:
 *   Stop, Route, Trip, StopTime, RouteStopSequence
 *
 * Run with:  MONGODB_URI=<your-uri> node scripts/seedBus.js
 *
 * Design notes (why it's built this way):
 * - stopId / tripId / routeId are prefixed with "bus_" so they never
 *   collide with metro IDs once that dataset is added later.
 * - Trips whose trip_short_name contains "CLONE" are flagged isClone=true
 *   instead of being deleted — kept for traceability, excluded at query time.
 * - stop_times.txt is 1.1M+ rows, so it's streamed and inserted in
 *   batches rather than loaded fully into memory.
 * - RouteStopSequence is built by picking ONE representative trip per
 *   (routeId, direction) and using its ordered stops — good enough for
 *   "show the route's full stop list" without scanning StopTime later.
 */



//First we have gtfs txt files having a comma separted value format
//I used csv-parser for reading a txt and stored in the model as row wise
//then store them in the mongodb
//route stop trip stoptimes
// for route stop sequence we use trips stoptimes and route 

const fs = require('fs');
const path = require('path');
const csv = require('csv-parser');
const mongoose = require('mongoose');

const { Stop, Route, Trip, StopTime, RouteStopSequence } = require('../models');

const GTFS_DIR = path.join(__dirname, '..', 'gtfs_raw');
const BATCH_SIZE = 5000;

const MODE = 'bus';
const PREFIX = 'bus_';


function readCSV(filename) {
  return new Promise((resolve, reject) => {
    const rows = [];
    fs.createReadStream(path.join(GTFS_DIR, filename))
      .pipe(csv())
      .on('data', (row) => rows.push(row))
      .on('end', () => resolve(rows))
      .on('error', reject);
  });
}

async function insertInBatches(Model, docs, label) {
  let inserted = 0;
  for (let i = 0; i < docs.length; i += BATCH_SIZE) {
    const batch = docs.slice(i, i + BATCH_SIZE);
    await Model.insertMany(batch, { ordered: false }).catch((err) => {
      // ordered:false lets valid docs in the batch still insert
      // even if a few hit duplicate-key errors
      console.warn(`  [${label}] batch had errors:`, err.message.slice(0, 120));
    });
    inserted += batch.length;
    process.stdout.write(`  [${label}] ${inserted}/${docs.length}\r`);
  }
  console.log(`  [${label}] done: ${inserted}/${docs.length}`);
}

// ---------- seed steps ----------

async function seedStops() {
  console.log('Seeding Stops...');
  const rows = await readCSV('stops.txt');
  const docs = rows.map((r) => ({
    stopId: PREFIX + r.stop_id,
    stopName: r.stop_name,
    mode: MODE,
    location: {
      type: 'Point',
      coordinates: [parseFloat(r.stop_lon), parseFloat(r.stop_lat)]
    }
  }));
  await insertInBatches(Stop, docs, 'Stop');
}

async function seedRoutes() {
  console.log('Seeding Routes...');
  const rows = await readCSV('routes.txt');
  const docs = rows.map((r) => ({
    routeId: PREFIX + r.route_id,
    routeShortName: r.route_long_name, // this feed only has route_long_name populated
    mode: MODE,
    agency: r.agency_id
  }));
  await insertInBatches(Route, docs, 'Route');
  return docs;
}

async function seedTrips() {
  console.log('Seeding Trips...');
  const rows = await readCSV('trips.txt');
  const docs = rows.map((r) => {
    const shortName = r.trip_short_name || '';
    return {
      tripId: PREFIX + r.trip_id,
      routeId: PREFIX + r.route_id,
      tripShortName: shortName,
      mode: MODE,
      isClone: /clone/i.test(shortName),
      _rawRouteId: r.route_id,       // kept only in-memory, not saved to DB
      _rawTripId: r.trip_id,
      _direction: parseInt(r.direction_id, 10) || 0
    };
  });
  const toInsert = docs.map(({ _rawRouteId, _rawTripId, _direction, ...doc }) => doc);
  await insertInBatches(Trip, toInsert, 'Trip');
  return docs; // return full version (with _raw fields) for use below
}

async function seedStopTimesAndBuildSequences(tripDocs) {
  console.log('Seeding StopTimes (streamed, this is the big one)...');

  // Pick ONE representative raw trip_id per (routeId, direction) up front,
  // so we know which trips to capture full sequences for while streaming.
  const representativeTripFor = new Map(); // key: "routeId|direction" -> raw trip_id
  for (const t of tripDocs) {
    if (t.isClone) continue; // never use a clone trip as the representative
    const key = `${t._rawRouteId}|${t._direction}`;
    if (!representativeTripFor.has(key)) {
      representativeTripFor.set(key, t._rawTripId);
    }
  }
  const representativeTripIds = new Set(representativeTripFor.values());
  const tripMetaByRawId = new Map(tripDocs.map((t) => [t._rawTripId, t]));

  // sequenceCapture: raw trip_id -> array of { stopId, stopSequence }
  const sequenceCapture = new Map();

  let batch = [];
  let total = 0;

  await new Promise((resolve, reject) => {
    fs.createReadStream(path.join(GTFS_DIR, 'stop_times.txt'))
      .pipe(csv())
      .on('data', (r) => {
        batch.push({
          tripId: PREFIX + r.trip_id,
          stopId: PREFIX + r.stop_id,
          stopSequence: parseInt(r.stop_sequence, 10),
          arrivalTime: r.arrival_time,   // kept raw on purpose — see StopTime.js
          departureTime: r.departure_time
        });

        if (representativeTripIds.has(r.trip_id)) {
          if (!sequenceCapture.has(r.trip_id)) sequenceCapture.set(r.trip_id, []);
          sequenceCapture.get(r.trip_id).push({
            stopId: PREFIX + r.stop_id,
            stopSequence: parseInt(r.stop_sequence, 10)
          });
        }

        total++;
        if (batch.length >= BATCH_SIZE) {
          const toWrite = batch;
          batch = [];
          StopTime.insertMany(toWrite, { ordered: false }).catch(() => {});
          process.stdout.write(`  [StopTime] ~${total}\r`);
        }
      })
      .on('end', async () => {
        if (batch.length) {
          await StopTime.insertMany(batch, { ordered: false }).catch(() => {});
        }
        console.log(`  [StopTime] done: ~${total}`);
        resolve();
      })
      .on('error', reject);
  });

  console.log('Building RouteStopSequence...');
  const sequenceDocs = [];
  for (const [rawTripId, stops] of sequenceCapture.entries()) {
    const meta = tripMetaByRawId.get(rawTripId);
    if (!meta) continue;
    stops.sort((a, b) => a.stopSequence - b.stopSequence);
    sequenceDocs.push({
      routeId: PREFIX + meta._rawRouteId,
      direction: meta._direction,
      mode: MODE,
      stops
    });
  }
  await insertInBatches(RouteStopSequence, sequenceDocs, 'RouteStopSequence');
}

// ---------- main ----------

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('Set MONGODB_URI before running this script.');
    process.exit(1);
  }

  await mongoose.connect(uri);
  console.log('Connected to MongoDB.');

  await seedStops();
  await seedRoutes();
  const tripDocs = await seedTrips();
  await seedStopTimesAndBuildSequences(tripDocs);

  console.log('Bus seed complete.');
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});