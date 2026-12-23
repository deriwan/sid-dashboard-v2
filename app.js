'use strict';

// =====================================================
// HX01 INDUSTRIAL INTELLIGENCE DASHBOARD
// VERSION 2.1
// =====================================================


// =====================================================
// 1. GENERAL CONFIGURATION
// =====================================================

const VERSION = "2.1";

const REFRESH_INTERVAL = 2000;
const FRESH_DATA_LIMIT = 15000;

const $ = selector =>
    document.querySelector(selector);

const all = selector =>
    [...document.querySelectorAll(selector)];

const main = $("main");

const icon = name => `
    <svg class="icon"
         viewBox="0 0 24 24"
         aria-hidden="true">
        ${icons[name] || ""}
    </svg>
`;

const pages = [
    "Overview",
    "Process Monitoring",
    "Motor & VFD",
    "Digital Power Meter",
    "Historical Analytics",
    "System Information"
];

const glyphs = [
    "LayoutDashboard",
    "Activity",
    "Cpu",
    "Zap",
    "ChartNoAxesCombined",
    "Info"
];

const symbols = [
    "Thermometer",
    "Droplets",
    "Gauge",
    "Waves",
    "Cpu",
    "Activity",
    "Zap",
    "Cable",
    "Activity",
    "Signal"
];

const phases = [
    "#0891b2",
    "#4266d4",
    "#8760b8",
    "#aa632b"
];

const ids = sensors.map((sensor, index) => index);

const series = new Map();

let page = 0;
let latest = {};
let api = "Checking API";

let timer;
let job;
let historyJob;

let revision = 0;
let filterPage = 1;

let query = "";
let lastFetch = "";


// =====================================================
// 2. DATE AND TIME
// =====================================================

const clock = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kuala_Lumpur",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
});

const day = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kuala_Lumpur",
    day: "2-digit",
    month: "short",
    year: "numeric"
});

function stamp(timestamp) {

    if (!Number.isFinite(timestamp)) {
        return "—";
    }

    return day.format(timestamp)
        + " · "
        + clock.format(timestamp);

}

function now() {

    $("time").textContent =
        stamp(Date.now()) + " MYT";

}

function parseTimestamp(timestamp) {

    if (typeof timestamp !== "string") {
        return NaN;
    }

    let value = timestamp.trim().replace(" ", "T");

    if (!/(Z|[+-]\d\d:?\d\d)$/i.test(value)) {
        value += "Z";
    }

    return Date.parse(value);

}


// =====================================================
// 3. SENSOR DATA VALIDATION
// =====================================================

function number(value) {

    if (
        !["string", "number"].includes(typeof value) ||
        String(value).trim() === ""
    ) {
        return null;
    }

    const result = Number(value);

    return Number.isFinite(result)
        ? result
        : null;

}

function binary(index) {

    return index === 4 || index === 9;

}

function fmt(index, value) {

    if (value == null) {
        return "—";
    }

    // Motor status

    if (index === 4) {

        if (value === 1) return "ON";
        if (value === 0) return "OFF";

        return "Unknown";

    }

    // DPM data validity

    if (index === 9) {

        if (value === 1) return "Valid";
        if (value === 0) return "Invalid";

        return "Unknown";

    }

    return value.toFixed(sensors[index][3]);

}

function fresh(index) {

    const age = Date.now() - latest[index]?.t;

    return (
        api === "Available" &&
        Number.isFinite(age) &&
        age >= 0 &&
        age <= FRESH_DATA_LIMIT &&
        latest[index]?.v != null
    );

}


// =====================================================
// 4. REUSABLE UI COMPONENTS
// =====================================================

// Sensor reading and timestamp

const badge = index => `

    <span class="metric" data-id="${index}">

        <strong>—</strong>

        <em>${sensors[index][2]}</em>

        <small>Waiting</small>

    </span>

`;


// Overview sensor card with sparkline

const tile = index => `

    <button class="tile"
            data-open="${index}">

        <span class="flex">

            <i>
                ${icon(symbols[index] || "Zap")}
            </i>

            ${sensors[index][1]}

            ${icon("Maximize2")}

        </span>

        ${badge(index)}

        <svg class="spark"
             viewBox="0 0 100 36"
             data-spark="${index}">
        </svg>

    </button>

`;


// Minimalist scorecard for Motor, VFD and DPM

const score = (index, symbol) => `

    <button class="score"
            data-open="${index}">

        <span class="score-heading">

            <i>
                ${icon(symbol)}
            </i>

            ${sensors[index][1]}

        </span>

        ${badge(index)}

    </button>

`;


// Grouped electrical measurement rows

const rows = indexes => indexes.map(index => `

    <button class="row"
            data-open="${index}">

        <span class="row-label">
            ${sensors[index][1]}
        </span>

        ${badge(index)}

    </button>

`).join("");


// Grouped electrical scorecard

const box = (title, indexes, symbol) => `

    <article class="measurement-box">

        <h3>

            ${icon(symbol)}

            ${title}

        </h3>

        ${rows(indexes)}

    </article>

`;


// Sensor selection options

function options(indexes) {

    return indexes.map(index => `

        <option value="${index}">

            ${sensors[index][1]}

            ${
                sensors[index][2]
                    ? "(" + sensors[index][2] + ")"
                    : ""
            }

        </option>

    `).join("");

}


// =====================================================
// 5. HEAT EXCHANGER PROCESS SCHEMATIC
// =====================================================

