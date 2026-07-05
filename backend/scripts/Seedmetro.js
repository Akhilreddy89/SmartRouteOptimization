
const fs = require('fs');
const path = require('path');
const csv = require('csv-parser');
const mongoose = require('mongoose');

const { Stop, Route, Trip, StopTime, RouteStopSequence } = require('../models');

const GTFS_DIR = path.join(__dirname, '..', 'gtfs_metro_raw');
const BATCH_SIZE = 5000;

const MODE = 'metro';
const PREFIX = 'metro_';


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
      console.warn(`  [${label}] batch had errors:`, err.message.slice(0, 120));
    });
    inserted += batch.length;
    process.stdout.write(`  [${label}] ${inserted}/${docs.length}\r`);
  }
  console.log(`  [${label}] done: ${inserted}/${docs.length}`);
}

async function seedStops() {
  console.log('Seeding Stops (stations only — platforms/entrances excluded)...');
  const rows = await readCSV('stops.txt');

  const stationDocs = [];
  const platformToStationRawId = new Map();

  for (const r of rows) {
    const locationType = r.location_type;
    if (locationType === '1') {
      stationDocs.push({
        stopId: PREFIX + r.stop_id,
        stopName: r.stop_name,
        mode: MODE,
        location: {
          type: 'Point',
          coordinates: [parseFloat(r.stop_lon), parseFloat(r.stop_lat)]
        }
      });
    } else if (locationType === '0' && r.parent_station) {
      platformToStationRawId.set(r.stop_id, r.parent_station);
    }
  }

  await insertInBatches(Stop, stationDocs, 'Stop');
  return platformToStationRawId;
}

async function seedRoutes() {
  console.log('Seeding Routes...');
  const rows = await readCSV('routes.txt');
  const docs = rows.map((r) => ({
    routeId: PREFIX + r.route_id,
    routeShortName: r.route_short_name || r.route_long_name, 
    mode: MODE,
    agency: r.agency_id
  }));
  await insertInBatches(Route, docs, 'Route');
}

async function seedTrips() {
  console.log('Seeding Trips...');
  const rows = await readCSV('trips.txt');
  const docs = rows.map((r) => ({
    tripId: PREFIX + r.trip_id,
    routeId: PREFIX + r.route_id,
    tripShortName: r.trip_headsign || '', 
    serviceId: r.service_id,              
    mode: MODE,
    isClone: false, 
    _rawRouteId: r.route_id,
    _rawTripId: r.trip_id,
    _direction: parseInt(r.direction_id, 10) || 0
  }));
  const toInsert = docs.map(
    ({ _rawRouteId, _rawTripId, _direction, ...doc }) => doc
  );
  await insertInBatches(Trip, toInsert, 'Trip');
  return docs;
}

async function seedStopTimesAndBuildSequences(tripDocs, platformToStationRawId) {
  console.log('Seeding StopTimes...');

  const tripMetaByRawId = new Map(tripDocs.map((t) => [t._rawTripId, t]));

  console.log('  Pass 1/2: counting stops per trip...');
  const stopCountByTripId = new Map();
  await new Promise((resolve, reject) => {
    fs.createReadStream(path.join(GTFS_DIR, 'stop_times.txt'))
      .pipe(csv())
      .on('data', (r) => {
        stopCountByTripId.set(r.trip_id, (stopCountByTripId.get(r.trip_id) || 0) + 1);
      })
      .on('end', resolve)
      .on('error', reject);
  });

  const representativeTripFor = new Map(); 
  for (const t of tripDocs) {
    const key = `${t._rawRouteId}|${t._direction}`;
    const candidateCount = stopCountByTripId.get(t._rawTripId) || 0;
    const currentBestTripId = representativeTripFor.get(key);
    const currentBestCount = currentBestTripId
      ? stopCountByTripId.get(currentBestTripId) || 0
      : -1;
    if (candidateCount > currentBestCount) {
      representativeTripFor.set(key, t._rawTripId);
    }
  }
  const representativeTripIds = new Set(representativeTripFor.values());

  const sequenceCapture = new Map(); 
  console.log('  Pass 2/2: inserting StopTimes + capturing sequences...');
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
          arrivalTime: r.arrival_time,
          departureTime: r.departure_time
        });

        if (representativeTripIds.has(r.trip_id)) {
          const stationRawId = platformToStationRawId.get(r.stop_id) || r.stop_id;
          if (!sequenceCapture.has(r.trip_id)) sequenceCapture.set(r.trip_id, []);
          sequenceCapture.get(r.trip_id).push({
            stopId: PREFIX + stationRawId,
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

    const deduped = [];
    for (const s of stops) {
      if (deduped.length === 0 || deduped[deduped.length - 1].stopId !== s.stopId) {
        deduped.push(s);
      }
    }

    sequenceDocs.push({
      routeId: PREFIX + meta._rawRouteId,
      direction: meta._direction,
      mode: MODE,
      stops: deduped
    });
  }
  await insertInBatches(RouteStopSequence, sequenceDocs, 'RouteStopSequence');
}


async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('Set MONGODB_URI before running this script.');
    process.exit(1);
  }

  await mongoose.connect(uri);
  console.log('Connected to MongoDB.');

  const platformToStationRawId = await seedStops();
  await seedRoutes();
  const tripDocs = await seedTrips();
  await seedStopTimesAndBuildSequences(tripDocs, platformToStationRawId);

  console.log('Metro seed complete.');
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});