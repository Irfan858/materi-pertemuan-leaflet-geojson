/**
 * Materi Praktikum: Pengenalan Leaflet.js & Memasukkan GeoJSON
 * Konteks: Kota Bukittinggi, Sumatera Barat
 *
 * CATATAN PENTING KOORDINAT:
 * - Fungsi Leaflet (setView, L.marker, L.circle) memakai urutan [latitude, longitude]
 * - File GeoJSON (Polygon & Point) WAJIB memakai urutan [longitude, latitude]
 *   (Leaflet L.geoJSON otomatis mengonversinya saat dirender ke peta)
 */

// =========================================================================
// LANGKAH 1: Inisialisasi Peta & Pilihan Basemap (Tile Layer)
// =========================================================================
const CENTER_BUKITTINGGI = [-0.3055, 100.3692]; // Sekitar Jam Gadang
const DEFAULT_ZOOM = 13;

// Basemap 1: OpenStreetMap
const osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors'
});

// Basemap 2: Citra Satelit (Esri World Imagery)
const satelliteLayer = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    {
        maxZoom: 19,
        attribution: 'Tiles &copy; Esri'
    }
);

// Buat objek peta Leaflet dengan basemap default OSM
const map = L.map('map', {
    center: CENTER_BUKITTINGGI,
    zoom: DEFAULT_ZOOM,
    layers: [osmLayer]
});

// Kontrol pengganti Basemap di pojok kanan atas peta
L.control.layers(
    {
        'OpenStreetMap': osmLayer,
        'Citra Satelit (Esri)': satelliteLayer
    },
    null,
    { position: 'topright' }
).addTo(map);

// =========================================================================
// LANGKAH 2: State Data & Layer Group
// =========================================================================
let kecamatanData = null;
let kelurahanData = null;
let faskesData = null;

let kecamatanLayer = null;
let kelurahanLayer = null;
let kecamatanOutlineLayer = null;
let faskesLayer = null;

// Warna berbeda untuk 3 Kecamatan Kota Bukittinggi
const WARNA_KECAMATAN = {
    '137501': '#0d6efd', // Guguk Panjang / Guguak Panjang (Biru Bootstrap)
    '137502': '#198754', // Mandiangin Koto Selayan (Hijau Bootstrap)
    '137503': '#fd7e14'  // Aur Birugo Tigo Baleh (Oranye Bootstrap)
};

// =========================================================================
// LANGKAH 2B: Konversi Proyeksi UTM (EPSG:32747) ke WGS 84 (EPSG:4326)
// GeoJSON dari Geoportal/GeoServer Kota Bukittinggi menggunakan koordinat
// UTM Zone 47S (meter), sedangkan Leaflet wajib memakai WGS 84 (derajat).
// =========================================================================
function utmToWgs84(easting, northing, zone = 47, isSouth = true) {
    const a = 6378137.0; // Semi-major axis WGS 84
    const f = 1 / 298.257223563;
    const k0 = 0.9996;
    const e2 = f * (2 - f);
    const ePrime2 = e2 / (1 - e2);
    const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));

    const x = easting - 500000.0;
    const y = isSouth ? northing - 10000000.0 : northing;

    const M = y / k0;
    const mu = M / (a * (1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256));

    const phi1 =
        mu +
        ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
        ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
        ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) +
        ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);

    const sinPhi1 = Math.sin(phi1);
    const cosPhi1 = Math.cos(phi1);
    const tanPhi1 = Math.tan(phi1);

    const N1 = a / Math.sqrt(1 - e2 * sinPhi1 ** 2);
    const T1 = tanPhi1 ** 2;
    const C1 = ePrime2 * cosPhi1 ** 2;
    const R1 = (a * (1 - e2)) / Math.pow(1 - e2 * sinPhi1 ** 2, 1.5);
    const D = x / (N1 * k0);

    const lat =
        phi1 -
        ((N1 * tanPhi1) / R1) *
            (D ** 2 / 2 -
                ((5 + 3 * T1 + 10 * C1 - 4 * C1 ** 2 - 9 * ePrime2) * D ** 4) / 24 +
                ((61 + 90 * T1 + 298 * C1 + 45 * T1 ** 2 - 252 * ePrime2 - 3 * C1 ** 2) * D ** 6) / 720);

    const lon0 = (((zone - 1) * 6 - 180 + 3) * Math.PI) / 180;
    const lon =
        lon0 +
        (D -
            ((1 + 2 * T1 + C1) * D ** 3) / 6 +
            ((5 - 2 * C1 + 28 * T1 - 3 * C1 ** 2 + 8 * ePrime2 + 24 * T1 ** 2) * D ** 5) / 120) /
            cosPhi1;

    return [(lon * 180) / Math.PI, (lat * 180) / Math.PI];
}

