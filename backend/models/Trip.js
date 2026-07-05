
const mongoose = require('mongoose');

const tripSchema = new mongoose.Schema({
  tripId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  routeId: {
    type: String,
    required: true,
    index: true
  },
  tripShortName: String,
  serviceId: {
    type: String,
    default: 'DAILY',
    index: true
  },
  mode: {
    type: String,
    enum: ['bus', 'metro'],
    required: true
  },
  isClone: {
    type: Boolean,
    default: false
  }
});

module.exports = mongoose.model('Trip', tripSchema);