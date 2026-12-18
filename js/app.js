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

// State CRUD Faskes (Manajemen Data Spasial Titik)
const FASKES_STORAGE_KEY = 'webgis_bukittinggi_faskes_geojson_v1';
const faskesMarkerById = new Map();
let faskesUidCounter = 1;
let isMapPickerActive = false;
let mapPickerFromModal = false;
let pendingDeleteId = null;
let selectedFaskesId = null;

const faskesModalEl = document.getElementById('faskesModal');
const deleteFaskesModalEl = document.getElementById('deleteFaskesModal');
const crudToastEl = document.getElementById('crudToast');
const faskesModal = faskesModalEl ? new bootstrap.Modal(faskesModalEl) : null;
const deleteFaskesModal = deleteFaskesModalEl ? new bootstrap.Modal(deleteFaskesModalEl) : null;
const crudToast = crudToastEl ? new bootstrap.Toast(crudToastEl, { delay: 2800 }) : null;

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

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getTipeBadgeClass(tipe) {
    if (tipe === 'RS') return 'text-bg-danger';
    if (tipe === 'Puskesmas') return 'text-bg-success';
    if (tipe === 'Klinik') return 'text-bg-primary';
    return 'text-bg-secondary';
}

function getGoogleMapsUrl(lat, lng) {
    const numLat = Number(lat);
    const numLng = Number(lng);
    if (!Number.isFinite(numLat) || !Number.isFinite(numLng)) return '#';
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${numLat},${numLng}`)}`;
}

function showToast(message, variant = 'success') {
    if (!crudToastEl || !crudToast) return;
    crudToastEl.className = `toast align-items-center text-bg-${variant} border-0`;
    document.getElementById('crudToastBody').textContent = message;
    crudToast.show();
}

function generateFaskesUid() {
    return `faskes-${Date.now()}-${faskesUidCounter++}`;
}

function ensureFaskesIds(geojson) {
    if (!geojson || !Array.isArray(geojson.features)) return;
    geojson.features.forEach((feature) => {
        if (!feature._uid) {
            feature._uid = generateFaskesUid();
        }
    });
}

function buildCleanFaskesGeoJson() {
    const cleanFeatures = (faskesData?.features || []).map((feature) => {
        const p = feature.properties || {};
        const coords = feature.geometry?.coordinates || [0, 0];
        return {
            type: 'Feature',
            properties: {
                nama_faskes: p.nama_faskes || '',
                tipe: p.tipe || '',
                kelurahan: p.kelurahan || '',
                kecamatan: p.kecamatan || '',
                alamat: p.alamat || ''
            },
            geometry: {
                type: 'Point',
                coordinates: [Number(coords[0]), Number(coords[1])]
            }
        };
    });

    const result = {
        type: 'FeatureCollection'
    };
    if (faskesData?._catatan_pengajar) {
        result._catatan_pengajar = faskesData._catatan_pengajar;
    }
    result.features = cleanFeatures;
    return result;
}

function updateStorageBadge(isModified) {
    const badge = document.getElementById('faskesStorageBadge');
    if (!badge) return;
    if (isModified) {
        badge.className = 'badge text-bg-warning ms-2';
        badge.textContent = 'Tersimpan Lokal (Dimodifikasi)';
    } else {
        badge.className = 'badge text-bg-light border text-secondary ms-2';
        badge.textContent = 'Data Awal GeoJSON';
    }
}

function saveFaskesToLocalStorage() {
    try {
        localStorage.setItem(FASKES_STORAGE_KEY, JSON.stringify(buildCleanFaskesGeoJson()));
        updateStorageBadge(true);
    } catch (err) {
        console.warn('Gagal menyimpan data faskes ke localStorage:', err);
    }
}

