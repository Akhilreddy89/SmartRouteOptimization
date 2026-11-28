//draft 1


//I  Have nodes for the graph but i need edges to connect them
//reuired modules


// require("dotenv").config({ path: "../.env" });
// const mongoose = require("mongoose");
// const { StopTime, Edges } = require("../models");



// function timeToMinutes(time) {
//     const [h, m, s] = time.split(":").map(Number);
//     return h * 60 + m + s / 60;
// }

// //Step 1 
// async function getRecords() {
//     console.log(process.env.MONGODB_URI);
//     await mongoose.connect(process.env.MONGODB_URI);
//     try {

//         const records = await StopTime.find({})
//             .sort({ tripId: 1, stopSequence: 1 })
//             .cursor() //it loads 1 row at a time to ram

//         let previous = null;
//         const edgeBatch = [];

//         // i need to build edges from here 
//         for await (const record of records) {
//             //beacuse of cursor we changed normal for loop to for await

//             if (previous == null) {
//                 previous = record;
//                 continue;
//             }
//             if (previous.tripId !== record.tripId) {
//                 previous = record;
//                 continue;
//             }
//             //step 2 finding mode of the record
//             let mode;

//             if (record.tripId.startsWith("bus_")) {
//                 mode = "bus";
//             } else if (record.tripId.startsWith("metro_")) {
//                 mode = "metro";
//             } else {
//                 previous = record;
//                 continue;
//             }

//             if (!record.arrivalTime || !previous.departureTime) {
//                 previous = record;
//                 continue;
//             }
//             const durationMinutes =
//                 timeToMinutes(record.arrivalTime) -
//                 timeToMinutes(previous.departureTime);

//             if (!Number.isFinite(durationMinutes) || durationMinutes < 0) {
//                 console.warn(
//                     `Skipping invalid duration for trip ${record.tripId}`
//                 );
//                 previous = record;
//                 continue;
//             }

//             const edge = {
//                 fromStopId: previous.stopId,
//                 toStopId: record.stopId,
//                 mode,
//                 tripId: previous.tripId,
//                 departureTime: previous.departureTime,
//                 arrivalTime: record.arrivalTime,
//                 durationMinutes
//             };

//             edgeBatch.push(edge);
//             previous = record;

//             if (edgeBatch.length >= 5000) {
//                 await Edges.insertMany(edgeBatch, { ordered: false });
//                 edgeBatch.length = 0;
//             }

//         }
//         if (edgeBatch.length > 0) {
//             await Edges.insertMany(edgeBatch, { ordered: false });
//         }
//     }
//     catch (error) {
//         console.log(error);
//     }
//     finally {
//         await mongoose.disconnect();
//     }
// }
// getRecords();




//draft 2




// const fs = require("fs");
// const path = require("path");
// const csv = require("csv-parser");
// const mongoose = require("mongoose");
// const { Stop, StopTime, GraphEdge, Trip } = require("../models");

// const connectionUri = process.env.MONGODB_URI;

// if (!connectionUri) {
//   console.error("Set MONGODB_URI before running this script.");
//   process.exit(1);
// }

// const METRO_RAW_DIR = path.join(__dirname, "..", "gtfs_metro_raw");
// const BATCH_SIZE = 5000;

// const BUS_AVG_SPEED_KMH = 18;
// const BUS_SPEED_M_PER_MIN = (BUS_AVG_SPEED_KMH * 1000) / 60;
// const BUS_FARE_BASE = 5;
// const BUS_FARE_PER_KM = 1.2;

// const WALK_SPEED_KMH = 4.5;
// const WALK_SPEED_M_PER_MIN = (WALK_SPEED_KMH * 1000) / 60;
// const WALK_MAX_RADIUS_M = 500;

// const CAB_MIN_RADIUS_M = 500;
// const CAB_MAX_RADIUS_M = 4000;
// const CAB_SPEED_KMH = 20;
// const CAB_SPEED_M_PER_MIN = (CAB_SPEED_KMH * 1000) / 60;
// const CAB_BASE_FARE = 40;
// const CAB_PER_KM = 12;