function circuit() {

    const point = (index, x, y, label) => `

        <g data-open="${index}"
           role="button"
           tabindex="0"
           aria-label="${label}"
           transform="translate(${x} ${y})">

            <rect width="121"
                  height="48"
                  rx="7"
                  fill="white"
                  stroke="#c3dce5"/>

            <text x="9" y="17">
                ${label}
            </text>

            <text class="reading"
                  x="9"
                  y="37"
                  data-point="${index}">
                —
            </text>

        </g>

    `;

    return `

        <article class="plant">

            <h3>

                ${icon("Layers3")}

                Process Schematic

            </h3>

            <svg viewBox="0 0 530 335"
                 class="diagram"
                 aria-label="HX01 process schematic">

                <defs>

                    <linearGradient id="steel">

                        <stop stop-color="#c6dce7"/>

                        <stop offset=".35"
                              stop-color="#f9fdff"/>

                        <stop offset="1"
                              stop-color="#afcbdc"/>

                    </linearGradient>

                    <path id="pipes"
                          d="M153 145V60
                          Q153 48 165 48H282
                          M355 73H430V190
                          Q430 201 420 201H223
                          Q212 201 212 213V290
                          Q212 301 201 301H111V228
                          M165 159H430
                          M320 201V258H398"/>

                    <g id="tank"
                       stroke="#406581"
                       stroke-width="2">

                        <path d="M15 98v23m84-23v23"/>

                        <rect width="114"
                              height="104"
                              rx="14"
                              fill="url(#steel)"/>

                        <path d="M2 13H112M2 91H112"
                              stroke="#90adbf"/>

                    </g>

                </defs>

                <!-- Piping -->

                <g fill="none"
                   stroke-linejoin="round">

                    <use href="#pipes"
                         stroke="#507993"
                         stroke-width="12"/>

                    <use href="#pipes"
                         stroke="#abcdda"
                         stroke-width="8"/>

                    <use href="#pipes"
                         stroke="#e8f7fb"
                         stroke-width="2"/>

                </g>

                <!-- Tanks -->

                <use href="#tank"
                     x="54"
                     y="132"/>

                <use href="#tank"
                     transform="translate(393 231) scale(.8)"/>

                <g fill="#e3f7fa"
                   stroke="#176483"
                   stroke-width="2">

                    <!-- Heat exchanger -->

                    <rect x="274"
                          y="15"
                          width="84"
                          height="72"
                          rx="5"/>

                    <circle cx="316"
                            cy="51"
                            r="30"
                            fill="white"/>

                    ${Array.from(
                        { length: 6 },
                        (_, index) => `

                            <path transform="rotate(
                                ${index * 60} 316 51
                            )"
                            d="M316 51
                               Q288 40 308 25
                               Q321 23 316 51"
                            fill="#4aabbb"
                            stroke="none"/>

                        `
                    ).join("")}

                    <circle cx="316"
                            cy="51"
                            r="6"/>

                    <!-- Ultrasonic sensor -->

                    <rect x="95"
                          y="110"
                          width="31"
                          height="18"
                          rx="4"/>

                    <path d="M110 128v9
                             M45 171h12
                             M430 110V92
                             M275 201v-17"/>

                    <!-- Temperature sensor -->

                    <circle cx="42"
                            cy="171"
                            r="9"/>

                    <!-- Pressure sensor -->

                    <circle cx="430"
                            cy="83"
                            r="12"/>

                    <path d="M430 83l6-6"/>

                    <!-- Flow sensor -->

                    <circle cx="275"
                            cy="175"
                            r="11"/>

                    <rect x="252"
                          y="193"
                          width="46"
                          height="16"
                          rx="3"/>

                    <!-- Valve -->

                    <path d="M309 246
                             l23 23v-23l-23 23z"/>

                    <rect x="306"
                          y="225"
                          width="29"
                          height="17"
                          rx="3"/>

                    <!-- Pump -->

                    <rect x="52"
                          y="287"
                          width="54"
                          height="27"
                          rx="4"
                          fill="#789aad"/>

                    <circle cx="111"
                            cy="301"
                            r="19"
                            fill="#dceef4"/>

                    <path d="M106 292l14 9-14 9z"
                          fill="#176483"/>

                    <!-- Heater -->

                    <path d="M62 212h65q7 3 0 6H62"
                          fill="none"
                          stroke="#b56a31"
                          stroke-width="3"/>

                </g>

                <text x="82" y="185">Tank 01</text>
                <text x="409" y="277">Tank 02</text>
                <text x="62" y="283">Pump</text>
                <text x="340" y="247">Valve</text>
                <text x="76" y="205">Heater</text>
                <text x="259" y="104">Heat exchanger</text>

                ${point(1, 15, 45, "Tank level")}
                ${point(2, 395, 9, "Pressure")}
                ${point(0, 1, 222, "Temperature")}
                ${point(3, 195, 111, "Flow rate")}

            </svg>

            <small>
                HMI layout · Read only
            </small>

        </article>

    `;

}


// =====================================================
// 6. CHART COMPONENT
// =====================================================

function chart(indexes, title) {

    return `

        <article class="plot"
                 data-ids="${indexes.join(",")}">

            <div class="flex">

                <h3>

                    ${icon("ChartSpline")}

                    ${title}

                </h3>

                <button class="expand"
                        aria-label="Expand chart">

                    ${icon("Maximize2")}

                </button>

            </div>

            <div class="legend"></div>

            <div class="canvas">

                <canvas></canvas>

                <div class="fallback"></div>

                <span class="empty">
                    Loading history…
                </span>

            </div>

            <div class="stats"></div>

        </article>

    `;

}


// =====================================================
// 7. TIME RANGE AND ANALYTICS CONTROLS
// =====================================================

