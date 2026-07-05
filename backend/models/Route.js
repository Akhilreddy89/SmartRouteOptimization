const mongoose = require('mongoose');

const routeSchema = new mongoose.Schema({
  routeId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  routeShortName: {
    type: String, 
    required: true
  },
  mode: {
    type: String,
    enum: ['bus', 'metro'],
    required: true
  },
  agency: {
    type: String,
    required: true
  }
});

module.exports = mongoose.model('Route', routeSchema);