function populateKelurahanDatalist(selectedKecamatan = '') {
    const datalist = document.getElementById('kelurahanDatalist');
    if (!datalist || !kelurahanData?.features) return;

    const targetKec = selectedKecamatan.trim().toLowerCase();
    const kelurahanSet = new Set();

    kelurahanData.features.forEach((f) => {
        const props = f.properties || {};
        const namaKec = getNamaKecamatan(props).toLowerCase();
        const namaKel = getNamaKelurahan(props);
        if (!namaKel || namaKel === '-') return;
        if (!targetKec || namaKec.includes(targetKec) || targetKec.includes(namaKec)) {
            kelurahanSet.add(namaKel);
        }
    });

    // Fallback: jika tidak ada yang cocok, tampilkan semua kelurahan
    if (kelurahanSet.size === 0 && targetKec) {
        kelurahanData.features.forEach((f) => {
            const namaKel = getNamaKelurahan(f.properties || {});
            if (namaKel && namaKel !== '-') kelurahanSet.add(namaKel);
        });
    }

    datalist.innerHTML = Array.from(kelurahanSet)
        .sort((a, b) => a.localeCompare(b, 'id'))
        .map((kel) => `<option value="${escapeHtml(kel)}"></option>`)
        .join('');
}

// =========================================================================
// LANGKAH 3: Helper Menampilkan Info Fitur GeoJSON di Panel Kiri
// =========================================================================
function updateInfoBox(title, badgeText, rows, actionHtml = '') {
    const infoBox = document.getElementById('featureInfoBox');
    const listHtml = rows
        .map(([label, value]) => `
            <div class="d-flex justify-content-between border-bottom py-1 gap-2">
                <span class="text-muted">${escapeHtml(label)}</span>
                <span class="fw-semibold text-end">${escapeHtml(value ?? '-')}</span>
            </div>
        `)
        .join('');

    infoBox.innerHTML = `
        <span class="badge text-bg-success mb-2">${escapeHtml(badgeText)}</span>
        <h6 class="fw-bold mb-2">${escapeHtml(title)}</h6>
        <div>${listHtml}</div>
        ${actionHtml ? `<div class="mt-3 d-flex gap-2">${actionHtml}</div>` : ''}
    `;
}

function resetInfoBox() {
    const infoBox = document.getElementById('featureInfoBox');
    infoBox.innerHTML = `
        <p class="text-muted mb-0">
            Klik salah satu poligon
            <strong>Kecamatan / Kelurahan</strong> atau titik
            <strong>Fasilitas Kesehatan</strong> di peta untuk melihat
            atribut properti GeoJSON-nya.
        </p>
    `;
}

function updateFaskesInfoBox(feature) {
    const p = feature.properties || {};
    const [lng, lat] = feature.geometry.coordinates;
    const uid = escapeHtml(feature._uid);
    const gmapsUrl = escapeHtml(getGoogleMapsUrl(lat, lng));

    updateInfoBox(
        p.nama_faskes,
        `Point Faskes (${p.tipe})`,
        [
            ['Tipe', p.tipe],
            ['Kelurahan', p.kelurahan],
            ['Kecamatan', p.kecamatan],
            ['Alamat', p.alamat],
            ['Koordinat', `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`]
        ],
        `
            <div class="w-100 d-grid gap-2">
                <a href="${gmapsUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-success btn-sm">
                    Buka di Google Maps
                </a>
                <div class="d-flex gap-2">
                    <button type="button" class="btn btn-outline-primary btn-sm flex-fill" onclick="openEditFaskesModal('${uid}')">Edit</button>
                    <button type="button" class="btn btn-outline-danger btn-sm flex-fill" onclick="openDeleteFaskesModal('${uid}')">Hapus</button>
                </div>
            </div>
        `
    );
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
    faskesMarkerById.clear();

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
            const uid = feature._uid;
            const [lng, lat] = feature.geometry?.coordinates || [0, 0];
            const gmapsUrl = escapeHtml(getGoogleMapsUrl(lat, lng));
            faskesMarkerById.set(uid, layer);

            layer.bindPopup(`
                <div style="min-width: 210px;">
                    <span class="badge ${getTipeBadgeClass(p.tipe)} mb-1">${escapeHtml(p.tipe)}</span>
                    <div class="fw-bold">${escapeHtml(p.nama_faskes)}</div>
                    <div class="small text-muted">${escapeHtml(p.alamat)}</div>
                    <hr class="my-1">
                    <div class="small mb-2">Kel. ${escapeHtml(p.kelurahan)}, Kec. ${escapeHtml(p.kecamatan)}</div>
                    <div class="d-grid gap-1">
                        <a href="${gmapsUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-success btn-sm py-1 px-2 text-white">
                            Buka di Google Maps
                        </a>
                        <div class="d-flex gap-1">
                            <button type="button" class="btn btn-outline-primary btn-sm py-0 px-2 flex-fill btn-popup-edit" data-uid="${escapeHtml(uid)}">Edit</button>
                            <button type="button" class="btn btn-outline-danger btn-sm py-0 px-2 flex-fill btn-popup-delete" data-uid="${escapeHtml(uid)}">Hapus</button>
                        </div>
                    </div>
                </div>
            `);

            layer.on('popupopen', function (e) {
                const popupEl = e.popup.getElement();
                if (!popupEl) return;
                const editBtn = popupEl.querySelector('.btn-popup-edit');
                const delBtn = popupEl.querySelector('.btn-popup-delete');
                if (editBtn) {
                    editBtn.addEventListener('click', () => openEditFaskesModal(uid));
                }
                if (delBtn) {
                    delBtn.addEventListener('click', () => openDeleteFaskesModal(uid));
                }
            });

            layer.on('click', function () {
                if (isMapPickerActive) return;
                selectedFaskesId = uid;
                updateFaskesInfoBox(feature);
            });
        }
    }).addTo(map);
}