function controls() {

    return `

        <div class="tools">

            ${page === 4 ? `

                <label>

                    Sensor

                    <select id="sensor">
                        ${options(ids)}
                    </select>

                </label>

                <div id="compare"></div>

            ` : ""}

            <label>

                Time range

                <select id="range">

                    <option value="900">
                        Last 15 minutes
                    </option>

                    <option value="3600">
                        Last hour
                    </option>

                    <option value="21600">
                        Last 6 hours
                    </option>

                    <option value="86400">
                        Last 24 hours
                    </option>

                    <option value="604800">
                        Last 7 days
                    </option>

                    ${page === 4 ? `

                        <option value="0">
                            Custom · MYT
                        </option>

                    ` : ""}

                </select>

            </label>

            ${page === 4 ? `

                <div id="custom" hidden>

                    <label>

                        From

                        <input id="from"
                               type="datetime-local">

                    </label>

                    <label>

                        Until

                        <input id="until"
                               type="datetime-local">

                    </label>

                </div>

                <button id="apply">
                    Apply
                </button>

            ` : ""}

        </div>

    `;

}


// =====================================================
// 8. OVERVIEW PAGE
// =====================================================

const warning = `

    <p class="note">

        Check scaling before use.
        HMI labels show mm, MPa and m³/h.
        Dashboard units remain %, bar and L/min.

    </p>

`;

function overviewPage() {

    return `

        <div class="grid four">

            ${[0, 1, 2, 3].map(tile).join("")}

        </div>

        <section class="grid pair">

            ${circuit()}

            ${chart([0], "Process Trends")}

        </section>

        <section class="grid three">

            ${box(
                "Motor & VFD",
                [4, 5, 6, 7],
                "Cpu"
            )}

            ${box(
                "Electrical Summary",
                [8, 19, 22, 9],
                "Zap"
            )}

            <article>

                <h3>

                    ${icon("Radio")}

                    Telemetry

                </h3>

                <div class="health"></div>

            </article>

        </section>

        ${warning}

    `;

}


// =====================================================
// 9. PROCESS MONITORING PAGE
// =====================================================

function processPage() {

    return `

        ${warning}

        <section class="grid pair">

            ${[0, 1, 2, 3].map(index =>

                chart(
                    [index],
                    sensors[index][1]
                )

            ).join("")}

        </section>

    `;

}


// =====================================================
// 10. MOTOR AND VFD PAGE - VERSION 2.1
// =====================================================

function motorPage() {

    return `

        <section class="motor-section">

            <button class="motor-status-card"
                    data-open="4">

                <span class="motor-description">

                    <i>

                        ${icon("Cpu")}

                    </i>

                    <span>

                        <b>Motor Status</b>

                        <small>
                            Motor feedback signal
                        </small>

                    </span>

                </span>

                ${badge(4)}

            </button>

        </section>

        <div class="section-heading">

            <h2>Variable Frequency Drive</h2>

            <p>VFD output measurements</p>

        </div>

        <section class="grid three live-grid">

            ${score(5, "Activity")}

            ${score(6, "Zap")}

            ${score(7, "Cable")}

        </section>

        <div class="analytics-link">

            <button data-open="5">

                ${icon("ChartNoAxesCombined")}

                Historical Analytics

            </button>

        </div>

    `;

}


// =====================================================
// 11. DIGITAL POWER METER PAGE - VERSION 2.1
// =====================================================

function dpmPage() {

    return `

        <section class="grid pair live-grid">

            ${score(8, "Activity")}

            ${score(9, "Signal")}

        </section>

        <p class="note" id="valid">

            Waiting for DPM validity signal.

        </p>

        <section class="grid three live-grid">

            ${box(
                "Phase to Neutral",
                [10, 11, 12],
                "Zap"
            )}

            ${box(
                "Phase to Phase",
                [13, 14, 15],
                "Zap"
            )}

            ${box(
                "Phase Current",
                [16, 17, 18],
                "Activity"
            )}

        </section>

        <section class="grid pair live-grid">

            ${box(
                "Power",
                [19, 20, 21],
                "Zap"
            )}

            ${box(
                "Energy",
                [22, 23, 24],
                "BatteryMedium"
            )}

        </section>

        <div class="analytics-link">

            <button data-open="8">

                ${icon("ChartNoAxesCombined")}

                Historical Analytics

            </button>

        </div>

    `;

}


// =====================================================
// 12. HISTORICAL ANALYTICS PAGE
// =====================================================

function analyticsPage() {

    return `

        <p class="note">

            Select a sensor and time range,
            then click Apply to retrieve historical records.

        </p>

        <section id="analysis"></section>

        <article>

            <div class="flex">

                <h3>Historical Records · MYT</h3>

                <button id="export">

                    ${icon("Download")}

                    Export CSV

                </button>

            </div>

            <div id="table"></div>

            <div class="tools">

                <button id="prev">
                    Previous
                </button>

                <span id="num"></span>

                <button id="next">
                    Next
                </button>

            </div>

        </article>

    `;

}


// =====================================================
// 13. SYSTEM INFORMATION PAGE
// =====================================================

function informationPage() {

    return `

        <section class="grid pair">

            <article>

                <h3>

                    ${icon("Database")}

                    Data Availability

                </h3>

                <div class="health"></div>

            </article>

            <article>

                <h3>

                    ${icon("Info")}

                    System Information

                </h3>

                <div class="health-info">

                    <p>
                        System ID
                        <b>HX01</b>
                    </p>

                    <p>
                        Dashboard Version
                        <b>V${VERSION}</b>
                    </p>

                    <p>
                        Monitoring Mode
                        <b>Read Only</b>
                    </p>

                    <p>
                        Refresh Interval
                        <b>2 seconds</b>
                    </p>

                    <p>
                        Time Zone
                        <b>Malaysia</b>
                    </p>

                </div>

            </article>

        </section>

        <article class="communication-card">

            <h3>

                ${icon("Radio")}

                Communication Architecture

            </h3>

            <p>

                WECON PLC · WECON HMI · MQTT ·
                Node-RED · MariaDB · PHP API

            </p>

            <small>

                Equipment and broker connections
                are not independently verified.

            </small>

        </article>

        ${warning}

        <article>

            <h3>

                ${icon("Layers3")}

                Channel Inventory

            </h3>

            ${rows(ids)}

        </article>

    `;

}