// function timeStringToMinutes(t) {
//   const [h, m, s] = t.split(":").map(Number);
//   return h * 60 + m + s / 60;
// }

// function minutesToTimeString(totalMinutes) {
//   const totalSeconds = Math.round(totalMinutes * 60);
//   const h = Math.floor(totalSeconds / 3600);
//   const m = Math.floor((totalSeconds % 3600) / 60);
//   const s = totalSeconds % 60;
//   const pad = (n) => String(n).padStart(2, "0");
//   return `${pad(h)}:${pad(m)}:${pad(s)}`;
// }

// function haversineMeters(lat1, lon1, lat2, lon2) {
//   const R = 6371000;
//   const p1 = (lat1 * Math.PI) / 180;
//   const p2 = (lat2 * Math.PI) / 180;
//   const dPhi = ((lat2 - lat1) * Math.PI) / 180;
//   const dLmb = ((lon2 - lon1) * Math.PI) / 180;
//   const a =
//     Math.sin(dPhi / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dLmb / 2) ** 2;
//   return 2 * R * Math.asin(Math.sqrt(a));
// }

// function readCSV(dir, filename) {
//   return new Promise((resolve, reject) => {
//     const rows = [];
//     fs.createReadStream(path.join(dir, filename))
//       .pipe(csv())
//       .on("data", (row) => rows.push(row))
//       .on("end", () => resolve(rows))
//       .on("error", reject);
//   });
// }

// async function insertBatch(docs, label) {
//   if (docs.length === 0) return;
//   await GraphEdge.insertMany(docs, { ordered: false }).catch((err) => {
//     console.warn(`  [${label}] batch had errors:`, err.message.slice(0, 150));
//   });
// }


// async function loadTrips() {
//   const trips = await Trip.find({});
//   const tripMap = new Map();
//   for (const trip of trips) tripMap.set(trip.tripId, trip);
//   return tripMap;
// }

// async function loadStopCoordinates() {
//   const stops = await Stop.find({}).lean();
//   const map = new Map();
//   for (const s of stops) {
//     map.set(s.stopId, { lat: s.location.coordinates[1], lon: s.location.coordinates[0] });
//   }
//   return map;
// }

// async function loadMetroPlatformToStation() {
//   const rows = await readCSV(METRO_RAW_DIR, "stops.txt");
//   const map = new Map();
//   for (const r of rows) {
//     if (r.location_type === "0" && r.parent_station) {
//       map.set("metro_" + r.stop_id, "metro_" + r.parent_station);
//     }
//   }
//   return map;
// }

// async function loadMetroFareLookup() {
//   const fareAttrs = await readCSV(METRO_RAW_DIR, "fare_attributes.txt");
//   const priceByFareId = new Map(fareAttrs.map((r) => [r.fare_id, parseFloat(r.price)]));

//   const fareRules = await readCSV(METRO_RAW_DIR, "fare_rules.txt");
//   const priceByODPair = new Map();
//   for (const r of fareRules) {
//     const price = priceByFareId.get(r.fare_id);
//     if (price != null) priceByODPair.set(`${r.origin_id}|${r.destination_id}`, price);
//   }
//   return priceByODPair;
// }
// async function buildGraphEdge() {
//   const tripMap = await loadTrips();
//   const stopCoordinates = await loadStopCoordinates();
//   const platformToStation = await loadMetroPlatformToStation();
//   const metroFareLookup = await loadMetroFareLookup();

//   const cursor = StopTime.find({}).sort({ tripId: 1, stopSequence: 1 }).cursor();

//   let previous = null;
//   let edgeBatch = [];
//   let edgesCreated = 0;
//   let edgesSkippedMissingStop = 0;

//   let cumulativeMinutes = 0;
//   let cumulativeDistanceM = 0;

//   for await (const current of cursor) {
//     const startingNewTrip = !previous || previous.tripId !== current.tripId;

//     if (startingNewTrip) {
//       previous = current;
//       cumulativeMinutes = timeStringToMinutes(current.departureTime);
//       cumulativeDistanceM = 0;
//       continue;
//     }

//     const trip = tripMap.get(current.tripId);

