const mongoose = require('mongoose');

const stopSchema = new mongoose.Schema({
  stopId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  stopName: {
    type: String,
    required: true
  },
  mode: {
    type: String,
    enum: ['bus', 'metro'],
    required: true
  },
  location: {
    type: { type: String, enum: ['Point'], default: 'Point' },
    coordinates: {
      type: [Number], // [lng, lat] — GeoJSON order, NOT lat/lng
      required: true
    }
  }
});
stopSchema.index({ location: '2dsphere' });

module.exports = mongoose.model('Stop', stopSchema);