// =====================================================
// 14. PAGE RENDERING
// =====================================================

function destroyCharts() {

    series.forEach(chartInstance => {
        chartInstance.destroy();
    });

    series.clear();

}

function render(newPage, index = 0) {

    revision++;

    job?.abort();
    historyJob?.abort();

    clearTimeout(timer);

    destroyCharts();

    page = newPage;
    filterPage = 1;
    lastFetch = "";

    document.body.classList.remove("drawer");

    $("#title").textContent = pages[page];

    all("nav button").forEach((button, i) => {

        button.classList.toggle(
            "on",
            i === page
        );

    });

    let content = "";

    switch (page) {

        case 0:
            content = overviewPage();
            break;

        case 1:
            content = processPage();
            break;

        case 2:
            content = motorPage();
            break;

        case 3:
            content = dpmPage();
            break;

        case 4:
            content = analyticsPage();
            break;

        case 5:
            content = informationPage();
            break;

    }

    main.innerHTML = `

        <div class="heading">

            <div>

                <h1>

                    ${
                        page === 0
                            ? "HX01 <span>/</span> Heat Exchanger"
                            : pages[page]
                    }

                </h1>

                <div class="sub">

                    ${
                        page === 0
                            ? "Industrial IoT Monitoring System"
                            : "HX01 · Heat Exchanger"
                    }

                    <span id="last"></span>

                </div>

            </div>

            ${
                [0, 1, 4].includes(page)
                    ? controls()
                    : ""
            }

        </div>

        ${content}

        <footer>

            Universiti Malaysia Pahang Al-Sultan Abdullah
            · Industrial Electronic Automation

        </footer>

    `;

    // Overview trend selection

    if (page === 0) {

        $(".plot h3").outerHTML = `

            <select id="trend"
                    aria-label="Process trend">

                ${options([0, 1, 2, 3])}

            </select>

        `;

        $("#trend").onchange = () => {

            destroyCharts();

            $(".plot").dataset.ids =
                $("#trend").value;

            apply();

        };

    }

    // Historical analytics controls

    if (page === 4) {

        $("#sensor").value = index;

        comparisons();

        const local = timestamp =>
            new Date(timestamp + 28800000)
                .toISOString()
                .slice(0, 16);

        $("#from").value =
            local(Date.now() - 3600000);

        $("#until").value =
            local(Date.now());

        $("#sensor").onchange = comparisons;

        $("#range").onchange = () => {

            $("#custom").hidden =
                $("#range").value !== "0";

        };

        $("#apply").onclick = apply;

        $("#export").onclick = () => {

            location.href =
                "api/history.php?" +
                query +
                "&mode=csv";

        };

        $("#prev").onclick = () => {

            if (filterPage > 1) {

                filterPage--;
                table();

            }

        };

        $("#next").onclick = () => {

            filterPage++;
            table();

        };

    } else if (page === 0 || page === 1) {

        $("#range").onchange = apply;

    }

    window.scrollTo(0, 0);

    update();

    apply();

}


// =====================================================
// 15. SENSOR COMPARISON
// =====================================================

function comparisons() {

    const index = Number($("#sensor").value);

    const choices = ids.filter(i =>

        !binary(index) &&
        i !== index &&
        sensors[i][2] === sensors[index][2]

    );

    $("#compare").innerHTML = choices.length

        ? `

            Compare up to 3

            ${choices.map(i => `

                <label>

                    <input type="checkbox"
                           value="${i}">

                    ${sensors[i][1]}

                </label>

            `).join("")}

        `

        : "";

}


// =====================================================
// 16. APPLY HISTORY FILTERS
// =====================================================

function apply() {

    if (page === 4) {

        const group = [

            Number($("#sensor").value),

            ...all("#compare :checked").map(
                checkbox => Number(checkbox.value)
            )

        ];

        if (group.length > 4) {

            alert(
                "Choose up to three additional sensors."
            );

            return;

        }

        const start = Date.parse(
            $("#from").value + ":00+08:00"
        ) / 1000;

        const end = Date.parse(
            $("#until").value + ":00+08:00"
        ) / 1000;

        const duration = Number(
            $("#range").value
        );

        if (
            !duration &&
            !(
                start > 0 &&
                end > start &&
                end - start <= 2678400
            )
        ) {

            alert(
                "Choose a valid period of up to 31 days."
            );

            return;

        }

        filterPage = 1;

        destroyCharts();

        $("#analysis").innerHTML = chart(

            group,

            group.length > 1
                ? "Sensor Comparison"
                : sensors[group[0]][1]

        );

        query = params(
            group,
            duration,
            start,
            end
        );

        table();

    }

    lastFetch = "";

    poll();

}

function params(group, duration, start, end) {

    if (duration) {

        end = Math.floor(Date.now() / 1000) + 1;

        start = end - duration;

    }

    return new URLSearchParams({

        ids: group.map(
            index => sensors[index][0]
        ).join(","),

        start,

        end

    }).toString();

}


// =====================================================
// 17. API REQUEST
// =====================================================

