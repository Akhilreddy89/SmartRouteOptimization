
const mongoose = require("mongoose");
require("dotenv").config({
    path: require("path").resolve(__dirname, "../.env")
});
const { getFootpaths } = require("./loadFootpaths");

(async () => {
    await mongoose.connect(process.env.MONGODB_URI);
    const { stops, footpaths } = await getFootpaths();

    // Pick a metro station and look at what it connects to
    const metro = [...stops.values()].find(s => s.mode === "metro");
    console.log("Metro stop:", metro.name);

    for (const link of footpaths.get(metro.id)) {
        const t = stops.get(link.to);
        console.log(`  -> ${t.name} (${t.mode}) ${link.meters} m, ${link.seconds} s`);
    }

    await mongoose.disconnect();
})();