//     if (trip?.isClone) {
//       previous = current;
//       continue;
//     }

//     const mode = trip?.mode || (current.tripId.startsWith("metro_") ? "metro" : "bus");

//     if (mode === "bus") {
//       const from = stopCoordinates.get(previous.stopId);
//       const to = stopCoordinates.get(current.stopId);

//       if (!from || !to) {
//         edgesSkippedMissingStop++;
//         previous = current;
//         continue;
//       }
//       const distanceM = haversineMeters(from.lat, from.lon, to.lat, to.lon);
//       const durationMinutes = Math.max(1, distanceM / BUS_SPEED_M_PER_MIN);

//       const departureTime = minutesToTimeString(cumulativeMinutes);
//       cumulativeMinutes += durationMinutes;
//       const arrivalTime = minutesToTimeString(cumulativeMinutes);

//       cumulativeDistanceM += distanceM;
//       const estimatedCost = Math.round(
//         BUS_FARE_BASE + (cumulativeDistanceM / 1000) * BUS_FARE_PER_KM
//       );

//       edgeBatch.push({
//         fromStopId: previous.stopId,
//         toStopId: current.stopId,
//         mode: "bus",
//         tripId: current.tripId,
//         routeId: trip?.routeId || null,
//         departureTime,
//         arrivalTime,
//         durationMinutes: Math.round(durationMinutes * 10) / 10,
//         estimatedCost
//       });
//       edgesCreated++;
//     } else if (mode === "metro") {
//       const fromStopId = platformToStation.get(previous.stopId) || previous.stopId;
//       const toStopId = platformToStation.get(current.stopId) || current.stopId;

//       if (fromStopId === toStopId) {
//         previous = current;
//         continue; // guard against platform pairs resolving to the same station
//       }

//       const durationMinutes = Math.max(
//         1,
//         timeStringToMinutes(current.arrivalTime) - timeStringToMinutes(previous.departureTime)
//       );

//       const rawFrom = fromStopId.replace(/^metro_/, "");
//       const rawTo = toStopId.replace(/^metro_/, "");
//       const fare = metroFareLookup.get(`${rawFrom}|${rawTo}`);

//       edgeBatch.push({
//         fromStopId,
//         toStopId,
//         mode: "metro",
//         tripId: current.tripId,
//         routeId: trip?.routeId || null,
//         departureTime: previous.departureTime,
//         arrivalTime: current.arrivalTime,
//         durationMinutes: Math.round(durationMinutes * 10) / 10,
//         estimatedCost: fare != null ? fare : 12 // fallback only if a pair is somehow missing
//       });
//       edgesCreated++;
//     }

//     previous = current;

//     if (edgeBatch.length >= BATCH_SIZE) {
//       await insertBatch(edgeBatch, "GraphEdge");
//       edgeBatch = [];
//     }
//   }

//   await insertBatch(edgeBatch, "GraphEdge");

//   console.log("Transit edges created:", edgesCreated);
//   console.log("Edges skipped (stop not found in Stop collection):", edgesSkippedMissingStop);
// }
// async function buildWalkAndCabEdges() {
//   console.log("Building walk/cab transfer edges (spatial index based)...");
//   const stops = await Stop.find({}).lean();
//   let edgeBatch = [];
//   let walkCount = 0;
//   let cabCount = 0;

//   for (const stop of stops) {
//     const nearby = await Stop.aggregate([
//       {
//         $geoNear: {
//           near: stop.location,
//           distanceField: "distanceMeters",
//           maxDistance: CAB_MAX_RADIUS_M, // covers both walk and cab radii in one query
//           spherical: true
//         }
//       }
//     ]);

//     for (const other of nearby) {
//       if (other.stopId === stop.stopId) continue; // geoNear includes the stop itself at distance 0
//       const distanceM = other.distanceMeters;