async function get(path, signal) {

    const response = await fetch(

        "api/" + path,

        {
            cache: "no-store",
            signal
        }

    );

    if (!response.ok) {

        throw new Error(
            "API request failed"
        );

    }

    return response.json();

}


// =====================================================
// 18. HISTORICAL DATA TABLE
// =====================================================

async function table() {

    historyJob?.abort();

    historyJob = new AbortController();

    const signal = historyJob.signal;

    $("#table").textContent =
        "Loading records…";

    $("#prev").disabled = true;
    $("#next").disabled = true;

    $("#num").textContent =
        "Page " + filterPage;

    try {

        const data = await get(

            "history.php?" +
            query +
            "&mode=table&page=" +
            filterPage,

            signal

        );

        if (signal.aborted || page !== 4) {
            return;
        }

        if (!Array.isArray(data.rows)) {
            throw new Error("Invalid table data");
        }

        if (data.rows.length === 0) {

            $("#table").textContent =
                "No records in this period.";

        } else {

            $("#table").innerHTML = `

                <table>

                    <thead>

                        <tr>
                            <th>Timestamp</th>
                            <th>Sensor</th>
                            <th>Value</th>
                        </tr>

                    </thead>

                    <tbody>

                        ${data.rows.map(row => {

                            const index =
                                sensors.findIndex(
                                    sensor =>
                                        sensor[0] === row.sensor
                                );

                            if (index < 0) {
                                return "";
                            }

                            return `

                                <tr>

                                    <td>
                                        ${stamp(Number(row.t) * 1000)}
                                    </td>

                                    <td>
                                        ${sensors[index][1]}
                                    </td>

                                    <td>
                                        ${number(row.value) ?? "—"}
                                        ${sensors[index][2]}
                                    </td>

                                </tr>

                            `;

                        }).join("")}

                    </tbody>

                </table>

            `;

        }

        $("#prev").disabled =
            filterPage === 1;

        $("#next").disabled =
            !data.more;

    } catch (error) {

        if (
            !signal.aborted &&
            page === 4
        ) {

            $("#table").textContent =
                "Historical records unavailable.";

        }

    }

}


// =====================================================
// 19. UPDATE SENSOR VALUES AND STATUS
// =====================================================

function update() {

    const timestamps = [];

    for (const index of ids) {

        if (
            latest[index]?.v != null &&
            Number.isFinite(latest[index]?.t)
        ) {

            timestamps.push(
                latest[index].t
            );

        }

    }

    const recent = ids.filter(fresh).length;

    // Dashboard status

    $("#state").textContent =

        api !== "Available"

            ? api

            : recent

                ? "Recent telemetry"

                : timestamps.length

                    ? "Stored data"

                    : "Waiting for data";

    $("#state").className =

        recent

            ? "good"

            : api === "API unavailable"

                ? "bad"

                : "";

    $("#last").textContent =

        "Last reading  " +

        (
            timestamps.length
                ? stamp(Math.max(...timestamps))
                : "—"
        );


    // Update all measurement cards

    all(".metric").forEach(element => {

        const index = Number(
            element.dataset.id
        );

        const reading = latest[index] || {};

        const value = reading.v;
        const timestamp = reading.t;

        const output =
            element.querySelector("strong");

        const status =
            element.querySelector("small");

        output.textContent =
            fmt(index, value);

        output.className = "";

        element.classList.toggle(
            "good",
            fresh(index)
        );


        // Motor status colour

        if (
            index === 4 &&
            fresh(index)
        ) {

            if (value === 1) {

                output.className =
                    "binary-on";

            } else if (value === 0) {

                output.className =
                    "binary-off";

            }

        }


        // DPM validity colour

        if (
            index === 9 &&
            fresh(index)
        ) {

            if (value === 1) {

                output.className =
                    "binary-on";

            } else if (value === 0) {

                output.className =
                    "binary-invalid";

            }

        }


        // Measurement freshness

        if (value == null) {

            status.textContent = "No data";

        } else {

            const state =

                api !== "Available"

                    ? "Cached"

                    : fresh(index)

                        ? "Recent"

                        : "Stored";

            status.textContent =

                state +

                " · " +

                (
                    Number.isFinite(timestamp)
                        ? clock.format(timestamp)
                        : "Time unknown"
                );

        }

        element.title = stamp(timestamp);

    });


    // Update process schematic

    all("[data-point]").forEach(element => {

        const index = Number(
            element.dataset.point
        );

        const value = latest[index]?.v;

        element.textContent =

            fmt(index, value) +

            " " +

            sensors[index][2] +

            (
                value != null && !fresh(index)
                    ? " *"
                    : ""
            );

    });

    if ($(".plant small")) {

        $(".plant small").textContent =
            "HMI layout · Read only · * Stored or cached";

    }


    // DPM validity information

    let validity = "DPM validity unverified";

    if (fresh(9)) {

        if (latest[9].v === 1) {

            validity = "DPM reports valid data";

        } else if (latest[9].v === 0) {

            validity = "DPM reports invalid data";

        } else {

            validity = "Unknown DPM validity";

        }

    }

    if ($("#valid")) {

        $("#valid").textContent =

            validity +

            " · Check individual timestamps.";

        $("#valid").classList.toggle(

            "warning-note",

            fresh(9) && latest[9]?.v === 0

        );

    }


    // System health information

    if ($(".health")) {

        $(".health").innerHTML = `

            <p>

                Dashboard API

                <b>${api}</b>

            </p>

            <p>

                Recent channels

                <b>${recent} / ${sensors.length}</b>

            </p>

            <p>

                MQTT connection

                <b>Unverified</b>

            </p>

            <small>

                ${validity}

            </small>

        `;

    }

}


