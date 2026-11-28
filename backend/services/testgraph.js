// test-graph.js
const mongoose = require("mongoose");
require("dotenv").config({
    path: require("path").resolve(__dirname, "../.env")
});
const { getGraph, firstAtOrAfter, toSeconds, toTimeString } = require("./loadGraph");

(async () => {
    await mongoose.connect(process.env.MONGODB_URI);
    const { adj, routesAt } = await getGraph();

    const stop = "bus_RgqMpbyP";
    const groups = routesAt.get(stop);
    console.log("Route groups at stop:", groups.size);

    for (const [key, list] of groups) {
        const e = firstAtOrAfter(list, toSeconds("08:00:00"));
        if (e) console.log(key, "->", toTimeString(e.dep), "next edge on trip:", e.next?.to);
    }

    await mongoose.disconnect();
})();