function detectUtmCrs(geojson) {
    const crsName = geojson?.crs?.properties?.name || '';
    const match = crsName.match(/EPSG::?(32[67])(\d{2})/i);
    if (match) {
        return {
            isUtm: true,
            isSouth: match[1] === '327',
            zone: parseInt(match[2], 10)
        };
    }

    // Fallback: cek apakah koordinat pertama berada di luar rentang derajat WGS 84
    const firstFeature = geojson?.features?.find((f) => f?.geometry?.coordinates);
    if (firstFeature) {
        let sample = firstFeature.geometry.coordinates;
        while (Array.isArray(sample) && Array.isArray(sample[0])) {
            sample = sample[0];
        }
        if (Array.isArray(sample) && sample.length >= 2) {
            const [x, y] = sample;
            if (Math.abs(x) > 180 || Math.abs(y) > 90) {
                return { isUtm: true, isSouth: true, zone: 47 };
            }
        }
    }

    return { isUtm: false };
}

function transformCoords(coords, zone, isSouth) {
    if (!Array.isArray(coords)) return coords;
    if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
        const [lon, lat] = utmToWgs84(coords[0], coords[1], zone, isSouth);
        return coords.length > 2 ? [lon, lat, ...coords.slice(2)] : [lon, lat];
    }
    return coords.map((item) => transformCoords(item, zone, isSouth));
}

function transformGeometry(geometry, zone, isSouth) {
    if (!geometry) return geometry;
    if (geometry.type === 'GeometryCollection') {
        return {
            ...geometry,
            geometries: geometry.geometries.map((g) => transformGeometry(g, zone, isSouth))
        };
    }
    return {
        ...geometry,
        coordinates: transformCoords(geometry.coordinates, zone, isSouth)
    };
}

function normalizeGeoJsonToWgs84(geojson) {
    const crsInfo = detectUtmCrs(geojson);
    if (!crsInfo.isUtm) return geojson;

    const { crs, ...rest } = geojson;
    return {
        ...rest,
        features: (geojson.features || []).map((feature) => ({
            ...feature,
            geometry: transformGeometry(feature.geometry, crsInfo.zone, crsInfo.isSouth)
        }))
    };
}

// Helper membaca properti GeoJSON (mendukung format GeoServer maupun format lama)
function getNamaKecamatan(props = {}) {
    const raw = props.nama_kecamatan || props.kecamatan || '-';
    return String(raw).replace(/^Kec\.?\s*/i, '').trim();
}

function getNamaKelurahan(props = {}) {
    const raw = props.nama_kelurahan || props.kelurahan || '-';
    return String(raw).replace(/^Kel\.?\s*/i, '').trim();
}

function getWarnaKecamatan(props = {}) {
    if (props.kode_kecamatan && WARNA_KECAMATAN[props.kode_kecamatan]) {
        return WARNA_KECAMATAN[props.kode_kecamatan];
    }
    const nama = getNamaKecamatan(props).toLowerCase();
    if (nama.includes('gugu')) return WARNA_KECAMATAN['137501'];
    if (nama.includes('mandiangin')) return WARNA_KECAMATAN['137502'];
    if (nama.includes('aur birugo')) return WARNA_KECAMATAN['137503'];
    return '#6c757d';
}

function formatLuasHa(luas) {
    if (luas === null || luas === undefined || Number.isNaN(Number(luas))) return '-';
    return `${Number(luas).toLocaleString('id-ID', { maximumFractionDigits: 2 })} ha`;
}

// Warna titik berdasarkan tipe fasilitas kesehatan
const WARNA_FASKES = {
    RS: '#dc3545',        // Merah
    Puskesmas: '#198754', // Hijau
    Klinik: '#0d6efd'     // Biru
};