// =====================================================
// 20. AUTOMATIC DATA REFRESH
// =====================================================

async function poll() {

    clearTimeout(timer);

    job?.abort();

    job = new AbortController();

    const controller = job;
    const signal = controller.signal;

    const sequence = ++revision;

    const timeout = setTimeout(() => {

        controller.abort();

    }, 18000);

    try {

        // Retrieve latest sensor readings

        const data = await get(

            "dashboard.php",

            signal

        );

        if (sequence !== revision) {
            return;
        }

        if (!Array.isArray(data.latest)) {

            throw new Error(
                "Invalid API response"
            );

        }

        latest = {};

        data.latest.forEach(item => {

            const index = sensors.findIndex(

                sensor =>
                    sensor[0] === item.sensor

            );

            if (index < 0) {
                return;
            }

            latest[index] = {

                v: number(item.value),

                t: parseTimestamp(item.timestamp)

            };

        });

        api = "Available";

    } catch (error) {

        if (sequence !== revision) {

            clearTimeout(timeout);
            return;

        }

        api = "API unavailable";

        console.error(
            "Dashboard API error:",
            error
        );

    }

    try {

        update();

        const plots = all(".plot");


        // Motor, VFD and DPM do not request graph history

        if (plots.length === 0) {
            return;
        }

        const groups = plots.map(element =>

            element.dataset.ids
                .split(",")
                .map(Number)

        );

        const combined = [

            ...new Set([

                ...groups.flat(),

                ...(
                    page === 0
                        ? [0, 1, 2, 3]
                        : []
                )

            ])

        ];

        const duration = Number(
            $("#range")?.value || 900
        );

        const refreshTime =

            duration > 3600
                ? 30000
                : 6000;

        const key =

            page === 4

                ? query + Boolean(window.Chart)

                : Math.floor(
                    Date.now() / refreshTime
                ) + "-" + page;

        if (lastFetch === key) {
            return;
        }

        const request =

            page === 4

                ? query

                : params(
                    combined,
                    duration
                );

        const range = new URLSearchParams(
            request
        );

        const result = await get(

            "history.php?" + request,

            signal

        );

        if (sequence !== revision) {
            return;
        }

        if (!Array.isArray(result.rows)) {

            throw new Error(
                "Invalid history response"
            );

        }

        const history = {};

        combined.forEach(index => {

            history[index] = result.rows

                .filter(row =>

                    row.sensor === sensors[index][0]

                )

                .map(row => ({

                    x: Number(row.t) * 1000,

                    end: Number(row.last_t) * 1000,

                    y: binary(index)

                        ? Number(row.final_value)

                        : Number(row.mean),

                    n: Number(row.n),

                    lo: Number(row.low),

                    hi: Number(row.high),

                    mean: Number(row.mean)

                }))

                .filter(point =>

                    Number.isFinite(point.x) &&
                    Number.isFinite(point.y) &&
                    Number.isFinite(point.mean)

                );

        });


        // Update charts

        plots.forEach((element, index) => {

            draw(

                element,

                groups[index],

                history,

                Number(range.get("start")) * 1000,

                Number(range.get("end")) * 1000,

                result.width

            );

        });


        // Update overview sparklines

        all("[data-spark]").forEach(element => {

            const index = Number(
                element.dataset.spark
            );

            const points = history[index] || [];

            if (!points.length) {

                element.innerHTML = "";
                return;

            }

            const low = Math.min(
                ...points.map(point => point.y)
            );

            const high = Math.max(
                ...points.map(point => point.y)
            );

            const span = high - low;

            element.innerHTML = `

                <path d="${path(

                    points,

                    0,
                    100,
                    3,
                    30,

                    points[0].x,

                    points[points.length - 1].x + 1,

                    low,

                    span,

                    false

                )}"/>

            `;

        });

        lastFetch = key;

        update();

    } catch (error) {

        if (sequence !== revision) {
            return;
        }

        console.error(
            "History error:",
            error
        );

        all(".plot").forEach(element => {

            const empty =
                element.querySelector(".empty");

            empty.textContent =
                "History unavailable";

            empty.hidden = false;

            element.querySelector(
                ".stats"
            ).textContent = "";

            element.querySelector(
                "canvas"
            ).hidden = true;

            element.querySelector(
                ".fallback"
            ).innerHTML = "";

        });

        all(".spark").forEach(element => {

            element.innerHTML = "";

        });

        lastFetch = "";

    } finally {

        clearTimeout(timeout);

        if (sequence === revision) {

            timer = setTimeout(

                poll,

                REFRESH_INTERVAL

            );

        }

    }

}


// =====================================================
// 21. SVG GRAPH PATH
// =====================================================

function path(
    points,
    left,
    width,
    top,
    height,
    start,
    end,
    minimum,
    span,
    step
) {

    return points.map((point, index) => {

        const x =

            left +

            width *

            (point.x - start) /

            (end - start);

        const y =

            top +

            height *

            (
                span

                    ? 1 - (point.y - minimum) / span

                    : 0.5
            );

        if (

            !index ||

            point.x - points[index - 1].end > 15000

        ) {

            return `M${x} ${y}h0.4`;

        }

        if (step) {

            return `H${x}V${y}`;

        }

        return `L${x} ${y}`;

    }).join(" ");

}

function tick(timestamp, duration) {

    if (duration > 86400000) {

        return day.format(timestamp).slice(0, 6);

    }

    return clock.format(timestamp).slice(0, 5);

}


// =====================================================
// 22. CHART.JS GRAPH
// =====================================================