// =========================================================================
// LANGKAH 5B: Render Tabel & Logika CRUD Titik Faskes (GeoJSON)
// =========================================================================
function updateFaskesSummaryCounts(features) {
    const total = features.length;
    const rs = features.filter((f) => f.properties?.tipe === 'RS').length;
    const puskesmas = features.filter((f) => f.properties?.tipe === 'Puskesmas').length;
    const klinik = features.filter((f) => f.properties?.tipe === 'Klinik').length;

    document.getElementById('countTotal').textContent = `Total: ${total}`;
    document.getElementById('countRS').textContent = `RS: ${rs}`;
    document.getElementById('countPuskesmas').textContent = `Puskesmas: ${puskesmas}`;
    document.getElementById('countKlinik').textContent = `Klinik: ${klinik}`;
}

function renderFaskesTable() {
    const tbody = document.getElementById('faskesTableBody');
    if (!tbody || !faskesData) return;

    const features = faskesData.features || [];
    updateFaskesSummaryCounts(features);

    const searchQuery = (document.getElementById('faskesSearchInput')?.value || '').trim().toLowerCase();
    const typeFilter = document.getElementById('faskesTableTypeFilter')?.value || 'all';

    const filtered = features.filter((feature) => {
        const p = feature.properties || {};
        if (typeFilter !== 'all' && p.tipe !== typeFilter) return false;
        if (!searchQuery) return true;
        const searchable = `${p.nama_faskes} ${p.tipe} ${p.kelurahan} ${p.kecamatan} ${p.alamat}`.toLowerCase();
        return searchable.includes(searchQuery);
    });

    if (filtered.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" class="text-center text-muted py-3">
                    Tidak ada data fasilitas kesehatan yang sesuai dengan filter.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = filtered
        .map((feature, index) => {
            const p = feature.properties || {};
            const [lng, lat] = feature.geometry?.coordinates || [0, 0];
            const uid = escapeHtml(feature._uid);
            const gmapsUrl = escapeHtml(getGoogleMapsUrl(lat, lng));
            return `
                <tr>
                    <td class="text-muted">${index + 1}</td>
                    <td class="fw-semibold">${escapeHtml(p.nama_faskes)}</td>
                    <td>
                        <span class="badge ${getTipeBadgeClass(p.tipe)}">${escapeHtml(p.tipe)}</span>
                    </td>
                    <td>${escapeHtml(p.kelurahan)}</td>
                    <td>${escapeHtml(p.kecamatan)}</td>
                    <td class="small text-muted">${escapeHtml(p.alamat)}</td>
                    <td class="faskes-coord-cell">${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)}</td>
                    <td class="text-end text-nowrap">
                        <a href="${gmapsUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-success btn-sm py-0 px-2" title="Buka rute ke lokasi di Google Maps">
                            Google Maps
                        </a>
                        <button type="button" class="btn btn-outline-success btn-sm py-0 px-2" data-action="zoom" data-uid="${uid}" title="Fokus ke titik di peta">
                            Lokasi
                        </button>
                        <button type="button" class="btn btn-outline-primary btn-sm py-0 px-2" data-action="edit" data-uid="${uid}">
                            Edit
                        </button>
                        <button type="button" class="btn btn-outline-danger btn-sm py-0 px-2" data-action="delete" data-uid="${uid}">
                            Hapus
                        </button>
                    </td>
                </tr>
            `;
        })
        .join('');
}

function findFaskesByUid(uid) {
    return (faskesData?.features || []).find((f) => f._uid === uid) || null;
}

function zoomToFaskes(uid) {
    const feature = findFaskesByUid(uid);
    if (!feature) return;

    const [lng, lat] = feature.geometry.coordinates;
    const toggleFaskes = document.getElementById('toggleFaskes');
    const typeFilter = document.getElementById('faskesTypeFilter');

    // Pastikan layer faskes tampil dan tidak terfilter oleh dropdown peta
    if (!toggleFaskes.checked || (typeFilter.value !== 'all' && typeFilter.value !== feature.properties.tipe)) {
        toggleFaskes.checked = true;
        typeFilter.value = 'all';
        renderFaskesLayer();
    }

    map.setView([lat, lng], 16, { animate: true });
    selectedFaskesId = uid;
    updateFaskesInfoBox(feature);

    const marker = faskesMarkerById.get(uid);
    if (marker) {
        marker.openPopup();
    }

    document.getElementById('map').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function openAddFaskesModal(prefillLatLng = null) {
    document.getElementById('faskesForm').reset();
    document.getElementById('faskesEditId').value = '';
    document.getElementById('faskesModalLabel').textContent = 'Tambah Titik Faskes Baru';

    if (prefillLatLng) {
        document.getElementById('inputLat').value = Number(prefillLatLng.lat).toFixed(6);
        document.getElementById('inputLng').value = Number(prefillLatLng.lng).toFixed(6);
    }

    populateKelurahanDatalist('');
    faskesModal?.show();
}

function openEditFaskesModal(uid) {
    const feature = findFaskesByUid(uid);
    if (!feature) return;

    const p = feature.properties || {};
    const [lng, lat] = feature.geometry.coordinates;

    document.getElementById('faskesEditId').value = uid;
    document.getElementById('faskesModalLabel').textContent = `Edit Faskes: ${p.nama_faskes}`;
    document.getElementById('inputNamaFaskes').value = p.nama_faskes || '';
    document.getElementById('inputTipeFaskes').value = p.tipe || '';
    document.getElementById('inputKecamatan').value = p.kecamatan || '';
    document.getElementById('inputKelurahan').value = p.kelurahan || '';
    document.getElementById('inputAlamat').value = p.alamat || '';
    document.getElementById('inputLat').value = Number(lat).toFixed(6);
    document.getElementById('inputLng').value = Number(lng).toFixed(6);

    populateKelurahanDatalist(p.kecamatan || '');
    faskesModal?.show();
}

function openDeleteFaskesModal(uid) {
    const feature = findFaskesByUid(uid);
    if (!feature) return;

    pendingDeleteId = uid;
    document.getElementById('deleteFaskesName').textContent = feature.properties?.nama_faskes || '-';
    deleteFaskesModal?.show();
}

function startMapPicker(fromModal = false) {
    isMapPickerActive = true;
    mapPickerFromModal = fromModal;

    document.getElementById('map').classList.add('map-picking');
    document.getElementById('mapPickerBanner').classList.remove('d-none');

    if (fromModal) {
        faskesModal?.hide();
    }
    document.getElementById('map').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function stopMapPicker() {
    isMapPickerActive = false;
    document.getElementById('map').classList.remove('map-picking');
    document.getElementById('mapPickerBanner').classList.add('d-none');
}

function exportFaskesGeoJson() {
    if (!faskesData) return;
    const cleanGeoJson = buildCleanFaskesGeoJson();
    const blob = new Blob([JSON.stringify(cleanGeoJson, null, 2)], {
        type: 'application/geo+json;charset=utf-8'
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'faskes_bukittinggi.geojson';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('File faskes_bukittinggi.geojson berhasil diunduh.', 'primary');
}

async function resetFaskesToOriginal() {
    const confirmed = window.confirm(
        'Kembalikan data titik Faskes ke data awal dari file data/faskes_bukittinggi.geojson? Semua perubahan lokal akan dihapus.'
    );
    if (!confirmed) return;

    try {
        const res = await fetch('data/faskes_bukittinggi.geojson', { cache: 'no-store' });
        if (!res.ok) throw new Error('Gagal mengambil data awal GeoJSON.');
        const rawFaskes = await res.json();
        faskesData = normalizeGeoJsonToWgs84(rawFaskes);
        ensureFaskesIds(faskesData);

        localStorage.removeItem(FASKES_STORAGE_KEY);
        updateStorageBadge(false);
        selectedFaskesId = null;
        resetInfoBox();

        renderFaskesLayer();
        renderFaskesTable();
        showToast('Data Faskes dikembalikan ke file GeoJSON awal.', 'secondary');
    } catch (err) {
        console.error(err);
        showToast('Gagal mereset data Faskes.', 'danger');
    }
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

        let loadedFromLocal = false;
        const savedRaw = localStorage.getItem(FASKES_STORAGE_KEY);
        if (savedRaw) {
            try {
                const parsed = JSON.parse(savedRaw);
                if (parsed?.type === 'FeatureCollection' && Array.isArray(parsed.features)) {
                    faskesData = normalizeGeoJsonToWgs84(parsed);
                    loadedFromLocal = true;
                }
            } catch (e) {
                console.warn('Data faskes di localStorage tidak valid, memakai file GeoJSON awal.', e);
            }
        }

        if (!faskesData) {
            faskesData = normalizeGeoJsonToWgs84(rawFaskes);
        }

        ensureFaskesIds(faskesData);
        updateStorageBadge(loadedFromLocal);
        populateKelurahanDatalist('');

        renderBoundaryLayers();
        renderFaskesLayer();
        renderFaskesTable();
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
// LANGKAH 8: Event Listeners Kontrol UI & CRUD Faskes
// =========================================================================
document.getElementById('boundaryFilter').addEventListener('change', renderBoundaryLayers);
document.getElementById('toggleFaskes').addEventListener('change', renderFaskesLayer);
document.getElementById('faskesTypeFilter').addEventListener('change', renderFaskesLayer);
document.getElementById('btnResetView').addEventListener('click', function () {
    map.setView(CENTER_BUKITTINGGI, DEFAULT_ZOOM);
});

// Event listener pencarian & filter tabel CRUD
document.getElementById('faskesSearchInput').addEventListener('input', renderFaskesTable);
document.getElementById('faskesTableTypeFilter').addEventListener('change', renderFaskesTable);

// Delegasi klik tombol Aksi pada tabel Faskes
document.getElementById('faskesTableBody').addEventListener('click', function (e) {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const uid = btn.dataset.uid;

    if (action === 'zoom') zoomToFaskes(uid);
    if (action === 'edit') openEditFaskesModal(uid);
    if (action === 'delete') openDeleteFaskesModal(uid);
});

// Tombol Tambah, Export, Reset, dan Pilih Titik di Peta
document.getElementById('btnAddFaskesQuick').addEventListener('click', () => openAddFaskesModal());
document.getElementById('btnAddFaskesTable').addEventListener('click', () => openAddFaskesModal());
document.getElementById('btnPickMapMode').addEventListener('click', () => startMapPicker(false));
document.getElementById('btnPickFromModal').addEventListener('click', () => startMapPicker(true));
document.getElementById('btnCancelMapPicker').addEventListener('click', () => {
    const shouldReopen = mapPickerFromModal;
    stopMapPicker();
    if (shouldReopen) faskesModal?.show();
});
document.getElementById('btnExportGeoJson').addEventListener('click', exportFaskesGeoJson);
document.getElementById('btnResetFaskesData').addEventListener('click', resetFaskesToOriginal);

// Perbarui saran kelurahan ketika kecamatan diubah di form
document.getElementById('inputKecamatan').addEventListener('change', function (e) {
    populateKelurahanDatalist(e.target.value);
});

// Tangkap klik peta saat mode pilih koordinat aktif
map.on('click', function (e) {
    if (!isMapPickerActive) return;

    const { lat, lng } = e.latlng;
    const fromModal = mapPickerFromModal;
    stopMapPicker();

    if (fromModal) {
        document.getElementById('inputLat').value = lat.toFixed(6);
        document.getElementById('inputLng').value = lng.toFixed(6);
        faskesModal?.show();
    } else {
        openAddFaskesModal({ lat, lng });
    }
});

// Batalkan mode pilih peta dengan tombol Escape
document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && isMapPickerActive) {
        const shouldReopen = mapPickerFromModal;
        stopMapPicker();
        if (shouldReopen) faskesModal?.show();
    }
});

// Submit Form Tambah / Edit Faskes
document.getElementById('faskesForm').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!faskesData) return;

    const editId = document.getElementById('faskesEditId').value.trim();
    const namaFaskes = document.getElementById('inputNamaFaskes').value.trim();
    const tipe = document.getElementById('inputTipeFaskes').value.trim();
    const kecamatan = document.getElementById('inputKecamatan').value.trim();
    const kelurahan = document.getElementById('inputKelurahan').value.trim();
    const alamat = document.getElementById('inputAlamat').value.trim();
    const lat = parseFloat(document.getElementById('inputLat').value);
    const lng = parseFloat(document.getElementById('inputLng').value);

    if (Number.isNaN(lat) || Number.isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        showToast('Koordinat Latitude/Longitude tidak valid.', 'danger');
        return;
    }

    const properties = {
        nama_faskes: namaFaskes,
        tipe,
        kelurahan,
        kecamatan,
        alamat
    };
    // GeoJSON Point WAJIB berurutan [longitude, latitude]
    const geometry = {
        type: 'Point',
        coordinates: [lng, lat]
    };

    if (editId) {
        const existing = findFaskesByUid(editId);
        if (!existing) return;
        existing.properties = properties;
        existing.geometry = geometry;
        if (selectedFaskesId === editId) {
            updateFaskesInfoBox(existing);
        }
        showToast(`Data "${namaFaskes}" berhasil diperbarui.`, 'success');
    } else {
        const newFeature = {
            type: 'Feature',
            _uid: generateFaskesUid(),
            properties,
            geometry
        };
        faskesData.features.push(newFeature);
        selectedFaskesId = newFeature._uid;
        updateFaskesInfoBox(newFeature);
        showToast(`Faskes "${namaFaskes}" berhasil ditambahkan.`, 'success');
    }

    saveFaskesToLocalStorage();
    renderFaskesLayer();
    renderFaskesTable();
    faskesModal?.hide();
});

// Konfirmasi Hapus Faskes
document.getElementById('btnConfirmDeleteFaskes').addEventListener('click', function () {
    if (!pendingDeleteId || !faskesData) return;
    const target = findFaskesByUid(pendingDeleteId);
    const nama = target?.properties?.nama_faskes || 'Faskes';

    faskesData.features = faskesData.features.filter((f) => f._uid !== pendingDeleteId);
    if (selectedFaskesId === pendingDeleteId) {
        selectedFaskesId = null;
        resetInfoBox();
    }

    pendingDeleteId = null;
    saveFaskesToLocalStorage();
    renderFaskesLayer();
    renderFaskesTable();
    deleteFaskesModal?.hide();
    showToast(`Faskes "${nama}" berhasil dihapus.`, 'warning');
});

// Jalankan pemuatan GeoJSON saat halaman dibuka
loadAllGeoJson();
