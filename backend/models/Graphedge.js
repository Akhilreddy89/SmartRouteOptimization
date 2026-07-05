const mongoose = require('mongoose');

const graphEdgeSchema = new mongoose.Schema({
  fromStopId: {
    type: String,
    required: true,
    index: true
  },
  toStopId: {
    type: String,
    required: true,
    index: true
  },
  mode: {
    type: String,
    enum: ['bus', 'metro', 'walk', 'cab'],
    required: true
  },
  tripId: {
    type: String,
    default: null
  },
   routeId: {
    type: String,
    default: null
  },
  departureTime: {
    type: String,
    default: null
  },
  arrivalTime: {
    type: String,
    default: null
  },
  durationMinutes: {
    type: Number,
    // required: true
  },
  estimatedCost: {
    type: Number,
    // required: true
  }
});

graphEdgeSchema.index({ fromStopId: 1, mode: 1, departureTime: 1 });

module.exports =
  mongoose.models.GraphEdge ||
  mongoose.model("GraphEdge", graphEdgeSchema);