function draw(
    element,
    group,
    data,
    start,
    end,
    width
) {

    const unit = sensors[group[0]][2];

    const step = binary(group[0]);

    const canvas =
        element.querySelector("canvas");

    const empty =
        element.querySelector(".empty");

    const fallback =
        element.querySelector(".fallback");

    const legend =
        element.querySelector(".legend");

    const colors = group.map((index, position) => {

        if (index >= 10 && index <= 18) {

            return phases[(index - 10) % 3];

        }

        return phases[position];

    });

    if (new Set(colors).size !== group.length) {

        group.forEach((index, position) => {

            colors[position] = phases[position];

        });

    }


    // Chart legend

    if (legend.dataset.key !== group.join(",")) {

        legend.innerHTML = group.map(
            (index, position) => `

                <button data-open="${index}"
                        style="--line:${colors[position]}">

                    ${sensors[index][1]}

                    ${badge(index)}

                </button>

            `
        ).join("");

        legend.dataset.key = group.join(",");

        if (page === 4) {

            legend.querySelectorAll(
                "button"
            ).forEach(button => {

                button.disabled = true;

                button.removeAttribute(
                    "data-open"
                );

            });

        }

    }


    // Empty graph handling

    const available = group.some(

        index => data[index].length > 0

    );

    empty.textContent =
        "No readings in this period";

    empty.hidden = available;

    canvas.hidden =
        !available || !window.Chart;

    fallback.innerHTML = "";


    // Statistical information

    const statistics = group.map(index => {

        const points = data[index];

        if (!points.length) {
            return "";
        }

        const count = points.reduce(

            (sum, point) => sum + point.n,

            0

        );

        const mean = points.reduce(

            (sum, point) =>
                sum + point.mean * point.n,

            0

        ) / count;

        const minimum = Math.min(

            ...points.map(point => point.lo)

        );

        const maximum = Math.max(

            ...points.map(point => point.hi)

        );

        return `

            <div>

                ${
                    group.length > 1
                        ? sensors[index][1]
                        : ""
                }

                <span>

                    Min

                    <b>${fmt(index, minimum)}</b>

                </span>

                <span>

                    Avg

                    <b>

                        ${
                            step

                                ? (mean * 100).toFixed(1)
                                    + "% "
                                    + fmt(index, 1)

                                : fmt(index, mean)
                        }

                    </b>

                </span>

                <span>

                    Max

                    <b>${fmt(index, maximum)}</b>

                </span>

            </div>

        `;

    }).join("");

    element.querySelector(".stats").innerHTML =

        statistics +

        (
            available

                ? `

                    <small>

                        ${step ? "Last state" : "Mean"}

                        per ${width}s

                        · ${unit || "Binary signal"}

                        · MYT

                    </small>

                `

                : ""
        );

    if (!available) {

        if (series.has(element)) {

            const oldChart = series.get(element);

            oldChart.data.datasets = [];

            oldChart.update("none");

        }

        return;

    }


    // Offline graph fallback

    if (!window.Chart) {

        offline(
            fallback,
            group,
            data,
            start,
            end,
            colors,
            step
        );

        return;

    }


    // Prepare Chart.js datasets

    const datasets = group.map(
        (index, position) => {

            const points = [];

            data[index].forEach(
                (point, j, array) => {

                    if (

                        j &&

                        point.x -
                            array[j - 1].end > 15000

                    ) {

                        points.push({

                            x: point.x - 1,

                            y: null

                        });

                    }

                    points.push({

                        x: point.x,

                        y: point.y

                    });

                    if (point.end > point.x) {

                        points.push({

                            x: point.end,

                            y: point.y

                        });

                    }

                }
            );

            return {

                label: sensors[index][1],

                data: points,

                stepped: step ? "before" : false,

                borderColor: colors[position],

                backgroundColor:
                    colors[position] + "12",

                fill: group.length === 1,

                pointRadius:
                    points.length < 60 ? 2 : 1,

                pointHoverRadius: 4,

                borderWidth: 2,

                spanGaps: false

            };

        }
    );


    // Create or update chart

    let chartInstance = series.get(element);

    if (!chartInstance) {

        chartInstance = new Chart(canvas, {

            type: "line",

            data: {

                datasets

            },

            options: {

                responsive: true,

                maintainAspectRatio: false,

                animation: false,

                parsing: false,

                interaction: {

                    intersect: false,

                    mode: "nearest"

                },

                plugins: {

                    legend: {

                        display: false

                    },

                    tooltip: {

                        callbacks: {

                            title: items =>

                                stamp(items[0].parsed.x),

                            label: item =>

                                item.dataset.label +

                                " " +

                                fmt(

                                    group[item.datasetIndex],

                                    item.parsed.y

                                ) +

                                " " +

                                unit

                        }

                    }

                },

                scales: {

                    x: {

                        type: "linear",

                        min: start,

                        max: end,

                        grid: {

                            display: false

                        },

                        ticks: {

                            maxTicksLimit: 5,

                            maxRotation: 0,

                            callback: value =>

                                tick(value, end - start)

                        }

                    },

                    y: {

                        ...(step
                            ? { min: 0, max: 1 }
                            : {}),

                        ticks: step

                            ? {

                                stepSize: 1,

                                callback: value =>

                                    fmt(group[0], value)

                            }

                            : {

                                maxTicksLimit: 6

                            },

                        grid: {

                            color: "#e5edf4"

                        }

                    }

                }

            }

        });

        series.set(element, chartInstance);

    } else {

        chartInstance.data.datasets = datasets;

        chartInstance.options.scales.x.min = start;

        chartInstance.options.scales.x.max = end;

        chartInstance.options.scales.x.ticks.callback =

            value => tick(value, end - start);

        chartInstance.update("none");

    }

}


// =====================================================
// 23. OFFLINE SVG GRAPH
// =====================================================

