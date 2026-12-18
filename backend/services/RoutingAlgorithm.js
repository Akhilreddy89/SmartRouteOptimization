// Draft 1 - Basic Dijkstra
// Single route using duration-based weights

const mongoose = require("mongoose");
require("dotenv").config({
    path: require("path").resolve(__dirname, "../.env"),
});
const {
    getGraph,
    firstAtOrAfter,
    toSeconds,
    toTimeString,
} = require("./loadGraph.js");
const { getFootpaths } = require("./loadFootpaths.js");

const source = "bus_RgqMpbyP";
const destination = "bus_U3va4YT2";
const MAX_WALK_SECONDS = 300;
const TRANSFER_PENALTY = 0; // seconds, start at 0
const WALK_PENALTY = 0; // per second walked, start at 0

// score = time elapsed since you left
//       + transfer penalty × number of transfers
//       + walking penalty × walking time
class MinHeap {
    constructor() {
        this.arr = [];
    }
    get size() {
        return this.arr.length;
    }

    static less(x, y) {
        return (
            x.score < y.score ||
            (x.score === y.score && x.arrivalTime < y.arrivalTime)
        );
    } //explain how the score is coming here
    // static less(x, y) {
    //     return x.arrivalTime < y.arrivalTime;
    // }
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
    const { footpaths } = await getFootpaths();

    if (!adjList.has(source) || !adjList.has(destination)) {
        throw new Error("Source or destination stop not found");
    }

    const arrivalTimes = new Map();
    const bestScores = new Map();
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
    bestScores.set(`${source}_${null}`, 0);

    //Initialization of Minheap
    const tripId = null;
    const heap = new MinHeap();
    heap.push({
        stopId: source,
        arrivalTime: startTime,
        tripId,
        walked_Seconds: 0,
        score: 0,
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
        const walked = current.walked_Seconds;

        if (currentStop === null) break;
        //stale-entry check

        const currentStateKey = `${currentStop}_${currentTripId}`;

        if (current.score !== bestScores.get(currentStateKey)) {
            continue;
        }
        if (currentStop === destination) {
            destinationStateKey = `${currentStop}_${currentTripId}`;
            destinationArrival = currentArrival;
            break;
        }

        // walking edge
        if (currentTripId !== "WALK") {
            const walkEdges = footpaths.get(currentStop) || [];
            for (const walk of walkEdges) {
                if (walked + walk.seconds > MAX_WALK_SECONDS) continue;
                const newArrival = currentArrival + walk.seconds;
                const neighbour_to = walk.to;
                const neighbourWalk_tripId = "WALK";
                const newScore = current.score + walk.seconds * (WALK_PENALTY + 1);
                const nextStateKey = `${neighbour_to}_${neighbourWalk_tripId}`;

                if (
                    !bestScores.has(nextStateKey) ||
                    newScore < bestScores.get(nextStateKey)
                ) {
                    arrivalTimes.set(nextStateKey, newArrival);
                    bestScores.set(nextStateKey, newScore);
                    parent.set(nextStateKey, {
                        fromStateKey: `${currentStop}_${currentTripId}`,
                        edge: {
                            from: currentStop,
                            to: neighbour_to,
                            mode: "walk",
                            tripId: "WALK",
                            dep: currentArrival,
                            arr: newArrival,
                            meters: walk.meters,
                            seconds: walk.seconds,
                        },
                    });
                    heap.push({
                        stopId: neighbour_to,
                        arrivalTime: newArrival,
                        tripId: neighbourWalk_tripId,
                        walked_Seconds: walked + walk.seconds,
                        score: newScore,
                    });
                }
            }
        }

        //adjacency list
        const neighbours = adjList.get(currentStop) || [];

        for (const edge of neighbours) {
            const neighbour_to = edge.to;
            const neighbour_tripId = edge.tripId;
            let transferBuffer = 0;
            let transfer = false;
            const edgeDeparture = edge.dep;
            const edgeArrival = edge.arr;

            if (
                currentTripId !== null &&
                currentTripId !== edge.tripId &&
                currentTripId !== "WALK"
            ) {
                transferBuffer += 120;
                transfer = true;
            }
            // Cannot catch a bus that has already departed
            if (edgeDeparture < currentArrival + transferBuffer) continue;

            // Ignore invalid schedule data
            if (edgeArrival < edgeDeparture) continue;
            const newScore =
                current.score +
                (edgeArrival - currentArrival) +
                (transfer ? TRANSFER_PENALTY : 0);
            const nextStateKey = `${neighbour_to}_${neighbour_tripId}`;

            if (
                !bestScores.has(nextStateKey) ||
                newScore < bestScores.get(nextStateKey)
            ) {
                arrivalTimes.set(nextStateKey, edgeArrival);
                bestScores.set(nextStateKey, newScore);
                parent.set(nextStateKey, {
                    fromStateKey: `${currentStop}_${currentTripId}`,
                    edge: {
                        ...edge,
                        from: currentStop,
                        to: neighbour_to
                    }
                });
                heap.push({
                    stopId: neighbour_to,
                    arrivalTime: edgeArrival,
                    tripId: neighbour_tripId,
                    walked_Seconds: walked,
                    score: newScore,
                });
            }
        }
    }

    return {
        arrivalTimes,
        parent,
        startTime,
        destinationStateKey,
        destinationArrival,
    };
}

function reconstructRoute(source, destinationStateKey, parent) {
    const sourceStateKey = `${source}_null`;
    const route = [];
    let currentStateKey = destinationStateKey;

    while (currentStateKey !== sourceStateKey) {
        const previous = parent.get(currentStateKey);

        if (!previous) return null;

        route.push(previous.edge);

        currentStateKey = previous.fromStateKey;
    }

    route.reverse();
    const sequence = [];

    
    for (const edge of route) {

        const last = sequence[sequence.length - 1];

        // Merge only consecutive transit edges of the same trip
        if (
            last &&
            edge.mode !== "walk" &&
            last.mode !== "walk" &&
            last.tripId === edge.tripId
        ) {

            last.to = edge.to;
            last.arr = edge.arr;

            last.durationMinutes =
                (last.arr - last.dep) / 60;

        } else {

            sequence.push({
                ...edge,
                durationMinutes: (edge.arr - edge.dep) / 60
            });
        }
    }

    return sequence;
}
async function findRoute() {
    await mongoose.connect(process.env.MONGODB_URI);
    try {
        const departureTime = "08:00:00";

        const result = await dijkstra(source, destination, departureTime);

        if (result.destinationArrival === Infinity) {
            console.log("No feasible route found");
            return;
        }

        const totalDuration = result.destinationArrival - result.startTime;
        console.log("Expected arrival:", toTimeString(result.destinationArrival));
        console.log(
            "Total journey duration:",
            (totalDuration / 60).toFixed(2),
            "minutes",
        );

        const route = reconstructRoute(
            source,
            result.destinationStateKey,
            result.parent,
        );

        console.log("\n========== OPTIMAL ROUTE ==========\n");

        route.forEach((edge, index) => {
            console.log("Actual edge:", edge);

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

findRoute().catch((err) => {
    console.error("Routing error:", err.message);
});