// =========================================================================
// LANGKAH 3: Helper Menampilkan Info Fitur GeoJSON di Panel Kiri
// =========================================================================
function updateInfoBox(title, badgeText, rows) {
    const infoBox = document.getElementById('featureInfoBox');
    const listHtml = rows
        .map(([label, value]) => `
            <div class="d-flex justify-content-between border-bottom py-1">
                <span class="text-muted">${label}</span>
                <span class="fw-semibold text-end">${value ?? '-'}</span>
            </div>
        `)
        .join('');

    infoBox.innerHTML = `
        <span class="badge text-bg-success mb-2">${badgeText}</span>
        <h6 class="fw-bold mb-2">${title}</h6>
        <div>${listHtml}</div>
    `;
}

// =========================================================================
// LANGKAH 4: Render Layer Poligon GeoJSON (Kecamatan / Kelurahan / Keduanya)
// =========================================================================
function clearBoundaryLayers() {
    if (kecamatanLayer) {
        map.removeLayer(kecamatanLayer);
        kecamatanLayer = null;
    }
    if (kelurahanLayer) {
        map.removeLayer(kelurahanLayer);
        kelurahanLayer = null;
    }
    if (kecamatanOutlineLayer) {
        map.removeLayer(kecamatanOutlineLayer);
        kecamatanOutlineLayer = null;
    }
}

