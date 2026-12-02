// Servicio encargado de obtener los datos de consumo desde la API de KUNNA
// y de preparar la muestra (vector de 7 features) para el modelo.

// Tiempo máximo de espera de la respuesta de KUNNA (ms)
const KUNNA_TIMEOUT_MS = Number(process.env.KUNNA_TIMEOUT_MS) || 10000;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Calcula el rango temporal que hay que pedir a KUNNA.
 * - Si son antes de las 23:00 predecimos hoy; si es más tarde, mañana.
 * - timeEnd   = fecha objetivo (límite exclusivo: el último día incluido es el anterior).
 * - timeStart = timeEnd - 3 días (los tres días previos a la fecha objetivo).
 */
function getTimeRange(now = new Date()) {

    // Día objetivo (hoy o mañana según la hora)
    const target = new Date(now);
    if (now.getHours() >= 23) {
        target.setDate(target.getDate() + 1);
    }

    // Fecha objetivo a las 00:00 UTC
    const predictionDate = new Date(Date.UTC(
        target.getFullYear(),
        target.getMonth(),
        target.getDate()
    ));

    const end = new Date(predictionDate);
    const start = new Date(end.getTime() - 3 * DAY_MS);

    return { start, end, predictionDate };
}

/**
 * TODO 1: Llama a KUNNA (endpoint de agregación) y devuelve el JSON recibido.
 */
async function fetchKunna(timeStart, timeEnd) {

    const headers = {
        'Content-Type': 'application/json',
        'x-token-open-api': process.env.TOKEN
    };

    // Consumo diario: suma de cada día (1440 minutos) del contador
    const body = {
        time_range: {
            start: timeStart.toISOString(),
            end: timeEnd.toISOString()
        },
        aggregation: {
            operations: 'sum',
            interval_minutes: 1440,
            group_by: 'device_id'
        },
        filters: [
            { field: 'device_id', values: [process.env.KUNNA_ALIAS] },
            { field: 'magnitude', values: ['electricityfacility'] }
        ],
        export_format: 'json'
    };

    let response;

    try {
        response = await fetch(process.env.KUNNA_URL, {
            method: 'POST',
            headers: headers,
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(KUNNA_TIMEOUT_MS)
        });
    } catch (err) {
        // KUNNA no responde a tiempo -> 504
        if (err.name === 'TimeoutError' || err.name === 'AbortError') {
            const error = new Error('KUNNA did not respond in time');
            error.code = 'KUNNA_TIMEOUT';
            throw error;
        }
        // Error de red o de certificado (TLS) -> 502
        const error = new Error(`Error connecting to KUNNA: ${err.message}`);
        error.code = 'KUNNA_ERROR';
        error.cause = err;
        throw error;
    }

    if (!response.ok) {
        const error = new Error(`KUNNA_BAD_STATUS:${response.status}`);
        error.code = 'KUNNA_ERROR';
        throw error;
    }

    return await response.json();
}

/**
 * TODO 2: Transforma la respuesta de KUNNA en una lista sencilla de medidas,
 * ordenada de la más reciente a la más antigua.
 */
function processMeasurements(data) {

    // Extraer los registros de la respuesta
    const records = data?.data?.records;

    if (!Array.isArray(records)) {
        const error = new Error('KUNNA_INVALID_RESULT');
        error.code = 'KUNNA_ERROR';
        throw error;
    }

    // Transformar los registros: solo nos interesa la fecha y el consumo
    const measurements = records
        .map(record => ({
            timestamp: new Date(record.timestamp),
            consumption: Number(record.value)
        }))
        .filter(m =>
            !Number.isNaN(m.timestamp.getTime()) &&
            Number.isFinite(m.consumption)
        );

    // Ordenar cronológicamente: del más reciente al más antiguo
    measurements.sort((a, b) => b.timestamp - a.timestamp);

    // Validar que tenemos los tres días necesarios
    if (measurements.length < 3) {
        const error = new Error(
            `Expected 3 daily measurements from KUNNA, received ${measurements.length}`
        );
        error.code = 'KUNNA_ERROR';
        throw error;
    }

    // Devolver las tres medidas más recientes
    return measurements.slice(0, 3);
}

/**
 * TODO 3: Construye el vector de 7 features en el orden del contrato:
 * [consumo_t, consumo_t-1, consumo_t-2, hora, dia_semana, mes, dia_mes]
 * Las fechas se pasan a la numeración que usó Python/Pandas al entrenar.
 */
function buildFeatures(measurements, predictionDate) {

    const consumo_t = measurements[0].consumption;
    const consumo_t_1 = measurements[1].consumption;
    const consumo_t_2 = measurements[2].consumption;

    // Hora 0-23 (igual en JS y Python)
    const hora = predictionDate.getUTCHours();

    // JS: domingo = 0 ; Pandas: lunes = 0  -> desplazamos
    const dia_semana = (predictionDate.getUTCDay() + 6) % 7;

    // JS: meses 0-11 ; Pandas: 1-12
    const mes = predictionDate.getUTCMonth() + 1;

    // Día del mes 1-31 (igual en ambos)
    const dia_mes = predictionDate.getUTCDate();

    return [
        consumo_t,
        consumo_t_1,
        consumo_t_2,
        hora,
        dia_semana,
        mes,
        dia_mes
    ];
}

/**
 * Adquiere y prepara una muestra completa para guardarla y predecir.
 * (Antes se llamaba getFeatures()).
 */
async function acquireSample() {

    // Rango temporal que vamos a pedir
    const timeRange = getTimeRange();

    // TODO 1: Obtener los datos desde KUNNA
    const data = await fetchKunna(timeRange.start, timeRange.end);

    // TODO 2: Procesar los datos recibidos
    const measurements = processMeasurements(data);
    console.log('Medidas procesadas:', measurements);

    // TODO 3: Construir el vector de siete features
    const features = buildFeatures(measurements, timeRange.predictionDate);
    console.log('Features:', features);

    // TODO 4: Devolver la muestra completa
    return {
        source: 'KUNNA',
        deviceId: process.env.KUNNA_ALIAS,
        magnitude: 'electricityfacility',
        metric: 'kWh',
        timeStart: timeRange.start,
        timeEnd: timeRange.end,
        predictionDate: timeRange.predictionDate,
        measurements: measurements,
        features: features,
        featureCount: features.length
    };
}

module.exports = {
    acquireSample,
    getTimeRange,
    processMeasurements,
    buildFeatures
};