//       if (distanceM <= WALK_MAX_RADIUS_M) {
//         const durationMinutes = Math.max(1, distanceM / WALK_SPEED_M_PER_MIN);
//         edgeBatch.push({
//           fromStopId: stop.stopId,
//           toStopId: other.stopId,
//           mode: "walk",
//           tripId: null,
//           routeId: null,
//           departureTime: null,
//           arrivalTime: null,
//           durationMinutes: Math.round(durationMinutes * 10) / 10,
//           estimatedCost: 0
//         });
//         walkCount++;
//       } else if (distanceM > CAB_MIN_RADIUS_M && distanceM <= CAB_MAX_RADIUS_M) {
//         const durationMinutes = Math.max(1, distanceM / CAB_SPEED_M_PER_MIN) + 5;
//         const estimatedCost = Math.round(CAB_BASE_FARE + (distanceM / 1000) * CAB_PER_KM);
//         edgeBatch.push({
//           fromStopId: stop.stopId,
//           toStopId: other.stopId,
//           mode: "cab",
//           tripId: null,
//           routeId: null,
//           departureTime: null,
//           arrivalTime: null,
//           durationMinutes: Math.round(durationMinutes * 10) / 10,
//           estimatedCost
//         });
//         cabCount++;
//       }
//     }

//     if (edgeBatch.length >= BATCH_SIZE) {
//       await insertBatch(edgeBatch, "walk/cab");
//       edgeBatch = [];
//     }
//   }
//   await insertBatch(edgeBatch, "walk/cab");
//   console.log(`Walk edges: ${walkCount}, Cab edges: ${cabCount}`);
// }

// mongoose
//   .connect(connectionUri)
//   .then(async () => {
//     console.log("Connected to MongoDB.");
//     console.log("Clearing existing GraphEdge data (safe to re-run this script)...");
//     await GraphEdge.deleteMany({});

//     await buildGraphEdge();
//     await buildWalkAndCabEdges();

//     console.log("GraphEdge build complete.");
//     await mongoose.disconnect();
//   })
//   .catch(async (err) => {
//     console.error(err);
//     await mongoose.disconnect();
//   });







// scripts/buildEdges.js  (Draft 3)


const path = require("path");
const fs = require("fs");
const csv = require("csv-parser");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });
const mongoose = require("mongoose");
const { Stop, StopTime, Trip, Edges } = require("../models");

// ---- tunables (assumptions: sanity-check them against a few trips you know) ----
const BUS_SPEED_KMH = 22;       // running speed on the road
const DETOUR_FACTOR = 1.3;      // straight-line distance underestimates road distance
const DWELL_SEC = 20;           // time spent at each stop
const MIN_HOP_SEC = 45;         // no hop is faster than this
const DEFAULT_HOP_SEC = 120;    // used if a stop has no coordinates
const MAX_START_HOUR = 30;      // drop trips starting at or after 30:00
const METRO_SERVICE_ID = "WK";  // weekday timetable only, for now
const BATCH_SIZE = 5000;
const BUS_SPEED_MPS = (BUS_SPEED_KMH * 1000) / 3600;

function toSeconds(t) {
    const [h, m, s] = t.split(":").map(Number);
    return h * 3600 + m * 60 + (s || 0);
}

function toHMS(sec) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return [h, m, s].map(n => String(n).padStart(2, "0")).join(":");
}

function haversineMeters(lat1, lng1, lat2, lng2) {
    const R = 6371000, rad = d => (d * Math.PI) / 180;
    const dLat = rad(lat2 - lat1), dLng = rad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
}

function loadMetroPlatformToStation() {
    return new Promise((resolve, reject) => {
        const map = new Map();
        fs.createReadStream(path.join(__dirname, "..", "gtfs_metro_raw", "stops.txt"))
            .pipe(csv())
            .on("data", r => {
                if (r.location_type === "0" && r.parent_station) {
                    map.set("metro_" + r.stop_id, "metro_" + r.parent_station);
                }
            })
            .on("end", () => resolve(map))
            .on("error", reject);
    });
}

function makeEdge(from, to, mode, tripId, routeId, dep, arr) {
    return {
        fromStopId: from,
        toStopId: to,
        mode,
        tripId,
        routeId,
        departureTime: toHMS(dep),
        arrivalTime: toHMS(arr),
        durationMinutes: Math.round((arr - dep) / 6) / 10
    };
}