function renderBoundaryLayers() {
    clearBoundaryLayers();

    const mode = document.getElementById('boundaryFilter').value;
    if (mode === 'none') return;

    // Mode 1: Menampilkan Poligon 3 Kecamatan
    if (mode === 'kecamatan' && kecamatanData) {
        kecamatanLayer = L.geoJSON(kecamatanData, {
            // Mengatur gaya warna masing-masing poligon kecamatan
            style: function (feature) {
                return {
                    fillColor: getWarnaKecamatan(feature.properties),
                    color: '#ffffff',
                    weight: 2,
                    dashArray: '3',
                    fillOpacity: 0.42
                };
            },
            // Mengatur popup, tooltip, dan event klik/hover setiap fitur GeoJSON
            onEachFeature: function (feature, layer) {
                const p = feature.properties || {};
                const namaKec = getNamaKecamatan(p);
                const kodeAtauId = p.kode_kecamatan || p.ogc_fid || '-';
                const labelKode = p.kode_kecamatan ? 'Kode BPS' : 'ID Fitur';

                layer.bindTooltip(`<strong>Kec. ${namaKec}</strong>`, { sticky: true });
                layer.bindPopup(`
                    <strong>Kecamatan ${namaKec}</strong><br>
                    ${labelKode}: <code>${kodeAtauId}</code><br>
                    ${p.luas_ha !== undefined ? `Luas: ${formatLuasHa(p.luas_ha)}<br>` : ''}
                    <small class="text-muted">${p.sumber || p.wilayah_utama || ''}</small>
                `);

                layer.on({
                    mouseover: function (e) {
                        e.target.setStyle({ weight: 3.5, fillOpacity: 0.62 });
                    },
                    mouseout: function () {
                        kecamatanLayer.resetStyle(layer);
                    },
                    click: function () {
                        const rows = [
                            [labelKode, kodeAtauId],
                            ['Nama Kecamatan', namaKec]
                        ];
                        if (p.luas_ha !== undefined) rows.push(['Luas Wilayah', formatLuasHa(p.luas_ha)]);
                        if (p.lp2b !== undefined) rows.push(['LP2B', p.lp2b]);
                        if (p.sumber) rows.push(['Sumber', p.sumber]);
                        if (p.wilayah_utama) rows.push(['Wilayah Utama', p.wilayah_utama]);

                        updateInfoBox(`Kec. ${namaKec}`, 'Polygon Kecamatan', rows);
                    }
                });
            }
        }).addTo(map);

        kecamatanLayer.bringToBack();
    }

    // Mode 2 & 3: Menampilkan Poligon 24 Kelurahan (+ opsional garis batas Kecamatan)
    if ((mode === 'kelurahan' || mode === 'keduanya') && kelurahanData) {
        kelurahanLayer = L.geoJSON(kelurahanData, {
            style: function (feature) {
                return {
                    fillColor: getWarnaKecamatan(feature.properties),
                    color: '#343a40',
                    weight: 1.2,
                    dashArray: '2, 2',
                    fillOpacity: 0.35
                };
            },
            onEachFeature: function (feature, layer) {
                const p = feature.properties || {};
                const namaKel = getNamaKelurahan(p);
                const namaKec = getNamaKecamatan(p);
                const kodeAtauId = p.kode_kelurahan || p.ogc_fid || '-';
                const labelKode = p.kode_kelurahan ? 'Kode Kelurahan' : 'ID Fitur';

                layer.bindTooltip(
                    `<strong>Kel. ${namaKel}</strong><br><small>Kec. ${namaKec}</small>`,
                    { sticky: true }
                );
                layer.bindPopup(`
                    <strong>Kelurahan ${namaKel}</strong><br>
                    Kecamatan: ${namaKec}<br>
                    ${labelKode}: <code>${kodeAtauId}</code><br>
                    ${p.luas_ha !== undefined ? `Luas: ${formatLuasHa(p.luas_ha)}<br>` : ''}
                    ${p.lp2b !== undefined ? `LP2B: ${p.lp2b}<br>` : ''}
                    ${p.sumber ? `<small class="text-muted">${p.sumber}</small>` : ''}
                `);

                layer.on({
                    mouseover: function (e) {
                        e.target.setStyle({ weight: 2.5, fillOpacity: 0.6 });
                    },
                    mouseout: function () {
                        kelurahanLayer.resetStyle(layer);
                    },
                    click: function () {
                        const rows = [
                            [labelKode, kodeAtauId],
                            ['Nama Kelurahan', namaKel],
                            ['Kecamatan Induk', namaKec]
                        ];
                        if (p.kode_kecamatan) rows.push(['Kode Kecamatan', p.kode_kecamatan]);
                        if (p.luas_ha !== undefined) rows.push(['Luas Wilayah', formatLuasHa(p.luas_ha)]);
                        if (p.lp2b !== undefined) rows.push(['LP2B', p.lp2b]);
                        if (p.sumber) rows.push(['Sumber', p.sumber]);

                        updateInfoBox(`Kel. ${namaKel}`, 'Polygon Kelurahan', rows);
                    }
                });
            }
        }).addTo(map);

        kelurahanLayer.bringToBack();

        // Jika mode 'keduanya', tambahkan garis batas luar 3 Kecamatan di atas layer Kelurahan
        if (mode === 'keduanya' && kecamatanData) {
            kecamatanOutlineLayer = L.geoJSON(kecamatanData, {
                style: {
                    color: '#111827',
                    weight: 3,
                    fillOpacity: 0
                },
                interactive: false
            }).addTo(map);
        }
    }
}

// =========================================================================
// LANGKAH 5: Render Layer Titik Faskes (Point GeoJSON)
// =========================================================================
function renderFaskesLayer() {
    if (faskesLayer) {
        map.removeLayer(faskesLayer);
        faskesLayer = null;
    }

    const showFaskes = document.getElementById('toggleFaskes').checked;
    const selectedType = document.getElementById('faskesTypeFilter').value;

    if (!showFaskes || !faskesData) return;

    faskesLayer = L.geoJSON(faskesData, {
        // filter() menyaring fitur GeoJSON sebelum digambar ke peta
        filter: function (feature) {
            if (selectedType === 'all') return true;
            return feature.properties.tipe === selectedType;
        },
        // pointToLayer() mengubah fitur GeoJSON Point menjadi circleMarker berwarna
        pointToLayer: function (feature, latlng) {
            const color = WARNA_FASKES[feature.properties.tipe] || '#6c757d';
            return L.circleMarker(latlng, {
                radius: feature.properties.tipe === 'RS' ? 8 : 6.5,
                fillColor: color,
                color: '#ffffff',
                weight: 2,
                opacity: 1,
                fillOpacity: 0.9
            });
        },
        onEachFeature: function (feature, layer) {
            const p = feature.properties;
            const [lng, lat] = feature.geometry.coordinates;

            layer.bindPopup(`
                <div style="min-width: 190px;">
                    <span class="badge text-bg-secondary mb-1">${p.tipe}</span>
                    <div class="fw-bold">${p.nama_faskes}</div>
                    <div class="small text-muted">${p.alamat}</div>
                    <hr class="my-1">
                    <div class="small">Kel. ${p.kelurahan}, Kec. ${p.kecamatan}</div>
                </div>
            `);

            layer.on('click', function () {
                updateInfoBox(p.nama_faskes, `Point Faskes (${p.tipe})`, [
                    ['Tipe', p.tipe],
                    ['Kelurahan', p.kelurahan],
                    ['Kecamatan', p.kecamatan],
                    ['Alamat', p.alamat],
                    ['Koordinat', `${lat.toFixed(4)}, ${lng.toFixed(4)}`]
                ]);
            });
        }
    }).addTo(map);
}

