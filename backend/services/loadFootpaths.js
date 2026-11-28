// graph/loadFootpaths.js
const { Stop } = require("../models"); // adjust to however your models index exports Stop

// ---- tunables ----
const WALK_SPEED_MPS = 1.25;      // about 4.5 km/h
const DETOUR_FACTOR = 1.3;        // straight-line distance underestimates real walking
const MIN_WALK_SEC = 60;          // even same-spot transfers take a minute
const RADIUS_BUS_M = 300;         // bus <-> bus
const RADIUS_METRO_M = 600;       // anything involving a metro stop (interchanges)
const MAX_FOOTPATHS_PER_STOP = 8; // keeps branching under control
const CELL_DEG = 0.005;           // about 530 m per cell around Hyderabad's latitude

function haversineMeters(lat1, lng1, lat2, lng2) {
    const R = 6371000;
    const toRad = d => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
}

function walkSeconds(meters) {
    return Math.max(MIN_WALK_SEC, Math.round((meters * DETOUR_FACTOR) / WALK_SPEED_MPS));
}

let footpathPromise = null;

function getFootpaths() {
    if (!footpathPromise) {
        footpathPromise = loadFootpaths().catch(err => {
            footpathPromise = null;
            throw err;
        });
    }
    return footpathPromise;
}

async function loadFootpaths() {
    const started = Date.now();

    const docs = await Stop.find()
        .select("stopId stopName mode location")
        .lean();

    // ---- stop table + spatial grid ----
    const stops = new Map(); // stopId -> { id, name, mode, lat, lng }
    const grid = new Map();  // "cx,cy" -> [stop, ...]

    const cellOf = (lat, lng) => [Math.floor(lng / CELL_DEG), Math.floor(lat / CELL_DEG)];

    let skipped = 0;
    for (const d of docs) {
        const coords = d.location && d.location.coordinates;
        if (!coords || coords.length !== 2) { skipped++; continue; }

        const [lng, lat] = coords;
        const stop = { id: d.stopId, name: d.stopName, mode: d.mode, lat, lng };
        stops.set(stop.id, stop);

        const [cx, cy] = cellOf(lat, lng);
        const key = `${cx},${cy}`;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(stop);
    }

    // All stops within radiusM of a point, nearest first.
    // Also used at request time for the user's origin and destination.
    function nearbyStops(lat, lng, radiusM) {
        const reach = Math.ceil(radiusM / 450); // cells to check in each direction
        const [cx, cy] = cellOf(lat, lng);
        const found = [];

        for (let dx = -reach; dx <= reach; dx++) {
            for (let dy = -reach; dy <= reach; dy++) {
                const cell = grid.get(`${cx + dx},${cy + dy}`);
                if (!cell) continue;
                for (const s of cell) {
                    const meters = haversineMeters(lat, lng, s.lat, s.lng);
                    if (meters <= radiusM) found.push({ stop: s, meters });
                }
            }
        }
        return found.sort((a, b) => a.meters - b.meters);
    }

    // ---- footpaths between stops ----
    const footpaths = new Map(); // stopId -> [{ to, meters, seconds }]
    let totalLinks = 0;
    let isolated = 0;

    for (const s of stops.values()) {
        const candidates = nearbyStops(s.lat, s.lng, RADIUS_METRO_M);
        const links = [];

        for (const { stop: t, meters } of candidates) {
            if (t.id === s.id) continue;

            // Plain bus-to-bus pairs use the tighter radius
            const limit = (s.mode === "metro" || t.mode === "metro")
                ? RADIUS_METRO_M
                : RADIUS_BUS_M;
            if (meters > limit) continue;

            links.push({ to: t.id, meters: Math.round(meters), seconds: walkSeconds(meters) });
            if (links.length >= MAX_FOOTPATHS_PER_STOP) break; // candidates are sorted
        }

        footpaths.set(s.id, links);
        totalLinks += links.length;
        if (links.length === 0) isolated++;
    }

    console.log(
        `Footpaths built: ${stops.size} stops (${skipped} skipped, no coordinates), ` +
        `${totalLinks} links, ${isolated} stops with no neighbour, ${Date.now() - started} ms`
    );

    return { stops, footpaths, nearbyStops, walkSeconds, haversineMeters };
}

module.exports = { getFootpaths };