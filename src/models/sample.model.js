const mongoose = require('mongoose');

// Esquema de las medidas obtenidas de KUNNA (subdocumento)
const measurementSchema = new mongoose.Schema({

    timestamp: {
        type: Date,
        required: true
    },

    consumption: {
        type: Number,
        required: true
    }

}, {
    _id: false
});

// Esquema de la muestra preparada para la predicción
const sampleSchema = new mongoose.Schema({

    // Información sobre el origen de los datos
    source: {
        type: String,
        default: 'KUNNA',
        required: true
    },

    deviceId: {
        type: String,
        required: true
    },

    magnitude: {
        type: String,
        required: true
    },

    metric: {
        type: String,
        required: true
    },

    // Intervalo temporal solicitado a KUNNA
    timeStart: {
        type: Date,
        required: true
    },

    timeEnd: {
        type: Date,
        required: true
    },

    // Fecha para la que se quiere realizar la predicción
    predictionDate: {
        type: Date,
        required: true
    },

    // Medidas utilizadas para generar las features
    measurements: {
        type: [measurementSchema],
        required: true,
        validate: {
            validator: values => values.length === 3,
            message: 'Expected three measurements'
        }
    },

    // Vector de características sin normalizar
    features: {
        type: [Number],
        required: true,
        validate: {
            validator: values =>
                values.length === 7 &&
                values.every(Number.isFinite),
            message: 'Expected seven finite numeric features'
        }
    },

    featureCount: {
        type: Number,
        required: true,
        enum: [7]
    }

}, {
    timestamps: true,
    collection: 'prepared_samples'
});

module.exports = mongoose.model('Sample', sampleSchema);