// =========================================================================
// LANGKAH 6: Menambahkan Legenda Peta di Sudut Kanan Bawah
// =========================================================================
const legend = L.control({ position: 'bottomright' });
legend.onAdd = function () {
    const div = L.DomUtil.create('div', 'map-legend');
    div.innerHTML = `
        <div class="fw-bold mb-1">Legenda Peta</div>
        <div><span class="legend-swatch" style="background:#0d6efd;"></span>Guguk Panjang</div>
        <div><span class="legend-swatch" style="background:#198754;"></span>Mandiangin Koto Selayan</div>
        <div><span class="legend-swatch" style="background:#fd7e14;"></span>Aur Birugo Tigo Baleh</div>
        <hr class="my-1">
        <div><span class="legend-dot" style="background:#dc3545;"></span>Rumah Sakit (RS)</div>
        <div><span class="legend-dot" style="background:#198754;"></span>Puskesmas</div>
        <div><span class="legend-dot" style="background:#0d6efd;"></span>Klinik</div>
    `;
    return div;
};
legend.addTo(map);

// =========================================================================
// LANGKAH 7: Memuat Semua File GeoJSON dengan fetch()
// =========================================================================
async function loadAllGeoJson() {
    try {
        const [kecRes, kelRes, faskesRes] = await Promise.all([
            fetch('data/bukittinggi_kecamatan.geojson'),
            fetch('data/bukittinggi_kelurahan.geojson'),
            fetch('data/faskes_bukittinggi.geojson')
        ]);

        if (!kecRes.ok || !kelRes.ok || !faskesRes.ok) {
            throw new Error('Salah satu file GeoJSON gagal diambil dari server.');
        }

        const [rawKec, rawKel, rawFaskes] = await Promise.all([
            kecRes.json(),
            kelRes.json(),
            faskesRes.json()
        ]);

        // Konversi otomatis jika GeoJSON dari GeoServer masih berproyeksi UTM (EPSG:32747)
        kecamatanData = normalizeGeoJsonToWgs84(rawKec);
        kelurahanData = normalizeGeoJsonToWgs84(rawKel);
        faskesData = normalizeGeoJsonToWgs84(rawFaskes);

        renderBoundaryLayers();
        renderFaskesLayer();
    } catch (error) {
        console.error('Gagal memuat file GeoJSON:', error);
        document.getElementById('featureInfoBox').innerHTML = `
            <div class="alert alert-danger mb-0 py-2">
                <strong>Gagal memuat file GeoJSON!</strong><br>
                Pastikan halaman dibuka melalui web server lokal (seperti <em>VS Code Live Server</em>
                atau <code>python3 -m http.server</code>), bukan klik ganda file <code>file://</code>.
            </div>
        `;
    }
}

// =========================================================================
// LANGKAH 8: Event Listeners Kontrol UI
// =========================================================================
document.getElementById('boundaryFilter').addEventListener('change', renderBoundaryLayers);
document.getElementById('toggleFaskes').addEventListener('change', renderFaskesLayer);
document.getElementById('faskesTypeFilter').addEventListener('change', renderFaskesLayer);
document.getElementById('btnResetView').addEventListener('click', function () {
    map.setView(CENTER_BUKITTINGGI, DEFAULT_ZOOM);
});

// Jalankan pemuatan GeoJSON saat halaman dibuka
loadAllGeoJson();
