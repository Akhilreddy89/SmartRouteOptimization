// Draft 1 - Basic Dijkstra
// Single route using duration-based weights
// Version 1 - earliest arrival (no walking, no transfer buffer)
const mongoose = require("mongoose");
require("dotenv").config({
    path: require("path").resolve(__dirname, "../.env")
});
const { getGraph,firstAtOrAfter,toSeconds,toTimeString } = require("./loadGraph.js");

const source = "bus_RgqMpbyP";
const destination = "bus_8i4V23bl";


async function dijkstra(source, destination, departureTime) {
    const {adj:adjList} = await getGraph();

    if (!adjList.has(source) || !adjList.has(destination)) {
        throw new Error("Source or destination stop not found");
    }

    const arrivalTimes = new Map();
    const visited = new Set();
    const parent = new Map();

    const startTime = toSeconds(departureTime);

    // Initialize arrival times
    for (const stopId of adjList.keys()) {
        arrivalTimes.set(stopId, Infinity);
    }

    arrivalTimes.set(source, startTime);

    while (true) {

        let currentStop = null;
        let earliestArrival = Infinity;

        // Find unvisited stop with earliest arrival
        for (const [stopId, arrivalTime] of arrivalTimes) {

            if (!visited.has(stopId) && arrivalTime < earliestArrival) {
                earliestArrival = arrivalTime;
                currentStop = stopId;
            }
        }

        if (currentStop === null) break;
        if (currentStop === destination) break;

        visited.add(currentStop);

        const neighbours = adjList.get(currentStop) || [];

        for (const edge of neighbours) {

            const neighbour = edge.to;

            if (visited.has(neighbour)) continue;

            const edgeDeparture = edge.dep;
            const edgeArrival = edge.arr;

            // Cannot catch a bus that has already departed
            if (edgeDeparture < earliestArrival) continue;

            // Ignore invalid schedule data
            if (edgeArrival < edgeDeparture) continue;

            if (edgeArrival < arrivalTimes.get(neighbour)) {

                arrivalTimes.set(neighbour, edgeArrival);

                parent.set(neighbour, {
                    fromStopId: currentStop,
                    edge: edge
                });
            }
        }
    }

    return { arrivalTimes, parent, startTime };
}

function reconstructRoute(source, destination, parent) {

    const path = [];
    let currentStop = destination;

    while (currentStop !== source) {

        const previous = parent.get(currentStop);

        if (!previous) {
            return null; // No route found
        }

        path.push({
            fromStopId: previous.fromStopId,
            toStopId: currentStop,
            mode: previous.edge.mode,
            tripId: previous.edge.tripId,
            routeId: previous.edge.routeId,
            departureTime: previous.edge.dep,
            arrivalTime: previous.edge.arr,
            durationMinutes: (previous.edge.arr-previous.edge.dep)/60,
        });

        currentStop = previous.fromStopId;
    }

    return path.reverse();
}

async function findRoute() {
    await mongoose.connect(process.env.MONGODB_URI);
    try {

        const departureTime = "08:00:00";

        const result = await dijkstra(
            source,
            destination,
            departureTime
        );

        const destinationArrival = result.arrivalTimes.get(destination);


        if (destinationArrival === Infinity) {
            console.log("No feasible route found");
            return;
        }

        const totalDuration = destinationArrival - result.startTime;
        console.log("Expected arrival:", toTimeString(destinationArrival));
        console.log("Total journey duration:", (totalDuration / 60).toFixed(2), "minutes");


        const route = reconstructRoute(
            source,
            destination,
            result.parent
        );

        console.log("\n========== OPTIMAL ROUTE ==========\n");

        route.forEach((edge, index) => {

            console.log(`Step ${index + 1}`);
            console.log("From:", edge.fromStopId);
            console.log("To:", edge.toStopId);
            console.log("Mode:", edge.mode);
            console.log("Trip:", edge.tripId);
            console.log("Departure:", toTimeString(edge.departureTime));
            console.log("Arrival:", toTimeString(edge.arrivalTime));
            console.log("Duration:", edge.durationMinutes.toFixed(1), "min");
            console.log("--------------------------------");
        });
    }finally{
         await mongoose.disconnect();
    }
}

findRoute().catch(err => {
    console.error("Routing error:", err.message);
});





