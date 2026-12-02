const kunnaService = require(
    '../services/kunna.service'
);

const sampleService = require(
    '../services/sample.service'
);

function health(req, res) {

    res.status(200).json({
        status: 'ok',
        service: 'acquisition-service'
    });
}

async function createSample(req, res) {

    try {

        // Obtener la muestra completa desde KUNNA
        const sampleData = await kunnaService.acquireSample();

        // Almacenar la muestra en MongoDB
        const sample = await sampleService.saveSample(sampleData);

        // Construir la respuesta según el contrato
        res.status(201).json({
            dataId: sample._id,
            features: sample.features,
            featureCount: sample.featureCount,
            createdAt: sample.createdAt
        });

    } catch (error) {

        console.error(error);

        // KUNNA no responde a tiempo
        if (error.code === 'KUNNA_TIMEOUT') {
            return res.status(504).json({
                message: error.message
            });
        }

        // Error o respuesta inválida de la API externa
        if (error.code === 'KUNNA_ERROR') {
            return res.status(502).json({
                message: error.message
            });
        }

        // Error al procesar o guardar en MongoDB
        res.status(500).json({
            message: 'Internal server error'
        });
    }
}

module.exports = {
    health,
    createSample
};
