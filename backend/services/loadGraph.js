// services/loadGraph.js
//It is used as a utility for searching , Time Conversion ,Adj list and Route groups
const { Edges } = require("../models");

function toSeconds(t) {
    const [h, m, s] = t.split(":").map(Number);
    return h * 3600 + m * 60 + (s || 0);
}

function toTimeString(sec) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.round(sec % 60);
    return [h, m, s].map(n => String(n).padStart(2, "0")).join(":");
}

// First edge in a departure-sorted list with dep >= time (binary search)
function firstAtOrAfter(list, time) {
    let lo = 0, hi = list.length;
    while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (list[mid].dep < time) lo = mid + 1;
        else hi = mid;
    }
    return lo < list.length ? list[lo] : null;
}

let graphPromise = null;

function getGraph() {
    if (!graphPromise) {
        graphPromise = loadGraph().catch(err => {
            graphPromise = null; // allow a retry after a failure
            throw err;
        });
    }
    return graphPromise;
}

async function loadGraph() {
    const started = Date.now();

    const adj = new Map();        // stopId -> edges sorted by dep
    const tripEdgeAt = new Map(); // "tripId|fromStopId" -> edge (temporary)
    let total = 0, dropped = 0, noRoute = 0;

    const cursor = Edges.find()
        .select("fromStopId toStopId mode routeId tripId departureTime arrivalTime")
        .lean()
        .cursor({ batchSize: 5000 });

    for await (const e of cursor) {
        total++;

        const dep = toSeconds(e.departureTime);
        const arr = toSeconds(e.arrivalTime);
        if (arr < dep) { dropped++; continue; }

        if (!e.routeId) noRoute++;

        const edge = {
            from: e.fromStopId,
            to: e.toStopId,
            mode: e.mode,
            routeId: e.routeId || e.tripId, // fallback keeps trips separate, never merges them
            tripId: e.tripId,
            dep,
            arr,
            next: null // the following edge on the same trip
        };

        if (!adj.has(edge.from)) adj.set(edge.from, []);
        adj.get(edge.from).push(edge);
        tripEdgeAt.set(`${edge.tripId}|${edge.from}`, edge);
    }

    // Terminal stops (only ever a destination) must exist as keys
    for (const list of Array.from(adj.values())) {
        for (const edge of list) {
            if (!adj.has(edge.to)) adj.set(edge.to, []);
        }
    }

    // Link each edge to the next edge of the same trip
    for (const list of adj.values()) {
        for (const edge of list) {
            edge.next = tripEdgeAt.get(`${edge.tripId}|${edge.to}`) || null;
        }
    }
    tripEdgeAt.clear();

    // Sort by departure, then group by route and direction at each stop
    const routesAt = new Map(); // stopId -> Map("routeId|toStopId" -> edges sorted by dep)

    for (const [stopId, list] of adj) {
        list.sort((a, b) => a.dep - b.dep);

        const groups = new Map();
        for (const edge of list) {
            const key = `${edge.routeId}|${edge.to}`;
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(edge); // stays sorted because list is sorted
        }
        routesAt.set(stopId, groups);
    }

    console.log(
        `Graph loaded: ${adj.size} stops, ${total - dropped} edges, ` +
        `${dropped} dropped (arrival < departure), ${noRoute} without routeId, ` +
        `${Date.now() - started} ms`
    );

    return { adj, routesAt };
}

module.exports = { getGraph, firstAtOrAfter, toSeconds, toTimeString };