const { Edges, Trips } = require("../models");

async function loadGraph() {
    const started = Date.now();

    // ---- trip -> route lookup (edges don't store routeId) ----
    const tripInfo = new Map(); // tripId -> { routeId, isClone }
    const tripDocs = await Trips.find().select("tripId routeId isClone").lean();
    for (const t of tripDocs) {
        tripInfo.set(t.tripId, { routeId: t.routeId, isClone: !!t.isClone });
    }

    const adj = new Map();
    const tripEdgeAt = new Map();
    let total = 0, dropped = 0, noTrip = 0, lateTotal = 0, lateClone = 0;

    const cursor = Edges.find()
        .select("fromStopId toStopId mode tripId departureTime arrivalTime")
        .lean()
        .cursor({ batchSize: 5000 });

    for await (const e of cursor) {
        total++;

        const dep = toSeconds(e.departureTime);
        const arr = toSeconds(e.arrivalTime);
        if (arr < dep) { dropped++; continue; }

        const info = tripInfo.get(e.tripId);
        if (!info) noTrip++;

        // Diagnostic for the strange 42:39:23-style times
        if (dep >= 30 * 3600) {
            lateTotal++;
            if (info && info.isClone) lateClone++;
        }

        const edge = {
            from: e.fromStopId,
            to: e.toStopId,
            mode: e.mode,
            routeId: info ? info.routeId : e.tripId, // fallback keeps trips separate, never merges them
            tripId: e.tripId,
            dep,
            arr,
            next: null
        };

        if (!adj.has(edge.from)) adj.set(edge.from, []);
        adj.get(edge.from).push(edge);
        tripEdgeAt.set(`${edge.tripId}|${edge.from}`, edge);
    }

    // ... everything after this point stays exactly as before ...

    console.log(
        `Graph loaded: ${adj.size} stops, ${total - dropped} edges, ${dropped} dropped, ` +
        `${noTrip} edges with no matching trip, ` +
        `${lateTotal} edges departing after 30:00 (${lateClone} on clone trips), ` +
        `${Date.now() - started} ms`
    );
    return { adj, routesAt };
}