async function main() {
    if (!process.env.MONGODB_URI) throw new Error("Set MONGODB_URI in .env");
    await mongoose.connect(process.env.MONGODB_URI);
    console.log("Connected.");

    // ---- lookups ----
    const trips = new Map();
    for (const t of await Trip.find().select("tripId routeId serviceId mode isClone").lean()) {
        trips.set(t.tripId, t);
    }
    const coords = new Map();
    for (const s of await Stop.find({ mode: "bus" }).select("stopId location").lean()) {
        coords.set(s.stopId, { lat: s.location.coordinates[1], lng: s.location.coordinates[0] });
    }
    const platformToStation = await loadMetroPlatformToStation();
    console.log(`Lookups: ${trips.size} trips, ${coords.size} bus stops, ${platformToStation.size} metro platforms`);

    const stats = {
        trips: 0, noTrip: 0, clone: 0, lateStart: 0, metroOtherService: 0,
        badTime: 0, missingCoord: 0, busEdges: 0, metroEdges: 0
    };

    function buildTripEdges(tripId, rows) {
        stats.trips++;
        const info = trips.get(tripId);
        if (!info) { stats.noTrip++; return []; }
        if (info.isClone) { stats.clone++; return []; }

        const start = toSeconds(rows[0].departureTime);
        if (start >= MAX_START_HOUR * 3600) { stats.lateStart++; return []; }

        const out = [];

        if (info.mode === "metro") {
            if (info.serviceId !== METRO_SERVICE_ID) { stats.metroOtherService++; return []; }
            for (let i = 0; i < rows.length - 1; i++) {
                const a = rows[i], b = rows[i + 1];
                const from = platformToStation.get(a.stopId) || a.stopId;
                const to = platformToStation.get(b.stopId) || b.stopId;
                if (from === to) continue;
                const dep = toSeconds(a.departureTime);
                const arr = toSeconds(b.arrivalTime);
                if (arr < dep) { stats.badTime++; continue; }
                out.push(makeEdge(from, to, "metro", tripId, info.routeId, dep, arr));
                stats.metroEdges++;
            }
            return out;
        }

        // bus: only the first departure is trusted; the rest is computed from distance
        let dep = start;
        for (let i = 0; i < rows.length - 1; i++) {
            const a = rows[i], b = rows[i + 1];
            const ca = coords.get(a.stopId), cb = coords.get(b.stopId);
            let travel = DEFAULT_HOP_SEC;
            if (ca && cb) {
                const meters = haversineMeters(ca.lat, ca.lng, cb.lat, cb.lng) * DETOUR_FACTOR;
                travel = Math.max(MIN_HOP_SEC, meters / BUS_SPEED_MPS);
            } else {
                stats.missingCoord++;
            }
            const arr = dep + travel;
            out.push(makeEdge(a.stopId, b.stopId, "bus", tripId, info.routeId, Math.round(dep), Math.round(arr)));
            stats.busEdges++;
            dep = arr + DWELL_SEC;
        }
        return out;
    }

    // ---- rebuild ----
    await Edges.deleteMany({});

    let batch = [];
    async function push(edges) {
        for (const e of edges) batch.push(e);
        if (batch.length >= BATCH_SIZE) {
            await Edges.insertMany(batch, { ordered: false });
            batch = [];
        }
    }

    const cursor = StopTime.find()
        .select("tripId stopId stopSequence arrivalTime departureTime")
        .sort({ tripId: 1, stopSequence: 1 })
        .lean()
        .cursor({ batchSize: BATCH_SIZE });

    let currentTripId = null;
    let rows = [];
    for await (const row of cursor) {
        if (row.tripId !== currentTripId) {
            if (rows.length) await push(buildTripEdges(currentTripId, rows));
            currentTripId = row.tripId;
            rows = [];
        }
        rows.push(row);
    }
    if (rows.length) await push(buildTripEdges(currentTripId, rows));
    if (batch.length) await Edges.insertMany(batch, { ordered: false });

    console.log("Done.", stats);
}

main()
    .catch(err => { console.error(err); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());