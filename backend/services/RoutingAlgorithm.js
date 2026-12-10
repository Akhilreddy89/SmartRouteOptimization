// Draft 1 - Basic Dijkstra
// Single route using duration-based weights
// Version 1 - earliest arrival (no walking, no transfer buffer)
const mongoose = require("mongoose");
require("dotenv").config({
    path: require("path").resolve(__dirname, "../.env")
});
const { getGraph, firstAtOrAfter, toSeconds, toTimeString } = require("./loadGraph.js");

const source = "bus_jNMgv2Al";
const destination = "bus_hRpx46aJ";

// score = time elapsed since you left
//       + transfer penalty × number of transfers
//       + walking penalty × walking time
class MinHeap {
    constructor() {
        this.arr = [];
    }
    get size() { return this.arr.length; }

    // static less(x, y) { return x.score < y.score || (x.score === y.score && x.arr < y.arr); } //explain how the score is coming here
    static less(x, y) {
        return x.arrivalTime < y.arrivalTime;
    }
    push(item) {
        //for the time comparision we need to change number comaparision
        //now check it with its parent
        //repeatation till the condition is false
        const arr = this.arr;
        arr.push(item);
        let num = arr.length - 1;

        while (num > 0) {

            let parent = Math.floor((num - 1) / 2);

            if (!MinHeap.less(arr[num], arr[parent])) {
                break;
            }
            [arr[parent], arr[num]] = [arr[num], arr[parent]];
            num = parent;
        }
    }
    pop() {

        const arr = this.arr;
        if (arr.length === 0) return null;
        const top = arr[0];
        let last = arr.pop();

        if (arr.length) {
            arr[0] = last;
            let root = 0;

            //compare it with left child and right child
            while (true) {

                let left = 2 * root + 1;
                let right = 2 * root + 2;
                let smallest = root;

                if (left < arr.length && MinHeap.less(arr[left], arr[smallest])) {
                    smallest = left;
                }
                if (right < arr.length && MinHeap.less(arr[right], arr[smallest])) {
                    smallest = right;
                }
                if (smallest === root) {
                    break;
                }
                [arr[root], arr[smallest]] = [arr[smallest], arr[root]];
                root = smallest;

            }
        }
        return top;
    }

}


async function dijkstra(source, destination, departureTime) {
    const { adj: adjList } = await getGraph();

    if (!adjList.has(source) || !adjList.has(destination)) {
        throw new Error("Source or destination stop not found");
    }

    const arrivalTimes = new Map();
    // const visited = new Set();
    const parent = new Map();
    let destinationStateKey = null;
    let destinationArrival = Infinity;
    const startTime = toSeconds(departureTime);

    // Initialize arrival times
    // for (const stopId of adjList.keys()) {
    //     arrivalTimes.set(stopId, Infinity);
    // }

    arrivalTimes.set(`${source}_${null}`, startTime);
    //Initialization of Minheap
    const tripId = null;
    const heap = new MinHeap();
    heap.push({
        stopId: source,
        arrivalTime: startTime,
        tripId
    });

    while (heap.size > 0) {

        //Stage 2 
        //Changing Earliest Arrival with the heap concept (reducing O(n) for searching to O(log n) using minHeap)

        // Find unvisited stop with earliest arrival
        //Need to store all arrivaltimes in minheap and get stopid with earliest arrival
        //lazy insertion technique so removed visited set

        const current = heap.pop();

        if (current === null) break;

        const currentStop = current.stopId;
        const currentArrival = current.arrivalTime;
        const currentTripId = current.tripId;

        if (currentStop === null) break;

        if (currentArrival !== arrivalTimes.get(`${currentStop}_${currentTripId}`)) {
            continue;
        }
        if (currentStop === destination) {
            destinationStateKey = `${currentStop}_${currentTripId}`;
            destinationArrival = currentArrival;
            break;
        }


        //adjacency list
        const neighbours = adjList.get(currentStop) || [];

        for (const edge of neighbours) {

            const neighbour_to = edge.to;
            const neighbour_tripId = edge.tripId;
            let transferBuffer = 0;

            const edgeDeparture = edge.dep;
            const edgeArrival = edge.arr;

            if (currentTripId !== null && (currentTripId !== edge.tripId)) {
                transferBuffer += 120;
            }
            // Cannot catch a bus that has already departed
            if (edgeDeparture < currentArrival + transferBuffer) continue;

            // Ignore invalid schedule data
            if (edgeArrival < edgeDeparture) continue;

            const nextStateKey = `${neighbour_to}_${neighbour_tripId}`;

            if (!arrivalTimes.has(nextStateKey) || edgeArrival < arrivalTimes.get(nextStateKey)) {

                arrivalTimes.set(nextStateKey, edgeArrival);

                parent.set(nextStateKey, {
                    fromStateKey: `${currentStop}_${currentTripId}`,
                    edge: edge
                });
                heap.push({
                    stopId: neighbour_to,
                    arrivalTime: edgeArrival,
                    tripId: neighbour_tripId
                });
            }
        }
    }

    return { arrivalTimes, parent, startTime, destinationStateKey, destinationArrival };
}


function reconstructRoute(source, destinationStateKey, parent) {

    const sourceStateKey = `${source}_null`;
    const route = [];
    let currentStateKey = destinationStateKey;

    while (currentStateKey !== sourceStateKey) {

        const previous = parent.get(currentStateKey);

        if (!previous) return null;

        route.push(
            previous.edge
        );

        currentStateKey = previous.fromStateKey;
    }

    route.reverse();
    const sequence = [];

    for (const edge of route) {

        const last = sequence[sequence.length - 1];

        if (last && last.tripId === edge.tripId) {

            last.toStopId = edge.toStopId;
            last.arrivalTime = edge.arrivalTime;

            last.durationMinutes =
                (last.arrivalTime - last.departureTime) / 60;

        } else {
            sequence.push({ ...edge });
        }
    }

    return sequence;
}


async function findRoute() {
    await mongoose.connect(process.env.MONGODB_URI);
    try {

        const departureTime = "08:00:00";

        const result = await dijkstra(
            source,
            destination,
            departureTime,
        );


        if (result.destinationArrival === Infinity) {
            console.log("No feasible route found");
            return;
        }

        const totalDuration = result.destinationArrival - result.startTime;
        console.log("Expected arrival:", toTimeString(result.destinationArrival));
        console.log("Total journey duration:", (totalDuration / 60).toFixed(2), "minutes");


        const route = reconstructRoute(
            source,
            result.destinationStateKey,
            result.parent

        );

        console.log("\n========== OPTIMAL ROUTE ==========\n");

        route.forEach((edge, index) => {
            console.log("Actual edge:", edge);
            console.log("Edge properties:", Object.keys(edge));

            console.log(`Step ${index + 1}`);
            console.log("From:", edge.from);
            console.log("To:", edge.to);
            console.log("Mode:", edge.mode);
            console.log("Trip:", edge.tripId);
            console.log("Departure:", toTimeString(edge.dep));
            console.log("Arrival:", toTimeString(edge.arr));
            console.log("Duration:", ((edge.arr - edge.dep) / 60).toFixed(1), "min");
            console.log("--------------------------------");
        });
    } finally {
        await mongoose.disconnect();
    }
}

findRoute().catch(err => {
    console.error("Routing error:", err.message);
});