function offline(
    element,
    group,
    data,
    start,
    end,
    colors,
    step
) {

    const points = group.flatMap(
        index => data[index]
    );

    const width = element.clientWidth || 400;

    const height = element.clientHeight || 230;

    const low = step

        ? 0

        : Math.min(...points.map(point => point.y));

    const high = step

        ? 1

        : Math.max(...points.map(point => point.y));

    const padding = step

        ? 0

        : (high - low) * 0.1 || 1;

    const minimum = low - padding;

    const span = high - low + 2 * padding;

    const left = 65;
    const right = width - 23;
    const top = 16;
    const graphHeight = height - 52;

    let svg = "";

    for (let j = 0; j <= (step ? 1 : 4); j++) {

        const fraction = j / (step ? 1 : 4);

        const y =

            top +

            graphHeight *

            (1 - fraction);

        svg += `

            <path d="M${left} ${y}H${right}"
                  stroke="#d9e6ee"/>

            <text y="${y + 4}" x="2">

                ${
                    step

                        ? fmt(group[0], j)

                        : Number(
                            (minimum + span * fraction)
                                .toPrecision(5)
                        )
                }

            </text>

        `;

    }

    const count = width < 400 ? 2 : 4;

    for (let j = 0; j <= count; j++) {

        svg += `

            <text x="${left + (right - left) * j / count}"
                  y="${height - 8}"
                  text-anchor="middle">

                ${
                    tick(

                        start + (end - start) * j / count,

                        end - start

                    )
                }

            </text>

        `;

    }

    group.forEach((index, position) => {

        svg += `

            <path d="${path(

                data[index],

                left,

                right - left,

                top,

                graphHeight,

                start,

                end,

                minimum,

                span,

                step

            )}"

            stroke="${colors[position]}"
            stroke-linecap="round"
            stroke-width="2.4"
            fill="none"/>

        `;

    });

    element.innerHTML = `

        <svg width="100%" height="100%">

            ${svg}

        </svg>

        <output hidden></output>

    `;


    // Interactive tooltip

    element.onpointermove = event => {

        const x =

            start +

            (end - start) *

            (
                event.clientX -

                element.getBoundingClientRect().left -

                left
            ) /

            (right - left);

        const output =
            element.querySelector("output");

        if (!output) {
            return;
        }

        output.hidden = false;

        output.innerText = group.map(index => {

            const point = data[index].reduce(

                (best, current) =>

                    !best ||

                    Math.abs(current.x - x) <
                    Math.abs(best.x - x)

                        ? current

                        : best,

                null

            );

            if (!point) {
                return "";
            }

            return (

                sensors[index][1] +

                " " +

                fmt(index, point.y) +

                " " +

                sensors[index][2] +

                " · " +

                stamp(point.x)

            );

        }).join("\n");

    };

    element.onpointerleave = () => {

        const output =
            element.querySelector("output");

        if (output) {
            output.hidden = true;
        }

    };

}


// =====================================================
// 24. SIDEBAR NAVIGATION
// =====================================================

$("nav").innerHTML = pages.map(

    (title, index) => `

        <button title="${title}"
                aria-label="${title}">

            ${icon(glyphs[index])}

            <span>

                ${title}

            </span>

        </button>

    `

).join("");

all("nav button").forEach(
    (button, index) => {

        button.onclick = () => {

            render(index);

        };

    }
);


// =====================================================
// 25. MANUAL REFRESH
// =====================================================

$("#refresh").innerHTML = icon("RefreshCw");

$("#refresh").onclick = () => {

    lastFetch = "";

    poll();

    if (page === 4) {
        table();
    }

};


// =====================================================
// 26. SIDEBAR TOGGLE
// =====================================================

$("#toggle").innerHTML = icon("PanelLeft");

function resize() {

    lastFetch = "";

    clearTimeout(resize.wait);

    resize.wait = setTimeout(() => {

        if (!window.Chart) {
            poll();
        }

    }, 240);

}

window.onresize = resize;

$("#toggle").onclick = () => {

    document.body.classList.toggle(

        innerWidth <= 760
            ? "drawer"
            : "compact"

    );

    resize();

};

$("#shade").onclick = () => {

    document.body.classList.remove("drawer");

};


// =====================================================
// 27. CLICKABLE SCORECARDS AND FULLSCREEN CHARTS
// =====================================================

main.onclick = event => {

    const expand =
        event.target.closest(".expand");

    const open =
        event.target.closest("[data-open]");

    // Fullscreen chart

    if (expand) {

        const element =
            expand.closest(".plot");

        const big =
            element.classList.toggle("big");

        expand.innerHTML = icon(

            big ? "X" : "Maximize2"

        );

        expand.setAttribute(

            "aria-label",

            big ? "Close chart" : "Expand chart"

        );

        resize();

    }

    // Open selected sensor in Historical Analytics

    else if (open && page !== 4) {

        render(

            4,

            Number(open.dataset.open)

        );

    }

};


// =====================================================
// 28. KEYBOARD SHORTCUTS
// =====================================================

document.onkeydown = event => {

    if (event.key === "Escape") {

        $(".big .expand")?.click();

        document.body.classList.remove("drawer");

    }

    if (

        event.key === "Enter" &&

        event.target.matches("g[data-open]")

    ) {

        render(

            4,

            Number(event.target.dataset.open)

        );

    }

};


// =====================================================
// 29. START DASHBOARD
// =====================================================

if (!CSS.supports("inset", "0")) {

    document.body.classList.add("legacy");

}

now();

setInterval(now, 1000);

render(0);

console.log("HX01 Dashboard V" + VERSION + " loaded.");