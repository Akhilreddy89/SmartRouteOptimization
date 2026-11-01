const {Edges } = require("../models");
const mongoose = require("mongoose");
require("dotenv").config();

const connectionUri = process.env.MONGODB_URI;

if (!connectionUri) {
    console.error("Set MONGODB_URI before running this script.");
    process.exit(1);
}

async function buildAdjacencyList() {
    const adjList = new Map();

    try {
        await mongoose.connect(connectionUri);

        const cursor = Edges.find().cursor();

        for await (const edge of cursor) {
            if (!adjList.has(edge.fromStopId)) {
                adjList.set(edge.fromStopId, []);
            }

            adjList.get(edge.fromStopId).push({
                toStopId: edge.toStopId,
                mode: edge.mode,
                durationMinutes: edge.durationMinutes,
                tripId: edge.tripId,
                routeId: edge.routeId,
                departureTime: edge.departureTime,
                arrivalTime: edge.arrivalTime
            });
        }

        console.log("Successfully built adjacency list");

        return adjList;

    } catch (err) {
        console.error("Error building adjacency list:", err);
        throw err;

    } finally {
        await mongoose.disconnect();
    }
}

module.exports = buildAdjacencyList;