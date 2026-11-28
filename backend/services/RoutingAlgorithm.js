// Draft 1 - Basic Dijkstra
// Single route using duration-based weights

const buildAdjacencyList = require("./loadGraph.js");

const source = "bus_RgqMpbyP";
const destination = "bus_8i4V23bl";


async function dijkstra(source, destination, departureTime) {

    const adjList = await buildAdjacencyList();

    if (!adjList.has(source) || !adjList.has(destination)) {
        throw new Error("Source or destination stop not found");
    }

    const arrivalTimes = new Map();
    const visited = new Set();
    const parent = new Map();

    const startTime = timeToMinutes(departureTime);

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

            const neighbour = edge.toStopId;

            if (visited.has(neighbour)) continue;

            const edgeDeparture = timeToMinutes(edge.departureTime);
            const edgeArrival = timeToMinutes(edge.arrivalTime);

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
            departureTime: previous.edge.departureTime,
            arrivalTime: previous.edge.arrivalTime,
            durationMinutes: previous.edge.durationMinutes
        });

        currentStop = previous.fromStopId;
    }

    return path.reverse();
}

async function findRoute() {

    const departureTime = "08:00:00";

    const result = await dijkstra(
        source,
        destination,
        departureTime
    );

    const destinationArrival = result.arrivalTimes.get(destination);

    console.log("Source:", source);
    console.log("Destination:", destination);
    console.log("Departure time:", departureTime);

    if (destinationArrival === Infinity) {
        console.log("No feasible route found");
        return;
    }

    const totalDuration = destinationArrival - result.startTime;

    console.log("Expected arrival:", minutesToTime(destinationArrival));
    console.log("Total journey duration:", totalDuration.toFixed(2), "minutes");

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
        console.log("Departure:", edge.departureTime);
        console.log("Arrival:", edge.arrivalTime);
        console.log("Duration:", edge.durationMinutes);
        console.log("--------------------------------");
    });
}

findRoute().catch(err => {
    console.error("Routing error:", err.message);
});








function timeToMinutes(time) {
    const [hours, minutes, seconds] = time.split(":").map(Number);

    return hours * 60 + minutes + seconds / 60;
}

function minutesToTime(totalMinutes) {
    const totalSeconds = Math.round(totalMinutes * 60);

    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    return [
        String(hours).padStart(2, "0"),
        String(minutes).padStart(2, "0"),
        String(seconds).padStart(2, "0")
    ].join(":");
}