const mongoose = require('mongoose');

const routeStopSequenceSchema = new mongoose.Schema({
  routeId: {
    type: String,
    required: true,
    index: true
  },
  direction: {
    type: Number,
    required: true
  },
  mode: {
    type: String,
    enum: ['bus', 'metro'],
    required: true
  },
  stops: [
    {
      stopId: { type: String, required: true },
      stopSequence: { type: Number, required: true }
    }
  ]
});

routeStopSequenceSchema.index({ routeId: 1, direction: 1 }, { unique: true });

module.exports = mongoose.model('RouteStopSequence', routeStopSequenceSchema);